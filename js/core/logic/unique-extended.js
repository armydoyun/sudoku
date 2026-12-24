import { ALL, CELL_UNITS, UNITS, cellsWith, combinations, digitsOf, popcount } from "./grid.js";
import { rectangles, pairs } from "./uniqueness.js";
import { seenByAll } from "./wings.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */
/** @typedef {[number, number]} Effect */

export const bugPlusOne = (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
  const odd = g.cands.flatMap((mask, c) => (popcount(mask) === 3 ? [c] : []));
  if (odd.length !== 1 || g.values.some((value, c) => !value && c !== odd[0] && popcount(g.cands[c]) !== 2))
    return null;
  const cell = odd[0];
  for (const digit of digitsOf(g.cands[cell])) {
    // Removing the additional candidate must leave zero or two positions in every house.
    if (
      !UNITS.every(unit =>
        digitsOf(ALL).every(d => {
          const count = cellsWith(g, unit, d).length - Number(d === digit && unit.includes(cell));
          return count === 0 || count === 2;
        })
      )
    )
      continue;
    const step = makeStep("bug-plus-one", {
      placements: [[cell, digit]],
      cells: [cell],
      digits: [digit],
      detail: `${digit}을 빼면 모든 빈칸의 후보가 두 개씩이고 각 단위에서 후보 숫자의 자리도 두 곳씩이에요. 그러면 두 해가 생겨요. 따라서 이 칸은 ${digit}으로 확정돼요.`,
      visual: {
        units: CELL_UNITS[cell].map(unit => ({ unit, role: "focus" })),
        cands: onCands(digitsOf(g.cands[cell]).map(d => [cell, d])),
      },
    });
    if (!accept || accept(step)) return step;
  }
  return null;
};

const locked = (
  /** @type {Grid} */ g,
  /** @type {number[]} */ cells,
  /** @type {number[]} */ units,
  /** @type {number} */ digit
) => units.every(unit => cellsWith(g, UNITS[unit], digit).every(cell => cells.includes(cell)));

/**
 * loose: 유니크 3형의 묶음 크기 제한을 풀고, 히든 렉탱글에서 세 모서리가 두 숫자뿐인 모양(1형으로도 풀린다)까지 본다
 * @param {3 | 4 | 5 | 6 | "hidden"} type
 */
export const uniqueExtended =
  type =>
  (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined, loose = false) => {
    for (const cells of rectangles(g)) {
      for (const pair of pairs(cells.reduce((mask, cell) => mask & g.cands[cell], ALL))) {
        const roof = cells.filter(cell => g.cands[cell] !== pair);
        const floor = cells.filter(cell => g.cands[cell] === pair);
        if (roof.length < (loose && type === "hidden" ? 1 : 2) || roof.length > 3) continue;
        const diagonal = roof.length === 2 && cells.indexOf(roof[0]) + cells.indexOf(roof[1]) === 3;
        const digits = digitsOf(pair);
        const units = CELL_UNITS[roof[0]].filter(unit => roof.every(cell => UNITS[unit].includes(cell)));
        const id = type === "hidden" ? "hidden-rectangle" : `unique-rectangle-${type}`;
        /** @param {Effect[]} eliminations @param {string} detail @param {number[]} [extra] @param {number[]} [houses] */
        const describe = (eliminations, detail, extra = [], houses = []) => {
          if (!eliminations.length) return null;
          const step = makeStep(id, {
            cells: [...cells, ...extra],
            digits,
            eliminations,
            detail,
            visual: {
              units: houses.map(unit => ({ unit, role: "focus" })),
              cells: [...cells, ...extra].map(cell => ({
                cell,
                role: floor.includes(cell) ? "a" : roof.includes(cell) ? "b" : "pattern",
              })),
              cands: onCands(
                [...cells, ...extra].flatMap(cell =>
                  digitsOf(g.cands[cell]).map(d => /** @type {Effect} */ ([cell, d]))
                )
              ),
            },
          });
          return !accept || accept(step) ? step : null;
        };
        if (type === 3 && roof.length === 2 && !diagonal) {
          const extras = (g.cands[roof[0]] | g.cands[roof[1]]) & ~pair;
          for (const unit of units) {
            const outside = UNITS[unit].filter(cell => !g.values[cell] && !cells.includes(cell));
            for (let count = 1; count <= (loose ? outside.length : 3); count++) {
              for (const others of combinations(outside, count)) {
                const mask = others.reduce((sum, cell) => sum | g.cands[cell], extras);
                if (popcount(mask) !== count + 1) continue;
                const step = describe(
                  outside
                    .filter(cell => !others.includes(cell))
                    .flatMap(cell => digitsOf(g.cands[cell] & mask).map(d => /** @type {Effect} */ ([cell, d]))),
                  "두 지붕 칸 중 하나는 사각형 밖의 숫자여야 해요. 지붕의 추가 후보를 한 칸처럼 세면 이 단위에 잠긴 집합이 생겨요.",
                  others,
                  [unit]
                );
                if (step) return step;
              }
            }
          }
        } else if (type === 4 && roof.length === 2 && !diagonal) {
          for (const unit of units)
            for (const digit of digits) {
              if (!locked(g, roof, [unit], digit)) continue;
              const step = describe(
                roof.map(cell => [cell, digits.find(d => d !== digit)]),
                "한 숫자가 이 단위의 두 지붕 칸에만 있어요. 나머지 지붕 칸에 짝 숫자를 넣으면 두 해가 생기므로 그 후보를 지워요.",
                [],
                [unit]
              );
              if (step) return step;
            }
        } else if (type === 5 && (diagonal || roof.length === 3)) {
          const mask = g.cands[roof[0]] & ~pair;
          if (popcount(mask) !== 1 || !roof.every(cell => (g.cands[cell] & ~pair) === mask)) continue;
          const [digit] = digitsOf(mask);
          const step = describe(
            seenByAll(g, roof, digit)
              .filter(cell => !cells.includes(cell))
              .map(cell => [cell, digit]),
            "사각형이 두 해를 만들지 않으려면 색칠한 지붕 중 하나에 추가 후보가 들어가야 해요. 그 자리들을 모두 보는 후보를 지워요."
          );
          if (step) return step;
        } else if (type === 6 && diagonal) {
          const lines = [...new Set(cells.flatMap(cell => CELL_UNITS[cell].slice(0, 2)))];
          for (const digit of digits) {
            if (!locked(g, cells, lines, digit)) continue;
            const step = describe(
              roof.map(cell => [cell, digit]),
              "이 숫자가 두 행과 두 열에서 사각형 안에만 있어요. 두 지붕에 놓으면 나머지 두 칸도 정해져 두 해가 생겨요.",
              [],
              lines
            );
            if (step) return step;
          }
        } else if (type === "hidden") {
          for (const corner of floor) {
            const opposite = cells[3 - cells.indexOf(corner)];
            if (!roof.includes(opposite)) continue;
            const lines = CELL_UNITS[opposite].slice(0, 2);
            for (const digit of digits) {
              if (!locked(g, cells, lines, digit)) continue;
              const step = describe(
                [[opposite, digits.find(d => d !== digit)]],
                "맞은편 모서리의 행과 열에서 한 숫자가 사각형에 묶여 있어요. 그 모서리에 짝 숫자를 넣으면 두 해가 생겨요.",
                [],
                lines
              );
              if (step) return step;
            }
          }
        }
      }
    }
    return null;
  };
