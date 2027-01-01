// 보상 테마(GROWTH-04): 설정의 바탕 고르기(잠김·진행·선택), 첫 그림, 시스템 화면 색, 기록 지우기·다른 탭·백업, 인쇄, 결과 한 줄.
// 빌드한 한 파일 배포본을 로컬 HTTP로 연다(환경은 helpers/single-file.mjs). 오늘은 2026-12-25(서울)로 고정한다.
// 색 값의 대비·구분은 tests/unit/themes.test.mjs가 tokens.css에서 계산한다 — 여기서는 실제 화면에 걸리는지를 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dailyPuzzle, monthDays } from "../../js/core/daily.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, openPuzzle, openSettings } from "./helpers/app.mjs";

const env = singleFileSuite("themes");

const PHONE = { width: 320, height: 568, mobile: true };
const SIZES = [PHONE, { width: 390, height: 844, mobile: true }, { width: 1280, height: 800, mobile: false }];
const DESKTOP = SIZES[2];

/** 테마 × 화면 색의 --bg(css/tokens.css) */
const BG = {
  default: { light: "rgb(236, 238, 230)", dark: "rgb(20, 22, 20)" },
  hanji: { light: "rgb(239, 229, 207)", dark: "rgb(26, 20, 12)" },
  mist: { light: "rgb(227, 233, 239)", dark: "rgb(16, 22, 31)" },
  meok: { light: "rgb(230, 230, 230)", dark: "rgb(5, 5, 5)" },
};
const THEMES = Object.keys(BG);

/** 그 달 앞에서부터 n일 */
const done = (month, n) =>
  Object.fromEntries(
    monthDays(month)
      .slice(0, n)
      .map(key => [key, 200_000])
  );
const records = (map, months) => ({
  daily: {
    done: map,
    current: 1,
    best: 1,
    last: Object.keys(map).sort().at(-1) ?? null,
    ...(months ? { months } : {}),
  },
});
const ALL_OPEN = records(done("2026-12", 12), ["2026-09", "2026-10", "2026-11"]);
const FOUR_DAYS = records(done("2026-12", 4));

