// Replay the recorded singles and retain only deletions that prove the same effect.
import { PEERS } from "../sudoku.js";
import { ALL, UNITS, bit, cloneGrid, placeDigit } from "./grid.js";
import { MAX_SINGLES, NET_SINGLES, chainStep, netStep } from "./forcing.js";

/** @typedef {import("./grid.js").Grid} Grid */
/** @typedef {import("./step.js").Step} Step */
/** @typedef {import("./forcing.js").Mark} Mark */
/** @typedef {import("./forcing.js").NetProof} NetProof */
/** @typedef {import("./forcing.js").ForcingProof} ForcingProof */
/** @typedef {import("./forcing.js").Contradiction} Contradiction */

const MAX_ATTEMPTS = 256;
// Each replay visits at most 3 × 37 placements, even with a split.
// Reserving one original and one final replay gives 111 × (256 + 2) < 30,000.

/** @param {unknown} value @param {number} min @param {number} max */
const integer = (value, min, max) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** @param {unknown} value @param {string[]} keys */
const hasShape = (value, keys) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Reflect.ownKeys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));

/** @param {unknown} value @param {number} length @param {(item: unknown) => boolean} valid */
const dense = (value, length, valid) => {
  if (!Array.isArray(value) || value.length !== length) return false;
  for (let i = 0; i < length; i++) if (!Object.hasOwn(value, i) || !valid(value[i])) return false;
  return true;
};

/** @param {unknown} value */
const validMark = value =>
  Array.isArray(value) &&
  value.length === 2 &&
  Object.hasOwn(value, 0) &&
  Object.hasOwn(value, 1) &&
  integer(value[0], 0, 80) &&
  integer(value[1], 1, 9);

/** @param {unknown} value */
const validUnit = value => value === null || integer(value, 0, 26);

/** @param {unknown} value */
const validContradiction = value => {
  const contradiction = /** @type {Contradiction} */ (value);
  return (
    (hasShape(value, ["cell"]) && integer(/** @type {{cell: number}} */ (contradiction).cell, 0, 80)) ||
    (hasShape(value, ["unit", "digit"]) &&
      integer(/** @type {{unit: number}} */ (contradiction).unit, 0, 26) &&
      integer(/** @type {{digit: number}} */ (contradiction).digit, 1, 9))
  );
};

/** @param {NetProof} proof @param {boolean} allowSplit */
const validProofShape = (proof, allowSplit) => {
  if (!proof || typeof proof !== "object") return false;
  const split = "split" in proof;
  if (!hasShape(proof, ["placements", "units", split ? "split" : "contradiction"])) return false;
  const { placements, units } = proof;
  if (
    !Array.isArray(placements) ||
    !placements.length ||
    !dense(placements, placements.length, validMark) ||
    !dense(units, placements.length, validUnit) ||
    units[0] !== null
  )
    return false;
  if (!split) return validContradiction(proof.contradiction);
  return (
    allowSplit &&
    hasShape(proof.split, ["unit", "branches"]) &&
    validUnit(proof.split.unit) &&
    dense(proof.split.branches, 2, branch => validProofShape(/** @type {ForcingProof} */ (branch), false))
  );
};

/** @param {Step} step */
export const isForcingStep = step => step.technique === "forcing-chain" || step.technique === "forcing-net";

/** @param {Mark} a @param {Mark} b */
const sameMark = (a, b) => a[0] === b[0] && a[1] === b[1];

/** @param {NetProof} proof */
const traces = proof => ("split" in proof ? [proof, ...proof.split.branches] : [proof]);

/** @param {Grid} grid @param {number[]} cells */
const presentIn = ({ values, cands }, cells) => {
  let present = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    present |= values[cell] ? bit(values[cell]) : cands[cell];
  }
  return present;
};

/** @param {Grid} grid */
const hasContradiction = grid => {
  const { values, cands } = grid;
  for (let c = 0; c < 81; c++) if (!values[c] && !cands[c]) return true;
  for (const cells of UNITS) if (presentIn(grid, cells) !== ALL) return true;
  return false;
};

/** @param {Grid} grid */
const validGrid = grid => {
  if (!grid || !dense(grid.values, 81, v => integer(v, 0, 9)) || !dense(grid.cands, 81, m => integer(m, 0, ALL)))
    return false;
  const { values, cands } = grid;
  for (let c = 0; c < 81; c++) {
    const value = values[c];
    if (value && cands[c]) return false;
    const mask = value ? bit(value) : cands[c];
    for (const p of PEERS[c]) if (values[p] && mask & bit(values[p])) return false;
  }
  return !hasContradiction(grid);
};

/** @param {Grid} start @param {NetProof} trace */
const replayTrace = (start, { placements, units }) => {
  const grid = cloneGrid(start);
  const { values, cands } = grid;
  for (let i = 0; i < placements.length; i++) {
    const [cell, digit] = placements[i];
    const mask = bit(digit);
    if (values[cell] || !(cands[cell] & mask) || hasContradiction(grid)) return null;
    // Grid validation and placeDigit keep active candidates free of peer conflicts.
    if (i) {
      const unit = units[i];
      if (unit === null) {
        if (cands[cell] !== mask) return null;
      } else {
        const cells = UNITS[unit];
        if (!cells.includes(cell)) return null;
        for (const other of cells) {
          if (values[other] === digit || (other !== cell && cands[other] & mask)) return null;
        }
      }
    }
    placeDigit(grid, cell, digit);
  }
  return grid;
};

