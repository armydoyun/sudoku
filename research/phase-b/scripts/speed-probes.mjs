import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {simplifyForcingProof as product} from "../../../js/core/logic/forcing-proof.js";
import {simplifyForcingProof as memo} from "../work/app/js/core/logic/memo-prefix.js";
import {simplifyForcingProof as one} from "../work/app/js/core/logic/one-sweep.js";
const data=JSON.parse(readFileSync(new URL("../work/samples.json",import.meta.url)));
const modes={product,memo,one};
const rows=[];
for(const [i,f] of data.entries()){
 const {grid,step,optimized}=f;
 const status=product(grid,step).status;
 for (const run of Object.values(modes)) assert.deepEqual(run(grid,step),{status,step:optimized});
 const keys=Object.keys(modes);
 for(let r=-3;r<10;r++){
  const out={id:f.id,kind:step.forcing?"Chain":step.forcingNet.split?"Net split":"Net linear",cohort:f.cohort};
  for(let j=0;j<keys.length;j++){
   const k=keys[(r+i+j+keys.length)%keys.length];
   const start=performance.now();
   modes[k](grid,step);
   out[k]=performance.now()-start;
  }
  if(r>=0) rows.push(out);
 }
}
const stats=a=>{
 const sorted=a.slice().sort((a,b)=>a-b);
 return [0.5,0.95,1].map(p=>Number(sorted[Math.ceil(a.length*p)-1].toFixed(4)));
};
for(const cohort of ["baseline","holdout"]) for(const kind of ["all","Net split"]){
 const items=rows.filter(r=>r.cohort===cohort&&(kind==="all"||r.kind===kind));
 console.log(JSON.stringify({cohort,kind,n:items.length,...Object.fromEntries(Object.keys(modes).map(k=>[k,stats(items.map(r=>r[k]))]))}));
}
writeFileSync(new URL("../work/speed-raw.json",import.meta.url),JSON.stringify(rows));
