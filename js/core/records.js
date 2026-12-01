// 난이도별 기록: 최고 시간과 완료 횟수. 순수 JS(저장은 js/app/storage.js).

/** @typedef {{ best: number | null, wins: number }} RecordEntry */
/** @typedef {{ [difficulty: string]: RecordEntry }} Records */

/**
 * 저장된 값을 난이도 목록에 맞춰 정리한다(모르는 값은 버린다)
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Records}
 */
export const normalizeRecords = (raw, difficulties) => {
  const src = raw && typeof raw === "object" ? /** @type {Record<string, any>} */ (raw) : {};
  /** @type {Records} */
  const out = {};
  for (const d of difficulties) {
    const r = src[d] ?? {};
    out[d] = {
      best: Number.isFinite(r.best) && r.best > 0 ? r.best : null,
      wins: Number.isInteger(r.wins) && r.wins > 0 ? r.wins : 0,
    };
  }
  return out;
};

/**
 * 한 판을 끝냈을 때 기록을 더한다(원본은 그대로)
 * @param {Records} records
 * @param {string} difficulty
 * @param {number} ms
 * @returns {{ records: Records, isBest: boolean, previous: number | null }}
 */
export const recordWin = (records, difficulty, ms) => {
  const prev = records[difficulty] ?? { best: null, wins: 0 };
  const isBest = prev.best === null || ms < prev.best;
  return {
    records: { ...records, [difficulty]: { best: isBest ? ms : prev.best, wins: prev.wins + 1 } },
    isBest,
    previous: prev.best,
  };
};
