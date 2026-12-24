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

/** 단위에서 다른 단위 밖의 빈칸으로 만들 수 있는 묶음 전부 @param {Grid} g @param {number} unit @param {number} other */
const groupsOutside = (g, unit, other) => {
  const cells = UNITS[unit].filter(c => !g.values[c] && !UNITS[other].includes(c));
  return cells.flatMap((_, i) => [...combinations(cells, i + 1)].map(set => ({ cells: set, mask: maskOf(g, set) })));
};

/**
 * loose: 바깥 묶음을 ALS(칸보다 후보가 하나 많은 묶음)로 한정하지 않는다 — 세 곳의 칸 수와 후보 종류 수만 같으면 성립한다
 * @param {Grid} g @param {StepFilter} [accept] @param {boolean} [loose]
 */
export const sueDeCoq = (g, accept, loose = false) => {
  const sets = findAls(g);
  const outside = (/** @type {number} */ unit, /** @type {number} */ other) =>
    loose
      ? groupsOutside(g, unit, other)
      : sets.filter(set => set.cells.every(c => UNITS[unit].includes(c) && !UNITS[other].includes(c)));
  for (let line = 0; line < 18; line++) {
    for (let box = 18; box < 27; box++) {
      const joint = UNITS[line].filter(c => UNITS[box].includes(c) && !g.values[c]);
      if (joint.length < 2) continue;
      const lineSets = outside(line, box);
      const boxSets = outside(box, line);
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
                  "두 바깥 묶음과 교차 칸에 서로 다른 숫자가 하나씩 필요해요. 각 숫자가 들어갈 단위에서 바깥 후보를 지워요.",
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

// Death Blossom: 중심 칸의 후보마다 그 숫자를 잃으면 잠기는 ALS를 하나 연결한다.
/** @param {Grid} g @param {StepFilter} [accept] */
export const deathBlossom = (g, accept) => {
  const sets = findAls(g);
  for (const [stem, mask] of g.cands.entries()) {
    const digits = digitsOf(mask);
    if (digits.length < 2) continue;
    const linked = digits.map(digit =>
      sets.filter(
        ({ cells, mask }) =>
          mask & bit(digit) &&
          !cells.includes(stem) &&
          cells.every(cell => !(g.cands[cell] & bit(digit)) || sees(cell, stem))
      )
    );
    if (linked.some(sets => !sets.length)) continue;
    for (const [target, available] of g.cands.entries()) {
      if (target === stem || !available) continue;
      for (const z of digitsOf(available & ~mask)) {
        const petals = linked.map(options =>
          options.find(
            ({ cells, mask }) =>
              mask & bit(z) &&
              !cells.includes(target) &&
              cells.every(cell => !(g.cands[cell] & bit(z)) || sees(cell, target))
          )
        );
        if (petals.some(petal => !petal)) continue;
        const branches = petals.map((petal, i) => ({ digit: digits[i], cells: petal.cells }));
        const cells = [...new Set(branches.flatMap(branch => branch.cells))];
        const step = makeStep("death-blossom", {
          cells: [stem, ...cells],
          digits: [...digits, z],
          eliminations: [[target, z]],
          petals: branches,
          visual: {
            cells: [
              { cell: stem, role: "pivot" },
              ...cells.map(cell => ({ cell, role: /** @type {const} */ ("pattern") })),
            ],
            cands: onCands(marksOf(g, [stem, ...cells])),
          },
        });
        if (!accept || accept(step)) return step;
      }
    }
  }
  return null;
};
