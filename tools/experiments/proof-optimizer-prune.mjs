// PO-B control: remove dispensable placements from an existing forcing proof.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { makeStep, onCands } from '../../js/core/logic/step.js';
import { explainStepForDetail } from '../../js/core/hint-explanation.js';
import { compareEffects, validateForcing, measureForcing } from './proof-optimizer-metrics.mjs';

const traces = p => p.split ? [p, ...p.split.branches] : [p];
const reconstruct = (step, p) => {
    const [[cell, digit]] = p.placements;
    const marks = p.split ? [...p.placements.slice(1), ...p.split.branches.map(b => b.placements[0])] : p.placements.slice(1);
    const chain = step.technique === 'forcing-chain';
    return makeStep(step.technique, {
        eliminations: [[cell, digit]], cells: [cell, ...marks.map(([c]) => c)], digits: [digit, ...marks.map(([, d]) => d)],
        ...(chain ? { forcing: p } : { forcingNet: p }),
        visual: { cells: [{ cell, role: 'pivot' }, ...(chain && 'cell' in p.contradiction ? [{ cell: p.contradiction.cell, role: 'pattern' }] : [])], units: chain && 'unit' in p.contradiction ? [{ unit: p.contradiction.unit, role: 'focus' }] : [], cands: onCands(marks) },
    });
};
export const prune = (grid, original, cap = 256) => {
    assert.ok(validateForcing(grid, original));
    let step = original, attempts = 0, removed = 0, changed = true;
    // Only delete non-assumption singles; preserve ordering, contradiction and exhaustive split.
    // Repeat until no single deletion works, or the replay cap is reached. Not globally minimal.
    while (changed && attempts < cap) {
        changed = false;
        const p = step.forcing ?? step.forcingNet;
        for (let j = traces(p).length - 1; j >= 0 && attempts < cap; j--) {
            for (let i = traces(step.forcing ?? step.forcingNet)[j].placements.length - 1; i >= 1 && attempts < cap; i--) {
                const next = structuredClone(step.forcing ?? step.forcingNet), trace = traces(next)[j];
                trace.placements.splice(i, 1); trace.units.splice(i, 1); attempts++;
                const candidate = reconstruct(original, next);
                try { validateForcing(grid, candidate); } catch { continue; }
                step = candidate; removed++; changed = true;
            }
        }
    }
    assert.ok(validateForcing(grid, step)); assert.equal(compareEffects(original, step), 'exact');
    return { step, attempts, removed, capped: attempts >= cap };
};
export const measure = (g, step) => {
    const scene = { step, cands: g.cands.slice() };
    return measureForcing(step, explainStepForDetail(scene, g.values, 'full'), explainStepForDetail(scene, g.values, 'brief'));
};
if (process.argv[1]?.endsWith('proof-optimizer-prune.mjs')) {
    const { fixtures } = JSON.parse(readFileSync(new URL('./proof-optimizer-fixtures.json', import.meta.url), 'utf8'));
    for (const f of fixtures) {
        const g = { values: f.values, cands: f.cands }, start = performance.now(), r = prune(g, f.step), elapsed = performance.now() - start;
        const metrics = measure(g, r.step);
        console.log(JSON.stringify({ id: f.id, technique: f.step.technique, ...r, ms: elapsed, original: f.metrics, metrics }));
    }
}
