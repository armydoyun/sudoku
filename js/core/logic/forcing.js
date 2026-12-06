// Nishio: 후보 하나를 가정하고 싱글만 따라가서 모순을 증명한다.
import { ALL, UNITS, bit, cloneGrid, digitsOf, placeDigit, popcount } from "./grid.js";
import { hiddenSingle, nakedSingle } from "./basic.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {{ cell: number } | { unit: number, digit: number }} Contradiction */
/** @typedef {{ placements: Array<[number, number]>, units: Array<number | null>, contradiction: Contradiction }} ForcingProof */

const MAX_SINGLES = 16;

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

/** @param {Grid} start @param {number} cell @param {number} digit @returns {ForcingProof | null} */
const prove = (start, cell, digit) => {
  const g = cloneGrid(start);
  /** @type {ForcingProof["placements"]} */
  const placements = [[cell, digit]];
  /** @type {ForcingProof["units"]} */
  const units = [null];
  placeDigit(g, cell, digit);
  for (let n = 0; n <= MAX_SINGLES; n++) {
    const contradiction = contradictionIn(g);
    if (contradiction) return { placements, units, contradiction };
    if (n === MAX_SINGLES) break;
    const single = nakedSingle(g) ?? hiddenSingle(g);
    if (!single) break;
    const [next] = single.placements;
    placements.push(next);
    units.push(single.technique === "hidden-single" ? single.visual.units[0].unit : null);
    placeDigit(g, ...next);
  }
  return null;
};

/** @param {Grid} g @param {StepFilter} [accept] */
export const forcingChain = (g, accept) => {
  if (contradictionIn(g)) return null;
  const cells = g.cands.map((mask, cell) => ({ mask, cell, size: popcount(mask) })).filter(({ size }) => size >= 2);
  cells.sort((a, b) => a.size - b.size);
  for (const { cell, mask } of cells) {
    for (const digit of digitsOf(mask)) {
      const proof = prove(g, cell, digit);
      if (!proof) continue;
      const { placements, contradiction } = proof;
      const step = makeStep("forcing-chain", {
        eliminations: [[cell, digit]],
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
      if (!accept || accept(step)) return step;
    }
  }
  return null;
};
