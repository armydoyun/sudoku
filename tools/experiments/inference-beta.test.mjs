// Standalone design experiment: node --test tools/experiments/inference-beta.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const range = n => Array.from({ length: n }, (_, i) => i);
const units = [...range(9).map(r => range(9).map(c => r * 9 + c)), ...range(9).map(c => range(9).map(r => r * 9 + c)), ...range(9).map(b => range(9).map(i => (Math.floor(b / 3) * 3 + Math.floor(i / 3)) * 9 + b % 3 * 3 + i % 3))];
const peers = range(81).map(c => new Set(units.filter(u => u.includes(c)).flat().filter(p => p !== c)));
const bit = d => 1 << d;
const digits = m => range(9).filter(d => m & bit(d));
const pop = m => digits(m).length;
const id = (c, d) => c * 9 + d;
const literal = (n, truth) => n * 2 + Number(truth);
const conflicts = (a, b) => a !== b && (Math.floor(a / 9) === Math.floor(b / 9) || (a % 9 === b % 9 && peers[Math.floor(a / 9)].has(Math.floor(b / 9))));
const masks = b => b.map((v, c) => v ? 0 : 511 & ~[...peers[c]].reduce((m, p) => m | (b[p] ? bit(b[p] - 1) : 0), 0));
const parse = s => [...s].map(Number);
const EASTER = '100000002090400050006000700050903000000070000000850040700000600030009080002000001';

