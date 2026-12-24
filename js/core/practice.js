import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID, nextHintStep } from "./logic/extended.js";
import { createGame, practiceScene, practiceStartNotes, resetNotes } from "./game.js";
import { samplePuzzle } from "./generator.js";
import { ALL, bit, createGrid, popcount } from "./logic/grid.js";
import { applyStep, nextStep } from "./logic/index.js";
import { PRACTICE_BOARDS } from "./practice-boards.js";
import { createRng, shuffle } from "./rng.js";
import { CELLS, solve } from "./sudoku.js";

const TIER_DIFFICULTY = /** @type {const} */ (["easy", "medium", "hard", "expert"]);

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./hint.js").Hint} Hint */

// 연습 시작 장면은 판의 메모 규칙(다시 하기·예전 저장본)도 쓰므로 game.js에 있다
export { practiceScene };

/** 주어진 숫자와 이전 수를 재현해 해법 직전의 판을 얻는다. */
const checkpoint = (/** @type {import("./practice-boards.js").PracticeSource} */ source) => {
  const [index, moves, clues = 26, notes = []] = typeof source === "string" ? [source, 0] : source;
  const puzzle = typeof index === "string" ? [...index].map(Number) : null;
  const start = puzzle ? solve(puzzle, { limit: 2 }) : null;
  if (start && (start.count !== 1 || !start.solution)) return null;
  const example =
    puzzle && start ? { puzzle, solution: start.solution } : samplePuzzle(Number(index) * 104729 + 13, clues);
  if (!moves && !notes.length && puzzle) return { ...example, candidates: null };
  const grid = createGrid(example.puzzle);
  for (let i = 0; i < moves; i++) {
    const found = nextStep(grid);
    if (!found) return null;
    applyStep(grid, found.step);
  }
  for (const [cell, mask] of notes) grid.cands[cell] = mask;
  return { puzzle: grid.values, solution: example.solution, candidates: grid.cands };
};

/**
 * 원본 예제를 순서대로 쓰고, 한 바퀴마다 숫자를 바꾼다. 번호는 이어하기 및 다음 예제 선택에 쓴다.
 * @param {string} id
 * @param {number} [sequence]
 */
export const createPractice = (id, sequence = 0) => {
  if (!Object.hasOwn(PRACTICE_BOARDS, id)) return null;
  const examples = PRACTICE_BOARDS[id];
  const start = checkpoint(examples[sequence % examples.length]);
  if (!start) return null;
  const offset = Math.floor(sequence / examples.length) % 9;
  const rotate = (/** @type {number} */ digit) => (digit ? ((digit - 1 + offset) % 9) + 1 : 0);
  const candidates = start.candidates?.map(mask => ((mask << offset) | (mask >>> (9 - offset))) & ALL) ?? null;
  return practiceGame(id, sequence, {
    puzzle: start.puzzle.map(rotate),
    solution: start.solution.map(rotate),
    candidates,
  });
};

/**
 * 연습 판 한 판: 시작 판(숫자·정답·후보)에서 목표 해법을 찾을 수 있을 때만
 * @param {string} id @param {number} seed
 * @param {{ puzzle: number[], solution: number[], candidates: number[] | null }} start
 */
const practiceGame = (id, seed, start) => {
  const game = createGame(seed, TIER_DIFFICULTY[ALL_TECHNIQUE_BY_ID[id].tier - 1], {
    puzzle: start.puzzle,
    solution: start.solution,
    practice: id,
    practiceCandidates: start.candidates,
  });
  const scene = practiceScene(game);
  if (!scene) return null;
  // 후보를 지우는 연습·정리된 후보로 시작하는 연습은 시작 후보를 빈칸마다 직접 적은 메모로 둔다
  const notes = practiceStartNotes(game, scene);
  if (notes) {
    game.notes = notes.slice();
    game.noteDefined = game.puzzle.map(d => (d ? 0 : 1));
  }
  return game;
};

