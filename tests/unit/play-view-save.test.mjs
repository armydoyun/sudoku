// 탐색 맥락 지연 저장(js/ui/play-view-save.js): 600ms 대기·마지막 저장 맥락 비교·판 동일성·편집/완료 차단·대기 취소의 계약.
// 가짜 타이머(node:test mock.timers)로 시각을 직접 흘린다 — 실제 대기·재시도 없음
import { test as nodeTest, mock } from "node:test";
import assert from "node:assert/strict";
import { VIEW_SAVE_DELAY, createViewSave } from "../../js/ui/play-view-save.js";

/** 모든 시험을 가짜 setTimeout 안에서 돌린다 */
const test = (/** @type {string} */ name, /** @type {() => void} */ fn) =>
  nodeTest(name, () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      fn();
    } finally {
      mock.timers.reset();
    }
  });

/** 가짜 판·맥락·저장 기록. save는 game.js의 saveGame처럼 지금 판이면 stamp 뒤 onChange 순서로 남긴다 */
const setup = () => {
  const game = /** @type {any} */ ({ id: "a" });
  const state = {
    game: /** @type {any} */ (game),
    editing: false,
    finished: false,
    view: /** @type {any} */ ({ head: 3, selection: [3], mode: "value" }),
  };
  /** @type {string[]} */
  const log = [];
  const viewSave = createViewSave({
    capture: () => state.view,
    current: () => (state.game && !state.editing && !state.finished ? state.game : null),
    save: g => {
      if (g === state.game) viewSave.stamp(g);
      log.push(`save:${g.id}:${g.view?.head ?? "-"}`);
    },
  });
  return { game, state, log, viewSave };
};

test("기다리는 시간은 600ms: 멈춘 뒤 한 번만 저장하고, 다시 바뀌면 처음부터 기다린다", () => {
  assert.equal(VIEW_SAVE_DELAY, 600);
  const { state, log, viewSave } = setup();
  viewSave.mark();
  state.view = { ...state.view, head: 4, selection: [4] };
  viewSave.queue();
  mock.timers.tick(599);
  assert.deepEqual(log, [], "600ms 전에는 저장하지 않는다");
  state.view = { ...state.view, head: 5, selection: [5] };
  viewSave.queue();
  mock.timers.tick(599);
  assert.deepEqual(log, [], "다시 바뀌면 대기를 새로 시작한다");
  mock.timers.tick(1);
  assert.deepEqual(log, ["save:a:5"], "마지막 맥락으로 한 번");
  mock.timers.tick(5_000);
  assert.deepEqual(log, ["save:a:5"], "타이머는 하나만");
  viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(log, ["save:a:5"], "저장한 맥락과 같으면 다시 쓰지 않는다");
});

test("열면서 되돌린 맥락(mark)·판 저장(stamp)과 같은 맥락은 예약하지 않고, stamp는 기다리던 저장을 취소한다", () => {
  const { game, state, log, viewSave } = setup();
  viewSave.mark();
  viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(log, [], "열자마자 같은 맥락을 다시 쓰지 않는다");
  state.view = { ...state.view, head: 7, selection: [7] };
  viewSave.queue();
  mock.timers.tick(300);
  viewSave.stamp(game);
  assert.deepEqual(
    game.view,
    { ...state.view, multi: false, digitFocus: 0, strip: false, candidateMask: 0, activeColor: 0, activeDigit: 0 },
    "판에는 정규화한 맥락"
  );
  mock.timers.tick(1_000);
  assert.deepEqual(log, [], "판을 저장했으면 기다리던 맥락 저장은 버린다");
  viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(log, [], "방금 판에 적은 맥락과 같다");
});

test("정규화할 수 없는 맥락(기준 셀 없음)은 판에서 view를 지운다", () => {
  const { game, state, viewSave } = setup();
  game.view = { head: 1 };
  state.view = { head: -1, selection: [] };
  viewSave.stamp(game);
  assert.equal("view" in game, false);
});

test("기다리는 사이 판이 바뀌거나 편집·완료가 되면 저장하지 않고, 그 상태에서는 예약도 하지 않는다", () => {
  const { state, log, viewSave } = setup();
  viewSave.mark();
  state.view = { ...state.view, head: 8, selection: [8] };
  viewSave.queue();
  state.game = { id: "b" };
  mock.timers.tick(600);
  assert.deepEqual(log, [], "다른 판(Game 객체가 다르다)에는 쓰지 않는다");

  for (const key of /** @type {const} */ (["editing", "finished"])) {
    const s = setup();
    s.viewSave.mark();
    s.state.view = { ...s.state.view, head: 9, selection: [9] };
    s.viewSave.queue();
    s.state[key] = true;
    mock.timers.tick(600);
    assert.deepEqual(s.log, [], `${key}: 기다리는 사이 바뀌면 버린다`);
    s.viewSave.queue();
    s.state[key] = false;
    mock.timers.tick(600);
    assert.deepEqual(s.log, [], `${key}: 그 상태에서는 예약하지 않는다`);
  }
  const s = setup();
  s.state.game = null;
  s.viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(s.log, [], "판이 없으면 예약하지 않는다");
});

test("cancel은 기다리던 저장만 버린다(떠나기·새 판): 다음 변경은 다시 예약된다", () => {
  const { state, log, viewSave } = setup();
  viewSave.mark();
  state.view = { ...state.view, head: 10, selection: [10] };
  viewSave.queue();
  viewSave.cancel();
  mock.timers.tick(600);
  assert.deepEqual(log, []);
  viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(log, ["save:a:10"], "저장한 맥락은 그대로라 같은 변경을 다시 예약한다");
});

test("대기가 끝나면 save가 같은 판으로 불리고, save 안의 stamp가 맥락을 판에 적은 뒤 저장한다", () => {
  const { game, state, log, viewSave } = setup();
  viewSave.mark();
  state.view = { ...state.view, head: 11, selection: [2, 11] };
  viewSave.queue();
  mock.timers.tick(600);
  assert.deepEqual(log, ["save:a:11"], "save 기록 시점에 이미 판에 맥락이 적혀 있다");
  assert.deepEqual(game.view.selection, [2, 11], "선택 순서 그대로");
});
