// 힌트: 다음 숫자(확정까지의 근거 장면) · 다음 한 수(바로 쓸 수 있는 해법 하나).
// 틀린 숫자·잘못된 메모가 먼저이고, 힌트만 따라가도 끝까지 풀려야 한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyHintStep,
  clearAllNotes,
  createGame,
  fillNotes,
  isComplete,
  place,
  resetNotes,
  toggleNote,
  undo,
  unsetNotes,
} from "../../js/core/game.js";
import { samplePuzzle } from "../../js/core/generator.js";
import { ALL_TECHNIQUE_BY_ID, nextHintStep } from "../../js/core/logic/extended.js";
import { buildScenes, findHint, findNextStep, hintGrid, relevantSteps } from "../../js/core/hint.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { runTask } from "../../js/workers/tasks.js";
import { parseBoard, solve } from "../../js/core/sudoku.js";
import { TECHNIQUE_BY_ID, applyStep, nextStep, solveLogically } from "../../js/core/logic/index.js";
import {
  UNITS,
  bit,
  cellName,
  cloneGrid,
  createGrid,
  hasBatchim,
  josa,
  parseLocations,
  popcount,
  unitName,
} from "../../js/core/logic/grid.js";
import { EASTER_MONSTER } from "../helpers/puzzles.mjs";
import { DEFAULT_KEYMAP, sanitizeKeymap } from "../../js/input/keymap.js";

/** 빈칸마다 메모를 직접 적은 판으로 만든다(풀이기 후보를 그대로 내 메모로) @param {import("../../js/core/game.js").Game} game @param {number[]} cands */
const writeNotes = (game, cands) => {
  game.notes = [...cands];
  game.noteDefined = game.board.map(v => (v ? 0 : 1));
};

test("막힌 판에서도 답 공개 전에 후보 제거와 한 번의 되돌리기를 제공한다", () => {
  for (const [seed, moves] of [
    [101, 18],
    [561, 10],
  ]) {
    const { puzzle, solution } = samplePuzzle(seed, 22 + (seed % 5));
    const grid = createGrid(puzzle);
    for (let move = 0; move < moves; move++) applyStep(grid, nextHintStep(grid).step);
    const game = createGame(seed, "expert-plus", { puzzle: grid.values, solution });
    writeNotes(game, grid.cands);
    const next = findNextStep(game);
    assert.equal(next.kind, "next");
    assert.ok(["death-blossom", "forcing-chain"].includes(next.scene.step.technique));
    assert.ok(["next", "step"].includes(findHint(game).kind));
    assert.ok(applyHintStep(game, next.scene.step));
    const [[cell, digit]] = next.scene.step.eliminations;
    assert.equal(game.notes[cell] & bit(digit), 0);
    undo(game);
    assert.deepEqual(game.notes, grid.cands);
  }
});

test("Easter Monster: 두 게임 힌트 모두 답 보기 없이 직접 입력 판을 완성한다", () => {
  const puzzle = parseBoard(EASTER_MONSTER);
  const { solution } = solve(puzzle, { limit: 2 });
  for (const getHint of [findNextStep, findHint]) {
    const game = createGame(1, "expert-plus", { puzzle, solution, custom: true });
    for (let move = 0; move < 200 && !isComplete(game); move++) {
      const hint = getHint(game);
      assert.ok(hint?.kind === "next" || hint?.kind === "step", `${getHint.name} ${move}: ${hint?.kind}`);
      if (hint.kind === "next") assert.ok(applyHintStep(game, hint.scene.step));
      else {
        const eliminations = hint.scenes.flatMap(({ step }) => step.eliminations);
        assert.ok(applyHintStep(game, { placements: [[hint.cell, hint.digit]], eliminations }));
      }
    }
    assert.ok(isComplete(game), getHint.name);
    assert.deepEqual(game.board, solution);
  }
});

const TIER = { easy: 1, medium: 2, hard: 3, expert: 4 };

