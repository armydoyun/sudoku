// 판 표현(js/ui/play-board.js, AICO-04E E1): 읽기 값 → 칸 모양의 계약. DOM 없이 본다(칸 DOM 갱신은 browser/play-render가 고정).
// 표시 메모·자동 후보·명시 빈 메모·앞 단계 취소선·색·오류·peer·기준 칸·흐린 칸·ARIA·roving tabindex.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, displayedNotes, serializeGame } from "../../js/core/game.js";
import { PEERS } from "../../js/core/sudoku.js";
import {
  boardClasses,
  boardHighlights,
  candidateCells,
  countFiltered,
  litBits,
  projectBoard,
  projectHud,
} from "../../js/ui/play-board.js";

/** @typedef {import("../../js/ui/play-board.js").BoardFrame} BoardFrame */

const empties = (/** @type {import("../../js/core/game.js").Game} */ g) => g.puzzle.flatMap((d, i) => (d ? [] : [i]));

/** 기본 읽기 값: 아무것도 고르지 않은 판 @param {import("../../js/core/game.js").Game} g @param {Partial<BoardFrame>} [over] @returns {BoardFrame} */
const frame = (g, over = {}) => ({
  selection: new Set(),
  head: -1,
  errors: new Set(),
  shown: displayedNotes(g, { autoClear: true, autoCandidates: false }),
  carried: new Map(),
  inspected: 0,
  focused: 0,
  highlightSame: true,
  editing: false,
  hinting: false,
  isGhosted: () => false,
  ...over,
});

const on = (/** @type {import("../../js/ui/play-board.js").CellView} */ v) =>
  Object.entries(v.classes)
    .filter(([, yes]) => yes)
    .map(([name]) => name);

test("메모: 직접 정한 메모·자동 후보·명시적 빈 메모를 칸 모양에서 구분한다", () => {
  const g = createGame(4242, "medium");
  const [manual, blank, auto] = empties(g);
  g.noteDefined[manual] = 1;
  g.notes[manual] = 0b101;
  g.noteDefined[blank] = 1;
  g.notes[blank] = 0;
  const shown = displayedNotes(g, { autoClear: false, autoCandidates: true });
  const v = projectBoard(g, frame(g, { shown }));
  // 직접 정한 메모: "메모", has-notes
  assert.deepEqual(v[manual].notes, [1, 3]);
  assert.match(v[manual].label, /, 메모 1 3$/);
  assert.equal(v[manual].manual, true);
  assert.equal(v[manual].automatic, false);
  assert.ok(on(v[manual]).includes("has-notes") && !on(v[manual]).includes("has-auto-notes"));
  // 명시적 빈 메모: 자동 후보가 켜져 있어도 비어 있고 "메모 비움"
  assert.deepEqual(v[blank].notes, []);
  assert.match(v[blank].label, /, 메모 비움$/);
  assert.equal(
    on(v[blank]).some(c => c === "has-notes" || c === "has-auto-notes"),
    false
  );
  // 아직 정하지 않은 칸: 자동 후보, has-auto-notes
  assert.ok(v[auto].notes.length > 0);
  assert.match(v[auto].label, /, 자동 후보 /);
  assert.ok(on(v[auto]).includes("has-auto-notes") && !on(v[auto]).includes("has-notes"));
  // 자동 후보를 끄면 정하지 않은 칸은 비어 있고 "메모 비움"도 아니다
  const off = projectBoard(g, frame(g, { shown: displayedNotes(g, { autoClear: false, autoCandidates: false }) }));
  assert.deepEqual(off[auto].notes, []);
  assert.doesNotMatch(off[auto].label, /메모/);
});

test("메모: 거짓 후보(정답이 아닌 메모)도 그대로 보이고, 숫자가 있는 칸은 메모를 그리지 않는다", () => {
  const g = createGame(4242, "medium");
  const [c, filled] = empties(g);
  const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => d !== g.solution[c]);
  g.noteDefined[c] = 1;
  g.notes[c] = 1 << /** @type {number} */ (wrong - 1);
  g.board[filled] = g.solution[filled];
  g.noteDefined[filled] = 1;
  g.notes[filled] = 0b111;
  const v = projectBoard(g, frame(g, { shown: displayedNotes(g, { autoClear: false }) }));
  assert.deepEqual(v[c].notes, [wrong]);
  assert.deepEqual(v[filled].notes, []);
  assert.equal(v[filled].digit, g.solution[filled]);
  assert.match(v[filled].label, new RegExp(`, ${g.solution[filled]}$`));
});

