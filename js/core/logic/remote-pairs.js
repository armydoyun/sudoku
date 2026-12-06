import { digitsOf, popcount, sees } from "./grid.js";
import { makeStep } from "./step.js";

/** @param {import("./grid.js").Grid} g @param {import("./step.js").StepFilter} [accept] */
export const remotePairs = (g, accept) => {
  /** @type {Map<number, number[]>} */
  const pairs = new Map();
  g.cands.forEach((mask, cell) => {
    if (popcount(mask) === 2) pairs.set(mask, [...(pairs.get(mask) ?? []), cell]);
  });
  for (const [mask, cells] of pairs) {
    if (cells.length < 4) continue;
    const digits = digitsOf(mask);
    for (const start of cells) {
      const paths = [[start]];
      const seen = new Set([start]);
      for (const path of paths) {
        const end = path[path.length - 1];
        for (const cell of cells) {
          if (seen.has(cell) || !sees(end, cell)) continue;
          seen.add(cell);
          paths.push([...path, cell]);
        }
        // 짝수 개의 칸을 거치면 양 끝은 서로 다른 숫자다. 두 칸짜리는 네이키드 페어다.
        if (path.length < 4 || path.length % 2 || end < start) continue;
        const eliminations = g.cands.flatMap((available, cell) =>
          available & mask && !path.includes(cell) && sees(cell, start) && sees(cell, end)
            ? digitsOf(available & mask).map(digit => /** @type {[number, number]} */ ([cell, digit]))
            : []
        );
        if (!eliminations.length) continue;
        const step = makeStep("remote-pairs", {
          cells: path,
          digits,
          eliminations,
          detail: "짝수 개의 칸을 잇는 양 끝에 두 숫자가 나뉘어 들어가요.",
          visual: {
            cands: path.flatMap((cell, i) =>
              digits.map(digit => ({ cell, digit, role: /** @type {"a" | "b"} */ (i % 2 ? "b" : "a") }))
            ),
          },
        });
        if (!accept || accept(step)) return step;
      }
    }
  }
  return null;
};
