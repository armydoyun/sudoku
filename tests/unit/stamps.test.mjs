// 오늘의 퍼즐 월 도장(GROWTH-03): 달 계산, done에서 채우기, 정규화, 기록 판정, 백업 왕복
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, readBackup } from "../../js/core/backup.js";
import { monthBadgeLabel, monthDays, shiftDay } from "../../js/core/daily.js";
import { createGame, place } from "../../js/core/game.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { scoreWin } from "../../js/core/ledger.js";
import {
  DAILY_KEEP,
  MONTH_GOAL,
  dailyDayCount,
  earnedMonthCount,
  monthStamps,
  normalizeRecords,
  recordDaily,
} from "../../js/core/records.js";
import { achievementLine } from "../../js/ui/play-result.js";

const empty = () => normalizeRecords(null, LEVELS);
/** 그 달 앞에서부터 n일 */
const first = (month, n) => monthDays(month).slice(0, n);
/** 그 날짜들을 차례로 푼 기록 */
const solve = (records, keys) => keys.reduce((r, key) => recordDaily(r, key, 1000).records, records);
/** 저장된 모양(months 없음 — 배지를 모르는 버전이 쓴 것) */
const oldShape = keys => ({ daily: { done: Object.fromEntries(keys.map(k => [k, 1000])) } });

test("목표는 20일(2월도 같다): 19일째까지는 없고 20일째에 한 번, 21일째와 같은 날 다시 풀기는 다시 알리지 않는다", () => {
  assert.equal(MONTH_GOAL, 20);
  for (const month of ["2026-12", "2027-02"]) {
    const days = first(month, 21);
    let r = solve(empty(), days.slice(0, 19));
    assert.deepEqual(monthStamps(r, month), { days: 19, earned: false });
    const again = recordDaily(r, days[18], 500);
    assert.equal(again.month, null);
    assert.equal(monthStamps(again.records, month).days, 19, "같은 날은 한 번만 센다");

    const twentieth = recordDaily(again.records, days[19], 1000);
    assert.equal(twentieth.month, month);
    r = twentieth.records;
    assert.deepEqual(monthStamps(r, month), { days: 20, earned: true });
    assert.equal(recordDaily(r, days[19], 1).month, null, "20번째 날을 다시 풀어도 배지는 한 번");
    assert.equal(recordDaily(r, days[20], 1000).month, null);
    assert.deepEqual(r.daily.months, [month]);
  }
});

test("달 경계: 앞뒤 달의 날은 섞이지 않고, 지난 날짜를 몰아 풀어도 그 판의 달로 센다", () => {
  let r = solve(empty(), [...first("2026-12", 19), "2026-11-30", "2027-01-01"]);
  assert.deepEqual(monthStamps(r, "2026-12"), { days: 19, earned: false });
  assert.deepEqual(monthStamps(r, "2026-11"), { days: 1, earned: false });
  // 12개월 전 달을 나중에 몰아 푼다
  r = solve(r, first("2025-12", 19));
  const last = recordDaily(r, "2025-12-31", 1000);
  assert.equal(last.month, "2025-12");
  assert.deepEqual(last.records.daily.months, ["2025-12"]);
  // 달 순서대로 남는다
  assert.deepEqual(recordDaily(last.records, "2026-12-31", 1000).records.daily.months, ["2025-12", "2026-12"]);
});

test("기존 done에서 채운다: 배지를 모르던 기록도, 예전 버전이 months를 빼고 저장한 기록도", () => {
  const r = normalizeRecords(oldShape([...first("2026-10", 20), ...first("2026-11", 19)]), LEVELS);
  assert.deepEqual(r.daily.months, ["2026-10"]);
  // 채워진 달은 그 뒤 판에서 새 배지로 알리지 않는다
  assert.equal(recordDaily(r, "2026-10-21", 1000).month, null);
  // 채워지지 않은 달은 20일째에 알린다
  assert.equal(recordDaily(r, "2026-11-20", 1000).month, "2026-11");
});

