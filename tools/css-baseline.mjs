// CSS 기준선(AICO-06A). 같은 환경에서 두 작업 폴더(기준 워크트리·지금 HEAD)를 같은 조건으로 재어 줄 단위로 비교한다.
//   node tools/css-baseline.mjs [--root <저장소 폴더>] [--build] [--browser] [--dump <폴더>]
// 기본(항상): index.html·hint-preview.html의 스타일시트 링크 순서, CSS 파일별 줄·바이트·sha256, 링크 순서대로 "\n"으로 이은 원문과
//   build.mjs와 같은 옵션의 esbuild minify 결과(바이트·sha256).
// --build: 그 폴더의 tools/build.mjs로 한 파일 배포본과 Pages를 임시 폴더에 만들어 바이트·sha256·<style> 일치·Pages 버전을 잰다(폴더에 node_modules 필요).
// --browser: 그 폴더를 소스 서버(tests/helpers/source-server.mjs)로 내려 index.html·hint-preview.html을 Chromium으로 열고,
//   viewport·화면 색마다 모든 요소의 computed style 지문과 주요 칸의 위치(rect) 지문을 낸다. 콘솔 오류·404·실패 요청이 있으면 종료 코드 1.
//   --dump <폴더>: 상태마다 원문(JSON)을 남긴다 → `diff -r`로 어디가 다른지 본다.
// 출력은 `이름: 값` 줄이라 `diff <(node tools/css-baseline.mjs --root A) <(node tools/css-baseline.mjs --root B)`로 비교한다.
// 이 도구는 이번 리팩터링의 동등성을 재는 용도이며 기준 값을 저장소에 고정하지 않는다(UI가 의도적으로 바뀌면 기준도 바뀐다).
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { transform } from "esbuild";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { closeAll, startSourceServer } from "../tests/helpers/source-server.mjs";
import { cssHrefs } from "./build.mjs";

const SELF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const root = path.resolve(option("--root") ?? SELF);
const dumpDir = option("--dump");

const sha = (/** @type {string | Buffer} */ data) => crypto.createHash("sha256").update(data).digest("hex");
const lines = (/** @type {string} */ text) => text.split("\n").length - 1;
const read = (/** @type {string} */ rel) => fs.readFileSync(path.join(root, rel), "utf8");
/** 출력 한 줄: 값은 `이름: 값` */
const out = (/** @type {string} */ name, /** @type {unknown} */ value) => console.log(`${name}: ${value}`);

// build.mjs가 링크를 읽기 전에 하는 전처리(주석 줄·들여쓰기 제거)와 같다
const linked = (/** @type {string} */ rel) =>
  cssHrefs(
    read(rel)
      .replace(/^[ \t]*<!--[^\n]*-->[ \t]*\n/gm, "")
      .replace(/^[ \t]+(?=<)/gm, "")
  );

let failed = false;

// ---- 환경 ----
out("env.node", process.version);
out("env.esbuild", JSON.parse(fs.readFileSync(path.join(SELF, "node_modules/esbuild/package.json"), "utf8")).version);
out("env.platform", `${os.type()} ${os.release()} ${os.arch()}`);
out("root", path.relative(SELF, root) || ".");

// ---- 링크와 CSS ----
const indexSheets = linked("index.html");
const previewSheets = linked("hint-preview.html");
out("index.links", indexSheets.join(" "));
out("preview.links", previewSheets.join(" "));
out("css.files", fs.readdirSync(path.join(root, "css")).sort().join(" "));
const texts = indexSheets.map(rel => read(rel));
indexSheets.forEach((rel, i) =>
  out(`css.file ${rel}`, `${lines(texts[i])}줄 ${Buffer.byteLength(texts[i])}B ${sha(texts[i])}`)
);
const joined = texts.join("\n");
out(
  "css.total",
  `${indexSheets.reduce((n, _, i) => n + lines(texts[i]), 0)}줄 ${Buffer.byteLength(joined)}B(이은 원문, 개행 포함)`
);
out("css.joined.sha256", sha(joined));
const minified = (await transform(joined, { loader: "css", minify: true, charset: "utf8" })).code;
out("css.minified", `${Buffer.byteLength(minified)}B ${sha(minified)}`);
for (const rel of ["index.html", "hint-preview.html"]) {
  const text = read(rel);
  out(`html ${rel}`, `${lines(text)}줄 ${Buffer.byteLength(text)}B ${sha(text)}`);
}

