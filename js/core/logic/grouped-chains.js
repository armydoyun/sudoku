import { ALL, UNITS, cellName, cellsWith, digitsOf, sees } from "./grid.js";
import { makeStep, onCands } from "./step.js";

/** @typedef {[number, number]} Mark */
/** @typedef {{ cells: number[], digit: number }} Node */
/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").StepFilter} StepFilter */

const conflict = (/** @type {Node} */ a, /** @type {Node} */ b) =>
  a.digit === b.digit
    ? a.cells.every(c => b.cells.every(p => sees(c, p)))
    : a.cells.length === 1 && b.cells.length === 1 && a.cells[0] === b.cells[0];

/** @param {Grid} g @param {boolean} grouped */
const graph = (g, grouped) => {
  /** @type {Node[]} */
  const nodes = [];
  const index = new Map();
  /** @type {number[][]} */
  const strong = [];
  const add = (/** @type {number[]} */ cells, /** @type {number} */ digit) => {
    const key = digit + ":" + cells.join(",");
    if (!index.has(key)) {
      index.set(key, nodes.length);
      nodes.push({ cells, digit });
      strong.push([]);
    }
    return /** @type {number} */ (index.get(key));
  };
  const join = (/** @type {number} */ a, /** @type {number} */ b) => {
    if (!strong[a].includes(b)) strong[a].push(b);
    if (!strong[b].includes(a)) strong[b].push(a);
  };
  g.cands.forEach((mask, cell) => {
    const ids = digitsOf(mask).map(d => add([cell], d));
    if (ids.length === 2) join(ids[0], ids[1]);
  });
  const singles = nodes.length;
  for (let digit = 1; digit <= 9; digit++) {
    for (let unit = 0; unit < 27; unit++) {
      const cells = cellsWith(g, UNITS[unit], digit);
      if (cells.length === 2) join(add([cells[0]], digit), add([cells[1]], digit));
      if (!grouped || cells.length < 3 || cells.length > 6) continue;
      const offset = unit < 18 ? 18 : 0;
      const end = unit < 18 ? 27 : 18;
      for (let other = offset; other < end; other++) {
        const inside = cells.filter(cell => UNITS[other].includes(cell));
        const outside = cells.filter(cell => !UNITS[other].includes(cell));
        if (!inside.length || !outside.length || inside.length > 3 || outside.length > 3) continue;
        // Group nodes occupy a shared line/box intersection so their weak links are easy to read.
        if (outside.length > 1 && !UNITS.some((house, i) => i !== unit && outside.every(cell => house.includes(cell))))
          continue;
        join(add(inside, digit), add(outside, digit));
      }
    }
  }
  const weak = nodes.map((a, i) => nodes.flatMap((b, j) => (i !== j && conflict(a, b) ? [j] : [])));
  return { nodes, strong, weak, singles };
};

/** @param {boolean} grouped */
export const inferencePattern =
  grouped =>
  (/** @type {Grid} */ g, /** @type {StepFilter} */ accept = undefined) => {
    const { nodes, strong, weak, singles } = graph(g, grouped);
    if (grouped && nodes.length === singles) return null;
    for (let start = 0; start < nodes.length; start++) {
      if (!strong[start].length) continue;
      // Keep paths to each endpoint separately when they have or have not used a group.
      const seen = new Set();
      let paths = [{ nodes: [start], usesGroup: start >= singles }];
      for (let length = 1; length <= 13 && paths.length; length++) {
        const next = [];
        const isStrong = length % 2 === 1;
        for (const path of paths) {
          const tail = path.nodes.at(-1);
          for (const end of (isStrong ? strong : weak)[tail]) {
            if (path.nodes.includes(end)) continue;
            const member = [...path.nodes, end];
            const usesGroup = path.usesGroup || end >= singles;
            const key = end * 4 + Number(isStrong) * 2 + Number(usesGroup);
            if (!seen.has(key)) {
              seen.add(key);
              next.push({ nodes: member, usesGroup });
            }
            if (!isStrong || length < 3 || (grouped ? !usesGroup : !weak[end].includes(start))) continue;
            const edges = grouped
              ? [[start, end]]
              : [[end, start], ...member.slice(1).flatMap((b, i) => (i % 2 === 1 ? [[member[i], b]] : []))];
            const marks = member.flatMap(i => nodes[i].cells.map(cell => cell * 10 + nodes[i].digit));
            /** @type {Mark[]} */
            const eliminations = [];
            for (const [a, b] of edges)
              for (const i of weak[a]) {
                if (i >= singles || !weak[b].includes(i)) continue;
                const {
                  cells: [cell],
                  digit,
                } = nodes[i];
                if (!marks.includes(cell * 10 + digit)) eliminations.push([cell, digit]);
              }
            if (!eliminations.length) continue;
            const step = makeStep(grouped ? "grouped-aic" : "continuous-loop", {
              eliminations,
              cells: member.flatMap(i => nodes[i].cells),
              digits: member.map(i => nodes[i].digit),
              nodes: member.map(i => nodes[i]),
              detail: grouped
                ? `상자와 줄이 겹치는 후보 묶음을 한 노드로 봐요. 체인의 순서는 ${member
                    .map(i => `[${nodes[i].cells.map(cellName).join("·")}의 ${nodes[i].digit}]`)
                    .join(" / ")}예요. 강한 링크부터 번갈아 이어져 두 끝 중 하나는 참이에요.`
                : "강한 링크와 약한 링크가 번갈아 이어진 고리예요. 고리의 약한 링크 양쪽 중 하나는 반드시 참이므로 두 끝을 모두 보는 후보를 지워요.",
              visual: {
                cands: member.flatMap(i =>
                  onCands(
                    nodes[i].cells.map(cell => [cell, nodes[i].digit]),
                    i >= singles ? "b" : "a"
                  )
                ),
                links: (grouped ? member.slice(1) : [...member.slice(1), start]).flatMap((b, i) => {
                  const a = member[i];
                  return a < singles && b < singles
                    ? [
                        {
                          from: /** @type {Mark} */ ([nodes[a].cells[0], nodes[a].digit]),
                          to: /** @type {Mark} */ ([nodes[b].cells[0], nodes[b].digit]),
                          strong: i % 2 === 0,
                        },
                      ]
                    : [];
                }),
              },
            });
            if (!accept || accept(step)) return step;
          }
        }
        paths = next;
      }
    }
    return null;
  };

