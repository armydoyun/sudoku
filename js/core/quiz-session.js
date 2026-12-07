// 해법 퀴즈 세션(설계 §7-5): 풀던 한 라운드를 앱 상태로 저장해 닫았다 열어도 이어서 푼다. 순수 JS(저장은 js/main.js sudoku.quiz).
// 답한 문제는 문제(판·후보·보기)와 고른 보기·판정을 그대로 저장해 생성기가 바뀌어도 다시 만들거나 다시 채점하지 않는다.
// 아직 풀지 않은 문제는 pick(해법+시드)으로 다시 만들 수 있다. 점수는 items에서 유도한다: 맞힌 수 / 실제로 답한 수.
// 생성하지 못한 문제(unavailable)와 풀지 않은 문제는 오답이 아니다. 취소는 아무것도 기록하지 않는다(상태 그대로).
import { ALL_TECHNIQUE_BY_ID } from "./logic/extended.js";
import { QUIZ_LENGTH, QUIZ_LEVELS, QUIZ_OPTIONS, quizRound } from "./quiz.js";

export const SESSION_VERSION = 1;

/** @typedef {import("./quiz.js").QuizLevel} QuizLevel */
/** @typedef {import("./quiz.js").QuizQuestion} QuizQuestion */
/** @typedef {{ technique: string, board: string, cands: number[], options: string[] }} StoredQuestion 판(81자)·후보(칸마다 9비트 마스크)·보기 */
/**
 * @typedef {{ status: "pending" | "ready" | "answered" | "unavailable", question?: StoredQuestion,
 *   chosen?: string, verdict?: "right" | "wrong" }} QuizItem
 * @typedef {{ v: 1, roundId: string, level: QuizLevel, seed: number, picks: Array<{ technique: string, seed: number }>,
 *   index: number, items: QuizItem[], finished: boolean }} QuizSession
 */

const known = (/** @type {unknown} */ id) => typeof id === "string" && Object.hasOwn(ALL_TECHNIQUE_BY_ID, id);
const isInt = (/** @type {unknown} */ n) => typeof n === "number" && Number.isInteger(n);

/**
 * 새 라운드. 문제 목록(pick)은 이때 정해 저장한다
 * @param {string} roundId @param {QuizLevel} level @param {number} seed
 * @returns {QuizSession}
 */
export const newSession = (roundId, level, seed) => {
  const picks = quizRound(seed, level);
  return {
    v: SESSION_VERSION,
    roundId,
    level,
    seed,
    picks,
    index: 0,
    items: picks.map(() => ({ status: "pending" })),
    finished: false,
  };
};

/** @param {QuizQuestion} q @returns {StoredQuestion} */
export const storeQuestion = q => ({
  technique: q.technique,
  board: q.board.join(""),
  cands: q.cands.slice(),
  options: q.options.slice(),
});

/** 저장 모양이 문제로 쓸 만한가 @param {unknown} raw @returns {StoredQuestion | null} */
const readStored = raw => {
  const r = /** @type {Record<string, unknown> | null} */ (raw && typeof raw === "object" ? raw : null);
  if (!r || !known(r.technique) || typeof r.board !== "string" || !/^[0-9]{81}$/.test(r.board)) return null;
  const { cands, options } = r;
  if (!Array.isArray(cands) || cands.length !== 81 || !cands.every(m => isInt(m) && m >= 0 && m <= 511)) return null;
  if (
    !Array.isArray(options) ||
    options.length !== QUIZ_OPTIONS ||
    !options.every(known) ||
    new Set(options).size !== QUIZ_OPTIONS ||
    !options.includes(r.technique)
  )
    return null;
  return {
    technique: /** @type {string} */ (r.technique),
    board: r.board,
    cands: /** @type {number[]} */ (cands).slice(),
    options: /** @type {string[]} */ (options).slice(),
  };
};

