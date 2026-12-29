// 컨트롤 표현(js/ui/play-controls.js, AICO-04E E2): 읽기 값 → 버튼·숫자 현황·후보 위치·색 견본의 눌림·꺼짐·이름·글의 계약.
// DOM 쓰기와 키 안내는 browser/play-render(화면 스냅숏)가 고정한다. 누르면 무엇을 하는가는 여기 없다(play-input·game.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, displayedNotes, place, serializeGame } from "../../js/core/game.js";
import { auxMode, controlsView } from "../../js/ui/play-controls.js";

/** @typedef {Parameters<typeof controlsView>[0]} Input */

/** 기본 읽기 값: 숫자 모드, 아무것도 고르지 않았다 @param {import("../../js/core/game.js").Game} g @param {Partial<Input>} [over] @returns {Input} */
const input = (g, over = {}) => ({
  g,
  shown: displayedNotes(g),
  selection: new Set(),
  head: -1,
  colorMode: false,
  noteMode: false,
  multiMode: false,
  pickingColor: false,
  candidateMask: null,
  multiCandidate: false,
  viewingCandidates: false,
  viewing: false,
  removeNotes: false,
  activeDigit: 0,
  digitFocus: 0,
  digitFirst: false,
  locked: false,
  finished: false,
  hinting: false,
  editing: false,
  eliminates: false,
  hypothesis: false,
  finding: null,
  noteKey: n => ({ pressed: "false", label: `메모키 ${n}` }),
  ...over,
});
const empty = (/** @type {import("../../js/core/game.js").Game} */ g) => g.puzzle.indexOf(0);
/** 처음 판에서 아직 놓지 않은 개수 @param {import("../../js/core/game.js").Game} g @param {number} n */
const left = (g, n) => 9 - g.puzzle.filter(d => d === n).length;

test("숫자 모드: 패드는 '넣기', 되돌리기·다시 하기는 기록이 있을 때만, 눌림 없음", () => {
  const g = createGame(4242, "medium");
  const v = controlsView(input(g));
  assert.deepEqual(
    v.pad.map(p => p.label),
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `${n} 넣기, ${left(g, n)}개 남음`)
  );
  // 키 아래에는 남은 개수를 보인다(1~9 줄은 하나라 숫자 현황을 겸한다)
  assert.deepEqual(
    v.pad.map(p => p.meta),
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `${left(g, n)}개`)
  );
  assert.ok(v.pad.every(p => !p.disabled && p.pressed === null && p.title === null));
  assert.equal(v.guideMode, "숫자");
  assert.equal(v.eraseLabel, "지우기");
  assert.equal(v.undoDisabled, true);
  assert.equal(v.redoDisabled, true);
  place(g, empty(g), g.solution[empty(g)]);
  const after = controlsView(input(g));
  assert.equal(after.undoDisabled, false);
  assert.equal(after.redoDisabled, true);
  assert.equal(
    controlsView(input(g, { finished: true, locked: true })).undoDisabled,
    true,
    "결과 뒤에는 되돌릴 수 없다"
  );
  assert.deepEqual(
    [after.notePressed, after.multiPressed, after.colorPressed, after.viewPressed],
    ["false", "false", "false", "false"]
  );
});

test("숫자 우선: 고른 숫자만 눌림, '입력 숫자 n 선택', 적용 버튼은 칸이 있을 때만", () => {
  const g = createGame(4242, "medium");
  const at = empty(g);
  const base = input(g, { digitFirst: true, activeDigit: 4, selection: new Set([at]), head: at });
  const v = controlsView(base);
  assert.equal(v.pad[3].pressed, "true");
  assert.equal(v.pad[2].pressed, "false");
  assert.equal(v.pad[0].label, `입력 숫자 1 선택, ${left(g, 1)}개 남음`);
  assert.equal(v.activeDigitText, "입력 숫자 4");
  assert.equal(v.applyDisabled, false);
  assert.equal(v.guideMode, "숫자 · 입력 숫자 4");
  assert.equal(v.padDigitFirst, true);
  // 아직 숫자를 안 골랐거나 칸이 없으면 적용 꺼짐, 안내는 "고르기"
  assert.equal(controlsView({ ...base, activeDigit: 0 }).applyDisabled, true);
  assert.equal(controlsView({ ...base, activeDigit: 0 }).activeDigitText, "입력 숫자 고르기");
  assert.equal(controlsView({ ...base, head: -1, selection: new Set() }).applyDisabled, true);
  // 여러 칸·다중 선택 모드는 고르는 중이 아니다(패드가 '넣기'로 돌아온다)
  const multi = controlsView({ ...base, selection: new Set([at, at + 1]) });
  assert.equal(multi.applyDisabled, true);
  assert.equal(multi.pad[0].label, `1 넣기, ${left(g, 1)}개 남음`);
  assert.equal(multi.pad[0].pressed, null);
  assert.equal(multi.guideMode, "숫자 · 2칸");
  assert.equal(controlsView({ ...base, multiMode: true }).applyDisabled, true);
  // 일시정지·힌트 중에는 안내가 되돌아간다
  assert.equal(controlsView({ ...base, locked: true }).activeDigitText, "입력 숫자 고르기");
  assert.equal(controlsView({ ...base, hinting: true }).activeDigitText, "입력 숫자 고르기");
});