// ---- 새 연습 판: 번호(시드)마다 다른 판 ----
// 무작위 퍼즐을 논리 풀이기로 쉬운 해법부터 차례로 풀어 가다가, 목표 해법을 쓸 수 있는 순간에서 멈춘다.
//   싱글(등급 1): 풀이기가 바로 그 해법을 고르는 순간(더 쉬운 싱글이 없다). 너무 비어 있지 않게 몇 수 지난 뒤부터
//   그 밖(등급 2~4·확장): 싱글로는 더 풀 수 없고 목표 해법을 쓸 수 있는 순간
// 시작 후보는 그때까지 풀이기가 지운 후보 그대로다(틀린 제거 없음). 퍼즐은 해가 하나다.
// 무작위 퍼즐에서 잘 나오지 않는 해법은 정해 둔 예제 판을 숫자 바꾸기·행열 섞기·뒤집기로 바꿔 쓴다(풀이 구조는 그대로).

/** 무작위 퍼즐에서 드물게 나와 예제 판을 바꿔 쓰는 해법 */
export const RARE_PRACTICE = Object.freeze(
  new Set([
    "unique-rectangle-2",
    "unique-rectangle-5",
    "unique-rectangle-6",
    "bug-plus-one",
    "death-blossom",
    "forcing-chain",
    "sk-loop",
    "forcing-net",
  ])
);
/** 한 번에 살펴볼 무작위 퍼즐 수(넘으면 예제 판을 바꿔 쓴다) */
const SEARCH_PUZZLES = 60;

/**
 * 이 퍼즐을 풀어 가며 목표 해법을 쓸 순간을 찾는다
 * @param {(typeof ALL_TECHNIQUE_BY_ID)[string]} technique @param {number[]} puzzle @param {number} skip 싱글은 이만큼 푼 뒤부터
 */
const practiceMoment = (technique, puzzle, skip) => {
  const grid = createGrid(puzzle);
  for (let move = 0; move < CELLS; move++) {
    const next = nextHintStep(grid);
    if (!next) return null;
    if (
      technique.tier === 1
        ? move >= skip && next.technique.id === technique.id
        : next.technique.tier >= 2 && technique.find(grid)
    )
      return grid;
    applyStep(grid, next.step);
  }
  return null;
};

/**
 * 스도쿠의 대칭으로 판을 바꾼다: 숫자 바꾸기, 띠·줄 안의 행(열) 섞기, 뒤집기(행↔열). 해와 해법 구조는 그대로다
 * @param {() => number} rng
 */
const symmetry = rng => {
  const three = () => shuffle([0, 1, 2], rng);
  const rows = three().flatMap(band => three().map(r => band * 3 + r));
  const cols = three().flatMap(stack => three().map(c => stack * 3 + c));
  const flip = rng() < 0.5;
  const digits = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)];
  /** 새 칸 i ← 원래 칸 from[i] */
  const from = Array.from({ length: CELLS }, (_, i) => {
    const [r, c] = [Math.floor(i / 9), i % 9];
    return flip ? cols[c] * 9 + rows[r] : rows[r] * 9 + cols[c];
  });
  const mask = (/** @type {number} */ m) => {
    let out = 0;
    for (let d = 1; d <= 9; d++) if (m & bit(d)) out |= bit(digits[d]);
    return out;
  };
  return {
    values: (/** @type {number[]} */ list) => from.map(k => digits[list[k]]),
    masks: (/** @type {number[]} */ list) => from.map(k => mask(list[k])),
  };
};

/**
 * 새 연습 판: 같은 번호면 같은 판, 번호가 다르면 (거의) 늘 다른 판
 * @param {string} id 해법
 * @param {number} seed
 */
