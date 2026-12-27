// 힌트 장면 계획(js/ui/play-hint-frames.js, AICO-04C C1): 장면 순서·장면 바 묶음·단계적 공개·앞 단계 취소선·자세히/요약 전환의 계약.
// 해법·설명은 core가 만든 것을 그대로 쓰므로 여기서는 묶고 가리는 규칙만 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place, clearAllNotes, isComplete } from "../../js/core/game.js";
import { findCellHint, findHint, findNextStep } from "../../js/core/hint.js";
import { cellName } from "../../js/core/logic/grid.js";
import {
  atLastFrame,
  carriedEliminations,
  groupIndex,
  planHint,
  sameStepScene,
  timelineGroups,
} from "../../js/ui/play-hint-frames.js";

/** @typedef {import("../../js/core/hint.js").Hint} Hint */

/** 다음 숫자 힌트 중 해법 단계가 여럿(앞 단계가 후보를 지움)인 첫 힌트와 그 판 */
const multiStepHint = () => {
  const g = createGame(4242, "hard");
  for (let n = 0; n < 81 && !isComplete(g); n++) {
    const h = /** @type {Hint} */ (findHint(g));
    if (h.kind === "step" && h.scenes.length > 1) return { g, h };
    if (h.kind === "step") place(g, h.cell, h.digit);
  }
  throw new Error("여러 단계 힌트를 찾지 못했다");
};

/** 장면 바 단계가 장면을 빈틈없이 차례로 덮는다 @param {{ frames: unknown[], groups: Array<{ start: number, count: number }> }} plan */
const assertCovers = plan => {
  let at = 0;
  for (const g of plan.groups) {
    assert.equal(g.start, at, "단계는 앞 단계 끝에서 이어진다");
    assert.ok(g.count >= 1);
    at += g.count;
  }
  assert.equal(at, plan.frames.length, "단계가 모든 장면을 덮는다");
};

test("다음 숫자: 장면 순서는 [단계적 공개] → 시작 → 해법 단계별 장면, 장면 바는 단계마다 하나", () => {
  const { g, h } = multiStepHint();
  if (h.kind !== "step") return;
  for (const detail of /** @type {const} */ (["full", "brief"])) {
    const plain = planHint(h, g.board, { practice: false, staged: false, detail });
    assert.equal(plain.staged, 0);
    assert.equal(plain.frames[0].title, "다음 숫자");
    assert.match(plain.frames[0].text, new RegExp(cellName(h.cell)));
    assert.deepEqual(plain.groups[0], {
      title: "시작",
      detail: `${cellName(h.cell)}에 들어갈 숫자 찾기`,
      start: 0,
      count: 1,
    });
    assertCovers(plain);
    // 시작 뒤 단계는 해법 단계(scene) 순서대로, 각 단계 칸은 그 해법 이름
    const scenes = plain.groups.slice(1).map(g => g.scene);
    assert.deepEqual([...new Set(scenes)], [...h.scenes.keys()]);
    assert.deepEqual(
      scenes,
      [...scenes].sort((a, b) => Number(a) - Number(b))
    );

    const staged = planHint(h, g.board, { practice: false, staged: true, detail });
    assert.ok(staged.staged >= 1, "단계적 공개 장면이 앞에 온다");
    assert.equal(staged.frames[0].title, "해법");
    assert.deepEqual(staged.frames.slice(staged.staged), plain.frames, "근거 장면은 그대로 뒤에 온다");
    assert.deepEqual(
      staged.groups.slice(0, staged.staged).map(g => [g.title, g.detail, g.count, g.scene]),
      staged.frames.slice(0, staged.staged).map(f => [f.title, "", 1, undefined])
    );
    assert.deepEqual(
      staged.groups.slice(staged.staged).map(g => ({ ...g, start: g.start - staged.staged })),
      plain.groups,
      "근거 단계는 공개 장면 수만큼 밀린다"
    );
    assertCovers(staged);
    // 공개 장면에는 결론(숫자·칸·지울 후보)이 없다
    for (const frame of staged.frames.slice(0, staged.staged)) {
      assert.doesNotMatch(frame.text, new RegExp(`${cellName(h.cell)}|${h.digit}`));
      assert.deepEqual([frame.visual.cells, frame.visual.cands, frame.visual.links], [[], [], []]);
    }
  }
});

