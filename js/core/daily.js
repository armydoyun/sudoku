// 오늘의 퍼즐: 날짜("YYYY-MM-DD")만으로 판 번호와 난이도를 정한다 → 같은 날이면 누구나 같은 판.
// 순수 JS: 오늘 날짜를 읽는 일은 화면 쪽(js/app/daily-date.js)에서 하고, 여기에는 날짜 글자만 들어온다.
//
// 일요일 입문부터 토요일 전문가까지 난이도가 오른다. 토요일은 격주로 전문가+를 낸다.

/** @typedef {import("./generator.js").Level} Level */

/** @type {ReadonlyArray<Level>} 요일(일=0)마다 난이도 */
export const DAILY_LEVELS = Object.freeze(["intro", "easy", "medium", "medium-plus", "hard", "hard-plus", "expert"]);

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
 * 요일(일요일 0 ~ 토요일 6)
 * @param {string} key
 */
export const weekdayOf = key => (((utcDay(key) + 4) % 7) + 7) % 7;

/**
 * 그달의 날짜들("YYYY-MM" → ["YYYY-MM-01", …])
 * @param {string} month
 */
export const monthDays = month => {
  /** @type {string[]} */
  const out = [];
  for (let key = `${month}-01`; key.startsWith(month); key = shiftDay(key, 1)) out.push(key);
  return out;
};

/**
 * 달을 n달 옮긴다("YYYY-MM")
 * @param {string} month
 * @param {number} n
 */
export const shiftMonth = (month, n) => {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${String(Math.floor(total / 12)).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}`;
};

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
export const dailyLevel = key => {
  const day = utcDay(key) + 4;
  const weekday = weekdayOf(key);
  if (weekday === 6 && Math.floor(day / 7) % 2 !== 0) return "expert-plus";
  return DAILY_LEVELS[weekday];
};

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

/** 월 배지 이름: "12월 완주" */
export const monthBadgeLabel = (/** @type {string} */ month) => `${Number(month.slice(5, 7))}월 완주`;
