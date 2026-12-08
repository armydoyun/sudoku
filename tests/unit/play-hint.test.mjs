// 힌트 세션(js/ui/play-hint.js, AICO-04C C2): 요청 번호·취소·늦은 응답·요청 경쟁·다른 판 전환·실패와 보이는 힌트·횟수 집계의 계약.
// 계산은 손으로 끝내는 가짜 요청으로 순서를 정확히 만든다. 마지막 시험만 실제 Worker 연결(js/app/generate-client.js)을 가짜 Worker로 본다.
// 가짜 Worker는 모듈을 읽기 전에 깔아야 하므로 모듈은 아래에서 import()한다
import { test } from "node:test";
import assert from "node:assert/strict";

class FakeWorker {
  /** @type {FakeWorker[]} */
  static all = [];
  constructor(/** @type {unknown} */ url) {
    this.url = String(url);
    /** @type {any[]} */
    this.sent = [];
    this.terminated = false;
    /** @type {((e: { data: unknown }) => void) | null} */
    this.onmessage = null;
    this.onerror = null;
    FakeWorker.all.push(this);
  }
  postMessage(/** @type {any} */ message) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  reply(/** @type {number} */ id, /** @type {unknown} */ result) {
    this.onmessage?.({ data: { id, result } });
  }
}
const g = /** @type {any} */ (globalThis);
g.Worker = FakeWorker;
g.__SUDOKU_BUNDLED__ = true;
g.__SUDOKU_GENERATOR__ = "/* worker source */";

const { createHintSession } = await import("../../js/ui/play-hint.js");
const { createGame } = await import("../../js/core/game.js");

/** @typedef {import("../../js/core/hint.js").Hint} Hint */
const abortError = () => Object.assign(new Error("취소"), { name: "AbortError" });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** 손으로 끝내는 가짜 계산: 부른 순서대로 calls에 남는다 */
const fakeRequest = () => {
  /** @type {Array<{ type: string, game: unknown, signal: AbortSignal, resolve: (h: Hint | null) => void, reject: (e: unknown) => void }>} */
  const calls = [];
  /** @type {(type: "digit" | "step", game: any, signal: AbortSignal) => Promise<Hint | null>} */
  const request = (type, game, signal) =>
    new Promise((resolve, reject) => calls.push({ type, game, signal, resolve, reject }));
  return { calls, request };
};
/** @type {Hint} */
const HINT = { kind: "reveal", cell: 3, digit: 7 };
/** @type {Hint} */
const OTHER = { kind: "mistake", cells: [4] };
const always = () => true;

test("요청 하나: 번호를 받으면 찾는 중, 계산은 부를 때 맡기고, 찾으면 찾는 중을 지우고 힌트를 돌려준다", async () => {
  const { calls, request } = fakeRequest();
  const s = createHintSession({ request });
  const game = { id: "a" };
  const ask = s.begin("digit");
  assert.equal(s.finding, "digit");
  assert.equal(calls.length, 0, '"찾는 중"을 그리기 전에는 계산을 맡기지 않는다');
  const pending = ask(/** @type {any} */ (game), always);
  assert.deepEqual([calls.length, calls[0].type, calls[0].game], [1, "digit", game]);
  calls[0].resolve(HINT);
  assert.deepEqual(await pending, { status: "found", hint: HINT });
  assert.equal(s.finding, null);
  assert.equal(s.shown, null, "보이는 힌트는 부르는 쪽이 open으로 연다");
  // 힌트가 없으면 none(찾는 중만 지운다)
  const empty = s.begin("step")(/** @type {any} */ (game), always);
  calls[1].resolve(null);
  assert.deepEqual(await empty, { status: "none" });
  assert.equal(s.finding, null);
});

