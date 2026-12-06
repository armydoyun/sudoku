// 한 수를 보드에서 차례대로 읽을 수 있는 설명 장면으로 바꾼다.
// 장면 = 관찰 → 이유 → 결론. 마지막 장면(결과)은 앞 장면들에서 보인 근거(단서 칸·막힌 후보·근거 후보·링크)를
// 모두 모아 "근거와 결과"로 함께 보인다 — 마지막에 본 단위의 근거만 남지 않게.
import {
  CELL_UNITS,
  UNITS,
  bit,
  boxOf,
  cellName,
  createGrid,
  digitsOf,
  josa,
  parseLocations,
  sees,
  unitName,
} from "./logic/grid.js";
import { ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "./logic/extended.js";
import { SUMMARY } from "./glossary.js";
import { onCands } from "./logic/step.js";

/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/**
 * part: 긴 풀이(강제 네트)에서 이 장면이 속한 구간. 장면 바가 해법 칸을 구간별로 나눈다. 없으면 앞 장면의 구간을 잇는다
 * @typedef {{ text: string, visual: Visual, examples?: number[][], part?: { title: string, detail: string } }} Explanation
 */
/** @typedef {[number, number]} Mark */

/** @param {string} text @param {Partial<Visual>} [marks] @returns {Explanation} */
const frame = (text, marks = {}) => ({ text, visual: { units: [], cells: [], cands: [], links: [], ...marks } });
const house = (/** @type {number} */ unit) => ({ unit, role: /** @type {const} */ ("focus") });
const focus = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("pivot") });
const clue = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("clue") });
/** 앞 장면에서 본 단서: 옅게(지금 장면의 단서와 구분) */
const pastClues = (/** @type {Visual["cells"]} */ clues) => clues.map(mark => ({ ...mark, faint: true }));
const pattern = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("pattern") });
const commonHouse = (/** @type {number} */ a, /** @type {number} */ b) =>
  CELL_UNITS[a].find(unit => CELL_UNITS[b].includes(unit));
/** 모든 칸이 들어 있는 단위(행·열·상자 순) */
const houseOf = (/** @type {number[]} */ cells) =>
  CELL_UNITS[cells[0]].find(unit => cells.every(cell => UNITS[unit].includes(cell)));
const name = (/** @type {Mark} */ [cell, digit]) => `${cellName(cell)}의 ${digit} 후보`;
const join = (/** @type {Array<string | number>} */ items) => items.join("·");
const cellList = (/** @type {number[]} */ cells) =>
  [...new Set(cells)]
    .sort((a, b) => a - b)
    .map(cellName)
    .join(", ");
const unitList = (/** @type {number[]} */ units) =>
  [...units]
    .sort((a, b) => a - b)
    .map(unitName)
    .join("·");
const COUNT = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
const count = (/** @type {number} */ n) => COUNT[n] ?? String(n);
const lineKind = (/** @type {number} */ unit) => (unit < 9 ? "행" : unit < 18 ? "열" : "상자");
const holders = (/** @type {number[]} */ cands, /** @type {number[]} */ cells, /** @type {number} */ digit) =>
  cells.filter(cell => cands[cell] & bit(digit));
/** "로/으로": 숫자를 읽은 끝소리가 ㄹ(1·7·8)이거나 받침이 없으면 "로" */
const ro = (/** @type {string | number} */ word) => `${word}${/[036]$/.test(String(word)) ? "으로" : "로"}`;
const sortNum = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b);
const keyOf = (/** @type {{ cell: number, digit: number }} */ mark) => mark.cell * 10 + mark.digit;

/**
 * @template T
 * @param {T[]} list
 * @param {(x: T) => number} key
 */