test("정리: 모양이 틀린 달은 버리고, done이 없어도 얻은 달은 남는다", () => {
  const r = normalizeRecords(
    { daily: { done: {}, months: ["2026-13", "2026-1", "x", 202601, null, "2026-05", "2026-03", "2026-05"] } },
    LEVELS
  );
  assert.deepEqual(r.daily.months, ["2026-03", "2026-05"]);
  assert.deepEqual(monthStamps(r, "2026-03"), { days: 0, earned: true });
  assert.equal(earnedMonthCount(r), 2);
  assert.deepEqual(normalizeRecords({ daily: { months: "2026-03" } }, LEVELS).daily.months, []);
  // 기록 지우기는 배지도 지운다
  assert.deepEqual(empty().daily.months, []);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

test("오래된 날짜가 done에서 빠져도 배지는 남는다 · 누적 일수는 done의 날 수", () => {
  let r = solve(empty(), first("2025-01", 20));
  assert.equal(dailyDayCount(r), 20);
  for (let i = 0; i < DAILY_KEEP; i++) r = recordDaily(r, shiftDay("2025-06-01", i), 1000).records;
  assert.equal(dailyDayCount(r), DAILY_KEEP);
  assert.equal(monthStamps(r, "2025-01").days, 0);
  assert.equal(monthStamps(r, "2025-01").earned, true);
  assert.equal(normalizeRecords(JSON.parse(JSON.stringify(r)), LEVELS).daily.months[0], "2025-01");
});

test("완료 장부: 20일째 판의 일일 결과에 새 달이 실리고, 같은 시도를 다시 세거나 미래 날짜면 없다", () => {
  const g = createGame(7, "easy", { daily: "2026-12-20" });
  g.attemptId = "stamp-1";
  const i = g.board.findIndex(d => d === 0);
  place(g, i, g.solution[i]);
  g.elapsed = 60_000;
  const now = { records: solve(empty(), first("2026-12", 19)), course: { done: [] }, done: [] };

  const score = scoreWin(g, null, now, { today: "2026-12-25" });
  assert.equal(score.daily?.month, "2026-12");
  assert.deepEqual(score.records.daily.months, ["2026-12"]);
  assert.equal(scoreWin(g, null, { ...now, done: ["stamp-1"] }, { today: "2026-12-25" }).daily, null);
  const future = scoreWin(g, null, now, { today: "2026-12-19" });
  assert.equal(future.daily, null);
  assert.deepEqual(future.records.daily.months, []);
});

test("백업 왕복: 얻은 달이 파일에 담겨 그대로 돌아온다", () => {
  const records = normalizeRecords({ daily: { months: ["2025-11"], done: { "2026-12-01": 1000 } } }, LEVELS);
  const checked = readBackup(
    JSON.stringify(makeBackup({ "sudoku.records": records }, "2026-12-25T00:00:00.000Z")),
    LEVELS
  );
  assert.equal(checked.ok, true);
  assert.deepEqual(normalizeRecords(checked.ok && checked.data["sudoku.records"], LEVELS), records);
});

test("결과 줄: 월 배지는 새 업적 자리 한 줄에 함께 쓴다", () => {
  const badge = monthBadgeLabel("2026-12");
  assert.equal(badge, "12월 완주");
  assert.equal(monthBadgeLabel("2027-02"), "2월 완주");
  assert.equal(achievementLine([], badge), "새 배지: 12월 완주");
  assert.equal(achievementLine(["일주일"], badge), "12월 완주 · 새 업적: 일주일");
  assert.equal(achievementLine(["일주일", "열 판"], badge), "12월 완주 · 새 업적 2개");
  // 배지가 없으면 지금까지와 같다
  assert.equal(achievementLine([]), "");
  assert.equal(achievementLine(["a", "b"]), "새 업적: a · b");
  assert.equal(achievementLine(["a", "b", "c"]), "새 업적 3개 · a 외 2개");
});
