// 풀이 시계 화면 연결(AICO-04A): app/clock의 멈춘 이유 · 250ms HUD 갱신 · 흐른 시간을 판에 모으는 일의 소유자.
// 멈춘 이유를 모으고 시각을 세는 일은 js/app/clock.js가 그대로 한다. 여기는 그 위에 "지금 판"과 HUD를 잇기만 한다.
// 지금 판·편집 여부는 mountGame이 소유한다 — 읽기 조회(game·editing)만 받고, 바꾸는 것은 판의 elapsed에 시간을 더하는 한 가지뿐이다.
import { createClock } from "../app/clock.js";
import { formatTime } from "../core/time.js";

/** HUD를 갱신하는 간격(ms) */
const TICK = 250;

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../app/clock.js").HoldReason} HoldReason */

/**
 * @param {{
 *   game: () => Game | null,
 *   editing: () => boolean,
 *   timeEl: { textContent: string | null },
 *   now?: () => number,
 * }} o game·editing: 지금 판과 편집 여부의 읽기 조회 · timeEl: HUD 시간 칸 · now: 시각(기본 performance.now, 시험은 가짜)
 */
export const createPlayClock = ({ game, editing, timeEl, now = () => performance.now() }) => {
  /** 멈춘 이유가 하나도 없을 때만 흐른다. 판이 없으면 idle */
  const clock = createClock(now);
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let ticker;

  /** 지금 판의 누적 시간 + 아직 판에 모으지 않은 흐른 시간. 판이 없으면 0 */
  const elapsed = () => {
    const g = game();
    return g ? g.elapsed + clock.peek() : 0;
  };
  const renderTime = () => {
    timeEl.textContent = formatTime(elapsed());
  };
  /** 흐른 시간을 지금 판의 elapsed에 모은다(편집 판은 세지 않는다) */
  const bank = () => {
    const spent = clock.take();
    const g = game();
    if (g && !editing()) g.elapsed += spent;
  };
  /** 시계가 흐를 때만 HUD를 갱신한다 */
  const syncTicker = () => {
    if (clock.running && ticker === undefined) ticker = setInterval(renderTime, TICK);
    else if (!clock.running && ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };

  /** 멈춘 이유를 더한다(흐르던 시간은 지금 판에 모은다) @param {HoldReason} reason */
  const hold = reason => {
    clock.hold(reason);
    bank();
    syncTicker();
  };
  /** 멈춘 이유를 뺀다. 다른 이유가 남아 있으면 그대로 멈춰 있다 @param {HoldReason} reason */
  const release = reason => {
    clock.release(reason);
    syncTicker();
  };

  return {
    elapsed,
    renderTime,
    bank,
    hold,
    release,
    /** 판이 없거나 풀 수 없는 상태(만드는 중·편집·완료·떠남) */
    stop: () => hold("idle"),
    /** @param {HoldReason} reason */
    holds: reason => clock.holds(reason),
    get running() {
      return clock.running;
    },
    /** 관리 창(설정·도움말·기록·인쇄 등)이 열려 시계가 멈춘 동안: 판의 숫자·후보를 보이지 않는다(접근성 트리에서도 뺀다) */
    covered: () => clock.holds("dialog") || clock.holds("print"),
  };
};

/** @typedef {ReturnType<typeof createPlayClock>} PlayClock */
