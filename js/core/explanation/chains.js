// 체인 계열(Skyscraper·Two-string Kite, X-Chain·XY-Chain·AIC, Grouped AIC·연속 루프)의 설명 장면(AICO-05E E1): 자세히(explain*)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf — kite가 petals·강제 증명·chain보다 먼저,
// chain이 nodes보다 먼저)·요약 규칙의 guard와 분기 순서(briefRule — kite는 해법별 분기 사이, chain·nodes는 SUMMARY 바로 앞)·
// 전문가·확장 체인의 도입 장면(explainStepForDetail)·결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다.
// 노드·링크 헬퍼(single·nodeName·linkFrames·chainEnd 등)는 이 계열만 쓰므로 모듈 안에만 있다(강제 증명·SK 루프는 쓰지 않는다).
import { UNITS, cellName, josa, sees, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, commonHouse, frame, holders, house, join, markList, name, sortNum } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Explanation} Explanation */
/** @typedef {import("./shared.js").Mark} Mark */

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
export const explainChain = ({ step, cands }) => {
  const chain = /** @type {NonNullable<typeof step.chain>} */ (step.chain);
  const links = step.visual.links.map(({ from, to, strong }) => ({ from: single(from), to: single(to), strong }));
  return [
    ...linkFrames(cands, links, step.visual.links),
    chainEnd(step, single(chain[0]), single(chain[chain.length - 1])),
  ];
};

/** 스카이스크래퍼·투스트링 카이트: 두 줄의 강한 링크가 한쪽 끝에서 만나는 모양 @param {Scene} scene */
export const explainKite = ({ step }) => {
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
export const explainNodeChain = ({ step, cands }) => {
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

/** Skyscraper·Two-string Kite 요약 글(guard `해법 id && step.chain`과 분기 순서는 briefRule) @param {Step} step */
export const briefKite = step => {
  const [[a1, digit], [a2], [b1], [b2]] = step.chain;
  const [ua, ub] = step.visual.units.map(mark => mark.unit);
  const meet = commonHouse(a2, b1);
  return `${josa(unitName(ua), "과")} ${unitName(ub)}의 후보 ${digit} 두 쌍이 ${meet === undefined ? "한 단위" : unitName(meet)}에서 만나, 반대쪽 끝 ${josa(cellName(a1), "과")} ${cellName(b2)} 중 한 칸에는 반드시 ${josa(digit, "이")} 들어가요.`;
};

/** 단일 노드 사슬 요약 글(guard `step.chain && step.chain.length >= 2`와 분기 순서는 briefRule) @param {Step} step */
export const briefChain = step => {
  const first = single(step.chain[0]);
  const last = single(step.chain[step.chain.length - 1]);
  return `${nodeName(first)}부터 ${nodeName(last)}까지 강한 링크와 약한 링크가 번갈아 이어져, 양 끝 중 하나는 반드시 들어가요. 두 끝과 모두 부딪히는 후보를 지워요.`;
};

/** 묶음 노드 사슬·연속 루프 요약 글(guard `step.nodes && step.nodes.length >= 2`와 분기 순서는 briefRule) @param {Step} step */
export const briefNodeChain = step => {
  const first = step.nodes[0];
  const last = step.nodes[step.nodes.length - 1];
  return step.technique === "continuous-loop"
    ? `${nodeName(first)}에서 출발한 강한 링크와 약한 링크가 ${nodeName(last)}를 거쳐 고리로 닫혀요. 고리 안의 모든 약한 링크는 양쪽 중 하나가 반드시 들어가므로, 양쪽과 부딪히는 바깥 후보를 지워요.`
    : `묶음 노드를 포함한 강한 링크와 약한 링크가 ${nodeName(first)}부터 ${nodeName(last)}까지 번갈아 이어져, 양 끝 중 하나는 반드시 들어가요. 두 끝과 모두 부딪히는 후보를 지워요.`;
};
