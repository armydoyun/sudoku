import { createGame } from "./game.js";
import { bit, createGrid } from "./logic/grid.js";
import { TECHNIQUE_BY_ID } from "./logic/index.js";
import { solve } from "./sudoku.js";

/** @type {ReadonlyArray<{ id: string, difficulty: import("./generator.js").Level, board: string }>} */
export const EXERCISES = Object.freeze([
  {
    id: "hidden-single",
    difficulty: "easy",
    board: "096000000700000908801097460650000249472900000910020076360159020009040001100030690",
  },
  {
    id: "pointing",
    difficulty: "medium",
    board: "265700080897006000143080607026400003000020006004600270601005002000091560050060000",
  },
  {
    id: "x-wing",
    difficulty: "hard",
    board: "248006139579413862163928700986300500415890306327600980754239618892160403631084290",
  },
]);

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./hint.js").Hint} Hint */

/** 연습 시작 시점에 보이는 후보에서 목표 해법을 찾는다. @param {Game} game */
export const practiceScene = game => {
  if (!game.practice) return null;
  const grid = createGrid(game.puzzle);
  const step = TECHNIQUE_BY_ID[game.practice]?.find(grid);
  return step ? { step, cands: grid.cands } : null;
};

/** @param {string} id */
export const createPractice = id => {
  const exercise = EXERCISES.find(item => item.id === id);
  if (!exercise) return null;
  const puzzle = [...exercise.board].map(Number);
  const { solution, count } = solve(puzzle, { limit: 2 });
  if (count !== 1 || !solution) return null;
  const game = createGame(0, exercise.difficulty, { puzzle, solution, practice: id });
  const scene = practiceScene(game);
  if (!scene) return null;
  if (scene.step.eliminations.length) game.notes = scene.cands;
  return game;
};

/**
 * 선택한 해법 한 수의 결과만 비교한다. 후보 제거는 다른 메모를 그대로 남겨야 한다.
 * @param {Game} game
 * @param {Scene} scene
 * @returns {{ complete: boolean, correction: Hint | null }}
 */
export const practiceProgress = (game, { step, cands }) => {
  const board = game.puzzle.slice();
  for (const [cell, digit] of step.placements) board[cell] = digit;
  const extraValues = game.board.flatMap((value, cell) => (value && value !== board[cell] ? [cell] : []));
  if (extraValues.length) return { complete: false, correction: { kind: "mistake", cells: extraValues } };
  if (step.placements.length)
    return { complete: step.placements.every(([cell, digit]) => game.board[cell] === digit), correction: null };

  const expected = cands.slice();
  for (const [cell, digit] of step.eliminations) expected[cell] &= ~bit(digit);
  const changed = game.notes.flatMap((mask, cell) => (mask & ~cands[cell] || expected[cell] & ~mask ? [cell] : []));
  if (changed.length) return { complete: false, correction: { kind: "notes", cells: changed } };
  return { complete: game.notes.every((mask, cell) => mask === expected[cell]), correction: null };
};