/**
 * loose: 한 색이 참이면 어느 단위에서 숫자 자리가 모두 사라지는 모순까지 본다(풀이기는 부딪힘과 빈칸만 본다)
 * @param {Grid} g @param {StepFilter} [accept] @param {boolean} [loose]
 */
export const medusa = (g, accept, loose = false) => {
  const { nodes, strong, weak } = graph(g, false);
  const color = new Map();
  for (let start = 0; start < nodes.length; start++) {
    if (color.has(start) || !strong[start].length) continue;
    const cluster = [start];
    color.set(start, 0);
    for (const i of cluster)
      for (const j of strong[i])
        if (!color.has(j)) {
          color.set(j, 1 - color.get(i));
          cluster.push(j);
        }
    if (new Set(cluster.map(i => nodes[i].digit)).size < 2) continue;
    const sides = [cluster.filter(i => color.get(i) === 0), cluster.filter(i => color.get(i) === 1)];
    const blocks = (/** @type {number} */ i, /** @type {number[]} */ side) => side.some(j => weak[i].includes(j));
    const starves = (/** @type {number[]} */ side) =>
      UNITS.some(unit =>
        digitsOf(ALL).some(digit => {
          const where = cellsWith(g, unit, digit);
          return where.length && where.every(cell => side.some(i => conflict({ cells: [cell], digit }, nodes[i])));
        })
      );
    const clashes = sides.map(side => side.some(i => blocks(i, side)) || (loose && starves(side)));
    // 그 색이 참이면 후보가 모두 막히는 빈칸(같은 색끼리 부딪히면 찾지 않는다)
    const emptied = sides.map((side, k) =>
      clashes[k]
        ? -1
        : g.values.findIndex(
            (v, cell) =>
              !v &&
              !sides[1 - k].some(i => nodes[i].cells[0] === cell) &&
              nodes.filter(n => n.cells[0] === cell).every(n => side.some(i => conflict(n, nodes[i])))
          )
    );
    const trap = nodes.flatMap((_, i) => (!cluster.includes(i) && sides.every(side => blocks(i, side)) ? [i] : []));
    for (const indices of [...sides.filter((_, k) => clashes[k] || emptied[k] >= 0), trap]) {
      if (!indices.length) continue;
      const empty = emptied[sides.indexOf(indices)] ?? -1;
      const step = makeStep("3d-medusa", {
        eliminations: indices.map(i => [nodes[i].cells[0], nodes[i].digit]),
        cells: cluster.map(i => nodes[i].cells[0]),
        digits: cluster.map(i => nodes[i].digit),
        detail:
          indices === trap
            ? "여러 숫자의 강한 링크를 두 색으로 칠했어요. 어느 색이 참이든 두 색을 모두 보는 후보는 지워져요."
            : "한 색을 참으로 두면 스도쿠 규칙과 모순돼요. 그 색의 후보를 모두 지워요.",
        visual: {
          cands: cluster.flatMap(i => onCands([[nodes[i].cells[0], nodes[i].digit]], color.get(i) ? "b" : "a")),
          links: cluster.flatMap(i =>
            strong[i]
              .filter(j => j > i)
              .map(j => ({
                from: /** @type {Mark} */ ([nodes[i].cells[0], nodes[i].digit]),
                to: /** @type {Mark} */ ([nodes[j].cells[0], nodes[j].digit]),
                strong: true,
              }))
          ),
        },
        ...(empty >= 0 ? { emptied: empty } : {}),
      });
      if (!accept || accept(step)) return step;
    }
  }
  return null;
};
