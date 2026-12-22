// 저장 세션(S04): 판 칸 guard · 여러 키 전환의 저널(되돌리기·다시 쓰기) · 저장 실패 상태와 다시 저장 · Web Locks 직렬화 · 시도 ID
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../../js/app/storage.js";
import { LOCK_NAME, UNREADABLE_KEEP, createStore } from "../../js/app/store.js";
import {
  ATTEMPTS_KEEP,
  addAttempt,
  ensureAttempt,
  legacyAttemptId,
  newAttemptId,
  normalizeAttempts,
} from "../../js/app/attempt.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";

/**
 * 시험용 localStorage: fail(key, op)가 true면 그 쓰기를 거절한다(QuotaExceededError 흉내)
 * @param {Record<string, string>} [init]
 */
const fakeArea = (init = {}) => {
  const data = new Map(Object.entries(init));
  /** @type {(key: string, op: "set" | "remove") => boolean} */
  let fail = () => false;
  const writes = /** @type {string[]} */ ([]);
  return {
    data,
    writes,
    /** @param {(key: string, op: "set" | "remove") => boolean} fn */
    failWhen(fn) {
      fail = fn;
    },
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem(/** @type {string} */ key, /** @type {string} */ value) {
      if (fail(key, "set")) throw new Error("QuotaExceededError");
      writes.push(key);
      data.set(key, String(value));
    },
    removeItem(/** @type {string} */ key) {
      if (fail(key, "remove")) throw new Error("denied");
      writes.push(`-${key}`);
      data.delete(key);
    },
  };
};

