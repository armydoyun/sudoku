// 보기만 하는 판: 실제 게임과 같은 칸 구조(.cell, 메모는 .cell-notes)에 힌트 그림을 올린다.
// 해법 퀴즈(js/ui/quiz.js)와 힌트 견본(js/hint-preview/main.js)이 같이 쓴다. 누를 수 없고 화면 읽기에는 숨긴다.
import { el } from "./dom.js";
import { createOverlay } from "./hint-overlay.js";
import { createBoardLines } from "./board-lines.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * 판 하나와 그 위 힌트 그림
 * @param {number[]} values @param {number[]} notes
 * @returns {{ wrap: HTMLElement, board: HTMLElement, draw: (visual: Visual, cands: number[]) => void, clear: () => void }}
 */
export const staticBoard = (values, notes) => {
  const cells = values.map((v, i) =>
    el(
      "div",
      { class: `cell${v ? " is-given" : ""}`, "data-index": String(i) },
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
  const wrap = el("div", { class: "board-wrap" }, board);
  const overlay = createOverlay(board, createBoardLines(board, wrap));
  return {
    wrap,
    board,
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
