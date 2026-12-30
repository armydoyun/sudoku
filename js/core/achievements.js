// 업적: 기록(js/core/records.js)과 해법 연습 진행만으로 계산한다 → 따로 저장하지 않는다. 순수 JS.
// 기록을 지우면 기록에서 오는 업적도 함께 사라진다(해법 연습 업적은 연습 진행을 따른다).
import { LEVELS, LEVEL_TIER } from "./difficulty.js";

/** @typedef {import("./records.js").Records} Records */
/**
 * @typedef {{ records: Records, practiceDone: number, practiceTotal: number }} AchievementContext
 *   practiceDone·practiceTotal: 한 번 이상 끝낸 연습 해법 수와 전체 연습 해법 수
 */
/**
 * @typedef {{ id: string, name: string, desc: string, goal: (ctx: AchievementContext) => number, value: (ctx: AchievementContext) => number }} Achievement
 *   value가 goal에 닿으면 얻는다(목록에는 "value/goal"로 진행을 보인다)
 */

/** @param {Records} r @param {(e: import("./records.js").RecordEntry) => number} pick */
const sum = (r, pick) => Object.values(r.levels).reduce((n, e) => n + pick(e), 0);
/** @param {Records} r @param {string} level */
const entry = (r, level) => r.levels[level];

/** 보통 이상을 이 시간 안에 */
export const FAST_MS = 10 * 60_000;

/** @type {ReadonlyArray<Achievement>} */
export const ACHIEVEMENTS = Object.freeze([
  {
    id: "first-win",
    name: "첫 완성",
    desc: "퍼즐 한 판을 끝까지",
    goal: () => 1,
    value: c => sum(c.records, e => e.wins),
  },
  { id: "wins-10", name: "열 판", desc: "퍼즐 10판 완성", goal: () => 10, value: c => sum(c.records, e => e.wins) },
  { id: "wins-100", name: "백 판", desc: "퍼즐 100판 완성", goal: () => 100, value: c => sum(c.records, e => e.wins) },
  {
    id: "clean",
    name: "혼자 힘으로",
    desc: "힌트 없이 한 판 완성",
    goal: () => 1,
    value: c => sum(c.records, e => e.cleanWins),
  },
  {
    id: "perfect",
    name: "완벽한 판",
    desc: "힌트도 실수도 없이 한 판 완성",
    goal: () => 1,
    value: c => sum(c.records, e => e.perfectWins),
  },
  {
    id: "perfect-10",
    name: "흠잡을 데 없이",
    desc: "완벽한 판 10번",
    goal: () => 10,
    value: c => sum(c.records, e => e.perfectWins),
  },
  {
    id: "all-levels",
    name: "모든 난이도",
    desc: `${LEVELS.length}단계 난이도를 한 번씩 완성`,
    goal: () => LEVELS.length,
    value: c => LEVELS.filter(l => (entry(c.records, l)?.wins ?? 0) > 0).length,
  },
  {
    id: "fast",
    name: "빠른 손",
    desc: "보통 이상을 10분 안에 완성",
    goal: () => 1,
    value: c =>
      Number(
        LEVELS.some(l => {
          const best = entry(c.records, l)?.best ?? null;
          return LEVEL_TIER[l] >= 2 && best !== null && best <= FAST_MS;
        })
      ),
  },
  {
    id: "expert-clean",
    name: "전문가의 눈",
    desc: "전문가 이상을 힌트 없이 완성",
    goal: () => 1,
    value: c => LEVELS.filter(l => LEVEL_TIER[l] >= 4).reduce((n, l) => n + (entry(c.records, l)?.cleanWins ?? 0), 0),
  },
  {
    id: "master",
    name: "마스터",
    desc: "마스터 난이도 완성",
    goal: () => 1,
    value: c => entry(c.records, "master")?.wins ?? 0,
  },
  { id: "streak-10", name: "멈추지 않기", desc: "연속 완료 10판", goal: () => 10, value: c => c.records.streak.best },
  {
    id: "daily-7",
    name: "일주일",
    desc: "오늘의 퍼즐 7일 연속",
    goal: () => 7,
    value: c => c.records.daily.best,
  },
  {
    id: "daily-30",
    name: "한 달",
    desc: "오늘의 퍼즐 30일 연속",
    goal: () => 30,
    value: c => c.records.daily.best,
  },
  {
    id: "practice-all",
    name: "해법 수집가",
    desc: "모든 해법 연습을 한 번씩 완료",
    goal: c => c.practiceTotal,
    value: c => c.practiceDone,
  },
]);

/**
 * 업적마다 진행: 얻었는가와 value/goal(goal을 넘는 값은 goal로)
 * @param {AchievementContext} ctx
 * @returns {Array<{ id: string, name: string, desc: string, done: boolean, value: number, goal: number }>}
 */
export const achievementProgress = ctx =>
  ACHIEVEMENTS.map(a => {
    const goal = Math.max(1, a.goal(ctx));
    const value = Math.min(goal, Math.max(0, a.value(ctx)));
    return { id: a.id, name: a.name, desc: a.desc, done: value >= goal, value, goal };
  });

/**
 * 얻은 업적 id
 * @param {AchievementContext} ctx
 * @returns {Set<string>}
 */
export const unlockedAchievements = ctx => new Set(achievementProgress(ctx).flatMap(a => (a.done ? [a.id] : [])));

/**
 * 이번에 새로 얻은 업적 이름(전후 비교)
 * @param {AchievementContext} before
 * @param {AchievementContext} after
 * @returns {string[]}
 */
export const newAchievements = (before, after) => {
  const had = unlockedAchievements(before);
  return achievementProgress(after).flatMap(a => (a.done && !had.has(a.id) ? [a.name] : []));
};

/**
 * 다음 업적: 아직 못 얻은 것 중 달성 비율(value/goal)이 가장 높은 하나. 같으면(모두 0 포함) 정의 순서가 앞선 것.
 * 모두 얻었으면 null
 * @param {AchievementContext} ctx
 */
export const nextAchievement = ctx =>
  achievementProgress(ctx)
    .filter(a => !a.done)
    .reduce(
      (/** @type {ReturnType<typeof achievementProgress>[number] | null} */ top, a) =>
        top === null || a.value / a.goal > top.value / top.goal ? a : top,
      null
    );