for (const level of /** @type {const} */ (["easy", "medium", "hard", "expert"])) {
  test(`${level} 다음 숫자: 힌트만 따라 넣어도 끝까지 풀리고, 장면은 정답과 맞으며 다시 따라가도 성립한다`, () => {
    const g = createGame(4242, level);
    const used = new Set();
    for (let n = 0; n < 81 && !isComplete(g); n++) {
      const h = findHint(g);
      assert.ok(h && h.kind === "step", `${level}: 논리 힌트`);
      assert.equal(h.digit, g.solution[h.cell]);
      const steps = h.scenes.map(s => s.step);
      assert.deepEqual(steps.at(-1)?.placements[0], [h.cell, h.digit]);
      for (const st of steps.slice(0, -1)) assert.equal(st.placements.length, 0);
      for (const [c, d] of steps.flatMap(st => st.eliminations)) assert.notEqual(g.solution[c], d);
      // 장면의 후보 = 그 단계 직전의 후보, 남긴 단계만 따라가도 마지막 확정이 싱글로 성립
      const replay = hintGrid(g);
      for (const scene of h.scenes) {
        assert.deepEqual(scene.cands, replay.cands);
        if (scene.step.placements.length) break;
        applyStep(replay, scene.step);
      }
      const cands = replay.cands[h.cell];
      assert.ok(
        cands === bit(h.digit) ||
          UNITS.some(u => u.includes(h.cell) && u.filter(c => replay.cands[c] & bit(h.digit)).length === 1),
        `${level}: ${steps.map(st => st.technique).join(",")}`
      );
      h.techniques.forEach(t => used.add(TECHNIQUE_BY_ID[t].tier));
      place(g, h.cell, h.digit);
    }
    assert.ok(isComplete(g));
    assert.equal(Math.max(...used), TIER[level], "그 난이도의 해법이 힌트에 나온다");
  });

  test(`${level} 다음 한 수: 한 수씩 적용(제거는 메모에)해도 끝까지 풀린다`, () => {
    const g = createGame(4242, level);
    const used = new Set();
    for (let n = 0; n < 2000 && !isComplete(g); n++) {
      const h = findNextStep(g);
      assert.ok(h && h.kind === "next", `${level}: 한 수`);
      const { step } = h.scene;
      for (const [c, d] of step.placements) assert.equal(g.solution[c], d);
      for (const [c, d] of step.eliminations) assert.notEqual(g.solution[c], d);
      used.add(TECHNIQUE_BY_ID[step.technique].tier);
      assert.ok(applyHintStep(g, step), "판이나 메모가 바뀐다");
    }
    assert.ok(isComplete(g));
    assert.equal(Math.max(...used), TIER[level]);
  });
}

test("다음 한 수는 내 메모를 따른다: 이미 지운 후보는 다시 알려 주지 않고, 적용은 되돌리기 한 번", () => {
  const g = createGame(4242, "hard");
  // 쉬운 수가 없을 때까지 정답을 넣는다
  for (;;) {
    const h = findNextStep(g);
    if (h?.kind !== "next" || !h.scene.step.placements.length) break;
    place(g, h.scene.step.placements[0][0], h.scene.step.placements[0][1]);
  }
  const first = findNextStep(g);
  assert.ok(first?.kind === "next" && first.scene.step.eliminations.length);
  if (first?.kind !== "next") return;
  const before = { notes: g.notes.slice(), defined: g.noteDefined.slice(), history: g.history.length };
  applyHintStep(g, first.scene.step);
  // 메모하지 않았던 칸은 힌트가 본 후보(논리 후보)를 메모로 적은 뒤 지웠다
  for (const [c, d] of first.scene.step.eliminations) {
    assert.equal(g.noteDefined[c], 1, "메모가 생겼다");
    assert.equal(
      g.notes[c],
      first.scene.cands[c] & ~first.scene.step.eliminations.filter(([x]) => x === c).reduce((m, [, y]) => m | bit(y), 0)
    );
    assert.equal(g.notes[c] & bit(d), 0, "지운 후보");
  }
  assert.equal(g.history.length, before.history + 1);
  const second = findNextStep(g);
  assert.notDeepEqual(
    second?.kind === "next" && second.scene.step.eliminations,
    first.scene.step.eliminations,
    "같은 제거를 되풀이하지 않는다"
  );
  undo(g);
  assert.deepEqual({ notes: g.notes, defined: g.noteDefined }, { notes: before.notes, defined: before.defined });
});

