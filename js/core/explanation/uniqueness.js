// 유일해 패턴(Unique Rectangle 1~6·Hidden Rectangle·BUG+1)의 설명 장면(AICO-05C C2): 자세히(explain*)와 요약 글(brief*).
// 공개 경로가 아니다: UI·코어 해법은 js/core/hint-explanation.js만 import한다. 해법 고르기(lessonOf)·요약 규칙의 guard와 분기 순서(briefRule)·
// 결과 장면 조립(resultFrame)·히든 렉탱글의 결과 근거(FOCUSED_RESULT·lessonBasis)·BUG+1 요약의 후보 복원(explainStepForDetail)은 공개 파일에 그대로 둔다.
// 사각형의 공통 앞부분(rectangleIntro: 네 모서리·바닥/지붕·두 가상 배치 examples)은 이 모듈 안에서만 쓴다.
import { CELL_UNITS, UNITS, bit, cellName, digitsOf, josa, unitName } from "../logic/grid.js";
import { onCands } from "../logic/step.js";
import { cellList, count, focus, frame, holders, house, join, pattern, ro, targetCells, unitList } from "./shared.js";

/** @typedef {import("../hint.js").Scene} Scene */
/** @typedef {import("../logic/step.js").Visual} Visual */
/** @typedef {Scene["step"]} Step */
/** @typedef {import("./shared.js").Mark} Mark */

/**
 * 사각형의 공통 앞부분: 네 칸·두 숫자 → 두 숫자로만 채우면 해가 둘
 * @param {number[]} corners @param {number[]} pair @param {number[]} floor @param {Visual["cells"]} marks @param {number[]} cands
 */
const rectangleIntro = (corners, pair, floor, marks, cands) => {
  const pairMarks = onCands(corners.flatMap(cell => pair.map(digit => /** @type {Mark} */ ([cell, digit]))));
  const [p, q] = pair;
  const bare = floor.filter(cell => digitsOf(cands[cell]).length === 2);
  return [
    frame(
      `${cellList(corners)} 네 칸을 보세요. 두 행과 두 열에 걸치고 상자는 두 개뿐인 사각형이에요. 네 칸 모두 후보 ${josa(join(pair), "을")} 가지고 있고, ${bare.length ? `${josa(cellList(bare), "은")} ${join(pair)} 두 후보만 남아 있어요. 이 칸들을 바닥, 다른 후보도 있는 칸들을 지붕이라고 부를게요.` : "다른 후보도 함께 있어요."}`,
      { cells: marks, cands: pairMarks }
    ),
    {
      ...frame(
        `네 칸을 ${josa(p, "과")} ${ro(q)}만 채운다고 해 볼게요. 같은 행과 열에서 두 숫자를 한 번씩 써야 하니, 왼쪽 위가 ${josa(p, "이면")} 같은 행과 열의 두 모서리는 ${q}, 맞은편은 ${josa(p, "이에요")}. 아래 배치 1에서 두 숫자를 서로 바꾼 배치 2를 보세요. 행·열마다 두 숫자가 하나씩이고, 두 상자에도 두 숫자가 하나씩 남아요. 사각형 밖의 숫자를 그대로 둬도 두 배치가 모두 가능해져요. 이 퍼즐은 정답이 하나이므로 네 칸을 이 두 숫자로만 채울 수 없어요.`,
        { cells: marks, cands: pairMarks }
      ),
      examples: [
        [p, q, q, p],
        [q, p, p, q],
      ],
    },
  ];
};

