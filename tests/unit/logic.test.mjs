// 논리 풀이기: 매 단계가 정답(백트래킹 해)과 어긋나지 않는지, 모든 해법이 실제로 쓰이는지, 등급·점수 계산
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBoard, solve } from "../../js/core/sudoku.js";
import { EASTER_MONSTER, randomPuzzle } from "../helpers/puzzles.mjs";
import {
  UNITS,
  bit,
  cloneGrid,
  createGrid,
  digitsOf,
  isBroken,
  isFilled,
  placeDigit,
  popcount,
} from "../../js/core/logic/grid.js";
import { explainStep } from "../../js/core/hint-explanation.js";
import { hiddenSingle, hiddenSubset, nakedSingle } from "../../js/core/logic/basic.js";
import { nextHintStep, nextTeachingStep } from "../../js/core/logic/extended.js";
import { TECHNIQUES, TECHNIQUE_BY_ID, applyStep, nextStep, solveLogically } from "../../js/core/logic/index.js";
import { createPractice } from "../../js/core/practice.js";
import { frankenSwordfish } from "../../js/core/logic/fish.js";
import { samplePuzzle } from "../../js/core/generator.js";
import { createRng } from "../../js/core/rng.js";

/** 한 퍼즐을 한 수씩 풀며 모든 확정·제거를 정답과 대조한다 */
const checkSound = (puzzle, solution) => {
  const g = createGrid(puzzle);
  const used = new Set();
  while (!isFilled(g)) {
    const found = nextStep(g);
    if (!found) break;
    const { step, technique } = found;
    assert.ok(step.placements.length || step.eliminations.length, `${technique.id}: 빈 단계`);
    for (const [c, d] of step.placements) assert.equal(solution[c], d, `${technique.id}: 틀린 확정 ${c}=${d}`);
    for (const [c, d] of step.eliminations) {
      assert.notEqual(solution[c], d, `${technique.id}: 정답을 지움 ${c}≠${d} (${step.detail})`);
      assert.ok(g.cands[c] & bit(d), `${technique.id}: 없는 후보를 지움`);
    }
    applyStep(g, step);
    assert.equal(isBroken(g), false);
    used.add(technique.id);
  }
  return { g, used };
};

// 이 시드들(randomPuzzle(seed, 26))을 풀면 히든 쿼드를 뺀 모든 해법이 한 번 이상 쓰인다
const COVERAGE_SEEDS = [
  104742, 209471, 523658, 628387, 733116, 1780406, 3246612, 3560799, 4189173, 8064146, 11729661, 27020095, 182752118,
];

test("해법 목록: id가 겹치지 않고, 등급은 1~4, 쉬운 등급이 먼저", () => {
  assert.equal(new Set(TECHNIQUES.map(t => t.id)).size, TECHNIQUES.length);
  let prev = 1;
  for (const t of TECHNIQUES) {
    assert.ok([1, 2, 3, 4].includes(t.tier), t.id);
    assert.ok(t.tier >= prev, `${t.id}는 더 쉬운 해법 뒤에 있어야 한다`);
    assert.ok(t.score > 0);
    prev = t.tier;
  }
});

test("모든 해법이 실제로 쓰이고, 쓰일 때마다 정답과 어긋나지 않는다", () => {
  const used = new Set();
  for (const seed of COVERAGE_SEEDS) {
    const { puzzle, solution } = randomPuzzle(seed, 26);
    for (const id of checkSound(puzzle, solution).used) used.add(id);
  }
  const missing = TECHNIQUES.map(t => t.id).filter(id => id !== "hidden-quad" && !used.has(id));
  assert.deepEqual(missing, []);
});

test("무작위 퍼즐 150개: 논리로 끝까지 풀면 답이 정답과 같다", () => {
  for (let s = 1; s <= 150; s++) {
    const { puzzle, solution } = randomPuzzle(s * 7919, s % 2 ? 26 : 32);
    const { g } = checkSound(puzzle, solution);
    if (isFilled(g)) assert.deepEqual(g.values, solution, `seed ${s}`);
  }
});

