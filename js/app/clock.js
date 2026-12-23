// 풀이 시계(설계 §4-7): 멈춘 이유를 모아 두고, 이유가 하나도 없을 때만 시간이 흐른다.
// 이유마다 따로 넣고 빼므로, 대화상자를 닫아도 일시정지·숨긴 탭·완료로 멈춘 시계는 다시 흐르지 않는다(중복 재개 없음).
// 시각은 밖에서 받는다(now) — 테스트는 가짜 시계로 돌린다.

/**
 * 멈춘 이유: idle(풀 판이 없다 · 만드는 중 · 편집 · 완료 · 메뉴) · pause(일시정지) · hidden(탭이 숨음) ·
 * dialog(설정·도움말·기록 같은 관리 창) · print(인쇄) · writer(저장을 다른 탭에 넘겼다). 힌트·풀이 도구·체크포인트는 풀이라 시계를 멈추지 않는다
 * @typedef {"idle" | "pause" | "hidden" | "dialog" | "print" | "writer"} HoldReason
 */

/**
 * @param {() => number} now 단조 증가하는 ms(performance.now)
 */
export const createClock = now => {
  /** @type {Set<HoldReason>} */
  const reasons = new Set(["idle"]);
  /** @type {number | null} */
  let since = null;
  let banked = 0;
  const sync = () => {
    if (reasons.size === 0 && since === null) since = now();
    else if (reasons.size > 0 && since !== null) {
      banked += now() - since;
      since = null;
    }
  };
  return {
    /** @param {HoldReason} reason */
    hold(reason) {
      reasons.add(reason);
      sync();
    },
    /** @param {HoldReason} reason */
    release(reason) {
      reasons.delete(reason);
      sync();
    },
    /** @param {HoldReason} reason */
    holds: reason => reasons.has(reason),
    get running() {
      return since !== null;
    },
    /** 지난번 take 뒤로 흐른 시간(아직 꺼내지 않은 것) */
    peek: () => banked + (since === null ? 0 : now() - since),
    /** 흐른 시간을 꺼낸다(판의 elapsed에 더할 몫). 흐르는 중이면 계속 흐른다 */
    take() {
      const t = this.peek();
      banked = 0;
      if (since !== null) since = now();
      return t;
    },
  };
};

/** @typedef {ReturnType<typeof createClock>} Clock */
