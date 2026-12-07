// 후보 메모 계약(docs/UX_IMPLEMENTATION_BLUEPRINT.md §1.9의 N01~N25): 메모 의도(notes)·작성 여부(noteDefined)와
// 그 투영(지금 판에서 가능한 후보 legal · 화면 displayed · 힌트 logical)을 따로 비교한다.
// A·B·C는 서로 같은 행·열·상자를 나누는 편집 가능한 빈칸이다. p·q는 A에 가능한 숫자.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyHintStep,
  clearCells,
  createGame,
  displayedNotes,
  fillNotes,
  legalCandidates,
  logicalCandidates,
  noteDigits,
  noteRevision,
  noteTargets,
  paintCells,
  place,
  redo,
  resetNotes,
  restartGame,
  restoreCheckpoint,
  restoreGame,
  saveCheckpoint,
  serializeGame,
  setNotes,
  toggleNote,
  toggleNotes,
  undo,
  unsetNotes,
} from "../../js/core/game.js";
import { findHint, findNextStep, hintGrid } from "../../js/core/hint.js";
import { createPractice, practiceProgress, practiceScene } from "../../js/core/practice.js";
import { readBackup } from "../../js/core/backup.js";
import { runTask } from "../../js/workers/tasks.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { PEERS } from "../../js/core/sudoku.js";

/** @typedef {import("../../js/core/game.js").Game} Game */

const FREE = { autoClear: false };
const AUTO = { autoCandidates: true };
const bit = (/** @type {number} */ d) => 1 << (d - 1);
const has = (/** @type {number} */ mask, /** @type {number} */ d) => (mask & bit(d)) !== 0;
const V3 = JSON.parse(readFileSync(new URL("../fixtures/storage-v3.json", import.meta.url), "utf8"));
const V4 = JSON.parse(readFileSync(new URL("../fixtures/storage-v4.json", import.meta.url), "utf8"));

/**
 * 빈칸 A와 그 이웃 빈칸 B·C, A·B 모두에 가능한 숫자 p와 A에 가능한 다른 숫자 q
 * @param {number} [seed] @param {import("../../js/core/generator.js").Level} [level]
 */
const setup = (seed = 5, level = "medium") => {
  const g = createGame(seed, level);
  const legal = legalCandidates(g);
  for (let a = 0; a < 81; a++) {
    if (g.puzzle[a]) continue;
    for (const b of PEERS[a]) {
      if (g.puzzle[b]) continue;
      const [p] = noteDigits(legal[a] & legal[b]);
      const q = noteDigits(legal[a]).find(d => d !== p);
      const c = PEERS[a].find(x => x !== b && !g.puzzle[x]);
      if (p && q && c !== undefined) return { g, a, b, c, p, q };
    }
  }
  throw new Error("이웃 빈칸을 찾지 못했다");
};
/** 메모 의도 숫자 @param {Game} g @param {number} i */
const intent = (g, i) => noteDigits(g.notes[i]);
/** 보이는 메모 숫자 @param {Game} g @param {number} i @param {import("../../js/core/game.js").NoteView} [view] */
const shown = (g, i, view) => noteDigits(displayedNotes(g, view)[i]);
/** 판의 숫자·메모 상태 @param {Game} g */
const snapshot = g => ({
  board: g.board.slice(),
  notes: g.notes.slice(),
  noteDefined: g.noteDefined.slice(),
  colors: g.colors.slice(),
});