test("단계적 공개: 마지막 장면 전에는 장면 바의 설명(툴팁·읽기)을 모두 가리고, 마지막 장면에서 보인다", () => {
  const { g, h } = multiStepHint();
  const plan = planHint(h, g.board, { practice: false, staged: true, detail: "full" });
  const scenes = h.kind === "step" ? h.scenes : [];
  const last = plan.frames.length - 1;
  for (let scene = 0; scene <= last; scene++) {
    const state = { ...plan, scenes, scene };
    assert.equal(atLastFrame(state), scene === last);
    const shown = timelineGroups(state);
    if (scene < last) {
      assert.ok(
        shown.every(g => g.detail === ""),
        `${scene}: 설명을 가린다`
      );
      assert.deepEqual(
        shown.map(g => ({ ...g, detail: "" })),
        plan.groups.map(g => ({ ...g, detail: "" })),
        "칸 수·이름·위치는 그대로"
      );
    } else assert.deepEqual(shown, plan.groups);
  }
  // 단계적 공개가 아니면 늘 그대로다
  const plain = planHint(h, g.board, { practice: false, staged: false, detail: "full" });
  assert.equal(timelineGroups({ ...plain, scenes, scene: 0 }), plain.groups);
});

test("한 장면 힌트(틀린 숫자·메모 확인·비운 메모·답 보기): 단계적 공개를 켜도 장면 하나·단계 하나, 연습이면 연습의 말", () => {
  const g = createGame(7, "medium");
  const blank = g.puzzle.indexOf(0);
  place(g, blank, (g.solution[blank] % 9) + 1);
  const mistake = /** @type {Hint} */ (findHint(g));
  assert.equal(mistake.kind, "mistake");
  const cleared = createGame(4242, "medium");
  clearAllNotes(cleared);
  /** @type {Array<[Hint, string, string]>} */
  const cases = [
    [mistake, "틀린 숫자", "입력 확인"],
    [/** @type {Hint} */ (findHint(cleared)), "메모가 모두 비어 있어요", "메모가 모두 비어 있어요"],
    [{ kind: "notes", cells: [1, 2] }, "메모 확인", "메모 확인"],
    [{ kind: "reveal", cell: 5, digit: 3 }, "답 보기", "답 보기"],
  ];
  for (const [hint, title, practiceTitle] of cases)
    for (const practice of [false, true]) {
      const plan = planHint(hint, g.board, { practice, staged: true, detail: "brief" });
      assert.equal(plan.frames.length, 1);
      assert.equal(plan.staged, 0);
      assert.equal(plan.frames[0].title, practice ? practiceTitle : title);
      assert.deepEqual(plan.groups, [{ title: plan.frames[0].title, detail: "", start: 0, count: 1 }]);
    }
  const notes = planHint({ kind: "notes", cells: [1, 2] }, g.board, { practice: true, staged: false, detail: "full" });
  assert.match(notes.frames[0].text, /이번 해법으로 바꿀 수 있는 후보/);
});

test("앞 단계 취소선: 지금 장면이 속한 해법 단계보다 앞 단계가 지운 후보만 칸 → 숫자 비트로 나른다", () => {
  const { g, h } = multiStepHint();
  if (h.kind !== "step") return;
  const plan = planHint(h, g.board, { practice: false, staged: false, detail: "full" });
  assert.equal(carriedEliminations(null).size, 0, "힌트가 없으면 비어 있다");
  for (let scene = 0; scene < plan.frames.length; scene++) {
    const state = { ...plan, scenes: h.scenes, scene };
    const at = plan.groups[groupIndex(state)].scene ?? -1;
    /** @type {Map<number, number>} */
    const expected = new Map();
    for (const { step } of h.scenes.slice(0, Math.max(0, at)))
      for (const [c, d] of step.eliminations) expected.set(c, (expected.get(c) ?? 0) | (1 << (d - 1)));
    assert.deepEqual(carriedEliminations(state), expected, `장면 ${scene}`);
  }
  const lastState = { ...plan, scenes: h.scenes, scene: plan.frames.length - 1 };
  assert.ok(carriedEliminations(lastState).size > 0, "마지막 단계에는 앞 단계가 지운 후보가 있다");
});