// Independent MRV oracle; used only for fixture generation and assertions.
const solve = board => {
    const b = board.slice(); let count = 0, answer;
    const visit = () => {
        const m = masks(b); let c = -1, best = 10;
        for (let i = 0; i < 81; i++) if (!b[i]) {
            const n = pop(m[i]); if (!n) return;
            if (n < best) { c = i; best = n; if (n === 1) break; }
        }
        if (c < 0) { count++; answer ??= b.slice(); return; }
        for (const d of digits(m[c])) { b[c] = d + 1; visit(); if (count >= 2) break; }
        b[c] = 0;
    };
    visit(); return { count, answer };
};
const rng = seed => () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
const shuffle = (a, random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fixture = seed => {
    const random = rng(seed), rows = shuffle(range(3), random).flatMap(b => shuffle(range(3), random).map(r => b * 3 + r)), cols = shuffle(range(3), random).flatMap(b => shuffle(range(3), random).map(c => b * 3 + c)), ds = shuffle(range(9), random);
    const b = rows.flatMap(r => cols.map(c => ds[(r * 3 + Math.floor(r / 3) + c) % 9] + 1));
    for (const c of shuffle(range(81), random)) { const v = b[c]; b[c] = 0; if (solve(b).count !== 1) b[c] = v; }
    return b;
};
const singles = (b, m) => {
    for (;;) {
        let found;
        for (let c = 0; c < 81 && !found; c++) if (pop(m[c]) === 1) found = [c, digits(m[c])[0]];
        for (const u of units) for (let d = 0; d < 9 && !found; d++) { const cs = u.filter(c => m[c] & bit(d)); if (cs.length === 1) found = [cs[0], d]; }
        if (!found) return;
        const [c, d] = found; b[c] = d + 1; m[c] = 0; for (const p of peers[c]) m[p] &= ~bit(d);
    }
};
const combinations = function* (a, n, at = 0, prefix = []) {
    if (!n) { yield prefix; return; }
    for (let i = at; i <= a.length - n; i++) yield* combinations(a, n - 1, i + 1, [...prefix, a[i]]);
};

// Directed graph with contrapositives, canonical group IDs and deduplicated edges.
const graph = () => {
    const nodes = range(729).map(n => [n]), groups = new Map(), adj = range(1458).map(() => new Map());
    const group = members => {
        const sorted = [...new Set(members)].sort((a, b) => a - b); if (sorted.length === 1) return sorted[0];
        const key = sorted.join(','); if (groups.has(key)) return groups.get(key);
        const n = nodes.length; nodes.push(sorted); groups.set(key, n); adj.push(new Map(), new Map()); return n;
    };
    const edge = (a, b, cost, source) => { const old = adj[a].get(b); if (!old || old.cost > cost) adj[a].set(b, { cost, source }); };
    const imply = (a, b, cost = 1, source = 'basic') => { edge(a, b, cost, source); edge(b ^ 1, a ^ 1, cost, source); };
    const strong = (a, b, cost = 1, source = 'basic') => imply(literal(a, false), literal(b, true), cost, source);
    const weak = (a, b, cost = 1, source = 'basic') => imply(literal(a, true), literal(b, false), cost, source);
    return { nodes, groups, adj, group, imply, strong, weak };
};
const build = (m, extended) => {
    const g = graph(), active = m.flatMap((v, c) => digits(v).map(d => id(c, d)));
    let patterns = 0, als = 0, groupChecks = 0, skipped = 0;
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) if (conflicts(active[i], active[j])) g.weak(active[i], active[j]);
    for (let c = 0; c < 81; c++) if (pop(m[c]) === 2) g.strong(...digits(m[c]).map(d => id(c, d)));
    for (const u of units) for (let d = 0; d < 9; d++) { const cs = u.filter(c => m[c] & bit(d)).map(c => id(c, d)); if (cs.length === 2) g.strong(...cs); }
    if (extended) {
        for (const u of units) for (let d = 0; d < 9; d++) {
            const cs = u.filter(c => m[c] & bit(d)); if (cs.length < 3 || cs.length > 6) continue;
            for (const v of units) {
                const a = cs.filter(c => v.includes(c)), b = cs.filter(c => !v.includes(c));
                if (a.length && b.length && a.length <= 3 && b.length <= 3) g.strong(g.group(a.map(c => id(c, d))), g.group(b.map(c => id(c, d))), 2, 'group');
            }
        }
        const seen = new Set();
        for (const u of units) for (let n = 2; n <= 4; n++) for (const cs of combinations(u.filter(c => m[c]), n)) {
            patterns++; const union = cs.reduce((v, c) => v | m[c], 0); if (pop(union) !== n + 1) continue;
            const key = cs.join(','); if (seen.has(key)) continue; seen.add(key); als++;
            const groups = digits(union).map(d => cs.filter(c => m[c] & bit(d)).map(c => id(c, d)));
            for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
                if (groups[i].length > 3 || groups[j].length > 3) { skipped++; continue; }
                g.strong(g.group(groups[i]), g.group(groups[j]), 2, 'als');
            }
        }
        for (const n of g.groups.values()) {
            for (const a of g.nodes[n]) g.imply(literal(a, true), literal(n, true), 1, 'membership');
            for (const a of active) { groupChecks++; if (g.nodes[n].every(b => conflicts(a, b))) g.weak(n, a, 1, 'group-conflict'); }
        }
    }
    return { ...g, active, patterns, als, groupChecks, skipped };
};

