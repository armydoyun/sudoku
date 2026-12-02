import { UNITS, colOf, rowOf } from "../core/logic/grid.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/**
 * 보드 모서리에서 근거와 겹치지 않는, 초점과 가장 가까운 자리를 찾는다.
 * @param {HTMLElement} board
 * @param {HTMLElement} card
 * @param {Visual} visual
 */
export const positionHintCard = (board, card, visual) => {
  card.classList.remove("is-floating");
  card.style.removeProperty("left");
  card.style.removeProperty("top");
  if (card.hidden || matchMedia("(max-width: 680px)").matches) return;

  const gap = board.clientWidth / 27;
  const size = board.clientWidth / 9;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const right = board.offsetWidth - width - gap;
  const bottom = board.offsetHeight - height - gap;
  if (right < gap || bottom < gap) return;

  const focus = [...visual.cands.map(c => c.cell), ...visual.cells.map(c => c.cell)];
  const protectedCells = [...new Set([...focus, ...visual.units.flatMap(({ unit }) => UNITS[unit])])];
  const anchor = focus[0] ?? protectedCells[Math.floor(protectedCells.length / 2)] ?? 40;
  const corners = [
    [gap, gap],
    [right, gap],
    [gap, bottom],
    [right, bottom],
  ];
  const distance = (/** @type {number[]} */ [x, y]) =>
    Math.hypot(x + width / 2 - (colOf(anchor) + 0.5) * size, y + height / 2 - (rowOf(anchor) + 0.5) * size);
  const fits = (/** @type {number[]} */ [x, y]) =>
    protectedCells.every(cell => {
      const left = colOf(cell) * size;
      const top = rowOf(cell) * size;
      return x + width <= left || x >= left + size || y + height <= top || y >= top + size;
    });
  // 가능한 동안 기존 모서리를 유지해 설명을 읽는 위치가 움직이지 않게 한다.
  const current = Number(card.dataset.corner);
  const chosen =
    corners[current] && fits(corners[current])
      ? corners[current]
      : corners.filter(fits).sort((a, b) => distance(a) - distance(b))[0];
  if (!chosen) return;
  card.dataset.corner = String(corners.indexOf(chosen));
  card.style.left = `${chosen[0]}px`;
  card.style.top = `${chosen[1]}px`;
  card.classList.add("is-floating");
};
