import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { bit, digitsOf, sees, UNITS } from "../../../js/core/logic/grid.js";
import { validateForcingProof } from "../../../js/core/logic/forcing-proof.js";
import { chainStep, netStep } from "../../../js/core/logic/forcing.js";
import { checkForcingEvidence, checkPreservation } from "../../../tests/helpers/forcing-evidence.mjs";
import { profileSimplify, inspectRetained } from "../work/app/js/core/logic/forcing-proof.js";

const samples = JSON.parse(readFileSync(new URL("../work/samples.json", import.meta.url)));
const proofOf = step => step.forcing ?? step.forcingNet;
const paths = proof => [proof, ...(proof.split?.branches ?? [])];
const factory = (original, proof) => original.forcing ? chainStep(proof, original.detail) : netStep(proof, original.detail);
const length = step => paths(proofOf(step)).reduce((n,p) => n+p.placements.length, 0);
const kind = step => step.forcing ? "Chain" : step.forcingNet.split ? "Net split" : "Net linear";
const valid = (grid, step) => validateForcingProof(grid, step) === "valid";

function greedy(grid, step, forward, branchFirst) {
  let proof = proofOf(step), attempts = 0;
  let changed;
  do {
    changed = false;
    const traceIndices = paths(proof).map((_,j) => j);
    if (branchFirst) traceIndices.reverse();
    for (const j of traceIndices) {
      let i = forward ? 1 : paths(proof)[j].placements.length - 1;
      while (i > 0 && i < paths(proof)[j].placements.length) {
        const next = structuredClone(proof), { placements, units } = paths(next)[j];
        placements.splice(i,1);
        units.splice(i,1);
        attempts++;
        const ok = valid(grid, factory(step,next));
        if (attempts >= 256) return { step, attempts, capped:true };
        if (ok) { proof = next; changed = true; }
        if (!forward || !ok) i += forward ? 1 : -1;
      }
    }
  } while (changed);
  return { step:factory(step,proof), attempts, capped:false };
}

const one = i => 1n << BigInt(i);
function blockers(grid, step) {
  const proof = proofOf(step), traces=paths(proof), marks=traces.flatMap(p=>p.placements), chunks=[];
  const req = Array.from({length:marks.length},()=>[]), needed=[];
  let offset=0;
  const candidatesAt = c => digitsOf(grid.cands[c]).map(d => [c,d]);
  const candidatesIn = (u,d) => UNITS[u].filter(c=>grid.cands[c]&bit(d)).map(c=>[c,d]);
  const same = ([c,d],[x,y]) => c===x && d===y;
  function add(list, alternatives, available) {
    for(const [c,d] of alternatives) {
      let set=0n;
      for(const i of available) {
        const [x,y]=marks[i];
        if ((c===x && d!==y) || (d===y && sees(c,x))) set|=one(i);
      }
      assert.ok(set, "all requirements have a recorded blocker");
      list.push(set);
    }
  }
  const root=traces[0].placements.map((_,i)=>i);
  for(let j=0;j<traces.length;j++) {
    const p=traces[j];
    const ids=p.placements.map((_,i)=>offset+i);
    chunks.push(ids);
    offset+=ids.length;
    const prefix=j===0 ? [] : root;
    for(let i=1;i<ids.length;i++) {
      const [c,d]=marks[ids[i]], u=p.units[i];
      const alts=u===null ? candidatesAt(c) : candidatesIn(u,d);
      add(req[ids[i]],alts.filter(a=>!same(a,[c,d])),[...prefix,...ids.slice(0,i)]);
    }
    if(p.contradiction) {
      const end=p.contradiction;
      const alts="cell" in end ? candidatesAt(end.cell) : candidatesIn(end.unit,end.digit);
      add(needed,alts,[...prefix,...ids]);
    } else {
      const opts=p.split.branches.map(b=>b.placements[0]), [c,d]=opts[0];
      const alts=p.split.unit===null ? candidatesAt(c) : candidatesIn(p.split.unit,d);
      add(needed,alts.filter(a=>!opts.some(b=>same(a,b))),ids);
    }
  }
  return { chunks, marks, req, needed };
}

