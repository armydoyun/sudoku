// 힌트 설명 글·그림의 참조 해석(AICO-05A): 그림의 그룹(A~D) 수집, 설명 글의 좌표·그룹·중심·날개·링크·지시어를 판 대상에 연결.
// 설명 생성과 독립이다. 공개 경로는 js/core/hint-explanation.js(그대로 다시 내보낸다) — UI는 이 파일을 직접 import하지 않는다.
import { parseLocations } from "../logic/grid.js";

/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {import("./shared.js").Mark} Mark */

/**
 * 힌트 그림에서 그룹(A·B·C·D)별 칸·단위·후보를 모은다.
 * @param {Visual} visual
 * @returns {Map<string, { pivot: boolean, cells: number[], units: number[], cands: Mark[] }>}
 */
export const collectGroups = visual => {
  /** @type {Map<string, { pivot: boolean, cells: number[], units: number[], cands: Mark[] }>} */
  const groups = new Map();
  const groupOf = (/** @type {string} */ name) => {
    const g = groups.get(name) ?? { pivot: false, cells: [], units: [], cands: [] };
    groups.set(name, g);
    return g;
  };
  for (const { cell, group, role } of visual.cells)
    if (group) {
      const g = groupOf(group);
      g.cells.push(cell);
      if (role === "pivot") g.pivot = true;
    }
  for (const { cell, digit, group, role } of visual.cands) {
    const name = group ?? (role === "a" || role === "b" ? role.toUpperCase() : undefined);
    if (name) groupOf(name).cands.push([cell, digit]);
  }
  for (const { unit, group } of visual.units) if (group) groupOf(group).units.push(unit);
  return groups;
};

/**
 * @typedef {{
 *   text: string,
 *   cell?: number,
 *   unit?: number,
 *   cells?: number[],
 *   units?: number[],
 *   cands?: Mark[],
 *   group?: string,
 *   links?: "strong" | "weak",
 * }} HintTextPart
 */

const INLINE_REF =
  /(?:중심|날개|묶음|그룹)\s*[A-D]|[A-D]\s*(?:그룹|묶음)|두\s*(?:날개|그룹|묶음)|중심|강한\s*링크|약한\s*링크|이\s*(?:칸들|두\s*칸|세\s*칸|네\s*칸|칸|자리)|(?<![A-Za-z0-9-])[A-D](?![A-Za-z0-9-])/g;

/** 지시어가 가리키는 칸 수("이 칸들"은 정하지 않는다) */
const THIS_CELLS = /** @type {Readonly<Record<string, number>>} */ (
  Object.freeze({ "이 칸": 1, "이 자리": 1, "이 두 칸": 2, "이 세 칸": 3, "이 네 칸": 4 })
);

/**
 * 설명 글에서 좌표(행·열·상자)뿐 아니라 그룹(A·B·C·D, 중심, 날개), 링크(강한·약한),
 * 지시어("이 칸"·"이 칸들")까지 현재 장면의 보드 대상으로 연결한다.
 * 지시어는 그림의 칸에서 찾되, 같은 문장이나 바로 앞 문장에서 부른 칸과 다르면 글을 따른다
 * (유니크 렉탱글 "…은 두 후보만 남아 있어요. 이 칸들을 바닥": 그림은 네 칸, 글은 바닥 칸).
 * @param {string} text
 * @param {Visual} [visual]
 * @returns {HintTextPart[]}
 */
