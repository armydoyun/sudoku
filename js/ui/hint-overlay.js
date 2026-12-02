// 힌트 그림: 판 위에 겹친 SVG(클릭은 아래 칸으로 통과). 좌표는 칸 단위(viewBox 0 0 9 9).
// 하우스 외곽선 · 근거 칸 테두리 · 흐린 후보 · 근거/지울/넣을 후보 · 강한(실선)/약한(점선) 링크 · 묶음 A–D.
// 색은 css/game.css의 .hint-overlay 규칙(토큰 --hint-*)이 정한다.

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 */
const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

const rowOf = (/** @type {number} */ c) => Math.floor(c / 9);
const colOf = (/** @type {number} */ c) => c % 9;

/** 칸 안 후보 자리(메모 격자와 같다: 1은 왼쪽 위, 9는 오른쪽 아래) */
const candPos = (/** @type {number} */ cell, /** @type {number} */ d) => ({
  x: colOf(cell) + (((d - 1) % 3) * 2 + 1) / 6,
  y: rowOf(cell) + (Math.floor((d - 1) / 3) * 2 + 1) / 6,
});

const R = 0.11; // 후보 동그라미 반지름(근거 칸 테두리에 닿지 않게)

/** 단위 → 사각형 */
const unitRect = (/** @type {number} */ u) => {
  if (u < 9) return { x: 0, y: u, width: 9, height: 1 };
  if (u < 18) return { x: u - 9, y: 0, width: 1, height: 9 };
  const b = u - 18;
  return { x: (b % 3) * 3, y: Math.floor(b / 3) * 3, width: 3, height: 3 };
};

/**
 * @typedef {import("../core/logic/step.js").Visual} Visual
 * @typedef {"region" | "full"} Level  region: 하우스와 근거 칸 외곽선만(어디를 볼지) · full: 후보·링크까지 전부
 */

/** @param {HTMLElement} host 판을 감싼 요소(.board-wrap) */
export const createOverlay = host => {
  const root = /** @type {SVGSVGElement} */ (
    /** @type {unknown} */ (
      svg("svg", { class: "hint-overlay", viewBox: "0 0 9 9", preserveAspectRatio: "none", "aria-hidden": "true" })
    )
  );
  host.append(root);

  const clear = () => root.replaceChildren();

  /**
   * @param {{ visual: Visual, cands: number[], level: Level, target?: number }} scene
   * @returns {Set<number>} 흐린 후보를 그린 칸(그 칸의 내 메모는 화면에서 잠시 가린다)
   */
  const draw = ({ visual, cands, level, target }) => {
    clear();
    const houses = svg("g", { class: "hint-houses" });
    const orderedUnits = [
      ...visual.units.filter(u => u.role === "cover"),
      ...visual.units.filter(u => u.role !== "cover"),
    ];
    const badges = svg("g", { class: "hint-badges" });
    /** @param {number} x @param {number} y @param {import("../core/logic/step.js").VisualGroup} group */
    const addBadge = (x, y, group) => {
      const badge = svg("g", { class: "group-badge", "data-group": group, transform: `translate(${x} ${y})` });
      const label = svg("text", { x: 0, y: 0 });
      label.textContent = group;
      badge.append(svg("rect", { x: -0.16, y: -0.16, width: 0.32, height: 0.32, rx: 0.06 }), label);
      badges.append(badge);
    };
    for (const { unit, role, group } of orderedUnits) {
      const { x, y, width, height } = unitRect(unit);
      const inset = 0.055;
      houses.append(
        svg("rect", {
          x: x + inset,
          y: y + inset,
          width: width - inset * 2,
          height: height - inset * 2,
          rx: 0.08,
          class: `house house-${role}`,
          "data-group": group ?? "",
        })
      );
      if (group) addBadge(x + 0.46, y + inset, group);
    }
    root.append(houses);

    const frames = svg("g", { class: "hint-frames" });
    const framed = [...visual.cells];
    if (target !== undefined && !framed.some(c => c.cell === target)) framed.push({ cell: target, role: "pivot" });
    for (const { cell, role, group } of framed) {
      const x = colOf(cell) + 0.06;
      const y = rowOf(cell) + 0.06;
      const attrs = { transform: `translate(${x} ${y})`, "data-group": group ?? "" };
      frames.append(
        svg("rect", { ...attrs, x: 0, y: 0, width: 0.88, height: 0.88, rx: 0.06, class: `frame frame-${role}` })
      );
      if (role !== "b") {
        frames.append(
          svg("path", {
            ...attrs,
            class: `frame-corners frame-${role}`,
            d: "M0 .19 V.06 Q0 0 .06 0 H.19 M.69 0 H.82 Q.88 0 .88 .06 V.19 M.88 .69 V.82 Q.88 .88 .82 .88 H.69 M.19 .88 H.06 Q0 .88 0 .82 V.69",
          })
        );
      }
      if (group) addBadge(x, y, group);
    }
    root.append(frames, badges);
    /** @type {Set<number>} */
    const ghosted = new Set();
    if (level === "region") return ghosted;

    // 흐린 후보: 그림에 나오는 칸의 후보 전부(메모를 안 쓰는 사람도 근거를 볼 수 있게)
    for (const c of [...visual.cells.map(x => x.cell), ...visual.cands.map(x => x.cell)]) ghosted.add(c);
    const ghosts = svg("g", { class: "hint-ghosts" });
    const marked = new Map(visual.cands.map(c => [c.cell * 10 + c.digit, c.role]));
    for (const cell of ghosted) {
      for (let d = 1; d <= 9; d++) {
        if (!(cands[cell] & (1 << (d - 1))) || marked.has(cell * 10 + d)) continue;
        const { x, y } = candPos(cell, d);
        const t = svg("text", { x, y, class: "ghost" });
        t.textContent = String(d);
        ghosts.append(t);
      }
    }
    root.append(ghosts);

    // 링크: 후보 동그라미 가장자리에서 가장자리까지
    const links = svg("g", { class: "hint-links" });
    for (const { from, to, strong } of visual.links) {
      const a = candPos(...from);
      const b = candPos(...to);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      links.append(
        svg("line", {
          x1: a.x + ux * R,
          y1: a.y + uy * R,
          x2: b.x - ux * R,
          y2: b.y - uy * R,
          class: strong ? "link link-strong" : "link link-weak",
        })
      );
    }
    root.append(links);

    // 같은 묶음의 후보는 셀 테두리 색을 이어받는다.
    const cellGroups = new Map(visual.cells.map(mark => [mark.cell, mark.group]));
    // 표시한 후보
    const marks = svg("g", { class: "hint-marks" });
    for (const { cell, digit, role, group } of visual.cands) {
      if (role === "place") {
        const t = svg("text", { x: colOf(cell) + 0.5, y: rowOf(cell) + 0.53, class: "place" });
        t.textContent = String(digit);
        marks.append(t);
        continue;
      }
      const { x, y } = candPos(cell, digit);
      if (role !== "off") {
        marks.append(
          svg("circle", {
            cx: x,
            cy: y,
            r: R,
            class: `mark mark-${role}`,
            "data-group": group ?? cellGroups.get(cell) ?? "",
          })
        );
      }
      const t = svg("text", { x, y, class: `mark-digit mark-digit-${role}` });
      t.textContent = String(digit);
      marks.append(t);
      if (role === "off") marks.append(svg("line", { x1: x - R, y1: y + R, x2: x + R, y2: y - R, class: "strike" }));
    }
    root.append(marks, badges);
    return ghosted;
  };

  return { draw, clear };
};
