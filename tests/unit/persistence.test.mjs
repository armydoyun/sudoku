// 저장 읽기 정책(js/app/persistence.js): 읽지 못한 원문의 보호 · 백업 재생(preserve=false)의 무부작용 · 보관함 codec
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../../js/app/storage.js";
import { createStore } from "../../js/app/store.js";
import { createPersistence, isFinished, libraryValue } from "../../js/app/persistence.js";
import { linkHash } from "../../js/app/links.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";
import { TUTORIAL } from "../../js/core/tutorial.js";

/** @param {Record<string, string>} [init] */
const fakeArea = (init = {}) => {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem(/** @type {string} */ key, /** @type {string} */ value) {
      data.set(key, String(value));
    },
    removeItem(/** @type {string} */ key) {
      data.delete(key);
    },
  };
};

/** @param {Record<string, string>} [init] */
const setup = init => {
  const area = fakeArea(init);
  const store = createStore({ area, tab: "A" });
  let notified = 0;
  const persistence = createPersistence({
    store,
    onQuarantined: () => {
      notified++;
    },
  });
  return { area, store, persistence, notified: () => notified };
};
const flush = () => new Promise(resolve => setTimeout(resolve, 5));
/** @param {{ data: Map<string, string> }} area */
const unreadable = area => JSON.parse(area.data.get(KEYS.unreadable) ?? "[]");

const stored = () => {
  const g = createGame(7, "easy");
  place(g, g.board.indexOf(0), g.solution[g.board.indexOf(0)]);
  return serializeGame(g);
};

test("loadKept: 손상된 JSON은 기본값을 돌려주고 원문을 따로 남긴 뒤 알린다", async () => {
  const { area, store, persistence, notified } = setup({ [KEYS.settings]: "{not json" });
  assert.equal(persistence.loadKept(KEYS.settings), null);
  assert.equal(store.seen(KEYS.settings), "{not json", "이 탭이 읽은 글자를 적어 둔다");
  assert.equal(notified(), 0, "알림은 전환이 끝난 뒤(비동기)");
  await flush();
  assert.equal(notified(), 1);
  assert.deepEqual(unreadable(area), [{ key: KEYS.settings, reason: "json", text: "{not json" }]);
  assert.equal(area.data.get(KEYS.settings), "{not json", "원문 키는 건드리지 않는다");
});

test("loadKept: 멀쩡하거나 없는 값은 보호도 알림도 없다", async () => {
  const { area, store, persistence, notified } = setup({ [KEYS.settings]: '{"a":1}' });
  assert.deepEqual(persistence.loadKept(KEYS.settings), { a: 1 });
  assert.equal(persistence.loadKept(KEYS.records), null);
  assert.equal(store.seen(KEYS.records), null);
  await flush();
  assert.equal(notified(), 0);
  assert.equal(area.data.has(KEYS.unreadable), false);
});

test("readIn: 막힌 저장소는 전환을 멈추고, 손상된 원문은 남긴 뒤 없는 것으로 읽는다", () => {
  const { area, store, persistence } = setup({ [KEYS.library]: "[oops" });
  const read = (/** @type {string} */ key) => store.read(key);
  const r = persistence.readIn(read, KEYS.library);
  assert.equal(r.value, null);
  assert.equal(unreadable(area)[0].text, "[oops");
  assert.throws(
    () => persistence.readIn(() => ({ state: "denied", value: null, text: null }), KEYS.library),
    /storage denied/
  );
  // 원문을 남기지 못하면 멈춘다(unreadable 칸이 쓰기를 거절)
  const refusing = fakeArea({ [KEYS.library]: "[oops" });
  refusing.setItem = () => {
    throw new Error("quota");
  };
  const blocked = createStore({ area: refusing, tab: "B" });
  const p = createPersistence({ store: blocked, onQuarantined: () => {} });
  assert.throws(() => p.readIn(key => blocked.read(key), KEYS.library), /unsafe/);
});

