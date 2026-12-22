// SAVE-01D4 D4-4A CP-b·CP-d M5: DevTools 없는 Chromium(네이티브 BFCache·실제 프로세스 종료)에서 실제 deploy-d4 산출물을 연다.
// CP-b: D′(prepare는 끝났고 head 트랜잭션을 요청했지만 다른 연결의 쓰기 트랜잭션에 막혀 시작 전)인 채 문서가 BFCache에 들어가고,
//   그 사이·직후 다른 탭의 현재 판(guard) 변경, 다른 키 변경(head·revision만 오름), marker·migration-source(legacy 원문) 변경이 겹친다.
//   막는 쪽은 다른 제품 탭의 실제 head 트랜잭션(진행 중으로 붙잡음, spin) 또는 시험대 탭의 쓰기 트랜잭션이다 — 생성 순서상 A의 head 요청보다 앞선다.
//   판정: 숨기 전에 접수된 트랜잭션의 계속(continued)과 돌아온 뒤 새 트랜잭션(fresh)을 출처로 가르고, 디스크를 operation ID로 대조한다.
//   D(head 트랜잭션 실행 중)는 같은 조합 하나로 구별해 둔다.
// M5: 검증과 marker 쓰기 사이에서 실제로 브라우저 프로세스를 죽이고(SIGKILL) 같은 프로필로 다시 띄운다. DB·marker 상태를 직접 만들지 않는다.
// 원자료: D4-NATIVE 줄(docs/evidence/save-01d4/), 결과: docs/SAVE_01D4_DESIGN.md §14
import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeD4Suite } from "./helpers/native-d4.mjs";
import {
  assertNativeTrip,
  db,
  evidence,
  game,
  heldLeases,
  index,
  isEv,
  lsRaw,
  pause,
  playAndSave,
  roundTrip,
  since,
  status,
  switchToIdb,
  typeDigit,
} from "./helpers/native-d4-flow.mjs";

const suite = nativeD4Suite("save-d4-native-race");
const MARKER = "sudoku.saveAuthority";

/** 시험대 탭(seed)에서 opener 없는 문서 둘: A(새 탭, IDB로 전환, 숫자 하나 저장)와 B(같은 제품, 별도 창) */
async function twoIdbTabs(run, attemptId, { peer = true } = {}) {
  const seed = await run.doc("/seed.html");
  await seed.eval(g => localStorage.setItem("sudoku.current", JSON.stringify(g)), game(attemptId));
  await seed.eval(() => void window.open("/index.html", "_blank", "noopener"));
  const legacy = await run.doc("/index.html");
  const a = await switchToIdb(run, legacy);
  await playAndSave(a);
  if (!peer) return { seed, a, b: null };
  // B는 별도 창(popup)으로 연다: 새 탭으로 열면 A가 숨겨져(visibilitychange) 판이 일시정지되어 입력을 받지 않는다
  await seed.eval(() => void window.open("/peer.html", "_blank", "noopener,popup,width=900,height=700"));
  const b = await run.doc("/peer.html");
  assert.deepEqual(
    [await a.eval(() => document.visibilityState), await b.eval(() => document.visibilityState)],
    ["visible", "visible"]
  );
  await b.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
  // B는 미리 판 화면에 들어간다(판 화면 진입도 IDB를 쓴다 — 막힌 동안에는 들어가지 못한다)
  await b.eval(() => window.__play());
  return { seed, a, b };
}

const waitHeld = (doc, kind) => doc.eval(kind => window.__until(() => window.__held.some(h => h.kind === kind)), kind);
const waitNote = (doc, kind, detailKind) =>
  doc.eval(
    ({ kind, detailKind }) =>
      window.__until(() => window.__n.some(e => e.kind === kind && e.detail?.kind === detailKind)),
    { kind, detailKind }
  );
const firstPrepare = (doc, from) =>
  doc.eval(
    from =>
      window.__n
        .slice(from)
        .find(e => e.kind === "idb:put" && e.detail.key === "intent" && e.detail.state === "pending")?.detail.id ??
      null,
    from
  );
