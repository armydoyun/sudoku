// 힌트 세 가지. DOM 없는 순수 JS.
//   다음 숫자(findHint): 다음에 확정되는 숫자와, 그 확정에 필요한 근거 단계들(장면으로 하나씩 그려 보인다)
//   다음 한 수(findNextStep): 지금 판에서 바로 쓸 수 있는 해법 하나(확정이든 후보 제거든)
//   고른 칸(findCellHint): 고른 칸이 지금 바로 네이키드·히든 싱글이면 그 칸의 근거, 아니면 "아직"(숫자·다른 칸은 담지 않는다)
// 공통:
//   1) 내가 넣은 숫자 중 정답과 다른 것이 있으면 그것부터 알린다
//   2) 직접 정한 메모에서 정답 숫자를 지운 칸이 있으면 그것부터 알린다(일부러 비운 칸 포함 — 잘못된 메모 위에서는 해법이 엉뚱한 결론을 낸다)
//   3) 후보는 logicalCandidates: "판에서 가능한 후보 ∩ 내 메모 의도"(아직 메모하지 않은 칸은 가능한 후보, 해법 연습은 시작 후보와도 겹치는 것)
//      → 내가 이미 지운 후보는 다시 알려 주지 않는다. 화면의 자동 정리·자동 후보 설정과는 무관하다
//   4) 논리로 막히면(이 게임의 퍼즐에서는 생기지 않아야 한다) 후보가 가장 적은 칸의 답을 알려 준다
import { CELL_UNITS, UNITS, bit, cloneGrid, createGrid, popcount } from "./logic/grid.js";
import { hiddenSingle, nakedSingle } from "./logic/basic.js";
import { applyStep } from "./logic/index.js";
import { ALL_TECHNIQUE_BY_ID, nextTeachingStep } from "./logic/extended.js";
import { logicalCandidates } from "./game-candidates.js";

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./logic/step.js").Step} Step */
/** @typedef {import("./logic/grid.js").Grid} Grid */
/** @typedef {{ step: Step, cands: number[] }} Scene 단계와 그 단계 직전의 후보(그림에 흐린 후보로 보인다) */

/**
 * @typedef {{ kind: "mistake", cells: number[] }
 *   | { kind: "notes", cells: number[], cleared?: boolean }
 *   | { kind: "step", cell: number, digit: number, scenes: Scene[], techniques: string[], picked?: boolean }
 *   | { kind: "wait", cell: number }
 *   | { kind: "next", scene: Scene }
 *   | { kind: "reveal", cell: number, digit: number }
 * } Hint
 *   mistake: 틀린 숫자 · notes: 정답이 빠진 메모(cleared: 빈칸 전부를 일부러 비워 둔 판 — 메모 모두 지우기 직후처럼 힌트가 쓸 후보가 없다)
 *   step(다음 숫자): scenes의 마지막이 cell에 digit을 확정하는 단계, 앞의 것은 그에 필요한 후보 제거. techniques는 쓴 해법 id(순서대로, 겹치지 않게).
 *     picked: 고른 칸 힌트(cell은 고른 칸, 장면은 그 칸의 싱글 하나)
 *   wait(고른 칸): cell은 아직 바로 정해지지 않는다 — 숫자·후보·다른 칸을 담지 않는다
 *   next(다음 한 수): 바로 쓸 수 있는 한 단계
 */

const MAX_STEPS = 400;

/**
 * 힌트가 쓰는 후보: 판에서 가능한 후보 ∩ 메모 의도(logicalCandidates)
 * @param {Game} game
 * @returns {Grid}
 */
export const hintGrid = game => {
  const g = createGrid(game.board);
  g.cands = logicalCandidates(game);
  return g;
};

/**
 * 틀린 숫자·잘못된 메모.
 * 빈칸이 모두 "일부러 비운 메모"(작성 + 0)이면 메모가 틀린 것이 아니라 비워 둔 판이다(메모 모두 지우기 직후) — cleared로 따로 알린다
 * @param {Game} game
 * @returns {Hint | null}
 */
const problems = game => {
  const wrong = [];
  const notes = [];
  let blanks = 0;
  let cleared = 0;
  for (let i = 0; i < 81; i++) {
    if (game.puzzle[i]) continue;
    if (game.board[i] && game.board[i] !== game.solution[i]) wrong.push(i);
    else if (!game.board[i]) {
      blanks += 1;
      if (game.noteDefined[i] && !game.notes[i]) cleared += 1;
      if (game.noteDefined[i] && !(game.notes[i] & bit(game.solution[i]))) notes.push(i);
    }
  }
  if (wrong.length) return { kind: "mistake", cells: wrong };
  if (blanks && cleared === blanks) return { kind: "notes", cells: notes, cleared: true };
  if (notes.length) return { kind: "notes", cells: notes };
  return null;
};

/** 막혔을 때: 후보가 가장 적은 빈칸의 답 */
const reveal = (/** @type {Game} */ game, /** @type {Grid} */ g) => {
  let cell = -1;
  for (let i = 0; i < 81; i++) {
    if (game.board[i]) continue;
    if (cell < 0 || popcount(g.cands[i]) < popcount(g.cands[cell])) cell = i;
  }
  return /** @type {Hint} */ ({ kind: "reveal", cell, digit: game.solution[cell] });
};