test("취소: 계산을 멈추고(신호) 번호를 올린다 — 늦은 성공·늦은 실패·AbortError 모두 버리고 새 요청을 건드리지 않는다", async () => {
  const { calls, request } = fakeRequest();
  const s = createHintSession({ request });
  const game = /** @type {any} */ ({});
  for (const settle of [
    (/** @type {any} */ c) => c.resolve(HINT),
    (/** @type {any} */ c) => c.reject(new Error("Worker 오류")),
    (/** @type {any} */ c) => c.reject(abortError()),
  ]) {
    let freshCalls = 0;
    const old = s.begin("digit")(game, () => (freshCalls++, true));
    const call = /** @type {any} */ (calls.at(-1));
    assert.equal(s.cancel(), true);
    assert.equal(call.signal.aborted, true, "Worker 계산을 멈춘다");
    assert.equal(s.finding, null);
    // 취소 뒤 새 요청이 진행 중일 때 앞 요청이 늦게 끝난다
    const next = s.begin("step")(game, always);
    settle(call);
    assert.deepEqual(await old, { status: "dropped" });
    assert.equal(freshCalls, 0, "번호가 다르면 판·상태 검사까지 가지 않는다");
    assert.equal(s.finding, "step", "새 요청의 찾는 중은 그대로");
    /** @type {any} */ (calls.at(-1)).resolve(OTHER);
    assert.deepEqual(await next, { status: "found", hint: OTHER });
  }
  // 새 요청 없이 닫기만 해도(힌트 닫기·숫자 넣기) 늦은 성공은 버린다 — 닫은 뒤 힌트가 뜨지 않는다
  const closed = s.begin("digit")(game, always);
  s.cancel();
  /** @type {any} */ (calls.at(-1)).resolve(HINT);
  assert.deepEqual(await closed, { status: "dropped" });
  assert.equal(s.finding, null);
  // 찾는 중이 아니면 취소할 것이 없다(끝난 요청의 신호도 건드리지 않는다)
  const done = s.begin("digit")(game, always);
  const last = /** @type {any} */ (calls.at(-1));
  last.resolve(HINT);
  await done;
  assert.equal(s.cancel(), false);
  assert.equal(last.signal.aborted, false);
});

test("요청 경쟁: 다른 종류를 새로 찾으면 앞 요청은 취소하지 않고(신호 그대로) 결과만 버린다 — 응답 순서가 뒤바뀌어도 같다", async () => {
  for (const order of ["old-first", "new-first"]) {
    const { calls, request } = fakeRequest();
    const s = createHintSession({ request });
    const game = /** @type {any} */ ({});
    const first = s.begin("digit")(game, always);
    const second = s.begin("step")(game, always);
    assert.equal(s.finding, "step");
    assert.equal(calls[0].signal.aborted, false, "앞 요청은 취소하지 않는다(기존 계약)");
    if (order === "old-first") {
      calls[0].resolve(HINT);
      assert.deepEqual(await first, { status: "dropped" });
      assert.equal(s.finding, "step", "늦은 앞 결과가 새 요청의 찾는 중을 지우지 않는다");
      calls[1].resolve(OTHER);
      assert.deepEqual(await second, { status: "found", hint: OTHER });
    } else {
      calls[1].resolve(OTHER);
      assert.deepEqual(await second, { status: "found", hint: OTHER });
      calls[0].reject(new Error("Worker 오류"));
      assert.deepEqual(await first, { status: "dropped" }, "늦은 실패도 버린다");
    }
    assert.equal(s.finding, null);
  }
});

test("다른 판·숫자·일시정지(판·상태 검사 실패): 번호가 같으면 찾는 중만 지우고(none), 판·상태 검사는 응답 뒤에 한 번", async () => {
  const { calls, request } = fakeRequest();
  const s = createHintSession({ request });
  const state = { game: "a", paused: false };
  let checks = 0;
  const fresh = () => (checks++, state.game === "a" && !state.paused);
  const pending = s.begin("digit")(/** @type {any} */ ({}), fresh);
  state.game = "b";
  assert.equal(checks, 0, "응답 전에는 검사하지 않는다");
  calls[0].resolve(HINT);
  assert.deepEqual(await pending, { status: "none" });
  assert.equal(checks, 1);
  assert.equal(s.finding, null);
  // 실제 실패는 번호가 같으면 failed, 같은 번호의 AbortError는 실패가 아니다(dropped — 기존 계약 그대로 찾는 중을 지우지 않는다)
  const failing = s.begin("step")(/** @type {any} */ ({}), always);
  calls[1].reject(new Error("Worker 오류"));
  assert.deepEqual(await failing, { status: "failed" });
  assert.equal(s.finding, null);
  const aborted = s.begin("step")(/** @type {any} */ ({}), always);
  calls[2].reject(abortError());
  assert.deepEqual(await aborted, { status: "dropped" });
  assert.equal(s.finding, "step");
});

/** 보이는 힌트 하나(장면 3개) */
const shownState = (/** @type {any} */ view) => ({
  type: /** @type {const} */ ("step"),
  hint: HINT,
  revision: "r1",
  frames: /** @type {any[]} */ ([{ title: "a" }, { title: "b" }, { title: "c" }]),
  groups: [{ title: "a", detail: "", start: 0, count: 3 }],
  staged: 0,
  scenes: [],
  view,
});

