// 스타일시트 링크 계약(AICO-06A): index.html의 링크 순서가 곧 캐스케이드 우선순위이고, hint-preview.html은 같은 순서를 공유하며,
// 빌드가 링크된 모든 CSS를 그 순서대로 하나의 <style>에 담는다. CSS 파일을 나누거나 합칠 때 순서를 잃거나 파일이 빌드에서 빠지는 일을 막는다.
// 파일을 의도적으로 추가·제거하면 아래 INDEX_SHEETS의 명시 순서를 같은 변경에서 고친다(기대값을 느슨하게 바꾸지 않는다).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { transform } from "esbuild";
import { build, cssHrefs } from "../../tools/build.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (/** @type {string} */ rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/** index.html이 링크하는 CSS(우선순위가 낮은 것부터). 마지막 print.css만 인쇄용이다 */
const INDEX_SHEETS = [
  "css/tokens.css",
  "css/base.css",
  "css/controls.css",
  "css/components.css",
  "css/dialog-features.css",
  "css/shell-home.css",
  "css/play.css",
  "css/play-hint.css",
  "css/play-overrides.css",
  "css/print.css",
];
/** hint-preview.html은 print.css를 읽지 않는다(개발용 화면, 인쇄 없음) — 나머지는 같은 순서 */
const PREVIEW_SHEETS = INDEX_SHEETS.filter(f => f !== "css/print.css");

const indexHtml = read("index.html");
const previewHtml = read("hint-preview.html");
/** 주석 안의 링크 예시는 세지 않는다 */
const withoutComments = (/** @type {string} */ html) => html.replace(/<!--[\s\S]*?-->/g, "");
/** rel에 stylesheet가 있는 모든 <link>(cssHrefs의 정확한 표기가 아니어도 센다) */
const stylesheetLinks = (/** @type {string} */ html) =>
  withoutComments(html).match(/<link\b[^>]*\bstylesheet\b[^>]*>/gi) ?? [];

test("index.html의 스타일시트 링크 순서가 명시한 캐스케이드 순서와 같다", () => {
  assert.deepEqual(cssHrefs(indexHtml), INDEX_SHEETS);
});

test("hint-preview.html은 print.css를 뺀 같은 순서를 공유하고, 자체 inline style은 그 뒤에 온다", () => {
  assert.deepEqual(cssHrefs(previewHtml), PREVIEW_SHEETS);
  assert.deepEqual(
    cssHrefs(previewHtml),
    cssHrefs(indexHtml).filter(f => f !== "css/print.css")
  );
  const lastLink = previewHtml.lastIndexOf('<link rel="stylesheet"');
  const inline = previewHtml.indexOf("<style>");
  assert.ok(inline > lastLink, "inline style이 공통 스타일시트보다 앞에 있으면 우선순위가 바뀐다");
  assert.equal(previewHtml.match(/<style>/g)?.length, 1);
  assert.ok(!previewHtml.includes("css/print.css"));
});

test("두 HTML의 모든 스타일시트 링크를 빌드가 알아본다(표기가 다른 링크는 빌드에서 조용히 빠진다)", () => {
  for (const [name, html] of [
    ["index.html", indexHtml],
    ["hint-preview.html", previewHtml],
  ]) {
    assert.equal(stylesheetLinks(html).length, cssHrefs(html).length, `${name}: cssHrefs가 놓치는 stylesheet 링크`);
  }
});

test("링크는 한 번씩만, 모두 css/ 바로 아래의 실제 파일이며, css/의 모든 CSS가 링크된다", () => {
  for (const [name, hrefs] of [
    ["index.html", cssHrefs(indexHtml)],
    ["hint-preview.html", cssHrefs(previewHtml)],
  ]) {
    assert.equal(new Set(hrefs).size, hrefs.length, `${name}: 중복 링크`);
    for (const href of hrefs) {
      assert.match(href, /^css\/[\w-]+\.css$/, `${name}: flat css/*.css가 아니다`);
      assert.ok(fs.statSync(path.join(ROOT, href)).isFile(), `${name}: ${href} 없음`);
    }
  }
  // 링크되지 않은 CSS는 빌드에도(그래서 배포본에도) 들어가지 않는다 — design-rules의 검사만 받는 고아 파일이 된다
  const files = fs
    .readdirSync(path.join(ROOT, "css"))
    .map(f => `css/${f}`)
    .sort();
  assert.deepEqual(files, [...INDEX_SHEETS].sort());
});