const count = m => {
  let n=0;
  while(m) {m &= m-1n; n++;}
  return n;
};
function minimum(grid, original, incumbent) {
  const root = proofOf(original), seed = proofOf(incumbent);
  const { chunks, marks, req, needed } = blockers(grid, original);
  const assumed = chunks.reduce((set,ids)=>set|one(ids[0]),0n);
  const requiredFor = bits => [...needed,...req.flatMap((list,i)=>bits&one(i)?list:[])];
  let best=0n;
  for(const [j, list] of paths(seed).entries()) {
    const old=paths(root)[j];
    let k=0;
    for(let i=0;i<old.placements.length;i++) if (k<list.placements.length && old.units[i]===list.units[k] &&
        old.placements[i][0]===list.placements[k][0] && old.placements[i][1]===list.placements[k][1]) {
      best|=one(chunks[j][i]);
      k++;
    }
    assert.equal(k,list.placements.length);
  }
  assert.ok(requiredFor(best).every(req=>best&req));
  let bestCost=count(best), nodes=0, cut=false;
  const visited=new Set();
  function visit(bits) {
    if(cut || visited.has(bits) || count(bits)>=bestCost) return;
    if (++nodes>50000) {cut=true;return;}
    visited.add(bits);
    let smallest=null, least=Infinity;
    for (const required of requiredFor(bits)) {
      if (bits&required) continue;
      const n=count(required);
      if (n<least) {smallest=required;least=n;}
      if (least===1) break;
    }
    if (smallest===null) {best=bits;bestCost=count(bits);return;}
    // A valid solution requires at least one member of this unmet clause.
    for (let m=smallest;m;m&=m-1n) visit(bits | (m & -m));
  }
  visit(assumed);
  const result=structuredClone(root);
  for (const [j,p] of paths(result).entries()) {
    p.placements=p.placements.filter((_,i)=>best&one(chunks[j][i]));
    p.units=p.units.filter((_,i)=>best&one(chunks[j][i]));
  }
  const out=factory(original,result);
  assert.equal(length(out),bestCost);
  assert.ok(valid(grid,out));
  return {step:out,nodes,capped:cut, clauses:needed.length + req.flat().length, multiple:[...needed,...req.flat()].filter(c=>count(c)>1).length};
}