/** @param {Scene} scene */
export const explainRectangle = ({ step, cands }) => {
  const mask = step.cells.reduce((both, cell) => both & cands[cell], 511);
  const pair = digitsOf(mask);
  const roof = step.cells.filter(cell => cands[cell] !== mask);
  const floor = step.cells.filter(cell => cands[cell] === mask);
  const corners = step.visual.cells;
  const extra = (/** @type {number} */ cell) =>
    digitsOf(cands[cell] & ~mask).map(digit => /** @type {Mark} */ ([cell, digit]));
  const intro = rectangleIntro(step.cells, pair, floor, corners, cands);
  if (roof.length === 1) {
    const [r] = roof;
    return [
      ...intro,
      frame(
        `${josa(cellList(floor), "은")} 이미 ${join(pair)}만 남아 있어요. ${cellName(r)}에 ${join(pair)} 중 하나를 넣으면 네 칸이 모두 ${ro(join(pair))} 채워져요. 그래서 ${cellName(r)}에는 다른 후보(${join(digitsOf(cands[r] & ~mask))})가 들어가야 해요.`,
        { cells: [focus(r), ...floor.map(pattern)], cands: onCands(extra(r)) }
      ),
    ];
  }
  const [x] = digitsOf(cands[roof[0]] & ~mask);
  return [
    ...intro,
    frame(
      `${josa(cellList(roof), "은")} ${join(pair)} 말고 후보 ${josa(x, "이")} 하나 더 있어요. 두 칸이 모두 ${join(pair)} 중 하나가 되면 네 칸이 ${ro(join(pair))}만 채워지므로, 둘 중 적어도 한 칸은 ${josa(x, "이에요")}.`,
      { cells: roof.map(focus), cands: onCands(roof.flatMap(extra)) }
    ),
    frame(
      `${targetCells(step)}에 ${josa(x, "을")} 넣는다고 해 볼게요. 두 지붕 각각과 행·열·상자 중 하나를 공유하므로 지붕 어디에도 ${josa(x, "을")} 넣을 수 없게 돼요. 지붕 중 적어도 한 칸에는 ${josa(x, "이")} 꼭 들어가야 하므로 이 후보는 빠져요.`,
      {
        cells: roof.map(focus),
        cands: onCands(roof.flatMap(extra)),
      }
    ),
  ];
};

