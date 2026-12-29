import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SEED,
  applyHintStep,
  clearAllColors,
  clearAllNotes,
  blankCount,
  clearCells,
  createGame,
  digitCells,
  displayedNotes,
  logicalCandidates,
  noteDigits,
  paintCells,
  toggleNote,
  toggleNotes,
  emptyCount,
  errorCells,
  hasMoves,
  hasProgress,
  isSeed,
  legalCandidates,
  isComplete,
  activeMistakeLimit,
  outOfMistakes,
  place,
  redo,
  restartGame,
  restoreDropped,
  restoreGame,
  restoreCheckpoint,
  saveCheckpoint,
  serializeGame,
  setNotes,
  undo,
} from "../../js/core/game.js";
import { PEERS, canPlace } from "../../js/core/sudoku.js";
import { averageTime, breakStreak, normalizeRecords, recordWin, totalWins } from "../../js/core/records.js";
import { formatTime } from "../../js/core/time.js";

const DIFFS = ["easy", "medium", "hard", "expert"];
/** 자동 정리를 끈 보기: 지금 판에서 불가능한 숫자도 메모할 수 있다(아무 숫자나 메모하는 테스트용) */
const FREE = { autoClear: false };

test("퍼즐 번호는 1부터 MAX_SEED까지의 정수만", () => {
  for (const n of [1, 42, MAX_SEED]) assert.equal(isSeed(n), true, String(n));
  for (const n of [0, -1, 1.5, MAX_SEED + 1, NaN]) assert.equal(isSeed(n), false, String(n));
});

test("처음 빈칸 수는 넣은 숫자와 상관없이 그대로, 남은 칸만 준다", () => {
  const g = createGame(7, "easy");
  const blanks = g.puzzle.filter(d => d === 0).length;
  const empty = g.puzzle.indexOf(0);
  place(g, empty, g.solution[empty]);
  assert.equal(blankCount(g), blanks);
  assert.equal(emptyCount(g), blanks - 1);
});

test("손댄 판: 색칠만 하면 진행은 있지만 숫자·메모 조작은 없다", () => {
  const fresh = createGame(7, "easy");
  assert.equal(hasProgress(fresh), false);
  assert.equal(hasMoves(fresh), false);

  const painted = createGame(7, "easy");
  paintCells(painted, [0], 1);
  assert.equal(hasProgress(painted), true);
  assert.equal(hasMoves(painted), false, "색칠은 연속 완료에 영향을 주지 않는다");

  const moved = createGame(7, "easy");
  const empty = moved.puzzle.indexOf(0);
  toggleNote(moved, empty, 1, FREE);
  assert.equal(hasMoves(moved), true);
  undo(moved);
  assert.equal(hasMoves(moved), true, "되돌린 조작도 다시 할 수 있으니 손댄 것으로 본다");
  assert.equal(hasProgress(moved), true);

  const checkpointed = createGame(7, "easy");
  saveCheckpoint(checkpointed);
  assert.equal(hasProgress(checkpointed), true, "체크포인트만 있어도 보관한다");
});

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