test("cssHrefs는 build.mjs가 정한 정확한 표기(./css/이름.css, 한 줄 한 링크)만 알아본다", () => {
  const link = (/** @type {string} */ href) => `<link rel="stylesheet" href="${href}">\n`;
  assert.deepEqual(cssHrefs(link("./css/a.css") + link("./css/b-c_1.css")), ["css/a.css", "css/b-c_1.css"]);
  for (const bad of ["css/a.css", "./css/sub/a.css", "./a.css", "https://example.com/a.css", "./css/a.css?v=1"])
    assert.deepEqual(cssHrefs(link(bad)), [], bad);
  assert.deepEqual(cssHrefs('<link rel="stylesheet" href="./css/a.css" />'), []);
});

test("CSS에 @import·외부 주소가 없다(빌드가 파일을 이어 붙이고 배포본은 외부 요청이 없어야 한다)", () => {
  for (const rel of INDEX_SHEETS) {
    const css = read(rel).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/@import\b/i.test(css), `${rel}: @import`);
    const urls = [...css.matchAll(/url\(\s*(["']?)([^)"']*)\1\s*\)/gi)].map(m => m[2]);
    for (const url of urls) assert.ok(url.startsWith("data:") || url.startsWith("#"), `${rel}: 외부 url(${url})`);
  }
});

/** @type {string} */ let dir;
/** @type {string} */ let built;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-stylelinks-"));
  const result = await build({ outFile: path.join(dir, "index.html") });
  built = fs.readFileSync(result.outFile, "utf8");
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("빌드: 링크된 모든 CSS를 링크 순서대로 이어 minify한 것이 첫 링크 자리의 <style> 하나에 들어간다", async () => {
  const expected = (
    await transform(INDEX_SHEETS.map(read).join("\n"), { loader: "css", minify: true, charset: "utf8" })
  ).code;
  const styles = [...built.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  assert.equal(styles.length, 1, "<style>은 하나");
  assert.equal(styles[0][1], expected.replace(/<\/style/gi, "<\\/style"));
  assert.ok(!/<link\b[^>]*stylesheet/i.test(built), "링크가 남지 않는다");
  assert.ok(!built.includes("./css/"));
  // 자리: 탭 아이콘 링크 다음, </head> 앞(소스에서 첫 스타일시트 링크가 있던 곳)
  const head = built.slice(0, built.indexOf("</head>"));
  assert.ok(head.includes("<style>"), "<style>은 head 안");
  assert.ok(head.indexOf('rel="icon"') < head.indexOf("<style>"));
});

test("빌드: 파일마다 그 파일의 규칙이 들어 있고 순서가 링크와 같다", () => {
  // 각 파일에만 있는 표지(첫 규칙의 선택자)를 배포본 안에서 찾아 위치가 링크 순서와 같은지 본다
  const marks = [
    ["css/tokens.css", ":root{"],
    ["css/base.css", "html{"],
    ["css/controls.css", ".btn{"],
    ["css/components.css", ".section-title{"],
    ["css/dialog-features.css", ".record-summary,.record-stats{"],
    ["css/shell-home.css", ".app-header{"],
    ["css/play.css", ".stage{"],
    ["css/play-hint.css", ".hint-panel{"],
    ["css/play-overrides.css", ".digit-strip{"],
    ["css/print.css", ".print-settings{"],
  ];
  const css = /<style>([\s\S]*?)<\/style>/.exec(built)?.[1] ?? "";
  // 표지는 모두 해당 파일에서 처음 나오는 규칙이라 배포본에서의 첫 위치가 링크 순서대로 커져야 한다
  let at = -1;
  for (const [file, mark] of marks) {
    const hit = css.indexOf(mark);
    assert.ok(hit > at, `${file}의 ${mark}이(가) 앞 파일의 표지보다 앞에 있거나 없다`);
    at = hit;
  }
});
