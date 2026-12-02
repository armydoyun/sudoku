import test from "node:test";
import assert from "node:assert/strict";
import { applyHintStep, serializeGame, restoreGame, toggleNote } from "../../js/core/game.js";
import { createPractice, practiceProgress, practiceScene } from "../../js/core/practice.js";
import { PRACTICE_BOARDS } from "../../js/core/practice-boards.js";
import { bit, createGrid, digitsOf } from "../../js/core/logic/grid.js";
import { TECHNIQUES } from "../../js/core/logic/index.js";
import { explainStep } from "../../js/core/hint-explanation.js";

for (const { id } of TECHNIQUES) {
  test(`해법 연습 ${id}: 원본 4판과 숫자 변형을 모두 한 수로 끝낼 수 있다`, () => {
    const originals = PRACTICE_BOARDS[id];
    assert.equal(originals.length, 4);
    const layouts = new Set();
    const boards = new Set();
    for (let sequence = 0; sequence < originals.length * 9; sequence++) {
      const game = createPractice(id, sequence);
      assert.ok(game, `${id} #${sequence}`);
      boards.add(game.puzzle.join(""));
      if (sequence < originals.length) layouts.add(game.puzzle.map(Boolean).join(","));
      const scene = practiceScene(game);
      assert.equal(scene.step.technique, id);
      const ordinary = createGrid(game.puzzle).cands;
      assert.ok(
        scene.cands.every((mask, c) => (mask & ~ordinary[c]) === 0 && (game.puzzle[c] || mask & bit(game.solution[c])))
      );
      assert.deepEqual(practiceProgress(game, scene), { complete: false, correction: null });
      for (const [cell, digit] of scene.step.placements) assert.equal(game.solution[cell], digit);
      for (const [cell, digit] of scene.step.eliminations) assert.notEqual(game.solution[cell], digit);
      if (sequence < originals.length) assert.ok(explainStep(scene, game.board).length >= 3);
      applyHintStep(game, scene.step, scene.cands);
      assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
      assert.ok(game.board.includes(0));
    }
    assert.equal(layouts.size, originals.length);
    assert.equal(boards.size, originals.length * 9);
  });
}

test("정리된 시작 후보와 진행 메모가 따로 복원된다", () => {
  const game = createPractice("jellyfish", 4);
  const scene = practiceScene(game);
  assert.ok(game.practiceCandidates);
  const [[cell, digit]] = scene.step.eliminations;
  toggleNote(game, cell, digit);
  const restored = restoreGame(serializeGame(game), [game.difficulty]);
  assert.equal(restored.seed, 4);
  assert.deepEqual(restored.notes, game.notes);
  assert.deepEqual(practiceScene(restored), scene);
  assert.notEqual(restored.notes[cell], scene.cands[cell]);
});

test("후보 제거 연습은 목표 후보와 함께 다른 후보를 지우면 완료하지 않는다", () => {
  const game = createPractice("x-wing");
  const scene = practiceScene(game);
  const [[cell, digit]] = scene.step.eliminations;
  const other = digitsOf(game.notes[cell]).find(candidate => candidate !== digit);
  toggleNote(game, cell, other);
  applyHintStep(game, scene.step, scene.cands);
  const restored = restoreGame(serializeGame(game), ["hard"]);
  assert.equal(restored.practice, "x-wing");
  assert.deepEqual(practiceProgress(restored, scene), {
    complete: false,
    correction: { kind: "notes", cells: [cell] },
  });
  toggleNote(restored, cell, other);
  assert.deepEqual(practiceProgress(restored, scene), { complete: true, correction: null });
});
