// 기초 해법(풀 하우스·싱글·교차·부분집합)의 설명 장면(AICO-05B B1): 자세히(explain*)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf)·요약 규칙의 guard와 분기 순서(briefRule)·
// 결과 장면 조립(resultFrame)·히든 싱글의 별도 결과 문장과 요약에서 확정 칸 숨김은 공개 파일에 그대로 둔다.
import { CELL_UNITS, UNITS, bit, cellName, createGrid, digitsOf, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, clue, count, focus, frame, house, join, lineKind, pattern, sortNum } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Explanation} Explanation */
/** @typedef {import("./shared.js").Mark} Mark */

/** 앞 장면에서 본 단서: 옅게(지금 장면의 단서와 구분) */
const pastClues = (/** @type {Visual["cells"]} */ clues) => clues.map(mark => ({ ...mark, faint: true }));

// ---- 싱글 ----

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
export const explainFullHouse = ({ step }, board) => {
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
export const explainNakedSingle = ({ step, cands }, board) => {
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
export const explainHiddenSingle = ({ step }, board) => {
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
export const explainIntersection = step => {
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
export const explainSubset = step => {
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

// ---- 요약 글(briefRule의 guard를 통과한 뒤 부른다) ----

/** 요약(briefRule): 교차 — 안내 글만. 해법 고르기·guard는 briefRule이 한다 @param {Step} step */
export const briefIntersection = step => {
  const [base, cover] = step.visual.units.map(mark => unitName(mark.unit));
  const [digit] = step.digits;
  return `${base}에서 ${josa(digit, "이")} 들어갈 수 있는 자리는 모두 ${cover} 안에 있어요. ${cover}의 ${digit}도 그 자리에서 채워지므로, ${base} 밖에 있는 ${cover}의 ${digit} 후보를 지워요.`;
};

/** 요약(briefRule): 풀 하우스 @param {Step} step */
export const briefFullHouse = step => {
  const [{ unit }] = step.visual.units;
  const [[cell]] = step.placements;
  return `${unitName(unit)}에서 남은 빈칸은 ${cellName(cell)} 하나뿐이에요. 이 단위에 빠진 숫자가 바로 이 칸에 들어가요.`;
};

/** 요약(briefRule): 네이키드 싱글 @param {Scene} scene @param {number[]} board */
export const briefNakedSingle = ({ step, cands }, board) => {
  const [[cell]] = step.placements;
  const missing = digitsOf(createGrid(board).cands[cell] & ~cands[cell]);
  return missing.length
    ? `놓인 숫자를 빼고, 현재 후보에서 이미 제외된 ${join(missing)}까지 빼면 ${cellName(cell)}에는 후보 하나만 남아요.`
    : `${cellName(cell)}의 행·열·상자에 이미 놓인 숫자를 빼면 이 칸에 들어갈 수 있는 후보는 하나뿐이에요.`;
};

/** 요약(briefRule): 히든 싱글 @param {Step} step @param {number[]} board */
export const briefHiddenSingle = (step, board) => {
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
};

/** 요약(briefRule): 부분집합 @param {Step} step */
export const briefSubset = step => {
  const [{ unit }] = step.visual.units;
  const digits = join(step.digits);
  const cells = cellList(step.cells);
  return step.technique.startsWith("hidden-")
    ? `${unitName(unit)}에서 ${josa(digits, "이")} 들어갈 수 있는 자리는 ${cells}뿐이에요. 이 칸들에 함께 적힌 다른 후보를 지워요.`
    : `${unitName(unit)}의 ${cells}에는 후보 ${digits}만 남아 있어요. ${unitName(unit)}의 다른 칸에서 이 후보들을 지워요.`;
};
