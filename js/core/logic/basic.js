// 기초·중급 해법: 싱글, 교차(포인팅·클레이밍), 네이키드·히든 부분집합.
// 각 해법은 (grid) => Step | null. 가장 먼저 찾은 한 수만 돌려준다(풀이기가 적용하고 처음부터 다시 찾는다).
import {
  CELL_UNITS,
  UNITS,
  bit,
  boxOf,
  cellName,
  cellsWith,
  colOf,
  combinations,
  digitsOf,
  onlyDigit,
  popcount,
  rowOf,
  unitName,
} from "./grid.js";
import { makeStep } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").Step} Step */

/** 풀 하우스: 단위에 빈칸이 하나만 남으면 남은 숫자 */
export const fullHouse = (/** @type {Grid} */ g) => {
  for (let u = 0; u < 27; u++) {
    const empty = UNITS[u].filter(c => g.values[c] === 0);
    if (empty.length !== 1) continue;
    const c = empty[0];
    if (popcount(g.cands[c]) !== 1) continue;
    const d = onlyDigit(g.cands[c]);
    return makeStep("full-house", {
      placements: [[c, d]],
      cells: [c],
      digits: [d],
      detail: `${unitName(u)}에 빈칸이 ${cellName(c)} 하나뿐 — 따라서 ${d}`,
    });
  }
  return null;
};

/** 네이키드 싱글: 후보가 하나뿐인 칸 */
export const nakedSingle = (/** @type {Grid} */ g) => {
  for (let c = 0; c < 81; c++) {
    if (g.values[c] || popcount(g.cands[c]) !== 1) continue;
    const d = onlyDigit(g.cands[c]);
    return makeStep("naked-single", {
      placements: [[c, d]],
      cells: [c],
      digits: [d],
      detail: `${cellName(c)}에 들어갈 수 있는 숫자는 ${d}뿐`,
    });
  }
  return null;
};

/** 히든 싱글: 단위 안에서 숫자가 들어갈 자리가 한 칸뿐 */
export const hiddenSingle = (/** @type {Grid} */ g) => {
  // 사람이 찾는 순서처럼 상자 — 따라서 행 — 따라서 열
  for (const u of [...Array(9).keys()].map(k => 18 + k).concat([...Array(18).keys()])) {
    for (let d = 1; d <= 9; d++) {
      if (UNITS[u].some(c => g.values[c] === d)) continue;
      const where = cellsWith(g, UNITS[u], d);
      if (where.length !== 1) continue;
      const c = where[0];
      return makeStep("hidden-single", {
        placements: [[c, d]],
        cells: [c],
        digits: [d],
        detail: `${unitName(u)}에서 ${d}가 들어갈 곳은 ${cellName(c)}뿐`,
      });
    }
  }
  return null;
};

/** 포인팅(교차 1형): 상자 안의 숫자 d 후보가 한 줄에만 있으면 그 줄의 상자 밖에서 d를 지운다 */
export const pointing = (/** @type {Grid} */ g) => {
  for (let b = 0; b < 9; b++) {
    const box = UNITS[18 + b];
    for (let d = 1; d <= 9; d++) {
      const where = cellsWith(g, box, d);
      if (where.length < 2) continue;
      for (const [line, key] of /** @type {const} */ ([
        [rowOf, 0],
        [colOf, 9],
      ])) {
        const l = line(where[0]);
        if (!where.every(c => line(c) === l)) continue;
        const elim = UNITS[key + l].filter(c => boxOf(c) !== b && g.cands[c] & bit(d));
        if (elim.length)
          return makeStep("pointing", {
            eliminations: elim.map(c => [c, d]),
            cells: where,
            digits: [d],
            detail: `${unitName(18 + b)}의 ${d}는 ${unitName(key + l)}에만 — 따라서 ${unitName(key + l)}의 나머지에서 ${d} 제거`,
          });
      }
    }
  }
  return null;
};

