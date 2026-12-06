// Run serially on an idle device: node tools/benchmark-forcing-hints.mjs [holdout-results.json].
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findNextStep, hintGrid } from "../js/core/hint.js";
import { explainStepForDetail } from "../js/core/hint-explanation.js";
import { simplifyForcingProof, validateForcingProof } from "../js/core/logic/forcing-proof.js";
import { fixtureGame, forcingFixtures } from "../tests/helpers/forcing-hints.mjs";

const repeats = 10;
const ON = { simplifyForcingHints: true };
const measure = fn => {
  const start = performance.now();
  const result = fn();
  return [performance.now() - start, result];
};
function summary(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const q = p => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
  return { median: q(0.5), p95: q(0.95), max: q(1) };
}

const run = fixtures => {
  const times = {
    search: [],
    enabled: [],
    added: [],
    validateOriginal: [],
    optimizeWithReplay: [],
    renderOff: [],
    renderOn: [],
    endToEndOff: [],
    endToEndOn: [],
    endToEndAdded: [],
  };
  for (const [i, fixture] of fixtures.entries()) {
    const game = fixtureGame(fixture);
    const grid = hintGrid(game);
    const before = findNextStep(game);
    assert.equal(validateForcingProof(grid, before.scene.step), "valid");
    for (let k = -2; k < repeats; k++) {
      const modes = (i + k) % 2 ? [ON, undefined] : [undefined, ON];
      const pair = [];
      for (const option of modes) {
        const [request, hint] = measure(() => findNextStep(game, option));
        const [render] = measure(() => explainStepForDetail(hint.scene, game.board, "full"));
        const total = request + render;
        if (k < 0) continue;
        times[option ? "enabled" : "search"].push(request);
        times[option ? "renderOn" : "renderOff"].push(render);
        times[option ? "endToEndOn" : "endToEndOff"].push(total);
        pair[option ? 1 : 0] = { request, total };
      }
      if (k < 0) continue;
      times.added.push(pair[1].request - pair[0].request);
      times.endToEndAdded.push(pair[1].total - pair[0].total);
      const [validation] = measure(() => validateForcingProof(grid, before.scene.step));
      const [optimization] = measure(() => simplifyForcingProof(grid, before.scene.step));
      times.validateOriginal.push(validation);
      times.optimizeWithReplay.push(optimization);
    }
  }
  return {
    cases: fixtures.length,
    repeats,
    ...Object.fromEntries(Object.entries(times).map(([name, values]) => [name, summary(values)])),
  };
};

console.log(JSON.stringify({ runtime: process.version, dev: run(forcingFixtures) }));
if (process.argv[2]) {
  const { results } = JSON.parse(readFileSync(process.argv[2], "utf8"));
  assert.ok(!results.some(row => row.error));
  console.log(
    JSON.stringify({
      runtime: process.version,
      holdout: run(results.map(({ puzzle, board, notes }) => ({ puzzle, values: board, cands: notes }))),
    })
  );
}