/**
 * 저장한 문제를 그릴 수 있는 문제로: 판·후보에서 그 해법의 한 수를 다시 찾는다(같은 판·후보면 같은 한 수).
 * 찾지 못하면(해법 판정이 바뀐 아주 예전 저장) null
 * @param {StoredQuestion} stored
 * @returns {QuizQuestion | null}
 */
export const restoreQuestion = stored => {
  const board = [...stored.board].map(Number);
  const grid = { values: board.slice(), cands: stored.cands.slice() };
  const step = ALL_TECHNIQUE_BY_ID[stored.technique].find(grid);
  if (!step) return null;
  return {
    technique: stored.technique,
    board,
    cands: stored.cands.slice(),
    scene: { step, cands: grid.cands },
    options: stored.options.slice(),
  };
};

/**
 * 저장된 값을 읽는다. 모양이 틀리면 null(빈 세션)
 * @param {unknown} raw
 * @returns {QuizSession | null}
 */
export const normalizeSession = raw => {
  const r = /** @type {Record<string, unknown> | null} */ (raw && typeof raw === "object" ? raw : null);
  if (!r || r.v !== SESSION_VERSION) return null;
  const level = QUIZ_LEVELS.find(l => l.value === r.level)?.value;
  if (!level || typeof r.roundId !== "string" || !/^[a-z0-9]{1,16}$/.test(r.roundId) || !isInt(r.seed)) return null;
  const { picks, items } = r;
  if (!Array.isArray(picks) || picks.length !== QUIZ_LENGTH || !Array.isArray(items) || items.length !== QUIZ_LENGTH)
    return null;
  /** @type {QuizSession["picks"]} */
  const readPicks = [];
  for (const p of picks) {
    if (!p || !known(p.technique) || !isInt(p.seed)) return null;
    readPicks.push({ technique: p.technique, seed: p.seed });
  }
  /** @type {QuizItem[]} */
  const readItems = items.map((raw, i) => {
    const item = /** @type {Record<string, unknown> | null} */ (raw && typeof raw === "object" ? raw : null);
    const question = readStored(item?.question);
    // 문제가 그 자리의 해법과 다르면 쓰지 않는다
    const own = question && question.technique === readPicks[i].technique ? question : null;
    if (
      item?.status === "answered" &&
      own &&
      known(item.chosen) &&
      own.options.includes(/** @type {string} */ (item.chosen))
    ) {
      const chosen = /** @type {string} */ (item.chosen);
      return { status: "answered", question: own, chosen, verdict: chosen === own.technique ? "right" : "wrong" };
    }
    if (item?.status === "unavailable") return { status: "unavailable" };
    if (item?.status === "ready" && own) return { status: "ready", question: own };
    return { status: "pending" };
  });
  const index = isInt(r.index) ? Math.min(Math.max(/** @type {number} */ (r.index), 0), QUIZ_LENGTH - 1) : 0;
  return {
    v: SESSION_VERSION,
    roundId: r.roundId,
    level,
    seed: /** @type {number} */ (r.seed),
    picks: readPicks,
    index,
    items: readItems,
    finished: r.finished === true,
  };
};

/** @param {QuizSession} s @param {number} i @param {QuizItem} item @returns {QuizSession} */
const withItem = (s, i, item) => ({ ...s, items: s.items.map((old, k) => (k === i ? item : old)) });

/** 문제를 만들었다(풀지 않은 문제만 — 답한 문제는 바꾸지 않는다) @param {QuizSession} s @param {number} i @param {QuizQuestion} q */
export const setReady = (s, i, q) =>
  s.items[i]?.status === "pending" || s.items[i]?.status === "ready"
    ? withItem(s, i, { status: "ready", question: storeQuestion(q) })
    : s;

/** 문제를 만들지 못했다(재시도를 모두 쓴 뒤). 오답이 아니다 @param {QuizSession} s @param {number} i */
export const markUnavailable = (s, i) =>
  s.items[i]?.status === "pending" ? withItem(s, i, { status: "unavailable" }) : s;

