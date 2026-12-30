// 기록: 난이도별 최고 시간·힌트 없이 최고 시간·평균·완료 횟수(그중 힌트 없이·완벽한 판), 그리고 연속 완료. 순수 JS(저장은 js/app/storage.js).
//
// 연속 완료: 판을 끝낼 때마다 1씩 늘고, 손댄 판을 끝내지 않고 다른 판을 시작하면 0으로 돌아간다(난이도와 상관없이 하나).
// 오늘의 퍼즐: 날짜마다 가장 빠른 시간, 그리고 연속 일수(어제도 풀었으면 이어지고, 하루를 건너뛰면 1부터).
// 월 도장: 그 달 날짜의 판을 MONTH_GOAL일 풀면 배지. 언제 풀었는지가 아니라 어느 날짜의 판인지로 센다(지난 날짜를 나중에 풀어도 그 달).
import { isDailyKey, shiftDay } from "./daily.js";

/**
 * @typedef {{
 *   best: number | null,
 *   cleanBest: number | null,
 *   wins: number,
 *   cleanWins: number,
 *   perfectWins: number,
 *   totalMs: number,
 *   timed: number,
 * }} RecordEntry
 *   best: 최고 시간 · cleanBest: 힌트 없이 끝낸 판의 최고 시간
 *   wins: 완료 횟수 · cleanWins: 그중 힌트 없이 끝낸 횟수 · perfectWins: 그중 실수도 없이 끝낸 횟수(완벽한 판)
 *   totalMs·timed: 평균용 시간 합계와 그 판 수(예전 저장본의 완료는 시간을 몰라 평균에 넣지 않는다)
 */
/** @typedef {{ current: number, best: number }} Streak */
/**
 * @typedef {{ done: { [date: string]: number }, current: number, best: number, last: string | null, months: string[] }} DailyRecords
 *   done: 날짜 → 가장 빠른 시간(최근 DAILY_KEEP일만) · current·best: 연속 일수 · last: 마지막으로 푼 날짜
 *   months: 배지를 얻은 달("YYYY-MM", 오름차순). done은 오래되면 빠지므로 따로 남긴다
 */
/** @typedef {{ levels: { [difficulty: string]: RecordEntry }, streak: Streak, daily: DailyRecords }} Records */

/** 오늘의 퍼즐 완료 기록은 최근 이만큼만 남긴다 */
export const DAILY_KEEP = 400;
/** 평균과 견주려면 시간을 아는 완료가 이만큼은 있어야 한다(한두 판의 "평균"은 알려 주는 것이 없다) */
export const AVERAGE_MIN = 3;
/** 한 달에 이만큼의 날짜를 풀면 그 달 배지(2월도 같다) */
export const MONTH_GOAL = 20;

/** @param {unknown} n */
const time = n => (Number.isFinite(n) && /** @type {number} */ (n) > 0 ? /** @type {number} */ (n) : null);
/** @param {unknown} n */
const count = n => (Number.isInteger(n) && /** @type {number} */ (n) > 0 ? /** @type {number} */ (n) : 0);

/**
 * 그 달에 푼 날 수
 * @param {DailyRecords["done"]} done @param {string} month "YYYY-MM"
 */
const daysIn = (done, month) => Object.keys(done).filter(key => key.startsWith(`${month}-`)).length;

/** @param {unknown} month @returns {month is string} */
const isMonth = month => typeof month === "string" && isDailyKey(`${month}-01`);

/**
 * 저장된 배지에 done으로 이미 채운 달을 더한다. 배지가 없던 때의 기록, 배지를 모르는 예전 버전이 저장한 기록도 다시 채워진다
 * @param {unknown} saved @param {DailyRecords["done"]} done
 */
const earned = (saved, done) => {
  const months = new Set((Array.isArray(saved) ? saved : []).filter(isMonth));
  for (const month of new Set(Object.keys(done).map(key => key.slice(0, 7))))
    if (daysIn(done, month) >= MONTH_GOAL) months.add(month);
  return [...months].sort();
};

/** @returns {RecordEntry} */
const emptyEntry = () => ({ best: null, cleanBest: null, wins: 0, cleanWins: 0, perfectWins: 0, totalMs: 0, timed: 0 });

