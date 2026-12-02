import { test } from "node:test";
import assert from "node:assert/strict";
import { CELLS, PEERS, canPlace, conflicts, formatBoard, isSolved, parseBoard, solve } from "../../js/core/sudoku.js";

// 잘 알려진 예제 퍼즐과 해
const PUZZLE = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
const SOLUTION = "534678912672195348198342567859761423426853791713924856961537284287419635345286179";

test("칸마다 이웃은 20개다", () => {
  assert.equal(PEERS.length, CELLS);
  for (const peers of PEERS) assert.equal(peers.length, 20);
});

test("parseBoard / formatBoard는 서로 되돌린다", () => {
  assert.equal(formatBoard(parseBoard(PUZZLE)), PUZZLE);
  assert.equal(formatBoard(parseBoard(PUZZLE.replace(/0/g, "."))), PUZZLE);
  assert.throws(() => parseBoard("123"));
});

test("예제 퍼즐을 풀고 해가 하나뿐이다", () => {
  const { count, solution } = solve(parseBoard(PUZZLE), { limit: 2 });
  assert.equal(count, 1);
  assert.equal(formatBoard(/** @type {number[]} */ (solution)), SOLUTION);
  assert.ok(isSolved(parseBoard(SOLUTION)));
});

test("겹치는 숫자를 찾는다", () => {
  const board = parseBoard(PUZZLE);
  assert.equal(conflicts(board).size, 0);
  assert.equal(canPlace(board, 2, 5), false); // 같은 행에 5
  assert.equal(canPlace(board, 2, 4), true);
  board[2] = 5;
  assert.deepEqual(
    [...conflicts(board)].sort((a, b) => a - b),
    [0, 2]
  );
  assert.equal(isSolved(board), false);
});

test("모순된 판은 해가 없다", () => {
  const board = parseBoard(PUZZLE);
  board[2] = 5;
  assert.equal(solve(board).count, 0);
});
