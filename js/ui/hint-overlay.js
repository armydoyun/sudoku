// 보드와 같은 CSS 격자 위에 하우스, 셀, 후보를 표시한다.
import { UNITS, colOf, rowOf } from "../core/logic/grid.js";
import { el } from "./dom.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

// 셀의 실제 선은 오른쪽과 아래에 있다. 보드 끝에는 바깥 테두리가 따로 있다.
const trailingGridWidth = (/** @type {number} */ index) =>
  index === 8 ? "0px" : index % 3 === 2 ? "var(--board-border)" : "var(--border-w)";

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
      const cells = UNITS[unit];
      const first = cells[0];
      const last = cells[cells.length - 1];
      const row = rowOf(first);
      const col = colOf(first);
      node.style.setProperty("--hint-right-grid", trailingGridWidth(colOf(last)));
      node.style.setProperty("--hint-bottom-grid", trailingGridWidth(rowOf(last)));
      add(node, row, col, rowOf(last) - row + 1, colOf(last) - col + 1);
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
      notes.style.paddingInlineEnd = `calc(var(--hint-note-inset) + ${trailingGridWidth(colOf(cell))})`;
      notes.style.paddingBlockEnd = `calc(var(--hint-note-inset) + ${trailingGridWidth(rowOf(cell))})`;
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
