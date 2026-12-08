// 강제 증명(니시오 forcing-chain·강제 네트 forcing-net)의 설명 장면(AICO-05E E2): 자세히(explain*)와 요약 글(brief*).
// 해법 탐색이 Step.forcing·Step.forcingNet에 이미 담은 증명(가정·싱글 placements·units·모순·분기)을 읽어 장면으로 옮길 뿐,
// 증명을 다시 찾거나 줄이지 않는다. 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다.
// 해법 고르기(lessonOf — forcing이 forcingNet보다 먼저)·요약 규칙의 guard와 분기 순서(briefRule — skLoop 다음, forcingNet이 forcing보다 먼저)·
// 결과 장면 조립(resultFrame)은 공개 파일에 그대로 둔다. 막는 후보 찾기(forcingEvidence)는 shared.js의 candidateConflict·houseOf를 쓴다.
import { UNITS, cellName, digitsOf, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import {
  candidateConflict,
  cellList,
  focus,
  frame,
  holders,
  house,
  houseOf,
  join,
  markList,
  name,
  pattern,
} from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Explanation} Explanation */
/** @typedef {import("./shared.js").Mark} Mark */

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

/** @param {number[]} cands @param {import("../logic/forcing.js").ForcingTrace} trace @param {Mark[]} [earlier] */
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
export const explainForcing = (cands, proof) => [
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
export const explainNet = (cands, proof) => {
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

/** 강제 네트 요약 글(guard `step.forcingNet`과 분기 순서는 briefRule — skLoop 다음, forcing보다 먼저) @param {Step} step */
export const briefForcingNet = step => {
  const proof = step.forcingNet;
  const [start] = proof.placements;
  if ("contradiction" in proof)
    return `${name(start)}를 넣고 싱글을 따라가면 모순이 생겨요. ${contradictionText(proof.contradiction)}`;
  return `${name(start)}를 넣는다고 두면 두 경우로 좁혀져요. ${binaryReason(proof)} 싱글을 따라가면 ${splitOutcome(proof)} 어느 쪽이든 모순이라 처음 가정이 틀렸어요.`;
};

/** 니시오(강제 사슬) 요약 글(guard `step.forcing`과 분기 순서는 briefRule — forcingNet 다음) @param {Step} step */
export const briefForcing = step => {
  const [[cell, digit]] = step.forcing.placements;
  return `${cellName(cell)}에 ${josa(digit, "을")} 넣었다고 두고 싱글만 따라가면 모순이 생겨요. ${contradictionText(step.forcing.contradiction)}`;
};
