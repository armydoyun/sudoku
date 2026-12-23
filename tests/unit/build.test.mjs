// 빌드 도구: 한 파일 배포본과 Pages 폴더가 바깥 파일 없이 만들어지는지
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  APP_ICONS_SOURCE,
  APP_ICON_PNGS,
  appIconPng,
  build,
  buildAppIcon,
  buildPages,
  ENTRIES,
  replaceOnce,
  shortHash,
} from "../../tools/build.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
/** PNG 머리(IHDR)의 가로·세로 */
const pngSize = (/** @type {Buffer} */ b) => {
  assert.equal(b.subarray(1, 4).toString("latin1"), "PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

let dir, result, html;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-pages-"));
  result = await buildPages({ outDir: dir });
  html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
});

after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("Pages 폴더에 필요한 파일이 모두 있다", () => {
  assert.deepEqual(result.files, [
    ".nojekyll",
    "icon-192.png",
    "icon-512.png",
    "icon.svg",
    "index.html",
    "manifest.webmanifest",
    "sw.js",
  ]);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.start_url, "./");
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^icon(-\d+\.png|\.svg)\?v=[0-9a-f]{12}$/);
    assert.ok(fs.existsSync(path.join(dir, icon.src.split("?")[0])), icon.src);
  }
  // 안드로이드 Chrome은 SVG만으로는 앱(WebAPK)을 만들지 못한다 → PNG 192·512, 마스크 아이콘 512
  const png = (/** @type {string} */ purpose, /** @type {number} */ size) =>
    manifest.icons.find(i => i.type === "image/png" && i.purpose === purpose && i.sizes === `${size}x${size}`);
  for (const size of [192, 512]) {
    const icon = png("any", size);
    assert.ok(icon, `PNG ${size}`);
    assert.deepEqual(pngSize(fs.readFileSync(path.join(dir, icon.src.split("?")[0]))), [size, size]);
  }
  assert.ok(png("maskable", 512), "마스크 아이콘 512");
});

test("설치 아이콘 PNG는 지금 SVG 아이콘으로 만든 것이다(아이콘을 바꿨으면 npm run icons)", () => {
  const source = JSON.parse(fs.readFileSync(path.join(ROOT, APP_ICONS_SOURCE), "utf8"));
  assert.equal(source.svg, shortHash(buildAppIcon()));
  for (const size of APP_ICON_PNGS)
    assert.deepEqual(pngSize(fs.readFileSync(path.join(ROOT, appIconPng(size)))), [size, size]);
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
  assert.ok(result.bytes < 800 * 1024, `배포본 크기 ${result.bytes} bytes`);
});

test("replaceOnce는 정확히 한 번 있을 때만 바꾼다", () => {
  assert.equal(replaceOnce("a-b-c", "b", "$&x", "b"), "a-$&x-c");
  assert.throws(() => replaceOnce("abab", "b", "x", "b"));
  assert.throws(() => replaceOnce("aaa", "b", "x", "b"));
});

test("비공개 검증 build(SAVE-01D4)는 진입점만 다르고, Pages 폴더·공개 배포본·배포 workflow에 섞이지 않는다", async () => {
  assert.deepEqual(ENTRIES, { public: "js/bundle.js", d4: "js/bundle-d4.js" });
  const d4Dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-d4-"));
  try {
    const d4 = await build({ entry: ENTRIES.d4, outFile: path.join(d4Dir, "index.html") });
    const d4Html = fs.readFileSync(d4.outFile, "utf8");
    // 같은 한 파일 형식(인라인 classic script, 외부 파일 없음)이고 저장 시작 코드는 비공개 쪽에만 있다
    assert.ok(!d4Html.includes('type="module"'));
    assert.ok(!d4Html.includes("./js/"));
    for (const word of ["indexedDB", "sudoku.saveAuthority", "sudoku.saveTransition", "migration-source"]) {
      assert.ok(d4Html.includes(word), `비공개: ${word}`);
      assert.ok(!html.includes(word), `공개 Pages: ${word}`);
    }
    for (const word of ["window.test", "testStartup"]) assert.ok(!d4Html.includes(word), word);
  } finally {
    fs.rmSync(d4Dir, { recursive: true, force: true });
  }
  // Pages 폴더에는 비공개 산출물이 없고, 배포 workflow는 build:pages(deploy-pages)만 올린다
  assert.ok(!result.files.some(f => /d4/i.test(f)));
  const pagesFlow = fs.readFileSync(path.join(ROOT, ".github/workflows/pages.yml"), "utf8");
  assert.ok(!/d4/i.test(pagesFlow), "Pages workflow에 비공개 build 없음");
  const ci = fs.readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
  for (const m of ci.matchAll(/^\s+path: (.+)$/gm)) assert.ok(!/d4/i.test(m[1]), `CI artifact: ${m[1]}`);
  // 함께 고를 수 없다(비공개 build를 Pages로 내보내는 길 없음)
  const both = spawnSync(process.execPath, [path.join(ROOT, "tools/build.mjs"), "--pages", "--d4"], {
    encoding: "utf8",
  });
  assert.notEqual(both.status, 0);
  assert.match(both.stderr, /함께 쓸 수 없습니다/);
});