test("틀린 숫자, 정답이 빠진 메모 순서로 먼저 알린다", () => {
  const g = createGame(7, "medium");
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const [right, wrong, noted] = empties;
  place(g, right, g.solution[right]);
  // 정답이 빠진 메모
  const other = (g.solution[noted] % 9) + 1;
  toggleNote(g, noted, other, { autoClear: false });
  assert.deepEqual(findHint(g), { kind: "notes", cells: [noted] });
  assert.deepEqual(findNextStep(g), { kind: "notes", cells: [noted] });
  place(g, wrong, (g.solution[wrong] % 9) + 1);
  assert.deepEqual(findHint(g), { kind: "mistake", cells: [wrong] });
  // 메모 고치기: 판에서 계산한 후보로
  const cands = createGrid(g.board).cands;
  assert.ok(resetNotes(g, [noted]));
  assert.equal(g.notes[noted], cands[noted]);
});

test("메모 모두 지우기 직후(S13-F1): 빈칸을 모두 비운 판은 메모 오류가 아니라 cleared로 알리고, 한 칸이라도 메모가 있으면 기존대로", () => {
  const g = createGame(4242, "medium");
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  // 숫자 하나를 맞게 넣은 뒤 모두 지운다 — 채운 칸의 숨은 메모도 비워진다
  place(g, blanks[0], g.solution[blanks[0]]);
  assert.ok(clearAllNotes(g));
  const rest = blanks.slice(1);
  for (const find of [findHint, findNextStep]) {
    const h = find(g);
    assert.equal(h?.kind, "notes");
    assert.equal(h.cleared, true);
    assert.deepEqual(h.cells, rest);
  }
  // 틀린 숫자가 먼저다
  place(g, rest[0], (g.solution[rest[0]] % 9) + 1);
  assert.equal(findHint(g)?.kind, "mistake");
  undo(g);
  // 한 칸에 정답이 든 메모를 적으면 나머지 비운 칸은 기존처럼 정답이 빠진 메모다(cleared 아님)
  toggleNote(g, rest[0], g.solution[rest[0]]);
  assert.deepEqual(findHint(g), { kind: "notes", cells: rest.slice(1) });
  undo(g);
  // 안내의 조작(빈칸 메모 해제) 뒤에는 보통 힌트가 이어진다 — 되돌리기 한 번
  assert.ok(unsetNotes(g, rest));
  assert.ok(["step", "next"].includes(/** @type {any} */ (findHint(g))?.kind));
  assert.equal(findNextStep(g)?.kind, "next");
  undo(g);
  assert.equal(findHint(g)?.cleared, true);
  // 빈칸이 하나도 없으면 cleared가 아니다(다 채운 판에는 힌트가 없다)
  const full = createGame(4242, "medium");
  for (let i = 0; i < 81; i++) if (!full.puzzle[i]) place(full, i, full.solution[i]);
  clearAllNotes(full);
  assert.equal(findHint(full), null);
});

test("후보 채우기: 메모하지 않은 빈칸마다 후보를 적고, 내가 지운 후보는 되살리지 않으며, 되돌리기 한 번", () => {
  const g = createGame(9, "easy");
  const empty = g.puzzle.indexOf(0);
  const cands = createGrid(g.board).cands;
  const keep = cands[empty] & -cands[empty]; // 가장 작은 후보 하나만 남긴 메모
  for (let d = 1; d <= 9; d++) if (keep & bit(d)) toggleNote(g, empty, d);
  const history = g.history.length;
  assert.ok(fillNotes(g));
  assert.equal(g.history.length, history + 1);
  assert.equal(g.notes[empty], keep, "메모가 있던 칸은 그대로");
  g.board.forEach((v, i) => !v && i !== empty && assert.equal(g.notes[i], cands[i]));
  assert.equal(fillNotes(g), false, "더 채울 것이 없다");
  undo(g);
  assert.equal(g.notes.filter(Boolean).length, 1);
  assert.equal(g.noteDefined.filter(Boolean).length, 1);
});