test("새 해법: 고급 힌트에서 찾아도 생성과 난이도용 기존 수는 유지한다", () => {
  for (const [id, old, teaching, eliminations] of [
    [
      "remote-pairs",
      "skyscraper",
      "remote-pairs",
      [
        [5, 5],
        [5, 8],
      ],
    ],
    ["franken-swordfish", "x-wing", "x-wing", [[61, 7]]],
  ]) {
    const game = createPractice(id);
    const grid = { values: game.puzzle, cands: game.practiceCandidates };
    const { step } = nextTeachingStep(grid);
    assert.equal(step.technique, teaching);
    assert.deepEqual(step.eliminations, eliminations);
    for (const [cell, digit] of step.eliminations) {
      assert.ok(grid.cands[cell] & bit(digit));
      assert.notEqual(game.solution[cell], digit);
    }
    assert.equal(nextHintStep(grid).technique.id, old);
    assertLesson(grid, step);
  }
});

test("프랑켄 소드피시: 상자가 덮개에 있는 변형을 찾고 정답 후보를 보존한다", () => {
  const { puzzle, solution } = samplePuzzle(25, 22);
  const grid = createGrid(puzzle);
  for (let move = 0; move < 31; move++) applyStep(grid, nextHintStep(grid).step);
  const step = frankenSwordfish(grid, effect =>
    effect.eliminations.some(([cell, digit]) => cell === 75 && digit === 6)
  );
  assert.ok(step);
  assert.deepEqual(
    step.visual.units.filter(mark => mark.role === "cover").map(mark => mark.unit),
    [10, 17, 25]
  );
  assert.deepEqual(step.eliminations, [
    [19, 6],
    [35, 6],
    [75, 6],
  ]);
  for (const [cell, digit] of step.eliminations) assert.notEqual(solution[cell], digit);
  assertLesson(grid, step);
});

test("논리 힌트가 막힌 판: 데스 블로섬과 니시오의 제거 결과가 정답과 맞는다", () => {
  for (const [seed, moves, id, target] of [
    [561, 10, "death-blossom", [49, 3]],
    [101, 18, "forcing-chain", [39, 8]],
  ]) {
    const { puzzle, solution } = samplePuzzle(seed, 22 + (seed % 5));
    const grid = createGrid(puzzle);
    for (let move = 0; move < moves; move++) applyStep(grid, nextHintStep(grid).step);
    assert.equal(nextHintStep(grid), null);
    const { step } = nextTeachingStep(grid);
    assert.equal(step.technique, id);
    assert.deepEqual(step.eliminations, [target]);
    assert.ok(grid.cands[target[0]] & bit(target[1]));
    assert.notEqual(solution[target[0]], target[1]);
    assertLesson(grid, step);
    if (!step.forcing) continue;
    const replay = { values: [...grid.values], cands: [...grid.cands] };
    const { placements, units, contradiction } = step.forcing;
    assert.deepEqual(placements[0], target);
    for (const [i, pair] of placements.entries()) {
      if (i > 0) {
        const matches = effect => effect.placements.some(([cell, digit]) => cell === pair[0] && digit === pair[1]);
        assert.ok(units[i] === null ? nakedSingle(replay, matches) : hiddenSingle(replay, matches));
      }
      applyStep(replay, { placements: [pair], eliminations: [] });
    }
    if ("cell" in contradiction) {
      assert.equal(replay.values[contradiction.cell], 0);
      assert.equal(replay.cands[contradiction.cell], 0);
    } else {
      for (const cell of UNITS[contradiction.unit]) {
        assert.notEqual(replay.values[cell], contradiction.digit);
        assert.equal(replay.cands[cell] & bit(contradiction.digit), 0);
      }
    }
  }
});

