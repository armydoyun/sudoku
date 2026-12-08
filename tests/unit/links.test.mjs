// 공유 링크(js/app/links.js)의 해시 왕복과 받은 링크 보관(sessionStorage): 읽지 못하거나 막힌 저장소에서도 앱이 멈추지 않는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkHash, parseLink, readIncoming, sharedHash, writeIncoming } from "../../js/app/links.js";

/** @param {{ throws?: boolean }} [o] */
const fakeSession = ({ throws = false } = {}) => {
  const data = new Map();
  const guard = () => {
    if (throws) throw new Error("blocked");
  };
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (/** @type {string} */ k) => (guard(), data.get(k) ?? null),
      setItem: (/** @type {string} */ k, /** @type {string} */ v) => (guard(), void data.set(k, v)),
      removeItem: (/** @type {string} */ k) => (guard(), void data.delete(k)),
    },
  });
  return data;
};

test("sharedHash: 세 종류의 받은 링크가 parseLink와 왕복하고, 판 링크는 linkHash와 같다", () => {
  const puzzle = /** @type {const} */ ({ kind: "puzzle", seed: 12345, difficulty: "medium" });
  const daily = /** @type {const} */ ({ kind: "daily", key: "2026-12-03" });
  const grid = /** @type {const} */ ({ kind: "grid", board: Array.from({ length: 81 }, (_, i) => i % 10) });
  for (const link of [puzzle, daily, grid]) assert.deepEqual(parseLink(sharedHash(link)), link);
  assert.equal(sharedHash(puzzle), linkHash(puzzle));
});

test("받은 링크 보관: 쓰면 읽히고, null이면 지우며, 없는 값은 null이다", () => {
  fakeSession();
  assert.equal(readIncoming(), null);
  writeIncoming({ kind: "daily", key: "2026-12-03" });
  assert.deepEqual(readIncoming(), { kind: "daily", key: "2026-12-03" });
  writeIncoming(null);
  assert.equal(readIncoming(), null);
});

test("sessionStorage가 막혀도 던지지 않는다(현재 페이지에서는 받을 수 있다)", () => {
  fakeSession({ throws: true });
  assert.doesNotThrow(() => writeIncoming({ kind: "daily", key: "2026-12-03" }));
  assert.equal(readIncoming(), null);
});
