// Fish 계열과 관련 패턴(Fish·Franken·Finned/Sashimi·리모트 페어·빈 사각형)의 설명 장면(AICO-05B B2): 자세히(explain*)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf)와 요약 규칙의 guard·분기 순서(briefRule)·
// 결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다. 지느러미 없는 finned가 자세히에서 던지는 기존 오류와 요약 guard의 fallback도 그대로다.
import { UNITS, boxOf, cellName, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, commonHouse, count, frame, house, lineKind, name, targetCells, unitList } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Mark} Mark */

const FISH = ["", "", "X-Wing", "Swordfish", "Jellyfish"];

/** @param {Step} step */
export const explainFish = step => {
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
export const explainRemotePairs = step => {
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
export const explainFinnedFish = step => {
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

/** @param {Step} step */
export const explainEmptyRectangle = step => {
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

// ---- 요약 글(briefRule의 guard를 통과한 뒤 부른다) ----

/** 요약(briefRule): 일반 Fish·Franken @param {Step} step */
export const briefFish = step => {
  const bases = unitList(step.visual.units.filter(mark => mark.role === "base").map(mark => mark.unit));
  const covers = unitList(step.visual.units.filter(mark => mark.role === "cover").map(mark => mark.unit));
  const [digit] = step.digits;
  return `${bases}에서 후보 ${digit}의 자리는 모두 ${covers} 안에 있어요. ${covers}의 ${bases} 바깥 자리에서 후보 ${josa(digit, "을")} 지워요.`;
};

/** 요약(briefRule): finned·sashimi — 지느러미(fin)가 있을 때만 부른다 @param {Step} step @param {{ cell: number }} fin */
export const briefFinnedFish = (step, fin) => {
  const bases = unitList(step.visual.units.filter(mark => mark.role === "base").map(mark => mark.unit));
  const covers = unitList(step.visual.units.filter(mark => mark.role === "cover").map(mark => mark.unit));
  const [digit] = step.digits;
  const box = unitName(18 + boxOf(fin.cell));
  return `지느러미가 모두 빠지면 ${josa(covers, "은")} ${bases} 안에서 ${josa(digit, "을")} 하나씩 채워요. 지느러미에 하나라도 들어가면 ${box}의 다른 자리에서는 ${josa(digit, "이")} 빠져요. 두 경우에 공통으로 빠지는 후보를 찾아요.`;
};

/** 요약(briefRule): 리모트 페어 @param {Step} step */
export const briefRemotePairs = step => {
  const [x, y] = step.digits;
  const first = step.cells[0];
  const last = step.cells[step.cells.length - 1];
  return `${josa(cellName(first), "과")} ${cellName(last)}까지 ${step.cells.length}칸이 ${x}·${y} 두 후보로 번갈아 이어져, 양 끝에는 ${josa(x, "과")} ${josa(y, "이")} 하나씩 들어가요. 두 끝을 모두 보는 칸에는 두 숫자 모두 넣을 수 없어요.`;
};

/** 요약(briefRule): 빈 사각형 @param {Step} step */
export const briefEmptyRectangle = step => {
  const [box, line] = step.visual.units;
  const [{ from, to }] = step.visual.links;
  const [[, digit]] = step.eliminations;
  return `${unitName(box.unit)}의 후보 ${josa(digit, "은")} 십자 모양 안에만 있고, ${unitName(line.unit)}의 강한 링크(${cellName(from[0])}·${cellName(to[0])})와 이어져 두 경우 모두 겹치는 자리의 ${digit} 후보가 빠져요.`;
};
