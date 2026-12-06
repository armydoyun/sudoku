import assert from "node:assert/strict";
import { test } from "node:test";
import { findHint, findNextStep, hintGrid } from "../../js/core/hint.js";
import { applyHintStep, redo, restoreGame, serializeGame, undo } from "../../js/core/game.js";
import { UNITS, bit, createGrid, placeDigit, popcount } from "../../js/core/logic/grid.js";
import { simplifyForcingProof, validateForcingProof } from "../../js/core/logic/forcing-proof.js";
import { checkForcingEvidence, checkPreservation } from "../helpers/forcing-evidence.mjs";
import { fixtureGame, forcingFixtures } from "../helpers/forcing-hints.mjs";

const ON = { simplifyForcingHints: true };
const OFF = { simplifyForcingHints: false };
const deepFreeze = obj => {
  if (obj && typeof obj === "object") {
    Object.values(obj).forEach(deepFreeze);
    Object.freeze(obj);
  }
  return obj;
};

test("G recreates all 44 forcing proofs and checks every original and shortened explanation", () => {
  const totals = { simplified: 0, original: 0, shorter: 0, blockers: 0, carried: 0, large: 0 };
  for (const fixture of forcingFixtures) {
    const game = deepFreeze(fixtureGame(fixture));
    const original = findNextStep(game);
    const alternative = findNextStep(game, ON);
    assert.deepEqual(original.scene, { step: fixture.step, cands: fixture.cands }, fixture.id);
    const grid = deepFreeze(hintGrid(game));
    const step = deepFreeze(original.scene.step);
    const result = simplifyForcingProof(grid, step);
    assert.deepEqual(result.step, alternative.scene.step);
    assert.deepEqual(simplifyForcingProof(grid, step), result, fixture.id);
    assert.deepEqual(original.scene, { step: fixture.step, cands: fixture.cands });
    assert.deepEqual(alternative.scene.cands, fixture.cands);
    checkPreservation(step, result.step);
    assert.notEqual(game.solution[step.eliminations[0][0]], step.eliminations[0][1]);
    const before = checkForcingEvidence(original.scene, game.board);
    const after = checkForcingEvidence(alternative.scene, game.board);
    assert.equal(before.full, fixture.fullFrames);
    totals.original += before.full;
    totals.shorter += after.full;
    totals.blockers += before.blockers + after.blockers;
    totals.carried += before.carried + after.carried;
    if (result.status === "simplified") {
      assert.ok(after.full < before.full);
      totals.simplified++;
    } else {
      assert.equal(result.status, "unchanged");
      assert.equal(result.step, step);
    }
    if (after.full <= before.full * 0.75) totals.large++;
  }
  assert.deepEqual(totals, { simplified: 41, original: 1546, shorter: 1224, blockers: 5427, carried: 0, large: 13 });
});

