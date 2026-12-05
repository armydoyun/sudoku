// 판 테두리·구분선·힌트 외곽선은 판 위 SVG 한 장에 같은 정수 기기 픽셀 좌표로 그린다.
// 강조 바탕(색·줄무늬)은 같은 좌표를 써서 판 안쪽 SVG에 그린다. CSS 테두리 두께는 배치에 쓴다.
import { colOf, rowOf } from "../core/logic/grid.js";

const SVG = "http://www.w3.org/2000/svg";

/** @typedef {{ cells: Set<number>, kind: "base" | "cover" | "cell" | "pivot", role?: string, group?: string }} Outline */
/** @typedef {{ cell: number, cls: string, group?: string }} Fill */

/** 줄무늬 무늬 id(한 문서에 판이 여럿이어도 겹치지 않게) */
let stripeSeq = 0;

/** @typedef {{ fills: Fill[], outlines: Outline[], fillSvg?: SVGSVGElement, links?: SVGSVGElement }} Hint */
/** @typedef {{ cells: [number, number], rect: [number, number, number, number] }} OutlineBridge */

/**
 * 판의 기하(기기 픽셀 정수): 판 바깥(x0~x1·y0~y1), 테두리 두께, 칸 경계 X[0..9]·Y[0..9],
 * 경계 i의 구분선 두께 lw[i](구분선은 경계 바로 앞 칸 안쪽 [X[i]-lw, X[i]) — 지금 CSS와 같은 자리)
 * @param {HTMLElement} board
 */
const geometry = board => {
  const dpr = devicePixelRatio || 1;
  const r = board.getBoundingClientRect();
  const style = getComputedStyle(board);
  const bb = parseFloat(style.getPropertyValue("--board-border")) || 2;
  const line = parseFloat(style.getPropertyValue("--border-w")) || 1;
  const scale = board.offsetWidth ? r.width / board.offsetWidth : 1;
  const px = (/** @type {number} */ css) => Math.max(1, Math.round(css * scale * dpr));
  const [x0, x1, y0, y1] = [r.left, r.right, r.top, r.bottom].map(v => Math.round(v * dpr));
  const BW = px(bb);
  const LW = px(line);
  const split = (/** @type {number} */ a, /** @type {number} */ b) =>
    [...Array(10).keys()].map(i => Math.round(a + ((b - a) * i) / 9));
  const X = split(x0 + BW, x1 - BW);
  const Y = split(y0 + BW, y1 - BW);
  const lw = [...Array(10).keys()].map(i => (i === 0 || i === 9 ? 0 : i % 3 === 0 ? BW : LW));
  return {
    dpr,
    scale,
    x0,
    x1,
    y0,
    y1,
    BW,
    OW: px(2),
    X,
    Y,
    lw,
    radius: Math.round((parseFloat(style.borderTopLeftRadius) || 0) * scale * dpr),
  };
};

/** 칸 k의 안쪽 면(구분선 제외): [X[k], X[k+1]-lw[k+1]) */
const inner = (/** @type {number[]} */ E, /** @type {number[]} */ lw, /** @type {number} */ k) => [
  E[k],
  E[k + 1] - lw[k + 1],
];

/** 기기 픽셀 사각형을 SVG 경로의 조각으로 바꾼다. @param {Array<[number, number, number, number]>} rects */
const rectsPath = rects =>
  rects
    .filter(([a, b, c, d]) => c > a && d > b)
    .map(([a, b, c, d]) => `M${a} ${b}H${c}V${d}H${a}Z`)
    .join("");

/**
 * 판 안의 SVG를 기기 픽셀 좌표계로: viewBox를 자신이 화면에 놓인 자리(기기 픽셀로 반올림)로 맞춘다 → 판의 X·Y를 그대로 쓴다
 * @param {SVGSVGElement} svg @param {{ dpr: number }} g
 * @returns {[number, number]} 왼쪽 위(기기 픽셀)
 */
const fitViewBox = (svg, { dpr }) => {
  const { left, right, top, bottom } = svg.getBoundingClientRect();
  const [x0, x1, y0, y1] = [left, right, top, bottom].map(v => Math.round(v * dpr));
  svg.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  svg.setAttribute("preserveAspectRatio", "none");
  return [x0, y0];
};

