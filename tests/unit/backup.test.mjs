// 백업 파일: 담는 키, 파일 이름, 읽기·검사
import { test } from "node:test";
import assert from "node:assert/strict";
import { backupFileName, backupProblem, isBackupKey, makeBackup, readBackup } from "../../js/core/backup.js";
import { normalizeRecords, recordWin } from "../../js/core/records.js";
import { createGame, serializeGame } from "../../js/core/game.js";

const LEVELS = ["easy", "medium"];
const records = () => {
  let r = normalizeRecords(null, LEVELS);
  r = recordWin(r, "easy", 60_000).records;
  r = recordWin(r, "medium", 90_000).records;
  return r;
};

test("백업에는 이 게임의 설정·기록·진행 중인 판·해법 연습만 담는다", () => {
  for (const key of [
    "sudoku.settings",
    "sudoku.records",
    "sudoku.current",
    "sudoku.library",
    "sudoku.course",
    "sudoku.attempts",
    "sudoku.history",
    "sudoku.favorites",
    "sudoku.unreadable",
    "sudoku.practice.x-wing",
  ])
    assert.ok(isBackupKey(key), key);
  // 저장 세션의 내부 키(revision·저널)와 한 번만 남긴 v3 원본은 백업에 담지 않는다
  for (const key of [
    "sudoku.hint-preview.checked",
    "tetris.records",
    "sudoku.practice.",
    "sudoku.records.old",
    "sudoku.history.old",
    "sudoku.favorites.",
    "sudoku.rev",
    "sudoku.journal",
    "sudoku.legacy.v3",
  ])
    assert.ok(!isBackupKey(key), key);
  const backup = makeBackup(
    {
      "sudoku.records": records(),
      "sudoku.settings": { scheme: "dark" },
      "sudoku.current": null,
      "sudoku.hint-preview.checked": ["aic"],
      "tetris.records": { best: 1 },
    },
    "2026-12-03T08:00:00.000Z"
  );
  assert.equal(backup.app, "sudoku");
  assert.equal(backup.version, 2, "판 저장본 v4를 담는 백업 — 예전 앱은 더 새로운 버전으로 거절한다");
  assert.deepEqual(Object.keys(backup.data), ["sudoku.records", "sudoku.settings"]);
  assert.equal(backupFileName(backup.savedAt), "sudoku-backup-2026-12-03.json");
});

test("내보낸 파일을 그대로 다시 읽으면 같은 값이고, 무엇이 들었는지 센다", () => {
  const stored = {
    "sudoku.records": records(),
    "sudoku.library": [serializeGame(createGame(7, "easy"))],
    "sudoku.practice.x-wing": { next: 3 },
    "sudoku.practice.aic": { next: 1 },
  };
  const check = readBackup(JSON.stringify(makeBackup(stored, "2026-12-03T08:00:00.000Z")), LEVELS);
  assert.equal(check.ok, true);
  if (!check.ok) return;
  assert.deepEqual(check.data, JSON.parse(JSON.stringify(stored)));
  assert.equal(check.savedAt, "2026-12-03T08:00:00.000Z");
  assert.equal(check.wins, 2);
  assert.equal(check.practice, 2);
  assert.equal(check.unreadable, 0);
});

test("가져올 수 없는 파일은 이유를 알려 준다", () => {
  const reason = (/** @type {string} */ text) => {
    const check = readBackup(text, LEVELS);
    return check.ok ? "ok" : check.reason;
  };
  assert.equal(reason("{not json"), "json");
  assert.equal(reason(JSON.stringify({ app: "tetri-sharp", version: 1, data: {} })), "app");
  assert.equal(reason(JSON.stringify([1, 2])), "app");
  assert.equal(reason(JSON.stringify({ app: "sudoku", version: 3, data: { "sudoku.records": {} } })), "version");
  assert.equal(reason(JSON.stringify({ app: "sudoku", version: 1, data: { "other.key": 1 } })), "empty");
  // 모르는 키는 버리고 아는 키만 가져온다
  const check = readBackup(
    JSON.stringify({ app: "sudoku", version: 1, data: { "sudoku.settings": { scheme: "light" }, "evil.key": 1 } }),
    LEVELS
  );
  assert.ok(check.ok && Object.keys(check.data).join() === "sudoku.settings");
  // 진행 중인 판·해법 연습 판을 하나라도 열 수 없으면(손상·더 새로운 저장본) 아무것도 가져오지 않는다
  const game = serializeGame(createGame(7, "easy"));
  const withGames = (/** @type {Record<string, unknown>} */ data) =>
    reason(JSON.stringify({ app: "sudoku", version: 2, data: { "sudoku.settings": {}, ...data } }));
  assert.equal(withGames({ "sudoku.current": game, "sudoku.library": [game] }), "ok");
  assert.equal(withGames({ "sudoku.current": { ...game, v: 5 } }), "game");
  // S04(S03-F1 ⓐ): 보관함의 읽지 못한 원소는 이 브라우저에서도 그대로 남기는 값이라, 백업에서도 그대로 옮긴다(세어 알린다).
  // 예전에는 거절했다 → 그런 보관함이 있는 브라우저에서 내보낸 백업은 어디에도 가져올 수 없었다
  assert.equal(withGames({ "sudoku.library": [game, { v: 3, seed: 7 }] }), "ok");
  const kept = readBackup(
    JSON.stringify({ app: "sudoku", version: 2, data: { "sudoku.library": [game, { v: 5, seed: 7 }, { v: 3 }] } }),
    LEVELS
  );
  assert.ok(kept.ok && kept.unreadable === 2);
  assert.equal(withGames({ "sudoku.library": game }), "game", "보관함은 판 목록");
  assert.equal(withGames({ "sudoku.practice.x-wing": { ...game, board: "1".repeat(81) } }), "game");
  assert.equal(withGames({ "sudoku.practice.x-wing": { next: 2, practiced: true } }), "ok", "끝낸 표시는 판이 아니다");
  for (const r of /** @type {const} */ (["json", "app", "version", "empty", "game"]))
    assert.ok(backupProblem(r).length > 5);
});
