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

/**
 * 위치 짚기: 힌트 글의 위치 이름(칸·행·열·상자)에 마우스를 올리거나 누르면 판의 그 자리를 굵은 테두리로 보인다.
 * 힌트 그림과 겹쳐도 보이도록 그 위에 그리고, 판을 누르는 데는 끼어들지 않는다.
 * @param {HTMLElement} board
 */
export const createPeek = board => {
  /** @type {HTMLElement[]} */
  let nodes = [];
  const hide = () => {
    for (const n of nodes) n.remove();
    nodes = [];
  };
  /** @param {string} cls @param {number[]} area @param {string} ink */
  const place = (cls, area, ink) => {
    const first = area[0];
    const last = area[area.length - 1];
    const row = rowOf(first);
    const col = colOf(first);
    const rows = rowOf(last) - row + 1;
    const cols = colOf(last) - col + 1;
    const node = el("div", { class: cls, "aria-hidden": "true" });
    node.style.gridArea = `${row + 1} / ${col + 1} / span ${rows} / span ${cols}`;
    if (ink) node.style.setProperty("--peek-ink", ink);
    setGridEdges(node, row + rows - 1, col + cols - 1);
    board.append(node);
    nodes.push(node);
    return node;
  };
  return {
    /**
     * 칸·단위·후보를 짚는다(범례 꼬리표는 여러 개). 다시 붙여 깜박임을 처음부터.
     * 후보는 칸 안 3×3 메모 자리(1은 왼쪽 위, 9는 오른쪽 아래)에 고리를 그린다.
     * @param {{ cells?: number[], units?: number[], cands?: Array<[number, number]>, ink?: string }} target
     *   ink: 짚는 색(그룹 색·지울 후보 색). 없으면 강조색
     * @returns {HTMLElement[]}
     */
    show({ cells = [], units = [], cands = [], ink = "" }) {
      hide();
      for (const u of units) place("loc-peek", UNITS[u], ink);
      for (const c of cells) place("loc-peek", [c], ink);
      /** @type {Map<number, number[]>} */
      const byCell = new Map();
      for (const [c, d] of cands) byCell.set(c, [...(byCell.get(c) ?? []), d]);
      for (const [c, digits] of byCell) {
        const node = place("loc-peek loc-peek-cands", [c], ink);
        for (const d of new Set(digits)) {
          const ring = el("span", {});
          ring.style.gridArea = `${Math.floor((d - 1) / 3) + 1} / ${((d - 1) % 3) + 1}`;
          node.append(ring);
        }
      }
      return nodes;
    },
    hide,
  };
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

  /**
   * @param {{ visual: Visual, cands: number[], notes?: number[], level: "region" | "full", removed?: Map<number, number> }} scene
   *   removed: 앞 단계에서 지운 후보(칸 → 숫자 비트). 그림 칸에서 취소선으로 남긴다
   */
  const draw = ({ visual, cands, notes: playerNotes, level, removed }) => {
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
        const gone = !mark && Boolean((removed?.get(cell) ?? 0) & (1 << (digit - 1)));
        const visible = mark || gone || mask & (1 << (digit - 1));
        notes.append(
          el("span", {
            class: mark
              ? `hint-candidate mark mark-${mark.role}`
              : gone
                ? "hint-candidate carried"
                : "hint-candidate ghost",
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
