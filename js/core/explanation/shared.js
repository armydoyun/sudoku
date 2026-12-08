// 힌트 설명의 공용 표현(AICO-05A): 장면 틀·표시(역할)·칸·단위·후보 이름과 목록·강한 링크 근거.
// 여러 해법 계열의 설명과 결과 장면 조립(js/core/hint-explanation.js)이 함께 쓰는 것만 둔다. 한 계열만 쓰는 헬퍼는 그 계열에 둔다.
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다.
import { CELL_UNITS, UNITS, bit, cellName, josa, sees, unitName } from "../logic/grid.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/**
 * part: 긴 풀이(강제 네트)에서 이 장면이 속한 구간. 장면 바가 해법 칸을 구간별로 나눈다. 없으면 앞 장면의 구간을 잇는다
 * @typedef {{ text: string, visual: Visual, examples?: number[][], part?: { title: string, detail: string } }} Explanation
 */
/** @typedef {[number, number]} Mark */

/** @param {string} text @param {Partial<Visual>} [marks] @returns {Explanation} */
export const frame = (text, marks = {}) => ({ text, visual: { units: [], cells: [], cands: [], links: [], ...marks } });
export const house = (/** @type {number} */ unit) => ({ unit, role: /** @type {const} */ ("focus") });
export const focus = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("pivot") });
export const clue = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("clue") });
export const pattern = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("pattern") });
export const commonHouse = (/** @type {number} */ a, /** @type {number} */ b) =>
  CELL_UNITS[a].find(unit => CELL_UNITS[b].includes(unit));
/** 모든 칸이 들어 있는 단위(행·열·상자 순) */
export const houseOf = (/** @type {number[]} */ cells) =>
  CELL_UNITS[cells[0]].find(unit => cells.every(cell => UNITS[unit].includes(cell)));
export const name = (/** @type {Mark} */ [cell, digit]) => `${cellName(cell)}의 ${digit} 후보`;
export const join = (/** @type {Array<string | number>} */ items) => items.join("·");
export const cellList = (/** @type {number[]} */ cells) =>
  [...new Set(cells)]
    .sort((a, b) => a - b)
    .map(cellName)
    .join(", ");
export const unitList = (/** @type {number[]} */ units) =>
  [...units]
    .sort((a, b) => a - b)
    .map(unitName)
    .join("·");
const COUNT = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
export const count = (/** @type {number} */ n) => COUNT[n] ?? String(n);
export const lineKind = (/** @type {number} */ unit) => (unit < 9 ? "행" : unit < 18 ? "열" : "상자");
export const holders = (/** @type {number[]} */ cands, /** @type {number[]} */ cells, /** @type {number} */ digit) =>
  cells.filter(cell => cands[cell] & bit(digit));
/** "로/으로": 숫자를 읽은 끝소리가 ㄹ(1·7·8)이거나 받침이 없으면 "로" */
export const ro = (/** @type {string | number} */ word) => `${word}${/[036]$/.test(String(word)) ? "으로" : "로"}`;
export const sortNum = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b);

/**
 * 후보 목록을 읽기 쉽게: 숫자가 하나면 숫자별로("1행 6열, 2행 6열의 5"), 여럿이면 칸별로("4행 9열의 1·2·5")
 * @param {Mark[]} marks
 */
export const markList = marks => {
  /** @type {Map<number, number[]>} */
  const byDigit = new Map();
  /** @type {Map<number, number[]>} */
  const byCell = new Map();
  for (const [cell, digit] of marks) {
    byDigit.set(digit, [...(byDigit.get(digit) ?? []), cell]);
    byCell.set(cell, [...(byCell.get(cell) ?? []), digit]);
  }
  return byDigit.size > 1
    ? [...byCell].map(([cell, digits]) => `${cellName(cell)}의 ${join(sortNum(digits))}`).join(", ")
    : [...byDigit].map(([digit, cells]) => `${cellList(cells)}의 ${digit}`).join(", ");
};
export const targetCells = (/** @type {Step} */ step) => cellList(step.eliminations.map(([cell]) => cell));

/** 강한 링크의 근거: 한 칸에 후보가 둘뿐이거나, 한 단위에 그 숫자 자리가 둘뿐 */
export const strongHouse = (/** @type {number[]} */ cands, /** @type {Mark} */ from, /** @type {Mark} */ to) =>
  CELL_UNITS[from[0]].find(unit => UNITS[unit].includes(to[0]) && holders(cands, UNITS[unit], from[1]).length === 2);

export const strongReason = (/** @type {number[]} */ cands, /** @type {Mark} */ from, /** @type {Mark} */ to) => {
  if (from[0] === to[0]) return `${cellName(from[0])}에 남은 후보는 ${join(sortNum([from[1], to[1]]))} 두 개뿐이에요.`;
  const unit = strongHouse(cands, from, to);
  return unit === undefined
    ? `두 자리 중 하나에는 ${josa(from[1], "이")} 들어가야 해요.`
    : `${unitName(unit)}에서 ${josa(from[1], "이")} 들어갈 수 있는 자리는 ${cellName(from[0])}, ${cellName(to[0])} 두 칸뿐이에요.`;
};

/**
 * 두 후보를 함께 넣을 수 없는가: 같은 칸의 다른 두 숫자이거나, 서로 보는(행·열·상자를 공유하는) 두 칸의 같은 숫자.
 * 색칠·Medusa(colors.js)의 충돌·두 그룹 근거와 강제 증명의 막힌 후보(forcingEvidence)가 함께 쓴다
 * @param {Mark} a @param {Mark} b
 */
export const candidateConflict = (a, b) => (a[0] === b[0] ? a[1] !== b[1] : a[1] === b[1] && sees(a[0], b[0]));