test("앞 단계 취소선: 직접 정한 칸의 보이던 메모에서만 gone으로 빼고, 나머지는 메모로 남긴다", () => {
  const g = createGame(4242, "medium");
  const [c, plain] = empties(g);
  g.noteDefined[c] = 1;
  g.notes[c] = 0b111;
  g.noteDefined[plain] = 0;
  const shown = displayedNotes(g, { autoClear: false, autoCandidates: true });
  const carried = new Map([
    [c, 0b110 | 0b1000], // 3은 보이던 메모가 아니므로 gone이 아니다
    [plain, shown[plain]],
  ]);
  const v = projectBoard(g, frame(g, { shown, carried }));
  assert.equal(v[c].gone, 0b110 & shown[c]);
  assert.deepEqual(v[c].notes, [1]);
  assert.equal(v[c].gridMask, 0b001);
  assert.equal(v[plain].gone, 0, "자동 후보 칸에는 취소선이 없다");
});

test("강조: 한 칸을 고르면 peer·같은 숫자·기준 칸, 여러 칸이면 기준 셀만", () => {
  const g = createGame(4242, "medium");
  const head = g.puzzle.findIndex(d => d !== 0);
  const sameAt = g.board.findIndex((d, i) => i !== head && d === g.board[head]);
  const single = projectBoard(g, frame(g, { selection: new Set([head]), head }));
  PEERS[head].forEach(p => assert.ok(single[p].classes["is-peer"], `peer ${p}`));
  assert.equal(single[head].classes["is-peer"], false);
  assert.equal(single[head].classes["is-head"], true);
  assert.equal(single[head].classes["is-selected"], true);
  assert.equal(single[head].classes["is-same"], false, "고른 칸은 같은 숫자 표시에서 빠진다");
  if (sameAt >= 0) assert.equal(single[sameAt].classes["is-same"], true);
  assert.equal(single.filter(v => v.classes["is-peer"]).length, PEERS[head].length);
  assert.doesNotMatch(single[head].label, /기준 셀/);
  // 같은 숫자 강조 설정을 끄면 표시도 없다
  const off = projectBoard(g, frame(g, { selection: new Set([head]), head, highlightSame: false }));
  assert.equal(
    off.some(v => v.classes["is-same"]),
    false
  );
  // 여러 칸: peer·같은 숫자 없음, 기준 셀만 라벨에 붙는다
  const other = (head + 10) % 81;
  const multi = projectBoard(g, frame(g, { selection: new Set([head, other]), head }));
  assert.equal(
    multi.some(v => v.classes["is-peer"] || v.classes["is-same"]),
    false
  );
  assert.match(multi[head].label, /, 기준 셀$/);
  assert.doesNotMatch(multi[other].label, /기준 셀/);
});

test("색·오류·숫자 보기·후보 위치 보기·흐린 칸·편집 중 숫자가 ARIA와 클래스에 실린다", () => {
  const g = createGame(4242, "medium");
  const [a, b, c] = empties(g);
  g.colors[a] = 3;
  g.board[b] = 5;
  g.notes[c] = 0b11;
  g.noteDefined[c] = 1;
  const shown = displayedNotes(g, { autoClear: false });
  const v = projectBoard(
    g,
    frame(g, {
      shown,
      errors: new Set([b]),
      focused: 5,
      inspected: 0b10,
      isGhosted: i => i === c,
      editing: true,
    })
  );
  assert.match(v[a].label, /, 색 3$/);
  assert.equal(v[a].mark, 3);
  assert.equal(v[a].classes["has-mark"], true);
  assert.match(v[b].label, /, 5, 실수, 강조$/);
  assert.equal(v[b].classes["is-error"], true);
  assert.equal(v[b].classes["is-digit-focus"], true);
  assert.equal(v[b].classes["is-given"], true, "편집 중 넣은 숫자는 주어진 숫자 모양");
  assert.match(v[c].label, /, 메모 1 2, 강조 후보 2$/);
  assert.equal(v[c].inspected, 0b10);
  assert.equal(v[c].classes["is-ghosted"], true);
  assert.equal(v[a].classes["is-ghosted"], false);
  // 주어진 숫자
  const given = g.puzzle.findIndex(d => d !== 0);
  assert.match(v[given].label, /, 주어진 숫자$/);
});

