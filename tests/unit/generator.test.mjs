// 생성기: 같은 번호·난이도면 같은 퍼즐, 해는 하나, 난이도는 꼭 필요한 해법의 등급과 같다
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle } from "../../js/core/generator.js";
import { LEVEL_TIER, LEVELS } from "../../js/core/difficulty.js";
import { solve } from "../../js/core/sudoku.js";
import { solveLogically } from "../../js/core/logic/index.js";

const STEP_RANGES = {
  medium: [1, 2],
  "medium-plus": [3, Infinity],
  hard: [1, 1],
  "hard-plus": [2, Infinity],
  expert: [1, 2],
  "expert-plus": [3, Infinity],
};
for (const level of LEVELS) {
  test(`${level}: 해가 하나이고, ${LEVEL_TIER[level]}등급 해법이 꼭 필요하며, 그보다 어려운 해법은 필요 없다`, () => {
    for (const seed of [1, 4242, 987654321]) {
      const { puzzle, solution, rating } = generatePuzzle(seed, level);
      const check = solve(puzzle, { limit: 2 });
      assert.equal(check.count, 1, `${level} ${seed}: 해가 하나`);
      assert.deepEqual(check.solution, solution);
      puzzle.forEach((d, i) => d && assert.equal(d, solution[i]));
      const full = solveLogically(puzzle);
      assert.equal(full.solved, true, "논리만으로 풀린다");
      assert.equal(full.tier, LEVEL_TIER[level]);
      assert.equal(rating.tier, LEVEL_TIER[level]);
      assert.equal(rating.score, full.score);
      assert.equal(rating.hardCount, full.hardCount, "가장 어려운 등급의 해법이 필요한 횟수");
      assert.ok(rating.hardCount >= 1);
      if (LEVEL_TIER[level] > 1)
        assert.equal(
          solveLogically(puzzle, { maxTier: /** @type {1|2|3} */ (LEVEL_TIER[level] - 1) }).solved,
          false,
          "한 등급 낮은 해법만으로는 안 풀린다"
        );
      const clues = puzzle.filter(Boolean).length;
      if (level === "intro") assert.ok(clues >= 42);
      else if (level === "easy") assert.ok(clues >= 34 && clues < 42);
      else {
        const [min, max] = STEP_RANGES[level];
        assert.ok(full.hardCount >= min && full.hardCount <= max, `${level} ${seed}: ${full.hardCount}수`);
        if (full.tier === 2) assert.ok(clues >= 28);
      }
    }
  });
}

test("같은 번호·난이도면 같은 퍼즐, 번호나 난이도가 다르면 다른 퍼즐", () => {
  assert.deepEqual(generatePuzzle(77, "hard"), generatePuzzle(77, "hard"));
  assert.notDeepEqual(generatePuzzle(77, "hard").puzzle, generatePuzzle(78, "hard").puzzle);
  assert.notDeepEqual(generatePuzzle(77, "hard").puzzle, generatePuzzle(77, "hard-plus").puzzle);
});