const assertLesson = (g, step) => {
  const frames = explainStep({ step, cands: g.cands }, g.values);
  assert.ok(frames.length >= 3, `${step.technique}: 관찰, 이유, 결론을 보여 준다`);
  for (const { text, visual } of frames.slice(0, -1)) {
    assert.ok(text.trim());
    assert.ok(visual.units.length || visual.cells.length || visual.cands.length, text);
    assert.ok(!visual.cands.some(mark => mark.role === "off" || mark.role === "place"), text);
    for (const { cell, role } of visual.cells) if (role === "clue") assert.ok(g.values[cell], text);
    for (const { cell, digit, role } of visual.cands) {
      const available = Boolean(g.cands[cell] & bit(digit));
      assert.equal(available, role !== "blocked", text);
    }
  }
  const { cands } = frames.at(-1).visual;
  assert.deepEqual(
    cands.filter(c => c.role === "off").map(c => [c.cell, c.digit]),
    step.eliminations,
    step.technique
  );
  assert.deepEqual(
    cands.filter(c => c.role === "place").map(c => [c.cell, c.digit]),
    step.placements,
    step.technique
  );
};

test("히든 쿼드: 한 줄에서 네 숫자가 네 칸에만 있으면 그 칸의 다른 후보를 지운다", () => {
  const g = { values: Array(81).fill(0), cands: Array(81).fill(0b111111111) };
  // 1행: 1·2·3·4는 앞 네 칸에만, 뒤 다섯 칸은 5~9만
  for (let c = 4; c < 9; c++) g.cands[c] = 0b111110000;
  const step = hiddenSubset(4)(g);
  assert.ok(step);
  assert.equal(step.technique, "hidden-quad");
  assert.deepEqual(step.digits, [1, 2, 3, 4]);
  assert.deepEqual(step.cells, [0, 1, 2, 3]);
  assert.equal(step.eliminations.length, 4 * 5, "앞 네 칸에서 5~9를 지운다");
  assertLesson(g, step);
});

test("등록된 해법마다 실제 후보에 기반한 관찰·근거·결론을 제공한다", () => {
  const seen = new Set();
  for (const seed of COVERAGE_SEEDS) {
    const g = createGrid(randomPuzzle(seed, 26).puzzle);
    while (!isFilled(g)) {
      const found = nextStep(g);
      if (!found) break;
      assertLesson(g, found.step);
      seen.add(found.step.technique);
      applyStep(g, found.step);
    }
  }
  assert.deepEqual(
    TECHNIQUES.map(t => t.id).filter(id => id !== "hidden-quad" && !seen.has(id)),
    []
  );
});

test("등급·점수: 가장 어려운 해법의 등급, 단계 점수의 합", () => {
  const { puzzle } = randomPuzzle(COVERAGE_SEEDS[0], 26);
  const r = solveLogically(puzzle);
  assert.equal(r.solved, true);
  const expectScore = Object.entries(r.counts).reduce((s, [id, n]) => s + TECHNIQUE_BY_ID[id].score * n, 0);
  assert.equal(r.score, expectScore);
  assert.equal(r.tier, Math.max(...Object.keys(r.counts).map(id => TECHNIQUE_BY_ID[id].tier)));
  assert.equal(TECHNIQUE_BY_ID[/** @type {string} */ (r.hardest)].tier, r.tier);
  // 등급을 낮춰 풀면 못 푼다(더 어려운 해법이 필요했으므로)
  if (r.tier > 1) assert.equal(solveLogically(puzzle, { maxTier: /** @type {1|2|3} */ (r.tier - 1) }).solved, false);
});

