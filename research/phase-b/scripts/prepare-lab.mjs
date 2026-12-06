import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = new URL("../../../", import.meta.url);
const scratch = new URL("../work/", import.meta.url);
const legacy = new URL("../legacy/tools/experiments/", import.meta.url);
const sources = ["js", "css", "assets", "tools", "tests", "index.html", "hint-preview.html"];
for (const name of ["app", "browser-app"]) {
  const clone = new URL(name + "/", scratch);
  mkdirSync(clone, { recursive: true });
  for (const source of sources) cpSync(new URL(source, repo), new URL(source, clone), { recursive: true });
}
const experiments = new URL("app/tools/experiments/", scratch);
cpSync(legacy, experiments, { recursive: true });
for (const name of ["instrument.py", "instrument-browser.py", "make-speed-probes.py"]) {
  execFileSync("python3", [fileURLToPath(new URL(name, import.meta.url))], { stdio: "inherit" });
}
const probe = new URL("app/js/core/logic/forcing-proof.js", scratch);
const dirty = readFileSync(probe, "utf8").replace("ALL, UNITS, bit", "ALL, UNITS, CELL_UNITS, bit")
  .replace('const placeDigit = watch("place", putDigit);', `const placeDigit = watch("place", (g,c,d) => {
  if (profile && phase === "deletion") {
    let units = 0;
    for(const u of CELL_UNITS[c]) units |= 1<<u;
    const mask=bit(d);
    for(const p of PEERS[c]) if(g.cands[p]&mask) for(const u of CELL_UNITS[p]) units |= 1<<u;
    let n=0;
    for(;units;units&=units-1) n++;
    counts().dirtyUnits=(counts().dirtyUnits??0)+n;
    counts().dirtyMax=Math.max(counts().dirtyMax??0,n);
  }
  return putDigit(g,c,d);
});`);
writeFileSync(new URL("app/js/core/logic/affected-units.js", scratch), dirty);
if (!existsSync(new URL("samples.json", scratch))) console.log("Use verify-archive.mjs to load saved samples into work/.");
