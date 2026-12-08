// 완료 전환의 writes 계획(js/app/completion.js): 같은 시도 한 번 집계 · 만료 시도 · 다른 탭의 판 보존 ·
// 일반 연습과 튜토리얼 칸의 독립 · 원문 보호(preserve=true) · 백업 재생(preserve=false)의 무부작용 · 처음 완료 시각
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS, parseStored } from "../../js/app/storage.js";
import { createStore } from "../../js/app/store.js";
import { createPersistence } from "../../js/app/persistence.js";
import { createPracticeSlots, practiceKey, tutorialKey } from "../../js/app/practice-slots.js";
import { createCompletion } from "../../js/app/completion.js";
import { ATTEMPTS_KEEP } from "../../js/app/attempt.js";
import { linkHash } from "../../js/app/links.js";
import { createGame, restoreGame, serializeGame } from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";
import { normalizeHistory } from "../../js/core/ledger.js";
import { normalizeSkills } from "../../js/core/skills.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { TUTORIAL } from "../../js/core/tutorial.js";

/** @typedef {import("../../js/core/game.js").Game} Game */

const TODAY = "2026-12-08";
const lesson = TUTORIAL[0];

/** @param {Record<string, unknown>} [init] 키 → 값(문자열이면 그대로 원문) */
const setup = (init = {}) => {
  const data = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const area = {
    data,
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void data.set(key, String(value)),
    removeItem: (/** @type {string} */ key) => void data.delete(key),
  };
  const store = createStore({ area, tab: "A" });
  let notified = 0;
  const persistence = createPersistence({ store, onQuarantined: () => void notified++ });
  const slots = createPracticeSlots({ store });
  const completion = createCompletion({ slots, parseLibrary: persistence.parseLibrary });
  const read = (/** @type {string} */ key) => store.read(key);
  /**
   * @param {Game} g @param {Partial<import("../../js/app/completion.js").FinishFacts>} [facts]
   * @param {number | null} [stage] @param {(key: string) => import("../../js/app/storage.js").ReadResult} [from]
   */
  const plan = (g, facts = {}, stage = null, from = read) =>
    completion.planFinish(g, stage, from, {
      preserve: true,
      completedAt: 1000,
      today: () => TODAY,
      stored: true,
      direct: undefined,
      ...facts,
    });
  /** 계획한 writes를 저장소에 그대로 적는다(store.transaction이 하는 일의 축약) @param {Record<string, unknown>} writes */
  const apply = writes => {
    for (const [k, v] of Object.entries(writes)) {
      if (v === null) data.delete(k);
      else data.set(k, JSON.stringify(v));
    }
  };
  return { data, store, slots, plan, apply, notified: () => notified };
};
const flush = () => new Promise(resolve => setTimeout(resolve, 5));
const unreadable = (/** @type {Map<string, string>} */ data) => JSON.parse(data.get(KEYS.unreadable) ?? "[]");
const snapshot = (/** @type {Map<string, string>} */ data) => JSON.stringify([...data.entries()].sort());

// 생성기는 느리므로 판은 한 번 만들고 복사해 쓴다(같은 값의 다른 객체)
/** @type {Map<string, unknown>} */
const made = new Map();
/** @param {string} name @param {() => Game} make @param {string} id */
const fresh = (name, make, id) => {
  if (!made.has(name)) made.set(name, serializeGame(make()));
  const g = /** @type {Game} */ (restoreGame(made.get(name), LEVELS));
  g.attemptId = id;
  return g;
};
const plain = (id = "a-plain") => fresh("plain", () => createGame(5, "easy"), id);
const other = (id = "a-other") => fresh("other", () => createGame(77, "easy"), id);
const daily = (/** @type {string} */ key, id = "a-daily") =>
  fresh(`daily:${key}`, () => createGame(9, "easy", { daily: key }), id);
const practice = (id = "a-practice", seq = 0) =>
  fresh(`practice:${seq}`, () => /** @type {Game} */ (createPractice(lesson.technique, seq)), id);