test("N01 숫자를 넣고 지우면 이웃 메모가 가려졌다 그대로 돌아오고 의도는 바뀌지 않는다", () => {
  const { g, a, b, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  const pq = [p, q].sort();
  place(g, b, p);
  assert.deepEqual(shown(g, a), [q]);
  assert.deepEqual(intent(g, a), pq);
  place(g, b, 0);
  assert.deepEqual(shown(g, a), pq);
  assert.deepEqual(intent(g, a), pq);
});

test("N02 직접 지운 후보는 숫자를 넣고 지워도 돌아오지 않는다", () => {
  const { g, a, b, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  toggleNote(g, a, p);
  place(g, b, p);
  place(g, b, 0);
  assert.deepEqual(shown(g, a), [q]);
  assert.deepEqual(intent(g, a), [q]);
});

test("N03 같은 숫자로 두 번 막으면 첫 삭제 뒤에도 가리고 마지막 삭제 뒤에 돌아온다", () => {
  const { g, a, b, c, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  place(g, b, p);
  place(g, c, p);
  place(g, b, 0);
  assert.deepEqual(shown(g, a), [q]);
  place(g, c, 0);
  assert.deepEqual(shown(g, a), [p, q].sort());
});

test("N04 숫자를 바꿔 넣으면 앞 숫자의 제약은 풀리고 새 숫자만 가린다", () => {
  const { g, a, b, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  place(g, b, p);
  assert.deepEqual(shown(g, a), [q]);
  place(g, b, q);
  assert.deepEqual(shown(g, a), [p]);
  assert.deepEqual(intent(g, a), [p, q].sort());
  assert.equal(g.history.at(-1)?.length, 1, "바꿔 넣기는 그 칸만 기록한다");
});

test("N05 숫자 밑 메모는 지금 제약에 맞게 다시 보인다", () => {
  const { g, a, b, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  place(g, a, g.solution[a]);
  assert.deepEqual(shown(g, a), [], "숫자가 있는 칸은 메모를 보이지 않는다");
  place(g, b, p);
  place(g, a, 0);
  assert.deepEqual(shown(g, a), [q]);
  assert.deepEqual(intent(g, a), [p, q].sort());
});

test("N06 자동 후보 칸에서 하나를 끄면 보이던 후보를 메모로 적고, 자동 후보를 꺼도 남는다", () => {
  const { g, a, p } = setup();
  const legal = legalCandidates(g)[a];
  assert.equal(g.noteDefined[a], 0);
  assert.equal(displayedNotes(g, AUTO)[a], legal);
  assert.equal(displayedNotes(g)[a], 0, "자동 후보 보기는 기본으로 꺼져 있다");
  assert.ok(toggleNote(g, a, p, AUTO));
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [legal & ~bit(p), 1]);
  assert.equal(displayedNotes(g)[a], legal & ~bit(p));
  undo(g);
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [0, 0], "되돌리면 아직 메모하지 않은 칸");
});

test("N07 마지막 후보를 지우면 일부러 비운 칸 — 자동 후보를 켜도 비어 있다", () => {
  const { g, a, p } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, p);
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [0, 1]);
  assert.equal(displayedNotes(g, AUTO)[a], 0);
  assert.equal(displayedNotes(g)[a], 0);
});

test("N08 후보 채우기는 비운 칸을 그대로 두고, 다시 계산은 가능한 후보로 바꾼다", () => {
  const { g, a, b } = setup();
  clearCells(g, [a], a, AUTO);
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [0, 1]);
  assert.ok(fillNotes(g));
  assert.equal(g.notes[a], 0, "비운 칸은 채우지 않는다");
  assert.equal(g.notes[b], legalCandidates(g)[b], "메모하지 않은 칸은 채운다");
  assert.ok(resetNotes(g, [a]));
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [legalCandidates(g)[a], 1]);
});

test("N09 메모 해제는 아직 메모하지 않은 칸으로 되돌려 자동 후보가 다시 보이고, 한 번에 되돌린다", () => {
  const { g, a } = setup();
  clearCells(g, [a], a, AUTO);
  assert.equal(displayedNotes(g, AUTO)[a], 0);
  assert.ok(unsetNotes(g, [a]));
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [0, 0]);
  assert.equal(displayedNotes(g, AUTO)[a], legalCandidates(g)[a]);
  assert.equal(unsetNotes(g, [a]), false, "이미 메모하지 않은 칸이면 기록하지 않는다");
  undo(g);
  assert.deepEqual([g.notes[a], g.noteDefined[a]], [0, 1]);
});

test("N10 자동 정리를 끄고 적은 불가능한 후보는 켜면 가려지고 끄면 다시 보인다(의도는 그대로)", () => {
  const { g, a } = setup();
  const z = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !has(legalCandidates(g)[a], d));
  assert.ok(z);
  assert.ok(toggleNote(g, a, z, FREE));
  assert.deepEqual(intent(g, a), [z]);
  assert.deepEqual(shown(g, a), []);
  assert.deepEqual(shown(g, a, FREE), [z]);
  assert.equal(logicalCandidates(g)[a], 0, "힌트는 불가능한 후보를 쓰지 않는다");
});

test("N11 자동 정리가 켜져 있으면 불가능한 후보를 넣지 않는다: 기록·다시 하기 그대로, 막힌 칸을 알려 준다", () => {
  const { g, a, b } = setup();
  const z = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !has(legalCandidates(g)[a], d));
  assert.ok(z);
  place(g, b, g.solution[b]);
  undo(g);
  const before = { history: g.history.length, future: g.future.length, state: snapshot(g) };
  assert.equal(toggleNote(g, a, z), false);
  assert.equal(setNotes(g, [a], z, true), false);
  assert.deepEqual(
    { history: g.history.length, future: g.future.length, state: snapshot(g) },
    before,
    "저장·되돌리기 기록이 늘지 않고 다시 하기도 남는다"
  );
  assert.deepEqual(noteTargets(g, [a], z), { targets: [a], addable: [], blocked: [a] }, "안내할 막힌 칸");
  assert.deepEqual(noteTargets(g, [a], z, FREE).addable, [a], "자동 정리를 끄면 넣을 수 있다");
});

