// 화면 밖에서 하는 무거운 일: 퍼즐 생성(난이도 재기), 새 해법 연습 판, 해법 퀴즈 문제, 힌트 탐색.
// Worker(js/workers/generate.js)와, Worker를 쓸 수 없을 때의 이 자리 생성(js/app/generate-client.js)이 같이 쓴다.
import { generatePuzzle } from "../core/generator.js";
import { findCellHint, findHint, findNextStep } from "../core/hint.js";
import { generatePractice } from "../core/practice.js";
import { quizQuestion } from "../core/quiz.js";

/**
 * @typedef {Pick<import("../core/game.js").Game, "puzzle" | "solution" | "board" | "notes" | "noteDefined" | "practiceCandidates">} HintGame
 *   힌트가 보는 판: 숫자·메모 의도·작성 여부, 해법 연습의 시작 후보(보이는 설정은 넣지 않는다)
 */

export const TASKS = Object.freeze({
  puzzle: generatePuzzle,
  practice: generatePractice,
  quiz: quizQuestion,
  /** @param {HintGame} g */
  hint: g => findHint(/** @type {import("../core/game.js").Game} */ (g)),
  /** @param {HintGame} g */
  nextStep: g => findNextStep(/** @type {import("../core/game.js").Game} */ (g)),
  /** @param {HintGame} g @param {number} cell */
  cellHint: (g, cell) => findCellHint(/** @type {import("../core/game.js").Game} */ (g), cell),
});

/** @typedef {typeof TASKS} Tasks */
/** @typedef {keyof Tasks} TaskName */

/**
 * @template {TaskName} K
 * @param {K} task @param {Parameters<Tasks[K]>} args
 * @returns {ReturnType<Tasks[K]>}
 */
export const runTask = (task, args) => /** @type {any} */ (TASKS[task])(...args);