test("힌트로 넣는 숫자는 이웃 메모 의도를 바꾸지 않고, 자동 정리 설정에 따라 가려 보일 뿐이다", () => {
  const g = createGame(7, "easy");
  const target = g.puzzle.indexOf(0);
  const digit = g.solution[target];
  const peer = PEERS[target].find(i => !g.puzzle[i] && canPlace(g.board, i, digit));
  assert.ok(toggleNote(g, peer, digit));
  const step = { placements: [[target, digit]], eliminations: [] };
  assert.ok(applyHintStep(g, step));
  assert.equal(g.history.at(-1)?.length, 1, "이웃 칸은 기록하지 않는다");
  assert.deepEqual(noteDigits(g.notes[peer]), [digit], "의도는 그대로");
  assert.deepEqual(noteDigits(displayedNotes(g, FREE)[peer]), [digit], "자동 정리를 끄면 보인다");
  assert.equal(displayedNotes(g)[peer], 0, "자동 정리가 켜져 있으면 가린다");
  undo(g);
  assert.deepEqual(noteDigits(displayedNotes(g)[peer]), [digit]);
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

test("다시 하기: 되돌린 조작을 순서대로 다시 하고, 새 조작을 하면 비운다", () => {
  const g = createGame(7, "easy");
  const [a, b] = g.puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
  assert.equal(redo(g), -1, "되돌린 것이 없으면 아무것도 하지 않는다");
  place(g, a, 1);
  toggleNote(g, b, 5, FREE);
  place(g, a, 3);
  const after = { board: g.board.slice(), notes: g.notes.slice() };
  undo(g);
  undo(g);
  undo(g);
  assert.equal(g.board[a], 0);
  assert.equal(g.future.length, 3);
  assert.equal(redo(g), a);
  assert.equal(g.board[a], 1);
  assert.equal(redo(g), b);
  assert.equal(noteDigits(g.notes[b]).join(), "5");
  assert.equal(redo(g), a);
  assert.deepEqual({ board: g.board, notes: g.notes }, after, "다시 하면 되돌리기 전과 같다");
  assert.equal(redo(g), -1);
  assert.equal(g.history.length, 3);
  undo(g);
  place(g, b, 4);
  assert.equal(g.future.length, 0, "새 조작을 하면 다시 할 수 없다");
  assert.equal(redo(g), -1);
});

test("다시 하기: 숫자를 넣고 되돌려도 이웃 메모 의도는 그대로이고, 실수 횟수는 늘지 않는다", () => {
  const g = createGame(7, "easy");
  const a = g.puzzle.indexOf(0);
  const peer = PEERS[a].find(p => g.puzzle[p] === 0);
  const wrong = g.solution[a] === 9 ? 8 : 9;
  toggleNote(g, peer, wrong, FREE);
  place(g, a, wrong);
  assert.deepEqual(noteDigits(g.notes[peer]), [wrong], "숫자를 넣어도 이웃 메모를 지우지 않는다");
  assert.equal(displayedNotes(g)[peer], 0, "자동 정리로 가려 보인다");
  assert.equal(g.mistakes, 1);
  undo(g);
  assert.deepEqual(noteDigits(displayedNotes(g, FREE)[peer]), [wrong]);
  redo(g);
  assert.equal(g.board[a], wrong);
  assert.deepEqual(noteDigits(g.notes[peer]), [wrong]);
  assert.equal(g.mistakes, 1);
});

test("숫자 현황: 숫자마다 놓인 칸(주어진 칸 포함), 넣고 지우면 따라 바뀐다", () => {
  const g = createGame(7, "easy");
  const before = digitCells(g);
  assert.deepEqual(before[0], []);
  for (let d = 1; d <= 9; d++)
    assert.deepEqual(
      before[d],
      g.puzzle.flatMap((v, i) => (v === d ? [i] : []))
    );
  const empty = g.puzzle.indexOf(0);
  const d = g.solution[empty];
  place(g, empty, d);
  assert.ok(digitCells(g)[d].includes(empty));
  // 정답을 다 넣으면 숫자마다 9칸
  g.solution.forEach((v, i) => place(g, i, v));
  for (let k = 1; k <= 9; k++) assert.equal(digitCells(g)[k].length, 9);
});

test("힌트 적용(확정 + 앞 단계 제거): 직접 정한 메모에서 빼고, 메모하지 않은 칸은 논리 후보를 먼저 적고, 한 번에 되돌린다", () => {
  const g = createGame(7, "easy");
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const [a, b] = empties;
  toggleNote(g, b, 4, FREE);
  toggleNote(g, b, 6, FREE);
  const before = { notes: g.notes.slice(), defined: g.noteDefined.slice() };
  const logical = logicalCandidates(g);
  // 후보가 둘 이상인 메모하지 않은 칸
  const c = /** @type {number} */ (empties.find(i => i !== a && i !== b && noteDigits(logical[i]).length >= 2));
  const [x] = noteDigits(logical[c]);
  const absent = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !(logical[c] & (1 << (d - 1))));
  const eliminations = [[b, 4], [b, 5], [c, x], [c, x], ...(absent ? [[c, absent]] : [])];
  assert.ok(applyHintStep(g, { placements: [[a, g.solution[a]]], eliminations }));
  assert.equal(g.mistakes, 0, "힌트로 넣은 숫자는 실수로 세지 않는다");
  assert.deepEqual(noteDigits(g.notes[b]), [6], "메모에 있던 4만 지운다");
  assert.equal(g.noteDefined[c], 1, "메모하지 않았던 칸은 논리 후보를 메모로 적은 뒤 지운다");
  assert.equal(g.notes[c], logical[c] & ~(1 << (x - 1)), "같은 제거는 한 번, 없던 후보는 그대로 없다");
  assert.equal(g.history.length, 3);
  undo(g);
  assert.deepEqual({ notes: g.notes, defined: g.noteDefined }, before, "아직 메모하지 않은 칸으로 돌아온다");
  assert.equal(g.board[a], 0);
});

test("칸 색칠: 주어진 칸을 포함한 여러 칸을 한 번에 되돌리고 저장 후 다시 한다", () => {
  const g = createGame(7, "easy");
  const given = g.puzzle.findIndex(Boolean);
  const empty = g.puzzle.indexOf(0);
  const value = g.solution[empty];
  toggleNote(g, empty, 3, FREE);
  place(g, empty, value);
  assert.equal(paintCells(g, [given, empty, given], 3, empty), true);
  assert.deepEqual([g.colors[given], g.colors[empty]], [3, 3]);
  assert.equal(g.history.length, 3);
  assert.equal(paintCells(g, [given], 3), false, "같은 색이면 바뀌지 않는다");
  assert.equal(paintCells(g, [empty], 7), false, "없는 색");
  assert.equal(paintCells(g, [99, -1], 2), false, "없는 칸");
  assert.equal(paintCells(g, [given], 0), true);
  assert.equal(undo(g), given);
  assert.equal(g.colors[given], 3);
  assert.equal(undo(g), empty);
  assert.deepEqual([g.colors[given], g.colors[empty]], [0, 0]);
  assert.equal(g.board[empty], value);
  assert.deepEqual(noteDigits(g.notes[empty]), [3]);

  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS);
  assert.ok(back);
  assert.equal(redo(back), empty);
  assert.deepEqual([back.colors[given], back.colors[empty]], [3, 3]);
  assert.equal(redo(back), given);
  assert.deepEqual([back.colors[given], back.colors[empty]], [0, 3]);
  assert.equal(undo(back), given);
  assert.equal(undo(back), empty);
  assert.equal(undo(back), empty, "색칠과 숫자 입력은 같은 시간순으로 기록한다");
  assert.equal(back.board[empty], 0);
  assert.equal(paintCells(back, [empty], 2), true);
  assert.equal(redo(back), -1, "새로 칠하면 다시 하기 기록을 비운다");
  assert.deepEqual(restoreGame({ ...serializeGame(g), colors: "9".repeat(81) }, DIFFS)?.colors, Array(81).fill(0));
});

