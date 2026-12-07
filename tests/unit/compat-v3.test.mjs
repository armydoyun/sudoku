// 예전 저장본 호환: 저장 게임 v3·백업 v1을 그대로 얼린 fixture(tests/fixtures/storage-v3.json)를 읽는다.
// 저장 형식이 바뀌어도(v4 마이그레이션 등) 같은 판·메모·색·이력·체크포인트가 이어져야 한다.
// 기대값은 저장 모양이 아니라 복원한 판의 동작(되돌리기·다시 하기·체크포인트)으로 확인한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readBackup } from "../../js/core/backup.js";
import { normalizeRecords, totalWins } from "../../js/core/records.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { practiceScene } from "../../js/core/practice.js";
import { redo, restoreCheckpoint, restoreGame, serializeGame, undo } from "../../js/core/game.js";

const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/storage-v3.json", import.meta.url), "utf8"));
const { normal, boundary, corrupt } = FIXTURE.profiles;

/** 저장소 값 하나에 담긴 판들(현재 판·보관함·연습) @param {Record<string, string>} profile */
const storedGames = profile =>
  Object.entries(profile).flatMap(([key, text]) => {
    const value = JSON.parse(text);
    if (key === "sudoku.library") return value.map((/** @type {unknown} */ raw, i) => [`${key}[${i}]`, raw]);
    if (key === "sudoku.current" || (key.startsWith("sudoku.practice.") && "puzzle" in value)) return [[key, value]];
    return [];
  });

const games = [...storedGames(normal), ...storedGames(boundary)];

/** @param {import("../../js/core/game.js").Game} g */
const state = g => ({ board: g.board.join(""), notes: g.notes.join(","), colors: g.colors.join("") });

test("v3 fixture: 저장된 판마다 같은 퍼즐·판·메모·색·집계로 열린다", () => {
  assert.equal(games.length, 8);
  for (const [key, raw] of games) {
    const g = restoreGame(raw, LEVELS);
    assert.ok(g, `${key}: 열린다`);
    assert.equal(g.puzzle.join(""), raw.puzzle, key);
    assert.equal(g.board.join(""), raw.board, key);
    assert.deepEqual(g.notes, raw.notes, `${key}: 0이 아닌 메모와 숫자 밑 메모를 그대로 둔다`);
    assert.equal(g.colors.join(""), raw.colors, key);
    assert.deepEqual(
      [g.seed, g.difficulty, g.elapsed, g.mistakes, g.hints, g.daily, g.custom, g.practice],
      [raw.seed, raw.difficulty, raw.elapsed, raw.mistakes, raw.hints, raw.daily, raw.custom, raw.practice ?? null],
      key
    );
    assert.deepEqual(g.practiceCandidates, raw.practiceCandidates ?? null, key);
    assert.equal(g.rating?.score ?? null, raw.rating?.score ?? null, key);
    assert.equal(g.history.length, raw.history.length, `${key}: 되돌리기 기록을 버리지 않는다`);
    assert.equal(g.future.length, raw.future?.length ?? 0, key);
    assert.deepEqual(state(restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), LEVELS)), state(g), key);
  }
});

test("v3 fixture: 기록을 끝까지 되돌리면 시작 판, 다시 하면 저장된 판으로 돌아온다", () => {
  for (const [key, raw] of games) {
    const g = restoreGame(raw, LEVELS);
    assert.ok(g, key);
    const saved = state(g);
    while (undo(g) >= 0);
    const start = practiceScene(g)?.step.eliminations.length ? practiceScene(g)?.cands : null;
    assert.equal(g.board.join(""), raw.puzzle, `${key}: 숫자`);
    assert.deepEqual(g.notes, start ?? Array(81).fill(0), `${key}: 메모(후보 제거 연습은 시작 후보)`);
    assert.equal(g.colors.join(""), "0".repeat(81), `${key}: 색`);
    while (redo(g) >= 0);
    // 저장 직전에 되돌린 조작(future)이 있으면 그것까지 다시 한 상태다
    if (!raw.future?.length) assert.deepEqual(state(g), saved, `${key}: 다시 하기`);
    else for (let n = 0; n < raw.future.length; n++) undo(g);
    assert.deepEqual(state(g), saved, `${key}: 저장된 판`);
  }
});

test("v3 fixture: 체크포인트는 저장한 숫자·메모·색으로 돌아가고 복원도 한 번에 되돌린다", () => {
  const raw = JSON.parse(normal["sudoku.current"]);
  const g = restoreGame(raw, LEVELS);
  assert.ok(g?.checkpoint);
  const before = state(g);
  assert.ok(restoreCheckpoint(g));
  assert.deepEqual(state(g), {
    board: raw.checkpoint.board.join(""),
    notes: raw.checkpoint.notes.join(","),
    colors: raw.checkpoint.colors.join(""),
  });
  undo(g);
  assert.deepEqual(state(g), before);
});

test("백업 v1 fixture: 읽을 수 있고, 담긴 판이 모두 열린다", () => {
  const check = readBackup(FIXTURE.backups.v1, LEVELS);
  assert.ok(check.ok);
  if (!check.ok) return;
  assert.equal(check.wins, 3, "예전 모양 기록({ 난이도: { best, wins } })도 센다");
  assert.equal(check.practice, 3);
  assert.equal("sudoku.techniqueTier" in check.data, false, "백업 키가 아닌 것은 담지 않는다");
  assert.equal(totalWins(normalizeRecords(check.data["sudoku.records"], LEVELS)), 3);
  const restored = storedGames(
    Object.fromEntries(Object.entries(check.data).map(([key, value]) => [key, JSON.stringify(value)]))
  );
  assert.equal(restored.length, 6);
  for (const [key, raw] of restored) assert.ok(restoreGame(raw, LEVELS), key);
});

test("손상·미래 버전 fixture: 예외 없이 읽기를 거절한다(저장소의 원본은 이 테스트가 바꾸지 않는다)", () => {
  for (const [key, text] of Object.entries(corrupt)) {
    let value = null;
    try {
      value = JSON.parse(text);
    } catch {
      continue;
    }
    const list = key === "sudoku.library" ? value : [value];
    for (const raw of list) assert.doesNotThrow(() => restoreGame(raw, LEVELS), key);
  }
  assert.equal(restoreGame(JSON.parse(corrupt["sudoku.current"]), LEVELS), null, "모르는 버전은 열지 않는다");
});
