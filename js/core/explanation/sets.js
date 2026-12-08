// 묶음(ALS) 계열(ALS-XZ·ALS 체인·Sue de Coq·Death Blossom)의 설명 장면(AICO-05D D2): 자세히(explain*)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf — Death Blossom은 step.petals로 고른다)·
// 요약 규칙의 guard와 분기 순서(briefRule — petals가 맨 앞)·결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다.
// 묶음 소개 문장(alsFrame)은 ALS-XZ·ALS 체인이 함께 쓰고 이 모듈 안에만 있다. 모든 칸이 든 단위(houseOf)는 shared.js의 공용 헬퍼를 쓴다.
import { bit, cellName, digitsOf, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import {
  cellList,
  count,
  focus,
  frame,
  holders,
  house,
  houseOf,
  join,
  pattern,
  ro,
  sortNum,
  targetCells,
} from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Mark} Mark */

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
export const explainAls = ({ step, cands }) => {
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
export const explainAlsChain = ({ step, cands }) => {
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
export const explainSueDeCoq = ({ step, cands }) => {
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

/** @param {Step} step @param {NonNullable<Step["petals"]>} petals */
export const explainBlossom = (step, petals) => {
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

/** Death Blossom 요약 글(분기 위치 — briefRule의 맨 앞 step.petals — 는 briefRule) @param {Step} step */
export const briefBlossom = step => {
  const [stem] = step.cells;
  const [[target, z]] = step.eliminations;
  return `중심 ${cellName(stem)}의 선택마다 후보 하나를 잃는 묶음이 있어요. 칸 수만큼 남은 숫자를 모두 써야 해서 어떤 경우든 ${josa(z, "이")} 들어가요. ${cellName(target)}에서 그 자리들을 모두 볼 수 있어요.`;
};

/**
 * ALS-XZ 요약 글. 제한 공통 후보 x나 두 묶음의 칸을 찾지 못하면 undefined를 돌려준다 —
 * 그때 briefRule은 이 분기를 지나 다음 분기(…→ SUMMARY)로 계속 간다(기존 흐름 그대로). 빈 문자열을 돌려주는 경우는 없다
 * @param {Step} step @returns {string | undefined}
 */
export const briefAlsXz = step => {
  const z = step.eliminations[0][1];
  const x = step.digits.find(digit => digit !== z);
  const aCells = step.visual.cells.filter(mark => mark.role === "a").map(mark => mark.cell);
  const bCells = step.visual.cells.filter(mark => mark.role === "b").map(mark => mark.cell);
  if (x !== undefined && aCells.length && bCells.length) {
    return `묶음 A(${cellList(aCells)})와 묶음 B(${cellList(bCells)})는 후보 ${josa(x, "을")} 동시에 쓸 수 없어, 적어도 한쪽 묶음에 ${josa(z, "이")} 반드시 들어가요. 두 묶음의 ${z} 자리를 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
  }
};

/**
 * ALS 체인 요약 글. 묶음 이름(group)이 둘 이상 없으면 undefined를 돌려준다 —
 * 그때 briefRule은 이 분기를 지나 다음 분기(…→ SUMMARY)로 계속 간다(기존 흐름 그대로). 빈 문자열을 돌려주는 경우는 없다
 * @param {Step} step @returns {string | undefined}
 */
export const briefAlsChain = step => {
  const labels = [...new Set(step.visual.cells.map(mark => mark.group).filter(Boolean))];
  const z = step.eliminations[0][1];
  const links = step.alsLinks ?? [];
  if (labels.length >= 2) {
    const first = labels[0];
    const last = labels[labels.length - 1];
    return `묶음 ${first}부터 묶음 ${last}까지(${join(links)} 연결) 이어져, 묶음 ${first}와 묶음 ${last} 중 적어도 한쪽에는 ${josa(z, "이")} 반드시 들어가요. 묶음 ${first}와 묶음 ${last}의 ${z} 자리를 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
  }
};

/** Sue de Coq 요약 글(guard `step.visual.units.length >= 2`와 분기 순서는 briefRule) @param {Step} step */
export const briefSueDeCoq = step => {
  const [line, box] = step.visual.units;
  const center = [...new Set(step.visual.cands.filter(mark => mark.role === "on").map(mark => mark.cell))];
  return `${josa(unitName(line.unit), "과")} ${unitName(box.unit)}의 교차 칸(${cellList(center)})과 바깥 묶음 A·B의 후보가 딱 맞아떨어져, 각 묶음의 숫자를 해당 단위의 나머지 칸에서 지워요.`;
};
