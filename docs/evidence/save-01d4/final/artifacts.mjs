// Run after build, build:pages and build:d4, at repository root.
import console from "node:console";
import { candidate } from "../../../../tests/browser/helpers/r3-pages.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const script = html => html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
const names = ["deploy", "deploy-pages", "deploy-d4"];
const outputs = names.map(name => [name, readFileSync(name + "/index.html", "utf8")]);
for (const id of ["off", "on", "rollback"]) {
  const release = await candidate(id, id === "on");
  outputs.push([id, release["index.html"].toString()]);
  console.log(id + "/sw.js", sha(release["sw.js"]));
}
for (const [name, html] of outputs) {
  const code = script(html);
  assert.ok(code.length > 300000);
  assert.doesNotMatch(code, /window\.test|\btest[A-Z]\w*|__d4|__native:/);
  if (name === "deploy" || name === "deploy-pages")
    assert.doesNotMatch(
      code,
      /indexedDB|sudoku\.save(Authority|Transition)|migration-source|sudoku-release|save-switch-confirm/
    );
  console.log(name + "/index.html", sha(html), "inline", sha(code));
}
assert.equal(script(outputs[0][1]), script(outputs[1][1]));
console.log("deploy-pages/sw.js", sha(readFileSync("deploy-pages/sw.js")));
