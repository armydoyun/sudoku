import { UNITS, bit, combinations, digitsOf, popcount, sees } from "./grid.js";
import { findAls } from "./als.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {[number, number]} Mark */
const maskOf = (/** @type {Grid} */ g, /** @type {number[]} */ cells) =>
  cells.reduce((mask, cell) => mask | g.cands[cell], 0);
const marksOf = (/** @type {Grid} */ g, /** @type {number[]} */ cells) =>
  cells.flatMap(cell => digitsOf(g.cands[cell]).map(d => /** @type {Mark} */ ([cell, d])));

/** @param {Grid} g @param {StepFilter} [accept] */
export const sueDeCoq = (g, accept) => {
  const sets = findAls(g);
  for (let line = 0; line < 18; line++) {
    for (let box = 18; box < 27; box++) {
      const joint = UNITS[line].filter(c => UNITS[box].includes(c) && !g.values[c]);
      if (joint.length < 2) continue;
      const lineSets = sets.filter(set => set.cells.every(c => UNITS[line].includes(c) && !UNITS[box].includes(c)));
      const boxSets = sets.filter(set => set.cells.every(c => UNITS[box].includes(c) && !UNITS[line].includes(c)));
      for (let size = 2; size <= joint.length; size++)
        for (const center of combinations(joint, size)) {
          const mask = maskOf(g, center);
          for (const a of lineSets)
            for (const b of boxSets) {
              if (a.mask & b.mask || (a.mask | b.mask) & ~mask) continue;
              if (popcount(mask) !== size + a.cells.length + b.cells.length) continue;
              const neutral = mask & ~(a.mask | b.mask);
              const cells = [...center, ...a.cells, ...b.cells];
              const eliminations = [...new Set([...UNITS[line], ...UNITS[box]])]
                .filter(c => !cells.includes(c))
                .flatMap(c => {
                  const remove =
                    (UNITS[line].includes(c) ? a.mask | neutral : 0) | (UNITS[box].includes(c) ? b.mask | neutral : 0);
                  return digitsOf(g.cands[c] & remove).map(d => /** @type {Mark} */ ([c, d]));
                });
              if (!eliminations.length) continue;
              const step = makeStep("sue-de-coq", {
                cells,
                digits: digitsOf(mask),
                eliminations,
                detail:
                  "교차 칸을 채우려면 줄 쪽과 상자 쪽의 후보 묶음에서 하나씩 써야 해요. 두 단위에 갇힌 숫자는 그 단위의 다른 칸에서 지워요.",
                visual: {
                  units: [
                    { unit: line, role: "base" },
                    { unit: box, role: "cover" },
                  ],
                  cands: [
                    ...onCands(marksOf(g, center)),
                    ...onCands(marksOf(g, a.cells), "a"),
                    ...onCands(marksOf(g, b.cells), "b"),
                  ],
                },
              });
              if (!accept || accept(step)) return step;
            }
        }
    }
  }
  return null;
};

/** @param {Grid} g @param {StepFilter} [accept] */
export const alsChain = (g, accept) => {
  const sets = findAls(g);
  const holders = (/** @type {number[]} */ cells, /** @type {number} */ d) => cells.filter(c => g.cands[c] & bit(d));
  const adjacency = new Map();
  const links = (/** @type {number} */ from) => {
    if (adjacency.has(from)) return adjacency.get(from);
    const a = sets[from];
    /** @type {Array<{ to: number, digit: number }>} */
    const neighbors = [];
    sets.forEach((b, to) => {
      if (from === to || a.cells.some(c => b.cells.includes(c))) return;
      for (const digit of digitsOf(a.mask & b.mask))
        if (holders(a.cells, digit).every(c => holders(b.cells, digit).every(p => sees(c, p))))
          neighbors.push({ to, digit });
    });
    adjacency.set(from, neighbors);
    return neighbors;
  };
  // Disjoint ALSs with distinct adjacent RCCs. The first/last RCC must differ from the endpoint digit.
  const search = (/** @type {number[]} */ path, /** @type {number[]} */ digits, /** @type {number[]} */ cells) => {
    const first = sets[path[0]];
    const last = sets[path.at(-1)];
    if (path.length >= 3) {
      for (const z of digitsOf(first.mask & last.mask & ~bit(digits[0]) & ~bit(digits.at(-1)))) {
        const ends = [...holders(first.cells, z), ...holders(last.cells, z)];
        const eliminations = g.cands.flatMap((mask, cell) =>
          mask & bit(z) && !cells.includes(cell) && ends.every(p => sees(cell, p))
            ? [/** @type {Mark} */ ([cell, z])]
            : []
        );
        if (!eliminations.length) continue;
        const step = makeStep("als-chain", {
          cells,
          digits: [...digits, z],
          alsLinks: [...digits],
          eliminations,
          detail: `후보 묶음 ${path.length}개가 ${digits.join("·")}로 이어져요. 첫 묶음에 ${z}가 없다면 마지막 묶음에 반드시 있어요. 두 끝의 자리를 모두 보는 후보를 지워요.`,
          visual: {
            cells: path.flatMap((index, i) =>
              sets[index].cells.map(cell => ({
                cell,
                role: /** @type {const} */ ("pattern"),
                group: /** @type {const} */ (["A", "B", "C", "D"])[i],
              }))
            ),
            cands: onCands(marksOf(g, cells).filter(([, d]) => digits.includes(d) || d === z)),
          },
        });
        if (!accept || accept(step)) return step;
      }
    }
    if (path.length === 4) return null;
    for (const { to, digit } of links(path.at(-1))) {
      if (digit === digits.at(-1) || sets[to].cells.some(c => cells.includes(c))) continue;
      const result = search([...path, to], [...digits, digit], [...cells, ...sets[to].cells]);
      if (result) return result;
    }
    return null;
  };
  for (let i = 0; i < sets.length; i++) {
    const result = search([i], [], sets[i].cells);
    if (result) return result;
  }
  return null;
};
