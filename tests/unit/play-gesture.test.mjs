// 판 위 포인터 제스처와 키 해석(js/ui/play-gesture.js, AICO-04D D2): 끌기·click 막기·숫자 우선 탭의 시작·이어짐·끝·취소와
// 리스너 등록 순서, 키 배치 cache, 방향 이동. 판·창은 가짜 EventTarget, 선택 변경·render·포커스는 기록하는 콜백이다
import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as tick } from "node:timers/promises";
import { createGestures, keyActions, stepCell, TAP_MS, TAP_SLOP } from "../../js/ui/play-gesture.js";
import { ACTIONS, DEFAULT_KEYMAP } from "../../js/input/keymap.js";

/** 포인터 이벤트 흉내(Node의 Event에 좌표·포인터·시각을 붙인다) */
const ev = (/** @type {string} */ type, /** @type {Record<string, unknown>} */ props = {}) => {
  const e = new Event(type);
  for (const [k, v] of Object.entries({
    pointerId: 1,
    pointerType: "mouse",
    clientX: 0,
    clientY: 0,
    timeStamp: 0,
    ...props,
  }))
    Object.defineProperty(e, k, { value: v });
  return /** @type {PointerEvent} */ (/** @type {unknown} */ (e));
};
const GAME = /** @type {any} */ ({ id: "g" });

/** 리스너 등록을 적는 가짜 판·창 */
const target = (/** @type {string} */ name, /** @type {string[]} */ order) => {
  const t = new EventTarget();
  const add = t.addEventListener.bind(t);
  t.addEventListener = (type, fn, o) => {
    order.push(`${name}:${type}`);
    add(type, fn, o);
  };
  return t;
};

const setup = () => {
  /** @type {string[]} */
  const order = [];
  const board = target("board", order);
  const view = target("view", order);
  const env = { blocked: false, at: -1, head: 0, /** @type {Array<[string, number]>} */ log: [] };
  const g = createGestures({
    board,
    view,
    cellAt: () => env.at,
    blocked: () => env.blocked,
    extend: i => {
      env.log.push(["extend", i]);
      return i !== env.head;
    },
    release: toggle => env.log.push(["release", toggle]),
  });
  /** 칸 at에서 누른다(down → press) */
  const press = (
    /** @type {number} */ at,
    /** @type {Partial<{ drag: boolean, toggleOff: boolean, tap: any }>} */ o = {},
    props = {}
  ) => {
    const e = ev("pointerdown", props);
    g.down(e);
    g.press(e, at, { drag: true, toggleOff: false, tap: null, ...o });
  };
  return { board, view, env, g, order, press };
};

test("리스너: 판 pointermove → 창 pointerup·pointercancel(끌기) → 창 pointermove·pointerup·pointercancel·blur(탭), 한 번씩", () => {
  const { order } = setup();
  assert.deepEqual(order, [
    "board:pointermove",
    "view:pointerup",
    "view:pointercancel",
    "view:pointermove",
    "view:pointerup",
    "view:pointercancel",
    "view:blur",
  ]);
});

test("마우스 끌기: 다른 칸에 닿을 때만 더하고, 떼면 끝(빼기 없음)·뒤따르는 click 한 번만 막는다", async () => {
  const { board, view, env, g, press } = setup();
  press(0);
  env.at = 5;
  board.dispatchEvent(ev("pointermove"));
  env.at = -1;
  board.dispatchEvent(ev("pointermove"));
  env.at = 0;
  board.dispatchEvent(ev("pointermove")); // 기준 셀: extend가 false
  board.dispatchEvent(ev("pointermove", { pointerId: 2 })); // 다른 포인터는 무시
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log, [
    ["extend", 5],
    ["extend", 0],
    ["release", -1],
  ]);
  view.dispatchEvent(ev("pointerup"));
  assert.equal(env.log.length, 3, "끝난 끌기는 다시 끝나지 않는다");
  assert.deepEqual(
    g.click(),
    { tap: null, suppressed: true },
    "pointerdown에 따라오는 click은 선택을 다시 바꾸지 않는다"
  );
  assert.deepEqual(g.click(), { tap: null, suppressed: false }, "click 뒤에는 막기가 풀린다");
  press(3);
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log.pop(), ["release", -1], "새로 고른 칸은 끌지 않고 떼도 빼지 않는다");
  await tick(0);
  assert.equal(g.click().suppressed, false, "떼고 한 틱 뒤에는 막지 않는다");
});

test("이미 고른 칸(toggleOff): 끌지 않고 떼면 그 칸을 빼고, 끌었거나 취소면 빼지 않는다", () => {
  const { board, view, env, press } = setup();
  press(7, { toggleOff: true });
  view.dispatchEvent(ev("pointerup", { pointerId: 9 }));
  assert.deepEqual(env.log, [], "다른 포인터의 떼기는 무시");
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log.pop(), ["release", 7]);
  press(7, { toggleOff: true });
  env.at = 8;
  board.dispatchEvent(ev("pointermove"));
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log.pop(), ["release", -1], "끌었으면 빼기 없음");
  press(7, { toggleOff: true });
  env.at = 0;
  board.dispatchEvent(ev("pointermove")); // 기준 셀에 닿기만 하면 끈 것이 아니다
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log.pop(), ["release", 7]);
  press(7, { toggleOff: true });
  view.dispatchEvent(ev("pointercancel"));
  assert.deepEqual(env.log.pop(), ["release", -1], "pointercancel은 빼지 않고 끝낸다");
});