test("invalid shapes and contradictions are classified separately from unsupported length or technique", () => {
  const chain = forcingFixtures.find(f => f.step.forcing && f.step.forcing.placements.length < 17);
  const chainGrid = hintGrid(fixtureGame(chain));
  const split = forcingFixtures.find(f => f.step.forcingNet?.split);
  const splitGrid = hintGrid(fixtureGame(split));
  const invalid = (fixture, grid, tamper) => {
    const step = structuredClone(fixture.step);
    const input = structuredClone(grid);
    tamper(step, input);
    const result = simplifyForcingProof(input, step);
    assert.equal(result.status, "invalid-original", tamper.toString());
    assert.equal(result.step, step);
  };
  for (const tamper of [
    s => (s.forcingNet = s.forcing),
    s => (s.forcingNet = undefined),
    s => {
      s.forcingNet = s.forcing;
      delete s.forcing;
    },
    s => (s.forcing = 123),
    s => (s.forcing.contradiction = { cell: 0, unit: 0, digit: 5 }),
    s => (s.forcing.contradiction = { cell: 81 }),
    s => (s.forcing.contradiction = { cell: chainGrid.values.findIndex(Boolean) }),
    s => (s.forcing.version = 2),
    s => (s.eliminations = [...s.eliminations, ...s.eliminations]),
    s => (s.eliminations[0] = [0, 1]),
    s => (s.placements = [[0, 1]]),
    s => delete s.forcing.units[0],
    s => (s.forcing.units[0] = 0),
    s => s.forcing.units.pop(),
    s => delete s.forcing.placements[1][0],
    s => (s.forcing.placements[1] = s.forcing.placements[0]),
    s => (s.forcing.units[1] = 27),
    s => (s.forcing.units[1] = 1 + Math.floor(s.forcing.placements[1][0] / 9)),
    (_s, g) => (g.values[0] = Infinity),
    (_s, g) => (g.values[0] = "0"),
    (_s, g) => delete g.values[2],
    (_s, g) => delete g.cands[8],
    (_s, g) => (g.cands[9] = NaN),
    (_s, g) => (g.cands[9] = -1),
    (_s, g) => (g.cands[9] = 512),
    (_s, g) => (g.cands = Uint16Array.from(g.cands)),
    (_s, g) => g.cands.pop(),
    (_s, g) => (g.cands[g.values.findIndex(Boolean)] = 1),
    (_s, g) => (g.cands[g.values.indexOf(0)] = 0),
    (_s, g) => (g.cands[g.values.indexOf(0)] = 511),
    (_s, g) => {
      g.values[0] = 1;
      g.values[1] = 1;
      g.cands[0] = 0;
      g.cands[1] = 0;
    },
  ])
    invalid(chain, chainGrid, tamper);
  for (const tamper of [
    s => s.forcingNet.split.branches.pop(),
    s => (s.forcingNet.split.branches[1] = s.forcingNet.split.branches[0]),
    s => delete s.forcingNet.split.branches[1],
    s => (s.forcingNet.split.branches[1].split = s.forcingNet.split),
    s => (s.forcingNet.contradiction = { cell: 0 }),
    s => (s.forcingNet.split.unit = -1),
    s => (s.forcingNet.split.branches[1].placements[1] = s.forcingNet.split.branches[0].placements[0]),
  ])
    invalid(split, splitGrid, tamper);

  const extended = structuredClone(chain.step);
  const { placements, units } = extended.forcing;
  const grid = structuredClone(chainGrid);
  for (const p of placements) placeDigit(grid, ...p);
  const active = grid.cands.findIndex(Boolean);
  assert.ok(active >= 0);
  const digit = 1 + Array.from({ length: 9 }, (_, i) => i + 1).findIndex(d => grid.cands[active] & bit(d));
  placements.push([active, digit]);
  units.push(null);
  assert.equal(
    simplifyForcingProof(chainGrid, extended).status,
    "invalid-original",
    "cannot keep placing after a contradiction"
  );
  while (placements.length < 17) {
    placements.push([active, digit]);
    units.push(null);
  }
  assert.equal(simplifyForcingProof(chainGrid, extended).status, "invalid-original", "17 is still supported");
  placements.push([active, digit]);
  units.push(null);
  assert.deepEqual(simplifyForcingProof(chainGrid, extended), { status: "unsupported", step: extended });
  const other = { technique: "hidden-single" };
  assert.deepEqual(simplifyForcingProof(null, other), { status: "unsupported", step: other });
});

test("replay validates the recorded contradiction even when another contradiction appears first", () => {
  const grid = { values: Array(81).fill(0), cands: Array(81).fill(511) };
  grid.cands[0] = bit(1) | bit(2);
  grid.cands[1] = bit(1);
  grid.cands[2] = bit(1);
  const step = {
    technique: "forcing-chain",
    placements: [],
    eliminations: [[0, 1]],
    forcing: { placements: [[0, 1]], units: [null], contradiction: { cell: 2 } },
  };
  assert.equal(validateForcingProof(grid, step), "valid");
  assert.deepEqual(simplifyForcingProof(grid, step), { status: "unchanged", step });
  for (let i = 0; i < 9; i++) grid.cands[i] &= ~bit(9);
  assert.ok(grid.cands.every(Boolean), "the initial contradiction is a missing digit in a unit");
  assert.equal(validateForcingProof(grid, step), "invalid-original");
});

test("a logically valid branch reversal violates proof preservation; removing a split premise cannot narrow the cases", () => {
  let failures = 0;
  for (const f of forcingFixtures.filter(f => f.step.forcingNet?.split)) {
    const grid = hintGrid(fixtureGame(f));
    const flipped = structuredClone(f.step);
    flipped.forcingNet.split.branches.reverse();
    assert.equal(validateForcingProof(grid, flipped), "valid");
    assert.throws(() => checkPreservation(f.step, flipped), assert.AssertionError);
    for (let i = 1; i < f.step.forcingNet.placements.length; i++) {
      const step = structuredClone(f.step);
      const proof = step.forcingNet;
      proof.units.splice(i, 1);
      proof.placements.splice(i, 1);
      const state = structuredClone(grid);
      let singlesValid = true;
      for (const [j, [cell, digit]] of proof.placements.entries()) {
        const mask = bit(digit);
        const unit = proof.units[j];
        if (
          state.values[cell] ||
          !(state.cands[cell] & mask) ||
          (j > 0 && unit === null && state.cands[cell] !== mask) ||
          (j > 0 && unit !== null && UNITS[unit].some(c => c !== cell && state.cands[c] & mask))
        ) {
          singlesValid = false;
          break;
        }
        placeDigit(state, cell, digit);
      }
      if (!singlesValid) continue;
      const [cell, digit] = proof.split.branches[0].placements[0];
      const choices =
        proof.split.unit === null
          ? popcount(state.cands[cell])
          : UNITS[proof.split.unit].filter(c => state.cands[c] & bit(digit)).length;
      if (choices > 2) {
        assert.equal(validateForcingProof(grid, step), "invalid-original");
        failures++;
      }
    }
  }
  assert.ok(failures > 0, "real prefixes must exercise a non-exhaustive split");
});