const readwriteStarted = (doc, from) =>
  doc.eval(
    from =>
      window.__until(() =>
        window.__n.slice(from).some(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite")
      ),
    from
  );

/** 시험대 탭이 쓰기 트랜잭션을 붙잡는다(__unblock()까지). 같은 저장소의 뒤 트랜잭션은 시작하지 못한다 */
const block = seed =>
  seed.eval(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("sudoku.save");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const connection = request.result;
          const tx = connection.transaction("save", "readwrite");
          const store = tx.objectStore("save");
          window.__blocking = true;
          window.__unblock = () => (window.__blocking = false);
          const spin = () => {
            if (window.__blocking) store.get("head").onsuccess = spin;
          };
          spin();
          tx.oncomplete = () => window.__rawClose.call(connection);
          resolve(true);
        };
      })
  );

/** 같은 판의 B 입력을 head 트랜잭션 진행 중(쓰기 냄, 커밋 전)으로 붙잡는다 */
async function peerHeadInFlight(b) {
  await b.eval(() => window.__gate("head", "spin"));
  const cell = await typeDigit(b, "8", 2);
  await waitNote(b, "gate:spin", "head");
  return cell;
}

/** B의 설정 변경(현재 판 guard와 무관한 키)을 head 트랜잭션 진행 중으로 붙잡는다 */
const peerSettingsInFlight = b =>
  b.eval(async () => {
    const until = window.__until;
    window.__gate("head", "spin");
    document.querySelector("#open-settings").click();
    await until(() => document.querySelector("#settings[open] #set-scheme"));
    const next = [...document.querySelectorAll("#set-scheme button")].find(
      x => x.getAttribute("aria-pressed") !== "true"
    );
    next.click();
    await until(() => window.__n.some(e => e.kind === "gate:spin" && e.detail.kind === "head"));
    document.querySelector("#settings").close();
  });

/** A를 D′로: prepare 완료 알림을 붙잡아 두고, 막는 쪽을 세운 뒤 놓아 head 요청이 막히게 한다 */
async function aInDprime(a, blocker) {
  const start = await a.eval(() => window.__n.length);
  await a.eval(() => window.__gate("prepare", "hold"));
  const cell = await typeDigit(a, "6", 4);
  await waitHeld(a, "prepare");
  await blocker();
  const from = await a.eval(() => window.__n.length);
  await a.eval(() => window.__release("prepare"));
  await readwriteStarted(a, from);
  await pause(a, 300);
  const target = await firstPrepare(a, start);
  // 아직 head 트랜잭션은 끝나지 않았다(시작이 막혀 있음)
  const done = await a.eval(
    from => window.__n.slice(from).filter(e => e.kind === "idb:tx-complete" && e.detail.kind === "head").length,
    from
  );
  assert.equal(done, 0, "D′: head 요청은 막혀 아직 끝나지 않았다");
  return { start, cell, target };
}