test("restoreStored: 일부만 읽힌 판은 원문을 남기고, preserve=false(백업 재생)는 아무것도 남기지 않는다", async () => {
  const raw = { ...stored(), history: "x" };
  const { area, persistence, notified } = setup();
  const quiet = persistence.restoreStored(raw, KEYS.current, false);
  assert.ok(quiet, "판은 그대로 읽힌다");
  await flush();
  assert.equal(area.data.has(KEYS.unreadable), false, "preserve=false는 원문을 남기지 않는다");
  assert.equal(notified(), 0);

  const loud = persistence.restoreStored(raw, KEYS.current);
  assert.ok(loud);
  await flush();
  assert.equal(notified(), 1);
  const [entry] = unreadable(area);
  assert.equal(entry.key, KEYS.current);
  assert.equal(entry.reason, "dropped:history");
  assert.equal(entry.text, JSON.stringify(raw));

  assert.equal(persistence.restoreStored({ nonsense: true }, KEYS.current), null, "판이 아니면 null");
});

test("restoreStored: 시도 ID가 없는 예전 판에는 저장본으로 정한 ID를 붙인다(같은 글자면 같은 ID)", () => {
  const { persistence } = setup();
  const raw = stored();
  delete (/** @type {Record<string, unknown>} */ (raw).attemptId);
  const a = persistence.restoreStored(raw, KEYS.current);
  const b = persistence.restoreStored(raw, KEYS.current);
  assert.ok(a?.attemptId);
  assert.equal(a?.attemptId, b?.attemptId);
});

test("parseLibrary: 읽지 못한 원소는 keep에 남고, 끝낸 시도·연습 판은 뺀다", () => {
  const { persistence } = setup();
  const g = createGame(11, "easy");
  const other = createGame(12, "easy");
  const bad = { v: 99, future: "new version" };
  // 실제 해법 연습 판(보관함에 들어갈 일이 없지만 섞여 있어도 판으로 열지 않는다)
  const practice = /** @type {import("../../js/core/game.js").Game} */ (createPractice(TUTORIAL[0].technique, 0));
  assert.ok(practice.practice);
  const raw = [bad, serializeGame(g), serializeGame(practice), serializeGame(other)];
  const first = persistence.parseLibrary(raw, new Set());
  assert.deepEqual(first.keep, [bad], "연습 판은 읽히므로 keep에도 남기지 않는다");
  assert.deepEqual([...first.games.keys()].sort(), [linkHash(g), linkHash(other)].sort());

  const done = new Set([[...first.games.values()].find(x => x.seed === 11)?.attemptId ?? ""]);
  const second = persistence.parseLibrary(raw, done);
  assert.deepEqual([...second.games.keys()], [linkHash(other)]);
  assert.ok(isFinished(done, /** @type {any} */ (first.games.get(linkHash(g)))));
});

test("parseLibrary: 배열이 아닌 보관함 원문은 남기고, preserve=false는 남기지 않는다", async () => {
  const { area, persistence } = setup();
  const quiet = persistence.parseLibrary({ not: "an array" }, new Set(), false);
  assert.equal(quiet.games.size, 0);
  await flush();
  assert.equal(area.data.has(KEYS.unreadable), false);
  persistence.parseLibrary({ not: "an array" }, new Set());
  await flush();
  assert.deepEqual(
    unreadable(area).map(e => [e.key, e.reason]),
    [[KEYS.library, "library"]]
  );
});

test("libraryValue: keep이 앞에, 판이 뒤에, 비면 null — 읽고 다시 써도 같은 값", () => {
  assert.equal(libraryValue(new Map(), []), null);
  const { persistence } = setup();
  const g = createGame(21, "easy");
  const bad = { v: 99 };
  const value = [bad, serializeGame(g)];
  const parsed = persistence.parseLibrary(value, new Set());
  const written = /** @type {unknown[]} */ (libraryValue(parsed.games, parsed.keep));
  assert.equal(written.length, 2);
  assert.equal(written[0], bad, "읽지 못한 원소는 그대로(같은 객체) 앞에");
  const again = persistence.parseLibrary(written, new Set());
  assert.deepEqual([...again.games.keys()], [linkHash(g)]);
  assert.deepEqual(again.keep, [bad]);
  assert.deepEqual(libraryValue(new Map(), [bad]), [bad]);
});

test("finishedAttempts: 저장소의 지금 값을 Set으로 읽는다", () => {
  const { persistence } = setup({ [KEYS.attempts]: JSON.stringify({ done: ["a1", "b2"] }) });
  assert.deepEqual([...persistence.finishedAttempts()].sort(), ["a1", "b2"]);
  assert.equal(setup().persistence.finishedAttempts().size, 0);
});
