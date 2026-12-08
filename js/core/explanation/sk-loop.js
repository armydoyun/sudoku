// SK 루프의 설명 장면(AICO-05E E3): 자세히(explainSkLoop)와 요약 글(briefSkLoop).
// 해법 탐색이 Step.skLoop에 담은 모서리(anchors)·덮개 숫자(locks)와 단계의 칸·단위·제거를 읽어 장면으로 옮길 뿐, 고리를 다시 찾지 않는다.
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf — forcing·forcingNet 다음, chain 앞)·
// 요약 규칙의 guard와 분기 순서(briefRule — petals 다음, forcingNet·forcing보다 먼저)·결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다.
// 구체적인 예(skExample)는 자세히의 마지막 예시 장면과 요약 글이 함께 쓰고 이 모듈 안에만 있다.
import { UNITS, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, clue, frame, house, join, markList, pattern } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {Scene["step"]} Step */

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
export const explainSkLoop = (step, { anchors, locks }) => {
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

/** SK 루프 요약 글(guard `step.skLoop`과 분기 순서는 briefRule — petals 다음, forcingNet보다 먼저) @param {Step} step */
export const briefSkLoop = step => {
  const { anchors, locks } = step.skLoop;
  const example = skExample(step, step.skLoop);
  return `${cellList(anchors)} 둘레의 ${step.cells.length}칸은 표시한 행·열·상자의 숫자 ${locks.length}자리로만 채울 수 있어요. 모두 안에서 써야 하므로 덮개 단위에서 선택한 칸 밖의 후보는 빠져요.${example ? ` ${example.text}` : ""}`;
};
