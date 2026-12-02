// 체인 해법: 강한 링크와 약한 링크를 번갈아 잇는 AIC(Alternating Inference Chain)와 그 특수형.
//   노드 = (칸, 숫자) 후보 하나.
//   강한 링크 A = B: 둘 중 적어도 하나는 참(칸에 후보가 둘뿐 / 단위에서 그 숫자 자리가 둘뿐)
//   약한 링크 A - B: 둘이 함께 참일 수 없다(같은 칸의 다른 숫자 / 서로 보는 칸의 같은 숫자)
// 강한 링크로 시작해 강한 링크로 끝나는 체인 A = … = B는 "A 또는 B가 참"을 뜻한다
// → A와 B 둘 다와 약한 링크로 이어진 후보는 거짓.
//   X-Chain: 모두 같은 숫자 · XY-Chain: 강한 링크는 모두 두 후보 칸 안에서 · AIC: 제한 없음
import { CELL_UNITS, UNITS, bit, cellName, cellsWith, digitsOf, popcount, sees } from "./grid.js";
import { PEERS } from "../sudoku.js";
import { makeStep } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {"x" | "xy" | "aic"} ChainKind */

const MAX_LINKS = 13; // 체인 길이 상한(링크 수). 더 긴 체인은 사람이 따라가기 어렵다

const node = (/** @type {number} */ c, /** @type {number} */ d) => c * 9 + (d - 1);
const cellOf = (/** @type {number} */ n) => Math.floor(n / 9);
const digitOf = (/** @type {number} */ n) => (n % 9) + 1;

/** 두 노드 사이에 약한 링크가 있는가(같은 노드는 아니다) */
const weak = (/** @type {number} */ a, /** @type {number} */ b) => {
  if (a === b) return false;
  const ca = cellOf(a);
  const cb = cellOf(b);
  if (ca === cb) return true;
  return digitOf(a) === digitOf(b) && sees(ca, cb);
};

/**
 * 링크 목록을 만든다
 * @param {Grid} g
 * @param {ChainKind} kind
 */
const buildLinks = (g, kind) => {
  /** @type {Map<number, number[]>} */
  const strong = new Map();
  /** @type {Map<number, number[]>} */
  const weakAdj = new Map();
  const add = (/** @type {Map<number, number[]>} */ m, /** @type {number} */ a, /** @type {number} */ b) => {
    const list = m.get(a) ?? [];
    if (!list.includes(b)) list.push(b);
    m.set(a, list);
  };
  for (let c = 0; c < 81; c++) {
    if (g.values[c]) continue;
    const ds = digitsOf(g.cands[c]);
    for (const d of ds) {
      const a = node(c, d);
      // 같은 칸 안의 링크(X-Chain은 숫자를 바꾸지 않는다)
      if (kind !== "x") {
        for (const e of ds) if (e !== d) add(weakAdj, a, node(c, e));
        if (ds.length === 2) add(strong, a, node(c, ds[0] === d ? ds[1] : ds[0]));
      }
      // 같은 숫자, 다른 칸(XY-Chain은 칸 사이 링크를 약한 링크로만 쓴다)
      for (const p of PEERS[c]) if (g.cands[p] & bit(d)) add(weakAdj, a, node(p, d));
      if (kind !== "xy")
        for (const u of CELL_UNITS[c]) {
          const where = cellsWith(g, UNITS[u], d);
          if (where.length === 2) add(strong, a, node(where[0] === c ? where[1] : where[0], d));
        }
    }
  }
  return { strong, weakAdj };
};

/**
 * 가장 짧은 체인부터 찾아 첫 제거를 돌려준다
 * @param {ChainKind} kind
 */
