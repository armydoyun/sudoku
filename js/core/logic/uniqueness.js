// 유일성 해법: 해가 하나뿐인 퍼즐에서만 쓸 수 있다(이 게임의 퍼즐은 늘 해가 하나).
// 유니크 렉탱글: 두 행·두 열·두 상자에 걸친 네 빈칸이 모두 {a,b}만 가지면 a·b를 맞바꾼 두 번째 해가 생긴다 — 따라서 그 모양을 피한다.
import { bit, boxOf, cellName, colOf, digitsOf, popcount, rowOf } from "./grid.js";
import { seenByAll } from "./wings.js";
import { makeStep } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */

/** 두 상자에 걸친 직사각형 네 칸 [r1c1, r1c2, r2c1, r2c2] (모두 빈칸) */
function* rectangles(/** @type {Grid} */ g) {
  for (let r1 = 0; r1 < 9; r1++)
    for (let r2 = r1 + 1; r2 < 9; r2++)
      for (let c1 = 0; c1 < 9; c1++)
        for (let c2 = c1 + 1; c2 < 9; c2++) {
          const cells = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
          if (new Set(cells.map(boxOf)).size !== 2) continue;
          if (cells.some(c => g.values[c])) continue;
          yield cells;
        }
}

/** 1형: 세 칸이 정확히 {a,b} — 따라서 넷째 칸에서 a·b 제거 */
export const uniqueRectangle1 = (/** @type {Grid} */ g) => {
  for (const cells of rectangles(g)) {
    const common = cells.reduce((m, c) => m & g.cands[c], 0b111111111);
    if (popcount(common) < 2) continue;
    for (const pair of pairs(common)) {
      const exact = cells.filter(c => g.cands[c] === pair);
      if (exact.length !== 3) continue;
      const extra = cells.find(c => g.cands[c] !== pair);
      if (extra === undefined) continue;
      return makeStep("unique-rectangle-1", {
        eliminations: digitsOf(pair).map(d => [extra, d]),
        cells,
        digits: digitsOf(pair),
        detail: `${cells.map(cellName).join("·")}가 모두 ${digitsOf(pair).join("")}면 해가 둘 — 따라서 ${cellName(extra)}는 ${digitsOf(pair).join("")}가 아니다`,
      });
    }
  }
  return null;
};

/** 2형: 같은 줄의 두 칸이 정확히 {a,b}, 나머지 두 칸이 정확히 {a,b,c} — 따라서 그 두 칸 중 하나는 c — 따라서 둘을 보는 칸에서 c 제거 */
export const uniqueRectangle2 = (/** @type {Grid} */ g) => {
  for (const cells of rectangles(g)) {
    const common = cells.reduce((m, c) => m & g.cands[c], 0b111111111);
    if (popcount(common) < 2) continue;
    for (const pair of pairs(common)) {
      const floor = cells.filter(c => g.cands[c] === pair);
      if (floor.length !== 2) continue;
      if (rowOf(floor[0]) !== rowOf(floor[1]) && colOf(floor[0]) !== colOf(floor[1])) continue;
      const roof = cells.filter(c => !floor.includes(c));
      if (g.cands[roof[0]] !== g.cands[roof[1]] || popcount(g.cands[roof[0]]) !== 3) continue;
      const extra = digitsOf(g.cands[roof[0]] & ~pair)[0];
      const elim = seenByAll(g, roof, extra).filter(c => !cells.includes(c));
      if (elim.length)
        return makeStep("unique-rectangle-2", {
          eliminations: elim.map(c => [c, extra]),
          cells,
          digits: [...digitsOf(pair), extra],
          detail: `${cells.map(cellName).join("·")}에서 ${cellName(roof[0])}·${cellName(roof[1])} 중 하나는 ${extra}여야 해가 하나 — 따라서 둘을 보는 칸에서 ${extra} 제거`,
        });
    }
  }
  return null;
};

/** 마스크에서 두 숫자씩 */
const pairs = (/** @type {number} */ mask) => {
  const ds = digitsOf(mask);
  const out = [];
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) out.push(bit(ds[i]) | bit(ds[j]));
  return out;
};
