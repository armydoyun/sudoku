// 숫자 하나로 푸는 고급 해법: 피시(X-Wing · Swordfish · Jellyfish), 스카이스크래퍼, 투스트링 카이트, 빈 사각형.
import { UNITS, bit, boxOf, cellName, cellsWith, colOf, combinations, rowOf, sees, unitName } from "./grid.js";
import { makeStep } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */

const FISH = /** @type {const} */ ({
  2: ["x-wing", "X-Wing"],
  3: ["swordfish", "Swordfish"],
  4: ["jellyfish", "Jellyfish"],
});

/**
 * 기본 피시: n개 줄(기준)에서 숫자 d가 모두 같은 n개 칸 줄(덮개) 안에만 있으면, 덮개 줄의 다른 칸에서 d를 지운다.
 * @param {2 | 3 | 4} n
 */
export const fish = n => (/** @type {Grid} */ g) => {
  for (let d = 1; d <= 9; d++) {
    for (const rowsBase of [true, false]) {
      const base = rowsBase ? 0 : 9;
      const cover = rowsBase ? 9 : 0;
      const pos = rowsBase ? colOf : rowOf;
      const lines = [];
      for (let l = 0; l < 9; l++) {
        const where = cellsWith(g, UNITS[base + l], d);
        if (where.length >= 2 && where.length <= n) lines.push({ l, where });
      }
      for (const set of combinations(lines, n)) {
        const covers = [...new Set(set.flatMap(s => s.where.map(pos)))];
        if (covers.length !== n) continue;
        const baseCells = set.flatMap(s => s.where);
        const elim = covers.flatMap(k => cellsWith(g, UNITS[cover + k], d).filter(c => !baseCells.includes(c)));
        if (elim.length)
          return makeStep(FISH[n][0], {
            eliminations: elim.map(c => [c, d]),
            cells: baseCells,
            digits: [d],
            detail: `${d}: ${set.map(s => unitName(base + s.l)).join("·")}의 ${d}가 ${covers.map(k => unitName(cover + k)).join("·")} 안에만 — 따라서 ${FISH[n][1]}`,
          });
      }
    }
  }
  return null;
};

/** 숫자 d의 강한 링크(단위 안에 후보가 정확히 둘): [칸, 칸, 단위] */
export const conjugatePairs = (/** @type {Grid} */ g, /** @type {number} */ d) => {
  /** @type {Array<[number, number, number]>} */
  const out = [];
  for (let u = 0; u < 27; u++) {
    const where = cellsWith(g, UNITS[u], d);
    if (where.length === 2) out.push([where[0], where[1], u]);
  }
  return out;
};

/** 두 칸을 모두 보는(같은 단위에 있는) 칸 중 d 후보가 있는 칸 */
const seenByBoth = (
  /** @type {Grid} */ g,
  /** @type {number} */ a,
  /** @type {number} */ b,
  /** @type {number} */ d,
  /** @type {number[]} */ skip
) => {
  const out = [];
  for (let c = 0; c < 81; c++) if (g.cands[c] & bit(d) && !skip.includes(c) && sees(c, a) && sees(c, b)) out.push(c);
  return out;
};

/**
 * 강한 링크 둘을 약한 링크 하나로 잇는 단일 숫자 패턴(터보 피시 계열).
 * 강한 링크 [a1 = a2], [b1 = b2]에서 a2와 b1이 서로 보면 a1, b2 중 하나는 참 — 따라서 둘을 모두 보는 칸에서 d 제거.
 * @param {"skyscraper" | "kite"} kind  skyscraper: 같은 방향(행·행 또는 열·열) 두 링크 · kite: 행 하나·열 하나가 상자에서 만남
 */