/** 유니크 렉탱글 3~6형·히든 렉탱글 @param {Scene} scene */
export const explainRectangleExtended = ({ step, cands }) => {
  const marks = step.visual.cells;
  const corners = step.cells.slice(0, 4);
  const floor = marks.filter(mark => mark.role === "a").map(mark => mark.cell);
  const roof = marks.filter(mark => mark.role === "b").map(mark => mark.cell);
  const extraCells = marks.filter(mark => mark.role === "pattern").map(mark => mark.cell);
  const pair = step.digits;
  const pairMask = pair.reduce((mask, digit) => mask | bit(digit), 0);
  const rect = marks.filter(mark => corners.includes(mark.cell));
  const intro = rectangleIntro(corners, pair, floor, rect, cands);
  const units = step.visual.units.map(mark => mark.unit);
  const roofNames = cellList(roof);
  const floorNames = cellList(floor);
  const targets = targetCells(step);
  const [[, gone]] = step.eliminations;
  const posOf = (/** @type {number[]} */ cells, /** @type {number} */ digit) =>
    onCands(holders(cands, cells, digit).map(cell => /** @type {Mark} */ ([cell, digit])));
  switch (step.technique) {
    case "unique-rectangle-3": {
      const [unit] = units;
      const extras = digitsOf((cands[roof[0]] | cands[roof[1]]) & ~pairMask);
      const all = digitsOf(
        extraCells.reduce(
          (mask, cell) => mask | cands[cell],
          extras.reduce((m, d) => m | bit(d), 0)
        )
      );
      const k = extraCells.length + 1;
      return [
        ...intro,
        frame(
          `지붕 ${josa(roofNames, "은")} ${join(pair)} 말고도 후보 ${josa(join(extras), "을")} 가지고 있어요. 두 지붕이 모두 ${join(pair)} 중 하나가 될 수는 없으니, 적어도 한 곳에는 ${join(extras)} 중 하나가 들어가요. 두 칸의 값을 모두 알아낼 필요는 없어요. 같은 ${unitName(unit)} 안에서 이 두 칸이 추가 숫자 ${join(extras)} 중 적어도 하나를 꼭 사용한다는 것만 셀게요.`,
          {
            cells: roof.map(focus),
            cands: onCands(
              roof.flatMap(cell => digitsOf(cands[cell] & ~pairMask).map(d => /** @type {Mark} */ ([cell, d])))
            ),
          }
        ),
        frame(
          `지붕 두 칸을 합쳐 추가 숫자 1자리를 차지하는 하나의 묶음으로 볼게요. ${unitName(unit)}에서 이 묶음과 ${cellList(extraCells)}을 함께 세면 모두 ${k}개의 서로 다른 숫자가 필요해요. 고를 수 있는 숫자는 ${join(all)}, 딱 ${k}개예요. 다른 칸에서 그중 하나를 먼저 써 버리면 여기에 쓸 숫자가 ${k - 1}개밖에 남지 않아요.`,
          {
            units: [house(unit)],
            cells: [...roof.map(focus), ...extraCells.map(pattern)],
            cands: onCands([
              ...roof.flatMap(cell => digitsOf(cands[cell] & ~pairMask).map(d => /** @type {Mark} */ ([cell, d]))),
              ...extraCells.flatMap(cell => digitsOf(cands[cell]).map(d => /** @type {Mark} */ ([cell, d]))),
            ]),
          }
        ),
      ];
    }
    case "unique-rectangle-4": {
      const [unit] = units;
      const keep = /** @type {number} */ (pair.find(digit => digit !== gone));
      return [
        ...intro,
        frame(
          `${unitName(unit)}에서 ${josa(keep, "이")} 들어갈 수 있는 자리는 지붕 ${roofNames} 두 칸뿐이에요. 그러니 두 지붕 중 한 칸은 반드시 ${josa(keep, "이에요")}.`,
          { units: [house(unit)], cells: roof.map(focus), cands: posOf(UNITS[unit], keep) }
        ),
        frame(
          `이때 다른 지붕에 ${josa(gone, "이")} 들어가면 지붕 두 칸이 ${ro(join(pair))} 채워지고, 이미 ${join(pair)}만 남은 바닥 ${floorNames}까지 합쳐 네 칸 모두 ${ro(join(pair))}만 채워져 해가 둘이 돼요. 그래서 두 지붕 모두에서 ${josa(gone, "을")} 지울 수 있어요.`,
          {
            cells: roof.map(focus),
            cands: [
              ...onCands(roof.map(cell => /** @type {Mark} */ ([cell, keep]))),
              ...onCands(
                roof.map(cell => /** @type {Mark} */ ([cell, gone])),
                "assumed-out"
              ),
            ],
          }
        ),
      ];
    }
    case "unique-rectangle-5":
      return [
        ...intro,
        frame(
          `지붕 ${josa(roofNames, "은")} ${join(pair)} 말고 추가 후보가 ${gone} 하나씩뿐이에요. 지붕이 모두 ${join(pair)} 중 하나가 되면 네 칸이 ${ro(join(pair))}만 채워지므로, 적어도 한 지붕에는 ${josa(gone, "이")} 들어가요.`,
          { cells: roof.map(focus), cands: onCands(roof.map(cell => /** @type {Mark} */ ([cell, gone]))) }
        ),
        frame(
          `${targets}에 ${josa(gone, "을")} 넣으면 지붕의 ${count(roof.length)} 칸 각각과 행·열·상자 중 하나에서 겹쳐요. 지붕에 필요한 숫자가 들어갈 자리를 모두 막으므로, 바깥 후보는 빠져요.`,
          {
            cells: roof.map(focus),
            cands: onCands(roof.map(cell => /** @type {Mark} */ ([cell, gone]))),
          }
        ),
      ];
    case "unique-rectangle-6": {
      const other = /** @type {number} */ (pair.find(digit => digit !== gone));
      return [
        ...intro,
        frame(
          `${unitList(units)}에서 ${josa(gone, "은")} 사각형의 네 칸에만 들어갈 수 있어요. 각 행과 열에 ${josa(gone, "이")} 하나씩 필요해요. 어느 모서리에 먼저 넣든 같은 행과 열의 모서리 두 곳은 막혀요. 다른 행과 열을 동시에 채울 자리는 맞은편 모서리 하나예요. 그래서 바닥 쪽 대각선(${floorNames})과 지붕 쪽 대각선(${roofNames}) 두 경우만 남아요.`,
          { units: units.map(house), cells: rect, cands: posOf(corners, gone) }
        ),
        frame(
          `지붕 ${roofNames}에 ${josa(gone, "이")} 들어가면 ${josa(floorNames, "은")} ${josa(other, "이")} 되어 네 칸이 ${ro(join(pair))}만 채워져요. 해가 둘이 되므로 ${josa(gone, "은")} ${floorNames}에 들어가고, 지붕에서는 지울 수 있어요.`,
          {
            cells: rect,
            cands: [
              ...onCands(
                roof.map(cell => /** @type {Mark} */ ([cell, gone])),
                "assumed-in"
              ),
              ...onCands(
                floor.map(cell => /** @type {Mark} */ ([cell, other])),
                "assumed-in"
              ),
            ],
          }
        ),
      ];
    }
    default: {
      // 히든 렉탱글
      const [[opposite]] = step.eliminations;
      const keep = /** @type {number} */ (pair.find(digit => digit !== gone));
      const corner = corners[3 - corners.indexOf(opposite)];
      const [row, col] = CELL_UNITS[opposite];
      const inRow = /** @type {number} */ (corners.find(cell => cell !== opposite && UNITS[row].includes(cell)));
      const inCol = /** @type {number} */ (corners.find(cell => cell !== opposite && UNITS[col].includes(cell)));
      return [
        ...intro,
        // 한 장면에 하나씩: 행·열과 그 숫자 자리, 맞은편 칸만(사각형 네 칸·다른 후보는 끈다)
        frame(
          `${cellName(opposite)}의 행과 열을 보세요. ${josa(unitName(row), "과")} ${unitName(col)}에서 ${josa(keep, "은")} 사각형의 칸에만 들어갈 수 있어요.`,
          {
            units: [house(row), house(col)],
            cells: [focus(opposite)],
            cands: posOf([...UNITS[row], ...UNITS[col]], keep),
          }
        ),
        frame(
          `${cellName(opposite)}에 ${josa(gone, "이")} 들어간다고 해 볼게요. 그러면 ${unitName(row)}의 ${josa(keep, "은")} ${cellName(inRow)}에, ${unitName(col)}의 ${josa(keep, "은")} ${cellName(inCol)}에 들어가야 해요.`,
          {
            units: [house(row), house(col)],
            cells: [focus(opposite)],
            cands: onCands(
              [
                [opposite, gone],
                [inRow, keep],
                [inCol, keep],
              ],
              "assumed-in"
            ),
          }
        ),
        frame(
          `${cellName(corner)}에는 ${join(pair)} 두 후보만 있어요. 그런데 ${josa(keep, "이")} 들어간 위 두 칸을 모두 보므로 ${gone}만 남아요. 네 모서리가 ${ro(join(pair))}만 채워지면 두 숫자를 맞바꾼 해도 생겨요. 그래서 ${cellName(opposite)}에 ${josa(gone, "을")} 넣는다는 가정은 틀렸어요.`,
          {
            cells: corners.map(pattern),
            cands: onCands(
              [
                [opposite, gone],
                [inRow, keep],
                [inCol, keep],
                [corner, gone],
              ],
              "assumed-in"
            ),
          }
        ),
      ];
    }
  }
};

