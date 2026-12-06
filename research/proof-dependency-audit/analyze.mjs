import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = resolve(process.argv[2] ?? '.');
const out = resolve(process.argv[3] ?? dirname(fileURLToPath(import.meta.url))+'/output');
const load = p => import(pathToFileURL(resolve(root,p)).href);
const {UNITS, digitsOf, bit, sees, cloneGrid, placeDigit} = await load('js/core/logic/grid.js');
const {validateForcingProof} = await load('js/core/logic/forcing-proof.js');
const {chainStep,netStep} = await load('js/core/logic/forcing.js');
const {explainStepForDetail} = await load('js/core/hint-explanation.js');
const {checkPreservation,checkForcingEvidence} = await load('tests/helpers/forcing-evidence.mjs');
const samples = readFileSync(resolve(root,'research/phase-b/data/samples.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const proofOf = s => s.forcing ?? s.forcingNet;
const key = ([c,d]) => c*10+d;
const conflict = ([c,d],[x,y]) => c===x ? d!==y : d===y&&sees(c,x);
const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const consistent = g => g.values.every((v,c)=>v||g.cands[c]) && UNITS.every(h=>h.reduce((m,c)=>m|(g.values[c]?bit(g.values[c]):g.cands[c]),0)===511);
const legal = (g,p,u) => {const [c,d]=p; return consistent(g)&&!g.values[c]&&Boolean(g.cands[c]&bit(d))&&(u===null?g.cands[c]===bit(d):UNITS[u].includes(c)&&UNITS[u].every(x=>g.values[x]!==d&&(x===c||!(g.cands[x]&bit(d)))));};
const permutations = xs => xs.length===0?[[]]:xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(p=>[x,...p]));
const minCover = req => {
    let dp=new Map([[0,[]]]); const ids=[...new Set(req.flatMap(r=>r.blockers))].sort((a,b)=>a-b);
    for(const id of ids){const mask=req.reduce((m,r,i)=>m|(r.blockers.includes(id)?1<<i:0),0);const next=new Map(dp);for(const [m,seq] of dp){const k=m|mask, candidate=[...seq,id], old=next.get(k);if(!old||candidate.length<old.length||(candidate.length===old.length&&candidate.some((x,i)=>x<old[i]&&candidate.slice(0,i).every((v,j)=>v===old[j]))))next.set(k,candidate);}dp=next;}
    const answer=dp.get((1<<req.length)-1);assert.ok(answer);return answer;
};
const maxSavings = (ids,windows,cap) => {const dp=Array(ids.length+1).fill(0); for(let i=ids.length-1;i>=0;i--){dp[i]=dp[i+1];for(const w of windows.filter(w=>w.ids[0]===ids[i]&&w.ids.length<=cap))dp[i]=Math.max(dp[i],w.ids.length-1+dp[i+w.ids.length]);}return dp[0];};
const rows=[];
for(const s of samples){
    const orig=s.originalStep, short=s.simplifiedStep??orig, minimum=(orig.forcing?chainStep:netStep)(s.minimumProof??proofOf(short),orig.detail);
    for(const [variant,step] of [['original',orig],['simplified',short],['minimum',minimum]]){
        const grid={values:[...s.board].map(Number),cands:s.candidateMasks}; const proof=proofOf(step);
        assert.equal(validateForcingProof(grid,step),'valid');checkPreservation(orig,step);checkForcingEvidence({step,cands:grid.cands},grid.values);
        const frames=explainStepForDetail({step,cands:grid.cands},grid.values,'full');const scenes=[],facts=new Map(),windows=[],rejected=[],traces=[];let cursor=0,splitId=null;
        const pool=(c,u,d)=>u===null?digitsOf(grid.cands[c]).map(x=>[c,x]):UNITS[u].filter(x=>grid.cands[x]&bit(d)).map(x=>[x,d]);
        const scene=(kind,scope,prior,alternatives,placement=null,unit=null)=>{
            const id=cursor++, frame=frames[id];const requirements=alternatives.map(candidate=>({candidate,blockers:prior.filter(p=>conflict(facts.get(p).placement,candidate))}));assert.ok(requirements.every(r=>r.blockers.length));
            const first=[...new Set(requirements.map(r=>r.blockers[0]))].sort((a,b)=>a-b), minimum=minCover(requirements);
            const displayed=frame.visual.cands.filter(m=>m.role==='assumed-in').map(m=>key([m.cell,m.digit]));
            const removed=[...new Set(frame.visual.cands.filter(m=>m.role==='assumed-out').map(m=>key([m.cell,m.digit])))];
            if(kind!=='assumption'){assert.deepEqual([...new Set(displayed)].sort((a,b)=>a-b),[...first.map(i=>key(facts.get(i).placement)),...(placement?[key(placement)]:[])].sort((a,b)=>a-b));assert.ok(requirements.every(r=>removed.includes(key(r.candidate))));}
            const base=scope?scenes[splitId].depth+1:0, optbase=scope?scenes[splitId].optimisticDepth+1:0;
            const depth=kind==='assumption'?base:1+Math.max(base,...first.map(i=>scenes[i].depth));
            const optimisticDepth=kind==='assumption'?optbase:1+Math.max(optbase,...requirements.map(r=>Math.min(...r.blockers.map(i=>scenes[i].optimisticDepth))));
            const data={id,kind,scope,placement,unit,requirements,first,minimum,depth,optimisticDepth,removed,extraRemoved:removed.filter(k=>!alternatives.some(a=>key(a)===k)),shownCells:[...new Set([...frame.visual.cells.map(m=>m.cell),...frame.visual.cands.map(m=>m.cell)])].length};
            scenes.push(data);if(placement)facts.set(id,data);return id;
        };
        const trace=(p,start,scope,prefix=[])=>{
            let g=cloneGrid(start); const ids=[],prior=[...prefix],states=[];
            for(const [i,m] of p.placements.entries()){
                const u=p.units[i];states.push(cloneGrid(g));if(i)assert.ok(legal(g,m,u));
                const id=scene(i?'single':'assumption',scope,prior,i?pool(m[0],u,m[1]).filter(a=>key(a)!==key(m)):[],m,u);ids.push(id);prior.push(id);placeDigit(g,...m);
            }
            for(let i=1;i<ids.length;i++)for(const size of [2,3]){
                if(i+size>ids.length)continue;const group=ids.slice(i,i+size), before=states[i], after=i+size===ids.length?g:states[i+size];
                let reason=null;if(!group.every(id=>legal(before,facts.get(id).placement,facts.get(id).unit)))reason='not-jointly-single';
                else if(!permutations(group).every(order=>{const state=cloneGrid(before);for(const id of order){const {placement,unit}=facts.get(id);if(!legal(state,placement,unit))return false;placeDigit(state,...placement);}return equal(state,after);}))reason='permutation-invalid';
                if(reason){rejected.push({ids:group,reason});continue;}
                const union=[...new Set(group.flatMap(id=>facts.get(id).first))];windows.push({ids:group,blockers:union,peakSingleBlockers:Math.max(...group.map(id=>facts.get(id).first.length)),scope});
            }
            traces.push(ids.slice(1));
            if(p.contradiction){const e=p.contradiction;scene('terminal',scope,prior,pool(e.cell??-1,e.unit??null,e.digit??0),null,e.unit??null);}
            else {const choices=p.split.branches.map(b=>b.placements[0]);splitId=scene('split',scope,prior,pool(choices[0][0],p.split.unit,choices[0][1]).filter(a=>!choices.some(b=>key(a)===key(b))),null,p.split.unit);for(const [j,b] of p.split.branches.entries())trace(b,g,j+1,prior);}
        };
        trace(proof,grid,0);assert.equal(cursor+(proof.split?2:1),frames.length);assert.equal(frames.length,s.metrics[variant].frames);
        const evidence=scenes.filter(x=>x.kind!=='assumption'); const distances=evidence.flatMap(x=>x.first.map(i=>x.id-i));
        const single=scenes.filter(x=>x.kind==='single');const widths=new Map();for(const x of single){const k=x.scope+':'+x.optimisticDepth;widths.set(k,(widths.get(k)??0)+1);}
        const stats={frames:frames.length,placements:facts.size,singles:single.length,requirements:evidence.reduce((n,x)=>n+x.requirements.length,0),multi:evidence.reduce((n,x)=>n+x.requirements.filter(r=>r.blockers.length>1).length,0),first:evidence.reduce((n,x)=>n+x.first.length,0),minimum:evidence.reduce((n,x)=>n+x.minimum.length,0),improvedScenes:evidence.filter(x=>x.minimum.length<x.first.length).length,peakFirst:Math.max(0,...evidence.map(x=>x.first.length)),peakMinimum:Math.max(0,...evidence.map(x=>x.minimum.length)),distances,crossScope:evidence.reduce((n,x)=>n+x.first.filter(i=>facts.get(i).scope!==x.scope).length,0),extraCarry:evidence.reduce((n,x)=>n+x.extraRemoved.length,0),depth:Math.max(...scenes.map(x=>x.depth)),optimisticDepth:Math.max(...scenes.map(x=>x.optimisticDepth)),width:Math.max(0,...widths.values()),pairs:windows.filter(w=>w.ids.length===2).length,triples:windows.filter(w=>w.ids.length===3).length,pairSavings:traces.reduce((n,ids)=>n+maxSavings(ids,windows,2),0),tripleSavings:traces.reduce((n,ids)=>n+maxSavings(ids,windows,3),0),pairOpportunities:rejected.filter(w=>w.ids.length===2).length+windows.filter(w=>w.ids.length===2).length,triplesOpportunities:rejected.filter(w=>w.ids.length===3).length+windows.filter(w=>w.ids.length===3).length};
        rows.push({id:s.id,cohort:s.cohort,variant,kind:orig.forcing?'chain':proof.split?'split-net':'linear-net',stats,scenes,windows,rejected,traces});
    }
}
mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'cases.jsonl'),rows.map(x=>JSON.stringify(x)).join('\n')+'\n');console.log('Analyzed',rows.length,'proof variants');
