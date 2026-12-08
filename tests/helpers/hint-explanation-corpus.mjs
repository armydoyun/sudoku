// 힌트 설명 동등성 코퍼스(AICO-05A A1, 설계서 docs/AICO_05_BLUEPRINT.md §4 05A). 결과·범위·누락은 docs/AICO_05_CORPUS.md.
// 실제 Step과 "그 단계 직전" 후보·판을 앱이 쓰는 길 그대로 만든다(후보를 다시 계산하거나 정규화하지 않는다).
//   kind real       실제 퍼즐 상태: 연습 예제·튜토리얼·새 연습(퀴즈)·풀이기 진행·게임 힌트·Easter Monster·기존 시험의 실제 판
//   kind artificial 실제 해법 탐색이 낸 Step이지만 판이 스도쿠가 아닌 시험용 격자(기존 시험의 히든 쿼드)
//   kind synthetic  손으로 만든 Step이나 실제 Step을 일부러 섞은 것(fallback·분기 우선순위 확인). 실제 해법 사례로 세지 않는다
// 같은 입력(단계·후보·판)이 다시 나오면 처음 것만 남기고 원천별 중복 수를 센다. 모든 원천은 결정적이다(시드 고정, Math.random 없음).
import { EASTER_MONSTER, randomPuzzle } from "./puzzles.mjs";
import { parseBoard, solve } from "../../js/core/sudoku.js";
import { bit, createGrid, isFilled } from "../../js/core/logic/grid.js";
import { applyStep, nextStep, solveLogically } from "../../js/core/logic/index.js";
import { hiddenSubset } from "../../js/core/logic/basic.js";
import { frankenSwordfish } from "../../js/core/logic/fish.js";
import { makeStep } from "../../js/core/logic/step.js";
import { ALL_TECHNIQUES, nextHintStep, nextTeachingStep } from "../../js/core/logic/extended.js";
import { createPractice, generatePractice, practiceScene } from "../../js/core/practice.js";
import { PRACTICE_BOARDS } from "../../js/core/practice-boards.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { createGame, isComplete, place } from "../../js/core/game.js";
import { findHint, findNextStep } from "../../js/core/hint.js";
import { samplePuzzle } from "../../js/core/generator.js";

/** tests/unit/logic.test.mjs와 같은 시드(randomPuzzle(seed, 26)을 풀면 히든 쿼드를 뺀 기본 해법이 모두 쓰인다) */
export const COVERAGE_SEEDS = [
  104742, 209471, 523658, 628387, 733116, 1780406, 3246612, 3560799, 4189173, 8064146, 11729661, 27020095, 182752118,
];

/** isExpertTechnique에 넘길 id: 등록된 모든 해법 + 등록되지 않은 값(프로토타입 이름 포함) */
export const EXPERT_IDS = [...ALL_TECHNIQUES.map(t => t.id), "", "unknown", "constructor", "toString", "__proto__"];

/**
 * @typedef {import("../../js/core/hint.js").Scene} Scene
 * @typedef {{ id: string, kind: "real" | "artificial" | "synthetic", source: string, origin: string, technique: string, tags: string[], scene: Scene, board: number[] }} Case
 * @typedef {{ id: string, origin: string, text: string, visual: import("../../js/core/logic/step.js").Visual }} RefCase
 */

