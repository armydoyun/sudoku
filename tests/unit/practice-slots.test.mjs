// 학습 슬롯 정책(js/app/practice-slots.js): 일반 연습·튜토리얼 칸 분리 · 칸의 값 · 출처 · "끝냈다" 표시 · preserve=false 무부작용
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEYS } from "../../js/app/storage.js";
import { createStore } from "../../js/app/store.js";
import { createPracticeSlots, isPracticeMark, practiceKey, tutorialKey } from "../../js/app/practice-slots.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { createPractice } from "../../js/core/practice.js";
import { TUTORIAL, lessonExample } from "../../js/core/tutorial.js";

/** @param {Record<string, string>} [init] */
const setup = (init = {}) => {
  const data = new Map(Object.entries(init));
  const area = {
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void data.set(key, String(value)),
    removeItem: (/** @type {string} */ key) => void data.delete(key),
  };
  const store = createStore({ area, tab: "A" });
  const slots = createPracticeSlots({ store });
  const read = (/** @type {string} */ key) => store.read(key);
  return { data, store, slots, read };
};
const lesson = TUTORIAL[0];
const practiceGame = () => /** @type {import("../../js/core/game.js").Game} */ (createPractice(lesson.technique, 0));
const plainGame = () => createGame(5, "easy");
const unreadable = (/** @type {Map<string, string>} */ data) => JSON.parse(data.get(KEYS.unreadable) ?? "[]");

test("칸 이름: 일반 판은 현재 칸, 해법 연습은 그 해법의 칸, 튜토리얼 단계는 단계의 칸 — 서로 다르다", () => {
  const { slots } = setup();
  const plain = plainGame();
  const practice = practiceGame();
  const stepGame = practiceGame();
  slots.setOrigin(stepGame, { kind: "tutorial", step: lesson.id });
  assert.equal(slots.slotKey(plain), KEYS.current);
  assert.equal(slots.slotKey(practice), practiceKey(lesson.technique));
  assert.equal(slots.slotKey(stepGame), tutorialKey(lesson.id));
  assert.notEqual(slots.slotKey(practice), slots.slotKey(stepGame));
  assert.equal(slots.lessonOf(plain), -1);
  assert.equal(slots.lessonOf(practice), -1);
  assert.equal(slots.lessonOf(stepGame), 0);
  // 튜토리얼이 아닌 출처(코스·도감·퀴즈)는 일반 연습 칸이다
  const fromCourse = practiceGame();
  slots.setOrigin(fromCourse, { kind: "course", stage: 1 });
  assert.equal(slots.slotKey(fromCourse), practiceKey(lesson.technique));
});

test("출처는 판 객체마다 따로 기억한다: 같은 번호의 다른 객체와 섞이지 않는다", () => {
  const { slots } = setup();
  const a = practiceGame();
  const b = practiceGame();
  assert.equal(slots.originOf(a), undefined);
  const origin = { kind: /** @type {const} */ ("glossary") };
  slots.setOrigin(a, origin);
  assert.equal(slots.originOf(a), origin, "같은 객체를 돌려준다(복사하지 않는다)");
  assert.equal(slots.originOf(b), undefined);
  // 두 번째 조립(다른 저장 세션)의 출처 기억은 첫째와 분리된다
  assert.equal(setup().slots.originOf(a), undefined);
});

test("칸의 값: 일반 판은 저장본 그대로, 해법 연습은 끝냈다 표시·출처, 튜토리얼은 예제 식별자·출처", () => {
  const { slots } = setup({ [practiceKey(lesson.technique)]: JSON.stringify({ next: 1, practiced: true }) });
  const plain = plainGame();
  assert.deepEqual(slots.slotValue(plain), serializeGame(plain));

  const practice = practiceGame();
  assert.deepEqual(slots.slotValue(practice), { ...serializeGame(practice), practiced: true });
  slots.setOrigin(practice, { kind: "quiz", round: "r1" });
  assert.deepEqual(slots.slotValue(practice), {
    ...serializeGame(practice),
    practiced: true,
    origin: { kind: "quiz", round: "r1" },
  });

  const stepGame = practiceGame();
  const origin = { kind: /** @type {const} */ ("tutorial"), step: lesson.id };
  slots.setOrigin(stepGame, origin);
  assert.deepEqual(slots.slotValue(stepGame), { ...serializeGame(stepGame), example: lessonExample(lesson), origin });
});

