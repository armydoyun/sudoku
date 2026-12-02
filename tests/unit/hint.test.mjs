// 힌트: 틀린 숫자 먼저, 아니면 다음에 확정되는 숫자와 근거 단계. 힌트만으로 끝까지 풀 수 있어야 한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, isComplete, place } from "../../js/core/game.js";
import { eliminationsByCell, findHint } from "../../js/core/hint.js";
import { parseBoard, solve } from "../../js/core/sudoku.js";
import { TECHNIQUE_BY_ID, applyStep } from "../../js/core/logic/index.js";
import { UNITS, bit, createGrid, popcount } from "../../js/core/logic/grid.js";
import { DEFAULT_KEYMAP, sanitizeKeymap } from "../../js/input/keymap.js";

for (const level of /** @type {const} */ (["easy", "medium", "hard", "expert"])) {
  test(`${level}: 힌트만 따라 넣어도 끝까지 풀리고, 힌트 숫자는 늘 정답이다`, () => {
    const g = createGame(4242, level);
    const used = new Set();
    for (let n = 0; n < 81 && !isComplete(g); n++) {
      const h = findHint(g);
      assert.ok(h && h.kind === "step", `${level}: 논리 힌트`);
      assert.equal(h.digit, g.solution[h.cell]);
      assert.equal(g.board[h.cell], 0);
      // 마지막 단계만 확정, 앞 단계는 후보 제거
      const last = h.steps.at(-1);
      assert.deepEqual(last?.placements[0], [h.cell, h.digit]);
      for (const st of h.steps.slice(0, -1)) assert.equal(st.placements.length, 0);
      for (const [c, d] of h.steps.flatMap(st => st.eliminations)) assert.notEqual(g.solution[c], d);
      // 남긴 근거 단계만 순서대로 따라가도 마지막 확정이 싱글로 성립한다(필요한 단계를 빼먹지 않았다)
      const replay = createGrid(g.board);
      for (const st of h.steps.slice(0, -1)) applyStep(replay, st);
      const cands = replay.cands[h.cell];
      const single =
        cands === bit(h.digit) ||
        UNITS.some(u => u.includes(h.cell) && u.filter(c => replay.cands[c] & bit(h.digit)).length === 1);
      assert.ok(single && popcount(cands) >= 1, `${level}: ${h.steps.map(st => st.technique).join(",")}`);
      h.techniques.forEach(t => used.add(TECHNIQUE_BY_ID[t].tier));
      place(g, h.cell, h.digit);
    }
    assert.ok(isComplete(g));
    assert.equal(
      Math.max(...used),
      { easy: 1, medium: 2, hard: 3, expert: 4 }[level],
      "그 난이도의 해법이 힌트에 나온다"
    );
  });
}

test("틀린 숫자가 있으면 그것부터 알린다(주어진 칸·빈칸·맞는 숫자는 빼고)", () => {
  const g = createGame(7, "medium");
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const [right, wrong] = empties;
  place(g, right, g.solution[right]);
  place(g, wrong, (g.solution[wrong] % 9) + 1);
  assert.deepEqual(findHint(g), { kind: "mistake", cells: [wrong] });
});

test("다 채운 판에는 힌트가 없다", () => {
  const g = createGame(7, "easy");
  g.board = g.solution.slice();
  assert.equal(findHint(g), null);
});

test("논리로 막히는 판이면 후보가 가장 적은 칸의 답을 알려 준다", () => {
  const puzzle = parseBoard("100000002090400050006000700050903000000070000000850040700000600030009080002000001");
  const solution = /** @type {number[]} */ (solve(puzzle).solution);
  const g = createGame(1, "expert", { puzzle, solution });
  const h = findHint(g);
  assert.equal(h?.kind, "reveal");
  if (h?.kind !== "reveal") return;
  assert.equal(g.board[h.cell], 0);
  assert.equal(h.digit, solution[h.cell]);
});

test("근거 단계의 제거를 칸별로 모은다", () => {
  const map = eliminationsByCell([
    /** @type {any} */ ({
      eliminations: [
        [3, 1],
        [3, 5],
      ],
    }),
    /** @type {any} */ ({
      eliminations: [
        [3, 1],
        [9, 2],
      ],
    }),
  ]);
  assert.deepEqual([...(map.get(3) ?? [])], [1, 5]);
  assert.deepEqual([...(map.get(9) ?? [])], [2]);
});

test("힌트 키: 기본 H, 예전에 저장한 키 배치에 없으면 기본값으로 채운다", () => {
  assert.deepEqual(DEFAULT_KEYMAP.HINT, ["KeyH"]);
  const { HINT: _drop, ...old } = DEFAULT_KEYMAP;
  assert.deepEqual(sanitizeKeymap(old).HINT, ["KeyH"]);
});
