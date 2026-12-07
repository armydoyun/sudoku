// 해법 학습 요약(설계 §7-2): 독립 성공·도움 받은 성공·익숙함 단계·저장 정규화
import assert from "node:assert/strict";
import test from "node:test";
import { isBackupKey, makeBackup, readBackup } from "../../js/core/backup.js";
import { createPractice, generatePractice } from "../../js/core/practice.js";
import {
  EXAMPLES_KEEP,
  exampleId,
  normalizeSkills,
  recordPractice,
  skillLevel,
  skillOf,
  skillsValue,
} from "../../js/core/skills.js";

const empty = () => normalizeSkills(null);
const win = (skills, over = {}) =>
  recordPractice(skills, { technique: "x-wing", example: "a", independent: true, at: 10, ...over });

test("처음에는 모두 0이고 연습함(기존 practiced)만으로는 독립 성공이 아니다", () => {
  const p = skillOf(empty(), "x-wing");
  assert.deepEqual(p, { assistedWins: 0, independentWins: 0, independentExamples: [] });
  assert.equal(skillLevel(false, p), "none");
  // 예전 practiced=true를 독립 성공 1회로 추정하지 않는다
  assert.equal(skillLevel(true, p), "practiced");
});

test("도움 받은 성공은 연습함, 독립 성공은 한 번이면 독립 성공 단계", () => {
  const assisted = win(empty(), { independent: false });
  assert.equal(skillOf(assisted, "x-wing").assistedWins, 1);
  assert.equal(skillOf(assisted, "x-wing").independentWins, 0);
  assert.equal(skillLevel(false, skillOf(assisted, "x-wing")), "practiced");
  const alone = win(assisted);
  assert.equal(skillOf(alone, "x-wing").independentWins, 1);
  assert.equal(skillLevel(true, skillOf(alone, "x-wing")), "independent");
});

test("같은 예제를 되풀이해도 익숙함이 되지 않고, 서로 다른 예제 3개에서 독립 성공해야 익숙함", () => {
  let s = empty();
  for (let i = 0; i < 6; i++) s = win(s, { example: "same", at: i + 1 });
  assert.equal(skillOf(s, "x-wing").independentWins, 6);
  assert.deepEqual(skillOf(s, "x-wing").independentExamples, ["same"]);
  assert.equal(skillLevel(true, skillOf(s, "x-wing")), "independent");
  s = win(s, { example: "b" });
  assert.equal(skillLevel(true, skillOf(s, "x-wing")), "independent");
  s = win(s, { example: "c" });
  assert.equal(skillLevel(true, skillOf(s, "x-wing")), "familiar");
});

test("서로 다른 예제 기억은 최근 것만 제한해 저장한다", () => {
  let s = empty();
  for (let i = 0; i < EXAMPLES_KEEP + 4; i++) s = win(s, { example: `e${i}` });
  assert.equal(skillOf(s, "x-wing").independentExamples.length, EXAMPLES_KEEP);
  assert.equal(skillOf(s, "x-wing").independentExamples.at(-1), `e${EXAMPLES_KEEP + 3}`);
});

test("모르는 해법은 기록하지 않고, 저장값은 읽을 때 바로잡는다", () => {
  const unknown = win(empty(), { technique: "no-such-technique" });
  assert.deepEqual(unknown, empty());
  const raw = {
    v: 1,
    items: {
      "x-wing": {
        assistedWins: -3,
        independentWins: "9",
        independentExamples: ["a", "a", 5, ""],
        lastIndependentAt: 7,
      },
      "no-such-technique": { independentWins: 4 },
      aic: null,
    },
  };
  const read = normalizeSkills(raw);
  assert.deepEqual(Object.keys(read.items), ["x-wing"]);
  assert.deepEqual(read.items["x-wing"], {
    assistedWins: 0,
    independentWins: 0,
    independentExamples: ["a"],
    lastIndependentAt: 7,
  });
  assert.deepEqual(normalizeSkills("깨진 값"), empty());
  assert.equal(skillsValue(empty()), null);
  assert.deepEqual(normalizeSkills(skillsValue(win(empty()))), win(empty()));
});

test("예제 ID는 같은 예제면 같고, 다른 예제·다른 해법이면 다르다", () => {
  const a = createPractice("x-wing", 0);
  const b = createPractice("x-wing", 1);
  const idA = exampleId("x-wing", a.puzzle, a.practiceCandidates);
  assert.equal(
    idA,
    exampleId("x-wing", createPractice("x-wing", 0).puzzle, createPractice("x-wing", 0).practiceCandidates)
  );
  assert.notEqual(idA, exampleId("x-wing", b.puzzle, b.practiceCandidates));
  assert.notEqual(idA, exampleId("swordfish", a.puzzle, a.practiceCandidates));
  const random = generatePractice("x-wing", 31337);
  assert.notEqual(idA, exampleId("x-wing", random.puzzle, random.practiceCandidates));
  assert.ok(idA.length < 12);
});

test("백업에 해법 학습 요약이 담기고 읽힌다(없는 예전 백업은 빈 요약)", () => {
  assert.equal(isBackupKey("sudoku.skills"), true);
  const value = skillsValue(win(empty()));
  const backup = makeBackup({ "sudoku.skills": value, "sudoku.records": { v: 1 } }, "2026-12-07T00:00:00.000Z");
  const check = readBackup(JSON.stringify(backup), ["easy"]);
  assert.equal(check.ok, true);
  assert.deepEqual(normalizeSkills(check.data["sudoku.skills"]), win(empty()));
  const old = readBackup(JSON.stringify(makeBackup({ "sudoku.records": { v: 1 } }, "2026-12-07T00:00:00.000Z")), [
    "easy",
  ]);
  assert.equal(old.ok, true);
  assert.deepEqual(normalizeSkills(old.data["sudoku.skills"]), empty());
});
