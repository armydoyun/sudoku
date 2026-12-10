// 학습 슬롯 정책: 해법 연습·따라 하며 배우기 판이 저장되는 칸, 그 칸의 값, 판을 연 곳(출처), "한 번 이상 끝냈다" 표시.
// 판이 어느 칸에 저장되는가(slotKey)와 칸에 무엇을 쓰는가(slotValue)의 한 곳이다 — 일반 연습(sudoku.practice.<해법>)과
// 튜토리얼 단계(sudoku.tutorial.<단계>)는 칸이 따로고, 해법 연습이 아닌 판은 현재 칸이다.
// 읽기·쓰기 시점(전환 안의 read·writes, preserve)은 호출자가 정한다. 화면(DOM)을 모른다
import { LEVELS } from "../core/difficulty.js";
import { restoreGame, serializeGame } from "../core/game.js";
import { lessonIndex } from "../core/learning.js";
import { TUTORIAL, lessonExample } from "../core/tutorial.js";
import { KEYS } from "./storage.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/learning.js").LearningOrigin} LearningOrigin */
/** @typedef {import("./storage.js").ReadResult} ReadResult */

export const practiceKey = (/** @type {string} */ id) => `${KEYS.practice}.${id}`;
export const tutorialKey = (/** @type {string} */ id) => `${KEYS.tutorial}.${id}`;

/** 해법 연습 칸의 "끝냈다" 표시(판이 아닌 값): { next, practiced } 또는 예전의 { seed } @param {unknown} v */
export const isPracticeMark = v =>
  Boolean(v) &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(/** @type {object} */ (v)).every(k => k === "next" || k === "practiced" || k === "seed");

/**
 * 한 저장 세션(store) 위의 학습 슬롯 정책
 * @param {{ store: import("./idb-store.js").SessionStore }} deps
 */
export const createPracticeSlots = ({ store }) => {
  /**
   * 해법 연습 판을 연 곳(설계 §7-4 LearningOrigin). 판 객체마다 앱이 기억하고, 저장할 때 칸 값에 함께 적는다.
   * 따라 하며 배우기 단계의 판은 일반 해법 연습 칸이 아니라 그 단계의 칸(sudoku.tutorial.<단계 ID>)에 저장한다.
   * 판 객체가 키다(복제하면 출처도 따로 옮겨야 한다) — 이 맵은 밖으로 내지 않고 originOf·setOrigin으로만 읽고 쓴다
   * @type {WeakMap<Game, LearningOrigin>}
   */
  const origins = new WeakMap();

  /** 판을 연 곳(없으면 undefined) @param {Game} g */
  const originOf = g => origins.get(g);
  /** @param {Game} g @param {LearningOrigin} origin */
  const setOrigin = (g, origin) => {
    origins.set(g, origin);
  };

  /**
   * 그 해법 연습을 한 번 이상 끝냈는가: 끝내면 practiced: true를 적고, 푸는 중인 판을 저장할 때도 그 표시를 이어 적는다.
   * (예전 저장: 판 번호가 차례였을 때는 끝내면 next가, 다음 예제를 푸는 중이면 seed가 1 이상이었다)
   * @param {string} id @param {(key: string) => ReadResult} read
   */
  const readPracticed = (id, read) => {
    const raw = read(practiceKey(id)).value;
    if (!raw || typeof raw !== "object") return false;
    const r = /** @type {Record<string, unknown>} */ (raw);
    if ("practiced" in r) return r.practiced === true;
    const n = "next" in r ? r.next : r.seed;
    return typeof n === "number" && n >= 1;
  };

  const practiced = (/** @type {string} */ id) => readPracticed(id, store.read);

  /** 따라 하며 배우기 단계의 판이면 그 단계(TUTORIAL 안 번호), 아니면 -1 @param {Game} g */
  const lessonOf = g => lessonIndex(origins.get(g));

  /** 판이 저장되는 칸: 따라 하며 배우기 단계는 그 단계의 칸, 해법 연습은 그 해법의 칸, 나머지는 현재 칸 @param {Game} g */
  const slotKey = g => {
    const at = lessonOf(g);
    if (at >= 0) return tutorialKey(TUTORIAL[at].id);
    return g.practice ? practiceKey(g.practice) : KEYS.current;
  };

  /**
   * 그 칸에 쓸 값. 해법 연습은 "한 번 이상 끝냈다" 표시와 연 곳을, 단계 판은 예제 식별자를 이어 적는다
   * @param {Game} g
   */
  const slotValue = (g, read = store.read) => {
    const origin = origins.get(g);
    const at = lessonOf(g);
    if (at >= 0) return { ...serializeGame(g), example: lessonExample(TUTORIAL[at]), origin };
    if (!g.practice) return serializeGame(g);
    return { ...serializeGame(g), practiced: readPracticed(g.practice, read), ...(origin ? { origin } : {}) };
  };

  /**
   * 해법 연습 칸에 읽지 못한 판이 있으면 덮어쓰기 전에 원문을 따로 남긴다(S03-F2). 못 남기면 전환을 멈춘다
   * @param {string} key @param {ReadResult} slot
   */
  const keepSlotText = (key, slot) => {
    if (slot.text === null || isPracticeMark(slot.value) || restoreGame(slot.value, LEVELS)) return;
    if (!store.quarantine(key, slot.text, "practice")) throw new Error("unsafe");
  };

  /**
   * 해법 연습 칸에 "한 번 이상 끝냈다"를 적는다(이미 적혀 있으면 그대로). 칸의 푸는 중인 판·다음 예제 번호는 그대로 둔다.
   * preserve=false(백업 재생)면 읽지 못한 원문을 따로 남기지 않는다
   * @param {(key: string) => ReadResult} read @param {Record<string, unknown>} writes @param {string} id @param {boolean} [preserve]
   */
  const markPracticed = (read, writes, id, preserve = true) => {
    const key = practiceKey(id);
    const slot = read(key);
    const r = /** @type {Record<string, unknown> | null} */ (
      slot.value && typeof slot.value === "object" ? slot.value : null
    );
    if (r?.practiced === true) return;
    if (restoreGame(r, LEVELS)) {
      writes[key] = { ...r, practiced: true };
      return;
    }
    if (preserve) keepSlotText(key, slot);
    const next = isPracticeMark(r) ? (r?.next ?? r?.seed) : 0;
    writes[key] = { next: typeof next === "number" ? next : 0, practiced: true };
  };

  return { originOf, setOrigin, practiced, lessonOf, slotKey, slotValue, keepSlotText, markPracticed };
};
