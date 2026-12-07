// 해법별 학습 요약(설계 §7-2 TechniqueProgress): 연습을 도움 받고 끝냈는가, 혼자 끝냈는가. 순수 JS.
// 기존 "연습함"(practiced, js/main.js의 해법 연습 칸)의 의미는 그대로 두고, 그 위에 성공 요약만 따로 쌓는다(sudoku.skills).
// 예전 practiced=true를 독립 성공으로 추정하지 않는다. 단계(level)는 관찰한 성공 횟수일 뿐 숙달을 보장하는 지표가 아니다.
import { ALL_TECHNIQUE_BY_ID } from "./logic/extended.js";

/** 서로 다른 예제 ID를 이만큼만 기억한다(익숙함은 3개) */
export const EXAMPLES_KEEP = 5;
/** 익숙함: 서로 다른 예제에서 혼자 끝낸 수 */
export const FAMILIAR_EXAMPLES = 3;
const COUNT_MAX = 9999;

/**
 * @typedef {{ assistedWins: number, independentWins: number, independentExamples: string[],
 *   lastPracticedAt?: number, lastIndependentAt?: number }} TechniqueProgress
 *   assistedWins: 힌트나 도움을 받고 끝낸 수 · independentWins: 힌트 없이 목표 해법으로 끝낸 수 ·
 *   independentExamples: 혼자 끝낸 서로 다른 예제(최근 EXAMPLES_KEEP개)
 * @typedef {{ items: Record<string, TechniqueProgress> }} Skills
 * @typedef {"none" | "practiced" | "independent" | "familiar"} SkillLevel
 */

const count = (/** @type {unknown} */ n) =>
  typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(n, COUNT_MAX) : 0;
const time = (/** @type {unknown} */ n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined);

/**
 * 저장된 값을 바로잡는다: 모르는 해법·깨진 값은 버린다
 * @param {unknown} raw
 * @returns {Skills}
 */
export const normalizeSkills = raw => {
  /** @type {Skills} */
  const out = { items: {} };
  const items = raw && typeof raw === "object" ? /** @type {any} */ (raw).items : null;
  if (!items || typeof items !== "object" || Array.isArray(items)) return out;
  for (const [id, entry] of Object.entries(items)) {
    if (!Object.hasOwn(ALL_TECHNIQUE_BY_ID, id) || !entry || typeof entry !== "object") continue;
    const e = /** @type {Record<string, unknown>} */ (entry);
    const examples = Array.isArray(e.independentExamples)
      ? /** @type {string[]} */ ([
          ...new Set(e.independentExamples.filter(x => typeof x === "string" && x.length > 0 && x.length < 40)),
        ])
      : [];
    const lastPracticedAt = time(e.lastPracticedAt);
    const lastIndependentAt = time(e.lastIndependentAt);
    out.items[id] = {
      assistedWins: count(e.assistedWins),
      independentWins: count(e.independentWins),
      independentExamples: examples.slice(-EXAMPLES_KEEP),
      ...(lastPracticedAt ? { lastPracticedAt } : {}),
      ...(lastIndependentAt ? { lastIndependentAt } : {}),
    };
  }
  return out;
};

/** 저장 모양(비었으면 null: 칸을 지운다) @param {Skills} skills */
export const skillsValue = skills => (Object.keys(skills.items).length ? { v: 1, items: skills.items } : null);

/**
 * 한 해법의 요약(없으면 0으로 채운 값) @param {Skills} skills @param {string} id
 * @returns {TechniqueProgress}
 */
export const skillOf = (skills, id) =>
  skills.items[id] ?? { assistedWins: 0, independentWins: 0, independentExamples: [] };

/**
 * 예제 식별자: 시작 판의 숫자·시작 후보와 해법 ID에서 정한다(같은 예제를 되풀이해도 같은 값). 짧은 해시라 저장이 가볍다
 * @param {string} technique @param {ReadonlyArray<number>} puzzle @param {ReadonlyArray<number> | null | undefined} candidates
 */
export const exampleId = (technique, puzzle, candidates) => {
  let h = 0x811c9dc5;
  for (const ch of `${technique}|${puzzle.join("")}|${candidates ? candidates.join(",") : ""}`) {
    h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  }
  return h.toString(36);
};

/**
 * 연습 한 번을 끝냈다고 더한다. independent는 힌트 없이 목표 해법으로 끝낸 경우만 — 호출하는 쪽이 판정하고,
 * 같은 시도를 두 번 세지 않는 것은 시도 ID(js/main.js planFinish의 duplicate)가 맡는다
 * @param {Skills} skills
 * @param {{ technique: string, example: string, independent: boolean, at: number }} win
 * @returns {Skills}
 */
export const recordPractice = (skills, { technique, example, independent, at }) => {
  if (!Object.hasOwn(ALL_TECHNIQUE_BY_ID, technique)) return skills;
  const now = skillOf(skills, technique);
  /** @type {TechniqueProgress} */
  const next = independent
    ? {
        ...now,
        independentWins: count(now.independentWins + 1),
        independentExamples: [...now.independentExamples.filter(x => x !== example), example].slice(-EXAMPLES_KEEP),
        lastPracticedAt: at,
        lastIndependentAt: at,
      }
    : { ...now, assistedWins: count(now.assistedWins + 1), lastPracticedAt: at };
  return { items: { ...skills.items, [technique]: next } };
};

/**
 * 표시 단계: 연습함(기존 practiced 또는 도움과 함께 성공) → 독립 성공(1회 이상) → 익숙함(서로 다른 예제 3개에서 독립 성공).
 * 같은 예제를 되풀이해도 익숙함이 되지 않는다
 * @param {boolean} practiced 기존 "한 번 이상 끝냄" @param {TechniqueProgress} progress
 * @returns {SkillLevel}
 */
export const skillLevel = (practiced, progress) =>
  progress.independentExamples.length >= FAMILIAR_EXAMPLES
    ? "familiar"
    : progress.independentWins > 0
      ? "independent"
      : practiced || progress.assistedWins > 0
        ? "practiced"
        : "none";

/** 단계 이름 */
export const SKILL_LABEL = Object.freeze({
  none: "미학습",
  practiced: "연습함",
  independent: "독립 성공",
  familiar: "익숙함",
});

/** 요약 한 줄: 관찰한 성공 횟수만 적는다 @param {TechniqueProgress} p */
export const skillSummary = p =>
  p.independentWins || p.assistedWins
    ? `혼자 ${p.independentWins}번(서로 다른 예제 ${p.independentExamples.length}개) · 도움 받아 ${p.assistedWins}번`
    : "";
