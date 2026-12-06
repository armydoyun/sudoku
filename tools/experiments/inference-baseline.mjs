// Reproduce baseline comparison in a checked-out repository with Node >=22.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createGrid, isFilled, isBroken } from '../../js/core/logic/grid.js';
import { nextStep, applyStep } from '../../js/core/logic/index.js';
import { nextTeachingStep, ALL_TECHNIQUES } from '../../js/core/logic/extended.js';
import { solve } from '../../js/core/sudoku.js';
const fixtures = JSON.parse(readFileSync(new URL('./phase2-snapshots.json', import.meta.url), 'utf8'));
const extra = [
    ['hardest-1','850002400720000009004000000000107002305000900040000000000080070017000000000036040'],
    ['hardest-4','000570030100000020700023400000080004007004000490000605042000300000700900001800000'],
    ['hardest-5','700152300000000920000300000100004708000000060000000000009000506040907000800006010'],
    ['hardest-7','100034080000800500004060021018000000300102006000000810520070900006009000090640002'],
    ['hardest-8','000920000006803000190070006230040100001000700008030029700080091000507200000064000'],
    ['hardest-9','060504030100090008000000000900050006040602070700040005000000000400080001050203040'],
    ['hardest-10','700000400020070080003008079900500300060020090001097006000300900030040060009001035'],
    ['top95-1','400000805030000000000700000020000060000080400000010000000603070500200000104000000'],
    ['top95-2','520006000000000701300000000000400800600000050000000000041800000000030020008700000'],
    ['top95-3','600000803040700000000000000000504070300200000106000000020000050000080600000010000'],
    ['top95-4','480300000000000071020000000705000060000200800000000000001076000300000400000050000'],
    ['top95-5','000014000030000200070000000000900030601000000000000080200000104000050600000708000'],
    ['top95-6','000000520080400000030009000501000600200700000000300000600010000000000704000000030'],
    ['top95-8','052400000000070100000000000000802000300000600090500000106030000000000089700000000'],
    ['top95-10','092300000000080100000000000107040000000000065800000000060502000400000700000900000']
];
const puzzles = [...fixtures.map(f => [f.name, f.puzzle]), ...extra];
assert.equal(new Set(puzzles.map(([,p]) => p)).size, 29);
const run = (board, answer, find) => {
    const g=createGrid(board), at=performance.now(); let steps=0, last='limit';
    for (;steps<400&&!isFilled(g)&&!isBroken(g);steps++) {
        const found=find(g); if(!found){last='stalled';break;}
        for(const [c,d] of found.step.placements)assert.equal(answer[c],d);
        for(const [c,d] of found.step.eliminations)assert.notEqual(answer[c],d);
        const before=g.values.join()+g.cands.join();applyStep(g,found.step);assert.notEqual(before,g.values.join()+g.cands.join());
    }
    if(isFilled(g)){assert.deepEqual(g.values,answer);last='solved';} else if(isBroken(g))last='broken';
    return {status:last,steps,ms:performance.now()-at,board:g.values.join(''),masks:g.cands.map(m=>m.toString(16).padStart(3,'0')).join('')};
};
if(!process.argv.includes('--compare-only'))for(const [name,p] of puzzles){const b=[...p].map(Number),{count,solution}=solve(b,{limit:2});assert.equal(count,1);console.log(JSON.stringify({name,basic:run(b,solution,nextStep),full:run(b,solution,nextTeachingStep)}));}
// Compare with phase2 output. For each non-forcing technique, only the first matching step is sampled.
const file = process.argv.find(x => x.startsWith('--phase2='))?.slice(9);
if(file){const rows=readFileSync(file,'utf8').trim().split('\n').map(x=>JSON.parse(x));for(const row of rows.filter(r=>r.scope==='basic'&&r.config==='als4+gg'&&r.results.length)){
    const f=fixtures.find(x=>x.name===row.fixture),g={values:[...f.board].map(Number),cands:f.masks.match(/.{3}/g).map(x=>parseInt(x,16))};
    const keys=new Set(row.results.map(p=>[p.cell,p.digit,Number(p.truth)].join(':'))),eff=s=>[...s.placements.map(([c,d])=>[c,d,1].join(':')),...s.eliminations.map(([c,d])=>[c,d,0].join(':'))];
    const first=nextTeachingStep(g),hit=new Set(),techniques=[];
    for(const t of ALL_TECHNIQUES){if(['forcing-chain','forcing-net'].includes(t.id))continue;const s=t.find(g,e=>eff(e).some(x=>keys.has(x)));if(!s)continue;const matches=eff(s).filter(x=>keys.has(x));if(matches.length){matches.forEach(k=>hit.add(k));techniques.push({id:t.id,matches});}}
    console.log(JSON.stringify({name:f.name,first:first?.technique.id,firstEffects:first?eff(first.step):[],firstOverlap:first?eff(first.step).filter(x=>keys.has(x)):[],matched:hit.size,total:keys.size,techniques}));
}}