export const generatePractice = (id, seed) => {
  if (!Object.hasOwn(ALL_TECHNIQUE_BY_ID, id)) return null;
  const technique = ALL_TECHNIQUE_BY_ID[id];
  const rng = createRng(seed);
  if (!RARE_PRACTICE.has(id))
    for (let k = 0; k < SEARCH_PUZZLES; k++) {
      const sample = Math.floor(rng() * 0x7fffffff) + 1;
      const { puzzle, solution } = samplePuzzle(sample, 24 + (sample % 5));
      const grid = practiceMoment(technique, puzzle, Math.floor(rng() * 25));
      const game = grid && practiceGame(id, seed, { puzzle: grid.values, solution, candidates: grid.cands });
      if (game) return game;
    }
  // 예제 판을 대칭으로 바꿔 쓴다(못 찾은 경우와 드문 해법)
  const examples = PRACTICE_BOARDS[id];
  for (let k = 0; k < examples.length; k++) {
    const start = checkpoint(examples[Math.floor(rng() * examples.length)]);
    if (!start) continue;
    const t = symmetry(rng);
    const game = practiceGame(id, seed, {
      puzzle: t.values(start.puzzle),
      solution: t.values(start.solution),
      candidates: start.candidates ? t.masks(start.candidates) : null,
    });
    if (game) return game;
  }
  return createPractice(id, seed % (examples.length * 9));
};

/**
 * 지운 후보를 목표 해법의 한 수들과 맞춰 본다(시작 판에서 한 번 훑는다).
 * 서로 다른 한 수의 후보를 섞어 지워도, 후보마다 그것을 지우는 한 수가 있으면 모두 근거가 있다.
 * @param {Game} game
 * @param {Scene} scene
 */
const reviewRemovals = (game, { step, cands }) => {
  // 메모 의도: 메모 해제로 아직 정하지 않은 칸은 시작 후보 그대로로 본다(보이는 설정과 무관하다)
  const notes = cands.map((mask, cell) => (game.noteDefined[cell] ? game.notes[cell] : mask));
  const removed = cands.map((mask, cell) => mask & ~notes[cell]);
  const count = removed.reduce((total, mask) => total + popcount(mask), 0);
  /** 목표 해법의 한 수가 지우는 후보(지운 것 중에서) */
  const grounded = cands.map(() => 0);
  let left = count;
  /** 한 수를 끝까지 지웠다 */
  let finished = false;
  /** 모두 근거가 있지만 끝낸 한 수가 없을 때: 지운 후보와 가장 많이 겹치는 한 수(같으면 먼저 찾은 것) @type {import("./logic/step.js").Step | null} */
  let closest = null;
  let overlap = 0;
  /** 더 볼 것이 없으면 true @type {import("./logic/step.js").StepFilter} */
  const visit = effect => {
    const hits = effect.eliminations.filter(([cell, digit]) => removed[cell] & bit(digit));
    for (const [cell, digit] of hits) {
      if (grounded[cell] & bit(digit)) continue;
      grounded[cell] |= bit(digit);
      left -= 1;
    }
    if (hits.length && hits.length === effect.eliminations.length) finished = true;
    if (hits.length > overlap) overlap = hits.length;
    return finished && !left;
  };
  const technique = ALL_TECHNIQUE_BY_ID[step.technique];
  const grid = { values: game.puzzle, cands };
  if (count && !visit(step)) technique.find(grid, visit);
  if (count && !left && !finished) {
    /** @type {import("./logic/step.js").StepFilter} */
    const most = ({ eliminations }) =>
      eliminations.filter(([cell, digit]) => removed[cell] & bit(digit)).length === overlap;
    closest = most(step) ? step : technique.find(grid, most);
  }
  return { notes, removed, count, grounded, allGrounded: !left, finished, closest, single: overlap === count };
};

/**
 * 연습의 "메모 고치기": 고른 칸을 시작 후보로 되돌리되, 목표 해법의 한 수로 지울 수 있는 후보는 지운 채로 둔다(되돌리기 한 번).
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @returns {boolean} 바뀌었는가
 */