/**
 * 저장된 값을 난이도 목록에 맞춰 정리한다(모르는 값은 버린다).
 * 예전 모양({ [난이도]: { best, wins } })도 읽는다.
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Records}
 */
export const normalizeRecords = (raw, difficulties) => {
  const src = raw && typeof raw === "object" ? /** @type {Record<string, any>} */ (raw) : {};
  const levels = src.levels && typeof src.levels === "object" ? src.levels : src;
  /** @type {Records["levels"]} */
  const out = {};
  for (const d of difficulties) {
    const r = levels[d] && typeof levels[d] === "object" ? levels[d] : {};
    const wins = count(r.wins);
    const timed = Math.min(count(r.timed), wins);
    const cleanWins = Math.min(count(r.cleanWins), wins);
    out[d] = {
      best: wins ? time(r.best) : null,
      cleanBest: wins ? time(r.cleanBest) : null,
      wins,
      cleanWins,
      perfectWins: Math.min(count(r.perfectWins), cleanWins),
      totalMs: timed ? (time(r.totalMs) ?? 0) : 0,
      timed: timed && time(r.totalMs) ? timed : 0,
    };
  }
  const s = src.streak && typeof src.streak === "object" ? src.streak : {};
  const current = count(s.current);
  const dl = src.daily && typeof src.daily === "object" ? src.daily : {};
  /** @type {DailyRecords["done"]} */
  const done = {};
  const doneSrc = dl.done && typeof dl.done === "object" ? dl.done : {};
  for (const key of Object.keys(doneSrc).filter(isDailyKey).sort().slice(-DAILY_KEEP)) {
    const ms = time(doneSrc[key]);
    if (ms) done[key] = ms;
  }
  const last = isDailyKey(dl.last) ? dl.last : null;
  const dailyCurrent = last ? count(dl.current) : 0;
  return {
    levels: out,
    streak: { current, best: Math.max(count(s.best), current) },
    daily: {
      done,
      current: dailyCurrent,
      best: Math.max(count(dl.best), dailyCurrent),
      last,
      months: earned(dl.months, done),
    },
  };
};

/**
 * 오늘의 퍼즐을 끝냈을 때(원본은 그대로). 같은 날을 다시 풀면 더 빠른 시간만 남기고 연속 일수는 그대로.
 * @param {Records} records
 * @param {string} key 그 퍼즐의 날짜
 * @param {number} ms
 * @returns {{ records: Records, first: boolean, isBest: boolean, previous: number | null, streak: number, month: string | null }}
 *   first: 그날 처음 풀었는가 · isBest·previous: 그날 기록이 빨라졌는가와 그 전 기록 · streak: 연속 일수
 *   month: 이번 판으로 배지를 새로 얻은 달(없으면 null)
 */
export const recordDaily = (records, key, ms) => {
  const d = records.daily;
  const previous = d.done[key] ?? null;
  const first = previous === null;
  let current = d.current;
  let last = d.last;
  // 연속 일수는 날짜 순서로만 잇는다(지난 날짜를 나중에 풀어도 오늘의 연속을 흔들지 않는다)
  if (first && (last === null || key > last)) {
    current = last !== null && shiftDay(last, 1) === key ? current + 1 : 1;
    last = key;
  }
  const done = { ...d.done, [key]: first ? ms : Math.min(ms, /** @type {number} */ (previous)) };
  const keep = Object.keys(done).sort().slice(-DAILY_KEEP);
  const month = key.slice(0, 7);
  const filled = !d.months.includes(month) && daysIn(done, month) >= MONTH_GOAL ? month : null;
  return {
    records: {
      ...records,
      daily: {
        done: Object.fromEntries(keep.map(k => [k, done[k]])),
        current,
        best: Math.max(d.best, current),
        last,
        months: filled ? [...d.months, filled].sort() : d.months,
      },
    },
    first,
    isBest: first || ms < /** @type {number} */ (previous),
    previous,
    streak: current,
    month: filled,
  };
};

/**
 * 그 달의 도장: 푼 날 수와 배지를 얻었는가(얻은 달은 done에서 날짜가 빠져도 얻은 채다)
 * @param {Records} records @param {string} month "YYYY-MM"
 */
export const monthStamps = (records, month) => ({
  days: daysIn(records.daily.done, month),
  earned: records.daily.months.includes(month),
});

/** 배지를 얻은 달 수(보상의 조건) @param {Records} records */
export const earnedMonthCount = records => records.daily.months.length;

