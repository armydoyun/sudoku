// 모듈 의존 계약(AICO-07C). 07A/07B 실측으로 확인한 최소 규칙만 지킨다 — 간선 수·노드 수·export 목록은 고정하지 않는다.
// 실제 트리는 tools/module-graph.mjs로 한 번 읽고(loadRepo), 같은 검사 함수가 작은 합성 그래프에서 위반 유형마다 걸리는지도 본다.
// 근거: docs/AICO_07_BASELINE.md §2·§7, docs/AICO_07_RESULT.md §3. 이미 다른 시험이 지키는 것은 여기서 다시 단언하지 않는다
// (미해결·외부·진입점 목록·esbuild 대조 = module-graph.test, 순환 세 파일의 초기화 = ui-module-init.test, core 순수성 = eslint,
// explanation 내부 → 공개 파일 역방향 = hint-explanation-equivalence.test). 그 시험의 facade 검사는 `from` 구문 글자만 보므로,
// 여기서는 AST로 푼 실제 경로로 side-effect import·다른 core 파일의 재노출 우회까지 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import ts from "typescript";
import { analyze, layerOf, loadRepo, RUNTIME_KINDS } from "../../tools/module-graph.mjs";

const BUNDLE = "js/bundle.js";
/** 비공개 검증 build의 진입점(SAVE-01D4)과 그 페이지 가지의 저장 시작. 공개 진입점과 같은 Worker 규칙을 지킨다 */
const BUNDLE_D4 = "js/bundle-d4.js";
const STARTUP_D4 = "js/startup-d4.js";
const HANDOFF = "js/app/startup-handoff.js";
/**
 * 비공개 검증 build에만 있어야 하는 저장 시작·IDB·전환·복구 모듈(SAVE-01D4 §11 Q2·Q7). 공개 진입점(main.js·bundle.js)의 실행 도달 범위에
 * 하나라도 들어오면 위반이다 — 공개 번들에 IDB·migration 코드가 끌려 들어가지 않게 import 그래프에서 먼저 막는다(번들 문자열 검사는 save-public)
 */
const PRIVATE_ONLY = [
  STARTUP_D4,
  "js/app/save-entry.js",
  "js/app/save-startup.js",
  "js/app/save-transition.js",
  "js/app/save-migration.js",
  "js/app/save-authority.js",
  "js/app/save-exact.js",
  "js/app/save-review.js",
  "js/ui/save-review.js",
  "js/app/save-head.js",
  "js/app/idb-store.js",
  "js/app/save-recovery.js",
  "js/app/save-switch.js",
  "js/ui/save-switch.js",
];
const ENTRY_BUNDLES = [BUNDLE, BUNDLE_D4];
const MAIN = "js/main.js";
/** 공개 진입점의 페이지 가지가 거치는 저장 잠금(SAVE-02) */
const START = "js/start.js";
const PREVIEW = "js/hint-preview/main.js";
const WORKER = "js/workers/generate.js";
const CLIENT = "js/app/generate-client.js";
const TASKS = "js/workers/tasks.js";
const FACADE = "js/core/hint-explanation.js";
const ASSEMBLER = "js/ui/game.js";

/**
 * 계층별로 실행 간선(정적 + 리터럴 동적)이 갈 수 있는 계층. 타입 전용 JSDoc 참조와 Worker 주소는 ESM 간선이 아니라 따로 본다.
 * ui→app은 서비스 관계(Worker 요청·시계·설정·링크·UI 선호값 저장)라 허용한다 — 판 저장 소유권(K5)은 session이 지키고 이 표가 다루지 않는다.
 * (root)는 조립자 main.js 기준이고, bundle.js는 아래에서 따로 본다. hint-preview는 개발용 견본이라 app·workers를 쓰지 않는다.
 */
const ALLOWED = {
  core: ["core"],
  input: ["input"],
  workers: ["core", "workers"],
  app: ["core", "input", "app"],
  ui: ["core", "input", "app", "ui"],
  "hint-preview": ["core", "ui", "hint-preview"],
  "(root)": ["core", "input", "app", "ui"],
};
/** 좁은 예외: Worker를 쓸 수 없을 때 같은 작업을 메인 스레드에서 돌리는 fallback(K6). 이 쌍 하나만 app→workers다 */
const FALLBACK = `${CLIENT}\0${TASKS}`;