test("roving tabindex: 기준 칸 하나만 0, 기준 칸이 없으면 첫 칸, 힌트 중에는 모두 -1", () => {
  const g = createGame(4242, "medium");
  const zeros = (/** @type {BoardFrame} */ f) =>
    projectBoard(g, f)
      .map((v, i) => (v.tabIndex === 0 ? i : -1))
      .filter(i => i >= 0);
  assert.deepEqual(zeros(frame(g)), [0]);
  assert.deepEqual(zeros(frame(g, { head: 40, selection: new Set([40]) })), [40]);
  assert.deepEqual(zeros(frame(g, { head: 40, hinting: true })), []);
  assert.deepEqual(zeros(frame(g, { hinting: true })), []);
  const v = projectBoard(g, frame(g, { selection: new Set([7, 8]), head: 8 }));
  assert.deepEqual([v[7].selected, v[8].selected, v[9].selected], [true, true, false]);
});

test("투영은 판·읽기 값을 바꾸지 않는다", () => {
  const g = createGame(4242, "medium");
  const [a] = empties(g);
  g.noteDefined[a] = 1;
  g.notes[a] = 0b11;
  const before = JSON.stringify(serializeGame(g));
  const selection = new Set([a]);
  const shown = displayedNotes(g, { autoCandidates: true });
  const copy = [...shown];
  projectBoard(g, frame(g, { selection, head: a, shown, carried: new Map([[a, 1]]) }));
  assert.equal(JSON.stringify(serializeGame(g)), before);
  assert.deepEqual([...selection], [a]);
  assert.deepEqual(shown, copy);
});

test("강조 값·HUD·판 클래스·후보가 보이는 칸", () => {
  assert.deepEqual(boardHighlights({ quiet: true, candidateMask: 0b110, digitFocus: 4 }), {
    inspected: 0b110,
    focused: 0,
    viewingCandidates: true,
  });
  assert.deepEqual(boardHighlights({ quiet: true, candidateMask: null, digitFocus: 4 }), {
    inspected: 0,
    focused: 4,
    viewingCandidates: false,
  });
  assert.deepEqual(boardHighlights({ quiet: false, candidateMask: 0b110, digitFocus: 4 }), {
    inspected: 0,
    focused: 0,
    viewingCandidates: false,
  });
  const g = createGame(4242, "easy");
  g.mistakes = 2;
  const base = {
    exercise: false,
    empty: 40,
    mistakeMode: /** @type {const} */ ("conflicts"),
    mistakeLimit: 3,
    showMistakes: true,
    showTimer: true,
    finished: false,
  };
  assert.deepEqual(projectHud(g, base), {
    difficulty: "쉬움",
    leftLabel: "남은 칸",
    left: "40",
    mistakes: "2/3",
    mistakesInvisible: false,
    timeInvisible: false,
  });
  const practice = projectHud(g, { ...base, exercise: true, showMistakes: false, showTimer: false });
  assert.deepEqual(practice, {
    difficulty: "쉬움",
    leftLabel: "목표",
    left: "한 수",
    mistakes: "완료 후",
    mistakesInvisible: true,
    timeInvisible: true,
  });
  assert.deepEqual(
    boardClasses({
      noteMode: true,
      multi: false,
      multiMode: true,
      focused: 0,
      colorMode: false,
      viewingCandidates: true,
      finished: false,
    }),
    {
      "is-note-mode": true,
      "is-multi-selected": false,
      "is-multi-mode": true,
      "has-digit-focus": false,
      "is-color-mode": false,
      "is-candidate-view": true,
      "is-finished": false,
    }
  );
  assert.deepEqual(candidateCells([0b1, 0, 0b110, 0b10], 0b10), [2, 3]);
});

test("계기판 오답 횟수: 풀이 중에는 정답 기준 표시나 실수 제한일 때만 숫자, 그 밖에는 완료 후", () => {
  const g = createGame(4242, "easy");
  g.mistakes = 2;
  const base = { empty: 40, showTimer: true };
  for (const mistakeMode of /** @type {const} */ (["conflicts", "wrong", "off"]))
    for (const mistakeLimit of [0, 3, 5])
      for (const showMistakes of [true, false])
        for (const exercise of [false, true])
          for (const finished of [false, true]) {
            const o = { ...base, mistakeMode, mistakeLimit, showMistakes, exercise, finished };
            const hud = projectHud(g, o);
            const limit = exercise ? 0 : mistakeLimit;
            const count = limit ? `2/${limit}` : "2";
            const shown = finished || limit > 0 || mistakeMode === "wrong";
            assert.equal(hud.mistakes, shown ? count : "완료 후", JSON.stringify(o));
            assert.equal(hud.mistakesInvisible, !showMistakes, JSON.stringify(o));
          }
});

