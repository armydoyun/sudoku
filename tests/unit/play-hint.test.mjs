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

const { applyHint, createHintSession } = await import("../../js/ui/play-hint.js");
const { clearAllNotes, createGame, isComplete, place, undo } = await import("../../js/core/game.js");
const { findHint, findNextStep } = await import("../../js/core/hint.js");
const { cellName } = await import("../../js/core/logic/grid.js");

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
/**
 * 요청을 끝까지 돌려 settle로 받은 결과. settle이 불리지 않으면(취소·더 새 요청) "dropped" — 시험에서만 쓰는 표시다.
 * settle은 많아야 한 번 불린다
 * @param {(g: any, fresh: () => boolean, settle: (o: any) => void) => Promise<void>} ask @param {any} game @param {() => boolean} fresh
 */
const run = async (ask, game, fresh) => {
  /** @type {any[]} */
  const got = [];
  await ask(game, fresh, outcome => got.push(outcome));
  assert.ok(got.length <= 1, "settle은 많아야 한 번");
  return got[0] ?? { status: "dropped" };
};

test("요청 하나: 번호를 받으면 찾는 중, 계산은 부를 때 맡기고, 찾으면 찾는 중을 지우고 힌트를 돌려준다", async () => {
  const { calls, request } = fakeRequest();
  const s = createHintSession({ request });
  const game = { id: "a" };
  const ask = s.begin("digit");
  assert.equal(s.finding, "digit");
  assert.equal(calls.length, 0, '"찾는 중"을 그리기 전에는 계산을 맡기지 않는다');
  const pending = run(ask, /** @type {any} */ (game), always);
  assert.deepEqual([calls.length, calls[0].type, calls[0].game], [1, "digit", game]);
  calls[0].resolve(HINT);
  assert.deepEqual(await pending, { status: "found", hint: HINT });
  assert.equal(s.finding, null);
  assert.equal(s.shown, null, "보이는 힌트는 부르는 쪽이 open으로 연다");
  // 힌트가 없으면 none(찾는 중만 지운다)
  const empty = run(s.begin("step"), /** @type {any} */ (game), always);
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
    const old = run(s.begin("digit"), game, () => (freshCalls++, true));
    const call = /** @type {any} */ (calls.at(-1));
    assert.equal(s.cancel(), true);
    assert.equal(call.signal.aborted, true, "Worker 계산을 멈춘다");
    assert.equal(s.finding, null);
    // 취소 뒤 새 요청이 진행 중일 때 앞 요청이 늦게 끝난다
    const next = run(s.begin("step"), game, always);
    settle(call);
    assert.deepEqual(await old, { status: "dropped" });
    assert.equal(freshCalls, 0, "번호가 다르면 판·상태 검사까지 가지 않는다");
    assert.equal(s.finding, "step", "새 요청의 찾는 중은 그대로");
    /** @type {any} */ (calls.at(-1)).resolve(OTHER);
    assert.deepEqual(await next, { status: "found", hint: OTHER });
  }
  // 새 요청 없이 닫기만 해도(힌트 닫기·숫자 넣기) 늦은 성공은 버린다 — 닫은 뒤 힌트가 뜨지 않는다
  const closed = run(s.begin("digit"), game, always);
  s.cancel();
  /** @type {any} */ (calls.at(-1)).resolve(HINT);
  assert.deepEqual(await closed, { status: "dropped" });
  assert.equal(s.finding, null);
  // 찾는 중이 아니면 취소할 것이 없다(끝난 요청의 신호도 건드리지 않는다)
  const done = run(s.begin("digit"), game, always);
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
    const first = run(s.begin("digit"), game, always);
    const second = run(s.begin("step"), game, always);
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
  const pending = run(s.begin("digit"), /** @type {any} */ ({}), fresh);
  state.game = "b";
  assert.equal(checks, 0, "응답 전에는 검사하지 않는다");
  calls[0].resolve(HINT);
  assert.deepEqual(await pending, { status: "none" });
  assert.equal(checks, 1);
  assert.equal(s.finding, null);
  // 실제 실패는 번호가 같으면 failed, 같은 번호의 AbortError는 실패가 아니다(dropped — 기존 계약 그대로 찾는 중을 지우지 않는다)
  const failing = run(s.begin("step"), /** @type {any} */ ({}), always);
  calls[1].reject(new Error("Worker 오류"));
  assert.deepEqual(await failing, { status: "failed" });
  assert.equal(s.finding, null);
  const aborted = run(s.begin("step"), /** @type {any} */ ({}), always);
  calls[2].reject(abortError());
  assert.deepEqual(await aborted, { status: "dropped" });
  assert.equal(s.finding, "step");
});

