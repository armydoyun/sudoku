// 힌트 설명 기준 도구의 안전장치(AICO-05B 05A 후속): write가 실제 기준 구현(Git HEAD·변경 없음)만 받고, --only와 못 쓰며,
// 국소 check/diff가 0개를 비교하고 통과하지 않으며, 전체 check가 사라진 참조 해석 사례도 잡고, 참조 해석 사례의 입력이 그대로인지 본다.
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
import { compareToBaseline, snapshotRefCase } from "../helpers/hint-explanation-snapshot.mjs";

const TOOL = new URL("../../tools/hint-explanation-baseline.mjs", import.meta.url).pathname;
const CORE = new URL("../../js/core/", import.meta.url).pathname;
const baseline = JSON.parse(
  fs.readFileSync(new URL("../fixtures/hint-explanation.baseline.json", import.meta.url), "utf8")
);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hint-baseline-tool-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** 도구를 실행해 { code, out } 를 돌려준다(실패도 던지지 않는다) */
const runTool = async (/** @type {string[]} */ ...args) => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [TOOL, ...args], { maxBuffer: 1 << 26 });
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
