// CI 행렬과 실행 파일을 같은 목록에서 만든다. 전체 시험 명령의 glob과 대조한다.
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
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

const group = process.argv[2];
if (group === "--matrix") {
  console.log(JSON.stringify(groupNames));
} else {
  if (!Object.hasOwn(groups, group)) throw new Error(`Unknown browser group: ${group}`);
  const files = groups[group].map(file => `tests/browser/${file}`);
  const result = spawnSync(process.execPath, ["--test", ...files], { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
