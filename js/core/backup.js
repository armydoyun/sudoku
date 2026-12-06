// 백업 파일: 이 브라우저에 저장한 것(설정·기록·진행 중인 판·해법 연습 진행)을 JSON 파일 하나로 내보내고 다시 가져온다.
// 서버 없이 파일로만 옮긴다 — 브라우저 데이터를 지우거나 기기를 바꿀 때 기록을 지키는 길. 순수 JS(파일·저장소는 js/app/backup.js).
//
// 파일 모양: { app: "sudoku", version: 1, savedAt: "2026-12-03T08:00:00.000Z", data: { "sudoku.records": {…}, … } }
// 값은 저장소에 있던 그대로 담고, 가져온 뒤 처음 읽을 때 늘 하던 대로 바로잡는다(normalizeSettings·normalizeRecords·restoreGame).
import { normalizeRecords, totalWins } from "./records.js";

export const BACKUP_APP = "sudoku";
export const BACKUP_VERSION = 1;

/** 백업에 담는 저장 키: 설정·기록·진행 중인 판·단계별 코스·해법 연습(해법마다 하나). 개발용 힌트 견본 같은 다른 키는 담지 않는다 */
export const isBackupKey = (/** @type {string} */ key) =>
  /^sudoku\.(settings|records|current|library|course|practice\.[a-z0-9-]+)$/.test(key);

/** @typedef {{ app: string, version: number, savedAt: string, data: Record<string, unknown> }} Backup */
/**
 * @typedef {{ ok: true, data: Record<string, unknown>, savedAt: string, wins: number, practice: number }
 *   | { ok: false, reason: "json" | "app" | "version" | "empty" }} BackupCheck
 *   wins: 백업의 완료 판 수 · practice: 진행이 담긴 해법 연습 수(가져오기 전에 무엇을 바꾸는지 보이려고)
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
  if (raw.version !== BACKUP_VERSION) return { ok: false, reason: "version" };
  const src = raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? raw.data : {};
  const data = Object.fromEntries(
    Object.entries(src).filter(([key, value]) => isBackupKey(key) && value !== null && value !== undefined)
  );
  if (!Object.keys(data).length) return { ok: false, reason: "empty" };
  return {
    ok: true,
    data,
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
    wins: totalWins(normalizeRecords(data["sudoku.records"] ?? null, difficulties)),
    practice: Object.keys(data).filter(key => key.startsWith("sudoku.practice.")).length,
  };
};

/** 가져올 수 없는 이유를 사람 말로 */
export const backupProblem = (/** @type {"json" | "app" | "version" | "empty"} */ reason) =>
  ({
    json: "백업 파일을 읽을 수 없어요. 이 게임에서 내보낸 .json 파일인지 확인해 주세요.",
    app: "이 게임의 백업 파일이 아니에요.",
    version: "이 백업은 더 새로운 버전에서 만든 파일이에요. 게임을 새로 고친 뒤 다시 가져와 주세요.",
    empty: "백업 파일에 가져올 기록이 없어요.",
  })[reason];