/** 참조 해석만 보는 사례(설명 생성과 독립 — collectGroups·parseHintRefs). 앞 둘은 tests/unit/hint.test.mjs의 그림 그대로 */
export const REF_CASES = /** @type {RefCase[]} */ ([
  {
    id: "refs/wing",
    origin: "tests/unit/hint.test.mjs 힌트 설명 레퍼런스",
    text: "중심 A와 날개 B와 C를 보고, 두 날개를 모두 보는 이 칸들에는 5가 들어갈 수 없어요. 강한 링크도 확인해요.",
    visual: {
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
    },
  },
  {
    id: "refs/acronym",
    origin: "tests/unit/hint.test.mjs 힌트 설명 레퍼런스(영문 약어)",
    text: "AIC와 ALS, BUG, 3D Medusa의 A 그룹과 B 그룹",
    visual: {
      units: [],
      cells: [],
      cands: [
        { cell: 2, digit: 4, role: "a" },
        { cell: 3, digit: 4, role: "b" },
      ],
      links: [],
    },
  },
  {
    id: "refs/groups-units-faint",
    origin: "synthetic: 두 묶음·묶음 D·약한 링크(옅은 링크 제외)·단위 그룹",
    text: "두 묶음을 보면 묶음 D와 그룹 C, 약한 링크, 강한 링크, 중심이 있어요. 이 자리에는 3이 들어갈 수 없어요.",
    visual: {
      units: [{ unit: 4, role: "base", group: "D" }],
      cells: [
        { cell: 40, role: "a", group: "D" },
        { cell: 41, role: "b", group: "C" },
      ],
      cands: [
        { cell: 40, digit: 3, role: "on", group: "D" },
        { cell: 50, digit: 3, role: "off" },
      ],
      links: [
        { from: [40, 3], to: [41, 3], strong: false },
        { from: [41, 3], to: [42, 3], strong: true, faint: true },
      ],
    },
  },
  {
    id: "refs/this-cells-context",
    origin: "synthetic: 지시어 문맥(이 칸·이 칸들·이 두 칸, 지우는 문맥과 아닌 문맥)",
    text: "이 칸에는 7이 들어가요. 이 두 칸에는 7이 들어갈 수 없어요. 이 칸들을 보세요. 이 세 칸은 그대로예요.",
    visual: {
      units: [],
      cells: [
        { cell: 20, role: "pattern" },
        { cell: 21, role: "pattern" },
        { cell: 22, role: "clue" },
      ],
      cands: [
        { cell: 30, digit: 7, role: "off" },
        { cell: 31, digit: 7, role: "off" },
        { cell: 20, digit: 7, role: "place" },
      ],
      links: [],
    },
  },
  {
    id: "refs/this-cell-priority",
    origin: "synthetic: '이 칸'·'이 자리'는 확정 칸 → 테두리 칸 → 지울 칸 순(셋이 모두 한 칸씩이고 서로 다를 때)",
    text: "이 칸에는 4를 넣을 수 있어요. 이 자리도 같아요.",
    visual: {
      units: [],
      cells: [{ cell: 5, role: "pattern" }],
      cands: [
        { cell: 6, digit: 4, role: "place" },
        { cell: 7, digit: 4, role: "off" },
      ],
      links: [],
    },
  },
  {
    id: "refs/this-cell-off-only",
    origin: "synthetic: 확정·테두리 칸이 없으면 '이 칸'은 지울 칸 하나",
    text: "이 칸에는 4가 들어갈 수 없어요.",
    visual: {
      units: [],
      cells: [{ cell: 8, role: "clue" }],
      cands: [{ cell: 7, digit: 4, role: "off" }],
      links: [],
    },
  },
  {
    id: "refs/these-cells-single",
    origin: "synthetic: '이 칸들'이 가리키는 칸이 하나뿐이면 cell 하나로, 두 그룹은 그룹이 정확히 둘일 때만",
    text: "이 칸들에는 2가 들어갈 수 없어요. 두 그룹을 함께 보세요.",
    visual: {
      units: [],
      cells: [],
      cands: [
        { cell: 12, digit: 2, role: "off" },
        { cell: 13, digit: 5, role: "a" },
        { cell: 14, digit: 5, role: "b" },
      ],
      links: [],
    },
  },
]);

const inputKey = (/** @type {Scene} */ scene, /** @type {number[]} */ board) =>
  JSON.stringify([scene.step, scene.cands, board]);

const pad = (/** @type {number} */ n) => String(n).padStart(3, "0");

/**
 * 코퍼스를 만든다(결정적). 반환: 사례 목록과 원천별 통계(만든 수·중복으로 뺀 수)
 * @returns {{ cases: Case[], sources: Array<{ source: string, made: number, duplicates: number }>, merged: Array<{ id: string, of: string }> }}
 */
