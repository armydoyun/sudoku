import { TECHNIQUES, TECHNIQUE_BY_ID, nextStep, solveLogically } from "./index.js";
import { finnedFish } from "./finned.js";
import { bugPlusOne, uniqueExtended } from "./unique-extended.js";
import { inferencePattern, medusa } from "./grouped-chains.js";
import { alsChain, deathBlossom, sueDeCoq } from "./extended-sets.js";
import { frankenSwordfish } from "./fish.js";
import { remotePairs } from "./remote-pairs.js";
import { forcingChain, forcingNet } from "./forcing.js";
import { skLoop } from "./sk-loop.js";

/** @type {import("./index.js").Technique[]} */
const SHORT_PATTERNS = [
  { id: "remote-pairs", name: "리모트 페어", en: "Remote Pairs", tier: 3, score: 110, find: remotePairs },
  {
    id: "franken-swordfish",
    name: "프랑켄 소드피시",
    en: "Franken Swordfish",
    tier: 3,
    score: 170,
    find: frankenSwordfish,
  },
];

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

/** 정답을 보여 주기 전 게임 힌트에서만 찾는 해법. @type {import("./index.js").Technique[]} */
const LAST_RESORT = [
  { id: "death-blossom", name: "데스 블로섬", en: "Death Blossom", tier: 4, score: 360, find: deathBlossom },
  {
    id: "forcing-chain",
    name: "강제 체인 (니시오)",
    en: "Nishio Forcing Chain",
    tier: 4,
    score: 400,
    find: forcingChain,
  },
  { id: "sk-loop", name: "SK 루프", en: "SK Loop", tier: 4, score: 420, find: skLoop },
  { id: "forcing-net", name: "강제 네트", en: "Forcing Net", tier: 4, score: 460, find: forcingNet },
];

/** 기본 생성 목록에 없는 확장 해법 id */
export const HINT_ONLY_IDS = Object.freeze(new Set([...EXTRA, ...SHORT_PATTERNS, ...LAST_RESORT].map(t => t.id)));

export const ALL_TECHNIQUES = Object.freeze(
  [...TECHNIQUES, ...EXTRA, ...SHORT_PATTERNS, ...LAST_RESORT].sort((a, b) => a.tier - b.tier)
);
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

/** 게임 힌트에서 고급 단계나 막힌 판에 짧은 패턴을 더 찾아본다. 난이도 판정은 기존 목록을 쓴다. */
export const nextTeachingStep = (/** @type {import("./grid.js").Grid} */ grid) => {
  const found = nextHintStep(grid);
  if (found && found.technique.tier < 3) return found;
  for (const technique of SHORT_PATTERNS) {
    const step = technique.find(grid);
    if (!step) continue;
    for (const simpler of [...TECHNIQUES, ...EXTRA]) {
      if (simpler.tier > technique.tier || (simpler.tier === technique.tier && simpler.score >= technique.score))
        continue;
      const equivalent = simpler.find(grid, effect =>
        step.eliminations.every(([cell, digit]) =>
          effect.eliminations.some(([otherCell, otherDigit]) => otherCell === cell && otherDigit === digit)
        )
      );
      if (equivalent) return { step: equivalent, technique: simpler };
    }
    return { step, technique };
  }
  if (found) return found;
  for (const technique of LAST_RESORT) {
    const step = technique.find(grid);
    if (step) return { step, technique };
  }
  return null;
};

export const solveWithHints = (/** @type {number[]} */ board) => solveLogically(board, { find: nextHintStep });
