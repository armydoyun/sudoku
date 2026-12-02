// 보드와 같은 CSS 격자 위에 하우스, 셀, 후보를 표시한다.
import { colOf, rowOf } from "../core/logic/grid.js";
import { el } from "./dom.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/** @param {HTMLElement} host */
export const createOverlay = host => {
  const root = el("div", { class: "hint-overlay", "aria-hidden": "true" });
  const board = /** @type {HTMLElement} */ (host.querySelector(".board"));
  board.after(root);

  /** @type {Element[]} */
  let clues = [];
  const clear = () => {
    for (const cell of clues) cell.classList.remove("is-hint-clue");
    clues = [];
    root.replaceChildren();
    board.classList.remove("has-hint");
  };

  /** @param {HTMLElement} node @param {number} row @param {number} col @param {number} [rows] @param {number} [cols] */
  const add = (node, row, col, rows = 1, cols = 1) => {
    node.style.gridArea = `${row + 1} / ${col + 1} / span ${rows} / span ${cols}`;
    root.append(node);
  };

  /** @param {{ visual: Visual, cands: number[], level: "region" | "full" }} scene */
  const draw = ({ visual, cands, level }) => {
    clear();
    board.classList.add("has-hint");
    const primary = visual.units.find(unit => unit.role !== "cover");
    for (const { unit, role, group } of visual.units) {
      const node = el("div", {
        class: `house house-${role}${unit === primary?.unit ? " is-primary" : ""}`,
        "data-group": group,
      });
      if (unit < 9) add(node, unit, 0, 1, 9);
      else if (unit < 18) add(node, 0, unit - 9, 9, 1);
      else add(node, Math.floor((unit - 18) / 3) * 3, ((unit - 18) % 3) * 3, 3, 3);
      if (group) node.append(el("span", { class: "group-badge", text: group }));
    }

    for (const { cell, role, group } of visual.cells) {
      if (role === "clue") {
        const clue = board.children[cell];
        if (clue) {
          clue.classList.add("is-hint-clue");
          clues.push(clue);
        }
        continue;
      }
      const node = el("div", { class: `frame frame-${role}`, "data-group": group });
      add(node, rowOf(cell), colOf(cell));
      if (group) node.append(el("span", { class: "group-badge", text: group }));
    }
    if (level === "region") return new Set();

    const ghosted = new Set(visual.cands.map(mark => mark.cell));
    const cellGroups = new Map(visual.cells.map(mark => [mark.cell, mark.group]));
    for (const cell of ghosted) {
      const marks = visual.cands.filter(mark => mark.cell === cell);
      const placement = marks.find(mark => mark.role === "place");
      if (placement) {
        add(el("span", { class: "place", text: String(placement.digit) }), rowOf(cell), colOf(cell));
        continue;
      }
      const notes = el("div", { class: "hint-candidates", "data-cell": String(cell) });
      notes.style.paddingInlineEnd = `calc(var(--hint-note-inset) + ${colOf(cell) === 8 ? "0px" : colOf(cell) % 3 === 2 ? "var(--board-border)" : "var(--border-w)"})`;
      notes.style.paddingBlockEnd = `calc(var(--hint-note-inset) + ${rowOf(cell) === 8 ? "0px" : rowOf(cell) % 3 === 2 ? "var(--board-border)" : "var(--border-w)"})`;
      for (let digit = 1; digit <= 9; digit++) {
        const mark = marks.find(mark => mark.digit === digit);
        const visible = mark || cands[cell] & (1 << (digit - 1));
        notes.append(
          el("span", {
            class: mark ? `hint-candidate mark mark-${mark.role}` : "hint-candidate ghost",
            "data-group": mark?.group ?? cellGroups.get(cell),
            "data-digit": String(digit),
            text: visible ? String(digit) : "",
          })
        );
      }
      add(notes, rowOf(cell), colOf(cell));
    }
    return ghosted;
  };
  return { draw, clear };
};