test("풀이 순서와 상관없이 등급이 같다: 같은 등급 안에서 해법 순서를 섞어도 최고 등급과, 등급 k까지만 써서 막히는 상태가 같다", () => {
  // 쉬운 해법부터 두는 풀이(탐욕)가 고른 순서 때문에 더 어려운 해법이 필요해지는 일이 없는지 — 해법이 후보를 지우기만 하고
  // 후보가 줄면 쓸 수 있는 해법이 늘기만 하면(단조성) 막히는 상태는 순서와 상관없이 하나다 → 최고 등급이 "꼭 필요한 최소 등급"
  const key = (/** @type {import("../../js/core/logic/grid.js").Grid} */ g) =>
    `${g.values.join("")}|${g.cands.join(",")}`;
  const tiers = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const { puzzle } = randomPuzzle(500 + seed, 22 + (seed % 6));
    const base = solveLogically(puzzle);
    tiers.add(base.tier);
    const stuck = [1, 2, 3, 4].map(k => key(solveLogically(puzzle, { maxTier: /** @type {any} */ (k) }).grid));
    for (let r = 1; r <= 3; r++) {
      const alt = solveLogically(puzzle, { rng: createRng(seed * 100 + r) });
      assert.equal(alt.tier, base.tier, `${seed}번: 최고 등급`);
      assert.equal(alt.solved, base.solved, `${seed}번: 풀림`);
      for (const k of [1, 2, 3, 4]) {
        const g = solveLogically(puzzle, {
          maxTier: /** @type {any} */ (k),
          rng: createRng(seed * 1000 + r * 10 + k),
        }).grid;
        assert.equal(key(g), stuck[k - 1], `${seed}번: 등급 ${k}까지만 쓰면 막히는 상태`);
      }
    }
  }
  assert.ok(tiers.size >= 3, "여러 등급의 퍼즐로 확인했다");
});

test("같은 등급 안의 세분화: hardCount는 가장 높은 등급의 해법을 쓴 횟수", () => {
  let seen = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { puzzle } = randomPuzzle(900 + seed, 22 + (seed % 6));
    const r = solveLogically(puzzle);
    const expected = r.steps.filter(step => TECHNIQUE_BY_ID[step.technique].tier === r.tier).length;
    assert.equal(r.hardCount, expected, `${seed}번`);
    if (r.tier >= 2) {
      assert.ok(r.hardCount >= 1);
      seen++;
    }
  }
  assert.ok(seen > 5, "중급 이상 퍼즐로 확인했다");
});

test("Easter Monster: 기본 생성·난이도용 풀이기는 막혔을 때 틀린 수를 두지 않는다", () => {
  const board = parseBoard(EASTER_MONSTER);
  const { solution } = solve(board);
  const r = solveLogically(board);
  assert.equal(r.solved, false);
  const { g } = checkSound(board, /** @type {number[]} */ (solution));
  assert.equal(isFilled(g), false);
});

test("Easter Monster: SK 루프와 강제 네트의 증명을 따라가며 정답 없이 완주한다", () => {
  const board = parseBoard(EASTER_MONSTER);
  const { solution, count } = solve(board, { limit: 2 });
  assert.equal(count, 1);
  const result = solveLogically(board, { find: nextTeachingStep });
  assert.ok(result.solved);
  assert.deepEqual(result.grid.values, solution);
  assert.equal(result.steps[0].technique, "sk-loop");
  assert.equal(result.steps[0].eliminations.length, 13);
  assert.ok(result.steps.some(step => step.forcingNet && "split" in step.forcingNet));
  const grid = createGrid(board);
  const replay = (start, trace) => {
    const working = cloneGrid(start);
    for (const [i, [cell, digit]] of trace.placements.entries()) {
      assert.ok(working.cands[cell] & bit(digit));
      if (i > 0) {
        const unit = trace.units[i];
        if (unit === null) assert.equal(working.cands[cell], bit(digit));
        else
          assert.deepEqual(
            UNITS[unit].filter(other => working.cands[other] & bit(digit)),
            [cell]
          );
      }
      placeDigit(working, cell, digit);
    }
    if ("contradiction" in trace) {
      const reason = trace.contradiction;
      if ("cell" in reason) {
        assert.equal(working.values[reason.cell], 0);
        assert.equal(working.cands[reason.cell], 0);
      } else {
        assert.ok(
          UNITS[reason.unit].every(
            cell => working.values[cell] !== reason.digit && !(working.cands[cell] & bit(reason.digit))
          )
        );
      }
    }
    return working;
  };
  for (const step of result.steps) {
    for (const [cell, digit] of step.placements) assert.equal(solution[cell], digit);
    for (const [cell, digit] of step.eliminations) {
      assert.ok(grid.cands[cell] & bit(digit));
      assert.notEqual(solution[cell], digit);
    }
    if (step.skLoop) {
      const { locks } = step.skLoop;
      assert.equal(locks.length, step.cells.length);
      for (const cell of step.cells) {
        for (const digit of digitsOf(grid.cands[cell])) {
          assert.ok(locks.some(lock => lock.digit === digit && UNITS[lock.unit].includes(cell)));
        }
      }
      for (const [cell, digit] of step.eliminations) {
        assert.ok(
          !step.cells.includes(cell) && locks.some(lock => lock.digit === digit && UNITS[lock.unit].includes(cell))
        );
      }
      assertLesson(grid, step);
    }
    if (step.forcingNet) {
      const proof = step.forcingNet;
      assert.deepEqual(step.eliminations, [proof.placements[0]]);
      const root = replay(grid, proof);
      if ("split" in proof) {
        const { unit, branches } = proof.split;
        const choices = branches.map(branch => branch.placements[0]);
        const [[cell, digit]] = choices;
        assert.deepEqual(
          choices,
          unit === null
            ? digitsOf(root.cands[cell]).map(d => [cell, d])
            : UNITS[unit].filter(other => root.cands[other] & bit(digit)).map(other => [other, digit])
        );
        for (const branch of branches) replay(root, branch);
      }
      assertLesson(grid, step);
    }
    applyStep(grid, step);
  }
});

