// 소스 서버(빌드 없이 저장소 폴더 그대로, `npx serve .`와 같다)에서 index.html과 hint-preview.html을 실제 Chromium으로 연다.
// 다른 browser 시험은 대부분 한 파일 배포본을 연다 — 여기서는 소스 쪽 스타일시트 링크가 실제로 불러와지고 적용되는지만 본다(AICO-06A).
// 링크 순서·파일 존재·빌드 포함은 unit/stylesheet-links가 소스 문자열로 검사한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { chromium } from "playwright";
import { cssHrefs } from "../../tools/build.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SHEETS = {
  "index.html": cssHrefs(fs.readFileSync(path.join(ROOT, "index.html"), "utf8")),
  "hint-preview.html": cssHrefs(fs.readFileSync(path.join(ROOT, "hint-preview.html"), "utf8")),
};

/** @type {Awaited<ReturnType<typeof startSourceServer>>} */ let server;
/** @type {import("playwright").Browser} */ let browser;
before(async () => {
  server = await startSourceServer(ROOT);
  try {
    browser = await chromium.launch(launchOptions(chromium));
  } catch (error) {
    // 브라우저를 못 띄우면 이미 연 서버를 닫고 원래 오류를 그대로 던진다
    await closeAll([server]);
    throw error;
  }
});
after(async () => {
  // 브라우저 종료가 실패해도 서버는 반드시 닫고, 종료 실패는 숨기지 않는다
  const failures = await closeAll([browser, server]);
  if (failures.length) throw failures[0];
});

/**
 * 페이지를 열고 문제(오류·실패·404·바깥 요청)를 모은다.
 * 탭 아이콘 링크가 없는 hint-preview.html은 브라우저가 /favicon.ico를 자동으로 요청해 404가 나는데 제품 파일을 바꾸지 않으므로 그것만 제외한다.
 * @param {string} name @param {{ width: number, height: number }} viewport @param {boolean} touch
 */
const open = async (name, viewport, touch) => {
  const ctx = await browser.newContext({
    viewport,
    locale: "ko-KR",
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await ctx.newPage();
  /** @type {string[]} */ const problems = [];
  /** @type {{ url: string, status: number, type: string }[]} */ const responses = [];
  page.on("pageerror", e => problems.push(`pageerror: ${e.message}`));
  page.on("console", m => {
    if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico")) problems.push(`console.error: ${m.text()}`);
  });
  page.on("requestfailed", r => problems.push(`requestfailed: ${r.url()}`));
  page.on("response", r =>
    responses.push({ url: r.url(), status: r.status(), type: r.headers()["content-type"] ?? "" })
  );
  try {
    await page.goto(`${server.origin}/${name}`);
  } catch (error) {
    // 호출한 쪽의 try/finally 밖이므로 여기서 닫는다
    await ctx.close();
    throw error;
  }
  return { ctx, page, problems, responses };
};

/** 스타일시트가 불러와지고, 문서 순서가 링크 순서이며, 각 시트가 파일 내용을 그대로 파싱한 규칙 수와 같다 */
const checkSheets = async (
  /** @type {import("playwright").Page} */ page,
  /** @type {string} */ name,
  /** @type {{ url: string, status: number, type: string }[]} */ responses
) => {
  const expected = SHEETS[/** @type {keyof typeof SHEETS} */ (name)];
  const sheets = await page.evaluate(async () => {
    const linked = [...document.styleSheets].filter(s => s.href);
    return Promise.all(
      linked.map(async s => ({
        path: new URL(/** @type {string} */ (s.href)).pathname,
        rules: s.cssRules.length,
        // 같은 파일 내용을 따로 파싱한 규칙 수(링크된 시트가 잘리거나 다른 내용이면 달라진다)
        parsed: new CSSStyleSheet().replaceSync
          ? await fetch(/** @type {string} */ (s.href))
              .then(r => r.text())
              .then(text => {
                const sheet = new CSSStyleSheet();
                sheet.replaceSync(text);
                return sheet.cssRules.length;
              })
          : -1,
      }))
    );
  });
  assert.deepEqual(
    sheets.map(s => s.path),
    expected.map(f => `/${f}`),
    "문서의 스타일시트 순서"
  );
  for (const s of sheets) {
    assert.ok(s.rules > 0, `${s.path}: 규칙 0개`);
    assert.equal(s.rules, s.parsed, `${s.path}: 적용된 규칙 수가 파일과 다르다`);
    const res = responses.find(r => new URL(r.url).pathname === s.path);
    assert.equal(res?.status, 200, s.path);
    assert.match(res?.type ?? "", /^text\/css/, s.path);
  }
};

/** 사이트 안의 요청만, 모두 200(favicon 제외) */
const checkRequests = (
  /** @type {{ url: string, status: number }[]} */ responses,
  /** @type {string[]} */ problems
) => {
  for (const r of responses) {
    assert.ok(r.url.startsWith(server.origin) || r.url.startsWith("data:"), `바깥 요청: ${r.url}`);
    if (!r.url.endsWith("/favicon.ico")) assert.equal(r.status, 200, r.url);
  }
  assert.deepEqual(problems, []);
};

/** 토큰이 적용됐는지: body 배경이 --bg 값과 같다(tokens.css·base.css의 순서 의존 결과) */
const probeTokens = (/** @type {import("playwright").Page} */ page) =>
  page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "background: var(--bg); position: absolute; width: 0; height: 0";
    document.body.append(probe);
    const bg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return {
      token: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      bg,
    };
  });

