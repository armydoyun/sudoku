// 해법 도감·해법 퀴즈: 요약은 모든 해법에, 퀴즈 보기는 맞는 것이 늘 하나
import { test } from "node:test";
import assert from "node:assert/strict";
import { GLOSSARY_GROUPS, SUMMARY } from "../../js/core/glossary.js";
import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID } from "../../js/core/logic/extended.js";
import {
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_OPTIONS,
  quizLevel,
  quizQuestion,
  quizRound,
  quizVerdict,
} from "../../js/core/quiz.js";
import { PRACTICE_BOARDS } from "../../js/core/practice-boards.js";

test("도감: 모든 해법에 한 줄 요약이 있고, 묶음마다 한 번씩만 나온다", () => {
  const ids = ALL_TECHNIQUES.map(t => t.id);
  assert.deepEqual(Object.keys(SUMMARY).sort(), [...ids].sort());
  for (const id of ids) assert.ok(SUMMARY[id].length > 20 && SUMMARY[id].length < 90, id);
  const grouped = GLOSSARY_GROUPS.flatMap(group => group.ids);
  assert.deepEqual([...grouped].sort(), [...ids].sort());
});

test("퀴즈 한 판: 같은 시드면 같은 문제, 범위 안의 해법만, 열 문제", () => {
  for (const { value, ids } of QUIZ_LEVELS) {
    const round = quizRound(42, value);
    assert.equal(round.length, QUIZ_LENGTH);
    assert.deepEqual(round, quizRound(42, value));
    for (const { technique, sequence } of round) {
      assert.ok(ids.includes(technique), technique);
      assert.ok(sequence >= 0 && sequence < PRACTICE_BOARDS[technique].length * 9);
    }
  }
  // 범위가 문제 수보다 작으면 한 바퀴 안에서는 겹치지 않는다
  const basic = quizRound(7, "basic").slice(0, QUIZ_LEVELS[0].ids.length);
  assert.equal(new Set(basic.map(q => q.technique)).size, basic.length);
  assert.equal(quizLevel("nope"), "basic");
  assert.equal(quizLevel("expert"), "expert");
});

test("퀴즈 문제: 모든 해법의 첫 판에서 보기 넷 중 정답만 그 판에서 쓸 수 있다", () => {
  for (const { id } of ALL_TECHNIQUES) {
    const q = quizQuestion({ technique: id, sequence: 0 }, 11);
    assert.ok(q, id);
    assert.equal(q.options.length, QUIZ_OPTIONS);
    assert.equal(new Set(q.options).size, QUIZ_OPTIONS);
    assert.ok(q.options.includes(id));
    for (const option of q.options) {
      const found = ALL_TECHNIQUE_BY_ID[option].find({ values: q.board.slice(), cands: q.cands.slice() });
      assert.equal(Boolean(found), option === id, `${id}: ${option}`);
    }
    assert.deepEqual(q, quizQuestion({ technique: id, sequence: 0 }, 11));
  }
});

test("점수 한 줄", () => {
  assert.match(quizVerdict(10, 10), /10문제 중 10개.*모두/);
  assert.match(quizVerdict(3, 10), /10문제 중 3개/);
});