/**
 * 단계들을 장면으로: 각 단계 직전의 후보를 함께 담는다
 * @param {Grid} start
 * @param {Step[]} steps
 * @returns {Scene[]}
 */
export const buildScenes = (start, steps) => {
  const g = cloneGrid(start);
  return steps.map(step => {
    const scene = { step, cands: g.cands.slice() };
    applyStep(g, step);
    return scene;
  });
};

/**
 * 다음 숫자 힌트
 * @param {Game} game
 * @returns {Hint | null} 다 채운 판이면 null
 */
export const findHint = game => {
  const problem = problems(game);
  if (problem) return problem;
  if (!game.board.includes(0)) return null;
  const start = hintGrid(game);
  const g = cloneGrid(start);
  /** @type {Step[]} */
  const steps = [];
  for (let n = 0; n < MAX_STEPS; n++) {
    const found = nextTeachingStep(g);
    if (!found) break;
    steps.push(found.step);
    const placed = found.step.placements[0];
    if (placed) {
      const [cell, digit] = placed;
      const needed = relevantSteps(steps);
      return {
        kind: "step",
        cell,
        digit,
        scenes: buildScenes(start, needed),
        techniques: [...new Set(needed.map(s => s.technique))],
      };
    }
    applyStep(g, found.step);
  }
  if (steps.some(step => step.forcing || step.petals || step.skLoop || step.forcingNet)) {
    return { kind: "next", scene: { step: steps[0], cands: start.cands } };
  }
  return reveal(game, g);
};

/**
 * 다음 한 수 힌트
 * @param {Game} game
 * @returns {Hint | null}
 */
export const findNextStep = game => {
  const problem = problems(game);
  if (problem) return problem;
  if (!game.board.includes(0)) return null;
  const g = hintGrid(game);
  const found = nextTeachingStep(g);
  if (!found) return reveal(game, g);
  return { kind: "next", scene: { step: found.step, cands: g.cands.slice() } };
};

/**
 * 고른 칸 힌트: 지금 후보(logicalCandidates)에서 그 칸이 바로 네이키드 싱글이거나 히든 싱글일 때만 그 칸의 근거를 돌려준다.
 * 다른 칸을 먼저 채우거나 후보를 먼저 지우는 연쇄 근거는 찾지 않는다. 틀린 숫자·잘못된 메모는 다른 힌트와 같이 먼저 알린다
 * @param {Game} game
 * @param {number} cell
 * @returns {Hint | null} 주어진 칸이나 숫자가 있는 칸이면 null
 */
export const findCellHint = (game, cell) => {
  const problem = problems(game);
  if (problem) return problem;
  if (game.puzzle[cell] || game.board[cell]) return null;
  const g = hintGrid(game);
  const ofCell = (/** @type {Pick<Step, "placements">} */ effect) => effect.placements[0]?.[0] === cell;
  const step = nakedSingle(g, ofCell) ?? hiddenSingle(g, ofCell);
  if (!step) return { kind: "wait", cell };
  return {
    kind: "step",
    cell,
    digit: step.placements[0][1],
    scenes: buildScenes(g, [step]),
    techniques: [step.technique],
    picked: true,
  };
};

/**
 * 확정에 필요한 단계만 남긴다. 풀이기는 쉬운 해법부터 판 어디서든 찾으므로, 확정과 상관없는 제거도 끼어 있다.
 * 단계의 근거는 두 가지 후보에만 기댄다:
 *   - 근거 숫자(step.digits)가 근거 칸들이 속한 단위(행·열·상자)의 어디에 남아 있는가("이 단위에서 d는 여기에만")
 *   - 근거 칸 자체의 후보 전부("이 칸의 후보는 정확히 이것"). 3D Medusa가 막는 빈칸(step.emptied)도 그렇다
 * 뒤에서부터, 남긴 단계들의 근거 후보를 지운 단계만 남긴다 → 남긴 단계끼리 순서대로 다시 따라가도 성립한다.
 * @param {Step[]} steps 마지막이 확정 단계
 */
export const relevantSteps = steps => {
  /** @type {Set<number>} (칸 * 10 + 숫자) */
  const pairs = new Set();
  /** @type {Set<number>} 후보 전부가 근거인 칸 */
  const wholeCells = new Set();
  let keepEarlier = false;
  const addSupport = (/** @type {Step} */ st) => {
    if (st.forcing || st.forcingNet || st.skLoop) keepEarlier = true;
    if (st.emptied !== undefined) wholeCells.add(st.emptied);
    for (const c of st.cells) {
      wholeCells.add(c);
      for (const u of CELL_UNITS[c]) for (const x of UNITS[u]) for (const d of st.digits) pairs.add(x * 10 + d);
    }
  };
  const touches = (/** @type {Step} */ st) =>
    keepEarlier || st.eliminations.some(([c, d]) => wholeCells.has(c) || pairs.has(c * 10 + d));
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
 * 해법 이름(사람이 읽는)과 등급
 * @param {string} id
 */
export const techniqueName = id => ALL_TECHNIQUE_BY_ID[id]?.name ?? id;
export const techniqueTier = (/** @type {string} */ id) => ALL_TECHNIQUE_BY_ID[id]?.tier ?? 1;