test("일반 판: 처음 끝내면 기록·끝낸 시도·이력을 적고 이 시도의 현재 칸을 지운다(처음 완료 시각으로)", () => {
  const g = plain();
  const { plan } = setup({ [KEYS.current]: serializeGame(g) });
  const { writes, value } = plan(g, { completedAt: 4242 });
  assert.equal(value.score.duplicate, false);
  assert.ok(value.score.win);
  assert.deepEqual(writes[KEYS.attempts], { done: ["a-plain"] });
  assert.equal(writes[KEYS.records], value.score.records);
  assert.equal(writes[KEYS.current], null);
  const history = normalizeHistory(writes[KEYS.history]);
  assert.equal(history.items.length, 1);
  assert.equal(history.items[0].attemptId, "a-plain");
  assert.equal(history.items[0].completedAt, 4242, "이력에는 넘겨받은 처음 완료 시각을 적는다");
  assert.equal(KEYS.skills in writes, false, "일반 판은 학습 요약을 쓰지 않는다");
});

test("같은 시도를 두 번 끝내도 한 번만 센다: 두 번째는 기록·이력·끝낸 시도를 다시 쓰지 않고 판만 지운다", () => {
  const g = plain();
  const env = setup({ [KEYS.current]: serializeGame(g) });
  env.apply(env.plan(g).writes);
  // 다른 탭이 같은 시도의 판을 다시 현재 칸에 남겼다
  env.data.set(KEYS.current, JSON.stringify(serializeGame(g)));
  const again = env.plan(g, { completedAt: 9999 });
  assert.equal(again.value.score.duplicate, true);
  assert.equal(again.value.score.win, null);
  assert.deepEqual(Object.keys(again.writes), [KEYS.current]);
  assert.equal(again.writes[KEYS.current], null);
});

test("만료 시도: 저장된 적 있는 판이 최근 ID에서 밀려났고 칸·보관함에도 없으면 다시 세지 않는다", () => {
  const full = { done: Array.from({ length: ATTEMPTS_KEEP }, (_, i) => `x${i}`) };
  const g = plain();
  const expired = setup({ [KEYS.attempts]: full }).plan(g, { stored: true });
  assert.equal(expired.value.score.duplicate, true);
  assert.equal(KEYS.attempts in expired.writes, false);
  assert.equal(KEYS.records in expired.writes, false);
  // 저장이 한 번도 안 된 판은 센다
  const unsaved = setup({ [KEYS.attempts]: full }).plan(g, { stored: false });
  assert.equal(unsaved.value.score.duplicate, false);
  assert.equal(/** @type {{ done: string[] }} */ (unsaved.writes[KEYS.attempts]).done.length, ATTEMPTS_KEEP);
  // 현재 칸·보관함이 아직 이 시도를 가지고 있으면 낡은 탭이 아니다
  const owned = setup({ [KEYS.attempts]: full, [KEYS.current]: serializeGame(g) }).plan(g, { stored: true });
  assert.equal(owned.value.score.duplicate, false);
  const archived = setup({ [KEYS.attempts]: full, [KEYS.library]: [serializeGame(g)] }).plan(g, { stored: true });
  assert.equal(archived.value.score.duplicate, false);
});

test("다른 탭의 판은 지우지 않는다: 현재 칸·보관함은 이 시도의 판일 때만 지운다", () => {
  const g = plain();
  const theirs = other();
  const bad = { v: 99, future: true };
  const { plan } = setup({
    [KEYS.current]: serializeGame(theirs),
    [KEYS.library]: [bad, serializeGame(theirs)],
  });
  const kept = plan(g);
  assert.equal(KEYS.current in kept.writes, false, "현재 칸의 다른 시도는 그대로");
  assert.equal(KEYS.library in kept.writes, false, "보관함의 다른 시도만 있으면 쓰지 않는다");

  const mine = setup({
    [KEYS.current]: serializeGame(theirs),
    [KEYS.library]: [bad, serializeGame(g), serializeGame(theirs)],
  });
  const { writes, value } = mine.plan(g);
  assert.equal(KEYS.current in writes, false);
  const lib = /** @type {unknown[]} */ (writes[KEYS.library]);
  assert.deepEqual(lib[0], bad, "읽지 못한 원소는 앞에 그대로 남는다");
  assert.equal(lib.length, 2);
  assert.deepEqual([...(value.lib?.games.keys() ?? [])], [linkHash(theirs)], "value.lib는 지운 뒤의 보관함");
});

