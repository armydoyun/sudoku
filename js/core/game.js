// 한 판의 상태: 퍼즐·정답·지금 판·되돌리기 기록·흐른 시간. DOM 없는 순수 JS(저장·복원·테스트가 쉽도록).
import { CELLS, conflicts, generate, isSolved } from "./sudoku.js";

/** @typedef {import("./sudoku.js").Difficulty} Difficulty */
/** @typedef {"conflicts" | "wrong" | "off"} MistakeMode 실수 표시: 겹치는 숫자 · 정답과 다른 숫자 · 표시 안 함 */

/**
 * @typedef {{
 *   seed: number,
 *   difficulty: Difficulty,
 *   puzzle: number[],
 *   solution: number[],
 *   board: number[],
 *   history: Array<[number, number]>,
 *   elapsed: number,
 *   mistakes: number,
 * }} Game
 *   history: [칸, 바꾸기 전 값] — 되돌리기용
 *   elapsed: 흐른 시간(ms). 화면이 멈춘 동안은 늘지 않는다
 *   mistakes: 정답과 다른 숫자를 넣은 횟수
 */

/** 판 번호의 범위(32비트 시드). 화면에서는 1~MAX_SEED로 보인다 */
export const MAX_SEED = 2 ** 32 - 1;

/**
 * @param {number} seed
 * @param {Difficulty} difficulty
 * @returns {Game}
 */
export const createGame = (seed, difficulty) => {
  const { puzzle, solution } = generate(seed >>> 0, difficulty);
  return {
    seed: seed >>> 0,
    difficulty,
    puzzle,
    solution,
    board: puzzle.slice(),
    history: [],
    elapsed: 0,
    mistakes: 0,
  };
};

/**
 * 칸에 숫자를 넣는다(0은 지우기). 주어진 칸이거나 값이 같으면 아무것도 하지 않는다.
 * @param {Game} game
 * @param {number} index
 * @param {number} value
 * @returns {boolean} 바뀌었는가
 */
export const place = (game, index, value) => {
  if (index < 0 || index >= CELLS || game.puzzle[index] !== 0) return false;
  if (!Number.isInteger(value) || value < 0 || value > 9) return false;
  const before = game.board[index];
  if (before === value) return false;
  game.history.push([index, before]);
  game.board[index] = value;
  if (value !== 0 && value !== game.solution[index]) game.mistakes += 1;
  return true;
};

/**
 * 바로 앞에 넣은 것을 되돌린다
 * @param {Game} game
 * @returns {number} 되돌린 칸(없으면 -1)
 */
export const undo = game => {
  const last = game.history.pop();
  if (!last) return -1;
  game.board[last[0]] = last[1];
  return last[0];
};

/** @param {Game} game */
export const isComplete = game => isSolved(game.board);

/** @param {Game} game */
export const emptyCount = game => game.board.filter(d => d === 0).length;

/**
 * 실수로 표시할 칸
 * @param {Game} game
 * @param {MistakeMode} mode
 * @returns {Set<number>}
 */
export const errorCells = (game, mode) => {
  if (mode === "off") return new Set();
  if (mode === "wrong") {
    const out = new Set();
    game.board.forEach((d, i) => {
      if (d && game.puzzle[i] === 0 && d !== game.solution[i]) out.add(i);
    });
    return out;
  }
  // 겹치는 숫자: 주어진 칸은 틀릴 수 없으므로 내가 넣은 칸만 표시한다
  return new Set([...conflicts(game.board)].filter(i => game.puzzle[i] === 0));
};

/**
 * 저장용 객체(정답·퍼즐은 시드로 다시 만든다)
 * @param {Game} game
 */
export const serializeGame = game => ({
  v: 1,
  seed: game.seed,
  difficulty: game.difficulty,
  board: game.board.join(""),
  history: game.history,
  elapsed: Math.round(game.elapsed),
  mistakes: game.mistakes,
});

/**
 * 저장한 판을 복원한다. 모양이 맞지 않거나 퍼즐과 어긋나면 null.
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Game | null}
 */
export const restoreGame = (raw, difficulties) => {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (r.v !== 1 || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > MAX_SEED) return null;
  if (!difficulties.includes(r.difficulty) || typeof r.board !== "string" || !/^[0-9]{81}$/.test(r.board)) return null;
  const game = createGame(r.seed, r.difficulty);
  const board = [...r.board].map(Number);
  // 주어진 칸은 그대로여야 한다
  if (game.puzzle.some((d, i) => d !== 0 && board[i] !== d)) return null;
  game.board = board;
  game.history = Array.isArray(r.history)
    ? r.history.filter(
        h =>
          Array.isArray(h) &&
          Number.isInteger(h[0]) &&
          h[0] >= 0 &&
          h[0] < CELLS &&
          game.puzzle[h[0]] === 0 &&
          Number.isInteger(h[1]) &&
          h[1] >= 0 &&
          h[1] <= 9
      )
    : [];
  game.elapsed = Number.isFinite(r.elapsed) && r.elapsed > 0 ? r.elapsed : 0;
  game.mistakes = Number.isInteger(r.mistakes) && r.mistakes > 0 ? r.mistakes : 0;
  return game;
};
