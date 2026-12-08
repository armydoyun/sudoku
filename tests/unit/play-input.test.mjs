// 풀이 화면의 입력 명령(js/ui/play-input.js, AICO-04D D1): 숫자 하나가 지금 탐색 상태에서 어떤 Core 변경이 되는지.
// 패드·숫자 키·칸 옆 숫자판·지우기·Enter/탭 적용이 모두 같은 enterValue를 지나므로 경로별 시험 대신 상태별 결정표를 본다.
// 조건 검사·안내·저장·render 순서는 js/ui/game.js input이 쥐고 브라우저 시험(play·convenience·progress)이 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, legalCandidates, noteDigits, setNotes } from "../../js/core/game.js";
import { armedEntry, armsDigit, enterValue, practiceFeedback } from "../../js/ui/play-input.js";

/** @typedef {import("../../js/ui/play-input.js").EntryState} EntryState */

const fresh = () => createGame(7, "easy");
const G = fresh();
const blanks = G.puzzle.flatMap((d, i) => (d ? [] : [i]));
const given = G.puzzle.findIndex(Boolean);
const [A, B] = blanks;
/** A에 가능한 숫자와 불가능한 숫자 */
const legalA = noteDigits(legalCandidates(G)[A]);
const illegalA = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !legalA.includes(d)) ?? 0;
/** A·B 둘 다 가능한 숫자(혼합 상태 시험) */
const both = legalA.find(d => noteDigits(legalCandidates(G)[B]).includes(d)) ?? 0;

/**
 * @param {Partial<EntryState> & { cells?: number[] }} o
 * @returns {EntryState}
 */
const state = ({ cells = [A], ...o } = {}) => ({
  head: cells[cells.length - 1],
  selection: new Set(cells),
  mode: "value",
  picking: false,
  removeNotes: false,
  editing: false,
  eliminates: false,
  view: { autoClear: true, autoCandidates: false },
  advance: true,
  ...o,
});
const shownAt = (/** @type {import("../../js/core/game.js").Game} */ g, /** @type {number} */ i) =>
  noteDigits(g.notes[i]);

test("고정 자료: 빈칸 둘·주어진 칸·가능/불가능 숫자·둘 다 가능한 숫자가 있다", () => {
  assert.ok(A >= 0 && B > A && given >= 0);
  assert.ok(legalA.length && illegalA && both);
});

test("숫자 모드: 한 칸에 숫자를 넣고(틀리면 실수 1), 같은 숫자·주어진 칸은 바꾸지 않는다", () => {
  const g = fresh();
  const right = g.solution[A];
  assert.deepEqual(enterValue(g, right, false, state()), { kind: "changed", next: -1 });
  assert.equal(g.board[A], right);
  assert.equal(g.history.length, 1, "되돌리기 한 번");
  assert.equal(enterValue(g, right, false, state()).kind, "none", "같은 숫자는 기록하지 않는다");
  const wrong = right === 9 ? 1 : right + 1;
  assert.equal(enterValue(g, wrong, false, state()).kind, "changed");
  assert.equal(g.mistakes, 1);
  const before = JSON.stringify(g);
  assert.equal(enterValue(g, 5, false, state({ cells: [given] })).kind, "none", "주어진 칸 보호");
  assert.equal(enterValue(g, 0, false, state({ cells: [given] })).kind, "none", "주어진 칸은 지우지도 않는다");
  assert.equal(JSON.stringify(g), before);
});

test("메모: 메모 모드는 켜고 끄고, 숫자 모드의 Shift는 이번만 메모, 메모 모드의 Shift는 이번만 숫자", () => {
  const g = fresh();
  const d = legalA[0];
  assert.equal(enterValue(g, d, false, state({ mode: "note" })).kind, "changed");
  assert.deepEqual(shownAt(g, A), [d]);
  assert.equal(enterValue(g, d, false, state({ mode: "note" })).kind, "changed");
  assert.deepEqual(shownAt(g, A), [], "다시 누르면 끈다");
  assert.equal(enterValue(g, d, true, state()).kind, "changed", "숫자 모드 Shift+숫자 = 메모");
  assert.deepEqual(shownAt(g, A), [d]);
  assert.equal(g.board[A], 0);
  assert.equal(enterValue(g, d, true, state({ mode: "note" })).kind, "changed", "메모 모드 Shift+숫자 = 숫자");
  assert.equal(g.board[A], d);
  // 메모 모드의 지우기는 숫자를 건드리지 않는다(메모만)
  assert.equal(enterValue(g, 0, false, state({ mode: "note" })).kind, "none");
  assert.equal(g.board[A], d);
  assert.equal(enterValue(g, 0, false, state()).kind, "changed", "숫자 모드 지우기는 숫자를 지운다");
  assert.equal(g.board[A], 0);
});

