import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {simplifyForcingProof,validateForcingProof} from "../../../js/core/logic/forcing-proof.js";
import {explainStepForDetail} from "../../../js/core/hint-explanation.js";
import {checkPreservation} from "../../../tests/helpers/forcing-evidence.mjs";
import {profileSimplify} from "../work/app/js/core/logic/forcing-proof.js";
import {prune} from "../work/app/tools/experiments/proof-optimizer-prune.mjs";

const samples=JSON.parse(readFileSync(new URL("../work/samples.json",import.meta.url)));
const raw=[], differences=[];
const time=fn=>{const t=performance.now();const value=fn();return [performance.now()-t,value];};
for(const [i,f] of samples.entries()){
 const {cohort,id,grid,step}=f;
 const stages={cohort,id,proofSize:(step.forcing??step.forcingNet).placements.length};
 const out=prune(grid,step);
 checkPreservation(step,out.step);
 const researchStrict=validateForcingProof(grid,out.step)==="valid";
 if(!researchStrict||JSON.stringify(out.step)!==JSON.stringify(f.optimized)) {
  const frames=explainStepForDetail({step:out.step,cands:grid.cands},grid.values,"full").length;
  differences.push({cohort,id,frames,product:f.after,researchStrict,
    sameProof:JSON.stringify(out.step.forcing??out.step.forcingNet)===JSON.stringify(f.optimized.forcing??f.optimized.forcingNet)});
 }
 for(let rep=-3;rep<10;rep++){
  const pair=[()=>simplifyForcingProof(grid,step),()=>prune(grid,step)];
  const cross=(rep+i)%2?[1,0]:[0,1];
  const pure=[];
  for(const j of cross) pure[j]=time(pair[j])[0];
  const [instrumented,obs]=time(()=>profileSimplify(grid,step));
  assert.deepEqual(obs.result.step,f.optimized);
  const before=time(()=>explainStepForDetail({step,cands:grid.cands},grid.values,"full"))[0];
  const after=time(()=>explainStepForDetail({step:f.optimized,cands:grid.cands},grid.values,"full"))[0];
  if(rep<0) continue;
  const {original,deletion,final,rebuild}=obs.profile;
  raw.push({...stages,rep,production:pure[0],research:pure[1],instrumented,explainOff:before,explainOn:after,
   original:original.elapsed, shape:original.shape, gridValidation:original.gridValidation, originalReplay:original.replay,
   deletion:deletion.elapsed,proofCopy:deletion.proofCopy,replay:deletion.replay, gridCopy:deletion.gridCopy,
   placement:deletion.place,preContradiction:deletion.preContradiction, terminal:deletion.terminal??0,
   split:deletion.exhaustive??0, traceValidation:deletion.trace-deletion.gridCopy-deletion.place-deletion.preContradiction,
   final:final.elapsed,finalReplay:final.replay, rebuild:rebuild.elapsed??0,
   attempts:obs.profile.attempts, researchAttempts:out.attempts, visits:deletion.visits});
 }
}
writeFileSync(new URL("../work/microbench-raw.json",import.meta.url),JSON.stringify(raw));
function metric(list){
 const a=list.slice().sort((a,b)=>a-b), n=a.length;
 const r=v=>Number(v.toFixed(4));
 return {mean:r(a.reduce((s,x)=>s+x,0)/n),p50:r(a[Math.ceil(n*.5)-1]),p95:r(a[Math.ceil(n*.95)-1]),max:r(a.at(-1))};
}
for(const cohort of ["baseline","holdout"]){
 const rows=raw.filter(r=>r.cohort===cohort);
 const stats=Object.fromEntries(Object.keys(rows[0]).slice(4).map(k=>[k,metric(rows.map(row=>row[k]))]));
 console.log(JSON.stringify({cohort,n:rows.length,stats}));
}
console.log(JSON.stringify({differences:differences.map(({sameProof,...x})=>({...x,sameProof})),core:process.version}));