const openApp = async ({ width, height, mobile }, storage = {}, { legacy = false, colorScheme = "light" } = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width, height },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme,
    acceptDownloads: true,
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  // 저장소는 이 프로필에서 한 번만 심는다(두 번째 탭·새로고침이 덮지 않게)
  await ctx.addInitScript(data => {
    if (localStorage.getItem("test.seeded")) return;
    localStorage.setItem("test.seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  if (legacy) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "locks", { get: () => null }));
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-25T12:00:00+09:00"));
    await page.goto(`${env.origin}/index.html`);
    await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
    return page;
  };
  return { ctx, page: await open(), open, errors };
};

/** 지금 화면에 걸린 것: html의 data-*, 실제 바탕색, 주소창 색(둘 다 같아야 한다) */
const look = page =>
  page.evaluate(() => {
    const root = document.documentElement;
    const probe = document.createElement("i");
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')].map(m => {
      probe.style.color = "";
      probe.style.color = m.getAttribute("content");
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    return {
      theme: root.dataset.theme ?? "default",
      scheme: root.dataset.scheme ?? "system",
      bg: getComputedStyle(document.body).backgroundColor,
      metas,
    };
  });

/** body 바탕은 180ms 전환이 있다 → 그 값이 될 때까지 기다린 뒤 전부 비교한다 */
const expectLook = async (page, theme, mode, scheme = "system") => {
  await page.waitForFunction(bg => getComputedStyle(document.body).backgroundColor === bg, BG[theme][mode]);
  assert.deepEqual(await look(page), {
    theme,
    scheme,
    bg: BG[theme][mode],
    metas: [BG[theme][mode], BG[theme][mode]],
  });
};

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.settings") ?? "null"));
const card = (page, id) => page.locator(`#set-theme .choice-card[data-value="${id}"]`);

/** 고르기 화면의 모양 */
const picker = page =>
  page.evaluate(() => {
    const group = document.querySelector("#set-theme.choice-cards");
    const body = document.querySelector("#settings .dialog-body");
    const cards = [...group.querySelectorAll(".choice-card")].map(c => {
      const box = c.getBoundingClientRect();
      const status = c.querySelector(".choice-status").getBoundingClientRect();
      const swatch = c.querySelector(".theme-swatch");
      return {
        text: [c.querySelector("strong"), c.querySelector("small")].map(e => e.textContent),
        status: c.querySelector(".choice-status .num")?.textContent ?? "",
        pressed: c.getAttribute("aria-pressed"),
        locked: c.getAttribute("aria-disabled") === "true",
        swatch: getComputedStyle(swatch).backgroundColor,
        width: Math.round(box.width),
        height: Math.round(box.height),
        statusInset: Math.round(box.right - status.right),
      };
    });
    return { cards, overflow: body.scrollWidth - body.clientWidth };
  });

test("바탕 고르기: 잠긴 것은 조건과 진행을 보이고 눌러도 바뀌지 않는다 — 320·390·1280에서 카드가 나란하다", async () => {
  for (const size of SIZES) {
    const { ctx, page, errors } = await openApp(size, { "sudoku.records": FOUR_DAYS });
    await openSettings(page, "screen");
    const { cards, overflow } = await picker(page);
    const at = `${size.width}px`;
    assert.equal(overflow, 0, at);
    assert.deepEqual(
      cards.map(c => [c.text, c.status, c.pressed, c.locked]),
      [
        [["기본", "처음부터 쓰는 바탕"], "", "true", false],
        [["한지", "오늘의 퍼즐 7일"], "4/7", "false", true],
        [["안개", "월 배지 1개"], "0/1", "false", true],
        [["먹", "월 배지 3개"], "0/3", "false", true],
      ],
      at
    );
    // 견본은 지금 바탕과 관계없이 저마다의 색
    assert.deepEqual(
      cards.map(c => c.swatch),
      THEMES.map(t => BG[t].light),
      at
    );
    for (const key of ["width", "height", "statusInset"])
      assert.equal(new Set(cards.map(c => c[key])).size, 1, `${at} ${key}: ${cards.map(c => c[key])}`);
    assert.ok(cards[0].height >= 44, at);
    // 잠긴 카드에도 초점이 가서 조건을 읽을 수 있고, 눌러도 설정은 그대로다
    await card(page, "meok").focus();
    await page.keyboard.press("Enter");
    await card(page, "hanji").click({ force: true });
    assert.equal((await saved(page))?.theme ?? "default", "default", at);
    await expectLook(page, "default", "light");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("바탕 고르기: 고르면 바로 칠하고 저장하고 주소창 색이 따라간다 — 판의 좌표는 그대로, 새로고침해도 남는다", async () => {
  const { ctx, page, errors } = await openApp(PHONE, { "sudoku.records": ALL_OPEN });
  await openPuzzle(page);
  const boardBox = () => page.locator(".board").boundingBox();
  const before = await boardBox();
  for (const theme of [...THEMES.slice(1), "default", "meok"]) {
    await openSettings(page, "screen");
    await card(page, theme).click();
    // 다시 그린 뒤에도 초점이 고른 카드에 있다
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-value")), theme);
    assert.deepEqual(
      (await picker(page)).cards.map(c => c.pressed),
      THEMES.map(t => String(t === theme))
    );
    assert.equal((await saved(page)).theme, theme);
    await expectLook(page, theme, "light");
    await page.keyboard.press("Escape");
    assert.deepEqual(await boardBox(), before, theme);
  }
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  await expectLook(page, "meok", "light");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("화면 색 × 바탕: 시스템은 기기 설정을 따라 바뀌고, 라이트·다크는 기기와 관계없이 그 값이다", async () => {
  for (const theme of THEMES) {
    const { ctx, page, errors } = await openApp(DESKTOP, {
      "sudoku.records": ALL_OPEN,
      "sudoku.settings": { theme },
    });
    await expectLook(page, theme, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectLook(page, theme, "dark");
    await openSettings(page, "screen");
    await page.locator('#set-scheme button[data-value="light"]').click();
    await expectLook(page, theme, "light", "light");
    await page.locator('#set-scheme button[data-value="dark"]').click();
    await page.emulateMedia({ colorScheme: "light" });
    await expectLook(page, theme, "dark", "dark");
    assert.deepEqual(
      (await picker(page)).cards.map(c => c.swatch),
      THEMES.map(t => BG[t].dark),
      "견본도 지금 화면 색을 따른다"
    );
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("첫 그림: 앱 스크립트가 돌기 전에 이미 고른 바탕·화면 색·주소창 색이다(잠긴 것은 기본)", async () => {
  const bare = env.html.replace(/<script>[\s\S]*<\/script>/, "");
  assert.ok(bare.includes('id="first-paint"') && bare.length < env.html.length / 2, "앱 번들만 뺀 문서");
  const cases = [
    { settings: { theme: "meok", scheme: "dark" }, records: ALL_OPEN, expect: ["meok", "dark", "dark"] },
    { settings: { theme: "hanji", scheme: "light" }, records: ALL_OPEN, expect: ["hanji", "light", "light"] },
    { settings: { theme: "mist" }, records: ALL_OPEN, colorScheme: "dark", expect: ["mist", "dark", "system"] },
    { settings: { theme: "hanji" }, records: FOUR_DAYS, expect: ["default", "light", "system"] },
    { settings: null, records: null, colorScheme: "dark", expect: ["default", "dark", "system"] },
  ];
  for (const { settings, records: stored, colorScheme = "light", expect } of cases) {
    const ctx = await env.browser.newContext({ colorScheme });
    await ctx.addInitScript(
      data => {
        for (const [k, v] of Object.entries(data)) if (v) localStorage.setItem(k, JSON.stringify(v));
      },
      { "sudoku.settings": settings, "sudoku.records": stored }
    );
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/index.html", route => route.fulfill({ contentType: "text/html; charset=utf-8", body: bare }));
    await page.goto(`${env.origin}/index.html`);
    const [theme, mode, scheme] = expect;
    await expectLook(page, theme, mode, scheme);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("기록 지우기: 바탕은 기본으로 보이고 고른 값은 남는다", async () => {
  const { ctx, page, errors } = await openApp(DESKTOP, {
    "sudoku.records": ALL_OPEN,
    "sudoku.settings": { theme: "meok" },
  });
  await expectLook(page, "meok", "light");
  await openSettings(page, "data");
  const reset = page.getByRole("button", { name: "기록 지우기" });
  await reset.click();
  await page.locator("#settings .btn-confirm[data-armed]").click();
  await expectLook(page, "default", "light");
  assert.equal((await saved(page)).theme, "meok");
  await page.locator('#dialog-tab button[data-value="screen"]').click();
  const { cards } = await picker(page);
  assert.deepEqual(
    cards.map(c => [c.status, c.pressed, c.locked]),
    [
      ["", "true", false],
      ["0/7", "false", true],
      ["0/1", "false", true],
      ["0/3", "false", true],
    ]
  );
  await page.locator("#settings .field-label", { hasText: "고른 바탕(먹)은 조건을 다시 채우면 돌아와요." }).waitFor();
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  await expectLook(page, "default", "light");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다른 탭: 한 탭에서 고른 바탕이 다른 탭에도 걸린다", async () => {
  const { ctx, page, open, errors } = await openApp(DESKTOP, { "sudoku.records": ALL_OPEN }, { legacy: true });
  const other = await open();
  await openSettings(page, "screen");
  await card(page, "mist").click();
  await expectLook(other, "mist", "light");
  await card(page, "default").click();
  await expectLook(other, "default", "light");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("백업: 고른 바탕이 파일에 담기고, 다른 브라우저에서 가져오면 그대로 걸린다", async () => {
  const from = await openApp(DESKTOP, { "sudoku.records": ALL_OPEN, "sudoku.settings": { theme: "hanji" } });
  await openSettings(from.page, "data");
  const [download] = await Promise.all([
    from.page.waitForEvent("download"),
    from.page.locator("#backup-export").click(),
  ]);
  const file = fs.readFileSync(await download.path());
  assert.equal(JSON.parse(file.toString()).data["sudoku.settings"].theme, "hanji");
  await from.ctx.close();

  const to = await openApp(DESKTOP);
  await openSettings(to.page, "data");
  const [chooser] = await Promise.all([to.page.waitForEvent("filechooser"), to.page.locator("#backup-import").click()]);
  await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: file });
  await to.page.locator("#backup-restore").click();
  await Promise.all([to.page.waitForEvent("load"), to.page.locator("#backup-restore").click()]);
  await to.page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  await expectLook(to.page, "hanji", "light");
  assert.deepEqual(to.errors, []);
  await to.ctx.close();
});

test("인쇄: 어느 바탕·화면 색이든 흰 종이에 검은 잉크다", async () => {
  const { ctx, page, errors } = await openApp(DESKTOP, {
    "sudoku.records": ALL_OPEN,
    "sudoku.settings": { theme: "meok", scheme: "dark" },
  });
  await openPuzzle(page);
  await page.locator("#open-game-menu").click();
  await page.locator("#print-game").click();
  await page.locator("#print-dialog .print-grid").first().waitFor();
  await page.evaluate(() => (window.print = () => {}));
  await page.locator("#print-submit").click();
  const ink = () =>
    page.evaluate(() => {
      const of = (selector, prop) => getComputedStyle(document.querySelector(selector))[prop];
      return [
        of("#print-output .print-document", "backgroundColor"),
        of("#print-output .print-document", "color"),
        of("#print-output .print-given", "fill"),
        of("#print-output .print-box-lines", "stroke"),
        of("body", "backgroundColor"),
      ];
    });
  await page.emulateMedia({ media: "print" });
  const paper = ["rgb(255, 255, 255)", "rgb(0, 0, 0)", "rgb(0, 0, 0)", "rgb(0, 0, 0)", "rgb(255, 255, 255)"];
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(255, 255, 255)");
  for (const theme of THEMES) {
    await page.evaluate(id => (document.documentElement.dataset.theme = id), theme);
    assert.deepEqual(await ink(), paper, theme);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 마지막 한 칸만 남긴 그 날짜의 오늘의 퍼즐과 그 답 */
const almostSolved = date => {
  const { seed, difficulty } = dailyPuzzle(date);
  const g = createGame(seed, difficulty, { daily: date });
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const at = /** @type {number} */ (blanks.pop());
  for (const i of blanks) g.board[i] = g.solution[i];
  Object.assign(g, { attemptId: `theme-${date}`, elapsed: 300_000 });
  return { saved: serializeGame(g), at, digit: g.solution[at] };
};

test("새로 열린 바탕: 결과의 업적 줄에 함께 한 줄로 알리고, 골라 둔 것이었으면 바로 걸린다", async () => {
  const cases = [
    { map: done("2026-12", 6), line: /^새 바탕: 한지( · 업적 \d+개)?$/, theme: "hanji" },
    { map: done("2026-12", 19), line: /^12월 완주 · 새 바탕: 안개( · 업적 \d+개)?$/, theme: "mist" },
  ];
  for (const { map, line, theme } of cases) {
    const { saved: game, at, digit } = almostSolved("2026-12-25");
    const { ctx, page, errors } = await openApp(PHONE, {
      "sudoku.records": records(map),
      "sudoku.settings": { theme },
      "sudoku.current": game,
    });
    // 안개의 조건(배지)은 아직이다. 19일이면 한지는 이미 열려 있다
    await expectLook(page, "default", "light");
    await page.locator("#continue-game").click();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
    await cell(page, at).click();
    await page.keyboard.press(String(digit));
    await page.locator("#result-card:not([hidden])").waitFor();
    await expectLook(page, theme, "light");
    const result = await page.evaluate(() => {
      const note = document.querySelector("#result-achievements");
      const card = document.querySelector("#result-card");
      return {
        text: note.textContent,
        lines: Math.round(note.getBoundingClientRect().height / parseFloat(getComputedStyle(note).lineHeight)),
        scroll: card.scrollHeight - card.clientHeight,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.match(result.text, line);
    assert.deepEqual([result.lines, result.scroll, result.overflow], [1, 0, 0], result.text);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
