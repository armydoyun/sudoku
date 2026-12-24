// 즐겨찾기·완료 이력(js/app/collections.js): 세션 상태와 독립인 저장 전환 계약.
// 읽기는 저장소의 지금 값, 쓰기는 전환 안에서 지금 값을 다시 읽어 바꾼다. 가득 참·쓰기 거절·손상된 원문 보존을 고정한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../../js/app/storage.js";
import { createStore } from "../../js/app/store.js";
import { createPersistence } from "../../js/app/persistence.js";
import { createCollections } from "../../js/app/collections.js";
import { FAVORITES_KEEP, originalOf } from "../../js/core/ledger.js";
import { createGame } from "../../js/core/game.js";
import { linkHash } from "../../js/app/links.js";

/** @param {Record<string, unknown>} [init] */
const open = (init = {}) => {
  const data = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const area = {
    data,
    failing: false,
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem(/** @type {string} */ key, /** @type {string} */ value) {
      if (area.failing) throw new Error("quota");
      data.set(key, String(value));
    },
    removeItem(/** @type {string} */ key) {
      if (area.failing) throw new Error("quota");
      data.delete(key);
    },
  };
  const store = createStore({ area, tab: "A" });
  const persistence = createPersistence({ store, onQuarantined: () => {} });
  const collections = createCollections({ store, readIn: persistence.readIn, now: () => 1234.4 });
  return { area, store, collections };
};
const original = (/** @type {number} */ seed) => {
  const g = createGame(seed, "easy");
  return originalOf(g, linkHash(g));
};
const stored = (/** @type {{ data: Map<string, string> }} */ area, /** @type {string} */ key) =>
  JSON.parse(area.data.get(key) ?? "null");

test("즐겨찾기: 넣고 빼면 저장소에 쓰이고, 같은 판을 다시 넣어도 하나이며, 넣은 시각은 now()다", async () => {
  const { area, collections } = open();
  const a = original(5);
  assert.equal(await collections.setFavorite(a, true), "ok");
  assert.equal(await collections.setFavorite(a, true), "ok");
  assert.equal(collections.favorites().items.length, 1);
  assert.equal(stored(area, KEYS.favorites).items[0].savedAt, 1234);
  assert.equal(await collections.setFavorite(a, false), "ok");
  assert.equal(collections.favorites().items.length, 0);
});

test("즐겨찾기가 가득 차면 'full'이고 저장소는 그대로다", async () => {
  const { area, collections } = open();
  const items = Array.from({ length: FAVORITES_KEEP }, (_, i) => ({
    ...original(5),
    puzzle: String(i).padStart(81, "0"),
    puzzleKey: `#grid=${String(i).padStart(81, "0")}`,
    savedAt: i + 1,
  }));
  area.data.set(KEYS.favorites, JSON.stringify({ items }));
  const before = area.data.get(KEYS.favorites);
  assert.equal(await collections.setFavorite(original(9), true), "full");
  assert.equal(area.data.get(KEYS.favorites), before);
});

test("쓰기 거절(quota)이면 'failed'이고 읽는 값은 바뀌지 않는다", async () => {
  const { area, collections } = open();
  area.failing = true;
  assert.equal(await collections.setFavorite(original(5), true), "failed");
  area.failing = false;
  assert.equal(collections.favorites().items.length, 0);
});

test("완료 이력 한 줄 지우기: 그 시도만 빠지고, 읽지 못한 이력 원문은 덮어쓰기 전에 따로 남는다", async () => {
  const line = (/** @type {string} */ id) => ({
    attemptId: id,
    puzzleKey: "#puzzle=easy-5",
    puzzle: "0".repeat(81),
    difficulty: "easy",
    seed: 5,
    daily: null,
    custom: false,
    completedAt: 100,
    elapsed: 60_000,
    hints: 0,
    mistakes: 0,
  });
  const { collections } = open({ [KEYS.history]: { items: [line("x1"), line("x2")] } });
  assert.deepEqual(
    collections.history().items.map(h => h.attemptId),
    ["x1", "x2"]
  );
  assert.equal(await collections.removeFromHistory("x1"), true);
  assert.deepEqual(
    collections.history().items.map(h => h.attemptId),
    ["x2"]
  );

  const broken = open({ [KEYS.history]: "{not json" });
  assert.equal(await broken.collections.removeFromHistory("x1"), true);
  const kept = JSON.parse(broken.area.data.get(KEYS.unreadable) ?? "[]");
  assert.ok(
    kept.some((/** @type {{ text?: string }} */ k) => k.text === "{not json"),
    "손상된 원문 보존"
  );
});

test("읽지 못한 즐겨찾기 항목은 넣고 빼도 원문 그대로 남고, 따로 남긴 원문 목록을 쓰지 않는다", async () => {
  const strange = [{ v: 9, puzzle: "다음 버전", note: "메모" }, "글자", 7];
  const kept = Array.from({ length: 20 }, (_, i) => ({ key: KEYS.current, reason: "json", text: `{${i}` }));
  const a = original(5);
  const { area, collections } = open({
    [KEYS.favorites]: { v: 1, items: [strange[0], { ...a, savedAt: 3 }, strange[1], strange[2]] },
    [KEYS.unreadable]: kept,
  });
  assert.equal(collections.favorites().items.length, 1, "목록에는 읽은 것만");
  assert.equal(await collections.setFavorite(original(9), true), "ok");
  assert.deepEqual(stored(area, KEYS.favorites).items.slice(0, 3), strange);
  assert.equal(collections.favorites().items.length, 2);
  assert.equal(await collections.setFavorite(a, false), "ok");
  assert.equal(await collections.setFavorite(original(9), false), "ok");
  assert.deepEqual(stored(area, KEYS.favorites), { v: 1, items: strange }, "모두 빼도 원문은 남는다");
  assert.deepEqual(stored(area, KEYS.unreadable), kept);
});

test("모양이 통째로 다른 즐겨찾기 값도 덮어쓰지 않고 읽지 못한 항목 하나로 남긴다", async () => {
  const whole = { v: 9, list: ["다음 버전"] };
  const { area, collections } = open({ [KEYS.favorites]: whole });
  assert.equal(await collections.setFavorite(original(5), true), "ok");
  assert.equal(await collections.setFavorite(original(9), true), "ok");
  assert.deepEqual(stored(area, KEYS.favorites).items[0], whole);
  assert.equal(stored(area, KEYS.favorites).items.length, 3, "다시 써도 겹겹이 싸지 않는다");
  assert.equal(collections.favorites().items.length, 2);
});