test("N12 자동 후보를 보기만 한 칸은 저장·복원해도 메모하지 않은 칸이다", () => {
  const { g } = setup();
  const view = displayedNotes(g, AUTO);
  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), LEVELS);
  assert.ok(back);
  assert.deepEqual(back.noteDefined, Array(81).fill(0));
  assert.deepEqual(displayedNotes(back, AUTO), view);
});

test("N13 이미 불가능했던 후보는 채우기에 들어가지 않으니 제약을 지워도 나타나지 않는다", () => {
  const { g, a, b, p } = setup();
  place(g, b, p);
  fillNotes(g, [a]);
  assert.equal(has(g.notes[a], p), false);
  place(g, b, 0);
  assert.equal(has(displayedNotes(g)[a], p), false);
  assert.equal(has(displayedNotes(g, AUTO)[a], p), false);
});

test("N14 혼합 다중 선택: 넣기는 없는 칸 모두에, 명시적 빼기는 보이는 칸 모두에서 — 각각 되돌리기 한 번", () => {
  const { g, a, b, c, p } = setup();
  toggleNote(g, a, p, FREE);
  const history = g.history.length;
  assert.ok(toggleNotes(g, [a, b, c], p, b, FREE));
  for (const i of [a, b, c]) assert.ok(has(g.notes[i], p));
  assert.equal(g.history.length, history + 1);
  toggleNote(g, c, p, FREE);
  assert.ok(setNotes(g, [a, b, c], p, false, c, FREE));
  for (const i of [a, b, c]) assert.equal(has(g.notes[i], p), false);
  assert.equal(g.history.length, history + 3);
  undo(g);
  assert.deepEqual(
    [a, b, c].map(i => has(g.notes[i], p)),
    [true, true, false]
  );
});

test("N15 일부러 비운 칸에 힌트를 청하면 메모 고치기를 알려 준다(자동 후보로 대신하지 않는다)", () => {
  const { g, a } = setup();
  clearCells(g, [a], a, AUTO);
  assert.equal(logicalCandidates(g)[a], 0);
  assert.deepEqual(findHint(g), { kind: "notes", cells: [a] });
  assert.deepEqual(findNextStep(g), { kind: "notes", cells: [a] });
  assert.ok(resetNotes(g, [a]));
  assert.notEqual(findHint(g)?.kind, "notes");
});

/** 싱글 확정이 없을 때까지 다음 한 수의 확정을 넣은 판(후보 제거가 필요한 순간) */
const eliminationMoment = () => {
  const g = createGame(4242, "hard");
  for (;;) {
    const h = findNextStep(g);
    if (h?.kind !== "next" || !h.scene.step.placements.length) break;
    for (const [c, d] of h.scene.step.placements) place(g, c, d);
  }
  return g;
};

test("N16 메모하지 않은 칸의 힌트 제거: 보기만 하면 그대로, 적용하면 메모로 적고, 되돌리면 메모하지 않은 칸", () => {
  const g = eliminationMoment();
  const before = snapshot(g);
  const revision = noteRevision(g);
  const h = findNextStep(g);
  assert.ok(h?.kind === "next" && h.scene.step.eliminations.length);
  if (h?.kind !== "next") return;
  assert.equal(noteRevision(g), revision, "힌트를 찾아 보기만 해서는 바뀌지 않는다");
  const cells = [...new Set(h.scene.step.eliminations.map(([c]) => c))];
  for (const c of cells) assert.equal(g.noteDefined[c], 0);
  assert.ok(applyHintStep(g, h.scene.step));
  for (const c of cells) assert.equal(g.noteDefined[c], 1);
  for (const [c, d] of h.scene.step.eliminations) assert.equal(has(g.notes[c], d), false);
  undo(g);
  assert.deepEqual(snapshot(g), before);
});