/** 숨기 전에 시작된 트랜잭션의 계속 · 돌아온 뒤 새 트랜잭션으로 쓰기를 가른다 */
function sources(events) {
  const hide = index(events, isEv("pagehide"));
  const before = new Set(
    events
      .slice(0, hide)
      .filter(e => e.kind === "idb:tx-start")
      .map(e => e.detail.tx)
  );
  const writes = events.slice(hide).filter(e => ["idb:put", "idb:add", "idb:delete"].includes(e.kind));
  const tag = w => `${w.kind.slice(4)}:${w.detail.key}${w.detail.state ? `:${w.detail.state}` : ""}`;
  return {
    continued: writes.filter(w => before.has(w.detail.tx)).map(tag),
    fresh: writes.filter(w => !before.has(w.detail.tx)).map(tag),
    freshPrepares: writes.filter(w => !before.has(w.detail.tx) && w.detail.state === "pending").length,
    freshHeads: writes.filter(w => !before.has(w.detail.tx) && w.detail.key === "head").length,
  };
}
const txOutcome = (events, target) => {
  const tx = events.find(
    e => e.kind === "idb:put" && e.detail.key === "intent" && e.detail.id === target && e.detail.state !== "pending"
  )?.detail.tx;
  const ends = events.filter(
    e => (e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort") && e.detail.kind === "head"
  );
  return { targetHeadTx: tx ?? null, headTxEnds: ends.map(e => e.kind.slice(7)) };
};
const settleAll = (doc, from) =>
  doc.eval(
    from =>
      window.__until(() => {
        const log = window.__n.slice(from);
        const started = log.filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite");
        return started.every(s =>
          log.some(e => (e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort") && e.detail.tx === s.detail.tx)
        );
      }, 15_000),
    from
  );

/**
 * CP-b 조합(BFCache로 실제로 돌아온 표본). 다른 쪽 변경: guard(B가 같은 판에 입력) · settings(B가 다른 키) — 막는 쪽 자체가 B의 진행 중인
 * head 트랜잭션이다. marker·legacy — A가 BFCache에 있는 동안 시험대(away)가 바꾼다. 막는 쪽은 A가 돌아온 뒤 놓는다:
 * A가 BFCache에 있는 동안 놓으면 Chromium이 A를 내보낸다(아래 별도 시험) — 그 경로는 "돌아온 뒤 계속"의 표본이 아니다.
 * 돌아온 뒤에는 A의 재검증 읽기도 막힌 head 요청 뒤에 줄을 선다: 계속된 head 트랜잭션이 재검증보다 먼저 실행된다.
 */
const COMBOS = {
  "guard(같은 판, 다른 탭 commit이 먼저)": { blocker: "peer-head" },
  "다른 키(head·revision만 오름)": { blocker: "peer-settings" },
  "marker 다름(away 중 변경)": { blocker: "seed", change: "marker" },
  "legacy 원문(migration-source 불일치, away 중 변경)": { blocker: "seed", change: "legacy" },
};

for (const [name, spec] of Object.entries(COMBOS))
  test(`CP-b D′ + ${name}: 접수된 head 트랜잭션의 계속만 있고(새 prepare·head 0), 다른 탭 변경을 덮어쓰지 않으며, 결과를 operation ID로 대조`, async t => {
    const run = await suite.start(t);
    // marker·legacy 조합에는 B를 열지 않는다: A가 BFCache에 있는 동안 B가 storage 이벤트로 IDB를 읽으면 그 읽기가 A의 막힌 요청 뒤에 줄을 서고,
    // Chromium은 다른 연결을 막는 A를 내보낸다(관측: notRestoredReasons masked) — 그 경로는 위 내보냄 시험이 다룬다
    const { seed, a, b } = await twoIdbTabs(run, `dprime-${spec.blocker}-${spec.change ?? ""}`, {
      peer: spec.blocker !== "seed",
    });
    const base = (await db(seed)).head;
    let peerCell = null;
    const blocker =
      spec.blocker === "peer-head"
        ? async () => {
            peerCell = await peerHeadInFlight(b);
          }
        : spec.blocker === "peer-settings"
          ? () => peerSettingsInFlight(b)
          : () => block(seed);
    const { start, cell, target } = await aInDprime(a, blocker);
    const away = async awayDoc => {
      if (spec.change === "marker")
        await awayDoc.eval(
          m => localStorage.setItem(m, JSON.stringify({ format: 1, epoch: "11111111-1111-4111-8111-111111111111" })),
          MARKER
        );
      if (spec.change === "legacy")
        await awayDoc.eval(() => {
          const g = JSON.parse(localStorage.getItem("sudoku.current"));
          g.elapsed = (g.elapsed ?? 0) + 7000;
          localStorage.setItem("sudoku.current", JSON.stringify(g));
        });
    };
    const trip = await roundTrip(run, a, away);
    await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
    // 돌아온 뒤: 막는 쪽을 놓는다
    if (spec.blocker.startsWith("peer-")) {
      await b.eval(() => window.__unspin());
      await settleAll(b, 0);
    } else await seed.eval(() => window.__unblock());
    await settleAll(a, start);
    await pause(a, 1200);
    const events = await since(a, trip.from);
    assertNativeTrip(events);
    const whole = await since(a, start);
    const src = sources(whole);
    const disk = await db(seed);
    const record = disk.intents.find(i => i.id === target) ?? null;
    const shown = await status(a);
    const landed = disk.head.receipt?.id === target;
    const order = whole
      .filter(e => (e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort") && e.detail.mode !== "readonly")
      .concat(whole.filter(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate"))
      .sort((x, y) => x.seq - y.seq)
      .map(e => `${e.detail.kind}:${e.kind.slice(7)}`);
    const out = {
      combo: name,
      nature: "D′: head 요청이 다른 연결의 쓰기 트랜잭션 뒤에 막힌 채 BFCache 왕복, 돌아온 뒤 막힘이 풀림",
      blocker: spec.blocker,
      continued: src.continued,
      fresh: src.fresh,
      order,
      tx: txOutcome(whole, target),
      landed,
      targetRecord: record?.state ?? "absent",
      head: { rev: disk.head.rev.n, from: base.rev.n },
      alert: shown.alert,
      actions: shown.actions,
    };
    assert.equal(src.freshPrepares, 0, "돌아온 뒤 새 prepare 0(새 operation ID로 다시 실행하지 않는다)");
    assert.equal(src.freshHeads, 0, "돌아온 뒤 새 head 트랜잭션 0(스스로 다시 쓰지 않는다)");
    if (spec.blocker === "peer-head") {
      // B의 guard 변경이 먼저 디스크에 닿았다: A의 계속은 그것을 덮어쓰지 않는다
      const board = JSON.parse(disk.head.raw["sudoku.current"]).board;
      assert.equal(board[peerCell], "8", "B의 입력이 head에 남아 있다");
      assert.equal(landed, false, "stale guard의 A는 head에 들어가지 않는다");
      assert.equal(disk.head.rev.n, base.rev.n + 1, "revision은 B의 하나만");
      assert.notEqual(record?.state, "committed", "A를 commit으로 꾸미지 않는다");
      assert.equal(shown.alert, "저장 충돌");
      assert.equal(
        await a.eval(c => document.querySelector(`#board .cell[data-index="${c}"]`).textContent.trim(), cell),
        "6",
        "A의 진행은 메모리에 남는다"
      );
    } else if (spec.blocker === "peer-settings") {
      // B의 다른 키 변경이 먼저 commit되고, A의 계속은 그 위에 쌓인다(B의 설정 유지, revision +2)
      assert.equal(landed, true, "접수된 A의 head 트랜잭션은 돌아온 뒤 계속되어 commit");
      assert.equal(disk.head.rev.n, base.rev.n + 2, "B 하나 + A 하나");
      assert.equal(JSON.parse(disk.head.raw["sudoku.current"]).board[cell], "6");
      assert.notEqual(disk.head.raw["sudoku.settings"], base.raw["sudoku.settings"], "B의 설정 변경이 남는다");
    } else {
      // 막는 쪽이 시험대 탭이면 A의 계속은 실행된다(접수된 트랜잭션 — 임의로 끊지 않는다). 재검증은 그 뒤에 돈다
      assert.equal(landed, true, "접수된 A의 head 트랜잭션은 돌아온 뒤 계속되어 commit");
      assert.equal(disk.head.rev.n, base.rev.n + 1);
      assert.equal(JSON.parse(disk.head.raw["sudoku.current"]).board[cell], "6");
      const ls = await lsRaw(seed);
      if (spec.change === "legacy") assert.match(ls["sudoku.current"], /"elapsed":\d+/);
      // 그 뒤 재검증이 권위 불일치를 보고 새 쓰기를 멈춘다(fallback·삭제 0)
      const before = await a.eval(() => window.__n.length);
      await typeDigit(a, "7", 6);
      await pause(a, 1200);
      const later = await since(a, before);
      out.afterRecheck = {
        alert: (await status(a)).alert,
        writes: later.filter(e => ["idb:put", "idb:add", "idb:delete"].includes(e.kind) || /^ls:/.test(e.kind)).length,
      };
      assert.ok(out.afterRecheck.alert, "재검증 실패를 표시");
      assert.equal(out.afterRecheck.writes, 0, "재검증 실패 뒤 새 쓰기 0(IDB·localStorage)");
      assert.deepEqual(await lsRaw(seed), ls, "localStorage 그대로");
    }
    evidence(t, "cp-b", out);
  });

test("CP-b D′ + 다른 탭 쓰기가 A의 BFCache 동안 진행: Chromium이 A를 BFCache에서 내보낸다(관측) — 접수된 A 작업은 꾸미지 않고 B의 변경 유지", async t => {
  const run = await suite.start(t);
  const { seed, a, b } = await twoIdbTabs(run, "dprime-evict");
  const base = (await db(seed)).head;
  let peerCell = null;
  const { target } = await aInDprime(a, async () => {
    peerCell = await peerHeadInFlight(b);
  });
  await a.leave("assign", "/away.html");
  const away = await run.doc("/away.html");
  // A가 BFCache에 있는 동안 B의 head 트랜잭션을 놓는다: 다음 차례는 A의 막힌 head 요청이다
  await b.eval(() => window.__unspin());
  await settleAll(b, 0);
  await pause(b, 1500);
  await away.leave("back");
  const show = await a.returned(8000);
  const fresh = show ? null : await run.doc("/index.html", 10_000);
  await pause(b, 1500);
  const disk = await db(seed);
  const board = JSON.parse(disk.head.raw["sudoku.current"]).board;
  const record = disk.intents.find(i => i.id === target) ?? null;
  const out = {
    returned: Boolean(show),
    notRestored: fresh?.hello.notRestored ?? null,
    navigation: fresh?.hello.navigation ?? null,
    landed: disk.head.receipt?.id === target,
    targetRecord: record?.state ?? "absent",
    rev: [base.rev.n, disk.head.rev.n],
    peerKept: board[peerCell] === "8",
  };
  if (fresh) {
    await fresh.eval(() => window.__until(() => ["menu", "hold"].includes(document.body.dataset.screen), 15_000));
    out.freshScreen = await fresh.eval(() => document.body.dataset.screen);
    out.freshWrites = (await since(fresh, 0)).filter(e => ["idb:put", "idb:add", "idb:delete"].includes(e.kind)).length;
  }
  evidence(t, "cp-b-evicted", out);
  assert.equal(out.peerKept, true, "B의 입력이 head에 남아 있다");
  assert.equal(out.landed, false, "A의 stale 작업은 head에 들어가지 않는다");
  assert.equal(disk.head.rev.n, base.rev.n + 1);
  assert.notEqual(out.targetRecord, "committed");
  assert.equal(out.returned, false, "관측: Chromium은 막힌 트랜잭션을 가진 A를 BFCache에서 내보냈다");
  assert.equal(out.freshScreen, "menu", "같은 자리의 새 문서는 정상 시작");
});

test("CP-b D(head 트랜잭션 실행 중, BFCache 왕복) + guard: A의 head가 먼저 실행 중이면 그 계속이 commit되고 B가 충돌로 멈춘다 — D′와 순서가 반대", async t => {
  const run = await suite.start(t);
  const { seed, a, b } = await twoIdbTabs(run, "d-run-guard");
  const base = (await db(seed)).head;
  const start = await a.eval(() => window.__n.length);
  await a.eval(() => window.__gate("head", "spin"));
  const cell = await typeDigit(a, "6", 4);
  await waitNote(a, "gate:spin", "head");
  const target = await firstPrepare(a, start);
  // A가 BFCache에 있는 동안 B가 기다리게 하면 A가 내보내진다(위 시험): B는 A가 돌아온 뒤 입력한다
  const trip = await roundTrip(run, a, async () => {});
  const bStart = await b.eval(() => window.__n.length);
  const bCell = await typeDigit(b, "8", 2);
  await readwriteStarted(b, bStart);
  await a.eval(() => window.__unspin());
  await settleAll(a, start);
  await settleAll(b, bStart);
  await pause(b, 1200);
  assertNativeTrip(await since(a, trip.from));
  const src = sources(await since(a, start));
  const disk = await db(seed);
  const board = JSON.parse(disk.head.raw["sudoku.current"]).board;
  const out = {
    continued: src.continued,
    fresh: src.fresh,
    landed: disk.head.receipt?.id === target,
    rev: [base.rev.n, disk.head.rev.n],
    bAlert: (await status(b)).alert,
    bRecord: disk.intents.map(i => i.state),
  };
  evidence(t, "cp-b-d-run", out);
  assert.equal(src.freshPrepares + src.freshHeads, 0);
  assert.equal(out.landed, true);
  assert.equal(board[cell], "6");
  assert.notEqual(board[bCell], "8", "B는 A를 덮어쓰지 않는다");
  assert.equal(disk.head.rev.n, base.rev.n + 1);
  assert.equal(out.bAlert, "저장 충돌");
});

test("CP-d M5 실제 문서 종료(검증 뒤·marker 쓰기 전 브라우저 프로세스 SIGKILL): 같은 프로필의 다음 시작은 DB 있음·marker 없음 → hold, legacy store·lease·쓰기 0, 복구 자료 읽기, 두 번째 시작도 같다", async t => {
  const run = await suite.start(t);
  const seed = await run.doc("/seed.html");
  const g = game("m5");
  await seed.eval(g => localStorage.setItem("sudoku.current", JSON.stringify(g)), g);
  await seed.leave("assign", "/index.html");
  const legacy = await run.doc("/index.html");
  // localStorage는 브라우저가 몇 초 모아 디스크에 쓴다: 강제 종료 전에 원문이 디스크에 닿도록 기다린다(관측 대상은 marker 쓰기 전 종료)
  await pause(legacy, 7000);
  const lsBefore = await lsRaw(legacy);
  await legacy.eval(m => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === localStorage && k === m) {
        // marker를 쓰기 직전: 그때까지의 기록을 동기로 보내고 멈춘다(시험이 프로세스를 죽일 때까지)
        const x = new XMLHttpRequest();
        x.open("POST", "/rpc/final", false);
        x.send(JSON.stringify({ doc: "m5", log: window.__n }));
        for (;;);
      }
      return set.call(this, k, v);
    };
  }, MARKER);
  void legacy
    .eval(async () => {
      const until = window.__until;
      const click = sel => document.querySelector(sel).click();
      await until(() => document.body.dataset.screen === "menu");
      click("#open-records");
      await until(() => document.querySelector("#backup-switch"));
      click("#backup-switch");
      await until(() => document.querySelector("#save-switch[open]"));
      await until(() => !document.querySelector("#save-switch-export").disabled);
      click("#save-switch-export");
      await until(() => !document.querySelector("#save-switch-kept").disabled);
      click("#save-switch-kept");
      await until(() => !document.querySelector("#save-switch-confirm").disabled);
      click("#save-switch-confirm");
      click("#save-switch-confirm");
    })
    .catch(() => null);
  const log = await run.final("m5", 30_000);
  assert.ok(log, "marker 쓰기 직전에 도달했다");
  const stages = log
    .filter(e => ["idb:open", "idb:tx-complete", "idb:close", "ls:setItem"].includes(e.kind))
    .map(e => `${e.kind}:${JSON.stringify(e.detail)}`);
  // 실제 종료: 브라우저 프로세스를 SIGKILL로 죽인다(정상 종료·pagehide 없음)
  run.process.kill("SIGKILL");
  await run.exited;
  await run.launch();
  const first = await run.doc("/seed.html");
  const afterKill = {
    ls: await lsRaw(first),
    dbs: await first.eval(async () => (await indexedDB.databases()).map(d => d.name)),
  };
  assert.equal(afterKill.ls[MARKER], undefined, "marker 없음");
  assert.deepEqual(afterKill.dbs, ["sudoku.save"], "DB 있음");
  assert.equal(afterKill.ls["sudoku.current"], lsBefore["sudoku.current"], "legacy 원문 그대로");
  const disk = await db(first);
  assert.equal(disk.head.rev.n, 0);
  assert.equal(disk.source.raw["sudoku.current"], lsBefore["sudoku.current"], "migration-source = legacy 원문");
  const starts = [];
  let page = first;
  for (let n = 0; n < 2; n++) {
    await page.leave(n === 0 ? "assign" : "reload", n === 0 ? "/index.html" : undefined);
    const doc = await run.doc("/index.html");
    await doc.eval(() => window.__until(() => ["menu", "hold"].includes(document.body.dataset.screen), 15_000));
    await pause(doc, 800);
    const events = await since(doc, 0);
    const reason = await doc.eval(
      () => document.querySelector("#start-panel")?.getAttribute("data-hold-reason") ?? null
    );
    const screen = await doc.eval(() => document.body.dataset.screen);
    const writes = events.filter(e => ["idb:put", "idb:add", "idb:delete"].includes(e.kind) || /^ls:/.test(e.kind));
    const leases = await heldLeases(doc);
    // 읽기 전용 복구 자료: 시작 상태 창의 복구 파일 받기가 있다(누르지 않는다 — 다운로드 경로는 Playwright 시험이 본다)
    const recovery = await doc.eval(async () => {
      document.querySelector("#start-status")?.click();
      await window.__until(() => document.querySelector("#save-status-recovery"), 5000).catch(() => null);
      return Boolean(document.querySelector("#save-status-recovery"));
    });
    starts.push({
      screen,
      reason,
      writes: writes.length,
      leases,
      recovery,
      idbOpens: events.filter(e => e.kind === "idb:open").length,
    });
    assert.equal(screen, "hold");
    assert.equal(writes.length, 0, "쓰기 0(legacy store·DB 생성·삭제·재전환 포함)");
    assert.equal(leases, 0, "legacy lease 없음");
    assert.equal(recovery, true);
    page = doc;
  }
  const end = { ls: await lsRaw(page), disk: await db(page) };
  assert.deepEqual(end.ls, afterKill.ls);
  assert.deepEqual(end.disk, disk);
  evidence(t, "m5", { stages, afterKill: { marker: afterKill.ls[MARKER] ?? null, dbs: afterKill.dbs }, starts });
});
