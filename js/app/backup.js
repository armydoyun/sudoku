// 백업 파일 내보내기·가져오기(이 브라우저의 저장소 ↔ JSON 파일). 파일 모양과 검사는 js/core/backup.js.
import { backupFileName, isBackupKey, makeBackup } from "../core/backup.js";
import { KEYS, load, save } from "./storage.js";

/** 저장소에서 백업에 담을 키들 */
const storedKeys = () => {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").filter(isBackupKey);
  } catch {
    return [];
  }
};

/** 지금 저장된 것으로 백업 파일을 만들어 내려받는다 @returns {boolean} 내려받기를 시작했는가 */
export const downloadBackup = () => {
  const backup = makeBackup(Object.fromEntries(storedKeys().map(key => [key, load(key)])), new Date().toISOString());
  try {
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
 * 백업으로 바꾼다: 지금 저장된 설정·기록·진행을 지우고 백업의 것을 넣는다(다른 게임·다른 키는 건드리지 않는다)
 * @param {Record<string, unknown>} data
 * @returns {boolean} 모두 저장했는가
 */
export const restoreBackup = data => {
  const previous = new Map(storedKeys().map(key => [key, load(key)]));
  const changes = [...Object.entries(data).filter(([key]) => isBackupKey(key))];
  for (const key of previous.keys()) if (!Object.hasOwn(data, key)) changes.push([key, null]);
  const written = [];
  for (const [key, value] of changes) {
    if (save(key, value)) written.push(key);
    else {
      for (const changed of written.reverse()) save(changed, previous.get(changed) ?? null);
      return false;
    }
  }
  return true;
};

/**
 * 판 저장본 v4로 처음 다시 쓰기 전에, 예전(v3) 판 저장본(진행 중·보관함·해법 연습)을 한 번만 따로 남긴다.
 * 바뀐 메모 규칙으로 옮기다 문제가 생겨도 원래 값을 되찾을 수 있게 — 이미 남겼으면 다시 쓰지 않는다(백업에 담지 않는 키)
 * @returns {boolean} 새로 남겼는가
 */
export const preserveLegacySaves = () => {
  if (load(KEYS.legacy) !== null) return false;
  /** @type {Record<string, unknown>} */
  const data = {};
  for (const key of storedKeys()) {
    if (key !== KEYS.current && key !== KEYS.library && !key.startsWith(`${KEYS.practice}.`)) continue;
    const value = load(key);
    const games = Array.isArray(value) ? value : [value];
    if (games.some(g => g && typeof g === "object" && /** @type {{ v?: unknown }} */ (g).v === 3)) data[key] = value;
  }
  return Object.keys(data).length > 0 && save(KEYS.legacy, { savedAt: new Date().toISOString(), data });
};
