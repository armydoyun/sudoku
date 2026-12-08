// 한 수를 보드에서 차례대로 읽을 수 있는 설명 장면으로 바꾼다.
// 장면 = 관찰 → 이유 → 결론. 마지막 장면(결과)은 앞 장면들에서 보인 근거(단서 칸·막힌 후보·근거 후보·링크)를
// 모두 모아 "근거와 결과"로 함께 보인다 — 마지막에 본 단위의 근거만 남지 않게.
import { UNITS, cellName, digitsOf, josa, unitName } from "./logic/grid.js";
import { ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "./logic/extended.js";
import { SUMMARY } from "./glossary.js";
import { onCands } from "./logic/step.js";
import {
  briefEmptyRectangle,
  briefFinnedFish,
  briefFish,
  briefRemotePairs,
  explainEmptyRectangle,
  explainFinnedFish,
  explainFish,
  explainRemotePairs,
} from "./explanation/fish.js";
import {
  briefFullHouse,
  briefHiddenSingle,
  briefIntersection,
  briefNakedSingle,
  briefSubset,
  explainFullHouse,
  explainHiddenSingle,
  explainIntersection,
  explainNakedSingle,
  explainSubset,
} from "./explanation/basic.js";
import { briefWWing, briefXyWing, explainWing } from "./explanation/wings.js";
import { briefMedusa, briefSimpleColors, explainColors, explainMedusa } from "./explanation/colors.js";
import {
  briefChain,
  briefKite,
  briefNodeChain,
  explainChain,
  explainKite,
  explainNodeChain,
} from "./explanation/chains.js";
import {
  briefAlsChain,
  briefAlsXz,
  briefBlossom,
  briefSueDeCoq,
  explainAls,
  explainAlsChain,
  explainBlossom,
  explainSueDeCoq,
} from "./explanation/sets.js";
import {
  briefBug,
  briefRectangle,
  explainBug,
  explainRectangle,
  explainRectangleExtended,
} from "./explanation/uniqueness.js";
import {
  candidateConflict,
  cellList,
  clue,
  focus,
  frame,
  holders,
  house,
  houseOf,
  join,
  markList,
  name,
  pattern,
} from "./explanation/shared.js";

/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./explanation/shared.js").Explanation} Explanation */
/** @typedef {import("./explanation/shared.js").Mark} Mark */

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

/** @param {number[]} cands @param {import("./logic/forcing.js").ForcingTrace} trace @param {Mark[]} [earlier] */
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
const explainForcing = (cands, proof) => [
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
const explainNet = (cands, proof) => {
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
const explainSkLoop = (step, { anchors, locks }) => {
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

// ---- 차례 ----

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
const lessonOf = (scene, board) => {
  const { step } = scene;
  if (step.technique === "skyscraper" || step.technique === "two-string-kite") return explainKite(scene);
  if (step.petals) return explainBlossom(step, step.petals);
  if (step.forcing) return explainForcing(scene.cands, step.forcing);
  if (step.forcingNet) return explainNet(scene.cands, step.forcingNet);
  if (step.skLoop) return explainSkLoop(step, step.skLoop);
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
    case "franken-swordfish":
      return explainFish(step);
    case "remote-pairs":
      return explainRemotePairs(step);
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

/** 전문가·확장 해법 여부 @param {string} id */
export const isExpertTechnique = id => ALL_TECHNIQUE_BY_ID[id]?.tier === 4 || HINT_ONLY_IDS.has(id);

/** @param {Scene} scene @param {number[]} board */
const briefRule = (scene, board) => {
  const { step, cands } = scene;
  if (step.petals) return briefBlossom(step);
  if (step.skLoop) {
    const { anchors, locks } = step.skLoop;
    const example = skExample(step, step.skLoop);
    return `${cellList(anchors)} 둘레의 ${step.cells.length}칸은 표시한 행·열·상자의 숫자 ${locks.length}자리로만 채울 수 있어요. 모두 안에서 써야 하므로 덮개 단위에서 선택한 칸 밖의 후보는 빠져요.${example ? ` ${example.text}` : ""}`;
  }
  if (step.forcingNet) {
    const proof = step.forcingNet;
    const [start] = proof.placements;
    if ("contradiction" in proof)
      return `${name(start)}를 넣고 싱글을 따라가면 모순이 생겨요. ${contradictionText(proof.contradiction)}`;
    return `${name(start)}를 넣는다고 두면 두 경우로 좁혀져요. ${binaryReason(proof)} 싱글을 따라가면 ${splitOutcome(proof)} 어느 쪽이든 모순이라 처음 가정이 틀렸어요.`;
  }
  if (step.forcing) {
    const [[cell, digit]] = step.forcing.placements;
    return `${cellName(cell)}에 ${josa(digit, "을")} 넣었다고 두고 싱글만 따라가면 모순이 생겨요. ${contradictionText(step.forcing.contradiction)}`;
  }
  if (step.technique === "pointing" || step.technique === "claiming") return briefIntersection(step);
  if (step.technique.startsWith("finned-") || step.technique.startsWith("sashimi-")) {
    const fin = step.visual.cands.find(mark => mark.role === "b");
    if (fin) return briefFinnedFish(step, fin);
  }
  if (step.technique === "full-house" && step.visual.units[0] && step.placements[0]) return briefFullHouse(step);
  if (step.technique === "naked-single" && step.placements[0]) return briefNakedSingle(scene, board);
  if (step.technique === "hidden-single" && step.visual.units[0] && step.placements[0])
    return briefHiddenSingle(step, board);
  if (/^(?:naked|hidden)-(?:pair|triple|quad)$/.test(step.technique) && step.visual.units[0]) return briefSubset(step);
  if (["x-wing", "swordfish", "jellyfish", "franken-swordfish"].includes(step.technique)) return briefFish(step);
  if ((step.technique === "skyscraper" || step.technique === "two-string-kite") && step.chain) return briefKite(step);
  if ((step.technique === "xy-wing" || step.technique === "xyz-wing") && step.eliminations[0]) return briefXyWing(step);
  if (step.technique === "w-wing" && step.eliminations[0]) return briefWWing(step, cands);
  if (step.technique.startsWith("unique-rectangle-") || step.technique === "hidden-rectangle") {
    return briefRectangle(scene);
  }
  if (
    step.technique === "empty-rectangle" &&
    step.visual.units.length >= 2 &&
    step.visual.links[0] &&
    step.eliminations[0]
  )
    return briefEmptyRectangle(step);
  if (step.technique === "remote-pairs" && step.cells.length >= 4 && step.digits.length >= 2)
    return briefRemotePairs(step);
  if (step.technique === "bug-plus-one" && step.placements[0]) return briefBug(step);
  if (step.technique === "simple-colors" && step.digits[0]) return briefSimpleColors(step);
  if (step.technique === "3d-medusa") {
    const text = briefMedusa(scene);
    if (text !== undefined) return text;
  }
  if (step.technique === "als-xz" && step.eliminations[0]) {
    const text = briefAlsXz(step);
    if (text !== undefined) return text;
  }
  if (step.technique === "als-chain" && step.eliminations[0]) {
    const text = briefAlsChain(step);
    if (text !== undefined) return text;
  }
  if (step.technique === "sue-de-coq" && step.visual.units.length >= 2) return briefSueDeCoq(step);
  if (step.chain && step.chain.length >= 2) return briefChain(step);
  if (step.nodes && step.nodes.length >= 2) return briefNodeChain(step);
  return SUMMARY[step.technique];
};

/**
 * 힌트 설명 설정("full" | "brief")에 맞춰 장면을 고른다.
 * - full(자세히): 실제 자리와 후보로 근거를 따라간다. 일반 체인은 링크의 뜻부터 소개한다.
 * - brief(요약): 독립적으로 읽히는 핵심 규칙을 현재 판의 근거에 붙이고 결론을 따로 보여 준다.
 * @param {Scene} scene @param {number[]} board @param {"full" | "brief"} [detail]
 * @returns {Explanation[]}
 */
export const explainStepForDetail = (scene, board, detail = "full") => {
  const frames = explainStep(scene, board);
  const { step } = scene;
  if (detail === "brief") {
    const result = /** @type {Explanation} */ (frames.at(-1));
    const { visual } = result;
    const cell = step.placements[0]?.[0];
    const cells = step.technique === "hidden-single" ? visual.cells.filter(mark => mark.cell !== cell) : visual.cells;
    return [
      frame(briefRule(scene, board) ?? frames[0].text, {
        ...visual,
        cells,
        cands:
          step.technique === "bug-plus-one"
            ? onCands(digitsOf(scene.cands[cell]).map(digit => [cell, digit]))
            : visual.cands.filter(mark => mark.role !== "off" && mark.role !== "place"),
      }),
      result,
    ];
  }
  if (!step.chain || !isExpertTechnique(step.technique)) return frames;
  const firstLinks = step.visual.links.slice(0, 2);
  return [
    frame(
      "강한 링크(실선)는 한쪽이 빠지면 다른 쪽을 써야 한다는 뜻이에요. 약한 링크(점선)는 한쪽을 쓰면 다른 쪽이 빠진다는 뜻이에요. 첫 후보가 빠진다고 가정하고 두 링크를 번갈아 따라가 볼게요.",
      { links: firstLinks, cands: onCands(firstLinks.flatMap(link => [link.from, link.to])) }
    ),
    ...frames,
  ];
};

// 참조 해석(그룹 수집·설명 글의 참조 연결)은 설명 생성과 독립 — 공개 경로는 이 파일 그대로
export { collectGroups, parseHintRefs } from "./explanation/refs.js";
