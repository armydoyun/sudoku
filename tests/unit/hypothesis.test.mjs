// 가설(js/core/game.js, 설계 8-04의 단일 분기): 기준점과의 비교 · 확정·버리기와 되돌리기 · 저장 왕복과 손상된 값 · 지워지는 때.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createGame,
  discardHypothesis,
  endHypothesis,
  fillNotes,
  hasMoves,
  hasProgress,
  hypothesisCells,
  hypothesisChanged,
  paintCells,
  place,
  redo,
  restartGame,
  restoreCheckpoint,
  restoreDropped,
  restoreGame,
  saveCheckpoint,
  serializeGame,
  startHypothesis,
  toggleNote,
  undo,
  worthKeeping,
} from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";

const DIFFS = ["easy", "medium", "hard"];
/** @typedef {import("../../js/core/game.js").Game} Game */
const fresh = () => createGame(4242, "medium");
const blanks = (/** @type {Game} */ g) => g.puzzle.flatMap((d, i) => (d ? [] : [i]));
const saved = (/** @type {Game} */ g) => JSON.parse(JSON.stringify(serializeGame(g)));
const reopen = (/** @type {unknown} */ raw) => {
  const g = restoreGame(raw, DIFFS);
  assert.ok(g);
  return g;
};
const cells = (/** @type {Game} */ g) => [...hypothesisCells(g)].sort((a, b) => a - b);
const position = (/** @type {Game} */ g) =>
  structuredClone({ board: g.board, notes: g.notes, noteDefined: g.noteDefined, colors: g.colors });

/** 숫자·메모·색이 하나씩 있는 판에서 가설을 시작한다 */
const started = () => {
  const g = fresh();
  const at = blanks(g);
  place(g, at[0], g.solution[at[0]]);
  toggleNote(g, at[1], g.solution[at[1]]);
  paintCells(g, [at[0]], 2);
  const base = position(g);
  assert.equal(startHypothesis(g), true);
  return { g, at, base };
};

test("시작: 지금 판이 기준점이고, 이미 가설 중이면 기준점을 바꾸지 않는다", () => {
  const { g, at, base } = started();
  assert.deepEqual(g.hypothesis, base);
  assert.deepEqual(cells(g), []);
  assert.equal(hypothesisChanged(g), false);
  place(g, at[2], g.solution[at[2]]);
  assert.equal(startHypothesis(g), false);
  assert.deepEqual(g.hypothesis, base, "판을 바꿔도 기준점은 그대로다");
});

test("비교: 넣기·바꾸기·지우기·메모가 가설이고, 되돌려 기준점과 같아지면 아니다", () => {
  const { g, at } = started();
  const [kept, noted, a, b] = at;
  const history = g.history.length;
  place(g, a, g.solution[a]);
  toggleNote(g, b, g.solution[b]);
  toggleNote(g, noted, g.solution[noted]);
  place(g, kept, 0);
  assert.deepEqual(cells(g), [kept, noted, a, b]);
  while (g.history.length > history) undo(g);
  assert.deepEqual(cells(g), []);
  assert.equal(hypothesisChanged(g), false);
  // 시작 전까지 되돌려도 같은 비교를 쓴다(다시 하기도)
  undo(g);
  undo(g);
  assert.deepEqual(cells(g), [noted]);
  redo(g);
  assert.deepEqual(cells(g), []);
  assert.equal(hypothesisChanged(g), true, "색이 아직 다르다");
});

test("비교: 색칠만 다른 칸과 숫자 밑에 숨은 메모만 다른 칸은 색을 달리하지 않지만 버리면 돌아간다", () => {
  const { g, at, base } = started();
  paintCells(g, [at[0], at[3]], 5);
  g.notes[at[0]] = 1;
  g.noteDefined[at[0]] = 1;
  assert.deepEqual(cells(g), []);
  assert.equal(hypothesisChanged(g), true);
  assert.equal(discardHypothesis(g), true);
  assert.deepEqual(position(g), base);
});

test("버리기: 숫자·메모·색이 기준점으로 돌아가고 끝나며, 되돌리기 한 번으로 복구된다. 횟수는 그대로다", () => {
  const { g, at, base } = started();
  place(g, at[2], (g.solution[at[2]] % 9) + 1);
  place(g, at[3], g.solution[at[3]]);
  fillNotes(g);
  paintCells(g, [at[4]], 3);
  g.elapsed = 5000;
  g.hints = 2;
  const during = position(g);
  const steps = g.history.length;
  assert.equal(discardHypothesis(g), true);
  assert.deepEqual(position(g), base);
  assert.equal(g.hypothesis, undefined);
  assert.equal(g.history.length, steps + 1);
  assert.deepEqual([g.mistakes, g.hints, g.elapsed], [1, 2, 5000]);
  undo(g);
  assert.deepEqual(position(g), during, "한 번에 돌아온다");
  assert.equal(g.hypothesis, undefined, "가설 모드는 다시 켜지지 않는다");
  redo(g);
  assert.deepEqual(position(g), base);
});