/** 저장해 둔 문제를 그릴 수 없어(예전 저장) 풀지 않은 문제를 다시 만들 대상으로 되돌린다 @param {QuizSession} s @param {number} i */
export const dropQuestion = (s, i) => (s.items[i]?.status === "ready" ? withItem(s, i, { status: "pending" }) : s);

/** 만들지 못한 문제를 다시 만들 수 있게 되돌린다(사용자가 명시적으로 다시 시도할 때) @param {QuizSession} s @param {number} i */
export const retryItem = (s, i) => (s.items[i]?.status === "unavailable" ? withItem(s, i, { status: "pending" }) : s);

/**
 * 답한다. 이미 답한 문제는 그대로(다시 채점하지 않는다)이고, 보기에 없는 해법이나 아직 안 만든 문제는 무시한다
 * @param {QuizSession} s @param {number} i @param {string} chosen
 */
export const answerItem = (s, i, chosen) => {
  const item = s.items[i];
  if (item?.status !== "ready" || !item.question || !item.question.options.includes(chosen)) return s;
  return withItem(s, i, {
    status: "answered",
    question: item.question,
    chosen,
    verdict: chosen === item.question.technique ? "right" : "wrong",
  });
};

/** 다음 문제로(마지막이면 끝). 답하지 않은 문제를 자동으로 건너뛰거나 채점하지 않는다 — 호출하는 쪽이 허용할 때만 @param {QuizSession} s */
export const advance = s => (s.index + 1 < s.items.length ? { ...s, index: s.index + 1 } : { ...s, finished: true });

/**
 * 점수: 맞힌 수 / 답한 수. 만들지 못한 문제(unavailable)와 풀지 않은 문제(skipped)는 분모에 넣지 않는다
 * @param {QuizSession} s
 */
export const scoreOf = s => {
  const answered = s.items.filter(item => item.status === "answered");
  const correct = answered.filter(item => item.verdict === "right").length;
  const unavailable = s.items.filter(item => item.status === "unavailable").length;
  return {
    total: s.items.length,
    answered: answered.length,
    correct,
    wrong: answered.length - correct,
    unavailable,
    skipped: s.items.length - answered.length - unavailable,
  };
};

/** 진행이 있는가: 답했거나 만들지 못한 문제가 있거나 다음 문제로 넘어갔다. 만들어 두기만 한 문제는 진행이 아니다 @param {QuizSession} s */
export const hasProgress = s =>
  s.index > 0 || s.items.some(item => item.status === "answered" || item.status === "unavailable");

/** 틀린 해법(중복 없이, 푼 순서) @param {QuizSession} s */
export const missedTechniques = s => [
  ...new Set(
    s.items.flatMap(item =>
      item.status === "answered" && item.verdict === "wrong" && item.question ? [item.question.technique] : []
    )
  ),
];

/** 저장 모양(비었으면 null) @param {QuizSession | null} s */
export const sessionValue = s => (s ? s : null);

/**
 * 점수 한 줄: "10개 중 8개 답변 · 6/8 정답 · 2개 생성 불가". 답한 문제가 없으면 0%가 아니라 "채점할 문제 없음"
 * @param {ReturnType<typeof scoreOf>} score
 */
export const scoreLine = score => {
  if (!score.answered)
    return `채점할 문제 없음${score.unavailable ? ` · ${score.unavailable}개 생성 불가` : ""}${score.skipped ? ` · ${score.skipped}개 풀지 않음` : ""}`;
  return [
    `${score.total}개 중 ${score.answered}개 답변`,
    `${score.correct}/${score.answered} 정답`,
    ...(score.unavailable ? [`${score.unavailable}개 생성 불가`] : []),
    ...(score.skipped ? [`${score.skipped}개 풀지 않음`] : []),
  ].join(" · ");
};