test("보이는 힌트: 얼린 객체로 열고, 장면·근거 보기·다시 계획은 명령으로만 바뀐다. 닫으면 직전 맥락을 돌려주고 흐린 칸을 비운다", () => {
  const s = createHintSession({ request: fakeRequest().request });
  // 힌트가 없으면 명령은 아무것도 하지 않는다
  s.goTo(2);
  s.showEvidence(false);
  s.replan({ frames: [], groups: [], staged: 0 }, 0);
  assert.equal(s.shown, null);
  assert.equal(s.close(), null);
  const view = /** @type {any} */ ({ head: 5, selection: [5, 6] });
  s.open(shownState(view));
  const opened = /** @type {any} */ (s.shown);
  assert.equal(opened.scene, 0);
  assert.equal(opened.showEvidence, true);
  assert.ok(Object.isFrozen(opened));
  assert.throws(() => {
    opened.scene = 2;
  }, TypeError);
  s.goTo(9);
  assert.equal(s.shown?.scene, 2, "마지막 장면까지만");
  s.goTo(-3);
  assert.equal(s.shown?.scene, 0, "처음 장면까지만");
  s.goTo(1);
  s.showEvidence(false);
  assert.deepEqual([s.shown?.scene, s.shown?.showEvidence, s.shown?.frames], [1, false, opened.frames]);
  const plan = { frames: /** @type {any[]} */ ([{ title: "x" }, { title: "y" }]), groups: [], staged: 1 };
  s.replan(plan, 1);
  assert.deepEqual(
    [s.shown?.frames, s.shown?.staged, s.shown?.scene, s.shown?.showEvidence, s.shown?.view],
    [plan.frames, 1, 1, false, view],
    "다시 계획해도 근거 보기·직전 맥락은 그대로"
  );
  assert.equal(opened.scene, 0, "앞서 읽은 객체는 바뀌지 않는다");
  s.ghost(new Set([1, 2]));
  assert.deepEqual([...s.ghosted], [1, 2]);
  assert.equal(s.close(), view);
  assert.equal(s.shown, null);
  assert.equal(s.ghosted.size, 0);
});

test("힌트 횟수: 같은 판 상태(revision)는 한 번만 세고, 판이 바뀌면(forget) 다시 센다 — 세지 않을 힌트는 부르는 쪽이 tally를 부르지 않는다", () => {
  const s = createHintSession({ request: fakeRequest().request });
  assert.equal(s.tally("r1"), true);
  assert.equal(s.tally("r1"), false, "같은 판에서 다시 열거나 종류를 바꿔도 세지 않는다");
  assert.equal(s.tally("r2"), true);
  assert.equal(s.tally("r1"), true, "판이 다시 바뀌면 센다(마지막 하나만 기억한다)");
  s.forget();
  assert.equal(s.tally("r1"), true);
  // 요청·취소·닫기는 센 상태를 건드리지 않는다
  s.begin("digit");
  s.cancel();
  s.close();
  assert.equal(s.tally("r1"), false);
});

test("실제 Worker 연결: 취소하면 계산 중인 Worker를 끝내고 결과는 버린다. 다음 요청은 새 Worker가 받는다", async () => {
  const s = createHintSession();
  const game = createGame(4242, "easy");
  const fresh = () => true;
  const first = s.begin("digit")(game, fresh);
  const w = /** @type {FakeWorker} */ (FakeWorker.all.at(-1));
  assert.equal(w.sent.at(-1).task, "hint");
  assert.equal(s.cancel(), true);
  assert.deepEqual(await first, { status: "dropped" });
  assert.equal(w.terminated, true, "계산 중인 Worker를 끝낸다");
  const second = s.begin("step")(game, fresh);
  const next = /** @type {FakeWorker} */ (FakeWorker.all.at(-1));
  assert.notEqual(next, w);
  assert.equal(next.sent.at(-1).task, "nextStep");
  // 끝낸 Worker의 늦은 답은 새 요청을 끝내지 않는다
  w.reply(next.sent.at(-1).id, HINT);
  await tick();
  assert.equal(s.finding, "step");
  next.reply(next.sent.at(-1).id, OTHER);
  assert.deepEqual(await second, { status: "found", hint: OTHER });
  assert.equal(s.finding, null);
});
