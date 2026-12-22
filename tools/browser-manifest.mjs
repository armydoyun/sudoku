// CI 브라우저 그룹을 전체 시험 명령의 glob과 대조한다.
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export function loadBrowserGroups() {
  const groups = JSON.parse(readFileSync(new URL("./browser-groups.json", import.meta.url), "utf8"));
  const groupNames = Object.keys(groups);
  const discovered = new Set(globSync("tests/browser/*.test.mjs", { cwd: root }));
  const assigned = new Set();

  if (groupNames.length === 0) throw new Error("No browser test groups");
  for (const [name, files] of Object.entries(groups)) {
    if (!Array.isArray(files) || files.length === 0) throw new Error(`Empty or invalid browser group: ${name}`);
    for (const file of files) {
      const path = `tests/browser/${file}`;
      if (!discovered.has(path)) throw new Error(`Unknown browser test in ${name}: ${file}`);
      if (assigned.has(path)) throw new Error(`Duplicate browser test in ${name}: ${file}`);
      assigned.add(path);
    }
  }

  const missing = [...discovered].filter(path => !assigned.has(path)).sort();
  if (missing.length > 0) throw new Error(`Unassigned browser tests: ${missing.join(", ")}`);
  return groups;
}
