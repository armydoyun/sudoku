import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {fixtureGame,forcingFixtures} from '../../../tests/helpers/forcing-hints.mjs';
import {findNextStep,hintGrid} from '../../../js/core/hint.js';
import {checkForcingEvidence,checkPreservation} from '../../../tests/helpers/forcing-evidence.mjs';
import {simplifyForcingProof} from '../../../js/core/logic/forcing-proof.js';
const {results} = JSON.parse(readFileSync('/workspace/work/holdout-final.json'));
const samples = [];
for(const f of [...forcingFixtures.map(f=>({...f,cohort:'baseline'})), ...results.map(f=>({...f,id:f.source+':'+f.line,values:f.board,cands:f.notes,cohort:'holdout'}))]){
 const game=fixtureGame(f);
 const grid=hintGrid(game);
 assert.deepEqual(grid.cands,f.cands);
 const off=findNextStep(game);
 assert.equal(off.kind,'next');
 if(f.step) assert.deepEqual(off.scene.step,f.step);
 else assert.equal(off.scene.step.technique,f.technique);
 const {step}=off.scene;
 const out=simplifyForcingProof(grid,step);
 checkPreservation(step,out.step);
 const before=checkForcingEvidence(off.scene,game.board);
 const after=checkForcingEvidence({cands:grid.cands,step:out.step},game.board);
 assert.equal(before.full, f.fullFrames??f.off.full);
 if(f.on) assert.equal(after.full,f.on.full);
 samples.push({id:f.id,cohort:f.cohort,puzzle:f.puzzle,family:f.family,grid,step,optimized:out.step,expected:out.status,before:before.full,after:after.full, game:{board:game.board,notes:game.notes,puzzle:game.puzzle,solution:game.solution}});
}
writeFileSync(new URL("../work/samples.json", import.meta.url),JSON.stringify(samples));
console.log('Verified current G on',samples.length,'saved candidate snapshots');