test("버리기: 바뀐 것이 없으면 끝내기만 하고 되돌리기 기록과 다시 하기를 남겨 둔다", () => {
  const { g } = started();
  undo(g);
  redo(g);
  undo(g);
  g.hypothesis = position(g);
  const [past, future] = [g.history.length, g.future.length];
  assert.equal(discardHypothesis(g), false);
  assert.equal(g.hypothesis, undefined);
  assert.deepEqual([g.history.length, g.future.length], [past, future]);
  assert.equal(discardHypothesis(g), false, "가설이 아니면 아무것도 하지 않는다");
});

test("확정: 판과 되돌리기 기록은 그대로이고 가설만 끝난다", () => {
  const { g, at } = started();
  place(g, at[2], g.solution[at[2]]);
  const during = position(g);
  const steps = g.history.length;
  endHypothesis(g);
  assert.equal(g.hypothesis, undefined);
  assert.deepEqual(position(g), during);
  assert.equal(g.history.length, steps);
  assert.deepEqual(cells(g), []);
});

test("체크포인트와 따로다: 서로 덮지 않고, 가설 중 체크포인트로 돌아가도 기준점은 그대로다", () => {
  const { g, at, base } = started();
  place(g, at[2], g.solution[at[2]]);
  saveCheckpoint(g);
  const point = structuredClone(g.checkpoint);
  place(g, at[3], g.solution[at[3]]);
  assert.equal(restoreCheckpoint(g), true);
  assert.deepEqual(g.hypothesis, base);
  assert.deepEqual(cells(g), [at[2]]);
  discardHypothesis(g);
  assert.deepEqual(g.checkpoint, point);
});

test("저장 왕복: 기준점과 가설 칸이 그대로 이어지고, 이어서 버리면 기준점으로 간다", () => {
  const { g, at, base } = started();
  place(g, at[2], g.solution[at[2]]);
  toggleNote(g, at[1], (g.solution[at[1]] % 9) + 1, { autoClear: false });
  const raw = saved(g);
  assert.equal(raw.v, 4, "저장 버전은 그대로다");
  const back = reopen(raw);
  assert.deepEqual(back.hypothesis, base);
  assert.deepEqual(cells(back), cells(g));
  assert.deepEqual(restoreDropped(raw, back), []);
  assert.deepEqual(saved(back), raw);
  discardHypothesis(back);
  assert.deepEqual(position(back), base);
  assert.ok(!("hypothesis" in saved(back)));
});

test("예전 저장본은 가설 없이 열리고, 손상된 가설은 그 항목만 버리고 알린다", () => {
  const { g, at } = started();
  place(g, at[2], g.solution[at[2]]);
  saveCheckpoint(g);
  const raw = saved(g);
  const { hypothesis, ...old } = raw;
  const plain = reopen(old);
  assert.equal(plain.hypothesis, undefined);
  assert.deepEqual(restoreDropped(old, plain), []);

  const given = g.puzzle.findIndex(Boolean);
  const swapGiven = hypothesis.board.map((/** @type {number} */ d, /** @type {number} */ i) =>
    i === given ? (d % 9) + 1 : d
  );
  for (const [name, bad] of Object.entries({
    글: "x",
    참: true,
    "빈 객체": {},
    "짧은 판": { ...hypothesis, board: [1] },
    "주어진 숫자가 다름": { ...hypothesis, board: swapGiven },
    "없는 색": { ...hypothesis, colors: hypothesis.colors.map(() => 99) },
    "메모 아님": { ...hypothesis, notes: null },
  })) {
    const broken = { ...raw, hypothesis: bad };
    const back = reopen(broken);
    assert.equal(back.hypothesis, undefined, name);
    assert.deepEqual(restoreDropped(broken, back), ["hypothesis"], name);
    assert.deepEqual(saved(back), old, `${name}: 나머지는 그대로`);
  }
  const none = { ...raw, hypothesis: null };
  assert.deepEqual(restoreDropped(none, reopen(none)), []);
});

test("처음부터 다시(실패도 같은 길)는 가설을 지운다", () => {
  const { g, at } = started();
  place(g, at[2], g.solution[at[2]]);
  restartGame(g);
  assert.equal(g.hypothesis, undefined);
  assert.equal(hasProgress(g), false);
});

test("해법 연습에서는 시작되지 않고, 저장본에 끼어 있어도 읽지 않는다", () => {
  const g = createPractice("naked-single", 0);
  assert.equal(startHypothesis(g), false);
  assert.equal(g.hypothesis, undefined);
  const { hypothesis } = saved(started().g);
  const plain = saved(g);
  const back = restoreGame({ ...plain, hypothesis: { ...hypothesis, board: g.board } }, [...DIFFS, g.difficulty]);
  assert.ok(back);
  assert.equal(back.hypothesis, undefined);
});

test("손대지 않고 가설만 켠 판도 보관하지만, 연속 완료를 끊는 손댄 판으로 세지는 않는다", () => {
  const g = fresh();
  assert.equal(worthKeeping(g), false);
  startHypothesis(g);
  assert.equal(worthKeeping(g), true);
  assert.equal(hasMoves(g), false);
});