/** @param {Scene} scene */
export const explainBug = ({ step, cands }) => {
  const [[cell, digit]] = step.placements;
  const all = digitsOf(cands[cell]);
  const others = all.filter(d => d !== digit);
  const spots = CELL_UNITS[cell].map(unit => holders(cands, UNITS[unit], digit));
  return [
    frame(
      `판의 빈칸을 보면 ${cellName(cell)}만 후보가 ${join(all)} 세 개이고, 나머지 빈칸은 모두 후보가 두 개씩이에요.`,
      { cells: [focus(cell)], cands: onCands(all.map(d => /** @type {Mark} */ ([cell, d]))) }
    ),
    frame(
      `${cellName(cell)}의 행·열·상자에서 후보 ${digit}의 자리는 이 칸을 포함해 ${new Set(spots.map(list => list.length)).size === 1 ? `각각 ${spots[0].length}곳` : `${spots.map(list => list.length).join("·")}곳`}이에요. 이 칸의 ${josa(digit, "을")} 빼면 어느 단위에서나 자리가 두 곳씩 남아요.`,
      {
        units: CELL_UNITS[cell].map(house),
        cells: [focus(cell)],
        cands: onCands([...new Set(spots.flat())].map(c => /** @type {Mark} */ ([c, digit]))),
      }
    ),
    frame(
      `만약 ${cellName(cell)}에서 ${josa(digit, "이")} 빠지면 빈칸마다 후보가 두 개씩 남아요. 각 행·열·상자에서 아직 놓이지 않은 숫자도 두 곳씩에만 들어갈 수 있어요. 이 상태를 BUG라고 해요.`,
      {
        cells: [focus(cell)],
        cands: [
          ...onCands(others.map(d => /** @type {Mark} */ ([cell, d]))),
          ...onCands([[cell, digit]], "assumed-out"),
        ],
      }
    ),
    frame(
      `정답에서 ${unitName(CELL_UNITS[cell][0])}의 ${josa(digit, "은")} 남은 두 자리(${cellList(spots[0].filter(c => c !== cell))}) 중 한 곳에 들어가야 해요. 다른 자리는 그 칸의 두 후보 중 다른 숫자를 써요. 두 칸에서 각각 고른 값을 다른 후보로 바꾸면, ${josa(digit, "은")} 있던 칸에서 빠지고 다른 칸으로 옮겨 가요.`,
      {
        units: [house(CELL_UNITS[cell][0])],
        cands: onCands(spots[0].filter(c => c !== cell).map(c => [c, digit])),
      }
    ),
    frame(
      `앞에서 확인했듯 이 상태에서는 모든 행·열·상자마다 각 숫자가 정확히 두 자리에만 있어요. 그래서 모든 빈칸의 두 후보를 한꺼번에 맞바꾸면, 어느 단위에서나 숫자가 있던 자리에서 빠지고 나머지 한 자리로 정확히 옮겨 가요. 규칙을 지키는 두 번째 답이 생기므로, 해가 하나인 이 판에서는 처음에 빼 본 ${josa(digit, "이")} ${cellName(cell)}에 들어가야 해요.`,
      { cells: [focus(cell)], cands: onCands([[cell, digit]], "assumed-out") }
    ),
  ];
};

