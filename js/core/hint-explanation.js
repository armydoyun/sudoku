// 한 수를 보드에서 차례대로 읽을 수 있는 설명 장면으로 바꾼다.
import { CELL_UNITS, UNITS, bit, cellName, josa, unitName } from "./logic/grid.js";
import { onCands } from "./logic/step.js";

/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./logic/step.js").Visual} Visual */
/** @typedef {{ text: string, visual: Visual }} Explanation */

const name = (/** @type {[number, number]} */ [cell, digit]) => `${cellName(cell)}의 ${digit} 후보`;
/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const explainHiddenSingle = ({ step }, board) => {
  const { units } = step.visual;
  const [{ unit }] = units;
  const [[target, digit]] = step.placements;
  const area = unitName(unit);
  /** @type {Explanation[]} */
  const frames = [
    {
      text: `${area}에는 아직 ${josa(digit, "이")} 없어요. 빈칸을 살펴보면서 ${josa(digit, "을")} 넣을 수 없는 자리부터 하나씩 제외할게요.`,
      visual: { units, cells: [], cands: [], links: [] },
    },
  ];
  /** @type {Map<string, { blocker?: number, group?: number, cells: number[] }>} */
  const exclusions = new Map();
  for (const cell of UNITS[unit]) {
    if (board[cell] || cell === target) continue;
    const group = CELL_UNITS[cell].find(group => UNITS[group].some(peer => board[peer] === digit));
    const blocker = group === undefined ? undefined : UNITS[group].find(peer => board[peer] === digit);
    const key = `${group}:${blocker}`;
    const exclusion = exclusions.get(key) ?? { group, blocker, cells: [] };
    exclusion.cells.push(cell);
    exclusions.set(key, exclusion);
  }
  for (const { blocker, group, cells: blocked } of exclusions.values()) {
    const excluded = blocked.map(cellName).join(", ");
    /** @type {Visual["cells"]} */
    const cells = blocked.map(cell => ({ cell, role: "pattern" }));
    if (blocker !== undefined) cells.push({ cell: blocker, role: /** @type {const} */ ("b") });
    frames.push({
      text:
        blocker === undefined
          ? `${excluded}의 후보에는 ${josa(digit, "이")} 없어요. 현재 메모나 앞 장면에서 이미 지운 후보예요.`
          : `${unitName(/** @type {number} */ (group))}의 ${cellName(blocker)}에 이미 ${josa(digit, "이")} 있어요. 같은 영역에 있는 ${excluded}에는 ${josa(digit, "을")} 넣을 수 없어요.`,
      visual: {
        units: group === undefined ? units : [...units, { unit: group, role: "cover" }],
        cells,
        cands: [],
        links: [],
      },
    });
  }
  frames.push({
    text: `${area}에서 ${josa(digit, "을")} 넣을 수 있는 자리는 ${cellName(target)}뿐이에요. 그 칸에 다른 후보가 있어도 ${area}의 ${josa(digit, "은")} 여기에 넣어야 해요.`,
    visual: step.visual,
  });
  return frames;
};

/** @param {Scene} scene @returns {Explanation[]} */
const explainChain = ({ step, cands }) => {
  const chain = /** @type {NonNullable<typeof step.chain>} */ (step.chain);
  const first = chain[0];
  const last = chain[chain.length - 1];
  /** @type {Explanation[]} */
  const frames = step.visual.links.map((link, index) => {
    const { from, to, strong } = link;
    const unit = CELL_UNITS[from[0]].find(
      group =>
        from[0] !== to[0] &&
        CELL_UNITS[to[0]].includes(group) &&
        (!strong || UNITS[group].filter(cell => cands[cell] & bit(from[1])).length === 2)
    );
    const scope = unit === undefined ? "같은 칸" : unitName(unit);
    const rule = strong
      ? unit === undefined
        ? "이 칸에 남은 숫자는 두 후보뿐이에요."
        : `${scope}에서 ${josa(from[1], "이")} 들어갈 수 있는 자리는 두 칸뿐이에요.`
      : `${scope}의 두 후보는 동시에 맞을 수 없어요.`;
    const premise = index === 0 ? `${name(from)}를 넣지 않는다고 가정할게요. ` : "";
    const result = strong
      ? `${name(from)}가 빠지면 ${name(to)}가 들어가야 해요.`
      : `${name(from)}가 들어가면 ${name(to)}는 빠져요.`;
    return {
      text: `${premise}${rule} ${result}`,
      visual: {
        units: unit === undefined ? [] : [{ unit, role: "focus" }],
        cells: [],
        cands: [...onCands([from], "a"), ...onCands([to], "b")],
        links: [link],
      },
    };
  });
  frames.push({
    text: `${name(first)}가 빠지면 체인을 따라 ${name(last)}가 들어가요. 양 끝 중 하나는 꼭 들어가요. 빗금 후보는 양 끝 각각과 같은 칸을 쓰거나 같은 숫자의 자리를 두고 경쟁해서 지울 수 있어요.`,
    visual: {
      units: [],
      cells: [],
      cands: [...onCands([first, last]), ...step.visual.cands.filter(candidate => candidate.role === "off")],
      links: [],
    },
  });
  return frames;
};

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
export const explainStep = (scene, board) => {
  const { step } = scene;
  if (step.technique === "hidden-single") return explainHiddenSingle(scene, board);
  if (step.chain && ["aic", "x-chain", "xy-chain"].includes(step.technique)) return explainChain(scene);
  return [{ text: step.detail, visual: step.visual }];
};