test("근거 단계: 3D Medusa가 막는 빈칸의 후보를 앞에서 지운 단계도 남긴다", () => {
  const medusa = ALL_TECHNIQUE_BY_ID["3d-medusa"];
  // [판 번호, 기본 풀이를 진행한 수, 빈칸, 아직 지우지 않은 후보]: 그 후보는 Medusa의 숫자가 아니라 근거 숫자만 보면 놓친다
  for (const [seed, moves, cell, digit] of [
    [1168, 36, 53, 4],
    [234, 34, 7, 9],
    [118, 26, 56, 6],
    [1231, 23, 28, 3],
  ]) {
    const { puzzle, solution } = samplePuzzle(seed, 22);
    const g = createGrid(puzzle);
    for (let i = 0; i < moves; i++) applyStep(g, nextStep(g).step);
    g.cands[cell] |= bit(digit);
    const start = cloneGrid(g);
    const steps = [];
    /** @param {import("../../js/core/logic/step.js").Step} step */
    const push = step => {
      steps.push(step);
      for (const [c, d] of step.eliminations) assert.notEqual(solution[c], d);
      applyStep(g, step);
    };
    while (g.cands[cell] & bit(digit)) push(nextStep(g).step);
    const removal = steps.at(-1);
    const step = medusa.find(g, e => e.eliminations.length > 1);
    assert.equal(step.emptied, cell, `${seed}번: 막히는 빈칸`);
    assert.ok(!step.cells.includes(cell) && !step.digits.includes(digit));
    push(step);
    while (!steps.at(-1).placements.length) push(nextStep(g).step);
    const kept = relevantSteps(steps);
    assert.ok(kept.includes(step), `${seed}번: Medusa가 근거`);
    assert.ok(kept.includes(removal), `${seed}번: ${removal.technique}이 빠졌다`);
    // 남긴 단계만 따라가도 그 장면의 후보에서 같은 Medusa가 성립한다
    const scene = buildScenes(start, kept).find(s => s.step === step);
    const again = medusa.find({ values: start.values, cands: scene.cands }, e =>
      step.eliminations.every(([c, d]) => e.eliminations.some(([a, b]) => a === c && b === d))
    );
    assert.ok(again, `${seed}번: 남긴 근거로 성립`);
  }
});

test("다 채운 판에는 힌트가 없다", () => {
  const g = createGame(7, "easy");
  g.board = g.solution.slice();
  assert.equal(findHint(g), null);
  assert.equal(findNextStep(g), null);
});

test("논리로 막히는 판이면 후보가 가장 적은 칸의 답을 알려 준다", () => {
  // Platinum Blonde에 첫 히든 싱글을 넣은 뒤의 판.
  const puzzle = parseBoard("000000012000000003002300400001800005060070800000009000008500000900040500475006000");
  const { solution, count } = solve(puzzle, { limit: 2 });
  assert.equal(count, 1);
  const g = createGame(1, "expert-plus", { puzzle, solution, custom: true });
  const minimum = Math.min(...hintGrid(g).cands.filter(Boolean).map(popcount));
  for (const h of [findHint(g), findNextStep(g)]) {
    assert.equal(h?.kind, "reveal");
    assert.equal(g.board[h.cell], 0);
    assert.equal(h.digit, solution[h.cell]);
    assert.equal(popcount(hintGrid(g).cands[h.cell]), minimum);
  }
});

test("기존 해법이 막힌 직접 입력 판에서 추가 해법을 논리 힌트로 보여 준다", () => {
  const puzzle = parseBoard("400700009000604750000090160709000540010000000048000000050380002000907000000020031");
  const { solution } = solve(puzzle);
  const original = solveLogically(puzzle);
  assert.equal(original.solved, false);
  const game = createGame(1, "expert", { puzzle, solution, custom: true });
  game.board = original.grid.values;
  writeNotes(game, original.grid.cands);
  const hint = findNextStep(game);
  assert.equal(hint.kind, "next");
  assert.equal(hint.scene.step.technique, "hidden-rectangle");
  assert.ok(hint.scene.step.eliminations.every(([cell, digit]) => solution[cell] !== digit));
});

test("힌트 키: 기본 H·G·F, 예전에 저장한 키 배치에 없으면 기본값으로 채운다", () => {
  assert.deepEqual(
    [DEFAULT_KEYMAP.HINT, DEFAULT_KEYMAP.NEXT_STEP, DEFAULT_KEYMAP.FILL],
    [["KeyH"], ["KeyG"], ["KeyF"]]
  );
  const { HINT: _a, NEXT_STEP: _b, FILL: _c, ...old } = DEFAULT_KEYMAP;
  const km = sanitizeKeymap(old);
  assert.deepEqual([km.HINT, km.NEXT_STEP, km.FILL], [["KeyH"], ["KeyG"], ["KeyF"]]);
});

