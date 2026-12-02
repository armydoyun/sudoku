// 한 수를 보드에서 차례대로 읽을 수 있는 설명 장면으로 바꾼다.
import { CELL_UNITS, UNITS, bit, cellName, digitsOf, josa, sees, unitName } from "./logic/grid.js";
import { onCands } from "./logic/step.js";

/** @typedef {import("./hint.js").Scene} Scene */
/** @typedef {import("./logic/step.js").Visual} Visual */
/** @typedef {{ text: string, visual: Visual, examples?: number[][] }} Explanation */

/** @param {string} text @param {Partial<Visual>} [marks] @returns {Explanation} */
const frame = (text, marks = {}) => ({ text, visual: { units: [], cells: [], cands: [], links: [], ...marks } });
const house = (/** @type {number} */ unit) => ({ unit, role: /** @type {const} */ ("focus") });
const focus = (/** @type {number} */ cell) => ({ cell, role: /** @type {const} */ ("pivot") });
const commonHouse = (/** @type {number} */ a, /** @type {number} */ b) =>
  CELL_UNITS[a].find(unit => CELL_UNITS[b].includes(unit));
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
    const relation = group === undefined ? "" : group < 9 ? "행" : group < 18 ? "열" : "상자";
    /** @type {Visual["cells"]} */
    const cells = blocked.map(cell => ({ cell, role: "pattern" }));
    if (blocker !== undefined) cells.push({ cell: blocker, role: "clue" });
    frames.push({
      text:
        blocker === undefined
          ? `${excluded}의 후보에는 ${josa(digit, "이")} 없어요. 현재 메모나 앞 장면에서 이미 지운 후보예요.`
          : `${cellName(blocker)}에 이미 ${josa(digit, "이")} 있어요. 같은 ${relation}에 있는 ${excluded}에는 ${josa(digit, "을")} 넣을 수 없어요.`,
      visual: {
        units: [],
        cells,
        cands: onCands(
          blocked.map(cell => [cell, digit]),
          "blocked"
        ),
        links: [],
      },
    });
  }
  const clues = frames.flatMap(frame => frame.visual.cells.filter(mark => mark.role === "clue"));
  frames.push({
    text: `${area}에서 ${josa(digit, "을")} 넣을 수 있는 자리는 ${cellName(target)}뿐이에요. 그 칸에 다른 후보가 있어도 ${area}의 ${josa(digit, "은")} 여기에 넣어야 해요.`,
    visual: {
      ...step.visual,
      units: [],
      cells: [
        focus(target),
        ...clues.filter((mark, i) => clues.findIndex(clue => clue.cell === mark.cell) === i).slice(0, 2),
      ],
    },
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
    const source = strong ? "빠져요" : "들어가요";
    const destination = strong ? "들어가야 해요" : "빠져요";
    return frame(
      `출발 · ${name(from)}가 ${source}.${index === 0 ? " 이렇게 가정해 볼게요." : ""}\n근거 · ${rule}\n도착 · ${name(to)}는 ${destination}.`,
      {
        cands: [
          ...onCands([from], strong ? "assumed-out" : "assumed-in"),
          ...onCands([to], strong ? "assumed-in" : "assumed-out"),
        ],
      }
    );
  });
  for (const [endpoint, condition] of /** @type {const} */ ([
    [first, `처음 후보인 ${name(first)}가 들어가는 경우예요.`],
    [last, `처음 후보가 빠지는 경우예요. 앞에서 따라간 연결에 의해 ${name(last)}가 들어가요.`],
  ])) {
    /** @type {Map<string, Array<[number, number]>>} */
    const conflicts = new Map();
    for (const target of step.eliminations) {
      const reason =
        endpoint[0] === target[0] ? "같은 칸" : unitName(/** @type {number} */ (commonHouse(endpoint[0], target[0])));
      conflicts.set(reason, [...(conflicts.get(reason) ?? []), target]);
    }
    const deductions = [...conflicts]
      .map(([reason, targets]) => `${reason}에 있으므로 ${targets.map(name).join(", ")}는 빠져요.`)
      .join(" ");
    frames.push(
      frame(`${condition} ${deductions}`, {
        cands: [...onCands([endpoint], "assumed-in"), ...onCands(step.eliminations, "assumed-out")],
      })
    );
  }
  frames.push(resultFrame(step, { cands: onCands([first, last]) }));
  return frames;
};

/** @typedef {Scene["step"]} Step */

