// 난이도를 재서 만드는 퍼즐 생성기(생성기 2판). 같은 번호·난이도면 늘 같은 퍼즐이다.
// 난이도 = 논리 풀이기(js/core/logic)로 풀 때 꼭 필요한 가장 어려운 해법의 등급:
//   쉬움 = 기초(싱글)만 · 보통 = 중급(교차·페어·트리플)이 필요 · 어려움 = 고급(피시·날개·유니크 렉탱글…)이 필요
//   전문가 = 전문가(체인·ALS)가 필요. 논리로 풀 수 없는 퍼즐은 내지 않는다.
// 예전 퍼즐(생성기 1판, 힌트 수로만 난이도를 정함)은 js/core/sudoku.js generate()가 그대로 만든다 — 저장된 판 복원용.
import { createRng, shuffle } from "./rng.js";
import { CELLS, solve } from "./sudoku.js";
import { solveLogically } from "./logic/index.js";

/** @typedef {"easy" | "medium" | "hard" | "expert"} Level */

export const GENERATOR_VERSION = 2;

/** @type {Readonly<Record<Level, 1 | 2 | 3 | 4>>} */
export const LEVEL_TIER = Object.freeze({ easy: 1, medium: 2, hard: 3, expert: 4 });

/** 쉬운 판은 힌트를 넉넉히(등급은 그대로 두고) */
const MIN_CLUES = Object.freeze({ easy: 34, medium: 28, hard: 0, expert: 0 });

const MAX_ATTEMPTS = 400;

/** 번호와 시도 횟수로 시드를 섞는다 */
const mix = (/** @type {number} */ seed, /** @type {number} */ attempt) =>
  (Math.imul(seed ^ 0x5bd1e995, 0x01000193) ^ Math.imul(attempt + 1, 0x9e3779b1)) >>> 0;

/** @param {number[]} puzzle */
const rate = puzzle => solveLogically(puzzle);

/**
 * @param {number} seed
 * @param {Level} level
 * @returns {{ puzzle: number[], solution: number[], rating: { tier: number, score: number, hardest: string | null, counts: Record<string, number> }, attempts: number }}
 */
export const generatePuzzle = (seed, level) => {
  const target = LEVEL_TIER[level] ?? 2;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rng = createRng(mix(seed >>> 0, attempt));
    const solution = /** @type {number[]} */ (solve(Array(CELLS).fill(0), { rng }).solution);
    const puzzle = solution.slice();
    const order = shuffle(
      Array.from({ length: CELLS }, (_, k) => k),
      rng
    );
    // 1) 해가 하나뿐인 한 힌트를 끝까지 뺀다(최소 퍼즐)
    for (const i of order) {
      const keep = puzzle[i];
      puzzle[i] = 0;
      if (solve(puzzle, { limit: 2 }).count !== 1) puzzle[i] = keep;
    }
    let r = rate(puzzle);
    if (r.solved && r.tier < target) continue; // 너무 쉽다 → 다음 시도
    // 2) 너무 어렵거나 논리로 안 풀리면, 뺀 힌트를 하나씩 되돌린다(뺀 순서의 역순)
    if (!r.solved || r.tier > target) {
      for (const i of [...order].reverse()) {
        if (puzzle[i]) continue;
        puzzle[i] = solution[i];
        r = rate(puzzle);
        if (r.solved && r.tier <= target) break;
      }
      if (!r.solved || r.tier !== target) continue;
    }
    // 3) 쉬운 판은 등급이 바뀌지 않는 선에서 힌트를 더 준다
    let clues = puzzle.filter(d => d).length;
    for (const i of order) {
      if (clues >= MIN_CLUES[level]) break;
      if (puzzle[i]) continue;
      puzzle[i] = solution[i];
      const next = rate(puzzle);
      if (next.solved && next.tier === target) {
        r = next;
        clues++;
      } else puzzle[i] = 0;
    }
    return {
      puzzle,
      solution,
      rating: { tier: r.tier, score: r.score, hardest: r.hardest, counts: r.counts },
      attempts: attempt + 1,
    };
  }
  throw new Error(`퍼즐을 만들지 못했습니다(${level}, ${seed})`);
};