const turbot = kind => (/** @type {Grid} */ g) => {
  for (let d = 1; d <= 9; d++) {
    const links = conjugatePairs(g, d).filter(([, , u]) => u < 18);
    for (let i = 0; i < links.length; i++) {
      for (let j = 0; j < links.length; j++) {
        if (i === j) continue;
        const [x1, x2, ua] = links[i];
        const [y1, y2, ub] = links[j];
        const sameKind = ua < 9 === ub < 9;
        if (kind === "skyscraper" ? !sameKind || ua === ub : sameKind) continue;
        for (const [a1, a2] of [
          [x1, x2],
          [x2, x1],
        ]) {
          for (const [b1, b2] of [
            [y1, y2],
            [y2, y1],
          ]) {
            if (new Set([a1, a2, b1, b2]).size !== 4) continue;
            if (kind === "skyscraper") {
              // 바닥(a2·b1)이 같은 칸 줄, 꼭대기(a1·b2)는 다른 줄
              const pos = ua < 9 ? colOf : rowOf;
              if (pos(a2) !== pos(b1) || pos(a1) === pos(b2)) continue;
            } else if (boxOf(a2) !== boxOf(b1) || boxOf(a1) === boxOf(a2) || boxOf(b2) === boxOf(b1)) continue;
            const elim = seenByBoth(g, a1, b2, d, [a1, a2, b1, b2]);
            if (elim.length)
              return makeStep(kind === "skyscraper" ? "skyscraper" : "two-string-kite", {
                eliminations: elim.map(c => [c, d]),
                cells: [a1, a2, b1, b2],
                digits: [d],
                detail: `${d}: ${unitName(ua)}(${cellName(a1)}=${cellName(a2)})와 ${unitName(ub)}(${cellName(b1)}=${cellName(b2)}) — 따라서 ${cellName(a1)}·${cellName(b2)} 중 하나는 ${d}`,
                chain: [
                  [a1, d],
                  [a2, d],
                  [b1, d],
                  [b2, d],
                ],
              });
          }
        }
      }
    }
  }
  return null;
};

export const skyscraper = turbot("skyscraper");
export const twoStringKite = turbot("kite");

/**
 * 빈 사각형(Empty Rectangle): 상자 안의 d 후보가 한 행 R과 한 열 C 위에만(십자) 있고,
 * 상자 밖의 열 X에 강한 링크 (R, X) = (q, X)가 있으면 (q, C)에서 d 제거. 행·열을 바꾼 경우도 같다.
 */
export const emptyRectangle = (/** @type {Grid} */ g) => {
  for (let d = 1; d <= 9; d++) {
    for (let b = 0; b < 9; b++) {
      const box = UNITS[18 + b];
      const where = cellsWith(g, box, d);
      if (where.length < 2) continue;
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      for (let R = br; R < br + 3; R++) {
        for (let C = bc; C < bc + 3; C++) {
          if (!where.every(c => rowOf(c) === R || colOf(c) === C)) continue;
          // 한 줄에만 있으면 포인팅이다 — 따라서 십자의 양쪽 팔에 모두 후보가 있어야 한다
          if (where.every(c => rowOf(c) === R) || where.every(c => colOf(c) === C)) continue;
          for (const byCol of [true, false]) {
            // byCol: 열 X의 강한 링크(한쪽 끝이 행 R) — 따라서 (q, C) 제거. 아니면 행 Y의 강한 링크(한쪽 끝이 열 C) — 따라서 (R, q) 제거
            for (let x = 0; x < 9; x++) {
              if (byCol ? Math.floor(x / 3) === b % 3 : Math.floor(x / 3) === Math.floor(b / 3)) continue;
              const line = cellsWith(g, UNITS[(byCol ? 9 : 0) + x], d);
              if (line.length !== 2) continue;
              for (const [p, q] of [
                [line[0], line[1]],
                [line[1], line[0]],
              ]) {
                if (byCol ? rowOf(p) !== R : colOf(p) !== C) continue;
                const qLine = byCol ? rowOf(q) : colOf(q);
                if (byCol ? Math.floor(qLine / 3) === Math.floor(b / 3) : Math.floor(qLine / 3) === b % 3) continue;
                const target = byCol ? qLine * 9 + C : R * 9 + qLine;
                if (!(g.cands[target] & bit(d))) continue;
                return makeStep("empty-rectangle", {
                  eliminations: [[target, d]],
                  cells: [...where, p, q],
                  digits: [d],
                  detail: `${d}: ${unitName(18 + b)}의 ${d}는 ${R + 1}행·${C + 1}열 십자 위에만, ${unitName((byCol ? 9 : 0) + x)}의 ${cellName(p)}=${cellName(q)} — 따라서 빈 사각형`,
                });
              }
            }
          }
        }
      }
    }
  }
  return null;
};
