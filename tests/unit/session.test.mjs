// 저장 세션(js/app/session.js)의 소유권·전환·다른 탭 계약: 시작 projection, 같은 Game 객체 소유, 거절(quota)·막힘(denied),
// 손상된 현재 판의 보관, 대기 판, 설정의 마지막 값, 판을 여는 전환의 취소 경합, 완료 재시도·fallback·백업 재생(처음 완료 시각),
// 두 탭의 같은 시도 완료, 미뤄진 연속 끊기(winEpoch), 다른 탭 읽기(충돌·game.current≠현재 칸·저널 잠금), 강제 인수, 다시 열기 직전
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../../js/app/storage.js";
import { createStore } from "../../js/app/store.js";
import { createPersistence } from "../../js/app/persistence.js";
import { createPracticeSlots, practiceKey } from "../../js/app/practice-slots.js";
import { createCompletion } from "../../js/app/completion.js";
import { createSession } from "../../js/app/session.js";
import { normalizeSettings } from "../../js/app/settings.js";
import { createGame, place, restoreGame, serializeGame } from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";
import { normalizeHistory } from "../../js/core/ledger.js";
import { normalizeRecords } from "../../js/core/records.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { TUTORIAL } from "../../js/core/tutorial.js";

/** @typedef {import("../../js/core/game.js").Game} Game */

/**
 * 여러 탭이 함께 쓰는 저장소. failing: 쓰기 거절(quota) · denied: 읽기·쓰기 모두 막힘
 * @param {Record<string, unknown>} [init]
 */
const shared = (init = {}) => {
  const data = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const area = {
    data,
    failing: false,
    denied: false,
    getItem(/** @type {string} */ key) {
      if (area.denied) throw new Error("denied");
      return data.get(key) ?? null;
    },
    setItem(/** @type {string} */ key, /** @type {string} */ value) {
      if (area.denied || area.failing) throw new Error("quota");
      data.set(key, String(value));
    },
    removeItem(/** @type {string} */ key) {
      if (area.denied || area.failing) throw new Error("quota");
      data.delete(key);
    },
  };
  return area;
};

/**
 * 한 탭: main과 같은 순서로 저장 세션을 연다
 * @param {ReturnType<typeof shared>} area @param {string} [tab]
 * @param {{ request: (name: string, fn: () => unknown) => Promise<unknown> } | null} [locks] 없으면 전환을 바로 실행한다
 */
const openTab = (area, tab = "A", locks = null) => {
  const store = createStore({ area, tab, locks });
  const persistence = createPersistence({ store, onQuarantined: () => {} });
  const slots = createPracticeSlots({ store });
  const session = createSession({
    store,
    persistence,
    slots,
    completion: createCompletion({ slots, parseLibrary: persistence.parseLibrary }),
  });
  return { store, slots, session };
};

const flush = () => new Promise(resolve => setTimeout(resolve, 5));
const stored = (/** @type {ReturnType<typeof shared>} */ area, /** @type {string} */ key) =>
  JSON.parse(area.data.get(key) ?? "null");
const always = () => true;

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
const practice = (id = "a-practice") =>
  fresh("practice", () => /** @type {Game} */ (createPractice(TUTORIAL[0].technique, 0)), id);

/** 값을 하나 넣은 판(보관할 진행이 있다) @param {Game} g */
const touched = g => {
  const i = g.board.findIndex(d => d === 0);
  place(g, i, g.solution[i]);
  return g;
};

