// PO-A. Node >=22: node tools/experiments/proof-optimizer-benchmark.mjs > baseline.json
// Collect first eight actual forcing hints per fixed puzzle, not a random sample.
import { createGrid, isFilled, isBroken } from "../../js/core/logic/grid.js";
import { applyStep } from "../../js/core/logic/index.js";
import { nextTeachingStep } from "../../js/core/logic/extended.js";
import { solve } from "../../js/core/sudoku.js";
import { explainStepForDetail } from "../../js/core/hint-explanation.js";
import { validateForcing, measureForcing } from "./proof-optimizer-metrics.mjs";

export const corpus = [
  ["Easter Monster","100000002090400050006000700050903000000070000000850040700000600030009080002000001"],
  ["Inkala-2012","800000000003600000070090200050007000000045700000100030001000068008500010090000400"],
  ["AI Escargot","100007090030020008009600500005300900010080002600004000300000010040000007007000300"],
  ["hardest-1","850002400720000009004000000000107002305000900040000000000080070017000000000036040"],
  ["hardest-2","005300000800000020070010500400005300010070006003200080060500009004000030000009700"],
  ["hardest-3","120040000005069010009000500000000070700052090030000002090600050400900801003000904"],
  ["hardest-4","000570030100000020700023400000080004007004000490000605042000300000700900001800000"],
  ["hardest-5","700152300000000920000300000100004708000000060000000000009000506040907000800006010"],
  ["hardest-7","100034080000800500004060021018000000300102006000000810520070900006009000090640002"],
  ["hardest-8","000920000006803000190070006230040100001000700008030029700080091000507200000064000"],
  ["hardest-9","060504030100090008000000000900050006040602070700040005000000000400080001050203040"],
  ["hardest-10","700000400020070080003008079900500300060020090001097006000300900030040060009001035"],
  ["hardest-11","000070020800000006010205000905400008000000000300008501000302080400000009070060000"],
  ["top95-1","400000805030000000000700000020000060000080400000010000000603070500200000104000000"],
  ["top95-2","520006000000000701300000000000400800600000050000000000041800000000030020008700000"],
  ["top95-3","600000803040700000000000000000504070300200000106000000020000050000080600000010000"],
  ["top95-4","480300000000000071020000000705000060000200800000000000001076000300000400000050000"],
  ["top95-5","000014000030000200070000000000900030601000000000000080200000104000050600000708000"],
  ["top95-6","000000520080400000030009000501000600200700000000300000600010000000000704000000030"],
  ["top95-7","602050000000003040000000000430008000010000200000000700500270000000000081000600000"],
  ["top95-8","052400000000070100000000000000802000300000600090500000106030000000000089700000000"],
  ["top95-9","602050000000004030000000000430008000010000200000000700500270000000000081000600000"],
  ["top95-10","092300000000080100000000000107040000000000065800000000060502000400000700000900000"],
  ["Golden Nugget","000000039000001005003050800008090006070002000100400000009080050020000600400700000"],
  ["Platinum Blonde","000000012000000003002300400001800005060070800000009000008500000900040500470006000"],
  ["SilverPlate","100000007020400060003000500090040000000062040000900800005000003060200080700001000"],
  ["colx001","000001039000000005003050600008090006700002800100400000009080050020000000400700000"],
  ["colx134","100000005020400060003000700090004000000009080802600000000050100060900020007000003"],
  ["tarek071","900004000030060070005000800020106000000070003000200010008000900070010060400000005"],
];
const check = (ok, message) => { if (!ok) throw new Error(message); };
const eligible = new Set(["forcing-chain", "forcing-net"]);
const clock = () => typeof performance === "undefined" ? Date.now() : performance.now();
export const collect = (entries = corpus, cap = 8) => {
  check(new Set(entries.map(([, p]) => p)).size === entries.length, "duplicate puzzles");
  const fixtures = [], coverage = [];
  for (const [name, puzzle] of entries) {
    check(/^[0-9]{81}$/.test(puzzle), "invalid puzzle " + name);
    const board = [...puzzle].map(Number), oracle = solve(board, { limit: 2 });
    check(oracle.count === 1, "nonunique " + name);
    const answer = oracle.solution, g = createGrid(board);
    let steps = 0, captured = 0, status = "step-limit";
    for (; steps < 400;) {
      if (isFilled(g)) { check(g.values.every((v,c) => v === answer[c]), "wrong solution"); status = "solved"; break; }
      check(!isBroken(g), "broken grid " + name);
      const t = clock(), found = nextTeachingStep(g), solverMs = clock() - t;
      if (!found) { status = "stalled"; break; }
      const { step, technique } = found;
      for (const [c,d] of step.placements) check(answer[c] === d, "wrong placement " + name);
      for (const [c,d] of step.eliminations) check(answer[c] !== d, "wrong elimination " + name);
      const before = g.values.join() + "|" + g.cands.join();
      if (eligible.has(technique.id)) {
        check(validateForcing(g, step), "invalid trace");
        const scene = { step, cands: g.cands.slice() }, values = g.values.slice();
        const start = clock(), full = explainStepForDetail(scene, values, "full"), brief = explainStepForDetail(scene, values, "brief"), explanationMs = clock() - start;
        const metrics = measureForcing(step, full, brief);
        fixtures.push({ id: name + ":" + steps, name, stepIndex: steps, puzzle, values, cands: g.cands.slice(), step, metrics, timing: { solverMs, explanationMs } });
        captured++;
      }
      applyStep(g, step); steps++;
      check(before !== g.values.join() + "|" + g.cands.join(), "no progress " + name);
      if (captured >= cap) { status = "sample-cap"; break; }
    }
    coverage.push({ name, steps, captured, status });
  }
  return { cap, coverage, fixtures };
};
if (typeof process !== "undefined" && process.argv[1]?.endsWith("proof-optimizer-benchmark.mjs")) {
  const filter = process.argv.slice(2);
  const entries = filter.length ? corpus.filter(([name]) => filter.includes(name)) : corpus;
  check(entries.length > 0, "no matching fixture");
  console.log(JSON.stringify({ runtime: process.version, ...collect(entries) }, null, 2));
}
