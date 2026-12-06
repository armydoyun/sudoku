// Research-only PO-A metrics and independent replay of existing forcing traces.
const range = n => Array.from({ length: n }, (_, i) => i);
const units = [
  ...range(9).map(r => range(9).map(c => r * 9 + c)),
  ...range(9).map(c => range(9).map(r => r * 9 + c)),
  ...range(9).map(b => range(9).map(i => (Math.floor(b / 3) * 3 + Math.floor(i / 3)) * 9 + b % 3 * 3 + i % 3)),
];
const peers = range(81).map(c => [...new Set(units.filter(u => u.includes(c)).flat())].filter(p => p !== c));
const bit = d => 1 << (d - 1);
const digits = m => range(9).map(i => i + 1).filter(d => m & bit(d));
const check = (ok, message) => { if (!ok) throw new Error(message); };
const validMark = p => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && p[0] >= 0 && p[0] < 81 && Number.isInteger(p[1]) && p[1] >= 1 && p[1] <= 9;
const markKey = ([c, d]) => c * 10 + d;
const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
const copy = g => ({ values: [...g.values], cands: [...g.cands] });

export const effectKeys = step => [...new Set([
  ...step.placements.map(p => { check(validMark(p), "placement"); return "T:" + markKey(p); }),
  ...step.eliminations.map(p => { check(validMark(p), "elimination"); return "F:" + markKey(p); }),
])].sort();

export const compareEffects = (original, alternative) => {
  const a = new Set(effectKeys(original)), b = new Set(effectKeys(alternative));
  if (!a.size || !b.size) return "none";
  if (sameSet(a, b)) return "exact";
  if ([...a].every(x => b.has(x))) return "covers";
  if ([...a].some(x => b.has(x))) return "partial";
  return "alternative";
};

const validateGrid = g => {
  check(g.values.length === 81 && g.cands.length === 81, "grid length");
  for (let c = 0; c < 81; c++) {
    const v = g.values[c], m = g.cands[c];
    check(Number.isInteger(v) && v >= 0 && v <= 9 && Number.isInteger(m) && m >= 0 && m <= 511, "grid range");
    check(v ? m === 0 && peers[c].every(p => g.values[p] !== v) : m !== 0 && digits(m).every(d => peers[c].every(p => g.values[p] !== d)), "grid consistency");
  }
  for (const u of units) for (let d = 1; d <= 9; d++) check(u.some(c => g.values[c] === d || (g.cands[c] & bit(d))), "missing unit digit");
};

const put = (g, p) => {
  check(validMark(p), "invalid mark");
  const [c, d] = p;
  check(!g.values[c] && (g.cands[c] & bit(d)) && peers[c].every(x => g.values[x] !== d), "inactive placement");
  g.values[c] = d; g.cands[c] = 0;
  for (const x of peers[c]) g.cands[x] &= ~bit(d);
};

const contradiction = (g, proof) => {
  check(proof && typeof proof === "object", "missing contradiction");
  if ("cell" in proof) {
    const c = proof.cell;
    check(Number.isInteger(c) && c >= 0 && c < 81 && g.values[c] === 0 && g.cands[c] === 0, "false empty cell");
  } else {
    const { unit, digit } = proof;
    check(Number.isInteger(unit) && units[unit] && Number.isInteger(digit) && digit >= 1 && digit <= 9, "bad contradiction");
    check(units[unit].every(c => g.values[c] !== digit && !(g.cands[c] & bit(digit))), "false empty unit digit");
  }
};

const replayTrace = (start, trace) => {
  const g = copy(start);
  check(Array.isArray(trace.placements) && trace.placements.length > 0 && trace.units.length === trace.placements.length && trace.units[0] === null, "trace shape");
  for (let i = 0; i < trace.placements.length; i++) {
    const p = trace.placements[i], unit = trace.units[i];
    check(validMark(p), "trace mark");
    const [c, d] = p;
    if (i && unit === null) check(g.cands[c] === bit(d), "false naked single");
    if (i && unit !== null) check(Number.isInteger(unit) && units[unit]?.includes(c) && units[unit].every(x => g.values[x] !== d && (x === c || !(g.cands[x] & bit(d)))), "false hidden single");
    put(g, p);
  }
  return g;
};

