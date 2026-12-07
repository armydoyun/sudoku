import test from "node:test";
import assert from "node:assert/strict";
import { applyHintStep, place, serializeGame, restoreGame, toggleNote } from "../../js/core/game.js";
import { createPractice, practiceProgress, practiceScene } from "../../js/core/practice.js";
import { PRACTICE_BOARDS } from "../../js/core/practice-boards.js";
import { UNITS, bit, createGrid, digitsOf, hasBatchim } from "../../js/core/logic/grid.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { makeStep } from "../../js/core/logic/step.js";
import { explainStep, explainStepForDetail, isExpertTechnique } from "../../js/core/hint-explanation.js";
import { SUMMARY } from "../../js/core/glossary.js";

for (const { id, find } of ALL_TECHNIQUES) {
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
      if (sequence < originals.length) {
        assert.ok(explainStep(scene, game.board).length >= 3);
        const [rule, conclusion] = explainStepForDetail(scene, game.board, "brief");
        const detailed = explainStepForDetail(scene, game.board, "full");
        assert.ok(
          rule.text && !/^(그래서|따라서|반대로|이때|두 경우 모두)/.test(rule.text),
          `${id}: 앞 장면 없이 읽히는 규칙`
        );
        assert.deepEqual(rule.visual.units, conclusion.visual.units);
        const target = scene.step.placements[0]?.[0];
        assert.deepEqual(
          rule.visual.cells,
          id === "hidden-single"
            ? conclusion.visual.cells.filter(mark => mark.cell !== target)
            : conclusion.visual.cells
        );
        assert.deepEqual(rule.visual.links, conclusion.visual.links);
        if (id === "bug-plus-one") {
          assert.deepEqual(
            rule.visual.cands.map(({ cell, digit, role }) => [cell, digit, role]),
            digitsOf(scene.cands[target]).map(digit => [target, digit, "on"])
          );
        } else {
          assert.deepEqual(
            rule.visual.cands,
            conclusion.visual.cands.filter(mark => !["off", "place"].includes(mark.role))
          );
        }
        assert.deepEqual(conclusion, detailed.at(-1), `${id}: 두 모드에서 같은 결론과 그림`);
        // 첫 결과 이후에도 찾는 확정·제거가 정답과 일치하는지 표본을 확인한다.
        let checked = 0;
        find({ values: game.puzzle, cands: scene.cands }, ({ placements, eliminations }) => {
          for (const [cell, digit] of placements) assert.equal(game.solution[cell], digit);
          for (const [cell, digit] of eliminations) assert.notEqual(game.solution[cell], digit);
          return ++checked === 32;
        });
      }
      applyHintStep(game, scene.step);
      assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
      assert.ok(game.board.includes(0));
    }
    assert.equal(layouts.size, originals.length);
    assert.equal(boards.size, originals.length * 9);
  });
}

test("니시오 자세히: 싱글과 모순에서 원래 후보가 막힌 이유를 그림으로 표시한다", () => {
  const game = createPractice("forcing-chain", 0);
  const scene = practiceScene(game);
  const frames = explainStepForDetail(scene, game.board, "full");
  assert.match(frames[1].text, /1행 8열에 7을 넣으면 같은 8열에 있는 3행 8열의 7/);
  assert.deepEqual(
    frames[1].visual.cands.map(({ cell, digit, role }) => [cell, digit, role]),
    [
      [7, 7, "assumed-in"],
      [25, 7, "assumed-out"],
      [25, 3, "assumed-in"],
    ]
  );
  const { unit, digit } = scene.step.forcing.contradiction;
  assert.deepEqual(
    frames
      .at(-2)
      .visual.cands.filter(mark => mark.role === "assumed-out")
      .map(mark => mark.cell)
      .sort((a, b) => a - b),
    UNITS[unit].filter(cell => scene.cands[cell] & bit(digit))
  );
});

test("요약: 현재 후보의 전제와 해법별 근거를 짚고 확정 숫자는 결론에 둔다", () => {
  const rule = (id, sequence = 0) => {
    const game = createPractice(id, sequence);
    const scene = practiceScene(game);
    return explainStepForDetail(scene, game.board, "brief")[0].text;
  };
  assert.match(rule("naked-single", 3), /이미 제외된 7.*9행 7열/);
  assert.match(rule("w-wing"), /2행 7열.*3행 2열.*1행.*1행 2열, 1행 7열/);
  assert.match(rule("unique-rectangle-3"), /추가 숫자.*한 자리.*함께/);
  assert.match(rule("unique-rectangle-4"), /자리는 지붕.*다른 지붕/);
  assert.match(rule("hidden-rectangle"), /두 이웃 모서리.*맞은편 모서리/);
  assert.match(rule("3d-medusa"), /A의 .*행 .*열.*B의 .*행 .*열/);
  assert.doesNotMatch(rule("hidden-single"), /4행 5열/);
  assert.doesNotMatch(rule("bug-plus-one"), /7/);
  assert.match(rule("bug-plus-one"), /미배치 숫자 자리가 모두 두 곳/);
});

