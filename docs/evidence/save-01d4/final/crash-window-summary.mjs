// Summarise crash-window.ndjson (written by tests/compat/d4-crash-window.mjs) per group and delay.
//   node docs/evidence/save-01d4/final/crash-window-summary.mjs [file]
// Excluded samples are listed separately and never counted in the survival columns.
import fs from "node:fs";
import path from "node:path";
import { argv, stdout } from "node:process";
import { fileURLToPath } from "node:url";

const file = argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "crash-window.ndjson");
const rows = fs
  .readFileSync(file, "utf8")
  .split("\n")
  .filter(Boolean)
  .map(line => JSON.parse(line));
const out = [];
const key = r => `${r.group}:${r.delay}`;
const groups = new Map();
for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);

out.push(
  "| group | delay s | valid/total | kill ms (min-max) | G kept | marker kept | DB kept | head cell 5 | restart |"
);
out.push("|---|---:|---:|---:|---:|---:|---:|---:|---|");
for (const [, list] of groups) {
  const ok = list.filter(r => !r.excluded);
  const { group, delay } = list[0];
  const kills = ok.map(r => r.ms.kill);
  const count = f => `${ok.filter(f).length}/${ok.length}`;
  const restart = [...new Set(ok.map(r => `${r.restart.screen}${r.restart.reason ? ":" + r.restart.reason : ""}`))]
    .map(
      s => `${s}×${ok.filter(r => `${r.restart.screen}${r.restart.reason ? ":" + r.restart.reason : ""}` === s).length}`
    )
    .join(", ");
  out.push(
    group === "idb"
      ? `| idb | ${delay} | ${ok.length}/${list.length} | ${Math.min(...kills)}-${Math.max(...kills)} | ${count(r => r.after.g)} | ${count(r => r.after.m)} | ${count(r => r.after.names.includes("sudoku.save") && r.after.headSame)} | ${count(r => r.after.headCell === "5")} | ${restart} |`
      : `| ls | ${delay} | ${ok.length}/${list.length} | ${Math.min(...kills)}-${Math.max(...kills)} | input 5 kept ${count(r => r.after.inputSurvived)} | reverted to seed ${count(r => r.after.seedRawSurvived)} | - | - | ${restart} |`
  );
}
out.push("");
out.push("Per sample (idb: G M | head cell | restart writes; ls: cell after restart):");
for (const r of rows) {
  if (r.excluded) {
    out.push(`- ${r.group} ${r.delay}s #${r.rep}: EXCLUDED at ${r.stage}: ${r.error}`);
    continue;
  }
  out.push(
    r.group === "idb"
      ? `- idb ${r.delay}s #${r.rep}: kill ${r.ms.kill}ms (switch→confirm ${r.ms.switchToConfirm}ms) G=${r.after.g} M=${r.after.m} headCell=${r.after.headCell} headSame=${r.after.headSame} sourceSame=${r.after.sourceSame} lsCell=${r.after.lsCell} → ${r.restart.screen}/${r.restart.reason} writes=[${r.restart.writes}]`
      : `- ls ${r.delay}s #${r.rep}: kill ${r.ms.kill}ms cell=${r.after.lsCell} seedRaw=${r.after.seedRawSurvived} → ${r.restart.screen} writes=[${r.restart.writes}]`
  );
}
stdout.write(out.join("\n") + "\n");
