import assert from "node:assert/strict";
import { explainStepForDetail } from "../../js/core/hint-explanation.js";

const indices = Array.from({ length: 81 }, (_, i) => i);
const digits = Array.from({ length: 9 }, (_, i) => i + 1);
const row = c => Math.floor(c / 9);
const col = c => c % 9;
const box = c => 3 * Math.floor(row(c) / 3) + Math.floor(col(c) / 3);
const houses = [row, col, box].flatMap(coord => digits.map(d => indices.filter(c => coord(c) === d - 1)));
const at = c => `${row(c) + 1}행 ${col(c) + 1}열`;
const area = u => (u < 9 ? `${u + 1}행` : u < 18 ? `${u - 8}열` : `${u - 17}번 상자`);
const key = ([cell, digit]) => cell * 10 + digit;
const conflicts = ([a, x], [b, y]) =>
  (a === b && x !== y) || (a !== b && x === y && (row(a) === row(b) || col(a) === col(b) || box(a) === box(b)));
const marked = (frame, role) =>
  new Set(frame.visual.cands.filter(m => m.role === role).map(m => key([m.cell, m.digit])));
const distinct = list => new Set(list.map(key));
const effect = (frame, role) => [...marked(frame, role)].sort();
const proofOf = step => step.forcing ?? step.forcingNet;

export function checkPreservation(before, after) {
  assert.equal(after.technique, before.technique);
  assert.deepEqual(after.placements, before.placements);
  assert.deepEqual(after.eliminations, before.eliminations);
  const original = proofOf(before);
  const proof = proofOf(after);
  assert.equal(Boolean(proof.split), Boolean(original.split));
  if (proof.split) {
    assert.equal(proof.split.unit, original.split.unit);
    assert.equal(proof.split.branches.length, original.split.branches.length);
  }
  const traces = p => [p, ...(p.split?.branches ?? [])];
  for (const [j, trace] of traces(proof).entries()) {
    const source = traces(original)[j];
    assert.deepEqual(trace.contradiction, source.contradiction);
    assert.deepEqual(trace.placements[0], source.placements[0]);
    let pos = -1;
    for (const [i, placement] of trace.placements.entries()) {
      const index = source.placements.findIndex(
        (p, k) => k > pos && key(p) === key(placement) && source.units[k] === trace.units[i]
      );
      assert.ok(
        index > pos,
        "each retained single keeps its original position relative to the others and its original unit"
      );
      pos = index;
    }
  }
}

