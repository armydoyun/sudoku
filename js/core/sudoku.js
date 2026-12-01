// 스도쿠 코어: 보드는 길이 81의 숫자 배열(0 = 빈칸, 1~9 = 숫자), 칸 번호는 row * 9 + col.
import { createRng, shuffle } from "./rng.js";

export const SIZE = 9;
export const CELLS = SIZE * SIZE;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** @typedef {number[]} Board */

/** 난이도별 남겨 둘 힌트 수(대략) */
export const DIFFICULTIES = Object.freeze({
  easy: 40,
  medium: 32,
  hard: 26,
});

/** @typedef {keyof typeof DIFFICULTIES} Difficulty */

/** 칸마다 같은 행·열·3×3 상자에 있는 다른 칸 20개 */
export const PEERS = Array.from({ length: CELLS }, (_, i) => {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const br = r - (r % 3);
  const bc = c - (c % 3);
  const set = new Set();
  for (let k = 0; k < SIZE; k++) {
    set.add(r * SIZE + k);
    set.add(k * SIZE + c);
    set.add((br + Math.floor(k / 3)) * SIZE + bc + (k % 3));
  }
  set.delete(i);
  return [...set];
});

/**
 * 칸 i에 숫자 d를 놓아도 같은 행·열·상자에 겹치는 숫자가 없는가
 * @param {Board} board
 * @param {number} i
 * @param {number} d
 */
export const canPlace = (board, i, d) => PEERS[i].every(p => board[p] !== d);

/**
 * 겹치는 숫자가 있는 칸 번호 집합
 * @param {Board} board
 * @returns {Set<number>}
 */
export const conflicts = board => {
  const out = new Set();
  for (let i = 0; i < CELLS; i++) {
    const d = board[i];
    if (!d) continue;
    for (const p of PEERS[i]) if (board[p] === d) out.add(i);
  }
  return out;
};

/**
 * 모든 칸이 채워졌고 겹치는 숫자가 없는가
 * @param {Board} board
 */
export const isSolved = board => board.every(d => d >= 1 && d <= 9) && conflicts(board).size === 0;

/**
 * 백트래킹으로 해를 센다(limit개에서 멈춘다). 후보가 가장 적은 칸부터 채운다.
 * @param {Board} board
 * @param {{ limit?: number, rng?: () => number }} [options]
 * @returns {{ count: number, solution: Board | null }}
 */
export const solve = (board, { limit = 1, rng } = {}) => {
  const work = board.slice();
  let count = 0;
  /** @type {Board | null} */
  let solution = null;

  const step = () => {
    let best = -1;
    /** @type {number[]} */
    let bestCands = [];
    for (let i = 0; i < CELLS; i++) {
      if (work[i]) continue;
      const cands = DIGITS.filter(d => canPlace(work, i, d));
      if (cands.length === 0) return false;
      if (best < 0 || cands.length < bestCands.length) {
        best = i;
        bestCands = cands;
        if (cands.length === 1) break;
      }
    }
    if (best < 0) {
      count++;
      if (!solution) solution = work.slice();
      return count >= limit;
    }
    for (const d of rng ? shuffle(bestCands, rng) : bestCands) {
      work[best] = d;
      if (step()) return true;
    }
    work[best] = 0;
    return false;
  };

  if (conflicts(work).size === 0) step();
  return { count, solution };
};

/**
 * 해가 하나뿐인 퍼즐을 만든다. 같은 시드·난이도면 항상 같은 퍼즐이다.
 * @param {number} seed
 * @param {Difficulty} [difficulty]
 * @returns {{ puzzle: Board, solution: Board }}
 */
export const generate = (seed, difficulty = "medium") => {
  const rng = createRng(seed);
  const solution = /** @type {Board} */ (solve(Array(CELLS).fill(0), { rng }).solution);
  const puzzle = solution.slice();
  const target = DIFFICULTIES[difficulty] ?? DIFFICULTIES.medium;
  let clues = CELLS;
  for (const i of shuffle(
    Array.from({ length: CELLS }, (_, k) => k),
    rng
  )) {
    if (clues <= target) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, { limit: 2 }).count !== 1) puzzle[i] = keep;
    else clues--;
  }
  return { puzzle, solution };
};

/**
 * 81글자 문자열(0이나 .은 빈칸) ↔ 보드
 * @param {string} text
 * @returns {Board}
 */
export const parseBoard = text => {
  const chars = text.replace(/\s/g, "");
  if (!/^[0-9.]{81}$/.test(chars)) throw new Error("보드는 0~9 또는 . 81글자여야 합니다");
  return [...chars].map(ch => (ch === "." ? 0 : Number(ch)));
};

/** @param {Board} board */
export const formatBoard = board => board.join("");
