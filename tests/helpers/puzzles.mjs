// 테스트용 퍼즐 묶음: 해가 하나인 한 힌트를 정해진 수까지 무작위로 빼는 빠른 생성(난이도는 재지 않는다).
// 논리 풀이기 테스트가 넓고 다양한 퍼즐을 싸게 얻는 데 쓴다. 게임의 퍼즐은 js/core/generator.js가 만든다.
import { createRng, shuffle } from "../../js/core/rng.js";
import { CELLS, solve } from "../../js/core/sudoku.js";

/**
 * @param {number} seed
 * @param {number} clues 남길 힌트 수(26이면 예전의 "어려움" 묶음)
 * @returns {{ puzzle: number[], solution: number[] }}
 */
export const randomPuzzle = (seed, clues) => {
  const rng = createRng(seed);
  const solution = /** @type {number[]} */ (solve(Array(CELLS).fill(0), { rng }).solution);
  const puzzle = solution.slice();
  let left = CELLS;
  for (const i of shuffle(
    Array.from({ length: CELLS }, (_, k) => k),
    rng
  )) {
    if (left <= clues) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, { limit: 2 }).count !== 1) puzzle[i] = keep;
    else left--;
  }
  return { puzzle, solution };
};
