// 한 수를 보드에서 차례대로 읽을 수 있는 설명 장면으로 바꾼다.
// 장면 = 관찰 → 이유 → 결론. 마지막 장면(결과)은 앞 장면들에서 보인 근거(단서 칸·막힌 후보·근거 후보·링크)를
// 모두 모아 "근거와 결과"로 함께 보인다 — 마지막에 본 단위의 근거만 남지 않게.
import {
  CELL_UNITS,
  UNITS,
  bit,
  boxOf,
  cellName,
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
/** @typedef {{ text: string, visual: Visual, examples?: number[][] }} Explanation */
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
      `${unitName(unit)}에 이미 놓인 숫자는 ${josa(join(sortNum(placed.map(index => board[index]))), "이에요")}. 한 단위에는 1부터 9까지 한 번씩 들어가야 하므로 빠진 숫자는 ${digit} 하나예요.`,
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
        `${josa(join(rest), "은")} 행·열·상자에 놓여 있지 않지만, 메모나 앞 장면에서 이미 ${cellName(cell)}의 후보에서 지운 숫자예요.`,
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
          ? `${excluded}의 후보에는 ${josa(digit, "이")} 없어요. 현재 메모나 앞 장면에서 이미 지운 후보예요.`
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
      `이 자리들은 모두 ${unitName(cover.unit)}에도 속해 있어요. 그러니 ${unitName(cover.unit)}의 ${josa(digit, "은")} ${josa(unitName(base.unit), "과")} 겹치는 칸에서 채워져요.`,
      { units: [base, cover], cands: support }
    ),
    frame(
      `따라서 ${unitName(cover.unit)}에서 ${unitName(base.unit)} 밖에 있는 칸에는 ${josa(digit, "이")} 들어갈 수 없어요.`,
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
        `${count(n)} 숫자가 ${count(n)} 칸에만 들어갈 수 있으니, 이 칸들은 ${josa(digits, "이")} 하나씩 나눠 차지해요. 그러니 이 칸들에는 ${digits} 말고 다른 숫자가 들어갈 수 없어요.`,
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
      `${count(n)} 칸에 ${count(n)} 숫자이므로 ${josa(digits, "은")} 이 칸들에 하나씩 들어가야 해요. 어느 칸에 어느 숫자가 들어갈지는 몰라도 ${unitName(unit)}의 ${josa(digits, "은")} 모두 여기서 채워져요.`,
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
  const coverKind = lineKind(covers[0].unit);
  return [
    ...bases.map(({ unit }) => {
      const spots = candidates.filter(mark => UNITS[unit].includes(mark.cell));
      return frame(
        `${unitName(unit)}에서 후보 ${josa(digit, "이")} 들어갈 수 있는 자리는 ${cellList(spots.map(mark => mark.cell))}뿐이에요.`,
        { units: [house(unit)], cands: spots }
      );
    }),
    frame(
      `${count(n)} ${baseKind}(${baseNames})의 ${digit} 자리는 모두 ${coverNames} 안에 있어요. ${baseKind}마다 ${josa(digit, "이")} 하나씩 들어가야 하는데 같은 ${coverKind}에는 두 번 들어갈 수 없으니, ${count(n)} ${baseKind}의 ${josa(digit, "은")} ${josa(coverNames, "을")} 하나씩 나눠 차지해요.${
        bases.some(({ unit }) => candidates.filter(mark => UNITS[unit].includes(mark.cell)).length < n)
          ? ` ${baseKind}마다 ${coverKind} ${count(n)} 곳에 모두 자리가 있을 필요는 없어요. 합쳐서 ${count(n)} ${coverKind} 안에만 있으면 돼요.`
          : ""
      }`,
      { units: [...bases, ...covers], cands: candidates }
    ),
    frame(
      `그러면 ${coverNames}의 ${josa(digit, "은")} 모두 ${baseNames} 안에서 채워져요. 그래서 ${coverNames}에서 ${baseNames} 밖에 있는 칸에는 ${josa(digit, "이")} 들어갈 수 없어요.`,
      { units: covers, cands: candidates }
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
          ? ` 지느러미를 빼고 나면 일부 줄의 자리가 기본 ${FISH[n]}보다 더 좁게 몰린 '사시미' 모양이지만, 따지는 방법은 같아요.`
          : ""
      }`,
      { units: [...bases, ...covers], cands: [...core, ...fins] }
    ),
    frame(
      `경우 1 · 지느러미가 모두 빠지면 ${baseNames}에 하나씩 들어갈 ${josa(digit, "은")} ${josa(coverNames, "을")} 하나씩 차지해요. 그래서 ${coverNames} 중 ${baseNames} 밖에 있는 ${targets}에는 ${josa(digit, "이")} 들어갈 수 없어요.`,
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
      `경우 2 · 지느러미 중 한 곳에 ${josa(digit, "이")} 들어간다면 같은 ${unitName(box)}의 다른 칸에는 ${josa(digit, "이")} 들어갈 수 없어요. ${targets}도 ${unitName(box)}에 있으므로 이번에도 ${josa(digit, "이")} 빠져요.`,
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
      `${unitName(box.unit)}에서 후보 ${josa(digit, "은")} ${cellList(cross.map(mark => mark.cell))}에만 있어요. 이 자리들은 한 행과 한 열이 만나는 십자 모양 안에 모여 있어서, 상자의 ${josa(digit, "은")} 그 행이나 그 열 중 한 곳에 들어가요.`,
      { units: [house(box.unit)], cands: cross }
    ),
    frame(
      `${unitName(line.unit)}에서 ${josa(digit, "이")} 들어갈 수 있는 자리는 ${name(from)}와 ${name(to)} 두 곳뿐이에요. ${name(to)}가 들어가면 같은 줄의 ${name([target, digit])}는 빠져요.`,
      {
        units: [house(line.unit)],
        cands: [...onCands([from]), ...onCands([to], "assumed-in"), ...onCands([[target, digit]], "assumed-out")],
        links: step.visual.links,
      }
    ),
    frame(
      `반대로 ${name(from)}가 들어가면 상자에서 같은 줄(${unitName(arm.unit)})의 자리가 모두 막혀요. 상자 안의 ${josa(digit, "은")} ${unitName(remainingHouse)}에 들어가야 하므로 ${name([target, digit])}는 이번에도 빠져요.`,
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
        `${josa(cellName(a), "과")} ${josa(cellName(b), "은")} 후보가 똑같이 ${x}·${z} 두 개예요. 둘 중 하나라도 ${josa(z, "이")} 아니면 그 칸은 ${josa(x, "이에요")}.`,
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
        `${link === undefined ? "" : `${unitName(link)}에서 `}${josa(x, "이")} 들어갈 수 있는 자리는 ${josa(cellName(middle.from[0]), "과")} ${cellName(middle.to[0])} 두 곳뿐이에요. ${josa(cellName(middle.from[0]), "은")} ${josa(cellName(a), "과")}, ${josa(cellName(middle.to[0]), "은")} ${josa(cellName(b), "과")} 같은 줄이나 상자에 있어요.`,
        {
          units: link === undefined ? [] : [house(link)],
          cells: [focus(a), focus(b)],
          cands: onCands([middle.from, middle.to]),
        }
      ),
      frame(
        `만약 두 칸이 모두 ${josa(x, "이면")} 두 자리의 ${josa(x, "이")} 모두 막혀서 ${link === undefined ? "그 단위" : unitName(link)}에 ${josa(x, "을")} 넣을 곳이 없어요. 그래서 둘 중 적어도 한 칸은 ${josa(z, "이에요")}.`,
        {
          cells: [focus(a), focus(b)],
          cands: [...onCands([first.from, last.to], "assumed-in"), ...onCands([middle.from, middle.to], "assumed-out")],
        }
      ),
      frame(
        `${josa(cellName(a), "과")} ${cellName(b)} 중 한 칸에는 반드시 ${josa(z, "이")} 들어가므로, 두 칸을 모두 보는 ${targets}에는 ${josa(z, "이")} 들어갈 수 없어요.`,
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
      `중심 A(${cellName(a)})의 후보는 ${josa(join(center), "이에요")}. 날개 B(${cellName(b)})에는 ${join(digitsOf(cands[b]))}, 날개 C(${cellName(c)})에는 ${join(digitsOf(cands[c]))} 두 후보만 있어요. 두 날개 모두 후보 ${josa(z, "을")} 가지고 있고, 각각 중심 A와 같은 단위를 하나 이상 공유해요.`,
      { cells: marks, cands: step.visual.cands.filter(mark => mark.role === "on") }
    ),
    ...[b, c].map(wing => {
      const digit = /** @type {number} */ (digitsOf(cands[wing]).find(d => d !== z));
      return frame(
        `중심 A에 ${josa(digit, "이")} 들어가면, 중심을 보는 날개 ${cellName(wing)}에서는 ${josa(digit, "이")} 빠져요. 그 날개에는 ${z}만 남아요.`,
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
        ? `어느 경우든 중심 A나 날개 B·C 중 한 칸은 ${josa(z, "이에요")}. 세 칸을 모두 보는 ${targets}에는 ${josa(z, "이")} 들어갈 수 없어요.`
        : `중심 A에 어느 후보가 들어가도 날개 B와 C 중 한 칸은 ${josa(z, "이에요")}. 두 날개를 모두 보는 ${targets}에는 ${josa(z, "이")} 들어갈 수 없어요.`,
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
      `${cellList(corners)} 네 칸을 보세요. 두 행과 두 열에 걸치고 상자는 두 개뿐인 사각형이에요. 네 칸 모두 후보 ${josa(join(pair), "을")} 가지고 있고, ${bare.length ? `${josa(cellList(bare), "은")} ${join(pair)} 두 후보만 남아 있어요.` : "다른 후보도 함께 있어요."}`,
      { cells: marks, cands: pairMarks }
    ),
    {
      ...frame(
        `네 칸이 ${josa(p, "과")} ${ro(q)}만 채워지면, 아래 배치 1과 배치 2처럼 두 숫자를 맞바꿔도 규칙이 그대로 지켜져 해가 둘이 돼요. 상자마다 사각형의 두 칸이 들어 있어 맞바꿔도 상자 안 숫자가 그대로이기 때문이에요(네 상자에 걸친 사각형은 맞바꾸면 상자가 깨져서 이 해법을 쓸 수 없어요). 해가 하나뿐인 퍼즐이니 이런 일은 없어요.`,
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
      `그래서 ${josa(cellList(roof), "을")} 모두 보는 ${targetCells(step)}에는 ${josa(x, "이")} 들어갈 수 없어요.`,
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
          `지붕 ${josa(roofNames, "은")} ${join(pair)} 말고도 후보 ${josa(join(extras), "을")} 가지고 있어요. 두 지붕이 모두 ${join(pair)} 중 하나가 될 수는 없으니, 적어도 한 곳에는 ${join(extras)} 중 하나가 들어가요. 그래서 두 지붕을 후보가 ${join(extras)}인 칸 하나처럼 볼 수 있어요.`,
          {
            cells: roof.map(focus),
            cands: onCands(
              roof.flatMap(cell => digitsOf(cands[cell] & ~pairMask).map(d => /** @type {Mark} */ ([cell, d])))
            ),
          }
        ),
        frame(
          `${unitName(unit)}에서 이 가상의 칸과 ${cellList(extraCells)}의 후보를 합치면 ${join(all)}, ${count(k)} 개예요. ${count(k)} 칸에 ${count(k)} 숫자이므로 네이키드 서브셋처럼 이 숫자들이 이 칸들에 하나씩 들어가요. 그래서 ${unitName(unit)}의 다른 칸에는 ${josa(join(all), "이")} 들어갈 수 없어요.`,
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
          `이때 다른 지붕에 ${josa(gone, "이")} 들어가면 네 칸이 ${ro(join(pair))}만 채워져 해가 둘이 돼요. 그래서 두 지붕 모두에서 ${josa(gone, "을")} 지울 수 있어요.`,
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
        frame(`그래서 지붕 ${count(roof.length)} 칸을 모두 보는 ${targets}에는 ${josa(gone, "이")} 들어갈 수 없어요.`, {
          cells: roof.map(focus),
          cands: onCands(roof.map(cell => /** @type {Mark} */ ([cell, gone]))),
        }),
      ];
    case "unique-rectangle-6": {
      const other = /** @type {number} */ (pair.find(digit => digit !== gone));
      return [
        ...intro,
        frame(
          `${unitList(units)}에서 ${josa(gone, "은")} 사각형의 네 칸에만 들어갈 수 있어요. 각 행과 열에 하나씩 들어가야 하므로 ${josa(gone, "은")} 대각선의 두 칸, 곧 바닥 쪽 대각선(${floorNames})이나 지붕 쪽 대각선(${roofNames})에 들어가요.`,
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
      `${cellName(cell)}의 행·열·상자에서 후보 ${digit}의 자리는 이 칸을 넣어 ${new Set(spots.map(list => list.length)).size === 1 ? `각각 ${spots[0].length}곳` : `${spots.map(list => list.length).join("·")}곳`}이에요. 이 칸의 ${josa(digit, "을")} 빼면 어느 단위에서나 자리가 두 곳씩 남아요.`,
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
      `이 상태에서 해를 하나 찾았다고 해 볼게요. 모든 빈칸에서 고른 숫자를 다른 후보로 바꾸면, 각 행·열·상자에서 숫자마다 두 자리 중 쓰는 자리만 바뀌어요. 그래서 또 다른 해가 생겨요. 해가 하나인 판에서는 이 상태가 될 수 없으니, ${cellName(cell)}에서 빼 봤던 후보는 실제로 들어가야 해요.`,
      { cells: [focus(cell)], cands: onCands([[cell, digit]], "assumed-out") }
    ),
  ];
};

// ---- 색칠 ----

/** @param {Scene} scene */
const explainColors = ({ step, cands }) => {
  const [digit] = step.digits;
  const removed = new Set(step.eliminations.map(([cell]) => cell));
  const wrap = step.cells.some(cell => removed.has(cell));
  const known = step.visual.cands.find(mark => mark.role === "a" || mark.role === "b");
  const opposite = known?.role === "a" ? "b" : "a";
  const groups = step.visual.cands
    .filter(mark => step.cells.includes(mark.cell))
    .map(mark => ({ ...mark, role: mark.role === "off" ? opposite : mark.role }));
  const [first] = step.visual.links;
  const sides = groups.filter(mark => mark.role === opposite && removed.has(mark.cell));
  const label = (/** @type {string} */ role) => `${role.toUpperCase()} 그룹`;
  const meetIn = (/** @type {number} */ a, /** @type {number} */ b) =>
    unitName(/** @type {number} */ (commonHouse(a, b)));
  /** 같은 그룹 두 칸이 서로 본다 → 그 그룹이 거짓 */
  const witness = sides.find(left => sides.some(right => left !== right && sees(left.cell, right.cell)));
  const second = sides.find(mark => witness && mark !== witness && sees(mark.cell, witness.cell));
  /** 지울 칸마다 그 칸을 보는 A·B 그룹 칸(보여 줄 만큼만) */
  const SHOWN = 3;
  const seen = step.eliminations.slice(0, SHOWN).map(([target]) => ({
    target,
    a: groups.find(mark => mark.role === "a" && sees(mark.cell, target)),
    b: groups.find(mark => mark.role === "b" && sees(mark.cell, target)),
  }));
  const more = step.eliminations.length - SHOWN;
  const pairText = wrap
    ? witness && second
      ? `${label(opposite)}인 ${josa(cellName(witness.cell), "과")} ${josa(cellName(second.cell), "은")} 같은 ${meetIn(witness.cell, second.cell)}에 있어요. 한 단위에 ${josa(digit, "이")} 두 번 들어갈 수 없으니 ${label(opposite)}이 맞을 수 없어요. 그래서 ${label(opposite)}의 후보는 모두 빠져요.`
      : step.detail
    : seen.every(({ a, b }) => a && b)
      ? `${seen
          .map(
            ({ target, a, b }) =>
              `${josa(cellName(target), "은")} ${label("a")}인 ${josa(cellName(/** @type {{ cell: number }} */ (a).cell), "과")} ${meetIn(target, /** @type {{ cell: number }} */ (a).cell)}에서, ${label("b")}인 ${josa(cellName(/** @type {{ cell: number }} */ (b).cell), "과")} ${meetIn(target, /** @type {{ cell: number }} */ (b).cell)}에서 만나요.`
          )
          .join(
            " "
          )} 어느 그룹이 맞아도 만나는 칸 중 하나에는 ${josa(digit, "이")} 들어가므로 ${step.eliminations.length > 1 ? "이 칸들에는" : "이 칸에는"} ${josa(digit, "을")} 넣을 수 없어요.${more > 0 ? ` 나머지 ${more}칸도 같은 방식으로 두 그룹을 모두 봐요.` : ""}`
      : step.detail;
  return [
    frame(
      `후보 ${digit}만 볼게요. ${strongReason(cands, first.from, first.to)} 그래서 둘 중 정확히 한 곳에 ${josa(digit, "이")} 들어가요(강한 링크).`,
      { cands: groups.filter(mark => mark.cell === first.from[0] || mark.cell === first.to[0]) }
    ),
    frame(
      `이런 강한 링크를 따라가며 후보를 A·B 두 그룹으로 번갈아 나눴어요. 링크 양쪽은 늘 다른 그룹이라, 한 그룹이 모두 맞으면 다른 그룹은 모두 빠져요. 어느 그룹이 맞는지는 아직 몰라요.`,
      { cands: groups, links: step.visual.links }
    ),
    frame(pairText, {
      cells: wrap ? [] : seen.map(({ target }) => focus(target)),
      cands: uniqueBy(
        /** @type {Visual["cands"]} */ (
          (wrap ? [witness, second] : seen.flatMap(({ a, b }) => [a, b])).flatMap(mark => (mark ? [mark] : []))
        ),
        mark => keyOf(mark)
      ),
    }),
  ];
};

/** @param {Scene} scene */
const explainMedusa = ({ step, cands }) => {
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
  const label = (/** @type {string} */ role) => `${role.toUpperCase()} 그룹`;
  const clash = (/** @type {Mark} */ [c, d], /** @type {Mark} */ [nc, nd]) =>
    c === nc ? d !== nd : d === nd && sees(c, nc);
  const [link] = step.visual.links;
  const intro = [
    frame(
      `먼저 강한 링크 하나를 볼게요. ${strongReason(cands, link.from, link.to)} 그래서 ${name(link.from)}와 ${name(link.to)} 중 정확히 하나가 들어가요. 하나가 빠지면 다른 하나가 들어가니, 둘을 서로 다른 색으로 칠해요.`,
      {
        cands: [link.from, link.to].map(([cell, digit]) => ({ cell, digit, role: roleOf([cell, digit]) })),
        links: [link],
      }
    ),
    frame(
      `이렇게 강한 링크를 따라 여러 숫자의 후보를 A·B 두 그룹으로 번갈아 칠했어요. 링크 양쪽은 늘 다른 그룹이라, 한 그룹이 모두 맞으면 다른 그룹은 모두 빠져요. 어느 그룹이 맞는지는 아직 몰라요.`,
      { cands: all, links: step.visual.links }
    ),
  ];
  if (contradiction) {
    const side = all.filter(mark => mark.role === falseRole).map(mark => /** @type {Mark} */ ([mark.cell, mark.digit]));
    /** @type {[Mark, Mark] | undefined} */
    let pair;
    for (const a of side) for (const b of side) if (!pair && a !== b && clash(a, b)) pair = [a, b];
    let reason;
    /** @type {Visual["cands"]} */
    let shown = [];
    /** @type {Visual["cells"]} */
    let cells = [];
    if (pair) {
      const [[c1, d1], [c2, d2]] = pair;
      reason =
        c1 === c2
          ? `${label(falseRole)}이 맞다면 ${cellName(c1)} 한 칸에 ${josa(d1, "과")} ${josa(d2, "이")} 함께 들어가야 해요.`
          : `${label(falseRole)}이 맞다면 ${josa(cellName(c1), "과")} ${cellName(c2)}에 모두 ${josa(d1, "이")} 들어가는데, 두 칸은 같은 ${unitName(/** @type {number} */ (commonHouse(c1, c2)))}에 있어요.`;
      shown = onCands(pair, "assumed-in");
    } else {
      const empty = cands.findIndex(
        (mask, cell) => mask && digitsOf(mask).every(d => side.some(node => clash([cell, d], node)))
      );
      reason =
        empty < 0
          ? step.detail
          : `${label(falseRole)}이 맞다면 ${cellName(empty)}의 후보 ${josa(join(digitsOf(cands[empty])), "이")} 모두 그 그룹 후보와 부딪혀 빠져요. 그 칸에 넣을 숫자가 없어져요.`;
      if (empty >= 0) {
        cells = [focus(empty)];
        shown = onCands(
          digitsOf(cands[empty]).map(d => /** @type {Mark} */ ([empty, d])),
          "assumed-out"
        );
      }
    }
    return [
      ...intro,
      frame(`${reason} 모순이므로 ${label(falseRole)}은 맞을 수 없고, ${label(falseRole)}의 후보는 모두 빠져요.`, {
        cells,
        cands: [...onCands(side, "assumed-in").filter(mark => !shown.some(s => keyOf(s) === keyOf(mark))), ...shown],
      }),
    ];
  }
  /** 지울 후보가 그룹 후보와 만나는 자리: "같은 칸에서" / "1행에서" */
  const meet = (/** @type {Mark} */ [cell], /** @type {number} */ other) =>
    cell === other ? "같은 칸에서" : `${unitName(/** @type {number} */ (commonHouse(cell, other)))}에서`;
  const SHOWN = 3;
  const explained = step.eliminations.slice(0, SHOWN).map(target => {
    const witnessA = all.find(mark => mark.role === "a" && clash(target, [mark.cell, mark.digit]));
    const witnessB = all.find(mark => mark.role === "b" && clash(target, [mark.cell, mark.digit]));
    return { target, witnessA, witnessB };
  });
  const more = step.eliminations.length - SHOWN;
  return [
    ...intro,
    ...explained.map(({ target, witnessA, witnessB }, i) => {
      if (!witnessA || !witnessB) return frame(step.detail);
      const a = name([witnessA.cell, witnessA.digit]);
      const b = name([witnessB.cell, witnessB.digit]);
      return frame(
        `${name(target)}를 볼게요. A 그룹이 맞으면 ${josa(a, "과")} ${meet(target, witnessA.cell)} 부딪혀요. B 그룹이 맞으면 ${josa(b, "과")} ${meet(target, witnessB.cell)} 부딪혀요. 어느 그룹이 맞아도 이 후보는 빠져요.${i === SHOWN - 1 && more > 0 ? ` 나머지 ${more}개 후보도 두 그룹 모두와 부딪혀요.` : ""}`,
        { cells: [focus(target[0])], cands: [witnessA, witnessB, ...onCands([target], "assumed-out")] }
      );
    }),
  ];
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
  return {
    digits,
    text: `묶음 ${josa(label, "은")} ${where}이고, 후보를 모으면 ${ro(join(digits))} ${count(digits.length)} 개예요. ${
      first
        ? `칸보다 숫자가 하나 많아서, 숫자 하나만 빠지면 나머지 숫자는 모두 ${cells.length === 1 ? "이 칸" : "이 칸들"}에 들어가야 해요.`
        : "이 묶음도 칸보다 숫자가 하나 많아요."
    }`,
  };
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
        ).text,
        {
          cells,
          cands: onCands(
            cells.flatMap(mark => digitsOf(cands[mark.cell]).map(digit => /** @type {Mark} */ ([mark.cell, digit])))
          ),
        }
      );
    }),
    frame(
      `두 묶음의 ${x} 자리는 모두 서로를 보고 있어요. 그래서 ${josa(x, "은")} A와 B에 동시에 들어갈 수 없고, 적어도 한 묶음에서는 빠져요.`,
      { cells: groups, cands: marks.filter(mark => mark.digit === x) }
    ),
    frame(
      `${josa(x, "이")} 빠진 묶음은 남은 숫자를 모두 써야 하므로 ${josa(z, "이")} 반드시 들어가요. 그러니 A의 ${z} 자리나 B의 ${z} 자리 중 하나에는 ${josa(z, "이")} 있어요. 양쪽 자리를 모두 보는 ${targetCells(step)}에는 ${josa(z, "이")} 들어갈 수 없어요.`,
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
    ...sets.map((cells, i) => frame(alsFrame(cells, cands, labels[i], i === 0).text, visual(i))),
    frame(
      `이웃한 묶음은 ${links.map((digit, i) => `${labels[i]}–${labels[i + 1]}가 ${ro(digit)}`).join(", ")} 이어져요. 이어진 두 묶음에서 그 숫자의 자리는 모두 서로를 봐서, 그 숫자는 두 묶음 중 한쪽에만 들어갈 수 있어요.`,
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
        ? `앞 장면에서 묶음 ${from}의 ${josa(missing, "이")} 빠졌어요.`
        : `묶음 ${from}에 ${josa(missing, "이")} 없다고 가정해 볼게요.`;
      const marks = (/** @type {number} */ index, /** @type {number} */ value) =>
        holders(cands, sets[index], value).map(cell => /** @type {Mark} */ ([cell, value]));
      return frame(
        `${start} 남은 숫자를 모두 써야 하므로 묶음 ${from}에는 ${josa(digit, "이")} 들어가요. 그러면 같은 숫자의 자리가 서로를 보는 묶음 ${to}에서는 ${josa(digit, "이")} 빠져요.`,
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
      `묶음 ${first}에 ${josa(z, "이")} 없으면, 마지막 묶음 ${last}에 남은 숫자를 모두 써야 해서 ${josa(z, "이")} 들어가요. 어느 쪽이든 두 끝 중 적어도 한쪽에 ${josa(z, "이")} 들어가므로, 두 묶음의 ${z} 자리를 모두 보는 ${targetCells(step)}에는 들어갈 수 없어요.`,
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
  const pick = (/** @type {Visual["cands"][number]["role"]} */ role) =>
    step.visual.cands.filter(mark => mark.role === role);
  return [
    frame(
      `${josa(lineName, "과")} ${josa(boxName, "이")} 겹치는 ${cellList(center)}, ${count(center.length)} 칸을 보세요. 후보를 모으면 ${ro(join(all))} ${count(all.length)} 개예요. 칸보다 숫자가 ${all.length - center.length}개 많아요.`,
      { units: [line, box], cands: pick("on") }
    ),
    frame(
      `${lineName}의 겹치지 않은 칸 ${josa(cellList(lineSet), "은")} 후보가 ${josa(join(lineDigits), "이에요")}. ${boxName}의 겹치지 않은 칸 ${josa(cellList(boxSet), "은")} 후보가 ${josa(join(boxDigits), "이에요")}. 두 묶음은 같은 숫자를 나눠 갖지 않고, 모두 겹친 칸의 후보 안에 있어요.`,
      { units: [line, box], cands: [...pick("a"), ...pick("b")] }
    ),
    frame(
      `겹친 칸과 ${lineName} 쪽 칸은 같은 줄이고, 겹친 칸과 ${boxName} 쪽 칸은 같은 상자예요. 두 묶음은 겹치는 숫자가 없으니 이 ${count(total)} 칸에는 모두 다른 숫자가 들어가요. ${count(total)} 칸에 ${join(all)} ${count(all.length)} 숫자이므로 하나씩 빠짐없이 들어가요.`,
      { units: [line, box], cands: [...pick("on"), ...pick("a"), ...pick("b")] }
    ),
    frame(
      `그래서 ${josa(join(lineDigits), "은")} ${lineName}의 다른 칸에, ${josa(join(boxDigits), "은")} ${boxName}의 다른 칸에 들어갈 수 없어요.${neutral.length ? ` 어느 묶음에도 없는 ${josa(join(neutral), "은")} 겹친 칸에 들어가므로 두 단위의 다른 칸 어디에도 들어갈 수 없어요.` : ""}`,
      { units: [line, box], cands: [...pick("on"), ...pick("a"), ...pick("b")] }
    ),
  ];
};

// ---- 체인 ----
// 링크 하나에 장면 하나를 쓰면 길어진다 → 강한 링크와 이어지는 약한 링크를 한 장면에("A가 빠지면 B가 들어가고, 그러면 C가 빠져요").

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
    : `${unitName(unit)}에서 ${josa(from.digit, "이")} 들어갈 수 있는 자리는 ${josa(placeOf(from), "과")} ${placeOf(to)}뿐이라, ${placeOf(from)}에서 빠지면 ${placeIn(to)}에 들어가요.`;
};

/** 약한 링크: from이 들어가면 to가 빠진다 */
const weakText = (/** @type {number[]} */ cands, /** @type {ChainNode} */ from, /** @type {ChainNode} */ to) => {
  if (sameCell(from, to)) return `그러면 같은 칸의 ${josa(to.digit, "은")} 빠져요.`;
  const unit = linkUnit(cands, from, to, false);
  return unit < 0
    ? `그러면 ${nodeName(to)}는 빠져요.`
    : `그러면 같은 ${unitName(unit)}에 있는 ${placeOf(to)}에서는 ${josa(to.digit, "이")} 빠져요.`;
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
    const key = `${josa(labels[0], "과")} ${meetPlace(target, first)}, ${josa(labels[1], "과")} ${meetPlace(target, last)}`;
    groups.set(key, [...(groups.get(key) ?? []), target]);
  }
  return [...groups].map(([key, list]) => `${markList(list)} 후보는 ${key} 함께 있어요.`).join(" ");
};

/** 같은 링크인가(양 끝 칸·숫자가 같다) */
const sameLink = (/** @type {Visual["links"][number]} */ a, /** @type {Visual["links"][number]} */ b) =>
  a.from[0] === b.from[0] && a.from[1] === b.from[1] && a.to[0] === b.to[0] && a.to[1] === b.to[1];

/**
 * 링크 장면들: 강한 링크와 뒤따르는 약한 링크를 한 장면에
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
  for (let i = 0; i < links.length; i += 2) {
    const strong = links[i];
    const weak = links[i + 1];
    const current = [...line(strong), ...(weak ? line(weak) : [])];
    const start = i === 0 ? `처음 후보인 ${nodeName(strong.from)}가 빠진다고 가정하고 따라가 볼게요. ` : "";
    frames.push(
      frame(
        `${start}${strongText(cands, strong.from, strong.to)}${weak ? ` ${weakText(cands, weak.from, weak.to)}` : ""}`,
        {
          cands: [
            ...nodeMarks(strong.from, "assumed-out"),
            ...nodeMarks(strong.to, inRole(strong.to)),
            ...(weak ? nodeMarks(weak.to, "assumed-out") : []),
          ],
          // 지금 따라가는 링크만 진하게, 체인의 나머지는 옅게 깔아 어디쯤인지 보인다
          links: [
            ...background
              .filter(other => !current.some(link => sameLink(link, other)))
              .map(other => ({ ...other, faint: true })),
            ...current,
          ],
        }
      )
    );
  }
  return frames;
};

/** 체인의 끝: 처음 후보가 들어가거나, 빠지면 연결을 따라 끝 후보가 들어간다 */
const chainEnd = (/** @type {Step} */ step, /** @type {ChainNode} */ first, /** @type {ChainNode} */ last) =>
  frame(
    `정리하면 ${nodeName(first)}가 들어가거나, 빠진다면 연결을 따라 ${nodeName(last)}가 들어가요. 어느 쪽이든 둘 중 하나는 들어가요. ${bothEndsText(step.eliminations, first, last, ["처음 후보", "끝 후보"])} 그래서 어느 쪽이 들어가도 ${step.eliminations.length > 1 ? "이 후보들은" : "이 후보는"} 빠져요.`,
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
        ? `${unitName(ua)}의 한쪽 끝 ${josa(cellName(a2), "과")} ${unitName(ub)}의 한쪽 끝 ${josa(cellName(b1), "은")} 같은 ${unitName(meet)}에 있어요. 상자에서 만난 두 줄이 연줄처럼 뻗은 모양이에요. 두 칸에 함께 ${d("이")} 들어갈 수는 없으니 적어도 한 칸은 비고, 그 줄의 반대쪽 끝 ${josa(cellName(a1), "과")} ${cellName(b2)} 중 적어도 한 칸에는 ${d("이")} 들어가요.`
        : `두 줄의 한쪽 끝 ${josa(cellName(a2), "과")} ${josa(cellName(b1), "은")} 같은 ${unitName(meet)}에 있어요. 이 둘을 바닥으로 두 줄이 건물처럼 서 있는 모양이에요. 바닥 두 칸에 함께 ${d("이")} 들어갈 수는 없으니 적어도 한 칸은 비고, 그 줄의 꼭대기 ${josa(cellName(a1), "과")} ${cellName(b2)} 중 적어도 한 칸에는 ${d("이")} 들어가요.`,
      {
        units: [house(meet)],
        cands: all,
        links: [{ ...strongA, faint: true }, weak, { ...strongB, faint: true }],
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
  /** @type {Explanation[]} */
  const frames = [
    frame(
      loop
        ? "강한 링크(둘 중 적어도 하나는 들어감)와 약한 링크(둘이 함께 들어갈 수 없음)가 번갈아 이어져 처음 자리로 돌아오는 고리를 찾았어요. 링크를 따라가 볼게요."
        : "줄과 상자가 겹치는 자리에 모인 같은 숫자 후보는 '그중 한 곳에 들어간다'를 후보 하나처럼 다룰 수 있어요. 이런 묶음을 섞어 강한 링크와 약한 링크를 번갈아 이어 볼게요.",
      { cands: all, links: step.visual.links }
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
      "약한 링크 하나를 골라 양 끝 중 한쪽이 빠진다고 해 볼게요. 그 약한 링크를 건너지 않고 나머지 고리를 강한 링크부터 따라가면 반대쪽 끝이 들어가요. 그래서 두 끝 중 적어도 하나는 들어가고, 약한 링크라 둘 다 들어갈 수도 없어요.",
      { cands: all, links: step.visual.links }
    )
  );
  for (const { from, to } of links.filter(link => !link.strong)) {
    const targets = step.eliminations.filter(target => clash(target, from) && clash(target, to));
    if (!targets.length) continue;
    frames.push(
      frame(
        `${nodeName(from)}와 ${nodeName(to)} 중 하나는 들어가요. 둘을 모두 보는 ${markList(targets)} 후보는 빠져요.`,
        {
          cands: [...nodeMarks(from, "on"), ...nodeMarks(to, "on"), ...onCands(targets, "assumed-out")],
        }
      )
    );
  }
  return frames;
};

// ---- 차례 ----

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const lessonOf = (scene, board) => {
  const { step } = scene;
  if (step.technique === "skyscraper" || step.technique === "two-string-kite") return explainKite(scene);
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
      return explainFish(step);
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

/** 전문가·확장 해법 여부(자세히 모드에서 원리 개요 장면을 앞에 둔다) @param {string} id */
export const isExpertTechnique = id => ALL_TECHNIQUE_BY_ID[id]?.tier === 4 || HINT_ONLY_IDS.has(id);

/** @param {Step} step */
const briefRule = step => {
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
  return SUMMARY[step.technique];
};

/**
 * 힌트 설명 설정("full" | "brief")에 맞춰 장면을 고른다.
 * - full(자세히): 전문가·확장 해법은 원리(큰 그림) 장면을 맨 앞에 두어 처음 보는 사람도 구조를 잡고 따라가게 한다.
 * - brief(요약): 독립적으로 읽히는 핵심 규칙을 현재 판의 근거에 붙이고 결론을 따로 보여 준다.
 * @param {Scene} scene @param {number[]} board @param {"full" | "brief"} [detail]
 * @returns {Explanation[]}
 */
export const explainStepForDetail = (scene, board, detail = "full") => {
  const frames = explainStep(scene, board);
  const id = scene.step.technique;
  const summary = SUMMARY[id];
  if (detail === "brief") {
    const result = /** @type {Explanation} */ (frames.at(-1));
    const { visual } = result;
    return [
      frame(briefRule(scene.step) ?? frames[0].text, {
        ...visual,
        cands: visual.cands.filter(mark => mark.role !== "off" && mark.role !== "place"),
      }),
      result,
    ];
  }
  if (!isExpertTechnique(id)) return frames;
  if (!summary) return frames;
  const introVisual = {
    units: scene.step.visual.units,
    cells: scene.step.visual.cells.filter(mark => mark.role !== "clue"),
    cands: [],
    links: [],
  };
  return [frame(summary, introVisual), ...frames];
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
  /(?:중심|날개|묶음|그룹)\s*[A-D]|[A-D]\s*(?:그룹|묶음)|두\s*(?:날개|그룹)|중심|강한\s*링크|약한\s*링크|이\s*(?:칸들|두\s*칸|세\s*칸|네\s*칸|칸|자리)|(?<![A-Za-z0-9-])[A-D](?![A-Za-z0-9-])/g;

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
    if (whole === "두 그룹") return groups.size === 2 ? mergedPart([...groups.values()], whole) : null;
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