test("같은 퍼즐이라도 시도 ID가 다른 현재 칸·보관함의 판은 지우지 않는다(이 시도의 완료는 센다)", () => {
  const g = plain("a-mine");
  const current = plain("b-current");
  const archived = plain("c-archived");
  assert.equal(linkHash(current), linkHash(g), "같은 퍼즐 식별자");
  assert.equal(linkHash(archived), linkHash(g));
  const { plan } = setup({
    [KEYS.current]: serializeGame(current),
    [KEYS.library]: [serializeGame(archived)],
  });
  const { writes, value } = plan(g, { stored: false });
  assert.equal(value.score.duplicate, false, "다른 시도의 판이 있어도 이 시도는 처음 끝냈다");
  assert.deepEqual(writes[KEYS.attempts], { done: ["a-mine"] });
  assert.equal(KEYS.current in writes, false, "현재 칸의 다른 시도는 그대로");
  assert.equal(KEYS.library in writes, false, "보관함의 다른 시도는 그대로");
  assert.deepEqual(
    [...(value.lib?.games.values() ?? [])].map(x => x.attemptId),
    ["c-archived"],
    "value.lib에도 다른 시도의 판이 남는다"
  );
});

test("오늘 날짜는 계획마다 한 번, 기록을 계산하는 자리(시도·칸·보관함·기록·코스를 읽은 뒤, 이력 전)에서 부른다", () => {
  const g = daily("2026-12-09");
  const env = setup({ [KEYS.current]: serializeGame(g) });
  /** @type {string[]} */
  const log = [];
  const from = (/** @type {string} */ key) => {
    log.push(key);
    return env.store.read(key);
  };
  /** @param {string} day */
  const today = day => () => {
    log.push("today");
    return day;
  };
  const first = env.plan(g, { today: today(TODAY), completedAt: 7 }, null, from);
  assert.deepEqual(log, [KEYS.attempts, KEYS.current, KEYS.library, KEYS.records, KEYS.course, "today", KEYS.history]);
  assert.equal(first.value.score.daily, null, "그날 기준으로는 아직 미래");
  // 다시 시도: 같은 처음 완료 시각으로 다시 계획하면 날짜는 새로 부르고(자정이 지났으면 센다) 완료 시각은 그대로
  log.length = 0;
  const again = env.plan(g, { today: today("2026-12-09"), completedAt: 7 }, null, from);
  assert.equal(log.filter(k => k === "today").length, 1);
  assert.ok(again.value.score.daily, "새로 부른 날짜로 센다");
  assert.equal(normalizeHistory(again.writes[KEYS.history]).items[0].completedAt, 7);
  assert.equal(normalizeHistory(first.writes[KEYS.history]).items[0].completedAt, 7);
});

test("코스 단계·일일: 코스는 단계가 바뀔 때만 쓰고, 일일은 넘겨받은 오늘 기준(미래 날짜는 세지 않는다)", () => {
  const g = plain();
  const staged = setup().plan(g, {}, 0);
  assert.ok(KEYS.course in staged.writes);
  assert.equal(KEYS.course in setup().plan(plain()).writes, false);

  const today = setup().plan(daily(TODAY), { today: () => TODAY });
  assert.ok(today.value.score.daily, "오늘의 퍼즐은 센다");
  const future = setup().plan(daily("2026-12-09"), { today: () => TODAY });
  assert.equal(future.value.score.daily, null, "오늘보다 뒤 날짜는 세지 않는다");
  const nextDay = setup().plan(daily("2026-12-09"), { today: () => "2026-12-09" });
  assert.ok(nextDay.value.score.daily, "같은 판도 계획 시점의 오늘이 바뀌면 센다");
});

test("일반 연습: 이 시도의 칸이면 다음 예제 표시로 바꾸고, 다른 시도의 판이 있으면 판은 두고 표시만 더한다", () => {
  const g = practice();
  const key = practiceKey(lesson.technique);
  const own = setup({ [key]: serializeGame(g) });
  const first = own.plan(g, { completedAt: 777 });
  assert.deepEqual(first.writes[key], { next: (g.seed + 1) >>> 0, practiced: true });
  assert.equal(KEYS.history in first.writes, false, "해법 연습은 완료 이력에 넣지 않는다");
  assert.equal(KEYS.current in first.writes, false);
  assert.equal(KEYS.library in first.writes, false);
  assert.equal(first.value.lib, null);
  const progress = normalizeSkills(first.writes[KEYS.skills]).items[lesson.technique];
  assert.equal(progress.independentWins, 1, "힌트 없이·모르는 방식이면 독립 성공");
  assert.equal(progress.lastPracticedAt, 777);

  const theirs = practice("a-theirs", 1);
  const kept = setup({ [key]: serializeGame(theirs) }).plan(g);
  const slot = /** @type {Record<string, unknown>} */ (kept.writes[key]);
  assert.equal(slot.practiced, true);
  assert.equal(slot.attemptId, "a-theirs", "다른 시도의 푸는 중인 판은 그대로");

  const assisted = setup().plan(practice(), { direct: false });
  const p = normalizeSkills(assisted.writes[KEYS.skills]).items[lesson.technique];
  assert.equal(p.independentWins, 0, "목표 해법이 아닌 방식으로 끝냈으면 도움 성공");
  assert.equal(p.assistedWins, 1);
});