export function checkForcingEvidence(scene, board) {
  const { step, cands } = scene;
  const proof = proofOf(step);
  const full = explainStepForDetail(scene, board, "full");
  const brief = explainStepForDetail(scene, board, "brief");
  const initial = indices.flatMap(c => digits.filter(d => cands[c] & (1 << (d - 1))).map(d => [c, d]));
  const initAt = c => initial.filter(mark => mark[0] === c);
  const initIn = (u, digit) => initial.filter(mark => mark[1] === digit && houses[u].includes(mark[0]));
  const active = (marks, placed) => marks.filter(m => !placed.some(p => p[0] === m[0] || conflicts(p, m)));
  const hasCell = (now, c) => assert.ok(now.visual.cells.some(m => m.cell === c) && now.text.includes(at(c)));
  const hasUnit = (now, u) => assert.ok(now.visual.units.some(m => m.unit === u) && now.text.includes(area(u)));
  let index = 0;
  let blockers = 0;
  let carried = 0;
  let shared = new Set();

  const evidence = (now, required, placed, focus = []) => {
    const shownIn = marked(now, "assumed-in");
    const shownOut = marked(now, "assumed-out");
    const allowedIn = distinct([...placed, ...focus]);
    for (const m of shownIn) assert.ok(allowedIn.has(m), "displayed assumed-in comes from this branch or this single");
    for (const m of focus) assert.ok(shownIn.has(key(m)), "single is highlighted");
    const requiredOut = distinct(required);
    for (const m of shownOut)
      assert.ok(requiredOut.has(m) || shared.has(m), "displayed assumed-out follows this branch");
    for (const alt of required) {
      assert.ok(shownOut.has(key(alt)), "removed alternative is shown");
      assert.ok(
        placed.some(p => conflicts(p, alt) && shownIn.has(key(p)) && now.text.includes(at(p[0]))),
        "actual prior blocker is shown and named"
      );
      blockers++;
    }
  };

  const replay = (trace, earlier = [], assumptionShown = false) => {
    const [start] = trace.placements;
    let placed = [...earlier];
    assert.deepEqual(active([start], placed), [start]);
    if (!assumptionShown) {
      const now = full[index++];
      hasCell(now, start[0]);
      assert.deepEqual([...marked(now, "assumed-in")], [key(start)]);
    }
    placed.push(start);
    for (let i = 1; i < trace.placements.length; i++) {
      const p = trace.placements[i];
      const [cell, digit] = p;
      const unit = trace.units[i];
      const now = full[index++];
      const pool = unit === null ? initAt(cell) : initIn(unit, digit);
      assert.deepEqual(active(pool, placed), [p], "single is active and unique");
      hasCell(now, cell);
      if (unit !== null) hasUnit(now, unit);
      evidence(
        now,
        pool.filter(m => key(m) !== key(p)),
        placed,
        [p]
      );
      placed.push(p);
    }
    if (trace.contradiction) {
      const now = full[index++];
      const { cell, unit, digit } = trace.contradiction;
      const pool = cell === undefined ? initIn(unit, digit) : initAt(cell);
      assert.deepEqual(active(pool, placed), []);
      if (cell === undefined) {
        assert.ok(
          houses[unit].every(c => board[c] !== digit) &&
            placed.every(([c, d]) => d !== digit || !houses[unit].includes(c))
        );
        hasUnit(now, unit);
      } else {
        assert.equal(board[cell], 0);
        assert.ok(placed.every(([c]) => c !== cell));
        hasCell(now, cell);
      }
      evidence(now, pool, placed);
    }
    return placed;
  };

  const prefix = replay(proof);
  if (proof.split) {
    const { unit, branches } = proof.split;
    const choices = branches.map(b => b.placements[0]);
    const [[cell, digit]] = choices;
    const pool = unit === null ? initAt(cell) : initIn(unit, digit);
    assert.deepEqual(distinct(active(pool, prefix)), distinct(choices));
    const now = full[index++];
    if (unit === null) hasCell(now, cell);
    else hasUnit(now, unit);
    assert.deepEqual(marked(now, "on"), distinct(choices));
    const removed = pool.filter(m => !distinct(choices).has(key(m)));
    evidence(now, removed, prefix);
    shared = distinct(removed);
    for (const [i, branch] of branches.entries()) {
      const assume = full[index++];
      const p = choices[i];
      hasCell(assume, p[0]);
      assert.ok(marked(assume, "assumed-in").has(key(p)));
      for (const m of marked(assume, "assumed-in")) {
        assert.ok(distinct([...prefix, p]).has(m), "prior branch is withdrawn");
      }
      assert.deepEqual(marked(assume, "assumed-out"), new Set([...shared, key(choices[1 - i])]));
      replay(branch, prefix, true);
    }
    const conclusion = full[index++];
    assert.deepEqual(marked(conclusion, "assumed-out"), distinct(choices));
    for (const branch of branches) {
      const { cell, unit } = branch.contradiction;
      assert.ok(conclusion.text.includes(cell === undefined ? area(unit) : at(cell)));
    }
  }
  assert.equal(index + 1, full.length, "every detailed frame was inspected");
  assert.equal(brief.length, 2);
  for (const frames of [full, brief]) {
    assert.deepEqual(effect(frames.at(-1), "off"), step.eliminations.map(key).sort());
    assert.deepEqual(effect(frames.at(-1), "place"), step.placements.map(key).sort());
  }
  return { full: full.length, blockers, carried };
}
