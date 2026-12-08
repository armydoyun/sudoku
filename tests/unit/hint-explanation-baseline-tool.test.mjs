// 힌트 설명 기준 도구의 안전장치(AICO-05B 05A 후속): write가 실제 기준 구현(Git HEAD·변경 없음)만 받고, --only와 못 쓰며,
// 국소 check/diff가 0개를 비교하고 통과하지 않으며, 전체 check가 사라진 참조 해석 사례도 잡고, 참조 해석 사례의 입력이 그대로인지 본다.
// AICO-05F: Git 상태를 읽지 못하면 쓰지 않고, 기준 구현이 확인한 폴더 밖·추적 안 된 파일을 import하면 쓰지 않으며, 국소 비교도 접두 안의 빠진 사례를 잡는다.
// 기준 지문 파일(tests/fixtures/hint-explanation.baseline.json)은 읽기만 한다 — write의 성공 사례도 임시 파일(--out)에 쓴다.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as api from "../../js/core/hint-explanation.js";
import { REF_CASES } from "../helpers/hint-explanation-corpus.mjs";
import { compareToBaseline, lostIds, snapshotRefCase } from "../helpers/hint-explanation-snapshot.mjs";

const TOOL = new URL("../../tools/hint-explanation-baseline.mjs", import.meta.url).pathname;
const CORE = new URL("../../js/core/", import.meta.url).pathname;
const baseline = JSON.parse(
  fs.readFileSync(new URL("../fixtures/hint-explanation.baseline.json", import.meta.url), "utf8")
);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hint-baseline-tool-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** 도구를 실행해 { code, out } 를 돌려준다(실패도 던지지 않는다) */
const runTool = async (/** @type {string[]} */ ...args) => runToolEnv(process.env, ...args);
/** 환경 변수를 바꿔 도구를 실행한다 @param {NodeJS.ProcessEnv} env @param {string[]} args */
const runToolEnv = async (env, ...args) => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [TOOL, ...args], {
      maxBuffer: 1 << 26,
      env,
    });
    return { code: 0, out: stdout + stderr };
  } catch (error) {
    const e = /** @type {{ code?: number, stdout?: string, stderr?: string }} */ (error);
    return { code: e.code ?? -1, out: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
};

/** js/core를 복사한 임시 Git 저장소(기준 구현 워크트리 흉내). impl 파일 경로와 HEAD를 돌려준다 */
const makeWorktree = (/** @type {string} */ name) => {
  const root = path.join(tmp, name);
  fs.cpSync(CORE, path.join(root, "js/core"), { recursive: true });
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync(
      "git",
      ["-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args],
      {
        encoding: "utf8",
      }
    ).trim();
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "baseline");
  return { root, impl: path.join(root, "js/core/hint-explanation.js"), head: git("rev-parse", "HEAD") };
};

// 느린 실행(코퍼스 전체)은 시험 파일이 시작할 때 함께 띄운다
const good = makeWorktree("good");
const slowWrite = runTool(
  "write",
  "--impl",
  good.impl,
  "--i-am-at-baseline",
  good.head,
  "--out",
  path.join(tmp, "written.json")
);
const slowDiffNone = runTool("diff", "--base", CORE + "hint-explanation.js", "--only", "no-such-case/");

// diff 누락 검출용: 도구·코퍼스·js를 임시 폴더에 복사하고 기준 파일에 지금 코퍼스에 없는 id를 하나씩 더한다(원본 기준 파일은 건드리지 않는다).
// 나머지 사례는 같으므로(기준 구현 = 지금 구현) 누락 검출이 없으면 이 비교는 성공한다.
const LOST = {
  case: "practice/x-wing#99",
  variant: "synthetic/variant/lost-sensitivity",
  ref: "refs/lost-reference",
};
const lostCopy = path.join(tmp, "lost-copy");
for (const dir of ["js", "tools", "tests/helpers"]) {
  fs.cpSync(new URL(`../../${dir}`, import.meta.url), path.join(lostCopy, dir), { recursive: true });
}
fs.copyFileSync(new URL("../../package.json", import.meta.url), path.join(lostCopy, "package.json"));
fs.mkdirSync(path.join(lostCopy, "tests/fixtures"));
const fixtureCopy = (/** @type {string} */ name, /** @type {(json: any) => void} */ edit) => {
  const json = JSON.parse(fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
  edit(json);
  fs.writeFileSync(path.join(lostCopy, "tests/fixtures", name), JSON.stringify(json));
};
fixtureCopy("hint-explanation.baseline.json", json => {
  json.cases[LOST.case] = json.cases["practice/x-wing#0"];
  json.refs[LOST.ref] = json.refs["refs/wing"];
});
fixtureCopy("hint-explanation.variants.json", json => {
  json.cases[LOST.variant] = Object.values(json.cases)[0];
});
const lostTool = (/** @type {string[]} */ ...args) =>
  promisify(execFile)(process.execPath, [path.join(lostCopy, "tools/hint-explanation-baseline.mjs"), ...args], {
    maxBuffer: 1 << 26,
  }).then(
    ({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }),
    (/** @type {{ code?: number, stdout?: string, stderr?: string }} */ e) => ({
      code: e.code ?? -1,
      out: `${e.stdout ?? ""}${e.stderr ?? ""}`,
    })
  );
const lostDiff = (/** @type {string[]} */ ...only) => lostTool("diff", "--base", CORE + "hint-explanation.js", ...only);
const slowLostAll = lostDiff();
const slowLostCase = lostDiff("--only", "practice/x-wing#");
const slowLostVariant = lostDiff("--only", "synthetic/variant/");
const slowLostRef = lostDiff("--only", "refs/");

test("기준 도구 write: 기준 구현이 Git HEAD와 같고 변경이 없으면 쓴다(임시 파일에만 쓰고, 기준 지문 파일과 같은 사례를 만든다)", async () => {
  const { code, out } = await slowWrite;
  assert.equal(code, 0, out);
  const written = JSON.parse(fs.readFileSync(path.join(tmp, "written.json"), "utf8"));
  assert.equal(written.meta.baselineHead, good.head);
  assert.deepEqual(written.cases, baseline.cases);
  assert.deepEqual(written.refs, baseline.refs);
  assert.deepEqual(written.isExpertTechnique, baseline.isExpertTechnique);
});

test("기준 도구 write: --only와 함께 쓰면 거부한다", async () => {
  const { code, out } = await runTool(
    "write",
    "--only",
    "refs/",
    "--impl",
    good.impl,
    "--i-am-at-baseline",
    good.head,
    "--out",
    path.join(tmp, "only.json")
  );
  assert.equal(code, 2, out);
  assert.match(out, /--only와 함께 쓰지 못한다/);
  assert.equal(fs.existsSync(path.join(tmp, "only.json")), false);
});

test("기준 도구 write: 입력 SHA가 그 워크트리의 HEAD가 아니거나 없는 커밋이면 거부한다", async () => {
  const other = path.join(tmp, "other.json");
  const unknown = await runTool("write", "--impl", good.impl, "--i-am-at-baseline", "0".repeat(40), "--out", other);
  assert.equal(unknown.code, 2, unknown.out);
  assert.match(unknown.out, /찾을 수 있는 커밋이 아니다/);
  // 다른 커밋을 HEAD로 둔 워크트리: 입력한 SHA(첫 커밋)와 HEAD가 다르다
  const moved = makeWorktree("moved");
  fs.appendFileSync(moved.impl, "\n// 다음 커밋\n");
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", [
      "-C",
      moved.root,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@t",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ]);
  git("commit", "-q", "-am", "next");
  const stale = await runTool("write", "--impl", moved.impl, "--i-am-at-baseline", moved.head, "--out", other);
  assert.equal(stale.code, 2, stale.out);
  assert.match(stale.out, /HEAD .* 다르다/);
  assert.equal(fs.existsSync(other), false);
});

test("기준 도구 write: 기준 코드 폴더에 변경된 파일이나 추적 안 된 파일이 있으면 거부한다", async () => {
  const other = path.join(tmp, "dirty.json");
  const edited = makeWorktree("edited");
  fs.appendFileSync(edited.impl, "\n// 커밋하지 않은 변경\n");
  const changed = await runTool("write", "--impl", edited.impl, "--i-am-at-baseline", edited.head, "--out", other);
  assert.equal(changed.code, 2, changed.out);
  assert.match(changed.out, /변경·추적 안 된 파일/);
  const extra = makeWorktree("extra");
  fs.writeFileSync(path.join(extra.root, "js/core/explanation-extra.js"), "export {};\n");
  const untracked = await runTool("write", "--impl", extra.impl, "--i-am-at-baseline", extra.head, "--out", other);
  assert.equal(untracked.code, 2, untracked.out);
  assert.match(untracked.out, /변경·추적 안 된 파일/);
  assert.equal(fs.existsSync(other), false);
});

test("기준 도구 write: Git 워크트리가 아니거나 이미 있는 파일에는 쓰지 않는다", async () => {
  const bare = path.join(tmp, "plain/js/core");
  fs.cpSync(CORE, bare, { recursive: true });
  const plain = await runTool(
    "write",
    "--impl",
    path.join(bare, "hint-explanation.js"),
    "--i-am-at-baseline",
    good.head,
    "--out",
    path.join(tmp, "plain.json")
  );
  assert.equal(plain.code, 2, plain.out);
  assert.match(plain.out, /Git 워크트리 안에 있지 않다/);
  // 기본 대상(기준 지문 파일)은 이미 있으므로 --replace 없이는 거부한다. 파일은 바뀌지 않는다
  const before = fs.readFileSync(new URL("../fixtures/hint-explanation.baseline.json", import.meta.url), "utf8");
  const exists = await runTool("write", "--impl", good.impl, "--i-am-at-baseline", good.head);
  assert.equal(exists.code, 2, exists.out);
  assert.match(exists.out, /이미 있다/);
  assert.equal(fs.readFileSync(new URL("../fixtures/hint-explanation.baseline.json", import.meta.url), "utf8"), before);
});

test("기준 도구 diff: --only가 일치하는 사례를 하나도 못 찾으면 실패한다", async () => {
  const { code, out } = await slowDiffNone;
  assert.equal(code, 1, out);
  assert.match(out, /일치하는 사례가 없다/);
});

test("기준 도구 diff: 기준에 있던 설명·민감도·참조 해석 사례가 코퍼스에서 빠지면, 나머지 출력이 모두 같아도 실패한다", async () => {
  const all = await slowLostAll;
  assert.equal(all.code, 1, all.out);
  assert.match(all.out, new RegExp(`^${LOST.case}: 코퍼스에서 사라진 사례$`, "m"));
  assert.match(all.out, new RegExp(`^${LOST.variant}: 코퍼스에서 사라진 민감도 사례$`, "m"));
  assert.match(all.out, new RegExp(`^${LOST.ref}: 코퍼스에서 사라진 참조 해석 사례$`, "m"));
  assert.match(all.out, /다른 사례 0개 · 사라진 사례 3개/);
});

test("기준 도구 diff: --only는 선택한 접두 범위의 누락만 보고 나머지는 그대로 비교한다", async () => {
  const cases = [
    [await slowLostCase, LOST.case, "사라진 사례"],
    [await slowLostVariant, LOST.variant, "사라진 민감도 사례"],
    [await slowLostRef, LOST.ref, "사라진 참조 해석 사례"],
  ];
  for (const [result, id, label] of /** @type {[{ code: number, out: string }, string, string][]} */ (cases)) {
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, new RegExp(`^${id}: 코퍼스에서 ${label}$`, "m"));
    assert.match(result.out, /다른 사례 0개 · 사라진 사례 1개/, `${id}: 접두 밖 누락은 세지 않는다`);
  }
});

test("기준 도구 diff: 누락이 없으면 같은 --only 비교가 통과한다(대조)", async () => {
  const same = await runTool("diff", "--base", CORE + "hint-explanation.js", "--only", "refs/wing");
  assert.equal(same.code, 0, same.out);
  assert.match(same.out, /다른 사례 0개 · 사라진 사례 0개/);
});

test("기준 비교 계약: lostIds는 접두 범위(없으면 전체)의 빠진 id만 돌려준다", () => {
  assert.deepEqual(lostIds(["a/1", "a/2", "b/1"], ["a/1"]), ["a/2", "b/1"]);
  assert.deepEqual(lostIds(["a/1", "a/2", "b/1"], ["a/1"], "a/"), ["a/2"]);
  assert.deepEqual(lostIds(["a/1", "a/2"], ["a/1", "a/2", "c/9"], "a/"), []);
});

test("기준 도구 check: --only가 일치하는 사례를 하나도 못 찾으면 실패한다", async () => {
  const { code, out } = await runTool("check", "--only", "no-such-case/");
  assert.equal(code, 1, out);
  assert.match(out, /일치하는 사례가 없다/);
});

/** 이름이 git인 감싸개: status 명령만 실패시키고 나머지는 진짜 git에 넘긴다 */
const failingStatusPath = () => {
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  const bin = path.join(tmp, "fake-git-bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(
    path.join(bin, "git"),
    `#!/bin/sh\nfor a in "$@"; do [ "$a" = status ] && { echo "fatal: status 실패 흉내" >&2; exit 128; }; done\nexec "${real}" "$@"\n`,
    { mode: 0o755 }
  );
  return `${bin}${path.delimiter}${process.env.PATH}`;
};

test("기준 도구 write: Git 상태 조회가 실패하면 깨끗하다고 보지 않고 거부한다", async () => {
  const other = path.join(tmp, "status-fail.json");
  const result = await runToolEnv(
    { ...process.env, PATH: failingStatusPath() },
    "write",
    "--impl",
    good.impl,
    "--i-am-at-baseline",
    good.head,
    "--out",
    other
  );
  assert.equal(result.code, 2, result.out);
  assert.match(result.out, /Git 상태를 읽지 못했다/);
  assert.equal(fs.existsSync(other), false);
});

test("기준 도구 write: 기준 구현이 확인한 폴더 밖이나 Git이 추적하지 않는(무시된) 파일을 import하면 거부한다", async () => {
  const other = path.join(tmp, "reach.json");
  const commit = (/** @type {string} */ root) =>
    execFileSync("git", [
      "-C",
      root,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@t",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-q",
      "-am",
      "next",
    ]);
  const head = (/** @type {string} */ root) =>
    execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const outside = makeWorktree("outside");
  fs.writeFileSync(path.join(outside.root, "js/outside.js"), "export const outside = 1;\n");
  fs.appendFileSync(outside.impl, '\nexport { outside } from "../outside.js";\n');
  execFileSync("git", ["-C", outside.root, "add", "-A"]);
  commit(outside.root);
  const far = await runTool("write", "--impl", outside.impl, "--i-am-at-baseline", head(outside.root), "--out", other);
  assert.equal(far.code, 2, far.out);
  assert.match(far.out, /확인한 폴더.* 밖 파일을 import한다/);
  const ignored = makeWorktree("ignored");
  fs.writeFileSync(path.join(ignored.root, ".gitignore"), "ignored.js\n");
  fs.writeFileSync(path.join(ignored.root, "js/core/ignored.js"), "export const ignored = 1;\n");
  fs.appendFileSync(ignored.impl, '\nexport { ignored } from "./ignored.js";\n');
  execFileSync("git", ["-C", ignored.root, "add", "-A"]);
  commit(ignored.root);
  const hidden = await runTool(
    "write",
    "--impl",
    ignored.impl,
    "--i-am-at-baseline",
    head(ignored.root),
    "--out",
    other
  );
  assert.equal(hidden.code, 2, hidden.out);
  assert.match(hidden.out, /Git이 추적하지 않는 파일이 있다/);
  assert.equal(fs.existsSync(other), false);
});

test("기준 도구 write --variants: 이미 있는 민감도 기대값 파일에는 --replace 없이 쓰지 않는다", async () => {
  const file = new URL("../fixtures/hint-explanation.variants.json", import.meta.url);
  const before = fs.readFileSync(file, "utf8");
  const exists = await runTool("write", "--variants", "--impl", good.impl, "--i-am-at-baseline", good.head);
  assert.equal(exists.code, 2, exists.out);
  assert.match(exists.out, /이미 있다/);
  assert.equal(fs.readFileSync(file, "utf8"), before);
});

/** 기준 지문에서 now를 만든다(전체 비교용 — 코퍼스를 다시 돌리지 않는다) */
const nowFrom = () => ({
  cases: { ...baseline.cases },
  refs: { ...baseline.refs },
  expert: { ...baseline.isExpertTechnique },
  changed: /** @type {string[]} */ ([]),
});

test("기준 비교 계약: 같으면 문제가 없고, 전체 비교는 사라진 사례와 사라진 참조 해석 사례를 모두 잡는다", () => {
  assert.deepEqual(compareToBaseline(baseline, nowFrom()), []);
  const lostCase = nowFrom();
  const [caseId] = Object.keys(lostCase.cases);
  delete lostCase.cases[caseId];
  assert.deepEqual(compareToBaseline(baseline, lostCase), [`${caseId}: 코퍼스에서 사라진 사례`]);
  const lostRef = nowFrom();
  delete lostRef.refs["refs/wing"];
  assert.deepEqual(compareToBaseline(baseline, lostRef), ["refs/wing: 코퍼스에서 사라진 참조 해석 사례"]);
  const extraRef = nowFrom();
  extraRef.refs["refs/new"] = "0123456789abcdef";
  assert.deepEqual(compareToBaseline(baseline, extraRef), ["refs/new: 기준에 없는 참조 해석 사례"]);
  const changedRef = nowFrom();
  changedRef.refs["refs/wing"] = "0123456789abcdef";
  assert.match(compareToBaseline(baseline, changedRef)[0], /^refs\/wing: 참조 해석 지문 /);
  const changedInput = nowFrom();
  changedInput.changed.push("refs/wing: collectGroups");
  assert.deepEqual(compareToBaseline(baseline, changedInput), ["입력 변경 refs/wing: collectGroups"]);
});

test("기준 비교 계약: 국소 비교(--only)는 나머지 사례를 사라졌다고 하지 않고, 일치 사례가 0개면 실패한다", () => {
  const local = {
    cases: {},
    refs: { "refs/wing": baseline.refs["refs/wing"] },
    expert: baseline.isExpertTechnique,
    changed: [],
  };
  assert.deepEqual(compareToBaseline(baseline, local, "refs/wing"), []);
  const none = { cases: {}, refs: {}, expert: baseline.isExpertTechnique, changed: [] };
  const problems = compareToBaseline(baseline, none, "no-such-case/");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /일치하는 사례가 없다/);
});

