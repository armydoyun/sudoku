import { UNITS, boxOf, cellsWith, colOf, combinations, rowOf, sees } from "./grid.js";
import { makeStep, onCands } from "./step.js";

/** @param {2 | 3 | 4} size @param {boolean} sashimi */
export const finnedFish = (size, sashimi) => {
  const id = (sashimi ? "sashimi-" : "finned-") + ["x-wing", "swordfish", "jellyfish"][size - 2];
  return (
    /** @type {import("./grid.js").Grid} */ g,
    /** @type {import("./step.js").StepFilter} */ accept = undefined
  ) => {
    for (let digit = 1; digit <= 9; digit++) {
      for (const vertical of [false, true]) {
        const base = vertical ? 9 : 0;
        const cover = vertical ? 0 : 9;
        const position = vertical ? rowOf : colOf;
        const lines = UNITS.slice(base, base + 9)
          .map((cells, i) => ({ unit: base + i, cells: cellsWith(g, cells, digit) }))
          .filter(line => line.cells.length > 0 && line.cells.length <= size + 3);
        for (const selected of combinations(lines, size)) {
          const cells = selected.flatMap(line => line.cells);
          const possible = [...new Set(cells.map(position))];
          if (possible.length <= size) continue;
          for (const columns of combinations(possible, size)) {
            const outside = (/** @type {number} */ cell) => !columns.includes(position(cell));
            const fins = cells.filter(outside);
            if (!fins.every(cell => boxOf(cell) === boxOf(fins[0]))) continue;
            const core = selected.map(line => line.cells.filter(cell => !outside(cell)).map(position));
            if (core.some(line => !line.length)) continue;
            let smaller = false;
            for (let n = 1; n < size && !smaller; n++)
              for (const subset of combinations(core, n))
                if (new Set(subset.flat()).size === n) {
                  smaller = true;
                  break;
                }
            if (smaller !== sashimi) continue;
            const eliminations = columns.flatMap(column =>
              cellsWith(g, UNITS[cover + column], digit)
                .filter(cell => !cells.includes(cell) && fins.every(fin => sees(cell, fin)))
                .map(cell => /** @type {[number, number]} */ ([cell, digit]))
            );
            if (!eliminations.length) continue;
            const step = makeStep(id, {
              cells,
              digits: [digit],
              eliminations,
              detail: `지느러미 후보가 모두 빠지면 ${size}줄 피시가 성립해요. 하나라도 맞으면 그 후보를 보는 칸에서 ${digit}을 지울 수 있어요. 두 경우 모두 지울 수 있는 후보를 찾았어요.`,
              visual: {
                units: [
                  ...selected.map(({ unit }) => ({ unit, role: /** @type {const} */ ("base") })),
                  ...columns.map(column => ({ unit: cover + column, role: /** @type {const} */ ("cover") })),
                ],
                cands: [
                  ...onCands(
                    cells.filter(cell => !outside(cell)).map(cell => [cell, digit]),
                    "a"
                  ),
                  ...onCands(
                    fins.map(cell => [cell, digit]),
                    "b"
                  ),
                ],
              },
            });
            if (!accept || accept(step)) return step;
          }
        }
      }
    }
    return null;
  };
};
