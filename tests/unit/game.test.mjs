import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  emptyCount,
  errorCells,
  isComplete,
  place,
  restoreGame,
  serializeGame,
  undo,
} from "../../js/core/game.js";
import { canPlace } from "../../js/core/sudoku.js";
import { normalizeRecords, recordWin } from "../../js/core/records.js";
import { formatTime } from "../../js/core/time.js";

const DIFFS = ["easy", "medium", "hard"];

test("주어진 칸은 바꿀 수 없고, 빈칸은 넣고 지울 수 있다", () => {
  const g = createGame(7, "easy");
  const given = g.puzzle.findIndex(d => d);
  const empty = g.puzzle.indexOf(0);
  assert.equal(place(g, given, 1), false);
  assert.equal(place(g, empty, 10), false);
  assert.equal(place(g, empty, g.solution[empty]), true);
  assert.equal(place(g, empty, g.solution[empty]), false, "같은 값은 기록하지 않는다");
  assert.equal(place(g, empty, 0), true);
  assert.equal(g.board[empty], 0);
  assert.equal(g.history.length, 2);
});

test("되돌리기는 넣은 순서의 반대로 돌아간다", () => {
  const g = createGame(7, "easy");
  const [a, b] = g.puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
  place(g, a, 1);
  place(g, b, 2);
  place(g, a, 3);
  assert.equal(undo(g), a);
  assert.equal(g.board[a], 1);
  assert.equal(undo(g), b);
  assert.equal(undo(g), a);
  assert.equal(g.board[a], 0);
  assert.equal(undo(g), -1);
});

test("실수 표시: 겹치는 숫자 · 정답과 다른 숫자 · 끔", () => {
  const g = createGame(11, "medium");
  const empty = g.puzzle.indexOf(0);
  const row = Math.floor(empty / 9);
  const dup = g.puzzle.slice(row * 9, row * 9 + 9).find(d => d);
  place(g, empty, dup);
  assert.deepEqual([...errorCells(g, "conflicts")], [empty], "주어진 칸은 표시하지 않는다");
  assert.ok(errorCells(g, "wrong").has(empty));
  assert.equal(errorCells(g, "off").size, 0);
  assert.equal(g.mistakes, 1);

  // 겹치지는 않지만 정답과 다른 숫자: "wrong"만 잡는다
  const g2 = createGame(11, "medium");
  const [cell, value] = g2.puzzle
    .flatMap((d, k) => (d ? [] : [1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => [k, v])))
    .find(([k, v]) => v !== g2.solution[k] && canPlace(g2.board, k, v));
  place(g2, cell, value);
  assert.equal(errorCells(g2, "conflicts").size, 0);
  assert.ok(errorCells(g2, "wrong").has(cell));
});

test("정답을 다 채우면 완성", () => {
  const g = createGame(3, "hard");
  assert.equal(isComplete(g), false);
  g.puzzle.forEach((d, i) => d || place(g, i, g.solution[i]));
  assert.equal(emptyCount(g), 0);
  assert.equal(isComplete(g), true);
  assert.equal(g.mistakes, 0);
});

test("저장·복원하면 같은 판이 되고, 어긋난 저장본은 버린다", () => {
  const g = createGame(99, "medium");
  const empty = g.puzzle.indexOf(0);
  place(g, empty, 4);
  g.elapsed = 12345;
  const raw = JSON.parse(JSON.stringify(serializeGame(g)));
  const back = restoreGame(raw, DIFFS);
  assert.ok(back);
  assert.deepEqual(back.board, g.board);
  assert.deepEqual(back.history, g.history);
  assert.equal(back.elapsed, 12345);
  assert.equal(back.mistakes, g.mistakes);

  assert.equal(restoreGame(null, DIFFS), null);
  assert.equal(restoreGame({ ...raw, v: 2 }, DIFFS), null);
  assert.equal(restoreGame({ ...raw, difficulty: "nightmare" }, DIFFS), null);
  assert.equal(restoreGame({ ...raw, board: "1".repeat(81) }, DIFFS), null, "주어진 칸이 다르면 버린다");
  assert.equal(restoreGame({ ...raw, seed: -1 }, DIFFS), null);
  assert.deepEqual(restoreGame({ ...raw, history: [[0, 99], "x"] }, DIFFS)?.history, []);
});

test("기록: 첫 완료와 더 빠른 완료만 최고 기록이 된다", () => {
  let records = normalizeRecords({ easy: { best: -1, wins: "x" }, junk: {} }, DIFFS);
  assert.deepEqual(records, {
    easy: { best: null, wins: 0 },
    medium: { best: null, wins: 0 },
    hard: { best: null, wins: 0 },
  });
  let r = recordWin(records, "easy", 90_000);
  assert.equal(r.isBest, true);
  assert.equal(r.previous, null);
  r = recordWin(r.records, "easy", 95_000);
  assert.equal(r.isBest, false);
  r = recordWin(r.records, "easy", 80_000);
  assert.equal(r.isBest, true);
  assert.equal(r.previous, 90_000);
  assert.deepEqual(r.records.easy, { best: 80_000, wins: 3 });
  assert.deepEqual(records.easy, { best: null, wins: 0 }, "원본은 그대로");
});

test("시간 표시", () => {
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(61_999), "01:01");
  assert.equal(formatTime(3_600_000 + 5_000), "1:00:05");
  assert.equal(formatTime(-5), "00:00");
});
