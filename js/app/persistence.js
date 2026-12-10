// 저장 읽기 정책: 저장된 값을 읽어 해석하고, 읽지 못한 원문은 덮어쓰기 전에 따로 남긴다(js/app/store.js의 quarantine).
// 저장 형식·키·쓰기 시점은 정하지 않는다 — 읽기·정규화·보관함 codec만. 화면(DOM)을 모르며, 알림은 호출자가 콜백으로 연결한다
import { LEVELS } from "../core/difficulty.js";
import { restoreDropped, restoreGame, serializeGame } from "../core/game.js";
import { ensureAttempt, normalizeAttempts } from "./attempt.js";
import { linkHash } from "./links.js";
import { KEYS } from "./storage.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("./storage.js").ReadResult} ReadResult */
/** @typedef {{ games: Map<string, Game>, keep: unknown[] }} ParsedLibrary */

/** @param {Set<string>} done 끝낸 시도 ID @param {Game} g */
export const isFinished = (done, g) => done.has(g.attemptId ?? "");

/** @param {Map<string, Game>} games @param {unknown[]} keep */
export const libraryValue = (games, keep) =>
  games.size || keep.length ? [...keep, ...[...games.values()].map(serializeGame)] : null;

/**
 * 한 저장 세션(store) 위의 읽기 정책. 호출 순서(저널 복구 → 읽기)와 보호 알림 시점은 호출자가 정한다
 * @param {{ store: import("./idb-store.js").SessionStore, onQuarantined: () => void }} deps
 *   onQuarantined: 읽지 못한 원문을 따로 남긴 뒤(전환이 끝난 다음 비동기로) 한 번 불린다. 화면에 알릴지는 호출자가 정한다
 */
export const createPersistence = ({ store, onQuarantined }) => {
  if (store.kind === "idb") store.onQuarantined(onQuarantined);
  let protection = 0;
  /** @param {string} key @param {string} text @param {string} reason */
  const protect = (key, text, reason) => {
    if (store.kind === "idb") {
      const raw = store.read(key);
      const exact = raw.text !== null && JSON.stringify(raw.value) === text ? raw.text : text;
      store.protect(key, exact, reason);
      if (!store.inTransaction) {
        void store.keepAsync(`protect:${++protection}`, async transact => {
          const out = await transact(() => {
            store.quarantine(key, exact, reason);
            return { writes: {}, value: null };
          });
          return out.result;
        });
      }
      return;
    }
    store.protect(key, text, reason, { defer: true });
    void store
      .transaction(() => {
        store.quarantine(key, text, reason);
        return null;
      })
      .then(() => {
        if (store.quarantined) onQuarantined();
      });
  };

  /**
   * 저장된 값을 읽고, 이 탭이 읽은 글자로 적어 둔다(다른 탭의 변경을 알아보는 기준).
   * 손상된 JSON은 기본값으로 덮어쓰기 전에 원문을 sudoku.unreadable에 따로 남긴다
   * @param {string} key
   */
  const loadKept = key => {
    const r = store.read(key);
    store.note(key, r.text);
    if (r.state === "corrupt" && r.text !== null) protect(key, r.text, "json");
    return r.value;
  };

  /**
   * 전환 안에서 저장소의 지금 값을 읽는다. 막혔으면 전환을 멈추고, 손상된 JSON은 따로 남긴 뒤(못 남기면 멈춘다) 없는 것으로 본다
   * @param {(key: string) => ReadResult} read
   * @param {string} key
   */
  const readIn = (read, key) => {
    const r = read(key);
    if (r.state === "denied") throw new Error("storage denied");
    if (r.state === "corrupt" && r.text !== null && !store.quarantine(key, r.text, "json")) throw new Error("unsafe");
    return r;
  };

  /**
   * 저장된 판 하나를 읽는다. 시도 ID가 없던 예전 판에는 저장본으로 정한 ID를 붙이고(js/app/attempt.js),
   * 일부만 읽힌 판(버린 메모·기록 등)은 고쳐 쓰기 전에 원문을 따로 남긴다
   * @param {unknown} raw @param {string} key 원문이 있던 키 @param {boolean} [preserve] false면 원문을 남기지 않는다(백업 재생)
   */
  const restoreStored = (raw, key, preserve = true) => {
    const g = restoreGame(raw, LEVELS);
    if (!g) return null;
    const dropped = restoreDropped(raw, g);
    if (preserve && dropped.length) protect(key, JSON.stringify(raw), `dropped:${dropped.join(",")}`);
    return ensureAttempt(g, raw);
  };

  /** 끝낸 풀이 시도 ID(저장소의 지금 값) */
  const finishedAttempts = () => new Set(normalizeAttempts(store.read(KEYS.attempts).value));

  /**
   * 보관함 값을 읽는다. 읽지 못한 원소(손상됐거나 더 새로운 버전의 판)는 다시 쓸 때도 버리지 않고 그대로 앞에 남긴다(keep).
   * 이미 끝낸 시도의 판은 뺀다
   * @param {unknown} value @param {Set<string>} done @param {boolean} [preserve] false면 원문을 남기지 않는다(백업 재생)
   * @returns {ParsedLibrary}
   */
  const parseLibrary = (value, done, preserve = true) => {
    /** @type {Map<string, Game>} */
    const games = new Map();
    /** @type {unknown[]} */
    const keep = [];
    if (preserve && value !== null && !Array.isArray(value)) protect(KEYS.library, JSON.stringify(value), "library");
    if (Array.isArray(value)) {
      for (const raw of value) {
        const g = restoreStored(raw, KEYS.library, preserve);
        if (!g) keep.push(raw);
        else if (!g.practice && !isFinished(done, g)) games.set(linkHash(g), g);
      }
    }
    return { games, keep };
  };

  return { protect, loadKept, readIn, restoreStored, finishedAttempts, parseLibrary };
};