test("기준 비교 계약: 국소 비교(--only)도 그 접두로 시작하는 기준 사례·참조 사례가 빠지면 잡는다", () => {
  const prefix = "practice/x-wing#";
  const ids = Object.keys(baseline.cases).filter(id => id.startsWith(prefix));
  assert.ok(ids.length >= 2, prefix);
  const partial = {
    cases: Object.fromEntries(ids.slice(1).map(id => [id, baseline.cases[id]])),
    refs: {},
    expert: baseline.isExpertTechnique,
    changed: [],
  };
  assert.deepEqual(compareToBaseline(baseline, partial, prefix), [`${ids[0]}: 코퍼스에서 사라진 사례`]);
  const refIds = Object.keys(baseline.refs).filter(id => id.startsWith("refs/this-"));
  assert.ok(refIds.length >= 2);
  const partialRefs = {
    cases: {},
    refs: Object.fromEntries(refIds.slice(1).map(id => [id, baseline.refs[id]])),
    expert: baseline.isExpertTechnique,
    changed: [],
  };
  assert.deepEqual(compareToBaseline(baseline, partialRefs, "refs/this-"), [
    `${refIds[0]}: 코퍼스에서 사라진 참조 해석 사례`,
  ]);
});

test("참조 해석 전용 사례: 호출 전후로 입력(visual)이 바뀌지 않는다 — 바뀌면 호출 이름을 남긴다", () => {
  for (const item of REF_CASES) {
    /** @type {string[]} */
    const touched = [];
    snapshotRefCase(api, item, touched);
    assert.deepEqual(touched, [], item.id);
  }
  const item = structuredClone(REF_CASES[0]);
  const mutating = {
    ...api,
    collectGroups: (/** @type {import("../../js/core/logic/step.js").Visual} */ visual) => {
      visual.cells.push({ cell: 0, role: "pivot" });
      return api.collectGroups(visual);
    },
  };
  /** @type {string[]} */
  const touched = [];
  snapshotRefCase(mutating, item, touched);
  assert.deepEqual(touched, ["collectGroups", "parseHintRefs(text, visual)", "parseHintRefs(text)"]);
});
