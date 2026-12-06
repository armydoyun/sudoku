import { readFileSync } from "node:fs";
import { profileSimplify } from "../work/app/js/core/logic/affected-units.js";

const all = JSON.parse(readFileSync(new URL("../work/samples.json", import.meta.url)));
for (const cohort of ["baseline", "holdout"]) {
  let n = 0, affected = 0, max = 0;
  for (const s of all.filter(s => s.cohort === cohort)) {
    const p = profileSimplify(s.grid, s.step).profile.deletion;
    n += p.placeCalls;
    affected += p.dirtyUnits;
    max = Math.max(max, p.dirtyMax);
  }
  console.log({ cohort, n, scannedByFull: n * 27, affected, average: affected / n, max,
    potentialUnitsSaved: 1 - affected / (n * 27) });
}