test("메모 전용 지우기: 선택한 빈칸의 후보만 한 번에 지우고 숫자와 숨은 메모는 보존한다", () => {
  const g = createGame(7, "easy");
  const [filled, first, second] = g.puzzle.flatMap((digit, i) => (digit ? [] : [i]));
  const given = g.puzzle.findIndex(Boolean);
  toggleNote(g, filled, 3, FREE);
  place(g, filled, g.solution[filled]);
  toggleNote(g, first, 4, FREE);
  toggleNote(g, second, 6, FREE);
  assert.equal(clearCells(g, [filled, given], filled, { notesOnly: true }), false);
  assert.equal(clearCells(g, [filled, first, second, given], second, { notesOnly: true }), true);
  assert.equal(g.board[filled], g.solution[filled]);
  assert.deepEqual(noteDigits(g.notes[filled]), [3]);
  assert.deepEqual([g.notes[first], g.notes[second]], [0, 0]);
  assert.deepEqual([g.noteDefined[first], g.noteDefined[second]], [1, 1], "일부러 비운 칸으로 남는다");
  assert.equal(undo(g), second);
  assert.deepEqual([noteDigits(g.notes[first]), noteDigits(g.notes[second])], [[4], [6]]);
});

test("체크포인트는 저장 후에도 같은 칸의 숫자·후보·색을 복원하고 복원 자체도 되돌린다", () => {
  const g = createGame(7, "easy");
  const target = g.puzzle.indexOf(0);
  const digit = g.solution[target];
  toggleNote(g, target, digit);
  paintCells(g, [target], 1);
  saveCheckpoint(g);
  place(g, target, digit);
  paintCells(g, [target], 2);
  g.hints = 1;
  const restored = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS);
  assert.ok(restored && restoreCheckpoint(restored));
  assert.deepEqual([restored.board[target], restored.colors[target], restored.hints], [0, 1, 1]);
  assert.deepEqual(noteDigits(restored.notes[target]), [digit]);
  assert.equal(restored.noteDefined[target], 1);
  undo(restored);
  assert.deepEqual([restored.board[target], restored.colors[target]], [digit, 2]);
  redo(restored);
  assert.deepEqual([restored.board[target], restored.colors[target]], [0, 1]);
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
  place(g, empty, 5);
  undo(g);
  g.elapsed = 12345;
  const raw = JSON.parse(JSON.stringify(serializeGame(g)));
  const back = restoreGame(raw, DIFFS);
  assert.ok(back);
  assert.deepEqual(back.board, g.board);
  assert.deepEqual(back.history, g.history);
  assert.deepEqual(back.future, g.future);
  assert.deepEqual(back.rating, g.rating, "난이도(가장 어려운 등급의 횟수 포함)도 남는다");
  assert.ok(back.rating?.counts && Object.keys(back.rating.counts).length > 0, "해법마다 쓴 횟수도 남는다");
  assert.equal(
    restoreGame({ ...raw, rating: { ...raw.rating, counts: { "x-wing": -1, "<b>": 2 } } }, DIFFS)?.rating?.counts,
    null,
    "모양이 틀린 횟수는 버린다"
  );
  assert.ok(Number.isInteger(g.rating?.hardCount));
  assert.equal(
    restoreGame({ ...raw, rating: { tier: 2, score: 9, hardest: "pointing" } }, DIFFS)?.rating?.hardCount,
    null,
    "예전 저장본"
  );
  assert.equal(redo(back), empty, "복원한 판에서도 다시 하기가 된다");
  assert.equal(back.board[empty], 5);
  assert.equal(back.elapsed, 12345);
  assert.equal(back.mistakes, g.mistakes);

  assert.equal(restoreGame(null, DIFFS), null);
  assert.equal(restoreGame({ ...raw, v: 5 }, DIFFS), null, "모르는(더 새로운) 버전은 열지 않는다");
  assert.equal(restoreGame({ ...raw, difficulty: "nightmare" }, DIFFS), null);
  assert.equal(restoreGame({ ...raw, board: "1".repeat(81) }, DIFFS), null, "주어진 칸이 다르면 버린다");
  assert.equal(restoreGame({ ...raw, seed: -1 }, DIFFS), null);
  assert.deepEqual(restoreGame({ ...raw, history: [[0, 99], "x"] }, DIFFS)?.history, []);
  assert.deepEqual(restoreGame({ ...raw, future: [[0, 99], "x"] }, DIFFS)?.future, []);
  assert.deepEqual(restoreGame({ ...raw, future: undefined }, DIFFS)?.future, [], "다시 하기가 없던 저장본도 열린다");
});

