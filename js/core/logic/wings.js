// 날개(wing) 해법: XY-Wing, XYZ-Wing, W-Wing.
import { bit, digitsOf, popcount, sees, josa } from "./grid.js";
import { conjugatePairs } from "./fish.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */

/** 주어진 칸들을 모두 보는 칸 중 d 후보가 있는 칸 */
export const seenByAll = (/** @type {Grid} */ g, /** @type {number[]} */ cells, /** @type {number} */ d) => {
  const out = [];
  for (let c = 0; c < 81; c++) {
    if (!(g.cands[c] & bit(d)) || cells.includes(c)) continue;
    if (cells.every(x => sees(c, x))) out.push(c);
  }
  return out;
};

const bivalues = (/** @type {Grid} */ g) => {
  const out = [];
  for (let c = 0; c < 81; c++) if (!g.values[c] && popcount(g.cands[c]) === 2) out.push(c);
  return out;
};

/** XY-Wing: 중심 {x,y}가 날개 {x,z}·{y,z}를 보면 → 두 날개를 모두 보는 칸에서 z 제거 */
export const xyWing = (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
  const bv = bivalues(g);
  for (const pivot of bv) {
    const [x, y] = digitsOf(g.cands[pivot]);
    const wings = bv.filter(c => c !== pivot && sees(c, pivot));
    for (const a of wings) {
      if (!(g.cands[a] & bit(x)) || g.cands[a] & bit(y)) continue;
      const z = digitsOf(g.cands[a] & ~bit(x))[0];
      for (const b of wings) {
        if (b === a || g.cands[b] !== (bit(y) | bit(z))) continue;
        const elim = seenByAll(g, [a, b], z).filter(c => c !== pivot);
        if (elim.length) {
          const step = makeStep("xy-wing", {
            eliminations: elim.map(c => [c, z]),
            cells: [pivot, a, b],
            digits: [x, y, z],
            detail: `중심 A에 ${josa(x, "이")} 들어가면 날개 B에, ${josa(y, "이")} 들어가면 날개 C에 ${josa(z, "이")} 들어가요. 두 날개를 모두 보는 칸에서는 ${josa(z, "을")} 지울 수 있어요.`,
            visual: {
              cells: [
                { cell: pivot, role: "pivot", group: "A" },
                { cell: a, role: "pattern", group: "B" },
                { cell: b, role: "pattern", group: "C" },
              ],
              cands: onCands([
                [pivot, x],
                [pivot, y],
                [a, x],
                [a, z],
                [b, y],
                [b, z],
              ]),
              links: [
                { from: [pivot, x], to: [a, x], strong: false },
                { from: [pivot, y], to: [b, y], strong: false },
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

/** XYZ-Wing: 중심 {x,y,z}가 날개 {x,z}·{y,z}를 보면 → 세 칸을 모두 보는 칸에서 z 제거 */
export const xyzWing = (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
  const bv = bivalues(g);
  for (let pivot = 0; pivot < 81; pivot++) {
    if (g.values[pivot] || popcount(g.cands[pivot]) !== 3) continue;
    const wings = bv.filter(c => sees(c, pivot) && (g.cands[c] & g.cands[pivot]) === g.cands[c]);
    for (let i = 0; i < wings.length; i++) {
      for (let j = i + 1; j < wings.length; j++) {
        const a = wings[i];
        const b = wings[j];
        if ((g.cands[a] | g.cands[b]) !== g.cands[pivot] || g.cands[a] === g.cands[b]) continue;
        const z = digitsOf(g.cands[a] & g.cands[b])[0];
        const elim = seenByAll(g, [pivot, a, b], z);
        if (elim.length) {
          const step = makeStep("xyz-wing", {
            eliminations: elim.map(c => [c, z]),
            cells: [pivot, a, b],
            digits: digitsOf(g.cands[pivot]),
            detail: `중심 A와 날개 B·C 중 하나는 반드시 ${josa(z, "이에요")}. 세 칸을 모두 보는 칸은 ${josa(z, "이")} 아니에요.`,
            visual: {
              cells: [
                { cell: pivot, role: "pivot", group: "A" },
                { cell: a, role: "pattern", group: "B" },
                { cell: b, role: "pattern", group: "C" },
              ],
              cands: onCands(
                [pivot, a, b].flatMap(c => digitsOf(g.cands[c]).map(d => /** @type {[number, number]} */ ([c, d])))
              ),
            },
          });
          if (!accept || accept(step)) return step;
        }
      }
    }
  }
  return null;
};

/**
 * W-Wing: 서로 보지 않는 두 칸이 같은 후보 {x,y}이고, x의 강한 링크 한쪽 끝이 한 칸을, 다른 끝이 다른 칸을 보면
 * → 두 칸 중 하나는 y → 두 칸을 모두 보는 칸에서 y 제거
 */
export const wWing = (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
  const bv = bivalues(g);
  for (let i = 0; i < bv.length; i++) {
    for (let j = i + 1; j < bv.length; j++) {
      const a = bv[i];
      const b = bv[j];
      if (g.cands[a] !== g.cands[b] || sees(a, b)) continue;
      for (const [x, y] of [digitsOf(g.cands[a]), digitsOf(g.cands[a]).reverse()]) {
        for (const [p, q] of conjugatePairs(g, x)) {
          for (const [e1, e2] of [
            [p, q],
            [q, p],
          ]) {
            if ([a, b].includes(e1) || [a, b].includes(e2)) continue;
            if (!sees(e1, a) || !sees(e2, b)) continue;
            const elim = seenByAll(g, [a, b], y);
            if (elim.length) {
              const step = makeStep("w-wing", {
                eliminations: elim.map(c => [c, y]),
                cells: [a, b, e1, e2],
                digits: [x, y],
                detail: `두 칸이 모두 ${josa(x, "이면")} ${x}의 강한 링크 양 끝이 모두 빠져요. 그래서 둘 중 하나는 ${josa(y, "이에요")}.`,
                visual: {
                  cells: [
                    { cell: a, role: "pattern" },
                    { cell: b, role: "pattern" },
                  ],
                  cands: onCands([
                    [a, x],
                    [a, y],
                    [b, x],
                    [b, y],
                    [e1, x],
                    [e2, x],
                  ]),
                  links: [
                    { from: [a, x], to: [e1, x], strong: false },
                    { from: [e1, x], to: [e2, x], strong: true },
                    { from: [e2, x], to: [b, x], strong: false },
                  ],
                },
              });
              if (!accept || accept(step)) return step;
            }
          }
        }
      }
    }
  }
  return null;
};
