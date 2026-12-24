// 유니크·히든 렉탱글 요약 글의 근거를 판의 후보와 대조한다: 글에 나온 칸·단위·숫자가 실제로 그런지 후보만 보고 다시 센다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPractice, generatePractice, practiceScene } from "../../js/core/practice.js";
import { explainStepForDetail } from "../../js/core/hint-explanation.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { CELL_UNITS, UNITS, bit, cellName, digitsOf, unitName } from "../../js/core/logic/grid.js";

const RECTANGLES = ALL_TECHNIQUES.filter(t => t.id.startsWith("unique-rectangle-") || t.id === "hidden-rectangle");

/** 판마다 { board, cands } 하나: 각 형의 연습 판(원본·숫자 바꾸기·새 판)과 다른 모든 해법의 원본 판 */
const boards = [
  ...RECTANGLES.flatMap(({ id }) => [
    ...Array.from({ length: 36 }, (_, sequence) => createPractice(id, sequence)),
    ...[1, 2, 3, 4, 5].map(seed => generatePractice(id, seed)),
  ]),
  ...ALL_TECHNIQUES.flatMap(({ id }) => [0, 1, 2, 3].map(sequence => createPractice(id, sequence))),
].map(game => ({ board: game.puzzle, cands: practiceScene(game).cands }));

const cellsIn = (/** @type {string} */ text) =>
  [...text.matchAll(/(\d)행 (\d)열/g)].map(([, r, c]) => (Number(r) - 1) * 9 + Number(c) - 1);
const sorted = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b);
const sees = (/** @type {number} */ a, /** @type {number} */ b) =>
  a !== b && CELL_UNITS[a].some(unit => UNITS[unit].includes(b));

/**
 * 요약 글 한 장의 주장을 후보로 확인한다
 * @param {string} text @param {import("../../js/core/logic/step.js").Step} step @param {number[]} cands
 */