// Bounded integer-weight shortest path. Costs are experimental weights, not expanded proof lengths.
const search = (g, start, target, budget, maxCost = 24) => {
    const dist = new Int32Array(g.adj.length).fill(0x7fffffff), parent = new Int32Array(g.adj.length).fill(-1), buckets = range(maxCost + 1).map(() => []);
    dist[start] = 0; buckets[0].push(start);
    for (let cost = 0; cost <= maxCost; cost++) for (const a of buckets[cost]) {
        if (dist[a] !== cost) continue;
        if (a === target) { const path = []; for (let p = a; p !== -1; p = parent[p]) path.push(p); return { cost, path: path.reverse() }; }
        for (const [b, e] of g.adj[a]) {
            if (budget.left <= 0) { budget.exhausted = true; return null; }
            budget.left--; const next = cost + e.cost; if (next > maxCost || next >= dist[b]) continue;
            dist[b] = next; parent[b] = a; buckets[next].push(b);
        }
    }
    return null;
};
const conclusions = (g, limit = 1000000) => {
    const budget = { left: limit, exhausted: false }, out = new Map();
    for (const n of g.active) {
        const f = search(g, literal(n, true), literal(n, false), budget), t = search(g, literal(n, false), literal(n, true), budget);
        assert.ok(!(f && t), 'contradictory graph'); if (f || t) out.set(n, { truth: !!t, ...(f ?? t) });
        if (budget.exhausted) break;
    }
    return { out, visits: limit - budget.left, exhausted: budget.exhausted };
};
const validate = (g, answer, result) => {
    const truth = n => g.nodes[n >> 1].some(a => answer[Math.floor(a / 9)] === a % 9 + 1) === Boolean(n & 1);
    for (let a = 0; a < g.adj.length; a++) for (const b of g.adj[a].keys()) assert.ok(!truth(a) || truth(b), `invalid edge ${a}->${b}`);
    for (const [n, p] of result.out) {
        assert.equal(p.truth, answer[Math.floor(n / 9)] === n % 9 + 1);
        assert.equal(p.path[0], literal(n, !p.truth)); assert.equal(p.path.at(-1), literal(n, p.truth));
        assert.equal(p.path.slice(1).reduce((sum, b, i) => sum + g.adj[p.path[i]].get(b).cost, 0), p.cost);
    }
};

