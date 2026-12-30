// 성장 피드백(GROWTH-01): 이 판 전의 평균과 비교 한 줄, 최근 흐름, 다음 업적
import { test } from "node:test";
import assert from "node:assert/strict";
import { nextAchievement, ACHIEVEMENTS } from "../../js/core/achievements.js";
import { TREND_SIZE, recentTimes } from "../../js/core/ledger.js";
import { AVERAGE_MIN, normalizeRecords, recordWin, secondsFaster } from "../../js/core/records.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { averageLine } from "../../js/ui/play-result.js";
import { trendBaseline } from "../../js/ui/result-trend.js";

const fresh = () => normalizeRecords(null, LEVELS);

test("평균: 이 판을 더하기 전의 같은 난이도 평균이고, 시간을 아는 완료가 3판 미만이면 없다", () => {
  assert.equal(AVERAGE_MIN, 3);
  let records = fresh();
  const seen = [];
  for (const ms of [100_000, 200_000, 300_000, 400_000]) {
    const out = recordWin(records, "medium", ms);
    seen.push(out.averageBefore);
    records = out.records;
  }
  // 0·1·2판 뒤에는 없고, 3판 뒤(네 번째 판)에 앞 세 판의 평균
  assert.deepEqual(seen, [null, null, null, 200_000]);
  assert.equal(recordWin(records, "easy", 100_000).averageBefore, null, "다른 난이도의 판은 세지 않는다");
});

test("평균: 시간을 모르는 예전 기록(완료 수만 있음)은 3판에 넣지 않는다", () => {
  const old = normalizeRecords({ medium: { best: 100_000, wins: 30 } }, LEVELS);
  assert.equal(recordWin(old, "medium", 100_000).averageBefore, null);
  const mixed = normalizeRecords(
    { levels: { medium: { best: 100_000, wins: 30, totalMs: 600_000, timed: 3 } } },
    LEVELS
  );
  assert.equal(recordWin(mixed, "medium", 100_000).averageBefore, 200_000);
});

test("평균 비교 글: 화면에 보이는 초끼리 견준다", () => {
  assert.equal(secondsFaster(600_999, 600_000), 0, "초 아래는 버린다");
  assert.equal(averageLine(538_000, 600_000), "평균보다 01:02 빠름");
  assert.equal(averageLine(640_000, 600_000), "평균보다 00:40 느림");
  assert.equal(averageLine(600_400, 600_900), "평균과 같음");
  assert.equal(averageLine(600_000, null), "");
});

/** @param {Partial<import("../../js/core/ledger.js").AttemptSummary> & { elapsed: number }} o */
const attempt = (o, k = 0) => /** @type {any} */ ({ attemptId: `a${k}`, difficulty: "medium", custom: false, ...o });

test("최근 흐름: 같은 난이도의 시간을 아는 최근 10판(직접 입력 제외), 3판 미만이면 없다", () => {
  const items = [
    attempt({ elapsed: 1000 }, 0),
    attempt({ elapsed: 2000, difficulty: "easy" }, 1),
    attempt({ elapsed: 3000, custom: true }, 2),
    attempt({ elapsed: 0 }, 3),
    attempt({ elapsed: 4000 }, 4),
  ];
  assert.deepEqual(recentTimes({ items }, "medium"), [], "2판이면 흐름이 아니다");
  items.push(attempt({ elapsed: 5000 }, 5));
  assert.deepEqual(
    recentTimes({ items }, "medium").map(i => i.elapsed),
    [1000, 4000, 5000]
  );
  const many = Array.from({ length: 14 }, (_, k) => attempt({ elapsed: (k + 1) * 1000 }, k));
  const recent = recentTimes({ items: many }, "medium");
  assert.equal(recent.length, TREND_SIZE);
  assert.deepEqual([recent[0].elapsed, recent.at(-1)?.elapsed], [5000, 14_000], "오래된 것부터, 가장 새것이 끝");
});

test("평균선: 결과 패널과 같은 이전 평균이 먼저, 없으면 보이는 판의 평균이라고 이름을 달리 적는다", () => {
  const items = [{ elapsed: 100_000 }, { elapsed: 200_000 }, { elapsed: 600_000 }];
  assert.deepEqual(trendBaseline(items, 400_000), { ms: 400_000, label: "이전 평균" });
  assert.deepEqual(trendBaseline(items, null), { ms: 300_000, label: "최근 3판 평균" });
});

test("다음 업적: 못 얻은 것 중 달성 비율이 가장 높은 하나, 모두 0이면 정의 순서의 첫 항목", () => {
  const context = (records, practiceDone = 0) => ({ records, practiceDone, practiceTotal: 50 });
  assert.equal(nextAchievement(context(fresh()))?.id, ACHIEVEMENTS[0].id);
  // 첫 판(힌트 1): 열 판 1/10 · 모든 난이도 1/9 · 연속 1/10 → 비율이 가장 높은 것은 1/9
  let records = recordWin(fresh(), "medium", 20 * 60_000, 1, 0).records;
  const next = nextAchievement(context(records));
  assert.deepEqual([next?.id, next?.value, next?.goal], ["all-levels", 1, LEVELS.length]);
  // 연습 45/50은 90%라 그보다 앞선다
  assert.equal(nextAchievement(context(records, 45))?.id, "practice-all");
  // 같은 비율이면 정의 순서: 열 판(8/10)이 연속 완료(8/10)보다 앞
  records = fresh();
  for (let k = 0; k < 8; k++) records = recordWin(records, "medium", 20 * 60_000, 1, 0).records;
  assert.equal(nextAchievement(context(records))?.id, "wins-10");
});

test("다음 업적: 모두 얻었으면 없다", () => {
  const full = { best: 1000, cleanBest: 1000, wins: 100, cleanWins: 100, perfectWins: 100, totalMs: 1000, timed: 1 };
  const records = normalizeRecords(
    {
      levels: Object.fromEntries(LEVELS.map(l => [l, full])),
      streak: { current: 30, best: 30 },
      daily: { done: {}, current: 30, best: 30, last: "2026-01-01" },
    },
    LEVELS
  );
  assert.equal(nextAchievement({ records, practiceDone: 50, practiceTotal: 50 }), null);
});