test("데스 블로섬: 요약은 공통 후보에 집중하고 자세히는 묶음의 제거 전후를 보여 준다", () => {
  const game = createPractice("death-blossom", 0);
  const scene = practiceScene(game);
  const [rule] = explainStepForDetail(scene, game.board, "brief");
  const [, petal] = explainStepForDetail(scene, game.board, "full");
  assert.match(rule.text, /칸 수만큼 남은 숫자.*9/);
  assert.doesNotMatch(rule.text, /3행 5열, 7행 5열/);
  assert.match(petal.text, /2·3·6·9.*2 후보가 빠져요.*3·6·9/);
});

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
  applyHintStep(game, scene.step);
  const restored = restoreGame(serializeGame(game), ["hard"]);
  assert.equal(restored.practice, "x-wing");
  assert.deepEqual(practiceProgress(restored, scene), {
    complete: false,
    correction: { kind: "notes", cells: [cell] },
  });
  toggleNote(restored, cell, other);
  assert.deepEqual(practiceProgress(restored, scene), { complete: true, correction: null });
});

test("네이키드 싱글이 두 칸에 있으면 풀이기가 처음 찾은 칸과 나중에 찾은 칸을 모두 인정한다", () => {
  for (const [cell, digit] of [
    [19, 9],
    [67, 8],
  ]) {
    const game = createPractice("naked-single");
    const scene = practiceScene(game);
    assert.deepEqual(scene.step.placements, [[19, 9]]);
    place(game, cell, digit);
    assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
  }
  const game = createPractice("naked-single");
  const scene = practiceScene(game);
  place(game, 67, 9);
  assert.deepEqual(practiceProgress(game, scene), { complete: false, correction: { kind: "mistake", cells: [67] } });
});

test("다른 포인팅의 후보를 일부 지우면 그 패턴을 힌트로 보여 주고 마저 지우면 완료한다", () => {
  const game = createPractice("pointing", 1);
  const scene = practiceScene(game);
  assert.deepEqual(scene.step.eliminations, [
    [12, 4],
    [14, 4],
  ]);
  toggleNote(game, 56, 8);
  const progress = practiceProgress(game, scene);
  assert.equal(progress.complete, false);
  assert.equal(progress.correction, null);
  assert.deepEqual(progress.alternative.step.eliminations, [
    [56, 8],
    [74, 8],
  ]);
  toggleNote(game, 74, 8);
  assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
});

test("전문가 연습에서는 처음 찾은 체인과 다른 AIC의 제거도 인정한다", () => {
  const game = createPractice("aic");
  const scene = practiceScene(game);
  assert.deepEqual(scene.step.eliminations, [[28, 6]]);
  toggleNote(game, 10, 2);
  toggleNote(game, 38, 2);
  assert.deepEqual(practiceProgress(game, scene), { complete: true, correction: null });
});

test("모든 해법의 힌트 설명: 전용 장면을 쓰고, 마지막 장면은 앞에서 보인 근거를 모두 모은다", () => {
  for (const { id } of ALL_TECHNIQUES) {
    for (let sequence = 0; sequence < PRACTICE_BOARDS[id].length; sequence++) {
      const game = createPractice(id, sequence);
      const scene = practiceScene(game);
      const frames = explainStepForDetail(scene, game.board);
      const label = `${id} #${sequence}`;
      assert.ok(frames.length >= 3, label);
      for (const { text, visual } of frames) {
        assert.ok(!/강조된 단위와 후보를 살펴봐요|undefined|NaN/.test(text), `${label}: ${text}`);
        for (const { cell, digit, role } of visual.cands) {
          if (role === "place" || role === "off") continue;
          assert.equal(Boolean(scene.cands[cell] & bit(digit)), role !== "blocked", `${label}: ${text}`);
        }
      }
      const lesson = frames.slice(0, -1);
      const result = frames.at(-1).visual;
      const brief = explainStepForDetail(scene, game.board, "brief");
      assert.equal(brief.length, 2, label);
      assert.notEqual(brief[0].text, SUMMARY[id], `${label}: 요약은 현재 판의 근거를 담아야 한다`);
      assert.deepEqual(brief.at(-1), frames.at(-1), label);
      assert.ok(
        brief[0].visual.cands.every(mark => mark.role !== "off" && mark.role !== "place"),
        label
      );
      for (const { visual } of lesson) {
        assert.ok(!visual.cands.some(mark => mark.role === "off" || mark.role === "place"), label);
        for (const { cell, role } of visual.cells)
          if (role === "clue")
            assert.ok(
              result.cells.some(mark => mark.cell === cell && mark.role === "clue"),
              label
            );
        for (const { cell, digit, role } of visual.cands)
          if (role === "blocked")
            assert.ok(
              result.cands.some(mark => mark.cell === cell && mark.digit === digit && mark.role === "blocked"),
              label
            );
      }
      // 히든 렉탱글은 해법 그림 전체 대신 장면들에서 보인 근거만 모은다(한 장면에 다 켜면 구조가 안 읽힌다)
      const evidence = mark => ["on", "a", "b"].includes(mark.role);
      const on =
        id === "hidden-rectangle"
          ? lesson.flatMap(({ visual }) => visual.cands.filter(evidence))
          : scene.step.visual.cands.filter(evidence);
      for (const { cell, digit } of on)
        assert.ok(
          result.cands.some(mark => mark.cell === cell && mark.digit === digit),
          `${label}: 근거 후보`
        );
    }
  }
});

