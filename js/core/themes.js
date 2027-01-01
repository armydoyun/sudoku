// 보상 테마(GROWTH-04): 바탕색 묶음과 여는 조건. 순수 JS. 색은 css/tokens.css의 html[data-theme].
// 업적처럼 기록(js/core/records.js)에서만 계산하고 "열림"을 따로 저장하지 않는다 → 기록을 지우면 다시 잠긴다.
// index.html의 첫 그림 스크립트가 같은 조건을 되풀이한다 — 바꾸면 함께 바꾼다(tests/unit/themes.test.mjs가 대조)
import { dailyDayCount, earnedMonthCount } from "./records.js";

/** @typedef {import("./records.js").Records} Records */
/** @typedef {"default" | "hanji" | "mist" | "meok"} ThemeId */

/** @type {ReadonlyArray<{ id: ThemeId, name: string, feel: string, condition: string, goal: number, count: (records: Records) => number }>} */
export const THEMES = Object.freeze([
  { id: "default", name: "기본", feel: "처음부터 쓰는 바탕", condition: "", goal: 0, count: () => 0 },
  {
    id: "hanji",
    name: "한지",
    feel: "따뜻한 미색",
    condition: "오늘의 퍼즐 7일",
    goal: 7,
    count: dailyDayCount,
  },
  { id: "mist", name: "안개", feel: "차분한 회청", condition: "월 배지 1개", goal: 1, count: earnedMonthCount },
  { id: "meok", name: "먹", feel: "무채색 고대비", condition: "월 배지 3개", goal: 3, count: earnedMonthCount },
]);

/**
 * 테마마다 열렸는가와 진행(value/goal, goal을 넘는 값은 goal로)
 * @param {Records} records
 */
export const themeProgress = records =>
  THEMES.map(t => {
    const count = t.count(records);
    return {
      id: t.id,
      name: t.name,
      feel: t.feel,
      condition: t.condition,
      open: count >= t.goal,
      value: Math.min(count, t.goal),
      goal: t.goal,
    };
  });

/**
 * 화면에 보일 테마: 고른 것이 아직(또는 기록을 지워 다시) 잠겨 있으면 기본. 고른 값은 설정에 그대로 남는다
 * @param {Records} records @param {ThemeId} chosen @returns {ThemeId}
 */
export const shownTheme = (records, chosen) =>
  themeProgress(records).some(t => t.id === chosen && t.open) ? chosen : "default";

/**
 * 이번에 새로 열린 테마 이름(전후 비교)
 * @param {Records} before @param {Records} after
 */
export const newThemes = (before, after) => {
  const had = new Set(
    themeProgress(before)
      .filter(t => t.open)
      .map(t => t.id)
  );
  return themeProgress(after)
    .filter(t => t.open && !had.has(t.id))
    .map(t => t.name);
};
