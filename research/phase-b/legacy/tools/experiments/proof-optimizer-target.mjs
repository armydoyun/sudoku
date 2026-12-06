// PO-B: research-only equal-effect implication proofs. Node >=22, no dependencies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { UNITS, combinations, createGrid, digitsOf, bit, sees } from '../../js/core/logic/grid.js';
import { compareEffects, validateForcing } from './proof-optimizer-metrics.mjs';

const range = n => Array.from({ length: n }, (_, i) => i);
const cell = a => Math.floor(a / 9), digit = a => a % 9 + 1;
const id = (c, d) => c * 9 + d - 1, lit = (a, truth) => 2 * a + Number(truth);
const sorted = xs => [...new Set(xs)].sort((a, b) => a - b);
const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const active = (g, a) => Number.isInteger(a) && a >= 0 && a < 729 && !g.values[cell(a)] && Boolean(g.cands[cell(a)] & bit(digit(a)));
const conflict = (a, b) => a !== b && (cell(a) === cell(b) || digit(a) === digit(b) && sees(cell(a), cell(b)));
const need = (ok, msg) => { if (!ok) throw new Error(msg); };
const checkGrid = g => {
    need(g.values.length === 81 && g.cands.length === 81, 'grid length');
    const valid = createGrid(g.values);
    for (let c = 0; c < 81; c++) {
        const v = g.values[c], m = g.cands[c];
        need(Number.isInteger(v) && v >= 0 && v <= 9 && Number.isInteger(m) && m >= 0 && m <= 511, 'grid range');
        need(v ? m === 0 : m !== 0 && (m & valid.cands[c]) === m, 'grid mask');
    }
    for (const u of UNITS) {
        const placed = u.map(c => g.values[c]).filter(Boolean);
        need(new Set(placed).size === placed.length, 'duplicate value');
        for (let d = 1; d <= 9; d++) need(placed.includes(d) || u.some(c => g.cands[c] & bit(d)), 'missing unit digit');
    }
};
const cost = (rule, a, b) => rule.kind === 'als' ? 2 + rule.cells.length : rule.kind === 'partition' ? 2 : rule.kind === 'weak' ? a.length + b.length - 1 : 1;
const positions = (g, u, d) => UNITS[u].filter(c => g.cands[c] & bit(d)).map(c => id(c, d));

