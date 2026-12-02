// 기록: 난이도별 최고 시간·힌트 없이 최고 시간·평균·완료 횟수, 그리고 연속 완료. 순수 JS(저장은 js/app/storage.js).
//
// 연속 완료: 판을 끝낼 때마다 1씩 늘고, 손댄 판을 끝내지 않고 다른 판을 시작하면 0으로 돌아간다(난이도와 상관없이 하나).

/**
 * @typedef {{
 *   best: number | null,
 *   cleanBest: number | null,
 *   wins: number,
 *   cleanWins: number,
 *   totalMs: number,
 *   timed: number,
 * }} RecordEntry
 *   best: 최고 시간 · cleanBest: 힌트 없이 끝낸 판의 최고 시간
 *   wins: 완료 횟수 · cleanWins: 그중 힌트 없이 끝낸 횟수
 *   totalMs·timed: 평균용 시간 합계와 그 판 수(예전 저장본의 완료는 시간을 몰라 평균에 넣지 않는다)
 */
/** @typedef {{ current: number, best: number }} Streak */
/** @typedef {{ levels: { [difficulty: string]: RecordEntry }, streak: Streak }} Records */

/** @param {unknown} n */
const time = n => (Number.isFinite(n) && /** @type {number} */ (n) > 0 ? /** @type {number} */ (n) : null);
/** @param {unknown} n */
const count = n => (Number.isInteger(n) && /** @type {number} */ (n) > 0 ? /** @type {number} */ (n) : 0);

/** @returns {RecordEntry} */
const emptyEntry = () => ({ best: null, cleanBest: null, wins: 0, cleanWins: 0, totalMs: 0, timed: 0 });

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
    out[d] = {
      best: wins ? time(r.best) : null,
      cleanBest: wins ? time(r.cleanBest) : null,
      wins,
      cleanWins: Math.min(count(r.cleanWins), wins),
      totalMs: timed ? (time(r.totalMs) ?? 0) : 0,
      timed: timed && time(r.totalMs) ? timed : 0,
    };
  }
  const s = src.streak && typeof src.streak === "object" ? src.streak : {};
  const current = count(s.current);
  return { levels: out, streak: { current, best: Math.max(count(s.best), current) } };
};

/**
 * 평균 시간(ms). 시간을 아는 완료가 없으면 null
 * @param {RecordEntry | undefined} entry
 */
export const averageTime = entry => (entry && entry.timed ? entry.totalMs / entry.timed : null);

/**
 * 한 판을 끝냈을 때 기록을 더한다(원본은 그대로)
 * @param {Records} records
 * @param {string} difficulty
 * @param {number} ms
 * @param {number} [hints] 이 판에서 본 힌트 수(0이면 힌트 없이)
 * @returns {{
 *   records: Records,
 *   isBest: boolean,
 *   previous: number | null,
 *   clean: boolean,
 *   isCleanBest: boolean,
 *   cleanPrevious: number | null,
 *   streak: number,
 * }}
 *   isBest·previous: 최고 기록인가와 그 전 기록 · clean: 힌트 없이 끝냈는가
 *   isCleanBest·cleanPrevious: 힌트 없이 최고 기록인가와 그 전 기록 · streak: 이 판까지 연속 완료
 */
export const recordWin = (records, difficulty, ms, hints = 0) => {
  const prev = records.levels[difficulty] ?? emptyEntry();
  const clean = hints === 0;
  const isBest = prev.best === null || ms < prev.best;
  const isCleanBest = clean && (prev.cleanBest === null || ms < prev.cleanBest);
  const current = records.streak.current + 1;
  return {
    records: {
      levels: {
        ...records.levels,
        [difficulty]: {
          best: isBest ? ms : prev.best,
          cleanBest: isCleanBest ? ms : prev.cleanBest,
          wins: prev.wins + 1,
          cleanWins: prev.cleanWins + (clean ? 1 : 0),
          totalMs: prev.totalMs + ms,
          timed: prev.timed + 1,
        },
      },
      streak: { current, best: Math.max(records.streak.best, current) },
    },
    isBest,
    previous: prev.best,
    clean,
    isCleanBest,
    cleanPrevious: prev.cleanBest,
    streak: current,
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
