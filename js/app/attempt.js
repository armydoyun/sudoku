// 풀이 시도 ID(설계 §6-1): 새 판을 만들 때 앱 계층에서 붙인다(코어는 시계·난수를 쓰지 않는다).
// 완료를 기록할 때 이 ID를 sudoku.attempts에 남겨, 같은 시도의 완료가 다시 와도(두 탭·중간에 멈춘 저장) 두 번 세지 않는다.
import { linkHash } from "./links.js";

/** 저장 형식이 받는 ID 모양(js/core/game.js restoreGame과 같다) */
export const ATTEMPT_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** 끝낸 시도 ID를 이만큼만 남긴다 — 끝낸 시도는 판이 지워지므로 오래 기억할 필요가 없다(무한 목록을 만들지 않는다) */
export const ATTEMPTS_KEEP = 50;

/** 새 시도 ID */
export const newAttemptId = () => {
  try {
    return crypto.randomUUID();
  } catch {
    return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
};

/** @param {string} text @param {number} seed 32비트 FNV-1a */
const fnv = (text, seed) => {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
};

/**
 * ID 없이 저장된 예전 판(S04 이전)의 ID: 같은 판이면 늘 같다. 다시 열 때마다 새로 발급하면
 * 완료를 기록한 뒤 판을 지우지 못한 경우 다시 끝냈을 때 두 번 셀 수 있어서, 저장본으로 정한다
 * @param {import("../core/game.js").Game} g
 */
export const legacyAttemptId = g => {
  const text = `${g.practice ?? linkHash(g)}|${g.puzzle.join("")}`;
  return `legacy-${fnv(text, 2166136261)}${fnv(text, 33554467)}`;
};

/**
 * 판에 시도 ID가 없으면 붙인다(새 판은 새 ID, 예전 저장본은 저장본으로 정한 ID)
 * @param {import("../core/game.js").Game} g
 * @param {boolean} [stored] 저장소에서 읽은 판인가
 */
export const ensureAttempt = (g, stored = false) => {
  if (!g.attemptId) g.attemptId = stored ? legacyAttemptId(g) : newAttemptId();
  return g;
};

/**
 * 저장된 끝낸 시도 목록
 * @param {unknown} raw
 * @returns {string[]}
 */
export const normalizeAttempts = raw => {
  const list = raw && typeof raw === "object" && Array.isArray(/** @type {any} */ (raw).done) ? /** @type {any} */ (raw).done : [];
  return list.filter((/** @type {unknown} */ id) => typeof id === "string" && ATTEMPT_ID.test(id)).slice(-ATTEMPTS_KEEP);
};

/** @param {string[]} done @param {string} id @returns {{ done: string[] }} */
export const addAttempt = (done, id) => ({ done: [...done.filter(x => x !== id), id].slice(-ATTEMPTS_KEEP) });
