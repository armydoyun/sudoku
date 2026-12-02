// 실제 보드 그리드에 하우스, 셀, 후보를 절대 위치 그리드 항목으로 올린다.
import { UNITS, colOf, rowOf } from "../core/logic/grid.js";
import { el } from "./dom.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

const edgeType = (/** @type {number} */ index) => (index === 8 ? "outer" : index % 3 === 2 ? "box" : "cell");

/** @param {Element} node @param {number} row @param {number} col */
const setGridEdges = (node, row, col) => {
  node.setAttribute("data-grid-right", edgeType(col));
  node.setAttribute("data-grid-bottom", edgeType(row));
};

/** @param {HTMLElement} board 셀을 모두 만든 뒤 호출한다. */
export const createOverlay = board => {
  const cells = [...board.querySelectorAll(":scope > .cell")];
  cells.forEach((cell, index) => setGridEdges(cell, rowOf(index), colOf(index)));
  const root = el("div", { class: "hint-overlay", "aria-hidden": "true" });
  board.append(root);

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
    setGridEdges(node, row + rows - 1, col + cols - 1);
    root.append(node);
  };

  /** @param {{ visual: Visual, cands: number[], notes?: number[], level: "region" | "full" }} scene */
  const draw = ({ visual, cands, notes: playerNotes, level }) => {
    clear();
    board.classList.add("has-hint");
    const primary = visual.units.find(unit => unit.role !== "cover");
    for (const { unit, role, group } of visual.units) {
      const node = el("div", {
        class: `house house-${role}${unit === primary?.unit ? " is-primary" : ""}`,
        "data-group": group,
      });
      const unitCells = UNITS[unit];
      const first = unitCells[0];
      const last = unitCells[unitCells.length - 1];
      const row = rowOf(first);
      const col = colOf(first);
      add(node, row, col, rowOf(last) - row + 1, colOf(last) - col + 1);
      if (group) node.append(el("span", { class: "group-badge", text: group }));
    }

    for (const { cell, role, group } of visual.cells) {
      if (role === "clue") {
        const clue = cells[cell];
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
      const mask = marks.some(mark => mark.role === "blocked") && playerNotes?.[cell] ? playerNotes[cell] : cands[cell];
      const notes = el("div", { class: "hint-candidates", "data-cell": String(cell) });
      for (let digit = 1; digit <= 9; digit++) {
        const mark = marks.find(mark => mark.digit === digit);
        const visible = mark || mask & (1 << (digit - 1));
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