export const repairPracticeNotes = (game, cells) => {
  const scene = practiceScene(game);
  return resetNotes(game, cells, scene ? reviewRemovals(game, scene).grounded : undefined);
};

/**
 * 시작 판에서 선택한 해법으로 가능한 한 수와 비교한다.
 * 지운 후보마다 그것을 지우는 한 수가 있으면 오류가 아니다. 한 수라도 다 지웠으면 완료이고, 아니면 가장 많이 겹치는 한 수로 힌트를 이어 간다.
 * 근거 없는 제거가 섞이면 그 칸만 안내한다(고치기는 repairPracticeNotes).
 * allowOtherTechnique가 true(따라 하며 배우기)이면 다른 유효한 해법으로 찾은 수도 완료로 인정한다(그때 otherTechnique를 함께 돌려
 * 목표 해법을 쓴 성공과 구분한다 — 학습 요약의 독립 성공에 세지 않는다).
 * @param {Game} game
 * @param {Scene} scene
 * @param {{ allowOtherTechnique?: boolean }} [options]
 * @returns {{ complete: boolean, correction: Hint | null, alternative?: Scene, otherTechnique?: string }}
 */
export const practiceProgress = (game, { step, cands }, { allowOtherTechnique = false } = {}) => {
  const technique = ALL_TECHNIQUE_BY_ID[step.technique];
  const grid = { values: game.puzzle, cands };
  /** @param {import("./logic/step.js").StepFilter} accept */
  const find = accept => (accept(step) ? step : technique.find(grid, accept));
  const entries = game.board.flatMap((value, cell) => (value && !game.puzzle[cell] ? [cell] : []));
  if (entries.length) {
    if (entries.length === 1 && step.placements.length) {
      /** @type {import("./logic/step.js").StepFilter} */
      const matchesPlacement = ({ placements }) =>
        placements.some(([cell, digit]) => cell === entries[0] && game.board[cell] === digit);
      if (find(matchesPlacement)) return { complete: true, correction: null };
      if (game.board[entries[0]] === game.solution[entries[0]]) {
        const other = ALL_TECHNIQUES.find(t => t.id !== step.technique && t.find(grid, matchesPlacement));
        if (other) {
          if (allowOtherTechnique) return { complete: true, correction: null, otherTechnique: other.id };
          return { complete: false, correction: { kind: "mistake", cells: entries }, otherTechnique: other.id };
        }
      }
    }
    return { complete: false, correction: { kind: "mistake", cells: entries } };
  }
  if (step.placements.length) return { complete: false, correction: null };

  const { notes, removed, count, grounded, allGrounded, finished, closest, single } = reviewRemovals(game, {
    step,
    cands,
  });
  const added = notes.some((mask, cell) => mask & ~cands[cell]);
  if (!added && count) {
    if (allGrounded && finished) return { complete: true, correction: null };
    const partial = allGrounded && closest ? { step: closest, cands } : null;
    // 한 수 안의 일부가 아니면 따라 하며 배우기에서는 다른 해법의 한 수인지 먼저 본다
    if (allowOtherTechnique && !(partial && single)) {
      const removedSolution = removed.some((mask, cell) => mask & bit(game.solution[cell]));
      if (!removedSolution) {
        /** @type {import("./logic/step.js").StepFilter} */
        const exactRemoved = ({ eliminations }) =>
          eliminations.length === count && eliminations.every(([cell, digit]) => removed[cell] & bit(digit));
        const other = ALL_TECHNIQUES.find(t => t.id !== step.technique && t.find(grid, exactRemoved));
        if (other) return { complete: true, correction: null, otherTechnique: other.id };
      }
    }
    if (partial) return { complete: false, correction: null, alternative: partial };
  }

  const changed = notes.flatMap((mask, cell) => (mask & ~cands[cell] || removed[cell] & ~grounded[cell] ? [cell] : []));
  return { complete: false, correction: changed.length ? { kind: "notes", cells: changed } : null };
};