const ALL_CELLS = Array.from({ length: 81 }, (_, i) => i);
/** depth번 마이크로태스크를 건너뛴 뒤 fn을 부른다(응답 직후 끼어드는 코드를 결정적으로 만든다) */
const afterMicrotasks = (/** @type {number} */ depth, /** @type {() => void} */ fn) => {
  let p = Promise.resolve();
  for (let i = 0; i < depth; i++) p = p.then(() => {});
  return p.then(fn);
};

test("검사와 반영 사이에 Promise 경계가 없다(검토 P1): 응답 직후 마이크로태스크로 끼어든 취소·새 요청·판 전환은 늦은 결과를 반영시키지 않는다", async () => {
  for (const action of ["cancel", "new request", "switch game"])
    for (let depth = -1; depth <= 6; depth++) {
      const { calls, request } = fakeRequest();
      const s = createHintSession({ request });
      let current = "A";
      /** @type {string[]} */
      const log = [];
      const act = () => {
        if (action === "cancel") log.push(s.cancel() ? "cancel" : "cancel (nothing to cancel)");
        else if (action === "new request") {
          s.begin("step");
          log.push("new request");
        } else {
          current = "B";
          log.push("switch game");
        }
      };
      const flow = s.begin("digit")(
        /** @type {any} */ ("A"),
        () => current === "A",
        outcome => log.push(outcome.status)
      );
      // depth -1: 응답 전에 끝난 행동(기존 계약) · 0 이상: 응답을 받은 같은 작업 안에서 depth번 뒤에 끼어든다
      if (depth < 0) act();
      calls[0].resolve(HINT);
      await Promise.all([flow, depth < 0 ? null : afterMicrotasks(depth, act)]);
      const where = `${action} @ microtask ${depth}`;
      if (depth < 0) assert.deepEqual(log, action === "switch game" ? ["switch game", "none"] : [action], where);
      // 검사·반영이 한 동기 구간이라 끼어든 행동은 늘 반영 뒤에 온다: 취소할 것이 없다는 답은 이미 반영(found)한 뒤에만 나오고,
      // 부르는 쪽은 그때 보이는 힌트를 닫으면 된다. 새 요청·판 전환 뒤에 앞 결과가 반영되는 순서는 없다
      else assert.deepEqual(log, ["found", action === "cancel" ? "cancel (nothing to cancel)" : action], where);
      assert.equal(s.finding, action === "new request" ? "step" : null, where);
    }
});

test("반영 중 예외(검토 P2): found 반영이 던지면 번호가 그대로일 때만 실패(failed)로 다시 알린다(기존 hintForward의 try 범위). failed 반영의 예외는 삼키지 않는다", async () => {
  const { calls, request } = fakeRequest();
  const s = createHintSession({ request });
  const game = /** @type {any} */ ({});
  const boom = new Error("그리기 실패");
  /** @type {string[]} */
  const seen = [];
  const throwing = s.begin("digit")(game, always, outcome => {
    seen.push(outcome.status);
    if (outcome.status === "found") throw boom;
  });
  calls[0].resolve(HINT);
  await throwing;
  assert.deepEqual(seen, ["found", "failed"], "실패 안내로 바꾼다");
  assert.equal(s.finding, null);
  // 반영하다 새 요청을 열고 던졌다: 번호가 달라졌으니 새 요청의 표시를 건드리지 않는다(기존 catch의 번호 검사)
  seen.length = 0;
  const replaced = s.begin("digit")(game, always, outcome => {
    seen.push(outcome.status);
    s.begin("step");
    throw boom;
  });
  calls[1].resolve(HINT);
  await replaced;
  assert.deepEqual(seen, ["found"]);
  assert.equal(s.finding, "step");
  // 실패를 알리다 던진 예외는 그대로 올라간다(기존 catch 안의 그리기 예외와 같다)
  const failing = s.begin("digit")(game, always, () => {
    throw boom;
  });
  /** @type {any} */ (calls.at(-1)).reject(new Error("Worker 오류"));
  await assert.rejects(failing, boom);
});