test("설명 글의 조사: 받침에 따라 은/는·이/가·과/와·이다/다", () => {
  assert.deepEqual(
    [
      josa(6, "은"),
      josa(2, "은"),
      josa("2행", "과"),
      josa("1번 상자", "과"),
      josa(7, "이다"),
      josa(5, "이다"),
      josa("r3c5", "이"),
    ],
    ["6은", "2는", "2행과", "1번 상자와", "7이다", "5다", "r3c5가"]
  );
  assert.equal(hasBatchim("열"), true);
});

test("장면 그림의 복사본은 원래 판을 바꾸지 않는다", () => {
  const { puzzle } = createGame(3, "medium");
  const g = createGrid(puzzle);
  const empty = puzzle.indexOf(0);
  const copy = cloneGrid(g);
  copy.cands[empty] = 0;
  assert.notEqual(g.cands[empty], 0);
});

test("위치 짚기: 힌트 글에서 칸·행·열·상자 이름을 찾고, 나머지 글은 그대로 둔다", () => {
  for (let c = 0; c < 81; c++) assert.deepEqual(parseLocations(cellName(c)), [{ text: cellName(c), cell: c }]);
  for (let u = 0; u < 27; u++) assert.deepEqual(parseLocations(unitName(u)), [{ text: unitName(u), unit: u }]);
  const text = "5행 2열에 이미 8이 있어요. 같은 3번 상자의 1행·9열 십자와 15행, 행·열은 아니에요.";
  const parts = parseLocations(text);
  assert.equal(parts.map(p => p.text).join(""), text, "이어 붙이면 원래 글");
  assert.deepEqual(
    parts.filter(p => p.cell !== undefined || p.unit !== undefined),
    [
      { text: "5행 2열", cell: 37 },
      { text: "3번 상자", unit: 20 },
      { text: "1행", unit: 0 },
      { text: "9열", unit: 17 },
    ]
  );
  assert.deepEqual(parseLocations("위치 없음"), [{ text: "위치 없음" }]);
  assert.deepEqual(parseLocations(""), []);
});

test("힌트 설명 레퍼런스: 그룹(A·B·C), 중심·날개, 링크, 지시어(이 칸·이 칸들)를 보드 대상에 연결한다", async () => {
  const { parseHintRefs } = await import("../../js/core/hint-explanation.js");
  const wingVisual = {
    units: [],
    cells: [
      { cell: 0, role: "pivot", group: "A" },
      { cell: 1, role: "pattern", group: "B" },
      { cell: 9, role: "pattern", group: "C" },
    ],
    cands: [
      { cell: 10, digit: 5, role: "off" },
      { cell: 11, digit: 5, role: "off" },
    ],
    links: [{ from: [0, 1], to: [1, 1], strong: true }],
  };
  const wingParts = parseHintRefs(
    "중심 A와 날개 B와 C를 보고, 두 날개를 모두 보는 이 칸들에는 5가 들어갈 수 없어요. 강한 링크도 확인해요.",
    wingVisual
  );
  const byText = t => wingParts.find(p => p.text === t);
  assert.equal(byText("중심 A")?.group, "A");
  assert.deepEqual(byText("중심 A")?.cells, [0]);
  assert.equal(byText("날개 B")?.group, "B");
  assert.deepEqual(byText("날개 B")?.cells, [1]);
  assert.equal(byText("C")?.group, "C");
  assert.deepEqual(byText("C")?.cells, [9]);
  assert.deepEqual(byText("두 날개")?.cells, [1, 9]);
  assert.deepEqual(byText("이 칸들")?.cells, [10, 11]);
  assert.equal(byText("강한 링크")?.links, "strong");

  // 영문 약어(AIC·ALS·BUG·3D) 안의 A·B·C·D는 그룹으로 잘못 잡지 않는다
  const acronymParts = parseHintRefs("AIC와 ALS, BUG, 3D Medusa의 A 그룹과 B 그룹", {
    units: [],
    cells: [],
    cands: [
      { cell: 2, digit: 4, role: "a" },
      { cell: 3, digit: 4, role: "b" },
    ],
    links: [],
  });
  const found = acronymParts.filter(p => p.group).map(p => p.text);
  assert.deepEqual(found, ["A 그룹", "B 그룹"]);
});

