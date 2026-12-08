// 색칠 계열(Simple Colors·3D Medusa)의 설명 장면(AICO-05D D1): 자세히(explainColors·explainMedusa)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf)·요약 규칙의 guard와 분기 순서(briefRule)·
// 결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다. 두 후보가 함께 들어갈 수 없는지(candidateConflict)는 강제 증명(forcingEvidence)도 쓰므로 shared.js에 있다.
// 그룹 A/B 나누기(medusaGroups)·충돌 찾기(medusaConflict)·두 그룹이 보는 후보(colorTrapWitnesses)·충돌 문장(conflictReason)은 자세히와 요약이 함께 쓰고 이 모듈 안에만 있다.
import { cellName, digitsOf, josa, sees, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { candidateConflict, commonHouse, focus, frame, join, name, strongReason } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Mark} Mark */

/** @param {Mark} a @param {Mark} b */
const conflictReason = (a, b) =>
  a[0] === b[0]
    ? `한 칸(${cellName(a[0])})에 ${josa(a[1], "과")} ${josa(b[1], "을")} 함께 넣을 수 없어요.`
    : `같은 ${unitName(/** @type {number} */ (commonHouse(a[0], b[0])))}에 ${josa(a[1], "을")} 두 번 넣을 수 없어요.`;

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
export const explainColors = ({ step, cands }) => {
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
export const explainMedusa = ({ step, cands }) => {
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

/** 단순 색칠 요약 글(guard `step.digits[0]`과 분기 순서는 briefRule) @param {Step} step */
export const briefSimpleColors = step => {
  const [digit] = step.digits;
  const removed = new Set(step.eliminations.map(([cell]) => cell));
  const wrap = step.cells.some(cell => removed.has(cell));
  return wrap
    ? `후보 ${josa(digit, "을")} 강한 링크로 번갈아 A·B 그룹으로 나누면, 한 그룹 안에 같은 단위로 부딪히는 두 칸이 생겨요. 그 그룹의 후보를 모두 지워요.`
    : `후보 ${josa(digit, "을")} 강한 링크로 번갈아 A·B 그룹으로 나누면 둘 중 한 그룹이 전부 들어가요. A와 B를 모두 보는 칸에서 ${digit} 후보를 지워요.`;
};

/**
 * 3D Medusa 요약 글. 근거(한 그룹 안의 두 후보 충돌·빈칸·두 그룹에 부딪히는 후보)를 찾지 못하면 undefined를 돌려준다 —
 * 그때 briefRule은 이 분기를 지나 다음 분기(…→ SUMMARY)로 계속 간다(기존 흐름 그대로). 빈 문자열을 돌려주는 경우는 없다
 * @param {Scene} scene @returns {string | undefined}
 */
export const briefMedusa = ({ step, cands }) => {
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
};
