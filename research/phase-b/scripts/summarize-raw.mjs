import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync(new URL("../measurements/" + name, import.meta.url), "utf8"));
const summarize = (values, digits = 4) => {
  const sorted = values.slice().sort((a,b)=>a-b);
  const q = p => Number(sorted[Math.ceil(sorted.length*p)-1].toFixed(digits));
  return { n:values.length, median:q(0.5), p95:q(0.95), max:q(1) };
};
const core = read("microbench-raw.json");
const speed = read("speed-raw.json");
const chrome = read("browser-raw.json");
assert.equal(core.length,1650);
assert.equal(speed.length,1650);
assert.equal(chrome.length,72);
const report = { core:{}, speed:{}, browser:{} };
for(const cohort of ["baseline","holdout"]) {
  const times = core.filter(r=>r.cohort===cohort);
  const trials = speed.filter(r=>r.cohort===cohort);
  const fieldNames = Object.keys(times[0]).filter(key=>typeof times[0][key]==="number"&&key!=="rep");
  report.core[cohort]=Object.fromEntries(fieldNames.map(key=>[key,summarize(times.map(r=>r[key]))]));
  report.speed[cohort]=Object.fromEntries(["product","memo","one"].map(key=>[key,summarize(trials.map(r=>r[key]))]));
}
for(const mode of ["toggle","control"]) {
  const pairs = chrome.filter(r=>r.mode===mode).map(r=>r.pair);
  assert.equal(pairs.length,36);
  report.browser[mode]=Object.fromEntries(Object.keys(pairs[0][0]).filter(k=>k!=="frames").map(k=>[k,{
    a:summarize(pairs.map(([a])=>a[k]), 2),
    b:summarize(pairs.map(([,b])=>b[k]), 2),
    delta:summarize(pairs.map(([a,b])=>b[k]-a[k]), 2),
  }]));
}
console.log(JSON.stringify(report,null,2));
