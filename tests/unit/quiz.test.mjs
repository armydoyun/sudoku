// 해법 도감·해법 퀴즈: 요약은 모든 해법에, 퀴즈 보기는 맞는 것이 늘 하나
import { test } from "node:test";
import assert from "node:assert/strict";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../../js/core/glossary.js";
import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "../../js/core/logic/extended.js";
import { createRng } from "../../js/core/rng.js";
import { solve } from "../../js/core/sudoku.js";
import {
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_LOOKALIKES,
  QUIZ_OPTIONS,
  pickDistractors,
  quizLevel,
  quizQuestion,
  quizRound,
  quizVerdict,
  stepOn,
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

test("퀴즈 문제: 풀이기의 탐색 한도 밖에서 성립하는 해법도 오답 보기로 내지 않는다", () => {
  /** @type {Array<[string, number, import("../../js/core/quiz.js").QuizLevel, string]>} 정답, 번호, 범위, 예전에 오답으로 나오던 해법 */
  const cases = [
    ["forcing-net", 2, "expert", "forcing-chain"], // 싱글 16수를 넘겨야 모순에 닿는다
    ["forcing-net", 10, "expert", "forcing-chain"],
    ["two-string-kite", 6, "advanced", "simple-colors"], // 강한 링크 두 개짜리 무리
    ["two-string-kite", 26, "advanced", "simple-colors"], // 세 칸 무리의 색 겹침
    ["jellyfish", 26, "advanced", "two-string-kite"], // 반대쪽 끝도 같은 상자
    ["finned-x-wing", 16, "expert", "franken-swordfish"], // 덮개 셋이 모두 기준 상자를 지난다
    ["unique-rectangle-4", 13, "expert", "unique-rectangle-3"], // 지붕 밖 네 칸
    ["unique-rectangle-1", 3, "all", "hidden-rectangle"], // 세 모서리가 두 숫자뿐
    ["sue-de-coq", 11, "expert", "3d-medusa"], // 단위에서 숫자 자리가 모두 사라진다
    ["x-chain", 14, "expert", "sue-de-coq"], // 바깥 묶음이 ALS가 아니다
  ];
  for (const [technique, n, level, wrong] of cases) {
    const label = `${technique} #${n}: ${wrong}`;
    const q = quizQuestion({ technique, seed: n * 7919 + 1 }, n, level);
    assert.ok(q, label);
    const grid = () => ({ values: q.board.slice(), cands: q.cands.slice() });
    assert.equal(ALL_TECHNIQUE_BY_ID[wrong].find(grid()), null, `${label} — 풀이기는 찾지 못하는 판`);
    // 정의대로 성립하는 한 수가 있고, 정답 숫자를 지우지 않는다
    const step = stepOn(wrong, grid());
    assert.ok(step?.eliminations.length, `${label} — 성립하는 한 수`);
    const { solution } = solve(q.board);
    for (const [cell, digit] of step.eliminations) {
      assert.ok(q.cands[cell] & (1 << (digit - 1)), label);
      assert.notEqual(solution[cell], digit, label);
    }
    assert.ok(!q.options.includes(wrong), `${label} — 오답 보기에 있다`);
  }
});

test("넓은 판정(stepOn): 여러 판에서 찾은 한 수가 정답 숫자를 지우지 않는다", () => {
  let found = 0;
  for (const id of ALL_TECHNIQUES.filter(t => t.tier >= 3).map(t => t.id)) {
    const q = quizQuestion({ technique: id, seed: 4242 }, 4242, "all");
    const { solution } = solve(q.board);
    for (const { id: other, find } of ALL_TECHNIQUES) {
      const grid = { values: q.board.slice(), cands: q.cands.slice() };
      if (find(grid)) continue;
      const step = stepOn(other, grid);
      if (!step) continue;
      found++;
      for (const [cell, digit] of step.eliminations) assert.notEqual(solution[cell], digit, `${id} 판의 ${other}`);
    }
  }
  assert.ok(found >= 20, `${found}`);
});

test("퀴즈 문제: 기초·중급 범위를 넘기면 오답 보기도 같은 범위 안에서 먼저 고른다", () => {
  const basicIds = new Set(QUIZ_LEVELS.find(l => l.value === "basic").ids);
  for (const technique of ["pointing", "claiming", "naked-pair", "hidden-pair"]) {
    const q = quizQuestion({ technique, seed: 101 }, 101, "basic");
    assert.ok(q, technique);
    for (const option of q.options) assert.ok(basicIds.has(option), `${technique}: 범위 밖 보기 ${option}`);
  }
});

const scopeOf = level => new Set(QUIZ_LEVELS.find(l => l.value === level).ids);
const tierOf = id => ALL_TECHNIQUE_BY_ID[id].tier;
const related = (a, b) => QUIZ_LOOKALIKES.some(group => group.includes(a) && group.includes(b));
const none = () => false;
/** 같은 등급(범위 안)이 셋 이상이면 같은 등급만, 모자라면 한 등급 차이까지 */
const tierGapOk = (answer, id, scope) => {
  const same = ALL_TECHNIQUES.filter(t => t.id !== answer && t.tier === tierOf(answer) && (!scope || scope.has(t.id)));
  const gap = Math.abs(tierOf(id) - tierOf(answer));
  return same.length >= QUIZ_OPTIONS - 1 ? gap === 0 : gap <= 1;
};

test("헷갈리는 해법 묶음: 있는 해법만, 해법마다 닮은 해법이 하나 이상", () => {
  const ids = new Set(ALL_TECHNIQUES.map(t => t.id));
  for (const group of QUIZ_LOOKALIKES) {
    assert.ok(group.length >= 2, group.join());
    assert.equal(new Set(group).size, group.length, group.join());
    for (const id of group) assert.ok(ids.has(id), id);
  }
  for (const id of ids)
    assert.ok(
      ALL_TECHNIQUES.some(t => t.id !== id && related(id, t.id)),
      `${id}: 닮은 해법 없음`
    );
});

test("오답 고르기: 막는 해법이 없으면 범위 안·같은 등급에서 닮은 해법부터", () => {
  /** @type {Array<[string, string, string[]]>} 정답, 범위, 반드시 들어갈 닮은 해법 */
  const cases = [
    ["naked-pair", "basic", ["hidden-pair", "naked-triple"]],
    ["hidden-pair", "basic", ["naked-pair", "hidden-triple"]],
    ["pointing", "basic", ["claiming"]],
    ["hidden-single", "basic", ["naked-single", "full-house"]],
    ["x-wing", "advanced", ["swordfish", "jellyfish", "skyscraper"]],
    ["xy-wing", "advanced", ["xyz-wing", "w-wing"]],
    ["finned-x-wing", "expert", ["sashimi-x-wing"]],
    ["x-chain", "expert", ["xy-chain", "aic"]],
  ];
  for (const [answer, level, expected] of cases)
    for (const seed of [1, 2, 3, 4, 5]) {
      const wrong = pickDistractors(answer, none, createRng(seed), level);
      assert.equal(wrong.length, QUIZ_OPTIONS - 1);
      const scope = scopeOf(level);
      for (const id of wrong) {
        assert.ok(scope.has(id), `${answer}/${level}: 범위 밖 ${id}`);
        assert.ok(tierGapOk(answer, id, scope), `${answer}/${level}: 등급이 먼 ${id}`);
      }
      for (const id of expected) assert.ok(wrong.includes(id), `${answer}/${level} #${seed}: ${id} 없음 (${wrong})`);
      // 닮은 해법이 셋 이상이면 셋 모두 닮은 해법
      const near = ALL_TECHNIQUES.filter(
        t => t.id !== answer && scope.has(t.id) && t.tier === tierOf(answer) && related(answer, t.id)
      );
      if (near.length >= QUIZ_OPTIONS - 1)
        assert.ok(
          wrong.every(id => related(answer, id)),
          `${answer}: ${wrong}`
        );
    }
});

test("오답 고르기: 범위를 정하지 않아도(모두) 정답과 같은 등급에서, 기본 해법 문제에는 기본 해법부터", () => {
  for (const { id } of ALL_TECHNIQUES)
    for (const level of [undefined, "all"]) {
      const wrong = pickDistractors(id, none, createRng(7), level);
      for (const w of wrong) {
        assert.ok(tierGapOk(id, w, null), `${id}: ${w}`);
        // 같은 등급의 같은 종류(기본·확장)가 셋 이상이면 그것만 — 다만 닮은 확장 해법(Swordfish ↔ 프랑켄)은 앞선다
        const sameKind = ALL_TECHNIQUES.filter(
          t => t.id !== id && t.tier === tierOf(id) && HINT_ONLY_IDS.has(t.id) === HINT_ONLY_IDS.has(id)
        );
        if (sameKind.length >= QUIZ_OPTIONS - 1 && !related(id, w))
          assert.equal(HINT_ONLY_IDS.has(w), HINT_ONLY_IDS.has(id), `${id}: ${w}`);
      }
    }
});

test("오답 고르기: 범위 안 후보가 판에서 모두 막히면 한 등급씩만 넓히고, 확장·전문가 해법은 마지막", () => {
  // 기초·중급: 풀 하우스 판처럼 등급 1–2가 모두 쓰이는 판 → 고급(등급 3)의 기본 해법으로만 넓힌다
  const basic = scopeOf("basic");
  for (const seed of [1, 2, 3, 4, 5]) {
    const wrong = pickDistractors("full-house", id => basic.has(id), createRng(seed), "basic");
    assert.equal(wrong.length, QUIZ_OPTIONS - 1);
    for (const id of wrong) {
      assert.equal(tierOf(id), 3, id);
      assert.ok(!HINT_ONLY_IDS.has(id), `확장 해법 ${id}`);
    }
  }
  // 범위 안이 하나만 남으면 그 하나를 먼저 쓰고 나머지만 넓힌다
  const left = "claiming";
  const wrong = pickDistractors("pointing", id => basic.has(id) && id !== left, createRng(9), "basic");
  assert.ok(wrong.includes(left));
  for (const id of wrong) assert.ok(id === left || tierOf(id) === 3, id);
  // 고급: 범위 안이 모두 막히면 같은 등급의 확장 해법(닮은 것부터) → 전문가 해법은 끼지 않는다
  const advanced = scopeOf("advanced");
  const fish = pickDistractors("x-wing", id => advanced.has(id), createRng(3), "advanced");
  for (const id of fish) assert.equal(tierOf(id), 3, id);
  assert.ok(
    fish.every(id => related("x-wing", id)),
    `${fish}`
  );
});

test("퀴즈 문제(실제 판): 기초·중급과 고급에서 오답은 범위 바로 옆 등급까지만, 확장 해법은 없다", () => {
  for (const level of ["basic", "advanced"]) {
    const scope = scopeOf(level);
    const tiers = [...scope].map(tierOf);
    const [lo, hi] = [Math.min(...tiers), Math.max(...tiers)];
    for (const technique of scope) {
      const q = quizQuestion({ technique, seed: 11 }, 11, level);
      assert.ok(q, technique);
      for (const id of q.options) {
        assert.ok(tierOf(id) >= lo - 1 && tierOf(id) <= hi + 1, `${level}/${technique}: ${id}`);
        assert.ok(!HINT_ONLY_IDS.has(id), `${level}/${technique}: 확장 해법 ${id}`);
      }
    }
  }
});

test("점수 한 줄", () => {
  assert.match(quizVerdict(10, 10), /10문제 중 10개.*모두/);
  assert.match(quizVerdict(3, 10), /10문제 중 3개/);
});
