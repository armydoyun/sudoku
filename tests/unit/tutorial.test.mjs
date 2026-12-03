// 따라 하며 배우기: 단계마다 해법 연습 판이 있고, 진행은 끝낸 연습으로 센다
import { test } from "node:test";
import assert from "node:assert/strict";
import { TUTORIAL, tutorialProgress } from "../../js/core/tutorial.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";

test("단계마다 해법 연습 판과 안내가 있다", () => {
  assert.equal(TUTORIAL.length, 4);
  for (const lesson of TUTORIAL) {
    const game = createPractice(lesson.technique, 0);
    assert.ok(game && practiceScene(game), lesson.technique);
    assert.ok(lesson.title && lesson.desc && lesson.guide.length > 40, lesson.technique);
  }
  assert.equal(new Set(TUTORIAL.map(lesson => lesson.technique)).size, TUTORIAL.length);
});

test("진행: 끝낸 단계 수와 아직 안 한 첫 단계", () => {
  assert.deepEqual(
    tutorialProgress(() => false),
    { done: [false, false, false, false], count: 0, next: 0 }
  );
  const first = TUTORIAL[0].technique;
  const third = TUTORIAL[2].technique;
  assert.deepEqual(
    tutorialProgress(id => id === first || id === third),
    { done: [true, false, true, false], count: 2, next: 1 }
  );
  assert.deepEqual(tutorialProgress(() => true).next, 0);
});