test("일부만 읽힌 저장본(DC-08): 고쳐 쓰면 사라질 부분을 알려 준다 — 원문을 따로 남길지 정하는 기준", () => {
  const g = createGame(99, "medium");
  const empty = g.puzzle.indexOf(0);
  place(g, empty, 4);
  g.attemptId = "a-1";
  const raw = JSON.parse(JSON.stringify(serializeGame(g)));
  const dropped = (/** @type {Record<string, unknown>} */ r) => {
    const back = restoreGame(r, DIFFS);
    assert.ok(back);
    return restoreDropped(r, back);
  };
  assert.deepEqual(dropped(raw), [], "온전한 저장본");
  assert.deepEqual(dropped({ ...raw, history: [[0, 99], "x"] }), ["history"]);
  assert.deepEqual(dropped({ ...raw, future: "x" }), ["future"]);
  assert.deepEqual(dropped({ ...raw, notes: [1, 2] }), ["notes"]);
  assert.deepEqual(dropped({ ...raw, colors: "9".repeat(81) }), ["colors"]);
  assert.deepEqual(dropped({ ...raw, attemptId: "bad id!" }), ["attemptId"]);
  assert.deepEqual(dropped({ ...raw, checkpoint: null }), [], "체크포인트가 없는 저장본");
  assert.deepEqual(dropped({ ...raw, future: undefined, colors: undefined }), [], "예전 저장본에 없던 칸");
});

