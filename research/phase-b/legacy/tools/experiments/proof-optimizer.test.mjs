// PO-A regression checks. node --test tools/experiments/proof-optimizer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareEffects, effectKeys, validateForcing } from "./proof-optimizer-metrics.mjs";

const { fixtures, coverage } = JSON.parse(readFileSync(new URL("./proof-optimizer-fixtures.json", import.meta.url), "utf8"));
const chain = fixtures.find(f => f.step.technique === "forcing-chain");
const net = fixtures.find(f => f.step.forcingNet?.split);
const grid = f => ({ values: f.values.slice(), cands: f.cands.slice() });
const step = (eliminations = [], placements = []) => ({ eliminations, placements });
const clone = value => JSON.parse(JSON.stringify(value));

test("every captured baseline trace replays without using a solution", () => {
  assert.equal(fixtures.length, 44);
  assert.equal(coverage.length, 29);
  assert.equal(new Set(fixtures.map(f => f.id)).size, fixtures.length);
  assert.equal(coverage.reduce((n, f) => n + f.captured, 0), fixtures.length);
  for (const f of fixtures) {
    assert.equal(validateForcing(grid(f), f.step), true, f.id);
    assert.deepEqual(effectKeys(f.step), f.metrics.effects);
    assert.equal(f.step.eliminations.length, 1);
    const proof = f.step.forcing ?? f.step.forcingNet;
    const traces = proof.split ? [proof, ...proof.split.branches] : [proof];
    assert.equal(f.metrics.stateTransitions, traces.reduce((n, t) => n + t.placements.length, 0));
    assert.equal(f.metrics.assumptionCount, traces.length);
    assert.equal(f.metrics.briefFrames, 2);
    assert.equal(f.metrics.dependencyDepth, null);
  }
});

test("effect comparison preserves truth, order independence and complete coverage", () => {
  const a = step([[0, 1], [1, 2]]);
  assert.equal(compareEffects(a, step([[1, 2], [0, 1], [0, 1]])), "exact");
  assert.equal(compareEffects(a, step([[0, 1], [1, 2], [2, 3]])), "covers");
  assert.equal(compareEffects(a, step([[0, 1], [2, 3]])), "partial");
  assert.equal(compareEffects(a, step([], [[0, 1]])), "alternative");
  assert.equal(compareEffects(a, step()), "none");
  assert.throws(() => effectKeys(step([[81, 1]])));
});

test("reject forged elimination and contradiction", () => {
  const a = clone(chain.step);
  a.eliminations[0][0] = (a.eliminations[0][0] + 1) % 81;
  assert.throws(() => validateForcing(grid(chain), a), /wrong conclusion/);
  const b = clone(chain.step);
  b.forcing.contradiction = { cell: chain.values.findIndex(v => v !== 0) };
  assert.throws(() => validateForcing(grid(chain), b), /false empty cell/);
});

test("reject an invented or invalid single", () => {
  const a = clone(chain.step);
  a.forcing.placements[1] = a.forcing.placements[0].slice();
  assert.throws(() => validateForcing(grid(chain), a));
  const b = clone(chain.step);
  b.forcing.units[1] = 27;
  assert.throws(() => validateForcing(grid(chain), b), /false hidden single/);
});

test("reject missing and duplicated branches", () => {
  const a = clone(net.step);
  a.forcingNet.split.branches.pop();
  assert.throws(() => validateForcing(grid(net), a), /bad branches/);
  const b = clone(net.step);
  b.forcingNet.split.branches[1] = clone(b.forcingNet.split.branches[0]);
  assert.throws(() => validateForcing(grid(net), b), /non-exhaustive split/);
});

test("reject corrupted starting grids", () => {
  const a = grid(chain);
  a.cands[chain.values.findIndex(v => v === 0)] = 0;
  assert.throws(() => validateForcing(a, chain.step), /grid consistency/);
  const b = grid(chain);
  b.cands[0] = 512;
  assert.throws(() => validateForcing(b, chain.step), /grid range/);
});
