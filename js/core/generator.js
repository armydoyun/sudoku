// 난이도를 재서 만드는 퍼즐 생성기. 같은 번호·난이도면 늘 같은 퍼즐이다.
// 최고 해법 등급과 해당 등급의 사용 횟수로 분류한다. 입문과 쉬움은 주어진 숫자 수로 나눈다.
import { createRng, shuffle } from "./rng.js";
import { CELLS, solve } from "./sudoku.js";
import { solveLogically } from "./logic/index.js";

import { INTRO_CLUES, LEVEL_TIER, difficultyFor, stepLimit } from "./difficulty.js";

/** @typedef {import("./difficulty.js").Level} Level */
export { LEVEL_TIER } from "./difficulty.js";

const MAX_ATTEMPTS = 400;

/** 번호와 시도 횟수로 시드를 섞는다 */
const mix = (/** @type {number} */ seed, /** @type {number} */ attempt) =>
  (Math.imul(seed ^ 0x5bd1e995, 0x01000193) ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0;

/** @param {number[]} puzzle */
const rate = puzzle => solveLogically(puzzle);

/** 해가 하나인 한 후보 숫자를 빼서 시드로 재현할 수 있는 원본 판을 만든다. */
const removeClues = (/** @type {() => number} */ rng, minClues = 0) => {
  const solution = /** @type {number[]} */ (solve(Array(CELLS).fill(0), { rng }).solution);
  const puzzle = solution.slice();
  const order = shuffle(
    Array.from({ length: CELLS }, (_, k) => k),
    rng
  );
  let clues = CELLS;
  for (const cell of order) {
    if (clues <= minClues) break;
    const keep = puzzle[cell];
    puzzle[cell] = 0;
    if (solve(puzzle, { limit: 2 }).count === 1) clues--;
    else puzzle[cell] = keep;
  }
  return { puzzle, solution, order };
};

/** 난이도를 재기 전 원본 판을 연습과 풀이기 테스트에서 재현한다. */
export const samplePuzzle = (/** @type {number} */ seed, /** @type {number} */ clues) =>
  removeClues(createRng(seed), clues);

/**
 * @param {number} seed
 * @param {Level} level
 * @returns {{ puzzle: number[], solution: number[], rating: { tier: number, score: number, hardest: string | null, hardCount: number, counts: Record<string, number> }, attempts: number }}
 */
export const generatePuzzle = (seed, level) => {
  if (!Object.hasOwn(LEVEL_TIER, level)) throw new RangeError(level);
  const target = LEVEL_TIER[level];
  const limit = stepLimit(level);
  const minClues = level === "intro" ? INTRO_CLUES : level === "easy" ? 34 : target === 2 ? 28 : 0;
  /** @param {ReturnType<typeof rate>} rating */
  const tooHard = rating =>
    !rating.solved || rating.tier > target || (rating.tier === target && rating.hardCount > limit);
  /** @param {ReturnType<typeof rate>} rating */
  const fitsTier = rating =>
    rating.solved && rating.tier === target && (target === 1 || difficultyFor(target, rating.hardCount, 0) === level);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // 1) 해가 하나뿐인 한 힌트를 끝까지 뺀다(최소 퍼즐)
    const { puzzle, solution, order } = removeClues(createRng(mix(seed >>> 0, attempt)));
    let r = rate(puzzle);
    if (r.solved && r.tier < target) continue; // 너무 쉽다 → 다음 시도
    // 2) 너무 어렵거나 논리로 안 풀리면, 뺀 힌트를 하나씩 되돌린다(뺀 순서의 역순)
    if (tooHard(r)) {
      for (const i of [...order].reverse()) {
        if (puzzle[i]) continue;
        puzzle[i] = solution[i];
        r = rate(puzzle);
        if (!tooHard(r)) break;
      }
    }
    if (!fitsTier(r)) continue;
    // 3) 목표 등급과 횟수를 유지하며 필요한 만큼 주어진 숫자를 더한다
    let clues = puzzle.filter(d => d).length;
    for (const i of order) {
      if (clues >= minClues) break;
      if (puzzle[i]) continue;
      puzzle[i] = solution[i];
      const next = rate(puzzle);
      if (fitsTier(next)) {
        r = next;
        clues++;
      } else puzzle[i] = 0;
    }
    if (clues < minClues || (level === "easy" && clues >= INTRO_CLUES)) continue;
    return {
      puzzle,
      solution,
      rating: { tier: r.tier, score: r.score, hardest: r.hardest, hardCount: r.hardCount, counts: r.counts },
      attempts: attempt + 1,
    };
  }
  throw new Error(`퍼즐을 만들지 못했습니다(${level}, ${seed})`);
};
