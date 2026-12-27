// 줄·상자 완성 판정(DOM 없는 순수 JS). 단위 번호는 logic/grid.js UNITS(0–8 행 · 9–17 열 · 18–26 상자).
import { UNITS } from "./logic/grid.js";

/** @typedef {import("./game.js").MistakeMode} MistakeMode */

/**
 * 완성: 9칸이 모두 차고 1~9가 겹치지 않는다. solution을 주면 그 단위에 정답과 다른 칸도 없어야 한다
 * @param {number[]} board @param {number[]} unit @param {number[] | null} solution
 */
const complete = (board, unit, solution) =>
  unit.every(c => board[c] >= 1 && board[c] <= 9 && (!solution || board[c] === solution[c])) &&
  new Set(unit.map(c => board[c])).size === unit.length;

/**
 * 이번 변경으로 새로 완성된 단위 번호(전에는 완성이 아니었고 지금은 완성). 기준은 설정의 실수 표시를 따른다:
 * 겹치는 숫자는 정답을 보지 않고, 정답과 다른 숫자는 오답이 없어야 하며, 표시 안 함은 아무것도 내지 않는다(간접 힌트가 되지 않게)
 * @param {number[]} before @param {number[]} after
 * @param {{ mode: MistakeMode, solution: number[] }} o
 * @returns {number[]}
 */
export const completedUnits = (before, after, { mode, solution }) => {
  if (mode === "off") return [];
  const answer = mode === "wrong" ? solution : null;
  return UNITS.flatMap((unit, u) => (complete(after, unit, answer) && !complete(before, unit, answer) ? [u] : []));
};
