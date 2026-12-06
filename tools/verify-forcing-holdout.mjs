// The corpus and 20%/25% gate were fixed before evaluating the optimizer.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createGame } from "../js/core/game.js";
import { findNextStep } from "../js/core/hint.js";
import { createGrid } from "../js/core/logic/grid.js";
import { applyStep } from "../js/core/logic/index.js";
import { simplifyForcingProof } from "../js/core/logic/forcing-proof.js";
import { solve } from "../js/core/sudoku.js";
import { checkForcingEvidence, checkPreservation } from "../tests/helpers/forcing-evidence.mjs";
const { entries } = JSON.parse(readFileSync(new URL("../tests/fixtures/forcing-holdout.json", import.meta.url)));
assert.ok(entries.length >= 200);
assert.equal(new Set(entries.map(({ puzzle }) => puzzle)).size, entries.length);
assert.equal(new Set(entries.map(({ family }) => family)).size, entries.length);
const results = [],
  coverage = {};
for (const { puzzle, source, line, family } of entries) {
  const grid = createGrid([...puzzle].map(Number));
  const answer = solve(grid.values, { limit: 2 });
  assert.equal(answer.count, 1);
  const game = createGame(0, "expert", { puzzle: grid.values.slice(), solution: answer.solution, custom: true });
  const counts = (coverage[source] ??= { eligible: 0, solved: 0, stalled: 0, invalid: 0 });
  for (let i = 0; i < 400; i++) {
    game.board = grid.values;
    game.notes = grid.cands;
    const off = findNextStep(game);
    if (!off) {
      counts.solved++;
      break;
    }
    if (off.kind === "reveal") {
      counts.stalled++;
      break;
    }
    assert.equal(off.kind, "next");
    const { step } = off.scene;
    for (const [c, d] of step.placements) assert.equal(d, answer.solution[c]);
    for (const [c, d] of step.eliminations) assert.notEqual(d, answer.solution[c]);
    if (step.forcing || step.forcingNet) {
      counts.eligible++;
      const row = {
        source,
        line,
        puzzle,
        family,
        stepIndex: i,
        board: grid.values.join(""),
        notes: grid.cands,
        technique: step.technique,
      };
      try {
        const on = findNextStep(game, { simplifyForcingHints: true });
        const optimized = simplifyForcingProof(grid, step);
        row.status = optimized.status;
        assert.deepEqual(optimized.step, on.scene.step);
        assert.deepEqual(on.scene.cands, off.scene.cands);
        checkPreservation(step, on.scene.step);
        row.off = checkForcingEvidence(off.scene, grid.values);
        row.on = checkForcingEvidence(on.scene, grid.values);
        assert.ok(row.on.full <= row.off.full);
      } catch (error) {
        row.error = String(error);
        counts.invalid++;
      }
      results.push(row);
      break;
    }
    applyStep(grid, step);
    if (i === 399) throw Error("step limit " + source + ":" + line);
  }
}
const failed = results.filter(r => r.error);
const valid = results.filter(r => !r.error);
const large = valid.filter(r => r.on.full <= 0.75 * r.off.full).length;
const report = {
  coverage,
  eligible: results.length,
  states: new Set(results.map(r => r.board + "|" + r.notes)).size,
  families: new Set(results.map(r => r.family)).size,
  improved: valid.filter(r => r.on.full < r.off.full).length,
  capped: valid.filter(r => r.status === "budget").length,
  rejected: valid.filter(r => r.status === "rejected-alternative").length,
  large,
  largeFraction: large / results.length,
  frames: [valid.reduce((n, r) => n + r.off.full, 0), valid.reduce((n, r) => n + r.on.full, 0)],
  blockers: valid.reduce((n, r) => n + r.off.blockers + r.on.blockers, 0),
  carried: valid.reduce((n, r) => n + r.off.carried + r.on.carried, 0),
  failures: failed.map(({ source, line, error }) => ({ source, line, error })),
  meetsHoldoutGate: results.length >= 30 && failed.length === 0 && large / results.length >= 0.2,
};
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ ...report, results }, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!report.meetsHoldoutGate) process.exitCode = 1;
