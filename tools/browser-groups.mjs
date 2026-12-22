// 검증된 목록에서 CI 행렬과 실행 파일을 만든다.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadBrowserGroups } from "./browser-manifest.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const groups = loadBrowserGroups();
const groupNames = Object.keys(groups);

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
