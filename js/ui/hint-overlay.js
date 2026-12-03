// 실제 보드 그리드에 하우스, 셀, 후보를 절대 위치 그리드 항목으로 올린다.
import { UNITS, colOf, rowOf } from "../core/logic/grid.js";
import { el } from "./dom.js";
import { boardLinesOf } from "./board-lines.js";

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

/** @typedef {{ cells: Set<number>, kind: "base" | "cover" | "cell" | "pivot", role?: string, group?: string }} Outline */

/**
 * 칸들을 상하좌우로 붙어 있는 묶음으로 나눈다(same: 같은 묶음이 될 수 있는 두 칸인가)
 * @param {number[]} list @param {(a: number, b: number) => boolean} same
 * @returns {number[][]}
 */
const components = (list, same) => {
  const left = new Set(list);
  /** @type {number[][]} */
  const parts = [];
  for (const start of list) {
    if (!left.has(start)) continue;
    left.delete(start);
    const part = [start];
    for (let i = 0; i < part.length; i++) {
      const c = part[i];
      const near = [c - 9, c + 9, colOf(c) > 0 ? c - 1 : -1, colOf(c) < 8 ? c + 1 : -1];
      for (const n of near)
        if (left.has(n) && same(c, n)) {
          left.delete(n);
          part.push(n);
        }
    }
    parts.push(part);
  }
  return parts;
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
    drawn = null;
    boardLinesOf(board)?.setHint(null);
    board.classList.remove("has-hint");
  };

  /** @type {{ layer: HTMLElement, outlines: Outline[] } | null} 지금 그린 외곽선(판 크기가 바뀌면 다시 잰다) */
  let drawn = null;
  /** 외곽선을 실제 칸 픽셀 위치로 그린다 */
  const paintOutlines = () => {
    if (!drawn || !drawn.layer.isConnected) return;
    const { layer, outlines } = drawn;
    const box = layer.getBoundingClientRect();
    if (!box.width || !layer.offsetWidth) return;
    // 화면 좌표 → 이 레이어 안의 좌표(CSS zoom이 걸려 있어도 맞게: 화면 크기 ÷ 배치 크기로 나눈다)
    const scale = box.width / layer.offsetWidth;
    const width = box.width / scale;
    const height = box.height / scale;
    // 칸의 테두리 상자(오른쪽·아래 구분선 포함)는 판을 빈틈없이 덮는다 → 열·행 시작 좌표(xs·ys).
    // 경계는 기기 픽셀에 직접 맞춘다(crispEdges가 따로 반올림하면 판 테두리와 1픽셀 어긋날 수 있다).
    // 칸 안쪽 면의 끝은 늘 안쪽으로(위·왼쪽은 올림, 아래·오른쪽은 내림) — 반 픽셀에 걸려도 판 테두리·칸 구분선을 덮지 않게
    const dpr = devicePixelRatio || 1;
    const originX = box.left;
    const originY = box.top;
    /** @param {number} at 화면 좌표 @param {number} origin 레이어 시작 @param {(n: number) => number} snap */
    const local = (at, origin, snap) => (snap(at * dpr) / dpr - origin) / scale;
    const xs = [
      ...[...Array(9).keys()].map(c => local(cells[c].getBoundingClientRect().left, originX, Math.ceil)),
      local(box.right, originX, Math.floor),
    ];
    const ys = [
      ...[...Array(9).keys()].map(r => local(cells[r * 9].getBoundingClientRect().top, originY, Math.ceil)),
      local(box.bottom, originY, Math.floor),
    ];
    // 칸 안쪽 면의 오른쪽·아래 끝(그 칸의 구분선 바로 앞). 외곽선은 이 안쪽 면에만 그려 칸 구분선을 덮지 않는다
    const innerEdge = (/** @type {Element} */ cell, /** @type {"right" | "bottom"} */ side) => {
      const r = cell.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(cell)[side === "right" ? "borderRightWidth" : "borderBottomWidth"]) || 0;
      return r[side] - line * scale;
    };
    const xr = [...Array(9).keys()].map(c => local(innerEdge(cells[c], "right"), originX, Math.floor));
    const yb = [...Array(9).keys()].map(r => local(innerEdge(cells[r * 9], "bottom"), originY, Math.floor));
    const boardBorder = parseFloat(getComputedStyle(board).getPropertyValue("--board-border")) || 2;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("shape-rendering", "crispEdges");
    // 테두리는 선이 아니라 기기 픽셀에 맞춘 사각형 띠로 칠한다(선을 영역 모양으로 잘라내면 잘린 가장자리가
    // 부드럽게 처리되어 판 테두리로 1픽셀 번질 수 있다). 칸마다 이웃이 집합 밖인 변의 안쪽에 띠,
    // 안쪽으로 꺾이는 모서리(두 이웃은 집합 안, 대각선 칸은 밖)에는 작은 정사각형. 점선은 띠를 잘라 만든다
    const px = 1 / dpr / scale;
    const snapLen = (/** @type {number} */ n) => Math.max(1, Math.round(n * dpr * scale)) * px;
    for (const { cells: set, kind, role, group } of outlines) {
      if (role === "pattern") continue;
      const w = snapLen(kind === "cell" ? 2 : boardBorder);
      const dashed = kind === "cover";
      const [dash, gap] = [snapLen(6), snapLen(4)];
      const has = (/** @type {number} */ r, /** @type {number} */ c) =>
        r >= 0 && r <= 8 && c >= 0 && c <= 8 && set.has(r * 9 + c);
      /** @type {Array<[number, number, number, number]>} */
      const bands = [];
      /** 가로·세로 띠(점선이면 잘라서) @param {number} x @param {number} y @param {number} bw @param {number} bh */
      const band = (x, y, bw, bh) => {
        if (!dashed) return void bands.push([x, y, bw, bh]);
        const along = bw >= bh;
        const length = along ? bw : bh;
        for (let at = 0; at < length; at += dash + gap) {
          const seg = Math.min(dash, length - at);
          bands.push(along ? [x + at, y, seg, bh] : [x, y + at, bw, seg]);
        }
      };
      for (const c of set) {
        const [r, k] = [rowOf(c), colOf(c)];
        // 칸 안쪽 면(x0~x1, y0~y1). 이웃도 집합 안이면 그쪽 구분선을 건너 이웃 칸 시작(xs·ys)까지 이어 그린다
        const [x0, x1, y0, y1] = [xs[k], xr[k], ys[r], yb[r]];
        const xEnd = has(r, k + 1) ? xs[k + 1] : x1;
        const yEnd = has(r + 1, k) ? ys[r + 1] : y1;
        if (!has(r - 1, k)) band(x0, y0, xEnd - x0, w);
        if (!has(r + 1, k)) band(x0, y1 - w, xEnd - x0, w);
        if (!has(r, k - 1)) band(x0, y0, w, yEnd - y0);
        if (!has(r, k + 1)) band(x1 - w, y0, w, yEnd - y0);
        // 안쪽으로 꺾이는 모서리(두 이웃은 집합 안, 대각선 칸은 밖): 모서리의 작은 정사각형 + 오른쪽·아래로 이어지는 구분선 구간
        if (!dashed)
          for (const [dr, dc] of [
            [-1, -1],
            [-1, 1],
            [1, -1],
            [1, 1],
          ])
            if (has(r + dr, k) && has(r, k + dc) && !has(r + dr, k + dc)) {
              // 가로 팔은 세로 구분선만, 세로 팔은 가로 구분선만 건넌다(두 선이 만나는 칸은 선 색 그대로)
              const left = dc < 0 ? x0 : x1 - w;
              const top = dr < 0 ? y0 : y1 - w;
              bands.push([left, top, (dc < 0 ? x0 + w : xs[k + 1]) - left, w]);
              bands.push([left, top, w, (dr < 0 ? y0 + w : ys[r + 1]) - top]);
            }
      }
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", bands.map(([x, y, bw, bh]) => `M${x} ${y}h${bw}v${bh}h${-bw}Z`).join(""));
      path.setAttribute("class", `area-line area-line-${kind}${role ? ` area-line-${role}` : ""}`);
      if (group) path.setAttribute("data-group", group);
      svg.append(path);
    }
    layer.replaceChildren(svg);
  };
  new ResizeObserver(() => paintOutlines()).observe(board);
  /** @param {Outline[]} outlines */
  const areaLayer = outlines => {
    const layer = el("div", { class: "hint-areas" });
    layer.style.gridArea = "1 / 1 / span 9 / span 9";
    setGridEdges(layer, 8, 8);
    drawn = { layer, outlines };
    // 붙인 다음 프레임이 아니라 바로 잰다(판은 이미 그려져 있다)
    queueMicrotask(paintOutlines);
    return layer;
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
    // ---- 단위·강조 칸 ----
    // 바탕은 칸마다 HTML 요소(칸 배경과 같은 렌더링), 외곽선은 실제 칸 픽셀 위치로 그린 SVG 하나(가로·세로 선뿐이라
    // 안티에일리어싱 없이 crispEdges — CSS 테두리처럼 기기 픽셀에 맞는다).
    // 규칙: 테두리는 한 겹만 — 단위(영역)만 외곽선을 갖고, 그 안의 강조 칸은 테두리 없이 진한 바탕.
    //   단위는 같은 역할·같은 그룹끼리, 서로 겹치는 것만 합친다(행+열+상자 → 외곽선 하나, 나란한 두 행은 따로).
    //   근거 단위와 덮개(지우는 쪽) 단위가 겹치는 칸은 두 색 사선 줄무늬. 덮개는 점선 외곽선.
    //   단위 밖의 강조 칸은 같은 역할·같은 그룹끼리 붙어 있는 칸을 묶어 외곽선 하나.
    /** @type {Array<{ cells: Set<number>, cover: boolean, group?: string, unitKind?: number }>} */
    const unitAreas = [];
    for (const { unit, role, group } of visual.units) {
      const cover = role === "cover";
      const set = new Set(UNITS[unit]);
      // 같은 역할·그룹이면서 이 단위와 겹치는 영역들을 하나로
      const touching = unitAreas.filter(
        a => a.cover === cover && a.group === group && [...set].some(c => a.cells.has(c))
      );
      for (const a of touching) {
        for (const c of a.cells) set.add(c);
        unitAreas.splice(unitAreas.indexOf(a), 1);
      }
      unitAreas.push({ cells: set, cover, group });
    }
    const baseCells = new Set(unitAreas.filter(a => !a.cover).flatMap(a => [...a.cells]));
    const coverCells = new Set(unitAreas.filter(a => a.cover).flatMap(a => [...a.cells]));
    const baseGroup = new Map(unitAreas.filter(a => !a.cover).flatMap(a => [...a.cells].map(c => [c, a.group])));
    /** @type {Map<number, { role: string, group?: string }>} */
    const frames = new Map();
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
      frames.set(cell, { role, group });
    }
    const inArea = (/** @type {number} */ c) => baseCells.has(c) || coverCells.has(c);
    // 바탕(선 그리기가 붙은 판은 같은 좌표의 SVG로 — js/ui/board-lines.js)
    const lines = boardLinesOf(board);
    /** @type {Array<{ cell: number, cls: string, group?: string }>} */
    const fills = [];
    for (const cell of new Set([...baseCells, ...coverCells, ...frames.keys()])) {
      const frame = frames.get(cell);
      const cls = [
        "area",
        baseCells.has(cell) ? "area-base" : "",
        coverCells.has(cell) ? "area-cover" : "",
        frame ? `area-cell area-cell-${frame.role}` : "",
        frame && inArea(cell) ? "is-inside" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const group = frame?.group ?? baseGroup.get(cell);
      if (lines) fills.push({ cell, cls, group });
      else add(el("div", { class: cls, "data-group": group }), rowOf(cell), colOf(cell));
    }
    // 외곽선: 단위 영역 + 단위 밖 강조 칸 묶음
    /** @type {Outline[]} */
    const outlines = unitAreas.map(a => ({ cells: a.cells, kind: a.cover ? "cover" : "base", group: a.group }));
    const loose = [...frames].filter(([c]) => !inArea(c));
    for (const part of components(
      loose.map(([c]) => c),
      (a, b) => frames.get(a)?.role === frames.get(b)?.role && frames.get(a)?.group === frames.get(b)?.group
    )) {
      const { role, group } = /** @type {{ role: string, group?: string }} */ (frames.get(part[0]));
      outlines.push({ cells: new Set(part), kind: role === "pivot" ? "pivot" : "cell", role, group });
    }
    if (lines) {
      const fillHost = el("div", { class: "hint-fills" });
      fillHost.style.gridArea = "1 / 1 / span 9 / span 9";
      setGridEdges(fillHost, 8, 8);
      fillHost.append(document.createElementNS(SVG, "svg"));
      root.prepend(fillHost);
      lines.setHint({ fills, outlines, fillHost });
    } else if (outlines.length) root.append(areaLayer(outlines));
    // 그룹 글자: 그룹 칸이 붙어 있는 묶음마다 하나(단위에 붙은 그룹은 그 영역마다 하나)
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
    /** @param {number[]} part @returns {{ cell: number, digit?: number }} digit 없으면 큰 옅은 글자 */
    const badgeSpot = part => {
      const order = [...part].sort((a, b) => b - a);
      for (const cell of order) {
        const busy = occupied(cell);
        const digit = SLOT_ORDER.find(d => !(busy & (1 << (d - 1))));
        if (digit) return { cell, digit };
      }
      return { cell: order[0] };
    };
    /** @type {Array<{ group: string, part: number[] }>} */
    const badges = [];
    const grouped = [...frames].filter(([, f]) => f.group).map(([c]) => c);
    for (const part of components(grouped, (a, b) => frames.get(a)?.group === frames.get(b)?.group))
      badges.push({ group: /** @type {string} */ (frames.get(part[0])?.group), part });
    for (const a of unitAreas) if (a.group) badges.push({ group: a.group, part: [...a.cells] });
    for (const { group, part } of badges) {
      const spot = badgeSpot(part);
      const tag = el("span", { class: spot.digit ? "group-badge" : "group-badge is-watermark", text: group });
      if (spot.digit) {
        tag.style.setProperty("--slot-x", String((spot.digit - 1) % 3));
        tag.style.setProperty("--slot-y", String(Math.floor((spot.digit - 1) / 3)));
      }
      add(el("div", { class: "badge-slot", "data-group": group }, tag), rowOf(spot.cell), colOf(spot.cell));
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
