// 새 해법 연습 판: 번호마다 다른 판, 늘 목표 해법을 쓸 수 있고, 틀린 확정·제거가 없으며, 그 한 수를 적용하면 완료한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { RARE_PRACTICE, generatePractice, practiceProgress, practiceScene } from "../../js/core/practice.js";
import {
  applyHintStep,
  logicalCandidates,
  noteRevision,
  restoreGame,
  serializeGame,
  undo,
} from "../../js/core/game.js";
import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID } from "../../js/core/logic/extended.js";
import { bit, createGrid } from "../../js/core/logic/grid.js";
import { solve } from "../../js/core/sudoku.js";

const SEEDS = [1, 77_777, 123_456_789];
const SINGLES = new Set(["full-house", "naked-single", "hidden-single"]);

for (const { id, tier } of ALL_TECHNIQUES) {
  test(`새 연습 판 ${id}: 번호마다 다른 판이고, 그 해법 한 수로 끝낼 수 있다`, () => {
    const boards = new Set();
    for (const seed of SEEDS) {
      const game = generatePractice(id, seed);
      assert.ok(game, `${id} #${seed}`);
      assert.deepEqual(generatePractice(id, seed)?.puzzle, game.puzzle, "같은 번호면 같은 판");
      boards.add(game.puzzle.join(""));
      // 해가 하나이고, 주어진 숫자는 정답과 같다
      assert.equal(solve(game.puzzle, { limit: 2 }).count, 1);
      game.puzzle.forEach((v, c) => v && assert.equal(v, game.solution[c]));
      const scene = practiceScene(game);
      assert.ok(scene, `${id} #${seed}: 목표 해법을 찾는다`);
      assert.equal(scene.step.technique, id);
      // 시작 후보: 규칙상 후보의 부분집합이고 정답 숫자는 남아 있다
      const ordinary = createGrid(game.puzzle).cands;
      scene.cands.forEach((mask, c) => {
        assert.equal(mask & ~ordinary[c], 0);
        if (!game.puzzle[c]) assert.ok(mask & bit(game.solution[c]), `${id} #${seed}: ${c}칸 정답 후보`);
      });
      for (const [cell, digit] of scene.step.placements) assert.equal(game.solution[cell], digit);
      for (const [cell, digit] of scene.step.eliminations) assert.notEqual(game.solution[cell], digit);
      assert.deepEqual(practiceProgress(game, scene), { complete: false, correction: null });
      // 시작 후보는 빈칸마다 메모로 적혀 있고, 목표 단계를 적용하면 완료 — 저장·복원해도 완료, 되돌리기 한 번이면 시작 상태
      assert.deepEqual(
        logicalCandidates(game).map((mask, c) => (game.board[c] ? 0 : mask)),
        scene.cands.map((mask, c) => (game.board[c] ? 0 : mask)),
        `${id} #${seed}: 시작 후보`
      );
      const start = noteRevision(game);
      applyHintStep(game, scene.step);
      assert.equal(practiceProgress(game, scene).complete, true, `${id} #${seed}: 목표 단계 적용`);
      const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(game))), [game.difficulty]);
      assert.ok(back && practiceProgress(back, scene).complete, `${id} #${seed}: 저장·복원 뒤`);
      undo(game);
      assert.equal(noteRevision(game), start, `${id} #${seed}: 되돌리기 한 번`);
      // 싱글이 아닌 해법은 싱글로는 더 풀 수 없는 순간이다(드문 해법의 예제 판은 빼고)
      if (tier > 1 && !RARE_PRACTICE.has(id)) {
        const grid = { values: game.puzzle.slice(), cands: scene.cands.slice() };
        for (const single of SINGLES) assert.equal(ALL_TECHNIQUE_BY_ID[single].find(grid), null, `${id}: ${single}`);
      }
    }
    assert.equal(boards.size, SEEDS.length, "번호가 다르면 다른 판");
  });
}
