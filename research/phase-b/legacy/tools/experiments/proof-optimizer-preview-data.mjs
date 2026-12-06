// Native ESM fixtures and frame checks for the browser-only comparison harness.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, serializeGame, applyHintStep, undo, redo } from '../../js/core/game.js';
import { solve } from '../../js/core/sudoku.js';
import { findNextStep } from '../../js/core/hint.js';
import { explainStepForDetail } from '../../js/core/hint-explanation.js';
import { prune } from './proof-optimizer-prune.mjs';
import { validateForcing, compareEffects } from './proof-optimizer-metrics.mjs';
const { fixtures } = JSON.parse(readFileSync(new URL('./proof-optimizer-fixtures.json', import.meta.url), 'utf8'));
const effects = visual => visual.cands.filter(m => m.role === 'off').map(m => [m.cell, m.digit]);
const state = g => ({ board: g.board.join(''), notes: g.notes.slice() });
const cases = fixtures.map(f => {
    const g = { values: f.values, cands: f.cands }, optimized = prune(g, f.step).step;
    assert.ok(validateForcing(g, optimized)); assert.equal(compareEffects(f.step, optimized), 'exact');
    const puzzle = [...f.puzzle].map(Number), { count, solution } = solve(puzzle, { limit: 2 });
    assert.equal(count, 1);
    const game = createGame(1, 'master', { puzzle, solution, custom: true });
    game.board = f.values.slice(); game.notes = f.cands.slice();
    const found = findNextStep(game);
    assert.equal(found.kind, 'next'); assert.deepEqual(found.scene, { step: f.step, cands: f.cands });
    const saved = JSON.parse(JSON.stringify(serializeGame(game))), start = state(game);
    const variants = [f.step, optimized].map(step => {
        const scene = { step, cands: f.cands }, full = explainStepForDetail(scene, f.values, 'full'), brief = explainStepForDetail(scene, f.values, 'brief');
        assert.equal(brief.length, 2);
        for (const frames of [full, brief]) {
            assert.deepEqual(effects(frames.at(-1).visual), f.step.eliminations);
            for (const frame of frames) for (const mark of frame.visual.cands) {
                assert.ok(f.cands[mark.cell] & (1 << (mark.digit - 1)), `${f.id}: inactive highlighted candidate`);
            }
        }
        assert.ok(applyHintStep(game, step, scene.cands));
        const applied = state(game); assert.equal(game.history.length, 1);
        undo(game); assert.deepEqual(state(game), start);
        redo(game); assert.deepEqual(state(game), applied);
        undo(game); game.future = [];
        return { scene, full, brief, applied };
    });
    assert.deepEqual(variants[0].applied, variants[1].applied);
    assert.ok(variants[1].full.length <= variants[0].full.length);
    return { id: f.id, saved, values: f.values, cands: f.cands, variants };
});
console.log(JSON.stringify(cases));