function verify(sample,candidate) {
  checkPreservation(sample.step,candidate);
  const evidence=checkForcingEvidence({step:candidate,cands:sample.grid.cands},sample.grid.values);
  assert.equal(sample.before-evidence.full,length(sample.step)-length(candidate));
  return evidence.full;
}
const rows = [];
const proofs = [];
for(const f of samples) {
  const {grid,step,optimized}=f;
  const observed=profileSimplify(grid,step);
  assert.deepEqual(observed.result.step,optimized);
  const backward=greedy(grid,step,false,true);
  assert.deepEqual(proofOf(backward.step), proofOf(optimized));
  assert.equal(backward.attempts,observed.profile.attempts);
  const forward=greedy(grid,step,true,false);
  const forwardBranch=greedy(grid,step,true,true);
  const otherOrder=greedy(grid,step,false,false);
  const exact=minimum(grid,step,optimized);
  const diagnostic = inspectRetained(grid, optimized);
  assert.ok(diagnostic.every(row => row.reason !== "removable"));
  proofs.push({id:f.id, proof:proofOf(exact.step), capped:exact.capped, retained:diagnostic,
    visits:{original:observed.profile.original.visits, deletion:observed.profile.deletion.visits, final:observed.profile.final.visits},
    gridCopies:{original:observed.profile.original.gridCopyCalls, deletion:observed.profile.deletion.gridCopyCalls, final:observed.profile.final.gridCopyCalls}});

  rows.push({
    id:f.id, cohort:f.cohort, kind:kind(step), before:f.before, after:f.after,
    forward:verify(f,forward.step), forwardBranch:verify(f,forwardBranch.step), otherOrder:verify(f,otherOrder.step), exact:verify(f,exact.step),
    attempts:observed.profile.attempts, sweeps:observed.profile.sweeps,
    variants:[forward.attempts,otherOrder.attempts,forwardBranch.attempts],
    reasonCounts:observed.profile.reasons, terminalReasons:observed.profile.lastSweep,
    visits:observed.profile.deletion.visits, nodes:exact.nodes, searchCapped:exact.capped,
    clauses:exact.clauses, multiClauses:exact.multiple,
    cap:observed.result.status==="budget", variantsCapped:forward.capped||otherOrder.capped||forwardBranch.capped,
    capsByOrder:[forward.capped,otherOrder.capped,forwardBranch.capped],
  });
}
writeFileSync(new URL("../work/alternatives.json",import.meta.url),JSON.stringify(rows,null,2));
writeFileSync(new URL("../work/minimum-proofs.json",import.meta.url),JSON.stringify(proofs));
for(const cohort of ["baseline","holdout"]) {
 const group=rows.filter(r=>r.cohort===cohort);
 for (const category of ["all","Chain","Net linear","Net split"]) {
  const subset=group.filter(r=>category==="all"||r.kind===category);
  const out={ cohort,category, n:subset.length };
  for(const key of ["after","forward","forwardBranch","otherOrder","exact"]) {
   const p=subset.map(r=>100*(r.before-r[key])/r.before).sort((a,b)=>a-b);
   const pct=q=>Number(p[Math.max(0,Math.ceil(q*p.length)-1)].toFixed(2));
   out[key]={ frames:subset.reduce((s,r)=>s+r[key],0),zero:p.filter(v=>v===0).length,
    large:subset.filter(r=>4*r[key]<=3*r.before).length,
    better:subset.filter(r=>r[key]<r.after).length,worse:subset.filter(r=>r[key]>r.after).length,
    distribution:[pct(0),pct(.25),pct(.5),pct(.75),pct(.95),pct(1)],
    bins:[p.filter(v=>v===0).length,p.filter(v=>v>0&&v<10).length,p.filter(v=>v>=10&&v<20).length,p.filter(v=>v>=20&&v<25).length,p.filter(v=>v>=25&&v<35).length,p.filter(v=>v>=35).length]
   };
  }
  for(const key of ["reasonCounts","terminalReasons"]) {
   out[key]={};
   for(const r of subset) for(const [reason,n] of Object.entries(r[key])) out[key][reason]=(out[key][reason]??0)+n;
  }
  out.capsByOrder=[0,1,2].map(i=>subset.filter(r=>r.capsByOrder[i]).length);
  out.before=subset.reduce((s,r)=>s+r.before,0);
  out.capped=subset.filter(r=>r.cap).length; out.variantsCapped=subset.filter(r=>r.variantsCapped).length; out.exactCapped=subset.filter(r=>r.searchCapped).length;
  out.maxNodes=Math.max(...subset.map(r=>r.nodes));out.maxAttempts=Math.max(...subset.map(r=>r.attempts));out.maxVisits=Math.max(...subset.map(r=>r.visits));
  out.sweeps=Object.fromEntries([1,2,3,4,5].map(n=>[n,subset.filter(r=>r.sweeps===n).length]));
  out.clauses=subset.reduce((s,r)=>s+r.clauses,0);out.multiClauses=subset.reduce((s,r)=>s+r.multiClauses,0);
  console.log(JSON.stringify(out));
 }
}
console.log(JSON.stringify({unchanged:rows.filter(r=>r.cohort==="holdout"&&r.before===r.after), exactGain:rows.filter(r=>r.exact<r.after).map(({id,cohort,kind,before,after,forward,exact,nodes})=>({id,cohort,kind,before,after,forward,exact,nodes}))}));