export const buildCorpus = () => {
  /** @type {Case[]} */
  const cases = [];
  /** @type {Map<string, string>} 입력 → 처음 만든 사례 id */
  const keys = new Map();
  /** @type {Map<string, { source: string, made: number, duplicates: number }>} */
  const sources = new Map();
  /** @type {Array<{ id: string, of: string }>} 같은 입력이라 뺀 기존 시험 사례(어느 사례와 같은지) */
  const merged = [];
  const tutorial = new Map(TUTORIAL.map(lesson => [`${lesson.technique}#${lesson.example}`, lesson.id]));

  /** @param {Omit<Case, "technique" | "tags"> & { tags?: string[] }} item */
  const add = item => {
    const stat = sources.get(item.source) ?? { source: item.source, made: 0, duplicates: 0 };
    sources.set(item.source, stat);
    const key = inputKey(item.scene, item.board);
    const same = keys.get(key);
    if (same) {
      stat.duplicates += 1;
      if (item.source === "tests" || item.source === "artificial" || item.source === "synthetic")
        merged.push({ id: item.id, of: same });
      return;
    }
    keys.set(key, item.id);
    stat.made += 1;
    cases.push({ ...item, technique: item.scene.step.technique, tags: item.tags ?? [] });
  };

  // 1) 연습 예제(원본 4판): 해법 연습 시작·해법 설명 화면(ui/technique)·hint-preview가 쓰는 장면. 튜토리얼 단계는 이 중 하나를 쓴다
  for (const { id } of ALL_TECHNIQUES)
    for (let sequence = 0; sequence < PRACTICE_BOARDS[id].length; sequence++) {
      const game = createPractice(id, sequence);
      const scene = game && practiceScene(game);
      if (!game || !scene) continue;
      const lesson = tutorial.get(`${id}#${sequence}`);
      add({
        id: `practice/${id}#${sequence}`,
        kind: "real",
        source: "practice",
        origin: "createPractice(id, 0..3) → practiceScene, board = game.board",
        scene,
        board: game.board,
        tags: lesson ? [`tutorial:${lesson}`] : [],
      });
    }

  // 2) 새 연습 판(퀴즈·새 연습): 무작위 판 탐색 또는 예제 판 대칭 변형
  for (const { id } of ALL_TECHNIQUES) {
    const game = generatePractice(id, 1);
    const scene = game && practiceScene(game);
    if (!game || !scene) continue;
    add({
      id: `generated/${id}@1`,
      kind: "real",
      source: "generated",
      origin: "generatePractice(id, 1) → practiceScene, board = game.board (core/quiz와 같은 길)",
      scene,
      board: game.board,
    });
  }

  // 2b) 드문 분기를 채우는 새 연습 판: 시드를 차례로 찾아 처음 걸린 것(3D Medusa wrap의 두 후보 충돌은 위 원천에 실제 사례가 없다 —
  //     generatePractice("3d-medusa", 2..60)에서 5·26·40·53이 이 갈래, 7이 빈칸 갈래)
  for (const [id, seed] of /** @type {const} */ ([["3d-medusa", 5]])) {
    const game = generatePractice(id, seed);
    const scene = game && practiceScene(game);
    if (!game || !scene) continue;
    add({
      id: `generated/${id}@${seed}`,
      kind: "real",
      source: "generated",
      origin: `generatePractice(${id}, ${seed}) — 드문 분기`,
      scene,
      board: game.board,
    });
  }

  // 3) 기본 풀이기 진행(COVERAGE_SEEDS): tests/unit/logic.test.mjs가 설명을 확인하는 단계들
  for (const seed of COVERAGE_SEEDS) {
    const g = createGrid(randomPuzzle(seed, 26).puzzle);
    for (let n = 0; !isFilled(g); n++) {
      const found = nextStep(g);
      if (!found) break;
      add({
        id: `solver/${seed}/${pad(n)}`,
        kind: "real",
        source: "solver",
        origin: "randomPuzzle(COVERAGE_SEEDS, 26) + nextStep, 단계 직전 g.cands·g.values",
        scene: { step: found.step, cands: g.cands.slice() },
        board: g.values.slice(),
      });
      applyStep(g, found.step);
    }
  }

  // 4) 게임 힌트 탐색(nextTeachingStep) 진행: 같은 시드에서 확장 해법이 끼는 경로
  for (const seed of COVERAGE_SEEDS) {
    const g = createGrid(randomPuzzle(seed, 26).puzzle);
    for (let n = 0; !isFilled(g); n++) {
      const found = nextTeachingStep(g);
      if (!found) break;
      add({
        id: `teaching/${seed}/${pad(n)}`,
        kind: "real",
        source: "teaching",
        origin: "randomPuzzle(COVERAGE_SEEDS, 26) + nextTeachingStep",
        scene: { step: found.step, cands: g.cands.slice() },
        board: g.values.slice(),
      });
      applyStep(g, found.step);
    }
  }

  // 5) 다음 숫자 힌트(findHint): relevantSteps로 고른 단계만 따라간 장면 후보(buildScenes), board = 게임 판
  for (const level of /** @type {const} */ (["easy", "medium", "hard", "expert"])) {
    const game = createGame(4242, level);
    for (let move = 0; move < 81 && !isComplete(game); move++) {
      const hint = findHint(game);
      if (!hint || hint.kind !== "step") break;
      const board = game.board.slice();
      hint.scenes.forEach((scene, i) =>
        add({
          id: `hint/${level}/${pad(move)}.${i}`,
          kind: "real",
          source: "hint",
          origin: "createGame(4242, level) + findHint 반복(tests/unit/hint.test.mjs와 같은 판)",
          scene,
          board,
        })
      );
      place(game, hint.cell, hint.digit);
    }
  }

  // 6) Easter Monster: SK 루프·강제 네트(분기)·니시오가 실제로 나오는 판(tests/unit/logic.test.mjs·hint.test.mjs)
  {
    const board = parseBoard(EASTER_MONSTER);
    const result = solveLogically(board, { find: nextTeachingStep });
    const g = createGrid(board);
    result.steps.forEach((step, n) => {
      add({
        id: `easter/${pad(n)}`,
        kind: "real",
        source: "easter",
        origin: "solveLogically(EASTER_MONSTER, { find: nextTeachingStep }) 단계 재생",
        scene: { step, cands: g.cands.slice() },
        board: g.values.slice(),
      });
      applyStep(g, step);
    });
  }

  // 7) 기존 시험의 실제 판
  {
    // 프랑켄 소드피시: 상자가 덮개에 있는 변형(tests/unit/logic.test.mjs)
    const { puzzle } = samplePuzzle(25, 22);
    const grid = createGrid(puzzle);
    for (let move = 0; move < 31; move++) applyStep(grid, nextHintStep(grid).step);
    const step = frankenSwordfish(grid, effect =>
      effect.eliminations.some(([cell, digit]) => cell === 75 && digit === 6)
    );
    if (step)
      add({
        id: "test/franken-box-cover",
        kind: "real",
        source: "tests",
        origin: "tests/unit/logic.test.mjs 프랑켄 소드피시: samplePuzzle(25, 22) + 31수",
        scene: { step, cands: grid.cands.slice() },
        board: grid.values.slice(),
      });
  }
  for (const [seed, moves, label] of /** @type {const} */ ([
    [561, 10, "death-blossom"],
    [101, 18, "forcing-chain"],
  ])) {
    // 논리 힌트가 막힌 판(tests/unit/logic.test.mjs·hint.test.mjs)
    const { puzzle } = samplePuzzle(seed, 22 + (seed % 5));
    const grid = createGrid(puzzle);
    for (let move = 0; move < moves; move++) applyStep(grid, nextHintStep(grid).step);
    const found = nextTeachingStep(grid);
    if (found)
      add({
        id: `test/stuck-${label}`,
        kind: "real",
        source: "tests",
        origin: `tests/unit/logic.test.mjs 막힌 판: samplePuzzle(${seed}) + ${moves}수 → nextTeachingStep`,
        scene: { step: found.step, cands: grid.cands.slice() },
        board: grid.values.slice(),
      });
  }
  for (const [id, label] of [
    ["remote-pairs", "teaching-remote-pairs"],
    ["franken-swordfish", "teaching-franken"],
  ]) {
    // 새 해법: 연습 판에서 nextTeachingStep이 고르는 단계(tests/unit/logic.test.mjs)
    const game = /** @type {NonNullable<ReturnType<typeof createPractice>>} */ (createPractice(id));
    const grid = { values: game.puzzle, cands: /** @type {number[]} */ (game.practiceCandidates) };
    const found = nextTeachingStep(grid);
    if (found)
      add({
        id: `test/${label}`,
        kind: "real",
        source: "tests",
        origin: `tests/unit/logic.test.mjs 새 해법: createPractice(${id}) → nextTeachingStep`,
        scene: { step: found.step, cands: grid.cands },
        board: game.puzzle,
      });
  }
  {
    // 기존 해법이 막힌 직접 입력 판의 히든 렉탱글(tests/unit/hint.test.mjs)
    const puzzle = parseBoard("400700009000604750000090160709000540010000000048000000050380002000907000000020031");
    const { solution } = solve(puzzle);
    const original = solveLogically(puzzle);
    const game = createGame(1, "expert", { puzzle, solution: /** @type {number[]} */ (solution), custom: true });
    game.board = original.grid.values;
    game.notes = [...original.grid.cands];
    game.noteDefined = game.board.map(v => (v ? 0 : 1));
    const hint = findNextStep(game);
    if (hint?.kind === "next")
      add({
        id: "test/custom-hidden-rectangle",
        kind: "real",
        source: "tests",
        origin: "tests/unit/hint.test.mjs 직접 입력 판 → findNextStep",
        scene: hint.scene,
        board: game.board,
      });
  }
  {
    // 히든 쿼드: 실제 탐색(hiddenSubset(4))이지만 판은 시험용 격자(tests/unit/logic.test.mjs)
    const g = { values: Array(81).fill(0), cands: Array(81).fill(0b111111111) };
    for (let c = 4; c < 9; c++) g.cands[c] = 0b111110000;
    const step = hiddenSubset(4)(g);
    if (step)
      add({
        id: "artificial/hidden-quad",
        kind: "artificial",
        source: "artificial",
        origin: "tests/unit/logic.test.mjs 히든 쿼드 시험 격자",
        scene: { step, cands: g.cands },
        board: g.values,
      });
  }

  // 8) 합성: fallback과 full/brief 분기 우선순위 차이(실제 사례로 세지 않는다)
  const real = (/** @type {(c: Case) => boolean} */ match) => {
    const found = cases.find(c => c.kind === "real" && match(c));
    if (!found) throw new Error("합성 사례의 바탕이 될 실제 사례가 없다");
    return found;
  };
  /** @param {string} id @param {string} origin @param {Case} base @param {object} step */
  const synthetic = (id, origin, base, step) =>
    add({
      id: `synthetic/${id}`,
      kind: "synthetic",
      source: "synthetic",
      origin,
      scene: { step: /** @type {any} */ (step), cands: base.scene.cands },
      board: base.board,
    });
  {
    // W-Wing: 강한 링크 근거 단위(tests/unit/practice.test.mjs W-Wing 시험의 makeStep 그대로)
    const cands = Array(81).fill(0);
    for (const cell of [0, 1, 4, 27, 64]) cands[cell] = bit(3);
    for (const cell of [27, 28, 64]) cands[cell] |= bit(7);
    const step = makeStep("w-wing", {
      cells: [27, 64, 0, 1],
      eliminations: [[28, 7]],
      visual: {
        links: [
          { from: [27, 3], to: [0, 3], strong: false },
          { from: [0, 3], to: [1, 3], strong: true },
          { from: [1, 3], to: [64, 3], strong: false },
        ],
      },
    });
    add({
      id: "synthetic/w-wing-strong-unit",
      kind: "synthetic",
      source: "synthetic",
      origin: "tests/unit/practice.test.mjs W-Wing 시험의 makeStep",
      scene: { step, cands },
      board: Array(81).fill(0),
    });
  }
  const xWing = real(c => c.technique === "x-wing");
  synthetic(
    "unknown-technique",
    "실제 X-Wing 단계의 id만 등록되지 않은 값으로: 자세히 기본 두 장면 fallback, 요약은 SUMMARY 없음 → 첫 장면 글",
    xWing,
    { ...xWing.scene.step, technique: "unknown-technique" }
  );
  const finned = real(c => c.technique.startsWith("finned-"));
  synthetic(
    "finned-without-fin",
    "실제 finned 단계에서 지느러미(b) 표시만 뺌: 자세히가 먼저 던지므로 요약의 지느러미 guard 실패 분기에는 닿지 못한다(오류 계약 기록)",
    finned,
    {
      ...finned.scene.step,
      visual: { ...finned.scene.step.visual, cands: finned.scene.step.visual.cands.filter(m => m.role !== "b") },
    }
  );
  const sk = real(c => Boolean(c.scene.step.skLoop));
  const net = real(c => Boolean(c.scene.step.forcingNet));
  synthetic(
    "sk-loop-with-net",
    "실제 SK 루프 단계에 실제 강제 네트 증명을 덧붙임: 자세히는 forcingNet 먼저, 요약은 skLoop 먼저",
    sk,
    { ...sk.scene.step, forcingNet: net.scene.step.forcingNet }
  );
  const forcing = real(c => Boolean(c.scene.step.forcing));
  synthetic(
    "forcing-with-net",
    "실제 니시오 단계에 실제 강제 네트 증명을 덧붙임: 자세히는 forcing 먼저, 요약은 forcingNet 먼저",
    forcing,
    { ...forcing.scene.step, forcingNet: net.scene.step.forcingNet }
  );
  const aic = real(c => c.technique === "aic" && Boolean(c.scene.step.chain));
  synthetic(
    "fish-with-chain",
    "실제 X-Wing 단계에 실제 AIC 사슬을 덧붙임: 자세히는 chain 먼저(전문가 아님 → 도입 없음), 요약은 Fish 규칙 먼저",
    xWing,
    { ...xWing.scene.step, chain: aic.scene.step.chain }
  );

  return { cases, sources: [...sources.values()], merged };
};