/** 시험용 Web Locks: 같은 이름의 요청을 하나씩(다음 요청은 앞의 콜백이 끝난 뒤) */
const fakeLocks = () => {
  let tail = Promise.resolve();
  const names = /** @type {string[]} */ ([]);
  return {
    names,
    /** @param {string} name @param {() => unknown} callback */
    request(name, callback) {
      names.push(name);
      const run = tail.then(() => new Promise(resolve => setTimeout(resolve, 1))).then(callback);
      tail = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };
};

const json = (/** @type {Map<string, string>} */ data, /** @type {string} */ key) =>
  JSON.parse(data.get(key) ?? "null");

test("한 칸 저장: 쓰면 revision이 늘고, 다른 탭이 그 칸을 바꿨으면 덮어쓰지 않고 충돌(guard)", () => {
  const area = fakeArea();
  const a = createStore({ area, tab: "A" });
  const b = createStore({ area, tab: "B" });
  a.note(KEYS.current, null);
  b.note(KEYS.current, null);
  assert.equal(a.commit({ [KEYS.current]: { seed: 1 } }, { guard: [KEYS.current] }), "ok");
  assert.deepEqual(json(area.data, KEYS.rev), { n: 1, tab: "A" });
  assert.equal(a.seen(KEYS.current), JSON.stringify({ seed: 1 }));
  // B는 A가 쓰기 전의 칸을 읽었다 → B의 저장은 A의 판을 덮지 않는다
  assert.equal(b.commit({ [KEYS.current]: { seed: 2 } }, { guard: [KEYS.current] }), "conflict");
  assert.deepEqual(json(area.data, KEYS.current), { seed: 1 });
  assert.deepEqual(json(area.data, KEYS.rev), { n: 1, tab: "A" }, "충돌하면 아무것도 쓰지 않는다");
  // A는 계속 쓸 수 있다
  assert.equal(a.commit({ [KEYS.current]: { seed: 3 } }, { guard: [KEYS.current] }), "ok");
  assert.deepEqual(json(area.data, KEYS.rev), { n: 2, tab: "A" });
});

test("여러 키 전환: 저널을 먼저 쓰고 끝나면 지운다. 도중에 거절되면 쓴 키를 되돌린다(원본을 잃지 않는다)", () => {
  const area = fakeArea({ [KEYS.current]: '"old-current"', [KEYS.library]: '["old"]' });
  const s = createStore({ area, tab: "A" });
  assert.equal(s.commit({ [KEYS.library]: ["old", "archived"], [KEYS.current]: "new" }), "ok");
  assert.deepEqual(area.writes, [KEYS.journal, KEYS.library, KEYS.current, KEYS.rev, `-${KEYS.journal}`]);
  assert.equal(area.data.has(KEYS.journal), false);

  // 두 번째 키에서 저장 공간이 모자라다 → 첫 키를 되돌리고 저널도 지운다
  area.failWhen((key, op) => key === KEYS.current && op === "set");
  const before = new Map(area.data);
  assert.equal(s.commit({ [KEYS.library]: ["x"], [KEYS.current]: "y" }), "failed");
  assert.deepEqual(new Map(area.data), before, "모든 키가 원래대로");

  // 저널조차 쓰지 못하면 아무것도 바꾸지 않는다
  area.failWhen(key => key === KEYS.journal);
  assert.equal(s.commit({ [KEYS.library]: ["x"], [KEYS.current]: "y" }), "failed");
  assert.deepEqual(new Map(area.data), before);
});

test("강제 종료로 남은 저널: 다음 시작이 끝까지 다시 쓰고(몇 번이어도 같다), 낡은 저널은 따로 남기고 버린다", () => {
  // 전환 도중(library만 쓰고) 창이 닫혔다
  const writes = { [KEYS.library]: '["a","b"]', [KEYS.current]: '"b"' };
  const journal = JSON.stringify({ expect: { n: 4, tab: "B" }, next: { n: 5, tab: "B" }, writes });
  const area = fakeArea({
    [KEYS.rev]: JSON.stringify({ n: 4, tab: "B" }),
    [KEYS.journal]: journal,
    [KEYS.library]: '["a","b"]',
    [KEYS.current]: '"a"',
  });
  const s = createStore({ area, tab: "A" });
  assert.equal(s.recover(), true);
  assert.equal(area.data.get(KEYS.current), '"b"');
  assert.deepEqual(json(area.data, KEYS.rev), { n: 5, tab: "B" });
  assert.equal(area.data.has(KEYS.journal), false);
  const after = new Map(area.data);
  assert.equal(s.recover(), true);
  assert.deepEqual(new Map(area.data), after, "다시 해도 같다");

  // revision을 다 올린 뒤 저널만 남았다(지우기 전에 닫힘) → 다시 써도 같은 값
  area.data.set(KEYS.journal, journal);
  assert.equal(createStore({ area, tab: "C" }).recover(), true);
  assert.deepEqual(new Map(area.data), after);

  // 저널 뒤에 다른 쓰기가 있었다(revision이 다르다) → 되감지 않고 따로 남긴다
  area.data.set(KEYS.journal, journal);
  area.data.set(KEYS.rev, JSON.stringify({ n: 9, tab: "Z" }));
  area.data.set(KEYS.current, '"newer"');
  assert.equal(createStore({ area, tab: "D" }).recover(), true);
  assert.equal(area.data.get(KEYS.current), '"newer"');
  assert.equal(area.data.has(KEYS.journal), false);
  assert.deepEqual(json(area.data, KEYS.unreadable), [{ key: KEYS.journal, reason: "journal", text: journal }]);
});

test("revision 쓰기 실패는 되돌리고, 커밋된 저널의 정리 실패는 다음 쓰기를 막는다", async () => {
  const area = fakeArea({ [KEYS.current]: '"old"', [KEYS.library]: "[]" });
  const s = createStore({ area, tab: "A" });
  const writes = { [KEYS.library]: ["old"], [KEYS.current]: "new" };
  const before = new Map(area.data);
  area.failWhen(key => key === KEYS.rev);
  assert.equal((await s.transaction(() => ({ writes, value: 1 }))).result, "failed");
  assert.deepEqual(area.data, before);
  assert.equal(s.commit({ [KEYS.current]: "single" }), "failed");
  assert.deepEqual(area.data, before);

  area.failWhen((key, op) => key === KEYS.journal && op === "remove");
  assert.equal((await s.transaction(() => ({ writes, value: 1 }))).result, "ok");
  const rev = area.data.get(KEYS.rev);
  assert.equal((await s.transaction(() => ({ writes: { [KEYS.current]: "later" }, value: 2 }))).result, "failed");
  assert.equal(area.data.get(KEYS.current), '"new"');
  assert.equal(area.data.get(KEYS.rev), rev);
  area.failWhen(() => false);
  assert.equal(s.recover(), true);
  assert.equal(s.recover(), true);
  assert.equal(area.data.get(KEYS.rev), rev);
  assert.equal(area.data.has(KEYS.journal), false);
});

test("실패한 전환을 되돌린 뒤 저널 제거가 거절돼도 다시 실행하지 않는다", async () => {
  const area = fakeArea({ [KEYS.current]: '"old"', [KEYS.library]: "[]" });
  const s = createStore({ area, tab: "A" });
  area.failWhen((key, op) => key === KEYS.current || (key === KEYS.journal && op === "remove"));
  const writes = { [KEYS.library]: ["old"], [KEYS.current]: "new" };
  assert.equal((await s.transaction(() => ({ writes, value: null }))).result, "failed");
  assert.equal(area.data.get(KEYS.library), "[]");
  assert.ok(area.data.has(KEYS.journal));
  area.failWhen(() => false);
  assert.equal(s.recover(), true);
  assert.equal(area.data.get(KEYS.current), '"old"');
  assert.equal(area.data.get(KEYS.library), "[]");
});

test("되돌리기도 거절되면 저널을 남기고, 저장소가 다시 받으면 그 저널을 끝까지 쓴다. 그동안 읽기는 저널의 값", () => {
  const area = fakeArea({ [KEYS.current]: '"a"', [KEYS.library]: "[]" });
  const s = createStore({ area, tab: "A" });
  area.failWhen((key, op) => op === "set" && (key === KEYS.current || key === KEYS.library) && area.writes.length > 1);
  assert.equal(s.commit({ [KEYS.library]: ["a"], [KEYS.current]: "b" }), "failed");
  assert.ok(area.data.has(KEYS.journal), "되돌리지 못한 저널은 남는다");
  area.failWhen(() => true);
  assert.equal(s.recover(), false);
  assert.equal(s.read(KEYS.current).value, "b", "다시 쓰지 못한 저널의 값을 먼저 본다");
  area.failWhen(() => false);
  assert.equal(s.recover(), true);
  assert.equal(area.data.get(KEYS.current), '"b"');
  assert.equal(area.data.get(KEYS.library), '["a"]');
  assert.equal(s.read(KEYS.current).value, "b");
});

test("저장 실패: 상태가 failed가 되고, 저장소가 다시 받으면 기다리던 저장을 다시 해 clean으로", async () => {
  const area = fakeArea();
  const s = createStore({ area, tab: "A" });
  /** @type {string[]} */
  const seen = [];
  s.onStatus(status => seen.push(status));
  area.failWhen(key => key === KEYS.current);
  let move = 1;
  assert.equal(
    s.keep(KEYS.current, () => s.commit({ [KEYS.current]: { move } })),
    "failed"
  );
  assert.equal(s.status, "failed");
  assert.ok(s.pending(KEYS.current));
  move = 2;
  assert.equal(await s.retry(), false, "아직 거절");
  area.failWhen(() => false);
  // 다른 저장이 성공하면 기다리던 저장도 곧 다시 한다(메모리의 마지막 값)
  assert.equal(
    s.keep(KEYS.settings, () => s.commit({ [KEYS.settings]: { scheme: "dark" } })),
    "ok"
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(json(area.data, KEYS.current), { move: 2 });
  assert.equal(s.status, "clean");
  assert.deepEqual(seen, ["failed", "clean"]);
});

test("저장소가 막힌 브라우저: 처음부터 failed, 읽기는 denied, 쓰기는 거절", async () => {
  const s = createStore({ area: null, tab: "A" });
  assert.equal(s.status, "failed");
  assert.equal(s.read(KEYS.settings).state, "denied");
  assert.equal(s.commit({ [KEYS.settings]: {} }), "failed");
  const { result } = await s.transaction(() => ({ writes: { [KEYS.settings]: {} }, value: 1 }));
  assert.equal(result, "failed");
});

test("충돌: 사용자가 고를 때까지 conflict. 이 탭으로 계속하거나(resolve) 그 저장을 버리면(drop) 풀린다", () => {
  const area = fakeArea();
  const s = createStore({ area, tab: "A" });
  s.markConflict(KEYS.current, () => "conflict");
  assert.equal(s.status, "conflict");
  assert.equal(s.conflictId, KEYS.current);
  s.resolve();
  assert.equal(s.status, "clean");
  s.markConflict("sudoku.practice.x-wing", () => "conflict");
  s.drop("sudoku.practice.x-wing");
  assert.equal(s.status, "clean");
});

test("전환은 Web Locks 안에서 하나씩: 두 탭이 같은 값을 읽고 고쳐도 둘 다 남는다", async () => {
  const area = fakeArea({ [KEYS.records]: JSON.stringify({ wins: 0 }) });
  const locks = fakeLocks();
  const a = createStore({ area, locks, tab: "A" });
  const b = createStore({ area, locks, tab: "B" });
  const add = (/** @type {ReturnType<typeof createStore>} */ s) =>
    s.transaction(read => {
      const wins = /** @type {{ wins: number }} */ (read(KEYS.records).value).wins + 1;
      return { writes: { [KEYS.records]: { wins } }, value: wins };
    });
  const busy = add(a);
  assert.equal(a.status, "dirty", "차례를 기다리는 동안");
  const out = await Promise.all([busy, add(b)]);
  assert.deepEqual(
    out.map(o => o.value),
    [1, 2]
  );
  assert.deepEqual(json(area.data, KEYS.records), { wins: 2 });
  assert.deepEqual(locks.names, [LOCK_NAME, LOCK_NAME]);
  assert.equal(a.status, "clean");

  // Web Locks를 쓸 수 없는 곳(파일로 연 페이지 등): 거절되면 바로 한다(best-effort)
  const refused = createStore({
    area,
    locks: { request: () => Promise.reject(new Error("SecurityError")) },
    tab: "C",
  });
  assert.equal((await add(refused)).value, 3);
});

test("협력 문서(writeLease): 잠금 요청에 lease signal을 넘겨, 거둔 뒤 기다리던 잠금은 쥐지 않고 실패로 끝난다(SAVE-01D4 D4-3)", async () => {
  const area = fakeArea({ [KEYS.records]: JSON.stringify({ wins: 0 }) });
  /** 잡힌 잠금을 붙잡아 둔다: 뒤 요청은 signal이 끊기면 navigator.locks처럼 AbortError로 거절된다 */
  let release = () => {};
  const held = new Promise(resolve => (release = () => resolve(undefined)));
  const seen = /** @type {unknown[][]} */ ([]);
  const locks = {
    /** @param {string} name @param {...unknown} rest */
    request(name, ...rest) {
      seen.push(rest);
      const callback = /** @type {() => unknown} */ (rest.at(-1));
      const signal = rest.length > 1 ? /** @type {{ signal: AbortSignal }} */ (rest[0]).signal : null;
      if (seen.length === 1) return held.then(callback);
      return new Promise((resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
        held.then(() => resolve(callback()));
      });
    },
  };
  const lease = new AbortController();
  const add = (/** @type {ReturnType<typeof createStore>} */ s) =>
    s.transaction(read => {
      const wins = /** @type {{ wins: number }} */ (read(KEYS.records).value).wins + 1;
      return { writes: { [KEYS.records]: { wins } }, value: wins };
    });
  const other = createStore({ area, locks, tab: "B" });
  const mine = createStore({ area, locks: /** @type {any} */ (locks), tab: "A", writeLease: lease.signal });
  const first = add(other);
  const waiting = add(mine);
  assert.equal(seen[0].length, 1, "공개 store는 두 인자 형태 그대로");
  assert.equal(
    /** @type {{ signal: AbortSignal }} */ (seen[1][0]).signal,
    lease.signal,
    "협력 문서는 lease를 signal로 넘긴다"
  );
  lease.abort();
  assert.deepEqual(await waiting, { result: "failed", value: null }, "거둔 뒤에는 잠금을 기다리지 않고 실패");
  release();
  assert.equal((await first).value, 1);
  assert.deepEqual(json(area.data, KEYS.records), { wins: 1 }, "거둔 문서는 쓰지 않았다");
});

test("읽지 못한 원문: 같은 것은 한 번만, 최근 것만 남긴다. 남기지 못하면 그 키를 덮어쓰지 않는다", () => {
  const area = fakeArea({ [KEYS.settings]: "{broken" });
  const s = createStore({ area, tab: "A" });
  assert.equal(s.quarantine(KEYS.settings, "{broken", "json"), true);
  assert.equal(s.quarantine(KEYS.settings, "{broken", "json"), true);
  assert.equal(json(area.data, KEYS.unreadable).length, 1);
  for (let i = 0; i < UNREADABLE_KEEP + 5; i++) s.quarantine(KEYS.library, `x${i}`, "dropped:notes");
  const list = json(area.data, KEYS.unreadable);
  assert.equal(list.length, UNREADABLE_KEEP);
  assert.equal(list.at(-1).text, `x${UNREADABLE_KEEP + 4}`);

  // 저장 공간이 없어 남기지 못했다 → 그 키는 쓰지 않는다(다른 키는 쓴다). 남길 수 있게 되면 쓴다
  const full = fakeArea({ [KEYS.records]: "{bad" });
  const t = createStore({ area: full, tab: "A" });
  full.failWhen(key => key === KEYS.unreadable);
  t.protect(KEYS.records, "{bad", "json");
  assert.equal(t.commit({ [KEYS.records]: {} }), "failed");
  assert.equal(full.data.get(KEYS.records), "{bad");
  assert.equal(t.commit({ [KEYS.settings]: {} }), "ok");
  full.failWhen(() => false);
  assert.equal(t.commit({ [KEYS.records]: {} }), "ok");
  assert.deepEqual(json(full.data, KEYS.unreadable), [{ key: KEYS.records, reason: "json", text: "{bad" }]);
});

test("시도 ID: 새 판은 새 ID, 예전 저장본은 그 원문으로 정한 같은 ID. 끝낸 ID는 최근 것만 한 번씩", () => {
  const a = newAttemptId();
  assert.match(a, /^[A-Za-z0-9_-]{1,64}$/);
  assert.notEqual(newAttemptId(), a);
  const g = createGame(7, "easy");
  const raw = JSON.parse(JSON.stringify(serializeGame(g)));
  const legacy = legacyAttemptId(raw);
  assert.match(legacy, /^legacy-[0-9a-f]{16}$/);
  // 같은 저장본 → 같은 ID(두 탭이 같은 예전 판을 읽어도 같은 시도). 같은 퍼즐이라도 다르게 저장된 판 → 다른 ID
  assert.equal(legacyAttemptId(JSON.parse(JSON.stringify(raw))), legacy);
  const moved = createGame(7, "easy");
  place(moved, moved.puzzle.indexOf(0), 1);
  assert.notEqual(legacyAttemptId(serializeGame(moved)), legacy);
  assert.notEqual(legacyAttemptId(serializeGame(createGame(8, "easy"))), legacy);
  assert.equal(ensureAttempt(g, raw).attemptId, legacy);
  assert.equal(ensureAttempt(g).attemptId, legacy, "이미 있으면 그대로");
  assert.notEqual(ensureAttempt(createGame(7, "easy")).attemptId, legacy, "새 판은 새 ID");

  assert.deepEqual(normalizeAttempts({ done: ["a", 3, "bad id", "b"] }), ["a", "b"]);
  assert.deepEqual(normalizeAttempts(null), []);
  assert.deepEqual(addAttempt(["a", "b"], "a"), { done: ["b", "a"] });
  let done = /** @type {string[]} */ ([]);
  for (let i = 0; i < ATTEMPTS_KEEP + 10; i++) done = addAttempt(done, `t${i}`).done;
  assert.equal(done.length, ATTEMPTS_KEEP, "끝없이 늘지 않는다");
  assert.equal(done.at(-1), `t${ATTEMPTS_KEEP + 9}`);
});
