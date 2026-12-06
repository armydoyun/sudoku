// Nishio: 후보 하나를 가정하고 싱글만 따라가서 모순을 증명한다.
import { ALL, UNITS, bit, cloneGrid, digitsOf, placeDigit, popcount } from "./grid.js";
import { hiddenSingle, nakedSingle } from "./basic.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {{ cell: number } | { unit: number, digit: number }} Contradiction */
/** @typedef {[number, number]} Mark */
/** @typedef {{ placements: Mark[], units: Array<number | null> }} ForcingTrace */
/** @typedef {ForcingTrace & { contradiction: Contradiction }} ForcingProof */
/** @typedef {ForcingTrace & ({ contradiction: Contradiction } | { split: { unit: number | null, branches: ForcingProof[] } })} NetProof */

export const MAX_SINGLES = 16;
export const NET_SINGLES = 36;
const NET_TRIALS = 6000;

/** @param {Grid} g @returns {Contradiction | null} */
const contradictionIn = g => {
  const cell = g.values.findIndex((value, c) => !value && !g.cands[c]);
  if (cell !== -1) return { cell };
  for (const [unit, cells] of UNITS.entries()) {
    const present = cells.reduce((mask, c) => mask | (g.values[c] ? bit(g.values[c]) : g.cands[c]), 0);
    const [digit] = digitsOf(ALL & ~present);
    if (digit) return { unit, digit };
  }
  return null;
};

/** @param {Grid} start @param {Mark} assumption @param {number} limit */
const trace = (start, assumption, limit) => {
  const g = cloneGrid(start);
  /** @type {ForcingProof["placements"]} */
  const placements = [assumption];
  /** @type {ForcingProof["units"]} */
  const units = [null];
  placeDigit(g, ...assumption);
  for (let n = 0; n <= limit; n++) {
    const contradiction = contradictionIn(g);
    if (contradiction) return { grid: g, placements, units, contradiction };
    if (n === limit) break;
    const single = nakedSingle(g) ?? hiddenSingle(g);
    if (!single) break;
    const [next] = single.placements;
    placements.push(next);
    units.push(single.technique === "hidden-single" ? single.visual.units[0].unit : null);
    placeDigit(g, ...next);
  }
  return { grid: g, placements, units, contradiction: null };
};

/** @param {Grid} g */
const assumptions = g =>
  g.cands
    .map((mask, cell) => ({ mask, cell, size: popcount(mask) }))
    .filter(({ size }) => size >= 2)
    .sort((a, b) => a.size - b.size)
    .flatMap(({ cell, mask }) => digitsOf(mask).map(digit => /** @type {Mark} */ ([cell, digit])));

/** @param {ForcingProof} proof @param {string} [detail] */
export const chainStep = (proof, detail) => {
  const { placements, contradiction } = proof;
  const [[cell, digit]] = placements;
  return makeStep("forcing-chain", {
    eliminations: [[cell, digit]],
    detail,
    cells: placements.map(([c]) => c),
    digits: placements.map(([, d]) => d),
    forcing: proof,
    visual: {
      cells: [
        { cell, role: "pivot" },
        ...("cell" in contradiction ? [{ cell: contradiction.cell, role: /** @type {const} */ ("pattern") }] : []),
      ],
      units: "unit" in contradiction ? [{ unit: contradiction.unit, role: "focus" }] : [],
      cands: onCands(placements.slice(1)),
    },
  });
};

/** @param {Grid} g @param {StepFilter} [accept] */
export const forcingChain = (g, accept) => {
  if (contradictionIn(g)) return null;
  for (const [cell, digit] of assumptions(g)) {
    const { placements, units, contradiction } = trace(g, [cell, digit], MAX_SINGLES);
    if (!contradiction) continue;
    const step = chainStep({ placements, units, contradiction });
    if (!accept || accept(step)) return step;
  }
  return null;
};

/** @param {Grid} grid */
function* splits(grid) {
  const seen = new Set();
  for (const [cell, mask] of grid.cands.entries()) {
    if (popcount(mask) === 2)
      yield { unit: null, choices: digitsOf(mask).map(digit => /** @type {Mark} */ ([cell, digit])) };
  }
  for (const [unit, cells] of UNITS.entries()) {
    for (let digit = 1; digit <= 9; digit++) {
      const places = cells.filter(cell => grid.cands[cell] & bit(digit));
      if (places.length !== 2) continue;
      const key = `${places[0]}:${places[1]}:${digit}`;
      if (seen.has(key)) continue;
      seen.add(key);
      yield { unit, choices: places.map(cell => /** @type {Mark} */ ([cell, digit])) };
    }
  }
}

/** @param {NetProof} proof @param {string} [detail] */
export const netStep = (proof, detail) => {
  const [[cell, digit]] = proof.placements;
  const cands =
    "split" in proof
      ? [...proof.placements.slice(1), ...proof.split.branches.map(branch => branch.placements[0])]
      : proof.placements.slice(1);
  return makeStep("forcing-net", {
    cells: [cell, ...cands.map(([index]) => index)],
    digits: [digit, ...cands.map(([, value]) => value)],
    eliminations: [[cell, digit]],
    forcingNet: proof,
    detail,
    visual: {
      cells: [{ cell, role: "pivot" }],
      cands: onCands(cands),
    },
  });
};

/** @param {Grid} grid @param {StepFilter} [accept] */
export const forcingNet = (grid, accept) => {
  if (contradictionIn(grid)) return null;
  const open = [];
  for (const choice of assumptions(grid)) {
    const { grid: branch, placements, units, contradiction } = trace(grid, choice, NET_SINGLES);
    if (!contradiction) {
      open.push({ branch, placements, units });
      continue;
    }
    const step = netStep({ placements, units, contradiction });
    if (!accept || accept(step)) return step;
  }
  let trials = 0;
  for (const { branch, placements, units } of open) {
    for (const { unit, choices } of splits(branch)) {
      /** @type {ForcingProof[]} */
      const branches = [];
      for (const choice of choices) {
        if (++trials > NET_TRIALS) return null;
        const { placements, units, contradiction } = trace(branch, choice, NET_SINGLES);
        if (!contradiction) break;
        branches.push({ placements, units, contradiction });
      }
      if (branches.length !== choices.length) continue;
      const step = netStep({ placements, units, split: { unit, branches } });
      if (!accept || accept(step)) return step;
    }
  }
  return null;
};