test("자동 정리: 불가능한 숫자는 메모하지 않고 blocked(여러 칸 여부 포함), 자동 정리를 끄면 넣는다", () => {
  const g = fresh();
  const before = JSON.stringify(g);
  assert.deepEqual(enterValue(g, illegalA, false, state({ mode: "note" })), { kind: "blocked", multi: false });
  assert.equal(JSON.stringify(g), before, "판 기록 그대로");
  const view = { autoClear: false, autoCandidates: false };
  assert.equal(enterValue(g, illegalA, false, state({ mode: "note", view })).kind, "changed");
  assert.deepEqual(shownAt(g, A), [illegalA]);
});

test("여러 칸: 숫자는 넣지 않고(multi), 메모는 합집합 켜기 → 모두 있으면 끄기, 한 번의 되돌리기", () => {
  const g = fresh();
  const cells = [A, B];
  const before = JSON.stringify(g);
  assert.equal(enterValue(g, both, false, state({ cells })).kind, "multi");
  assert.equal(JSON.stringify(g), before);
  // 혼합: A에만 있으면 B에 넣는다(A는 그대로)
  setNotes(g, [A], both, true, A, { autoClear: true });
  const h = g.history.length;
  assert.equal(enterValue(g, both, false, state({ cells, mode: "note" })).kind, "changed");
  assert.deepEqual([shownAt(g, A), shownAt(g, B)], [[both], [both]]);
  assert.equal(g.history.length, h + 1, "여러 칸이어도 기록 하나");
  assert.equal(enterValue(g, both, false, state({ cells, mode: "note" })).kind, "changed");
  assert.deepEqual([shownAt(g, A), shownAt(g, B)], [[], []], "모두 보이면 뺀다");
});

test("명시적 제거: 여러 칸 메모에서 Shift+숫자·메모 빼기는 혼합 상태여도 넣지 않고 뺀다", () => {
  for (const how of /** @type {const} */ (["invert", "remove"])) {
    const g = fresh();
    setNotes(g, [A], both, true, A, { autoClear: true });
    const s = state({ cells: [A, B], mode: "note", removeNotes: how === "remove" });
    assert.equal(enterValue(g, both, how === "invert", s).kind, "changed", how);
    assert.deepEqual([shownAt(g, A), shownAt(g, B)], [[], []], `${how}: B에 넣지 않았다`);
    assert.equal(enterValue(g, both, how === "invert", s).kind, "none", `${how}: 뺄 것이 없으면 기록 없음`);
  }
  // 숫자 모드의 메모 빼기 표시는 여러 칸 숫자 입력을 바꾸지 않는다(여전히 multi)
  assert.equal(enterValue(fresh(), both, false, state({ cells: [A, B], removeNotes: true })).kind, "multi");
});

test("후보 제거 연습: 숫자 모드여도 늘 메모, 지우기는 메모만", () => {
  const g = fresh();
  const d = legalA[0];
  assert.equal(enterValue(g, d, false, state({ eliminates: true })).kind, "changed");
  assert.deepEqual(shownAt(g, A), [d]);
  assert.equal(g.board[A], 0);
  assert.equal(enterValue(g, 0, false, state({ eliminates: true })).kind, "changed");
  assert.deepEqual(shownAt(g, A), []);
});

test("색칠 모드: 1–6은 paint(0은 지우기)·7–9는 없음, 색으로 고르기는 1–6만 pick — 판은 바꾸지 않는다", () => {
  const g = fresh();
  const before = JSON.stringify(g);
  const color = state({ mode: "color" });
  assert.deepEqual(enterValue(g, 3, false, color), { kind: "paint", color: 3 });
  assert.deepEqual(enterValue(g, 0, false, color), { kind: "paint", color: 0 });
  assert.equal(enterValue(g, 7, false, color).kind, "none");
  const pick = state({ mode: "color", picking: true });
  assert.deepEqual(enterValue(g, 6, false, pick), { kind: "pick", color: 6 });
  assert.equal(enterValue(g, 0, false, pick).kind, "none");
  assert.equal(enterValue(g, 9, false, pick).kind, "none");
  assert.equal(JSON.stringify(g), before);
  // Shift+숫자는 색칠 모드를 지나 숫자 경로(기존 동작 그대로)
  assert.equal(enterValue(g, g.solution[A], true, color).kind, "changed");
  assert.equal(g.board[A], g.solution[A]);
});