/** 클레이밍(교차 2형): 줄 안의 숫자 d 후보가 한 상자에만 있으면 그 상자의 나머지에서 d를 지운다 */
export const claiming = (/** @type {Grid} */ g) => {
  for (let u = 0; u < 18; u++) {
    for (let d = 1; d <= 9; d++) {
      const where = cellsWith(g, UNITS[u], d);
      if (where.length < 2) continue;
      const b = boxOf(where[0]);
      if (!where.every(c => boxOf(c) === b)) continue;
      const elim = UNITS[18 + b].filter(c => !UNITS[u].includes(c) && g.cands[c] & bit(d));
      if (elim.length)
        return makeStep("claiming", {
          eliminations: elim.map(c => [c, d]),
          cells: where,
          digits: [d],
          detail: `${unitName(u)}의 ${d}는 ${unitName(18 + b)} 안에만 — 따라서 상자의 나머지에서 ${d} 제거`,
        });
    }
  }
  return null;
};

const SUBSET_NAMES = { 2: "페어", 3: "트리플", 4: "쿼드" };

/**
 * 네이키드 부분집합: 단위 안 n칸의 후보를 합쳐 정확히 n개 숫자 — 따라서 그 숫자들을 단위의 다른 칸에서 지운다
 * @param {2 | 3 | 4} n
 */
export const nakedSubset = n => {
  const id = /** @type {const} */ ({ 2: "naked-pair", 3: "naked-triple", 4: "naked-quad" })[n];
  return (/** @type {Grid} */ g) => {
    for (let u = 0; u < 27; u++) {
      const empty = UNITS[u].filter(c => g.values[c] === 0);
      if (empty.length <= n) continue;
      const pool = empty.filter(c => popcount(g.cands[c]) <= n);
      for (const set of combinations(pool, n)) {
        const mask = set.reduce((m, c) => m | g.cands[c], 0);
        if (popcount(mask) !== n) continue;
        const elim = empty
          .filter(c => !set.includes(c))
          .flatMap(c => digitsOf(g.cands[c] & mask).map(d => /** @type {[number, number]} */ ([c, d])));
        if (elim.length)
          return makeStep(id, {
            eliminations: elim,
            cells: set,
            digits: digitsOf(mask),
            detail: `${unitName(u)}의 ${set.map(cellName).join("·")}에 ${digitsOf(mask).join("")}만 — 따라서 네이키드 ${SUBSET_NAMES[n]}`,
          });
      }
    }
    return null;
  };
};

/**
 * 히든 부분집합: 단위 안 n개 숫자가 들어갈 자리가 정확히 n칸 — 따라서 그 칸들의 다른 후보를 지운다
 * @param {2 | 3 | 4} n
 */
export const hiddenSubset = n => {
  const id = /** @type {const} */ ({ 2: "hidden-pair", 3: "hidden-triple", 4: "hidden-quad" })[n];
  return (/** @type {Grid} */ g) => {
    for (let u = 0; u < 27; u++) {
      const empty = UNITS[u].filter(c => g.values[c] === 0);
      if (empty.length <= n) continue;
      const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => !UNITS[u].some(c => g.values[c] === d));
      // 숫자마다 자리 수가 2~n개인 것만
      const pool = free.filter(d => {
        const k = cellsWith(g, UNITS[u], d).length;
        return k >= 1 && k <= n;
      });
      for (const digits of combinations(pool, n)) {
        const cells = [...new Set(digits.flatMap(d => cellsWith(g, UNITS[u], d)))];
        if (cells.length !== n) continue;
        const mask = digits.reduce((m, d) => m | bit(d), 0);
        const elim = cells.flatMap(c =>
          digitsOf(g.cands[c] & ~mask).map(d => /** @type {[number, number]} */ ([c, d]))
        );
        if (elim.length)
          return makeStep(id, {
            eliminations: elim,
            cells,
            digits,
            detail: `${unitName(u)}에서 ${digits.join("")}는 ${cells.map(cellName).join("·")}에만 — 따라서 히든 ${SUBSET_NAMES[n]}`,
          });
      }
    }
    return null;
  };
};

/** 칸이 속한 단위들(다른 해법이 쓴다) */
export const unitsOf = (/** @type {number} */ c) => CELL_UNITS[c];
