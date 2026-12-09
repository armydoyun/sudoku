// 의존 그래프 분석기(tools/module-graph.mjs, AICO-07A)의 검출력: 작은 합성 fixture로 구문·경로·SCC를 확인한다.
// 실제 그래프의 숫자(간선 수 등)는 고정하지 않는다 — 제품 구조가 바뀌어도 이 시험은 그대로여야 한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  esbuildCheck,
  initTimeUses,
  loadRepo,
  parseModule,
  transitiveDeps,
  unattachedImportText,
} from "../../tools/module-graph.mjs";

const kinds = (file, text) => parseModule(file, text).map(r => `${r.kind}:${r.spec}`);

test("module-graph: import 구문 종류를 구분한다", () => {
  const src = `
    import a from "./a.js";
    import { b } from "./b.js";
    import * as c from "./c.js";
    import "./side.js";
    export { d } from "./d.js";
    export * from "./e.js";
    export * as f from "./f.js";
    const m = import("./dyn.js");
    /** @type {import("./t.js").T} */
    let x;
  `;
  assert.deepEqual(kinds("js/x.js", src), [
    "import:./a.js",
    "import:./b.js",
    "import:./c.js",
    "side-effect:./side.js",
    "export-from:./d.js",
    "export-from:./e.js",
    "export-from:./f.js",
    "dynamic:./dyn.js",
    "type:./t.js",
  ]);
  const details = parseModule("js/x.js", src)
    .filter(r => r.kind === "export-from")
    .map(r => r.detail);
  assert.deepEqual(details, ["named", "star", "namespace"]);
});

test("module-graph: 주석·문자열·템플릿·정규식 속 가짜 import는 세지 않는다", () => {
  const src = `
    // import x from "./fake1.js";
    /* import y from "./fake2.js"; export * from "./fake3.js"; */
    const s = 'import z from "./fake4.js"';
    const t = \`import("./fake5.js") \${1}\`;
    const r = /import w from "\\.\\/fake6\\.js"/;
    /** 설명 속 import("./fake7.js") 글자는 타입 자리가 아니다 */
    export const real = 1;
  `;
  assert.deepEqual(kinds("js/x.js", src), []);
});

test("module-graph: JSDoc 타입 참조(typedef·param·typeof)는 type이고 실행 간선이 아니다", () => {
  const src = `
    /** @typedef {import("./a.js").A} A */
    /** @param {typeof import("./b.js")} mod @returns {import("./c.js").C} */
    export const f = mod => mod;
  `;
  assert.deepEqual(kinds("js/x.js", src), ["type:./a.js", "type:./b.js", "type:./c.js"]);
  const r = analyze({
    files: { "js/x.js": src, "js/a.js": "", "js/b.js": "", "js/c.js": "" },
  });
  assert.equal(r.views.static.edges, 0);
  assert.equal(r.views.runtime.edges, 0);
  assert.equal(r.views.all.edges, 3);
});

test("module-graph: AST가 type 간선으로 잡지 못한 주석 속 import 글자는 따로 보고한다", () => {
  const src = [
    'export const a = 1; /** @type {import("./late.js").T} */',
    "export const b = 2;",
    '/** 글 속 import("./prose.js") 예시 */',
    '/** @type {import("./real.js").T} */',
    "export let c;",
  ].join("\n");
  // 앞 줄 끝에 붙은 JSDoc은 TypeScript가 노드에 붙이지 않는다 → type 간선이 아니라 보고 대상
  assert.deepEqual(kinds("js/x.js", src), ["type:./real.js"]);
  assert.deepEqual(unattachedImportText("js/x.js", src), [
    { line: 1, spec: "./late.js" },
    { line: 3, spec: "./prose.js" },
  ]);
});

test("module-graph: 리터럴이 아닌 동적 import와 Worker 주소를 구분해 기록한다", () => {
  const src = `
    const n = "./late.js";
    import(n);
    import(\`./tpl.js\`);
    new Worker(new URL("./js/w.js", document.baseURI), { type: "module" });
    new Worker(new URL("./w2.js", import.meta.url));
    new Worker(blobUrl);
  `;
  const r = analyze({ files: { "js/a/x.js": src, "js/w.js": "", "js/a/w2.js": "", "js/a/tpl.js": "" } });
  assert.deepEqual(
    r.nonliteral.map(n => [n.kind, n.detail]),
    [
      ["dynamic-nonliteral", "n"],
      ["worker-nonliteral", "blobUrl"],
    ]
  );
  assert.deepEqual(
    r.edges.map(e => [e.to, Object.keys(e.kinds)[0]]),
    [
      ["js/a/tpl.js", "dynamic"],
      ["js/a/w2.js", "worker-url"],
      ["js/w.js", "worker-url"],
    ]
  );
  // Worker 주소·동적 import는 정적 그래프에 들어가지 않는다
  assert.equal(r.views.static.edges, 0);
  assert.equal(r.views.runtime.edges, 1);
});

test("module-graph: 미해결 경로·외부 지정자를 누락하지 않는다", () => {
  const files = {
    "js/a.js": `import "./missing.js";\nimport "../outside.js";\nexport * from "./dir";\nimport x from "lodash";\nimport("./gone.js");`,
    "js/ok.js": "",
  };
  const r = analyze({ files });
  assert.deepEqual(
    r.unresolved.map(u => `${u.kind}:${u.spec}`),
    ["side-effect:./missing.js", "side-effect:../outside.js", "export-from:./dir", "dynamic:./gone.js"]
  );
  assert.deepEqual(
    r.external.map(e => e.spec),
    ["lodash"]
  );
  assert.equal(r.edges.length, 0);
  // Worker 주소는 기준을 알 수 없어도(상대 경로 아님·알 수 없는 base) 누락하지 않는다
  const w = analyze({ files: { "js/b.js": `new Worker(new URL("./nope.js", somewhere));`, "js/ok.js": "" } });
  assert.deepEqual(
    w.unresolved.map(u => u.kind),
    ["worker-url"]
  );
});

