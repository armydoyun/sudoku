from pathlib import Path

WORK = Path(__file__).resolve().parent.parent / "work"
REPO = Path(__file__).resolve().parents[3]
p = WORK / "app/js/core/logic/forcing-proof.js"
s = p.read_text()
def rep(old, new):
    global s
    assert s.count(old) == 1, old
    s = s.replace(old,new)
rep('bit, cloneGrid, placeDigit', 'bit, cloneGrid as copyGrid, placeDigit as putDigit')
header = '''
let profile;
let phase;
let epoch;
let reason;
const fail = id => { if (profile) reason = id; return null; };
const enter = next => {
  if (!profile) return;
  const now = performance.now();
  if (phase) profile[phase].elapsed = now - epoch;
  phase = next;
  epoch = now;
};
const counts = () => profile?.[phase];
const watch = (name, fn) => (...args) => {
  if (!profile) return fn(...args);
  const target = counts();
  const start = performance.now();
  const value = fn(...args);
  target[name] = (target[name] ?? 0) + performance.now() - start;
  target[name + "Calls"] = (target[name + "Calls"] ?? 0) + 1;
  return value;
};
const cloneGrid = watch("gridCopy", copyGrid);
const placeDigit = watch("place", putDigit);
'''
rep('const MAX_ATTEMPTS = 256;',header+'\nconst MAX_ATTEMPTS = 256;')
rep('const validGrid = grid => {','const validGrid = watch("gridValidation", grid => {')
rep('  return !hasContradiction(grid);\n};','  return !hasContradiction(grid);\n});\nconst replayContradiction = watch("preContradiction", hasContradiction);')
rep('const replayTrace = (start, { placements, units }) => {','const replayTrace = watch("trace", (start, { placements, units }) => {')
rep('    if (values[cell] || !(cands[cell] & mask) || hasContradiction(grid)) return null;',
    '''    if (profile) counts().visits = (counts().visits ?? 0) + 1;
    if (values[cell] || !(cands[cell] & mask)) return fail("inactive");
    if (replayContradiction(grid)) return fail("prior-contradiction");''')
rep('if (cands[cell] !== mask) return null;', 'if (cands[cell] !== mask) return fail("naked-single");')
rep('if (!cells.includes(cell)) return null;', 'if (!cells.includes(cell)) return fail("hidden-unit");')
rep('if (values[other] === digit || (other !== cell && cands[other] & mask)) return null;',
    'if (values[other] === digit || (other !== cell && cands[other] & mask)) return fail("hidden-single");')
rep('  return grid;\n};','  return grid;\n});')
rep('const matchesContradiction = (grid, contradiction) =>','const matchesContradiction = watch("terminal", (grid, contradiction) =>')
rep('    : !(presentIn(grid, UNITS[contradiction.unit]) & bit(contradiction.digit));',
    '    : !(presentIn(grid, UNITS[contradiction.unit]) & bit(contradiction.digit)));')
rep('const exhaustiveSplit = ({ values, cands }, { unit, branches }) => {','const exhaustiveSplit = watch("exhaustive", ({ values, cands }, { unit, branches }) => {')
rep('  return cells.every(c => values[c] !== digit && Boolean(cands[c] & mask) === (c === cell || c === other));\n};',
    '  return cells.every(c => values[c] !== digit && Boolean(cands[c] & mask) === (c === cell || c === other));\n});')
rep('const replay = (start, proof) => {', 'const replay = watch("replay", (start, proof) => {')
rep('  if (!("split" in proof)) return matchesContradiction(grid, proof.contradiction);',
    '  if (!("split" in proof)) return matchesContradiction(grid, proof.contradiction) || fail("terminal-" + ("cell" in proof.contradiction ? "cell" : "unit"));')
rep('  if (hasContradiction(grid) || !exhaustiveSplit(grid, proof.split)) return false;',
    '  if (replayContradiction(grid)) return fail("prefix-contradiction");\n  if (!exhaustiveSplit(grid, proof.split)) return fail("split-choices");')
rep('    return final !== null && matchesContradiction(final, branch.contradiction);\n  });\n};',
    '    return final !== null && (matchesContradiction(final, branch.contradiction) || fail("terminal-" + ("cell" in branch.contradiction ? "cell" : "unit")));\n  });\n});')
rep('const withoutSingle = (proof, traceIndex, index) => {','const withoutSingle = watch("proofCopy", (proof, traceIndex, index) => {')
rep('  return { ...proof, split: { ...proof.split, branches } };\n};',
    '  return { ...proof, split: { ...proof.split, branches } };\n});')
rep('export const validateForcingProof = (grid, original) => {','const originalShape = original => {')
rep('  return validGrid(grid) && replay(grid, proof) ? "valid" : "invalid-original";\n};',
    '''  return "valid";
};
const shape = watch("shape", originalShape);
export const validateForcingProof = (grid, original) => {
  const status = shape(original);
  if (status !== "valid") return status;
  return validGrid(grid) && replay(grid, original.forcing ?? original.forcingNet) ? "valid" : "invalid-original";
};''')
rep('  const status = validateForcingProof(grid, original);','  enter("original");\n  const status = validateForcingProof(grid, original);')
rep('  let current = proof;','  enter("deletion");\n  let current = proof;')
rep('  do {\n    changed = false;', '''  do {
    if (profile) { profile.sweeps++; profile.lastSweep = {}; }
    changed = false;''')
rep('        attempts++;\n        if (replay(grid, candidate)) {','''        attempts++;
        if (profile) { profile.attempts++; reason = "none"; }
        if (replay(grid, candidate)) {''')
rep('          changed = true;\n        }','''          changed = true;
        } else if (profile) {
          profile.reasons[reason] = (profile.reasons[reason] ?? 0) + 1;
          profile.lastSweep[reason] = (profile.lastSweep[reason] ?? 0) + 1;
        }''')
rep('  if (!preservesProof(proof, current) || !replay(grid, current))','  enter("final");\n  if (!preservesProof(proof, current) || !replay(grid, current))')
rep('  if (chain && "split" in current)', '  enter("rebuild");\n  if (chain && "split" in current)')
s += '''
export const profileSimplify = (grid, step) => {
  profile = { original: {}, deletion: {}, final: {}, rebuild: {}, attempts: 0, sweeps: 0, reasons: {}, lastSweep: {} };
  phase = null;
  try {
    const result = simplifyForcingProof(grid, step);
    enter(null);
    return { result, profile };
  } finally {
    profile = undefined;
    phase = null;
  }
};
'''
s += """
export const inspectRetained = (grid, step) => {
  if (validateForcingProof(grid, step) !== "valid") throw new Error("invalid retained proof");
  const proof = step.forcing ?? step.forcingNet;
  const rows = [];
  profile = { diagnostic: {} };
  phase = "diagnostic";
  try {
    for (const [trace, item] of traces(proof).entries()) {
      for (const [index, mark] of item.placements.entries()) {
        reason = "none";
        const failure = index === 0 ? "fixed-assumption" :
          replay(grid, withoutSingle(proof, trace, index)) ? "removable" : reason;
        rows.push({ trace, index, mark, unit: item.units[index], reason: failure });
      }
    }
    return rows;
  } finally {
    profile = undefined;
    phase = null;
  }
};
"""
p.write_text(s)