/** @param {Step} step @param {Partial<Visual>} [evidence] */
const resultFrame = (step, evidence = {}) => {
  const results = step.visual.cands.filter(mark => mark.role === "place" || mark.role === "off");
  const support = (evidence.cands ?? [])
    .filter(mark => !results.some(result => result.cell === mark.cell && result.digit === mark.digit))
    .slice(0, 2);
  const cands = [...support, ...results];
  if (step.placements.length) {
    const [[cell, digit]] = step.placements;
    return frame(`${cellName(cell)}에 숫자 ${josa(digit, "을")} 넣을 수 있어요.`, {
      cells: [focus(cell), ...(evidence.cells ?? []).filter(mark => mark.role === "clue").slice(0, 2)],
      cands,
    });
  }
  const [[cell, digit]] = step.eliminations;
  const count = step.eliminations.length;
  return frame(
    count === 1
      ? `${cellName(cell)}에서 후보 ${josa(digit, "을")} 지울 수 있어요.`
      : `앞에서 확인한 조건에 따라 줄이 그어진 후보 ${count}개를 지울 수 있어요. 적용하면 메모에 반영해요.`,
    { cands }
  );
};

/** @param {Scene} scene @param {number[]} board */
const explainSingles = ({ step, cands }, board) => {
  const [[cell, digit]] = step.placements;
  if (step.technique === "full-house") {
    const [{ unit }] = step.visual.units;
    const placed = UNITS[unit].filter(index => board[index]);
    return [
      frame(`${unitName(unit)}에서 아직 숫자가 없는 칸을 찾아보세요. ${cellName(cell)} 하나뿐이에요.`, {
        units: [house(unit)],
        cells: [focus(cell)],
      }),
      frame(
        `이미 놓인 숫자는 ${placed
          .map(index => board[index])
          .sort((a, b) => a - b)
          .join("·")}예요. 1부터 9까지 한 번씩 써야 하므로 ${digit}만 남아요.`,
        {
          units: [house(unit)],
          cells: [focus(cell)],
        }
      ),
    ];
  }
  const frames = [
    frame(
      `${cellName(cell)}에 들어갈 수 있는 숫자를 확인해 볼게요. 같은 행·열·상자에 이미 있는 숫자는 넣을 수 없어요.`,
      {
        cells: [focus(cell)],
      }
    ),
  ];
  const remaining = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => d !== digit));
  for (const unit of CELL_UNITS[cell]) {
    const clues = UNITS[unit].filter(index => remaining.delete(board[index]));
    if (!clues.length) continue;
    frames.push(
      frame(
        `${unitName(unit)}에 이미 ${clues.map(index => board[index]).join("·")} 숫자가 있어요. 이 숫자들은 강조한 빈칸에 들어갈 수 없어요.`,
        {
          cells: [focus(cell), ...clues.map(cell => ({ cell, role: /** @type {const} */ ("clue") }))],
          cands: onCands(
            clues.map(index => [cell, board[index]]),
            "blocked"
          ),
        }
      )
    );
  }
  if (remaining.size)
    frames.push(
      frame(`숫자 ${[...remaining].join("·")}도 현재 메모나 앞 장면에서 이미 제외됐어요. 남은 후보를 확인해 보세요.`, {
        cands: [
          ...onCands(digitsOf(cands[cell]).map(d => [cell, d])),
          ...onCands(
            [...remaining].map(d => [cell, d]),
            "blocked"
          ),
        ],
      })
    );
  return frames;
};

/** @param {Step} step */
const explainIntersection = step => {
  const [base, cover] = step.visual.units;
  const [digit] = step.digits;
  const support = step.visual.cands.filter(mark => mark.role === "on");
  return [
    frame(`${unitName(base.unit)}에서 후보 ${digit}의 자리를 보세요. 표시한 칸 중 하나에 반드시 들어가요.`, {
      units: [house(base.unit)],
      cands: support,
    }),
    frame(
      `이 자리들은 모두 ${unitName(cover.unit)}에 있어요. 어느 자리가 맞아도 ${unitName(cover.unit)}의 나머지 칸에는 같은 숫자가 들어갈 수 없어요.`,
      {
        units: [house(cover.unit)],
        cands: support,
      }
    ),
  ];
};

