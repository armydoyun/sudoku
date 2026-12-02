// ALS-XZ: ALS(Almost Locked Set) = 한 단위 안 N칸에 후보가 N+1개인 묶음(하나만 빠지면 잠긴다).
// 두 ALS A·B가 숫자 X를 "제한 공통 후보"로 가지면(A의 X 자리와 B의 X 자리가 모두 서로 봄) X는 둘 중 한쪽에만 들어간다.
// 그러면 다른 공통 숫자 Z는 A나 B 어딘가에 반드시 있다 → A·B의 Z 자리를 모두 보는 칸에서 Z 제거.
import { UNITS, bit, combinations, digitsOf, popcount, sees, josa } from "./grid.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */

const MAX_ALS = 4; // ALS 크기 상한(칸 수)

/** @param {Grid} g */
export const findAls = g => {
  /** @type {Map<string, { cells: number[], mask: number }>} */
  const out = new Map();
  for (const unit of UNITS) {
    const empty = unit.filter(c => !g.values[c]);
    for (let n = 1; n <= Math.min(MAX_ALS, empty.length - 1); n++) {
      for (const cells of combinations(empty, n)) {
        const mask = cells.reduce((m, c) => m | g.cands[c], 0);
        if (popcount(mask) !== n + 1) continue;
        const key = cells.join(",");
        if (!out.has(key)) out.set(key, { cells, mask });
      }
    }
  }
  return [...out.values()];
};

export const alsXz = (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
  const list = findAls(g);
  /** @param {number[]} cells @param {number} d */
  const holders = (cells, d) => cells.filter(c => g.cands[c] & bit(d));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i];
      const B = list[j];
      const common = A.mask & B.mask;
      if (popcount(common) < 2) continue;
      if (A.cells.some(c => B.cells.includes(c))) continue;
      for (const x of digitsOf(common)) {
        const ax = holders(A.cells, x);
        const bx = holders(B.cells, x);
        if (!ax.every(a => bx.every(b => sees(a, b)))) continue;
        for (const z of digitsOf(common & ~bit(x))) {
          const zs = [...holders(A.cells, z), ...holders(B.cells, z)];
          const elim = [];
          for (let c = 0; c < 81; c++) {
            if (!(g.cands[c] & bit(z)) || A.cells.includes(c) || B.cells.includes(c)) continue;
            if (zs.every(h => sees(c, h))) elim.push(c);
          }
          if (elim.length) {
            const step = makeStep("als-xz", {
              eliminations: elim.map(c => [c, z]),
              cells: [...A.cells, ...B.cells],
              digits: [x, z],
              detail: `두 묶음 A(${digitsOf(A.mask).join("")})·B(${digitsOf(B.mask).join("")})에서 ${josa(x, "은")} 한쪽에만 들어가요. 그래서 ${josa(z, "은")} A나 B에 반드시 있어요.`,
              visual: {
                cells: [
                  ...A.cells.map(cell => ({ cell, role: /** @type {const} */ ("a") })),
                  ...B.cells.map(cell => ({ cell, role: /** @type {const} */ ("b") })),
                ],
                cands: [...onCands([...ax, ...bx].map(c => [c, x])), ...onCands(zs.map(c => [c, z]))],
              },
            });
            if (!accept || accept(step)) return step;
          }
        }
      }
    }
  }
  return null;
};
