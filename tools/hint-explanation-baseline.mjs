// 힌트 설명 기준 출력(AICO-05A A2). 코퍼스(tests/helpers/hint-explanation-corpus.mjs)의 모든 사례에서 공개 API 5개의 출력을 정규 직렬화해
// 지문(tests/fixtures/hint-explanation.baseline.json)과 비교하고, 원문을 내보내거나 두 구현을 직접 비교한다. 절차는 docs/AICO_05_CORPUS.md.
//   node tools/hint-explanation-baseline.mjs check  [--impl <hint-explanation.js>] [--only <id 앞부분>]
//   node tools/hint-explanation-baseline.mjs diff   --base <기준 hint-explanation.js> [--impl <…>] [--only <id 앞부분>]
//   node tools/hint-explanation-baseline.mjs dump   <폴더> [--impl <…>] [--only <id 앞부분>]   (사례마다 원문 JSON 한 파일 → diff -r)
//   node tools/hint-explanation-baseline.mjs coverage                                       (해법·원천·분기 coverage 표, markdown)
//   node tools/hint-explanation-baseline.mjs write  --impl <기준 SHA 워크트리의 hint-explanation.js> --i-am-at-baseline <SHA> [--variants] [--out <파일>]
// check·diff·dump는 코퍼스 사례·참조 해석 사례와 함께 민감도 사례(tests/helpers/hint-explanation-variants.mjs, 기대값 hint-explanation.variants.json)도 본다.
// write는 기준 SHA의 코드로 기대값을 처음 만들 때만 쓴다. 실패를 고치려고 기대값을 다시 쓰지 않는다(AGENTS·설계서 §4 05A A2).
//   - --impl이 있는 Git 워크트리의 HEAD가 SHA와 같고 그 코드 폴더(impl이 있는 폴더)에 변경·추적 안 된 파일이 없어야 한다. 입력 SHA를 적기만 하지 않는다.
//     impl이 정적 import로 닿는 파일은 모두 그 폴더 안의 Git 추적 파일이어야 한다. Git 명령이 실패하면(상태를 모르면) 쓰지 않는다.
//   - --only와 함께 쓰지 못한다(일부 사례로 기준을 만들지 않는다). --out은 다른 파일에 써서 도구를 확인할 때만 쓴다(기본은 기준 지문 파일).
//   - --variants는 민감도 사례의 기대값(hint-explanation.variants.json)을 같은 안전장치로 만든다.
// check·diff는 --only가 일치한 사례를 하나도 못 찾으면 실패한다(기준 지문·민감도 기대값에 그 접두로 시작하는 id가 없으면 코퍼스를 만들기 전에).
// check·diff 모두 --only 비교도 그 접두로 시작하는 기준 사례·민감도 사례·참조 사례가 지금 코퍼스에서 빠졌으면 실패한다(--only가 없으면 전체 범위).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REF_CASES, buildCorpus } from "../tests/helpers/hint-explanation-corpus.mjs";
import {
  PARTS,
  compareToBaseline,
  computePrints,
  diffValues,
  lostIds,
  snapshotCase,
  snapshotRefCase,
} from "../tests/helpers/hint-explanation-snapshot.mjs";
import { buildVariants, computeVariantPrints } from "../tests/helpers/hint-explanation-variants.mjs";
import { ALL_TECHNIQUES } from "../js/core/logic/extended.js";
import { SUMMARY } from "../js/core/glossary.js";

const FIXTURE = new URL("../tests/fixtures/hint-explanation.baseline.json", import.meta.url);
const VARIANT_FIXTURE = new URL("../tests/fixtures/hint-explanation.variants.json", import.meta.url);
const args = process.argv.slice(2);
const command = args[0];
const option = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = option("--only");
const load = async (/** @type {string | undefined} */ file) =>
  file ? import(pathToFileURL(path.resolve(file)).href) : import("../js/core/hint-explanation.js");

/**
 * 기준 지문 파일의 형식. cases·refs의 값: "해법 종류 장면수(explainStep,full,brief,default) 지문×7(PARTS 순서)"
 * @typedef {{ meta: Record<string, unknown>, isExpertTechnique: Record<string, boolean>, refs: Record<string, string>, cases: Record<string, string> }} Baseline
 */

const currentPrints = async (/** @type {string | undefined} */ impl) => computePrints(await load(impl), { only });

