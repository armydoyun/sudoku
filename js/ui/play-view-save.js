// 탐색 맥락(선택·모드·강조)의 지연 저장(AICO-04B): 판에 적을 view와 "마지막으로 저장한 view", 대기 타이머 하나의 소유자.
// 판을 바꾼 저장(saveGame)은 지금 맥락을 판에 함께 적고 대기를 취소한다. 선택·모드만 바뀌면 멈춘 뒤 한 번만 저장한다 —
// 판 기록(되돌리기)은 그대로다. 무엇을 저장할지(capture)·지금 저장할 수 있는 판(current)·실제 저장(save)은 부르는 쪽이 준다.
import { normalizeView } from "../core/game.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/game.js").PlayView} PlayView */

/** 선택·모드만 바꿨을 때 판을 저장하기까지 기다리는 시간(ms): 드래그·연속 이동마다 쓰지 않고 멈춘 뒤 한 번 */
export const VIEW_SAVE_DELAY = 600;

/**
 * @param {{
 *   capture: () => PlayView,
 *   current: () => Game | null,
 *   save: (g: Game) => void,
 *   delay?: number,
 * }} o capture: 지금 탐색 맥락(힌트를 보는 중이면 힌트 직전 맥락) ·
 *   current: 맥락만 저장해도 되는 지금 판(판이 없거나 편집·완료 중이면 null) · save: 판 저장(saveGame — 다시 stamp를 부른다)
 */
export const createViewSave = ({ capture, current, save, delay = VIEW_SAVE_DELAY }) => {
  /** 마지막으로 저장한 탐색 맥락(JSON) — 같으면 다시 쓰지 않는다 */
  let saved = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const snapshot = () => normalizeView(capture());

  return Object.freeze({
    /**
     * 판을 저장하기 직전: 지금 맥락을 판에 적고(없으면 지운다) 저장한 것으로 기억하며, 기다리던 저장을 취소한다
     * @param {Game} g 지금 판
     */
    stamp: g => {
      const view = snapshot();
      if (view) g.view = view;
      else delete g.view;
      saved = JSON.stringify(view);
      clearTimeout(timer);
    },
    /** 판을 열며 되돌린 맥락을 저장한 것으로 기억한다(열자마자 같은 맥락을 다시 쓰지 않게) */
    mark: () => {
      saved = JSON.stringify(snapshot());
    },
    /** 선택·모드만 바뀌었으면 잠시 뒤 한 번 저장한다. 다시 부르면 처음부터 다시 기다린다. 그사이 판이 바뀌면 버린다 */
    queue: () => {
      const g = current();
      if (!g) return;
      if (JSON.stringify(snapshot()) === saved) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (current() === g) save(g);
      }, delay);
    },
    /** 기다리던 저장을 버린다(판을 떠나거나 바꿀 때) */
    cancel: () => {
      clearTimeout(timer);
    },
  });
};

/** @typedef {ReturnType<typeof createViewSave>} ViewSave */
