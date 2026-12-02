// 빌드 도구: 한 파일 배포본과 Pages 폴더가 바깥 파일 없이 만들어지는지
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildPages, replaceOnce } from "../../tools/build.mjs";

let dir, result, html;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-pages-"));
  result = await buildPages({ outDir: dir });
  html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
});

after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("Pages 폴더에 필요한 파일이 모두 있다", () => {
  assert.deepEqual(result.files, [".nojekyll", "icon.svg", "index.html", "manifest.webmanifest", "sw.js"]);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.start_url, "./");
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^icon\.svg\?v=[0-9a-f]{12}$/);
    assert.ok(fs.existsSync(path.join(dir, icon.src.split("?")[0])), icon.src);
  }
});

test("서비스 워커: 버전과 저장할 파일이 채워진다", () => {
  const sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
  assert.match(sw, /const VERSION = "[0-9a-f]{12}"/);
  assert.equal(result.version, /const VERSION = "([0-9a-f]{12})"/.exec(sw)?.[1]);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));
  assert.ok(sw.includes(`"./${manifest.icons[0].src}"`), "설치 아이콘도 저장한다");
  assert.ok(!sw.includes("__"), "자리 표시가 남지 않는다");
});

test("index.html은 CSS·JS·아이콘을 모두 품는다", () => {
  assert.ok(!html.includes('type="module"'));
  assert.ok(!html.includes('rel="stylesheet"'));
  assert.ok(!html.includes("./css/"));
  assert.ok(!html.includes("./js/"));
  assert.ok(!html.includes("./assets/"));
  assert.ok(html.includes("<style>"));
  assert.ok(html.includes('href="data:image/svg+xml;base64,'));
  assert.ok(html.includes('<link rel="manifest" href="./manifest.webmanifest">'));
  assert.ok(result.bytes < 240 * 1024, `배포본 크기 ${result.bytes} bytes`);
});

test("replaceOnce는 정확히 한 번 있을 때만 바꾼다", () => {
  assert.equal(replaceOnce("a-b-c", "b", "$&x", "b"), "a-$&x-c");
  assert.throws(() => replaceOnce("abab", "b", "x", "b"));
  assert.throws(() => replaceOnce("aaa", "b", "x", "b"));
});
