import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const literalName = "정확한 이름 [1]+ (a/b) $.*";
const fixture = mkdtempSync(join(tmpdir(), "sudoku-browser-diagnostic-"));
mkdirSync(join(fixture, "tools"));
mkdirSync(join(fixture, "tests/browser"), { recursive: true });

for (const file of ["browser-diagnostic.mjs", "browser-manifest.mjs"]) {
  copyFileSync(new URL(`../../tools/${file}`, import.meta.url), join(fixture, "tools", file));
}
writeFileSync(
  join(fixture, "tools/browser-groups.json"),
  JSON.stringify({ fixture: ["sample.test.mjs", "failure.test.mjs", "async-setup.test.mjs"] })
);
writeFileSync(
  join(fixture, "tests/browser/sample.test.mjs"),
  `import { describe, test } from "node:test";
test(${JSON.stringify(literalName)}, () => {});
test(${JSON.stringify(`${literalName} suffix`)}, () => {});
describe("그룹", () => {
  test("하위 시험", () => {});
  test("건너뜀", { skip: true }, () => {});
  test("미완료", { todo: true }, () => {});
});
`
);
writeFileSync(
  join(fixture, "tests/browser/async-setup.test.mjs"),
  `import { after, before, test } from "node:test";
let handle;
before(async () => {
  await new Promise(resolve => setTimeout(resolve, 30));
  handle = setInterval(() => {}, 60_000);
});
after(() => clearInterval(handle));
test("real test", () => {});
`
);
writeFileSync(
  join(fixture, "tests/browser/failure.test.mjs"),
  `import { test } from "node:test";
test("failure", () => { throw new Error("fixture failure"); });
const controller = new AbortController();
test("cancelled", { signal: controller.signal }, async () => {
  controller.abort(new Error("fixture cancelled"));
});
test("timeout", { timeout: 30 }, async () => {
  await new Promise(resolve => setTimeout(resolve, 80));
});
`
);
test.after(() => rmSync(fixture, { recursive: true, force: true }));

function diagnostic(file, name) {
  const env = { ...process.env, BROWSER_FILE: file, BROWSER_TEST_NAME: name };
  // Launch the diagnostic as a standalone process, like the workflow step.
  delete env.NODE_TEST_CONTEXT;
  if (name === undefined) delete env.BROWSER_TEST_NAME;
  const result = spawnSync(process.execPath, ["tools/browser-diagnostic.mjs"], {
    cwd: fixture,
    env,
    encoding: "utf8",
    timeout: 10_000,
    shell: false,
  });
  assert.ifError(result.error);
  return result;
}

test("browser diagnostic accepts only manifest basenames", () => {
  for (const file of [
    "",
    "missing.test.mjs",
    "../browser/sample.test.mjs",
    join(fixture, "tests/browser/sample.test.mjs"),
    "*.test.mjs",
    "--test-only",
    "sample.test.mjs; exit 0",
  ]) {
    const result = diagnostic(file);
    assert.equal(result.status, 1, JSON.stringify(file));
    assert.match(result.stderr, /BROWSER_FILE must be a filename/);
    assert.equal(result.stdout, "");
  }
});

test("browser diagnostic selects a whole file, an exact literal name, or a qualified nested name", () => {
  const whole = diagnostic("sample.test.mjs");
  assert.equal(whole.status, 0, whole.stderr);
  assert.match(whole.stdout, /^# pass 3$/m);

  const exact = diagnostic("sample.test.mjs", literalName);
  assert.equal(exact.status, 0, exact.stderr);
  assert.ok(exact.stdout.includes(`ok 1 - ${literalName}\n`), exact.stdout);
  assert.doesNotMatch(exact.stdout, /suffix|하위 시험/);
  assert.match(exact.stdout, /^# pass 1$/m);

  const nested = diagnostic("sample.test.mjs", "그룹 하위 시험");
  assert.equal(nested.status, 0, nested.stderr);
  assert.match(nested.stdout, /ok 1 - 하위 시험/);
  assert.match(nested.stdout, /^# pass 1$/m);
});

test("browser diagnostic fails when no runnable test matches", () => {
  for (const name of ["없는 시험", ".*", " ; exit 0", ` ${literalName}`, "그룹 건너뜀", "그룹 미완료"]) {
    const result = diagnostic("sample.test.mjs", name);
    assert.equal(result.status, 1, name);
    assert.match(result.stderr, /No runnable browser tests matched/);
  }
  const asyncSetup = diagnostic("async-setup.test.mjs", "missing");
  assert.equal(asyncSetup.status, 1);
  assert.match(asyncSetup.stderr, /No runnable browser tests matched/);
});

test("browser diagnostic propagates failures, cancellation and timeouts", () => {
  for (const [name, detail] of [
    ["failure", /fixture failure/],
    ["cancelled", /fixture cancelled/],
    ["timeout", /testTimeoutFailure/],
  ]) {
    const result = diagnostic("failure.test.mjs", name);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, detail);
    assert.doesNotMatch(result.stderr, /No runnable browser tests matched/);
  }
});
