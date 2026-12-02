// 한 판의 상태: 퍼즐·정답·지금 판·후보 메모·되돌리기 기록·흐른 시간. DOM 없는 순수 JS(저장·복원·테스트가 쉽도록).
import { CELLS, PEERS, conflicts, generate, isSolved, solve } from "./sudoku.js";
import { GENERATOR_VERSION, generatePuzzle } from "./generator.js";

/** @typedef {import("./generator.js").Level} Difficulty */
/** @typedef {{ tier: number, score: number, hardest: string | null }} Rating */
/** @typedef {"conflicts" | "wrong" | "off"} MistakeMode 실수 표시: 겹치는 숫자 · 정답과 다른 숫자 · 표시 안 함 */
/** @typedef {[number, number, number]} Change [칸, 바꾸기 전 값, 바꾸기 전 메모] */

/**
 * @typedef {{
 *   seed: number,
 *   difficulty: Difficulty,
 *   gen: number,
 *   rating: Rating | null,
 *   puzzle: number[],
 *   solution: number[],
 *   board: number[],
 *   notes: number[],
 *   history: Change[][],
 *   elapsed: number,
 *   mistakes: number,
 * }} Game
 *   gen: 생성기 판(1: 힌트 수로 난이도, 2: 논리 풀이기로 난이도) · rating: 생성기 2판이 잰 난이도(1판은 null)
 *   notes: 칸마다 후보 메모(비트 d-1이 켜져 있으면 숫자 d). 숫자가 있는 칸의 메모는 보이지 않을 뿐 남아 있다
 *   history: 한 번의 조작이 바꾼 칸들 — 되돌리기는 한 조작을 통째로 되돌린다
 *   elapsed: 흐른 시간(ms). 화면이 멈춘 동안은 늘지 않는다
 *   mistakes: 정답과 다른 숫자를 넣은 횟수
 */

/** 판 번호의 범위(32비트 시드). 화면에서는 1~MAX_SEED로 보인다 */
export const MAX_SEED = 2 ** 32 - 1;
const ALL_NOTES = 0b111111111;

/** @param {number} d 1~9 */
const bit = d => 1 << (d - 1);

/**
 * 메모 비트를 숫자 목록으로
 * @param {number} mask
 * @returns {number[]}
 */
export const noteDigits = mask => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => mask & bit(d));

/**
 * 새 판. puzzle을 주면(Worker가 미리 만든 퍼즐) 그대로 쓰고, 없으면 여기서 만든다.
 * gen 1은 예전 생성기(저장된 예전 판 복원용).
 * @param {number} seed
 * @param {Difficulty} difficulty
 * @param {{ gen?: number, puzzle?: number[], solution?: number[], rating?: Rating | null }} [made]
 * @returns {Game}
 */
export const createGame = (seed, difficulty, made = {}) => {
  const gen = made.gen ?? GENERATOR_VERSION;
  let { puzzle, solution, rating = null } = made;
  if (!puzzle || !solution) {
    if (gen === 1) ({ puzzle, solution } = generate(seed >>> 0, /** @type {any} */ (difficulty)));
    else {
      const r = generatePuzzle(seed >>> 0, difficulty);
      ({ puzzle, solution } = r);
      rating = { tier: r.rating.tier, score: r.rating.score, hardest: r.rating.hardest };
    }
  }
  return {
    seed: seed >>> 0,
    difficulty,
    gen,
    rating,
    puzzle,
    solution,
    board: puzzle.slice(),
    notes: Array(CELLS).fill(0),
    history: [],
    elapsed: 0,
    mistakes: 0,
  };
};

/** @param {Game} game @param {number} index */
const editable = (game, index) => Number.isInteger(index) && index >= 0 && index < CELLS && game.puzzle[index] === 0;

/** 바꾸기 전 상태를 담는다(같은 칸은 한 번만) */
const recorder = (/** @type {Game} */ game) => {
  /** @type {Change[]} */
  const changes = [];
  const touch = (/** @type {number} */ i) => {
    if (!changes.some(c => c[0] === i)) changes.push([i, game.board[i], game.notes[i]]);
  };
  return { changes, touch };
};

/**
 * 칸에 숫자를 넣는다(0은 지우기). 주어진 칸이거나 바뀌는 것이 없으면 아무것도 하지 않는다.
 * 숫자를 넣으면 autoClear일 때 같은 줄·칸·상자의 메모에서 그 숫자를 지운다(같은 조작으로 되돌린다).
 * 지우기는 숫자가 있으면 숫자를, 없으면 그 칸의 메모를 지운다.
 * @param {Game} game
 * @param {number} index
 * @param {number} value
 * @param {{ autoClear?: boolean }} [options]
 * @returns {boolean} 바뀌었는가
 */
export const place = (game, index, value, { autoClear = true } = {}) => {
  if (!editable(game, index) || !Number.isInteger(value) || value < 0 || value > 9) return false;
  const { changes, touch } = recorder(game);
  if (value === 0) {
    if (game.board[index] !== 0) {
      touch(index);
      game.board[index] = 0;
    } else if (game.notes[index] !== 0) {
      touch(index);
      game.notes[index] = 0;
    }
  } else if (game.board[index] !== value) {
    touch(index);
    game.board[index] = value;
    if (value !== game.solution[index]) game.mistakes += 1;
    if (autoClear)
      for (const p of PEERS[index]) {
        if (game.board[p] === 0 && game.notes[p] & bit(value)) {
          touch(p);
          game.notes[p] &= ~bit(value);
        }
      }
  }
  if (!changes.length) return false;
  game.history.push(changes);
  return true;
};