test("기록: 첫 완료와 더 빠른 완료만 최고 기록이 된다", () => {
  const records = normalizeRecords(null, DIFFS);
  let r = recordWin(records, "easy", 90_000);
  assert.equal(r.isBest, true);
  assert.equal(r.previous, null);
  r = recordWin(r.records, "easy", 95_000);
  assert.equal(r.isBest, false);
  r = recordWin(r.records, "easy", 80_000);
  assert.equal(r.isBest, true);
  assert.equal(r.previous, 90_000);
  assert.equal(r.records.levels.easy.best, 80_000);
  assert.equal(r.records.levels.easy.wins, 3);
  assert.equal(averageTime(r.records.levels.easy), (90_000 + 95_000 + 80_000) / 3);
  assert.deepEqual(records.levels.easy, normalizeRecords(null, DIFFS).levels.easy, "원본은 그대로");
});

test("기록: 힌트 없이 끝낸 판은 따로 최고 기록과 횟수를 남긴다", () => {
  let r = recordWin(normalizeRecords(null, DIFFS), "hard", 60_000, 2);
  assert.equal(r.clean, false);
  assert.equal(r.isCleanBest, false);
  assert.equal(r.records.levels.hard.cleanBest, null);
  r = recordWin(r.records, "hard", 70_000, 0);
  assert.equal(r.isBest, false, "전체 최고는 힌트 본 판이 그대로");
  assert.equal(r.isCleanBest, true);
  assert.equal(r.cleanPrevious, null);
  r = recordWin(r.records, "hard", 65_000, 0);
  assert.equal(r.isCleanBest, true);
  assert.equal(r.cleanPrevious, 70_000);
  assert.deepEqual(
    { ...r.records.levels.hard },
    { best: 60_000, cleanBest: 65_000, wins: 3, cleanWins: 2, perfectWins: 2, totalMs: 195_000, timed: 3 }
  );
});

test("기록: 연속 완료는 끝낼 때마다 늘고, 손댄 판을 버리면 끊긴다(최고 연속은 남는다)", () => {
  let records = normalizeRecords(null, DIFFS);
  for (const d of ["easy", "hard", "easy"]) records = recordWin(records, d, 1000).records;
  assert.deepEqual(records.streak, { current: 3, best: 3 });
  records = breakStreak(records);
  assert.deepEqual(records.streak, { current: 0, best: 3 });
  assert.equal(breakStreak(records), records, "이미 0이면 그대로");
  const r = recordWin(records, "medium", 1000);
  assert.equal(r.streak, 1);
  assert.equal(totalWins(r.records), 4);
});

test("기록: 예전 저장본({ 난이도: { best, wins } })과 잘못된 값도 읽는다", () => {
  const old = normalizeRecords({ easy: { best: 90_000, wins: 3 }, hard: { best: -1, wins: "x" }, junk: {} }, DIFFS);
  assert.deepEqual(old.levels.easy, {
    best: 90_000,
    cleanBest: null,
    wins: 3,
    cleanWins: 0,
    perfectWins: 0,
    totalMs: 0,
    timed: 0,
  });
  assert.equal(averageTime(old.levels.easy), null, "시간을 모르는 예전 완료는 평균에 넣지 않는다");
  assert.deepEqual(old.levels.hard, {
    best: null,
    cleanBest: null,
    wins: 0,
    cleanWins: 0,
    perfectWins: 0,
    totalMs: 0,
    timed: 0,
  });
  assert.ok(!("junk" in old.levels));
  assert.deepEqual(old.streak, { current: 0, best: 0 });
  // 예전 완료 3회 위에 새 완료: 평균은 새 완료만으로
  const next = recordWin(old, "easy", 60_000, 0).records;
  assert.equal(averageTime(next.levels.easy), 60_000);
  assert.equal(next.levels.easy.wins, 4);
  // 저장·복원(JSON)해도 같다
  assert.deepEqual(normalizeRecords(JSON.parse(JSON.stringify(next)), DIFFS), next);
  assert.deepEqual(
    normalizeRecords(
      {
        levels: { easy: { wins: 1, cleanWins: 5, perfectWins: 7, timed: 9, totalMs: 5 } },
        streak: { current: 4, best: 2 },
      },
      DIFFS
    ).levels.easy,
    { best: null, cleanBest: null, wins: 1, cleanWins: 1, perfectWins: 1, totalMs: 5, timed: 1 },
    "횟수는 완료 수를 넘지 않는다"
  );
});