test("N17 다음 숫자: 여러 장면의 제거와 확정은 되돌리기 한 번이고, 앞서 내가 지운 후보는 그대로다", () => {
  const g = createGame(4242, "hard");
  // 내가 먼저 지운 후보: 정답이 아닌 가능한 후보 하나
  const x = g.puzzle.findIndex((d, i) => !d && noteDigits(legalCandidates(g)[i]).length >= 3);
  const z = noteDigits(legalCandidates(g)[x]).find(d => d !== g.solution[x]);
  assert.ok(z && toggleNote(g, x, z, AUTO));
  let hint = findHint(g);
  for (let n = 0; n < 81 && hint?.kind === "step" && hint.scenes.length < 2; n++) {
    place(g, hint.cell, hint.digit);
    hint = findHint(g);
  }
  assert.ok(hint?.kind === "step" && hint.scenes.length >= 2, "제거 장면이 있는 다음 숫자 힌트");
  if (hint?.kind !== "step") return;
  const before = snapshot(g);
  const eliminations = hint.scenes.flatMap(scene => scene.step.eliminations);
  assert.ok(eliminations.length);
  assert.ok(applyHintStep(g, { placements: [[hint.cell, hint.digit]], eliminations }));
  assert.equal(g.board[hint.cell], hint.digit);
  assert.equal(has(g.notes[x], z), false, "내가 지운 후보는 되살아나지 않는다");
  assert.equal(g.mistakes, 0);
  undo(g);
  assert.deepEqual(snapshot(g), before, "한 번에 돌아온다");
  redo(g);
  assert.equal(g.board[hint.cell], hint.digit);
});

test("N18 틀린 숫자 여러 개를 힌트로 지우면 한 번에 되돌리고 실수 횟수는 줄지 않는다", () => {
  const g = createGame(5, "medium");
  const [w1, w2] = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  place(g, w1, (g.solution[w1] % 9) + 1);
  place(g, w2, (g.solution[w2] % 9) + 1);
  const hint = findHint(g);
  assert.deepEqual(hint, { kind: "mistake", cells: [w1, w2] });
  const history = g.history.length;
  assert.ok(clearCells(g, hint.cells));
  assert.deepEqual([g.board[w1], g.board[w2], g.history.length], [0, 0, history + 1]);
  undo(g);
  assert.deepEqual([g.board[w1], g.board[w2]], [(g.solution[w1] % 9) + 1, (g.solution[w2] % 9) + 1]);
  assert.equal(g.mistakes, 2);
});

test("N19 체크포인트는 메모 의도·작성 여부·숫자·색을 그대로 되돌리고 복원도 한 번에 되돌린다", () => {
  const { g, a, b, c, p, q } = setup();
  toggleNote(g, a, p);
  toggleNote(g, a, q);
  clearCells(g, [c], c, AUTO);
  paintCells(g, [a], 2);
  saveCheckpoint(g);
  const saved = snapshot(g);
  unsetNotes(g, [c]);
  toggleNote(g, a, p);
  place(g, b, p);
  paintCells(g, [a], 3);
  const changed = snapshot(g);
  const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), LEVELS);
  assert.ok(back && restoreCheckpoint(back));
  assert.deepEqual(snapshot(back), saved);
  undo(back);
  assert.deepEqual(snapshot(back), changed);
});

/** 같은 판인가(숫자·메모·작성 여부·색·되돌리기 기록·체크포인트) @param {Game} g */
const full = g => ({ ...snapshot(g), history: g.history, future: g.future, checkpoint: g.checkpoint ?? null });

test("N20 v3 저장본은 메모가 있는 칸만 작성한 칸으로 옮기고(연습은 빈칸 모두), 이력·체크포인트도 같은 기준이다", () => {
  const v3 = {
    "sudoku.current": JSON.parse(V3.profiles.normal["sudoku.current"]),
    "sudoku.library": JSON.parse(V3.profiles.normal["sudoku.library"]),
    "sudoku.practice.x-wing": JSON.parse(V4.v3["sudoku.practice.x-wing"]),
    "sudoku.practice.pointing": JSON.parse(V3.profiles.normal["sudoku.practice.pointing"]),
  };
  for (const [key, source] of Object.entries(v3)) {
    const expected = JSON.parse(V4.v4[key]);
    const pairs = Array.isArray(source) ? source.map((raw, i) => [raw, expected[i]]) : [[source, expected]];
    for (const [raw, want] of pairs) {
      const migrated = restoreGame(raw, LEVELS);
      const stored = restoreGame(want, LEVELS);
      assert.ok(migrated && stored, key);
      assert.equal(migrated.noteDefined.join(""), want.noteDefined, `${key}: 작성 여부`);
      assert.deepEqual(full(migrated), full(stored), `${key}: v4 손변환과 같다`);
      // 옮긴 이력도 그대로 동작한다: 끝까지 되돌리고 다시 하면 저장된 판
      const saved = snapshot(migrated);
      while (undo(migrated) >= 0);
      assert.deepEqual(migrated.board, migrated.puzzle, key);
      while (redo(migrated) >= 0);
      for (let n = 0; n < (raw.future?.length ?? 0); n++) undo(migrated);
      assert.deepEqual(snapshot(migrated), saved, key);
    }
  }
  // 옮긴 판에서 새로 편집하면 v4로 저장된다
  const g = restoreGame(v3["sudoku.current"], LEVELS);
  assert.ok(g);
  const empty = g.board.indexOf(0);
  assert.ok(clearCells(g, [empty], empty, AUTO) || toggleNote(g, empty, 1, FREE));
  const raw = serializeGame(g);
  assert.equal(raw.v, 4);
  assert.ok(raw.history.at(-1)?.every(change => change.length === 4 || change.length === 2));
});

