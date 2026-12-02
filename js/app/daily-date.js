// 오늘 날짜(이 기기 시간대 기준 "YYYY-MM-DD"). 코어(js/core/daily.js)는 날짜를 읽지 않으므로 화면 쪽에서만 부른다.

/** @param {Date} [date] */
export const todayKey = (date = new Date()) => {
  const p = (/** @type {number} */ n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
};