test("module-graph: SCC·자기 루프·export-from 순환, 단일 노드는 순환이 아니다", () => {
  const files = {
    "js/a.js": `import { b } from "./b.js";`,
    "js/b.js": `export { c } from "./c.js";`, // export-from도 순환을 만든다
    "js/c.js": `import "./a.js";`,
    "js/self.js": `import "./self.js";`,
    "js/solo.js": `import "./a.js";`,
    "js/leaf.js": "",
  };
  const r = analyze({ files });
  assert.deepEqual(r.views.static.cyclic, [["js/a.js", "js/b.js", "js/c.js"], ["js/self.js"]]);
  assert.deepEqual(r.views.static.selfLoops, ["js/self.js"]);
  assert.equal(r.views.static.sccCount, 4); // {a,b,c} · self · solo · leaf
  assert.equal(r.views.static.edges, 5);
  assert.equal(r.views.static.fanIn["js/a.js"], 2);
  assert.equal(r.views.static.fanOut["js/self.js"], 0); // 자기 루프는 fan에 넣지 않는다
  assert.deepEqual(transitiveDeps(r, "js/solo.js"), ["js/a.js", "js/b.js", "js/c.js"]);
});

test("module-graph: 타입 전용 순환은 정적 SCC가 아니다(전체 보기에서만 보인다)", () => {
  const r = analyze({
    files: {
      "js/a.js": `import { b } from "./b.js";`,
      "js/b.js": `/** @typedef {import("./a.js").A} A */ export const b = 1;`,
    },
  });
  assert.deepEqual(r.views.static.cyclic, []);
  assert.deepEqual(r.views.all.cyclic, [["js/a.js", "js/b.js"]]);
});

test("module-graph: 평가 시점의 import 바인딩 사용만 찾는다(함수·메서드 본문·속성 이름은 제외)", () => {
  const src = [
    'import { a, b, c, d } from "./m.js";',
    'import * as ns from "./n.js";',
    "const top = a();", // 평가 시점 호출
    "const table = { b, key: 1, c: 2 };", // 단축 속성 b는 값 사용, c는 이름이라 제외
    "const lazy = () => d();", // 호출될 때 평가
    "function f() { return ns.x; }",
    "export const viaMember = ns.make;", // 네임스페이스 객체 사용(평가 시점)
    "class K extends a { m() { return b; } static s = c; field = d; }",
    "if (typeof document !== 'undefined') { document.addEventListener('x', () => d()); }",
  ].join("\n");
  assert.deepEqual(
    initTimeUses("js/x.js", src).map(u => `${u.name}${u.call ? "()" : ""}@${u.line}`),
    ["a()@3", "b@4", "ns@7", "a@8", "c@8"]
  );
});

test("module-graph: 같은 쌍의 중복·종류 혼합은 고유 간선 하나이고 종류별로 센다", () => {
  const r = analyze({
    files: {
      "js/a.js": `import { x } from "./b.js"; import { y } from "./b.js"; export { x } from "./b.js";\n/** @type {import("./b.js").T} */\nlet t;`,
      "js/b.js": "",
    },
  });
  assert.equal(r.views.static.edges, 1);
  assert.deepEqual(r.edges[0].kinds, { import: 2, "export-from": 1, type: 1 });
  assert.deepEqual(r.kindCounts, {
    "export-from": { occurrences: 1, pairs: 1 },
    import: { occurrences: 2, pairs: 1 },
    type: { occurrences: 1, pairs: 1 },
  });
});

test("module-graph: 진입점 도달 범위와 계층별 간선, 같은 입력이면 같은 출력", () => {
  const files = {
    "js/bundle.js": `import "./app/c.js"; import("./main.js"); import("./workers/w.js");`,
    "js/main.js": `import "./ui/u.js";`,
    "js/ui/u.js": `import "../core/k.js";`,
    "js/core/k.js": "",
    "js/app/c.js": `import "../workers/t.js";`,
    "js/workers/t.js": "",
    "js/workers/w.js": `import "./t.js";`,
  };
  const entries = [{ file: "js/bundle.js", via: "test" }];
  const r = analyze({ files, entries });
  assert.equal(r.reaches[0].static.size, 3); // bundle · app/c · workers/t
  assert.equal(r.reaches[0].runtime.size, 7);
  assert.deepEqual(r.reaches[0].dynamic, ["js/main.js", "js/workers/w.js"]);
  assert.deepEqual(r.views.static.layerEdges, {
    "(root) → app": 1,
    "(root) → ui": 1,
    "app → workers": 1,
    "ui → core": 1,
    "workers → workers": 1,
  });
  const reversed = Object.fromEntries(Object.entries(files).reverse());
  const again = analyze({ files: reversed, entries });
  const text = x => JSON.stringify(x, (k, v) => (v instanceof Map ? undefined : v));
  assert.equal(text(again), text(r));
});

test("module-graph: 실제 제품 트리를 모두 읽고 미해결 경로가 없으며 esbuild와 간선·노드가 같다", async () => {
  const { files, entries } = loadRepo();
  const r = analyze({ files, entries });
  assert.equal(r.nodes, Object.keys(files).length);
  assert.deepEqual(r.unresolved, []);
  assert.deepEqual(r.external, []);
  assert.deepEqual(
    entries.map(e => e.file),
    ["js/main.js", "js/hint-preview/main.js", "js/workers/generate.js", "js/bundle.js"]
  );
  const { diffs } = await esbuildCheck(r);
  assert.deepEqual(diffs, []);
});
