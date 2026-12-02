import test from "node:test";
import assert from "node:assert/strict";
import { applyHintStep, serializeGame, restoreGame, toggleNote } from "../../js/core/game.js";
import { createPractice, EXERCISES, practiceProgress, practiceScene } from "../../js/core/practice.js";
import { createGrid, digitsOf } from "../../js/core/logic/grid.js";
import { nextStep } from "../../js/core/logic/index.js";

for (const { id } of EXERCISES) {
  test(`해법 연습 ${id}: 시작하자마자 적용할 수 있고 해당 한 수만으로 완료된다`, () => {
    const game = createPractice(id);
    const scene = practiceScene(game);
    assert.equal(nextStep(createGrid(game.board))?.technique.id, id);
    assert.deepEqual(practiceProgress(game, scene), { complete: false, correction: null });
    for (const [cell, digit] of scene.step.placements) assert.equal(game.solution[cell], digit);
    for (const [cell, digit] of scene.step.eliminations) assert.notEqual(game.solution[cell], digit);
    applyHintStep(game, scene.step, scene.cands);
    assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
    assert.ok(game.board.includes(0));
  });
}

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
