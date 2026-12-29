import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTIONS,
  DEFAULT_KEYMAP,
  SLOTS,
  assignKey,
  clearKey,
  compileKeymap,
  isReserved,
  keyLabel,
  sanitizeKeymap,
} from "../../js/input/keymap.js";

test("기본 키 배치: 모든 동작에 키가 있고, 키가 겹치지 않으며, 고정 키를 쓰지 않는다", () => {
  const all = ACTIONS.flatMap(a => DEFAULT_KEYMAP[a.id]);
  for (const a of ACTIONS) assert.ok(DEFAULT_KEYMAP[a.id].length >= 1 && DEFAULT_KEYMAP[a.id].length <= SLOTS, a.id);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(all.filter(isReserved), []);
  assert.deepEqual(sanitizeKeymap(null), DEFAULT_KEYMAP);
});

test("고정 키: 숫자·Esc·Tab·Enter·조합 키는 배정할 수 없다", () => {
  for (const code of [
    "Digit1",
    "Digit0",
    "Numpad5",
    "Escape",
    "Tab",
    "Enter",
    "ShiftLeft",
    "ControlRight",
    "AltLeft",
    "MetaLeft",
  ])
    assert.ok(isReserved(code), code);
  for (const code of ["KeyQ", "Space", "ArrowUp", "Backspace", "F2"]) assert.equal(isReserved(code), false, code);
  const r = assignKey(DEFAULT_KEYMAP, "PAUSE", 0, "Digit5");
  assert.equal(r.rejected, true);
  assert.equal(r.keymap, DEFAULT_KEYMAP);
});

test("키를 배정하면 다른 동작에 있던 같은 키는 빠진다", () => {
  const r = assignKey(DEFAULT_KEYMAP, "PAUSE", 0, "KeyZ");
  assert.equal(r.movedFrom, "UNDO");
  assert.deepEqual(r.keymap.PAUSE, ["KeyZ"]);
  assert.deepEqual(r.keymap.UNDO, []);

  const second = assignKey(r.keymap, "PAUSE", 1, "KeyO");
  assert.deepEqual(second.keymap.PAUSE, ["KeyZ", "KeyO"]);
  assert.equal(second.movedFrom, null);

  // 같은 동작 안에서 자리 바꾸기
  const swap = assignKey(second.keymap, "PAUSE", 0, "KeyO");
  assert.deepEqual(swap.keymap.PAUSE, ["KeyO"]);
  assert.deepEqual(clearKey(DEFAULT_KEYMAP, "UP", 1).UP, ["ArrowUp"]);
});

test("저장된 키 배치는 믿지 않고 정리한다", () => {
  const km = sanitizeKeymap({
    UP: ["KeyI", "KeyI", "Digit3", "Escape"],
    DOWN: ["KeyI", "KeyK", "KeyJ"], // KeyI는 UP이 먼저 가져갔다
    NOTE: "KeyN",
    JUNK: ["KeyQ"],
  });
  assert.deepEqual(km.UP, ["KeyI"]);
  assert.deepEqual(km.DOWN, ["KeyK", "KeyJ"]);
  assert.deepEqual(km.NOTE, ["KeyN", "Space"], "모양이 틀리면 기본값");
  assert.deepEqual(km.PAUSE, ["KeyP"], "빠진 동작은 기본값");
  assert.ok(!("JUNK" in km));
});

test("다시 하기가 없던 저장본: 기본 키(Y)를 받되, 다른 동작이 이미 쓰면 비워 둔다", () => {
  const old = Object.fromEntries(Object.entries(DEFAULT_KEYMAP).filter(([id]) => id !== "REDO"));
  assert.deepEqual(sanitizeKeymap(old).REDO, ["KeyY"]);
  assert.deepEqual(sanitizeKeymap({ ...old, PAUSE: ["KeyY"] }).REDO, []);
});

test("가설이 없던 저장본: 기본 키(I)를 받되, 이미 I를 쓰는 사용자 배치는 그대로이고 가설만 비워 둔다", () => {
  const old = Object.fromEntries(Object.entries(DEFAULT_KEYMAP).filter(([id]) => id !== "HYPOTHESIS"));
  assert.deepEqual(sanitizeKeymap(old), DEFAULT_KEYMAP);
  const custom = { ...old, HINT: ["KeyI"], PAUSE: ["KeyP", "KeyL"] };
  const km = sanitizeKeymap(custom);
  assert.deepEqual(km.HYPOTHESIS, []);
  for (const [id, codes] of Object.entries(custom)) assert.deepEqual(km[/** @type {"UP"} */ (id)], codes, id);
  // 비워 둔 채로 저장했다 다시 읽어도 사용자 키를 가져가지 않는다
  assert.deepEqual(sanitizeKeymap(JSON.parse(JSON.stringify(km))), km);
});

test("키 코드 → 동작, 표시 이름", () => {
  const map = compileKeymap(DEFAULT_KEYMAP);
  assert.equal(map.get("KeyW"), "UP");
  assert.equal(map.get("Space"), "NOTE");
  assert.equal(map.get("KeyV"), "CANDIDATE_MAP");
  assert.equal(map.get("KeyT"), "TOOLS");
  assert.equal(map.get("Digit1"), undefined);
  assert.equal(keyLabel("KeyQ"), "Q");
  assert.equal(keyLabel("Delete"), "Del");
  assert.equal(keyLabel("Numpad7"), "Num 7");
});