test("시작 projection: 현재 칸·보관함을 읽고, 끝낸 시도는 잇지 않고, 읽지 못한 현재 판은 보관함 원소로 옮긴다", async () => {
  const opened = openTab(shared({ [KEYS.current]: serializeGame(plain()), [KEYS.library]: [serializeGame(other())] }));
  assert.equal(opened.session.saved()?.attemptId, "a-plain");
  assert.deepEqual(
    opened.session.archived().map(g => g.attemptId),
    ["a-other"]
  );
  // 읽기는 복사본: 밖에서 배열을 바꿔도 세션의 보관함은 그대로
  opened.session.archived().length = 0;
  assert.equal(opened.session.archived().length, 1);

  const done = openTab(shared({ [KEYS.current]: serializeGame(plain()), [KEYS.attempts]: { done: ["a-plain"] } }));
  assert.equal(done.session.saved(), null, "이미 끝낸 시도는 이어서 하지 않는다");

  const bad = { v: 99, future: true };
  const area = shared({ [KEYS.current]: bad });
  const broken = openTab(area);
  assert.equal(broken.session.saved(), null);
  await flush();
  assert.deepEqual(stored(area, KEYS.library), [bad], "읽지 못한 현재 판은 새 판이 덮기 전에 보관함 원소로 남는다");
  assert.deepEqual(stored(area, KEYS.current), bad, "현재 칸의 원문은 그대로");
});

test("판 저장: 같은 Game 객체를 소유하고, 거절(quota)되면 메모리 판을 지킨 채 다시 저장에서 쓴다", async () => {
  const area = shared();
  const { store, session } = openTab(area);
  const g = plain();
  area.failing = true;
  session.persistGame(g);
  await flush();
  assert.equal(session.saved(), g, "현재 칸의 판은 넘겨받은 그 객체");
  assert.equal(store.pending(KEYS.current), true);
  assert.equal(area.data.has(KEYS.current), false);
  area.failing = false;
  assert.equal(await store.retry(), true);
  assert.equal(stored(area, KEYS.current).attemptId, "a-plain");
  assert.equal(store.pending(KEYS.current), false);
});

test("대기 판: 거절된 연습 판은 그 칸에서 기다리는 판(같은 객체)으로 남고, 저장되면 빠진다", async () => {
  const area = shared();
  const { store, session } = openTab(area);
  const p = practice();
  const key = practiceKey(/** @type {string} */ (p.practice));
  assert.equal(await session.activate(p, { wanted: always }), p, "앱처럼 칸을 먼저 연다(칸의 지금 글자를 안다)");
  assert.equal(session.waitingPractice(key), null);
  area.failing = true;
  p.elapsed += 1000; // 한 수 뒤처럼 판이 바뀌었다(같은 글자면 저장소는 쓰지 않는다)
  session.persistGame(p);
  await flush();
  assert.equal(session.waitingPractice(key), p);
  assert.equal(session.saved(), null, "연습 판은 현재 칸이 아니다");
  area.failing = false;
  await store.retry();
  await flush();
  assert.equal(session.waitingPractice(key), null);
  assert.equal(stored(area, key).attemptId, "a-practice");
});

test("설정·퀴즈는 마지막에 바꾼 값이 남는다(거절 뒤 다시 저장도 그때의 값)", async () => {
  const area = shared();
  const { store, session } = openTab(area);
  const first = normalizeSettings({ scheme: "dark" });
  const last = normalizeSettings({ scheme: "light" });
  area.failing = true;
  session.saveSettings(first);
  session.saveSettings(last);
  await flush();
  assert.equal(session.settings(), last);
  area.failing = false;
  await store.retry();
  assert.equal(stored(area, KEYS.settings).scheme, "light");
});

test("판을 여는 전환: 저장소가 막혔으면(denied) 진행 없는 판은 메모리로 열고, 쓰기가 거절되면 보관할 진행이 있을 때 열지 않는다", async () => {
  const blocked = shared();
  const a = openTab(blocked);
  blocked.denied = true;
  const g = plain();
  assert.equal(await a.session.activate(g, { wanted: always }), g, "막힌 저장소: 메모리로 연다");
  assert.equal(a.session.saved(), g);
  assert.equal(a.store.pending(KEYS.current), true, "저장은 다시 저장을 기다린다");

  const theirs = touched(other());
  const area = shared({ [KEYS.current]: serializeGame(theirs) });
  const b = openTab(area);
  const before = area.data.get(KEYS.current);
  area.failing = true;
  assert.equal(await b.session.activate(plain(), { wanted: always }), null, "보관할 진행이 있으면 열지 않는다");
  assert.equal(area.data.get(KEYS.current), before);
  assert.equal(b.session.saved()?.attemptId, "a-other", "현재 칸의 판은 그대로");

  area.failing = false;
  const mine = plain();
  assert.equal(await b.session.activate(mine, { wanted: always }), mine);
  assert.equal(stored(area, KEYS.current).attemptId, "a-plain");
  assert.deepEqual(
    b.session.archived().map(x => x.attemptId),
    ["a-other"],
    "진행이 있던 앞 판은 같은 전환으로 보관함에"
  );
});

