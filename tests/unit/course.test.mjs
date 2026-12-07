// 단계별 코스: 구성, 퍼즐 단계 알아보기, 진행과 열림
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COURSE,
  COURSE_CHAPTERS,
  COURSE_INTRO,
  courseProgress,
  coursePuzzleIndex,
  isCourseGame,
  markCourse,
  normalizeCourse,
} from "../../js/core/course.js";
import { ALL_TECHNIQUE_BY_ID } from "../../js/core/logic/extended.js";
import { LEVELS } from "../../js/core/difficulty.js";

test("코스는 50단계, 장마다 해법 연습 다음 그 난이도 퍼즐, 번호는 모두 다르다", () => {
  assert.equal(COURSE.length, 50);
  assert.deepEqual(COURSE_CHAPTERS, LEVELS);
  const seeds = new Set();
  let chapter = 0;
  let puzzleSeen = false;
  for (const stage of COURSE) {
    if (stage.chapter !== chapter) {
      assert.equal(stage.chapter, chapter + 1);
      chapter = stage.chapter;
      puzzleSeen = false;
    }
    if (stage.kind === "practice") {
      assert.ok(ALL_TECHNIQUE_BY_ID[stage.technique], stage.technique);
      assert.equal(puzzleSeen, false, "해법 연습은 그 장의 퍼즐보다 먼저");
    } else {
      assert.equal(stage.difficulty, COURSE_CHAPTERS[stage.chapter]);
      seeds.add(stage.seed);
      puzzleSeen = true;
    }
  }
  assert.equal(seeds.size, COURSE.filter(stage => stage.kind === "puzzle").length);
});

test("퍼즐 단계는 번호와 난이도로 알아본다", () => {
  const index = COURSE.findIndex(stage => stage.kind === "puzzle" && stage.difficulty === "hard");
  const stage = COURSE[index];
  assert.ok(stage.kind === "puzzle");
  assert.equal(coursePuzzleIndex({ difficulty: "hard", seed: stage.seed }), index);
  assert.equal(coursePuzzleIndex({ difficulty: "medium", seed: stage.seed }), null);
  assert.equal(coursePuzzleIndex({ difficulty: "hard", seed: 1 }), null);
});

test("이 판이 그 코스 단계인가: 연습 단계는 그 해법, 퍼즐 단계는 같은 번호·난이도의 일반 판만", () => {
  const practice = COURSE.findIndex(s => s.kind === "practice");
  const puzzle = COURSE.findIndex(s => s.kind === "puzzle");
  const p = /** @type {any} */ (COURSE[practice]);
  const q = /** @type {any} */ (COURSE[puzzle]);
  assert.equal(isCourseGame(practice, { practice: p.technique, difficulty: "easy", seed: 1 }), true);
  assert.equal(isCourseGame(practice, { practice: "x-wing-not", difficulty: "easy", seed: 1 }), false);
  const game = { difficulty: q.difficulty, seed: q.seed };
  assert.equal(isCourseGame(puzzle, game), true);
  assert.equal(isCourseGame(puzzle, { ...game, daily: "2026-12-06" }), false, "오늘의 퍼즐은 코스가 아니다");
  assert.equal(isCourseGame(puzzle, { ...game, custom: true }), false);
  assert.equal(isCourseGame(puzzle, { ...game, seed: q.seed + 1 }), false);
  assert.equal(isCourseGame(COURSE.length, game), false, "없는 단계");
});

test("진행: 앞 단계를 다 끝내야 다음이 열리고, 해법 연습 단계는 연습 진행으로 센다", () => {
  const none = courseProgress(normalizeCourse(null), () => false);
  assert.equal(none.count, 0);
  assert.equal(none.open, 0);
  let course = normalizeCourse({ done: [0, 1, 2, 3, 3, 4, 99, "x"] });
  // 4번(0부터)은 해법 연습 단계라 저장 목록에서는 버린다
  assert.deepEqual(course.done, [0, 1, 2, 3]);
  assert.equal(courseProgress(course, () => false).open, 4);
  const practiced = (/** @type {string} */ id) => id === "hidden-single";
  assert.equal(courseProgress(course, practiced).open, 5);
  course = markCourse(course, 6);
  // 5번을 건너뛰고 6번을 끝내도 열린 단계는 5번
  assert.equal(courseProgress(course, practiced).open, 5);
  assert.equal(courseProgress(course, practiced).count, 6);
  assert.equal(markCourse(course, 6), course);
  const all = courseProgress({ done: COURSE.flatMap((s, i) => (s.kind === "puzzle" ? [i] : [])) }, () => true);
  assert.equal(all.count, COURSE.length);
  assert.equal(all.open, COURSE.length - 1);
});

test("해법 익히기 단계마다 도입 설명: 찾을 모양·이유·주의 세 줄, 이번 판의 칸·숫자는 말하지 않는다", () => {
  const order = COURSE.flatMap(stage => (stage.kind === "practice" ? [stage.technique] : []));
  assert.deepEqual(Object.keys(COURSE_INTRO).sort(), [...order].sort());
  for (const id of order) {
    const lines = COURSE_INTRO[id].split("\n");
    assert.equal(lines.length, 3, id);
    for (const line of lines) assert.ok(line.length >= 30 && line.length <= 140, `${id}: ${line.length}자`);
    // 판마다 다른 연습 판에 두루 맞게: 칸 이름(3행 5열, r3c5)이나 특정 숫자를 넣지 않는다(1–9, N+1은 규칙)
    assert.doesNotMatch(COURSE_INTRO[id], /[1-9]\s*행|[1-9]\s*열|r[1-9]c[1-9]/, id);
    assert.doesNotMatch(COURSE_INTRO[id].replace(/1–9|N\+1/g, ""), /[0-9]/, id);
  }
  // 처음 쓰는 말은 코스에서 처음 나오는 단계에서 풀어 쓴다(앞 단계에서 설명 없이 쓰지 않는다)
  for (const [term, defined] of /** @type {const} */ ([
    [/후보/, "hidden-single"],
    [/단위/, "naked-pair"],
    [/서로 보|보는 칸|모두 보/, "skyscraper"],
    [/강한 링크|약한 링크/, "x-chain"],
    [/지느러미/, "finned-x-wing"],
    [/ALS/, "als-xz"],
  ]))
    assert.equal(
      order.find(id => term.test(COURSE_INTRO[id])),
      defined,
      String(term)
    );
});