const verify = (text, step, cands) => {
  const corners = step.cells.slice(0, 4);
  const common = corners.reduce((mask, cell) => mask & cands[cell], 511);
  const pair = digitsOf(common);
  assert.equal(pair.length, 2, "네 칸에 공통인 후보는 두 숫자");
  const roof = corners.filter(cell => cands[cell] !== common);
  const spots = (/** @type {number} */ unit, /** @type {number} */ digit) =>
    UNITS[unit].filter(cell => cands[cell] & bit(digit));
  const unitOf = (/** @type {string} */ name) => UNITS.findIndex((_, unit) => unitName(unit) === name);
  const match = (/** @type {RegExp} */ pattern) => {
    const found = text.match(pattern);
    assert.ok(found, `${pattern}`);
    return found;
  };
  switch (step.technique) {
    case "unique-rectangle-1": {
      const [, digits, target] = match(/^세 모서리에 (\d·\d)만 남았어요\. (\d행 \d열)까지/);
      assert.deepEqual(digits.split("·").map(Number), pair);
      assert.deepEqual(cellsIn(target), roof);
      break;
    }
    case "unique-rectangle-2":
    case "unique-rectangle-5": {
      const [, names, extra] = match(/피하려면 (.+) 중 한 칸에 추가 후보 (\d)[이가] 들어가야/);
      const digit = Number(extra);
      assert.ok(!pair.includes(digit), "추가 후보는 두 숫자가 아니다");
      const named = cellsIn(names);
      assert.deepEqual(sorted(named), sorted(corners.filter(cell => cands[cell] & bit(digit))));
      for (const cell of corners)
        assert.equal(cands[cell], named.includes(cell) ? common | bit(digit) : common, cellName(cell));
      for (const [cell, gone] of step.eliminations) {
        assert.equal(gone, digit);
        assert.ok(named.every(other => sees(cell, other)));
      }
      break;
    }
    case "unique-rectangle-3": {
      const [, names, unitText, extras, digits] = match(
        /지붕 (.+)에서 추가 숫자를 하나 이상 써야 해요\. (.+?)에서 지붕이 차지하는 한 자리와 (.+)[이가] 함께 ([\d·]+)[을를]/
      );
      const others = cellsIn(extras);
      assert.deepEqual(cellsIn(names), roof);
      const unit = unitOf(unitText);
      assert.ok([...roof, ...others].every(cell => UNITS[unit].includes(cell)));
      const union = [...roof.map(cell => cands[cell] & ~common), ...others.map(cell => cands[cell])];
      assert.deepEqual(digits.split("·").map(Number), digitsOf(union.reduce((a, b) => a | b, 0)));
      assert.equal(digits.split("·").length, others.length + 1);
      break;
    }
    case "unique-rectangle-4": {
      const [, unitText, keep, names, gone, digits] = match(
        /^(.+?)의 (\d) 자리는 지붕 (.+)뿐이에요\. 다른 지붕에 (\d)[이가] 오면 사각형이 (\d·\d)/
      );
      assert.deepEqual(cellsIn(names), roof);
      assert.deepEqual(sorted(spots(unitOf(unitText), Number(keep))), sorted(roof));
      assert.deepEqual(sorted([Number(keep), Number(gone)]), pair);
      assert.deepEqual(digits.split("·").map(Number), pair);
      break;
    }
    case "unique-rectangle-6": {
      const [, units, gone, names, again, digits] = match(
        /^(.+)의 (\d) 자리가 네 모서리에 묶여 있어요\. (.+) 쪽 대각선에 (\d)[을를] 넣으면 사각형이 (\d·\d)/
      );
      const list = units.match(/\d[행열]/g).map(unitOf);
      assert.equal(list.length, 4);
      for (const unit of list) assert.ok(spots(unit, Number(gone)).every(cell => corners.includes(cell)));
      assert.deepEqual(cellsIn(names), roof);
      assert.ok(!sees(roof[0], roof[1]) && roof.length === 2);
      assert.equal(again, gone);
      assert.ok(pair.includes(Number(gone)));
      assert.deepEqual(digits.split("·").map(Number), pair);
      break;
    }
    default: {
      const [, target, gone, row, col, keep, again, digits] = match(
        /^(\d행 \d열)에 (\d)[을를] 넣으면 (\d행)과 (\d열)의 (\d)[이가] 두 이웃 모서리로 밀려요\. 맞은편 모서리에도 (\d)만 남아 사각형이 (\d·\d)/
      );
      const [cell] = cellsIn(target);
      assert.deepEqual(sorted([Number(gone), Number(keep)]), pair);
      assert.equal(again, gone);
      for (const name of [row, col]) {
        const unit = unitOf(name);
        assert.ok(UNITS[unit].includes(cell));
        assert.ok(spots(unit, Number(keep)).every(c => corners.includes(c)));
      }
      const opposite = corners.find(c => c !== cell && !sees(c, cell));
      assert.equal(cands[/** @type {number} */ (opposite)], common);
      assert.deepEqual(digits.split("·").map(Number), pair);
    }
  }
};

for (const { id, find } of RECTANGLES) {
  test(`요약 글의 근거 ${id}: 글에 나온 칸·숫자가 판의 후보와 맞는다`, () => {
    let checked = 0;
    let extraFirst = 0;
    for (const { board, cands } of boards) {
      find({ values: board, cands }, effect => {
        const step = /** @type {import("../../js/core/logic/step.js").Step} */ (effect);
        const [{ text }] = explainStepForDetail({ step, cands }, board, "brief");
        try {
          verify(text, step, cands);
        } catch (error) {
          throw new Error(`${id}: ${text}\n${/** @type {Error} */ (error).message}`, { cause: error });
        }
        checked += 1;
        if (step.eliminations[0][1] < Math.max(...step.digits)) extraFirst += 1;
        return false;
      });
    }
    assert.ok(checked >= 41, `${id}: ${checked}개`);
    // 추가 후보가 두 숫자보다 작은 판(숫자 순서로 섞이는 경우)이 표본에 있어야 한다
    if (id === "unique-rectangle-2") assert.ok(extraFirst > 0);
  });
}

test("유니크 렉탱글 2형 요약: 추가 후보가 두 숫자보다 작아도 지붕 두 칸만 말한다", () => {
  const game = createPractice("unique-rectangle-2", 0);
  const scene = practiceScene(game);
  assert.deepEqual(scene.step.digits, [2, 8, 9]);
  const [{ text }] = explainStepForDetail(scene, game.board, "brief");
  assert.match(text, /피하려면 4행 1열, 4행 3열 중 한 칸에 추가 후보 2가 들어가야 해요/);
});
