import { TECHNIQUES, TECHNIQUE_BY_ID, nextStep, solveLogically } from "./index.js";
import { finnedFish } from "./finned.js";
import { bugPlusOne, uniqueExtended } from "./unique-extended.js";
import { inferencePattern, medusa } from "./grouped-chains.js";
import { alsChain, sueDeCoq } from "./extended-sets.js";

/** @type {import("./index.js").Technique[]} */
const EXTRA = [
  .../** @type {const} */ (["x-wing", "swordfish", "jellyfish"]).flatMap((id, i) =>
    [false, true].map(sashimi => {
      const name = (sashimi ? "Sashimi " : "Finned ") + TECHNIQUE_BY_ID[id].en;
      return {
        id: (sashimi ? "sashimi-" : "finned-") + id,
        name,
        en: name,
        tier: /** @type {const} */ (3),
        score: 180 + i * 20,
        find: finnedFish(/** @type {2 | 3 | 4} */ (i + 2), sashimi),
      };
    })
  ),
  { id: "bug-plus-one", name: "BUG+1", en: "BUG+1", tier: 3, score: 100, find: bugPlusOne },
  .../** @type {const} */ ([3, 4, 5, 6]).map(type => ({
    id: `unique-rectangle-${type}`,
    name: `유니크 렉탱글 ${type}형`,
    en: `Unique Rectangle Type ${type}`,
    tier: /** @type {const} */ (3),
    score: 100,
    find: uniqueExtended(type),
  })),
  {
    id: "hidden-rectangle",
    name: "히든 렉탱글",
    en: "Hidden Rectangle",
    tier: 3,
    score: 100,
    find: uniqueExtended("hidden"),
  },
  { id: "3d-medusa", name: "3D Medusa", en: "3D Medusa", tier: 4, score: 250, find: medusa },
  { id: "sue-de-coq", name: "Sue de Coq", en: "Sue de Coq", tier: 4, score: 300, find: sueDeCoq },
  { id: "grouped-aic", name: "Grouped AIC", en: "Grouped AIC", tier: 4, score: 320, find: inferencePattern(true) },
  {
    id: "continuous-loop",
    name: "연속 루프",
    en: "Continuous Nice Loop",
    tier: 4,
    score: 300,
    find: inferencePattern(false),
  },
  { id: "als-chain", name: "ALS 체인", en: "ALS Chain", tier: 4, score: 340, find: alsChain },
];

/** 힌트에만 쓰는 확장 해법 id(마스터 난이도는 이 가운데 하나가 꼭 필요한 판이다) */
export const HINT_ONLY_IDS = Object.freeze(new Set(EXTRA.map(t => t.id)));

export const ALL_TECHNIQUES = Object.freeze([...TECHNIQUES, ...EXTRA].sort((a, b) => a.tier - b.tier));
export const ALL_TECHNIQUE_BY_ID = Object.freeze(Object.fromEntries(ALL_TECHNIQUES.map(t => [t.id, t])));

/** 기존의 설명이 없을 때 시도하는 추가 해법. 퍼즐 생성기는 이 목록을 쓰지 않는다. */
export const nextHintStep = (/** @type {import("./grid.js").Grid} */ grid) => {
  const existing = nextStep(grid);
  if (existing) return existing;
  for (const technique of EXTRA) {
    const step = technique.find(grid);
    if (step) return { step, technique };
  }
  return null;
};

export const solveWithHints = (/** @type {number[]} */ board) => solveLogically(board, { find: nextHintStep });
