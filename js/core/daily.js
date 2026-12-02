// 오늘의 퍼즐: 날짜("YYYY-MM-DD")만으로 판 번호와 난이도를 정한다 → 같은 날이면 누구나 같은 판.
// 순수 JS: 오늘 날짜를 읽는 일은 화면 쪽(js/app/daily-date.js)에서 하고, 여기에는 날짜 글자만 들어온다.
//
// 난이도는 요일로 돈다(달력 기준, 시간대와 무관): 일 쉬움 · 월 보통 · 화 보통 · 수 어려움 · 목 어려움 · 금 보통 · 토 전문가.

/** @typedef {import("./generator.js").Level} Level */

/** @type {ReadonlyArray<Level>} 요일(일=0)마다 난이도 */
export const DAILY_LEVELS = Object.freeze(["easy", "medium", "medium", "hard", "hard", "medium", "expert"]);

/**
 * 올바른 달력 날짜인가("2026-02-30"은 아니다)
 * @param {unknown} key
 * @returns {key is string}
 */
export const isDailyKey = key => {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** @param {string} key */
const utcDay = key => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** @param {number} day UTC 기준 날 수 */
const keyOfDay = day => new Date(day * 86_400_000).toISOString().slice(0, 10);

/**
 * 날짜를 n일 옮긴다(달력 기준)
 * @param {string} key
 * @param {number} n
 */
export const shiftDay = (key, n) => keyOfDay(utcDay(key) + n);

/**
 * 날짜 → 판 번호(1 ~ 2^32-1). FNV-1a 해시 — 같은 날짜면 어디서나 같은 값
 * @param {string} key
 */
export const dailySeed = key => {
  let h = 0x811c9dc5;
  for (const ch of `sudoku-daily-v1:${key}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 1;
};

/**
 * 그날의 난이도
 * @param {string} key
 * @returns {Level}
 */
export const dailyLevel = key => DAILY_LEVELS[((utcDay(key) % 7) + 7 + 4) % 7];

/**
 * 그날의 판
 * @param {string} key
 * @returns {{ key: string, seed: number, difficulty: Level }}
 */
export const dailyPuzzle = key => ({ key, seed: dailySeed(key), difficulty: dailyLevel(key) });

/** 화면용 짧은 날짜: "12월 3일" */
export const dailyLabel = (/** @type {string} */ key) => {
  const [, m, d] = key.split("-").map(Number);
  return `${m}월 ${d}일`;
};
