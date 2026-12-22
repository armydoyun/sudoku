import { resolve } from "node:path";
import { run } from "node:test";
import { tap } from "node:test/reporters";
import { fileURLToPath } from "node:url";
import { loadBrowserGroups } from "./browser-manifest.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { BROWSER_FILE: filename, BROWSER_TEST_NAME: name = "" } = process.env;
const groups = loadBrowserGroups();

if (!Object.values(groups).some(files => files.includes(filename))) {
  console.error("BROWSER_FILE must be a filename from tools/browser-groups.json.");
  process.exitCode = 1;
} else {
  const file = resolve(root, "tests/browser", filename);
  const testNamePatterns = name ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) : undefined;
  // Node 22 can finish a zero-match run before an async setup hook finishes.
  const tests = run({ files: [file], cwd: root, testNamePatterns, forceExit: Boolean(testNamePatterns) });
  let fileSummary;
  let runSummary;

  async function* recordSummaries(events) {
    for await (const event of events) {
      if (event.type === "test:summary") {
        if (event.data.file === file) fileSummary = event.data;
        if (event.data.file === undefined) runSummary = event.data;
      }
      yield event;
    }
  }

  for await (const line of tap(recordSummaries(tests))) {
    process.stdout.write(line);
  }

  // An unmatched filter can produce a passing file wrapper in the overall summary.
  if (!runSummary?.success || fileSummary?.success === false) {
    process.exitCode = 1;
  } else if (!fileSummary?.counts.passed) {
    console.error("No runnable browser tests matched. Check the exact name and whether the tests are skipped or TODO.");
    process.exitCode = 1;
  }
}
