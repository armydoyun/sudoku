import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { configs, findTarget, verifyProof } from './proof-optimizer-target.mjs';
import { prune, measure } from './proof-optimizer-prune.mjs';
import { compareEffects, validateForcing } from './proof-optimizer-metrics.mjs';
const { fixtures } = JSON.parse(readFileSync(new URL('./proof-optimizer-fixtures.json', import.meta.url), 'utf8'));
const grid = f => ({ values: f.values.slice(), cands: f.cands.slice() });
const targetOf = f => f.step.eliminations[0][0] * 9 + f.step.eliminations[0][1] - 1;
const f = fixtures.find(x => x.id === 'top95-7:22'), g = grid(f), target = targetOf(f);
const cfg = configs.at(-1), result = findTarget(g, target, cfg);
assert.equal(result.status, 'found');
test('same target is proved and no original state is mutated', () => {
    assert.ok(verifyProof(g, target, result.proof)); assert.deepEqual(g, grid(f));
    assert.deepEqual(findTarget(g, target, cfg).proof, result.proof);
    assert.equal(compareEffects(f.step, { placements: [], eliminations: [[Math.floor(target / 9), target % 9 + 1]] }), 'exact');
});
test('reject wrong target, forged direction, cost and disconnected path', () => {
    assert.throws(() => verifyProof(g, target + 1, result.proof));
    for (const mutate of [p => { p.edges[0].fromTruth = false; }, p => { p.edges[0].cost++; }, p => { p.edges.splice(1, 1); }]) {
        const p = structuredClone(result.proof); mutate(p); assert.throws(() => verifyProof(g, target, p));
    }
});
test('reject forged ALS and house premises', () => {
    const p = structuredClone(result.proof); p.edges.find(e => e.rule.kind === 'als').rule.cells.pop(); assert.throws(() => verifyProof(g, target, p));
    const q = structuredClone(result.proof); q.edges.find(e => e.rule.kind === 'house').rule.d = 10; assert.throws(() => verifyProof(g, target, q));
});
test('reject damaged grid and changed proof premise', () => {
    const a = grid(f); a.cands[61] = 0; assert.throws(() => verifyProof(a, target, result.proof));
    const b = grid(f); const edge = result.proof.edges.find(e => e.rule.kind === 'als'), c = edge.rule.cells[0]; b.cands[c] = 0; assert.throws(() => verifyProof(b, target, result.proof));
});
test('work cap fails closed', () => { const r = findTarget(g, target, cfg, 10); assert.equal(r.status, 'work-cap'); assert.equal(r.proof, null); });
test('all 44 equal-effect target proofs reproduce the development counts', () => {
    const counts = configs.map(c => fixtures.filter(x => findTarget(grid(x), targetOf(x), c).proof).length);
    assert.deepEqual(counts, [0, 1, 1, 1, 5]);
});
test('all pruned traces preserve exact effects and replay; original unchanged', () => {
    let improved = 0, frames = 0;
    for (const x of fixtures) {
        const a = grid(x), before = structuredClone(x.step), r = prune(a, x.step), m = measure(a, r.step);
        assert.ok(validateForcing(a, r.step)); assert.equal(compareEffects(before, r.step), 'exact'); assert.deepEqual(x.step, before); assert.deepEqual(a, grid(x));
        assert.equal(m.stateTransitions, x.metrics.stateTransitions - r.removed); assert.ok(m.fullFrames <= x.metrics.fullFrames); assert.ok(!r.capped);
        if (r.removed) improved++; frames += m.fullFrames;
    }
    assert.equal(improved, 41); assert.equal(frames, 1224);
});
test('zero prune cap returns unchanged valid proof', () => { const r = prune(g, f.step, 0); assert.equal(r.attempts, 0); assert.equal(r.step, f.step); assert.equal(r.capped, true); });