test("N21 v4 저장본·백업 v2: 의도·작성 여부·시도 ID가 왕복하고, 예전 백업 v1도 읽는다", () => {
  for (const [key, text] of Object.entries(V4.v4)) {
    const value = JSON.parse(text);
    for (const raw of Array.isArray(value) ? value : [value]) {
      const g = restoreGame(raw, LEVELS);
      assert.ok(g, key);
      const again = serializeGame(g);
      assert.equal(again.noteDefined, raw.noteDefined, key);
      assert.deepEqual(again.notes, raw.notes, key);
      assert.deepEqual(again.history, raw.history, key);
      assert.equal(again.checkpoint?.noteDefined, raw.checkpoint?.noteDefined, key);
      assert.equal(again.attemptId, raw.attemptId, `${key}: 시도 ID는 그대로 둔다`);
      assert.deepEqual(
        serializeGame(/** @type {Game} */ (restoreGame(JSON.parse(JSON.stringify(again)), LEVELS))),
        again
      );
    }
  }
  const current = JSON.parse(V4.v4["sudoku.current"]);
  assert.equal(restoreGame({ ...current, attemptId: "<bad id>" }, LEVELS)?.attemptId, undefined);
  // 작성 여부가 망가졌으면 메모가 있는 칸만 작성한 칸으로 본다(메모는 버리지 않는다)
  const broken = restoreGame({ ...current, noteDefined: "x" }, LEVELS);
  assert.deepEqual(
    broken?.noteDefined,
    current.notes.map((/** @type {number} */ m) => (m ? 1 : 0))
  );
  // 작성하지 않았다는데 메모가 있으면 작성한 칸으로 본다
  const loose = restoreGame({ ...current, noteDefined: "0".repeat(81) }, LEVELS);
  assert.deepEqual(loose?.noteDefined, broken?.noteDefined);
  // 기록 원소가 4칸 규칙에 어긋나면(작성 0인데 메모가 있음) 그 조작을 버린다
  const bad = restoreGame({ ...current, history: [[[2, 0, 16, 0]], [[2, 0, 0, 0]]] }, LEVELS);
  assert.deepEqual(bad?.history, [[[2, 0, 0, 0]]]);
  assert.deepEqual(restoreGame({ ...current, history: [[[2, 0, 0]]] }, LEVELS)?.history, [], "v4에는 3칸 원소가 없다");

  for (const text of [V4.backups.v2, V3.backups.v1]) {
    const check = readBackup(text, LEVELS);
    assert.ok(check.ok, text.slice(0, 40));
    if (!check.ok) continue;
    const games = Object.entries(check.data).flatMap(([key, value]) =>
      key === "sudoku.library"
        ? /** @type {unknown[]} */ (value)
        : key === "sudoku.current" ||
            (key.startsWith("sudoku.practice.") && value && typeof value === "object" && "puzzle" in value)
          ? [value]
          : []
    );
    assert.ok(games.length >= 5);
    for (const raw of games) assert.ok(restoreGame(raw, LEVELS));
  }
});

