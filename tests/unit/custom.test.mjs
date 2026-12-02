// 직접 입력한 퍼즐: 붙여넣기 읽기, 검사(겹침·힌트 부족·해 없음·여러 해), 난이도 재기, 저장
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_CLUES, checkCustom, customProblem, customSeed, parsePuzzleText } from "../../js/core/custom.js";
import { generatePuzzle } from "../../js/core/generator.js";
import { solveLogically } from "../../js/core/logic/index.js";
import { createGame, restoreGame, serializeGame } from "../../js/core/game.js";
import { canPlace } from "../../js/core/sudoku.js";

import { LEVELS } from "../../js/core/difficulty.js";

const DIFFS = LEVELS;
// 논리 해법만으로는 안 풀리는 유명한 퍼즐(해는 하나)
const EASTER_MONSTER = "1.......2.9.4...5...6...7...5.9.3.......7.......85..4.7.....6...3...9.8...2.....1";

test("붙여넣기: 숫자 1–9는 힌트, 0 · . · _ 는 빈칸, 띄어쓰기·줄바꿈·테두리는 무시", () => {
  const { puzzle } = generatePuzzle(4242, "medium");
  const line = puzzle.join("");
  assert.deepEqual(parsePuzzleText(line), { ok: true, board: puzzle });
  assert.deepEqual(parsePuzzleText(line.replace(/0/g, ".")), { ok: true, board: puzzle });
  // 9줄 + 테두리 그림
  const art = Array.from({ length: 9 }, (_, r) => {
    const row = puzzle.slice(r * 9, r * 9 + 9).map(d => (d ? String(d) : "_"));
    return `| ${row.slice(0, 3).join(" ")} | ${row.slice(3, 6).join(" ")} | ${row.slice(6).join(" ")} |`;
  }).join("\n+-------+-------+-------+\n");
  assert.deepEqual(parsePuzzleText(art), { ok: true, board: puzzle });
  assert.deepEqual(parsePuzzleText("123"), { ok: false, count: 3 });
  assert.deepEqual(parsePuzzleText(line + "1"), { ok: false, count: 82 });
});

test("검사: 생성된 퍼즐은 통과하고 난이도는 풀이기와 같다", () => {
  for (const level of DIFFS) {
    const made = generatePuzzle(7, level);
    const c = checkCustom(made.puzzle);
    assert.equal(c.ok, true, level);
    if (!c.ok) continue;
    assert.equal(c.difficulty, level);
    assert.deepEqual(c.solution, made.solution);
    assert.equal(c.logical, true);
    assert.equal(c.rating.tier, made.rating.tier);
    assert.equal(c.rating.hardCount, made.rating.hardCount);
    assert.equal(c.seed, customSeed(made.puzzle), "같은 퍼즐이면 같은 이름표");
    assert.equal(customProblem(c), "");
  }
});

test("검사: 겹침 · 힌트 부족 · 빈칸 없음 · 해 없음 · 여러 해를 알린다", () => {
  const { puzzle, solution } = generatePuzzle(11, "medium");
  // 겹침: 첫 빈칸에 같은 줄의 힌트를 넣는다
  const empty = puzzle.indexOf(0);
  const row = Math.floor(empty / 9);
  const dup = puzzle.slice(row * 9, row * 9 + 9).find(d => d);
  const conflict = puzzle.slice();
  conflict[empty] = dup;
  const c1 = checkCustom(conflict);
  assert.equal(c1.ok, false);
  assert.ok(!c1.ok && c1.reason === "conflict" && c1.cells.includes(empty));
  assert.match(customProblem(c1), /같은 숫자/);

  const few = Array(81).fill(0);
  few[0] = 1;
  const c2 = checkCustom(few);
  assert.ok(!c2.ok && c2.reason === "few" && c2.clues === 1);
  assert.match(customProblem(c2), new RegExp(`${MIN_CLUES}개 이상`));

  assert.equal(/** @type {any} */ (checkCustom(solution)).reason, "full");

  // 여러 해: 힌트 몇 개를 뺀다(해가 하나인 최소 퍼즐이므로 하나만 빼도 여러 해)
  const many = puzzle.slice();
  many[puzzle.findIndex(d => d)] = 0;
  assert.equal(/** @type {any} */ (checkCustom(many)).reason, "many");

  // 해 없음: 해가 하나인 퍼즐에 정답이 아닌 숫자를 겹치지 않게 하나 더 넣는다 → 그 판에는 해가 없다
  let none = null;
  for (let x = 0; x < 81 && !none; x++) {
    if (puzzle[x]) continue;
    for (let d = 1; d <= 9 && !none; d++)
      if (d !== solution[x] && canPlace(puzzle, x, d)) {
        none = puzzle.slice();
        none[x] = d;
      }
  }
  assert.ok(none);
  const c5 = checkCustom(/** @type {number[]} */ (none));
  assert.equal(/** @type {any} */ (c5).reason, "none");
  assert.match(customProblem(c5), /해가 없어요/);
  assert.match(customProblem(/** @type {any} */ (checkCustom(many))), /여러 개/);
});

test("논리 해법만으로 안 풀리는 퍼즐도 받는다(전문가, 힌트가 막히면 답을 알려 준다)", () => {
  const board = /** @type {{ board: number[] }} */ (parsePuzzleText(EASTER_MONSTER)).board;
  assert.equal(solveLogically(board).solved, false);
  const c = checkCustom(board);
  assert.equal(c.ok, true);
  if (!c.ok) return;
  assert.equal(c.difficulty, "expert-plus");
  assert.equal(c.logical, false);
  assert.equal(c.rating.hardest, null);
});

test("직접 입력한 판은 저장·복원해도 표시를 지닌다", () => {
  const { puzzle } = generatePuzzle(3, "hard");
  const c = checkCustom(puzzle);
  assert.ok(c.ok);
  if (!c.ok) return;
  const g = createGame(c.seed, c.difficulty, {
    puzzle: c.puzzle,
    solution: c.solution,
    rating: c.rating,
    custom: true,
  });
  assert.equal(g.custom, true);
  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS);
  assert.equal(back?.custom, true);
  assert.deepEqual(back?.puzzle, c.puzzle);
  assert.equal(restoreGame({ ...serializeGame(g), custom: undefined }, DIFFS)?.custom, false, "예전 저장본");
});
