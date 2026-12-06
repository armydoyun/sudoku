import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import http from "node:http";
import { chromium } from "playwright";
import { build } from "../work/browser-app/tools/build.mjs";
import {serializeGame} from "../../../js/core/game.js";
import {fixtureGame,forcingFixtures} from "../../../tests/helpers/forcing-hints.mjs";
import {launchOptions} from "../../../tests/helpers/browser.mjs";

const fixtures=[
 forcingFixtures.find(f=>f.step.forcing&&f.fullFrames===11),
 forcingFixtures.find(f=>f.step.forcingNet&&!f.step.forcingNet.split),
 forcingFixtures.find(f=>f.step.forcingNet?.split),
];
const all=JSON.parse(readFileSync(new URL("../work/samples.json",import.meta.url)));
const {outFile}=await build({outFile:new URL("../work/instrumented.html",import.meta.url).pathname});
const html=readFileSync(outFile);
const server=http.createServer((req,res)=>{
 if(req.url!=="/index.html") return res.writeHead(404).end();
 res.writeHead(200,{"Content-Type":"text/html","Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp"}).end(html);
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch(launchOptions(chromium));
const rows=[];
const count=Number(process.argv[2]??12);
const caseLimit=Number(process.argv[3]??fixtures.length);
const output = new URL("../work/" + (process.argv[4] ?? "browser-raw.json"), import.meta.url);
try{
 for(const [i,fixture] of fixtures.slice(0,caseLimit).entries()){
  const expected=all.find(f=>f.id===fixture.id);
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await ctx.addInitScript(saved=>{
   localStorage.setItem("sudoku.current",JSON.stringify(saved));
   localStorage.setItem("sudoku.settings",JSON.stringify({pad:"show",simplifyForcingHints:false}));
   globalThis.Worker=class extends globalThis.Worker{
    constructor(...args){
     super(...args);
     this.addEventListener("message",e=>{
      const p=globalThis.__probeUi;
      if(p && e.data.id===p.workerID){
       p.received=performance.now();
       p.worker=e.data.trace;
      }
     });
    }
    postMessage(message){
     const p=globalThis.__probeUi;
     if(p && message.task==="nextStep"){
      p.workerID=message.id;
      p.sent=performance.now();
     }
     return super.postMessage(message);
    }
   };
  },serializeGame(fixtureGame(fixture)));
  const page=await ctx.newPage();
  page.on("pageerror",error=>console.error(error));
  await page.goto("http://127.0.0.1:"+server.address().port+"/index.html");
  assert.equal(await page.evaluate(()=>crossOriginIsolated),true);
  await page.locator("#continue-game").click();
  const sample=beta=>page.evaluate(async beta=>{
   const card=document.querySelector("#hint-card"), step=document.querySelector("#hint-step");
   const p=(globalThis.__probeUi={beta,start:performance.now()});
   await new Promise((resolve,reject)=>{
    const poll=new MutationObserver(()=>{
     if(card.hidden) return;
     poll.disconnect();
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
      clearTimeout(timeout);
      p.end=performance.now(); resolve();
     }));
    });
    const timeout=setTimeout(()=>{poll.disconnect();reject(new Error("no rendered G"));},20000);
    poll.observe(card,{attributes:true,attributeFilter:["hidden"]});
    step.click();
   });
   const result={
    frames:Number(document.querySelector("#hint-dots").textContent.split("/").at(-1)),
    total:p.end-p.start, search:p.worker.stages.search, optimizer:p.worker.stages.optimize??0,
    worker:p.worker.end-p.worker.start, send:p.worker.start-(performance.timeOrigin+p.sent),
    receive:performance.timeOrigin+p.received-p.worker.end, roundtrip:p.received-p.sent,
    transit:p.received-p.sent-(p.worker.end-p.worker.start),
    apply:p.apply, explain:p.explain, draw:p.draw, overlay:p.overlay, renderBoard:p.renderBoard, layout:p.layout,
    firstUpdate:p.updated-p.start, raf:p.end-p.updated,
    synchronousRequest:p.sent-p.start,
   };
   document.querySelector('button[aria-label="힌트 닫기"]').click();
   delete globalThis.__probeUi;
   return result;
  },beta);
  for(let repeat=-3;repeat<count;repeat++){
   const order=(repeat+i)%2 ? ["control","toggle"] : ["toggle","control"];
   for (const mode of order){
    const pair=[];
    for(const slot of (repeat+i)%2 ? [1,0] : [0,1]){
     const beta=mode==="toggle"&&slot===1;
     const actual=await sample(beta);
     assert.equal(actual.frames,beta?expected.after:expected.before);
     pair[slot]=actual;
    }
    if(repeat>=0) rows.push({mode,id:fixture.id,pair});
   }
  }
  await ctx.close();
 }
} finally {await browser.close();server.close();}
writeFileSync(output,JSON.stringify(rows));
const summarize=list=>{
 const a=list.slice().sort((a,b)=>a-b),n=a.length;
 const q=p=>Number(a[Math.ceil(n*p)-1].toFixed(2));
 return {median:q(.5),p95:q(.95),max:q(1)};
};
for(const mode of ["toggle","control"]){
 const selected=rows.filter(r=>r.mode===mode);
 for (const part of ["all",...fixtures.slice(0,caseLimit).map(f=>f.id)]){
  const group=selected.filter(r=>part==="all"||part===r.id), metrics={};
  for(const field of ["total","firstUpdate","search","optimizer","worker","send","receive","transit","roundtrip","apply","explain","draw","overlay","renderBoard","layout","raf","synchronousRequest"]){
   metrics[field]={a:summarize(group.map(r=>r.pair[0][field])),b:summarize(group.map(r=>r.pair[1][field])),
    delta:summarize(group.map(r=>r.pair[1][field]-r.pair[0][field]))};
  }
  console.log(JSON.stringify({mode,part,n:group.length,browser:browser.version(),metrics}));
 }
}
