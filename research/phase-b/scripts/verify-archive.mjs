import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { solve } from "../../../js/core/sudoku.js";
import { chainStep, netStep } from "../../../js/core/logic/forcing.js";
import { validateForcingProof } from "../../../js/core/logic/forcing-proof.js";
import { explainStepForDetail } from "../../../js/core/hint-explanation.js";
import { checkPreservation, checkForcingEvidence } from "../../../tests/helpers/forcing-evidence.mjs";

const url = name=>new URL(name,import.meta.url);
const from = name=>readFileSync(url(name),"utf8");
const jsonl = name=>from("../data/"+name).trim().split("\n").map(line=>JSON.parse(line));
const sha = value=>createHash("sha256").update(value).digest("hex");
const frames = new Map();
for(const {id,frame} of jsonl("detailed-frames.jsonl")) {
  assert.equal(id,sha(JSON.stringify(frame)));
  assert.ok(!frames.has(id));
  frames.set(id,frame);
}
const dev = new Map(jsonl("development-puzzles.jsonl").map(x=>[x.name,x]));
const corpusFile = from("../../../tests/fixtures/forcing-holdout.json");
assert.equal(sha(corpusFile),"cc384a3363db3fd0ddd8ed6430b2fd753ba40e40709b81e973c9a03dec735e2f");
const held = new Map(JSON.parse(corpusFile).entries.map(x=>[x.source+":"+x.line,x]));
const experiments = new Map(JSON.parse(from("../measurements/alternatives.json")).map(row=>[row.id,row]));
const seen = new Set(), usedFrames = new Set(), output = [], solutionCache = new Map();
const totals = {baseline:{cases:0,improved:0,original:0,short:0,min:0,large:0,minLarge:0}, holdout:{cases:0,improved:0,original:0,short:0,min:0,large:0,minLarge:0}};
for(const row of jsonl("samples.jsonl")){
  const {id,cohort,puzzleRef,family,board,candidateMasks,notes,originalStep,metrics,operation,retained} = row;
  assert.ok(!seen.has(id));
  seen.add(id);
  const entry = puzzleRef.set === "development" ? dev.get(puzzleRef.name) : held.get(puzzleRef.source+":"+puzzleRef.line);
  if (cohort === "holdout") assert.equal(family,entry.family);
  const {puzzle}=entry;
  const values=[...board].map(Number);
  assert.equal(notes.kind,"same-as-candidate-masks");
  const grid={values,cands:candidateMasks};
  const short=row.simplifiedStep??originalStep;
  const proof=row.minimumProof??short.forcing??short.forcingNet;
  const minimum=originalStep.forcing?chainStep(proof,originalStep.detail):netStep(proof,originalStep.detail);
  for(const candidate of [originalStep, short, minimum]){
    assert.equal(validateForcingProof(grid,candidate),"valid",id);
    checkPreservation(originalStep,candidate);
  }
  for(const [version,step] of [["original",originalStep],["simplified",short]]){
    const ids=row.detailedFrames[version]??row.detailedFrames.original;
    const scene={step,cands:candidateMasks};
    const exact=explainStepForDetail(scene,values,"full");
    assert.equal(ids.length,metrics[version].frames);
    for (const [index, key] of ids.entries()) {
      usedFrames.add(key);
      assert.ok(frames.has(key), id + " frame " + index);
      assert.equal(key, sha(JSON.stringify(exact[index])), id + " " + version + " frame " + index);
    }
    const evidence=checkForcingEvidence(scene,values);
    assert.equal(evidence.blockers,metrics[version].blockers);
    assert.equal(evidence.carried,metrics[version].carried);
  }
  const exactFrames=checkForcingEvidence({step:minimum,cands:candidateMasks},values).full;
  assert.equal(exactFrames,metrics.minimum.frames);
  assert.equal(exactFrames,experiments.get(id).exact);
  assert.equal(operation.attempts,experiments.get(id).attempts);
  const rejectHistogram={};
  for(const placement of retained) if(placement.reason!=="fixed-assumption") {
    assert.notEqual(placement.reason,"removable");
    rejectHistogram[placement.reason]=(rejectHistogram[placement.reason]??0)+1;
  }
  assert.deepEqual(rejectHistogram,experiments.get(id).terminalReasons);
  const t=totals[cohort];
  t.cases++;t.improved+=Number(metrics.reducedFrames>0);t.original+=metrics.original.frames;
  t.short+=metrics.simplified.frames;t.min+=exactFrames;
  t.large+=Number(4*metrics.simplified.frames<=3*metrics.original.frames);
  t.minLarge+=Number(4*exactFrames<=3*metrics.original.frames);
  if (process.argv.includes("--hydrate")) {
    const initial=[...puzzle].map(Number);
    if(!solutionCache.has(puzzle)){
      const answer=solve(initial,{limit:2});
      assert.equal(answer.count,1);
      solutionCache.set(puzzle,answer.solution);
    }
    output.push({id,cohort,puzzle,...(family?{family}:{}),grid,step:originalStep,optimized:short,
      expected:operation.status,before:metrics.original.frames,after:metrics.simplified.frames,
      game:{board:values,notes:candidateMasks,puzzle:initial,solution:solutionCache.get(puzzle)}});
  }
}
assert.equal(usedFrames.size,frames.size);
assert.equal(held.size,200);
assert.deepEqual(totals,{
  baseline:{cases:44,improved:41,original:1546,short:1224,min:1221,large:13,minLarge:13},
  holdout:{cases:121,improved:113,original:4525,short:3744,min:3737,large:19,minLarge:20},
});
if (process.argv.includes("--hydrate")) {
  mkdirSync(url("../work/"),{recursive:true});
  writeFileSync(url("../work/samples.json"),JSON.stringify(output));
}
console.log(JSON.stringify({totals, distinctFrames:frames.size},null,2));
