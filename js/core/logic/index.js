// 논리 풀이기: 사람이 쓰는 해법만으로 한 수씩 푼다. 해법 목록·순서·등급·점수는 docs/SOLVING_TECHNIQUES.md.
// 점수와 등급은 HoDoKu 기본값(Options.java DEFAULT_SOLVER_STEPS)을 따른다:
//   등급 1 기초 = HoDoKu Easy, 2 중급 = Medium, 3 고급 = Hard, 4 전문가 = Unfair.
import { createGrid, isBroken, isFilled, placeDigit, bit } from "./grid.js";
import { claiming, fullHouse, hiddenSingle, hiddenSubset, nakedSingle, nakedSubset, pointing } from "./basic.js";
import { ADVANCED } from "./advanced.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").Step} Step */
/** @typedef {1 | 2 | 3 | 4} Tier */
/** @typedef {{ id: string, name: string, en: string, tier: Tier, score: number, find: (g: Grid) => Step | null }} Technique */

export const TIER_NAMES = Object.freeze({ 1: "기초", 2: "중급", 3: "고급", 4: "전문가" });

/**
 * 해법 목록. 풀이기는 이 순서대로 찾아 처음 걸리는 한 수를 쓴다(쉬운 해법 우선 — HoDoKu 순서).
 * @type {ReadonlyArray<Technique>}
 */
export const TECHNIQUES = Object.freeze([
  { id: "full-house", name: "풀 하우스", en: "Full House", tier: 1, score: 4, find: fullHouse },
  { id: "naked-single", name: "네이키드 싱글", en: "Naked Single", tier: 1, score: 4, find: nakedSingle },
  { id: "hidden-single", name: "히든 싱글", en: "Hidden Single", tier: 1, score: 14, find: hiddenSingle },
  { id: "pointing", name: "포인팅", en: "Locked Candidates (Pointing)", tier: 2, score: 50, find: pointing },
  { id: "claiming", name: "클레이밍", en: "Locked Candidates (Claiming)", tier: 2, score: 50, find: claiming },
  { id: "naked-pair", name: "네이키드 페어", en: "Naked Pair", tier: 2, score: 60, find: nakedSubset(2) },
  { id: "naked-triple", name: "네이키드 트리플", en: "Naked Triple", tier: 2, score: 80, find: nakedSubset(3) },
  { id: "hidden-pair", name: "히든 페어", en: "Hidden Pair", tier: 2, score: 70, find: hiddenSubset(2) },
  { id: "hidden-triple", name: "히든 트리플", en: "Hidden Triple", tier: 2, score: 100, find: hiddenSubset(3) },
  { id: "naked-quad", name: "네이키드 쿼드", en: "Naked Quadruple", tier: 3, score: 120, find: nakedSubset(4) },
  { id: "hidden-quad", name: "히든 쿼드", en: "Hidden Quadruple", tier: 3, score: 150, find: hiddenSubset(4) },
  ...ADVANCED,
]);

export const TECHNIQUE_BY_ID = Object.freeze(Object.fromEntries(TECHNIQUES.map(t => [t.id, t])));

/**
 * 한 수를 판에 적용한다
 * @param {Grid} g
 * @param {Step} step
 */
export const applyStep = (g, step) => {
  for (const [c, d] of step.eliminations) g.cands[c] &= ~bit(d);
  for (const [c, d] of step.placements) if (!g.values[c]) placeDigit(g, c, d);
};

/**
 * 지금 판에서 다음 한 수(가장 쉬운 해법부터)
 * @param {Grid} g
 * @param {{ maxTier?: Tier }} [options]
 * @returns {{ step: Step, technique: Technique } | null}
 */
export const nextStep = (g, { maxTier = 4 } = {}) => {
  for (const technique of TECHNIQUES) {
    if (technique.tier > maxTier) continue;
    const step = technique.find(g);
    if (step) return { step, technique };
  }
  return null;
};

/**
 * @typedef {{
 *   solved: boolean,
 *   steps: Step[],
 *   counts: Record<string, number>,
 *   tier: Tier | 0,
 *   score: number,
 *   hardest: string | null,
 *   grid: Grid,
 * }} LogicResult
 *   tier: 쓴 해법 중 가장 높은 등급(못 풀었으면 그때까지) · score: 단계 점수 합(HoDoKu 방식) · hardest: 가장 높은 등급의 해법 id
 */

/**
 * 논리 해법만으로 끝까지 풀어 본다.
 * @param {number[]} board
 * @param {{ maxTier?: Tier, maxSteps?: number }} [options]
 * @returns {LogicResult}
 */
export const solveLogically = (board, { maxTier = 4, maxSteps = 2000 } = {}) => {
  const g = createGrid(board);
  /** @type {Step[]} */
  const steps = [];
  /** @type {Record<string, number>} */
  const counts = {};
  /** @type {Tier | 0} */
  let tier = 0;
  let score = 0;
  /** @type {string | null} */
  let hardest = null;
  while (!isFilled(g) && !isBroken(g) && steps.length < maxSteps) {
    const found = nextStep(g, { maxTier });
    if (!found) break;
    applyStep(g, found.step);
    steps.push(found.step);
    counts[found.technique.id] = (counts[found.technique.id] ?? 0) + 1;
    score += found.technique.score;
    if (found.technique.tier > tier || (found.technique.tier === tier && hardest === null)) {
      tier = found.technique.tier;
      hardest = found.technique.id;
    }
  }
  return { solved: isFilled(g) && !isBroken(g), steps, counts, tier, score, hardest, grid: g };
};
