// 제품 JS(js/**/*.js)의 모듈 의존 그래프를 계산한다(AICO-07A). 정규식이 아니라 개발 의존성 typescript의 AST로 읽어
// 주석·문자열 속 가짜 import를 세지 않는다. 런타임·빌드에는 쓰이지 않고 아무것도 쓰지 않는다(읽기 전용).
//
//   node tools/module-graph.mjs                  # 보고서(Markdown) 출력
//   node tools/module-graph.mjs --json           # 같은 내용을 JSON으로(같은 입력이면 같은 출력)
//   node tools/module-graph.mjs --esbuild-check  # esbuild metafile과 진입점별 간선·노드 집합을 교차 확인
//   node tools/module-graph.mjs --init-refs [파일]  # 모듈 평가 시점(함수 본문 밖)에 import 바인딩을 쓰는 곳
//   node tools/module-graph.mjs --deps js/ui/dom.js   # 한 파일이 (정적으로) 전이 의존하는 파일과 계층
//
// 간선 종류(kind): import(바인딩 있는 정적) · side-effect(`import "x"`) · export-from(`export … from`, 별칭·star 포함) ·
// dynamic(리터럴 `import("x")`) · type(JSDoc의 `import("x").T` — 실행되지 않는다) · worker-url(`new Worker(new URL(…))` — 새 실행
// 맥락의 진입 주소이지 ESM 간선이 아니다). 간선이 아닌 기록: unresolved·external·dynamic-nonliteral·worker-nonliteral.
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** 실행 순서에 들어가는 정적 간선: 모듈이 평가되기 전에 의존이 먼저 평가된다 */
export const STATIC_KINDS = new Set(["import", "side-effect", "export-from"]);
/** 코드가 실제로 불러오는 간선(정적 + 리터럴 동적) */
export const RUNTIME_KINDS = new Set([...STATIC_KINDS, "dynamic"]);
const posix = path.posix;

/**
 * 한 파일에서 모듈 참조를 모두 뽑는다(AST). JSDoc은 TypeScript가 파싱한 것만 본다(= `npm run typecheck`가 보는 것과 같다).
 * @param {string} file 저장소 기준 posix 경로
 * @param {string} text
 * @returns {{ kind: string, spec: string | null, line: number, detail?: string }[]}
 */
export const parseModule = (file, text) => scan(file, text).refs;

/**
 * parseModule의 본체. AST가 type 간선으로 잡은 범위(typeRanges)와 모든 블록 주석(comments)도 함께 돌려준다.
 * @param {string} file
 * @param {string} text
 */
const scan = (file, text) => {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2023, true, ts.ScriptKind.JS);
  /** @type {{ kind: string, spec: string | null, line: number, detail?: string }[]} */
  const refs = [];
  const seen = new Set();
  /** @type {[number, number][]} */
  const typeRanges = [];
  /** @type {Map<number, { pos: number, end: number }>} */
  const comments = new Map();
  const add = (/** @type {ts.Node} */ node, kind, spec, detail) => {
    const at = node.getStart(sf);
    const key = `${kind}@${at}`;
    if (seen.has(key)) return;
    seen.add(key);
    const line = sf.getLineAndCharacterOfPosition(at).line + 1;
    refs.push(detail ? { kind, spec, line, detail } : { kind, spec, line });
  };
  const literal = (/** @type {ts.Node | undefined} */ n) =>
    n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;

  const visit = (/** @type {ts.Node} */ node) => {
    for (const c of [
      ...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []),
      ...(ts.getTrailingCommentRanges(text, node.end) ?? []),
    ])
      if (c.kind === ts.SyntaxKind.MultiLineCommentTrivia) comments.set(c.pos, c);
    if (ts.isImportDeclaration(node)) {
      add(node, node.importClause ? "import" : "side-effect", literal(node.moduleSpecifier));
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const c = node.exportClause;
      add(
        node,
        "export-from",
        literal(node.moduleSpecifier),
        !c ? "star" : ts.isNamespaceExport(c) ? "namespace" : "named"
      );
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const spec = literal(node.arguments[0]);
      add(
        node,
        spec === null ? "dynamic-nonliteral" : "dynamic",
        spec,
        spec === null ? node.arguments[0]?.getText(sf) : undefined
      );
    } else if (ts.isImportTypeNode(node)) {
      const arg = node.argument;
      typeRanges.push([node.getStart(sf), node.end]);
      add(node, "type", ts.isLiteralTypeNode(arg) ? literal(arg.literal) : null);
    } else if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      /^(Shared)?Worker$/.test(node.expression.text)
    ) {
      const url = node.arguments?.[0];
      const isUrl = url && ts.isNewExpression(url) && ts.isIdentifier(url.expression) && url.expression.text === "URL";
      const spec = isUrl ? literal(url.arguments?.[0]) : null;
      if (spec !== null) add(node, "worker-url", spec, url.arguments?.[1]?.getText(sf) ?? "");
      else add(node, "worker-nonliteral", null, url?.getText(sf));
    }
    ts.forEachChild(node, visit);
    // JSDoc은 forEachChild가 내려가지 않는 별도 속성이다
    for (const doc of /** @type {any} */ (node).jsDoc ?? []) visit(doc);
  };
  visit(sf);
  refs.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));
  return { refs, typeRanges, comments: [...comments.values()], sf };
};