/** @param {Scene} scene */
export const briefRectangle = ({ step, cands }) => {
  const corners = step.cells.slice(0, 4);
  // 두 숫자는 네 칸 모두의 후보다: 2형의 digits에는 지붕의 추가 후보도 숫자 순서로 섞여 있다
  const [p, q] = step.digits.filter(digit => corners.every(cell => cands[cell] & bit(digit)));
  const pair = join([p, q]);
  const pairMask = bit(p) | bit(q);
  const roof = corners.filter(cell => cands[cell] !== pairMask);
  const [target, gone] = step.eliminations[0];
  const keep = p === gone ? q : p;
  const [unit] = step.visual.units.map(mark => mark.unit);
  switch (step.technique) {
    case "unique-rectangle-1":
      return `세 모서리에 ${pair}만 남았어요. ${cellName(target)}까지 이 두 숫자 중 하나로 채우면 사각형을 뒤집은 두 번째 해가 생겨요. 이 칸에는 다른 후보가 필요해요.`;
    case "unique-rectangle-2":
    case "unique-rectangle-5":
      return `두 번째 해를 피하려면 ${cellList(roof)} 중 한 칸에 추가 후보 ${josa(gone, "이")} 들어가야 해요. 이 자리들을 모두 보는 칸에 같은 숫자를 넣을 수 없어요.`;
    case "unique-rectangle-3": {
      const extras = step.cells.slice(4);
      const union = extras.reduce(
        (mask, cell) => mask | cands[cell],
        roof.reduce((mask, cell) => mask | (cands[cell] & ~pairMask), 0)
      );
      return `두 번째 해를 피하려면 지붕 ${cellList(roof)}에서 추가 숫자를 하나 이상 써야 해요. ${unitName(unit)}에서 지붕이 차지하는 한 자리와 ${josa(cellList(extras), "이")} 함께 ${josa(join(digitsOf(union)), "을")} 모두 써요.`;
    }
    case "unique-rectangle-4":
      return `${unitName(unit)}의 ${keep} 자리는 지붕 ${cellList(roof)}뿐이에요. 다른 지붕에 ${josa(gone, "이")} 오면 사각형이 ${ro(pair)}만 채워져 두 번째 해가 생겨요.`;
    case "unique-rectangle-6":
      return `${unitList(step.visual.units.map(mark => mark.unit))}의 ${gone} 자리가 네 모서리에 묶여 있어요. ${cellList(roof)} 쪽 대각선에 ${josa(gone, "을")} 넣으면 사각형이 ${ro(pair)}만 채워져 두 번째 해가 생겨요.`;
    default: {
      const [row, col] = CELL_UNITS[target];
      return `${cellName(target)}에 ${josa(gone, "을")} 넣으면 ${unitName(row)}과 ${unitName(col)}의 ${josa(keep, "이")} 두 이웃 모서리로 밀려요. 맞은편 모서리에도 ${gone}만 남아 사각형이 ${ro(pair)}만 채워지고 두 번째 해가 생겨요.`;
    }
  }
};

/** 요약(briefRule): BUG+1 — 확정이 있을 때만 부른다 @param {Step} step */
export const briefBug = step => {
  const [[cell]] = step.placements;
  return `${cellName(cell)}만 후보가 세 개예요. 후보 하나를 빼서 각 단위의 미배치 숫자 자리가 모두 두 곳이 되면, 모든 빈칸의 두 후보를 맞바꿔 두 번째 해를 만들 수 있어요. 유일해를 지키려면 그 후보가 필요해요.`;
};