test("시간 표시", () => {
  assert.equal(formatTime(0), "00:00");
  assert.equal(formatTime(61_999), "01:01");
  assert.equal(formatTime(3_600_000 + 5_000), "1:00:05");
  assert.equal(formatTime(-5), "00:00");
});

test("메모: 빈칸에서만 켜고 끄고, 되돌리기로 돌아온다", () => {
  const g = createGame(5, "medium");
  const empty = g.puzzle.indexOf(0);
  const given = g.puzzle.findIndex(d => d);
  assert.equal(toggleNote(g, given, 1), false, "주어진 칸에는 메모하지 않는다");
  assert.equal(toggleNote(g, empty, 0), false);
  assert.ok(toggleNote(g, empty, 3, FREE));
  assert.ok(toggleNote(g, empty, 7, FREE));
  assert.deepEqual(noteDigits(g.notes[empty]), [3, 7]);
  assert.ok(toggleNote(g, empty, 3, FREE));
  assert.deepEqual(noteDigits(g.notes[empty]), [7]);
  undo(g);
  assert.deepEqual(noteDigits(g.notes[empty]), [3, 7]);

  place(g, empty, 5);
  assert.equal(toggleNote(g, empty, 1), false, "숫자가 있는 칸에는 메모하지 않는다");
  assert.deepEqual(noteDigits(g.notes[empty]), [3, 7], "숫자 밑 메모는 남는다");
  place(g, empty, 0);
  assert.deepEqual(noteDigits(g.notes[empty]), [3, 7], "숫자를 지우면 메모가 다시 보인다");
  assert.ok(place(g, empty, 0), "숫자가 없으면 지우기는 메모를 지운다");
  assert.deepEqual([g.notes[empty], g.noteDefined[empty]], [0, 1], "일부러 비운 칸");
  assert.equal(place(g, empty, 0), false, "이미 비어 보이면 기록하지 않는다");
});

test("메모 자동 정리: 숫자를 넣으면 같은 줄·칸·상자 메모에서 그 숫자를 가리기만 하고, 지우면 다시 보인다", () => {
  const g = createGame(5, "medium");
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const target = empties[0];
  const v = g.solution[target];
  const peers = PEERS[target].filter(p => g.puzzle[p] === 0);
  const far = empties.find(i => i !== target && !PEERS[target].includes(i));
  for (const p of [...peers, far]) toggleNote(g, p, v, FREE);
  const before = { notes: g.notes.slice(), shown: displayedNotes(g) };

  place(g, target, v);
  assert.deepEqual(g.notes, before.notes, "메모 의도는 바꾸지 않는다");
  assert.equal(g.history.at(-1)?.length, 1, "숫자를 넣은 칸만 기록한다");
  const shown = displayedNotes(g);
  for (const p of peers) assert.equal(noteDigits(shown[p]).includes(v), false, `이웃 ${p}`);
  assert.equal(shown[far], before.shown[far], "이웃이 아닌 칸은 그대로");
  for (const p of peers) assert.ok(noteDigits(displayedNotes(g, FREE)[p]).includes(v), "끄면 가리지 않는다");
  place(g, target, 0);
  assert.deepEqual(displayedNotes(g), before.shown, "숫자를 지우면 다시 보인다");
});

test("메모는 저장·복원된다", () => {
  const g = createGame(8, "easy");
  const empty = g.puzzle.indexOf(0);
  toggleNote(g, empty, 2, FREE);
  toggleNote(g, empty, 9, FREE);
  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS);
  assert.deepEqual(back?.notes, g.notes);
  assert.deepEqual(back?.noteDefined, g.noteDefined);
  assert.deepEqual(back?.history, g.history);
  undo(/** @type {any} */ (back));
  assert.deepEqual(noteDigits(back?.notes[empty] ?? 0), [2]);
});

test("저장본: 퍼즐·난이도를 담고, 퍼즐이 망가졌으면 버린다", () => {
  const g = createGame(21, "hard");
  assert.ok(g.rating && g.rating.tier === 3);
  const raw = JSON.parse(JSON.stringify(serializeGame(g)));
  assert.equal(raw.v, 4);
  assert.equal(raw.puzzle, g.puzzle.join(""));
  const back = restoreGame(raw, DIFFS);
  assert.deepEqual(back?.puzzle, g.puzzle);
  assert.deepEqual(back?.solution, g.solution);
  assert.deepEqual(back?.rating, g.rating);
  // 해가 여럿인 퍼즐(힌트를 다 지움)은 버린다
  assert.equal(restoreGame({ ...raw, puzzle: "0".repeat(81), board: "0".repeat(81) }, DIFFS), null);
  // 예전 형식(v1·v2)은 더 읽지 않는다
  assert.equal(restoreGame({ ...raw, v: 2 }, DIFFS), null);
});