/**
 * 블록 주석 안의 `import("…")` 글자 중 AST가 type 간선으로 잡지 못한 것(TypeScript가 JSDoc을 노드에 붙이지 않았거나 설명 글).
 * 간선으로 세지 않고 따로 보고해, 놓친 타입 참조가 있는지 사람이 판단하게 한다.
 */
export const unattachedImportText = (file, text) => unattachedOf(scan(file, text), text);

/** scan 결과 하나로 붙지 않은 주석 속 import 글자를 찾는다(analyze가 같은 파일을 두 번 파싱하지 않게, AICO-07C) */
const unattachedOf = ({ typeRanges, comments, sf }, text) => {
  const out = [];
  for (const c of comments)
    for (const m of text.slice(c.pos, c.end).matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
      const at = c.pos + m.index;
      if (!typeRanges.some(([a, b]) => a <= at && at < b))
        out.push({ line: sf.getLineAndCharacterOfPosition(at).line + 1, spec: m[1] });
    }
  return out;
};

/**
 * 모듈이 평가되는 순간(함수·메서드 본문 밖)에 import한 바인딩을 쓰는 곳. 순환 안에서 이런 사용이 있으면 평가 순서에 따라
 * 아직 초기화되지 않은 바인딩을 읽을 수 있다. 함수 본문은 호출될 때 평가되므로 제외한다. 실행 흐름은 따라가지 않는 근사다:
 * - 과대 보고: 같은 이름의 지역 변수 가림을 가리지 않는다(`{ const a = 1; a; }`의 선언 이름·사용 모두 센다).
 * - 과소 보고(AICO-07B 정정, 07C 실측): 평가 시점에 실행되는 함수 본문을 놓친다 — 즉시 실행 함수(화살표·`function`, 기본 매개변수 포함),
 *   최상위에서 부른 지역 함수·`new`한 지역 클래스의 생성자, 최상위에서 읽은 getter. 클래스의 계산된 멤버 이름 `[expr]`
 *   (메서드·필드, static 필드의 이름 포함)과 decorator도 보지 않는다. 상속식·static 필드 값·static 블록·`export default 식`은 잡는다.
 * 그래서 순환에 든 파일의 안전성은 이 결과만으로 판단하지 않고 대상 소스 판독과 실행 시험으로 확인한다(AICO_07_BASELINE §12.2).
 * @param {string} file
 * @param {string} text
 * @returns {{ name: string, line: number, call: boolean }[]}
 */
export const initTimeUses = (file, text) => {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2023, true, ts.ScriptKind.JS);
  const imported = new Set();
  for (const st of sf.statements) {
    const c = ts.isImportDeclaration(st) ? st.importClause : undefined;
    if (!c) continue;
    if (c.name) imported.add(c.name.text);
    if (c.namedBindings)
      if (ts.isNamespaceImport(c.namedBindings)) imported.add(c.namedBindings.name.text);
      else for (const e of c.namedBindings.elements) imported.add(e.name.text);
  }
  const out = [];
  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isFunctionLike(node)) return; // 호출될 때 평가
    if (ts.isClassLike(node)) {
      // 상속식·계산된 이름·static 초기화만 평가 시점이다. 인스턴스 필드·메서드는 나중에
      for (const h of node.heritageClauses ?? []) visit(h);
      for (const m of node.members)
        if (ts.isClassStaticBlockDeclaration(m)) visit(m.body);
        else if (
          ts.isPropertyDeclaration(m) &&
          m.modifiers?.some(x => x.kind === ts.SyntaxKind.StaticKeyword) &&
          m.initializer
        )
          visit(m.initializer);
      return;
    }
    if (ts.isIdentifier(node) && imported.has(node.text)) {
      const p = node.parent;
      const isName =
        (ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node);
      if (!isName)
        out.push({
          name: node.text,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
          call: ts.isCallExpression(p) && p.expression === node,
        });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
};

