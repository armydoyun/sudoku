// 해법 도감·해법 퀴즈: 요약은 모든 해법에, 퀴즈 보기는 맞는 것이 늘 하나
import { test } from "node:test";
import assert from "node:assert/strict";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../../js/core/glossary.js";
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

test("도감: 모든 해법에 한 줄 요약이 있고, 묶음마다 한 번씩만 나온다", () => {
  const ids = ALL_TECHNIQUES.map(t => t.id);
  assert.deepEqual(Object.keys(SUMMARY).sort(), [...ids].sort());
  for (const id of ids) assert.ok(SUMMARY[id].length > 20 && SUMMARY[id].length < 90, id);
  const grouped = GLOSSARY_GROUPS.flatMap(group => group.ids);
  assert.deepEqual([...grouped].sort(), [...ids].sort());
});

test("도감: 모든 해법에 이름의 뜻이 있다", () => {
  const ids = ALL_TECHNIQUES.map(t => t.id);
  assert.deepEqual(Object.keys(NAME_NOTE).sort(), [...ids].sort());
  for (const id of ids) assert.ok(NAME_NOTE[id].length > 20 && NAME_NOTE[id].length < 90, id);
});

test("퀴즈 한 판: 같은 시드면 같은 문제, 범위 안의 해법만, 열 문제", () => {
  for (const { value, ids } of QUIZ_LEVELS) {
    const round = quizRound(42, value);
    assert.equal(round.length, QUIZ_LENGTH);
    assert.deepEqual(round, quizRound(42, value));
    for (const { technique, seed } of round) {
      assert.ok(ids.includes(technique), technique);
      assert.ok(Number.isInteger(seed) && seed > 0);
    }
  }
  // 범위가 문제 수보다 작으면 한 바퀴 안에서는 겹치지 않는다
  const basic = quizRound(7, "basic").slice(0, QUIZ_LEVELS[0].ids.length);
  assert.equal(new Set(basic.map(q => q.technique)).size, basic.length);
  assert.equal(quizLevel("nope"), "basic");
  assert.equal(quizLevel("expert"), "expert");
});

test("퀴즈 문제: 해법마다 새로 만든 판 여러 개에서, 보기 넷 중 그 판에 쓸 수 있는 해법은 정답 하나뿐이다", () => {
  for (const { id } of ALL_TECHNIQUES) {
    const boards = new Set();
    for (const seed of [11, 2024, 99_991]) {
      const q = quizQuestion({ technique: id, seed }, seed);
      assert.ok(q, `${id} #${seed}`);
      boards.add(q.board.join(""));
      assert.equal(q.options.length, QUIZ_OPTIONS);
      assert.equal(new Set(q.options).size, QUIZ_OPTIONS);
      assert.ok(q.options.includes(id));
      // 복수 정답이 없다: 보이는 판·후보 그대로 보기마다 대어 보면 찾는 것은 정답뿐
      for (const option of q.options) {
        const found = ALL_TECHNIQUE_BY_ID[option].find({ values: q.board.slice(), cands: q.cands.slice() });
        assert.equal(Boolean(found), option === id, `${id} #${seed}: ${option}`);
      }
      assert.deepEqual(q, quizQuestion({ technique: id, seed }, seed), "같은 번호면 같은 문제");
    }
    assert.equal(boards.size, 3, `${id}: 문제마다 다른 판`);
  }
});

test("퀴즈 문제: 기초·중급 범위를 넘기면 오답 보기도 같은 범위 안에서 먼저 고른다", () => {
  const basicIds = new Set(QUIZ_LEVELS.find(l => l.value === "basic").ids);
  for (const technique of ["pointing", "claiming", "naked-pair", "hidden-pair"]) {
    const q = quizQuestion({ technique, seed: 101 }, 101, "basic");
    assert.ok(q, technique);
    for (const option of q.options) assert.ok(basicIds.has(option), `${technique}: 범위 밖 보기 ${option}`);
  }
});

test("점수 한 줄", () => {
  assert.match(quizVerdict(10, 10), /10문제 중 10개.*모두/);
  assert.match(quizVerdict(3, 10), /10문제 중 3개/);
});
