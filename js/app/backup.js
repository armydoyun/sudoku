// 백업 파일 내보내기·가져오기(이 브라우저의 저장소 ↔ JSON 파일). 파일 모양과 검사는 js/core/backup.js.
import { backupFileName, isBackupKey, makeBackup } from "../core/backup.js";
import { KEYS } from "./storage.js";
import { UNREADABLE_KEEP } from "./store.js";

/** 저장소에서 백업에 담을 키들 */
const storedKeys = () => {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").filter(isBackupKey);
  } catch {
    return [];
  }
};

/**
 * 지금 저장된 것으로 백업 파일을 만들어 내려받는다
 * @param {import("./store.js").Store} store
 * @param {(data: Record<string, unknown>) => void} overlay 저장하지 못한 메모리 상태를 백업에 반영한다
 * @returns {Promise<boolean>} 내려받기를 시작했는가
 */
export const downloadBackup = async (store, overlay) => {
  try {
    const snapshot = () => {
      const data = Object.fromEntries(storedKeys().map(key => [key, store.read(key).value]));
      overlay(data);
      return makeBackup(data, new Date().toISOString());
    };
    // 다른 탭이 가져오기·완료 전환을 끝낸 뒤 읽는다. 저장소가 막혀도 이 탭의 진행은 파일로 받을 수 있다.
    const { value } = await store.transaction(() => ({ writes: {}, value: snapshot() }));
    const backup = value ?? snapshot();
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName(backup.savedAt);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
};

/**
 * 백업으로 바꾼다: 지금 저장된 설정·기록·진행을 지우고 백업의 것을 넣는다(다른 게임·다른 키는 건드리지 않는다).
 * 한 번의 전환(저널)으로 쓰므로 도중에 거절되거나 창이 닫혀도 반만 바뀐 채로 남지 않는다.
 * 따로 남겨 둔 읽지 못한 원문(sudoku.unreadable)은 백업의 것과 합친다
 * @param {import("./store.js").Store} store
 * @param {Record<string, unknown>} data
 * @returns {Promise<boolean>} 모두 저장했는가
 */
export const restoreBackup = async (store, data) => {
  const { result } = await store.transaction(read => {
    /** @type {Record<string, unknown>} */
    const writes = {};
    for (const key of storedKeys()) {
      const prior = read(key);
      if (prior.state === "denied") throw new Error("storage denied");
      if (prior.state === "corrupt" && prior.text !== null && !store.quarantine(key, prior.text, "json"))
        throw new Error("unsafe");
      if (!Object.hasOwn(data, key)) writes[key] = null;
    }
    for (const [key, value] of Object.entries(data)) if (isBackupKey(key)) writes[key] = value;
    const list = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []);
    const merged = [...list(read(KEYS.unreadable).value), ...list(data[KEYS.unreadable])];
    const unique = [...new Map(merged.map(e => [JSON.stringify(e), e])).values()];
    writes[KEYS.unreadable] = unique.length ? unique.slice(-UNREADABLE_KEEP) : null;
    return { writes, value: true };
  });
  return result === "ok";
};

/**
 * 판 저장본 v4로 처음 다시 쓰기 전에, 예전(v3) 판 저장본(진행 중·보관함·해법 연습)을 한 번만 따로 남긴다.
 * 바뀐 메모 규칙으로 옮기다 문제가 생겨도 원래 값을 되찾을 수 있게 — 이미 남겼으면 다시 쓰지 않는다(백업에 담지 않는 키)
 * @param {import("./store.js").Store} store
 */
export const preserveLegacySaves = store =>
  store.transaction(read => {
    if (read(KEYS.legacy).state !== "missing") return null;
    /** @type {Record<string, unknown>} */
    const data = {};
    for (const key of storedKeys()) {
      if (key !== KEYS.current && key !== KEYS.library && !key.startsWith(`${KEYS.practice}.`)) continue;
      const value = read(key).value;
      const games = Array.isArray(value) ? value : [value];
      if (games.some(g => g && typeof g === "object" && /** @type {{ v?: unknown }} */ (g).v === 3)) data[key] = value;
    }
    if (!Object.keys(data).length) return null;
    return { writes: { [KEYS.legacy]: { savedAt: new Date().toISOString(), data } }, value: null };
  });