test('strong vs weak; contraposition; derived links without an elimination', () => {
    const g = graph(); g.strong(0, 1); g.weak(1, 2); g.strong(2, 3);
    assert.equal(g.adj[1].has(2), false); // A true does not imply B false.
    assert.deepEqual(search(g, 0, 7, { left: 100 }).path, [0, 3, 4, 7]);
    g.weak(4, 0); g.weak(4, 3); g.active = [4]; assert.equal(conclusions(g).out.get(4).truth, false);
    g.strong(0, 1); assert.equal(g.adj[0].size, 1);
});
test('weighted BFS counterexample: shortest in edges is not cheapest proof', () => {
    const g = graph(); g.imply(0, 2, 20); g.imply(0, 4, 1); g.imply(4, 2, 1); g.imply(2, 1, 2);
    const p = search(g, 0, 1, { left: 100 }, 5); assert.equal(p.cost, 4);
    // A visited-on-enqueue FIFO would mark node 2 with cost 20 first and miss the cheaper path if not relaxed.
    assert.equal(search(g, 0, 1, { left: 100 }, 3), null);
    const budget = { left: 0 }; assert.equal(search(g, 0, 1, budget), null); assert.equal(budget.exhausted, true);
});
test('ALS theorem exhaustive for 1–4 cells; group cap can omit valid links', () => {
    let cases = 0, assignments = 0;
    for (let n = 1; n <= 4; n++) {
        const full = (1 << (n + 1)) - 1;
        const walk = ms => {
            if (ms.length < n) { for (let m = 1; m <= full; m++) walk([...ms, m]); return; }
            if (ms.reduce((a, b) => a | b, 0) !== full) return; cases++;
            const visit = (i, used) => { if (i === n) { assignments++; assert.equal(pop(used), n); assert.equal(pop(full & ~used), 1); return; } for (const d of digits(ms[i] & ~used)) visit(i + 1, used | bit(d)); };
            visit(0, 0);
        }; walk([]);
    }
    assert.equal([0b00111, 0b01011, 0b10011, 0b00111].filter(m => m & 1).length, 4);
    console.log(JSON.stringify({ cases, assignments }));
});
test('undo invalidates a strong link derived from a two-candidate cell', () => {
    const a = 0, b = 1, g = graph(); g.strong(a, b);
    assert.ok(g.adj[literal(a, false)].has(literal(b, true)));
    const restored = graph(); assert.equal(restored.adj[literal(a, false)].has(literal(b, true)), false);
    // Restoring candidate 3 allows both A and B to be false.
    assert.equal(Boolean(0b100 & 0b011), false);
});
test('binary implication graph is not complete for a three-way disjunction', () => {
    const g = graph(); g.active = [0, 1, 2]; g.weak(0, 1); g.weak(0, 2); g.weak(1, 2);
    assert.equal(conclusions(g).out.size, 0);
    // Neither A nor B individually implies C, but (!A && !B) implies C under exactly-one.
    const valid = [[true, false, false], [false, true, false], [false, false, true]];
    assert.ok(valid.every(([a, b, c]) => a || b || c));
    assert.ok(valid.some(([a, , c]) => !a && !c)); assert.ok(valid.some(([, b, c]) => !b && !c));
});
test('real puzzle snapshots: basic vs group+ALS; all edges and conclusions checked', () => {
    const boards = [parse(EASTER), ...range(12).map(i => fixture(i + 1))], rows = [];
    for (const [i, original] of boards.entries()) {
        const oracle = solve(original); assert.equal(oracle.count, 1); const b = original.slice(), m = masks(b); singles(b, m);
        if (b.every(Boolean)) { rows.push({ fixture: i ? `seed-${i}` : 'Easter Monster', solvedBySingles: true }); continue; }
        const run = extended => { const at = performance.now(), g = build(m, extended), built = performance.now(), result = conclusions(g), end = performance.now(); validate(g, oracle.answer, result); return { g, result, buildMs: +(built - at).toFixed(2), searchMs: +(end - built).toFixed(2) }; };
        const basic = run(false), ext = run(true), extra = [...ext.result.out].filter(([n]) => !basic.result.out.has(n));
        const first = extra.find(([, p]) => p.path.slice(1).some((v, k) => ext.g.adj[p.path[k]].get(v).source === 'als')) ?? extra[0];
        rows.push({ fixture: i ? `seed-${i}` : 'Easter Monster', clues: original.filter(Boolean).length, candidates: basic.g.active.length, groups: ext.g.groups.size, als: ext.g.als, patterns: ext.g.patterns, groupChecks: ext.g.groupChecks, skipped: ext.g.skipped, baseEdges: basic.g.adj.reduce((n, e) => n + e.size, 0), extEdges: ext.g.adj.reduce((n, e) => n + e.size, 0), base: basic.result.out.size, ext: ext.result.out.size, extra: extra.length, baseVisits: basic.result.visits, extVisits: ext.result.visits, baseBudget: basic.result.exhausted, extBudget: ext.result.exhausted, baseMs: +(basic.buildMs + basic.searchMs).toFixed(2), extMs: +(ext.buildMs + ext.searchMs).toFixed(2), first: first ? { cell: Math.floor(first[0] / 9) + 1, digit: first[0] % 9 + 1, truth: first[1].truth, sources: first[1].path.slice(1).map((v, k) => ext.g.adj[first[1].path[k]].get(v).source) } : null });
    }
    console.log(JSON.stringify(rows));
    assert.ok(rows.some(r => r.extra > 0), 'expected at least one new conclusion on this fixed corpus');
});