/** URL 스킴(`https:`·`data:`·`blob:` …) 또는 프로토콜 상대(`//host/…`) — 이 저장소 파일이 아니다 */
const isUrlLike = spec => /^[a-z][a-z\d+.-]*:/i.test(spec) || spec.startsWith("//");

/**
 * 지정자를 파일 집합 안의 경로(저장소 기준 posix)로 푼다. 브라우저 규칙을 따른다(AICO-07C):
 * - ESM `import`·`export from`·`import()`: `./`·`../`는 가져오는 파일의 폴더 기준. 그 밖의 맨 이름은 외부(bare)다.
 * - Worker 주소 `new URL(spec, base)`: base가 정확히 `document.baseURI`면 문서 위치(= 저장소 루트의 HTML) 기준,
 *   `import.meta.url`이면 그 파일 폴더 기준. 다른 base는 기준을 알 수 없어 미해결로 보고한다.
 * - 루트 상대 `/…`는 서버 루트 기준이라 개발 서버(저장소 루트)와 Pages(하위 경로)에서 대상이 달라진다 — 상대 경로처럼 풀지 않고
 *   미해결(지원하지 않음)로 보고하며, 개발 서버 기준으로 가리킬 파일을 `target`에 남긴다.
 * - URL 스킴·`//host`는 외부다.
 * @returns {{ to: string } | { external: true } | { why: string, target?: string }}
 */
export const resolveSpec = (from, spec, kind, base, files) => {
  if (isUrlLike(spec)) return { external: true };
  if (spec.startsWith("/"))
    return {
      why: "루트 상대 경로(서버 루트 기준 — 배포 위치에 따라 대상이 달라 지원하지 않음)",
      target: posix.normalize(spec.slice(1)),
    };
  let dir;
  if (kind === "worker-url") {
    // new URL은 맨 이름도 base 기준 상대 경로로 푼다(ESM의 bare 지정자와 다르다)
    const b = base.trim();
    if (b === "document.baseURI") dir = "";
    else if (b === "import.meta.url") dir = posix.dirname(from);
    else return { why: `Worker 주소의 기준을 알 수 없음(${b || "base 없음"})` };
  } else if (spec.startsWith("./") || spec.startsWith("../")) dir = posix.dirname(from);
  else return { external: true };
  const target = posix.normalize(posix.join(dir, spec));
  if (target.startsWith("../")) return { why: "저장소 밖을 가리킴", target };
  return files.has(target) ? { to: target } : { why: "대상 파일이 없음", target };
};