// ---- 배포본 ----
if (args.includes("--build")) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "css-baseline-"));
  try {
    const mod = await import(pathToFileURL(path.join(root, "tools/build.mjs")).href);
    const single = await mod.build({ outFile: path.join(tmp, "single", "index.html") });
    const html = fs.readFileSync(single.outFile, "utf8");
    out("build.single", `${single.bytes}B ${sha(html)} (js ${single.jsBytes}B, css ${single.cssBytes}B)`);
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1];
    out("build.style==minified", style === minified.replace(/<\/style/gi, "<\\/style"));
    out("build.style.count", html.match(/<style>/g)?.length ?? 0);
    out("build.link.stylesheet.count", html.match(/rel="stylesheet"/g)?.length ?? 0);
    const pages = await mod.buildPages({ outDir: path.join(tmp, "pages") });
    const pagesHtml = fs.readFileSync(path.join(pages.outDir, "index.html"), "utf8");
    out(
      "build.pages",
      `${pages.bytes}B(단일본) → index.html ${Buffer.byteLength(pagesHtml)}B ${sha(pagesHtml)} sw ${pages.version}`
    );
    out("build.pages.files", pages.files.join(" "));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- 소스 서버에서 실제로 열어 computed style·rect 지문 ----
if (args.includes("--browser")) {
  const VIEWPORTS = [
    { name: "desktop-1280x800", width: 1280, height: 800, touch: false },
    { name: "touch-390x844", width: 390, height: 844, touch: true },
    { name: "touch-landscape-844x390", width: 844, height: 390, touch: true },
    { name: "narrow-320x568", width: 320, height: 568, touch: true },
    { name: "short-landscape-568x320", width: 568, height: 320, touch: true },
  ];
  const SCHEMES = /** @type {const} */ (["dark", "light"]);
  const DPR = 1;
  const SEED = 4242;
  out("browser.dpr", DPR);
  // 덤프 폴더는 서버·브라우저를 얻기 전에 만든다: 만들지 못하면 열린 자원 없이 원래 오류로 끝난다
  if (dumpDir) fs.mkdirSync(dumpDir, { recursive: true });
  const server = await startSourceServer(root);
  /** @type {import("playwright").Browser | undefined} */
  let browser;

  /** 페이지 안에서: 모든 요소의 computed style 줄과 rect 줄 */
  const snapshot = () => {
    const { document, getComputedStyle } = globalThis;
    const els = [document.documentElement, ...document.body.querySelectorAll("*")];
    const label = (/** @type {Element} */ el, /** @type {number} */ i) =>
      `${i}|${el.localName}${el.id ? `#${el.id}` : ""}${el.classList.length ? `.${[...el.classList].join(".")}` : ""}`;
    const style = [];
    const rect = [];
    els.forEach((el, i) => {
      const cs = getComputedStyle(el);
      style.push(
        `${label(el, i)}|${[...cs]
          .sort()
          .map(p => `${p}:${cs.getPropertyValue(p)}`)
          .join(";")}`
      );
      for (const pseudo of ["::before", "::after"]) {
        const ps = getComputedStyle(el, pseudo);
        if (ps.content !== "none" && ps.content !== "normal")
          style.push(
            `${label(el, i)}${pseudo}|${[...ps]
              .sort()
              .map(p => `${p}:${ps.getPropertyValue(p)}`)
              .join(";")}`
          );
      }
      const r = el.getBoundingClientRect();
      rect.push(`${label(el, i)}|${[r.x, r.y, r.width, r.height].map(n => Math.round(n * 100) / 100).join(",")}`);
    });
    return {
      style,
      rect,
      overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    };
  };

  /** @param {{ name: string, width: number, height: number, touch: boolean }} vp */
  const capture = async (state, vp, scheme, prepare, media = "screen") => {
    const ctx = await /** @type {import("playwright").Browser} */ (browser).newContext({
      viewport: { width: vp.width, height: vp.height },
      locale: "ko-KR",
      colorScheme: scheme,
      deviceScaleFactor: DPR,
      ...(vp.touch ? { hasTouch: true, isMobile: true } : {}),
    });
    const page = await ctx.newPage();
    const problems = /** @type {string[]} */ ([]);
    page.on("pageerror", e => problems.push(`pageerror: ${e.message}`));
    page.on(
      "console",
      // 탭 아이콘 링크가 없는 개발용 힌트 견본은 브라우저가 /favicon.ico를 자동으로 요청해 404가 난다(제품 HTML을 바꾸지 않으므로 기록만)
      m =>
        m.type() === "error" &&
        !m.location().url.endsWith("/favicon.ico") &&
        problems.push(`console.error: ${m.text()}`)
    );
    page.on("requestfailed", r => problems.push(`requestfailed: ${r.url()}`));
    try {
      const before = server.requests.length;
      await prepare(page);
      if (media === "print") await page.emulateMedia({ media: "print" });
      // 마지막 전환·폰트 배치가 끝난 뒤 잰다
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.waitForTimeout(150);
      const shot = await page.evaluate(snapshot);
      for (const r of server.requests.slice(before))
        if (r.status !== 200 && r.path !== "/favicon.ico") problems.push(`HTTP ${r.status}: ${r.path}`);
      const key = `${state} ${vp.name} ${scheme}${media === "print" ? " print" : ""}`;
      out(
        `browser ${key}`,
        `요소 ${shot.style.length} style ${sha(shot.style.join("\n")).slice(0, 16)} rect ${sha(shot.rect.join("\n")).slice(0, 16)} 가로넘침 ${shot.overflowX}px`
      );
      if (dumpDir) {
        const file = path.join(dumpDir, `${key.replace(/ /g, "_")}`);
        fs.writeFileSync(`${file}.style.txt`, shot.style.join("\n") + "\n");
        fs.writeFileSync(`${file}.rect.txt`, shot.rect.join("\n") + "\n");
      }
      for (const p of problems) {
        failed = true;
        out(`browser ${key} 문제`, p);
      }
    } finally {
      await ctx.close();
    }
  };

  const home = async (/** @type {import("playwright").Page} */ page) => {
    await page.goto(`${server.origin}/index.html`);
    await page.locator("#mode-list .menu-row").first().waitFor();
  };
  const play = async (/** @type {import("playwright").Page} */ page) => {
    await home(page);
    await page.locator("#open-difficulty").click();
    await page.locator('#open-difficulty-list [data-value="medium"]').click();
    await page.locator("#open-seed").fill(String(SEED));
    await page.locator("#open-seed-go").click();
    await page.locator('body[data-screen="play"]').waitFor();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  };
  const preview = async (/** @type {import("playwright").Page} */ page) => {
    await page.goto(`${server.origin}/hint-preview.html`);
    await page.locator("#preview .board-wrap").first().waitFor();
  };

  try {
    // 실행도 try 안에 둔다: 브라우저를 못 띄워도 이미 연 소스 서버가 finally에서 닫힌다
    browser = await chromium.launch(launchOptions(chromium));
    out("browser.chromium", browser.version());
    for (const vp of VIEWPORTS)
      for (const scheme of SCHEMES) {
        await capture("home", vp, scheme, home);
        await capture("play", vp, scheme, play);
      }
    for (const vp of VIEWPORTS.slice(0, 2)) for (const scheme of SCHEMES) await capture("preview", vp, scheme, preview);
    await capture("home", VIEWPORTS[0], "light", home, "print");
    await capture("preview", VIEWPORTS[0], "light", preview, "print");
  } finally {
    // 하나의 종료가 실패해도 다른 하나는 닫고, 종료 실패는 숨기지 않고 알린다(위에서 던진 원래 오류는 그대로 전파된다)
    for (const reason of await closeAll([browser, server])) {
      failed = true;
      out("browser 종료 실패", reason instanceof Error ? reason.message : String(reason));
    }
  }
}

if (failed) process.exitCode = 1;
