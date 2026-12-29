// 백업 파일 내보내기·가져오기(이 브라우저의 저장소 ↔ JSON 파일). 파일 모양과 검사는 js/core/backup.js.
import { backupFileName, isBackupKey, isGameReadable, makeBackup } from "../core/backup.js";
import { LEVELS } from "../core/difficulty.js";
import { requestJsonDownload } from "./json-download.js";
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
 * 옛 저장소(localStorage)의 백업 데이터. 즐겨찾기·이력은 시작할 때 읽지 않아(고칠 때만 원문을 따로 남긴다) 손상돼도 sudoku.unreadable에
 * 없다 — 그 원문을 이 파일의 읽지 못한 원문 목록에만 더한다. 저장소에는 쓰지 않으므로 이 기기에 남겨 둔 원문은 밀려나지 않는다.
 * 파일의 목록은 20개로 자르지 않고, 더한 것을 앞에 둔다(가져올 때 한도를 넘으면 앞에서부터 빠진다).
 * 가져오기가 파일 전체를 거절할 값(읽지 못한 연습·단계 판, 목록이 아닌 보관함)도 원문으로 옮긴다 — 그대로 담으면 이 파일은 어디에도 가져올 수
 * 없다. 읽지 못한 현재 칸은 세션이 보관함 원소로 옮긴다(overlayBackup)
 * @param {import("./idb-store.js").SessionStore} store
 */
const legacyData = store => {
  /** @type {Record<string, unknown>} */
  const data = Object.fromEntries(storedKeys().map(key => [key, store.read(key).value]));
  const kept = data[KEYS.unreadable];
  /** @type {{ key: string, reason: string, text: string | null }[]} */
  const broken = [KEYS.favorites, KEYS.history, KEYS.unreadable].flatMap(key => {
    const { state, text } = store.read(key);
    const lost = state === "corrupt" || (key === KEYS.unreadable && state === "ok" && !Array.isArray(kept));
    return lost && !list(kept).some(e => e?.key === key && e.text === text) ? [{ key, reason: "json", text }] : [];
  });
  for (const [key, value] of Object.entries(data)) {
    if (key === KEYS.current || value === null || isGameReadable(key, value, LEVELS)) continue;
    const { text } = store.read(key);
    if (!list(kept).some(e => e?.key === key && e.text === text))
      broken.push({ key, reason: key === KEYS.library ? "library" : "practice", text });
    // 해법 연습은 "한 번 이상 끝냈다" 표시를 남긴다(칸을 새 판으로 바꿀 때와 같다)
    const practiced = key.startsWith(`${KEYS.practice}.`) && /** @type {any} */ (value).practiced === true;
    if (practiced) data[key] = { next: 0, practiced: true };
    else delete data[key];
  }
  if (broken.length) data[KEYS.unreadable] = [...broken, ...list(kept)];
  return data;
};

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
  const snapshot = () => finish(legacyData(store));
  const { value } = await store.transaction(() => ({ writes: {}, value: snapshot() }));
  return { backup: value ?? snapshot(), complete: value !== null };
};

/**
 * @param {import("./idb-store.js").SessionStore} store
 * @param {(data: Record<string, unknown>) => void} overlay
 * @returns {Promise<BackupDownload>}
 */
export const downloadBackup = async (store, overlay) => {
  try {
    const { backup, complete } = await snapshotBackup(store, overlay);
    const downloaded = requestJsonDownload(JSON.stringify(backup), backupFileName(backup.savedAt));
    return { downloaded, complete };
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
      // 한도를 넘으면 앞에서부터 빠진다: 백업의 원문은 파일에 남으므로, 다른 사본이 없는 이 기기의 원문을 뒤에 두어 지킨다
      const merged = [...list(data[KEYS.unreadable]), ...list(read(KEYS.unreadable).value)];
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
