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

const SVG = "http://www.w3.org/2000/svg";

/** 후보 [칸, 숫자]의 판 위 자리(칸 한 변 = 1): 칸 안 3×3 메모 자리의 가운데 */
const candPoint = (/** @type {[number, number]} */ [cell, digit]) => [
  colOf(cell) + ((digit - 1) % 3) / 3 + 1 / 6,
  rowOf(cell) + Math.floor((digit - 1) / 3) / 3 + 1 / 6,
];

/**
 * 링크 선: 강한 링크(둘 중 하나는 참)는 실선, 약한 링크(함께 참일 수 없음)는 점선.
 * 판 전체를 덮는 SVG 하나에 칸 한 변 = 1인 좌표로 그린다. 선이 사이 후보를 덜 가리게 살짝 휘고, 두 끝은 후보 숫자에서 조금 띄운다.
 * @param {Visual["links"]} links
 */
const linkLayer = links => {
  // 격자 항목은 다른 그림처럼 div(SVG는 크기가 1/64px 단위로 반올림되어 칸 경계와 어긋난다), SVG는 그 안을 채운다
  const layer = el("div", { class: "hint-links" });
  layer.style.gridArea = "1 / 1 / span 9 / span 9";
  setGridEdges(layer, 8, 8);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 9 9");
  svg.setAttribute("preserveAspectRatio", "none");
  layer.append(svg);
  // 진한 링크가 많으면(6개 넘게) 선을 가늘고 옅게 — 판이 선으로 뒤덮이지 않게
  layer.classList.toggle("is-dense", links.filter(link => !link.faint).length > 6);
  // 옅은 맥락 링크를 먼저(밑에) 그린다
  const ordered = [...links.filter(link => link.faint), ...links.filter(link => !link.faint)];
  ordered.forEach(({ from, to, strong, faint }, i) => {
    const [x1, y1] = candPoint(from);
    const [x2, y2] = candPoint(to);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    // 끝을 후보 숫자 가장자리까지 당기고(1/7칸), 가운데를 옆으로 휜다(번갈아 방향을 바꿔 겹친 선을 가른다)
    const pull = Math.min(1 / 7, length / 3);
    const ax = x1 + (dx / length) * pull;
    const ay = y1 + (dy / length) * pull;
    const bx = x2 - (dx / length) * pull;
    const by = y2 - (dy / length) * pull;
    // 판 가운데 쪽으로 휜다(가장자리 선이 판 밖으로 나가지 않게). 가운데를 지나는 선은 번갈아 방향을 바꿔 겹친 선을 가른다
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const toward = (4.5 - mx) * -dy + (4.5 - my) * dx;
    const side = Math.abs(toward) > 0.01 ? Math.sign(toward) : i % 2 ? -1 : 1;
    const bend = Math.min(0.35, length * 0.12) * side;
    const cx = mx - (dy / length) * bend;
    const cy = my + (dx / length) * bend;
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", `M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`);
    path.setAttribute("class", `link ${strong ? "link-strong" : "link-weak"}${faint ? " is-faint" : ""}`);
    svg.append(path);
  });
  return layer;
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
    for (const cell of clues) cell.classList.remove("is-hint-clue", "is-hint-clue-past");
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
    // 단위와 강조 칸은 같은 역할·같은 그룹끼리 칸 집합으로 합쳐, 집합의 바깥 변에만 테두리를 그린다
    // (행·열·상자가 겹치거나 강조 칸이 이어져도 안쪽 선이 여러 겹 생기지 않는다). 칸마다 하나씩 그리고
    // 이웃이 집합 밖인 변만 --edge-*를 1로 둔다(css/game.css .hint-overlay .house·.frame ::after)
    /** @type {Map<string, { cls: string, group?: string, cells: Set<number> }>} */
    const regions = new Map();
    const regionOf = (
      /** @type {string} */ key,
      /** @type {string} */ cls,
      /** @type {string | undefined} */ group
    ) => {
      const r = regions.get(key) ?? { cls, group, cells: new Set() };
      regions.set(key, r);
      return r;
    };
    const primary = visual.units.find(unit => unit.role !== "cover");
    for (const { unit, role, group } of visual.units) {
      const kind = role === "cover" ? "cover" : "base";
      const r = regionOf(
        `house:${kind}:${group ?? ""}`,
        `house house-${role}${primary && primary.role === role && primary.group === group ? " is-primary" : ""}`,
        group
      );
      for (const c of UNITS[unit]) r.cells.add(c);
    }
    for (const { cell, role, group, faint } of visual.cells) {
      if (role === "clue") {
        const clue = cells[cell];
        if (clue) {
          clue.classList.add("is-hint-clue");
          clue.classList.toggle("is-hint-clue-past", Boolean(faint));
          clues.push(clue);
        }
        continue;
      }
      const r = regionOf(`frame:${role}:${group ?? ""}`, `frame frame-${role}`, group);
      r.cells.add(cell);
    }
    // 그룹 글자 자리: 그 그룹 칸 중 지금 숫자가 보이지 않는 후보 자리(3×3) 하나 — 후보·메모·채운 숫자를 가리지 않게.
    // 빈 자리가 하나도 없을 때만 칸 뒤의 큰 옅은 글자로(후보 밑에 깔린다)
    const ghostMarks = new Map(/** @type {Array<[number, Visual["cands"]]>} */ ([]));
    for (const mark of visual.cands) ghostMarks.set(mark.cell, [...(ghostMarks.get(mark.cell) ?? []), mark]);
    /** 칸에 지금 보이는 숫자 자리(비트 0~8). 채운 칸은 가운데 큰 숫자가 십자 자리(2·4·5·6·8)를 덮는다 */
    const occupied = (/** @type {number} */ cell) => {
      const gone = removed?.get(cell) ?? 0;
      const marks = level === "full" ? ghostMarks.get(cell) : undefined;
      if (marks) {
        if (marks.some(mark => mark.role === "place")) return 0b111111111;
        const base =
          marks.some(mark => mark.role === "blocked") && playerNotes?.[cell] ? playerNotes[cell] : cands[cell];
        return marks.reduce((m, mark) => m | (1 << (mark.digit - 1)), base | gone);
      }
      const filled = !cells[cell]?.querySelector(".cell-notes") && Boolean(cells[cell]?.textContent?.trim());
      return filled ? 0b010111010 : (playerNotes?.[cell] ?? 0) | gone;
    };
    const SLOT_ORDER = [9, 7, 3, 1, 8, 6, 4, 2, 5];
    /** @param {Set<number>} set @returns {{ cell: number, digit?: number }} digit 없으면 큰 옅은 글자 */
    const badgeSpot = set => {
      const order = [...set].sort((a, b) => b - a);
      for (const cell of order) {
        const busy = occupied(cell);
        const digit = SLOT_ORDER.find(d => !(busy & (1 << (d - 1))));
        if (digit) return { cell, digit };
      }
      return { cell: order[0] };
    };
    for (const { cls, group, cells: set } of regions.values()) {
      const badge = group ? badgeSpot(set) : undefined;
      const outside = (/** @type {number} */ r, /** @type {number} */ c) =>
        r < 0 || r > 8 || c < 0 || c > 8 || !set.has(r * 9 + c);
      for (const cell of set) {
        const row = rowOf(cell);
        const col = colOf(cell);
        const node = el("div", { class: cls, "data-group": group });
        node.style.setProperty("--edge-t", outside(row - 1, col) ? "1" : "0");
        node.style.setProperty("--edge-r", outside(row, col + 1) ? "1" : "0");
        node.style.setProperty("--edge-b", outside(row + 1, col) ? "1" : "0");
        node.style.setProperty("--edge-l", outside(row, col - 1) ? "1" : "0");
        add(node, row, col);
        if (badge && cell === badge.cell) {
          const tag = el("span", { class: badge.digit ? "group-badge" : "group-badge is-watermark", text: group });
          if (badge.digit) {
            tag.style.setProperty("--slot-x", String((badge.digit - 1) % 3));
            tag.style.setProperty("--slot-y", String(Math.floor((badge.digit - 1) / 3)));
          }
          node.append(tag);
        }
      }
    }
    if (level === "region") return new Set();
    // 링크 선은 후보 숫자 밑(먼저 붙인다)
    if (visual.links.length) root.append(linkLayer(visual.links));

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
