// 보기만 하는 판: 실제 게임과 같은 칸 구조(.cell, 메모는 .cell-notes)에 힌트 그림을 올린다.
// 해법 퀴즈와 힌트 견본이 그리기 구조를 공유한다. 퀴즈에서는 읽기 전용으로 칸을 탐색할 수 있다.
import { el } from "./dom.js";
import { noteDigits } from "../core/game-candidates.js";
import { cellName } from "../core/logic/grid.js";
import { createOverlay } from "./hint-overlay.js";
import { createBoardLines } from "./board-lines.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * 판 하나와 그 위 힌트 그림
 * @param {number[]} values @param {number[]} notes
 * @param {{ label?: string, given?: ReadonlyArray<number> }} [options] label: 이름을 주면 읽기 전용 탐색을 제공한다.
 *   given: 원본 격자(0 = 빈칸). 주면 원본에 없는 숫자는 푸는 사람이 넣은 숫자로 그린다. 없으면 보이는 숫자를 모두 주어진 숫자로 본다
 * @returns {{ wrap: HTMLElement, board: HTMLElement, lines: ReturnType<typeof createBoardLines>, firstCell: HTMLElement, draw: (visual: Visual, cands: number[]) => void, clear: () => void }}
 */
export const staticBoard = (values, notes, { label, given = values } = {}) => {
  const cells = values.map((v, i) =>
    el(
      "div",
      { class: `cell${given[i] ? " is-given" : ""}`, "data-index": String(i) },
      v
        ? String(v)
        : el(
            "span",
            { class: "cell-notes", "aria-hidden": "true" },
            ...DIGITS.map(d => el("span", { class: "note", text: notes[i] & (1 << (d - 1)) ? String(d) : "" }))
          )
    )
  );
  const board = el("div", { class: "board", "aria-hidden": "true" }, ...cells);
  if (label) {
    board.removeAttribute("aria-hidden");
    board.setAttribute("role", "grid");
    board.setAttribute("aria-label", label);
    board.setAttribute("aria-readonly", "true");
    cells.forEach((cell, i) => {
      const candidates = noteDigits(notes[i]).join(" ");
      const value = values[i]
        ? `${given[i] ? "주어진" : "넣은"} 숫자 ${values[i]}`
        : candidates
          ? `빈칸, 후보 ${candidates}`
          : "빈칸";
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `${cellName(i)}, ${value}`);
      cell.tabIndex = i === 0 ? 0 : -1;
    });
    // 행은 읽기 탐색 구조다. 칸은 display: contents로 같은 보드 격자에 놓인다.
    const rows = Array.from({ length: DIGITS.length }, (_, i) =>
      el(
        "div",
        { class: "quiz-board-row", role: "row", "aria-label": `${i + 1}행` },
        ...cells.slice(i * DIGITS.length, (i + 1) * DIGITS.length)
      )
    );
    board.replaceChildren(...rows);

    let current = 0;
    board.addEventListener("focusin", e => {
      const index = cells.indexOf(/** @type {HTMLDivElement} */ (e.target));
      if (index < 0 || index === current) return;
      cells[current].tabIndex = -1;
      cells[index].tabIndex = 0;
      current = index;
    });
    board.addEventListener("keydown", e => {
      const index = cells.indexOf(/** @type {HTMLDivElement} */ (e.target));
      if (index < 0 || e.altKey || e.metaKey || e.shiftKey) return;
      const column = index % DIGITS.length;
      const first = index - column;
      const last = first + DIGITS.length - 1;
      let next;
      if (e.key === "Home") next = e.ctrlKey ? 0 : first;
      else if (e.key === "End") next = e.ctrlKey ? cells.length - 1 : last;
      else if (e.ctrlKey) return;
      else if (e.key === "ArrowLeft") next = Math.max(first, index - 1);
      else if (e.key === "ArrowRight") next = Math.min(last, index + 1);
      else if (e.key === "ArrowUp") next = index < DIGITS.length ? index : index - DIGITS.length;
      else if (e.key === "ArrowDown") next = index + DIGITS.length < cells.length ? index + DIGITS.length : index;
      else return;
      e.preventDefault();
      cells[next].focus();
    });
  }
  const wrap = el("div", { class: "board-wrap" }, board);
  const lines = createBoardLines(board, wrap);
  const overlay = createOverlay(board, lines);
  return {
    wrap,
    board,
    lines,
    firstCell: cells[0],
    draw: (visual, cands) => {
      const ghosted = overlay.draw({ visual, cands, notes, level: "full" });
      cells.forEach((cell, i) => cell.classList.toggle("is-ghosted", ghosted.has(i)));
    },
    clear: () => {
      overlay.clear();
      for (const cell of cells) cell.classList.remove("is-ghosted");
    },
  };
};
