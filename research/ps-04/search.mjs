import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
const root=resolve(process.argv[2]??'.'),out=resolve(process.argv[3]??dirname(fileURLToPath(import.meta.url))+'/output');
const load=p=>import(pathToFileURL(resolve(root,p)).href);
const {ALL,UNITS,bit,digitsOf,sees,cloneGrid,placeDigit,popcount}=await load('js/core/logic/grid.js');
const {chainStep,netStep,MAX_SINGLES,NET_SINGLES}=await load('js/core/logic/forcing.js');
const {validateForcingProof}=await load('js/core/logic/forcing-proof.js');
const {checkForcingEvidence}=await load('tests/helpers/forcing-evidence.mjs');
const {explainStepForDetail}=await load('js/core/hint-explanation.js');
const samples=readFileSync(resolve(root,'research/phase-b/data/samples.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const paths=p=>[p,...(p.split?.branches??[])],proofOf=s=>s.forcing??s.forcingNet,count=p=>paths(p).reduce((n,t)=>n+t.placements.length,0);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),key=([c,d])=>c*10+d;
const one=i=>1n<<BigInt(i),bits=m=>{let n=0;while(m){m&=m-1n;n++;}return n;};
const terms=g=>{const a=[];for(let c=0;c<81;c++)if(!g.values[c]&&!g.cands[c])a.push({cell:c});for(const [unit,h] of UNITS.entries()){const present=h.reduce((m,c)=>m|(g.values[c]?bit(g.values[c]):g.cands[c]),0);for(const digit of digitsOf(ALL&~present))a.push({unit,digit});}return a;};
const legal=(g,[c,d],u)=>!g.values[c]&&Boolean(g.cands[c]&bit(d))&&(u===null?g.cands[c]===bit(d):UNITS[u].includes(c)&&UNITS[u].every(j=>g.values[j]!==d&&(j===c||!(g.cands[j]&bit(d)))));
const apply=(g,p)=>{const s=cloneGrid(g);for(const m of p.placements)placeDigit(s,...m);return s;};
const conflict=([c,d],[x,y])=>(c===x&&d!==y)||(d===y&&sees(c,x));
const factory=(s,p)=>s.forcing?chainStep(p,s.detail):netStep(p,s.detail);
const valid=(g,s,p)=>validateForcingProof(g,factory(s,p))==='valid';
const choices=g=>{const out=[];for(let c=0;c<81;c++)if(popcount(g.cands[c])===1)out.push({m:[c,digitsOf(g.cands[c])[0]],u:null});for(const [u,h] of UNITS.entries())for(let d=1;d<=9;d++){let cell=-1,n=0;for(const c of h)if(g.cands[c]&bit(d)){n++;cell=c;}if(n===1)out.push({m:[cell,d],u});}return out;};
const mix=x=>{x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return (x^(x>>>16))>>>0;};
const code=x=>key(x.m)*28+(x.u===null?0:x.u+1),baseOrder=x=>(x.u===null?0:100000)+code(x);
const impact=(g,[c,d])=>popcount(g.cands[c])-1+g.cands.reduce((n,m,j)=>n+Number(sees(c,j)&&Boolean(m&bit(d))),0);
function measure(g,s,p){const step=factory(s,p);assert.deepEqual(step.eliminations,s.eliminations);assert.deepEqual(step.placements,s.placements);assert.equal(step.technique,s.technique);assert.ok(valid(g,s,p));const ev=checkForcingEvidence({step,cands:g.cands},g.values);const frames=explainStepForDetail({step,cands:g.cands},g.values,'full');const blockers=frames.map(f=>f.visual.cands.filter(m=>m.role==='assumed-in').length);const coverage=frames.map(f=>new Set([...f.visual.cells.map(m=>m.cell),...f.visual.cands.map(m=>m.cell),...f.visual.units.flatMap(m=>UNITS[m.unit])]).size);return {frames:ev.full,placements:count(p),blockers:ev.blockers,peakAssumedIn:Math.max(...blockers),peakCoverage:Math.max(...coverage),hidden:paths(p).reduce((n,t)=>n+t.units.filter(u=>u!==null).length,0)};}
const STOP=Symbol('budget');
const charge=(w,k)=>{if(k==='supports'?w.supports>=w.stageCap*256:w.propagation+w.replay>=w.stageCap)throw STOP;w[k]++;};
const inspect=(g,w,k)=>{charge(w,k);return terms(g);};
function replay(start,t,w){const g=cloneGrid(start);for(const [i,m] of t.placements.entries()){if(inspect(g,w,'replay').length||g.values[m[0]]||!(g.cands[m[0]]&bit(m[1]))||(i&&!legal(g,m,t.units[i])))return false;placeDigit(g,...m);}return inspect(g,w,'replay').some(e=>eq(e,t.contradiction));}
function prune(start,t,w){let changed;do{changed=false;for(let i=t.placements.length-1;i>=1;i--){const p={placements:t.placements.filter((_,j)=>j!==i),units:t.units.filter((_,j)=>j!==i),contradiction:t.contradiction};w.deletions++;if(replay(start,p,w)){t=p;changed=true;}}}while(changed);return t;}
const pool=(start,c,u,d)=>u===null?digitsOf(start.cands[c]).map(x=>[c,x]):UNITS[u].filter(x=>start.cands[x]&bit(d)).map(x=>[x,d]);
// Greedy union of previously certified dependency closures. A requirement is AND; alternative blockers are OR.
function support(alts,marks,masks,w){let need=1n;const clauses=alts.map(a=>{const ids=[];for(let i=0;i<marks.length;i++){charge(w,'supports');if(conflict(marks[i],a))ids.push(i);}assert.ok(ids.length,'missing support');return ids;});
    for(const ids of clauses){let best=null;for(const i of ids){const m=need|masks[i];if(best===null||bits(m)<bits(best))best=m;}need=best;}return need;
}
function options(start,xs,marks,masks,w){let best=null;for(const x of xs){const deps=support(pool(start,x.m[0],x.u,x.m[1]).filter(a=>key(a)!==key(x.m)),marks,masks,w);const n=bits(deps);if(!best||n<best.n||(n===best.n&&baseOrder(x)<baseOrder(best.x)))best={x,deps,n};}return best;}
function trial(start,seed,limit,policy,mode,w,accept){const g=cloneGrid(start),marks=[seed.placements[0]],units=[null],masks=[1n];placeDigit(g,...marks[0]);w.trials++;
    while(true){const ends=inspect(g,w,'propagation');if(ends.length){w.terminals++;for(const contradiction of ends){let p;if(mode==='D'){p=prune(start,{placements:marks.slice(),units:units.slice(),contradiction},w);}else{const mask=support(pool(start,contradiction.cell??-1,contradiction.unit??null,contradiction.digit??0),marks,masks,w);p={placements:marks.filter((_,i)=>mask&one(i)),units:units.filter((_,i)=>mask&one(i)),contradiction};assert.ok(replay(start,p,w),'closure replay failed');}accept(p);}return;}
        if(marks.length>=limit){w.limitStops++;return;}
        const groups=new Map();for(const x of choices(g).sort((a,b)=>baseOrder(a)-baseOrder(b))){const k=key(x.m);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x);}if(!groups.size){w.deadEnds++;return;}
        const order=x=>policy===0?baseOrder(x):policy===1?-baseOrder(x):policy===2?-impact(g,x.m):policy===3?impact(g,x.m):mix((code(x)+Math.imul(policy,0x9e3779b9))|0);
        let selected;
        if(mode==='G'&&policy<4){const ranked=[...groups.values()].map(xs=>options(start,xs,marks,masks,w));const score=y=>policy===0?y.n:policy===1?y.n/(1+impact(g,y.x.m)):policy===2?y.n*4-impact(g,y.x.m):y.n+Number(y.x.u!==null);ranked.sort((a,b)=>score(a)-score(b)||baseOrder(a.x)-baseOrder(b.x));selected=ranked[0];}
        else{const ranked=[...groups.values()].map(xs=>[order(xs[0]),xs]).sort((a,b)=>a[0]-b[0]||baseOrder(a[1][0])-baseOrder(b[1][0]));const xs=ranked[0][1];selected=mode==='D'?{x:xs[0]}:options(start,mode==='F'?[xs[0]]:xs,marks,masks,w);}
        const {x,deps}=selected;marks.push(x.m);units.push(x.u);if(mode!=='D')masks.push(deps|one(marks.length-1));placeDigit(g,...x.m);
    }
}
const frames=p=>count(p)+(p.split?5:2);
const work=cap=>({cap,supportCap:cap*256,propagation:0,replay:0,supports:0,deletions:0,trials:0,terminals:0,limitStops:0,deadEnds:0,accepted:0,exhausted:false,splitTrials:0,splitOptions:0,rootChecks:0,completedSplits:0,qualityChecks:0,qualityMs:0});
function rootState(g,p,w){const h=cloneGrid(g);for(const [i,m] of p.placements.entries()){w.rootChecks++;if(inspect(h,w,'replay').length||h.values[m[0]]||!(h.cands[m[0]]&bit(m[1]))||(i&&!legal(h,m,p.units[i])))return null;placeDigit(h,...m);}w.rootChecks++;return inspect(h,w,'replay').length?null:h;}
function splitOK(g,unit,choices){const [[c,d],[j,e]]=choices;return unit===null?c===j&&d!==e&&!g.values[c]&&g.cands[c]===(bit(d)|bit(e)):d===e&&c!==j&&UNITS[unit].includes(c)&&UNITS[unit].includes(j)&&UNITS[unit].every(x=>g.values[x]!==d&&Boolean(g.cands[x]&bit(d))===(x===c||x===j));}
function splits(g){const xs=[];for(let c=0;c<81;c++)if(popcount(g.cands[c])===2)xs.push({unit:null,choices:digitsOf(g.cands[c]).map(d=>[c,d])});for(const [u,h] of UNITS.entries())for(let d=1;d<=9;d++){const cs=h.filter(c=>g.cands[c]&bit(d));if(cs.length===2)xs.push({unit:u,choices:cs.map(c=>[c,d])});}return xs.map(x=>({...x,score:x.choices.map(m=>impact(g,m))})).sort((a,b)=>Math.min(...b.score)-Math.min(...a.score)||b.score[0]+b.score[1]-a.score[0]-a.score[1]||(a.unit??-1)-(b.unit??-1)||key(a.choices[0])-key(b.choices[0])||key(a.choices[1])-key(b.choices[1]));}
function depth(g,p){let max=0;function trace(t,prior=[],base=0){prior=prior.slice();const dep=alts=>1+Math.max(base,...alts.map(a=>{const found=prior.find(x=>conflict(x.m,a));assert.ok(found);return found.d;}));for(const [i,m] of t.placements.entries()){const d=i?dep(pool(g,m[0],t.units[i],m[1]).filter(a=>key(a)!==key(m))):base;prior.push({m,d});max=Math.max(max,d);}if(t.split){const opts=t.split.branches.map(b=>b.placements[0]),d=dep(pool(g,opts[0][0],t.split.unit,opts[0][1]).filter(a=>!opts.some(m=>key(a)===key(m))));max=Math.max(max,d);for(const b of t.split.branches)trace(b,prior,d+1);}else{const e=t.contradiction;max=Math.max(max,dep(pool(g,e.cell??-1,e.unit??null,e.digit??0)));}}trace(p);return max;}
const stateUsed=w=>w.propagation+w.replay;
const metrics=(g,s,p)=>({...measure(g,s,p),depth:depth(g,p)});
const policies=['C','CS','CSA50','CSA75'];
function integrated(g,s,seed,mode,cap){
    const w=work(cap);const checkpoints={P:seed},stages={};let best=seed;const t0=performance.now();
    const stage=(name,ceil,fn)=>{w.stageCap=ceil;const before={states:stateUsed(w),supports:w.supports};let exhausted=false;const t=performance.now();try{fn();}catch(e){if(e!==STOP)throw e;exhausted=true;}stages[name]={ceiling:ceil,states:stateUsed(w)-before.states,supports:w.supports-before.supports,exhausted,ms:performance.now()-t};checkpoints[name]=best;};
    const split=Boolean(seed.split),limit=(s.forcing?MAX_SINGLES:NET_SINGLES)+1;
    const ccap=!split||mode==='C'?cap:mode==='CSA50'?cap/2:cap*3/4;
    stage('C',ccap,()=>{const p=structuredClone(best),leaves=p.split?p.split.branches:[p],start=p.split?rootState(g,p,w):g;if(!start)return;
        for(let policy=0;policy<12;policy++)for(let j=0;j<leaves.length;j++)trial(start,leaves[j],limit,policy,'C',w,candidate=>{if(candidate.placements.length<leaves[j].placements.length){leaves[j]=candidate;best=p.split?structuredClone(p):candidate;w.accepted++;}});
    });
    if(split&&mode!=='C')stage('S',mode==='CS'?cap:mode==='CSA50'?cap*5/8:cap*7/8,()=>{let changed;do{changed=false;for(let i=best.placements.length-1;i>=1;i--){w.deletions++;const p={...best,placements:best.placements.filter((_,j)=>j!==i),units:best.units.filter((_,j)=>j!==i)};const h=rootState(g,p,w);if(h&&splitOK(h,p.split.unit,p.split.branches.map(b=>b.placements[0]))&&p.split.branches.every(b=>replay(h,b,w))){best=p;w.accepted++;changed=true;}}}while(changed);});
    if(split&&mode.startsWith('CSA'))stage('A',cap,()=>{const p=best,h=rootState(g,p,w);if(!h)return;const opts=splits(h).filter(x=>!(x.unit===p.split.unit&&eq(x.choices,p.split.branches.map(b=>b.placements[0]))));w.splitOptions=opts.length;
        for(const sp of opts.slice(0,48)){w.splitTrials++;assert.ok(splitOK(h,sp.unit,sp.choices));const branches=[];for(const m of sp.choices){let leaf=null;for(const policy of [0,2])trial(h,{placements:[m]},NET_SINGLES+1,policy,'C',w,b=>{if(!leaf||b.placements.length<leaf.placements.length)leaf=b;});if(!leaf)break;branches.push(leaf);}if(branches.length===2){w.completedSplits++;const candidate={placements:p.placements,units:p.units,split:{unit:sp.unit,branches}};if(frames(candidate)<frames(best)){best=candidate;w.accepted++;}}}
    });
    const searchMs=performance.now()-t0;assert.ok(stateUsed(w)<=cap&&w.supports<=cap*256);
    const vt=performance.now();const fallback=!valid(g,s,best);if(fallback)best=seed;const validationMs=performance.now()-vt;
    const qt=performance.now(),base=metrics(g,s,seed);let strict={proof:seed,metrics:base,stage:'P'};const checks={};const cache=new Map([[JSON.stringify(seed),base]]);
    for(const [name,p] of Object.entries(checkpoints)){const key=JSON.stringify(p);let m=cache.get(key);if(!m){m=metrics(g,s,p);cache.set(key,m);}checks[name]=m;if(m.frames<strict.metrics.frames&&['hidden','blockers','depth','peakCoverage'].every(k=>m[k]<=base[k]))strict={proof:p,metrics:m,stage:name};}
    const qualityMs=performance.now()-qt;
    const bt=performance.now();const finalMetrics=metrics(g,s,best);const measurementMs=performance.now()-bt;
    delete w.stageCap;return {proof:best,metrics:finalMetrics,strict,checkpoints,checks,stages,work:w,searchMs,validationMs,qualityMs,measurementMs,fallback};
}
const rows=[];const caps=[512,1024,2048];const configs=caps.flatMap(cap=>policies.map(mode=>[mode,cap]));
for(const sample of samples){const s=sample.originalStep,p=proofOf(sample.simplifiedStep??s),g={values:[...sample.board].map(Number),cands:sample.candidateMasks};assert.ok(valid(g,s,p));const variants={};for(const [mode,cap] of (process.argv.includes('--reverse')?configs.slice().reverse():configs)){variants[mode+cap]=integrated(g,s,p,mode,cap);}
    rows.push({id:sample.id,cohort:sample.cohort,kind:s.forcing?'chain':p.split?'split-net':'linear-net',original:sample.metrics.original.frames,variants});if(rows.length%20===0)console.log('cases',rows.length);
}
mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'cases.jsonl'),rows.map(x=>JSON.stringify(x)).join('\n')+'\n');console.log('PASS',rows.length);