/**
 * 오늘의 퍼즐을 푼 날 수, 누적(보상의 조건). done에 남은 날만 센다(최근 DAILY_KEEP일) — 조건은 그보다 훨씬 작다
 * @param {Records} records
 */
export const dailyDayCount = records => Object.keys(records.daily.done).length;

/**
 * 오늘 기준 연속 일수: 오늘이나 어제 푼 것이 마지막이면 이어지는 중, 아니면 끊겼다(0)
 * @param {Records} records
 * @param {string} today
 */
export const dailyStreakOn = (records, today) => {
  const { last, current } = records.daily;
  return last && (last === today || shiftDay(last, 1) === today) ? current : 0;
};

/**
 * 평균 시간(ms). 시간을 아는 완료가 없으면 null
 * @param {RecordEntry | undefined} entry
 */
export const averageTime = entry => (entry && entry.timed ? entry.totalMs / entry.timed : null);

/**
 * 평균보다 몇 초 빨랐나(+) 느렸나(-). 화면의 시간 표시(초 아래를 버림)끼리의 차이라 보이는 숫자와 맞는다
 * @param {number} ms 이번 판 @param {number} average
 */
export const secondsFaster = (ms, average) => Math.floor(average / 1000) - Math.floor(ms / 1000);

/**
 * 한 판을 끝냈을 때 기록을 더한다(원본은 그대로)
 * @param {Records} records
 * @param {string} difficulty
 * @param {number} ms
 * @param {number} [hints] 이 판에서 본 힌트 수(0이면 힌트 없이)
 * @param {number} [mistakes] 이 판에서 정답과 다른 숫자를 넣은 횟수(힌트도 실수도 없으면 완벽한 판)
 * @returns {{
 *   records: Records,
 *   isBest: boolean,
 *   previous: number | null,
 *   clean: boolean,
 *   perfect: boolean,
 *   isCleanBest: boolean,
 *   cleanPrevious: number | null,
 *   streak: number,
 *   averageBefore: number | null,
 * }}
 *   averageBefore: 이 판을 더하기 전의 그 난이도 평균(ms). 시간을 아는 완료가 AVERAGE_MIN판 미만이면 null
 *   isBest·previous: 최고 기록인가와 그 전 기록 · clean: 힌트 없이 끝냈는가 · perfect: 힌트도 실수도 없이 끝냈는가
 *   isCleanBest·cleanPrevious: 힌트 없이 최고 기록인가와 그 전 기록 · streak: 이 판까지 연속 완료
 */
export const recordWin = (records, difficulty, ms, hints = 0, mistakes = 0) => {
  const prev = records.levels[difficulty] ?? emptyEntry();
  const clean = hints === 0;
  const perfect = clean && mistakes === 0;
  const isBest = prev.best === null || ms < prev.best;
  const isCleanBest = clean && (prev.cleanBest === null || ms < prev.cleanBest);
  const current = records.streak.current + 1;
  return {
    records: {
      ...records,
      levels: {
        ...records.levels,
        [difficulty]: {
          best: isBest ? ms : prev.best,
          cleanBest: isCleanBest ? ms : prev.cleanBest,
          wins: prev.wins + 1,
          cleanWins: prev.cleanWins + (clean ? 1 : 0),
          perfectWins: prev.perfectWins + (perfect ? 1 : 0),
          totalMs: prev.totalMs + ms,
          timed: prev.timed + 1,
        },
      },
      streak: { current, best: Math.max(records.streak.best, current) },
    },
    isBest,
    previous: prev.best,
    clean,
    perfect,
    isCleanBest,
    cleanPrevious: prev.cleanBest,
    streak: current,
    averageBefore: prev.timed >= AVERAGE_MIN ? averageTime(prev) : null,
  };
};

/**
 * 손댄 판을 끝내지 않고 다른 판을 시작했다: 연속 완료가 끊긴다(원본은 그대로)
 * @param {Records} records
 * @returns {Records}
 */
export const breakStreak = records =>
  records.streak.current ? { ...records, streak: { ...records.streak, current: 0 } } : records;

/**
 * 모든 난이도를 합친 완료 횟수
 * @param {Records} records
 */
export const totalWins = records => Object.values(records.levels).reduce((n, r) => n + r.wins, 0);