/** @param {Step} step */
const explainSubset = step => {
  const [{ unit }] = step.visual.units;
  const digits = step.digits.join("·");
  const n = step.cells.length;
  const hidden = step.technique.startsWith("hidden-");
  const cands = step.visual.cands.filter(mark => mark.role === "on");
  return [
    frame(
      hidden
        ? `${unitName(unit)}에서 ${digits}의 자리를 찾아보세요. 이 숫자들은 표시한 ${n}칸에만 있어요.`
        : `${unitName(unit)}의 표시된 ${n}칸을 보세요. 이 칸들에 남은 후보를 합치면 ${digits}뿐이에요.`,
      {
        units: [house(unit)],
        cands,
      }
    ),
    frame(
      hidden
        ? `${josa(digits, "이")} 표시한 ${n}칸을 모두 차지해요. 그래서 이 칸들에 적힌 다른 후보를 지울 수 있어요.`
        : `${step.cells.map(cellName).join(", ")}에는 ${josa(digits, "이")} 하나씩 들어가요. ${n}칸이 ${n}개 숫자를 나눠 가지므로 ${unitName(unit)}의 다른 칸에는 ${josa(digits, "이")} 들어갈 수 없어요.`,
      {
        cells: step.visual.cells,
        cands,
      }
    ),
  ];
};

/** @param {Step} step */
const explainFish = step => {
  const [digit] = step.digits;
  const bases = step.visual.units.filter(mark => mark.role === "base");
  const covers = step.visual.units.filter(mark => mark.role === "cover");
  const candidates = step.visual.cands.filter(mark => mark.role === "on");
  return [
    ...bases.map(({ unit }) =>
      frame(`${unitName(unit)}에서 후보 ${digit}의 자리를 보세요. 이 줄에서는 그중 한 칸에 반드시 들어가요.`, {
        units: [house(unit)],
        cands: candidates.filter(mark => UNITS[unit].includes(mark.cell)),
      })
    ),
    frame(
      `앞에서 본 ${bases.length}개 줄의 후보는 ${covers.map(mark => unitName(mark.unit)).join("·")}에만 있어요. 같은 교차 줄에 두 번 들어갈 수 없으므로 이 줄들을 하나씩 차지해요.`,
      {
        units: covers,
        cands: candidates,
      }
    ),
  ];
};