test("메모 모드: 숫자 키는 core가 정한 눌림·이름을 따르고(메모 모드일 때만 부른다), 메모 빼기는 여러 칸일 때만", () => {
  const g = createGame(4242, "medium");
  const at = empty(g);
  const calls = [];
  const noteKey = (/** @type {number} */ n) => {
    calls.push(n);
    return { pressed: n === 2 ? "mixed" : "true", label: `후보 ${n}` };
  };
  controlsView(input(g, { noteKey }));
  assert.deepEqual(calls, [], "숫자 모드는 메모 키 상태를 묻지 않는다");
  const v = controlsView(input(g, { noteMode: true, noteKey, selection: new Set([at]), head: at }));
  assert.deepEqual(calls, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(v.pad[1], {
    disabled: false,
    label: "후보 2",
    pressed: "mixed",
    title: "후보 2",
    meta: `${left(g, 2)}개`,
    done: false,
  });
  assert.equal(v.eraseLabel, "후보 메모 지우기");
  assert.equal(v.guideMode, "메모");
  assert.equal(v.notePressed, "true");
  assert.equal(v.removeDisabled, true);
  // 여러 칸에서는 숫자 패드가 꺼진다(메모는 켜져 있다)
  const multi = controlsView(input(g, { noteMode: true, noteKey, selection: new Set([at, at + 1]), head: at }));
  assert.equal(multi.removeDisabled, false);
  assert.equal(multi.pad[0].disabled, false);
  const numberMulti = controlsView(input(g, { selection: new Set([at, at + 1]), head: at }));
  assert.equal(numberMulti.pad[0].disabled, true, "숫자 모드 여러 칸에는 숫자를 넣지 못한다");
  assert.equal(numberMulti.removeDisabled, true);
  // 숫자 우선 + 메모 모드는 '고르는 중'이라 메모 키 이름을 쓰지 않는다
  calls.length = 0;
  const arming = controlsView(input(g, { noteMode: true, digitFirst: true, activeDigit: 3, noteKey }));
  assert.deepEqual(calls, []);
  assert.equal(arming.pad[2].pressed, "true");
  // 메모 빼기 눌림은 읽기 값 그대로
  assert.equal(controlsView(input(g, { removeNotes: true })).removePressed, "true");
});

test("색칠 모드: 숫자 현황은 감추고 색 견본을 보이며, 칸 선택 중에는 칠한 색만 켠다", () => {
  const g = createGame(4242, "medium");
  g.colors[0] = 2;
  const color = controlsView(input(g, { colorMode: true }));
  assert.equal(color.digitStripInvisible, true);
  assert.equal(color.colorStripInvisible, false);
  assert.equal(color.aux, "color", "보조 줄에 같은 색 선택");
  assert.equal(color.pickPressed, "false");
  assert.ok(
    color.pad.every(p => p.meta === "" && !p.done),
    "색칠 중에는 남은 개수를 비운다"
  );
  assert.equal(color.guideMode, "색칠");
  assert.equal(color.eraseLabel, "색 지우기");
  assert.deepEqual(
    color.pad.map(p => p.disabled),
    [false, false, false, false, false, false, true, true, true],
    "색은 6가지"
  );
  assert.equal(color.pad[0].label, "색 1 칠하기");
  assert.deepEqual(
    color.colorChips.map(c => c.label),
    [1, 2, 3, 4, 5, 6].map(n => `색 ${n} 칠하기`)
  );
  assert.equal(controlsView(input(g)).colorStripInvisible, true);
  // 같은 색 선택 중: 칠한 색(2)만 켜고, 지우기는 끈다
  const picking = controlsView(input(g, { colorMode: true, pickingColor: true }));
  assert.equal(picking.pickPressed, "true");
  assert.deepEqual(
    picking.colorChips.map(c => c.disabled),
    [true, false, true, true, true, true]
  );
  assert.equal(picking.colorChips[1].label, "색 2 칸 선택");
  assert.equal(picking.pad[1].label, "색 2 칸 선택");
  assert.equal(picking.colorEraseDisabled, true);
  assert.equal(picking.eraseDisabled, true);
  assert.equal(color.colorEraseDisabled, false);
  // 편집 중에는 색칠을 쓰지 않는다
  const editing = controlsView(input(g, { colorMode: true, editing: true }));
  assert.equal(editing.colorDisabled, true);
  assert.ok(editing.colorChips.every(c => c.disabled));
});

test("후보 위치 보기: 숫자 현황이 칸 수·눌림을 바꾸고, 도구는 보일 때만 켠다", () => {
  const g = createGame(4242, "medium");
  const shown = displayedNotes(g, { autoCandidates: true });
  const mask = 1 << 4; // 5
  const normal = controlsView(input(g));
  assert.match(normal.digits[0].meta, /^\d\/9$/);
  assert.match(normal.digits[0].label, /^1, \d개 배치, 위치 강조$/);
  assert.equal(normal.candidateToolsInvisible, true);
  assert.equal(normal.candidateToolsDisabled, true);
  assert.equal(normal.viewPressed, "false");
  const focused = controlsView(input(g, { digitFocus: 3 }));
  assert.deepEqual(
    focused.digits.map(d => d.pressed),
    ["false", "false", "true", "false", "false", "false", "false", "false", "false"]
  );
  const v = controlsView(
    input(g, { shown, candidateMask: mask, viewing: true, viewingCandidates: true, multiCandidate: true })
  );
  const count = shown.filter(m => m & mask).length;
  assert.equal(v.digits[4].meta, `${count}칸`);
  assert.equal(v.digits[4].label, `후보 5, ${count}칸`);
  assert.equal(v.digits[4].pressed, "true");
  assert.equal(v.digits[3].pressed, "false");
  assert.equal(v.candidateToolsInvisible, false);
  assert.equal(v.candidateToolsDisabled, false);
  assert.equal(v.digitStripCandidateMode, true);
  assert.equal(v.multiCandidatePressed, "true");
  assert.equal(v.viewPressed, "true");
  assert.equal(v.viewKind, "candidate");
  // 패드 키가 숫자 현황과 같은 이름·눌림·칸 수를 쓴다
  assert.deepEqual(
    v.pad.map(p => [p.label, p.pressed, p.meta]),
    v.digits.map(d => [d.label, d.pressed, d.meta])
  );
  // 후보 위치 보기를 켠 채 힌트·일시정지·색칠이면 도구는 가린다(강조값은 읽기 값에 남아 돌아오면 다시 보인다)
  const hidden = controlsView(
    input(g, { shown, candidateMask: mask, viewing: true, viewingCandidates: false, hinting: true })
  );
  assert.equal(hidden.candidateToolsInvisible, true);
  assert.equal(hidden.viewPressed, "true");
  assert.equal(hidden.digits[4].meta, `${count}칸`);
});

test("잠금·힌트·편집·후보 제거 연습·힌트 찾는 중이 컨트롤을 어떻게 끄는가", () => {
  const g = createGame(4242, "medium");
  const at = empty(g);
  /** @param {Partial<Input>} o */
  const off = o => {
    const v = controlsView(input(g, { selection: new Set([at]), head: at, ...o }));
    return Object.entries({
      pause: v.pauseDisabled,
      hint: v.hintDisabled,
      step: v.stepDisabled,
      color: v.colorDisabled,
      note: v.noteDisabled,
      unit: v.unitDisabled,
      erase: v.eraseDisabled,
      tools: v.toolsDisabled,
      pad: v.pad.every(p => p.disabled),
      digits: v.digits.every(d => d.disabled),
    })
      .filter(([, disabled]) => disabled)
      .map(([name]) => name);
  };
  assert.deepEqual(off({}), [], "평소에는 모두 켜짐(칸을 골랐다)");
  const all = ["pause", "hint", "step", "color", "note", "unit", "erase", "tools", "pad", "digits"];
  assert.deepEqual(off({ locked: true }), all, "일시정지·결과: 전부");
  assert.deepEqual(
    off({ hinting: true }),
    ["color", "note", "unit", "erase", "tools", "pad", "digits"],
    "힌트 보는 중: 힌트·일시정지 버튼은 남는다(카드가 쥔다)"
  );
  assert.deepEqual(
    off({ editing: true }),
    ["pause", "hint", "step", "color", "note", "tools"],
    "직접 입력: 숫자 판은 그대로, 힌트·메모·색칠·일시정지는 쓰지 않는다"
  );
  assert.deepEqual(off({ eliminates: true }), ["hint", "note"], "후보 제거 연습");
  assert.deepEqual(off({ finding: "digit" }), ["hint"], "다음 숫자를 찾는 중");
  assert.deepEqual(off({ finding: "step" }), ["step"], "다음 한 수를 찾는 중");
});

test("보기 모드: 패드 숫자는 강조 키가 되고, 여러 칸을 골라도 켜져 있으며, 색칠 중에는 쉰다", () => {
  const g = createGame(4242, "medium");
  const at = empty(g);
  const v = controlsView(input(g, { viewing: true, digitFocus: 3, selection: new Set([at, at + 1]), head: at }));
  assert.equal(v.viewPressed, "true");
  assert.equal(v.viewKind, "placed");
  assert.deepEqual(
    v.pad.map(p => p.pressed),
    ["false", "false", "true", "false", "false", "false", "false", "false", "false"]
  );
  assert.equal(v.pad[2].label, v.digits[2].label);
  assert.equal(v.pad[2].meta, `${left(g, 3)}개`);
  assert.ok(v.pad.every(p => !p.disabled));
  const color = controlsView(input(g, { viewing: true, colorMode: true }));
  assert.equal(color.viewPressed, "false");
  assert.equal(color.pad[0].label, "색 1 칠하기");
});

test("다 놓은 숫자: 패드 키에 체크를 보이고 이름에 '다 놓음'을 붙인다", () => {
  const g = createGame(4242, "medium");
  const n = 1;
  for (let i = 0; i < 81; i++) if (g.solution[i] === n && !g.puzzle[i]) place(g, i, n);
  const key = controlsView(input(g)).pad[n - 1];
  assert.deepEqual([key.done, key.meta, key.label], [true, "", `${n} 넣기, 다 놓음`]);
});

test("보조 줄: 모드가 겹치면 보기 → 다중 선택 → 색칠 → 여러 칸 선택 순으로 하나만, 힌트·잠금이면 비운다", () => {
  const none = {
    locked: false,
    hinting: false,
    viewing: false,
    colorMode: false,
    multiMode: false,
    selection: new Set([1]),
  };
  const many = new Set([1, 2]);
  assert.equal(auxMode(none), null);
  assert.equal(auxMode({ ...none, selection: many }), "multi");
  assert.equal(auxMode({ ...none, multiMode: true }), "multi");
  assert.equal(auxMode({ ...none, viewing: true, multiMode: true, selection: many }), "view");
  assert.equal(auxMode({ ...none, colorMode: true, selection: many }), "color", "색칠 중 여러 칸은 색 도구를 지킨다");
  assert.equal(auxMode({ ...none, colorMode: true, multiMode: true }), "multi");
  assert.equal(auxMode({ ...none, colorMode: true, viewing: true }), "color", "색칠 중에는 보기가 쉰다");
  assert.equal(auxMode({ ...none, viewing: true, hinting: true }), null);
  assert.equal(auxMode({ ...none, multiMode: true, locked: true }), null);
});

test("컨트롤 상태 계산은 판·읽기 값을 바꾸지 않는다", () => {
  const g = createGame(4242, "medium");
  const at = empty(g);
  g.colors[at] = 1;
  const before = JSON.stringify(serializeGame(g));
  const selection = new Set([at, at + 1]);
  const shown = displayedNotes(g, { autoCandidates: true });
  const copy = [...shown];
  controlsView(input(g, { selection, shown, noteMode: true, candidateMask: 2 }));
  assert.equal(JSON.stringify(serializeGame(g)), before);
  assert.deepEqual([...selection], [at, at + 1]);
  assert.deepEqual(shown, copy);
});

test("후보 개수 필터: 숫자 버튼의 칸 수가 필터를 따르고 토글 눌림은 배타적이다", () => {
  const g = createGame(4242, "medium");
  const shown = Array(81).fill(0);
  shown[0] = 0b11;
  shown[1] = 0b111;
  shown[2] = 0b1;
  const view = (/** @type {number} */ candidateCount) =>
    controlsView(input(g, { shown, candidateMask: 0, candidateCount, viewingCandidates: true }));
  assert.deepEqual(view(0).candidateCountPressed, ["false", "false"]);
  assert.equal(view(0).digits[0].meta, "3칸");
  assert.deepEqual(view(2).candidateCountPressed, ["true", "false"]);
  assert.equal(view(2).digits[0].meta, "1칸");
  assert.equal(view(2).digits[0].label, "후보 1, 1칸");
  assert.deepEqual(view(3).candidateCountPressed, ["false", "true"]);
  assert.equal(view(3).digits[2].meta, "1칸");
  assert.equal(view(3).digits[0].pressed, "false", "고르지 않은 숫자는 눌림이 아니다");
  // 좁은 화면의 순환 버튼은 같은 값을 글·아이콘·이름·눌림으로 적는다
  assert.deepEqual(
    [0, 2, 3].map(n => Object.values(view(n).candidateCycle)),
    [
      ["0", "전체", "notes-all", "후보 개수: 전체", "false"],
      ["2", "2개", "notes-2", "후보 개수: 2개인 칸만", "true"],
      ["3", "3개", "notes-3", "후보 개수: 3개인 칸만", "true"],
    ]
  );
});

test("가설: 눌림은 다른 모드와 무관하게 보이고, 보조 줄은 보기·다중 선택·색칠 다음이며 모드 없는 다중 선택보다 먼저다", () => {
  const g = createGame(4242, "medium");
  const on = (/** @type {Partial<Input>} */ over = {}) => controlsView(input(g, { hypothesis: true, ...over }));
  assert.equal(on().aux, "hypothesis");
  assert.equal(on({ selection: new Set([1, 2]) }).aux, "hypothesis", "모드 없이 여러 칸");
  assert.equal(on({ viewing: true }).aux, "view");
  assert.equal(on({ multiMode: true }).aux, "multi");
  assert.equal(on({ colorMode: true }).aux, "color");
  assert.equal(on({ colorMode: true, multiMode: true }).aux, "multi");
  for (const over of [{ hinting: true }, { locked: true }]) assert.equal(on(over).aux, null);
  for (const over of [{}, { viewing: true }, { multiMode: true }, { colorMode: true }, { hinting: true }])
    assert.equal(on(over).hypothesisPressed, "true", JSON.stringify(over));
  assert.equal(controlsView(input(g)).hypothesisPressed, "false");
  assert.equal(controlsView(input(g)).aux, null);
});

test("가설 버튼은 힌트·일시정지·결과·직접 입력·해법 연습에서 꺼진다", () => {
  const g = createGame(4242, "medium");
  assert.equal(controlsView(input(g)).hypothesisDisabled, false);
  for (const over of [{ hinting: true }, { locked: true }, { editing: true }])
    assert.equal(controlsView(input(g, over)).hypothesisDisabled, true, JSON.stringify(over));
  const practice = createGame(4242, "medium", { ...g, practice: "naked-single" });
  assert.equal(controlsView(input(practice)).hypothesisDisabled, true);
});

test("보조 줄 안내 글: 켜진 모드가 없을 때만 보이고 힌트·잠금·편집에는 가린다", () => {
  const g = createGame(4242, "medium");
  const off = (/** @type {Partial<Input>} */ over = {}) => controlsView(input(g, over)).auxEmptyInvisible;
  assert.equal(off(), false);
  for (const over of [
    { viewing: true },
    { multiMode: true },
    { colorMode: true },
    { hypothesis: true },
    { selection: new Set([1, 2]) },
    { hinting: true },
    { locked: true },
    { editing: true },
  ])
    assert.equal(off(over), true, JSON.stringify(over));
});
