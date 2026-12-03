// 난이도를 재서 만드는 퍼즐 생성기. 같은 번호·난이도면 늘 같은 퍼즐이다.
// 최고 해법 등급과 해당 등급의 사용 횟수로 분류한다. 입문과 쉬움은 주어진 숫자 수로 나눈다.
import { createRng, shuffle } from "./rng.js";
import { CELLS, solve } from "./sudoku.js";
import { solveLogically } from "./logic/index.js";
import { ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS, solveWithHints } from "./logic/extended.js";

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

/** @typedef {{ tier: number, score: number, hardest: string | null, hardCount: number, counts: Record<string, number> }} GeneratedRating */

/**
 * 힌트용 확장 해법까지 써서 푼 결과가 마스터인가: 끝까지 풀리고, 확장 해법을 한 번 이상 썼다.
 * 확장 해법은 생성용 해법이 모두 막힐 때만 쓰므로(nextHintStep), 하나라도 썼으면 생성용 해법만으로는 풀리지 않는다.
 * @param {ReturnType<typeof solveWithHints>} h
 */
export const isMasterSolve = h => h.solved && Object.keys(h.counts).some(id => HINT_ONLY_IDS.has(id));

/**
 * 마스터 판의 난이도: 등급 5, 가장 어려운 해법은 쓴 확장 해법 중 점수가 가장 높은 것, 횟수는 확장 해법을 쓴 횟수
 * @param {ReturnType<typeof solveWithHints>} h
 * @returns {GeneratedRating}
 */
export const masterRating = h => {
  const extras = Object.keys(h.counts).filter(id => HINT_ONLY_IDS.has(id));
  const hardest = extras.reduce(
    (best, id) => (best === null || ALL_TECHNIQUE_BY_ID[id].score > ALL_TECHNIQUE_BY_ID[best].score ? id : best),
    /** @type {string | null} */ (null)
  );
  return {
    tier: 5,
    score: h.score,
    hardest,
    hardCount: extras.reduce((n, id) => n + h.counts[id], 0),
    counts: { ...h.counts },
  };
};

/** 마스터: 최소 퍼즐을 확장 해법까지 써서 풀어 보고, 막히면 뺀 힌트를 조금(MASTER_ADD_BACK개까지) 되돌린다 */
const MASTER_ADD_BACK = 6;
/** @param {number} seed */
const generateMaster = seed => {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const { puzzle, solution, order } = removeClues(createRng(mix(seed >>> 0, attempt)));
    let h = solveWithHints(puzzle);
    if (h.solved && !isMasterSolve(h)) continue; // 생성용 해법만으로 풀린다 → 다음 시도
    if (!h.solved) {
      let added = 0;
      for (const i of [...order].reverse()) {
        if (puzzle[i]) continue;
        puzzle[i] = solution[i];
        added++;
        h = solveWithHints(puzzle);
        if (h.solved || added >= MASTER_ADD_BACK) break;
      }
    }
    if (!isMasterSolve(h)) continue;
    return { puzzle, solution, rating: masterRating(h), attempts: attempt + 1 };
  }
  throw new Error(`퍼즐을 만들지 못했습니다(master, ${seed})`);
};

/**
 * @param {number} seed
 * @param {Level} level
 * @returns {{ puzzle: number[], solution: number[], rating: GeneratedRating, attempts: number }}
 */
export const generatePuzzle = (seed, level) => {
  if (!Object.hasOwn(LEVEL_TIER, level)) throw new RangeError(level);
  if (level === "master") return generateMaster(seed);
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
