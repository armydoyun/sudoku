// 기록 장부(S08, 설계 §6-1·§6-3·8-08): 완료 이력·즐겨찾기·이벤트 정책. 저장 형식은 순수 함수로 확인한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, hasMoves, place, restartGame, serializeGame } from "../../js/core/game.js";
import {
  FAVORITES_KEEP,
  HISTORY_KEEP,
  abandonRecords,
  addFavorite,
  addHistory,
  completionSource,
  favoritesValue,
  gameFromOriginal,
  historyValue,
  isFavorite,
  logsHistory,
  nextLabelOf,
  normalizeFavorites,
  normalizeHistory,
  originalOf,
  removeFavorite,
  removeHistory,
  scoreWin,
  summarizeAttempt,
} from "../../js/core/ledger.js";
import { DAILY_KEEP, normalizeRecords, recordWin } from "../../js/core/records.js";
import { LEVELS } from "../../js/core/difficulty.js";

const TODAY = "2026-12-07";
const empty = () => normalizeRecords(null, LEVELS);
const key = g =>
  g.daily ? `#daily=${g.daily}` : g.custom ? `#grid=${g.puzzle.join("")}` : `#puzzle=${g.difficulty}-${g.seed}`;

/** 한 번 칸을 채운(값을 손댄) 판 */
const moved = (seed = 7, daily = null) => {
  const g = createGame(seed, "easy", { daily });
  g.attemptId = `a-${seed}-${daily ?? "n"}`;
  const i = g.board.findIndex(d => d === 0);
  place(g, i, g.solution[i]);
  return g;
};

test("완료 요약에는 정답 배열·작업 이력·최종 보드가 없다", () => {
  const g = moved();
  g.elapsed = 61_234.6;
  const entry = summarizeAttempt(g, key(g), 1_700_000_000_000);
  assert.equal(entry.puzzle, g.puzzle.join(""));
  assert.equal(entry.elapsed, 61_235);
  for (const banned of ["solution", "board", "history", "notes", "future", "colors"]) assert.ok(!(banned in entry));
  assert.equal(JSON.stringify(entry).includes(g.solution.join("")), false);
});

test("이력: 같은 시도 ID는 한 번만 · 500개를 넘으면 오래된 것부터 잘라 내고 · 지워도 집계는 그대로", () => {
  let history = { items: [] };
  const g = moved();
  const entry = summarizeAttempt(g, key(g), 1);
  history = addHistory(history, entry);
  assert.equal(addHistory(history, { ...entry, elapsed: 1 }), history, "같은 시도는 다시 더하지 않는다");
  for (let n = 0; n < HISTORY_KEEP + 20; n++) history = addHistory(history, { ...entry, attemptId: `x${n}` });
  assert.equal(history.items.length, HISTORY_KEEP);
  assert.equal(history.items.at(-1).attemptId, `x${HISTORY_KEEP + 19}`);
  assert.equal(history.items[0].attemptId, "x20", "가장 오래된 것부터 정리");
  assert.equal(removeHistory(history, "x20").items.length, HISTORY_KEEP - 1);
  assert.equal(historyValue({ items: [] }), null);
  assert.deepEqual(normalizeHistory(historyValue(history)).items, history.items);
});

test("이력을 읽을 때: 모양이 틀린 건은 버리고 나머지는 그대로 · 중복 ID는 하나", () => {
  const g = moved();
  const ok = summarizeAttempt(g, key(g), 5);
  const raw = {
    v: 1,
    items: [
      ok,
      { ...ok, attemptId: "bad id!" },
      { ...ok, puzzle: "123" },
      { ...ok, difficulty: "nope" },
      { ...ok },
      null,
      "text",
    ],
  };
  assert.deepEqual(normalizeHistory(raw).items, [ok]);
  assert.deepEqual(normalizeHistory(null).items, []);
  assert.deepEqual(normalizeHistory({ items: "x" }).items, []);
  assert.deepEqual(normalizeHistory({ v: 99, items: [ok] }).items, [ok], "미래 버전도 읽을 수 있는 건 읽는다");
});

test("이력 용량 실측: 500건이 약 한도 안(원본·해법 횟수 포함)", () => {
  const g = moved(11);
  g.rating = {
    tier: 3,
    score: 4200,
    hardest: "x-wing",
    hardCount: 3,
    counts: { "naked-single": 40, "x-wing": 3, pointing: 4 },
  };
  const entry = summarizeAttempt(g, key(g), 1_700_000_000_000);
  let history = { items: [] };
  for (let n = 0; n < HISTORY_KEEP; n++) history = addHistory(history, { ...entry, attemptId: `id-${n}` });
  const bytes = JSON.stringify(historyValue(history)).length;
  // localStorage 한 도메인 5MB(글자 수 기준 약 5M)의 5% 안쪽이어야 한다. 실측값은 인수인계에 적는다
  assert.ok(bytes < 250_000, `500건 ${bytes}바이트`);
});

