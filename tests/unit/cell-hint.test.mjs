// 고른 칸 힌트(js/core/hint.js findCellHint, UX 5-3): 고른 칸이 지금 바로 네이키드·히든 싱글일 때만 그 칸의 근거를 주고,
// 아니면 칸 번호 말고는 아무것도 담지 않은 "아직"을 준다. 틀린 숫자·잘못된 메모가 먼저다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place, resetNotes } from "../../js/core/game.js";
import { findCellHint, findHint } from "../../js/core/hint.js";
import { runTask } from "../../js/workers/tasks.js";
import { logicalCandidates } from "../../js/core/game-candidates.js";
import { CELL_UNITS, UNITS, bit, digitsOf, popcount } from "../../js/core/logic/grid.js";

/** @typedef {import("../../js/core/game.js").Game} Game */

const blanks = (/** @type {Game} */ g) => g.board.flatMap((d, i) => (d || g.puzzle[i] ? [] : [i]));
/** 지금 후보로 본 그 칸의 싱글: 네이키드면 "naked", 아니면 히든인 단위 번호들(시험 쪽 독립 판정) */
const singlesOf = (/** @type {Game} */ g, /** @type {number} */ c) => {
  const cands = logicalCandidates(g);
  if (popcount(cands[c]) === 1) return "naked";
  return CELL_UNITS[c].filter(u =>
    digitsOf(cands[c]).some(
      d => !UNITS[u].some(x => g.board[x] === d) && UNITS[u].filter(x => cands[x] & bit(d)).length === 1
    )
  );
};
/** 칸의 메모를 직접 적는다(시험 준비) */
const note = (/** @type {Game} */ g, /** @type {number} */ c, /** @type {number} */ mask) => {
  g.noteDefined[c] = 1;
  g.notes[c] = mask;
};

test("네이키드 싱글: 후보가 하나뿐인 칸은 그 칸의 근거 하나만 준다", () => {
  const g = createGame(4242, "easy");
  const cell = blanks(g).find(c => popcount(logicalCandidates(g)[c]) === 1);
  assert.notEqual(cell, undefined);
  const hint = findCellHint(g, cell);
  assert.equal(hint.kind, "step");
  assert.equal(hint.cell, cell);
  assert.equal(hint.digit, g.solution[cell]);
  assert.equal(hint.picked, true);
  assert.deepEqual(hint.techniques, ["naked-single"]);
  assert.equal(hint.scenes.length, 1);
  assert.deepEqual(hint.scenes[0].step.placements, [[cell, g.solution[cell]]]);
  assert.deepEqual(hint.scenes[0].step.eliminations, []);
  assert.deepEqual(hint.scenes[0].cands, logicalCandidates(g));
});

// 행·열·상자 히든 싱글: 어느 싱글도 아닌 칸을 찾아, 한 단위의 다른 칸 메모에서만 정답 숫자를 뺀다(다른 칸의 정답은 남는다)
for (const [name, kind] of /** @type {Array<[string, number]>} */ ([
  ["행", 0],
  ["열", 1],
  ["상자", 2],
])) {
  test(`히든 싱글(${name}): 직접 메모까지 본 후보에서 그 단위의 자리가 고른 칸 하나면 그 단위를 근거로 준다`, () => {
    let found = 0;
    for (let seed = 1; seed <= 12 && found < 3; seed++) {
      const g = createGame(seed, "medium");
      for (const cell of blanks(g)) {
        const before = singlesOf(g, cell);
        if (before === "naked" || before.length) continue;
        const d = g.solution[cell];
        const unit = CELL_UNITS[cell][kind];
        const saved = [g.notes.slice(), g.noteDefined.slice()];
        const legal = logicalCandidates(g);
        for (const peer of UNITS[unit])
          if (peer !== cell && !g.board[peer] && legal[peer] & bit(d)) note(g, peer, legal[peer] & ~bit(d));
        const after = singlesOf(g, cell);
        // 다른 단위까지 히든 싱글이 된 판은 어느 단위의 근거인지 가릴 수 없어 건너뛴다
        if (after !== "naked" && after.length === 1 && after[0] === unit) {
          const hint = findCellHint(g, cell);
          assert.equal(hint.kind, "step", `seed ${seed} cell ${cell}`);
          assert.equal(hint.cell, cell);
          assert.equal(hint.digit, d);
          assert.deepEqual(hint.techniques, ["hidden-single"]);
          assert.equal(hint.scenes[0].step.visual.units[0].unit, unit);
          found += 1;
        }
        [g.notes, g.noteDefined] = saved;
        // 메모를 되돌리면 다시 "아직"
        assert.deepEqual(findCellHint(g, cell), { kind: "wait", cell });
        if (found >= 3) break;
      }
    }
    assert.ok(found >= 3, `${name} 히든 싱글을 ${found}개만 만들었다`);
  });
}

