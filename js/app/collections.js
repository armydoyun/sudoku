// 즐겨찾기·완료 이력의 저장 전환: 보관함·현재 칸·기록·진행 중인 판과 독립이다(원본 퍼즐을 즐겨찾기에 넣거나 빼고, 이력 한 줄을 지운다).
// 읽기는 저장소의 지금 값(다른 탭의 변경 포함)이고, 쓰기는 전환 안에서 지금 값을 다시 읽어 바꾼다. 화면(DOM)을 모른다
import {
  addFavorite,
  favoritesValue,
  historyValue,
  normalizeFavorites,
  normalizeHistory,
  removeFavorite,
  removeHistory,
} from "../core/ledger.js";
import { KEYS } from "./storage.js";

/** @typedef {import("../core/ledger.js").Original} Original */

/**
 * 한 저장 세션(store) 위의 즐겨찾기·완료 이력
 * @param {{ store: import("./idb-store.js").SessionStore, readIn: ReturnType<typeof import("./persistence.js").createPersistence>["readIn"], now?: () => number }} deps
 *   readIn: 전환 안 읽기(js/app/persistence.js) · now: 즐겨찾기에 넣은 시각(기본 Date.now)
 */
export const createCollections = ({ store, readIn, now = Date.now }) => {
  /** 저장소의 즐겨찾기(읽을 때마다 저장소의 지금 값) */
  const favorites = () => normalizeFavorites(store.read(KEYS.favorites).value);
  /** 저장소의 완료 이력(읽을 때마다 저장소의 지금 값) */
  const history = () => normalizeHistory(store.read(KEYS.history).value);

  /**
   * 원본 퍼즐을 즐겨찾기에 넣거나 뺀다(보관함 고정·집계·이력과 독립)
   * @param {Original} original @param {boolean} on
   * @returns {Promise<"ok" | "full" | "failed">}
   */
  const setFavorite = async (original, on) => {
    const { result, value } = await store.transaction(read => {
      const current = normalizeFavorites(readIn(read, KEYS.favorites).value);
      const next = on ? addFavorite(current, original, now()) : removeFavorite(current, original.puzzle);
      return next ? { writes: { [KEYS.favorites]: favoritesValue(next) }, value: "ok" } : { writes: {}, value: "full" };
    });
    return result === "ok" ? /** @type {"ok" | "full"} */ (value ?? "ok") : "failed";
  };

  /** 완료 이력에서 시도 하나를 지운다(기록·집계는 그대로) @param {string} attemptId @returns {Promise<boolean>} */
  const removeFromHistory = async attemptId => {
    const { result } = await store.transaction(read => ({
      writes: {
        [KEYS.history]: historyValue(removeHistory(normalizeHistory(readIn(read, KEYS.history).value), attemptId)),
      },
      value: null,
    }));
    return result === "ok";
  };

  return { favorites, history, setFavorite, removeFromHistory };
};
