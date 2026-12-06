import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { explainStepForDetail } from "../../../js/core/hint-explanation.js";
import { checkForcingEvidence, checkPreservation } from "../../../tests/helpers/forcing-evidence.mjs";

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const writeRows = (name, rows) => writeFileSync(new URL("../data/" + name, import.meta.url),
  rows.map(row => JSON.stringify(row)).join("\n") + "\n");
const snapshots = read("../work/samples.json");
const collection = read("../data/collection.json");
const minima = new Map(read("../work/minimum-proofs.json").map(row => [row.id, row]));
const experiments = new Map(read("../measurements/alternatives.json").map(row => [row.id, row]));
const corpus = read("../../../tests/fixtures/forcing-holdout.json");
const byId = new Map(corpus.entries.map(row => [row.source + ":" + row.line, row]));
const development = new Map();
const frames = new Map();
const literalProof = step => step.forcing ?? step.forcingNet;
const getProofSize = proof => {
  const branches = proof.split?.branches ?? [];
  return { placements: proof.placements.length + branches.reduce((n, branch) => n + branch.placements.length, 0),
    branches: branches.length, assumptions: 1 + branches.length };
};
const frameIds = (grid, step) => explainStepForDetail({step, cands:grid.cands}, grid.values, "full").map(frame => {
  const id = createHash("sha256").update(JSON.stringify(frame)).digest("hex");
  if (!frames.has(id)) frames.set(id, frame);
  return id;
});
const rows = snapshots.map(f => {
  const { id, cohort, puzzle, grid, game, step, optimized, expected, before, after } = f;
  const reach = minima.get(id);
  const experiment = experiments.get(id);
  assert.equal(reach.capped,false);
  assert.equal(experiment.cohort,cohort);
  let puzzleRef;
  let family = null;
  if (cohort === "baseline") {
    const name = id.slice(0,id.lastIndexOf(":"));
    puzzleRef = { set:"development", name };
    const previous = development.get(name);
    if (previous) assert.equal(previous.puzzle,puzzle);
    else development.set(name,{name,puzzle,source:"PO-A fixture corpus at 965ab942; original collection labels retained"});
  } else {
    const entry = byId.get(id);
    assert.equal(entry.puzzle,puzzle);
    assert.equal(entry.family,f.family);
    puzzleRef = { set:"analysis-corpus", source:entry.source, line:entry.line };
    family = entry.family;
  }
  assert.deepEqual(game.notes,grid.cands);
  assert.deepEqual(game.board,grid.values);
  checkPreservation(step,optimized);
  const beforeEvidence=checkForcingEvidence({step,cands:grid.cands},grid.values);
  const afterEvidence=checkForcingEvidence({step:optimized,cands:grid.cands},grid.values);
  const first = frameIds(grid,step), last = frameIds(grid,optimized);
  assert.equal(first.length,before);
  assert.equal(last.length,after);
  assert.equal(experiment.terminalReasons["none"],undefined);
  return {
    id, cohort, puzzleRef, family, collectionStepIndex:collection[cohort].steps[id], board:grid.values.join(""), candidateMasks:grid.cands,
    notes: { kind:"same-as-candidate-masks" },
    originalStep:step, simplifiedStep:isDeepStrictEqual(step,optimized)?null:optimized,
    minimumProof:isDeepStrictEqual(literalProof(optimized),reach.proof)?null:reach.proof,
    detailedFrames:{original:first,simplified:isDeepStrictEqual(first,last)?null:last},
    metrics:{ original:{...getProofSize(literalProof(step)),frames:before, blockers:beforeEvidence.blockers,carried:beforeEvidence.carried},
      simplified:{...getProofSize(literalProof(optimized)),frames:after,blockers:afterEvidence.blockers,carried:afterEvidence.carried},
      minimum:{...getProofSize(reach.proof),frames:experiment.exact}, reducedFrames:before-after,reductionFraction:(before-after)/before },
    operation:{status:expected,attempts:experiment.attempts,sweeps:experiment.sweeps,attemptLimit:256,
      visits:reach.visits,gridCopies:reach.gridCopies,rejectionCounts:experiment.reasonCounts},
    retained:reach.retained,
  };
});
assert.equal(rows.length,165);
assert.equal(new Set(rows.map(r=>r.id)).size,165);
writeRows("samples.jsonl",rows);
writeRows("development-puzzles.jsonl",[...development.values()]);
writeRows("detailed-frames.jsonl",[...frames].map(([id,frame])=>({id,frame})));
console.log({samples:rows.length,developmentPuzzles:development.size,distinctDetailedFrames:frames.size});
