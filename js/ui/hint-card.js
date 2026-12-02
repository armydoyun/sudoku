import { UNITS, colOf, rowOf } from "../core/logic/grid.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/**
 * 보드 위에서 근거·단서와 겹치지 않는, 초점과 가장 가까운 자리를 찾는다(모바일 포함).
 * 겹치지 않는 자리가 없으면 보드 아래 기본 자리로 내려놓는다.
 * @param {HTMLElement} board
 * @param {HTMLElement} card
 * @param {Visual[]} visuals
 */
export const positionHintCard = (board, card, visuals) => {
  card.classList.remove("is-floating");
  card.style.removeProperty("left");
  card.style.removeProperty("top");
  if (card.hidden) return;

  // 모바일에서는 .is-floating일 때 작은 폭으로 줄어드므로 먼저 붙여서 실제 떠 있는 크기를 잰다
  card.classList.add("is-floating");
  const gap = board.clientWidth / 27;
  const size = board.clientWidth / 9;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const right = board.offsetWidth - width - gap;
  const bottom = board.offsetHeight - height - gap;
  if (right < gap || bottom < gap) {
    card.classList.remove("is-floating");
    return;
  }

  const protectedCells = [
    ...new Set(
      visuals.flatMap(visual => [
        ...visual.cands.map(c => c.cell),
        ...visual.cells.map(c => c.cell),
        ...visual.units.flatMap(({ unit }) => UNITS[unit]),
      ])
    ),
  ];
  const anchor = protectedCells[0] ?? 40;
  const midX = (board.offsetWidth - width) / 2;
  const midY = (board.offsetHeight - height) / 2;
  const spots = [
    [gap, gap],
    [right, gap],
    [gap, bottom],
    [right, bottom],
    [midX, gap],
    [midX, bottom],
    [gap, midY],
    [right, midY],
  ];
  const distance = (/** @type {number[]} */ [x, y]) =>
    Math.hypot(x + width / 2 - (colOf(anchor) + 0.5) * size, y + height / 2 - (rowOf(anchor) + 0.5) * size);
  const fits = (/** @type {number[]} */ [x, y]) =>
    protectedCells.every(cell => {
      const left = colOf(cell) * size;
      const top = rowOf(cell) * size;
      return x + width <= left || x >= left + size || y + height <= top || y >= top + size;
    });
  const chosen = spots.filter(fits).sort((a, b) => distance(a) - distance(b))[0];
  if (!chosen) {
    card.classList.remove("is-floating");
    return;
  }
  card.style.left = `${chosen[0]}px`;
  card.style.top = `${chosen[1]}px`;
};
