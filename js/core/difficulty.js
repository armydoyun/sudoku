// 플레이 난이도 8단계. 논리 풀이기의 해법 등급(1~4)과 가장 높은 등급을 쓴 횟수로 나눈다.
const BY_TIER = /** @type {const} */ ([
  ["intro", "easy"],
  ["medium", "medium-plus"],
  ["hard", "hard-plus"],
  ["expert", "expert-plus"],
]);
/** @typedef {(typeof BY_TIER)[number][number]} Level */

export const LEVELS = Object.freeze(BY_TIER.flat());
export const LEVEL_TIER = /** @type {Readonly<Record<Level, 1 | 2 | 3 | 4>>} */ (
  Object.fromEntries(BY_TIER.flatMap((levels, i) => levels.map(level => [level, i + 1])))
);

export const INTRO_CLUES = 42;
const STEP_LIMIT = [0, 2, 1, 2];

/** @param {number} tier @param {number} hardCount @param {number} clues @returns {Level} */
export const difficultyFor = (tier, hardCount, clues) =>
  tier <= 1 ? (clues >= INTRO_CLUES ? "intro" : "easy") : BY_TIER[tier - 1][Number(hardCount > STEP_LIMIT[tier - 1])];

/** @param {Level} level */
export const stepLimit = level => (level.endsWith("-plus") ? Infinity : STEP_LIMIT[LEVEL_TIER[level] - 1] || Infinity);
