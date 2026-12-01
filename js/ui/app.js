// 화면: 판 그리기, 칸 선택, 숫자 입력(클릭·키보드), 충돌 표시, 완료 알림.
import { CELLS, PEERS, conflicts, generate, isSolved } from "../core/sudoku.js";

/** @typedef {import("../core/sudoku.js").Difficulty} Difficulty */

/** @param {HTMLElement} root */
export const mountApp = root => {
  const boardEl = /** @type {HTMLElement} */ (root.querySelector("#board"));
  const padEl = /** @type {HTMLElement} */ (root.querySelector("#pad"));
  const statusEl = /** @type {HTMLElement} */ (root.querySelector("#status"));
  const difficultyEl = /** @type {HTMLSelectElement} */ (root.querySelector("#difficulty"));
  const newGameEl = /** @type {HTMLButtonElement} */ (root.querySelector("#new-game"));

  /** @type {number[]} */
  let puzzle = [];
  /** @type {number[]} */
  let board = [];
  let selected = -1;
  let won = false;

  const cells = Array.from({ length: CELLS }, (_, i) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.dataset.index = String(i);
    cell.setAttribute("role", "gridcell");
    cell.addEventListener("click", () => select(i));
    boardEl.append(cell);
    return cell;
  });

  for (const value of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn";
    btn.textContent = value ? String(value) : "⌫";
    btn.setAttribute("aria-label", value ? `${value} 입력` : "지우기");
    btn.dataset.value = String(value);
    btn.addEventListener("click", () => input(value));
    padEl.append(btn);
  }

  const render = () => {
    const bad = conflicts(board);
    const selValue = selected >= 0 ? board[selected] : 0;
    const peers = selected >= 0 ? new Set(PEERS[selected]) : new Set();
    cells.forEach((cell, i) => {
      const d = board[i];
      cell.textContent = d ? String(d) : "";
      const row = Math.floor(i / 9) + 1;
      const col = (i % 9) + 1;
      cell.setAttribute("aria-label", `${row}행 ${col}열 ${d ? d : "빈칸"}`);
      cell.classList.toggle("given", puzzle[i] !== 0);
      cell.classList.toggle("selected", i === selected);
      cell.classList.toggle("peer", peers.has(i));
      cell.classList.toggle("same", selValue !== 0 && d === selValue && i !== selected);
      cell.classList.toggle("conflict", bad.has(i));
    });
    statusEl.classList.toggle("won", won);
    if (won) statusEl.textContent = "완성! 🎉";
    else statusEl.textContent = `남은 칸 ${board.filter(d => !d).length}개`;
  };

  /** @param {number} i */
  const select = i => {
    selected = i;
    render();
  };

  /** @param {number} value 1~9, 0은 지우기 */
  const input = value => {
    if (won || selected < 0 || puzzle[selected] !== 0) return;
    board[selected] = value;
    won = isSolved(board);
    render();
  };

  /** @param {number} [seed] */
  const newGame = (seed = Math.floor(Math.random() * 2 ** 32)) => {
    const difficulty = /** @type {Difficulty} */ (difficultyEl.value);
    puzzle = generate(seed, difficulty).puzzle;
    board = puzzle.slice();
    selected = -1;
    won = false;
    render();
  };

  newGameEl.addEventListener("click", () => newGame());

  document.addEventListener("keydown", e => {
    if (e.target instanceof HTMLSelectElement) return;
    if (/^[1-9]$/.test(e.key)) input(Number(e.key));
    else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") input(0);
    else if (e.key.startsWith("Arrow")) {
      const cur = selected < 0 ? 0 : selected;
      let r = Math.floor(cur / 9);
      let c = cur % 9;
      if (selected >= 0) {
        if (e.key === "ArrowUp") r = (r + 8) % 9;
        if (e.key === "ArrowDown") r = (r + 1) % 9;
        if (e.key === "ArrowLeft") c = (c + 8) % 9;
        if (e.key === "ArrowRight") c = (c + 1) % 9;
      }
      select(r * 9 + c);
      cells[r * 9 + c].focus();
      e.preventDefault();
    }
  });

  const seedParam = new URLSearchParams(location.search).get("seed");
  newGame(seedParam != null && /^\d+$/.test(seedParam) ? Number(seedParam) >>> 0 : undefined);
};