test("계기판 오답 횟수: 이미 제한만큼 틀린 판은 제한이 없는 판과 같고, 실패 화면은 끝난 순간의 횟수와 제한이다", () => {
  const g = createGame(4242, "easy");
  const base = { empty: 40, exercise: false, showMistakes: true, showTimer: true };
  for (const mistakes of [3, 4])
    for (const mistakeMode of /** @type {const} */ (["conflicts", "wrong", "off"]))
      for (const finished of [false, true]) {
        g.mistakes = mistakes;
        const o = { ...base, mistakeMode, finished };
        assert.deepEqual(projectHud(g, { ...o, mistakeLimit: 3 }), projectHud(g, { ...o, mistakeLimit: 0 }));
        assert.equal(projectHud(g, { ...o, mistakeLimit: 5 }).mistakes, `${mistakes}/5`);
      }
  g.mistakes = 0;
  const failure = { mistakes: 3, limit: 3 };
  const hud = projectHud(g, { ...base, mistakeMode: "off", mistakeLimit: 5, finished: true, failure });
  assert.equal(hud.mistakes, "3/3");
});

test("후보 개수 필터: 보이는 후보가 정확히 n개인 칸만 남고, 숫자를 고르지 않으면 그 칸의 후보 전부를 강조한다", () => {
  const shown = [0, 0b1, 0b11, 0b101, 0b111, 0b11010];
  assert.deepEqual(countFiltered(shown, 2), [0, 0, 0b11, 0b101, 0, 0]);
  assert.deepEqual(countFiltered(shown, 3), [0, 0, 0, 0, 0b111, 0b11010]);
  assert.equal(countFiltered(shown, 0), shown);
  const cells = (/** @type {number} */ mask, /** @type {number} */ count) =>
    candidateCells(countFiltered(shown, count), litBits(mask, count));
  assert.deepEqual(cells(0, 2), [2, 3], "0개·다른 개수 칸은 대상이 아니다");
  assert.deepEqual(cells(0b10, 2), [2], "숫자 교차");
  assert.deepEqual(cells(0b110, 2), [2, 3], "다중 강조는 하나 이상");
  assert.deepEqual(cells(0b10, 3), [4, 5]);
  assert.deepEqual(cells(0, 0), [], "필터 없이 숫자도 없으면 강조 없음");
});

test("후보 개수 필터: 판은 대상 칸만 강조하고 ARIA도 같고, 쉬는 동안에는 강조하지 않는다", () => {
  const g = createGame(4242, "medium");
  const [two, three] = empties(g);
  const shown = Array(81).fill(0);
  shown[two] = 0b11;
  shown[three] = 0b111;
  const lit = boardHighlights({ quiet: true, candidateMask: 0, candidateCount: 2, digitFocus: 0 });
  assert.equal(lit.inspected, 511);
  assert.equal(boardHighlights({ quiet: false, candidateMask: 0, candidateCount: 2, digitFocus: 0 }).inspected, 0);
  assert.equal(boardHighlights({ quiet: true, candidateMask: null, candidateCount: 2, digitFocus: 0 }).inspected, 0);
  const views = projectBoard(g, frame(g, { shown, inspected: lit.inspected, inspectedCount: 2 }));
  assert.equal(views[two].inspected, 511);
  assert.match(views[two].label, /강조 후보 1 2/);
  assert.equal(views[three].inspected, 0);
  assert.doesNotMatch(views[three].label, /강조 후보/);
});

test("가설 칸: 색 표시와 접근성 이름에 드러나고, 오답이면 둘 다 말한다", () => {
  const g = createGame(4242, "medium");
  const [a, b] = empties(g);
  g.board[a] = 5;
  const v = projectBoard(g, frame(g, { hypothesis: new Set([a]), errors: new Set([a]) }));
  assert.ok(v[a].classes["is-hypothesis"]);
  assert.match(v[a].label, /, 5, 가설, 실수$/);
  assert.equal(v[b].classes["is-hypothesis"], false);
  assert.doesNotMatch(v[b].label, /가설/);
  assert.ok(projectBoard(g, frame(g)).every(c => !c.classes["is-hypothesis"]));
});