test("생성 취소와 저장 전환의 경합: 더 원하지 않으면 쓰지 않고, 전환 뒤 바뀌면 결과를 화면에 넘기지 않는다", async () => {
  const area = shared();
  const { session } = openTab(area);
  assert.equal(await session.activate(plain(), { wanted: () => false }), null);
  assert.equal(area.data.has(KEYS.current), false, "시작 전에 취소됐으면 아무것도 쓰지 않는다");
  let asks = 0;
  const g = plain();
  assert.equal(await session.activate(g, { wanted: () => ++asks < 2 }), null, "전환이 끝난 뒤 취소되면 null");
  assert.equal(asks, 2, "전환 안에서 한 번, 끝난 뒤 한 번 묻는다");
  assert.equal(session.saved(), null, "취소된 전환의 판은 현재 칸 projection에 올리지 않는다(기존 동작)");
});

test("완료: 거절되면 이 탭의 기록으로 결과를 보이고, 백업은 처음 완료 시각으로 재생하며, 다시 저장이 한 번만 센다", async () => {
  const g = plain();
  const area = shared({ [KEYS.current]: serializeGame(g) });
  const { store, session } = openTab(area);
  const mine = /** @type {Game} */ (session.saved());
  area.failing = true;
  const score = await session.finishGame(mine, null, null);
  assert.ok(score.win, "저장하지 못해도 결과는 보인다(fallback)");
  assert.equal(session.saved(), null, "끝낸 판은 현재 칸에서 뺀다");
  assert.equal(area.data.has(KEYS.attempts), false);

  /** @type {Record<string, unknown>} */
  const backup = { [KEYS.current]: serializeGame(g) };
  session.overlayBackup(backup);
  assert.deepEqual(backup[KEYS.attempts], { done: ["a-plain"] });
  assert.equal(backup[KEYS.current], null, "백업 안에서만 진행을 지운다");
  const at = normalizeHistory(backup[KEYS.history]).items[0].completedAt;
  assert.equal(stored(area, KEYS.current).attemptId, "a-plain", "저장소에는 아무것도 쓰지 않았다");

  area.failing = false;
  assert.equal(await store.retry(), true);
  const history = normalizeHistory(stored(area, KEYS.history)).items;
  assert.equal(history.length, 1);
  assert.equal(history[0].completedAt, at, "다시 저장해도 처음 완료 시각");
  assert.deepEqual(stored(area, KEYS.attempts), { done: ["a-plain"] });
  assert.equal(area.data.has(KEYS.current), false);
  /** @type {Record<string, unknown>} */
  const after = {};
  session.overlayBackup(after);
  assert.deepEqual(after, {}, "끝낸 완료는 더 재생하지 않는다");
});

test("다중 탭 같은 시도 완료: 두 탭이 같은 시도를 끝내도 기록·이력·끝낸 시도는 한 번", async () => {
  const area = shared({ [KEYS.current]: serializeGame(plain()) });
  const a = openTab(area, "A");
  const b = openTab(area, "B");
  const ga = /** @type {Game} */ (a.session.saved());
  const gb = /** @type {Game} */ (b.session.saved());
  assert.notEqual(ga, gb, "탭마다 다른 객체, 같은 시도 ID");
  const first = await a.session.finishGame(ga, null, null);
  const records = area.data.get(KEYS.records);
  const second = await b.session.finishGame(gb, null, null);
  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(area.data.get(KEYS.records), records, "두 번째 탭은 기록을 다시 쓰지 않는다");
  assert.equal(normalizeHistory(stored(area, KEYS.history)).items.length, 1);
  assert.deepEqual(stored(area, KEYS.attempts), { done: ["a-plain"] });
});