test("튜토리얼 단계: 그 단계의 칸만 지우고 일반 연습 칸에는 표시만 더한다(일반 연습 판은 그대로)", () => {
  const env = setup();
  const g = practice("a-step");
  env.slots.setOrigin(g, { kind: "tutorial", step: lesson.id });
  const general = practice("a-general", 1);
  env.data.set(tutorialKey(lesson.id), JSON.stringify(env.slots.slotValue(g)));
  env.data.set(practiceKey(lesson.technique), JSON.stringify(serializeGame(general)));
  const { writes } = env.plan(g);
  assert.equal(writes[tutorialKey(lesson.id)], null, "단계 칸의 이 시도 판을 지운다");
  const slot = /** @type {Record<string, unknown>} */ (writes[practiceKey(lesson.technique)]);
  assert.equal(slot.practiced, true);
  assert.equal(slot.attemptId, "a-general", "일반 연습 칸의 판은 그대로");

  // 일반 연습을 끝내도 튜토리얼 칸은 건드리지 않는다
  const plainEnv = setup({ [tutorialKey(lesson.id)]: { keep: "me" } });
  const done = plainEnv.plan(practice("a-general"));
  assert.equal(tutorialKey(lesson.id) in done.writes, false);
});

test("preserve=true: 덮어쓸 연습 칸의 읽지 못한 원문은 먼저 따로 남기고, 못 남기면 전환을 멈춘다", async () => {
  const key = practiceKey(lesson.technique);
  const env = setup({ [key]: "{broken" });
  const { writes } = env.plan(practice());
  assert.deepEqual(writes[key], { next: (practice().seed + 1) >>> 0, practiced: true });
  assert.deepEqual(unreadable(env.data), [{ key, reason: "practice", text: "{broken" }]);

  const refusing = setup({ [key]: "{broken" });
  const setItem = refusing.data.set.bind(refusing.data);
  refusing.data.set = (k, v) => {
    if (k === KEYS.unreadable) throw new Error("quota");
    return setItem(k, v);
  };
  assert.throws(() => refusing.plan(practice()), /unsafe/);
  await flush();
});

test("백업 재생(preserve=false): 복사된 데이터에서만 계획하고 저장소에는 아무것도 쓰지 않는다", async () => {
  const g = practice();
  const key = practiceKey(lesson.technique);
  const plainGame = plain();
  const live = {
    [key]: "{broken",
    [KEYS.library]: '{"not":"an array"}',
    [KEYS.current]: serializeGame(plainGame),
  };
  const env = setup(live);
  const before = snapshot(env.data);
  /** @type {Record<string, unknown>} 백업 파일에 담을 값(parse된 값) */
  const data = { [key]: null, [KEYS.library]: { not: "an array" }, [KEYS.current]: serializeGame(plainGame) };
  const fromData = (/** @type {string} */ k) => parseStored(JSON.stringify(data[k]) ?? null);
  const replayed = env.plan(g, { preserve: false, completedAt: 31 }, null, fromData);
  Object.assign(data, replayed.writes);
  const plainReplay = env.plan(plainGame, { preserve: false, completedAt: 32 }, null, fromData);
  Object.assign(data, plainReplay.writes);
  await flush();
  assert.equal(snapshot(env.data), before, "저장소의 값·원문 보존 칸 모두 그대로");
  assert.equal(env.notified(), 0, "원문 보존 알림도 없다");
  assert.equal(data[KEYS.current], null, "백업 데이터 안에서는 전환이 적용된다");
  assert.deepEqual(data[key], { next: (g.seed + 1) >>> 0, practiced: true });
  assert.equal(normalizeHistory(data[KEYS.history]).items[0].completedAt, 32, "처음 완료 시각을 쓴다");
  assert.equal(normalizeSkills(data[KEYS.skills]).items[lesson.technique].lastPracticedAt, 31);

  // 같은 입력이면 preserve는 writes를 바꾸지 않는다(원문을 남기느냐만 다르다)
  const a = setup(live).plan(g);
  const b = setup(live).plan(g, { preserve: false });
  assert.deepEqual(b.writes, a.writes);
});