test("메모 의도 반영: 직접 메모를 하나만 남긴 칸은 네이키드 싱글이고, 메모를 다시 계산하면 아직이다", () => {
  const g = createGame(4242, "medium");
  const cell = blanks(g).find(c => {
    const s = singlesOf(g, c);
    return s !== "naked" && !s.length;
  });
  assert.notEqual(cell, undefined);
  assert.deepEqual(findCellHint(g, cell), { kind: "wait", cell });
  note(g, cell, bit(g.solution[cell]));
  const hint = findCellHint(g, cell);
  assert.equal(hint.kind, "step");
  assert.deepEqual(hint.techniques, ["naked-single"]);
  resetNotes(g, [cell]);
  assert.deepEqual(findCellHint(g, cell), { kind: "wait", cell });
});

test("틀린 숫자·정답이 빠진 메모는 고른 칸이 싱글이어도 먼저 알린다(다른 힌트와 같은 결과)", () => {
  const g = createGame(4242, "easy");
  const [single, other] = [
    blanks(g).find(c => popcount(logicalCandidates(g)[c]) === 1),
    blanks(g).find(c => popcount(logicalCandidates(g)[c]) > 1),
  ];
  note(g, other, logicalCandidates(g)[other] & ~bit(g.solution[other]));
  assert.deepEqual(findCellHint(g, single), { kind: "notes", cells: [other] });
  assert.deepEqual(findCellHint(g, single), findHint(g));
  g.noteDefined[other] = 0;
  g.notes[other] = 0;
  place(g, other, (g.solution[other] % 9) + 1);
  assert.deepEqual(findCellHint(g, single), { kind: "mistake", cells: [other] });
  assert.deepEqual(findCellHint(g, single), findHint(g));
});

test("주어진 칸·채운 칸은 null이고, 판을 바꾸지 않는다", () => {
  const g = createGame(4242, "medium");
  const given = g.puzzle.findIndex(d => d);
  assert.equal(findCellHint(g, given), null);
  const [a] = blanks(g);
  place(g, a, g.solution[a]);
  assert.equal(findCellHint(g, a), null);
  const before = structuredClone(g);
  for (const c of blanks(g)) findCellHint(g, c);
  assert.deepEqual(g, before);
});

test("생성 퍼즐의 모든 빈칸: 확정값은 정답이고 칸은 고른 칸이며, 아니라고 한 칸은 정말 싱글이 아니다", () => {
  let steps = 0;
  let waits = 0;
  for (const level of /** @type {const} */ (["easy", "medium", "hard", "expert"]))
    for (let seed = 1; seed <= 4; seed++) {
      const g = createGame(seed, level);
      // 처음 판, 그리고 정답을 절반 채우고 남은 칸에 후보를 적은 판
      for (const half of [false, true]) {
        if (half) {
          blanks(g)
            .filter((_, i) => i % 2 === 0)
            .forEach(c => place(g, c, g.solution[c]));
          resetNotes(g, blanks(g));
        }
        for (const cell of blanks(g)) {
          const hint = findCellHint(g, cell);
          const singles = singlesOf(g, cell);
          const at = `${level} ${seed} ${half ? "절반" : "처음"} ${cell}`;
          if (singles !== "naked" && !singles.length) {
            assert.deepEqual(hint, { kind: "wait", cell }, at);
            waits += 1;
            continue;
          }
          assert.equal(hint.kind, "step", at);
          assert.equal(hint.cell, cell, at);
          assert.equal(hint.digit, g.solution[cell], at);
          assert.deepEqual(hint.scenes[0].step.placements, [[cell, g.solution[cell]]], at);
          assert.equal(hint.techniques[0], singles === "naked" ? "naked-single" : "hidden-single", at);
          steps += 1;
        }
      }
    }
  assert.ok(steps > 100 && waits > 100, `steps ${steps} waits ${waits}`);
});

test("Worker 작업 cellHint는 넘긴 칸으로 findCellHint와 같은 결과를 준다", () => {
  const g = createGame(4242, "medium");
  const pick = {
    puzzle: g.puzzle,
    solution: g.solution,
    board: g.board,
    notes: g.notes,
    noteDefined: g.noteDefined,
    practiceCandidates: g.practiceCandidates,
  };
  for (const cell of blanks(g).slice(0, 10)) assert.deepEqual(runTask("cellHint", [pick, cell]), findCellHint(g, cell));
});