test("소유 경계(검토 P2): 넘긴 원본·읽은 값을 밖에서 바꿔도 세션 상태는 그대로다. core에서 빌린 hint·장면 그림은 얼리지 않는 같은 참조다", () => {
  const s = createHintSession({ request: fakeRequest().request });
  const visual = { units: [], cells: [3], cands: [], links: [] };
  const scene = /** @type {any} */ ({ step: { technique: "single" } });
  /** @type {any} */
  const state = {
    type: "step",
    hint: HINT,
    revision: "r1",
    frames: [
      { title: "a", text: "", visual, part: { title: "p", detail: "d" } },
      { title: "b", text: "", visual },
    ],
    groups: [{ title: "a", detail: "", start: 0, count: 2 }],
    staged: 0,
    scenes: [scene],
    view: { head: 5, selection: [5, 6] },
  };
  s.open(state);
  // 넘긴 쪽이 원본을 바꾼다
  state.view.selection.push(7);
  state.view.head = 1;
  state.frames[0].title = "x";
  state.frames[0].part.title = "x";
  state.frames.push({ title: "c", text: "", visual });
  state.groups[0].start = 9;
  state.scenes.length = 0;
  const shown = /** @type {any} */ (s.shown);
  assert.deepEqual(shown.view, { head: 5, selection: [5, 6] });
  assert.deepEqual(
    shown.frames.map((/** @type {any} */ f) => f.title),
    ["a", "b"]
  );
  assert.deepEqual(
    [shown.frames[0].part, shown.groups[0].start, shown.scenes],
    [{ title: "p", detail: "d" }, 0, [scene]]
  );
  // 읽은 쪽은 바꿀 수 없다(얕은 동결이 아니라 세션이 쥔 층마다 얼렸다)
  for (const mutate of [
    () => shown.view.selection.push(1),
    () => (shown.view.head = 0),
    () => shown.frames.push({}),
    () => (shown.frames[0].title = "x"),
    () => (shown.frames[0].part.detail = "x"),
    () => shown.groups.pop(),
    () => (shown.groups[0].count = 9),
    () => shown.scenes.push({}),
  ])
    assert.throws(mutate, TypeError);
  assert.deepEqual([shown.view.selection, shown.frames.length, shown.groups[0].count], [[5, 6], 2, 2]);
  // core에서 빌린 것은 복사·동결하지 않는다(읽기 전용 약속)
  assert.deepEqual(
    [shown.hint === HINT, shown.frames[0].visual === visual, shown.scenes[0] === scene],
    [true, true, true]
  );
  assert.deepEqual([Object.isFrozen(HINT), Object.isFrozen(visual), Object.isFrozen(scene)], [false, false, false]);
  // 장면을 옮겨도 같은 장면 배열(카드 측정 캐시가 정체로 비교한다)
  s.goTo(1);
  assert.equal(s.shown?.frames, shown.frames);
  // 다시 계획한 장면도 복사해 얼린다
  /** @type {any} */
  const plan = {
    frames: [{ title: "y", text: "", visual }],
    groups: [{ title: "y", detail: "", start: 0, count: 1 }],
    staged: 0,
  };
  s.replan(plan, 0);
  plan.frames[0].title = "z";
  plan.groups.length = 0;
  const replanned = /** @type {any} */ (s.shown);
  assert.deepEqual([replanned.frames[0].title, replanned.groups.length], ["y", 1]);
  assert.ok(
    Object.isFrozen(replanned.frames) && Object.isFrozen(replanned.frames[0]) && Object.isFrozen(replanned.groups)
  );
  // 흐린 칸: 넘긴 Set을 나중에 바꿔도 그대로, 밖으로는 칸마다 묻기만 한다
  const cells = new Set([1, 2]);
  s.ghost(cells);
  cells.add(3);
  cells.delete(1);
  assert.deepEqual(ALL_CELLS.filter(s.isGhosted), [1, 2]);
  assert.equal("ghosted" in s, false, "안의 Set을 내주는 조회가 없다");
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
  assert.deepEqual(ALL_CELLS.filter(s.isGhosted), [1, 2]);
  // 닫으면 직전 맥락을 돌려준다. view는 open이 복사해 얼려 쥐므로(검토 P2: 넘긴 원본을 바꿔도 세션이 오염되지 않는다) 같은 참조가 아니라
  // 같은 값·얼린 객체다 — 원본과의 분리는 "소유 경계" 시험이 따로 본다
  const closed = s.close();
  assert.deepEqual(closed, view);
  assert.ok(closed && Object.isFrozen(closed) && Object.isFrozen(closed.selection));
  assert.equal(s.shown, null);
  assert.deepEqual(ALL_CELLS.filter(s.isGhosted), []);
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
  const first = run(s.begin("digit"), game, fresh);
  const w = /** @type {FakeWorker} */ (FakeWorker.all.at(-1));
  assert.equal(w.sent.at(-1).task, "hint");
  assert.equal(s.cancel(), true);
  assert.deepEqual(await first, { status: "dropped" });
  assert.equal(w.terminated, true, "계산 중인 Worker를 끝낸다");
  const second = run(s.begin("step"), game, fresh);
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

/** 판의 숫자·메모·메모 의도와 되돌리기 기록 길이 */
const snapshot = (/** @type {any} */ game) => ({
  board: game.board.slice(),
  notes: game.notes.slice(),
  noteDefined: game.noteDefined.slice(),
});

test("적용(다음 한 수 후보 제거): 실제로 지운 후보만 세고, 메모하지 않았던 칸은 먼저 적었다고 알리며, 되돌리기 한 번에 모두 돌아간다", () => {
  const game = createGame(4242, "hard");
  // 제거만 하는 한 수 중 제거 칸이 둘 이상인 것까지 힌트를 따라간다
  /** @type {Hint | null} */
  let hint = null;
  for (let n = 0; n < 300 && !isComplete(game); n++) {
    const h = /** @type {Hint} */ (findNextStep(game));
    if (h.kind !== "next") break;
    const { placements, eliminations } = h.scene.step;
    if (!placements.length && new Set(eliminations.map(([c]) => c)).size >= 2) {
      hint = h;
      break;
    }
    if (placements.length) place(game, placements[0][0], placements[0][1]);
    else
      for (const [c, d] of eliminations) {
        if (!game.noteDefined[c]) {
          game.notes[c] = h.scene.cands[c];
          game.noteDefined[c] = 1;
        }
        game.notes[c] &= ~(1 << (d - 1));
      }
  }
  assert.ok(hint?.kind === "next");
  if (hint?.kind !== "next") return;
  const { eliminations } = hint.scene.step;
  const cells = [...new Set(eliminations.map(([c]) => c))];
  const [c0, d0] = eliminations[0];
  const c1 = /** @type {number} */ (cells.find(c => c !== c0));
  // c1 말고는 메모를 직접 적어 두고(힌트가 본 후보 그대로), c0에서는 지울 후보 하나를 미리 뺀다 → 그 후보는 세지 않는다
  game.noteDefined[c1] = 0;
  for (const c of cells)
    if (c !== c1) {
      game.notes[c] = hint.scene.cands[c];
      game.noteDefined[c] = 1;
    }
  game.notes[c0] &= ~(1 << (d0 - 1));
  const before = snapshot(game);
  const history = game.history.length;
  const removed = new Set(eliminations.map(([c, d]) => c * 10 + d)).size - 1;
  assert.equal(
    applyHint(game, hint, { practice: false }),
    `후보 ${removed}개를 지웠어요(메모하지 않았던 1칸은 지금 후보를 먼저 적었어요).`
  );
  for (const [c, d] of eliminations) assert.equal(game.notes[c] & (1 << (d - 1)), 0, "지운 후보");
  assert.equal(game.noteDefined[c1], 1, "메모하지 않았던 칸은 메모가 된다");
  assert.equal(game.history.length, history + 1, "한 조작");
  undo(game);
  assert.deepEqual(snapshot(game), before, "되돌리기 한 번");
  // 지울 후보가 모두 이미 메모에 없으면 그렇게 알린다
  for (const c of cells) {
    game.notes[c] = hint.scene.cands[c];
    game.noteDefined[c] = 1;
  }
  for (const [c, d] of eliminations) game.notes[c] &= ~(1 << (d - 1));
  assert.equal(applyHint(game, hint, { practice: false }), "지울 후보가 이미 메모에 없어요.");
});

test('적용(다음 숫자): 확정과 앞 단계 후보 제거를 한 번에, "앞 단계" 말로 알리고 되돌리기 한 번', () => {
  const game = createGame(4242, "hard");
  for (let n = 0; n < 81 && !isComplete(game); n++) {
    const h = /** @type {Hint} */ (findHint(game));
    if (h.kind === "step" && h.scenes.length > 1) break;
    if (h.kind === "step") place(game, h.cell, h.digit);
  }
  const hint = /** @type {Hint} */ (findHint(game));
  assert.ok(hint.kind === "step" && hint.scenes.length > 1);
  if (hint.kind !== "step") return;
  const before = snapshot(game);
  const history = game.history.length;
  const done = applyHint(game, hint, { practice: false });
  assert.match(
    done,
    new RegExp(`^넣었어요: ${cellName(hint.cell)} = ${hint.digit} · 앞 단계 후보 \\d+개도 메모에서 지웠어요`)
  );
  assert.equal(game.board[hint.cell], hint.digit);
  assert.equal(game.history.length, history + 1, "확정과 제거가 한 조작");
  undo(game);
  assert.deepEqual(snapshot(game), before);
  // 답 보기는 확정만
  const reveal = applyHint(game, { kind: "reveal", cell: hint.cell, digit: hint.digit }, { practice: false });
  assert.equal(reveal, `넣었어요: ${cellName(hint.cell)} = ${hint.digit}`);
});

test('적용(틀린 숫자·메모 확인·비운 메모): 연습이면 "입력한" 숫자, 비운 메모는 해제, 모두 되돌리기 한 번', () => {
  for (const practice of [false, true]) {
    const game = createGame(7, "medium");
    const blanks = game.puzzle.flatMap((d, i) => (d ? [] : [i]));
    for (const i of blanks.slice(0, 2)) place(game, i, (game.solution[i] % 9) + 1);
    const mistake = /** @type {Hint} */ (findHint(game));
    assert.equal(mistake.kind, "mistake");
    const before = snapshot(game);
    assert.equal(
      applyHint(game, mistake, { practice }),
      `${practice ? "입력한" : "틀린"} 숫자를 지웠어요: ${blanks.slice(0, 2).map(cellName).join(", ")}`
    );
    assert.deepEqual(
      blanks.slice(0, 2).map(i => game.board[i]),
      [0, 0]
    );
    undo(game);
    assert.deepEqual(snapshot(game), before, "두 칸이 한 조작");
  }
  const game = createGame(4242, "medium");
  clearAllNotes(game);
  const cleared = /** @type {Hint} */ (findHint(game));
  assert.equal(cleared.kind === "notes" && cleared.cleared, true);
  const before = snapshot(game);
  assert.equal(
    applyHint(game, cleared, { practice: false }),
    "빈칸의 메모를 해제했어요. 힌트를 다시 누르면 이어서 알려 줘요."
  );
  assert.ok(
    game.puzzle.every((d, i) => d || game.noteDefined[i] === 0),
    "빈칸은 아직 메모하지 않은 칸"
  );
  undo(game);
  assert.deepEqual(snapshot(game), before);
  const cell = game.puzzle.indexOf(0);
  assert.equal(
    applyHint(game, { kind: "notes", cells: [cell] }, { practice: false }),
    `메모를 다시 채웠어요: ${cellName(cell)}`
  );
});

test("고른 칸 요청: 요청을 연 순간의 칸이 계산에 그대로 가고, 더 새 요청이 있으면 앞 결과는 버린다", async () => {
  /** @type {Array<{ type: string, cell?: number, resolve: (h: Hint) => void }>} */
  const calls = [];
  const s = createHintSession({
    request: (type, _game, _signal, cell) => new Promise(resolve => calls.push({ type, cell, resolve })),
  });
  const game = /** @type {any} */ ({ id: "a" });
  const first = run(s.begin("cell", 5), game, always);
  const second = run(s.begin("cell", 9), game, always);
  assert.deepEqual(
    calls.map(c => [c.type, c.cell]),
    [
      ["cell", 5],
      ["cell", 9],
    ]
  );
  calls[0].resolve({ kind: "wait", cell: 5 });
  assert.equal((await first).status, "dropped");
  assert.equal(s.finding, "cell");
  calls[1].resolve({ kind: "wait", cell: 9 });
  assert.deepEqual(await second, { status: "found", hint: { kind: "wait", cell: 9 } });
  assert.equal(s.finding, null);
});

test("고른 칸의 '아직' 안내는 적용해도 판을 바꾸지 않는다", () => {
  const g = createGame(4242, "medium");
  const before = structuredClone(g);
  assert.equal(applyHint(g, { kind: "wait", cell: g.board.indexOf(0) }, { practice: false }), "");
  assert.deepEqual(g, before);
});
