// 백업 파일: 담는 키, 파일 이름, 읽기·검사
import { test } from "node:test";
import assert from "node:assert/strict";
import { backupFileName, backupProblem, isBackupKey, makeBackup, readBackup } from "../../js/core/backup.js";
import { normalizeRecords, recordWin } from "../../js/core/records.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { restoreBackup, snapshotBackup } from "../../js/app/backup.js";
import { KEYS } from "../../js/app/storage.js";
import { UNREADABLE_KEEP, createStore } from "../../js/app/store.js";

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

/** 저장소의 글자들을 이 페이지의 localStorage처럼 연다 @param {Record<string, string>} raw */
const openStore = raw => {
  const data = new Map(Object.entries(raw));
  const area = {
    get length() {
      return data.size;
    },
    key: (/** @type {number} */ i) => [...data.keys()][i] ?? null,
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void data.set(key, value),
    removeItem: (/** @type {string} */ key) => void data.delete(key),
  };
  /** @type {any} */ (globalThis).localStorage = area;
  return { data, store: createStore({ area, tab: "A" }) };
};
const originals = (/** @type {string} */ name, count = UNREADABLE_KEEP) =>
  Array.from({ length: count }, (_, i) => ({ key: KEYS.current, reason: "json", text: `{${name}-${i}` }));

test("손상된 즐겨찾기·이력은 백업에서 말없이 빠지지 않고 원문이 담기며, 내보내기는 저장소를 바꾸지 않는다", async t => {
  t.after(() => delete (/** @type {any} */ (globalThis).localStorage));
  const kept = originals("kept");
  const { data, store } = openStore({
    [KEYS.favorites]: "{즐겨찾기",
    [KEYS.history]: "{이력",
    [KEYS.unreadable]: JSON.stringify(kept),
  });
  const before = [...data];
  const { backup, complete } = await snapshotBackup(store, () => {});
  assert.equal(complete, true);
  const rows = [
    { key: KEYS.favorites, reason: "json", text: "{즐겨찾기" },
    { key: KEYS.history, reason: "json", text: "{이력" },
  ];
  assert.deepEqual(backup.data[KEYS.unreadable], [...rows, ...kept], "앞서 남겨 둔 20개도 파일에 모두 있다");
  assert.deepEqual([...data], before, "이 기기에 남겨 둔 원문이 밀려나지 않는다");
  assert.ok(readBackup(JSON.stringify(backup), LEVELS).ok);

  // 이미 따로 남긴 원문은 두 번 담지 않는다
  const again = openStore({ [KEYS.favorites]: "{즐겨찾기", [KEYS.unreadable]: JSON.stringify([rows[0]]) });
  assert.deepEqual((await snapshotBackup(again.store, () => {})).backup.data[KEYS.unreadable], [rows[0]]);

  // 목록 자체가 손상됐거나 목록이 아니어도 그 원문을 잃지 않는다
  for (const text of ["{목록", '{"v":9}']) {
    const broken = openStore({ [KEYS.unreadable]: text });
    const saved = (await snapshotBackup(broken.store, () => {})).backup.data[KEYS.unreadable];
    assert.deepEqual(saved, [{ key: KEYS.unreadable, reason: "json", text }]);
  }
});

test("원문이 더 담긴 백업을 가져와도 이 기기에만 있는 원문은 밀려나지 않는다", async t => {
  t.after(() => delete (/** @type {any} */ (globalThis).localStorage));
  const source = openStore({ [KEYS.favorites]: "{즐겨찾기", [KEYS.settings]: "{}" });
  const { backup } = await snapshotBackup(source.store, () => {});

  const own = originals("own");
  const full = openStore({ [KEYS.unreadable]: JSON.stringify(own) });
  assert.equal(await restoreBackup(full.store, backup.data), true);
  assert.deepEqual(JSON.parse(full.data.get(KEYS.unreadable) ?? "null"), own);

  const roomy = openStore({ [KEYS.unreadable]: JSON.stringify(own.slice(0, 3)) });
  assert.equal(await restoreBackup(roomy.store, backup.data), true);
  assert.deepEqual(
    JSON.parse(roomy.data.get(KEYS.unreadable) ?? "null").map((/** @type {{ text: string }} */ e) => e.text),
    ["{즐겨찾기", ...own.slice(0, 3).map(e => e.text)],
    "자리가 있으면 함께 남긴다"
  );
});

