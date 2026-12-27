import { test } from "node:test";
import assert from "node:assert/strict";
import { completedUnits } from "../../js/core/units.js";

// 규칙에 맞는 정답 판
const solution = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  return ((r * 3 + Math.floor(r / 3) + (i % 9)) % 9) + 1;
});
/** 정답에서 고른 칸만 비우거나 바꾼 판 @param {Record<number, number>} [changes] */
const board = (changes = {}) => solution.map((d, i) => changes[i] ?? d);
const run = (before, after, mode = "conflicts") => completedUnits(before, after, { mode, solution });

test("한 번의 입력으로 행·열·상자가 함께 완성되면 모두 돌려준다", () => {
  assert.deepEqual(run(board({ 0: 0 }), board()), [0, 9, 18]);
});

test("이미 완성돼 있던 단위는 다시 내지 않는다", () => {
  // 0번 칸(1행·1열·1번 상자)만 새로 채운다. 2행 등 나머지 24개 단위는 전부터 완성
  assert.deepEqual(run(board({ 0: 0, 80: 0 }), board({ 80: 0 })), [0, 9, 18]);
  assert.deepEqual(run(board(), board()), []);
});

test("빈칸이 남았거나 겹치면 완성이 아니다", () => {
  assert.deepEqual(run(board({ 0: 0, 1: 0 }), board({ 1: 0 })), [9]);
  assert.deepEqual(run(board({ 0: 0 }), board({ 0: solution[1] })), []);
});

test("설정 세 값: 겹침 기준은 정답을 보지 않고, 정답 기준은 오답 칸이 있으면 내지 않고, 끔은 아무것도 내지 않는다", () => {
  // 1행의 두 칸을 맞바꾸면 1행은 겹침이 없지만 정답과 다르다
  const swapped = { 0: solution[1], 1: solution[0] };
  const before = board({ ...swapped, 0: 0 });
  const after = board(swapped);
  assert.deepEqual(run(before, after, "conflicts"), [0, 18]);
  assert.deepEqual(run(before, after, "wrong"), []);
  assert.deepEqual(run(board({ 0: 0 }), board(), "wrong"), [0, 9, 18]);
  assert.deepEqual(run(board({ 0: 0 }), board(), "off"), []);
});
