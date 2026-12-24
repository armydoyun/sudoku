// 후보 제거 연습의 두 자리 조합: 목표 해법의 서로 다른 한 수에서 후보를 하나씩 골라 지워도 오류로 보지 않는다.
// 기대값은 해법 찾기(find)가 시작 판에서 내놓는 모든 한 수를 따로 모아 만든다(practiceProgress의 판정과 다른 길).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createPractice,
  generatePractice,
  practiceProgress,
  practiceScene,
  repairPracticeNotes,
} from "../../js/core/practice.js";
import { toggleNote, undo } from "../../js/core/game.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { bit, digitsOf } from "../../js/core/logic/grid.js";

/** 원본 4판에 갈라진 조합이 없는 해법에 더하는 새 연습 판 번호 */
const EXTRA_SEEDS = {
  claiming: [1, 2],
  "hidden-pair": [2, 5],
  "hidden-triple": [5, 10],
  "naked-quad": [10, 13],
  "hidden-quad": [3, 14],
  "x-wing": [2, 6],
  swordfish: [1, 5],
  jellyfish: [4],
  "two-string-kite": [6, 7],
  "w-wing": [2, 3],
  "xyz-wing": [2, 8],
  "unique-rectangle-1": [8],
  "simple-colors": [3, 4],
  "unique-rectangle-4": [3, 12],
  "hidden-rectangle": [5],
  "remote-pairs": [8, 13],
  "sue-de-coq": [18],
};
/** 살펴본 판(원본 4판 + 번호 1~25)에 한 수가 하나뿐이라 갈라진 조합이 없는 해법: 한 수 안의 두 자리만 본다 */
const SINGLE_STEP = new Set(["unique-rectangle-2", "unique-rectangle-5", "unique-rectangle-6", "sk-loop"]);
/** 판마다 갈라진 조합·한 수 안의 조합을 각각 이만큼까지(전체에 고르게). 강제 네트는 한 번 훑는 데 0.5초쯤 걸린다 */
const LIMIT = (/** @type {string} */ id) => (id === "forcing-net" ? 1 : 12);

const spread = (/** @type {any[]} */ list, /** @type {number} */ limit) =>
  list.length <= limit ? list : Array.from({ length: limit }, (_, i) => list[Math.floor((i * list.length) / limit)]);
const key = (/** @type {number[]} */ [cell, digit]) => cell * 10 + digit;
const parse = (/** @type {number} */ k) => /** @type {[number, number]} */ ([Math.floor(k / 10), k % 10]);

const eliminationTechniques = ALL_TECHNIQUES.filter(
  ({ id }) => !practiceScene(createPractice(id, 0)).step.placements.length
);

