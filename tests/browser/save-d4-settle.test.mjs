// SAVE-01D4 D4-3 CP-e(P2-6): 진행 중인 저장 작업이 있을 때 문서가 BFCache에 들어가거나·일반 탐색·새로고침·탭 종료로 사라지는 경우를
// 실제 deploy-d4 산출물과 네이티브 Chromium에서 비교한다(docs/SAVE_01D4_DESIGN.md §13.5).
// 작업 상태는 시험이 IDB 완료 알림을 제품에 늦게 전해서(장애 주입) 만든다 — 브라우저 안의 트랜잭션은 이미 끝났거나(prepare·head) 다른 탭의
// 트랜잭션에 막혀 시작하지 못한다(D). 결과는 브라우저가 실제로 낸 complete·abort와 디스크의 head·intent 기록으로 판정한다.
// 이 탭의 결과를 성공·실패로 꾸미지 않았는지: head에 숫자가 있으면 그 작업의 기록이 committed, 없으면 pending 기록이 증거로 남아 있어야 한다.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeD4Suite } from "./helpers/native-d4.mjs";
import {
  db,
  evidence,
  game,
  idbWrites,
  index,
  isEv,
  pause,
  playAndSave,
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

/**
 * 작업 상태 만들기. 돌려주는 cell은 그 작업이 쓰려는 숫자의 칸.
 * B(+A): prepare 완료 알림을 붙잡은 첫 작업 + 그 뒤 차례를 기다리는 두 번째 입력 · E: head 트랜잭션은 끝났고 완료 알림만 늦다 ·
 * F: E에서 엔진 시간 제한(15초)이 지나 결과 불명 · D: prepare 뒤 head 트랜잭션을 요청했지만 다른 탭의 트랜잭션에 막혀 시작하지 못했다
 */
const STATES = {
  async "B+A"({ a }) {
    await a.eval(() => window.__gate("prepare", "hold"));
    const cell = await typeDigit(a, "6", 4);
    await waitHeld(a, "prepare");
    await typeDigit(a, "7", 5);
    return cell;
  },
  async E({ a }) {
    await a.eval(() => window.__gate("head", "hold"));
    const cell = await typeDigit(a, "6", 4);
    await waitHeld(a, "head");
    return cell;
  },
  async F({ a }) {
    const cell = await STATES.E({ a });
    await a.eval(() => window.__until(() => window.__status().alert === "저장 확인", 25_000), null, {
      timeout: 30_000,
    });
    return cell;
  },
  async D({ a, seed }) {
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
    return cell;
  },
};

/** 문서가 사라진 뒤 같은 탭의 다음 문서가 읽는 이전 문서의 기록(sessionStorage 비춤) */
const mirrored = (next, id) => next.eval(id => JSON.parse(sessionStorage.getItem(`__native:${id}`) ?? "[]"), id);

const EXITS = {
  /** 실제 BFCache 왕복. 돌아오지 않으면 그 이유를 남긴다(성공 표본 아님) */
  async bfcache({ run, a }) {
    const from = await a.eval(() => window.__n.length);
    await a.leave("assign", "/away.html");
    const away = await run.doc("/away.html");
    await away.leave("back");
    const show = await a.returned(8000);
    if (!show) {
      const fresh = await run.doc("/index.html", 5000).catch(() => null);
      return {
        restored: false,
        notRestored: fresh?.hello.notRestored ?? null,
        log: fresh ? await mirrored(fresh, a.id) : [],
      };
    }
    return { restored: true, from };
  },
  async replace({ run, a }) {
    await a.leave("replace", "/away.html");
    const next = await run.doc("/away.html");
    await pause(next, 800);
    return { log: await mirrored(next, a.id) };
  },
  async reload({ run, a }) {
    await a.leave("reload");
    const next = await run.doc("/index.html");
    await next.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
    return { log: await mirrored(next, a.id) };
  },
  async close({ a }) {
    const log = await since(a, 0);
    await a.leave("close");
    return { log };
  },
};

const txOutcomes = events =>
  events
    .filter(e => e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort")
    .map(e => `${e.detail.kind}:${e.kind.slice(7)}`);

for (const state of ["B+A", "E", "F", "D"])
  for (const exit of ["bfcache", "replace", "reload", "close"])
    test(`P2-6 ${state} × ${exit}: 받은 작업은 제 결과로 끝나고(꾸미지 않음), 증거를 지우지 않으며, 새 작업 ID로 다시 실행하지 않는다`, async t => {
      const run = await suite.start(t, { mirror: true });
      const { seed, a, tab } = await popupIdb(run, `settle-${state}-${exit}`);
      const start = await a.eval(() => window.__n.length);
      const cell = await STATES[state]({ a, seed });
      const before = await status(a);
      // 떠나는 순간 이탈 경고(beforeunload) 리스너가 붙어 있었나(D3: IDB에서 위험이 있는 동안만). BFCache 적격성과 함께 기록한다
      const guarded = await a.eval(() => {
        let n = 0;
        for (const e of window.__n)
          if (e.detail?.type === "beforeunload") n += e.kind === "listen" ? 1 : e.kind === "unlisten" ? -1 : 0;
        return n > 0;
      });
      const out = await EXITS[exit]({ run, a, seed });
      /** @type {any} */
      const record = { state, exit, alert: before.alert, leaveGuard: guarded };
      if (exit === "bfcache" && out.restored) {
        // 돌아온 뒤 붙잡은 완료 알림을 전한다(B·E·F). 재검증 전 쓰기 0, 결과 불명·prepare된 작업을 스스로 다시 돌리지 않는다
        await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
        const back = await a.eval(() => window.__n.length);
        while (await a.eval(() => window.__release())) await pause(a, 100);
        // 시작된 쓰기 트랜잭션이 모두 브라우저에서 끝날 때까지(막힌 D는 다른 탭의 트랜잭션이 끝난 뒤) 기다린다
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
        const after = await since(a, back);
        const hide = index(events, isEv("pagehide"));
        const show = events.find(isEv("pageshow"));
        assert.deepEqual([show.detail.trusted, show.detail.persisted], [true, true]);
        const prepares = idbWrites(after).filter(w => w.detail.key === "intent" && w.detail.state === "pending");
        assert.deepEqual(prepares, [], "돌아온 뒤 새 prepare 0(새 작업 ID로 다시 실행하지 않는다)");
        const shown = await status(a);
        Object.assign(record, {
          restored: true,
          trip: { trusted: show.detail.trusted, persisted: show.detail.persisted },
          txAfterPagehide: txOutcomes(events.slice(hide)),
          // 상태를 만든 뒤 이 문서의 쓰기 트랜잭션이 브라우저에서 어떻게 끝났는가(완료 알림 지연과 무관한 실제 이벤트)
          txSinceState: txOutcomes(await since(a, start)).filter(
            x => !x.startsWith("read") && !x.startsWith("revalidate")
          ),
          headPutsAfterReturn: idbWrites(after).filter(w => w.detail.key === "head").length,
          statusAfterReturn: { alert: shown.alert, actions: shown.actions },
        });
      } else {
        const log = out.log ?? [];
        Object.assign(record, {
          restored: exit === "bfcache" ? false : undefined,
          notRestored: out.notRestored ?? undefined,
          txAfterState: txOutcomes(log.filter(e => e.seq >= start)),
          closedByProduct: log.filter(e => e.seq >= start && e.kind === "idb:close").length,
        });
        assert.equal(record.closedByProduct, 0, "제품이 IDB 연결을 닫지 않는다(받은 작업을 끊지 않는다)");
      }
      await pause(seed, 600);
      const disk = await db(seed);
      const mine = disk.intents.filter(i => i.tab === tab);
      const board = JSON.parse(disk.head.raw["sudoku.current"]).board;
      const landed = board[cell] !== "0";
      Object.assign(record, {
        head: `${disk.head.rev.n}:${disk.head.rev.tab === tab ? "this-tab" : "other"}`,
        landed,
        intents: mine.map(i => i.state),
      });
      // 꾸미지 않음 + 증거 보존: 숫자가 head에 있거나(그 기록은 committed로 남거나 정산 뒤 지워졌다), 없으면 pending 기록이 남아 있다
      if (!landed)
        assert.ok(
          mine.some(i => i.state === "pending"),
          `쓰이지 않은 작업의 pending 증거가 남는다: ${JSON.stringify(mine)}`
        );
      if (state === "E" || state === "F") assert.equal(landed, true, "이미 끝난 head 트랜잭션은 그대로 남는다");
      evidence(t, `settle-${state}-${exit}`, record);
    });

test("P2-6 C(BFCache): prepare 뒤 문서가 숨으면 head 단계는 재검증을 요구하며 멈추고, 돌아와 재검증해도 스스로 다시 돌지 않는다 — pending 증거는 남는다", async t => {
  const run = await suite.start(t, { mirror: true });
  const { seed, a, tab } = await popupIdb(run, "settle-C");
  await a.eval(() => window.__gate("prepare", "hold"));
  const cell = await typeDigit(a, "6", 4);
  await waitHeld(a, "prepare");
  const out = await EXITS.bfcache({ run, a });
  assert.equal(out.restored, true, "BFCache 복귀(표본)");
  await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
  const back = await a.eval(() => window.__n.length);
  await a.eval(() => window.__release("prepare"));
  await pause(a, 1500);
  const after = await since(a, back);
  assert.deepEqual(idbWrites(after), [], "prepare 뒤 쓰이지 않은 작업을 스스로 다시 돌리지 않는다");
  const pending = (await db(seed)).intents.filter(i => i.tab === tab && i.state === "pending");
  assert.equal(pending.length, 1, "pending 증거 하나");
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
  const kept = disk.intents.find(i => i.id === pending[0].id);
  assert.equal(ids.length, 1, "다시 저장은 작업 하나");
  assert.ok(!ids.includes(pending[0].id), "대체된 작업은 다시 돌지 않는다");
  assert.equal(kept?.state, "pending", "대체된 작업의 pending 증거는 그대로");
  assert.notEqual(JSON.parse(disk.head.raw["sudoku.current"]).board[cell], "0");
  evidence(t, "settle-C-bfcache", {
    restored: true,
    afterReturnWrites: 0,
    statusAfterReturn: { alert: shown.alert, actions: shown.actions },
    retriedOperations: ids.length,
    supersededPendingKept: kept?.state,
  });
});

test("CP-f 다시 열기 위험: 주인 없는 작업(즐겨찾기)이 진행 중인데 충돌로 다시 열기가 나올 때 위험을 0으로 말하지 않고, 읽기만으로 쓰기 0", async t => {
  const run = await suite.start(t, { mirror: true });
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