test("다중 선택 메모: 기준 셀과 상관없이 하나라도 없으면 모두에 넣고, 모두 보이면 모두에서 빼고, 한 번에 되돌린다", () => {
  const g = createGame(5, "medium");
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const [a, b, c] = empties;
  const given = g.puzzle.findIndex(d => d);
  const notes = (/** @type {number[]} */ list) => list.map(i => noteDigits(g.notes[i]));

  // a에만 4가 있다(혼합): 기준 셀이 a여도 없는 칸에 넣는다
  toggleNote(g, a, 4, FREE);
  assert.equal(toggleNotes(g, [a, b, c, given], 4, a, FREE), true);
  assert.deepEqual(notes([a, b, c]), [[4], [4], [4]]);
  assert.equal(g.notes[given], 0, "주어진 칸은 건드리지 않는다");
  assert.equal(g.history.at(-1)?.length, 2, "이미 있던 칸은 기록하지 않는다");

  // 모두 보이면 모두에서 뺀다(일부러 비운 칸이 된다)
  assert.equal(toggleNotes(g, [a, b, c], 4, b, FREE), true);
  assert.deepEqual(notes([a, b, c]), [[], [], []]);
  assert.deepEqual([g.noteDefined[a], g.noteDefined[b], g.noteDefined[c]], [1, 1, 1]);

  // 되돌리기 한 번으로 통째로 돌아오고 기준 셀(b)을 돌려준다
  assert.equal(undo(g), b);
  assert.deepEqual(notes([a, b, c]), [[4], [4], [4]]);

  // 명시적 제거: 일부 칸에만 있어도 넣지 않고 보이는 칸에서만 뺀다
  toggleNote(g, c, 4, FREE);
  assert.equal(setNotes(g, [a, b, c], 4, false, a, FREE), true);
  assert.deepEqual(notes([a, b, c]), [[], [], []]);
  assert.equal(g.history.at(-1)?.length, 2);
  assert.equal(setNotes(g, [a, b, c], 4, false, a, FREE), false, "뺄 것이 없으면 기록하지 않는다");
  undo(g);
  assert.deepEqual(notes([a, b, c]), [[4], [4], []]);

  // 기준 셀에 숫자가 있어도 같은 규칙(빈칸만 본다): b에만 있으니 c에 넣는다
  place(g, a, g.solution[a]);
  assert.equal(toggleNotes(g, [a, b, c], 4, a, FREE), true);
  assert.deepEqual(notes([b, c]), [[4], [4]]);
  assert.deepEqual(noteDigits(g.notes[a]), [4], "숫자 밑 메모는 그대로");
});

test("다중 선택 지우기: 숫자가 있으면 숫자를, 없으면 메모를 한 번에 지우고 한 번에 되돌린다", () => {
  const g = createGame(5, "medium");
  const [a, b, c] = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const given = g.puzzle.findIndex(d => d);
  place(g, a, g.solution[a]);
  toggleNote(g, b, 2, FREE);
  toggleNote(g, b, 7, FREE);

  assert.equal(clearCells(g, [a, b, c, given], b), true);
  assert.equal(g.board[a], 0);
  assert.equal(g.notes[b], 0);
  assert.equal(g.notes[c], 0);
  assert.equal(g.board[given], g.puzzle[given], "주어진 칸은 지우지 않는다");

  assert.equal(undo(g), b);
  assert.equal(g.board[a], g.solution[a]);
  assert.deepEqual(noteDigits(g.notes[b]), [2, 7]);
  assert.equal(clearCells(g, [c, given], c), false, "바뀌는 칸이 없으면 기록하지 않는다");
});

test("기록: 힌트도 실수도 없이 끝낸 판은 완벽한 판으로 센다", () => {
  let r = recordWin(normalizeRecords(null, DIFFS), "medium", 60_000, 0, 2);
  assert.equal(r.clean, true);
  assert.equal(r.perfect, false, "실수가 있으면 완벽한 판이 아니다");
  r = recordWin(r.records, "medium", 60_000, 1, 0);
  assert.equal(r.perfect, false, "힌트를 봤으면 완벽한 판이 아니다");
  r = recordWin(r.records, "medium", 60_000, 0, 0);
  assert.equal(r.perfect, true);
  assert.equal(r.records.levels.medium.perfectWins, 1);
  assert.equal(r.records.levels.medium.cleanWins, 2);
});

