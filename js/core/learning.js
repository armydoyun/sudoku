// 학습 출처(설계 §7-4 LearningOrigin): 해법 연습 판을 어디서 열었는가. 저장하는 것은 다시 찾아갈 최소 식별자뿐이다. 순수 JS.
// 따라 하며 배우기 단계(tutorial)는 단계 ID, 단계별 코스(course)는 단계 번호, 도감(glossary)·퀴즈(quiz)는 종류만.
// 퀴즈는 돌아갈 라운드 ID(§7-5, js/core/quiz-session.js)를 함께 적는다. 모르는 출처는 null(출처 없이 연 일반 연습)로 읽는다.
import { COURSE } from "./course.js";
import { TUTORIAL } from "./tutorial.js";

/**
 * @typedef {{ kind: "tutorial", step: string } | { kind: "course", stage: number } | { kind: "glossary" } | { kind: "quiz", round?: string }} LearningOrigin
 */

/**
 * 저장된 출처를 읽는다. 지금 없는 단계(이름이 바뀐 튜토리얼 단계·범위 밖 코스 단계)는 null
 * @param {unknown} raw
 * @returns {LearningOrigin | null}
 */
export const normalizeOrigin = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  if (r.kind === "tutorial") {
    const step = TUTORIAL.find(lesson => lesson.id === r.step);
    return step ? { kind: "tutorial", step: step.id } : null;
  }
  if (r.kind === "course")
    return Number.isInteger(r.stage) &&
      /** @type {number} */ (r.stage) >= 0 &&
      /** @type {number} */ (r.stage) < COURSE.length
      ? { kind: "course", stage: /** @type {number} */ (r.stage) }
      : null;
  if (r.kind === "glossary") return { kind: "glossary" };
  // 퀴즈: 돌아갈 라운드 ID(§7-5). 모르는 모양이면 라운드 없이 퀴즈로만
  if (r.kind === "quiz")
    return typeof r.round === "string" && /^[a-z0-9]{1,16}$/.test(r.round)
      ? { kind: "quiz", round: r.round }
      : { kind: "quiz" };
  return null;
};

/** 따라 하며 배우기 단계의 번호(TUTORIAL 안). 단계 출처가 아니면 -1 @param {LearningOrigin | null | undefined} origin */
export const lessonIndex = origin =>
  origin?.kind === "tutorial" ? TUTORIAL.findIndex(lesson => lesson.id === origin.step) : -1;
