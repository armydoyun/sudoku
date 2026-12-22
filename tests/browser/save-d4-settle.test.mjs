// SAVE-01D4 D4-3 CP-e(P2-6)·3A(P2-7·P2-8): 진행 중인 저장 작업이 있을 때 문서가 BFCache에 들어가거나·일반 탐색·새로고침·탭 종료로
// 사라지는 경우를 실제 deploy-d4 산출물과 네이티브 Chromium에서 비교한다(docs/SAVE_01D4_DESIGN.md §13.4·§13.8).
// 작업 상태는 시험 전용 주입으로 만든다: 완료 알림 지연(hold: 트랜잭션은 이미 커밋), 진행 중 붙잡기(spin: 커밋 전), 다른 연결의 쓰기로
// 시작 지연(block). 각 상태의 정확한 성격은 STATES의 nature에 적는다.
// 판정은 두 갈래로 나눈다 — 직접 관측: 문서가 낸 트랜잭션 이벤트(문서가 사라지는 경우는 마지막 pagehide 리스너까지), 독립 관측: 시험대 문서가
// 디스크의 head·기록을 직접 읽어 대상 작업의 operation ID로 대조한다. BFCache 칸은 실제로 돌아와야 하고(아니면 실패) 왕복을 공통 단언으로 확인한다.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeD4Suite } from "./helpers/native-d4.mjs";
import {
  assertNativeTrip,
  db,
  evidence,
  game,
  idbWrites,
  index,
  isEv,
  pause,
  playAndSave,
  roundTrip,
  since,
  status,
  switchToIdb,
  typeDigit,
} from "./helpers/native-d4-flow.mjs";

const suite = nativeD4Suite("save-d4-settle");

/** 시험대 탭(seed)에서 opener 없는 탭을 열어 IDB 문서를 만든다(스크립트가 연 탭이라 window.close로 닫을 수 있다) */
async function popupIdb(run, attemptId) {
  const seed = await run.doc("/seed.html");
  await seed.eval(g => localStorage.setItem("sudoku.current", JSON.stringify(g)), game(attemptId));
  await seed.eval(() => void window.open("/index.html", "_blank", "noopener"));
  const legacy = await run.doc("/index.html");
  const a = await switchToIdb(run, legacy);
  await playAndSave(a);
  const tab = (await db(a)).head.rev.tab;
  return { seed, a, tab };
}

/** 다른 탭(seed)이 readwrite 트랜잭션을 ms 동안 붙들어 같은 저장소의 다음 쓰기 트랜잭션이 시작하지 못하게 한다 */
const block = (seed, ms) =>
  seed.eval(
    ms =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open("sudoku.save");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const connection = request.result;
          const tx = connection.transaction("save", "readwrite");
          const store = tx.objectStore("save");
          const end = Date.now() + ms;
          const spin = () => {
            if (Date.now() < end) store.get("head").onsuccess = spin;
          };
          spin();
          tx.oncomplete = () => window.__rawClose.call(connection);
          resolve(true);
        };
      }),
    ms
  );

const waitHeld = (a, kind) => a.eval(kind => window.__until(() => window.__held.some(h => h.kind === kind)), kind);

/** 대상 작업이 쓴 prepare 기록(pending)의 operation ID — 그 작업을 이름으로 따라가기 위해 */
const firstPrepare = (a, from) =>
  a.eval(
    from =>
      window.__n
        .slice(from)
        .find(e => e.kind === "idb:put" && e.detail.key === "intent" && e.detail.state === "pending")?.detail.id ??
      null,
    from
  );
const waitNote = (a, kind, detailKind) =>
  a.eval(
    ({ kind, detailKind }) =>
      window.__until(() => window.__n.some(e => e.kind === kind && e.detail?.kind === detailKind)),
    { kind, detailKind }
  );

/**
 * 작업 상태 만들기. 돌려주는 값: 대상 작업이 쓰려는 칸(cell)·숫자(digit)·operation ID(target), 상태의 정확한 성격(nature).
 * 대상 작업은 처음 입력한 숫자의 작업이다. 상태 B+A의 두 번째 입력(A)은 차례를 기다린다(아직 operation이 없다).
 */
