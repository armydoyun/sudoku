import assert from "node:assert/strict";
import { test } from "node:test";
import { checkedHead, displayHead, initialHead, planHead } from "../../js/app/save-head.js";
import { KEYS as K } from "../../js/app/storage.js";

const basis = () =>
  initialHead("epoch", { [K.current]: " {broken ", [K.settings]: "null", [K.unreadable]: "broken-list" });
const apply = (head, plan, seen = new Map()) => planHead(head, "A", "first", seen, plan, () => "recorded");
const failure = code => error => error.code === code;

test("보호된 원문과 삭제는 같은 쓰기 집합이며 취소·예외·충돌은 전부 버린다", () => {
  const head = basis();
  const plan = (read, quarantine) => {
    assert.equal(read(K.settings).state, "ok");
    assert.equal(read(K.settings).text, "null");
    assert.equal(read(K.history).state, "missing");
    quarantine(K.current, read(K.current).text, "practice");
    return { writes: { [K.settings]: null, [K.current]: { next: 1 } }, guard: [K.current], value: 42 };
  };
  assert.throws(() => apply(head, plan), failure("conflict"));
  assert.deepEqual(head, basis());
  const seen = new Map([[K.current, head.raw[K.current]]]);
  const next = apply(head, plan, seen);
  assert.equal(next.value, 42);
  assert.deepEqual(next.head.rev, { n: 1, tab: "A" });
  assert.deepEqual(next.head.receipt, { id: "first", outcome: "recorded" });
  assert.equal(next.head.raw[K.current], '{"next":1}');
  assert.ok(!Object.hasOwn(next.head.raw, K.settings));
  assert.deepEqual(JSON.parse(next.head.raw[K.unreadable]), [
    { key: K.unreadable, reason: "json", text: "broken-list" },
    { key: K.current, reason: "practice", text: " {broken " },
  ]);
  assert.deepEqual(checkedHead(next.head, "epoch"), next.head);
  assert.equal(
    apply(head, (read, keep) => {
      plan(read, keep);
      return null;
    }).head,
    head
  );
  assert.throws(
    () =>
      apply(head, (read, keep) => {
        plan(read, keep);
        throw Error("cancel");
      }),
    /cancel/
  );
  assert.equal(apply(next.head, () => ({ writes: { [K.current]: { next: 1 }, [K.settings]: null } })).head, next.head);
  assert.deepEqual(head, basis());
});
test("늦은 표시본·다른 탭 revision·epoch와 부분 손실을 구별한다", () => {
  const head = basis();
  const newer = apply(head, () => ({ writes: { [K.settings]: true } })).head;
  assert.equal(displayHead(newer, head), newer);
  assert.throws(() => displayHead(newer, { ...newer, rev: { n: 1, tab: "B" } }), failure("conflict"));
  assert.throws(() => checkedHead(newer, "old"), failure("epoch"));
  assert.throws(() => checkedHead(undefined, "epoch"), failure("missing-head"));
  for (const field of ["format", "epoch", "rev", "raw", "keys", "receipt"]) {
    const copy = { ...newer };
    delete copy[field];
    assert.throws(() => checkedHead(copy, "epoch"), failure("format"));
  }
  assert.throws(() => checkedHead({ ...head, raw: {} }, "epoch"), failure("partial-head"));
  assert.throws(() => checkedHead({ ...newer, rev: { n: -1, tab: "A" } }, "epoch"), failure("format"));
  assert.throws(() => apply(head, () => ({ writes: { "other-game.score": 42 } })), failure("format"));
});

test("R1 구조화 복제 원문 비교는 JSON에서 사라지거나 바뀌는 값도 거절한다", async () => {
  const { sameSnapshot } = await import("../../js/app/save-exact.js");
  const expected = { rev: { n: 0, tab: "" }, raw: { a: "0" }, keys: ["a"], receipt: null };
  assert.equal(sameSnapshot(structuredClone(expected), expected), true);
  for (const change of [
    { extra: undefined },
    { rev: { n: -0, tab: "" } },
    { raw: { a: "1" } },
    { keys: ["b"] },
    { receipt: NaN },
    { keys: Object.assign(["a"], { extra: undefined }) },
  ]) {
    assert.equal(sameSnapshot({ ...expected, ...change }, expected), false);
  }
  assert.equal(sameSnapshot(new Map(), {}), false);
});
