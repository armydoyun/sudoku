// 받은 도전 기록(GROWTH-02): 판의 식별자(linkHash) → { t, h }. 새로고침하거나 나중에 이어 풀어도 목표가 남게 이 브라우저에 둔다.
// 게임 기록이 아니라 화면에 보일 목표라서 저장 세션(store.js)의 상태·revision·저널을 거치지 않고 백업에도 담지 않는다(도감의 등급 선호와 같다).
// 저장이 막혔으면 이 화면에서만 유지하고, 저장 실패로 알리지 않는다
import { isChallenge, parseLink, sharedHash } from "./links.js";
import { KEYS, load, save } from "./storage.js";

/** @typedef {import("./links.js").Challenge} Challenge */

/** 남기는 수(오래 전에 받은 것부터 버린다) */
export const CHALLENGE_KEEP = 20;

/** 저장값 → [식별자, 도전] 목록(받은 순서). 모르는 값은 버린다 @param {unknown} raw @returns {[string, Challenge][]} */
const normalize = raw =>
  raw && typeof raw === "object" && !Array.isArray(raw)
    ? Object.entries(raw).flatMap(([key, value]) => {
        const link = parseLink(key);
        return link && sharedHash(link) === key && isChallenge(value)
          ? [/** @type {[string, Challenge]} */ ([key, { t: value.t, h: value.h }])]
          : [];
      })
    : [];

export const createChallenges = () => {
  /** 저장하지 못한 목록(저장되면 null — 그때는 늘 저장소의 지금 값을 읽는다) @type {[string, Challenge][] | null} */
  let unsaved = null;
  const list = () => unsaved ?? normalize(load(KEYS.challenge));
  /** @param {[string, Challenge][]} next */
  const write = next => {
    unsaved = save(KEYS.challenge, next.length ? Object.fromEntries(next) : null) ? null : next;
  };
  const without = (/** @type {string} */ key) => list().filter(([k]) => k !== key);

  return {
    /** @param {string} key @returns {Challenge | null} */
    get: key => list().find(([k]) => k === key)?.[1] ?? null,
    /** 같은 판의 앞선 도전은 새 값으로 바꾼다 @param {string} key @param {Challenge} challenge */
    put: (key, challenge) =>
      write([...without(key), /** @type {[string, Challenge]} */ ([key, challenge])].slice(-CHALLENGE_KEEP)),
    /** 끝낸 판의 도전을 지운다 @param {string} key */
    remove(key) {
      const rest = without(key);
      if (rest.length !== list().length) write(rest);
    },
  };
};
