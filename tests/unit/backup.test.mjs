// 백업 파일: 담는 키, 파일 이름, 읽기·검사
import { test } from "node:test";
import assert from "node:assert/strict";
import { backupFileName, backupProblem, isBackupKey, makeBackup, readBackup } from "../../js/core/backup.js";
import { normalizeSettings } from "../../js/app/settings.js";
import { normalizeRecords, recordWin } from "../../js/core/records.js";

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
    "sudoku.practice.x-wing",
  ])
    assert.ok(isBackupKey(key), key);
  for (const key of ["sudoku.hint-preview.checked", "tetris.records", "sudoku.practice.", "sudoku.records.old"])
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
  assert.equal(backup.version, 1);
  assert.deepEqual(Object.keys(backup.data), ["sudoku.records", "sudoku.settings"]);
  assert.equal(backupFileName(backup.savedAt), "sudoku-backup-2026-12-03.json");
});

test("내보낸 파일을 그대로 다시 읽으면 같은 값이고, 무엇이 들었는지 센다", () => {
  const stored = {
    "sudoku.records": records(),
    "sudoku.library": [{ v: 3, seed: 7 }],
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
});

test("가져올 수 없는 파일은 이유를 알려 준다", () => {
  const reason = (/** @type {string} */ text) => {
    const check = readBackup(text, LEVELS);
    return check.ok ? "ok" : check.reason;
  };
  assert.equal(reason("{not json"), "json");
  assert.equal(reason(JSON.stringify({ app: "tetri-sharp", version: 1, data: {} })), "app");
  assert.equal(reason(JSON.stringify([1, 2])), "app");
  assert.equal(reason(JSON.stringify({ app: "sudoku", version: 2, data: { "sudoku.records": {} } })), "version");
  assert.equal(reason(JSON.stringify({ app: "sudoku", version: 1, data: { "other.key": 1 } })), "empty");
  // 모르는 키는 버리고 아는 키만 가져온다
  const check = readBackup(
    JSON.stringify({ app: "sudoku", version: 1, data: { "sudoku.settings": { scheme: "light" }, "evil.key": 1 } }),
    LEVELS
  );
  assert.ok(check.ok && Object.keys(check.data).join() === "sudoku.settings");
  for (const r of /** @type {const} */ (["json", "app", "version", "empty"])) assert.ok(backupProblem(r).length > 5);
});

test("백업의 강제 추론 설정은 복원 시에도 정확히 true만 켠다", () => {
  for (const raw of [{}, { simplifyForcingHints: "true" }, { simplifyForcingHints: true }]) {
    const backup = makeBackup({ "sudoku.settings": raw }, "2026-12-03T08:00:00.000Z");
    const check = readBackup(JSON.stringify(backup), LEVELS);
    assert.equal(check.ok, true);
    assert.equal(
      normalizeSettings(check.data["sudoku.settings"]).simplifyForcingHints,
      raw.simplifyForcingHints === true
    );
  }
});
