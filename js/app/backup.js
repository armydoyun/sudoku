// 백업 파일 내보내기·가져오기(이 브라우저의 저장소 ↔ JSON 파일). 파일 모양과 검사는 js/core/backup.js.
import { backupFileName, isBackupKey, makeBackup } from "../core/backup.js";
import { KEYS, parseStored } from "./storage.js";
import { mergeUnreadable, UNREADABLE_KEEP } from "./store.js";

/** @typedef {{ downloaded: boolean, complete: boolean }} BackupDownload */

/** 저장소에서 백업에 담을 키들 */
const storedKeys = () => {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").filter(isBackupKey);
  } catch {
    return [];
  }
};

/** @param {unknown} value */
const list = value => (Array.isArray(value) ? value : []);

/**
 * 마지막으로 확인한 head에서 읽는 경우나 미확정 완료를 재생할 수 없는 경우 complete가 false다.
 * @param {import("./idb-store.js").SessionStore} store
 * @param {(data: Record<string, unknown>) => void} overlay
 */
export const snapshotBackup = async (store, overlay) => {
  const finish = (/** @type {Record<string, unknown>} */ data) => {
    overlay(data);
    return makeBackup(data, new Date().toISOString());
  };
  if (store.kind === "idb") {
    let complete = true;
    let head;
    try {
      head = await store.refresh();
    } catch {
      complete = false;
      head = store.display;
    }
    /** @type {Record<string, unknown>} */
    const data = {};
    /** @type {{ key: string, text: string, reason: string }[]} */
    const unreadable = [];
    for (const key of head.keys.filter(isBackupKey)) {
      const { state, text, value } = parseStored(head.raw[key]);
      if (state === "corrupt" || (key === KEYS.unreadable && !Array.isArray(value))) {
        unreadable.push({ key, text, reason: "json" });
      } else data[key] = value;
    }
    const retained = mergeUnreadable([...list(data[KEYS.unreadable]), ...unreadable]);
    if (retained.length) data[KEYS.unreadable] = retained;
    return { backup: finish(data), complete: complete && !store.held };
  }
  const snapshot = () => finish(Object.fromEntries(storedKeys().map(key => [key, store.read(key).value])));
  const { value } = await store.transaction(() => ({ writes: {}, value: snapshot() }));
  return { backup: value ?? snapshot(), complete: value !== null };
};

export const RECOVERY_FORMAT = "sudoku-recovery";

/**
 * 복구용 내보내기 입력(SAVE-01B2B2). v1/v2 백업이 아니다(BACKUP_APP·version이 없어 readBackup이 거절한다).
 * 서로 다른 증거를 합치지 않고 나란히 둔다: `idb`(마지막으로 확인한 IDB head 사본), `migrationSource`(전환 시점의 원문),
 * `memory`(이 탭에만 있던 저장되지 않은 값). 실제 파일 형식·UI·자동 채택은 별도 승인 대상이다.
 * 탭이 닫히기 전에 내려받지 않았다면 메모리 값은 되찾을 수 없다.
 * @param {import("./idb-store.js").SessionStore} store IDB store(그 연결의 확인된 head)
 * @param {{ settings: unknown, current: unknown, quiz: unknown, practice: Record<string, unknown>, finishes: unknown[] }} memory 세션의 memoryRecovery()
 * @param {{ migrationSource?: Record<string, string> | null, intents?: unknown }} [extra]
 */
export const snapshotRecovery = async (store, memory, extra = {}) => {
  if (store.kind !== "idb") throw new Error("recovery export needs an IDB store");
  let refreshed = true;
  let head = store.display;
  try {
    head = await store.refresh();
  } catch {
    refreshed = false;
  }
  return {
    format: RECOVERY_FORMAT,
    version: 1,
    savedAt: new Date().toISOString(),
    held: store.held,
    idb: { epoch: head.epoch, revision: head.rev, refreshed, keys: [...head.keys], raw: { ...head.raw } },
    migrationSource: extra.migrationSource ?? null,
    intents: extra.intents ?? null,
    memory,
    limits: ["memory-lost-on-exit", "not-a-backup", "histories-not-merged"],
  };
};

