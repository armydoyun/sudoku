// CSS 기준선(AICO-06A). 같은 환경에서 두 작업 폴더(기준 워크트리·지금 HEAD)를 같은 조건으로 재어 줄 단위로 비교한다.
//   node tools/css-baseline.mjs [--root <저장소 폴더>] [--build] [--browser] [--dump <폴더>]
// 기본(항상): index.html·hint-preview.html의 스타일시트 링크 순서, CSS 파일별 줄·바이트·sha256, 링크 순서대로 "\n"으로 이은 원문과
//   build.mjs와 같은 옵션의 esbuild minify 결과(바이트·sha256).
// --build: 그 폴더의 tools/build.mjs로 한 파일 배포본과 Pages를 임시 폴더에 만들어 바이트·sha256·<style> 일치·Pages 버전을 잰다(폴더에 node_modules 필요).
// --browser: 그 폴더를 소스 서버(tests/helpers/source-server.mjs)로 내려 index.html·hint-preview.html을 Chromium으로 열고,
//   viewport·화면 색마다 모든 요소의 computed style 지문과 주요 칸의 위치(rect) 지문을 낸다. 콘솔 오류·404·실패 요청이 있으면 종료 코드 1.
//   --dump <폴더>: 상태마다 원문(JSON)을 남긴다 → `diff -r`로 어디가 다른지 본다.
//   --extra(--browser와 함께, AICO-06D): 대표 추가 상태 — 명시 화면 색·DPR 2·reduced motion·인쇄 대화상자와 실제 출력 DOM의 인쇄
//   미디어(PDF 쪽 수·판 위치 포함)·힌트 카드와 위치 짚기·견본 링크 강조·포커스·호버·직접 입력·결과·가림·설정·퀴즈. 같은 지문 방식이고,
//   이 상태들만 Math.random 순서와 Date를 고정한다(퀴즈 문항·날짜 글자가 실행마다 같도록). 모든 조합을 돌지 않는다.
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
import { openHomeRow, openSettings } from "../tests/browser/helpers/app.mjs";
import { cssHrefs } from "./build.mjs";
import { generatePuzzle } from "../js/core/generator.js";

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

  /**
   * @param {{ name: string, width: number, height: number, touch: boolean }} vp
   * @param {{ dpr?: number, reducedMotion?: "reduce", fixed?: boolean, inspect?: (page: import("playwright").Page) => Promise<string> }} [opts]
   *   --extra 상태만 쓴다: dpr·reducedMotion은 그 조건, fixed는 Math.random·Date 고정, inspect는 지문 뒤 추가 측정 한 줄
   */
  const capture = async (state, vp, scheme, prepare, media = "screen", opts = {}) => {
    const ctx = await /** @type {import("playwright").Browser} */ (browser).newContext({
      viewport: { width: vp.width, height: vp.height },
      locale: "ko-KR",
      colorScheme: scheme,
      deviceScaleFactor: opts.dpr ?? DPR,
      ...(opts.reducedMotion ? { reducedMotion: opts.reducedMotion } : {}),
      ...(vp.touch ? { hasTouch: true, isMobile: true } : {}),
    });
    const page = await ctx.newPage();
    if (opts.fixed) {
      await page.clock.setFixedTime(new Date("2026-12-09T03:00:00Z"));
      await page.addInitScript(() => {
        let a = 0x9e3779b9;
        Math.random = () => {
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      });
    }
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
      const key = `${state} ${vp.name} ${scheme}${opts.dpr ? ` dpr${opts.dpr}` : ""}${opts.reducedMotion ? " reduced-motion" : ""}${media === "print" ? " print" : ""}`;
      out(
        `browser ${key}`,
        `요소 ${shot.style.length} style ${sha(shot.style.join("\n")).slice(0, 16)} rect ${sha(shot.rect.join("\n")).slice(0, 16)} 가로넘침 ${shot.overflowX}px`
      );
      if (opts.inspect) out(`browser ${key} 측정`, await opts.inspect(page));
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

  // ---- --extra 대표 상태의 준비 ----
  const openSeed = async (/** @type {import("playwright").Page} */ page, /** @type {string} */ difficulty) => {
    await home(page);
    await page.locator("#open-difficulty").click();
    await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
    await page.locator("#open-seed").fill(String(SEED));
    await page.locator("#open-seed-go").click();
    await page.locator('body[data-screen="play"]').waitFor();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  };
  const cellAt = (/** @type {import("playwright").Page} */ page, /** @type {number} */ i) =>
    page.locator(`.cell[data-index="${i}"]`);
  const waitHint = (/** @type {import("playwright").Page} */ page) =>
    page.waitForFunction(() => {
      const card = globalThis.document.querySelector("#hint-card");
      const chip = globalThis.document.querySelector("#hint-chip")?.textContent?.trim();
      const feedback = globalThis.document.querySelector("#hint-feedback")?.textContent ?? "";
      return Boolean(card && !card.hasAttribute("hidden") && chip) && !feedback.includes("찾는 중");
    });
  /** 명시 화면 색: 설정에서 고르고 닫은 뒤 판을 연다(시스템 색과 반대로) */
  const explicitScheme =
    (/** @type {"light" | "dark"} */ value) => async (/** @type {import("playwright").Page} */ page) => {
      await home(page);
      await openSettings(page, "screen");
      await page.locator(`#set-scheme button[data-value="${value}"]`).click();
      await page.keyboard.press("Escape");
      await page.locator("#settings").waitFor({ state: "hidden" });
      await openSeed(page, "medium");
    };
  /** 퍼즐 인쇄: 숫자·메모 하나씩 넣고 대화상자에서 풀던 상태·정답지 포함. submit이면 window.print를 막고 인쇄해 출력 DOM을 만든다 */
  const printFlow = (/** @type {boolean} */ submit) => async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "medium");
    const { puzzle, solution } = generatePuzzle(SEED, "medium");
    const [first, second] = puzzle.flatMap((d, i) => (d ? [] : [i]));
    await cellAt(page, first).click();
    await page.keyboard.press(String(solution[first]));
    await cellAt(page, second).click();
    await page.keyboard.press("N");
    await page.keyboard.press(String(solution[second]));
    await page.keyboard.press("N");
    await page.locator("#open-game-menu").click();
    await page.locator("#print-game").click();
    const dialog = page.getByRole("dialog", { name: "퍼즐 인쇄" });
    await dialog.getByRole("button", { name: "풀던 상태" }).click();
    await dialog.getByRole("switch", { name: "정답지 포함" }).check();
    if (!submit) return;
    await page.evaluate(() => {
      globalThis.print = () => undefined;
    });
    await dialog.locator("#print-submit").click();
    await page.locator("#print-output .print-page").first().waitFor({ state: "attached" });
  };
  /** 실제 PDF(인쇄 미디어): 쪽 수와 첫 장·판의 위치, 날짜·ID를 뺀 바이트 sha */
  const printInspect = async (/** @type {import("playwright").Page} */ page) => {
    const pdf = await page.pdf({ preferCSSPageSize: true });
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    const normalized = pdf
      .toString("latin1")
      .replace(/\/(CreationDate|ModDate) \([^)]*\)/g, "")
      .replace(/\/ID \[[^\]]*\]/g, "");
    const box = async (/** @type {string} */ sel) =>
      JSON.stringify(await page.locator(sel).first().boundingBox(), (_, v) =>
        typeof v === "number" ? Math.round(v * 100) / 100 : v
      );
    return `pdf ${pages}쪽 sha ${sha(Buffer.from(normalized, "latin1")).slice(0, 16)} 장 ${await box("#print-output .print-page")} 판 ${await box("#print-output .print-grid")}`;
  };
  /** 어려움+ 힌트: 위치 이름이 둘 이상인 장면까지 넘겨 첫 위치 이름에 올린다(판에서 그 자리를 짚는다) */
  const hintPeek = async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "hard-plus");
    await page.locator("#hint").click();
    await page.locator("#hint-card").waitFor();
    const refs = page.locator("#hint-text p .loc-ref");
    const next = page.locator('#hint-nav [aria-label="다음 장면"]');
    for (let k = 0; k < 12 && (await refs.count()) < 2; k++) await next.click();
    await refs.first().hover();
    await page.locator(".board-lines .loc-peek").first().waitFor({ state: "attached" });
  };
  const hintCard = async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "medium");
    await page.locator("#hint").click();
    await waitHint(page);
  };
  /** 견본의 긴 AIC: 링크 꼬리표에 올려 그 종류의 선만 강조(board[data-link-focus]) */
  const previewLinks = async (/** @type {import("playwright").Page} */ page) => {
    await page.goto(`${server.origin}/hint-preview.html#aic`);
    await page.locator("#preview .board-wrap").first().waitFor();
    await page.locator("#preview [data-links]").first().hover();
    await page.locator('#preview .board[data-link-focus]:not([data-link-focus=""])').first().waitFor();
  };
  /** 키보드 포커스(머리글 버튼까지 Tab)와 칸 호버 */
  const focusHover = async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "medium");
    await page.locator("#open-settings").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await cellAt(page, 40).hover();
  };
  /** 직접 입력(판에 직접): 편집 화면에서 칸 하나에 숫자 */
  const editBoard = async (/** @type {import("playwright").Page} */ page) => {
    await home(page);
    await page.locator('#open-tabs button[data-value="custom"]').click();
    await page.locator("#open-editor").click();
    await page.locator("#edit-check").waitFor();
    await cellAt(page, 0).click();
    await page.keyboard.press("5");
  };
  const result = async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "medium");
    const { puzzle, solution } = generatePuzzle(SEED, "medium");
    for (let i = 0; i < 81; i++) {
      if (puzzle[i]) continue;
      await cellAt(page, i).click();
      await page.keyboard.press(String(solution[i]));
    }
    await page.locator("#result-card").waitFor();
  };
  const pause = async (/** @type {import("playwright").Page} */ page) => {
    await openSeed(page, "medium");
    await page.keyboard.press("p");
    await page.locator("#pause-card").waitFor({ state: "visible" });
  };
  const settings = async (/** @type {import("playwright").Page} */ page) => {
    await home(page);
    await page.locator("#open-settings").click();
    await page.locator("#settings[open]").waitFor();
  };
  const quiz = async (/** @type {import("playwright").Page} */ page) => {
    await home(page);
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz[open] #quiz-next").waitFor();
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
    if (args.includes("--extra")) {
      const [desktop, touch] = VIEWPORTS;
      const fixed = { fixed: true };
      await capture("x-scheme-light", desktop, "dark", explicitScheme("light"), "screen", fixed);
      await capture("x-scheme-dark", desktop, "light", explicitScheme("dark"), "screen", fixed);
      await capture("x-play", desktop, "light", p => openSeed(p, "medium"), "screen", { ...fixed, dpr: 2 });
      await capture("x-play", touch, "dark", p => openSeed(p, "medium"), "screen", { ...fixed, dpr: 2 });
      await capture("x-play", desktop, "light", p => openSeed(p, "medium"), "screen", {
        ...fixed,
        reducedMotion: "reduce",
      });
      await capture("x-print-dialog", desktop, "light", printFlow(false), "screen", fixed);
      await capture("x-print-output", desktop, "light", printFlow(true), "print", { ...fixed, inspect: printInspect });
      await capture("x-print-output", touch, "light", printFlow(true), "print", { ...fixed, inspect: printInspect });
      await capture("x-hint-peek", desktop, "light", hintPeek, "screen", fixed);
      await capture("x-hint-card", touch, "light", hintCard, "screen", fixed);
      await capture("x-preview-links", desktop, "dark", previewLinks, "screen", fixed);
      await capture("x-focus-hover", desktop, "light", focusHover, "screen", fixed);
      await capture("x-edit", desktop, "light", editBoard, "screen", fixed);
      await capture("x-result", touch, "light", result, "screen", fixed);
      await capture("x-pause", desktop, "dark", pause, "screen", fixed);
      await capture("x-settings", touch, "dark", settings, "screen", fixed);
      await capture("x-quiz", touch, "light", quiz, "screen", fixed);
    }
  } finally {
    // 하나의 종료가 실패해도 다른 하나는 닫고, 종료 실패는 숨기지 않고 알린다(위에서 던진 원래 오류는 그대로 전파된다)
    for (const reason of await closeAll([browser, server])) {
      failed = true;
      out("browser 종료 실패", reason instanceof Error ? reason.message : String(reason));
    }
  }
}

if (failed) process.exitCode = 1;