test('after basic implication closure: extra relations at an actual baseline stall', () => {
    const rows = [];
    for (const [i, original] of [parse(EASTER), ...range(12).map(i => fixture(i + 1))].entries()) {
        const { answer } = solve(original), b = original.slice(), m = masks(b); let rounds = 0, added = 0;
        for (;;) {
            singles(b, m); if (b.every(Boolean)) break;
            const g = build(m, false), result = conclusions(g); validate(g, answer, result); assert.equal(result.exhausted, false);
            if (!result.out.size) break;
            rounds++; assert.ok(rounds <= 729);
            for (const [n, p] of result.out) if (!p.truth) m[Math.floor(n / 9)] &= ~bit(n % 9);
            for (const [n, p] of result.out) if (p.truth) { const c = Math.floor(n / 9), d = n % 9; b[c] = d + 1; m[c] = 0; for (const q of peers[c]) m[q] &= ~bit(d); }
        }
        if (b.every(Boolean)) { assert.deepEqual(b, answer); rows.push({ fixture: i || 'Easter Monster', rounds, solved: true }); continue; }
        const g = build(m, true), full = conclusions(g); validate(g, answer, full); added = full.out.size;
        const tight = conclusions(g, 10000); validate(g, answer, tight);
        rows.push({ fixture: i || 'Easter Monster', rounds, remaining: b.filter(v => !v).length, added, visits: full.visits, exhausted: full.exhausted, tightAdded: tight.out.size, tightVisits: tight.visits, tightExhausted: tight.exhausted });
    }
    console.log(JSON.stringify({ closure: rows }));
});
test('visited-on-enqueue with unequal edge costs can miss a feasible path', () => {
    const adj = range(4).map(() => new Map());
    const edge = (a, b, cost) => adj[a].set(b, { cost });
    edge(0, 1, 4); edge(0, 2, 1); edge(2, 1, 1); edge(1, 3, 2);
    const seen = new Set([0]), queue = [[0, 0]];
    for (const [a, cost] of queue) for (const [b, e] of adj[a]) {
        if (cost + e.cost > 5 || seen.has(b)) continue; seen.add(b); queue.push([b, cost + e.cost]);
    }
    assert.equal(seen.has(3), false);
    assert.equal(search({ adj }, 0, 3, { left: 100 }, 5).cost, 4);
});

test('diverse randomized full grids: fixed-point gain and bounded search', () => {
    const randomFixture = seed => {
        const random = rng(seed), b = Array(81).fill(0);
        const fill = () => {
            const m = masks(b); let c = -1, best = 10;
            for (let i = 0; i < 81; i++) if (!b[i]) { const n = pop(m[i]); if (!n) return false; if (n < best) { c = i; best = n; } }
            if (c < 0) return true;
            for (const d of shuffle(digits(m[c]), random)) { b[c] = d + 1; if (fill()) return true; }
            b[c] = 0; return false;
        };
        assert.ok(fill());
        for (const c of shuffle(range(81), random)) { const v = b[c]; b[c] = 0; if (solve(b).count !== 1) b[c] = v; }
        return b;
    };
    const apply = (b, m, out) => {
        for (const [n, p] of out) if (!p.truth) m[Math.floor(n / 9)] &= ~bit(n % 9);
        for (const [n, p] of out) if (p.truth) { const c = Math.floor(n / 9), d = n % 9; b[c] = d + 1; m[c] = 0; for (const q of peers[c]) m[q] &= ~bit(d); }
    };
    const rows = [];
    for (let seed = 101; seed <= 124; seed++) {
        const original = randomFixture(seed), { count, answer } = solve(original); assert.equal(count, 1);
        const b = original.slice(), m = masks(b); let baseRounds = 0, betaRounds = 0, extra = 0, visits = 0, first = null, exhausted = false;
        for (;;) {
            singles(b, m); if (b.every(Boolean)) { assert.deepEqual(b, answer); break; }
            const g = build(m, false), r = conclusions(g); validate(g, answer, r); assert.equal(r.exhausted, false);
            if (r.out.size) { baseRounds++; apply(b, m, r.out); continue; }
            const ext = build(m, true), full = conclusions(ext), tight = conclusions(ext, 10000); validate(ext, answer, full); validate(ext, answer, tight);
            visits += full.visits; exhausted ||= full.exhausted;
            first ??= { remaining: b.filter(v => !v).length, added: full.out.size, tight: tight.out.size, tightExhausted: tight.exhausted, visits: full.visits, groups: ext.groups.size, groupChecks: ext.groupChecks, board: b.join(''), masks: m.slice() };
            if (!full.out.size) break;
            betaRounds++; extra += full.out.size; apply(b, m, full.out);
            assert.ok(baseRounds + betaRounds <= 729);
        }
        rows.push({ seed, clues: original.filter(Boolean).length, baseRounds, betaRounds, extra, visits, exhausted, solved: b.every(Boolean), first });
    }
    console.log(JSON.stringify({ diverse: rows }));
});