export const validateForcing = (grid, step) => {
  validateGrid(grid);
  const proof = step.forcing ?? step.forcingNet;
  check(proof && ["forcing-chain", "forcing-net"].includes(step.technique), "not a forcing step");
  check(step.placements.length === 0 && step.eliminations.length === 1 && validMark(step.eliminations[0]), "not a single elimination");
  check(validMark(proof.placements[0]) && markKey(proof.placements[0]) === markKey(step.eliminations[0]), "wrong conclusion");
  const g = replayTrace(grid, proof);
  if (!("split" in proof)) { contradiction(g, proof.contradiction); return true; }
  check(step.technique === "forcing-net" && !("contradiction" in proof), "unexpected split");
  const { unit, branches } = proof.split;
  check(Array.isArray(branches) && branches.length === 2 && branches.every(b => validMark(b.placements[0]) && !("split" in b)), "bad branches");
  const choices = branches.map(b => b.placements[0]), [c, d] = choices[0];
  const possible = unit === null
    ? digits(g.cands[c]).map(x => [c, x])
    : (check(Number.isInteger(unit) && units[unit] && units[unit].every(x => g.values[x] !== d), "bad split unit"), units[unit].filter(x => g.cands[x] & bit(d)).map(x => [x, d]));
  check(possible.length === 2 && sameSet(new Set(possible.map(markKey)), new Set(choices.map(markKey))), "non-exhaustive split");
  for (const branch of branches) contradiction(replayTrace(g, branch), branch.contradiction);
  return true;
};

const frameMarks = frame => {
  const v = frame.visual;
  return new Set([...v.cands.map(m => markKey([m.cell, m.digit])), ...v.links.flatMap(l => [markKey(l.from), markKey(l.to)])]);
};

export const measureForcing = (step, full, brief) => {
  const proof = step.forcing ?? step.forcingNet;
  check(proof && full.length && brief.length, "missing proof or frames");
  const split = "split" in proof, traces = split ? [proof, ...proof.split.branches] : [proof];
  const placements = traces.flatMap(t => t.placements), singles = traces.flatMap(t => t.units.slice(1));
  const marked = full.map(frameMarks);
  const prerequisites = ["contradiction", "candidate-conflict"];
  if (singles.includes(null)) prerequisites.push("naked-single");
  if (singles.some(u => u !== null)) prerequisites.push("hidden-single");
  if (split) prerequisites.push("exhaustive-binary-split");
  return {
    effects: effectKeys(step), assumptionCount: traces.length, branchCount: split ? 1 : 0,
    branchAlternatives: split ? proof.split.branches.length : 0, maxBranchDepth: split ? 2 : 1,
    stateTransitions: placements.length, traceSingles: singles.length, traceContradictions: split ? proof.split.branches.length : 1,
    traceLongest: proof.placements.length + (split ? Math.max(...proof.split.branches.map(b => b.placements.length)) : 0),
    distinctTraceCandidates: new Set(placements.map(markKey)).size,
    distinctDisplayedCandidates: new Set(marked.flatMap(s => [...s])).size,
    distinctDisplayedUnits: new Set(full.flatMap(f => f.visual.units.map(u => u.unit))).size,
    maxFrameCandidates: Math.max(...marked.map(s => s.size)),
    fullFrames: full.length, briefFrames: brief.length,
    fullTextLength: full.reduce((n, f) => n + f.text.length, 0),
    briefTextLength: brief.reduce((n, f) => n + f.text.length, 0),
    prerequisites, primitiveRules: null, ruleUses: null, dependencyDepth: null, maxLiveFacts: null,
  };
};