/** Tarjan SCC(반복형). 결과의 각 성분과 성분 안은 정렬된다 */
const scc = (nodes, adj) => {
  let counter = 0;
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const out = [];
  for (const root of nodes) {
    if (index.has(root)) continue;
    const open = v => {
      index.set(v, counter);
      low.set(v, counter);
      counter++;
      stack.push(v);
      onStack.add(v);
    };
    open(root);
    const work = [[root, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const v = frame[0];
      const next = adj.get(v) ?? [];
      if (frame[1] < next.length) {
        const w = next[frame[1]++];
        if (!index.has(w)) {
          open(w);
          work.push([w, 0]);
        } else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
      } else {
        work.pop();
        if (work.length) {
          const parent = work[work.length - 1][0];
          low.set(parent, Math.min(low.get(parent), low.get(v)));
        }
        if (low.get(v) === index.get(v)) {
          const comp = [];
          let w;
          do {
            w = stack.pop();
            onStack.delete(w);
            comp.push(w);
          } while (w !== v);
          out.push(comp.sort());
        }
      }
    }
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
};

/** 시작점에서 도달하는 모든 노드(시작점 포함) */
const reach = (start, adj) => {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    for (const w of adj.get(queue.pop()) ?? []) if (!seen.has(w)) seen.add(w), queue.push(w);
  }
  return seen;
};

/** js/<계층>/…의 계층. js 바로 아래 파일(main.js·bundle.js)은 "(root)" */
export const layerOf = file => {
  const parts = file.split("/");
  return parts.length === 2 ? "(root)" : parts[1];
};

/**
 * @param {{ files: Record<string, string>, entries?: { file: string, via: string }[] }} input files: 저장소 기준 경로 → 소스
 */
export const analyze = ({ files, entries = [] }) => {
  const names = Object.keys(files).sort();
  const fileSet = new Set(names);
  /** 참조 한 건(소스에 나온 그대로) */
  const refs = [];
  /** 간선이 아닌 기록 */
  const unresolved = [];
  const external = [];
  const nonliteral = [];
  const unattached = [];
  for (const file of names) {
    const scanned = scan(file, files[file]); // 파일마다 한 번만 파싱한다
    for (const u of unattachedOf(scanned, files[file])) unattached.push({ from: file, ...u });
    for (const r of scanned.refs) {
      const rec = { from: file, ...r };
      if (r.kind === "dynamic-nonliteral" || r.kind === "worker-nonliteral") nonliteral.push(rec);
      else if (r.spec === null) unresolved.push({ ...rec, why: "지정자가 리터럴이 아님" });
      else {
        const res = resolveSpec(file, r.spec, r.kind, r.detail ?? "", fileSet);
        if ("external" in res) external.push(rec);
        else if ("to" in res) refs.push({ ...rec, to: res.to });
        else unresolved.push({ ...rec, ...res });
      }
    }
  }
  // 고유 방향쌍별 종류와 출현 횟수
  /** @type {Map<string, { from: string, to: string, kinds: Record<string, number> }>} */
  const edgeMap = new Map();
  for (const r of refs) {
    const key = `${r.from}\0${r.to}`;
    const e = edgeMap.get(key) ?? { from: r.from, to: r.to, kinds: {} };
    e.kinds[r.kind] = (e.kinds[r.kind] ?? 0) + 1;
    edgeMap.set(key, e);
  }
  const edges = [...edgeMap.values()].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

  /** kinds 중 하나라도 가진 고유 방향쌍 */
  const pairsOf = kinds => edges.filter(e => Object.keys(e.kinds).some(k => kinds.has(k))).map(e => [e.from, e.to]);
  const adjOf = pairs => {
    const adj = new Map(names.map(n => [n, []]));
    for (const [a, b] of pairs) adj.get(a).push(b);
    return adj;
  };
  const perKind = {};
  for (const r of refs) {
    const k = (perKind[r.kind] ??= { occurrences: 0, pairs: new Set() });
    k.occurrences++;
    k.pairs.add(`${r.from}\0${r.to}`);
  }
  const kindCounts = Object.fromEntries(
    Object.keys(perKind)
      .sort()
      .map(k => [k, { occurrences: perKind[k].occurrences, pairs: perKind[k].pairs.size }])
  );

  const views = {};
  for (const [name, kinds] of [
    ["static", STATIC_KINDS],
    ["runtime", RUNTIME_KINDS],
    ["all", new Set([...RUNTIME_KINDS, "type", "worker-url"])],
  ]) {
    const pairs = pairsOf(kinds);
    const adj = adjOf(pairs);
    const selfLoops = pairs.filter(([a, b]) => a === b).map(([a]) => a);
    const comps = scc(names, adj);
    const cyclic = comps.filter(c => c.length > 1 || selfLoops.includes(c[0]));
    const fanOut = Object.fromEntries(names.map(n => [n, adj.get(n).filter(w => w !== n).length]));
    const fanIn = Object.fromEntries(names.map(n => [n, 0]));
    for (const [a, b] of pairs) if (a !== b) fanIn[b]++;
    const layerEdges = {};
    for (const [a, b] of pairs) {
      const key = `${layerOf(a)} → ${layerOf(b)}`;
      layerEdges[key] = (layerEdges[key] ?? 0) + 1;
    }
    views[name] = {
      edges: pairs.length,
      selfLoops,
      sccCount: comps.length,
      cyclic,
      fanIn,
      fanOut,
      layerEdges: Object.fromEntries(Object.entries(layerEdges).sort(([a], [b]) => a.localeCompare(b))),
      adj,
    };
  }

  const graph = {
    nodes: names.length,
    refs,
    unresolved,
    external,
    nonliteral,
    unattached,
    edges,
    kindCounts,
    views,
  };
  const { reaches, missingEntries } = entryReaches(graph, entries);
  // 결과 키 순서는 07A와 같다(--json 출력 비교용). missingEntries만 끝에 더해졌다
  return { ...graph, reaches, workerUrls: refs.filter(r => r.kind === "worker-url"), missingEntries };
};

/**
 * 진입점별 도달 범위(자기 포함). 동적 import 대상은 따로 센다. 파일 집합에 없거나 풀지 못한(`why`가 있는) 진입점은 빼지 않고
 * missingEntries로 돌려준다(AICO-07C — 잘못된 진입점이 조용히 사라지지 않게).
 * @param {{ views: Record<string, { adj: Map<string, string[]> }>, edges: { from: string, to: string, kinds: Record<string, number> }[] }} graph
 * @param {{ file: string, via: string, why?: string }[]} entries
 */
export const entryReaches = (graph, entries) => {
  const reaches = [];
  const missingEntries = [];
  for (const { file, via, why } of entries) {
    if (why || !graph.views.static.adj.has(file)) {
      missingEntries.push({ file, via, why: why ?? "진입점 파일이 없음" });
      continue;
    }
    const out = { file, via };
    for (const name of ["static", "runtime"]) {
      const set = reach(file, graph.views[name].adj);
      out[name] = { size: set.size, byLayer: countBy([...set], layerOf), files: [...set].sort() };
    }
    out.dynamic = graph.edges.filter(e => e.from === file && e.kinds.dynamic).map(e => e.to);
    reaches.push(out);
  }
  return { reaches, missingEntries };
};

const countBy = (items, fn) => {
  const out = {};
  for (const it of items) out[fn(it)] = (out[fn(it)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
};

/** 한 파일에서 (정적 간선으로) 전이 도달하는 파일 — 자기 자신 제외 */
export const transitiveDeps = (result, file, view = "static") => {
  const set = reach(file, result.views[view].adj);
  set.delete(file);
  return [...set].sort();
};

// ───────── 파일 읽기·진입점·보고서·CLI ─────────

const walk = dir =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.name.endsWith(".js") ? [p] : [];
  });

/**
 * HTML `<script src>`를 저장소 경로로 푼다. HTML 속 상대 URL은 맨 이름(`js/main.js`)도 문서 위치(저장소 루트) 기준이다(ESM의 bare와 다르다).
 * @returns {{ file: string, why?: string }}
 */
const resolveHtmlSrc = (html, src) => {
  if (isUrlLike(src)) return { file: src, why: "외부 주소(오프라인 원칙 — 제품 진입점이 아님)" };
  const res = resolveSpec(html, src.startsWith("/") || src.startsWith(".") ? src : `./${src}`, "import", "", new Set());
  const file = "target" in res ? res.target : src;
  return "why" in res && res.why !== "대상 파일이 없음" ? { file, why: res.why } : { file };
};

/**
 * 저장소에서 제품 JS를 읽고 진입점을 정한다: HTML script, Worker 주소, esbuild 진입점(js/bundle.js · js/bundle-d4.js).
 * 전체 트리는 한 번만 분석해 `result`로 함께 돌려준다(진입점 도달 범위 포함). 파일이 없거나 풀 수 없는 진입점은 entries에 남고
 * result.missingEntries로 보고된다 — 하나가 정상이어도 다른 하나의 누락을 숨기지 않는다.
 */
export const loadRepo = (root = ROOT) => {
  const files = {};
  for (const abs of walk(path.join(root, "js")))
    files[path.relative(root, abs).split(path.sep).join("/")] = fs.readFileSync(abs, "utf8");
  /** @type {{ file: string, via: string, why?: string }[]} */
  const entries = [];
  for (const html of ["index.html", "hint-preview.html"]) {
    const text = fs.readFileSync(path.join(root, html), "utf8");
    for (const m of text.matchAll(/<script\b[^>]*\bsrc=(["'])([^"']+)\1/g))
      entries.push({ ...resolveHtmlSrc(html, m[2]), via: html });
  }
  const graph = analyze({ files });
  for (const w of graph.workerUrls) entries.push({ file: w.to, via: `Worker 주소(${w.from}:${w.line})` });
  // esbuild 진입점: 공개 배포본(js/bundle.js)과 비공개 검증 build(js/bundle-d4.js, SAVE-01D4). 둘 다 필수다 — 없으면 missingEntries
  for (const file of ["js/bundle.js", "js/bundle-d4.js"])
    entries.push({ file, via: "esbuild 진입점(tools/build.mjs)" });
  const { reaches, missingEntries } = entryReaches(graph, entries);
  const result = { ...graph, reaches, workerUrls: graph.workerUrls, missingEntries };
  return { files, entries, result };
};

const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map(r => `| ${r.join(" | ")} |`),
  ].join("\n");

const top = (record, n = 8) =>
  Object.entries(record)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, n);

export const report = result => {
  const out = [];
  const { views } = result;
  out.push(`노드 ${result.nodes}개(js/**/*.js)`, "");
  out.push(
    table(
      ["종류", "출현", "고유 방향쌍"],
      Object.entries(result.kindCounts).map(([k, v]) => [k, v.occurrences, v.pairs])
    ),
    ""
  );
  out.push(
    table(
      ["보기", "고유 간선", "자기 루프", "SCC 수", "순환 SCC"],
      Object.entries(views).map(([k, v]) => [k, v.edges, v.selfLoops.length, v.sccCount, v.cyclic.length])
    ),
    ""
  );
  for (const [name, v] of Object.entries(views))
    for (const c of v.cyclic) out.push(`- ${name} 순환 SCC(${c.length}): ${c.join(", ")}`);
  out.push(
    "",
    `미해결 ${result.unresolved.length} · 외부 ${result.external.length} · 리터럴 아님 ${result.nonliteral.length} · 주석 속 import("…") 중 type 간선이 아닌 것 ${result.unattached.length}`
  );
  for (const u of result.unattached) out.push(`- 주석 ${u.from}:${u.line} import("${u.spec}") — 간선으로 세지 않음`);
  for (const r of [...result.unresolved, ...result.external, ...result.nonliteral])
    out.push(
      `- ${r.kind} ${r.from}:${r.line} ${r.spec ?? r.detail ?? ""}${r.why ? ` (${r.why}${r.target ? ` → ${r.target}` : ""})` : ""}`
    );
  out.push("", "계층별 고유 간선(정적)", "");
  out.push(table(["계층 → 계층", "간선"], Object.entries(views.static.layerEdges)), "");
  const nonStatic = result.edges.filter(e => !Object.keys(e.kinds).some(k => STATIC_KINDS.has(k)));
  out.push("정적 간선 없이 다른 종류로만 이어진 쌍", "");
  out.push(
    table(
      ["종류", "쌍"],
      Object.entries(countBy(nonStatic, e => Object.keys(e.kinds).sort().join("+"))).map(([k, v]) => [k, v])
    ),
    ""
  );
  out.push(
    table(
      ["from", "to", "종류"],
      nonStatic
        .filter(e => !e.kinds.type || Object.keys(e.kinds).length > 1)
        .map(e => [e.from, e.to, JSON.stringify(e.kinds)])
    ),
    ""
  );
  out.push("계층별 고유 간선(타입 전용 — 실행되지 않는 JSDoc 참조만)", "");
  out.push(
    table(
      ["계층 → 계층", "간선"],
      Object.entries(
        countBy(
          nonStatic.filter(e => e.kinds.type),
          e => `${layerOf(e.from)} → ${layerOf(e.to)}`
        )
      )
    ),
    ""
  );
  out.push("fan-in 상위(정적)", "", table(["파일", "fan-in"], top(views.static.fanIn)), "");
  out.push("fan-out 상위(정적)", "", table(["파일", "fan-out"], top(views.static.fanOut)), "");
  out.push("진입점별 도달 범위(자기 포함)", "");
  out.push(
    table(
      ["진입점", "경유", "정적", "정적+동적", "동적 대상"],
      result.reaches.map(r => [r.file, r.via, r.static.size, r.runtime.size, r.dynamic.join(", ") || "-"])
    )
  );
  for (const m of result.missingEntries ?? []) out.push(`- 진입점 문제: ${m.file} (${m.via}) — ${m.why}`);
  return out.join("\n");
};

/** esbuild metafile과 진입점별 노드·간선(정적+동적) 집합을 대조한다. 다르면 사유 목록을 돌려준다 */
export const esbuildCheck = async (result, root = ROOT) => {
  const { build } = await import("esbuild");
  const diffs = [];
  const rows = [];
  for (const { file } of result.reaches) {
    const meta = (
      await build({
        entryPoints: [path.join(root, file)],
        absWorkingDir: root, // metafile 경로를 root 기준으로(다른 폴더의 트리를 잴 때도 현재 폴더와 무관하게)
        bundle: true,
        metafile: true,
        write: false,
        format: "esm",
        logLevel: "silent",
        outdir: "/dev/null",
      })
    ).metafile;
    const nodes = new Set(Object.keys(meta.inputs));
    const pairs = new Set();
    for (const [from, info] of Object.entries(meta.inputs))
      for (const imp of info.imports)
        if (imp.kind === "import-statement" || imp.kind === "dynamic-import") pairs.add(`${from}\0${imp.path}`);
    const mine = result.reaches.find(r => r.file === file);
    const myNodes = new Set(mine.runtime.files);
    const myPairs = new Set(
      result.edges
        .filter(e => myNodes.has(e.from) && Object.keys(e.kinds).some(k => RUNTIME_KINDS.has(k)))
        .map(e => `${e.from}\0${e.to}`)
    );
    for (const n of nodes) if (!myNodes.has(n)) diffs.push(`${file}: esbuild에만 있는 노드 ${n}`);
    for (const n of myNodes) if (!nodes.has(n)) diffs.push(`${file}: 분석기에만 있는 노드 ${n}`);
    for (const p of pairs) if (!myPairs.has(p)) diffs.push(`${file}: esbuild에만 있는 간선 ${p.replace("\0", " → ")}`);
    for (const p of myPairs) if (!pairs.has(p)) diffs.push(`${file}: 분석기에만 있는 간선 ${p.replace("\0", " → ")}`);
    rows.push([file, nodes.size, myNodes.size, pairs.size, myPairs.size]);
  }
  return { rows, diffs };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const { files, result } = loadRepo();
  // 진입점이 없거나 풀리지 않으면 어떤 보기에서든 실패로 끝낸다(보고서·JSON에도 missingEntries로 나온다)
  for (const m of result.missingEntries) console.error(`진입점 문제: ${m.file} (${m.via}) — ${m.why}`);
  if (result.missingEntries.length) process.exitCode = 1;
  if (args.includes("--esbuild-check")) {
    const { rows, diffs } = await esbuildCheck(result);
    console.log(table(["진입점", "esbuild 노드", "분석기 노드", "esbuild 간선", "분석기 간선"], rows));
    console.log(diffs.length ? `차이 ${diffs.length}건\n${diffs.join("\n")}` : "차이 0건");
    if (diffs.length) process.exitCode = 1;
  } else if (args.includes("--init-refs")) {
    // 정적 순환(SCC) 구성원마다: 평가 시점에 import 바인딩을 쓰는 곳. 인자 파일 이름을 주면 그 파일만, 없으면 전체 파일 중 있는 것만
    const only = args[args.indexOf("--init-refs") + 1];
    const targets = only && only in files ? [only] : Object.keys(files).sort();
    let total = 0;
    for (const f of targets) {
      const uses = initTimeUses(f, files[f]);
      total += uses.length;
      if (uses.length || only in files)
        console.log(
          `${f}: ${uses.length ? uses.map(u => `${u.name}${u.call ? "()" : ""}@${u.line}`).join(", ") : "없음"}`
        );
    }
    console.log(`평가 시점의 import 바인딩 사용 ${total}곳`);
  } else if (args.includes("--deps")) {
    const file = args[args.indexOf("--deps") + 1];
    if (!(file in files)) throw new Error(`제품 JS가 아닙니다: ${file}`);
    const deps = transitiveDeps(result, file);
    console.log(`${file} → 정적 전이 의존 ${deps.length}개`, countBy(deps, layerOf));
    console.log(deps.join("\n"));
  } else if (args.includes("--json")) {
    const strip = ({ adj: _adj, ...v }) => v;
    console.log(
      JSON.stringify(
        { ...result, views: Object.fromEntries(Object.entries(result.views).map(([k, v]) => [k, strip(v)])) },
        null,
        2
      )
    );
  } else console.log(report(result));
}