test("모든 해법의 힌트 설명: 글이 실제 결과와 맞고, 사슬은 링크 하나씩 장면으로 따라간다", () => {
  for (const { id } of ALL_TECHNIQUES) {
    for (let sequence = 0; sequence < PRACTICE_BOARDS[id].length; sequence++) {
      const game = createPractice(id, sequence);
      const scene = practiceScene(game);
      const frames = explainStep(scene, game.board);
      const label = `${id} #${sequence}`;
      const removed = new Set(scene.step.eliminations.map(([, digit]) => digit));
      for (const { text } of frames) {
        // "1·2·7을 지울 수 있어요"처럼 숫자를 들어 지운다고 말하면, 그 숫자는 실제로 지워져야 한다
        for (const [, digits] of text.matchAll(/([1-9](?:·[1-9])*)[을를] 지울 수 있어요/g))
          for (const digit of digits.split("·"))
            assert.ok(removed.has(Number(digit)), `${label}: ${digit}은 지우지 않는다 — ${text}`);
        assert.ok(!/출발 ·|도착 ·|적용하면 메모에 반영|이 두 칸뿐/.test(text), `${label}: ${text}`);
      }
      if (scene.step.chain) {
        const links = scene.step.visual.links.length;
        assert.ok(frames.length <= links + 2, `${label}: ${frames.length}장면`);
      }
    }
  }
});

test("따라 하며 배우기(allowOtherTechnique)는 다른 유효 해법으로 찾은 수도 완료로 인정한다", () => {
  const game = createPractice("full-house", 0);
  const scene = practiceScene(game);
  // 1단계(full-house) 판에서 naked-single 칸 [20, 3]을 넣었을 때
  place(game, 20, 3);
  const strict = practiceProgress(game, scene);
  assert.equal(strict.complete, false);
  assert.equal(strict.otherTechnique, "naked-single");
  const tutorial = practiceProgress(game, scene, { allowOtherTechnique: true });
  assert.equal(tutorial.complete, true);
  assert.ok(tutorial.otherTechnique, "다른 해법으로 찾았으면 어떤 해법인지 함께 돌려준다(독립 성공에 세지 않는 근거)");
});

test("전문가·확장 해법은 자세히 모드에서 원리 장면을 앞에 두고 요약 모드에서는 핵심 2장면만 남긴다", () => {
  const expertGame = createPractice("aic", 0);
  const expertScene = practiceScene(expertGame);
  const base = explainStep(expertScene, expertGame.board);
  const full = explainStepForDetail(expertScene, expertGame.board, "full");
  const brief = explainStepForDetail(expertScene, expertGame.board, "brief");
  assert.equal(isExpertTechnique("aic"), true);
  assert.equal(full.length, base.length + 1);
  assert.ok(!full[0].visual.cands.some(m => m.role === "off" || m.role === "place"));
  assert.equal(brief.length, 2);

  const basicGame = createPractice("pointing", 0);
  const basicScene = practiceScene(basicGame);
  assert.equal(isExpertTechnique("pointing"), false);
  assert.equal(
    explainStepForDetail(basicScene, basicGame.board, "full").length,
    explainStep(basicScene, basicGame.board).length
  );
});

test("수드콕 자세히: 후보를 반복할 수 없는 이유와 숫자 하나를 빼 본 경우를 차례로 설명한다", () => {
  const game = createPractice("sue-de-coq", 0);
  const scene = practiceScene(game);
  const frames = explainStepForDetail(scene, game.board);
  const distinct = frames.findIndex(frame => frame.text.includes("서로 다른 숫자가"));
  const shortage = frames.findIndex(frame => frame.text.includes("한 칸이 비거나"));
  assert.ok(distinct > 0 && shortage > distinct);
  assert.match(frames[distinct].text, /같은 3행.*같은 3번 상자.*서로 다른 숫자가 5개/);
  assert.match(frames[shortage].text, /1을 어디에도 넣지.*4개로 5칸/);
  assert.deepEqual(
    frames[shortage].visual.cands.filter(mark => mark.role === "assumed-out").map(({ cell, digit }) => [cell, digit]),
    scene.step.visual.cands.filter(mark => mark.digit === 1).map(({ cell, digit }) => [cell, digit])
  );
  assert.ok(frames.slice(shortage + 1).some(frame => /6은 A에도 B에도 없어요.*교차 칸/.test(frame.text)));
});