test("힌트 설명 지시어: 바로 앞에서 부른 칸이 그림의 칸과 다르면 글을 따른다(유니크 렉탱글 바닥, 강제 네트의 갈림 칸)", async () => {
  const { explainStepForDetail, parseHintRefs } = await import("../../js/core/hint-explanation.js");
  const cellsOf = part => (part?.cell === undefined ? (part?.cells ?? []) : [part.cell]);
  /** @param {string} id @param {number} n @param {"full" | "brief"} detail */
  const firstFrame = (id, n, detail) => {
    const game = createPractice(id, n);
    const scene = practiceScene(game);
    const [{ text, visual }] = explainStepForDetail(scene, game.board, detail);
    return { scene, parts: parseHintRefs(text, visual) };
  };
  // "7행 2열, 7행 4열, 8행 4열은 3·8 두 후보만 남아 있어요. 이 칸들을 바닥": 네 칸이 아니라 두 후보뿐인 칸만
  for (const id of [1, 2, 3, 4, 5, 6].map(n => `unique-rectangle-${n}`).concat("hidden-rectangle"))
    for (const n of [0, 1, 2, 3]) {
      const { scene, parts } = firstFrame(id, n, "full");
      const at = parts.findIndex(p => p.text === "이 칸들");
      assert.ok(at > 0, `${id}#${n}`);
      const corners = new Set(parts.slice(0, at).flatMap(p => (p.cell === undefined ? [] : [p.cell])));
      assert.equal(corners.size, 4, `${id}#${n}`);
      const floor = [...corners].filter(cell => popcount(scene.cands[cell]) === 2);
      assert.deepEqual(new Set(cellsOf(parts[at])), new Set(floor), `${id}#${n}`);
      assert.ok(floor.length < 4);
    }
  // "2행 6열의 1 후보를 넣는다고 두면 … 5행 8열에 남은 후보는 2·6뿐이에요. 이 칸에는": 가정한 칸이 아니라 후보가 둘 남은 칸
  let splits = 0;
  for (const n of [0, 1, 2, 3]) {
    const { scene, parts } = firstFrame("forcing-net", n, "brief");
    const at = parts.findIndex(p => p.text === "이 칸");
    if (at < 0) continue;
    const { split } = scene.step.forcingNet;
    assert.equal(split.unit, null);
    assert.deepEqual(cellsOf(parts[at]), [split.branches[0].placements[0][0]], `forcing-net#${n}`);
    splits++;
  }
  assert.ok(splits >= 2);
});

test("힌트 설명 지시어: 앞 문장보다 멀거나 칸 수가 다르면 그림의 칸을 그대로 쓴다", async () => {
  const { parseHintRefs } = await import("../../js/core/hint-explanation.js");
  const visual = { units: [], cells: [{ cell: 40, role: "pivot" }], cands: [], links: [] };
  const target = text => parseHintRefs(text, visual).find(p => p.text === "이 칸");
  assert.equal(target("1행 1열에는 2가 남아요. 이 칸에 넣어요.")?.cell, 0);
  assert.equal(target("1행 1열에는 2가 남아요. 가운데를 보세요. 이 칸에 넣어요.")?.cell, 40);
  assert.equal(target("1행 1열, 1행 2열에는 2가 남아요. 이 칸에 넣어요.")?.cell, 40);
  assert.equal(target("이 칸에 넣어요. 1행 1열은 비워 둬요.")?.cell, 40);
});

test("Worker 힌트 작업: runTask('hint' | 'nextStep')는 findHint · findNextStep과 같고 구조화 복제 후에도 같다", () => {
  const game = createGame(4242, "expert");
  /** @param {import("../../js/core/game.js").Game} g */
  const pick = g => ({
    puzzle: g.puzzle,
    solution: g.solution,
    board: g.board,
    notes: g.notes,
    noteDefined: g.noteDefined,
    practiceCandidates: g.practiceCandidates,
  });
  const check = (/** @type {import("../../js/core/game.js").Game} */ g) => {
    for (const [task, fn] of /** @type {const} */ ([
      ["hint", findHint],
      ["nextStep", findNextStep],
    ])) {
      const actual = runTask(task, [structuredClone(pick(g))]);
      assert.deepEqual(actual, fn(g));
      assert.deepEqual(structuredClone(actual), actual);
    }
  };
  check(game);
  // N23: 직접 정한 메모(일부 후보를 지운 칸)와 메모하지 않은 칸이 섞여도 같다
  const first = findNextStep(game);
  assert.ok(first?.kind === "next");
  if (first?.kind === "next") applyHintStep(game, first.scene.step);
  check(game);
});
