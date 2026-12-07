// 선택적 편의 기능(S11): 색칠 모두 지우기(8-05) · 메모 모두 지우기(8-06) · 퍼즐 문자열 복사(8-09) · 직접 입력 자동 이동(8-10).
// 빌드한 한 파일 배포본(deploy/index.html)을 로컬 HTTP로 열어 실제 조작으로 확인한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { launchOptions } from "../helpers/browser.mjs";

const SEED = 4242;
let dir, html, server, origin, browser;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-convenience-"));
  const result = await build({ outFile: path.join(dir, "index.html") });
  html = fs.readFileSync(result.outFile, "utf8");
  server = http.createServer((req, res) => {
    if (new URL(req.url ?? "/", "http://x").pathname !== "/index.html") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const openApp = async ({ permissions = [] } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR", permissions });
  ctx.setDefaultTimeout(15_000);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};
const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const openPuzzle = async page => {
  await page.locator("#open-difficulty").click();
  await page.locator('#open-difficulty-list [data-value="medium"]').click();
  await page.locator("#open-seed").fill(String(SEED));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(SEED, "medium");
};
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const openTools = async page => {
  await page.locator("#open-play-tools").click();
  await page.locator("#play-tools[open]").waitFor();
};

test("색칠·메모 모두 지우기(8-05·8-06): 해당 것만 지우고 되돌리기 한 번으로 돌아온다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const made = await openPuzzle(page);
    const blanks = made.puzzle.flatMap((d, i) => (d ? [] : [i]));
    // 메모 한 칸(메모 모드로 후보 하나), 숫자 한 칸, 색 두 칸
    await cell(page, blanks[1]).click();
    await page.keyboard.press(String(made.solution[blanks[1]]));
    await cell(page, blanks[0]).click();
    await page.keyboard.press("n");
    await page.keyboard.press(String(made.solution[blanks[0]]));
    await page.keyboard.press("n");
    await page.locator("#color-mode").click();
    await cell(page, blanks[2]).click();
    await page.keyboard.press("1");
    await cell(page, blanks[3]).click();
    await page.keyboard.press("2");
    await page.locator("#color-mode").click();
    const colored = await page.locator(".cell.has-mark").count();
    assert.ok(colored >= 2, `색칠 ${colored}칸`);
    const digitsBefore = await page.locator(".cell.is-given").count();

    await openTools(page);
    await page.locator("#clear-all-colors").click();
    assert.equal(await page.locator(".cell.has-mark").count(), 0, "색이 모두 지워졌다");
    assert.equal(await page.locator(".cell.is-given").count(), digitsBefore, "숫자는 그대로");

    await page.keyboard.press("z");
    assert.equal(await page.locator(".cell.has-mark").count(), colored, "되돌리기 한 번으로 색이 돌아온다");

    await openTools(page);
    await page.locator("#clear-all-notes").click();
    assert.equal(await page.locator(".cell.has-notes").count(), 0, "메모가 보이지 않는다");
    assert.equal(await page.locator(".cell.has-mark").count(), colored, "색은 그대로");
    await page.keyboard.press("z");
    assert.ok((await page.locator(".cell.has-notes").count()) > 0, "되돌리면 메모가 돌아온다");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("메모 모두 지우기 직후 힌트(S13-F1): 비워 둔 메모로 따로 알리고 힌트 횟수에 세지 않으며, 메모 해제 뒤 힌트가 이어진다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const made = await openPuzzle(page);
    const blanks = made.puzzle.flatMap((d, i) => (d ? [] : [i]));
    const savedHints = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "{}").hints ?? null);
    // 메모 한 칸 → 메모 모두 지우기
    await cell(page, blanks[0]).click();
    await page.keyboard.press("n");
    await page.keyboard.press(String(made.solution[blanks[0]]));
    await page.keyboard.press("n");
    await openTools(page);
    await page.locator("#clear-all-notes").click();
    await page
      .locator("#play-tools[open]")
      .waitFor({ state: "detached" })
      .catch(() => {});
    await page.waitForFunction(() => /"noteDefined":"[01]*"/.test(localStorage.getItem("sudoku.current") ?? ""));

    await page.keyboard.press("h");
    const card = page.locator("#hint-card");
    await card.waitFor({ state: "visible" });
    await page.waitForFunction(() =>
      /메모가 모두 비어 있어요/.test(document.querySelector("#hint-card")?.textContent ?? "")
    );
    const text = (await card.textContent()) ?? "";
    assert.doesNotMatch(text, /정답이 빠져/, "메모 오류로 알리지 않는다");
    assert.doesNotMatch(text, /\d행 \d열/, "칸 목록을 늘어놓지 않는다");
    assert.equal(await page.locator("#hint-apply .btn-label").textContent(), "메모 해제");
    assert.equal(await savedHints(), 0, "힌트 횟수에 세지 않는다");

    await page.locator("#hint-apply").click();
    await card.waitFor({ state: "hidden" });
    assert.equal(await page.locator(".cell.has-notes").count(), 0, "자동 후보가 꺼져 있으면 판은 그대로 보인다");
    await page.waitForFunction(() => !/"noteDefined":"[01]*1/.test(localStorage.getItem("sudoku.current") ?? ""));

    // 다시 누르면 보통 힌트가 나오고 이때 한 번 센다
    await page.keyboard.press("h");
    await card.waitFor({ state: "visible" });
    await page.waitForFunction(
      () => !/메모가 모두 비어 있어요/.test(document.querySelector("#hint-card")?.textContent ?? "")
    );
    assert.doesNotMatch((await card.textContent()) ?? "", /정답이 빠져/);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "{}").hints === 1);
    await page.keyboard.press("Escape");

    // 메모 해제는 되돌리기 한 번 — 다시 비워 둔 상태로 돌아간다
    await page.keyboard.press("z");
    await page.waitForFunction(() => /"noteDefined":"[01]*1/.test(localStorage.getItem("sudoku.current") ?? ""));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퍼즐 문자열 복사(8-09): 81자리, 처음 퍼즐과 지금 숫자를 구분하고 실패하면 직접 복사할 글을 보인다", async () => {
  const { ctx, page, errors } = await openApp({ permissions: ["clipboard-read", "clipboard-write"] });
  try {
    const made = await openPuzzle(page);
    const at = made.puzzle.indexOf(0);
    await cell(page, at).click();
    await page.keyboard.press(String(made.solution[at]));
    await openTools(page);
    await page.locator("#copy-puzzle").click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), made.puzzle.join(""));
    assert.match((await page.locator("#play-tools [role=status]").first().textContent()) ?? "", /복사했어요/);
    await page.locator("#copy-board").click();
    const board = made.puzzle.map((d, i) => (i === at ? made.solution[at] : d));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), board.join(""));
    assert.equal(await page.locator("#copy-fallback").evaluate(n => n.classList.contains("is-invisible")), true);

    // 클립보드가 막히면 복사했다고 말하지 않고 선택된 글을 보여 준다
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("denied")) });
    });
    await page.locator("#copy-puzzle").click();
    await page.locator("#copy-fallback:not(.is-invisible)").waitFor();
    assert.equal(await page.locator("#copy-fallback").inputValue(), made.puzzle.join(""));
    assert.doesNotMatch((await page.locator("#play-tools").textContent()) ?? "", /복사했어요/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("직접 입력 자동 이동(8-10): 숫자를 넣으면 다음 칸으로, 마지막 칸에서 멈추고, 지우기·끄기에서는 움직이지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator('#open-tabs button[data-value="custom"]').click();
    await page.locator("#open-editor").click();
    await page.locator("#edit-check").waitFor();
    await cell(page, 0).click();
    await page.keyboard.type("123");
    assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), "3");
    assert.equal(await cell(page, 2).textContent(), "3");
    await page.keyboard.press("Backspace");
    assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), "3", "지우기는 움직이지 않는다");
    // 마지막 칸: 처음으로 돌아가 덮어쓰지 않는다
    await cell(page, 80).click();
    await page.keyboard.press("7");
    assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), "80");
    assert.equal(await cell(page, 0).textContent(), "1");
    // 끄면 제자리
    await page.locator("#open-settings").click();
    await page.locator("#set-edit-advance").click();
    await page.keyboard.press("Escape");
    await cell(page, 10).click();
    await page.keyboard.press("4");
    assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), "10");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("풀이 도구(S12): 짧은 가로 화면에서도 줄이 눌려 잘리지 않고, 안에서 스크롤해 모든 도구에 닿는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.setViewportSize({ width: 844, height: 390 });
    await openPuzzle(page);
    await openTools(page);
    const clipped = await page.evaluate(
      () =>
        [...document.querySelectorAll("#play-tools .field-row")].filter(r => r.scrollHeight > r.clientHeight + 1).length
    );
    assert.equal(clipped, 0, "설정 줄이 대화상자 높이에 눌려 잘리지 않는다");
    const last = page.locator("#favorite-puzzle");
    await last.scrollIntoViewIfNeeded();
    assert.equal(await last.isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