test("가져오기가 통째로 거절할 연습·단계 칸과 목록이 아닌 보관함은, 파일의 읽지 못한 원문으로 옮겨 나머지를 가져올 수 있게 한다", async t => {
  t.after(() => delete (/** @type {any} */ (globalThis).localStorage));
  const game = serializeGame(createGame(7, "easy"));
  // 더 새로운 버전의 판(읽지 못함)과 읽을 수 있는 값이 섞인 저장소. 원문은 글자 그대로 남아야 한다
  const newer = `{ "v": 5, "puzzle": "${"1".repeat(81)}", "practiced": true }`;
  const lesson = '{"v":5}';
  const library = '{"v":9,"games":[]}';
  const raw = {
    [KEYS.current]: JSON.stringify(game),
    [KEYS.records]: JSON.stringify(records()),
    [KEYS.library]: library,
    "sudoku.practice.x-wing": newer,
    "sudoku.practice.pointing": JSON.stringify({ ...game, practice: "pointing" }),
    "sudoku.practice.xy-wing": JSON.stringify({ next: 2, practiced: true }),
    "sudoku.tutorial.full-house": lesson,
  };
  const { store, data } = openStore(raw);
  const before = [...data];
  const { backup } = await snapshotBackup(store, () => {});
  assert.deepEqual([...data], before, "저장소에는 쓰지 않는다");
  const check = readBackup(JSON.stringify(backup), LEVELS);
  assert.ok(check.ok, "하나 때문에 백업 전체가 거절되지 않는다");
  assert.equal(check.wins, 2);
  assert.deepEqual(check.data[KEYS.current], game);
  assert.deepEqual(check.data["sudoku.practice.pointing"], JSON.parse(raw["sudoku.practice.pointing"]));
  assert.deepEqual(check.data["sudoku.practice.xy-wing"], { next: 2, practiced: true });
  assert.deepEqual(check.data["sudoku.practice.x-wing"], { next: 0, practiced: true }, "끝낸 표시는 남는다");
  assert.equal(Object.hasOwn(check.data, KEYS.library), false);
  assert.equal(Object.hasOwn(check.data, "sudoku.tutorial.full-house"), false);

  // 다른 기기로 가져오면 읽을 수 있는 값은 그대로, 읽지 못한 것은 원문으로 남는다
  const target = openStore({});
  assert.equal(await restoreBackup(target.store, check.data), true);
  assert.equal(target.data.get(KEYS.current), raw[KEYS.current]);
  assert.deepEqual(
    JSON.parse(target.data.get(KEYS.unreadable) ?? "[]").sort((/** @type {any} */ a, /** @type {any} */ b) =>
      a.key < b.key ? -1 : 1
    ),
    [
      { key: KEYS.library, reason: "library", text: library },
      { key: "sudoku.practice.x-wing", reason: "practice", text: newer },
      { key: "sudoku.tutorial.full-house", reason: "practice", text: lesson },
    ]
  );

  // 이미 따로 남긴 같은 원문은 두 번 담지 않는다
  const row = { key: "sudoku.tutorial.full-house", reason: "practice", text: lesson };
  const again = openStore({ "sudoku.tutorial.full-house": lesson, [KEYS.unreadable]: JSON.stringify([row]) });
  assert.deepEqual((await snapshotBackup(again.store, () => {})).backup.data, { [KEYS.unreadable]: [row] });
});