const uniqueBy = (list, key) => {
  const seen = new Set();
  return list.filter(x => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/**
 * 후보 목록을 읽기 쉽게: 숫자가 하나면 숫자별로("1행 6열, 2행 6열의 5"), 여럿이면 칸별로("4행 9열의 1·2·5")
 * @param {Mark[]} marks
 */
const markList = marks => {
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
const targetCells = (/** @type {Step} */ step) => cellList(step.eliminations.map(([cell]) => cell));

/** 강한 링크의 근거: 한 칸에 후보가 둘뿐이거나, 한 단위에 그 숫자 자리가 둘뿐 */
const strongHouse = (/** @type {number[]} */ cands, /** @type {Mark} */ from, /** @type {Mark} */ to) =>
  CELL_UNITS[from[0]].find(unit => UNITS[unit].includes(to[0]) && holders(cands, UNITS[unit], from[1]).length === 2);

const strongReason = (/** @type {number[]} */ cands, /** @type {Mark} */ from, /** @type {Mark} */ to) => {
  if (from[0] === to[0]) return `${cellName(from[0])}에 남은 후보는 ${join(sortNum([from[1], to[1]]))} 두 개뿐이에요.`;
  const unit = strongHouse(cands, from, to);
  return unit === undefined
    ? `두 자리 중 하나에는 ${josa(from[1], "이")} 들어가야 해요.`
    : `${unitName(unit)}에서 ${josa(from[1], "이")} 들어갈 수 있는 자리는 ${cellName(from[0])}, ${cellName(to[0])} 두 칸뿐이에요.`;
};

// ---- 결과 장면 ----

/**
 * 결과 장면: 확정·제거와 함께, 앞 장면들에서 보인 근거를 모두 모은다.
 *   단서 칸(이미 놓인 숫자)·막힌 후보는 모든 장면에서, 근거 후보·그룹은 마지막 설명 장면과 해법 그림에서, 단위·링크는 해법 그림에서.
 * basis: 근거로 모을 해법 그림(기본은 해법이 낸 그림 전체). 장면을 나눠 보인 해법은 장면들의 근거만 모은다(lessonBasis)
 * @param {Step} step @param {Explanation[]} lesson @param {string} [text] @param {Visual} [basis]
 * @returns {Explanation}
 */
const resultFrame = (step, lesson, text, basis = step.visual) => {
  const results = step.visual.cands.filter(mark => mark.role === "place" || mark.role === "off");
  const taken = new Set(results.map(keyOf));
  const last = lesson.at(-1)?.visual ?? frame("").visual;
  const groupOf = (/** @type {number} */ cell) =>
    last.cells.find(mark => mark.cell === cell)?.group ?? basis.cells.find(mark => mark.cell === cell)?.group;
  const evidence = (/** @type {Visual["cands"][number]} */ mark) => ["on", "a", "b"].includes(mark.role);
  const support = [
    ...last.cands.filter(evidence),
    ...basis.cands.filter(evidence),
    ...lesson.flatMap(({ visual }) => visual.cands.filter(mark => mark.role === "blocked")),
  ]
    .filter(mark => !taken.has(keyOf(mark)))
    .map(mark => ({ ...mark, group: mark.group ?? groupOf(mark.cell) }));
  const clues = lesson.flatMap(({ visual }) =>
    visual.cells.filter(mark => mark.role === "clue").map(mark => clue(mark.cell))
  );
  const cells = uniqueBy(
    [
      ...step.placements.map(([cell]) => focus(cell)),
      ...last.cells.filter(mark => mark.role !== "clue"),
      ...basis.cells,
      ...clues,
    ],
    mark => mark.cell
  );
  const units = basis.units.length ? basis.units : last.units;
  return frame(text ?? resultText(step), {
    units: uniqueBy(units, mark => mark.unit),
    cells,
    cands: uniqueBy([...results, ...support], mark => keyOf(mark)),
    links: basis.links,
  });
};

/** @param {Step} step */
const resultText = step => {
  if (step.placements.length) {
    const [[cell, digit]] = step.placements;
    return `결론: ${cellName(cell)}에 숫자 ${josa(digit, "을")} 넣을 수 있어요.`;
  }
  const n = step.eliminations.length;
  return `결론: ${markList(step.eliminations)} 후보를 지울 수 있어요${n > 1 ? `(${n}개)` : ""}.`;
};

// ---- 싱글 ----

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const explainFullHouse = ({ step }, board) => {
  const [[cell, digit]] = step.placements;
  const [{ unit }] = step.visual.units;
  const placed = UNITS[unit].filter(index => board[index]);
  return [
    frame(`${unitName(unit)}에서 아직 숫자가 없는 칸을 찾아보세요. ${cellName(cell)} 하나뿐이에요.`, {
      units: [house(unit)],
      cells: [focus(cell)],
    }),
    frame(
      `${unitName(unit)}에 이미 놓인 숫자는 ${josa(join(sortNum(placed.map(index => board[index]))), "이에요")}. 한 단위에는 1부터 9까지 한 번씩 들어가요. 이미 있는 숫자를 빈칸에 다시 쓰면 중복되므로, 아직 쓰지 않은 ${digit}만 이 칸에 들어갈 수 있어요.`,
      {
        units: [house(unit)],
        cells: [focus(cell), ...placed.map(clue)],
      }
    ),
  ];
};

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const explainNakedSingle = ({ step, cands }, board) => {
  const [[cell, digit]] = step.placements;
  const frames = [
    frame(
      `${cellName(cell)}에 들어갈 수 있는 숫자를 찾아볼게요. 같은 행·열·상자에 이미 놓인 숫자는 이 칸에 넣을 수 없으니, 세 곳을 차례로 보면서 지워 나갈게요.`,
      { units: CELL_UNITS[cell].map(house), cells: [focus(cell)] }
    ),
  ];
  const remaining = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== digit));
  /** @type {Visual["cells"]} */
  const clues = [];
  /** @type {Visual["cands"]} */
  const blocked = [];
  for (const unit of CELL_UNITS[cell]) {
    const found = UNITS[unit].filter(index => remaining.delete(board[index]));
    if (!found.length) continue;
    const digits = join(sortNum(found.map(index => board[index])));
    const first = !clues.length;
    const past = pastClues(clues);
    clues.push(...found.map(clue));
    blocked.push(
      ...onCands(
        found.map(index => /** @type {Mark} */ ([cell, board[index]])),
        "blocked"
      )
    );
    frames.push(
      frame(
        first
          ? `${unitName(unit)}에는 이미 ${josa(digits, "이")} 있어요. 그래서 ${cellName(cell)}에는 ${josa(digits, "을")} 넣을 수 없어요.`
          : `${unitName(unit)}에는 앞에서 지운 숫자 말고도 ${josa(digits, "이")} 있어요. ${found.length > 1 ? "이 숫자들도" : "이 숫자도"} ${cellName(cell)}에 넣을 수 없어요.`,
        { units: [house(unit)], cells: [focus(cell), ...past, ...found.map(clue)], cands: [...blocked] }
      )
    );
  }
  if (remaining.size) {
    const rest = [...remaining];
    blocked.push(
      ...onCands(
        rest.map(d => /** @type {Mark} */ ([cell, d])),
        "blocked"
      )
    );
    frames.push(
      frame(
        `${josa(join(rest), "은")} ${cellName(cell)}의 행·열·상자에 아직 놓이지 않았지만, 앞 단계에서 지웠거나 현재 메모에 없는 숫자라서 이미 제외돼 있어요.`,
        { cells: [focus(cell), ...pastClues(clues)], cands: [...blocked] }
      )
    );
  }
  const excluded = sortNum(blocked.map(mark => mark.digit));
  frames.push(
    frame(
      `지운 숫자를 모두 모으면 ${josa(join(excluded), "이에요")}. 1부터 9 가운데 ${cellName(cell)}에 남는 숫자는 ${digit} 하나뿐이에요.`,
      {
        units: CELL_UNITS[cell].map(house),
        cells: [focus(cell), ...clues],
        cands: [...blocked, ...onCands(digitsOf(cands[cell]).map(d => /** @type {Mark} */ ([cell, d])))],
      }
    )
  );
  return frames;
};

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const explainHiddenSingle = ({ step }, board) => {
  const [{ unit }] = step.visual.units;
  const [[target, digit]] = step.placements;
  const area = unitName(unit);
  const empty = UNITS[unit].filter(cell => !board[cell]);
  /** @type {Explanation[]} */
  const frames = [
    frame(
      `${area}에는 아직 ${josa(digit, "이")} 없고, 빈칸은 ${empty.length}곳이에요. 빈칸을 살펴보면서 ${josa(digit, "을")} 넣을 수 없는 자리부터 하나씩 제외할게요.`,
      { units: [house(unit)] }
    ),
  ];
  /** @type {Map<string, { blocker?: number, group?: number, cells: number[] }>} */
  const exclusions = new Map();
  for (const cell of empty) {
    if (cell === target) continue;
    const group = CELL_UNITS[cell].find(group => UNITS[group].some(peer => board[peer] === digit));
    const blocker = group === undefined ? undefined : UNITS[group].find(peer => board[peer] === digit);
    const key = `${group}:${blocker}`;
    const exclusion = exclusions.get(key) ?? { group, blocker, cells: [] };
    exclusion.cells.push(cell);
    exclusions.set(key, exclusion);
  }
  /** @type {Visual["cells"]} */
  const clues = [];
  /** @type {Visual["cands"]} */
  const blocked = [];
  for (const { blocker, group, cells: shut } of exclusions.values()) {
    const excluded = cellList(shut);
    const past = pastClues(clues);
    if (blocker !== undefined) clues.push(clue(blocker));
    blocked.push(
      ...onCands(
        shut.map(cell => /** @type {Mark} */ ([cell, digit])),
        "blocked"
      )
    );
    frames.push(
      frame(
        blocker === undefined || group === undefined
          ? `${excluded}의 후보에는 ${josa(digit, "이")} 없어요. 앞 단계에서 지웠거나 현재 메모에 없는 숫자라서, 여기서 ${josa(digit, "을")} 넣을 수 있는 자리로 세지 않아요.`
          : `${cellName(blocker)}에 이미 ${josa(digit, "이")} 있어요. 같은 ${lineKind(group)}에 있는 ${excluded}에는 ${josa(digit, "을")} 넣을 수 없어요.`,
        {
          cells: [...shut.map(pattern), ...past, ...(blocker === undefined ? [] : [clue(blocker)])],
          cands: [...blocked],
        }
      )
    );
  }
  return frames;
};

// ---- 교차·부분집합·피시 ----

/** @param {Step} step */
const explainIntersection = step => {
  const [base, cover] = step.visual.units;
  const [digit] = step.digits;
  const support = step.visual.cands.filter(mark => mark.role === "on");
  const spots = cellList(support.map(mark => mark.cell));
  return [
    frame(
      `${unitName(base.unit)}에서 후보 ${josa(digit, "이")} 들어갈 수 있는 자리는 ${spots}뿐이에요. ${unitName(base.unit)}의 ${josa(digit, "은")} 이 중 한 칸에 반드시 들어가요.`,
      { units: [house(base.unit)], cands: support }
    ),
    frame(
      `이 자리들은 모두 ${unitName(cover.unit)}에도 속해 있어요. 어느 자리에 ${josa(digit, "이")} 들어가든 한 칸이 두 단위에 동시에 속하므로, ${unitName(cover.unit)}에도 ${josa(digit, "이")} 이미 하나 들어간 셈이에요.`,
      { units: [base, cover], cands: support }
    ),
    frame(
      `${unitName(cover.unit)}의 ${unitName(base.unit)} 밖에도 ${josa(digit, "을")} 넣는다고 해 볼게요. 그러면 겹치는 칸에 들어갈 ${digit}까지 같은 ${lineKind(cover.unit)}에 둘이 돼요. 그래서 겹치지 않는 자리의 ${digit} 후보만 지울 수 있어요.`,
      { units: [house(cover.unit)], cands: support }
    ),
  ];
};

/** @param {Step} step */
const explainSubset = step => {
  const [{ unit }] = step.visual.units;
  const digits = join(step.digits);
  const n = step.cells.length;
  const hidden = step.technique.startsWith("hidden-");
  const cands = step.visual.cands.filter(mark => mark.role === "on");
  const cells = cellList(step.cells);
  if (hidden) {
    const others = sortNum([...new Set(step.eliminations.map(([, digit]) => digit))]);
    return [
      frame(
        `${unitName(unit)}에서 ${digits}의 자리를 찾아보세요. 이 ${count(n)} 숫자가 들어갈 수 있는 칸은 ${cells}, ${count(n)} 칸뿐이에요.`,
        { units: [house(unit)], cands }
      ),
      frame(
        `이 칸 중 하나를 다른 숫자로 채운다고 해 볼게요. 그러면 ${digits}에 남는 자리는 ${n - 1}칸이에요. 한 칸에 두 숫자를 넣을 수 없어서 ${n}개 중 하나는 ${unitName(unit)}에 들어갈 자리가 없어져요. 그러니 ${n}칸 모두를 ${digits}에 남겨 둬야 해요.`,
        { units: [house(unit)], cells: step.visual.cells, cands }
      ),
      frame(`그래서 이 칸들에 함께 적힌 다른 후보 ${josa(join(others), "은")} 들어갈 수 없어요.`, {
        cells: step.visual.cells,
        cands,
      }),
    ];
  }
  return [
    frame(
      `${unitName(unit)}에서 ${cells}, ${count(n)} 칸을 보세요. 이 칸들에 남은 후보를 모두 모아도 ${digits}, ${count(n)} 개뿐이에요.`,
      { units: [house(unit)], cells: step.visual.cells, cands }
    ),
    frame(
      `이 칸들은 모두 ${unitName(unit)}에 있어 같은 숫자를 두 번 쓸 수 없어요. 예를 들어 후보 ${josa(step.digits[0], "을")} 이 칸들에서 쓰지 않으면 ${n - 1}개의 숫자로 ${n}칸을 채워야 해요. 숫자를 중복하지 않고는 채울 수 없어서 ${josa(digits, "을")} 모두 한 번씩 써야 해요.`,
      { units: [house(unit)], cells: step.visual.cells, cands }
    ),
    frame(`그래서 ${unitName(unit)}의 다른 칸에는 ${josa(digits, "이")} 들어갈 수 없어요.`, {
      units: [house(unit)],
      cells: step.visual.cells,
      cands,
    }),
  ];
};

const FISH = ["", "", "X-Wing", "Swordfish", "Jellyfish"];

/** @param {Step} step */
const explainFish = step => {
  const [digit] = step.digits;
  const bases = step.visual.units.filter(mark => mark.role === "base");
  const covers = step.visual.units.filter(mark => mark.role === "cover");
  const candidates = step.visual.cands.filter(mark => mark.role === "on");
  const n = bases.length;
  const baseNames = unitList(bases.map(mark => mark.unit));
  const coverNames = unitList(covers.map(mark => mark.unit));
  const baseKind = lineKind(bases[0].unit);
  const mixed = step.technique === "franken-swordfish";
  const coverKind = covers.some(({ unit }) => unit >= 18) ? "덮개 단위" : lineKind(covers[0].unit);
  return [
    ...bases.map(({ unit }) => {
      const spots = candidates.filter(mark => UNITS[unit].includes(mark.cell));
      return frame(
        `${unitName(unit)}에서 후보 ${josa(digit, "이")} 들어갈 수 있는 자리는 ${cellList(spots.map(mark => mark.cell))}뿐이에요.`,
        { units: [house(unit)], cands: spots }
      );
    }),
    frame(
      `${mixed ? `${josa(baseNames, "은")} 서로 겹치지 않아요. ${count(n)} 단위` : `${baseNames}의 ${baseKind}`}마다 ${josa(digit, "이")} 하나씩 들어가야 해서 모두 ${n}자리가 필요해요. 가능한 ${josa(coverKind, "은")} ${coverNames}, ${n}곳뿐이에요. 한 ${coverKind}에 ${josa(digit, "을")} 두 번 넣을 수 없으므로 ${josa(coverNames, "을")} 하나씩 써야 ${n}자리를 모두 채울 수 있어요.${
        !mixed && bases.some(({ unit }) => candidates.filter(mark => UNITS[unit].includes(mark.cell)).length < n)
          ? ` ${baseKind}마다 ${coverKind} ${count(n)} 곳에 모두 자리가 있을 필요는 없어요. 합쳐서 ${count(n)} ${coverKind} 안에만 있으면 돼요.`
          : ""
      }`,
      { units: [...bases, ...covers], cands: candidates }
    ),
    frame(
      `${coverNames} 중 한 곳에서 ${baseNames} 밖의 칸에 ${josa(digit, "을")} 넣으면, 그 ${coverKind}의 자리를 먼저 써 버려요. ${baseNames}에서 쓸 수 있는 ${josa(coverKind, "은")} ${n - 1}곳만 남아 ${n}자리를 못 채워요. 그래서 ${baseNames} 밖의 후보만 지워요.`,
      { units: covers, cands: candidates }
    ),
  ];
};

/** @param {Step} step */
const explainRemotePairs = step => {
  const [x, y] = step.digits;
  const [first, second] = step.cells;
  const last = /** @type {number} */ (step.cells.at(-1));
  const cands = step.visual.cands.filter(mark => mark.role === "a" || mark.role === "b");
  return [
    frame(
      `${step.cells.map(cellName).join(", ")} 순서로 보세요. 각 칸의 후보는 ${x}·${y}뿐이고, 이웃한 칸은 단위를 하나 이상 공유해요.`,
      { cands }
    ),
    ...[
      [x, y],
      [y, x],
    ].map(([a, b]) => {
      const trace = step.cells.map((cell, idx) => `${cellName(cell)}(${idx % 2 === 0 ? a : b})`).join(", ");
      return frame(
        `${cellName(first)}에 ${josa(a, "을")} 넣으면 이웃한 ${cellName(second)}에는 중복을 피해 ${josa(b, "이")} 들어가요. 이 규칙으로 사슬을 따라가면 순서대로 ${trace}이 되어, 마지막 ${cellName(last)}에는 ${josa(b, "이")} 들어가요.`,
        {
          cands: cands.map(mark => ({
            ...mark,
            role: mark.digit === (mark.role === "a" ? a : b) ? "assumed-in" : "assumed-out",
          })),
        }
      );
    }),
    frame(
      `어느 경우든 양 끝에 ${josa(`${x}·${y}`, "이")} 하나씩 들어가요. ${targetCells(step)}은 양 끝과 각각 행·열·상자 중 하나를 공유하므로 두 숫자 모두 넣을 수 없어요.`,
      { cands }
    ),
  ];
};

/** @param {Step} step */
const explainFinnedFish = step => {
  const [digit] = step.digits;
  const bases = step.visual.units.filter(mark => mark.role === "base");
  const covers = step.visual.units.filter(mark => mark.role === "cover");
  const core = step.visual.cands.filter(mark => mark.role === "a");
  const fins = step.visual.cands.filter(mark => mark.role === "b");
  const n = bases.length;
  const box = 18 + boxOf(fins[0].cell);
  const baseNames = unitList(bases.map(mark => mark.unit));
  const coverNames = unitList(covers.map(mark => mark.unit));
  const finNames = cellList(fins.map(mark => mark.cell));
  const targets = targetCells(step);
  const out = onCands(step.eliminations, "assumed-out");
  const sashimi = step.technique.startsWith("sashimi-");
  return [
    frame(
      `${baseNames}에서 후보 ${digit}의 자리를 보세요. 지느러미(${finNames})를 빼면 나머지 자리는 모두 ${coverNames} 안에 있어요.${
        sashimi
          ? ` 원래 ${FISH[n]} 자리 중 일부가 비어 있어 겉모양이 덜 채워져 보이지만, 지느러미가 빠지면 남은 자리들이 모두 ${coverNames} 안에 모여 같은 원리로 작동해요. 이 모양을 사시미 ${FISH[n]}${n === 2 ? "이라고" : "라고"} 해요.`
          : ""
      }`,
      { units: [...bases, ...covers], cands: [...core, ...fins] }
    ),
    frame(
      `경우 1 · 지느러미 어디에도 ${josa(digit, "이")} 들어가지 않는다고 해 볼게요. ${baseNames}에서 ${josa(digit, "이")} 한 줄에 하나씩, 모두 ${n}번 들어가야 해요. 남은 자리는 ${coverNames}의 ${n}줄뿐이고, 같은 줄에는 ${josa(digit, "을")} 두 번 쓸 수 없어요. ${targets}에 ${josa(digit, "을")} 넣으면 ${coverNames} 중 한 줄을 먼저 써 버려서, ${baseNames}의 ${josa(digit, "이")} 쓸 수 있는 줄은 ${n - 1}개만 남아요. ${n}번을 채울 수 없어요.`,
      {
        units: [...bases, ...covers],
        cands: [
          ...core,
          ...onCands(
            fins.map(mark => /** @type {Mark} */ ([mark.cell, digit])),
            "assumed-out"
          ),
          ...out,
        ],
      }
    ),
    frame(
      `경우 2 · 지느러미에 ${josa(digit, "이")} 하나라도 들어간다고 해 볼게요. 지느러미는 전부 ${unitName(box)} 안에 있으므로 어느 지느러미를 골라도 그 상자의 ${josa(digit, "은")} 채워져요. ${targets}도 같은 상자라 ${josa(digit, "을")} 쓸 수 없어요.`,
      { units: [house(box)], cands: [...fins, ...out] }
    ),
    frame(
      `두 경우 모두 ${targets}의 ${josa(digit, "은")} 빠져요. ${step.eliminations.length > 1 ? "이 칸들은" : "이 칸은"} ${coverNames} 안에서 ${baseNames} 밖에 있고, 지느러미와도 같은 ${unitName(box)}에 있어요.`,
      { units: [...bases, ...covers, house(box)], cands: [...core, ...fins] }
    ),
  ];
};

// ---- 빈 사각형·날개 ----

/** @param {Step} step */
const explainEmptyRectangle = step => {
  const [box, line, arm] = step.visual.units;
  const [{ from, to }] = step.visual.links;
  const [[target, digit]] = step.eliminations;
  const cross = step.visual.cands.filter(mark => mark.role === "on" && UNITS[box.unit].includes(mark.cell));
  const surviving = cross.filter(mark => !UNITS[arm.unit].includes(mark.cell));
  const remainingHouse = /** @type {number} */ (commonHouse(target, surviving[0].cell));
  return [
    frame(
      `${unitName(box.unit)}에서 후보 ${josa(digit, "은")} ${cellList(cross.map(mark => mark.cell))}에만 있어요. 이 자리들은 모두 ${josa(unitName(arm.unit), "과")} ${unitName(remainingHouse)}이 만나는 십자 모양 안에 모여 있어서, 상자의 ${josa(digit, "은")} 두 줄 중 한 곳에 반드시 들어가요.`,
      { units: [house(box.unit)], cands: cross }
    ),
    frame(
      `경우 1 · ${unitName(line.unit)}에서 ${josa(digit, "이")} 들어갈 수 있는 자리는 ${name(from)}와 ${name(to)} 두 곳뿐이에요. 먼저 ${name(to)}가 들어간다고 하면 같은 ${unitName(/** @type {number} */ (commonHouse(to[0], target)))}에 있는 ${name([target, digit])}는 바로 빠져요.`,
      {
        units: [house(line.unit)],
        cands: [...onCands([from]), ...onCands([to], "assumed-in"), ...onCands([[target, digit]], "assumed-out")],
        links: step.visual.links,
      }
    ),
    frame(
      `경우 2 · 반대로 ${name(from)}가 들어가면 상자에서 같은 줄(${unitName(arm.unit)})의 자리가 모두 막혀요. 그 상자에도 ${josa(digit, "이")} 하나는 필요해요. 상자에서 남은 자리(${cellList(surviving.map(mark => mark.cell))})는 모두 ${unitName(remainingHouse)}에 있어요. 어느 자리가 맞아도 같은 단위에 있는 ${name([target, digit])}는 빠져요.`,
      {
        // 막히는 줄(점선)과 상자의 숫자가 들어갈 줄(실선)을 함께
        units: [house(remainingHouse), { unit: arm.unit, role: /** @type {const} */ ("cover") }],
        cands: [
          ...onCands([from], "assumed-in"),
          ...step.visual.cands
            .filter(mark => mark.role === "on" && UNITS[box.unit].includes(mark.cell) && !surviving.includes(mark))
            .map(mark => ({ ...mark, role: /** @type {const} */ ("assumed-out") })),
          ...surviving,
          ...onCands([[target, digit]], "assumed-out"),
        ],
      }
    ),
  ];
};

/** @param {Scene} scene */
const explainWing = ({ step, cands }) => {
  const [a, b, c] = step.cells;
  const [[, z]] = step.eliminations;
  const targets = targetCells(step);
  if (step.technique === "w-wing") {
    const [first, middle, last] = step.visual.links;
    const x = middle.from[1];
    const link = strongHouse(cands, middle.from, middle.to);
    return [
      frame(
        `${josa(cellName(a), "과")} ${josa(cellName(b), "은")} 후보가 똑같이 ${x}·${z} 두 개예요. 두 칸에 ${josa(z, "이")} 하나도 없다고 가정해 볼게요. 후보가 둘뿐이니 두 칸 모두 ${josa(x, "을")} 넣어야 해요.`,
        {
          cells: [focus(a), focus(b)],
          cands: onCands(
            [a, b].flatMap(cell => [
              [cell, x],
              [cell, z],
            ])
          ),
        }
      ),
      frame(
        `${link === undefined ? "" : `${unitName(link)}에서 `}${josa(x, "이")} 들어갈 수 있는 자리는 ${josa(cellName(middle.from[0]), "과")} ${cellName(middle.to[0])} 두 곳뿐이에요. ${josa(cellName(middle.from[0]), "은")} ${josa(cellName(a), "과")} ${unitName(/** @type {number} */ (commonHouse(middle.from[0], a)))}에서, ${josa(cellName(middle.to[0]), "은")} ${josa(cellName(b), "과")} ${unitName(/** @type {number} */ (commonHouse(middle.to[0], b)))}에서 만나요.`,
        {
          units: link === undefined ? [] : [house(link)],
          cells: [focus(a), focus(b)],
          cands: onCands([middle.from, middle.to]),
        }
      ),
      frame(
        `처음 가정대로 ${josa(cellName(a), "과")} ${cellName(b)}에 모두 ${josa(x, "을")} 넣으면, 각각 방금 확인한 자리의 ${josa(x, "을")} 막아요. 그러면 ${link === undefined ? "그 단위" : unitName(link)}에 꼭 들어가야 할 숫자 ${x}의 자리가 둘 다 사라져요. 처음 가정이 틀렸으므로 두 칸 중 적어도 하나에는 ${josa(z, "이")} 들어가요.`,
        {
          cells: [focus(a), focus(b)],
          cands: [...onCands([first.from, last.to], "assumed-in"), ...onCands([middle.from, middle.to], "assumed-out")],
        }
      ),
      frame(
        `${josa(cellName(a), "과")} ${cellName(b)} 중 한 칸에는 반드시 ${josa(z, "이")} 들어가요. ${targets}에 ${josa(z, "을")} 넣으면 두 자리 각각과 같은 행·열·상자 중 하나에서 겹쳐 두 자리가 모두 막혀요. 둘 중 한 칸에는 ${josa(z, "이")} 꼭 들어가야 하므로 이 후보는 빠져요.`,
        {
          cells: [focus(a), focus(b)],
          cands: onCands([
            [a, z],
            [b, z],
          ]),
        }
      ),
    ];
  }
  const center = digitsOf(cands[a]);
  const marks = step.visual.cells;
  const xyz = step.technique === "xyz-wing";
  return [
    frame(
      `중심 A(${cellName(a)})의 후보는 ${josa(join(center), "이에요")}. 날개 B(${cellName(b)})에는 ${join(digitsOf(cands[b]))}, 날개 C(${cellName(c)})에는 ${join(digitsOf(cands[c]))} 두 후보만 있어요. 두 날개 모두 후보 ${josa(z, "을")} 가지고 있고, 각각 중심 A와 같은 행·열·상자 중 하나에 있어요. 이제 중심 A의 후보를 하나씩 넣어 보며 날개에 어떤 숫자가 남는지 확인할게요.`,
      { cells: marks, cands: step.visual.cands.filter(mark => mark.role === "on") }
    ),
    ...[b, c].map(wing => {
      const digit = /** @type {number} */ (digitsOf(cands[wing]).find(d => d !== z));
      return frame(
        `중심 A에 ${josa(digit, "을")} 넣는 경우예요. 중심과 날개 ${cellName(wing)}은 같은 ${unitName(/** @type {number} */ (commonHouse(a, wing)))}에 있으므로 날개에는 ${josa(digit, "을")} 또 넣을 수 없어요. 날개의 두 후보 중에서 하나를 빼면 ${z}만 남아요.`,
        {
          cells: marks.filter(mark => mark.cell === a || mark.cell === wing),
          cands: [
            ...onCands(
              [
                [a, digit],
                [wing, z],
              ],
              "assumed-in"
            ),
            ...onCands([[wing, digit]], "assumed-out"),
          ],
        }
      );
    }),
    ...(xyz
      ? [
          frame(`중심 A에 ${josa(z, "이")} 들어가는 경우도 있어요. 그때는 중심 자신이 ${josa(z, "이에요")}.`, {
            cells: marks.filter(mark => mark.cell === a),
            cands: onCands([[a, z]], "assumed-in"),
          }),
        ]
      : []),
    frame(
      xyz
        ? `어느 경우든 중심 A나 날개 B·C 중 한 칸은 ${josa(z, "이에요")}. ${targets}에 ${josa(z, "을")} 넣으면, 같은 행·열·상자 중 하나를 공유하는 세 자리 모두에서 ${josa(z, "이")} 막혀요. 하나는 꼭 써야 하므로 바깥 후보는 빠져요.`
        : `중심 A에 어느 후보가 들어가도 날개 B와 C 중 한 칸은 ${josa(z, "이에요")}. ${targets}에 ${josa(z, "을")} 넣으면 두 날개 각각과 행·열·상자 중 하나를 공유해서, 어느 날개에도 ${josa(z, "을")} 못 넣어요. 둘 중 하나에는 꼭 들어가야 하므로 바깥 후보는 빠져요.`,
      { cells: marks, cands: onCands((xyz ? [a, b, c] : [b, c]).map(cell => [cell, z])) }
    ),
  ];
};

// ---- 유니크 렉탱글 ----

/**
 * 사각형의 공통 앞부분: 네 칸·두 숫자 → 두 숫자로만 채우면 해가 둘
 * @param {number[]} corners @param {number[]} pair @param {number[]} floor @param {Visual["cells"]} marks @param {number[]} cands
 */
const rectangleIntro = (corners, pair, floor, marks, cands) => {
  const pairMarks = onCands(corners.flatMap(cell => pair.map(digit => /** @type {Mark} */ ([cell, digit]))));
  const [p, q] = pair;
  const bare = floor.filter(cell => digitsOf(cands[cell]).length === 2);
  return [
    frame(
      `${cellList(corners)} 네 칸을 보세요. 두 행과 두 열에 걸치고 상자는 두 개뿐인 사각형이에요. 네 칸 모두 후보 ${josa(join(pair), "을")} 가지고 있고, ${bare.length ? `${josa(cellList(bare), "은")} ${join(pair)} 두 후보만 남아 있어요. 이 칸들을 바닥, 다른 후보도 있는 칸들을 지붕이라고 부를게요.` : "다른 후보도 함께 있어요."}`,
      { cells: marks, cands: pairMarks }
    ),
    {
      ...frame(
        `네 칸을 ${josa(p, "과")} ${ro(q)}만 채운다고 해 볼게요. 같은 행과 열에서 두 숫자를 한 번씩 써야 하니, 왼쪽 위가 ${josa(p, "이면")} 같은 행과 열의 두 모서리는 ${q}, 맞은편은 ${josa(p, "이에요")}. 아래 배치 1에서 두 숫자를 서로 바꾼 배치 2를 보세요. 행·열마다 두 숫자가 하나씩이고, 두 상자에도 두 숫자가 하나씩 남아요. 사각형 밖의 숫자를 그대로 둬도 두 배치가 모두 가능해져요. 이 퍼즐은 정답이 하나이므로 네 칸을 이 두 숫자로만 채울 수 없어요.`,
        { cells: marks, cands: pairMarks }
      ),
      examples: [
        [p, q, q, p],
        [q, p, p, q],
      ],
    },
  ];
};

/** @param {Scene} scene */
const explainRectangle = ({ step, cands }) => {
  const mask = step.cells.reduce((both, cell) => both & cands[cell], 511);
  const pair = digitsOf(mask);
  const roof = step.cells.filter(cell => cands[cell] !== mask);
  const floor = step.cells.filter(cell => cands[cell] === mask);
  const corners = step.visual.cells;
  const extra = (/** @type {number} */ cell) =>
    digitsOf(cands[cell] & ~mask).map(digit => /** @type {Mark} */ ([cell, digit]));
  const intro = rectangleIntro(step.cells, pair, floor, corners, cands);
  if (roof.length === 1) {
    const [r] = roof;
    return [
      ...intro,
      frame(
        `${josa(cellList(floor), "은")} 이미 ${join(pair)}만 남아 있어요. ${cellName(r)}에 ${join(pair)} 중 하나를 넣으면 네 칸이 모두 ${ro(join(pair))} 채워져요. 그래서 ${cellName(r)}에는 다른 후보(${join(digitsOf(cands[r] & ~mask))})가 들어가야 해요.`,
        { cells: [focus(r), ...floor.map(pattern)], cands: onCands(extra(r)) }
      ),
    ];
  }
  const [x] = digitsOf(cands[roof[0]] & ~mask);
  return [
    ...intro,
    frame(
      `${josa(cellList(roof), "은")} ${join(pair)} 말고 후보 ${josa(x, "이")} 하나 더 있어요. 두 칸이 모두 ${join(pair)} 중 하나가 되면 네 칸이 ${ro(join(pair))}만 채워지므로, 둘 중 적어도 한 칸은 ${josa(x, "이에요")}.`,
      { cells: roof.map(focus), cands: onCands(roof.flatMap(extra)) }
    ),
    frame(
      `${targetCells(step)}에 ${josa(x, "을")} 넣는다고 해 볼게요. 두 지붕 각각과 행·열·상자 중 하나를 공유하므로 지붕 어디에도 ${josa(x, "을")} 넣을 수 없게 돼요. 지붕 중 적어도 한 칸에는 ${josa(x, "이")} 꼭 들어가야 하므로 이 후보는 빠져요.`,
      {
        cells: roof.map(focus),
        cands: onCands(roof.flatMap(extra)),
      }
    ),
  ];
};

/** 유니크 렉탱글 3~6형·히든 렉탱글 @param {Scene} scene */
const explainRectangleExtended = ({ step, cands }) => {
  const marks = step.visual.cells;
  const corners = step.cells.slice(0, 4);
  const floor = marks.filter(mark => mark.role === "a").map(mark => mark.cell);
  const roof = marks.filter(mark => mark.role === "b").map(mark => mark.cell);
  const extraCells = marks.filter(mark => mark.role === "pattern").map(mark => mark.cell);
  const pair = step.digits;
  const pairMask = pair.reduce((mask, digit) => mask | bit(digit), 0);
  const rect = marks.filter(mark => corners.includes(mark.cell));
  const intro = rectangleIntro(corners, pair, floor, rect, cands);
  const units = step.visual.units.map(mark => mark.unit);
  const roofNames = cellList(roof);
  const floorNames = cellList(floor);
  const targets = targetCells(step);
  const [[, gone]] = step.eliminations;
  const posOf = (/** @type {number[]} */ cells, /** @type {number} */ digit) =>
    onCands(holders(cands, cells, digit).map(cell => /** @type {Mark} */ ([cell, digit])));
  switch (step.technique) {
    case "unique-rectangle-3": {
      const [unit] = units;
      const extras = digitsOf((cands[roof[0]] | cands[roof[1]]) & ~pairMask);
      const all = digitsOf(
        extraCells.reduce(
          (mask, cell) => mask | cands[cell],
          extras.reduce((m, d) => m | bit(d), 0)
        )
      );
      const k = extraCells.length + 1;
      return [
        ...intro,
        frame(
          `지붕 ${josa(roofNames, "은")} ${join(pair)} 말고도 후보 ${josa(join(extras), "을")} 가지고 있어요. 두 지붕이 모두 ${join(pair)} 중 하나가 될 수는 없으니, 적어도 한 곳에는 ${join(extras)} 중 하나가 들어가요. 두 칸의 값을 모두 알아낼 필요는 없어요. 같은 ${unitName(unit)} 안에서 이 두 칸이 추가 숫자 ${join(extras)} 중 적어도 하나를 꼭 사용한다는 것만 셀게요.`,
          {
            cells: roof.map(focus),
            cands: onCands(
              roof.flatMap(cell => digitsOf(cands[cell] & ~pairMask).map(d => /** @type {Mark} */ ([cell, d])))
            ),
          }
        ),
        frame(
          `지붕 두 칸을 합쳐 추가 숫자 1자리를 차지하는 하나의 묶음으로 볼게요. ${unitName(unit)}에서 이 묶음과 ${cellList(extraCells)}을 함께 세면 모두 ${k}개의 서로 다른 숫자가 필요해요. 고를 수 있는 숫자는 ${join(all)}, 딱 ${k}개예요. 다른 칸에서 그중 하나를 먼저 써 버리면 여기에 쓸 숫자가 ${k - 1}개밖에 남지 않아요.`,
          {
            units: [house(unit)],
            cells: [...roof.map(focus), ...extraCells.map(pattern)],
            cands: onCands([
              ...roof.flatMap(cell => digitsOf(cands[cell] & ~pairMask).map(d => /** @type {Mark} */ ([cell, d]))),
              ...extraCells.flatMap(cell => digitsOf(cands[cell]).map(d => /** @type {Mark} */ ([cell, d]))),
            ]),
          }
        ),
      ];
    }
    case "unique-rectangle-4": {
      const [unit] = units;
      const keep = /** @type {number} */ (pair.find(digit => digit !== gone));
      return [
        ...intro,
        frame(
          `${unitName(unit)}에서 ${josa(keep, "이")} 들어갈 수 있는 자리는 지붕 ${roofNames} 두 칸뿐이에요. 그러니 두 지붕 중 한 칸은 반드시 ${josa(keep, "이에요")}.`,
          { units: [house(unit)], cells: roof.map(focus), cands: posOf(UNITS[unit], keep) }
        ),
        frame(
          `이때 다른 지붕에 ${josa(gone, "이")} 들어가면 지붕 두 칸이 ${ro(join(pair))} 채워지고, 이미 ${join(pair)}만 남은 바닥 ${floorNames}까지 합쳐 네 칸 모두 ${ro(join(pair))}만 채워져 해가 둘이 돼요. 그래서 두 지붕 모두에서 ${josa(gone, "을")} 지울 수 있어요.`,
          {
            cells: roof.map(focus),
            cands: [
              ...onCands(roof.map(cell => /** @type {Mark} */ ([cell, keep]))),
              ...onCands(
                roof.map(cell => /** @type {Mark} */ ([cell, gone])),
                "assumed-out"
              ),
            ],
          }
        ),
      ];
    }
    case "unique-rectangle-5":
      return [
        ...intro,
        frame(
          `지붕 ${josa(roofNames, "은")} ${join(pair)} 말고 추가 후보가 ${gone} 하나씩뿐이에요. 지붕이 모두 ${join(pair)} 중 하나가 되면 네 칸이 ${ro(join(pair))}만 채워지므로, 적어도 한 지붕에는 ${josa(gone, "이")} 들어가요.`,
          { cells: roof.map(focus), cands: onCands(roof.map(cell => /** @type {Mark} */ ([cell, gone]))) }
        ),
        frame(
          `${targets}에 ${josa(gone, "을")} 넣으면 지붕의 ${count(roof.length)} 칸 각각과 행·열·상자 중 하나에서 겹쳐요. 지붕에 필요한 숫자가 들어갈 자리를 모두 막으므로, 바깥 후보는 빠져요.`,
          {
            cells: roof.map(focus),
            cands: onCands(roof.map(cell => /** @type {Mark} */ ([cell, gone]))),
          }
        ),
      ];
    case "unique-rectangle-6": {
      const other = /** @type {number} */ (pair.find(digit => digit !== gone));
      return [
        ...intro,
        frame(
          `${unitList(units)}에서 ${josa(gone, "은")} 사각형의 네 칸에만 들어갈 수 있어요. 각 행과 열에 ${josa(gone, "이")} 하나씩 필요해요. 어느 모서리에 먼저 넣든 같은 행과 열의 모서리 두 곳은 막혀요. 다른 행과 열을 동시에 채울 자리는 맞은편 모서리 하나예요. 그래서 바닥 쪽 대각선(${floorNames})과 지붕 쪽 대각선(${roofNames}) 두 경우만 남아요.`,
          { units: units.map(house), cells: rect, cands: posOf(corners, gone) }
        ),
        frame(
          `지붕 ${roofNames}에 ${josa(gone, "이")} 들어가면 ${josa(floorNames, "은")} ${josa(other, "이")} 되어 네 칸이 ${ro(join(pair))}만 채워져요. 해가 둘이 되므로 ${josa(gone, "은")} ${floorNames}에 들어가고, 지붕에서는 지울 수 있어요.`,
          {
            cells: rect,
            cands: [
              ...onCands(
                roof.map(cell => /** @type {Mark} */ ([cell, gone])),
                "assumed-in"
              ),
              ...onCands(
                floor.map(cell => /** @type {Mark} */ ([cell, other])),
                "assumed-in"
              ),
            ],
          }
        ),
      ];
    }
    default: {
      // 히든 렉탱글
      const [[opposite]] = step.eliminations;
      const keep = /** @type {number} */ (pair.find(digit => digit !== gone));
      const corner = corners[3 - corners.indexOf(opposite)];
      const [row, col] = CELL_UNITS[opposite];
      const inRow = /** @type {number} */ (corners.find(cell => cell !== opposite && UNITS[row].includes(cell)));
      const inCol = /** @type {number} */ (corners.find(cell => cell !== opposite && UNITS[col].includes(cell)));
      return [
        ...intro,
        // 한 장면에 하나씩: 행·열과 그 숫자 자리, 맞은편 칸만(사각형 네 칸·다른 후보는 끈다)
        frame(
          `${cellName(opposite)}의 행과 열을 보세요. ${josa(unitName(row), "과")} ${unitName(col)}에서 ${josa(keep, "은")} 사각형의 칸에만 들어갈 수 있어요.`,
          {
            units: [house(row), house(col)],
            cells: [focus(opposite)],
            cands: posOf([...UNITS[row], ...UNITS[col]], keep),
          }
        ),
        frame(
          `${cellName(opposite)}에 ${josa(gone, "이")} 들어간다고 해 볼게요. 그러면 ${unitName(row)}의 ${josa(keep, "은")} ${cellName(inRow)}에, ${unitName(col)}의 ${josa(keep, "은")} ${cellName(inCol)}에 들어가야 해요.`,
          {
            units: [house(row), house(col)],
            cells: [focus(opposite)],
            cands: onCands(
              [
                [opposite, gone],
                [inRow, keep],
                [inCol, keep],
              ],
              "assumed-in"
            ),
          }
        ),
        frame(
          `${cellName(corner)}에는 ${join(pair)} 두 후보만 있어요. 그런데 ${josa(keep, "이")} 들어간 위 두 칸을 모두 보므로 ${gone}만 남아요. 네 모서리가 ${ro(join(pair))}만 채워지면 두 숫자를 맞바꾼 해도 생겨요. 그래서 ${cellName(opposite)}에 ${josa(gone, "을")} 넣는다는 가정은 틀렸어요.`,
          {
            cells: corners.map(pattern),
            cands: onCands(
              [
                [opposite, gone],
                [inRow, keep],
                [inCol, keep],
                [corner, gone],
              ],
              "assumed-in"
            ),
          }
        ),
      ];
    }
  }
};

/** @param {Scene} scene */
const explainBug = ({ step, cands }) => {
  const [[cell, digit]] = step.placements;
  const all = digitsOf(cands[cell]);
  const others = all.filter(d => d !== digit);
  const spots = CELL_UNITS[cell].map(unit => holders(cands, UNITS[unit], digit));
  return [
    frame(
      `판의 빈칸을 보면 ${cellName(cell)}만 후보가 ${join(all)} 세 개이고, 나머지 빈칸은 모두 후보가 두 개씩이에요.`,
      { cells: [focus(cell)], cands: onCands(all.map(d => /** @type {Mark} */ ([cell, d]))) }
    ),
    frame(
      `${cellName(cell)}의 행·열·상자에서 후보 ${digit}의 자리는 이 칸을 포함해 ${new Set(spots.map(list => list.length)).size === 1 ? `각각 ${spots[0].length}곳` : `${spots.map(list => list.length).join("·")}곳`}이에요. 이 칸의 ${josa(digit, "을")} 빼면 어느 단위에서나 자리가 두 곳씩 남아요.`,
      {
        units: CELL_UNITS[cell].map(house),
        cells: [focus(cell)],
        cands: onCands([...new Set(spots.flat())].map(c => /** @type {Mark} */ ([c, digit]))),
      }
    ),
    frame(
      `만약 ${cellName(cell)}에서 ${josa(digit, "이")} 빠지면 빈칸마다 후보가 두 개씩 남아요. 각 행·열·상자에서 아직 놓이지 않은 숫자도 두 곳씩에만 들어갈 수 있어요. 이 상태를 BUG라고 해요.`,
      {
        cells: [focus(cell)],
        cands: [
          ...onCands(others.map(d => /** @type {Mark} */ ([cell, d]))),
          ...onCands([[cell, digit]], "assumed-out"),
        ],
      }
    ),
    frame(
      `정답에서 ${unitName(CELL_UNITS[cell][0])}의 ${josa(digit, "은")} 남은 두 자리(${cellList(spots[0].filter(c => c !== cell))}) 중 한 곳에 들어가야 해요. 다른 자리는 그 칸의 두 후보 중 다른 숫자를 써요. 두 칸에서 각각 고른 값을 다른 후보로 바꾸면, ${josa(digit, "은")} 있던 칸에서 빠지고 다른 칸으로 옮겨 가요.`,
      {
        units: [house(CELL_UNITS[cell][0])],
        cands: onCands(spots[0].filter(c => c !== cell).map(c => [c, digit])),
      }
    ),
    frame(
      `앞에서 확인했듯 이 상태에서는 모든 행·열·상자마다 각 숫자가 정확히 두 자리에만 있어요. 그래서 모든 빈칸의 두 후보를 한꺼번에 맞바꾸면, 어느 단위에서나 숫자가 있던 자리에서 빠지고 나머지 한 자리로 정확히 옮겨 가요. 규칙을 지키는 두 번째 답이 생기므로, 해가 하나인 이 판에서는 처음에 빼 본 ${josa(digit, "이")} ${cellName(cell)}에 들어가야 해요.`,
      { cells: [focus(cell)], cands: onCands([[cell, digit]], "assumed-out") }
    ),
  ];
};

// ---- 색칠 ----

/** @param {Mark} a @param {Mark} b */
const conflictReason = (a, b) =>
  a[0] === b[0]
    ? `한 칸(${cellName(a[0])})에 ${josa(a[1], "과")} ${josa(b[1], "을")} 함께 넣을 수 없어요.`
    : `같은 ${unitName(/** @type {number} */ (commonHouse(a[0], b[0])))}에 ${josa(a[1], "을")} 두 번 넣을 수 없어요.`;

/** @param {Mark} a @param {Mark} b */
const candidateConflict = (a, b) => (a[0] === b[0] ? a[1] !== b[1] : a[1] === b[1] && sees(a[0], b[0]));

/** @param {Visual["cands"]} groups @param {Visual["links"]} links */
const colorPropagation = (groups, links) =>
  frame(
    "실선으로 연결된 두 후보 중 정확히 하나만 들어가요. 첫 링크에서 뻗어 나온 모든 실선을 따라 한 칸 건너씩 A와 B를 번갈아 칠해 볼게요. 첫 후보가 들어가면 같은 색 A가 모두 들어가고 반대 색 B는 모두 빠져요. 반대로 첫 후보가 빠지면 B가 모두 들어가요. 결국 A가 전부 들어가는 경우와 B가 전부 들어가는 경우만 남아요.",
    { cands: groups, links }
  );

/** @param {Mark} target @param {Visual["cands"]} groups */
const colorTrapWitnesses = (target, groups) =>
  [/** @type {const} */ ("a"), /** @type {const} */ ("b")].map(role =>
    groups.find(mark => mark.role === role && candidateConflict(target, [mark.cell, mark.digit]))
  );

/** @param {Mark[]} targets @param {Visual["cands"]} groups */
const colorTrap = (targets, groups) =>
  targets.flatMap(target => {
    const [a, b] = colorTrapWitnesses(target, groups);
    if (!a || !b) return [];
    const why = (/** @type {typeof a} */ mark) =>
      `${mark.role.toUpperCase()} 그룹이 들어가는 경우에는 ${name([mark.cell, mark.digit])}가 실제 숫자가 돼요. ${conflictReason(target, [mark.cell, mark.digit])}`;
    return [
      frame(`${name(target)}를 살펴볼게요. ${why(a)} ${why(b)} 어느 그룹이 맞아도 이 후보는 들어갈 수 없어요.`, {
        cells: [focus(target[0])],
        cands: [a, b, ...onCands([target], "assumed-out")],
      }),
    ];
  });

/** @param {Scene} scene */
const explainColors = ({ step, cands }) => {
  const removed = new Set(step.eliminations.map(([cell]) => cell));
  const wrap = step.cells.some(cell => removed.has(cell));
  const known = step.visual.cands.find(mark => mark.role === "a" || mark.role === "b");
  const opposite = known?.role === "a" ? "b" : "a";
  const groups = step.visual.cands
    .filter(mark => step.cells.includes(mark.cell))
    .map(mark => ({ ...mark, role: mark.role === "off" ? opposite : mark.role }));
  const [first] = step.visual.links;
  const intro = [
    frame(
      `이 장면에서는 후보 ${step.digits[0]}만 볼게요. ${strongReason(cands, first.from, first.to)} 그 단위에는 이 숫자가 하나는 필요하고, 같은 숫자를 두 번 넣을 수 없어요. 두 후보 중 정확히 하나만 들어가는 관계라 실선으로 잇고 다른 색을 붙여요.`,
      {
        cands: groups.filter(mark => mark.cell === first.from[0] || mark.cell === first.to[0]),
        links: [first],
      }
    ),
    colorPropagation(groups, step.visual.links),
  ];
  if (!wrap) return [...intro, ...colorTrap(step.eliminations, groups)];

  const side = groups.filter(mark => mark.role === opposite);
  const firstClash = side.find(left => side.some(right => sees(left.cell, right.cell)));
  const secondClash = side.find(mark => firstClash && sees(mark.cell, firstClash.cell));
  if (!firstClash || !secondClash) return [...intro, frame(step.detail)];
  /** @type {[Mark, Mark]} */
  const pair = [
    [firstClash.cell, firstClash.digit],
    [secondClash.cell, secondClash.digit],
  ];
  const label = opposite.toUpperCase();
  return [
    ...intro,
    frame(
      `${label} 그룹이 맞으면 ${name(pair[0])}와 ${name(pair[1])}가 모두 실제 숫자가 돼요. ${conflictReason(...pair)} 그룹 전체가 함께 들어간다는 가정이 틀렸으므로 ${label} 그룹의 후보는 모두 빠져요.`,
      { cands: onCands(pair, "assumed-in") }
    ),
  ];
};

/** @param {Step} step */
const medusaGroups = step => {
  const results = new Set(step.eliminations.map(([cell, digit]) => cell * 10 + digit));
  /** @type {Map<number, Mark>} */
  const nodes = new Map();
  for (const { from, to } of step.visual.links) for (const node of [from, to]) nodes.set(node[0] * 10 + node[1], node);
  const colored = step.visual.cands.filter(mark => mark.role === "a" || mark.role === "b");
  const present = new Set(colored.map(mark => mark.role));
  const contradiction = step.eliminations.every(([cell, digit]) => nodes.has(cell * 10 + digit));
  const falseRole = present.has("a") && !present.has("b") ? "b" : "a";
  const roleOf = (/** @type {Mark} */ [cell, digit]) =>
    results.has(cell * 10 + digit)
      ? falseRole
      : (colored.find(mark => mark.cell === cell && mark.digit === digit)?.role ?? falseRole);
  const all = [...nodes.values()].map(([cell, digit]) => ({ cell, digit, role: roleOf([cell, digit]) }));
  return { contradiction, falseRole, all, roleOf };
};

/** @param {Mark[]} side @param {number[]} cands */
const medusaConflict = (side, cands) => {
  for (const a of side) for (const b of side) if (candidateConflict(a, b)) return { pair: [a, b] };
  const empty = cands.findIndex(
    (mask, cell) => mask && digitsOf(mask).every(digit => side.some(node => candidateConflict([cell, digit], node)))
  );
  return { empty };
};

/** @param {Scene} scene */
const explainMedusa = ({ step, cands }) => {
  const { contradiction, falseRole, all, roleOf } = medusaGroups(step);
  const [link] = step.visual.links;
  const intro = [
    frame(
      `먼저 강한 링크 하나를 볼게요. ${strongReason(cands, link.from, link.to)} 이 중 하나가 빠지면 다른 하나를 반드시 써야 해요. 두 후보를 모두 쓰면 같은 칸에 두 숫자가 들어가거나 같은 행·열·상자에 같은 숫자가 두 번 들어가요. 그래서 ${name(link.from)}와 ${name(link.to)} 중 하나만 맞고, 둘을 서로 다른 색으로 칠해요.`,
      {
        cands: [link.from, link.to].map(([cell, digit]) => ({ cell, digit, role: roleOf([cell, digit]) })),
        links: [link],
      }
    ),
    colorPropagation(all, step.visual.links),
  ];
  if (contradiction) {
    const side = all.filter(mark => mark.role === falseRole).map(mark => /** @type {Mark} */ ([mark.cell, mark.digit]));
    const { pair, empty } = medusaConflict(side, cands);
    const label = falseRole.toUpperCase();
    if (pair) {
      return [
        ...intro,
        frame(
          `${label} 그룹이 맞으면 ${name(pair[0])}와 ${name(pair[1])}가 모두 들어가요. ${conflictReason(pair[0], pair[1])} 그러면 ${label} 그룹을 선택할 수 없어서 그 그룹의 후보는 모두 빠져요.`,
          { cands: onCands(pair, "assumed-in") }
        ),
      ];
    }
    if (empty < 0) return [...intro, frame(step.detail)];
    const lost = digitsOf(cands[empty]);
    return [
      ...intro,
      ...lost.map(digit => {
        /** @type {Mark} */
        const target = [empty, digit];
        const witness = /** @type {Mark} */ (side.find(node => candidateConflict(target, node)));
        return frame(
          `${label} 그룹이 맞다고 가정하면 ${name(witness)}가 들어가요. ${conflictReason(target, witness)} 그래서 ${name(target)}가 빠져요.`,
          { cells: [focus(empty)], cands: [...onCands([witness], "assumed-in"), ...onCands([target], "assumed-out")] }
        );
      }),
      frame(
        `${label} 그룹을 맞다고 보면 ${cellName(empty)}의 후보 ${josa(join(lost), "이")} 모두 빠져요. 빈칸은 반드시 숫자 하나로 채워야 하므로 그 그룹은 맞을 수 없어요. 따라서 그 그룹의 후보를 모두 지워요.`,
        {
          cells: [focus(empty)],
          cands: onCands(
            lost.map(digit => [empty, digit]),
            "assumed-out"
          ),
        }
      ),
    ];
  }
  return [...intro, ...colorTrap(step.eliminations, all)];
};

// ---- 묶음(ALS) ----

/**
 * 묶음 하나의 소개. 처음 묶음에서만 "칸보다 숫자가 하나 많다"의 뜻을 풀고, 다음 묶음은 짧게
 * @param {number[]} cells @param {number[]} cands @param {string} label @param {boolean} first
 */
const alsFrame = (cells, cands, label, first) => {
  const digits = digitsOf(cells.reduce((mask, cell) => mask | cands[cell], 0));
  const unit = houseOf(cells);
  const where =
    cells.length === 1
      ? `칸 하나(${cellName(cells[0])})`
      : `${unit === undefined ? "" : `${unitName(unit)} 안의 `}${count(cells.length)} 칸(${cellList(cells)})`;
  return `묶음 ${josa(label, "은")} ${where}이고, 후보를 모으면 ${ro(join(digits))} ${count(digits.length)} 개예요. ${
    first
      ? `한 칸에 숫자 하나씩 넣어야 하고 같은 단위에서 같은 숫자를 반복할 수 없어요. 후보 중 하나가 빠지면 ${cells.length}칸에 쓸 서로 다른 숫자가 딱 ${cells.length}개 남아요. 하나라도 더 안 쓰면 빈칸을 다 채울 수 없으니 나머지는 전부 써야 해요.`
      : "이 묶음도 후보 하나가 빠지면 남은 숫자를 전부 써야 해요."
  }`;
};

/** @param {Scene} scene */
const explainAls = ({ step, cands }) => {
  const groups = step.visual.cells.map(mark => ({
    ...mark,
    group: mark.role === "a" ? /** @type {const} */ ("A") : /** @type {const} */ ("B"),
  }));
  const z = step.eliminations[0][1];
  const x = step.digits.find(digit => digit !== z);
  const marks = step.visual.cands.filter(mark => mark.role === "on");
  return [
    ...[/** @type {const} */ ("a"), /** @type {const} */ ("b")].map(role => {
      const cells = groups.filter(mark => mark.role === role);
      return frame(
        alsFrame(
          cells.map(mark => mark.cell),
          cands,
          role.toUpperCase(),
          role === "a"
        ),
        {
          cells,
          cands: onCands(
            cells.flatMap(mark => digitsOf(cands[mark.cell]).map(digit => /** @type {Mark} */ ([mark.cell, digit])))
          ),
        }
      );
    }),
    frame(
      `후보 ${x}의 자리만 표시했어요. A에서 어느 자리에 ${josa(x, "을")} 넣더라도 B의 ${x} 후보가 있는 모든 칸이 그 자리와 같은 행·열·상자 중 하나에 있어요. 그러면 그 칸들에 같은 숫자를 넣을 수 없어요. 따라서 두 묶음에 ${josa(x, "이")} 동시에 들어갈 수 없어요.`,
      { cells: groups, cands: marks.filter(mark => mark.digit === x) }
    ),
    frame(
      `A에서 ${josa(x, "이")} 빠지면 A는 후보가 하나 줄어 남은 숫자를 모두 써야 해요. 그 목록에 ${josa(z, "이")} 있으니 A 어딘가에 들어가요. B에서 ${josa(x, "이")} 빠져도 B에서 같은 일이 일어나요. 적어도 한 묶음에서는 ${josa(x, "이")} 빠지므로, 두 묶음 중 한쪽에는 ${josa(z, "이")} 반드시 들어가요.`,
      { cells: groups, cands: marks.filter(mark => mark.digit === z) }
    ),
    frame(
      `${targetCells(step)}에 ${josa(z, "을")} 넣는다고 해 볼게요. 이 칸에서 A와 B의 모든 ${z} 후보 자리와 같은 행·열·상자 중 하나를 공유하므로, 양쪽의 ${z} 자리가 모두 막혀요. 적어도 한쪽 묶음에는 ${josa(z, "이")} 필요하므로 바깥 후보를 지울 수 있어요.`,
      { cells: groups, cands: marks.filter(mark => mark.digit === z) }
    ),
  ];
};

/** @param {Scene} scene */
const explainAlsChain = ({ step, cands }) => {
  const labels = [...new Set(step.visual.cells.map(mark => /** @type {string} */ (mark.group)))];
  const sets = labels.map(label => step.visual.cells.filter(mark => mark.group === label).map(mark => mark.cell));
  const z = step.eliminations[0][1];
  const links = /** @type {number[]} */ (step.alsLinks);
  const visual = (/** @type {number} */ i) => ({
    cells: step.visual.cells.filter(mark => sets[i].includes(mark.cell)),
    cands: onCands(sets[i].flatMap(cell => digitsOf(cands[cell]).map(d => /** @type {Mark} */ ([cell, d])))),
  });
  const first = labels[0];
  const last = /** @type {string} */ (labels.at(-1));
  const zMarks = onCands(
    [sets[0], /** @type {number[]} */ (sets.at(-1))].flatMap(cells =>
      holders(cands, cells, z).map(cell => /** @type {Mark} */ ([cell, z]))
    )
  );
  return [
    ...sets.map((cells, i) => frame(alsFrame(cells, cands, labels[i], i === 0), visual(i))),
    frame(
      `이웃한 묶음은 ${links.map((digit, i) => `${labels[i]}–${labels[i + 1]}가 ${ro(digit)}`).join(", ")} 이어져요. 이웃한 두 묶음에서 한쪽의 연결 숫자를 어디에 넣든 다른 쪽의 그 숫자 자리와 행·열·상자 중 하나를 공유해요. 그래서 두 묶음에 그 숫자가 동시에 들어갈 수 없어요.`,
      {
        cells: step.visual.cells,
        cands: links.flatMap((digit, i) =>
          onCands(
            [...sets[i], ...sets[i + 1]].flatMap(cell =>
              cands[cell] & bit(digit) ? [/** @type {Mark} */ ([cell, digit])] : []
            )
          )
        ),
      }
    ),
    ...links.map((digit, i) => {
      const from = labels[i];
      const to = labels[i + 1];
      const missing = i ? links[i - 1] : z;
      const start = i
        ? `같은 가정에서 묶음 ${from}의 ${josa(missing, "이")} 빠진 상태예요.`
        : `묶음 ${from}에 ${josa(missing, "이")} 없다고 가정해 볼게요.`;
      const marks = (/** @type {number} */ index, /** @type {number} */ value) =>
        holders(cands, sets[index], value).map(cell => /** @type {Mark} */ ([cell, value]));
      return frame(
        `${start} 남은 숫자를 모두 써야 하므로 묶음 ${from}에는 ${josa(digit, "이")} 들어가요. 그러면 묶음 ${to}의 ${digit} 자리가 모두 막혀요. 그 자리에는 이미 들어간 ${josa(digit, "을")} 반복할 수 없으므로, 다음 장면에서는 묶음 ${to}에서 이 숫자가 빠진 상태부터 시작해요.`,
        {
          cells: step.visual.cells.filter(mark => mark.group === from || mark.group === to),
          cands: [
            ...onCands([...marks(i, missing), ...marks(i + 1, digit)], "assumed-out"),
            ...onCands(marks(i, digit)),
          ],
        }
      );
    }),
    frame(
      `묶음 ${first}에 ${josa(z, "이")} 없으면, 마지막 묶음 ${last}에 남은 숫자를 모두 써야 해서 ${josa(z, "이")} 들어가요. 묶음 ${first}에 ${josa(z, "이")} 있는 경우까지 합치면, 두 끝 중 적어도 한쪽에는 ${josa(z, "이")} 있어요. ${targetCells(step)}에 ${josa(z, "을")} 넣으면 두 묶음의 모든 ${z} 자리를 막아 버려요. 두 끝 어디에도 ${josa(z, "을")} 못 넣게 되는 모순이라 그 후보는 빠져요.`,
      { cells: step.visual.cells, cands: zMarks }
    ),
  ];
};

/** @param {Scene} scene */
const explainSueDeCoq = ({ step, cands }) => {
  const [line, box] = step.visual.units;
  const center = [...new Set(step.visual.cands.filter(mark => mark.role === "on").map(mark => mark.cell))];
  const lineSet = [...new Set(step.visual.cands.filter(mark => mark.role === "a").map(mark => mark.cell))];
  const boxSet = [...new Set(step.visual.cands.filter(mark => mark.role === "b").map(mark => mark.cell))];
  const maskOf = (/** @type {number[]} */ cells) => cells.reduce((mask, cell) => mask | cands[cell], 0);
  const all = digitsOf(maskOf(center));
  const lineDigits = digitsOf(maskOf(lineSet));
  const boxDigits = digitsOf(maskOf(boxSet));
  const neutral = all.filter(d => !lineDigits.includes(d) && !boxDigits.includes(d));
  const total = center.length + lineSet.length + boxSet.length;
  const lineName = unitName(line.unit);
  const boxName = unitName(box.unit);
  const marks = step.visual.cands.filter(mark => mark.role !== "off");
  const [example] = all;
  return [
    frame(
      `${josa(lineName, "과")} ${josa(boxName, "이")} 겹치는 ${cellList(center)}부터 볼게요. 이 ${count(center.length)} 칸에 적힌 후보를 모두 모으면 ${join(all)}, ${count(all.length)} 개예요.`,
      { units: [line, box], cands: marks.filter(mark => mark.role === "on") }
    ),
    frame(
      `바깥의 A(${cellList(lineSet)})는 ${lineName}에 있고 후보는 ${josa(join(lineDigits), "이에요")}. B(${cellList(boxSet)})는 ${boxName}에 있고 후보는 ${josa(join(boxDigits), "이에요")}. 두 목록은 서로 겹치지 않고, 둘 다 교차 칸의 후보에 포함돼요.`,
      { units: [line, box], cands: marks.filter(mark => mark.role === "a" || mark.role === "b") }
    ),
    frame(
      `교차 칸과 A를 합친 칸들은 같은 ${lineName}에, 교차 칸과 B를 합친 칸들은 같은 ${boxName}에 있어요. 어느 쪽에서도 숫자를 반복할 수 없어요. 서로 단위를 공유하지 않는 A와 B의 칸들도 후보 목록이 달라 같은 숫자를 쓸 수 없어요. 그래서 전체 ${total}칸을 채우려면 서로 다른 숫자가 ${total}개 필요해요.`,
      { units: [line, box], cands: marks }
    ),
    frame(
      `${total}칸에서 쓸 수 있는 숫자는 ${join(all)}, 딱 ${all.length}개예요. ${josa(example, "을")} 어디에도 넣지 않으면 ${all.length - 1}개로 ${total}칸을 채워야 해요. 한 칸이 비거나 숫자를 반복하게 되므로 ${josa(example, "을")} 반드시 써요. 같은 이유로 나머지 숫자도 한 번씩 써요.`,
      {
        units: [line, box],
        cands: marks.map(mark => (mark.digit === example ? { ...mark, role: "assumed-out" } : mark)),
      }
    ),
    ...[
      { own: line, digits: lineDigits, side: "A" },
      { own: box, digits: boxDigits, side: "B" },
    ].map(({ own, digits, side }) =>
      frame(
        `${josa(join(digits), "은")} 모두 써야 해요. 다른 묶음에는 후보가 없으니 ${side} 쪽이나 교차 칸에 들어가요. 둘 다 ${unitName(own.unit)}에 있어 그 단위의 나머지 칸에 같은 숫자를 쓸 수 없어요.`,
        { units: [own], cands: marks.filter(mark => digits.includes(mark.digit)) }
      )
    ),
    ...(neutral.length
      ? [
          frame(
            `${josa(join(neutral), "은")} A에도 B에도 없어요. 그래도 한 번씩 써야 하므로 교차 칸에 들어가요. 교차 칸은 ${josa(lineName, "과")} ${boxName} 양쪽에 속해요. 그래서 두 단위의 나머지 칸에는 이 숫자를 넣을 수 없어요.`,
            { units: [line, box], cands: marks.filter(mark => neutral.includes(mark.digit)) }
          ),
        ]
      : []),
  ];
};

// ---- 체인 ----
// 자세히 모드에서는 링크 하나를 한 장면에 담아("A가 빠지면 B가 들어가요" / "B가 들어가면 C가 빠져요") 한 단계씩 따라간다.

/** @typedef {{ cells: number[], digit: number }} ChainNode 체인의 노드(묶음이면 그중 한 칸에 숫자가 들어간다) */
/** @typedef {{ from: ChainNode, to: ChainNode, strong: boolean }} ChainLink */

const single = (/** @type {Mark} */ [cell, digit]) => /** @type {ChainNode} */ ({ cells: [cell], digit });
const nodeName = (/** @type {ChainNode} */ node) =>
  node.cells.length === 1 ? name([node.cells[0], node.digit]) : `${cellList(node.cells)} 중 한 곳의 ${node.digit} 후보`;
/** 노드의 자리: 한 칸이면 칸 이름, 묶음이면 "묶음(5행 7열, 6행 7열)" */
const placeOf = (/** @type {ChainNode} */ node) =>
  node.cells.length === 1 ? cellName(node.cells[0]) : `묶음(${cellList(node.cells)})`;
/** 노드에 숫자가 들어가는 자리: 묶음이면 "5행 7열, 6행 7열 중 한 곳" */
const placeIn = (/** @type {ChainNode} */ node) =>
  node.cells.length === 1 ? cellName(node.cells[0]) : `${cellList(node.cells)} 중 한 곳`;
const nodeMarks = (/** @type {ChainNode} */ node, /** @type {Visual["cands"][number]["role"]} */ role) =>
  onCands(
    node.cells.map(cell => /** @type {Mark} */ ([cell, node.digit])),
    role
  );
const sameCell = (/** @type {ChainNode} */ a, /** @type {ChainNode} */ b) =>
  a.cells.length === 1 && b.cells.length === 1 && a.cells[0] === b.cells[0];
/** 두 노드를 함께 담는 단위(강한 링크면 그 숫자 자리가 두 노드뿐인 단위). 없으면 -1 */
const linkUnit = (
  /** @type {number[]} */ cands,
  /** @type {ChainNode} */ a,
  /** @type {ChainNode} */ b,
  /** @type {boolean} */ strong
) => {
  const cells = [...a.cells, ...b.cells];
  return UNITS.findIndex(
    members =>
      cells.every(cell => members.includes(cell)) &&
      (!strong || holders(cands, members, a.digit).length === cells.length)
  );
};

/** 강한 링크: from이 빠지면 to가 들어간다 */
const strongText = (/** @type {number[]} */ cands, /** @type {ChainNode} */ from, /** @type {ChainNode} */ to) => {
  if (sameCell(from, to))
    return `${cellName(from.cells[0])}에는 ${join(sortNum([from.digit, to.digit]))} 두 후보만 남아 있어서, ${josa(from.digit, "이")} 빠지면 ${josa(to.digit, "이")} 들어가요.`;
  const unit = linkUnit(cands, from, to, true);
  return unit < 0
    ? `${nodeName(from)}가 빠지면 ${nodeName(to)}가 들어가요.`
    : `${unitName(unit)}에는 ${josa(from.digit, "이")} 하나 필요해요. 가능한 자리가 ${josa(placeOf(from), "과")} ${placeOf(to)}뿐이라, ${placeOf(from)}에서 빠지면 ${placeIn(to)}에 들어가요.`;
};

/** 약한 링크: from이 들어가면 to가 빠진다 */
const weakText = (/** @type {number[]} */ cands, /** @type {ChainNode} */ from, /** @type {ChainNode} */ to) => {
  if (sameCell(from, to)) return `그러면 한 칸에 두 숫자를 넣을 수 없으니, 같은 칸의 ${josa(to.digit, "은")} 빠져요.`;
  const unit = linkUnit(cands, from, to, false);
  return unit < 0
    ? `그러면 ${placeOf(to)}의 각 자리가 그 숫자가 들어간 칸과 행·열·상자 중 하나를 공유해서, 같은 숫자를 넣을 수 없어요. 따라서 ${nodeName(to)}는 빠져요.`
    : `그러면 같은 ${unitName(unit)}에는 ${josa(to.digit, "을")} 두 번 넣을 수 없어서, ${placeOf(to)}에서는 ${josa(to.digit, "이")} 빠져요.`;
};

/** 후보가 노드와 만나는 자리: "같은 칸에" / "4열에" */
const meetPlace = (/** @type {Mark} */ [cell], /** @type {ChainNode} */ node) => {
  if (node.cells.length === 1 && node.cells[0] === cell) return "같은 칸에";
  const unit = UNITS.findIndex(members => members.includes(cell) && node.cells.every(other => members.includes(other)));
  return unit < 0 ? "서로 보는 자리에" : `${unitName(unit)}에`;
};

/** 양 끝 중 하나는 들어간다 → 두 끝과 모두 부딪히는 후보가 빠지는 이유(같은 이유끼리 묶어) */
const bothEndsText = (
  /** @type {Mark[]} */ targets,
  /** @type {ChainNode} */ first,
  /** @type {ChainNode} */ last,
  /** @type {[string, string]} */ labels
) => {
  /** @type {Map<string, Mark[]>} */
  const groups = new Map();
  for (const target of targets) {
    const [here, there] = [meetPlace(target, first), meetPlace(target, last)];
    const key =
      here === there
        ? `${labels[0]}, ${josa(labels[1], "과")} 모두 ${here}`
        : `${josa(labels[0], "과")} ${here}, ${josa(labels[1], "과")} ${there}`;
    groups.set(key, [...(groups.get(key) ?? []), target]);
  }
  return [...groups].map(([key, list]) => `${markList(list)} 후보는 ${key} 함께 있어요.`).join(" ");
};

/** 같은 링크인가(양 끝 칸·숫자가 같다) */
const sameLink = (/** @type {Visual["links"][number]} */ a, /** @type {Visual["links"][number]} */ b) =>
  a.from[0] === b.from[0] && a.from[1] === b.from[1] && a.to[0] === b.to[0] && a.to[1] === b.to[1];

/**
 * 링크 장면들: 링크 하나를 한 장면에 담아 강한 링크와 약한 링크의 추론을 한 단계씩 따라간다
 * @param {number[]} cands @param {ChainLink[]} links @param {Visual["links"]} background
 */
const linkFrames = (cands, links, background) => {
  const inRole = (/** @type {ChainNode} */ node) => (node.cells.length > 1 ? "b" : "assumed-in");
  const line = (/** @type {ChainLink} */ { from, to, strong }) =>
    from.cells.length === 1 && to.cells.length === 1
      ? [
          {
            from: /** @type {Mark} */ ([from.cells[0], from.digit]),
            to: /** @type {Mark} */ ([to.cells[0], to.digit]),
            strong,
          },
        ]
      : [];
  /** @type {Explanation[]} */
  const frames = [];
  for (let i = 0; i < links.length; i++) {
    const stepLink = links[i];
    const current = line(stepLink);
    const text = stepLink.strong
      ? `${
          i === 0
            ? `처음 후보인 ${nodeName(stepLink.from)}가 빠진다고 가정하고 따라가 볼게요. `
            : `앞 단계에서 ${nodeName(stepLink.from)}가 빠진 상태예요. `
        }${strongText(cands, stepLink.from, stepLink.to)}`
      : `앞 단계에서 ${nodeName(stepLink.from)}가 들어갔어요. ${weakText(cands, stepLink.from, stepLink.to)}`;
    frames.push(
      frame(text, {
        cands: stepLink.strong
          ? [...nodeMarks(stepLink.from, "assumed-out"), ...nodeMarks(stepLink.to, inRole(stepLink.to))]
          : [...nodeMarks(stepLink.from, inRole(stepLink.from)), ...nodeMarks(stepLink.to, "assumed-out")],
        // 지금 따라가는 링크만 진하게, 체인의 나머지는 옅게 깔아 어디쯤인지 보인다
        links: [
          ...background
            .filter(other => !current.some(link => sameLink(link, other)))
            .map(other => ({ ...other, faint: true })),
          ...current,
        ],
      })
    );
  }
  return frames;
};

/** 체인의 끝: 처음 후보가 들어가거나, 빠지면 연결을 따라 끝 후보가 들어간다 */
const chainEnd = (/** @type {Step} */ step, /** @type {ChainNode} */ first, /** @type {ChainNode} */ last) =>
  frame(
    `정리하면 ${nodeName(first)}가 들어가거나, 빠진다면 연결을 따라 ${nodeName(last)}가 들어가요. 어느 쪽이든 둘 중 하나는 들어가요. ${bothEndsText(step.eliminations, first, last, ["처음 후보", "끝 후보"])} 지우려는 후보를 넣으면 처음과 끝을 둘 다 막게 돼요. 둘 중 하나는 꼭 들어가야 하므로 ${step.eliminations.length > 1 ? "이 후보들은" : "이 후보는"} 빠져요.`,
    {
      cands: [...nodeMarks(first, "on"), ...nodeMarks(last, "on"), ...onCands(step.eliminations, "assumed-out")],
      links: step.visual.links,
    }
  );

/** @param {Scene} scene @returns {Explanation[]} */
const explainChain = ({ step, cands }) => {
  const chain = /** @type {NonNullable<typeof step.chain>} */ (step.chain);
  const links = step.visual.links.map(({ from, to, strong }) => ({ from: single(from), to: single(to), strong }));
  return [
    ...linkFrames(cands, links, step.visual.links),
    chainEnd(step, single(chain[0]), single(chain[chain.length - 1])),
  ];
};

/** 스카이스크래퍼·투스트링 카이트: 두 줄의 강한 링크가 한쪽 끝에서 만나는 모양 @param {Scene} scene */
const explainKite = ({ step }) => {
  const [[a1, digit], [a2], [b1], [b2]] = /** @type {NonNullable<typeof step.chain>} */ (step.chain);
  const [ua, ub] = step.visual.units.map(mark => mark.unit);
  const meet = /** @type {number} */ (commonHouse(a2, b1));
  const kite = step.technique === "two-string-kite";
  const all = onCands(
    [a1, a2, b1, b2].map(cell => /** @type {Mark} */ ([cell, digit])),
    "on"
  );
  const [strongA, weak, strongB] = step.visual.links;
  const d = (/** @type {string} */ kind) => josa(digit, /** @type {"이"} */ (kind));
  return [
    frame(
      `후보 ${digit}만 볼게요. ${unitName(ua)}에서 ${d("이")} 들어갈 수 있는 자리는 ${cellName(a1)}, ${cellName(a2)} 두 칸뿐이고, ${unitName(ub)}에서도 ${cellName(b1)}, ${cellName(b2)} 두 칸뿐이에요. 두 줄 모두 둘 중 한 칸에는 꼭 ${d("이")} 들어가요.`,
      { units: [house(ua), house(ub)], cands: all, links: [strongA, strongB] }
    ),
    frame(
      kite
        ? `${unitName(ua)}의 한쪽 끝 ${josa(cellName(a2), "과")} ${unitName(ub)}의 한쪽 끝 ${josa(cellName(b1), "은")} 같은 ${unitName(meet)}에 있어요. 상자에서 만난 두 줄이 연줄처럼 뻗은 모양이에요. 같은 단위에 ${d("을")} 두 번 넣을 수 없으니 두 칸에 함께 ${d("이")} 들어갈 수는 없어요.`
        : `두 줄의 한쪽 끝 ${josa(cellName(a2), "과")} ${josa(cellName(b1), "은")} 같은 ${unitName(meet)}에 있어요. 이 둘을 바닥으로 두 줄이 건물처럼 서 있는 모양이에요. 같은 단위에 ${d("을")} 두 번 넣을 수 없으니 바닥 두 칸에 함께 ${d("이")} 들어갈 수는 없어요.`,
      {
        units: [house(meet)],
        cands: all,
        links: [{ ...strongA, faint: true }, weak, { ...strongB, faint: true }],
      }
    ),
    frame(
      `그래서 적어도 한쪽에서는 ${d("이")} 빠져요. ${cellName(a2)}에서 빠지면 ${unitName(ua)}의 남은 자리인 ${cellName(a1)}에 들어가고, ${cellName(b1)}에서 빠지면 ${unitName(ub)}의 남은 자리인 ${cellName(b2)}에 들어가요. 어느 쪽이든 ${josa(cellName(a1), "과")} ${cellName(b2)} 중 적어도 한 칸에는 ${d("이")} 들어가요.`,
      {
        units: [house(ua), house(ub)],
        cands: all,
        links: [strongA, { ...weak, faint: true }, strongB],
      }
    ),
    frame(
      `${bothEndsText(step.eliminations, single([a1, digit]), single([b2, digit]), [cellName(a1), cellName(b2)])} 두 끝 중 어느 쪽에 ${d("이")} 들어가도 부딪히므로 ${step.eliminations.length > 1 ? "이 후보들은" : "이 후보는"} 빠져요.`,
      {
        cands: [
          ...onCands(
            [a1, b2].map(cell => /** @type {Mark} */ ([cell, digit])),
            "on"
          ),
          ...onCands(step.eliminations, "assumed-out"),
        ],
      }
    ),
  ];
};

/** 묶음 노드가 섞인 체인(Grouped AIC)·연속 루프 @param {Scene} scene */
const explainNodeChain = ({ step, cands }) => {
  const nodes = /** @type {NonNullable<typeof step.nodes>} */ (step.nodes);
  const loop = step.technique === "continuous-loop";
  const all = step.visual.cands.filter(mark => mark.role === "a" || mark.role === "b");
  /** @type {ChainLink[]} */
  const links = nodes.slice(1).map((to, i) => ({ from: nodes[i], to, strong: i % 2 === 0 }));
  if (loop) links.push({ from: nodes[nodes.length - 1], to: nodes[0], strong: false });
  const grouped = nodes.find(node => node.cells.length > 1);
  /** @type {Explanation[]} */
  const frames = [
    frame(
      !grouped
        ? "강한 링크에서는 한쪽이 빠지면 다른 쪽이 들어가고, 약한 링크에서는 한쪽이 들어가면 다른 쪽이 빠져요. 두 링크가 번갈아 이어져 처음 자리로 돌아와요."
        : `강한 링크(실선)는 한쪽이 빠지면 다른 쪽이 들어가고, 약한 링크(점선)는 한쪽이 들어가면 다른 쪽이 빠져요. 먼저 묶음 노드인 ${nodeName(grouped)}부터 볼게요. 이 칸들은 같은 단위를 공유해 그 숫자를 두 번 넣을 수 없어요. 이 묶음이 맞다는 말은 표시한 칸 중 한 곳에 그 숫자가 들어간다는 뜻이고, 빠진다는 말은 어디에도 들어가지 않는다는 뜻이에요.`,
      { cands: grouped ? nodeMarks(grouped, "b") : all, links: loop ? step.visual.links : [] }
    ),
    ...linkFrames(cands, links, step.visual.links),
  ];
  const clash = (/** @type {Mark} */ [cell, digit], /** @type {ChainNode} */ node) =>
    node.cells.length === 1 && node.cells[0] === cell
      ? digit !== node.digit
      : digit === node.digit && node.cells.every(other => other !== cell && sees(cell, other));
  if (!loop) return [...frames, chainEnd(step, nodes[0], nodes[nodes.length - 1])];
  frames.push(
    frame(
      `고리가 닫히는 약한 링크의 양쪽은 ${nodeName(nodes[nodes.length - 1])}와 ${nodeName(nodes[0])}예요. 처음 후보가 빠진다고 놓고 강한 링크부터 돌아갔더니 마지막 후보가 들어갔어요. 처음 후보가 들어가는 경우도 있으니 양쪽이 모두 빠지는 경우는 없고, 약한 링크라 둘이 함께 들어갈 수도 없어요. 고리 안의 어느 약한 링크를 잡아도 같은 방식으로 양쪽 중 정확히 하나만 들어가요.`,
      { cands: all, links: step.visual.links }
    )
  );
  for (const { from, to } of links.filter(link => !link.strong)) {
    const targets = step.eliminations.filter(target => clash(target, from) && clash(target, to));
    if (!targets.length) continue;
    const focusLink =
      from.cells.length === 1 && to.cells.length === 1
        ? {
            from: /** @type {Mark} */ ([from.cells[0], from.digit]),
            to: /** @type {Mark} */ ([to.cells[0], to.digit]),
            strong: false,
          }
        : null;
    frames.push(
      frame(
        `${nodeName(from)}와 ${nodeName(to)}는 고리 안의 약한 링크라 양쪽 중 정확히 하나만 들어가요. ${bothEndsText(targets, from, to, ["앞쪽 후보", "뒤쪽 후보"])} 어느 쪽에 숫자가 들어가도 바깥 후보는 부딪히므로 빠져요.`,
        {
          cands: [...nodeMarks(from, "on"), ...nodeMarks(to, "on"), ...onCands(targets, "assumed-out")],
          links: focusLink
            ? [
                ...step.visual.links
                  .filter(other => !sameLink(focusLink, other))
                  .map(other => ({ ...other, faint: true })),
                focusLink,
              ]
            : step.visual.links.map(other => ({ ...other, faint: true })),
        }
      )
    );
  }
  return frames;
};

/** @param {Step} step @param {NonNullable<Step["petals"]>} petals */
const explainBlossom = (step, petals) => {
  const [stem] = step.cells;
  const [[target, z]] = step.eliminations;
  const choices = petals.map(({ digit }) => digit);
  return [
    frame(
      `중심 ${cellName(stem)}의 후보는 ${josa(join(choices), "이에요")}. 어느 숫자가 들어가도 연결된 후보 묶음 하나가 잠겨요.`,
      {
        cells: [focus(stem)],
        cands: onCands(choices.map(digit => [stem, digit])),
      }
    ),
    ...petals.map(({ digit, cells }) => {
      const unit = houseOf(cells);
      const cands = step.visual.cands.filter(mark => cells.includes(mark.cell));
      const digits = sortNum([...new Set(cands.map(mark => mark.digit))]);
      const remaining = digits.filter(value => value !== digit);
      const blocked = cands.filter(mark => mark.digit === digit).map(mark => mark.cell);
      return frame(
        `${unitName(unit)} 안의 ${cells.length}칸에 후보 ${josa(join(digits), "이")} 있어요. 중심 ${cellName(stem)}에 ${josa(digit, "을")} 넣으면 중심과 단위를 공유하는 ${cellList(blocked)}에서 ${digit} 후보가 빠져요. 묶음 안에서 숫자를 반복할 수 없어서 남은 ${josa(join(remaining), "을")} 한 번씩 써야 해요. 그중 하나가 ${josa(z, "이에요")}.`,
        {
          cells: [focus(stem), ...cells.map(pattern)],
          units: [house(unit)],
          cands: [
            ...cands.map(mark => ({
              ...mark,
              role: mark.digit === digit ? /** @type {const} */ ("assumed-out") : mark.role,
            })),
            ...onCands([[stem, digit]], "assumed-in"),
          ],
        }
      );
    }),
    frame(
      `${josa(cellName(target), "은")} 모든 묶음의 ${z} 후보 자리를 봐요. 중심 칸에 무엇을 넣어도 이 칸이 보는 곳에 ${josa(z, "이")} 들어가요.`,
      {
        cells: [focus(stem), pattern(target)],
        cands: step.visual.cands.filter(mark => mark.digit === z && mark.role === "on"),
      }
    ),
  ];
};

/** @param {NonNullable<Step["forcing"]>["contradiction"]} contradiction */
const contradictionText = contradiction =>
  "cell" in contradiction
    ? `${cellName(contradiction.cell)}에 남은 후보가 하나도 없어요.`
    : `${unitName(contradiction.unit)}에 ${josa(contradiction.digit, "을")} 넣을 자리가 하나도 없어요.`;

/** @param {number[]} cands @param {Mark[]} placed @param {number} cell @param {number | null} unit @param {number} digit */
const forcingEvidence = (cands, placed, cell, unit, digit) => {
  const alternatives =
    unit === null
      ? digitsOf(cands[cell])
          .filter(d => d !== digit)
          .map(d => /** @type {Mark} */ ([cell, d]))
      : holders(cands, UNITS[unit], digit)
          .filter(other => other !== cell)
          .map(other => /** @type {Mark} */ ([other, digit]));
  const blockers = new Map(/** @type {Array<[Mark, Mark[]]>} */ ([]));
  for (const alternative of alternatives) {
    const blocker = placed.find(mark => candidateConflict(mark, alternative));
    if (!blocker) continue;
    const targets = blockers.get(blocker) ?? [];
    targets.push(alternative);
    blockers.set(blocker, targets);
  }
  const text = [...blockers]
    .map(([blocker, targets]) => {
      const put = `${cellName(blocker[0])}에 ${josa(blocker[1], "을")} 넣으면`;
      // 같은 칸의 다른 후보: 칸 이름을 되풀이하지 않는다("2행 6열에 1을 넣으면 그 칸의 7이 빠져요")
      if (targets.every(([other]) => other === blocker[0]))
        return `${put} 그 칸의 ${josa(join(targets.map(([, d]) => d)), "이")} 빠져요.`;
      const common = houseOf([blocker[0], ...targets.map(([other]) => other)]);
      const where = common === undefined ? "" : `같은 ${unitName(common)}에 있는 `;
      return `${put} ${where}${josa(markList(targets), "이")} 빠져요.`;
    })
    .join(" ");
  return {
    text,
    cands: [...onCands([...blockers.keys()], "assumed-in"), ...onCands([...blockers.values()].flat(), "assumed-out")],
  };
};

/** @param {number[]} cands @param {import("./logic/forcing.js").ForcingTrace} trace @param {Mark[]} [earlier] */
const singlesFrames = (cands, { placements, units }, earlier = []) =>
  placements.slice(1).map(([cell, digit], index) => {
    const unit = units[index + 1];
    const evidence = forcingEvidence(cands, [...earlier, ...placements.slice(0, index + 1)], cell, unit, digit);
    const single =
      unit === null
        ? `${cellName(cell)}에는 ${digit}만 남아요.`
        : `${unitName(unit)}에서 ${josa(digit, "을")} 넣을 수 있는 자리는 ${cellName(cell)}뿐이에요.`;
    return frame(evidence.text ? `${evidence.text} 이제 ${single}` : single, {
      units: unit === null ? [] : [house(unit)],
      cells: [pattern(cell)],
      cands: [...evidence.cands, ...onCands([[cell, digit]], "assumed-in")],
    });
  });

/** @param {number[]} cands @param {NonNullable<Step["forcing"]>} proof @param {Mark[]} [earlier] */
const contradictionFrame = (cands, { placements, contradiction }, earlier = []) => {
  const unit = "unit" in contradiction ? contradiction.unit : null;
  const dead = "cell" in contradiction ? contradiction.cell : -1;
  const final = forcingEvidence(
    cands,
    [...earlier, ...placements],
    dead,
    unit,
    "digit" in contradiction ? contradiction.digit : 0
  );
  const consequence = earlier.length ? "이 경우에는 모순이 생겨요." : "처음 가정이 모순을 만들어요.";
  return frame(`${final.text} ${contradictionText(contradiction)} ${consequence}`.trim(), {
    cells: dead === -1 ? [] : [pattern(dead)],
    units: unit === null ? [] : [house(unit)],
    cands: final.cands,
  });
};

/** @param {Mark} start */
const assumptionFrame = ([cell, digit]) =>
  frame(`${cellName(cell)}에 ${josa(digit, "을")} 넣는다고 가정해 봐요. 그 뒤에 확정할 수 있는 숫자들을 따라가요.`, {
    cells: [focus(cell)],
    cands: onCands([[cell, digit]], "assumed-in"),
  });

/** @param {number[]} cands @param {NonNullable<Step["forcing"]>} proof */
const explainForcing = (cands, proof) => [
  assumptionFrame(proof.placements[0]),
  ...singlesFrames(cands, proof),
  contradictionFrame(cands, proof),
];

/** @param {NonNullable<Step["forcingNet"]>} proof */
const netChoices = proof => ("split" in proof ? proof.split.branches.map(branch => branch.placements[0]) : []);

/** @param {NonNullable<Step["forcingNet"]>} proof */
const binaryReason = proof => {
  if (!("split" in proof)) return "";
  const [[cell, first], [other, second]] = netChoices(proof);
  return proof.split.unit === null
    ? `${cellName(cell)}에 남은 후보는 ${first}·${second}뿐이에요. 이 칸에는 둘 중 하나가 꼭 들어가야 해요.`
    : `${unitName(proof.split.unit)}에서 ${josa(first, "을")} 넣을 수 있는 자리는 ${cellList([cell, other])} 두 곳뿐이에요. 두 곳 중 하나에는 꼭 들어가야 해요.`;
};

/** 모순을 한 마디로: "2행 1열에 남는 후보가 없어요" @param {NonNullable<Step["forcing"]>["contradiction"]} contradiction @param {"어요" | "고"} end */
const deadEnd = (contradiction, end) =>
  "cell" in contradiction
    ? `${cellName(contradiction.cell)}에 남는 후보가 없${end}`
    : `${unitName(contradiction.unit)}에 ${josa(contradiction.digit, "을")} 넣을 자리가 없${end}`;

/**
 * 두 갈래가 각각 어떤 모순에 닿는지: "5행 8열에 2를 넣든 6을 넣든 2행 1열에 남는 후보가 없어요."
 * @param {NonNullable<Step["forcingNet"]>} proof
 */
const splitOutcome = proof => {
  if (!("split" in proof)) return "";
  const [[cell, first], [other, second]] = netChoices(proof);
  const [a, b] = proof.split.branches.map(branch => branch.contradiction);
  const same = JSON.stringify(a) === JSON.stringify(b);
  if (proof.split.unit === null) {
    const lead = `${cellName(cell)}에 ${josa(first, "을")} 넣`;
    return same
      ? `${lead}든 ${josa(second, "을")} 넣든 ${deadEnd(a, "어요")}.`
      : `${lead}으면 ${deadEnd(a, "고")}, ${josa(second, "을")} 넣으면 ${deadEnd(b, "어요")}.`;
  }
  const lead = `${josa(first, "을")} ${cellName(cell)}에 넣`;
  return same
    ? `${lead}든 ${cellName(other)}에 넣든 ${deadEnd(a, "어요")}.`
    : `${lead}으면 ${deadEnd(a, "고")}, ${cellName(other)}에 넣으면 ${deadEnd(b, "어요")}.`;
};

/**
 * 장면들에 구간을 붙인다(장면 바가 첫 가정 · 분기 · 경우 1 · 경우 2 · 결론으로 나눈다)
 * @param {Explanation[]} frames @param {string} title @param {string} detail
 */
const inPart = (frames, title, detail) => frames.map(item => ({ ...item, part: { title, detail } }));

/** @param {number[]} cands @param {NonNullable<Step["forcingNet"]>} proof */
const explainNet = (cands, proof) => {
  if ("contradiction" in proof) return explainForcing(cands, proof);
  const [start] = proof.placements;
  const choices = netChoices(proof);
  const area = proof.split.unit === null ? [] : [house(proof.split.unit)];
  const evidence = forcingEvidence(cands, proof.placements, choices[0][0], proof.split.unit, choices[0][1]);
  // 처음 가정이 지운 후보(분기 칸·단위의 다른 자리)는 두 경우 내내 지운 채로 둔다. 단위에 걸친 분기에서는 두 후보 위치를 모두 남겨 둔다.
  const shared = evidence.cands.filter(
    mark => !choices.some(([cell, digit]) => cell === mark.cell && digit === mark.digit)
  );
  // 경우 안의 장면이 같은 칸을 다시 그리면, 처음 가정이 지운 그 칸의 후보도 지운 채로 보인다
  const keepShared = (/** @type {Explanation} */ item) => {
    const drawn = item.visual.cands;
    const extra = shared.filter(
      mark =>
        mark.role === "assumed-out" &&
        drawn.some(other => other.cell === mark.cell) &&
        !drawn.some(other => other.cell === mark.cell && other.digit === mark.digit)
    );
    return extra.length ? { ...item, visual: { ...item.visual, cands: [...extra, ...drawn] } } : item;
  };
  return [
    ...inPart(
      [assumptionFrame(start), ...singlesFrames(cands, proof)],
      "첫 가정",
      `${name(start)}를 넣고 싱글 따라가기`
    ),
    ...inPart(
      [
        frame(`처음 가정을 유지해요. ${evidence.text ? `${evidence.text} ` : ""}${binaryReason(proof)}`, {
          units: area,
          cells: choices.map(([cell]) => focus(cell)),
          cands: [...shared, ...onCands(choices)],
        }),
      ],
      "분기",
      `${choices.map(name).join("와 ")} 중 하나`
    ),
    ...proof.split.branches.flatMap((branch, i) => {
      const [choice] = branch.placements;
      const retract = i === 0 ? "" : `경우 ${i}에서 넣은 ${name(choices[i - 1])}는 거둬요. `;
      return inPart(
        [
          frame(`경우 ${i + 1} · ${retract}처음 가정과 그 결과는 그대로 둔 채 ${name(choice)}를 넣어 봐요.`, {
            units: area,
            cells: [focus(choice[0])],
            cands: [
              ...shared,
              ...onCands([start, choice], "assumed-in"),
              ...onCands(
                choices.filter(item => item !== choice),
                "assumed-out"
              ),
            ],
          }),
          ...[
            ...singlesFrames(cands, branch, proof.placements),
            contradictionFrame(cands, branch, proof.placements),
          ].map(keepShared),
        ],
        `경우 ${i + 1}`,
        `${name(choice)}를 넣으면 ${deadEnd(branch.contradiction, "어요")}`
      );
    }),
    ...inPart(
      [
        frame(
          `${splitOutcome(proof)} 가능한 두 경우가 모두 모순이에요. 첫 가정인 ${name(start)}가 맞다면 둘 중 하나는 가능해야 하므로, 이 후보는 들어갈 수 없어요.`,
          {
            units: area,
            cells: [focus(start[0])],
            cands: [...onCands(choices, "assumed-out"), ...onCands([start])],
          }
        ),
      ],
      "결론",
      `${name(start)} 지우기`
    ),
  ];
};

/**
 * SK 루프의 구체적인 예: 덮개 단위 하나와 그 단위에서 지우는 후보(한 칸에서 여럿을 지우는 단위를 먼저)
 * @param {Step} step @param {NonNullable<Step["skLoop"]>} proof
 */
const skExample = (step, { locks }) => {
  const options = step.visual.units.map(({ unit }) => {
    const digits = locks.filter(lock => lock.unit === unit).map(lock => lock.digit);
    const marks = step.eliminations.filter(
      ([cell, digit]) => digits.includes(digit) && UNITS[unit].includes(cell) && !step.cells.includes(cell)
    );
    const most = Math.max(0, ...marks.map(([cell]) => marks.filter(([other]) => other === cell).length));
    return { unit, digits, marks, most };
  });
  const best = options.filter(option => option.marks.length).sort((a, b) => b.most - a.most)[0];
  if (!best) return null;
  const { unit, digits, marks } = best;
  return {
    unit,
    digits,
    marks,
    text: `예를 들어 ${unitName(unit)}의 ${josa(join(digits), "은")} 선택한 칸 안에서 써야 하므로 ${josa(markList(marks), "을")} 지울 수 있어요.`,
  };
};

/** @param {Step} step @param {NonNullable<Step["skLoop"]>} proof */
const explainSkLoop = (step, { anchors, locks }) => {
  const units = step.visual.units;
  const cands = step.visual.cands.filter(mark => mark.role === "on");
  const size = step.cells.length;
  const example = skExample(step, { anchors, locks });
  return [
    frame(
      `${josa(cellList(anchors), "을")} 모서리로 삼아요. 네 상자에서 모서리와 같은 행 또는 열에 있는 빈칸을 모으면 네 칸씩, 모두 ${size}칸이에요.`,
      {
        cells: [...anchors.map(clue), ...step.visual.cells],
        cands,
      }
    ),
    ...units.map(({ unit }) => {
      const digits = locks.filter(lock => lock.unit === unit).map(lock => lock.digit);
      return frame(
        `${unitName(unit)}에 해당하는 덮개 숫자는 ${josa(join(digits), "이에요")}. 같은 단위에 같은 숫자를 두 번 넣을 수 없어서, 이 덮개는 숫자마다 한 칸씩 최대 ${digits.length}칸을 채울 수 있어요.`,
        {
          units: [house(unit)],
          cands: cands.filter(mark => digits.includes(mark.digit) && UNITS[unit].includes(mark.cell)),
        }
      );
    }),
    frame(
      `선택한 ${size}칸의 후보는 모두 표시한 덮개 중 하나 이상에 들어 있어요. 덮개 전체가 채울 수 있는 자리가 ${locks.length}개뿐이라, ${size}칸을 채우려면 덮개의 모든 숫자 자리가 선택한 칸 안에서 쓰여야 해요.`,
      {
        units,
        cells: step.visual.cells,
        cands,
      }
    ),
    frame(
      `덮개 단위에서 선택한 칸 밖에 같은 숫자를 넣으면, 안에서 써야 할 자리 하나를 먼저 차지해요. 그러면 ${size}칸을 다 채울 수 없어서 바깥 후보를 지워요.`,
      {
        units,
        cells: step.visual.cells,
        cands,
      }
    ),
    ...(example
      ? [
          frame(example.text, {
            units: [house(example.unit)],
            cells: [
              ...step.visual.cells.filter(mark => UNITS[example.unit].includes(mark.cell)),
              ...[...new Set(example.marks.map(([cell]) => cell))].map(pattern),
            ],
            cands: [
              ...cands.filter(mark => UNITS[example.unit].includes(mark.cell) && example.digits.includes(mark.digit)),
              ...onCands(example.marks),
            ],
          }),
        ]
      : []),
  ];
};

// ---- 차례 ----

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const lessonOf = (scene, board) => {
  const { step } = scene;
  if (step.technique === "skyscraper" || step.technique === "two-string-kite") return explainKite(scene);
  if (step.petals) return explainBlossom(step, step.petals);
  if (step.forcing) return explainForcing(scene.cands, step.forcing);
  if (step.forcingNet) return explainNet(scene.cands, step.forcingNet);
  if (step.skLoop) return explainSkLoop(step, step.skLoop);
  if (step.chain) return explainChain(scene);
  if (step.nodes) return explainNodeChain(scene);
  switch (step.technique) {
    case "full-house":
      return explainFullHouse(scene, board);
    case "naked-single":
      return explainNakedSingle(scene, board);
    case "hidden-single":
      return explainHiddenSingle(scene, board);
    case "pointing":
    case "claiming":
      return explainIntersection(step);
    case "naked-pair":
    case "naked-triple":
    case "naked-quad":
    case "hidden-pair":
    case "hidden-triple":
    case "hidden-quad":
      return explainSubset(step);
    case "x-wing":
    case "swordfish":
    case "jellyfish":
    case "franken-swordfish":
      return explainFish(step);
    case "remote-pairs":
      return explainRemotePairs(step);
    case "finned-x-wing":
    case "finned-swordfish":
    case "finned-jellyfish":
    case "sashimi-x-wing":
    case "sashimi-swordfish":
    case "sashimi-jellyfish":
      return explainFinnedFish(step);
    case "empty-rectangle":
      return explainEmptyRectangle(step);
    case "xy-wing":
    case "xyz-wing":
    case "w-wing":
      return explainWing(scene);
    case "unique-rectangle-1":
    case "unique-rectangle-2":
      return explainRectangle(scene);
    case "unique-rectangle-3":
    case "unique-rectangle-4":
    case "unique-rectangle-5":
    case "unique-rectangle-6":
    case "hidden-rectangle":
      return explainRectangleExtended(scene);
    case "bug-plus-one":
      return explainBug(scene);
    case "simple-colors":
      return explainColors(scene);
    case "3d-medusa":
      return explainMedusa(scene);
    case "als-xz":
      return explainAls(scene);
    case "als-chain":
      return explainAlsChain(scene);
    case "sue-de-coq":
      return explainSueDeCoq(scene);
    default:
      return [
        frame("강조된 단위와 후보를 살펴봐요.", {
          units: step.visual.units,
          cells: step.visual.cells,
          cands: step.visual.cands.filter(mark => ["on", "a", "b"].includes(mark.role)),
        }),
        frame(step.detail, {
          ...step.visual,
          cands: step.visual.cands.filter(mark => ["on", "a", "b"].includes(mark.role)),
        }),
      ];
  }
};

/** 장면들에서 보인 근거만(가정 표시는 빼고) — 해법 그림 전체가 한 장면에 다 켜지면 구조가 안 읽히는 해법용 */
const lessonBasis = (/** @type {Explanation[]} */ lesson) =>
  frame("", {
    units: uniqueBy(
      lesson.flatMap(({ visual }) => visual.units),
      mark => mark.unit
    ),
    cells: uniqueBy(
      lesson.flatMap(({ visual }) => visual.cells.filter(mark => mark.role !== "clue")),
      mark => mark.cell
    ),
    cands: uniqueBy(
      lesson.flatMap(({ visual }) => visual.cands.filter(mark => ["on", "a", "b"].includes(mark.role))),
      mark => keyOf(mark)
    ),
    links: [],
  }).visual;
/** 결과 장면에서 해법 그림 전체 대신 장면들의 근거만 모으는 해법 */
const FOCUSED_RESULT = new Set(["hidden-rectangle"]);

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
export const explainStep = (scene, board) => {
  const { step } = scene;
  const lesson = lessonOf(scene, board);
  if (step.technique === "hidden-single") {
    const [{ unit }] = step.visual.units;
    const [[target, digit]] = step.placements;
    const area = unitName(unit);
    return [
      ...lesson,
      resultFrame(
        step,
        lesson,
        `이제 ${area}에서 ${josa(digit, "을")} 넣을 수 있는 자리는 ${cellName(target)}뿐이에요. 그 칸에 다른 후보가 있어도 ${area}의 ${josa(digit, "은")} 여기에 넣어야 해요.`
      ),
    ];
  }
  return [
    ...lesson,
    resultFrame(step, lesson, undefined, FOCUSED_RESULT.has(step.technique) ? lessonBasis(lesson) : undefined),
  ];
};

/** 전문가·확장 해법 여부 @param {string} id */
export const isExpertTechnique = id => ALL_TECHNIQUE_BY_ID[id]?.tier === 4 || HINT_ONLY_IDS.has(id);

/** @param {Scene} scene */
const briefRectangle = ({ step, cands }) => {
  const corners = step.cells.slice(0, 4);
  const [p, q] = step.digits;
  const pair = join([p, q]);
  const pairMask = bit(p) | bit(q);
  const roof = corners.filter(cell => cands[cell] !== pairMask);
  const [target, gone] = step.eliminations[0];
  const keep = p === gone ? q : p;
  const [unit] = step.visual.units.map(mark => mark.unit);
  switch (step.technique) {
    case "unique-rectangle-1":
      return `세 모서리에 ${pair}만 남았어요. ${cellName(target)}까지 이 두 숫자 중 하나로 채우면 사각형을 뒤집은 두 번째 해가 생겨요. 이 칸에는 다른 후보가 필요해요.`;
    case "unique-rectangle-2":
    case "unique-rectangle-5":
      return `두 번째 해를 피하려면 ${cellList(roof)} 중 한 칸에 추가 후보 ${josa(gone, "이")} 들어가야 해요. 이 자리들을 모두 보는 칸에 같은 숫자를 넣을 수 없어요.`;
    case "unique-rectangle-3": {
      const extras = step.cells.slice(4);
      const union = extras.reduce(
        (mask, cell) => mask | cands[cell],
        roof.reduce((mask, cell) => mask | (cands[cell] & ~pairMask), 0)
      );
      return `두 번째 해를 피하려면 지붕 ${cellList(roof)}에서 추가 숫자를 하나 이상 써야 해요. ${unitName(unit)}에서 지붕이 차지하는 한 자리와 ${josa(cellList(extras), "이")} 함께 ${josa(join(digitsOf(union)), "을")} 모두 써요.`;
    }
    case "unique-rectangle-4":
      return `${unitName(unit)}의 ${keep} 자리는 지붕 ${cellList(roof)}뿐이에요. 다른 지붕에 ${josa(gone, "이")} 오면 사각형이 ${ro(pair)}만 채워져 두 번째 해가 생겨요.`;
    case "unique-rectangle-6":
      return `${unitList(step.visual.units.map(mark => mark.unit))}의 ${gone} 자리가 네 모서리에 묶여 있어요. ${cellList(roof)} 쪽 대각선에 ${josa(gone, "을")} 넣으면 사각형이 ${ro(pair)}만 채워져 두 번째 해가 생겨요.`;
    default: {
      const [row, col] = CELL_UNITS[target];
      return `${cellName(target)}에 ${josa(gone, "을")} 넣으면 ${unitName(row)}과 ${unitName(col)}의 ${josa(keep, "이")} 두 이웃 모서리로 밀려요. 맞은편 모서리에도 ${gone}만 남아 사각형이 ${ro(pair)}만 채워지고 두 번째 해가 생겨요.`;
    }
  }
};

/** @param {Scene} scene @param {number[]} board */
const briefRule = (scene, board) => {
  const { step, cands } = scene;
  if (step.petals) {
    const [stem] = step.cells;
    const [[target, z]] = step.eliminations;
    return `중심 ${cellName(stem)}의 선택마다 후보 하나를 잃는 묶음이 있어요. 칸 수만큼 남은 숫자를 모두 써야 해서 어떤 경우든 ${josa(z, "이")} 들어가요. ${cellName(target)}에서 그 자리들을 모두 볼 수 있어요.`;
  }
  if (step.skLoop) {
    const { anchors, locks } = step.skLoop;
    const example = skExample(step, step.skLoop);
    return `${cellList(anchors)} 둘레의 ${step.cells.length}칸은 표시한 행·열·상자의 숫자 ${locks.length}자리로만 채울 수 있어요. 모두 안에서 써야 하므로 덮개 단위에서 선택한 칸 밖의 후보는 빠져요.${example ? ` ${example.text}` : ""}`;
  }
  if (step.forcingNet) {
    const proof = step.forcingNet;
    const [start] = proof.placements;
    if ("contradiction" in proof)
      return `${name(start)}를 넣고 싱글을 따라가면 모순이 생겨요. ${contradictionText(proof.contradiction)}`;
    return `${name(start)}를 넣는다고 두면 두 경우로 좁혀져요. ${binaryReason(proof)} 싱글을 따라가면 ${splitOutcome(proof)} 어느 쪽이든 모순이라 처음 가정이 틀렸어요.`;
  }
  if (step.forcing) {
    const [[cell, digit]] = step.forcing.placements;
    return `${cellName(cell)}에 ${josa(digit, "을")} 넣었다고 두고 싱글만 따라가면 모순이 생겨요. ${contradictionText(step.forcing.contradiction)}`;
  }
  if (step.technique === "pointing" || step.technique === "claiming") {
    const [base, cover] = step.visual.units.map(mark => unitName(mark.unit));
    const [digit] = step.digits;
    return `${base}에서 ${josa(digit, "이")} 들어갈 수 있는 자리는 모두 ${cover} 안에 있어요. ${cover}의 ${digit}도 그 자리에서 채워지므로, ${base} 밖에 있는 ${cover}의 ${digit} 후보를 지워요.`;
  }
  if (step.technique.startsWith("finned-") || step.technique.startsWith("sashimi-")) {
    const bases = unitList(step.visual.units.filter(mark => mark.role === "base").map(mark => mark.unit));
    const covers = unitList(step.visual.units.filter(mark => mark.role === "cover").map(mark => mark.unit));
    const fin = step.visual.cands.find(mark => mark.role === "b");
    if (fin) {
      const [digit] = step.digits;
      const box = unitName(18 + boxOf(fin.cell));
      return `지느러미가 모두 빠지면 ${josa(covers, "은")} ${bases} 안에서 ${josa(digit, "을")} 하나씩 채워요. 지느러미에 하나라도 들어가면 ${box}의 다른 자리에서는 ${josa(digit, "이")} 빠져요. 두 경우에 공통으로 빠지는 후보를 찾아요.`;
    }
  }
  if (step.technique === "full-house" && step.visual.units[0] && step.placements[0]) {
    const [{ unit }] = step.visual.units;
    const [[cell]] = step.placements;
    return `${unitName(unit)}에서 남은 빈칸은 ${cellName(cell)} 하나뿐이에요. 이 단위에 빠진 숫자가 바로 이 칸에 들어가요.`;
  }
  if (step.technique === "naked-single" && step.placements[0]) {
    const [[cell]] = step.placements;
    const missing = digitsOf(createGrid(board).cands[cell] & ~cands[cell]);
    return missing.length
      ? `놓인 숫자를 빼고, 현재 후보에서 이미 제외된 ${join(missing)}까지 빼면 ${cellName(cell)}에는 후보 하나만 남아요.`
      : `${cellName(cell)}의 행·열·상자에 이미 놓인 숫자를 빼면 이 칸에 들어갈 수 있는 후보는 하나뿐이에요.`;
  }
  if (step.technique === "hidden-single" && step.visual.units[0] && step.placements[0]) {
    const [{ unit }] = step.visual.units;
    const [[cell, digit]] = step.placements;
    const others = UNITS[unit].filter(other => other !== cell && !board[other]);
    const fresh = createGrid(board).cands;
    // 놓인 숫자로 막힌 칸과, 앞에서 후보를 지워 막힌 칸을 나눠 말한다
    const noted = others.filter(other => fresh[other] & bit(digit)).length;
    const reason = noted
      ? `같은 행·열·상자에 이미 ${josa(digit, "이")} 있거나 후보에서 ${josa(digit, "이")} 빠져 있어요`
      : `같은 행·열·상자에 이미 ${josa(digit, "이")} 있어요`;
    return `${unitName(unit)}에서 ${josa(digit, "이")} 들어갈 자리를 찾아보세요. 다른 빈칸 ${others.length}곳은 ${reason}. 남는 자리는 하나뿐이에요.`;
  }
  if (/^(?:naked|hidden)-(?:pair|triple|quad)$/.test(step.technique) && step.visual.units[0]) {
    const [{ unit }] = step.visual.units;
    const digits = join(step.digits);
    const cells = cellList(step.cells);
    return step.technique.startsWith("hidden-")
      ? `${unitName(unit)}에서 ${josa(digits, "이")} 들어갈 수 있는 자리는 ${cells}뿐이에요. 이 칸들에 함께 적힌 다른 후보를 지워요.`
      : `${unitName(unit)}의 ${cells}에는 후보 ${digits}만 남아 있어요. ${unitName(unit)}의 다른 칸에서 이 후보들을 지워요.`;
  }
  if (["x-wing", "swordfish", "jellyfish", "franken-swordfish"].includes(step.technique)) {
    const bases = unitList(step.visual.units.filter(mark => mark.role === "base").map(mark => mark.unit));
    const covers = unitList(step.visual.units.filter(mark => mark.role === "cover").map(mark => mark.unit));
    const [digit] = step.digits;
    return `${bases}에서 후보 ${digit}의 자리는 모두 ${covers} 안에 있어요. ${covers}의 ${bases} 바깥 자리에서 후보 ${josa(digit, "을")} 지워요.`;
  }
  if ((step.technique === "skyscraper" || step.technique === "two-string-kite") && step.chain) {
    const [[a1, digit], [a2], [b1], [b2]] = step.chain;
    const [ua, ub] = step.visual.units.map(mark => mark.unit);
    const meet = commonHouse(a2, b1);
    return `${josa(unitName(ua), "과")} ${unitName(ub)}의 후보 ${digit} 두 쌍이 ${meet === undefined ? "한 단위" : unitName(meet)}에서 만나, 반대쪽 끝 ${josa(cellName(a1), "과")} ${cellName(b2)} 중 한 칸에는 반드시 ${josa(digit, "이")} 들어가요.`;
  }
  if ((step.technique === "xy-wing" || step.technique === "xyz-wing") && step.eliminations[0]) {
    const [a, b, c] = step.cells;
    const [[, z]] = step.eliminations;
    const who =
      step.technique === "xyz-wing"
        ? `중심 ${josa(cellName(a), "이나")} 날개 ${cellName(b)}·${cellName(c)}`
        : `날개 ${cellName(b)}·${cellName(c)}`;
    return `중심 ${cellName(a)}에 어느 후보가 들어가도 ${who} 중 한 칸에는 ${josa(z, "이")} 들어가요. 이 자리들을 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
  }
  if (step.technique === "w-wing" && step.eliminations[0]) {
    const [a, b] = step.cells;
    const [[, z]] = step.eliminations;
    const [, { from, to }] = step.visual.links;
    const x = from[1];
    const unit = strongHouse(cands, from, to);
    return `${josa(cellName(a), "과")} ${cellName(b)}에 모두 ${josa(x, "을")} 넣으면 ${unitName(unit)}의 두 자리(${cellList([from[0], to[0]])})가 각각 막혀요. 그 단위에는 ${josa(x, "이")} 필요하므로 두 날개 중 하나에는 ${josa(z, "이")} 들어가요.`;
  }
  if (step.technique.startsWith("unique-rectangle-") || step.technique === "hidden-rectangle") {
    return briefRectangle(scene);
  }
  if (
    step.technique === "empty-rectangle" &&
    step.visual.units.length >= 2 &&
    step.visual.links[0] &&
    step.eliminations[0]
  ) {
    const [box, line] = step.visual.units;
    const [{ from, to }] = step.visual.links;
    const [[, digit]] = step.eliminations;
    return `${unitName(box.unit)}의 후보 ${josa(digit, "은")} 십자 모양 안에만 있고, ${unitName(line.unit)}의 강한 링크(${cellName(from[0])}·${cellName(to[0])})와 이어져 두 경우 모두 겹치는 자리의 ${digit} 후보가 빠져요.`;
  }
  if (step.technique === "remote-pairs" && step.cells.length >= 4 && step.digits.length >= 2) {
    const [x, y] = step.digits;
    const first = step.cells[0];
    const last = step.cells[step.cells.length - 1];
    return `${josa(cellName(first), "과")} ${cellName(last)}까지 ${step.cells.length}칸이 ${x}·${y} 두 후보로 번갈아 이어져, 양 끝에는 ${josa(x, "과")} ${josa(y, "이")} 하나씩 들어가요. 두 끝을 모두 보는 칸에는 두 숫자 모두 넣을 수 없어요.`;
  }
  if (step.technique === "bug-plus-one" && step.placements[0]) {
    const [[cell]] = step.placements;
    return `${cellName(cell)}만 후보가 세 개예요. 후보 하나를 빼서 각 단위의 미배치 숫자 자리가 모두 두 곳이 되면, 모든 빈칸의 두 후보를 맞바꿔 두 번째 해를 만들 수 있어요. 유일해를 지키려면 그 후보가 필요해요.`;
  }
  if (step.technique === "simple-colors" && step.digits[0]) {
    const [digit] = step.digits;
    const removed = new Set(step.eliminations.map(([cell]) => cell));
    const wrap = step.cells.some(cell => removed.has(cell));
    return wrap
      ? `후보 ${josa(digit, "을")} 강한 링크로 번갈아 A·B 그룹으로 나누면, 한 그룹 안에 같은 단위로 부딪히는 두 칸이 생겨요. 그 그룹의 후보를 모두 지워요.`
      : `후보 ${josa(digit, "을")} 강한 링크로 번갈아 A·B 그룹으로 나누면 둘 중 한 그룹이 전부 들어가요. A와 B를 모두 보는 칸에서 ${digit} 후보를 지워요.`;
  }
  if (step.technique === "3d-medusa") {
    const { contradiction, falseRole, all } = medusaGroups(step);
    if (contradiction) {
      const side = step.eliminations;
      const { pair, empty } = medusaConflict(side, cands);
      const label = falseRole.toUpperCase();
      if (pair)
        return `${label} 그룹이 맞으면 ${name(pair[0])}와 ${name(pair[1])}가 모두 들어가요. ${conflictReason(pair[0], pair[1])} 그래서 이 그룹은 맞을 수 없어요.`;
      if (empty >= 0)
        return `${label} 그룹을 쓰면 ${cellName(empty)}의 ${join(digitsOf(cands[empty]))} 후보가 모두 막혀요. 빈칸을 채울 수 없으므로 이 그룹은 맞을 수 없어요.`;
    } else {
      const [target] = step.eliminations;
      const [a, b] = colorTrapWitnesses(target, all);
      if (a && b)
        return `강한 링크를 따르면 A·B 중 한 그룹이 모두 들어가요. ${name(target)}는 A의 ${name([a.cell, a.digit])}와 B의 ${name([b.cell, b.digit])}에 각각 부딪혀 어느 경우에도 빠져요.`;
    }
  }
  if (step.technique === "als-xz" && step.eliminations[0]) {
    const z = step.eliminations[0][1];
    const x = step.digits.find(digit => digit !== z);
    const aCells = step.visual.cells.filter(mark => mark.role === "a").map(mark => mark.cell);
    const bCells = step.visual.cells.filter(mark => mark.role === "b").map(mark => mark.cell);
    if (x !== undefined && aCells.length && bCells.length) {
      return `묶음 A(${cellList(aCells)})와 묶음 B(${cellList(bCells)})는 후보 ${josa(x, "을")} 동시에 쓸 수 없어, 적어도 한쪽 묶음에 ${josa(z, "이")} 반드시 들어가요. 두 묶음의 ${z} 자리를 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
    }
  }
  if (step.technique === "als-chain" && step.eliminations[0]) {
    const labels = [...new Set(step.visual.cells.map(mark => mark.group).filter(Boolean))];
    const z = step.eliminations[0][1];
    const links = step.alsLinks ?? [];
    if (labels.length >= 2) {
      const first = labels[0];
      const last = labels[labels.length - 1];
      return `묶음 ${first}부터 묶음 ${last}까지(${join(links)} 연결) 이어져, 묶음 ${first}와 묶음 ${last} 중 적어도 한쪽에는 ${josa(z, "이")} 반드시 들어가요. 묶음 ${first}와 묶음 ${last}의 ${z} 자리를 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
    }
  }
  if (step.technique === "sue-de-coq" && step.visual.units.length >= 2) {
    const [line, box] = step.visual.units;
    const center = [...new Set(step.visual.cands.filter(mark => mark.role === "on").map(mark => mark.cell))];
    return `${josa(unitName(line.unit), "과")} ${unitName(box.unit)}의 교차 칸(${cellList(center)})과 바깥 묶음 A·B의 후보가 딱 맞아떨어져, 각 묶음의 숫자를 해당 단위의 나머지 칸에서 지워요.`;
  }
  if (step.chain && step.chain.length >= 2) {
    const first = single(step.chain[0]);
    const last = single(step.chain[step.chain.length - 1]);
    return `${nodeName(first)}부터 ${nodeName(last)}까지 강한 링크와 약한 링크가 번갈아 이어져, 양 끝 중 하나는 반드시 들어가요. 두 끝과 모두 부딪히는 후보를 지워요.`;
  }
  if (step.nodes && step.nodes.length >= 2) {
    const first = step.nodes[0];
    const last = step.nodes[step.nodes.length - 1];
    return step.technique === "continuous-loop"
      ? `${nodeName(first)}에서 출발한 강한 링크와 약한 링크가 ${nodeName(last)}를 거쳐 고리로 닫혀요. 고리 안의 모든 약한 링크는 양쪽 중 하나가 반드시 들어가므로, 양쪽과 부딪히는 바깥 후보를 지워요.`
      : `묶음 노드를 포함한 강한 링크와 약한 링크가 ${nodeName(first)}부터 ${nodeName(last)}까지 번갈아 이어져, 양 끝 중 하나는 반드시 들어가요. 두 끝과 모두 부딪히는 후보를 지워요.`;
  }
  return SUMMARY[step.technique];
};

/**
 * 힌트 설명 설정("full" | "brief")에 맞춰 장면을 고른다.
 * - full(자세히): 실제 자리와 후보로 근거를 따라간다. 일반 체인은 링크의 뜻부터 소개한다.
 * - brief(요약): 독립적으로 읽히는 핵심 규칙을 현재 판의 근거에 붙이고 결론을 따로 보여 준다.
 * @param {Scene} scene @param {number[]} board @param {"full" | "brief"} [detail]
 * @returns {Explanation[]}
 */
export const explainStepForDetail = (scene, board, detail = "full") => {
  const frames = explainStep(scene, board);
  const { step } = scene;
  if (detail === "brief") {
    const result = /** @type {Explanation} */ (frames.at(-1));
    const { visual } = result;
    const cell = step.placements[0]?.[0];
    const cells = step.technique === "hidden-single" ? visual.cells.filter(mark => mark.cell !== cell) : visual.cells;
    return [
      frame(briefRule(scene, board) ?? frames[0].text, {
        ...visual,
        cells,
        cands:
          step.technique === "bug-plus-one"
            ? onCands(digitsOf(scene.cands[cell]).map(digit => [cell, digit]))
            : visual.cands.filter(mark => mark.role !== "off" && mark.role !== "place"),
      }),
      result,
    ];
  }
  if (!step.chain || !isExpertTechnique(step.technique)) return frames;
  const firstLinks = step.visual.links.slice(0, 2);
  return [
    frame(
      "강한 링크(실선)는 한쪽이 빠지면 다른 쪽을 써야 한다는 뜻이에요. 약한 링크(점선)는 한쪽을 쓰면 다른 쪽이 빠진다는 뜻이에요. 첫 후보가 빠진다고 가정하고 두 링크를 번갈아 따라가 볼게요.",
      { links: firstLinks, cands: onCands(firstLinks.flatMap(link => [link.from, link.to])) }
    ),
    ...frames,
  ];
};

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

/**
 * 설명 글에서 좌표(행·열·상자)뿐 아니라 그룹(A·B·C·D, 중심, 날개), 링크(강한·약한),
 * 지시어("이 칸"·"이 칸들")까지 현재 장면의 보드 대상으로 연결한다.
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

  /** @type {HintTextPart[]} */
  const out = [];
  for (const part of base) {
    if (part.cell !== undefined || part.unit !== undefined) {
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
      out.push(resolved);
      at = start + whole.length;
    }
    if (at < part.text.length) out.push({ text: part.text.slice(at) });
  }
  return out;
};