/** 칸 바탕 조각에 옮겨 다는 칸의 상태 class(색은 css/game.css .cell-fill) */
const FILL_STATES = ["is-peer", "is-same", "is-selected", "is-head", "is-error", "is-hint-clue", "is-hint-clue-past"];

/**
 * 사각형 테두리 띠 네 개(바깥 [a,b]~[c,d], 두께 w). 점선이면 띠마다 dash·gap으로 자른다
 * @param {[number, number, number, number]} box @param {number} w @param {[number, number] | null} dashed
 * @returns {Array<[number, number, number, number]>}
 */
const ringRects = ([a, b, c, d], w, dashed) => {
  /** @type {Array<[number, number, number, number]>} */
  const sides = [
    [a, b, c, b + w],
    [a, d - w, c, d],
    [a, b + w, a + w, d - w],
    [c - w, b + w, c, d - w],
  ];
  if (!dashed) return sides;
  const [dash, gap] = dashed;
  return sides.flatMap(([x0, y0, x1, y1]) => {
    const along = x1 - x0 >= y1 - y0;
    const [from, to] = along ? [x0, x1] : [y0, y1];
    /** @type {Array<[number, number, number, number]>} */
    const out = [];
    for (let at = from; at < to; at += dash + gap)
      out.push(along ? [at, y0, Math.min(at + dash, to), y1] : [x0, at, x1, Math.min(at + dash, to)]);
    return out;
  });
};

/**
 * @param {HTMLElement} board 판(.board)
 * @param {HTMLElement} host 판을 감싼 .board-wrap
 */
