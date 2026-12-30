// 오늘의 퍼즐: 날짜만으로 판이 정해지고, 기록은 날짜마다 가장 빠른 시간과 연속 일수를 남긴다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAILY_LEVELS,
  dailyLabel,
  dailyLevel,
  dailyPuzzle,
  dailySeed,
  isDailyKey,
  monthDays,
  shiftDay,
  shiftMonth,
  weekdayOf,
} from "../../js/core/daily.js";
import { DAILY_KEEP, dailyStreakOn, normalizeRecords, recordDaily } from "../../js/core/records.js";
import { MAX_SEED, createGame, restoreGame, serializeGame } from "../../js/core/game.js";

const DIFFS = ["easy", "medium", "hard", "expert"];

test("날짜 글자: 달력에 있는 날만", () => {
  for (const k of ["2026-12-03", "2024-02-29", "2000-01-01"]) assert.equal(isDailyKey(k), true, k);
  for (const k of ["2026-02-30", "2023-02-29", "2026-13-01", "2026-1-3", "", null, 20261203])
    assert.equal(isDailyKey(k), false, String(k));
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDay("2024-03-01", -1), "2024-02-29");
  assert.equal(dailyLabel("2026-12-03"), "12월 3일");
});

test("같은 날짜면 같은 판, 날짜가 다르면 다른 번호. 난이도는 요일로 돈다", () => {
  assert.deepEqual(dailyPuzzle("2026-12-03"), dailyPuzzle("2026-12-03"));
  const seeds = new Set();
  for (let i = 0; i < 400; i++) {
    const s = dailySeed(shiftDay("2026-01-01", i));
    assert.ok(Number.isInteger(s) && s >= 1 && s <= MAX_SEED);
    seeds.add(s);
  }
  assert.equal(seeds.size, 400, "날짜마다 다른 번호");
  // 2026-12-06은 일요일, 12-12는 토요일
  assert.equal(dailyLevel("2026-12-06"), "intro");

  const week = Array.from({ length: 7 }, (_, i) => dailyLevel(shiftDay("2026-12-06", i)));
  assert.deepEqual(week.slice(0, 6), DAILY_LEVELS.slice(0, 6));
  assert.deepEqual([week[6], dailyLevel("2026-12-19")].sort(), ["expert", "expert-plus"]);
});

test("오늘의 퍼즐 판은 저장·복원해도 날짜를 지닌다", () => {
  const g = createGame(dailySeed("2026-12-03"), "easy", { daily: "2026-12-03" });
  assert.equal(g.daily, "2026-12-03");
  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS);
  assert.equal(back?.daily, "2026-12-03");
  assert.equal(createGame(1, "easy", { daily: "2026-02-30" }).daily, null, "없는 날짜는 버린다");
  assert.equal(restoreGame({ ...serializeGame(g), daily: undefined }, DIFFS)?.daily, null, "예전 저장본");
});

test("기록: 날짜마다 가장 빠른 시간, 어제도 풀었으면 연속 일수가 이어지고 하루 건너뛰면 1부터", () => {
  let r = normalizeRecords(null, DIFFS);
  let d = recordDaily(r, "2026-12-01", 300_000);
  assert.equal(d.first, true);
  assert.equal(d.streak, 1);
  d = recordDaily(d.records, "2026-12-02", 250_000);
  assert.equal(d.streak, 2);
  // 같은 날 다시: 더 빠르면 기록만 바뀌고 연속은 그대로
  d = recordDaily(d.records, "2026-12-02", 200_000);
  assert.deepEqual([d.first, d.isBest, d.previous, d.streak], [false, true, 250_000, 2]);
  d = recordDaily(d.records, "2026-12-02", 400_000);
  assert.equal(d.isBest, false);
  assert.equal(d.records.daily.done["2026-12-02"], 200_000);
  // 지난 날짜를 나중에 풀어도 연속은 흔들리지 않는다
  d = recordDaily(d.records, "2026-11-20", 100_000);
  assert.equal(d.streak, 2);
  // 하루 건너뛰면 1부터, 최고 연속은 남는다
  d = recordDaily(d.records, "2026-12-04", 100_000);
  assert.deepEqual([d.records.daily.current, d.records.daily.best], [1, 2]);
  r = d.records;
  assert.equal(dailyStreakOn(r, "2026-12-04"), 1, "오늘 풀었다");
  assert.equal(dailyStreakOn(r, "2026-12-05"), 1, "어제까지 이어 왔다 — 오늘 풀면 이어진다");
  assert.equal(dailyStreakOn(r, "2026-12-06"), 0, "하루를 건너뛰었다");
  // 저장·복원, 잘못된 값 정리, 오래된 기록은 최근 DAILY_KEEP일만
  assert.deepEqual(normalizeRecords(JSON.parse(JSON.stringify(r)), DIFFS), r);
  const junk = normalizeRecords(
    { daily: { done: { "2026-02-30": 5, "2026-12-01": -1, x: 3 }, current: 9, last: "x" } },
    DIFFS
  );
  assert.deepEqual(junk.daily, { done: {}, current: 0, best: 0, last: null, months: [] });
  let many = normalizeRecords(null, DIFFS);
  for (let i = 0; i < DAILY_KEEP + 5; i++) many = recordDaily(many, shiftDay("2025-01-01", i), 1000).records;
  assert.equal(Object.keys(many.daily.done).length, DAILY_KEEP);
  assert.equal(many.daily.current, DAILY_KEEP + 5);
});

test("공유 링크: 판 ↔ 해시, 모양이 틀리면 버린다", async () => {
  const { linkHash, parseLink } = await import("../../js/app/links.js");
  assert.equal(linkHash({ seed: 12345, difficulty: "medium" }), "#puzzle=medium-12345");
  assert.equal(linkHash({ seed: 1, difficulty: "easy", daily: "2026-12-03" }), "#daily=2026-12-03");
  assert.deepEqual(parseLink("#puzzle=medium-12345"), { kind: "puzzle", seed: 12345, difficulty: "medium" });
  assert.deepEqual(parseLink("#puzzle=expert-plus-7"), { kind: "puzzle", seed: 7, difficulty: "expert-plus" });
  assert.deepEqual(parseLink("#daily=2026-12-03"), { kind: "daily", key: "2026-12-03" });
  assert.deepEqual(parseLink("#x=1&puzzle=expert-7"), { kind: "puzzle", seed: 7, difficulty: "expert" });
  for (const bad of [
    "",
    "#puzzle=nightmare-1",
    "#puzzle=easy-0",
    `#puzzle=easy-${MAX_SEED + 1}`,
    "#puzzle=easy-1x",
    "#daily=2026-02-30",
    "#replay=1",
  ])
    assert.equal(parseLink(bad), null, bad);
  // 왕복
  for (const g of [
    { seed: MAX_SEED, difficulty: "hard" },
    { seed: 9, difficulty: "easy", daily: "2024-02-29" },
  ]) {
    const back = parseLink(linkHash(g));
    assert.ok(back);
  }
});

test("달력: 요일 · 그달의 날짜 · 달 옮기기", () => {
  assert.equal(weekdayOf("2026-12-06"), 0, "일요일");
  assert.equal(weekdayOf("2026-12-12"), 6, "토요일");
  assert.equal(weekdayOf("1969-12-31"), 3, "1970년 전도 수요일");
  assert.equal(monthDays("2026-12").length, 31);
  assert.equal(monthDays("2024-02").length, 29);
  assert.equal(monthDays("2026-02").at(-1), "2026-02-28");
  assert.equal(monthDays("2026-12")[0], "2026-12-01");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", -12), "2025-12");
});
