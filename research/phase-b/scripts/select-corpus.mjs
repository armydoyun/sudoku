import {createHash} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {solve} from "../../../js/core/sudoku.js";
import { gunzipSync } from "node:zlib";
const ref="af426180dc53aef89b82868e7b3fdfcf42165654";
const folder=new URL("../work/",import.meta.url);
mkdirSync(folder,{recursive:true});
const read = name => gunzipSync(readFileSync(new URL("../legacy/sources/" + name + ".gz", import.meta.url))).toString("utf8");
const dev=[...readFileSync(new URL("../legacy/tools/experiments/proof-optimizer-benchmark.mjs", import.meta.url), "utf8").matchAll(/"([0-9]{81})"/g)].map(m=>m[1]);
const range=[0,1,2,3,4,5,6,7,8];
const transpose=b=>range.map(r=>range.map(c=>b[c*9+r]).join("")).join("");
const digest=s=>createHash("sha256").update(s).digest("hex");
// Invariant under digit renaming, Sudoku row/column permutations and transposition.
// Group even non-equivalent solutions when the signature is equal.
function solutionFamily(board) {
  return [board,transpose(board)].map(b=>{
    const bands=range.slice(0,3);
    const groups=[];
    for (const a of bands) for (const z of bands.slice(a)) {
      const values=[];
      for (let r=a*3;r<a*3+3;r++) for(let s=z*3;s<z*3+3;s++) {
        if(r>=s) continue;
        const stacks=bands.map(i=>range.slice(i*3,i*3+3).map(c=>Math.floor(b.slice(s*9,s*9+9).indexOf(b[r*9+c])/3)));
        values.push(stacks.flatMap(dest=>bands.map(k=>dest.filter(x=>x===k).length)).sort().join(""));
      }
      groups.push((a===z?"in:":"out:")+values.sort().join(","));
    }
    return groups.sort().join("|");
  }).sort().join("/");
}
function clueFamily(board) {
  return [board,transpose(board)].map(b=>{
    const bands=range.slice(0,3), groups=[];
    for (const band of bands) {
      const rows=range.slice(band*3,band*3+3).map(r=>range.filter(c=>b[r*9+c]!=="0"));
      groups.push(rows.map(cs=>bands.map(stack=>cs.filter(c=>Math.floor(c/3)===stack).length).sort().join("")).sort().join(","));
    }
    return groups.sort().join("|");
  }).sort().join("/");
}
const entries=[];
const seenSolutions=new Set(), seenShapes=new Set();
const seen=[...dev];
const answer=p=>solve([...p].map(Number),{limit:2});
for(const p of dev) {
  const {solution}=answer(p); seenSolutions.add(solutionFamily(solution.join("")));
  seenShapes.add(clueFamily(p));
}
for (const [source,count] of [["puzzles6_forum_hardest_1106",90],["puzzles5_forum_hardest_1905_11+",80],["puzzles3_magictour_top1465",30]]) {
  const rows=read(source).split(/\r?\n/).map((row,i)=>({source,line:i+1,puzzle:row.slice(0,81).replaceAll(".","0")}))
    .filter(x=>/^[0-9]{81}$/.test(x.puzzle))
    .map(x=>({...x,order:digest("sudoku-phase-b-holdout-v1:"+x.puzzle)})).sort((a,b)=>a.order.localeCompare(b.order));
  let n=0;
  for (const {order:_,...row} of rows){
    const p=row.puzzle;
    const shape=clueFamily(p);
    if (seenShapes.has(shape) || seen.some(other=>[...p].filter((v,i)=>other[i]!==v).length<=6)) continue;
    const result=answer(p);
    if(result.count!==1) continue;
    const family=solutionFamily(result.solution.join(""));
    if (seenSolutions.has(family)) continue;
    seenShapes.add(shape);seenSolutions.add(family);seen.push(p);
    entries.push({...row, family:digest(family)});
    if (++n===count) break;
  }
  if (n!==count) throw new Error(`${source}: ${n}/${count}`);
}
const data=JSON.stringify({ref,entries},null,2)+"\n";
writeFileSync(new URL("forcing-holdout.json",folder),data);
console.log({puzzles:entries.length,sha256:digest(data)});
