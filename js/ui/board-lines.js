// 판의 선을 한 곳에서 그린다(시험 중 — 판에 .is-drawn-lines가 있을 때만): 판 테두리·칸 구분선·힌트 강조 외곽선은 판 위
// SVG 한 장, 강조 바탕(색·줄무늬)은 판 안쪽 SVG 한 장. 모두 같은 기기 픽셀 좌표(정수)에서 계산하므로 선과 강조가
// 서로 겹치거나 틈이 생기지 않는다(CSS 테두리와 SVG를 섞으면 둘의 픽셀 맞춤이 달라 0.5~1px씩 어긋났다).
// 레이아웃은 그대로: CSS 테두리 두께는 남기고 색만 투명하게(css/game.css .board.is-drawn-lines).
import { colOf, rowOf } from "../core/logic/grid.js";

const SVG = "http://www.w3.org/2000/svg";

/** @typedef {{ cells: Set<number>, kind: "base" | "cover" | "cell" | "pivot", role?: string, group?: string }} Outline */
/** @typedef {{ cell: number, cls: string, group?: string }} Fill */

/** 줄무늬 무늬 id(한 문서에 판이 여럿이어도 겹치지 않게) */
let stripeSeq = 0;

/** @type {WeakMap<HTMLElement, { paint: () => void, setHint: (next: { fills: Fill[], outlines: Outline[], fillHost: HTMLElement } | null) => void }>} */
const instances = new WeakMap();

/** 이 판의 선 그리기(없으면 undefined — 판이 .is-drawn-lines가 아니면 예전 방식) */
export const boardLinesOf = (/** @type {HTMLElement} */ board) => instances.get(board);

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
    x0,
    x1,
    y0,
    y1,
    BW,
    LW,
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

/**
 * @param {HTMLElement} board 판(.board) — .is-drawn-lines를 붙인다
 * @param {HTMLElement} host 판을 감싼 상자(position: relative) — 판 위 SVG를 여기에 둔다(판은 overflow: hidden이라 테두리 위에 그릴 수 없다)
 */