test("N22 해법 연습: 비운 칸은 비운 채로, 자동 후보·힌트가 연습 기준보다 넓어지지 않는다", () => {
  // v3에서 한 칸의 메모를 모두 지운 후보 제거 연습
  const cell = V4.cells.emptiedPractice;
  const g = restoreGame(JSON.parse(V4.v3["sudoku.practice.x-wing"]), LEVELS);
  assert.ok(g);
  const scene = practiceScene(g);
  assert.ok(scene);
  assert.deepEqual([g.notes[cell], g.noteDefined[cell]], [0, 1], "일부러 비운 칸으로 옮긴다");
  assert.equal(displayedNotes(g, AUTO)[cell], 0);
  assert.equal(logicalCandidates(g)[cell], 0);
  assert.equal(hintGrid(g).cands[cell], 0);
  const progress = practiceProgress(g, scene);
  assert.equal(progress.complete, false);
  assert.ok(progress.correction?.kind === "notes" && progress.correction.cells.includes(cell));

  // 정리된 시작 후보가 있는 연습(v3 fixture): 가능한 후보·자동 후보·힌트 모두 시작 후보 안
  const pointing = restoreGame(JSON.parse(V3.profiles.normal["sudoku.practice.pointing"]), LEVELS);
  assert.ok(pointing?.practiceCandidates);
  if (!pointing?.practiceCandidates) return;
  const start = pointing.practiceCandidates;
  const legal = legalCandidates(pointing);
  legal.forEach((mask, c) => assert.equal(mask & ~start[c], 0, `칸 ${c}`));
  const empties = pointing.puzzle.flatMap((d, i) => (d ? [] : [i]));
  assert.deepEqual(
    empties.map(c => pointing.noteDefined[c]),
    empties.map(() => 1),
    "시작 후보는 직접 적은 메모"
  );
  const target = empties.find(c => start[c] !== 0);
  assert.ok(target !== undefined && unsetNotes(pointing, [target]));
  assert.equal(displayedNotes(pointing, AUTO)[target], start[target]);
  assert.equal(hintGrid(pointing).cands[target], start[target]);
  const pointingScene = practiceScene(pointing);
  assert.ok(pointingScene);
  assert.deepEqual(
    practiceProgress(pointing, pointingScene),
    { complete: false, correction: null },
    "해제한 칸은 시작 후보로 본다"
  );
  applyHintStep(pointing, pointingScene.step);
  assert.deepEqual(practiceProgress(pointing, pointingScene), { complete: true, correction: null });

  // 다시 하기(DC-04): 연습은 시작 후보 메모와 작성 여부로 돌아간다
  restartGame(pointing);
  assert.deepEqual(pointing.notes, pointingScene.cands);
  assert.deepEqual(
    pointing.noteDefined,
    pointing.puzzle.map(d => (d ? 0 : 1))
  );
  const fresh = createPractice("x-wing", 0);
  assert.ok(fresh);
  toggleNote(fresh, fresh.puzzle.indexOf(0), noteDigits(fresh.notes[fresh.puzzle.indexOf(0)])[0]);
  restartGame(fresh);
  assert.deepEqual(snapshot(fresh), snapshot(/** @type {Game} */ (createPractice("x-wing", 0))));
});

test("N23 같은 판이면 메인과 Worker의 힌트 입력·결과가 같다(작성 여부·연습 기준 포함)", () => {
  const { g, a } = setup();
  /** @param {Game} game */
  const pick = game =>
    structuredClone({
      puzzle: game.puzzle,
      solution: game.solution,
      board: game.board,
      notes: game.notes,
      noteDefined: game.noteDefined,
      practiceCandidates: game.practiceCandidates,
    });
  clearCells(g, [a], a, AUTO);
  assert.deepEqual(runTask("hint", [pick(g)]), findHint(g));
  unsetNotes(g, [a]);
  assert.deepEqual(runTask("nextStep", [pick(g)]), findNextStep(g));
  const practice = restoreGame(JSON.parse(V3.profiles.normal["sudoku.practice.pointing"]), LEVELS);
  assert.ok(practice?.practiceCandidates);
  if (practice) assert.deepEqual(runTask("nextStep", [pick(practice)]), findNextStep(practice));
});

test("N24 판 revision: 숫자·메모 의도·작성 여부가 바뀔 때만 달라진다(비운 칸과 메모하지 않은 칸을 가린다)", () => {
  const { g, a } = setup();
  const start = noteRevision(g);
  paintCells(g, [a], 1);
  assert.equal(noteRevision(g), start, "색칠은 힌트 근거와 무관하다");
  clearCells(g, [a], a, AUTO);
  const emptied = noteRevision(g);
  assert.notEqual(emptied, start, "비운 칸(작성 + 0)은 메모하지 않은 칸(미작성 + 0)과 다르다");
  unsetNotes(g, [a]);
  assert.equal(noteRevision(g), start);
  place(g, a, g.solution[a]);
  assert.notEqual(noteRevision(g), start);
});

test("N25 판이 모순이라 가능한 후보가 없으면 그대로 보이고, 채우기·힌트가 답을 지어내지 않는다", () => {
  const g = createGame(5, "medium");
  const legal = legalCandidates(g);
  // 후보가 가장 적은 빈칸의 남은 후보를 모두 이웃 빈칸에 넣어 막는다
  const empties = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const a = empties.find(i => {
    const free = PEERS[i].filter(p => !g.puzzle[p]);
    return noteDigits(legal[i]).length <= free.length;
  });
  assert.ok(a !== undefined);
  if (a === undefined) return;
  const free = PEERS[a].filter(p => !g.puzzle[p]);
  noteDigits(legal[a]).forEach((d, k) => place(g, free[k], d));
  assert.equal(legalCandidates(g)[a], 0);
  assert.equal(displayedNotes(g, AUTO)[a], 0);
  assert.equal(fillNotes(g, [a]), false, "채울 후보가 없다");
  const hint = findHint(g);
  assert.equal(hint?.kind, "mistake", "답 보기 대신 틀린 숫자부터");
  assert.equal(g.board[a], 0);
});

