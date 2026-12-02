import { ALL_TECHNIQUE_BY_ID } from "./logic/extended.js";
import { createGame } from "./game.js";
import { samplePuzzle } from "./generator.js";
import { ALL, bit, createGrid, popcount } from "./logic/grid.js";
import { applyStep, nextStep } from "./logic/index.js";
import { PRACTICE_BOARDS } from "./practice-boards.js";
import { solve } from "./sudoku.js";

const TIER_DIFFICULTY = /** @type {const} */ (["easy", "medium", "hard", "expert"]);

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./hint.js").Hint} Hint */

/** 연습 시작 시점에 보이는 후보에서 목표 해법을 찾는다. @param {Game} game */
export const practiceScene = game => {
  if (!game.practice || !Object.hasOwn(ALL_TECHNIQUE_BY_ID, game.practice)) return null;
  const grid = createGrid(game.puzzle);
  if (game.practiceCandidates) grid.cands = game.practiceCandidates;
  const step = ALL_TECHNIQUE_BY_ID[game.practice].find(grid);
  return step ? { step, cands: grid.cands } : null;
};

/** 주어진 숫자와 이전 수를 재현해 해법 직전의 판을 얻는다. */
const checkpoint = (/** @type {import("./practice-boards.js").PracticeSource} */ source) => {
  if (typeof source === "string") {
    const puzzle = [...source].map(Number);
    const { solution, count } = solve(puzzle, { limit: 2 });
    return count === 1 && solution ? { puzzle, solution, candidates: null } : null;
  }
  const [index, moves, clues = 26, notes = []] = source;
  const { puzzle, solution } = samplePuzzle(index * 104729 + 13, clues);
  const grid = createGrid(puzzle);
  for (let i = 0; i < moves; i++) {
    const found = nextStep(grid);
    if (!found) return null;
    applyStep(grid, found.step);
  }
  for (const [cell, mask] of notes) grid.cands[cell] = mask;
  return { puzzle: grid.values, solution, candidates: grid.cands };
};

/**
 * 원본 예제를 순서대로 쓰고, 한 바퀴마다 숫자를 바꾼다. 번호는 이어하기 및 다음 예제 선택에 쓴다.
 * @param {string} id
 * @param {number} [sequence]
 */
export const createPractice = (id, sequence = 0) => {
  if (!Object.hasOwn(PRACTICE_BOARDS, id)) return null;
  const examples = PRACTICE_BOARDS[id];
  const start = checkpoint(examples[sequence % examples.length]);
  if (!start) return null;
  const offset = Math.floor(sequence / examples.length) % 9;
  const rotate = (/** @type {number} */ digit) => (digit ? ((digit - 1 + offset) % 9) + 1 : 0);
  const candidates = start.candidates?.map(mask => ((mask << offset) | (mask >>> (9 - offset))) & ALL) ?? null;
  const game = createGame(sequence, TIER_DIFFICULTY[ALL_TECHNIQUE_BY_ID[id].tier - 1], {
    puzzle: start.puzzle.map(rotate),
    solution: start.solution.map(rotate),
    practice: id,
    practiceCandidates: candidates,
  });
  const scene = practiceScene(game);
  if (!scene) return null;
  if (scene.step.eliminations.length || candidates) game.notes = scene.cands.slice();
  return game;
};

/**
 * 시작 판에서 선택한 해법으로 가능한 한 수와 비교한다.
 * 일부 후보만 지웠으면 그 제거를 포함하는 한 수로 힌트를 이어 간다.
 * @param {Game} game
 * @param {Scene} scene
 * @returns {{ complete: boolean, correction: Hint | null, alternative?: Scene }}
 */
export const practiceProgress = (game, { step, cands }) => {
  const technique = ALL_TECHNIQUE_BY_ID[step.technique];
  const grid = { values: game.puzzle, cands };
  /** @param {import("./logic/step.js").StepFilter} accept */
  const find = accept => (accept(step) ? step : technique.find(grid, accept));
  const entries = game.board.flatMap((value, cell) => (value && !game.puzzle[cell] ? [cell] : []));
  if (entries.length) {
    if (
      entries.length === 1 &&
      step.placements.length &&
      find(({ placements }) => placements.some(([cell, digit]) => cell === entries[0] && game.board[cell] === digit))
    )
      return { complete: true, correction: null };
    return { complete: false, correction: { kind: "mistake", cells: entries } };
  }
  if (step.placements.length) return { complete: false, correction: null };

  const removed = cands.map((mask, cell) => mask & ~game.notes[cell]);
  const count = removed.reduce((total, mask) => total + popcount(mask), 0);
  const added = game.notes.some((mask, cell) => mask & ~cands[cell]);
  if (!added && count) {
    /** @type {import("./logic/step.js").StepFilter} */
    const includesRemoved = ({ eliminations }) =>
      eliminations.filter(([cell, digit]) => removed[cell] & bit(digit)).length === count;
    if (find(effect => effect.eliminations.length === count && includesRemoved(effect)))
      return { complete: true, correction: null };
    const partial = find(includesRemoved);
    if (partial) return { complete: false, correction: null, alternative: { step: partial, cands } };
  }

  const expected = cands.slice();
  for (const [cell, digit] of step.eliminations) expected[cell] &= ~bit(digit);
  const changed = game.notes.flatMap((mask, cell) => (mask & ~cands[cell] || expected[cell] & ~mask ? [cell] : []));
  return { complete: false, correction: changed.length ? { kind: "notes", cells: changed } : null };
};