test("자세히/요약 전환: 같은 해법 단계의 처음으로, 단계 끝에 있었으면 그 단계 끝으로, 시작 장면은 처음으로", () => {
  const { g, h } = multiStepHint();
  if (h.kind !== "step") return;
  const full = planHint(h, g.board, { practice: false, staged: false, detail: "full" });
  const brief = planHint(h, g.board, { practice: false, staged: false, detail: "brief" });
  for (const [from, to] of [
    [full, brief],
    [brief, full],
  ])
    for (let scene = 0; scene < from.frames.length; scene++) {
      const state = { ...from, scenes: h.scenes, scene };
      const group = from.groups[groupIndex(state)];
      const next = sameStepScene(state, to.groups);
      if (group.scene === undefined) {
        assert.equal(next, 0, "시작 장면");
        continue;
      }
      const same = to.groups.filter(g => g.scene === group.scene);
      const mine = from.groups.filter(g => g.scene === group.scene).at(-1);
      const atEnd = mine && scene === mine.start + mine.count - 1;
      const last = /** @type {{ start: number, count: number }} */ (same.at(-1));
      assert.equal(next, atEnd ? last.start + last.count - 1 : same[0].start, `장면 ${scene}`);
      assert.equal(to.groups[groupIndex({ ...to, scenes: h.scenes, scene: next })].scene, group.scene);
    }
});

test("계획은 부를 때마다 독립이다: 다른 힌트를 사이에 계획해도 앞 계획을 다시 만들면 같다(숨은 화면 변수 없음)", () => {
  const { g, h } = multiStepHint();
  const first = planHint(h, g.board, { practice: false, staged: true, detail: "full" });
  const next = /** @type {Hint} */ (findNextStep(g));
  planHint(next, g.board, { practice: false, staged: false, detail: "brief" });
  planHint({ kind: "reveal", cell: 0, digit: 1 }, g.board, { practice: false, staged: true, detail: "full" });
  assert.deepEqual(planHint(h, g.board, { practice: false, staged: true, detail: "full" }), first);
});

test("고른 칸 힌트: 아직이면 숫자 없는 장면 하나(고른 칸 테두리만), 싱글이면 '고른 칸'으로 시작하고 단계적 공개도 같다", () => {
  const g = createGame(4242, "medium");
  const cell = g.board.indexOf(0);
  for (const staged of [false, true]) {
    const wait = planHint({ kind: "wait", cell }, g.board, { practice: false, staged, detail: "full" });
    assert.equal(wait.staged, 0);
    assert.equal(wait.frames.length, 1);
    const [frame] = wait.frames;
    assert.equal(frame.title, "고른 칸");
    assert.doesNotMatch(frame.title + frame.text, /[0-9]/);
    assert.deepEqual(frame.visual, { units: [], cells: [{ cell, role: "pivot" }], cands: [], links: [] });
    assert.equal(frame.cands, undefined);
  }
  const target = g.board.findIndex((d, c) => !d && findCellHint(g, c)?.kind === "step");
  const hint = /** @type {Hint} */ (findCellHint(g, target));
  const plan = planHint(hint, g.board, { practice: false, staged: false, detail: "full" });
  assert.equal(plan.frames[0].title, "고른 칸");
  assert.match(plan.frames[0].text, new RegExp(`^${cellName(target)}의 숫자를 찾을 수 있어요`));
  assertCovers(plan);
  const staged = planHint(hint, g.board, { practice: false, staged: true, detail: "full" });
  assert.equal(staged.frames[0].title, "해법");
  assert.equal(staged.frames[staged.staged].title, "고른 칸");
  assert.doesNotMatch(staged.frames[0].text + (staged.staged > 1 ? staged.frames[1].title : ""), /[0-9]행/);
  assert.equal(staged.frames.length, plan.frames.length + staged.staged);
  assertCovers(staged);
});