export const chain = kind => {
  const id = { x: "x-chain", xy: "xy-chain", aic: "aic" }[kind];
  const label = { x: "X-Chain", xy: "XY-Chain", aic: "AIC" }[kind];
  return (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
    const { strong, weakAdj } = buildLinks(g, kind);
    const all = [];
    for (let c = 0; c < 81; c++) for (const d of digitsOf(g.cands[c])) all.push(node(c, d));
    /** @type {null | { path: number[], elim: number[] }} */
    let best = null;
    for (const start of all) {
      if (!strong.has(start)) continue;
      // XY-Chain은 두 후보 칸에서 시작하고, 끝과 시작이 같은 숫자여야 한다
      if (kind === "xy" && popcount(g.cands[cellOf(start)]) !== 2) continue;
      // 너비 우선 탐색: 상태 = (노드, 다음 링크가 강한가)
      const parent = new Map([[start * 2 + 1, -1]]);
      let frontier = [start * 2 + 1]; // 다음은 강한 링크
      for (let links = 0; links < MAX_LINKS && frontier.length; links++) {
        if (best && links + 1 >= best.path.length - 1) break; // 더 짧은 것을 이미 찾았다
        const next = [];
        for (const state of frontier) {
          const n = state >> 1;
          const needStrong = state & 1;
          const path = pathOf(parent, state);
          for (const m of (needStrong ? strong : weakAdj).get(n) ?? []) {
            const s = m * 2 + (needStrong ? 0 : 1);
            if (parent.has(s) || path.includes(m)) continue;
            parent.set(s, state);
            next.push(s);
            // 강한 링크로 끝났고 링크가 3개 이상이면 결론을 본다
            if (needStrong && links + 1 >= 3) {
              if (kind === "xy" && digitOf(m) !== digitOf(start)) continue;
              const elim = eliminations(g, start, m, [...path, m]);
              if (!elim.length || (best && path.length + 1 >= best.path.length)) continue;
              if (!accept || accept({ placements: [], eliminations: elim.map(n => [cellOf(n), digitOf(n)]) }))
                best = { path: [...path, m], elim };
            }
          }
        }
        frontier = next;
      }
      if (best && best.path.length <= 4) break;
    }
    if (!best) return null;
    const { path, elim } = best;
    const end = (/** @type {number} */ n) => `${cellName(cellOf(n))}의 ${digitOf(n)}`;
    return makeStep(id, {
      eliminations: elim.map(n => [cellOf(n), digitOf(n)]),
      cells: path.map(cellOf),
      digits: path.map(digitOf),
      detail: `${label} ${end(path[0])}부터 ${end(path[path.length - 1])}까지 링크 ${path.length - 1}개를 이어요. 양 끝 중 하나는 참이라 둘을 모두 보는 후보는 들어갈 수 없어요.`,
      visual: {
        cands: path.map(n => ({ cell: cellOf(n), digit: digitOf(n), role: /** @type {const} */ ("on") })),
        links: path.slice(1).map((n, i) => ({
          from: /** @type {[number, number]} */ ([cellOf(path[i]), digitOf(path[i])]),
          to: /** @type {[number, number]} */ ([cellOf(n), digitOf(n)]),
          strong: i % 2 === 0,
        })),
      },
      chain: path.map(n => [cellOf(n), digitOf(n)]),
    });
  };
};

/** 부모 표에서 상태까지의 노드 경로 */
const pathOf = (/** @type {Map<number, number>} */ parent, /** @type {number} */ state) => {
  const out = [];
  for (let s = state; s !== -1; s = /** @type {number} */ (parent.get(s))) out.push(s >> 1);
  return out.reverse();
};

/** 양 끝 a, b 둘 다와 약한 링크로 이어진 후보(체인 위의 노드는 빼고) */
const eliminations = (
  /** @type {Grid} */ g,
  /** @type {number} */ a,
  /** @type {number} */ b,
  /** @type {number[]} */ path
) => {
  const out = [];
  const cells = new Set([cellOf(a), cellOf(b), ...PEERS[cellOf(a)], ...PEERS[cellOf(b)]]);
  for (const c of cells) {
    for (const d of digitsOf(g.cands[c])) {
      const n = node(c, d);
      if (path.includes(n)) continue;
      if (weak(n, a) && weak(n, b)) out.push(n);
    }
  }
  return out;
};