const isPlay = f => /^js\/ui\/play-[^/]+\.js$/.test(f);
const isExplanation = f => f.startsWith("js/core/explanation/");

/** 진입점(bundle*.js)의 리터럴 import()가 `if (typeof document === "undefined")`의 어느 가지에 있는지: Worker 가지 = then, 페이지 = else */
const bundleBranches = (text, file = BUNDLE) => {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2023, true, ts.ScriptKind.JS);
  const out = [];
  const visit = node => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      let branch = "무조건";
      for (let n = node; n.parent; n = n.parent)
        if (
          ts.isIfStatement(n.parent) &&
          n.parent.expression.getText(sf).replace(/\s+/g, " ") === 'typeof document === "undefined"'
        ) {
          branch = n === n.parent.thenStatement ? "worker" : "page";
          break;
        }
      out.push(`${branch}:${path.posix.join("js", node.arguments[0].text)}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out.sort();
};

/**
 * 계약 위반 목록(빈 배열이면 통과). 각 줄은 "유형: 내용".
 * @param {{ result: ReturnType<typeof analyze>, files: Record<string, string> }} graph
 */
const contractViolations = ({ result, files }) => {
  const out = [];
  const v = (kind, msg) => out.push(`${kind}: ${msg}`);
  const isRuntime = e => Object.keys(e.kinds).some(k => RUNTIME_KINDS.has(k));
  const nodes = Object.keys(result.views.static.fanIn);

  // 1. 순환: 정적·실행(동적 포함) 보기 모두 0. 자기 루프도 순환이다. 타입 전용 순환(all 보기)은 실행과 무관해 보지 않는다
  for (const view of ["static", "runtime"])
    for (const c of result.views[view].cyclic) v("cycle", `${view} ${c.join(" · ")}`);

  // 2. 풀리지 않는 참조·외부 의존·진입점 문제는 누락 없이 위반이다(오프라인 원칙: 외부 모듈 0)
  for (const u of result.unresolved) v("unresolved", `${u.from}:${u.line} ${u.spec} — ${u.why}`);
  for (const e of result.external) v("external", `${e.from}:${e.line} ${e.spec}`);
  for (const m of result.missingEntries) v("entry", `${m.file}(${m.via}) — ${m.why}`);
  // 리터럴이 아닌 참조는 분석할 수 없어 금지 — 예외는 배포본의 Blob Worker(new Worker(sourceUrl)) 하나
  for (const n of result.nonliteral)
    if (!(n.from === CLIENT && n.kind === "worker-nonliteral")) v("nonliteral", `${n.from}:${n.line} ${n.detail}`);
  // 동적 import는 진입점(bundle.js · bundle-d4.js)의 조건부 진입에만(순환을 동적 import로 숨기지 않는다). Worker 주소는 generate-client → workers/generate 하나
  for (const r of result.refs) {
    if (r.kind === "dynamic" && !ENTRY_BUNDLES.includes(r.from))
      v("dynamic", `${r.from}:${r.line} import("${r.spec}")`);
    if (r.kind === "worker-url" && !(r.from === CLIENT && r.to === WORKER))
      v("worker", `${r.from}:${r.line} new Worker(${r.spec})`);
  }

  // 3. 계층 방향(실행 간선)
  for (const n of nodes) if (!(layerOf(n) in ALLOWED)) v("layer", `${n} — 알 수 없는 계층(계약을 먼저 정한다)`);
  for (const e of result.edges.filter(isRuntime)) {
    const [a, b] = [layerOf(e.from), layerOf(e.to)];
    const pair = `${e.from} → ${e.to}`;
    if (ENTRY_BUNDLES.includes(e.from)) continue; // 아래 4에서 본다
    if (b === "hint-preview" && a !== "hint-preview") v("layer", `${pair} — 제품이 개발용 견본을 가져옴`);
    else if (b === "(root)") v("layer", `${pair} — 진입점·조립자를 다른 모듈이 가져옴`);
    else if (!(ALLOWED[a] ?? []).includes(b) && `${e.from}\0${e.to}` !== FALLBACK) v("layer", `${pair} (${a} → ${b})`);
    // 공개 facade: core/explanation/*은 hint-explanation.js와 가족끼리만 가져온다(재노출 우회 포함)
    if (isExplanation(e.to) && !isExplanation(e.from) && e.from !== FACADE) v("facade", `${pair} — facade 우회`);
    // 조립자: play-*는 ui/game.js(mountGame)와 play-* 서로만, ui/game.js는 main.js만 가져온다
    if (isPlay(e.to) && !isPlay(e.from) && e.from !== ASSEMBLER)
      v("assembly", `${pair} — play-*를 조립자 밖에서 가져옴`);
    if (e.to === ASSEMBLER && e.from !== MAIN) v("assembly", `${pair} — 조립자를 main.js 밖에서 가져옴`);
  }

  // 4. 진입점: generate-client만 정적으로(WORKER_SOURCE_GLOBAL), document 유무로 Worker/페이지를 조건부 동적 진입.
  //    공개 bundle.js의 페이지 가지는 저장 잠금(start.js) 뒤 main.js, 비공개 bundle-d4.js는 저장 시작(startup-d4) 뒤 main.js — Worker 가지는 둘 다 생성기만
  const expectedBranches = {
    [BUNDLE]: `page:${MAIN}, page:${START}, worker:${WORKER}`,
    [BUNDLE_D4]: `page:${MAIN}, page:${STARTUP_D4}, worker:${WORKER}`,
  };
  for (const file of ENTRY_BUNDLES) {
    if (files[file] === undefined) continue;
    const fromBundle = result.edges.filter(e => e.from === file);
    const staticTo = fromBundle.filter(e => !e.kinds.dynamic && isRuntime(e)).map(e => e.to);
    if (staticTo.join() !== CLIENT) v("bundle", `${file} 정적 대상 [${staticTo.join(", ")}] — ${CLIENT} 하나여야 함`);
    const branches = bundleBranches(files[file], file).join(", ");
    if (branches !== expectedBranches[file]) v("bundle", `${file} 조건부 동적 진입 [${branches}]`);
  }
  // 저장 시작 모듈은 비공개 진입점만 가져온다
  for (const e of result.edges.filter(isRuntime))
    if (e.to === STARTUP_D4 && e.from !== BUNDLE_D4)
      v("layer", `${e.from} → ${e.to} — 비공개 저장 시작을 진입점 밖에서 가져옴`);

  // 5. 진입점 의도(실행 도달 범위): 우회 경로(허용된 간선을 여러 번 거쳐 닿는 곳)까지 본다
  const reach = file => result.reaches.find(r => r.file === file);
  const expect = (file, ok, why) => {
    const r = reach(file);
    if (!r) return v("entry", `${file} — 진입점 도달 범위 없음`);
    for (const f of r.runtime.files) if (!ok(f)) v("entry", `${file} → ${f} — ${why}`);
  };
  expect(
    MAIN,
    f => f !== WORKER && f !== BUNDLE && layerOf(f) !== "hint-preview",
    "페이지에 Worker 진입점·견본이 섞임"
  );
  expect(PREVIEW, f => ["core", "ui", "hint-preview"].includes(layerOf(f)), "견본이 app·workers·조립자를 불러옴");
  expect(WORKER, f => ["core", "workers"].includes(layerOf(f)), "Worker 맥락에 화면·앱 코드가 섞임");
  for (const file of ENTRY_BUNDLES) {
    const b = reach(file);
    if (b)
      for (const f of b.static.files)
        if (f !== file && !["core", "app", "workers", "input"].includes(layerOf(f)))
          v("entry", `${file} 정적 → ${f} — Worker 맥락에서도 평가되는 쪽에 화면·조립자가 섞임`);
    if (files[file] !== undefined) expect(file, f => layerOf(f) !== "hint-preview", "배포본에 견본이 섞임");
  }
  // 6. 공개 경로(main.js·bundle.js)에는 비공개 저장 시작·IDB·전환·복구 모듈이 없다. 인계 모듈은 아무것도 실행 import하지 않는다
  for (const file of [MAIN, BUNDLE])
    if (reach(file)) expect(file, f => !PRIVATE_ONLY.includes(f), "공개 경로에 비공개 저장 모듈이 섞임");
  for (const e of result.edges.filter(isRuntime))
    if (e.from === HANDOFF) v("entry", `${e.from} → ${e.to} — 인계 모듈이 다른 모듈을 실행 import함`);
  return out;
};

// ───────── 실제 트리 ─────────

const loaded = loadRepo(); // 전체 그래프를 한 번 읽고 이 파일의 시험이 함께 쓴다
// main.js는 HTML에 없고 저장 잠금(start.js) 뒤에 지연 import된다(SAVE-02). 도달 범위는 계속 본다
const repo = {
  ...loaded,
  result: analyze({ files: loaded.files, entries: [...loaded.entries, { file: MAIN, via: START }] }),
};

test("module-contracts: 실제 제품 트리는 의존 계약을 모두 지킨다", () => {
  assert.deepEqual(contractViolations(repo), []);
});

test("module-contracts: 실제 트리의 의도된 예외는 존재하고 좁다(fallback·Blob Worker·조건부 진입·타입 전용 순환)", () => {
  const { result } = repo;
  const runtimePairs = result.edges
    .filter(e => Object.keys(e.kinds).some(k => RUNTIME_KINDS.has(k)))
    .map(e => `${e.from}\0${e.to}`);
  // app→workers 실행 간선은 fallback 하나뿐이고 실제로 있다(없애면 Worker 불가 환경에서 생성이 멈춘다)
  assert.deepEqual(
    runtimePairs.filter(p => p.startsWith("js/app/") && p.includes("\0js/workers/")),
    [FALLBACK]
  );
  assert.deepEqual(bundleBranches(repo.files[BUNDLE]), [`page:${MAIN}`, `page:${START}`, `worker:${WORKER}`]);
  assert.deepEqual(
    result.nonliteral.map(n => `${n.from}:${n.kind}`),
    [`${CLIENT}:worker-nonliteral`]
  );
  // 타입 전용 순환은 있어도 된다(실행 순환이 아니다) — 정적·실행 보기에는 없다는 것만 위에서 지킨다
  for (const c of result.views.all.cyclic)
    assert.ok(
      c.every(f => f.startsWith("js/core/")),
      `타입 전용 순환이 core 밖에 생김: ${c.join(", ")}`
    );
});

// ───────── 검사 함수의 검출력(작은 합성 그래프) ─────────

/** 실제 구조를 축소한 정상 그래프: 위반 0이어야 한다(대조군) */
const GOOD = {
  [BUNDLE]: [
    'import { WORKER_SOURCE_GLOBAL } from "./app/generate-client.js";',
    'if (typeof document === "undefined") {',
    '  import("./workers/generate.js");',
    "} else {",
    "  globalThis[WORKER_SOURCE_GLOBAL] = '';",
    '  import("./start.js").then(({ start }) => start(() => import("./main.js")));',
    "}",
  ].join("\n"),
  [START]: 'import "./app/storage.js";\nimport "./ui/dom.js";',
  [BUNDLE_D4]: [
    'import { WORKER_SOURCE_GLOBAL } from "./app/generate-client.js";',
    'if (typeof document === "undefined") {',
    '  import("./workers/generate.js");',
    "} else {",
    "  globalThis[WORKER_SOURCE_GLOBAL] = '';",
    '  import("./startup-d4.js").then(({ startD4 }) => startD4(() => import("./main.js")));',
    "}",
  ].join("\n"),
  [STARTUP_D4]: 'import "./app/startup-handoff.js";\nimport "./app/save-entry.js";\nimport "./ui/dom.js";',
  "js/app/save-entry.js": 'import "./storage.js";',
  [HANDOFF]: "",
  [MAIN]:
    'import { mountGame } from "./ui/game.js";\nimport "./ui/quiz.js";\nimport "./app/session.js";\nimport "./core/a.js";\nimport "./app/startup-handoff.js";',
  [ASSEMBLER]: 'import "./play-a.js";\nimport "./play-b.js";\nimport "../app/links.js";',
  "js/ui/play-a.js": 'import "./play-b.js";\nimport "./dom.js";',
  "js/ui/play-b.js": 'import "../core/hint-explanation.js";',
  "js/ui/dom.js": "",
  "js/ui/glossary.js": 'import { KEYS } from "../app/storage.js";', // UI 선호값 저장(허용)
  "js/ui/quiz.js": 'import { requestQuiz } from "../app/generate-client.js";\nimport "../input/keymap.js";',
  "js/app/session.js": 'import "./storage.js";\nimport "../core/a.js";\nimport "../input/keymap.js";',
  "js/app/storage.js": "",
  "js/app/links.js": "",
  [CLIENT]: [
    'import { runTask } from "../workers/tasks.js";',
    "export const WORKER_SOURCE_GLOBAL = 'x';",
    "const a = () => new Worker(sourceUrl);",
    'const b = () => new Worker(new URL("./js/workers/generate.js", document.baseURI), { type: "module" });',
  ].join("\n"),
  [TASKS]: 'import "../core/a.js";',
  [WORKER]: 'import "./tasks.js";',
  "js/input/keymap.js": "",
  "js/core/a.js": 'import "./b.js";',
  "js/core/b.js": '/** @typedef {import("./a.js").A} A */ export const b = 1;', // 타입 전용 순환(허용)
  [FACADE]: 'import "./explanation/x.js";\nexport { y } from "./explanation/y.js";',
  "js/core/explanation/x.js": 'import "./y.js";',
  "js/core/explanation/y.js": "",
  [PREVIEW]: 'import "../ui/dom.js";\nimport "../core/hint-explanation.js";',
};
const ENTRIES = [
  { file: MAIN, via: "index.html" },
  { file: PREVIEW, via: "hint-preview.html" },
  { file: WORKER, via: "Worker 주소" },
  { file: BUNDLE, via: "esbuild" },
  { file: BUNDLE_D4, via: "esbuild" },
];
const check = files => contractViolations({ result: analyze({ files, entries: ENTRIES }), files });
/** 한 파일 끝에 줄을 덧붙이거나(append) 바꾼(replace) 그래프 */
const mutate = (file, text, replace = false) => ({ ...GOOD, [file]: replace ? text : `${GOOD[file] ?? ""}\n${text}` });

test("module-contracts: 정상 대조군(실제 구조 축소판)은 위반 0이고 타입 전용 순환은 실행 순환이 아니다", () => {
  const r = analyze({ files: GOOD, entries: ENTRIES });
  assert.deepEqual(r.views.all.cyclic, [["js/core/a.js", "js/core/b.js"]]);
  assert.deepEqual(contractViolations({ result: r, files: GOOD }), []);
});

/** [이름, 변이한 그래프, 나와야 하는 위반 유형] */
const CASES = [
  ["정적 순환", mutate("js/ui/dom.js", 'import "./play-a.js";'), "cycle"],
  ["자기 루프", mutate("js/core/a.js", 'import "./a.js";'), "cycle"],
  ["export-from 순환", mutate("js/core/explanation/y.js", 'export * from "./x.js";'), "cycle"],
  ["동적 import만으로 생긴 실행 순환", mutate("js/core/b.js", 'import("./a.js");'), "cycle"],
  ["미해결 import", mutate("js/core/a.js", 'import "./nope.js";'), "unresolved"],
  ["루트 상대 import", mutate("js/core/a.js", 'import "/js/core/b.js";'), "unresolved"],
  ["외부 패키지", mutate("js/ui/quiz.js", 'import x from "lodash";'), "external"],
  ["리터럴 아닌 동적 import", mutate("js/ui/quiz.js", "import(name);"), "nonliteral"],
  ["bundle 밖 동적 import", mutate("js/ui/quiz.js", 'import("../core/a.js");'), "dynamic"],
  ["다른 Worker 주소", mutate("js/core/a.js", 'new Worker(new URL("../ui/dom.js", import.meta.url));'), "worker"],
  ["core → ui", mutate("js/core/b.js", 'import "../ui/dom.js";'), "layer"],
  ["core → app (재노출)", mutate("js/core/b.js", 'export { KEYS } from "../app/storage.js";'), "layer"],
  ["input → core", mutate("js/input/keymap.js", 'import "../core/a.js";'), "layer"],
  ["workers → app", mutate(TASKS, 'import "../app/storage.js";'), "layer"],
  ["app → ui", mutate("js/app/session.js", 'import "../ui/dom.js";'), "layer"],
  ["ui → workers", mutate("js/ui/quiz.js", 'import "../workers/tasks.js";'), "layer"],
  ["다른 app 파일 → workers/tasks", mutate("js/app/session.js", 'import "../workers/tasks.js";'), "layer"],
  ["generate-client → Worker 진입점 정적 import", mutate(CLIENT, 'import "../workers/generate.js";'), "layer"],
  ["제품 → 개발용 견본", mutate("js/ui/quiz.js", 'import "../hint-preview/main.js";'), "layer"],
  ["견본 → app", mutate(PREVIEW, 'import "../app/storage.js";'), "layer"],
  ["화면 → main.js", mutate("js/ui/quiz.js", 'import "../main.js";'), "layer"],
  ["알 수 없는 계층", { ...GOOD, "js/extra/x.js": "" }, "layer"],
  ["facade 우회(직접)", mutate("js/ui/quiz.js", 'import "../core/explanation/y.js";'), "facade"],
  ["facade 우회(core 재노출)", mutate("js/core/a.js", 'export * from "./explanation/y.js";'), "facade"],
  ["play-*를 다른 화면이 가져옴", mutate("js/ui/quiz.js", 'import "./play-b.js";'), "assembly"],
  ["main.js가 play-*를 직접 조립", mutate(MAIN, 'import "./ui/play-a.js";'), "assembly"],
  ["조립자를 다른 화면이 가져옴", mutate("js/ui/quiz.js", 'import "./game.js";'), "assembly"],
  [
    "조건 가지가 뒤바뀐 bundle",
    mutate(
      BUNDLE,
      GOOD[BUNDLE].replace("./workers/generate.js", "#")
        .replace("./main.js", "./workers/generate.js")
        .replace("#", "./main.js"),
      true
    ),
    "bundle",
  ],
  [
    "조건 없는 bundle",
    mutate(BUNDLE, 'import "./app/generate-client.js";\nimport("./main.js");\nimport("./workers/generate.js");', true),
    "bundle",
  ],
  ["bundle이 화면을 정적으로", mutate(BUNDLE, 'import "./ui/dom.js";'), "bundle"],
  ["허용 간선만 거쳐 Worker 진입점이 페이지에 섞임", mutate(TASKS, 'import "./generate.js";'), "entry"],
  // SAVE-01D4: 공개 경로에 비공개 저장 모듈이 끌려 들어가거나, 인계·진입점 경계가 흐려지면 걸린다
  ["main.js가 비공개 저장 모듈을 가져옴", mutate(MAIN, 'import "./app/save-entry.js";'), "entry"],
  ["허용 간선만 거쳐 공개 경로에 비공개 저장 모듈", mutate("js/app/session.js", 'import "./save-entry.js";'), "entry"],
  ["인계 모듈이 저장 모듈을 가져옴", mutate(HANDOFF, 'import "./save-entry.js";'), "entry"],
  [
    "공개 bundle이 저장 시작을 부름",
    mutate(BUNDLE, GOOD[BUNDLE].replace('import("./main.js")', 'import("./startup-d4.js")'), true),
    "bundle",
  ],
  // 같은 대상을 동적으로도 가져오므로 간선은 하나로 합쳐진다 → 정적 도달 범위 검사(entry)가 잡는다
  ["비공개 bundle이 저장 시작을 정적으로", mutate(BUNDLE_D4, 'import "./startup-d4.js";'), "entry"],
  ["비공개 bundle이 화면을 정적으로", mutate(BUNDLE_D4, 'import "./ui/dom.js";'), "bundle"],
  ["저장 시작이 main.js를 직접 동적 import", mutate(STARTUP_D4, 'import("./main.js");'), "dynamic"],
  ["화면이 저장 시작을 가져옴", mutate("js/ui/quiz.js", 'import "../startup-d4.js";'), "layer"],
  [
    "허용 간선만 거쳐 견본이 Worker 요청 코드를 부름",
    mutate("js/ui/dom.js", 'import "../app/generate-client.js";'),
    "entry",
  ],
];

for (const [name, files, kind] of CASES)
  test(`module-contracts: 위반 검출 — ${name}`, () => {
    const found = check(files);
    assert.ok(
      found.some(x => x.startsWith(`${kind}:`)),
      `${kind} 위반이 나와야 한다. 실제: ${JSON.stringify(found)}`
    );
  });
