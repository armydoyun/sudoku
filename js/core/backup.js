// 백업 파일: 이 브라우저에 저장한 것(설정·기록·진행 중인 판·해법 연습 진행)을 JSON 파일 하나로 내보내고 다시 가져온다.
// 서버 없이 파일로만 옮긴다 — 브라우저 데이터를 지우거나 기기를 바꿀 때 기록을 지키는 길. 순수 JS(파일·저장소는 js/app/backup.js).
//
// 파일 모양: { app: "sudoku", version: 2, savedAt: "2026-12-03T08:00:00.000Z", data: { "sudoku.records": {…}, … } }
// 값은 저장소에 있던 그대로 담고, 가져온 뒤 처음 읽을 때 늘 하던 대로 바로잡는다(normalizeSettings·normalizeRecords·restoreGame).
// 버전 2: 판 저장본 v4(메모 작성 여부 noteDefined). 예전 앱은 버전 2를 "더 새로운 버전"으로 거절하고, 이 앱은 버전 1도 읽는다.
// 가져오기 전에 담긴 판(진행 중·해법 연습)을 모두 복원해 보고, 하나라도 읽을 수 없으면 아무것도 바꾸지 않는다.
// 보관함의 읽지 못한 원소(더 새로운 버전·손상 — 이 앱도 버리지 않고 원문 그대로 둔다)는 그대로 옮기고 개수만 알린다(S04).
import { restoreGame } from "./game.js";
import { normalizeRecords, totalWins } from "./records.js";

export const BACKUP_APP = "sudoku";
export const BACKUP_VERSION = 2;
/** 읽을 수 있는 백업 버전(1: 판 저장본 v3 시절) */
const READABLE_VERSIONS = [1, 2];

/**
 * 백업에 담는 저장 키: 설정·기록·진행 중인 판·단계별 코스·해법 연습(해법마다 하나)·끝낸 시도 ID·완료 이력·즐겨찾기·해법 학습 요약·풀던 퀴즈 라운드·읽지 못해 따로 남긴 원문.
 * 개발용 힌트 견본·저장 세션의 revision·저널 같은 다른 키는 담지 않는다
 */
export const isBackupKey = (/** @type {string} */ key) =>
  /^sudoku\.(settings|records|current|library|course|attempts|history|favorites|skills|quiz|unreadable|practice\.[a-z0-9-]+|tutorial\.[a-z0-9-]+)$/.test(
    key
  );

/** @typedef {{ app: string, version: number, savedAt: string, data: Record<string, unknown> }} Backup */
/** @typedef {"json" | "app" | "version" | "empty" | "game"} BackupReason */
/**
 * @typedef {{ ok: true, data: Record<string, unknown>, savedAt: string, wins: number, practice: number, unreadable: number }
 *   | { ok: false, reason: BackupReason }} BackupCheck
 *   wins: 백업의 완료 판 수 · practice: 진행이 담긴 해법 연습 수(가져오기 전에 무엇을 바꾸는지 보이려고)
 *   unreadable: 보관함에서 읽지 못해 원문 그대로 옮기는 원소 수
 */

/**
 * 저장된 값들로 백업 파일 내용을 만든다
 * @param {Record<string, unknown>} stored 저장 키 → 값(백업 키가 아닌 것과 null은 뺀다)
 * @param {string} savedAt 만든 때(ISO 문자열 — 코어는 시계를 읽지 않는다)
 * @returns {Backup}
 */
export const makeBackup = (stored, savedAt) => ({
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  savedAt,
  data: Object.fromEntries(
    Object.entries(stored)
      .filter(([key, value]) => isBackupKey(key) && value !== null && value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  ),
});

/**
 * 백업 파일 이름: sudoku-backup-2026-12-03.json
 * @param {string} savedAt ISO 문자열
 */
export const backupFileName = savedAt => `sudoku-backup-${savedAt.slice(0, 10)}.json`;

/**
 * 파일 글을 읽어 가져올 수 있는 백업인지 본다
 * @param {string} text
 * @param {ReadonlyArray<string>} difficulties 기록을 셀 난이도 목록
 * @returns {BackupCheck}
 */
export const readBackup = (text, difficulties) => {
  /** @type {any} */
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "json" };
  }
  if (!raw || typeof raw !== "object" || raw.app !== BACKUP_APP) return { ok: false, reason: "app" };
  if (!READABLE_VERSIONS.includes(raw.version)) return { ok: false, reason: "version" };
  const src = raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? raw.data : {};
  const data = Object.fromEntries(
    Object.entries(src).filter(([key, value]) => isBackupKey(key) && value !== null && value !== undefined)
  );
  if (!Object.keys(data).length) return { ok: false, reason: "empty" };
  if (!gamesReadable(data, difficulties)) return { ok: false, reason: "game" };
  return {
    ok: true,
    data,
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
    wins: totalWins(normalizeRecords(data["sudoku.records"] ?? null, difficulties)),
    practice: Object.keys(data).filter(key => key.startsWith("sudoku.practice.")).length,
    unreadable: Array.isArray(data["sudoku.library"])
      ? data["sudoku.library"].filter(raw => restoreGame(raw, difficulties) === null).length
      : 0,
  };
};

/**
 * 백업에 담긴 판을 복원할 수 있는가: 진행 중인 판, 해법 연습의 푸는 중인 판은 모두 열려야 한다
 * (해법 연습의 끝낸 표시 { next, practiced }는 판이 아니다). 보관함은 판 목록이기만 하면 된다 — 읽지 못한 원소는 원문 그대로 옮긴다
 * @param {Record<string, unknown>} data
 * @param {ReadonlyArray<string>} difficulties
 */
const gamesReadable = (data, difficulties) =>
  Object.entries(data).every(([key, value]) => isGameReadable(key, value, difficulties));

/**
 * 가져오기가 받아들이는 값인가. 하나라도 아니면 파일 전체를 거절하므로, 내보낼 때도 같은 기준으로 가려 원문만 따로 담는다(js/app/backup.js)
 * @param {string} key @param {unknown} value
 * @param {ReadonlyArray<string>} difficulties
 */
export const isGameReadable = (key, value, difficulties) => {
  if (key === "sudoku.current") return restoreGame(value, difficulties) !== null;
  if (key === "sudoku.library") return Array.isArray(value);
  if (key.startsWith("sudoku.practice.") && value && typeof value === "object" && "puzzle" in value)
    return restoreGame(value, difficulties) !== null;
  // 따라 하며 배우기 단계 판(S05): 늘 판이다
  if (key.startsWith("sudoku.tutorial.")) return restoreGame(value, difficulties) !== null;
  return true;
};

/** 가져올 수 없는 이유를 사람 말로 */
export const backupProblem = (/** @type {BackupReason} */ reason) =>
  ({
    json: "백업 파일을 읽을 수 없어요. 이 게임에서 내보낸 .json 파일인지 확인해 주세요.",
    app: "이 게임의 백업 파일이 아니에요.",
    version: "이 백업은 더 새로운 버전에서 만든 파일이에요. 게임을 새로 고친 뒤 다시 가져와 주세요.",
    empty: "백업 파일에 가져올 기록이 없어요.",
    game: "백업 파일의 판 가운데 읽을 수 없는 것이 있어 가져오지 않았어요. 지금 저장된 것은 그대로예요.",
  })[reason];