const readBaseline = () => /** @type {Baseline} */ (JSON.parse(fs.readFileSync(FIXTURE, "utf8")));
/** @returns {{ meta: Record<string, unknown>, cases: Record<string, string> }} */
const readVariants = () => JSON.parse(fs.readFileSync(VARIANT_FIXTURE, "utf8"));

// --only가 기준 지문·민감도 기대값의 어느 id와도 맞지 않으면 코퍼스를 만들기 전에 실패한다(0개 비교는 통과가 아니다).
// 코퍼스의 id는 기준 지문과 같아야 하므로(unit/hint-explanation-equivalence) 기준에 없는 접두는 비교할 사례도 없다.
if (only !== undefined && (command === "check" || command === "diff")) {
  const known = [
    ...Object.keys(readBaseline().cases),
    ...Object.keys(readBaseline().refs),
    ...Object.keys(readVariants().cases),
  ];
  if (!known.some(id => id.startsWith(only))) {
    console.log(`--only ${only}: 일치하는 사례가 없다(0개를 비교한 것은 통과가 아니다)`);
    process.exit(1);
  }
}

if (command === "write") {
  const sha = option("--i-am-at-baseline");
  const impl = option("--impl");
  if (!sha || !impl) {
    console.error("write는 --impl <기준 워크트리의 js/core/hint-explanation.js> --i-am-at-baseline <SHA>가 필요하다");
    process.exit(2);
  }
  if (only !== undefined) {
    console.error("write는 --only와 함께 쓰지 못한다(일부 사례로 기준을 만들지 않는다)");
    process.exit(2);
  }
  const out = option("--out");
  const variants = args.includes("--variants");
  const target = out ? path.resolve(out) : fileURLToPath(variants ? VARIANT_FIXTURE : FIXTURE);
  if (fs.existsSync(target) && !args.includes("--replace")) {
    console.error(
      "기준 지문이 이미 있다. 실패를 고치려고 다시 쓰지 않는다(새 기준이 정말 필요하면 조율자 승인 뒤 --replace)"
    );
    process.exit(2);
  }
  const head = verifyBaselineWorktree(path.resolve(impl), sha);
  const started = performance.now();
  if (variants) {
    const made = computeVariantPrints(await load(impl), buildCorpus().cases);
    if (made.changed.length) {
      console.error("입력이 바뀐 사례가 있다:", made.changed);
      process.exit(1);
    }
    const fixture = {
      meta: {
        baseline: sha,
        baselineHead: head,
        made: "node tools/hint-explanation-baseline.mjs write --variants --impl <기준 워크트리>/js/core/hint-explanation.js",
        policy:
          "tests/helpers/hint-explanation-variants.mjs의 민감도 사례(실제 사례 + 변이 하나, kind synthetic) — 지문 형식은 hint-explanation.baseline.json과 같다",
        parts: PARTS.join(" "),
        cases: Object.keys(made.cases).length,
      },
      cases: made.cases,
    };
    fs.writeFileSync(target, `${JSON.stringify(fixture, null, 2)}\n`);
    console.log(
      `민감도 기대값 ${Object.keys(made.cases).length}개 · ${Math.round(performance.now() - started)}ms · ${fs.statSync(target).size} B → ${target}`
    );
    process.exit(0);
  }
  const now = await currentPrints(impl);
  if (now.changed.length) {
    console.error("입력이 바뀐 사례가 있다:", now.changed);
    process.exit(1);
  }
  /** @type {Baseline} */
  const baseline = {
    meta: {
      baseline: sha,
      baselineHead: head,
      made: "node tools/hint-explanation-baseline.mjs write --impl <기준 워크트리>/js/core/hint-explanation.js",
      policy:
        "docs/AICO_05_CORPUS.md — 정규 직렬화(키 삽입 순서·undefined·Map 순서·참조) 후 부분마다 SHA-256 앞 16자리",
      parts: PARTS.join(" "),
      cases: Object.keys(now.cases).length,
      refs: Object.keys(now.refs).length,
    },
    isExpertTechnique: now.expert,
    refs: now.refs,
    cases: now.cases,
  };
  fs.writeFileSync(target, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(
    `기준 지문 ${Object.keys(now.cases).length}개 · ${Math.round(performance.now() - started)}ms · ${fs.statSync(target).size} B → ${target}`
  );
} else if (command === "check") {
  const started = performance.now();
  const baseline = readBaseline();
  const expected = readVariants();
  const api = await load(option("--impl"));
  const now = computePrints(api, { only });
  const variants = computeVariantPrints(api, now.corpus, { only });
  const problems = compareToBaseline(
    { ...baseline, cases: { ...baseline.cases, ...expected.cases } },
    { ...now, cases: { ...now.cases, ...variants.cases }, changed: [...now.changed, ...variants.changed] },
    only
  );
  console.log(
    `사례 ${Object.keys(now.cases).length}개 · 참조 ${Object.keys(now.refs).length}개 · 민감도 ${Object.keys(variants.cases).length}개 · ${Math.round(performance.now() - started)}ms`
  );
  if (problems.length) {
    console.log(problems.slice(0, 50).join("\n"));
    console.log(
      `차이 ${problems.length}개. 원문: node tools/hint-explanation-baseline.mjs diff --base <기준 워크트리>/js/core/hint-explanation.js --only <id>`
    );
    process.exit(1);
  }
  console.log("기준과 같다");
} else if (command === "diff") {
  const basePath = option("--base");
  if (!basePath) {
    console.error("diff는 --base <기준 워크트리의 js/core/hint-explanation.js>가 필요하다");
    process.exit(2);
  }
  const base = await load(basePath);
  const head = await load(option("--impl"));
  const { cases: corpus } = buildCorpus();
  const cases = [...corpus, ...buildVariants(corpus)];
  let differ = 0;
  let total = 0;
  for (const item of cases) {
    if (only && !item.id.startsWith(only)) continue;
    total += 1;
    const a = snapshotCase(base, item);
    const b = snapshotCase(head, item);
    const lines = diffValues(a.parts, b.parts, "", [], 30);
    if (a.inputChanged.join() !== b.inputChanged.join())
      lines.push(`입력 변경 기준 ${a.inputChanged} · 지금 ${b.inputChanged}`);
    if (!lines.length) continue;
    differ += 1;
    console.log(`\n## ${item.id} (${item.technique}, ${item.kind}, ${item.source})`);
    console.log(lines.join("\n"));
  }
  let refTotal = 0;
  for (const item of REF_CASES) {
    if (only && !item.id.startsWith(only)) continue;
    refTotal += 1;
    /** @type {string[]} */
    const baseTouched = [];
    /** @type {string[]} */
    const headTouched = [];
    const lines = diffValues(snapshotRefCase(base, item, baseTouched), snapshotRefCase(head, item, headTouched));
    if (baseTouched.join() !== headTouched.join()) lines.push(`입력 변경 기준 ${baseTouched} · 지금 ${headTouched}`);
    if (lines.length) {
      differ += 1;
      console.log(`\n## ${item.id}\n${lines.join("\n")}`);
    }
  }
  // 이미 만든 corpus·variants·REF_CASES의 id만 쓴다(코퍼스를 더 만들지 않는다). 기준에 있던 사례가 빠졌으면 나머지가 같아도 실패한다.
  const lost = [
    ...lostIds(
      Object.keys(readBaseline().cases),
      corpus.map(item => item.id),
      only
    ).map(id => `${id}: 코퍼스에서 사라진 사례`),
    ...lostIds(
      Object.keys(readVariants().cases),
      cases.map(item => item.id),
      only
    ).map(id => `${id}: 코퍼스에서 사라진 민감도 사례`),
    ...lostIds(
      Object.keys(readBaseline().refs),
      REF_CASES.map(item => item.id),
      only
    ).map(id => `${id}: 코퍼스에서 사라진 참조 해석 사례`),
  ];
  if (lost.length) console.log(`\n${lost.join("\n")}`);
  console.log(
    `\n비교 ${total}개 사례(민감도 포함, +참조 ${refTotal}) · 다른 사례 ${differ}개 · 사라진 사례 ${lost.length}개`
  );
  if (only && !total && !refTotal) {
    console.log(`--only ${only}: 일치하는 사례가 없다(0개를 비교한 것은 통과가 아니다)`);
    process.exit(1);
  }
  process.exit(differ || lost.length ? 1 : 0);
} else if (command === "dump") {
  const dir = args[1];
  if (!dir || dir.startsWith("--")) {
    console.error("dump <폴더>");
    process.exit(2);
  }
  const api = await load(option("--impl"));
  const { cases: corpus } = buildCorpus();
  const cases = [...corpus, ...buildVariants(corpus)];
  fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  for (const item of cases) {
    if (only && !item.id.startsWith(only)) continue;
    const snap = snapshotCase(api, item);
    const file = path.join(dir, `${item.id.replace(/[^\w.#@-]+/g, "_")}.json`);
    fs.writeFileSync(
      file,
      `${JSON.stringify({ id: item.id, inputChanged: snap.inputChanged, ...snap.parts }, null, 1)}\n`
    );
    n += 1;
  }
  for (const item of REF_CASES) {
    if (only && !item.id.startsWith(only)) continue;
    fs.writeFileSync(
      path.join(dir, `${item.id.replace(/[^\w.#@-]+/g, "_")}.json`),
      `${JSON.stringify(snapshotRefCase(api, item), null, 1)}\n`
    );
    n += 1;
  }
  console.log(`${dir}: ${n}개 파일`);
} else if (command === "coverage") {
  const api = await load(option("--impl"));
  console.log(coverageReport(api));
} else {
  console.error("명령: check | diff | dump | coverage | write (머리 주석 참고)");
  process.exit(2);
}

/**
 * write의 안전장치: 기준 구현이 정말 그 SHA의 Git 코드인지 확인하고 HEAD 전체 SHA를 돌려준다.
 * impl이 Git 워크트리 안의 추적 파일이고, 워크트리 HEAD가 SHA와 같고, impl이 있는 폴더에 변경·추적 안 된 파일이 없어야 한다.
 * impl이 정적 import로 닿는 파일(전이)도 모두 그 폴더 안의 추적 파일이어야 한다 — 확인한 폴더 밖 코드가 출력을 바꾸지 않게.
 * Git 명령이 실패하면(상태를 알 수 없으면) 깨끗하다고 보지 않고 거부한다.
 * @param {string} impl 절대 경로 @param {string} sha
 */
function verifyBaselineWorktree(impl, sha) {
  const fail = (/** @type {string} */ why) => {
    console.error(`write 거부: ${why}`);
    process.exit(2);
  };
  const git = (/** @type {string[]} */ ...gitArgs) => {
    try {
      return execFileSync("git", ["-C", path.dirname(impl), ...gitArgs], { encoding: "utf8", stdio: "pipe" }).trim();
    } catch {
      return undefined;
    }
  };
  if (!fs.existsSync(impl)) fail(`${impl}가 없다`);
  const root = git("rev-parse", "--show-toplevel");
  if (root === undefined) fail(`${impl}가 Git 워크트리 안에 있지 않다`);
  if (git("ls-files", "--error-unmatch", "--", impl) === undefined) fail(`${impl}가 Git이 추적하는 파일이 아니다`);
  const head = git("rev-parse", "HEAD");
  if (head === undefined) fail("그 워크트리의 HEAD를 읽지 못했다(Git 명령 실패)");
  const want = git("rev-parse", "--verify", "--quiet", `${sha}^{commit}`);
  if (want === undefined) fail(`${sha}는 그 워크트리에서 찾을 수 있는 커밋이 아니다`);
  if (head !== want) fail(`그 워크트리의 HEAD ${head}가 --i-am-at-baseline ${sha}(${want})와 다르다`);
  const folder = path.dirname(impl);
  const reach = importClosure(impl);
  const outside = reach.filter(file => path.relative(folder, file).startsWith(".."));
  if (outside.length) fail(`기준 구현이 확인한 폴더(${folder}) 밖 파일을 import한다:\n${outside.join("\n")}`);
  if (git("ls-files", "--error-unmatch", "--", ...reach) === undefined)
    fail("기준 구현이 import하는 파일 중 Git이 추적하지 않는 파일이 있다");
  const dirty = git("status", "--porcelain", "--untracked-files=all", "--", ".");
  if (dirty === undefined) fail("기준 코드 폴더의 Git 상태를 읽지 못했다(Git 명령 실패 — 깨끗한지 알 수 없다)");
  if (dirty) fail(`기준 코드 폴더에 변경·추적 안 된 파일이 있다:\n${dirty}`);
  return /** @type {string} */ (head);
}

/**
 * 파일이 정적 import(`import … from "./…"`, `export … from "./…"`)로 닿는 상대 경로 파일 전부(자기 포함, 절대 경로).
 * 동적 import·패키지 이름은 따라가지 않는다(설명 코드는 둘 다 쓰지 않는다 — unit/hint-explanation-equivalence의 경계 시험).
 * @param {string} entry
 */
function importClosure(entry) {
  const seen = new Set([entry]);
  const queue = [entry];
  while (queue.length) {
    const file = /** @type {string} */ (queue.pop());
    if (!fs.existsSync(file)) continue;
    const source = fs.readFileSync(file, "utf8");
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\b[^;]*?from\s+"(\.[^"]+)"/gm)) {
      const next = path.resolve(path.dirname(file), spec);
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return [...seen];
}

