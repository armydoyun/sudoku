// 단순 색칠(Simple Colors): 숫자 하나의 강한 링크를 이어 두 색으로 칠한다. 한 색이 참이면 다른 색은 모두 거짓.
//   색 겹침(color wrap): 같은 색 두 칸이 서로 보면 그 색은 거짓 → 그 색 칸들에서 d 제거
//   색 가둠(color trap): 두 색을 모두 보는 칸은 d가 될 수 없다
import { bit, sees, josa } from "./grid.js";
import { conjugatePairs } from "./fish.js";
import { makeStep } from "./step.js";

/** @typedef {import("./step.js").VisualParts} VisualParts */

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */

/** 무리의 최소 칸 수: 링크 하나·둘짜리는 더 쉬운 해법이 처리한다 */
const MIN_CELLS = 4;

/** @param {Grid} g @param {StepFilter} [accept] @param {number} [minCells] 이보다 작은 무리는 보지 않는다 */
export const simpleColors = (g, accept, minCells = MIN_CELLS) => {
  for (let d = 1; d <= 9; d++) {
    /** @type {Map<number, number[]>} */
    const adj = new Map();
    const pairs = conjugatePairs(g, d);
    for (const [a, b] of pairs) {
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
    }
    /** @type {Map<number, number>} */
    const color = new Map();
    for (const start of adj.keys()) {
      if (color.has(start)) continue;
      // 연결 요소 하나를 두 색으로
      const cluster = [start];
      color.set(start, 0);
      for (let i = 0; i < cluster.length; i++) {
        for (const n of adj.get(cluster[i]) ?? []) {
          if (color.has(n)) continue;
          color.set(n, 1 - /** @type {number} */ (color.get(cluster[i])));
          cluster.push(n);
        }
      }
      if (cluster.length < minCells) continue;
      const side = [0, 1].map(k => cluster.filter(c => color.get(c) === k));
      /** 두 색 후보와 강한 링크 선 @type {VisualParts} */
      const visual = {
        cands: cluster.map(cell => ({ cell, digit: d, role: color.get(cell) === 0 ? "a" : "b" })),
        links: pairs
          .filter(([a, b]) => color.has(a) && cluster.includes(a) && cluster.includes(b))
          .map(([a, b]) => ({ from: [a, d], to: [b, d], strong: true })),
      };
      // 색 겹침
      for (const k of [0, 1]) {
        const s = side[k];
        if (s.some((a, i) => s.some((b, j) => j > i && sees(a, b)))) {
          const step = makeStep("simple-colors", {
            eliminations: s.map(c => [c, d]),
            cells: cluster,
            digits: [d],
            detail: `${d}의 강한 링크를 두 색으로 칠하면 같은 색 두 칸이 서로 같은 행·열·상자를 공유해요. 그 색은 모두 ${josa(d, "이")} 아니에요.`,
            visual,
          });
          if (!accept || accept(step)) return step;
        }
      }
      // 색 가둠
      const elim = [];
      for (let c = 0; c < 81; c++) {
        if (!(g.cands[c] & bit(d)) || color.has(c)) continue;
        if (side[0].some(a => sees(c, a)) && side[1].some(b => sees(c, b))) elim.push(c);
      }
      if (elim.length) {
        const step = makeStep("simple-colors", {
          eliminations: elim.map(c => [c, d]),
          cells: cluster,
          digits: [d],
          detail: `${d}의 강한 링크를 두 색으로 칠하면 한 색은 반드시 ${josa(d, "이에요")}. 두 색을 모두 보는 칸은 ${josa(d, "이")} 아니에요.`,
          visual,
        });
        if (!accept || accept(step)) return step;
      }
    }
  }
  return null;
};