test("즐겨찾기: 같은 원본은 하나 · 같은 번호의 다른 원본은 따로 · 이력 정리와 독립 · 가득 차면 더 넣지 않는다", () => {
  const a = createGame(7, "easy");
  const oa = originalOf(a, key(a));
  let favorites = addFavorite({ items: [] }, oa, 10);
  assert.equal(favorites.items.length, 1);
  assert.equal(addFavorite(favorites, oa, 20), favorites, "같은 원본은 다시 더하지 않는다");
  // 같은 seed·난이도라도 생성기가 달라져 원본이 다르면 다른 퍼즐
  const other = { ...oa, puzzle: oa.puzzle.replace(/0/, "0").split("").reverse().join("") };
  assert.ok(!isFavorite(favorites, other.puzzle));
  favorites = addFavorite(favorites, other, 30);
  assert.equal(favorites.items.length, 2);
  assert.ok(isFavorite(favorites, oa.puzzle));
  favorites = removeFavorite(favorites, oa.puzzle);
  assert.deepEqual(
    favorites.items.map(f => f.puzzle),
    [other.puzzle]
  );
  // 이력을 모두 지워도 즐겨찾기는 그대로(저장 키가 따로다)
  assert.equal(normalizeFavorites(favoritesValue(favorites)).items.length, 1);
  let full = { items: [] };
  for (let n = 0; n < FAVORITES_KEEP; n++) full = addFavorite(full, { ...oa, puzzle: String(n).padStart(81, "0") }, n);
  assert.equal(full.items.length, FAVORITES_KEEP);
  assert.equal(addFavorite(full, oa, 1), null, "가득 찼으면 null(조용히 버리지 않는다)");
  assert.equal(
    addFavorite(full, { ...oa, puzzle: String(0).padStart(81, "0") }, 1),
    full,
    "이미 있는 건 가득 차도 그대로"
  );
});

test("원본에서 새 판: 생성기 없이 같은 격자·새 시도(진행 0) · 풀이가 하나가 아니면 null", () => {
  const g = moved(23);
  const original = originalOf(g, key(g));
  const again = gameFromOriginal(original);
  assert.ok(again);
  assert.deepEqual(again.puzzle, g.puzzle);
  assert.deepEqual(again.solution, g.solution);
  assert.deepEqual(again.board, g.puzzle);
  assert.equal(again.attemptId, undefined, "시도 ID는 앱이 새로 붙인다");
  assert.equal(hasMoves(again), false);
  assert.equal(again.difficulty, g.difficulty);
  assert.equal(gameFromOriginal({ ...original, puzzle: "0".repeat(81) }), null, "해가 여럿인 격자");
  assert.equal(gameFromOriginal({ ...original, puzzle: "x" }), null);
});

test("판 저장본의 보관함 메타(lastPlayedAt·pinned): 쓰고 읽고, 없는 예전 판은 그대로", async () => {
  const { restoreGame } = await import("../../js/core/game.js");
  const g = moved();
  const plain = restoreGame(serializeGame(g), LEVELS);
  assert.equal(plain.lastPlayedAt, undefined);
  assert.equal(plain.pinned, undefined);
  g.lastPlayedAt = 1_700_000_000_123;
  g.pinned = true;
  const raw = serializeGame(g);
  const back = restoreGame(raw, LEVELS);
  assert.equal(back.lastPlayedAt, 1_700_000_000_123);
  assert.equal(back.pinned, true);
  const bad = restoreGame({ ...raw, lastPlayedAt: "x", pinned: "yes" }, LEVELS);
  assert.equal(bad.lastPlayedAt, undefined);
  assert.equal(bad.pinned, undefined);
  restartGame(g);
  assert.equal(g.pinned, true, "처음부터 다시 풀어도 고정은 퍼즐의 것이라 남는다");
});

// ---- §6-3 이벤트 표 ----

/** @param {ReturnType<typeof empty>} records */
const afterWin = (records, g, stage = null, done = [], today = TODAY) => {
  const score = scoreWin(g, stage, { records, course: { done: [] }, done }, { today });
  return score;
};
const level = (records, d = "easy") => records.levels[d];

test("§6-3 일반 판 처음 완료: 완료 수 +1 · 연속 +1 · 일일 변화 없음 · 이력 1건", () => {
  const g = moved(7);
  g.elapsed = 90_000;
  const before = empty();
  const score = afterWin(before, g);
  assert.equal(level(score.records).wins, 1);
  assert.equal(score.records.streak.current, 1);
  assert.deepEqual(score.records.daily, before.daily);
  assert.equal(score.daily, null);
  assert.equal(logsHistory(g, score), true);
});