/**
 * coverage 표(markdown): 해법별 사례 수(종류별), 원천, 분기. 분기는 단계 자료(Step 필드)와 출력 글로 분류한다 —
 * 설명 코드를 다시 구현하지 않고, 어떤 갈래에 닿았는지만 표시한다.
 * @param {any} api
 */
function coverageReport(api) {
  const { cases, sources, merged } = buildCorpus();
  /** @type {Map<string, Record<string, number>>} */
  const byTechnique = new Map(ALL_TECHNIQUES.map(t => [t.id, { real: 0, artificial: 0, synthetic: 0 }]));
  /** @type {Map<string, { real: number, other: number, examples: string[] }>} */
  const branches = new Map();
  const hit = (/** @type {string} */ name, /** @type {any} */ item) => {
    const b = branches.get(name) ?? { real: 0, other: 0, examples: [] };
    branches.set(name, b);
    if (item.kind === "real") b.real += 1;
    else b.other += 1;
    if (b.examples.length < 2) b.examples.push(item.id);
  };
  for (const item of cases) {
    const row = byTechnique.get(item.technique) ?? { real: 0, artificial: 0, synthetic: 0 };
    byTechnique.set(item.technique, row);
    row[item.kind] += 1;
    const { step } = item.scene;
    const full = /** @type {any} */ (safe(() => api.explainStepForDetail(item.scene, item.board, "full")));
    const base = /** @type {any} */ (safe(() => api.explainStep(item.scene, item.board)));
    const brief = /** @type {any} */ (safe(() => api.explainStepForDetail(item.scene, item.board, "brief")));
    if (!Array.isArray(full) || !Array.isArray(brief)) {
      hit("오류: 설명 호출이 던짐(기존 오류 계약)", item);
      continue;
    }
    // 자세히 dispatch(lessonOf 순서): kite → petals → forcing → forcingNet → skLoop → chain → nodes → 해법 → 기본 두 장면
    const route =
      step.technique === "skyscraper" || step.technique === "two-string-kite"
        ? "kite"
        : step.petals
          ? "petals"
          : step.forcing
            ? "forcing"
            : step.forcingNet
              ? "forcingNet"
              : step.skLoop
                ? "skLoop"
                : step.chain
                  ? "chain"
                  : step.nodes
                    ? "nodes"
                    : Object.hasOwn(SUMMARY, step.technique) || ALL_TECHNIQUES.some(t => t.id === step.technique)
                      ? "해법별"
                      : "기본 두 장면(등록 안 된 id)";
    hit(`자세히 dispatch: ${route}`, item);
    if (full.length === base.length + 1) hit("자세히: 전문가·확장 체인 도입 장면", item);
    const briefText = brief[0].text;
    hit(
      briefText === SUMMARY[step.technique]
        ? "요약 첫 장면: SUMMARY[해법] (규칙 분기 없음·guard 실패)"
        : SUMMARY[step.technique] === undefined && briefText === base[0].text
          ? "요약 첫 장면: SUMMARY 없음 → 자세히 첫 장면 글"
          : "요약 첫 장면: briefRule 규칙 글",
      item
    );
    if (step.forcing) hit(`니시오 모순: ${"cell" in step.forcing.contradiction ? "칸" : "단위"}`, item);
    if (step.forcingNet) {
      const proof = step.forcingNet;
      if ("contradiction" in proof) hit(`강제 네트 직접 모순: ${"cell" in proof.contradiction ? "칸" : "단위"}`, item);
      else {
        hit(`강제 네트 분기: ${proof.split.unit === null ? "칸(두 후보)" : "단위(두 자리)"}`, item);
        const [a, b] = proof.split.branches.map((/** @type {any} */ br) => JSON.stringify(br.contradiction));
        hit(`강제 네트 분기 결과: ${a === b ? "같은 모순" : "다른 모순"}`, item);
      }
    }
    if (step.skLoop)
      hit(`SK 루프 예시 장면: ${full.some(f => f.text.startsWith("예를 들어")) ? "있음" : "없음"}`, item);
    if (step.petals) hit("데스 블로섬 꽃잎", item);
    if (step.chain) hit(`단일 노드 사슬(${step.technique})`, item);
    if (step.nodes) hit(`묶음 노드 사슬(${step.technique})`, item);
    if (step.technique === "simple-colors")
      hit(
        `단순 색칠 요약: ${/한 그룹 안에 같은 단위로 부딪히는/.test(briefText) ? "wrap(같은 그룹 충돌)" : "trap(두 그룹이 보는 칸)"}`,
        item
      );
    if (step.technique === "3d-medusa")
      hit(
        `3D Medusa 요약: ${/그룹이 맞으면/.test(briefText) ? "wrap 두 후보 충돌" : /후보가 모두 막혀요/.test(briefText) ? "wrap 빈칸" : /어느 경우에도 빠져요/.test(briefText) ? "trap" : "SUMMARY(guard 실패)"}`,
        item
      );
    if (step.technique === "naked-single")
      hit(`네이키드 싱글 요약: ${/이미 제외된/.test(briefText) ? "앞에서 지운 후보 있음" : "놓인 숫자만"}`, item);
    if (step.technique === "hidden-single")
      hit(
        `히든 싱글 요약: ${/후보에서 .* 빠져 있어요/.test(briefText) ? "앞에서 지운 후보로 막힌 칸 있음" : "놓인 숫자만"}`,
        item
      );
    const frames = [...full, ...brief];
    if (frames.some(f => "examples" in f)) hit("선택 필드: examples(가상 배치)", item);
    if (frames.some(f => "part" in f)) hit("선택 필드: part(구간)", item);
    if (frames.some(f => f.visual.cells.some((/** @type {any} */ m) => "group" in m))) hit("선택 필드: 칸 group", item);
    if (frames.some(f => f.visual.cands.some((/** @type {any} */ m) => "group" in m)))
      hit("선택 필드: 후보 group", item);
    if (frames.some(f => f.visual.units.some((/** @type {any} */ m) => "group" in m)))
      hit("선택 필드: 단위 group", item);
    if (frames.some(f => f.visual.cells.some((/** @type {any} */ m) => m.faint)))
      hit("선택 필드: 옅은 칸(faint)", item);
    if (frames.some(f => f.visual.links.some((/** @type {any} */ m) => m.faint)))
      hit("선택 필드: 옅은 링크(faint)", item);
    for (const role of ["blocked", "assumed-in", "assumed-out", "a", "b"])
      if (frames.some(f => f.visual.cands.some((/** @type {any} */ m) => m.role === role)))
        hit(`후보 역할: ${role}`, item);
  }
  const lines = [];
  lines.push("| 해법 | 실제 | 시험 격자 | 합성 |", "| --- | --- | --- | --- |");
  for (const [id, row] of byTechnique) lines.push(`| \`${id}\` | ${row.real} | ${row.artificial} | ${row.synthetic} |`);
  const missing = ALL_TECHNIQUES.filter(t => !byTechnique.get(t.id)?.real).map(t => t.id);
  lines.push("", `실제 사례가 없는 등록 해법: ${missing.length ? missing.join(", ") : "없음"}`, "");
  lines.push("| 원천 | 사례 | 같은 입력이라 뺀 수 |", "| --- | --- | --- |");
  for (const s of sources) lines.push(`| ${s.source} | ${s.made} | ${s.duplicates} |`);
  lines.push("", "같은 입력이라 합친 기존 시험 사례:", ...merged.map(m => `- \`${m.id}\` = \`${m.of}\``), "");
  lines.push("| 분기 | 실제 | 그 밖 | 예 |", "| --- | --- | --- | --- |");
  for (const [name, b] of [...branches].sort(([a], [z]) => a.localeCompare(z)))
    lines.push(`| ${name} | ${b.real} | ${b.other} | ${b.examples.map(e => `\`${e}\``).join(" ")} |`);
  lines.push(
    "",
    `사례 ${cases.length}개(실제 ${cases.filter(c => c.kind === "real").length}) · 참조 해석 사례 ${REF_CASES.length}개`
  );
  return lines.join("\n");
}

function safe(/** @type {() => unknown} */ call) {
  try {
    return call();
  } catch {
    return null;
  }
}