export const parseHintRefs = (text, visual) => {
  const base = parseLocations(text);
  if (!visual) return base;
  const groups = collectGroups(visual);
  const focusCells = [...new Set(visual.cells.filter(mark => mark.role !== "clue").map(mark => mark.cell))];
  const offCells = [...new Set(visual.cands.filter(mark => mark.role === "off").map(mark => mark.cell))];
  const placeCells = [...new Set(visual.cands.filter(mark => mark.role === "place").map(mark => mark.cell))];
  const hasStrong = visual.links.some(link => link.strong && !link.faint);
  const hasWeak = visual.links.some(link => !link.strong && !link.faint);
  const pivotEntry = [...groups.entries()].find(([, g]) => g.pivot);
  const wings = pivotEntry ? [...groups.values()].filter(g => !g.pivot) : [];

  /** @param {string} letter @param {string} whole @returns {HintTextPart | null} */
  const groupPart = (letter, whole) => {
    const g = groups.get(letter);
    if (!g) return null;
    return { text: whole, group: letter, cells: g.cells, units: g.units, cands: g.cands };
  };

  /** @param {Array<{ cells: number[], units: number[], cands: Mark[] }>} list @param {string} whole @returns {HintTextPart | null} */
  const mergedPart = (list, whole) => {
    if (!list.length) return null;
    return {
      text: whole,
      cells: list.flatMap(g => g.cells),
      units: list.flatMap(g => g.units),
      cands: list.flatMap(g => g.cands),
    };
  };

  /** @param {string} whole @param {string} tail @returns {HintTextPart | null} */
  const resolve = (whole, tail) => {
    if (whole === "강한 링크") return hasStrong ? { text: whole, links: "strong" } : null;
    if (whole === "약한 링크") return hasWeak ? { text: whole, links: "weak" } : null;
    if (whole === "중심") return pivotEntry ? groupPart(pivotEntry[0], whole) : null;
    if (whole === "두 날개") return wings.length === 2 ? mergedPart(wings, whole) : null;
    if (whole === "두 그룹" || whole === "두 묶음") {
      return groups.size === 2 ? mergedPart([...groups.values()], whole) : null;
    }
    const letter = /[A-D]/.exec(whole)?.[0];
    if (letter) return groupPart(letter, whole);
    if (whole === "이 칸" || whole === "이 자리") {
      if (placeCells.length === 1) return { text: whole, cell: placeCells[0] };
      if (focusCells.length === 1) return { text: whole, cell: focusCells[0] };
      if (offCells.length === 1) return { text: whole, cell: offCells[0] };
      return null;
    }
    if (whole.startsWith("이 ")) {
      const elimContext = /^에는\s.*(?:들어갈\s*수\s*없|지울\s*수|빠져요|아니에요)/.test(tail);
      const targets = elimContext && offCells.length ? offCells : focusCells.length ? focusCells : offCells;
      if (targets.length === 1) return { text: whole, cell: targets[0] };
      if (targets.length > 1) return { text: whole, cells: targets };
    }
    return null;
  };

  /** 글에서 마지막으로 나란히 부른 칸들과 그 뒤의 글 @type {number[]} */
  let named = [];
  let since = "";
  /** @param {HintTextPart} found @param {string} before 이 조각에서 지시어 앞의 글 @returns {HintTextPart} */
  const followText = (found, before) => {
    const targets = found.cell === undefined ? found.cells : [found.cell];
    const count = THIS_CELLS[found.text];
    if (!targets || !named.length || (count === undefined ? found.text !== "이 칸들" : named.length !== count))
      return found;
    if ((since + before).split(/[.!?]\s/).length > 2) return found;
    if (named.length === targets.length && named.every(cell => targets.includes(cell))) return found;
    return named.length === 1 ? { text: found.text, cell: named[0] } : { text: found.text, cells: named };
  };

  /** @type {HintTextPart[]} */
  const out = [];
  for (const part of base) {
    if (part.cell !== undefined || part.unit !== undefined) {
      if (part.cell !== undefined) {
        named = /^(?:, |·)$/.test(since) ? [...named, part.cell] : [part.cell];
        since = "";
      } else since += part.text;
      out.push(part);
      continue;
    }
    let at = 0;
    for (const m of part.text.matchAll(INLINE_REF)) {
      const start = /** @type {number} */ (m.index);
      const whole = m[0];
      const resolved = resolve(whole, part.text.slice(start + whole.length));
      if (!resolved) continue;
      if (start > at) out.push({ text: part.text.slice(at, start) });
      out.push(followText(resolved, part.text.slice(0, start)));
      at = start + whole.length;
    }
    if (at < part.text.length) out.push({ text: part.text.slice(at) });
    since += part.text;
  }
  return out;
};
