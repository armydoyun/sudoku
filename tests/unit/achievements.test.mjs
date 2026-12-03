// 업적: 기록과 해법 연습 진행만으로 계산한다(따로 저장하지 않는다)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACHIEVEMENTS,
  achievementProgress,
  newAchievements,
  unlockedAchievements,
} from "../../js/core/achievements.js";
import { normalizeRecords, recordDaily, recordWin } from "../../js/core/records.js";
import { LEVELS } from "../../js/core/difficulty.js";

const ctx = (records, practiceDone = 0) => ({ records, practiceDone, practiceTotal: 44 });

test("업적: 빈 기록이면 하나도 없고, id는 겹치지 않는다", () => {
  const empty = ctx(normalizeRecords(null, LEVELS));
  assert.equal(unlockedAchievements(empty).size, 0);
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
  for (const a of achievementProgress(empty)) {
    assert.equal(a.done, false, a.id);
    assert.equal(a.value, 0, a.id);
    assert.ok(a.goal >= 1, a.id);
  }
});

test("업적: 첫 완성·혼자 힘으로·완벽한 판·빠른 손은 첫 판에서 얻을 수 있다", () => {
  const before = ctx(normalizeRecords(null, LEVELS));
  const won = recordWin(before.records, "medium", 5 * 60_000, 0, 0).records;
  assert.deepEqual(newAchievements(before, ctx(won)), ["첫 완성", "혼자 힘으로", "완벽한 판", "빠른 손"]);
  // 입문을 빨리 푼 것은 빠른 손이 아니다, 실수가 있으면 완벽한 판이 아니다
  const easy = recordWin(before.records, "intro", 60_000, 0, 1).records;
  assert.deepEqual(newAchievements(before, ctx(easy)), ["첫 완성", "혼자 힘으로"]);
  assert.deepEqual(newAchievements(ctx(won), ctx(won)), [], "이미 얻은 업적은 다시 알리지 않는다");
});

test("업적: 모든 난이도 · 마스터 · 전문가의 눈 · 연속 · 오늘의 퍼즐 · 해법 연습", () => {
  let records = normalizeRecords(null, LEVELS);
  for (const level of LEVELS) records = recordWin(records, level, 20 * 60_000, level === "expert" ? 0 : 1).records;
  for (let i = 0; i < 7; i++) records = recordDaily(records, `2026-12-0${i + 1}`, 60_000).records;
  const got = unlockedAchievements(ctx(records, 44));
  for (const id of ["all-levels", "master", "expert-clean", "daily-7", "practice-all"]) assert.ok(got.has(id), id);
  for (const id of ["streak-10", "daily-30", "wins-10", "fast"]) assert.ok(!got.has(id), id);
  const progress = Object.fromEntries(achievementProgress(ctx(records, 3)).map(a => [a.id, a]));
  assert.deepEqual([progress["practice-all"].value, progress["practice-all"].goal], [3, 44]);
  assert.deepEqual([progress["streak-10"].value, progress["streak-10"].goal], [LEVELS.length, 10]);
});