test("§6-3 일반 판 같은 퍼즐 재완료(새 시도): 완료 수 +1 · 연속 +1 · 이력 1건 더", () => {
  const first = moved(7);
  first.elapsed = 90_000;
  const s1 = afterWin(empty(), first);
  const again = moved(7);
  again.attemptId = "second";
  again.elapsed = 80_000;
  const s2 = afterWin(s1.records, again, null, ["a-7-n"]);
  assert.equal(level(s2.records).wins, 2);
  assert.equal(s2.records.streak.current, 2);
  assert.equal(level(s2.records).best, 80_000);
  assert.equal(logsHistory(again, s2), true);
});

test("§6-3 일일 첫 완료·재완료: 날짜 최초 완료와 연속 일수 · 재완료는 더 빠를 때만 갱신하고 일수 중복 없음", () => {
  const g = moved(5, "2026-12-07");
  g.elapsed = 100_000;
  const s1 = afterWin(empty(), g);
  assert.equal(s1.daily.first, true);
  assert.equal(s1.records.daily.current, 1);
  assert.equal(s1.records.daily.done["2026-12-07"], 100_000);
  const again = moved(5, "2026-12-07");
  again.attemptId = "daily-again";
  again.elapsed = 70_000;
  const s2 = afterWin(s1.records, again, null, [g.attemptId]);
  assert.equal(s2.daily.first, false);
  assert.equal(s2.daily.isBest, true);
  assert.equal(s2.records.daily.done["2026-12-07"], 70_000);
  assert.equal(s2.records.daily.current, 1, "일수는 중복으로 늘지 않는다");
  assert.equal(level(s2.records).wins, 2, "난이도 완료 수는 다시 푼 것도 센다");
  const slower = moved(5, "2026-12-07");
  slower.attemptId = "daily-slow";
  slower.elapsed = 200_000;
  const s3 = afterWin(s2.records, slower, null, []);
  assert.equal(s3.records.daily.done["2026-12-07"], 70_000);
  assert.equal(s3.daily.isBest, false);
  assert.equal(logsHistory(slower, s3), true, "더 느려도 완료 이력 1건은 남는다");
});

test("§6-3 같은 시도의 완료가 다시 와도(중복) 기록·이력·일일·업적 입력이 그대로", () => {
  const g = moved(5, "2026-12-07");
  g.elapsed = 100_000;
  const s1 = afterWin(empty(), g);
  const dup = afterWin(s1.records, g, 3, [g.attemptId]);
  assert.equal(dup.duplicate, true);
  assert.deepEqual(dup.records, s1.records);
  assert.deepEqual(dup.course, { done: [] });
  assert.equal(logsHistory(g, dup), false);
  // 최근 ID에서 밀려난 낡은 탭의 시도(expired)도 같다
  const expired = scoreWin(
    g,
    null,
    { records: s1.records, course: { done: [] }, done: [] },
    { expired: true, today: TODAY }
  );
  assert.deepEqual(expired.records, s1.records);
});

test("§6-3 직접 입력 완료: 일반 집계·연속 변화 없음, 이력에는 남는다 · 해법 연습은 이력에도 없다", () => {
  const g = moved(9);
  g.custom = true;
  g.elapsed = 60_000;
  const before = recordWin(empty(), "easy", 50_000).records;
  const score = afterWin(before, g);
  assert.deepEqual(score.records, before);
  assert.equal(logsHistory(g, score), true);
  const practice = moved(9);
  practice.practice = "naked-single";
  const ps = afterWin(before, practice);
  assert.deepEqual(ps.records, before);
  assert.equal(logsHistory(practice, ps), false);
});

test("§6-3 코스 단계를 끝내면 코스 진행에 적고, 미래 날짜의 일일은 일일 기록에 넣지 않는다", () => {
  const g = moved(31);
  g.elapsed = 1000;
  assert.deepEqual(afterWin(empty(), g, 2).course, { done: [2] });
  const future = moved(5, "2027-01-01");
  future.elapsed = 1000;
  const s = afterWin(empty(), future);
  assert.equal(s.daily, null);
  assert.deepEqual(s.records.daily, empty().daily);
});