const STATES = {
  async "B+A"({ a, start }) {
    await a.eval(() => window.__gate("prepare", "hold"));
    const cell = await typeDigit(a, "6", 4);
    await waitHeld(a, "prepare");
    await typeDigit(a, "7", 5);
    return {
      cell,
      digit: "6",
      target: await firstPrepare(a, start),
      nature:
        "B′+A: prepare 트랜잭션은 브라우저에서 커밋됐고 제품에 완료 알림만 늦다(장애 주입) + 차례를 기다리는 두 번째 입력",
    };
  },
  async "B-run"({ a, start }) {
    await a.eval(() => window.__gate("prepare", "spin"));
    const cell = await typeDigit(a, "6", 4);
    await waitNote(a, "gate:spin", "prepare");
    return {
      cell,
      digit: "6",
      target: await firstPrepare(a, start),
      nature: "B: prepare 트랜잭션이 시작해 pending 기록을 썼지만 커밋 전(시험이 읽기를 이어 붙여 진행 중으로 붙잡음)",
    };
  },
  async E({ a, start }) {
    await a.eval(() => window.__gate("head", "hold"));
    const cell = await typeDigit(a, "6", 4);
    await waitHeld(a, "head");
    return {
      cell,
      digit: "6",
      target: await firstPrepare(a, start),
      nature: "E: head 트랜잭션은 브라우저에서 커밋됐고 제품에 완료 알림만 늦다(장애 주입)",
    };
  },
  async F({ a, start }) {
    const out = await STATES.E({ a, start });
    await a.eval(() => window.__until(() => window.__status().alert === "저장 확인", 25_000), null, {
      timeout: 30_000,
    });
    return { ...out, nature: "F: E에서 엔진 시간 제한(15초)이 지나 결과 불명" };
  },
  async D({ a, seed, start }) {
    await a.eval(() => window.__gate("prepare", "hold"));
    const cell = await typeDigit(a, "6", 4);
    await waitHeld(a, "prepare");
    await block(seed, 4000);
    const from = await a.eval(() => window.__n.length);
    await a.eval(() => window.__release("prepare"));
    // head 트랜잭션 요청(readwrite 시작)은 있지만 완료는 없다
    await a.eval(
      from =>
        window.__until(() =>
          window.__n.slice(from).some(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite")
        ),
      from
    );
    return {
      cell,
      digit: "6",
      target: await firstPrepare(a, start),
      nature: "D′: prepare 뒤 head 트랜잭션을 요청했지만 다른 연결의 쓰기 트랜잭션에 막혀 시작이 지연됨(실행 중 아님)",
    };
  },
  async "D-run"({ a, start }) {
    await a.eval(() => window.__gate("head", "spin"));
    const cell = await typeDigit(a, "6", 4);
    await waitNote(a, "gate:spin", "head");
    return {
      cell,
      digit: "6",
      target: await firstPrepare(a, start),
      nature: "D: head 트랜잭션이 시작해 head·기록을 썼지만 커밋 전(시험이 읽기를 이어 붙여 진행 중으로 붙잡음)",
    };
  },
};

const EXITS = {
  /** 실제 BFCache 왕복(공통 roundTrip): 돌아오지 않으면 notRestoredReasons를 담아 실패한다 */
  bfcache: ({ run, a }) => roundTrip(run, a),
  async replace({ run, a }) {
    await a.leave("replace", "/away.html");
    await run.doc("/away.html");
    return { log: await run.final(a.id) };
  },
  async reload({ run, a }) {
    await a.leave("reload");
    const next = await run.doc("/index.html");
    await next.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
    return { log: await run.final(a.id) };
  },
  async close({ run, a }) {
    await a.leave("close");
    return { log: await run.final(a.id) };
  },
};

const txOutcomes = events =>
  events
    .filter(e => e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort")
    .map(e => `${e.detail.kind}:${e.kind.slice(7)}`);

/** 대상 작업의 트랜잭션(prepare·head)이 이 기록의 끝에서 어디까지 갔나: complete · abort · open(시작했지만 끝 없음) */
function targetTx(events, target) {
  const txOf = state =>
    events.find(
      e => e.kind === "idb:put" && e.detail.key === "intent" && e.detail.id === target && e.detail.state === state
    )?.detail.tx;
  const prepare = txOf("pending");
  const head = txOf("committed") ?? txOf("noop");
  const end = tx => {
    if (tx === undefined) return "none";
    const e = events.find(x => (x.kind === "idb:tx-complete" || x.kind === "idb:tx-abort") && x.detail.tx === tx);
    return e ? e.kind.slice(7) : "open";
  };
  // 막혀 시작이 지연된 head 요청(D′): 쓰기 전이라 기록에 대상 ID가 없다 — prepare 뒤 시작한 readwrite 트랜잭션으로 본다
  return { prepare: end(prepare), head: end(head) };
}

/**
 * 디스크 대조(독립 관측: 시험대 문서가 IDB를 직접 읽는다). 대상 작업이 head에 들어갔는지는 head의 receipt ID로만 판정하고,
 * 들어갔다면 revision이 정확히 하나 올랐고 칸 값이 그 숫자다. 들어가지 않았다면 head는 상태를 만들기 전과 똑같다.
 * 증거: 대상 ID의 기록 자체를 본다(다른 pending 기록으로 대신하지 않는다)
 */
function judgeDisk(disk, { base, target, cell, digit, tab }) {
  const landed = disk.head.receipt?.id === target;
  const record = disk.intents.find(i => i.id === target) ?? null;
  if (landed) {
    assert.equal(disk.head.rev.n, base.rev.n + 1, "대상 작업이 정확히 한 revision을 올렸다");
    assert.equal(disk.head.rev.tab, tab);
    assert.equal(JSON.parse(disk.head.raw["sudoku.current"]).board[cell], digit, "head의 칸 값");
    if (record) {
      assert.equal(record.state, "committed", "head에 들어간 작업의 기록은 committed");
      assert.deepEqual(record.rev, disk.head.rev, "기록의 revision = head");
    }
  } else {
    assert.deepEqual(
      { rev: disk.head.rev, receipt: disk.head.receipt, raw: disk.head.raw },
      { rev: base.rev, receipt: base.receipt, raw: base.raw },
      "대상 작업이 들어가지 않았으면 head는 그대로"
    );
    if (record) assert.equal(record.state, "pending", "쓰이지 않은 작업의 기록은 pending(꾸미지 않음)");
  }
  const others = disk.intents.filter(i => i.tab === tab && i.id !== target).map(i => `${i.state}`);
  return {
    head: `${disk.head.rev.n}:${disk.head.rev.tab === tab ? "this-tab" : "other"}`,
    landed,
    targetRecord: record ? record.state : "absent",
    otherRecordsOfTab: others,
  };
}

/**
 * 돌아온 뒤의 쓰기를 트랜잭션 출처로 나눈다: 숨기 전에 시작한 트랜잭션의 계속(접수된 작업의 정산) · 돌아온 뒤 새로 연 트랜잭션.
 * 시험은 돌아온 뒤 사용자 입력을 하지 않으므로, 새 트랜잭션의 prepare·head 쓰기는 자동 재실행이다
 */
function classifyAfterReturn(events, hide) {
  const before = new Set(
    events
      .slice(0, hide)
      .filter(e => e.kind === "idb:tx-start")
      .map(e => e.detail.tx)
  );
  const show = events.findIndex(isEv("pageshow"));
  const writes = events.slice(show).filter(e => ["idb:put", "idb:add", "idb:delete"].includes(e.kind));
  const continued = writes.filter(w => before.has(w.detail.tx));
  const fresh = writes.filter(w => !before.has(w.detail.tx));
  return {
    continuedWrites: continued.map(w => `${w.detail.key}${w.detail.state ? `:${w.detail.state}` : ""}`),
    newPrepares: fresh.filter(w => w.detail.key === "intent" && w.detail.state === "pending").map(w => w.detail.id),
    newHeadWrites: fresh.filter(w => w.detail.key === "head").length,
    newDeletes: fresh.filter(w => w.kind === "idb:delete").map(w => w.detail.id),
  };
}

const MATRIX = ["B+A", "B-run", "E", "F", "D", "D-run"];

for (const state of MATRIX)
  for (const exit of ["bfcache", "replace", "reload", "close"])
    test(`P2-6 ${state} × ${exit}: 대상 작업(ID)의 결과를 head·기록으로 정확히 대조하고, 꾸미지 않으며, 증거를 지우지 않고, 자동으로 다시 실행하지 않는다`, async t => {
      const run = await suite.start(t);
      const { seed, a, tab } = await popupIdb(run, `settle-${state}-${exit}`);
      const base = (await db(seed)).head;
      const start = await a.eval(() => window.__n.length);
      const made = await STATES[state]({ a, seed, start });
      assert.ok(made.target, "대상 작업의 operation ID");
      const before = await status(a);
      // 떠나는 순간 이탈 경고(beforeunload) 리스너가 붙어 있었나(D3: IDB에서 위험이 있는 동안만)
      const guarded = await a.eval(() => {
        let n = 0;
        for (const e of window.__n)
          if (e.detail?.type === "beforeunload") n += e.kind === "listen" ? 1 : e.kind === "unlisten" ? -1 : 0;
        return n > 0;
      });
      if (exit !== "bfcache") await a.eval(() => window.__flushOnHide());
      const out = await EXITS[exit]({ run, a });
      /** @type {any} */
      const record = { state, exit, nature: made.nature, alert: before.alert, leaveGuard: guarded };
      if (exit === "bfcache") {
        // 돌아온 뒤 붙잡은 완료 알림·트랜잭션을 놓는다. 재검증 전 쓰기 0, 결과 불명·prepare된 작업을 스스로 다시 돌리지 않는다
        await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
        await a.eval(() => window.__unspin());
        while (await a.eval(() => window.__release())) await pause(a, 100);
        // 시작된 쓰기 트랜잭션이 모두 브라우저에서 끝날 때까지(막힌 D′는 다른 탭의 트랜잭션이 끝난 뒤) 기다린다
        await a.eval(
          from =>
            window.__until(() => {
              const log = window.__n.slice(from);
              const started = log.filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite");
              return started.every(s =>
                log.some(
                  e => (e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort") && e.detail.tx === s.detail.tx
                )
              );
            }, 10_000),
          start
        );
        await pause(a, 1000);
        const events = await since(a, out.from);
        assertNativeTrip(events);
        const hide = index(events, isEv("pagehide"));
        const show = events.find(isEv("pageshow"));
        // 트랜잭션 출처는 상태를 만든 때부터의 기록으로 가른다(막힌 head 요청은 왕복 표시 전에 시작했다)
        const whole = await since(a, start);
        const after = classifyAfterReturn(whole, index(whole, isEv("pagehide")));
        assert.deepEqual(
          after.newPrepares,
          [],
          "돌아온 뒤 새 prepare 0(어떤 작업도 새 operation ID로 다시 실행하지 않는다)"
        );
        assert.equal(after.newHeadWrites, 0, "돌아온 뒤 새 head 트랜잭션 0(접수된 작업을 스스로 정산하지 않는다)");
        const shown = await status(a);
        Object.assign(record, {
          trip: { trusted: show.detail.trusted, persisted: show.detail.persisted },
          observed: {
            target: targetTx(whole, made.target),
            txAfterPagehide: txOutcomes(events.slice(hide)),
            afterReturn: after,
          },
          statusAfterReturn: { alert: shown.alert, actions: shown.actions },
        });
        // 정리(delete)는 확인된 commit의 기록뿐이다
        const disk = await db(seed);
        for (const id of after.newDeletes)
          assert.ok(
            id !== made.target || disk.head.receipt?.id === made.target,
            "지운 기록은 head에 들어간 것이 확인된 작업"
          );
      } else {
        // 직접 관측: 문서의 마지막 pagehide 리스너가 보낸 기록(그 뒤 문서가 사라질 때까지의 일은 관측하지 못한다)
        assert.ok(out.log, "문서 끝의 기록을 받았다");
        const log = out.log.filter(e => e.seq >= start);
        const hide = index(log, isEv("pagehide"));
        assert.ok(hide >= 0 && log.at(-1)?.kind === "flush", "기록은 pagehide 뒤 마지막 리스너까지");
        record.observed = {
          until: "last pagehide listener",
          pagehide: { trusted: log[hide].detail.trusted, persisted: log[hide].detail.persisted },
          target: targetTx(log, made.target),
          txUntilEnd: txOutcomes(log),
          writesAfterPagehide: idbWrites(log.slice(hide)).length,
          closedByProduct: log.filter(e => e.kind === "idb:close").length,
        };
        assert.equal(log[hide].detail.persisted, false, "문서가 남지 않는 종료");
        assert.equal(record.observed.closedByProduct, 0, "제품이 IDB 연결을 닫지 않는다(받은 작업을 끊지 않는다)");
      }
      await pause(seed, 600);
      // 독립 관측: 디스크 대조
      record.disk = judgeDisk(await db(seed), { base, target: made.target, ...made, tab });
      if (state === "E" || state === "F")
        assert.equal(record.disk.landed, true, "이미 커밋된 head 트랜잭션은 그대로 남는다");
      if (exit !== "bfcache" && (state === "B+A" || state === "D"))
        assert.equal(record.disk.targetRecord, "pending", "커밋된 prepare의 pending 기록이 남는다");
      evidence(t, `settle-${state}-${exit}`, record);
    });

test("P2-6 C(BFCache): prepare 뒤 문서가 숨으면 head 단계는 재검증을 요구하며 멈추고, 돌아와 재검증해도 스스로 다시 돌지 않는다 — pending 증거는 남는다", async t => {
  const run = await suite.start(t);
  const { seed, a, tab } = await popupIdb(run, "settle-C");
  const base = (await db(seed)).head;
  const start = await a.eval(() => window.__n.length);
  await a.eval(() => window.__gate("prepare", "hold"));
  const cell = await typeDigit(a, "6", 4);
  await waitHeld(a, "prepare");
  const target = await firstPrepare(a, start);
  assert.ok(target, "대상 작업의 operation ID");
  const out = await EXITS.bfcache({ run, a });
  assertNativeTrip(await since(a, out.from));
  const back = await a.eval(() => window.__n.length);
  await a.eval(() => window.__release("prepare"));
  await pause(a, 1500);
  const after = await since(a, back);
  assert.deepEqual(idbWrites(after), [], "prepare 뒤 쓰이지 않은 작업을 스스로 다시 돌리지 않는다");
  const beforeRetry = await db(seed);
  assert.equal(beforeRetry.intents.find(i => i.id === target)?.state, "pending", "대상 작업(ID)의 pending 증거");
  judgeDisk(beforeRetry, { base, target, cell, digit: "6", tab });
  const shown = await status(a);
  assert.equal(shown.alert, "저장 안 됨");
  assert.ok(shown.actions.includes("save-status-retry"));
  // 사용자가 다시 저장을 누른다(명시). 정산되는 것은 pagehide에서 접수돼 멈춘 작업(같은 칸의 더 새 판)이다. 앞서 prepare된 작업은 대체됐고
  // 그 pending 기록은 지우지도 commit으로 꾸미지도 않는다
  const retryAt = await a.eval(() => window.__n.length);
  await a.eval(async () => {
    document.querySelector("#save-status-retry").click();
    await window.__until(() => window.__status().alert === null);
  });
  const retried = await since(a, retryAt);
  const ids = [
    ...new Set(
      idbWrites(retried)
        .filter(w => w.detail.key === "intent")
        .map(w => w.detail.id)
    ),
  ];
  const disk = await db(seed);
  const kept = disk.intents.find(i => i.id === target);
  assert.equal(ids.length, 1, "다시 저장은 작업 하나");
  assert.ok(!ids.includes(target), "대체된 작업은 다시 돌지 않는다");
  assert.equal(kept?.state, "pending", "대체된 작업의 pending 증거는 그대로");
  // head에 들어간 것은 사용자가 요청한 그 작업(receipt ID)이고, 대상 작업 전의 head에서 정확히 한 revision 올랐다
  assert.equal(disk.head.receipt?.id, ids[0], "head의 receipt = 다시 저장한 작업");
  assert.equal(disk.head.rev.n, base.rev.n + 1);
  assert.equal(JSON.parse(disk.head.raw["sudoku.current"]).board[cell], "6");
  assert.equal(disk.intents.find(i => i.id === ids[0])?.state ?? "absent", "absent", "확인된 작업의 기록은 정리됐다");
  evidence(t, "settle-C-bfcache", {
    trip: "native, restored",
    autoRerunAfterReturn: { writes: 0, newOperations: 0 },
    statusAfterReturn: { alert: shown.alert, actions: shown.actions },
    explicitRetry: { operations: ids.length, sameAsTarget: ids.includes(target), headReceipt: "retry operation" },
    target: { record: kept?.state, landed: disk.head.receipt?.id === target },
    head: `${disk.head.rev.n} (base ${base.rev.n})`,
  });
});

test("CP-f 다시 열기 위험: 주인 없는 작업(즐겨찾기)이 진행 중인데 충돌로 다시 열기가 나올 때 위험을 0으로 말하지 않고, 읽기만으로 쓰기 0", async t => {
  const run = await suite.start(t);
  const { a } = await popupIdb(run, "reopen-risk");
  await a.eval(() => window.__gate("head", "hold"));
  // 즐겨찾기는 세션 작업 목록에 오르지 않는 직접 트랜잭션이다(collections.setFavorite → store.transaction)
  await a.eval(async () => {
    document.querySelector("#open-play-tools").click();
    await window.__until(() => document.querySelector("#favorite-puzzle"));
    document.querySelector("#favorite-puzzle").click();
  });
  await waitHeld(a, "head");
  // 다른 탭(opener 없음)이 이 판을 바꾼다 → 이 탭으로 돌아오면(실제 focus·visibilitychange) 충돌
  await a.eval(() => void window.open("/peer.html", "_blank", "noopener"));
  const peer = await run.doc("/peer.html");
  await playAndSave(peer, "7", 1);
  await peer.leave("close");
  await a.eval(() => window.__until(() => window.__status().alert === "저장 충돌", 10_000));
  const from = await a.eval(() => window.__n.length);
  const guide = await a.eval(async () => {
    const until = window.__until;
    for (const d of document.querySelectorAll("dialog[open]")) if (d.id !== "save-status") d.close();
    if (!document.querySelector("#save-status").open) document.querySelector("#save-alert").click();
    await until(() => document.querySelector("#save-status[open] #save-status-reload"));
    document.querySelector("#save-status-reload").click();
    await until(() => document.querySelector("#save-status-reopen"));
    return window.__status().guide;
  });
  const operations = await a.eval(() => window.__held.length);
  const leave = await a.eval(() => {
    const event = new Event("beforeunload", { cancelable: true });
    dispatchEvent(event);
    return event.defaultPrevented;
  });
  const reads = await since(a, from);
  assert.deepEqual(idbWrites(reads), [], "위험을 읽는 동안 쓰기·재시도 0");
  assert.ok(guide.length > 0 && /저장하지 못한 진행|확인/.test(guide[0]), `위험을 말한다: ${guide}`);
  assert.equal(leave, true, "이탈 경고(합성 beforeunload: 리스너 등록만 확인)");
  evidence(t, "reopen-risk-ownerless", {
    heldOperations: operations,
    guide,
    syntheticLeaveGuard: leave,
    writesWhileReading: 0,
  });
});