/**
 * 빈칸의 후보 메모에서 숫자 하나를 켜고 끈다. 숫자가 들어 있는 칸에는 메모하지 않는다.
 * @param {Game} game
 * @param {number} index
 * @param {number} digit 1~9
 * @returns {boolean} 바뀌었는가
 */
export const toggleNote = (game, index, digit) => {
  if (!editable(game, index) || game.board[index] !== 0 || !Number.isInteger(digit) || digit < 1 || digit > 9)
    return false;
  game.history.push([[index, game.board[index], game.notes[index]]]);
  game.notes[index] ^= bit(digit);
  return true;
};

/**
 * 바로 앞 조작을 되돌린다
 * @param {Game} game
 * @returns {number} 되돌린 조작의 중심 칸(없으면 -1)
 */
export const undo = game => {
  const last = game.history.pop();
  if (!last) return -1;
  for (const [i, value, notes] of [...last].reverse()) {
    game.board[i] = value;
    game.notes[i] = notes;
  }
  return last[0][0];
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
 * 저장용 객체. 퍼즐을 함께 저장한다(v3) → 복원할 때 다시 만들지 않는다(정답은 백트래킹으로 바로 구한다)
 * @param {Game} game
 */
export const serializeGame = game => ({
  v: 3,
  seed: game.seed,
  difficulty: game.difficulty,
  gen: game.gen,
  puzzle: game.puzzle.join(""),
  rating: game.rating,
  board: game.board.join(""),
  notes: game.notes.slice(),
  history: game.history,
  elapsed: Math.round(game.elapsed),
  mistakes: game.mistakes,
});

/** @param {unknown} n */
const isDigit = n => Number.isInteger(n) && /** @type {number} */ (n) >= 0 && /** @type {number} */ (n) <= 9;
/** @param {unknown} n */
const isMask = n => Number.isInteger(n) && /** @type {number} */ (n) >= 0 && /** @type {number} */ (n) <= ALL_NOTES;

/**
 * 저장한 판을 복원한다(v1: 메모 없음, v2: 메모, v3: 퍼즐·생성기 판·난이도 포함). 모양이 맞지 않거나 퍼즐과 어긋나면 null.
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Game | null}
 */
export const restoreGame = (raw, difficulties) => {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (![1, 2, 3].includes(r.v) || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > MAX_SEED) return null;
  if (!difficulties.includes(r.difficulty) || typeof r.board !== "string" || !/^[0-9]{81}$/.test(r.board)) return null;
  /** @type {Game} */
  let game;
  if (r.v === 3) {
    // 저장된 퍼즐: 해가 하나뿐인지 확인하고 정답을 구한다
    if (typeof r.puzzle !== "string" || !/^[0-9]{81}$/.test(r.puzzle)) return null;
    const puzzle = [...r.puzzle].map(Number);
    const solved = solve(puzzle, { limit: 2 });
    if (solved.count !== 1 || !solved.solution) return null;
    const rating =
      r.rating && typeof r.rating === "object" && Number.isFinite(r.rating.score)
        ? {
            tier: Number(r.rating.tier) || 0,
            score: r.rating.score,
            hardest: typeof r.rating.hardest === "string" ? r.rating.hardest : null,
          }
        : null;
    game = createGame(r.seed, r.difficulty, { gen: r.gen === 1 ? 1 : 2, puzzle, solution: solved.solution, rating });
  } else {
    // v1·v2: 퍼즐을 저장하지 않던 때 → 예전 생성기(1판)로 같은 퍼즐을 다시 만든다
    if (r.difficulty === "expert") return null;
    game = createGame(r.seed, r.difficulty, { gen: 1 });
  }
  const board = [...r.board].map(Number);
  // 주어진 칸은 그대로여야 한다
  if (game.puzzle.some((d, i) => d !== 0 && board[i] !== d)) return null;
  game.board = board;
  if (r.v >= 2 && Array.isArray(r.notes) && r.notes.length === CELLS && r.notes.every(isMask))
    game.notes = r.notes.map((n, i) => (game.puzzle[i] === 0 ? n : 0));
  const editableChange = (/** @type {unknown} */ c) =>
    Array.isArray(c) && editable(game, c[0]) && isDigit(c[1]) && isMask(c[2] ?? 0);
  /** @type {any[]} */
  const history = Array.isArray(r.history) ? r.history : [];
  game.history =
    r.v === 1
      ? // v1: [칸, 바꾸기 전 값] 하나가 한 조작
        history.filter(editableChange).map(h => [[h[0], h[1], 0]])
      : history
          .filter(h => Array.isArray(h) && h.length > 0 && h.every(editableChange))
          .map(h => h.map(c => [c[0], c[1], c[2] ?? 0]));
  game.elapsed = Number.isFinite(r.elapsed) && r.elapsed > 0 ? r.elapsed : 0;
  game.mistakes = Number.isInteger(r.mistakes) && r.mistakes > 0 ? r.mistakes : 0;
  return game;
};