/** @param {Grid} grid @param {Contradiction} contradiction */
const matchesContradiction = (grid, contradiction) =>
  "cell" in contradiction
    ? grid.values[contradiction.cell] === 0 && grid.cands[contradiction.cell] === 0
    : !(presentIn(grid, UNITS[contradiction.unit]) & bit(contradiction.digit));

/** @param {Grid} grid @param {Extract<NetProof, {split: unknown}>["split"]} split */
const exhaustiveSplit = ({ values, cands }, { unit, branches }) => {
  const [[cell, digit], [other, alternative]] = branches.map(branch => branch.placements[0]);
  if (unit === null) {
    return cell === other && digit !== alternative && !values[cell] && cands[cell] === (bit(digit) | bit(alternative));
  }
  const cells = UNITS[unit];
  const mask = bit(digit);
  if (digit !== alternative || cell === other || !cells.includes(cell) || !cells.includes(other)) return false;
  return cells.every(c => values[c] !== digit && Boolean(cands[c] & mask) === (c === cell || c === other));
};

/** @param {Grid} start @param {NetProof} proof */
const replay = (start, proof) => {
  const grid = replayTrace(start, proof);
  if (!grid) return false;
  if (!("split" in proof)) return matchesContradiction(grid, proof.contradiction);
  if (hasContradiction(grid) || !exhaustiveSplit(grid, proof.split)) return false;
  return proof.split.branches.every(branch => {
    const final = replayTrace(grid, branch);
    return final !== null && matchesContradiction(final, branch.contradiction);
  });
};

/** @param {NetProof} before @param {NetProof} after */
const preservesProof = (before, after) => {
  if ("split" in before !== "split" in after) return false;
  if ("split" in before && "split" in after && before.split.unit !== after.split.unit) return false;
  const retained = traces(after);
  return traces(before).every((original, j) => {
    const trace = retained[j];
    if (!sameMark(original.placements[0], trace.placements[0])) return false;
    if ("contradiction" in original && "contradiction" in trace) {
      const a = original.contradiction;
      const b = trace.contradiction;
      if (
        "cell" in a ? !("cell" in b) || a.cell !== b.cell : !("unit" in b) || a.unit !== b.unit || a.digit !== b.digit
      )
        return false;
    }
    let index = 0;
    for (let i = 0; i < original.placements.length && index < trace.placements.length; i++) {
      if (sameMark(original.placements[i], trace.placements[index]) && original.units[i] === trace.units[index])
        index++;
    }
    return index === trace.placements.length;
  });
};

/** @param {NetProof} proof @param {number} traceIndex @param {number} index */
const withoutSingle = (proof, traceIndex, index) => {
  const trace = traces(proof)[traceIndex];
  const placements = trace.placements.slice();
  const units = trace.units.slice();
  placements.splice(index, 1);
  units.splice(index, 1);
  if (traceIndex === 0) return { ...proof, placements, units };
  if (!("split" in proof)) throw new Error("Missing forcing split");
  const branches = proof.split.branches.slice();
  branches[traceIndex - 1] = { ...branches[traceIndex - 1], placements, units };
  return { ...proof, split: { ...proof.split, branches } };
};

/** @param {Grid} grid @param {Step} original */
export const validateForcingProof = (grid, original) => {
  if (!isForcingStep(original)) return "unsupported";
  const chain = original.technique === "forcing-chain";
  const field = chain ? "forcing" : "forcingNet";
  const proof = original[field];
  const opposite = chain ? "forcingNet" : "forcing";
  if (
    opposite in original ||
    !Object.hasOwn(original, field) ||
    !validProofShape(proof, !chain) ||
    !dense(original.placements, 0, validMark) ||
    !dense(original.eliminations, 1, validMark) ||
    !sameMark(proof.placements[0], original.eliminations[0])
  )
    return "invalid-original";
  const max = (chain ? MAX_SINGLES : NET_SINGLES) + 1;
  if (traces(proof).some(trace => trace.placements.length > max)) return "unsupported";
  return validGrid(grid) && replay(grid, proof) ? "valid" : "invalid-original";
};

/** @param {Grid} grid @param {Step} original */
export const simplifyForcingProof = (grid, original) => {
  const status = validateForcingProof(grid, original);
  if (status !== "valid") return { status, step: original };
  const chain = original.technique === "forcing-chain";
  const proof = chain ? original.forcing : original.forcingNet;
  let current = proof;
  let attempts = 0;
  let changed;
  do {
    changed = false;
    const count = traces(current).length;
    for (let j = count - 1; j >= 0; j--) {
      for (let i = traces(current)[j].placements.length - 1; i >= 1; i--) {
        const candidate = withoutSingle(current, j, i);
        attempts++;
        if (replay(grid, candidate)) {
          current = candidate;
          changed = true;
        }
        if (attempts === MAX_ATTEMPTS) return { status: "budget", step: original };
      }
    }
  } while (changed);

  if (!preservesProof(proof, current) || !replay(grid, current))
    return { status: "rejected-alternative", step: original };
  if (current === proof) return { status: "unchanged", step: original };

  if (chain && "split" in current) throw new Error("Unexpected forcing chain split");
  const rebuilt = chain
    ? chainStep(/** @type {ForcingProof} */ (current), original.detail)
    : netStep(current, original.detail);
  if (
    rebuilt.technique !== original.technique ||
    rebuilt.placements.length ||
    rebuilt.eliminations.length !== 1 ||
    !sameMark(rebuilt.eliminations[0], original.eliminations[0])
  )
    return { status: "rejected-alternative", step: original };
  return { status: "simplified", step: { ...original, ...rebuilt } };
};
