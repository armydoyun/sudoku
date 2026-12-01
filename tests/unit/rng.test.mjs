import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, shuffle } from "../../js/core/rng.js";

test("같은 시드는 같은 수열을 만든다", () => {
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});

test("값은 [0, 1) 범위다", () => {
  const rng = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `${v}`);
  }
});

test("shuffle은 원본을 바꾸지 않고 같은 원소를 돌려준다", () => {
  const src = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const out = shuffle(src, createRng(1));
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([...out].sort(), src);
});