test("실수 제한: 정한 횟수에 닿으면 끝나고, 다시 풀면 처음 판으로 돌아간다", () => {
  const g = createGame(5, "medium");
  const empty = g.puzzle.indexOf(0);
  const wrong = g.solution[empty] === 9 ? 1 : g.solution[empty] + 1;
  assert.equal(outOfMistakes(g, 3), false);
  for (const d of [wrong, 0, wrong, 0, wrong]) place(g, empty, d);
  assert.equal(g.mistakes, 3);
  assert.equal(outOfMistakes(g, 0), false, "0은 제한 없음");
  assert.equal(outOfMistakes(g, 5), false);
  assert.equal(outOfMistakes(g, 3), true);
  // 이미 그만큼 틀린 판에는 걸리지 않고, 아직 남은 제한은 걸린다
  assert.deepEqual(
    [0, 3, 5].map(limit => activeMistakeLimit(g, limit)),
    [0, 0, 5]
  );
  g.elapsed = 5000;
  g.hints = 2;
  g.colors[empty] = 3;
  toggleNote(g, g.puzzle.indexOf(0, empty + 1), 4, FREE);
  restartGame(g);
  assert.deepEqual(g.board, g.puzzle);
  assert.deepEqual(g.notes, Array(81).fill(0));
  assert.deepEqual(g.noteDefined, Array(81).fill(0), "일반 판은 모든 칸이 아직 메모하지 않은 칸");
  assert.deepEqual(g.colors, Array(81).fill(0));
  assert.deepEqual([g.history, g.future, g.elapsed, g.mistakes, g.hints], [[], [], 0, 0, 0]);
});

// ---- S11 8-05·8-06: 색칠·메모 모두 지우기 ----
test("clearAllColors: 색만 지우고 되돌리기 한 번으로 돌아오며 색이 없으면 기록하지 않는다", () => {
  const g = createGame(7, "easy");
  assert.equal(clearAllColors(g), false);
  const blank = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  paintCells(g, [blank[0], blank[1], g.puzzle.findIndex(Boolean)], 2);
  place(g, blank[2], 1);
  const board = [...g.board];
  const depth = g.history.length;
  assert.equal(clearAllColors(g), true);
  assert.ok(g.colors.every(c => c === 0));
  assert.deepEqual(g.board, board);
  assert.equal(g.history.length, depth + 1);
  undo(g);
  assert.equal(g.colors.filter(Boolean).length, 3);
});

test("clearAllNotes: 숨은 메모까지 일부러 비운 상태로, 숫자·색은 그대로, 되돌리기 한 번", () => {
  const g = createGame(7, "easy");
  const blank = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  assert.ok(toggleNote(g, blank[0], noteDigits(legalCandidates(g)[blank[0]])[0]));
  place(g, blank[1], 1); // 숫자를 채운 칸
  paintCells(g, [blank[0]], 3);
  const board = [...g.board];
  assert.equal(clearAllNotes(g), true);
  assert.deepEqual(g.board, board);
  assert.equal(g.colors[blank[0]], 3);
  for (const i of blank) {
    assert.equal(g.notes[i], 0);
    assert.equal(g.noteDefined[i], 1, "자동 후보도 다시 나타나지 않는다");
  }
  for (let i = 0; i < 81; i++) if (g.puzzle[i]) assert.equal(g.noteDefined[i], 0, "주어진 칸은 건드리지 않는다");
  assert.equal(clearAllNotes(g), false, "이미 모두 비었으면 기록하지 않는다");
  undo(g);
  assert.equal(g.noteDefined[blank[0]], 1);
  assert.notEqual(g.notes[blank[0]], 0);
  assert.equal(g.noteDefined[blank[2]], 0);
});

test("clearAllNotes: 해법 연습 판은 시작 후보를 지키려 바꾸지 않는다", () => {
  const g = createGame(7, "easy");
  g.practiceCandidates = g.board.map(() => 0b111111111);
  assert.equal(clearAllNotes(g), false);
});
