// 이스터 에그: 로고를 빠르게 일곱 번 누르면 Easter Monster가 열린다.
// Easter Monster는 가장 어려운 스도쿠로 꼽히는 퍼즐 중 하나다(게임 힌트는 SK 루프와 강제 네트로 끝까지 푼다).

/** 81칸(0 = 빈칸) */
export const EASTER_MONSTER = "100000002090400050006000700050903000000070000000850040700000600030009080002000001";

export const EASTER_MESSAGE = "이스터 에그를 찾았어요! 세상에서 가장 어려운 퍼즐 중 하나, Easter Monster예요.";

/** 몇 번 눌러야 하나, 누름 사이 최대 간격(ms) */
const TAPS = 7;
const GAP = 700;

/**
 * 대상(로고)을 빠르게 TAPS번 누르면 onFound. 하나라도 늦으면 처음부터 센다
 * @param {HTMLElement} target @param {() => void} onFound
 */
export const watchTaps = (target, onFound) => {
  let count = 0;
  let last = -Infinity;
  target.addEventListener("click", event => {
    count = event.timeStamp - last <= GAP ? count + 1 : 1;
    last = event.timeStamp;
    if (count < TAPS) return;
    count = 0;
    onFound();
  });
};
