// 직접 입력한 퍼즐: 붙여 넣은 글이나 판에 넣은 숫자를 읽고, 풀 수 있는 퍼즐인지 검사하고, 난이도를 잰다. 순수 JS.
// 해가 하나여야 받는다(겹침·해 없음·여러 해는 이유를 알려 고치게 한다). 힌트용 확장 해법이 있어야 풀리면 "마스터",
// 그래도 안 풀리는 퍼즐도 받되 "전문가+"로 둔다.
import { CELLS, conflicts, solve } from "./sudoku.js";
import { solveWithHints } from "./logic/extended.js";
import { difficultyFor } from "./difficulty.js";
import { MAX_SEED } from "./game.js";
import { isMasterSolve, masterRating } from "./generator.js";

/** @typedef {import("./generator.js").Level} Level */

/** 해가 하나인 스도쿠의 힌트는 17개 이상이다(McGuire 외 2012) — 그보다 적으면 검사하지 않고 알린다 */
export const MIN_CLUES = 17;

/**
 * 붙여 넣은 글 → 81칸. 숫자 1–9는 힌트, 0 · . · _ 는 빈칸. 띄어쓰기·줄바꿈·테두리 글자(| - + 등)는 무시한다.
 * @param {string} text
 * @returns {{ ok: true, board: number[] } | { ok: false, count: number }} count: 읽은 칸 수(81이 아닐 때)
 */
export const parsePuzzleText = text => {
  const cells = [...String(text)].filter(ch => /[0-9._]/.test(ch));
  if (cells.length !== CELLS) return { ok: false, count: cells.length };
  return { ok: true, board: cells.map(ch => (/[1-9]/.test(ch) ? Number(ch) : 0)) };
};

/**
 * 판 → 판 번호처럼 쓸 이름표(FNV-1a). 같은 퍼즐이면 같은 값 — 제목·저장에 쓴다
 * @param {number[]} board
 */
export const customSeed = board => {
  let h = 0x811c9dc5;
  for (const d of board) {
    h ^= d + 48;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % MAX_SEED) + 1;
};

/**
 * @typedef {(
 *   | { ok: false, reason: "conflict", cells: number[] }
 *   | { ok: false, reason: "few", clues: number }
 *   | { ok: false, reason: "full" }
 *   | { ok: false, reason: "none" }
 *   | { ok: false, reason: "many" }
 *   | {
 *       ok: true,
 *       puzzle: number[],
 *       solution: number[],
 *       seed: number,
 *       difficulty: Level,
 *       logical: boolean,
 *       rating: { tier: number, score: number, hardest: string | null, hardCount: number, counts: Record<string, number> },
 *     }
 * )} CustomCheck
 *   conflict: 같은 줄·칸·상자에 같은 숫자(cells) · few: 힌트가 너무 적다 · full: 빈칸이 없다
 *   none: 해가 없다 · many: 해가 여러 개다(힌트를 더 넣어야 한다)
 *   logical: 논리 해법(힌트용 확장 해법 포함)으로 끝까지 풀리는가(아니면 난이도는 "전문가+", 힌트가 막히면 답을 알려 준다)
 */

/**
 * 직접 입력한 판을 검사한다
 * @param {number[]} board 81칸(0은 빈칸)
 * @returns {CustomCheck}
 */
export const checkCustom = board => {
  const puzzle = board.map(d => (Number.isInteger(d) && d >= 1 && d <= 9 ? d : 0));
  const bad = conflicts(puzzle);
  if (bad.size) return { ok: false, reason: "conflict", cells: [...bad].sort((a, b) => a - b) };
  const clues = puzzle.filter(d => d).length;
  if (clues === CELLS) return { ok: false, reason: "full" };
  if (clues < MIN_CLUES) return { ok: false, reason: "few", clues };
  const found = solve(puzzle, { limit: 2 });
  if (found.count === 0 || !found.solution) return { ok: false, reason: "none" };
  if (found.count > 1) return { ok: false, reason: "many" };
  const r = solveWithHints(puzzle);
  if (isMasterSolve(r))
    return {
      ok: true,
      puzzle,
      solution: found.solution,
      seed: customSeed(puzzle),
      difficulty: "master",
      logical: true,
      rating: masterRating(r),
    };
  const tier = r.solved ? r.tier : 4;
  return {
    ok: true,
    puzzle,
    solution: found.solution,
    seed: customSeed(puzzle),
    difficulty: r.solved ? difficultyFor(tier, r.hardCount, clues) : "expert-plus",
    logical: r.solved,
    rating: {
      tier,
      score: r.score,
      hardest: r.solved ? r.hardest : null,
      hardCount: r.solved ? r.hardCount : 0,
      counts: { ...r.counts },
    },
  };
};

/** 검사 결과를 사람이 읽을 글로(통과하면 빈 글) */
export const customProblem = (/** @type {CustomCheck} */ check) => {
  if (!("reason" in check)) return "";
  if (check.reason === "conflict") return "같은 줄·칸·상자에 같은 숫자가 있어요. 빨갛게 표시한 칸을 고쳐 주세요.";
  if ("clues" in check)
    return `힌트가 ${check.clues}개예요. 해가 하나인 스도쿠는 힌트가 ${MIN_CLUES}개 이상이어야 해요.`;
  if (check.reason === "full") return "빈칸이 없어요. 풀 칸을 비워 주세요.";
  if (check.reason === "none") return "이 퍼즐에는 해가 없어요. 잘못 넣은 숫자가 없는지 확인해 주세요.";
  return "해가 여러 개예요. 빠진 힌트가 없는지 확인해 주세요.";
};
