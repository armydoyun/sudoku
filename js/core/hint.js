// 힌트: 지금 판에서 다음 한 수와 그 근거. DOM 없는 순수 JS.
//   1) 내가 넣은 숫자 중 정답과 다른 것이 있으면 먼저 그것을 알린다(틀린 판에서 논리를 이어 가면 엉뚱한 결론이 나온다).
//   2) 아니면 논리 풀이기로 지금 판(내가 넣은 숫자 포함)에서 다음에 확정되는 숫자까지 푼다.
//      후보 제거 단계 중 그 확정에 필요한 것만 근거로 함께 돌려준다 → 메모를 쓰지 않아도, 같은 제거를 되풀이하지 않는다.
//   3) 논리로 막히면(이 게임의 퍼즐에서는 생기지 않아야 한다) 후보가 가장 적은 칸의 답을 알려 준다.
import { CELL_UNITS, UNITS, createGrid, popcount } from "./logic/grid.js";
import { TECHNIQUE_BY_ID, applyStep, nextStep } from "./logic/index.js";

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./logic/step.js").Step} Step */

/**
 * @typedef {{ kind: "mistake", cells: number[] }
 *   | { kind: "step", cell: number, digit: number, steps: Step[], techniques: string[] }
 *   | { kind: "reveal", cell: number, digit: number }
 * } Hint
 *   step: steps의 마지막이 cell에 digit을 확정하는 단계, 앞의 것은 그에 필요한 후보 제거. techniques는 쓴 해법 id(순서대로, 겹치지 않게)
 */

const MAX_STEPS = 400;

/**
 * @param {Game} game
 * @returns {Hint | null} 다 채운 판이면 null
 */
export const findHint = game => {
  const wrong = [];
  for (let i = 0; i < 81; i++)
    if (game.puzzle[i] === 0 && game.board[i] !== 0 && game.board[i] !== game.solution[i]) wrong.push(i);
  if (wrong.length) return { kind: "mistake", cells: wrong };
  if (!game.board.includes(0)) return null;

  const g = createGrid(game.board);
  /** @type {Step[]} */
  const steps = [];
  for (let n = 0; n < MAX_STEPS; n++) {
    const found = nextStep(g);
    if (!found) break;
    steps.push(found.step);
    const placed = found.step.placements[0];
    if (placed) {
      const [cell, digit] = placed;
      const needed = relevantSteps(steps);
      return { kind: "step", cell, digit, steps: needed, techniques: [...new Set(needed.map(s => s.technique))] };
    }
    applyStep(g, found.step);
  }
  // 막힘: 후보가 가장 적은 빈칸
  let cell = -1;
  for (let i = 0; i < 81; i++) {
    if (game.board[i]) continue;
    if (cell < 0 || popcount(g.cands[i]) < popcount(g.cands[cell])) cell = i;
  }
  return { kind: "reveal", cell, digit: game.solution[cell] };
};

/**
 * 확정에 필요한 단계만 남긴다. 풀이기는 쉬운 해법부터 판 어디서든 찾으므로, 확정과 상관없는 제거도 끼어 있다.
 * 단계의 근거는 두 가지 후보에만 기댄다:
 *   - 근거 숫자(step.digits)가 근거 칸들이 속한 단위(행·열·상자)의 어디에 남아 있는가("이 단위에서 d는 여기에만")
 *   - 근거 칸 자체의 후보 전부("이 칸의 후보는 정확히 이것")
 * 뒤에서부터, 남긴 단계들의 근거 후보를 지운 단계만 남긴다 → 남긴 단계끼리 순서대로 다시 따라가도 성립한다.
 * @param {Step[]} steps 마지막이 확정 단계
 */
export const relevantSteps = steps => {
  /** @type {Set<number>} (칸 * 10 + 숫자) */
  const pairs = new Set();
  /** @type {Set<number>} 후보 전부가 근거인 칸 */
  const wholeCells = new Set();
  const addSupport = (/** @type {Step} */ st) => {
    for (const c of st.cells) {
      wholeCells.add(c);
      for (const u of CELL_UNITS[c]) for (const x of UNITS[u]) for (const d of st.digits) pairs.add(x * 10 + d);
    }
  };
  const touches = (/** @type {Step} */ st) =>
    st.eliminations.some(([c, d]) => wholeCells.has(c) || pairs.has(c * 10 + d));
  const last = steps[steps.length - 1];
  addSupport(last);
  const kept = [last];
  for (let i = steps.length - 2; i >= 0; i--) {
    if (!touches(steps[i])) continue;
    kept.unshift(steps[i]);
    addSupport(steps[i]);
  }
  return kept;
};

/**
 * 해법 이름(사람이 읽는)
 * @param {string} id
 */
export const techniqueName = id => TECHNIQUE_BY_ID[id]?.name ?? id;

/** 단계의 제거를 칸별 숫자로(화면에서 메모에 표시) */
export const eliminationsByCell = (/** @type {Step[]} */ steps) => {
  /** @type {Map<number, Set<number>>} */
  const out = new Map();
  for (const s of steps)
    for (const [c, d] of s.eliminations) {
      if (!out.has(c)) out.set(c, new Set());
      /** @type {Set<number>} */ (out.get(c)).add(d);
    }
  return out;
};
