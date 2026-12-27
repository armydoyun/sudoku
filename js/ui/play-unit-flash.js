// 줄·상자 완성 강조: 칸에 1회성 class를 달고 잠시 뒤 걷는다. 모양은 css/play.css `.cell.is-unit-done`.
// render는 자기가 아는 class만 켜고 끄므로 강조는 다시 그려도 이어진다. 판이 바뀌거나 가려지면 부르는 쪽이 clear한다.

/** 강조 시간. css/play.css의 애니메이션 길이와 같다 */
export const UNIT_FLASH_MS = 600;
const CLASS = "is-unit-done";

/** @param {HTMLElement[]} cells 판 칸 81개 */
export const createUnitFlash = cells => {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {HTMLElement[]} */
  let lit = [];
  const clear = () => {
    clearTimeout(timer);
    for (const cell of lit) cell.classList.remove(CLASS);
    lit = [];
  };
  return {
    clear,
    /** @param {Iterable<number>} indexes */
    show(indexes) {
      clear();
      lit = [...new Set(indexes)].map(i => cells[i]);
      for (const cell of lit) cell.classList.add(CLASS);
      timer = setTimeout(clear, UNIT_FLASH_MS);
    },
  };
};