test("ALS 체인 자세히는 풀이기가 택한 연결 숫자마다 추론을 한 장면씩 보여 준다", () => {
  const game = createPractice("als-chain", 0);
  const scene = practiceScene(game);
  const proof = explainStepForDetail(scene, game.board).filter(frame =>
    frame.visual.cands.some(mark => mark.role === "assumed-out")
  );
  assert.equal(proof.length, scene.step.alsLinks.length);
  for (const [i, digit] of scene.step.alsLinks.entries()) {
    const next = "BCD"[i];
    const cells = scene.step.visual.cells.filter(mark => mark.group === next).map(mark => mark.cell);
    assert.ok(
      proof[i].visual.cands.some(
        mark => mark.digit === digit && mark.role === "assumed-out" && cells.includes(mark.cell)
      )
    );
  }
});

test("W-Wing은 후보가 실제로 두 자리뿐인 단위를 강한 링크 근거로 설명한다", () => {
  const cands = Array(81).fill(0);
  // 1행에는 3 후보가 셋이고, 1번 상자에는 둘뿐이다.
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
  const link = explainStep({ step, cands }, Array(81).fill(0))[1];
  assert.equal(link.visual.units[0].unit, 18);
  assert.match(link.text, /^1번 상자에서.*두 곳뿐/);
});

test("네이키드 싱글: 마지막 장면에 행·열·상자에서 본 단서 칸이 모두 남는다", () => {
  const game = createPractice("naked-single");
  const scene = practiceScene(game);
  const frames = explainStep(scene, game.board);
  const clues = frames
    .at(-1)
    .visual.cells.filter(mark => mark.role === "clue")
    .map(mark => game.board[mark.cell]);
  const [[, digit]] = scene.step.placements;
  // 1~9 중 답을 뺀 여덟 숫자가 행·열·상자의 단서이거나 메모에서 이미 지운 후보다
  const blocked = frames
    .at(-1)
    .visual.cands.filter(mark => mark.role === "blocked")
    .map(mark => mark.digit);
  assert.deepEqual(
    [...new Set([...clues, ...blocked])].sort(),
    [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== digit)
  );
  assert.ok(new Set(clues).size > frames[1].visual.cells.filter(mark => mark.role === "clue").length);
});

test('모든 해법의 힌트 설명: 숫자·칸 이름 뒤 조사가 받침에 맞는다("3예요"·"2행 7열와" 없음)', () => {
  // 받침이 있으면 앞쪽, 없으면 뒤쪽 조사. "로"는 ㄹ 받침(1·7·8) 뒤에도 쓴다
  const PAIRS = [
    ["은", "는"],
    ["이", "가"],
    ["과", "와"],
    ["을", "를"],
    ["이에요", "예요"],
    ["이면", "면"],
    ["이나", "나"],
    ["이라고", "라고"],
    ["으로", "로"],
  ];
  const particle = PAIRS.flat()
    .sort((a, b) => b.length - a.length)
    .join("|");
  // 괄호 뒤 조사는 괄호 앞 말에 붙는다: "자리(1행 8열)는", "8행 6열(8)이"
  const pattern = new RegExp(`([0-9]|열|행|칸)(?:\\([^)]*\\))?(${particle})(?=[\\s,.]|$)`, "g");
  const wrong = new Set();
  for (const { id } of ALL_TECHNIQUES) {
    for (let sequence = 0; sequence < PRACTICE_BOARDS[id].length; sequence++) {
      const game = createPractice(id, sequence);
      const scene = practiceScene(game);
      for (const detail of /** @type {const} */ (["brief", "full"]))
        for (const { text } of explainStepForDetail(scene, game.board, detail))
          for (const match of text.matchAll(pattern)) {
            const [, word, used] = match;
            const pair = /** @type {string[]} */ (PAIRS.find(p => p.includes(used)));
            const rieul = /[178]/.test(word) && pair[0] === "으로";
            const expected = rieul ? "로" : pair[hasBatchim(word) ? 0 : 1];
            if (used !== expected) wrong.add(`${id}: …${text.slice(Math.max(0, match.index - 10), match.index + 8)}`);
          }
    }
  }
  assert.deepEqual([...wrong], []);
});