export const createBoardLines = (board, host) => {
  board.classList.add("is-drawn-lines");
  const top = /** @type {SVGSVGElement} */ (document.createElementNS(SVG, "svg"));
  top.setAttribute("class", "board-lines");
  top.setAttribute("aria-hidden", "true");
  host.append(top);
  /** @type {{ fills: Fill[], outlines: Outline[], fillHost: HTMLElement } | null} */
  let hint = null;

  /** 기기 픽셀 사각형 → 이 SVG 좌표의 path 조각 */
  const rectsPath = (
    /** @type {SVGSVGElement} */ svg,
    /** @type {ReturnType<typeof geometry>} */ g,
    /** @type {Array<[number, number, number, number]>} */ rects
  ) => {
    const s = svg.getBoundingClientRect();
    const scale = svg.clientWidth ? s.width / svg.clientWidth : 1;
    const ox = Math.round(s.left * g.dpr);
    const oy = Math.round(s.top * g.dpr);
    const u = (/** @type {number} */ d) => d / g.dpr / scale;
    return rects
      .filter(([a, b, c, d]) => c > a && d > b)
      .map(([a, b, c, d]) => `M${u(a - ox)} ${u(b - oy)}H${u(c - ox)}V${u(d - oy)}H${u(a - ox)}Z`)
      .join("");
  };
  /** @param {SVGSVGElement} svg @param {string} cls @param {string} d @param {string} [group] */
  const pathOf = (svg, cls, d, group) => {
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("class", cls);
    p.setAttribute("d", d);
    if (group) p.setAttribute("data-group", group);
    svg.append(p);
    return p;
  };
  /** 판 위 SVG를 판의 테두리 상자에 맞추되, 시작점은 기기 픽셀 위에(그래야 정수 좌표의 선이 번지지 않는다) */
  const place = () => {
    const dpr = devicePixelRatio || 1;
    const h = host.getBoundingClientRect();
    const b = board.getBoundingClientRect();
    const scale = host.offsetWidth ? h.width / host.offsetWidth : 1;
    const left = Math.round(b.left * dpr) / dpr;
    const topAt = Math.round(b.top * dpr) / dpr;
    Object.assign(top.style, {
      left: `${(left - h.left) / scale}px`,
      top: `${(topAt - h.top) / scale}px`,
      width: `${(Math.round(b.right * dpr) / dpr - left) / scale}px`,
      height: `${(Math.round(b.bottom * dpr) / dpr - topAt) / scale}px`,
    });
  };

  const paint = () => {
    if (!board.isConnected || !board.offsetWidth) return;
    place();
    const g = geometry(board);
    top.replaceChildren();
    // 판 테두리(둥근 모서리): 바깥 둥근 사각형 − 안쪽 사각형
    const s = top.getBoundingClientRect();
    const scale = top.clientWidth ? s.width / top.clientWidth : 1;
    const u = (/** @type {number} */ d, /** @type {number} */ o) => (d - o) / g.dpr / scale;
    const [ox, oy] = [Math.round(s.left * g.dpr), Math.round(s.top * g.dpr)];
    const R = u(g.radius, 0);
    const [ax, bx, ay, by] = [u(g.x0, ox), u(g.x1, ox), u(g.y0, oy), u(g.y1, oy)];
    const [ix, jx, iy, jy] = [u(g.X[0], ox), u(g.X[9], ox), u(g.Y[0], oy), u(g.Y[9], oy)];
    const r2 = Math.max(0, R - u(g.BW, 0));
    const ring =
      `M${ax + R} ${ay}H${bx - R}A${R} ${R} 0 0 1 ${bx} ${ay + R}V${by - R}A${R} ${R} 0 0 1 ${bx - R} ${by}H${ax + R}A${R} ${R} 0 0 1 ${ax} ${by - R}V${ay + R}A${R} ${R} 0 0 1 ${ax + R} ${ay}Z` +
      `M${ix + r2} ${iy}A${r2} ${r2} 0 0 0 ${ix} ${iy + r2}V${jy - r2}A${r2} ${r2} 0 0 0 ${ix + r2} ${jy}H${jx - r2}A${r2} ${r2} 0 0 0 ${jx} ${jy - r2}V${iy + r2}A${r2} ${r2} 0 0 0 ${jx - r2} ${iy}Z`;
    pathOf(top, "board-frame", ring).setAttribute("fill-rule", "evenodd");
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
    pathOf(top, "board-line", rectsPath(top, g, thin));
    pathOf(top, "board-line board-line-box", rectsPath(top, g, thick));
    // 검사용: 그린 기기 픽셀 좌표(견본의 픽셀 검사가 읽는다)
    top.dataset.geometry = JSON.stringify({
      dpr: g.dpr,
      X: g.X,
      Y: g.Y,
      lw: g.lw,
      BW: g.BW,
      OW: g.OW,
      x0: g.x0,
      x1: g.x1,
      y0: g.y0,
      y1: g.y1,
    });
    if (hint) paintHint(g);
  };

  /** 강조 외곽선(판 위)과 바탕(판 안) @param {ReturnType<typeof geometry>} g */
  const paintHint = g => {
    if (!hint) return;
    // 바탕: 칸 안쪽 면을 칠한다(구분선은 위 SVG가 그 위에 그린다 → 바탕과 선 사이 틈이 없게 구분선 자리까지 칠해도 된다)
    const under = /** @type {SVGSVGElement} */ (hint.fillHost.querySelector("svg"));
    if (under) {
      under.replaceChildren();
      // 근거 단위와 덮개 단위가 겹치는 칸: 두 색 사선 줄무늬
      const id = `hint-stripes-${++stripeSeq}`;
      const pattern = document.createElementNS(SVG, "pattern");
      pattern.setAttribute("id", id);
      pattern.setAttribute("patternUnits", "userSpaceOnUse");
      pattern.setAttribute("width", "8");
      pattern.setAttribute("height", "8");
      pattern.setAttribute("patternTransform", "rotate(45)");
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
      for (const { cell, cls, group } of hint.fills) {
        const [k, r] = [colOf(cell), rowOf(cell)];
        const p = pathOf(under, cls, rectsPath(under, g, [[g.X[k], g.Y[r], g.X[k + 1], g.Y[r + 1]]]), group);
        if (cls.includes("area-base") && cls.includes("area-cover") && !cls.includes("area-cell"))
          p.style.fill = `url(#${id})`;
      }
    }
    // 외곽선: 칸 안쪽 면에 띠, 이웃이 집합 안이면 사이 구분선을 건너 이어 그린다. 안쪽으로 꺾이는 모서리는 작은 정사각형
    for (const { cells: set, kind, role, group } of hint.outlines) {
      if (role === "pattern") continue;
      const w = kind === "cell" ? g.OW : g.BW;
      const dashed = kind === "cover";
      const [dash, gap] = [Math.round(6 * g.dpr), Math.round(4 * g.dpr)];
      const has = (/** @type {number} */ r, /** @type {number} */ c) =>
        r >= 0 && r <= 8 && c >= 0 && c <= 8 && set.has(r * 9 + c);
      /** @type {Array<[number, number, number, number]>} */
      const bands = [];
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
      }
      pathOf(top, `area-line area-line-${kind}${role ? ` area-line-${role}` : ""}`, rectsPath(top, g, bands), group);
    }
  };

  new ResizeObserver(paint).observe(board);
  addEventListener("resize", paint);
  const api = {
    paint,
    /** @param {{ fills: Fill[], outlines: Outline[], fillHost: HTMLElement } | null} next */
    setHint(next) {
      hint = next;
      paint();
    },
  };
  instances.set(board, api);
  queueMicrotask(paint);
  return api;
};