export const createBoardLines = (board, host) => {
  const top = document.createElementNS(SVG, "svg");
  top.setAttribute("class", "board-lines");
  top.setAttribute("aria-hidden", "true");
  top.setAttribute("preserveAspectRatio", "none");
  // 덮개 카드보다 아래, overflow로 잘리는 판보다 위에 둔다.
  board.after(top);
  /** @type {Hint | null} */
  let hint = null;
  /** @type {{ cells: Set<number>, focusCells: Set<number>, layer: SVGGElement } | null} */
  let peek = null;
  /** @type {{ dim: SVGPathElement, bridges: OutlineBridge[] }[]} */
  const outlineBridges = [];

  /** @param {SVGElement} svg @param {string} cls @param {string} d @param {string} [group] */
  const pathOf = (svg, cls, d, group) => {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("class", cls);
    p.setAttribute("d", d);
    if (group) p.setAttribute("data-group", group);
    svg.append(p);
    return p;
  };
  /** SVG의 범위를 판 테두리 상자에 맞춘다. @param {ReturnType<typeof geometry>} g */
  const place = ({ dpr, x0, x1, y0, y1 }) => {
    const h = host.getBoundingClientRect();
    const scale = host.offsetWidth ? h.width / host.offsetWidth : 1;
    const width = x1 - x0;
    const height = y1 - y0;
    Object.assign(top.style, {
      left: `${(x0 / dpr - h.left) / scale}px`,
      top: `${(y0 / dpr - h.top) / scale}px`,
      width: `${width / dpr / scale}px`,
      height: `${height / dpr / scale}px`,
    });
    top.setAttribute("viewBox", `${x0} ${y0} ${width} ${height}`);
  };

  const paint = () => {
    if (!board.isConnected || !board.offsetWidth) return;
    const g = geometry(board);
    place(g);
    top.replaceChildren();
    outlineBridges.length = 0;
    // 그리는 순서: 칸 구분선 → 강조 외곽선(같은 영역의 칸 사이 구분선을 건너 끊기지 않게) → 고른 칸 테두리 → 판 테두리(둥근 안쪽 모서리가
    // 칸 안쪽 면에 1px 들어와도 외곽선이 덮지 않게) → 링크 선(판 테두리·구분선 위)
    const { x0: ax, x1: bx, y0: ay, y1: by, radius: R, X, Y } = g;
    const [ix, jx, iy, jy] = [X[0], X[9], Y[0], Y[9]];
    const r2 = Math.max(0, R - g.BW);
    const ring =
      `M${ax + R} ${ay}H${bx - R}A${R} ${R} 0 0 1 ${bx} ${ay + R}V${by - R}A${R} ${R} 0 0 1 ${bx - R} ${by}H${ax + R}A${R} ${R} 0 0 1 ${ax} ${by - R}V${ay + R}A${R} ${R} 0 0 1 ${ax + R} ${ay}Z` +
      `M${ix + r2} ${iy}A${r2} ${r2} 0 0 0 ${ix} ${iy + r2}V${jy - r2}A${r2} ${r2} 0 0 0 ${ix + r2} ${jy}H${jx - r2}A${r2} ${r2} 0 0 0 ${jx} ${jy - r2}V${iy + r2}A${r2} ${r2} 0 0 0 ${jx - r2} ${iy}Z`;
    const frame = pathOf(top, "board-frame", ring);
    frame.setAttribute("fill-rule", "evenodd");
    // 칸 구분선: 경계 i 바로 앞 [X[i]-lw, X[i]), 굵은 선(상자 경계)과 가는 선을 따로
    /** @type {Array<[number, number, number, number]>} */
    const thin = [];
    /** @type {Array<[number, number, number, number]>} */
    const thick = [];
    for (let i = 1; i < 9; i++) {
      const list = i % 3 === 0 ? thick : thin;
      list.push([g.X[i] - g.lw[i], g.Y[0], g.X[i], g.Y[9]]);
      list.push([g.X[0], g.Y[i] - g.lw[i], g.X[9], g.Y[i]]);
    }
    pathOf(top, "board-line", rectsPath(thin));
    pathOf(top, "board-line board-line-box", rectsPath(thick));
    if (hint) paintHint(g, hint);
    last = g;
    // 고른 칸 테두리와 판 테두리는 링크 선 아래(링크가 늘 맨 위)
    const links = top.querySelector(":scope > .hint-links");
    top.insertBefore(selection, links);
    paintPeek(g);
    top.insertBefore(frame, links);
    paintSelection();
    paintCells();
  };

  // 칸 바탕: 판 안 맨 아래 SVG. 칸(.cell)마다 상태 class를 단 사각형 하나, 색칠한 칸은 그 위에 색 한 겹
  const fillsSvg = document.createElementNS(SVG, "svg");
  fillsSvg.setAttribute("class", "board-fills");
  fillsSvg.setAttribute("aria-hidden", "true");
  board.prepend(fillsSvg);
  const paintCells = () => {
    fillsSvg.replaceChildren();
    const g = last;
    if (!g) return;
    fitViewBox(fillsSvg, g);
    // 판 바탕도 여기서(판 테두리 안쪽까지만) — CSS 배경은 소수 배율에서 테두리 밖으로 1px 비친다
    pathOf(fillsSvg, "board-surface", rectsPath([[g.X[0], g.Y[0], g.X[9], g.Y[9]]]));
    board.querySelectorAll(":scope > .cell, :scope > .quiz-board-row > .cell").forEach((node, index) => {
      const cell = /** @type {HTMLElement} */ (node);
      const states = FILL_STATES.filter(name => cell.classList.contains(name));
      const [k, r] = [colOf(index), rowOf(index)];
      const d = rectsPath([[g.X[k], g.Y[r], g.X[k + 1], g.Y[r + 1]]]);
      if (states.length) pathOf(fillsSvg, ["cell-fill", ...states].join(" "), d);
      const mark = cell.classList.contains("has-mark") && cell.style.getPropertyValue("--mark");
      if (mark) pathOf(fillsSvg, "cell-mark", d).style.fill = mark;
    });
  };

  // 고른 칸 테두리(.cell.is-selected): 칸 안쪽 면에서 1px 띄운 2px 띠. 판의 선과 같은 좌표라 배율에 상관없이
  // 선과의 간격이 네 변 모두 같다. 다중 선택은 기준 칸(.is-head)만 진하게 + 오른쪽 위 삼각 표식, 메모 모드는 점선
  const selection = document.createElementNS(SVG, "g");
  selection.setAttribute("class", "board-selection");
  /** @type {ReturnType<typeof geometry> | null} 마지막으로 그린 기하(고른 칸만 바뀌면 다시 재지 않는다) */
  let last = null;
  /** @param {ReturnType<typeof geometry>} g */
  const paintPeek = ({ X, Y, lw, OW }) => {
    const focused = peek?.focusCells;
    for (const { dim, bridges } of outlineBridges) {
      // 칸 안쪽의 흐림은 격자선을 피해 그린다. 구분선을 건넌 외곽선 조각만 같은 농도로 칠한다.
      dim.setAttribute(
        "d",
        focused
          ? rectsPath(bridges.filter(({ cells }) => cells.some(cell => !focused.has(cell))).map(({ rect }) => rect))
          : ""
      );
    }
    if (!peek) return null;
    const { cells, focusCells, layer } = peek;
    /** @type {Array<[number, number, number, number]>} */
    const dimmed = [];
    /** @type {Array<[number, number, number, number]>} */
    const fills = [];
    /** @type {Array<[number, number, number, number]>} */
    const borders = [];
    const has = (/** @type {number} */ row, /** @type {number} */ col) =>
      col >= 0 && col < 9 && cells.has(row * 9 + col);
    for (let cell = 0; cell < 81; cell++) {
      const [col, row] = [colOf(cell), rowOf(cell)];
      const [left, right] = inner(X, lw, col);
      const [top, bottom] = inner(Y, lw, row);
      if (!focusCells.has(cell)) dimmed.push([left, top, right, bottom]);
      if (!cells.has(cell)) continue;
      const above = has(row - 1, col);
      const below = has(row + 1, col);
      const before = has(row, col - 1);
      const after = has(row, col + 1);
      // 바탕은 묶음 내부의 구분선까지 채운다. 테두리는 칸의 안쪽 면에서만 그린다.
      fills.push([left, top, after ? X[col + 1] : right, bottom]);
      if (below) fills.push([left, bottom, after && has(row + 1, col + 1) ? X[col + 1] : right, Y[row + 1]]);
      if (!above) borders.push([left, top, right, top + OW]);
      if (!below) borders.push([left, bottom - OW, right, bottom]);
      if (!before) borders.push([left, top, left + OW, bottom]);
      if (!after) borders.push([right - OW, top, right, bottom]);
      if (above && before && !has(row - 1, col - 1)) borders.push([left, top, left + OW, top + OW]);
      if (above && after && !has(row - 1, col + 1)) borders.push([right - OW, top, right, top + OW]);
      if (below && before && !has(row + 1, col - 1)) borders.push([left, bottom - OW, left + OW, bottom]);
      if (below && after && !has(row + 1, col + 1)) borders.push([right - OW, bottom - OW, right, bottom]);
    }
    layer.replaceChildren();
    if (dimmed.length) pathOf(layer, "loc-peek-dim", rectsPath(dimmed));
    selection.after(layer);
    if (!fills.length) return null;
    const area = pathOf(layer, "loc-peek-fill", rectsPath(fills));
    pathOf(layer, "loc-peek-outline", rectsPath(borders));
    return area;
  };
  const paintSelection = () => {
    selection.replaceChildren();
    const g = last;
    if (!g) return;
    const inset = Math.max(1, Math.round(g.scale * g.dpr));
    const multi = board.classList.contains("is-multi-selected");
    const dashed = board.classList.contains("is-note-mode")
      ? /** @type {[number, number]} */ ([4, 3].map(n => Math.max(1, Math.round(n * g.scale * g.dpr))))
      : null;
    /** @type {Array<[number, number, number, number]>} */
    const strong = [];
    /** @type {Array<[number, number, number, number]>} */
    const faint = [];
    for (const cell of board.querySelectorAll(":scope > .cell.is-selected")) {
      const index = Number(/** @type {HTMLElement} */ (cell).dataset.index);
      const [k, r] = [colOf(index), rowOf(index)];
      const [x0, x1] = inner(g.X, g.lw, k);
      const [y0, y1] = inner(g.Y, g.lw, r);
      const box = /** @type {[number, number, number, number]} */ ([x0 + inset, y0 + inset, x1 - inset, y1 - inset]);
      const head = !multi || cell.classList.contains("is-head");
      (head ? strong : faint).push(...ringRects(box, head ? g.OW : inset, dashed));
      if (multi && head) {
        const size = Math.round(7 * g.scale * g.dpr);
        const p = pathOf(selection, "selection-head", `M${box[2] - size} ${box[1]}H${box[2]}V${box[1] + size}Z`);
        p.setAttribute("data-cell", String(index));
      }
    }
    if (strong.length) pathOf(selection, "selection-line", rectsPath(strong));
    if (faint.length) pathOf(selection, "selection-line is-faint", rectsPath(faint));
  };
  new MutationObserver(records => {
    if (!records.some(({ target }) => target === board || target.parentElement === board)) return;
    // 기하는 화면(뷰포트) 좌표다. 마지막으로 그린 뒤 페이지가 스크롤됐으면(모바일) 옛 좌표로 바탕을 그리면
    // 스크롤한 만큼 밀리므로 모두 다시 잰다. 그대로면 고른 칸·바탕만 다시 그린다
    const g = last && geometry(board);
    if (!g || !last || g.x0 !== last.x0 || g.y0 !== last.y0 || g.x1 !== last.x1 || g.y1 !== last.y1) paint();
    else {
      paintSelection();
      paintCells();
    }
  }).observe(board, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style"],
  });

  /**
   * 강조 외곽선(판 위)과 바탕(판 안)
   * @param {ReturnType<typeof geometry>} g
   * @param {Hint} hint
   */
  const paintHint = (g, { fills, outlines, fillSvg: under, links }) => {
    // 구분선은 바탕 위에 그리므로 바탕은 다음 칸의 시작점까지 채운다.
    if (under) {
      const [x0, y0] = fitViewBox(under, g);
      under.replaceChildren();
      // 근거 단위와 덮개 단위가 겹치는 칸: 두 색 사선 줄무늬
      const id = `hint-stripes-${++stripeSeq}`;
      const pattern = document.createElementNS(SVG, "pattern");
      pattern.setAttribute("id", id);
      pattern.setAttribute("patternUnits", "userSpaceOnUse");
      pattern.setAttribute("width", "8");
      pattern.setAttribute("height", "8");
      pattern.setAttribute("patternTransform", `translate(${x0} ${y0}) rotate(45) scale(${g.dpr * g.scale})`);
      for (const [x, ink, alpha] of /** @type {const} */ ([
        [0, "--hint-on", 18],
        [4, "--hint-two", 22],
      ])) {
        const stripe = document.createElementNS(SVG, "rect");
        stripe.setAttribute("x", String(x));
        stripe.setAttribute("width", "4");
        stripe.setAttribute("height", "8");
        stripe.style.fill = `color-mix(in srgb, var(${ink}) ${alpha}%, transparent)`;
        pattern.append(stripe);
      }
      const defs = document.createElementNS(SVG, "defs");
      defs.append(pattern);
      under.append(defs);
      for (const { cell, cls, group } of fills) {
        const [k, r] = [colOf(cell), rowOf(cell)];
        const p = pathOf(under, cls, rectsPath([[g.X[k], g.Y[r], g.X[k + 1], g.Y[r + 1]]]), group);
        p.setAttribute("data-cell", String(cell));
        if (cls.includes("area-base") && cls.includes("area-cover") && !cls.includes("area-cell"))
          p.style.fill = `url(#${id})`;
      }
    }
    // 외곽선은 칸 안쪽 면에 띠로 그려 같은 영역의 이웃 칸과 잇는다.
    for (const { cells: set, kind, role, group } of outlines) {
      // 무늬 칸은 바탕만. 그룹(A·B…)에 속한 칸은 그룹 색 외곽선으로 묶음을 보인다
      if (role === "pattern" && !group) continue;
      const w = kind === "cell" ? g.OW : g.BW;
      const dashed = kind === "cover";
      const [dash, gap] = [6, 4].map(n => Math.max(1, Math.round(n * g.scale * g.dpr)));
      const has = (/** @type {number} */ r, /** @type {number} */ c) =>
        r >= 0 && r <= 8 && c >= 0 && c <= 8 && set.has(r * 9 + c);
      /** @type {Array<[number, number, number, number]>} */
      const bands = [];
      /** @type {OutlineBridge[]} */
      const bridges = [];
      const band = (
        /** @type {number} */ a,
        /** @type {number} */ b,
        /** @type {number} */ c,
        /** @type {number} */ d
      ) => {
        if (!dashed) return void bands.push([a, b, c, d]);
        const along = c - a >= d - b;
        const [from, to] = along ? [a, c] : [b, d];
        for (let at = from; at < to; at += dash + gap)
          bands.push(along ? [at, b, Math.min(at + dash, to), d] : [a, at, c, Math.min(at + dash, to)]);
      };
      for (const c of set) {
        const start = bands.length;
        const [r, k] = [rowOf(c), colOf(c)];
        const [x0, x1] = inner(g.X, g.lw, k);
        const [y0, y1] = inner(g.Y, g.lw, r);
        const xEnd = has(r, k + 1) ? g.X[k + 1] : x1;
        const yEnd = has(r + 1, k) ? g.Y[r + 1] : y1;
        if (!has(r - 1, k)) band(x0, y0, xEnd, y0 + w);
        if (!has(r + 1, k)) band(x0, y1 - w, xEnd, y1);
        if (!has(r, k - 1)) band(x0, y0, x0 + w, yEnd);
        if (!has(r, k + 1)) band(x1 - w, y0, x1, yEnd);
        if (!dashed)
          for (const [dr, dc] of [
            [-1, -1],
            [-1, 1],
            [1, -1],
            [1, 1],
          ])
            if (has(r + dr, k) && has(r, k + dc) && !has(r + dr, k + dc)) {
              // 가로 팔은 세로 구분선만, 세로 팔은 가로 구분선만 건넌다(두 선이 만나는 칸은 선 색 그대로)
              const [xa, ya] = [dc < 0 ? x0 : x1 - w, dr < 0 ? y0 : y1 - w];
              bands.push([xa, ya, dc < 0 ? x0 + w : g.X[k + 1], ya + w]);
              bands.push([xa, ya, xa + w, dr < 0 ? y0 + w : g.Y[r + 1]]);
            }
        for (const [left, top, right, bottom] of bands.slice(start)) {
          if (right > x1) bridges.push({ cells: [c, c + 1], rect: [Math.max(left, x1), top, right, bottom] });
          if (bottom > y1) bridges.push({ cells: [c, c + 9], rect: [left, Math.max(top, y1), right, bottom] });
        }
      }
      const outline = document.createElementNS(SVG, "g");
      outline.setAttribute("class", `area-line area-line-${kind}${role ? ` area-line-${role}` : ""}`);
      if (group) outline.setAttribute("data-group", group);
      top.append(outline);
      pathOf(outline, "area-line-shape", rectsPath(bands));
      if (bridges.length) outlineBridges.push({ dim: pathOf(outline, "area-line-bridge-dim", ""), bridges });
    }
    // 링크 선(칸 한 변 = 1인 좌표): 판 테두리·구분선 위에 오도록 이 SVG의 맨 위, 칸 영역 X[0]~X[9]·Y[0]~Y[9]에 맞춘다
    if (links) {
      for (const [name, value] of [
        ["x", g.X[0]],
        ["y", g.Y[0]],
        ["width", g.X[9] - g.X[0]],
        ["height", g.Y[9] - g.Y[0]],
      ])
        links.setAttribute(String(name), String(value));
      top.append(links);
    }
  };

  new ResizeObserver((_, observer) => {
    if (board.isConnected) paint();
    else {
      observer.disconnect();
      removeEventListener("resize", paint);
    }
  }).observe(board);
  addEventListener("resize", paint);
  queueMicrotask(paint);
  return {
    /** @param {Set<number>} cells @param {string} ink @param {Iterable<number>} [candidateCells] */
    setPeek(cells, ink, candidateCells = []) {
      peek?.layer.remove();
      peek = null;
      const focusCells = new Set([...cells, ...candidateCells]);
      if (focusCells.size) {
        const layer = document.createElementNS(SVG, "g");
        layer.setAttribute("class", "loc-peek");
        if (ink) layer.style.setProperty("--peek-ink", ink);
        peek = { cells, focusCells, layer };
      }
      return last ? paintPeek(last) : null;
    },
    /** @param {Hint | null} next */
    setHint(next) {
      hint = next;
      paint();
    },
  };
};