/** @param {Step} step */
const explainEmptyRectangle = step => {
  const [box, line, arm] = step.visual.units;
  const [{ from, to }] = step.visual.links;
  const [[target, digit]] = step.eliminations;
  const cross = step.visual.cands.filter(mark => mark.role === "on" && UNITS[box.unit].includes(mark.cell));
  const surviving = cross.filter(mark => !UNITS[arm.unit].includes(mark.cell));
  const remainingHouse = /** @type {number} */ (commonHouse(target, surviving[0].cell));
  return [
    frame(
      `${unitName(box.unit)}의 후보 ${digit}은 한 행과 한 열에 모여 있어요. 상자 안에서 가능한 자리를 먼저 확인해요.`,
      {
        units: [house(box.unit)],
        cands: cross,
      }
    ),
    frame(
      `${unitName(line.unit)}에서는 ${name(from)} 또는 ${name(to)} 중 하나가 들어가야 해요. ${name(to)}가 들어가면 같은 줄의 ${name([target, digit])}는 빠져요.`,
      {
        cands: [...onCands([to], "assumed-in"), ...onCands([[target, digit]], "assumed-out")],
      }
    ),
    frame(
      `반대로 ${name(from)}가 들어가면 상자에서 같은 줄의 자리가 모두 막혀요. 상자 안의 ${digit}은 ${unitName(remainingHouse)}에 들어가므로 ${name([target, digit])}는 이번에도 빠져요.`,
      {
        units: [house(remainingHouse)],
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

/** @param {Scene} scene */
const explainWing = ({ step, cands }) => {
  const [a, b, c] = step.cells;
  const [[, z]] = step.eliminations;
  if (step.technique === "w-wing") {
    const [first, middle, last] = step.visual.links;
    const x = middle.from[1];
    return [
      frame(
        `${cellName(a)}와 ${cellName(b)}는 모두 후보가 ${x}·${z} 두 개예요. 두 칸 사이에서 ${x}가 어떤 역할을 하는지 볼게요.`,
        {
          cells: [focus(a), focus(b)],
        }
      ),
      frame(
        `${name(middle.from)}와 ${name(middle.to)} 중 하나는 들어가야 해요. 양쪽 빈칸이 모두 ${x}라면 이 두 자리의 ${x}가 모두 막혀요.`,
        {
          cands: [...onCands([first.from, last.to], "assumed-in"), ...onCands([middle.from, middle.to], "assumed-out")],
        }
      ),
      frame(
        `따라서 ${cellName(a)}와 ${cellName(b)} 중 하나는 ${josa(z, "이에요")}. 두 칸 모두와 행·열·상자를 공유하는 칸은 ${z}가 될 수 없어요.`,
        {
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
  return [
    frame(`중심 A의 후보는 ${center.join("·")}예요. 날개 B와 C는 각각 후보가 두 개이고, 둘 다 ${z}를 가지고 있어요.`, {
      cells: marks,
      cands: step.visual.cands.filter(mark => mark.role === "on"),
    }),
    ...[b, c].map(wing => {
      const digit = digitsOf(cands[wing]).find(d => d !== z);
      return frame(
        `중심 A에 ${josa(/** @type {number} */ (digit), "이")} 들어가면 ${cellName(wing)}에서 같은 후보가 빠져요. 그 날개에는 ${z}만 남아요.`,
        {
          cells: marks.filter(mark => mark.cell === a || mark.cell === wing),
          cands: [
            ...onCands(
              [
                [a, /** @type {number} */ (digit)],
                [wing, z],
              ],
              "assumed-in"
            ),
            ...onCands([[wing, /** @type {number} */ (digit)]], "assumed-out"),
          ],
        }
      );
    }),
    ...(step.technique === "xyz-wing"
      ? [
          frame(`중심 A에 ${josa(z, "이")} 들어가는 경우예요. 중심과 같은 영역의 후보 ${z}도 빠져요.`, {
            cells: marks.filter(mark => mark.cell === a),
            cands: onCands([[a, z]], "assumed-in"),
          }),
        ]
      : []),
    frame(
      step.technique === "xyz-wing"
        ? `어느 경우든 중심이나 두 날개 중 한 칸이 ${z}예요. 세 칸 모두의 영향을 받는 자리에는 들어갈 수 없어요.`
        : `중심 A의 어느 후보가 맞아도 날개 B와 C 중 하나는 ${josa(z, "이에요")}. 두 날개의 영향을 모두 받는 자리에서는 지울 수 있어요.`,
      { cells: marks, cands: onCands((step.technique === "xyz-wing" ? [a, b, c] : [b, c]).map(cell => [cell, z])) }
    ),
  ];
};

/** @param {Scene} scene */
const explainRectangle = ({ step, cands }) => {
  const mask = step.cells.reduce((both, cell) => both & cands[cell], 511);
  const pair = digitsOf(mask);
  const roof = step.cells.filter(cell => cands[cell] !== mask);
  const corners = step.visual.cells;
  const pairMarks = onCands(
    step.cells.flatMap(cell => pair.map(digit => /** @type {[number, number]} */ ([cell, digit])))
  );
  return [
    frame(`두 행·두 열에 걸친 네 칸을 보세요. 네 칸 모두에 후보 ${pair.join("·")}가 있어요.`, {
      cells: corners,
      cands: pairMarks,
    }),
    {
      ...frame(
        `네 칸을 이 두 숫자로만 채우면 서로 바꿔도 같은 행·열·상자의 규칙을 만족해요. 해가 하나인 퍼즐에서는 두 배치가 모두 가능할 수 없어요.`,
        { cells: corners, cands: pairMarks }
      ),
      examples: [
        [pair[0], pair[1], pair[1], pair[0]],
        [pair[1], pair[0], pair[0], pair[1]],
      ],
    },
    frame(
      roof.length === 1
        ? `나머지 세 칸에는 ${pair.join("·")}만 있어요. 다른 숫자가 들어갈 수 있는 곳은 ${cellName(roof[0])}뿐이에요.`
        : `다른 숫자가 들어갈 수 있는 곳은 표시한 두 칸뿐이에요. 그중 한 곳에는 ${step.eliminations[0][1]}이 들어가므로 두 칸 모두의 영향을 받는 자리에서 지울 수 있어요.`,
      {
        cells: roof.map(focus),
        cands: onCands(
          roof.flatMap(cell =>
            digitsOf(cands[cell] & ~mask).map(digit => /** @type {[number, number]} */ ([cell, digit]))
          )
        ),
      }
    ),
  ];
};

/** @param {Step} step */
const explainColors = step => {
  const [digit] = step.digits;
  const removed = new Set(step.eliminations.map(([cell]) => cell));
  const wrap = step.cells.some(cell => removed.has(cell));
  const known = step.visual.cands.find(mark => mark.role === "a" || mark.role === "b");
  const opposite = known?.role === "a" ? "b" : "a";
  const groups = step.visual.cands
    .filter(mark => step.cells.includes(mark.cell))
    .map(mark => ({ ...mark, role: mark.role === "off" ? opposite : mark.role }));
  const [first] = step.visual.links;
  const sides = groups.filter(mark => mark.role === opposite && removed.has(mark.cell));
  const target = step.eliminations[0][0];
  const witness = wrap
    ? sides.find(left => sides.some(right => left !== right && sees(left.cell, right.cell)))
    : groups.find(mark => mark.role === "a" && sees(mark.cell, target));
  const second = wrap
    ? sides.find(mark => witness && sees(mark.cell, witness.cell))
    : groups.find(mark => mark.role === "b" && sees(mark.cell, target));
  return [
    frame(
      `${name(first.from)}와 ${name(first.to)} 중 하나는 들어가야 해요. 이런 두 자리 관계를 따라가면 각 후보를 번갈아 두 그룹으로 나눌 수 있어요.`,
      {
        cands: groups.filter(mark => mark.cell === first.from[0] || mark.cell === first.to[0]),
      }
    ),
    frame(`한 그룹의 후보가 맞으면 같은 그룹은 모두 맞고, 반대 그룹은 모두 빠져요.`, { cands: groups }),
    frame(
      wrap
        ? `표시한 두 후보는 같은 그룹인데 서로 같은 영역에 있어요. 둘이 모두 들어갈 수 없으므로 이 그룹 전체가 빠져요.`
        : `${cellName(target)}는 두 그룹에서 각각 한 후보와 같은 영역을 공유해요. 어느 그룹이 맞아도 이 칸에는 ${josa(digit, "을")} 넣을 수 없어요.`,
      {
        cells: wrap ? [] : [focus(target)],
        cands: [witness, second].filter(mark => mark !== undefined),
      }
    ),
  ];
};

/** @param {Scene} scene */
const explainAls = ({ step, cands }) => {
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
      const digits = digitsOf(cells.reduce((mask, mark) => mask | cands[mark.cell], 0));
      return frame(
        `묶음 ${role.toUpperCase()}는 같은 영역의 ${cells.length}칸에 후보가 ${digits.join("·")}예요. 후보 하나가 빠지면 남은 숫자를 모두 써야 해요.`,
        {
          cells,
          cands: onCands(
            cells.flatMap(mark =>
              digitsOf(cands[mark.cell]).map(digit => /** @type {[number, number]} */ ([mark.cell, digit]))
            )
          ),
        }
      );
    }),
    frame(`두 묶음에서 ${x}를 넣을 수 있는 자리들이 서로 충돌해요. 그래서 적어도 한 묶음에는 ${x}가 들어가지 않아요.`, {
      cells: groups,
      cands: marks.filter(mark => mark.digit === x),
    }),
    frame(
      `${x}가 빠지는 묶음은 나머지 숫자를 모두 써야 하므로 ${z}가 반드시 들어가요. 양쪽의 ${z} 자리 모두와 충돌하는 후보를 지울 수 있어요.`,
      {
        cells: groups,
        cands: marks.filter(mark => mark.digit === z),
      }
    ),
  ];
};

/** @param {Scene} scene @param {number[]} board @returns {Explanation[]} */
export const explainStep = (scene, board) => {
  const { step } = scene;
  const { technique } = step;
  if (technique === "hidden-single") return explainHiddenSingle(scene, board);
  if (step.chain) return explainChain(scene);
  let lesson;
  switch (technique) {
    case "full-house":
    case "naked-single":
      lesson = explainSingles(scene, board);
      break;
    case "pointing":
    case "claiming":
      lesson = explainIntersection(step);
      break;
    case "naked-pair":
    case "naked-triple":
    case "naked-quad":
    case "hidden-pair":
    case "hidden-triple":
    case "hidden-quad":
      lesson = explainSubset(step);
      break;
    case "x-wing":
    case "swordfish":
    case "jellyfish":
      lesson = explainFish(step);
      break;
    case "empty-rectangle":
      lesson = explainEmptyRectangle(step);
      break;
    case "xy-wing":
    case "xyz-wing":
    case "w-wing":
      lesson = explainWing(scene);
      break;
    case "unique-rectangle-1":
    case "unique-rectangle-2":
      lesson = explainRectangle(scene);
      break;
    case "simple-colors":
      lesson = explainColors(step);
      break;
    case "als-xz":
      lesson = explainAls(scene);
      break;
    default:
      lesson = [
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
  const evidence = lesson.at(-1).visual;
  return [
    ...lesson,
    resultFrame(step, {
      cells: evidence.cells,
      cands: evidence.cands
        .filter(mark => ["on", "a", "b"].includes(mark.role))
        .map(mark => ({
          ...mark,
          group: mark.group ?? evidence.cells.find(cell => cell.cell === mark.cell)?.group,
        })),
    }),
  ];
};