// ---- S03 독립 검증: 구현을 따라가지 않는 반례(선택 순서·숨은 의도·무작위 조작 불변식) ----

/** a·b에는 p가 들어갈 수 있고, a·b와 이웃이 아닌 빈칸 d는 이웃 x에 놓인 p로 막힌 판 @param {Game} g @param {number} a @param {number} b @param {number} p */
const blockedCell = (g, a, b, p) => {
  const legal = legalCandidates(g);
  const far = (/** @type {number} */ i) => i !== a && i !== b && !PEERS[a].includes(i) && !PEERS[b].includes(i);
  for (let d = 0; d < 81; d++) {
    if (g.puzzle[d] || !far(d) || !has(legal[d], p)) continue;
    const x = PEERS[d].find(i => !g.puzzle[i] && far(i));
    if (x !== undefined) return { d, x };
  }
  throw new Error("막을 칸을 찾지 못했다");
};

test("S03 다중 선택 메모: 보이는·없는·막힌 칸이 섞여도 선택 순서와 기준 셀에 따라 결과가 달라지지 않는다", () => {
  const { a, b, p } = setup();
  const { d, x } = blockedCell(setup().g, a, b, p);
  const results = new Set();
  for (const head of [a, b, d, -1])
    for (const order of [
      [a, b, d],
      [d, b, a],
      [b, d, a],
    ]) {
      const { g } = setup();
      toggleNote(g, a, p);
      place(g, x, p);
      const history = g.history.length;
      assert.ok(toggleNotes(g, order, p, head));
      assert.equal(g.history.length, history + 1, "되돌리기 한 번");
      results.add(JSON.stringify([g.notes, g.noteDefined]));
      assert.ok(has(g.notes[a], p) && has(g.notes[b], p), "없는 칸(b)에 넣고 보이는 칸(a)은 그대로");
      assert.deepEqual([g.notes[d], g.noteDefined[d]], [0, 0], "막힌 칸은 건드리지 않는다");
    }
  assert.equal(results.size, 1);

  // 넣을 수 있는 칸이 없으면(보이는 칸과 막힌 칸뿐) 보이는 칸에서만 뺀다. 막힌 칸의 숨은 의도는 몰래 지우지 않는다
  const { g } = setup();
  toggleNote(g, d, p);
  toggleNote(g, a, p);
  place(g, x, p);
  assert.equal(displayedNotes(g)[d], 0, "d의 p는 가려졌다");
  assert.ok(toggleNotes(g, [d, a], p, d));
  assert.equal(has(g.notes[a], p), false);
  assert.ok(has(g.notes[d], p), "가려진 의도는 남는다");
  place(g, x, 0);
  assert.ok(has(displayedNotes(g)[d], p), "막은 숫자를 지우면 다시 보인다");
});

test("S03 힌트 적용: 메모하지 않은 제거 대상은 적용 직전 논리 후보에서 그 제거만 빼고, 직접 정한 칸은 가려진 의도를 지키며, 다른 칸은 그대로다", () => {
  const g = eliminationMoment();
  const first = findNextStep(g);
  assert.ok(first?.kind === "next" && first.scene.step.eliminations.length);
  if (first?.kind !== "next") return;
  // 제거 대상 중 한 칸은 미리 직접 정해 두고, 지금 판에서 불가능한(가려진) 숫자 z도 의도에 넣는다
  const [c0] = first.scene.step.eliminations[0];
  assert.ok(resetNotes(g, [c0]));
  const z = /** @type {number} */ ([1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !has(legalCandidates(g)[c0], d)));
  assert.ok(z && toggleNote(g, c0, z, FREE));
  const h = findNextStep(g);
  assert.ok(h?.kind === "next");
  if (h?.kind !== "next") return;
  const logical = logicalCandidates(g);
  const before = { notes: g.notes.slice(), defined: g.noteDefined.slice() };
  /** @type {Map<number, number>} */
  const removed = new Map();
  for (const [c, d] of h.scene.step.eliminations) removed.set(c, (removed.get(c) ?? 0) | bit(d));
  assert.ok(applyHintStep(g, h.scene.step));
  for (const [c, mask] of removed) {
    const start = before.defined[c] ? before.notes[c] : logical[c];
    assert.equal(g.notes[c], start & ~mask, `칸 ${c}`);
    assert.equal(g.noteDefined[c], 1);
  }
  if (removed.has(c0)) assert.ok(has(g.notes[c0], z), "가려졌을 뿐인 후보를 논리 제거로 보지 않는다");
  g.noteDefined.forEach((d, i) => {
    if (!removed.has(i)) assert.deepEqual([g.notes[i], d], [before.notes[i], before.defined[i]], `칸 ${i}`);
  });
});