test("그림 정보: 모든 해법이 그릴 것을 채우고, 그림이 판과 맞는다(후보가 실제로 있고, 실선은 정말 강한 링크)", () => {
  const seen = new Set();
  const isStrong = (g, [c1, d1], [c2, d2]) => {
    if (c1 === c2) return d1 !== d2 && popcount(g.cands[c1]) === 2;
    if (d1 !== d2) return false;
    return UNITS.some(u => u.includes(c1) && u.includes(c2) && u.filter(c => g.cands[c] & bit(d1)).length === 2);
  };
  for (const seed of COVERAGE_SEEDS) {
    const { puzzle } = randomPuzzle(seed, 26);
    const g = createGrid(puzzle);
    while (!isFilled(g)) {
      const found = nextStep(g);
      if (!found) break;
      const { step, technique } = found;
      const v = step.visual;
      const where = `${technique.id} (${step.detail})`;
      assert.ok(step.detail.length > 0 && step.detail.length < 160, `${where}: 한 줄 설명`);
      for (const u of v.units) assert.ok(u.unit >= 0 && u.unit < 27, where);
      for (const c of v.cells) assert.ok(c.cell >= 0 && c.cell < 81 && !g.values[c.cell], `${where}: 빈칸만 테두리`);
      for (const c of v.cands) {
        if (c.role === "place") continue;
        assert.ok(g.cands[c.cell] & bit(c.digit), `${where}: ${c.cell}의 ${c.digit}는 후보여야 한다`);
      }
      const off = v.cands.filter(c => c.role === "off").map(c => [c.cell, c.digit]);
      assert.deepEqual(off, step.eliminations, `${where}: 지울 후보 = 제거`);
      const place = v.cands.filter(c => c.role === "place").map(c => [c.cell, c.digit]);
      assert.deepEqual(place, step.placements, `${where}: 확정 표시`);
      for (const l of v.links) {
        assert.ok(
          g.cands[l.from[0]] & bit(l.from[1]) && g.cands[l.to[0]] & bit(l.to[1]),
          `${where}: 링크 양 끝은 후보`
        );
        if (l.strong) assert.ok(isStrong(g, l.from, l.to), `${where}: 실선은 강한 링크`);
      }
      // 확정이 아닌 해법은 근거 후보·단위·칸·링크 중 하나 이상을 그린다
      if (!step.placements.length)
        assert.ok(
          v.units.length + v.cells.length + v.links.length + v.cands.filter(c => c.role !== "off").length > 0,
          where
        );
      seen.add(technique.id);
      applyStep(g, step);
    }
  }
  assert.ok(seen.size >= TECHNIQUES.length - 1, "히든 쿼드를 뺀 모든 해법");
});