test("partial and absent notes are re-searched, and equal effects have identical apply, Undo, Redo and save behavior", () => {
  let same = 0,
    changed = 0,
    pairs = 0;
  const changedStates = new Set();
  for (const fixture of forcingFixtures) {
    const originalGame = fixtureGame(fixture);
    const base = createGrid(originalGame.board);
    const layouts = [
      fixture.cands,
      fixture.cands.map((mask, c) => (mask === base.cands[c] ? 0 : mask)),
      fixture.cands.map((mask, c) => (c === fixture.step.eliminations[0][0] ? 0 : mask)),
      Array(81).fill(0),
    ];
    for (const notes of layouts) {
      const game = fixtureGame(fixture, notes);
      const fresh = hintGrid(game);
      const unchanged = fresh.cands.every((mask, c) => mask === fixture.cands[c]);
      if (unchanged) same++;
      else changed++;
      const key = game.board.join("") + "|" + notes.join(",");
      if (changedStates.has(key) && !unchanged) continue;
      changedStates.add(key);
      const original = unchanged
        ? { kind: "next", scene: { step: fixture.step, cands: fixture.cands } }
        : findNextStep(game, OFF);
      const alternative = unchanged
        ? { kind: "next", scene: { step: simplifyForcingProof(fresh, fixture.step).step, cands: fresh.cands } }
        : findNextStep(game, ON);
      assert.equal(original.kind, "next");
      assert.equal(alternative.kind, "next");
      assert.equal(alternative.scene.step.technique, original.scene.step.technique);
      assert.deepEqual(alternative.scene.cands, fresh.cands);
      assert.deepEqual(alternative.scene.step.placements, original.scene.step.placements);
      assert.deepEqual(alternative.scene.step.eliminations, original.scene.step.eliminations);
      if (unchanged) pairs += 2;
      for (const autoClear of [false, true]) {
        const a = structuredClone(game),
          b = structuredClone(game);
        applyHintStep(a, original.scene.step, original.scene.cands, { autoClear });
        applyHintStep(b, alternative.scene.step, alternative.scene.cands, { autoClear });
        assert.deepEqual(a, b);
        assert.equal(a.history.length, 1);
        assert.equal(a.hints, 0, "only the UI counts requests");
        const raw = serializeGame(a);
        assert.deepEqual(serializeGame(restoreGame(raw, ["expert"])), raw);
        assert.notEqual(undo(a), null);
        assert.notEqual(undo(b), null);
        assert.deepEqual(a, b);
        assert.deepEqual(a.board, game.board);
        assert.deepEqual(a.notes, game.notes);
        assert.notEqual(redo(a), null);
        assert.notEqual(redo(b), null);
        assert.deepEqual(a, b);
        assert.deepEqual(a.board.join(""), raw.board);
        assert.deepEqual(a.notes, raw.notes);
      }
    }
  }
  assert.deepEqual({ same, changed, pairs }, { same: 123, changed: 53, pairs: 246 });
});

test("only boolean true enables G proof replay; H and existing problem reporting are independent", () => {
  const game = fixtureGame(forcingFixtures[0]);
  assert.deepEqual(findNextStep(game, OFF), findNextStep(game));
  assert.deepEqual(findNextStep(game, { simplifyForcingHints: "true" }), findNextStep(game));
  const oneEmpty = { ...game, board: game.solution.slice(), notes: Array(81).fill(0) };
  oneEmpty.board[game.board.indexOf(0)] = 0;
  assert.deepEqual(findHint(oneEmpty, ON), findHint(oneEmpty));
  assert.deepEqual(findNextStep(oneEmpty, ON), findNextStep(oneEmpty));
  const c = game.board.indexOf(0);
  const wrong = game.solution[c] === 1 ? 2 : 1;
  game.board[c] = wrong;
  assert.deepEqual(findNextStep(game, ON), { kind: "mistake", cells: [c] });
  game.board[c] = 0;
  game.notes[c] = bit(wrong);
  assert.deepEqual(findNextStep(game, ON), { kind: "notes", cells: [c] });
  game.board = game.solution.slice();
  assert.equal(findNextStep(game, ON), null);
});