test("S03 무작위 조작 불변식: 작성 여부·투영·되돌리기·다시 하기·저장 왕복이 조작 종류와 보기 설정에 상관없이 지켜진다", () => {
  const views = [{}, FREE, AUTO, { autoClear: false, autoCandidates: true }];
  /** @param {Game} g @param {number} seed */
  const run = (g, seed) => {
    let r = seed;
    const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0), r / 2 ** 32);
    const pick = (/** @type {number} */ n) => Math.floor(rnd() * n);
    const state = () => JSON.stringify([g.board, g.notes, g.noteDefined, g.colors]);
    const whole = () => JSON.stringify([state(), g.history, g.future, g.checkpoint ?? null]);
    for (let n = 0; n < 160; n++) {
      const view = views[pick(views.length)];
      const cells = Array.from({ length: 1 + pick(3) }, () => pick(81));
      const [head] = cells;
      const digit = 1 + pick(9);
      const kind = pick(12);
      const before = { whole: whole(), state: state(), history: g.history.length };
      const intent = JSON.stringify([g.notes, g.noteDefined]);
      /** @type {boolean | null} */
      let changed = null;
      if (kind === 0) changed = place(g, head, rnd() < 0.7 ? g.solution[head] : digit);
      else if (kind === 1) changed = place(g, head, 0, view);
      else if (kind === 2) changed = toggleNote(g, head, digit, view);
      else if (kind === 3) changed = toggleNotes(g, cells, digit, head, view);
      else if (kind === 4) changed = setNotes(g, cells, digit, rnd() < 0.5, head, view);
      else if (kind === 5) changed = clearCells(g, cells, head, { notesOnly: rnd() < 0.5, ...view });
      else if (kind === 6) changed = fillNotes(g, rnd() < 0.5 ? cells : undefined);
      else if (kind === 7) changed = resetNotes(g, cells);
      else if (kind === 8) changed = unsetNotes(g, cells);
      else if (kind === 9) {
        const h = findNextStep(g);
        if (h?.kind === "next") changed = applyHintStep(g, h.scene.step);
        else if (h?.kind === "mistake") changed = clearCells(g, h.cells);
        else if (h?.kind === "notes") changed = resetNotes(g, h.cells);
      } else if (kind === 10) {
        if (rnd() < 0.5) saveCheckpoint(g);
        else changed = restoreCheckpoint(g);
      } else if (rnd() < 0.6) undo(g);
      else redo(g);
      const label = `${seed}#${n} 조작 ${kind}`;
      for (let i = 0; i < 81; i++) {
        if (!g.noteDefined[i]) assert.equal(g.notes[i], 0, `${label}: 메모하지 않은 칸 ${i}의 메모는 0`);
        if (g.puzzle[i]) assert.deepEqual([g.notes[i], g.noteDefined[i]], [0, 0], `${label}: 주어진 칸 ${i}`);
      }
      const legal = legalCandidates(g);
      logicalCandidates(g).forEach((mask, i) => assert.equal(mask & ~legal[i], 0, `${label}: 논리 후보 ⊆ 가능한 후보`));
      if (kind === 0)
        assert.equal(JSON.stringify([g.notes, g.noteDefined]), intent, `${label}: 숫자는 메모를 쓰지 않는다`);
      if (changed === false) assert.equal(whole(), before.whole, `${label}: 바뀌지 않으면 기록·다시 하기도 그대로`);
      if (changed === true) {
        const after = state();
        assert.notEqual(after, before.state, `${label}: 바뀌었다고 하면 판이 바뀐다`);
        assert.deepEqual([g.history.length, g.future.length], [before.history + 1, 0], label);
        undo(g);
        assert.equal(state(), before.state, `${label}: 되돌리기 한 번`);
        redo(g);
        assert.equal(state(), after, `${label}: 다시 하기 한 번`);
      }
      const back = restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), LEVELS);
      assert.ok(back, label);
      assert.deepEqual(full(back), full(g), `${label}: 저장 왕복`);
    }
  };
  run(createGame(7919, "medium"), 1);
  run(createGame(4242, "hard"), 2);
  const practice = createPractice("x-wing", 0);
  assert.ok(practice);
  if (practice) run(practice, 3);
  const pointing = restoreGame(JSON.parse(V3.profiles.normal["sudoku.practice.pointing"]), LEVELS);
  assert.ok(pointing?.practiceCandidates);
  if (pointing) run(pointing, 4);
});