test("미뤄진 연속 끊기(winEpoch): 실패를 저장하지 못한 뒤 끝낸 완료가 있으면 다시 저장이 그 완료의 연속을 지우지 않는다", async () => {
  const area = shared();
  const { store, session } = openTab(area);
  await session.finishGame(plain("w1"), null, null);
  assert.equal(normalizeRecords(stored(area, KEYS.records), LEVELS).streak.current, 1);
  area.failing = true;
  session.failedAttempt(other("f1"));
  await flush();
  assert.equal(session.records().streak.current, 0, "이 탭의 기록은 바로 끊긴다");
  area.failing = false;
  await session.finishGame(plain("w2"), null, null);
  await store.retry();
  await flush();
  assert.equal(normalizeRecords(stored(area, KEYS.records), LEVELS).streak.current, 2);
  assert.equal(session.records().streak.current, 2);
  assert.equal(store.waitingIds.length, 0);
});

test("지우기·다시 시작: 지운 판은 다시 저장되지 않고, 다시 시작은 같은 객체에 새 시도 ID를 붙인다", async () => {
  const area = shared();
  const { session } = openTab(area);
  const g = plain();
  await session.activate(g, { wanted: always });
  assert.equal(await session.restart(g), true);
  assert.notEqual(g.attemptId, "a-plain", "새 시도");
  assert.equal(session.saved(), g, "같은 Game 객체를 그대로 쓴다");
  assert.equal(stored(area, KEYS.current).attemptId, g.attemptId);
  assert.equal(await session.discard(g), true);
  assert.equal(area.data.has(KEYS.current), false);
  assert.equal(session.saved(), null);
  session.persistGame(g);
  await flush();
  assert.equal(area.data.has(KEYS.current), false, "지운 판은 화면을 떠나며 되살아나지 않는다");
});

test("완료 재시도: 오늘 날짜는 다시 시도할 때마다 새로 읽고, 완료 시각은 처음 값을 쓴다(자정을 넘긴 일일)", async () => {
  const RealDate = Date;
  let now = new RealDate(2026, 11, 8, 23, 59).getTime();
  // 기기 시계만 바꾼다(new Date()·Date.now())
  class FakeDate extends RealDate {
    /** @param {any[]} args */
    constructor(...args) {
      if (args.length) super(.../** @type {[]} */ (args));
      else super(now);
    }
    static now() {
      return now;
    }
  }
  globalThis.Date = /** @type {DateConstructor} */ (/** @type {unknown} */ (FakeDate));
  try {
    const key = "2026-12-09";
    const g = fresh(`daily:${key}`, () => createGame(9, "easy", { daily: key }), "a-daily");
    const area = shared();
    const { store, session } = openTab(area);
    const startedAt = now;
    area.failing = true;
    const score = await session.finishGame(g, null, null);
    assert.equal(score.daily, null, "끝낸 때(12-08)에는 아직 미래의 일일");
    now = new RealDate(2026, 11, 9, 0, 1).getTime();
    area.failing = false;
    assert.equal(await store.retry(), true);
    // 저장된 원문을 본다(이 판은 0ms로 끝나 정규화가 그 값을 버린다)
    assert.ok(key in stored(area, KEYS.records).daily.done, "다시 저장한 때(12-09)의 날짜로 센다");
    assert.ok(key in session.records().daily.done, "이 탭의 기록도 저장된 결과로");
    assert.equal(normalizeHistory(stored(area, KEYS.history)).items[0].completedAt, startedAt, "처음 완료 시각");
  } finally {
    globalThis.Date = RealDate;
  }
});