for (const [label, viewport, touch] of /** @type {const} */ ([
  ["1280×800 마우스", { width: 1280, height: 800 }, false],
  ["390×844 터치", { width: 390, height: 844 }, true],
])) {
  test(`소스 index.html (${label}): 스타일시트 ${SHEETS["index.html"].length}개가 순서대로 적용되고 첫 화면이 오류 없이 뜬다`, async () => {
    const { ctx, page, problems, responses } = await open("index.html", viewport, touch);
    try {
      await page.locator("#mode-list .menu-row").first().waitFor();
      await checkSheets(page, "index.html", responses);
      const tokens = await probeTokens(page);
      assert.notEqual(tokens.token, "", "--bg 토큰");
      assert.equal(tokens.bodyBg, tokens.bg, "body 배경이 --bg");
      // 컨트롤(controls.css)·화면(shell-home.css)이 적용돼 첫 화면의 머리와 목록이 실제 크기를 가진다
      const sizes = await page.evaluate(() => ({
        header: document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0,
        row: document.querySelector("#mode-list .menu-row")?.getBoundingClientRect().height ?? 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      assert.ok(sizes.header > 0 && sizes.row > 0, JSON.stringify(sizes));
      assert.ok(sizes.overflow <= 0, `가로 넘침 ${sizes.overflow}px`);
      // print.css: 화면에서는 인쇄 출력이 숨겨져 있고, 인쇄 미디어 규칙이 마지막 시트에 있다
      assert.equal(await page.locator("#print-output").isVisible(), false);
      const printRules = await page.evaluate(() => {
        const last = [...document.styleSheets].filter(s => s.href).at(-1);
        return [...(last?.cssRules ?? [])].filter(r => r instanceof CSSMediaRule && r.conditionText === "print").length;
      });
      assert.ok(printRules > 0, "print.css의 @media print");
      checkRequests(responses, problems);
    } finally {
      await ctx.close();
    }
  });
}

test(`소스 hint-preview.html: print.css 없이 스타일시트 ${SHEETS["hint-preview.html"].length}개와 자체 style이 적용되고 장면이 오류 없이 뜬다`, async () => {
  const { ctx, page, problems, responses } = await open("hint-preview.html", { width: 1280, height: 800 }, false);
  try {
    await page.locator("#preview .board-wrap").first().waitFor();
    await checkSheets(page, "hint-preview.html", responses);
    assert.ok(!responses.some(r => r.url.endsWith("/css/print.css")), "preview는 print.css를 읽지 않는다");
    const tokens = await probeTokens(page);
    assert.notEqual(tokens.token, "");
    assert.equal(tokens.bodyBg, tokens.bg);
    // 자체 inline style(공통 시트 뒤)이 적용된다
    const own = await page.evaluate(() => ({
      main: getComputedStyle(document.querySelector(".preview") ?? document.body).display,
      head: getComputedStyle(document.querySelector(".preview-head") ?? document.body).position,
      scenes: document.querySelectorAll("#preview .board-wrap").length,
    }));
    assert.equal(own.main, "grid");
    assert.equal(own.head, "sticky");
    assert.ok(own.scenes > 0);
    checkRequests(responses, problems);
  } finally {
    await ctx.close();
  }
});
