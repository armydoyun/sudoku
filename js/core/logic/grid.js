// 논리 풀이기의 판 상태: 칸마다 값과 후보(비트 d-1). DOM 없는 순수 JS.
import { PEERS } from "../sudoku.js";

export const ALL = 0b111111111;

/** @param {number} d 1~9 */
export const bit = d => 1 << (d - 1);

/** 켜진 비트 수 */
export const popcount = (/** @type {number} */ m) => {
  let n = 0;
  for (let x = m; x; x &= x - 1) n++;
  return n;
};

/** 비트 → 숫자 목록 */
export const digitsOf = (/** @type {number} */ m) => {
  const out = [];
  for (let d = 1; d <= 9; d++) if (m & bit(d)) out.push(d);
  return out;
};

/** 비트가 하나뿐일 때 그 숫자 */
export const onlyDigit = (/** @type {number} */ m) => 32 - Math.clz32(m);

export const rowOf = (/** @type {number} */ c) => Math.floor(c / 9);
export const colOf = (/** @type {number} */ c) => c % 9;
export const boxOf = (/** @type {number} */ c) => Math.floor(rowOf(c) / 3) * 3 + Math.floor(colOf(c) / 3);

/** 27개 단위: 0–8 행, 9–17 열, 18–26 상자 */
export const UNITS = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, k) => r * 9 + k)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, k) => k * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) =>
    Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3))
  ),
];

/** 칸이 속한 단위 [행, 열, 상자] */
export const CELL_UNITS = Array.from({ length: 81 }, (_, c) => [rowOf(c), 9 + colOf(c), 18 + boxOf(c)]);

/** 단위 이름(설명용): 행 1–9 · 열 1–9 · 상자 1–9 */
export const unitName = (/** @type {number} */ u) =>
  u < 9 ? `${u + 1}행` : u < 18 ? `${u - 8}열` : `${u - 17}번 상자`;

/** 칸 이름(설명용) */
export const cellName = (/** @type {number} */ c) => `${rowOf(c) + 1}행 ${colOf(c) + 1}열`;

// cellName·unitName이 만든 위치 이름. 칸("5행 2열")을 행("5행")보다 먼저 본다. 앞에 숫자가 붙은 것("15행")은 아니다
const LOCATION = /(?<![0-9])(?:([1-9])행 ([1-9])열|([1-9])행|([1-9])열|([1-9])번 상자)/g;

/** @typedef {{ text: string, cell?: number, unit?: number }} TextPart */

/**
 * 설명 글을 위치 이름(칸·행·열·상자)과 나머지 글로 나눈다. 힌트 글에서 위치를 판 위에 짚어 보이는 데 쓴다.
 * @param {string} text
 * @returns {TextPart[]} 이어 붙이면 원래 글. 위치 조각에는 cell(0–80) 또는 unit(UNITS 번호)
 */
export const parseLocations = text => {
  /** @type {TextPart[]} */
  const parts = [];
  let at = 0;
  for (const m of text.matchAll(LOCATION)) {
    const start = /** @type {number} */ (m.index);
    if (start > at) parts.push({ text: text.slice(at, start) });
    const [whole, r, c, row, col, box] = m;
    if (r) parts.push({ text: whole, cell: (Number(r) - 1) * 9 + Number(c) - 1 });
    else if (row) parts.push({ text: whole, unit: Number(row) - 1 });
    else if (col) parts.push({ text: whole, unit: 9 + Number(col) - 1 });
    else parts.push({ text: whole, unit: 18 + Number(box) - 1 });
    at = start + whole.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
};

const SEES = new Uint8Array(81 * 81);
PEERS.forEach((peers, c) => peers.forEach(p => (SEES[c * 81 + p] = 1)));

/** 두 칸이 같은 행·열·상자에 있는가(같은 칸은 아니다) */
export const sees = (/** @type {number} */ a, /** @type {number} */ b) => SEES[a * 81 + b] === 1;

/** @typedef {{ values: number[], cands: number[] }} Grid */

/**
 * 판에서 후보를 계산한다(빈칸마다 이웃에 없는 숫자)
 * @param {number[]} board
 * @returns {Grid}
 */
export const createGrid = board => {
  const values = board.slice();
  const cands = values.map((v, c) => {
    if (v) return 0;
    let m = ALL;
    for (const p of PEERS[c]) if (values[p]) m &= ~bit(values[p]);
    return m;
  });
  return { values, cands };
};

/** @param {Grid} g */
export const cloneGrid = g => ({ values: g.values.slice(), cands: g.cands.slice() });

/**
 * 숫자를 놓고 이웃 후보에서 지운다
 * @param {Grid} g @param {number} c @param {number} d
 */
export const placeDigit = (g, c, d) => {
  g.values[c] = d;
  g.cands[c] = 0;
  for (const p of PEERS[c]) g.cands[p] &= ~bit(d);
};

/** 단위 안에서 숫자 d가 후보인 칸들 */
export const cellsWith = (/** @type {Grid} */ g, /** @type {number[]} */ unit, /** @type {number} */ d) =>
  unit.filter(c => g.cands[c] & bit(d));

/** 판이 다 찼는가 */
export const isFilled = (/** @type {Grid} */ g) => g.values.every(v => v !== 0);

/** 빈칸인데 후보가 없으면 모순 */
export const isBroken = (/** @type {Grid} */ g) => g.values.some((v, c) => v === 0 && g.cands[c] === 0);

/**
 * k개씩 고르는 조합
 * @template T
 * @param {T[]} items
 * @param {number} k
 * @returns {Generator<T[]>}
 */
export function* combinations(items, k, start = 0, acc = /** @type {T[]} */ ([])) {
  if (acc.length === k) {
    yield acc.slice();
    return;
  }
  for (let i = start; i <= items.length - (k - acc.length); i++) {
    acc.push(items[i]);
    yield* combinations(items, k, i + 1, acc);
    acc.pop();
  }
}

// ---- 설명 글의 조사: 앞말 끝에 받침이 있으면 "은·이·과·이다…", 없으면 "는·가·와·다…" ----
/** 숫자를 한자어로 읽을 때 받침이 있는가(영·일·삼·육·칠·팔) */
const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false];

/** @param {string | number} word */
export const hasBatchim = word => {
  const ch = String(word).slice(-1);
  if (/\d/.test(ch)) return DIGIT_BATCHIM[Number(ch)];
  const code = ch.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 !== 0;
};

const PARTICLES = /** @type {const} */ ({
  은: ["은", "는"],
  이: ["이", "가"],
  과: ["과", "와"],
  이다: ["이다", "다"],
  이에요: ["이에요", "예요"],
  을: ["을", "를"],
  이면: ["이면", "면"],
  이든: ["이든", "든"],
  이나: ["이나", "나"],
});

/**
 * 말 + 알맞은 조사
 * @param {string | number} word
 * @param {keyof typeof PARTICLES} kind
 */
export const josa = (word, kind) => `${word}${PARTICLES[kind][hasBatchim(word) ? 0 : 1]}`;
