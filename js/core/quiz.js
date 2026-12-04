// 해법 퀴즈: 문제마다 새로 만든 연습 판(후보까지 적힌 판)을 보이고 "지금 쓸 수 있는 해법"을 네 개 중에서 고른다. 순수 JS.
// 보기는 정답 하나와, 그 판에서 실제로 아무것도 찾지 못하는 비슷한 등급의 해법 셋 — 그래서 맞는 보기는 늘 하나다.
// 난수는 밖에서 시드로 받는다(같은 시드면 같은 문제).
import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "./logic/extended.js";
import { generatePractice, practiceScene } from "./practice.js";
import { createRng, shuffle } from "./rng.js";

/** 한 판의 문제 수 */
export const QUIZ_LENGTH = 10;
/** 보기 수 */
export const QUIZ_OPTIONS = 4;

/** @typedef {"basic" | "advanced" | "expert" | "all"} QuizLevel */

/** 문제 범위: 이름과 그 범위의 해법 */
export const QUIZ_LEVELS = Object.freeze(
  /** @type {Array<{ value: QuizLevel, label: string, ids: string[] }>} */ ([
    { value: "basic", label: "기초·중급", ids: ALL_TECHNIQUES.filter(t => t.tier <= 2).map(t => t.id) },
    {
      value: "advanced",
      label: "고급",
      ids: ALL_TECHNIQUES.filter(t => t.tier === 3 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id),
    },
    {
      value: "expert",
      label: "전문가·확장",
      ids: ALL_TECHNIQUES.filter(t => t.tier === 4 || HINT_ONLY_IDS.has(t.id)).map(t => t.id),
    },
    { value: "all", label: "모두", ids: ALL_TECHNIQUES.map(t => t.id) },
  ])
);

/** @param {string} value @returns {QuizLevel} */
export const quizLevel = value =>
  /** @type {QuizLevel} */ (QUIZ_LEVELS.some(level => level.value === value) ? value : "basic");

/**
 * 한 판의 문제 목록: 범위의 해법을 섞어 차례로(범위가 문제 수보다 작으면 한 바퀴 더). 판은 문제마다 새로 만든다(번호)
 * @param {number} seed @param {QuizLevel} level
 * @returns {Array<{ technique: string, seed: number }>}
 */
export const quizRound = (seed, level) => {
  const rng = createRng(seed);
  const ids = QUIZ_LEVELS.find(l => l.value === level)?.ids ?? QUIZ_LEVELS[0].ids;
  /** @type {string[]} */
  const order = [];
  while (order.length < QUIZ_LENGTH) order.push(...shuffle(ids, rng));
  return order.slice(0, QUIZ_LENGTH).map(technique => ({ technique, seed: Math.floor(rng() * 0x7fffffff) + 1 }));
};

/**
 * 문제 하나: 새로 만든 판(숫자·후보), 정답 해법의 한 수, 보기 네 개(섞음)
 * 정답이 하나뿐이어야 한다: 오답 보기는 이 판(보이는 후보 그대로)에서 아무것도 찾지 못하는 해법만, 등급이 가까운 것부터 쓴다.
 * 끝으로 보기 넷을 모두 이 판에 다시 대어 보아, 찾는 것이 정답 하나뿐일 때만 문제로 낸다.
 * @param {{ technique: string, seed: number }} pick
 * @param {number} seed 보기 고르기·섞기에 쓰는 시드
 * @param {QuizLevel} [level] 선택한 문제 범위(오답 보기도 같은 범위에서 먼저 고른다)
 */
export const quizQuestion = ({ technique, seed: boardSeed }, seed, level) => {
  const game = generatePractice(technique, boardSeed);
  const scene = game && practiceScene(game);
  if (!game || !scene) return null;
  const rng = createRng(seed);
  const tier = ALL_TECHNIQUE_BY_ID[technique].tier;
  const scopeIds = level ? new Set(QUIZ_LEVELS.find(l => l.value === level)?.ids ?? []) : null;
  const applies = (/** @type {string} */ id) =>
    Boolean(ALL_TECHNIQUE_BY_ID[id].find({ values: game.puzzle.slice(), cands: scene.cands.slice() }));
  // 선택한 범위 안과 같은 등급을 먼저 두고, 부족할 때만 인접 등급으로 넓힌다
  const rank = (/** @type {(typeof ALL_TECHNIQUES)[number]} */ t) =>
    (scopeIds && !scopeIds.has(t.id) ? 10 : 0) + Math.abs(t.tier - tier);
  const near = shuffle(
    ALL_TECHNIQUES.filter(t => t.id !== technique),
    rng
  ).sort((a, b) => rank(a) - rank(b));
  /** @type {string[]} */
  const wrong = [];
  for (const t of near) {
    if (wrong.length === QUIZ_OPTIONS - 1) break;
    if (!applies(t.id)) wrong.push(t.id);
  }
  if (wrong.length < QUIZ_OPTIONS - 1) return null;
  const options = shuffle([technique, ...wrong], rng);
  if (options.filter(applies).join() !== technique) return null;
  return { technique, board: game.puzzle, cands: scene.cands, scene, options };
};

/** @typedef {NonNullable<ReturnType<typeof quizQuestion>>} QuizQuestion */

/** 점수 한 줄: "10문제 중 7개" + 말 한마디 @param {number} correct @param {number} total */
export const quizVerdict = (correct, total) => {
  const rate = total ? correct / total : 0;
  const word =
    rate === 1
      ? "모두 맞혔어요!"
      : rate >= 0.7
        ? "잘했어요. 틀린 해법만 연습해 봐요."
        : rate >= 0.4
          ? "반쯤 맞혔어요. 도감에서 틀린 해법을 다시 읽어 봐요."
          : "도감과 해법 연습으로 하나씩 익혀 봐요.";
  return `${total}문제 중 ${correct}개 맞혔어요. ${word}`;
};