// Verify a serialized edge from the original snapshot, without the graph or its producer.
const verifyEdge = (g, e) => {
    const { from: a, to: b, fromTruth: t, toTruth: s, rule } = e;
    for (const xs of [a, b]) need(Array.isArray(xs) && xs.length >= 1 && xs.length <= 4 && equal(xs, sorted(xs)) && xs.every(x => active(g, x)), 'invalid node');
    need(typeof t === 'boolean' && typeof s === 'boolean' && e.cost === cost(rule, a, b), 'invalid cost or polarity');
    if (rule.kind === 'weak') { need(t && !s && a.every(x => b.every(y => conflict(x, y))), 'false weak link'); return; }
    if (rule.kind === 'member') { need(t === s && (t ? a.length === 1 && b.length > 1 && b.includes(a[0]) : b.length === 1 && a.length > 1 && a.includes(b[0])), 'false membership'); return; }
    need(!t && s, 'false strong direction');
    if (rule.kind === 'cell') {
        need(a.length === 1 && b.length === 1 && cell(a[0]) === cell(b[0]) && a[0] !== b[0] && equal(sorted([...a, ...b]), digitsOf(g.cands[cell(a[0])]).map(d => id(cell(a[0]), d))), 'false bivalue');
    } else if (rule.kind === 'house' || rule.kind === 'partition') {
        const { unit, d } = rule;
        need(UNITS[unit] && Number.isInteger(d) && d >= 1 && d <= 9 && UNITS[unit].every(c => g.values[c] !== d), 'invalid house');
        need(a.every(x => !b.includes(x)) && equal(sorted([...a, ...b]), sorted(positions(g, unit, d))) && (rule.kind === 'house' ? a.length === 1 && b.length === 1 : a.length <= 3 && b.length <= 3), 'false house partition');
    } else if (rule.kind === 'als') {
        const { unit, cells } = rule;
        need(UNITS[unit] && Array.isArray(cells) && cells.length >= 2 && cells.length <= 4 && equal(cells, sorted(cells)) && cells.every(c => UNITS[unit].includes(c) && !g.values[c] && g.cands[c]), 'invalid ALS cells');
        const union = cells.reduce((m, c) => m | g.cands[c], 0), x = digit(a[0]), y = digit(b[0]);
        need(digitsOf(union).length === cells.length + 1 && x !== y, 'false ALS size');
        for (const [xs, d] of [[a, x], [b, y]]) need(equal(xs, cells.filter(c => g.cands[c] & bit(d)).map(c => id(c, d))), 'false ALS group');
    } else throw new Error('unknown rule');
};
export const verifyProof = (g, target, proof) => {
    checkGrid(g);
    need(active(g, target) && Array.isArray(proof.edges) && proof.edges.length > 0 && proof.edges.length <= 48, 'invalid proof');
    let node = [target], truth = true, total = 0;
    for (const e of proof.edges) {
        need(equal(node, e.from) && truth === e.fromTruth, 'disconnected path');
        verifyEdge(g, e); total += e.cost; node = e.to; truth = e.toTruth;
    }
    need(equal(node, [target]) && !truth && total === proof.cost, 'wrong target or cost');
    return true;
};
export const configs = [
    { name: 'basic', groups: false, als: 0, gg: false }, { name: 'group', groups: true, als: 0, gg: false },
    { name: 'als3', groups: true, als: 3, gg: false }, { name: 'als4', groups: true, als: 4, gg: false },
    { name: 'als4+gg', groups: true, als: 4, gg: true },
];
const budget = limit => ({ limit, work: 0, visits: 0 });
const charge = (b, n = 1) => { if (b.work + n > b.limit) throw new Error('work-cap'); b.work += n; };
const build = (g, cfg, b) => {
    const m = g.cands, nodes = range(729).map(a => [a]), adj = range(1458).map(() => new Map()), groups = new Map();
    const candidates = m.flatMap((v, c) => digitsOf(v).map(d => id(c, d))), near = range(729).map(() => new Set());
    let edgeCount = 0, pairChecks = 0;
    const group = xs => {
        charge(b, xs.length); xs = sorted(xs); if (xs.length === 1) return xs[0];
        const k = xs.join(); if (groups.has(k)) return groups.get(k);
        if (nodes.length >= 2048) throw new Error('node-cap');
        const n = nodes.length; groups.set(k, n); nodes.push(xs); adj.push(new Map(), new Map()); return n;
    };
    const imply = (a, z, rule) => {
        charge(b, 2); const w = cost(rule, nodes[a >> 1], nodes[z >> 1]);
        for (const [x, y] of [[a, z], [z ^ 1, a ^ 1]]) {
            if (x === y) continue;
            const old = adj[x].get(y);
            if (!old && ++edgeCount > 40000) throw new Error('edge-cap');
            if (!old || old.cost > w) adj[x].set(y, { rule, cost: w });
        }
    };
    const strong = (a, z, rule) => imply(lit(a, false), lit(z, true), rule);
    const weak = (a, z) => imply(lit(a, true), lit(z, false), { kind: 'weak' });
    for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
        charge(b); const a = candidates[i], z = candidates[j]; if (conflict(a, z)) { near[a].add(z); near[z].add(a); weak(a, z); }
    }
    for (let c = 0; c < 81; c++) { charge(b); const ds = digitsOf(m[c]); if (ds.length === 2) strong(id(c, ds[0]), id(c, ds[1]), { kind: 'cell' }); }
    for (let unit = 0; unit < 27; unit++) for (let d = 1; d <= 9; d++) {
        charge(b, 9); const xs = positions(g, unit, d);
        if (xs.length === 2) strong(...xs, { kind: 'house', unit, d });
        if (!cfg.groups || xs.length < 3 || xs.length > 6) continue;
        for (const u of UNITS) {
            charge(b, xs.length); const a = xs.filter(x => u.includes(cell(x))), z = xs.filter(x => !u.includes(cell(x)));
            if (a.length && z.length && a.length <= 3 && z.length <= 3) strong(group(a), group(z), { kind: 'partition', unit, d });
        }
    }
    const seen = new Set();
    for (let unit = 0; unit < 27; unit++) for (let n = 2; n <= cfg.als; n++) for (const cells of combinations(UNITS[unit].filter(c => m[c]), n)) {
        charge(b, n); const ds = digitsOf(cells.reduce((v, c) => v | m[c], 0)); if (ds.length !== n + 1) continue;
        const key = cells.join(); if (seen.has(key)) continue; seen.add(key);
        const gs = ds.map(d => group(cells.filter(c => m[c] & bit(d)).map(c => id(c, d))));
        for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) strong(gs[i], gs[j], { kind: 'als', unit, cells });
    }
    const reverse = range(729).map(() => []);
    for (const n of groups.values()) for (const a of nodes[n]) { charge(b); reverse[a].push(n); imply(lit(a, true), lit(n, true), { kind: 'member' }); }
    for (const n of groups.values()) {
        const members = nodes[n], common = new Set();
        for (const a of near[members[0]]) { charge(b, members.length); if (members.every(x => near[x].has(a))) { common.add(a); weak(n, a); } }
        if (cfg.gg) {
            const possible = new Set();
            for (const a of common) for (const k of reverse[a]) { charge(b); if (k > n) possible.add(k); }
            for (const k of possible) { charge(b, nodes[k].length); pairChecks++; if (nodes[k].every(a => common.has(a))) weak(n, k); }
        }
    }
    return { nodes, adj, edgeCount, groups: groups.size, pairChecks };
};
const search = (graph, target, b, maxCost) => {
    const { nodes, adj } = graph, start = lit(target, true), end = start ^ 1;
    const d = new Int32Array(adj.length).fill(2147483647), parent = new Int32Array(adj.length).fill(-1), q = range(maxCost + 1).map(() => []);
    charge(b, adj.length * 2 + q.length); d[start] = 0; q[0].push(start);
    for (let k = 0; k <= maxCost; k++) for (const a of q[k]) {
        charge(b); if (d[a] !== k) continue;
        if (a === end) {
            const edges = [];
            for (let z = end; z !== start;) { charge(b); const x = parent[z], e = adj[x].get(z); edges.push({ from: nodes[x >> 1], to: nodes[z >> 1], fromTruth: Boolean(x & 1), toTruth: Boolean(z & 1), ...e }); z = x; }
            return { cost: k, edges: edges.reverse() };
        }
        for (const [z, e] of adj[a]) {
            if (b.visits >= 200000) throw new Error('visit-cap'); charge(b); b.visits++;
            const next = k + e.cost; if (next <= maxCost && next < d[z]) { d[z] = next; parent[z] = a; q[next].push(z); }
        }
    }
    return null;
};
export const findTarget = (g, target, cfg, limit = 500000, maxCost = 24) => {
    checkGrid(g); need(active(g, target), 'inactive target');
    // Reserve 10% for proof replay; this is a counted-work proxy, not a CPU deadline.
    const b = budget(Math.floor(limit * 0.9)), at = performance.now(); let graph, proof, status;
    try { graph = build(g, cfg, b); proof = search(graph, target, b, maxCost); status = proof ? 'found' : 'no-result'; }
    catch (e) { if (!['work-cap', 'visit-cap', 'edge-cap', 'node-cap'].includes(e.message)) throw e; status = e.message; }
    if (proof) verifyProof(g, target, proof);
    return { status, work: b.work, visits: b.visits, groups: graph?.groups ?? null, edges: graph?.edgeCount ?? null, pairChecks: graph?.pairChecks ?? null, ms: performance.now() - at, proof: proof ?? null };
};
export const describe = proof => ({ links: proof.edges.length, cost: proof.cost, distinctEndpointCandidates: new Set(proof.edges.flatMap(e => [...e.from, ...e.to])).size, maxEndpointCandidates: Math.max(...proof.edges.map(e => new Set([...e.from, ...e.to]).size)), ruleKinds: [...new Set(proof.edges.map(e => e.rule.kind))], branchCount: 0, stateTransitions: 0, fullFrames: null, primitiveRules: null });
if (process.argv[1]?.endsWith('proof-optimizer-target.mjs')) {
    const { fixtures } = JSON.parse(readFileSync(new URL('./proof-optimizer-fixtures.json', import.meta.url), 'utf8'));
    for (const f of fixtures) {
        const g = { values: f.values, cands: f.cands }; assert.ok(validateForcing(g, f.step));
        assert.equal(f.step.eliminations.length, 1); assert.equal(f.step.placements.length, 0);
        const [c, d] = f.step.eliminations[0], target = id(c, d), results = [];
        for (const cfg of configs) { const r = findTarget(g, target, cfg); if (r.proof) assert.equal(compareEffects(f.step, { placements: [], eliminations: [[c, d]] }), 'exact'); results.push({ config: cfg.name, ...r, metrics: r.proof ? describe(r.proof) : null }); }
        const sensitivity = findTarget(g, target, configs.at(-1), 2000000, 48);
        console.log(JSON.stringify({ id: f.id, technique: f.step.technique, target: [c, d], original: f.metrics, results, sensitivity }));
    }
}