for (const { id, find } of eliminationTechniques) {
  test(`연습 두 자리 조합 ${id}: 후보마다 그 해법의 한 수가 있으면 완료나 부분 진행이다`, () => {
    let split = 0;
    let within = 0;
    const games = [
      ...[0, 1, 2, 3].map(sequence => createPractice(id, sequence)),
      ...(EXTRA_SEEDS[id] ?? []).map((/** @type {number} */ seed) => generatePractice(id, seed)),
    ];
    for (const [index, game] of games.entries()) {
      const scene = practiceScene(game);
      /** @type {Set<number>[]} */
      const steps = [];
      find({ values: game.puzzle, cands: scene.cands }, ({ eliminations }) => {
        steps.push(new Set(eliminations.map(key)));
        return false;
      });
      const grounded = [...new Set(steps.flatMap(step => [...step]))];
      const pairs = grounded.flatMap((a, i) => grounded.slice(i + 1).map(b => [a, b]));
      const together = (/** @type {number[]} */ [a, b]) => steps.some(step => step.has(a) && step.has(b));
      const apart = spread(
        pairs.filter(pair => !together(pair)),
        LIMIT(id)
      );
      const joined = spread(pairs.filter(together), LIMIT(id));
      split += apart.length;
      within += joined.length;
      for (const pair of [...apart, ...joined]) {
        const label = `${id} 판 ${index}: ${pair}`;
        const complete = steps.some(step => [...step].every(k => pair.includes(k)));
        for (const k of pair) toggleNote(game, ...parse(k));
        const progress = practiceProgress(game, scene);
        assert.equal(progress.correction, null, label);
        assert.equal(progress.complete, complete, label);
        // 부분 진행은 지운 후보와 겹치는 한 수로 이어지고, 마저 지우면 끝난다
        if (!complete) {
          const rest = progress.alternative.step.eliminations;
          assert.equal(progress.alternative.step.technique, id, label);
          assert.ok(
            rest.some(e => pair.includes(key(e))),
            label
          );
          if (together(pair))
            assert.ok(
              pair.every(k => rest.some(e => key(e) === k)),
              label
            );
          const left = rest.filter(e => !pair.includes(key(e)));
          for (const [cell, digit] of left) toggleNote(game, cell, digit);
          assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null }, label);
          for (const _ of left) undo(game);
        }
        for (const _ of pair) undo(game);
      }

      // 근거 없는 제거가 섞이면 그 칸만 안내하고, 고치기는 근거 있는 제거를 되돌리지 않는다
      const [cell, digit] = parse(grounded[0]);
      const wrong = scene.cands.flatMap((mask, c) =>
        digitsOf(mask)
          .filter(d => !grounded.includes(key([c, d])))
          .map(d => /** @type {[number, number]} */ ([c, d]))
      );
      const picks = [wrong.find(([c]) => c === cell), wrong.find(([c]) => c !== cell)].filter(Boolean);
      for (const other of id === "forcing-net" ? picks.slice(0, 1) : picks) {
        const label = `${id} 판 ${index}: 근거 없는 ${other}`;
        toggleNote(game, cell, digit);
        toggleNote(game, ...other);
        assert.deepEqual(
          practiceProgress(game, scene),
          { complete: false, correction: { kind: "notes", cells: [other[0]] } },
          label
        );
        assert.ok(repairPracticeNotes(game, [other[0]]), label);
        assert.equal(game.notes[cell], scene.cands[cell] & ~bit(digit), label);
        if (other[0] !== cell) assert.equal(game.notes[other[0]], scene.cands[other[0]], label);
        assert.equal(practiceProgress(game, scene).correction, null, label);
        for (let i = 0; i < 3; i++) undo(game);
        assert.equal(game.history.length, 0, label);
      }
    }
    assert.ok(within + split > 0, `${id}: 두 자리 조합이 있다`);
    assert.equal(split > 0, !SINGLE_STEP.has(id), `${id}: 갈라진 조합`);
  });
}

test("포인팅 새 연습 1번: 두 포인팅에서 하나씩 지워도 이어 갈 수 있다", () => {
  const game = generatePractice("pointing", 1);
  const scene = practiceScene(game);
  assert.deepEqual(scene.step.eliminations, [
    [16, 1],
    [17, 1],
  ]);
  toggleNote(game, 16, 1);
  assert.equal(practiceProgress(game, scene).complete, false);
  // 2행 1열의 3은 다른 포인팅의 한 수다
  toggleNote(game, 9, 3);
  assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
  // 따라 하며 배우기에서도 목표 해법의 성공이다
  assert.deepEqual(practiceProgress(game, scene, { allowOtherTechnique: true }), { complete: true, correction: null });
});

test("따라 하며 배우기: 목표 해법으로 지울 수 없는 후보도 다른 해법의 한 수를 다 지웠으면 그 해법으로 인정한다", () => {
  let seen = 0;
  for (let sequence = 0; sequence < 4; sequence++) {
    const game = createPractice("pointing", sequence);
    const scene = practiceScene(game);
    const grid = { values: game.puzzle, cands: scene.cands };
    const grounded = new Set();
    /** @type {Array<Array<[number, number]>>} */
    const others = [];
    const target = ALL_TECHNIQUES.find(t => t.id === "pointing");
    target.find(grid, ({ eliminations }) => {
      for (const e of eliminations) grounded.add(key(e));
      return false;
    });
    for (const t of ALL_TECHNIQUES.filter(x => x.tier === 2 && x.id !== "pointing"))
      t.find(grid, ({ eliminations }) => {
        if (eliminations.length && !eliminations.some(e => grounded.has(key(e)))) others.push(eliminations);
        return false;
      });
    for (const eliminations of others) {
      for (const [cell, digit] of eliminations) toggleNote(game, cell, digit);
      assert.equal(practiceProgress(game, scene).correction?.kind, "notes");
      const tutorial = practiceProgress(game, scene, { allowOtherTechnique: true });
      assert.equal(tutorial.complete, true);
      assert.ok(tutorial.otherTechnique);
      for (const _ of eliminations) undo(game);
      seen += 1;
    }
  }
  assert.ok(seen > 0);
});
