// 네 모서리 상자의 16칸을 행·열·상자별 숫자 16자리로 덮는 SK 루프.
import { UNITS, bit, boxOf, combinations, popcount } from "./grid.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {{ anchors: number[], locks: Array<{unit: number, digit: number}> }} SkProof */

const lines = Array.from({ length: 9 }, (_, index) => index);
const pairs = [...combinations(lines, 2)].filter(([a, b]) => Math.floor(a / 3) !== Math.floor(b / 3));
const covers = Array.from({ length: 256 }, (_, mask) => mask).sort((a, b) => popcount(a) - popcount(b));
const neighbors = lines.map(line =>
  lines.filter(other => other !== line && Math.floor(line / 3) === Math.floor(other / 3))
);
const SIZE = 16;

/** @param {Grid} grid @param {number[]} rows @param {number[]} cols @param {number[]} anchors */
const loopOf = (grid, rows, cols, anchors) => {
  const units = [...rows, ...cols.map(col => col + 9)];
  /** @type {Array<{ units: number, cells: number[] }>} */
  const segments = [];
  rows.forEach((row, i) => {
    cols.forEach((col, j) => {
      const box = 1 << units.length;
      units.push(18 + boxOf(row * 9 + col));
      segments.push({ units: box | (1 << i), cells: neighbors[col].map(other => row * 9 + other) });
      segments.push({ units: box | (1 << (j + 2)), cells: neighbors[row].map(other => other * 9 + col) });
    });
  });
  const cells = segments.flatMap(segment => segment.cells);
  if (cells.some(cell => !grid.cands[cell])) return null;
  const masks = segments.map(({ cells: [a, b] }) => grid.cands[a] | grid.cands[b]);
  /** @type {SkProof["locks"]} */
  const locks = [];
  for (let digit = 1; digit <= 9; digit++) {
    const needed = segments.filter((_, i) => masks[i] & bit(digit));
    // 모든 근거 후보를 덮으면서 자리 수가 가장 적은 단위 조합을 숫자별로 구한다.
    const cover = covers.find(mask => needed.every(segment => segment.units & mask));
    units.forEach((unit, index) => {
      if (cover & (1 << index)) locks.push({ unit, digit });
    });
    if (locks.length > SIZE) return null;
  }
  if (locks.length !== SIZE) return null;
  const selected = new Set(cells);
  const eliminations = locks.flatMap(({ unit, digit }) =>
    UNITS[unit]
      .filter(cell => !selected.has(cell) && grid.cands[cell] & bit(digit))
      .map(cell => /** @type {[number, number]} */ ([cell, digit]))
  );
  if (!eliminations.length) return null;
  return makeStep("sk-loop", {
    cells,
    digits: locks.map(lock => lock.digit),
    eliminations,
    skLoop: { anchors, locks },
    visual: {
      cells: cells.map(cell => ({ cell, role: "pattern" })),
      units: locks.map(({ unit }) => ({ unit, role: "cover" })),
      cands: onCands(
        cells.flatMap(cell =>
          locks
            .filter(({ unit, digit }) => UNITS[unit].includes(cell) && grid.cands[cell] & bit(digit))
            .map(({ digit }) => /** @type {[number, number]} */ ([cell, digit]))
        )
      ),
    },
  });
};

/** @param {Grid} grid @param {StepFilter} [accept] */
export const skLoop = (grid, accept) => {
  for (const rows of pairs) {
    for (const cols of pairs) {
      const anchors = rows.flatMap(row => cols.map(col => row * 9 + col));
      if (!anchors.every(cell => grid.values[cell])) continue;
      const step = loopOf(grid, rows, cols, anchors);
      if (step && (!accept || accept(step))) return step;
    }
  }
  return null;
};