test("직접 입력: 메모 모드여도 숫자, 숫자를 넣었을 때만 다음 칸 — 마지막 칸·설정 끔·지우기·여러 칸은 멈춘다", () => {
  const blank = Array(81).fill(0);
  const edit = () => createGame(0, "easy", { puzzle: blank, solution: blank.slice(), custom: true });
  const g = edit();
  assert.deepEqual(enterValue(g, 4, false, state({ cells: [10], editing: true, mode: "note" })), {
    kind: "changed",
    next: 11,
  });
  assert.equal(g.board[10], 4);
  assert.deepEqual(enterValue(g, 4, false, state({ cells: [80], editing: true })), { kind: "changed", next: -1 });
  assert.deepEqual(enterValue(g, 5, false, state({ cells: [20], editing: true, advance: false })), {
    kind: "changed",
    next: -1,
  });
  assert.deepEqual(enterValue(g, 0, false, state({ cells: [10], editing: true })), { kind: "changed", next: -1 });
  assert.equal(enterValue(g, 3, false, state({ cells: [30, 31], editing: true })).kind, "multi");
  assert.deepEqual(enterValue(g, 0, false, state({ cells: [20, 80], editing: true })), { kind: "changed", next: -1 });
});

test("숫자 우선: 숫자 고르기(armsDigit)와 고른 숫자 적용(armedEntry)의 조건표", () => {
  const nav = (/** @type {Partial<import("../../js/ui/play-input.js").NavRead>} */ o = {}) => ({
    activeDigit: 0,
    selection: new Set([A]),
    multi: false,
    mode: /** @type {const} */ ("value"),
    ...o,
  });
  assert.equal(armsDigit(5, false, nav(), true), true);
  assert.equal(armsDigit(5, false, nav({ mode: "note" }), true), true, "메모 모드도 숫자를 고른다");
  assert.equal(armsDigit(5, false, nav({ selection: new Set() }), true), true, "선택 없음");
  for (const [why, args] of /** @type {Array<[string, Parameters<typeof armsDigit>]>} */ ([
    ["지우기", [0, false, nav(), true]],
    ["Shift", [5, true, nav(), true]],
    ["칸 우선", [5, false, nav(), false]],
    ["색칠", [5, false, nav({ mode: "color" }), true]],
    ["여러 칸", [5, false, nav({ selection: new Set([A, B]) }), true]],
    ["다중 선택", [5, false, nav({ multi: true }), true]],
  ]))
    assert.equal(armsDigit(...args), false, why);

  const armed = nav({ activeDigit: 5 });
  assert.equal(armedEntry(armed, true, false), true);
  for (const [why, args] of /** @type {Array<[string, Parameters<typeof armedEntry>]>} */ ([
    ["고른 숫자 없음", [nav(), true, false]],
    ["칸 우선", [armed, false, false]],
    ["힌트 중", [armed, true, true]],
    ["색칠", [nav({ activeDigit: 5, mode: "color" }), true, false]],
    ["선택 없음", [nav({ activeDigit: 5, selection: new Set() }), true, false]],
    ["여러 칸", [nav({ activeDigit: 5, selection: new Set([A, B]) }), true, false]],
    ["다중 선택", [nav({ activeDigit: 5, multi: true }), true, false]],
  ]))
    assert.equal(armedEntry(...args), false, why);
});

test("연습 안내: 다른 해법으로 찾은 수·고칠 점만 말하고, 그 밖에는 빈 글", () => {
  assert.equal(practiceFeedback(null, ""), "");
  assert.equal(practiceFeedback({ complete: false, correction: null }, "hidden-single"), "");
  assert.match(
    practiceFeedback({ complete: true, correction: null, otherTechnique: "naked-single" }, "hidden-single"),
    /^맞는 숫자지만 .+로 찾은 수예요\. 이번 연습은 .+로 찾아봐요\.$/
  );
  const correction = /** @type {any} */ ({ kind: "notes" });
  assert.match(practiceFeedback({ complete: false, correction }, "x"), /^이 해법으로 바꿀 칸과 후보를/);
});