test("끌던 중 판 조작이 막히면(힌트·일시정지·완료) 끌기를 끊는다 — 뗄 때 아무것도 하지 않고 click 막기는 남는다", () => {
  const { board, view, env, g, press } = setup();
  press(1);
  env.blocked = true;
  env.at = 4;
  board.dispatchEvent(ev("pointermove"));
  env.blocked = false;
  board.dispatchEvent(ev("pointermove"));
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log, []);
  assert.equal(g.click().suppressed, true);
  // stopDrag(다중 선택 전환·완료·힌트·새 판)도 같다
  press(1);
  g.stopDrag();
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log, []);
  assert.equal(g.click().suppressed, true);
});

test("터치(끌기 없음): 끌지 않고, 같은 틱의 click만 막는다", async () => {
  const { board, view, env, g, press } = setup();
  press(2, { drag: false }, { pointerType: "touch" });
  assert.equal(g.pointer, "touch");
  env.at = 6;
  board.dispatchEvent(ev("pointermove"));
  view.dispatchEvent(ev("pointerup"));
  assert.deepEqual(env.log, []);
  assert.equal(g.click().suppressed, true);
  press(2, { drag: false }, { pointerType: "touch" });
  await tick(0);
  assert.equal(g.click().suppressed, false);
  press(2, { drag: false }, { pointerType: "pen" });
  assert.equal(g.pointer, "pen");
});

test("숫자 우선 탭: 같은 칸에서 시간·움직임 안에 떼야 released, 취소·창 떠남·새 누름·오른쪽 클릭은 잊는다", () => {
  const { view, env, g, press } = setup();
  const tapAt = (/** @type {Record<string, unknown>} */ up, before = () => {}) => {
    press(10, { drag: false, tap: { game: GAME, digit: 4 } }, { clientX: 100, clientY: 100, timeStamp: 1000 });
    before();
    env.at = 10;
    view.dispatchEvent(ev("pointerup", { clientX: 100, clientY: 100, timeStamp: 1000 + TAP_MS - 1, ...up }));
    return g.click().tap;
  };
  const ok = tapAt({});
  assert.deepEqual(ok, {
    game: GAME,
    pointer: 1,
    cell: 10,
    digit: 4,
    x: 100,
    y: 100,
    time: 1000,
    released: true,
  });
  assert.equal(g.click().tap, null, "꺼내면 비워진다");
  assert.equal(tapAt({ timeStamp: 1000 + TAP_MS }), null, "오래 누르면 아니다");
  assert.equal(
    tapAt({}, () => {
      env.at = 11;
      view.dispatchEvent(ev("pointerup", { timeStamp: 1001 }));
    }),
    null,
    "다른 칸에서 떼면 아니다"
  );
  assert.equal(
    tapAt({}, () => view.dispatchEvent(ev("pointermove", { clientX: 100 + TAP_SLOP, clientY: 100 }))).released,
    true,
    "움직임 한계 안"
  );
  assert.equal(
    tapAt({}, () => view.dispatchEvent(ev("pointermove", { clientX: 100 + TAP_SLOP + 1, clientY: 100 }))),
    null,
    "움직이면 아니다"
  );
  assert.equal(
    tapAt({}, () => view.dispatchEvent(ev("pointermove", { pointerId: 2, clientX: 500 }))).released,
    true,
    "다른 포인터의 움직임은 무시"
  );
  assert.equal(tapAt({ pointerId: 2 }).released, false, "다른 포인터의 떼기는 무시(released 아님)");
  for (const [why, cancel] of /** @type {Array<[string, () => void]>} */ ([
    ["pointercancel", () => view.dispatchEvent(ev("pointercancel"))],
    ["blur", () => view.dispatchEvent(ev("blur"))],
    ["새 누름", () => g.down(ev("pointerdown", { pointerId: 3 }))],
    ["forgetTap(오른쪽 클릭·일시정지·힌트)", () => g.forgetTap()],
  ]))
    assert.equal(tapAt({}, cancel), null, why);
});

test("키 배치 cache: 같은 키 배치 객체면 다시 만들지 않고, 설정이 바뀌면(다른 객체) 새로 만든다 — 모든 동작에 닿는다", () => {
  let keymap = structuredClone(DEFAULT_KEYMAP);
  const actionFor = keyActions(() => keymap);
  for (const { id } of ACTIONS) for (const code of DEFAULT_KEYMAP[id]) assert.equal(actionFor(code), id, code);
  assert.equal(actionFor("Digit1"), undefined, "숫자는 고정 키(배치 밖)");
  keymap.UNDO = ["KeyQ"];
  assert.equal(actionFor("KeyQ"), undefined, "같은 객체는 cache 그대로");
  keymap = { ...keymap };
  assert.equal(actionFor("KeyQ"), "UNDO");
  assert.equal(actionFor("KeyZ"), undefined);
});

test("방향 이동: 판 끝에서 반대쪽으로 돌고, 기준 셀이 없으면 첫 칸", () => {
  assert.equal(stepCell(40, "UP"), 31);
  assert.equal(stepCell(40, "DOWN"), 49);
  assert.equal(stepCell(40, "LEFT"), 39);
  assert.equal(stepCell(40, "RIGHT"), 41);
  assert.equal(stepCell(4, "UP"), 76);
  assert.equal(stepCell(76, "DOWN"), 4);
  assert.equal(stepCell(36, "LEFT"), 44);
  assert.equal(stepCell(44, "RIGHT"), 36);
  for (const a of ["UP", "DOWN", "LEFT", "RIGHT"]) assert.equal(stepCell(-1, a), 0, a);
});