/**
 * @param {import("./idb-store.js").SessionStore} store
 * @param {(data: Record<string, unknown>) => void} overlay
 * @returns {Promise<BackupDownload>}
 */
export const downloadBackup = async (store, overlay) => {
  try {
    const { backup, complete } = await snapshotBackup(store, overlay);
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName(backup.savedAt);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { downloaded: true, complete };
  } catch {
    return { downloaded: false, complete: false };
  }
};

/**
 * 백업으로 바꾼다: 지금 저장된 설정·기록·진행을 지우고 백업의 것을 넣는다(다른 게임·다른 키는 건드리지 않는다).
 * 한 번의 전환(저널)으로 쓰므로 도중에 거절되거나 창이 닫혀도 반만 바뀐 채로 남지 않는다.
 * 따로 남겨 둔 읽지 못한 원문(sudoku.unreadable)은 백업의 것과 합친다
 * @param {import("./idb-store.js").SessionStore} store
 * @param {Record<string, unknown>} data
 * @param {() => void} [onRestored] 제품 호출자가 새 세션을 열 때 쓰는 동기 경계
 * @returns {Promise<boolean>} 모두 저장했는가
 */
export const restoreBackup = async (store, data, onRestored) => {
  const { result } = await store.transaction(
    read => {
      /** @type {Record<string, unknown>} */
      const writes = {};
      const keys = store.kind === "idb" ? store.keys().filter(isBackupKey) : storedKeys();
      for (const key of keys) {
        if (store.kind === "idb" && key === KEYS.unreadable) continue;
        const prior = read(key);
        if (prior.state === "denied") throw new Error("storage denied");
        if (prior.state === "corrupt" && prior.text !== null && !store.quarantine(key, prior.text, "json"))
          throw new Error("unsafe");
        if (!Object.hasOwn(data, key)) writes[key] = null;
      }
      for (const [key, value] of Object.entries(data)) {
        if (isBackupKey(key) && (store.kind !== "idb" || key !== KEYS.unreadable)) writes[key] = value;
      }
      if (store.kind === "idb") return { writes, mergeUnreadable: list(data[KEYS.unreadable]), value: true };
      const merged = [...list(read(KEYS.unreadable).value), ...list(data[KEYS.unreadable])];
      const unique = [...new Map(merged.map(e => [JSON.stringify(e), e])).values()];
      writes[KEYS.unreadable] = unique.length ? unique.slice(-UNREADABLE_KEEP) : null;
      return { writes, value: true };
    },
    value => {
      if (!value) return false;
      if (!onRestored) return true;
      onRestored();
      return "reload-required";
    }
  );
  if (result === "ok" && store.kind !== "idb") onRestored?.();
  return result === "ok";
};

/**
 * 판 저장본 v4로 처음 다시 쓰기 전에, 예전(v3) 판 저장본(진행 중·보관함·해법 연습)을 한 번만 따로 남긴다.
 * 바뀐 메모 규칙으로 옮기다 문제가 생겨도 원래 값을 되찾을 수 있게 — 이미 남겼으면 다시 쓰지 않는다(백업에 담지 않는 키)
 * @param {import("./idb-store.js").SessionStore} store
 */
export const preserveLegacySaves = store =>
  store.transaction(read => {
    if (read(KEYS.legacy).state !== "missing") return null;
    /** @type {Record<string, unknown>} */
    const data = {};
    const keys = store.kind === "idb" ? store.keys() : storedKeys();
    for (const key of keys) {
      if (key !== KEYS.current && key !== KEYS.library && !key.startsWith(`${KEYS.practice}.`)) continue;
      const value = read(key).value;
      const games = Array.isArray(value) ? value : [value];
      if (games.some(g => g && typeof g === "object" && /** @type {{ v?: unknown }} */ (g).v === 3)) data[key] = value;
    }
    if (!Object.keys(data).length) return null;
    return { writes: { [KEYS.legacy]: { savedAt: new Date().toISOString(), data } }, value: null };
  });
