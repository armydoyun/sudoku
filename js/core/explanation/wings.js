// Wing 계열(XY-Wing·XYZ-Wing·W-Wing)의 설명 장면(AICO-05C C1): 자세히(explainWing)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf)·요약 규칙의 guard와 분기 순서(briefRule)·
// 결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다. 강한 링크의 근거(strongHouse)는 shared.js의 공용 헬퍼를 쓴다.
// W-Wing에서 링크의 단위를 찾지 못하는 방어적 갈래(자세히의 빈 문구·빈 단위·"그 단위", 요약의 unitName(undefined))도 그대로다.
import { cellName, digitsOf, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, commonHouse, focus, frame, house, join, strongHouse, targetCells } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {Scene["step"]} Step */

/** @param {Scene} scene */
export const explainWing = ({ step, cands }) => {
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

/** 요약(briefRule): XY-Wing·XYZ-Wing — 제거가 있을 때만 부른다 @param {Step} step */
export const briefXyWing = step => {
  const [a, b, c] = step.cells;
  const [[, z]] = step.eliminations;
  const who =
    step.technique === "xyz-wing"
      ? `중심 ${josa(cellName(a), "이나")} 날개 ${cellName(b)}·${cellName(c)}`
      : `날개 ${cellName(b)}·${cellName(c)}`;
  return `중심 ${cellName(a)}에 어느 후보가 들어가도 ${who} 중 한 칸에는 ${josa(z, "이")} 들어가요. 이 자리들을 모두 보는 칸에서 ${josa(z, "을")} 지워요.`;
};

/** 요약(briefRule): W-Wing — 제거가 있을 때만 부른다 @param {Step} step @param {number[]} cands */
export const briefWWing = (step, cands) => {
  const [a, b] = step.cells;
  const [[, z]] = step.eliminations;
  const [, { from, to }] = step.visual.links;
  const x = from[1];
  const unit = strongHouse(cands, from, to);
  return `${josa(cellName(a), "과")} ${cellName(b)}에 모두 ${josa(x, "을")} 넣으면 ${unitName(unit)}의 두 자리(${cellList([from[0], to[0]])})가 각각 막혀요. 그 단위에는 ${josa(x, "이")} 필요하므로 두 날개 중 하나에는 ${josa(z, "이")} 들어가요.`;
};