test("§6-3 값·메모를 손댄 판의 명시 삭제·처음부터 재시작: 연속 0 · 완료 수와 일일 완료 날짜 유지", () => {
  let records = afterWin(empty(), moved(7), null).records;
  records = afterWin(records, { ...moved(8), elapsed: 1000, attemptId: "w2" }, null).records;
  const daily = moved(5, "2026-12-07");
  daily.elapsed = 1000;
  records = afterWin(records, daily).records;
  assert.equal(records.streak.current, 3);
  const g = moved(40);
  assert.equal(hasMoves(g), true);
  for (const kind of /** @type {const} */ (["discard", "restart"])) {
    const after = abandonRecords(records, g, kind);
    assert.equal(after.streak.current, 0, kind);
    assert.equal(after.streak.best, 3, "최고 연속은 그대로");
    assert.deepEqual(after.levels, records.levels, "완료 수·최고 기록은 그대로");
    assert.deepEqual(after.daily, records.daily, "일일 완료 날짜·연속 일수는 그대로");
  }
});

test("§6-3 분석만·색칠만 한 판의 폐기와 보관·메뉴: 변화 없음", () => {
  const records = afterWin(empty(), moved(7)).records;
  const untouched = createGame(41, "easy");
  assert.equal(abandonRecords(records, untouched, "discard"), records);
  const painted = createGame(42, "easy");
  painted.colors[2] = 1;
  painted.history.push([[2, 1]]);
  assert.equal(hasMoves(painted), false);
  assert.equal(abandonRecords(records, painted, "restart"), records);
  const analysed = createGame(43, "easy");
  analysed.hints = 2;
  analysed.elapsed = 120_000;
  assert.equal(abandonRecords(records, analysed, "discard"), records);
});

test("§6-3 실수 제한 실패: 연속 0(한 번만) · 완료 수·일일 날짜 유지 · 반복해도 같은 기록 · 직접 입력·연습은 변화 없음", () => {
  const records = afterWin(empty(), moved(7)).records;
  const g = moved(44);
  const failed = abandonRecords(records, g, "fail");
  assert.equal(failed.streak.current, 0);
  assert.equal(failed.levels.easy.wins, 1);
  assert.deepEqual(failed.daily, records.daily);
  const second = abandonRecords(failed, g, "fail");
  assert.equal(second, failed, "이미 0이면 같은 기록(중복으로 바뀌지 않는다)");
  const custom = moved(45);
  custom.custom = true;
  assert.equal(abandonRecords(records, custom, "fail"), records);
  const practice = moved(46);
  practice.practice = "naked-single";
  assert.equal(abandonRecords(records, practice, "discard"), records);
  // 실패 뒤 같은 판을 처음부터 다시 풀면 새 시도로 완료할 수 있다
  const retry = moved(44);
  retry.attemptId = "after-fail";
  retry.elapsed = 5000;
  assert.equal(afterWin(failed, retry).records.streak.current, 1);
});

test("옛 기록(S08 이전 모양)은 그대로 읽히고 이력·즐겨찾기 없이도 같은 집계", () => {
  const old = { levels: { easy: { best: 1000, wins: 3 } }, streak: { current: 2, best: 4 } };
  const records = normalizeRecords(old, LEVELS);
  assert.equal(records.levels.easy.wins, 3);
  assert.equal(records.streak.current, 2);
  assert.deepEqual(normalizeHistory(undefined).items, []);
  assert.deepEqual(normalizeFavorites(undefined).items, []);
  assert.ok(DAILY_KEEP > 0);
});

test("createGame 외부 호출과 같은 모양: 원본에서 만든 판은 저장본으로 왕복한다", async () => {
  const { restoreGame } = await import("../../js/core/game.js");
  const g = moved(50);
  const clone = gameFromOriginal(originalOf(g, key(g)));
  assert.ok(restoreGame(serializeGame(clone), LEVELS));
});

test("완료 출처(S09): 코스 자유 연습은 정규 다음 단계가 아니라 코스 목록으로 돌아가는 이름을 쓴다", () => {
  const practice = createGame(1, "easy", { practice: "hidden-single" });
  const free = completionSource(practice, { course: true, free: true, origin: { kind: "course", stage: 4 } });
  assert.equal(free.kind, "practice");
  assert.equal(free.free, true);
  assert.equal(nextLabelOf(free.kind, free.free), "코스 목록으로");
  assert.equal(completionSource(practice, { course: true, origin: { kind: "course", stage: 4 } }).free, false);
  // 코스가 아닌 곳에서 열었으면 자유 연습이 아니다
  assert.equal(completionSource(practice, { free: true }).free, false);
  assert.equal(nextLabelOf("practice"), "다음 연습");
  assert.equal(nextLabelOf("course"), "다음 퍼즐");
  const puzzle = createGame(2, "intro");
  assert.equal(completionSource(puzzle, { course: true, free: true }).kind, "course");
  assert.equal(completionSource(puzzle, { course: true, free: true }).free, true);
});