test("practiced: 끝냈다 표시와 예전 저장(next·seed 1 이상)을 읽는다", () => {
  const key = (/** @type {string} */ id) => practiceKey(id);
  const { slots } = setup({
    [key("a")]: JSON.stringify({ next: 0, practiced: true }),
    [key("b")]: JSON.stringify({ next: 3, practiced: false }),
    [key("c")]: JSON.stringify({ next: 2 }),
    [key("d")]: JSON.stringify({ seed: 1 }),
    [key("e")]: JSON.stringify({ seed: 0 }),
    [key("f")]: "not json",
  });
  assert.deepEqual(["a", "b", "c", "d", "e", "f", "none"].map(slots.practiced), [
    true,
    false,
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("isPracticeMark: next·practiced·seed만 가진 값이 표시다(판·배열·빈 값은 아니다)", () => {
  assert.equal(isPracticeMark({ next: 1, practiced: true }), true);
  assert.equal(isPracticeMark({ seed: 2 }), true);
  assert.equal(isPracticeMark({ next: 1, extra: 1 }), false);
  assert.equal(isPracticeMark([]), false);
  assert.equal(isPracticeMark(null), false);
  assert.equal(isPracticeMark(serializeGame(practiceGame())), false);
});

test("keepSlotText: 읽지 못한 칸 원문은 남기고, 표시·판·빈 칸은 건드리지 않으며, 못 남기면 멈춘다", () => {
  const { data, store, slots, read } = setup({
    [practiceKey("bad")]: '{"v":99,"future":true}',
    [practiceKey("mark")]: JSON.stringify({ next: 1, practiced: true }),
    [practiceKey("game")]: JSON.stringify(serializeGame(practiceGame())),
  });
  for (const id of ["mark", "game", "empty"]) slots.keepSlotText(practiceKey(id), read(practiceKey(id)));
  assert.equal(data.has(KEYS.unreadable), false);
  assert.equal(store.quarantined, 0);
  slots.keepSlotText(practiceKey("bad"), read(practiceKey("bad")));
  assert.deepEqual(
    unreadable(data).map((/** @type {Record<string, string>} */ e) => [e.key, e.reason, e.text]),
    [[practiceKey("bad"), "practice", '{"v":99,"future":true}']]
  );
  // 못 남기면 덮어쓰기를 멈춘다
  const blocked = createStore({
    area: {
      getItem: key => (key === practiceKey("bad") ? '{"v":99}' : null),
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    },
    tab: "B",
  });
  const p = createPracticeSlots({ store: blocked });
  assert.throws(() => p.keepSlotText(practiceKey("bad"), blocked.read(practiceKey("bad"))), /unsafe/);
});

test("markPracticed: 푸는 중인 판·다음 예제 번호는 그대로 두고 끝냈다만 더한다", () => {
  const game = serializeGame(practiceGame());
  const { slots, read } = setup({
    [practiceKey("saved")]: JSON.stringify(game),
    [practiceKey("mark")]: JSON.stringify({ next: 4 }),
    [practiceKey("legacy")]: JSON.stringify({ seed: 3 }),
    [practiceKey("done")]: JSON.stringify({ next: 9, practiced: true }),
  });
  /** @type {Record<string, unknown>} */
  const writes = {};
  for (const id of ["saved", "mark", "legacy", "done", "fresh"]) slots.markPracticed(read, writes, id);
  assert.deepEqual(writes, {
    [practiceKey("saved")]: { ...game, practiced: true },
    [practiceKey("mark")]: { next: 4, practiced: true },
    [practiceKey("legacy")]: { next: 3, practiced: true },
    [practiceKey("fresh")]: { next: 0, practiced: true },
  });
  assert.equal(practiceKey("done") in writes, false, "이미 적혀 있으면 쓰지 않는다");
});

test("markPracticed: preserve=false(백업 재생)는 같은 쓰기 계획을 내되 읽지 못한 원문을 남기지 않는다", () => {
  const bad = { [practiceKey("bad")]: '{"v":99,"future":true}' };
  const kept = setup(bad);
  /** @type {Record<string, unknown>} */
  const keptWrites = {};
  kept.slots.markPracticed(kept.read, keptWrites, "bad");
  assert.equal(unreadable(kept.data).length, 1, "preserve=true는 원문을 남긴다");

  const replay = setup(bad);
  /** @type {Record<string, unknown>} */
  const replayWrites = {};
  replay.slots.markPracticed(replay.read, replayWrites, "bad", false);
  assert.equal(replay.data.has(KEYS.unreadable), false, "preserve=false는 부수 효과가 없다");
  assert.equal(replay.store.quarantined, 0);
  assert.deepEqual(replayWrites, keptWrites, "쓰기 계획은 같다");
  assert.deepEqual(replayWrites, { [practiceKey("bad")]: { next: 0, practiced: true } });
});
