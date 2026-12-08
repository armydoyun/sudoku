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
import { createGame, restoreGame, serializeGame } from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";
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
