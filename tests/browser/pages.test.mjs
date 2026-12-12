// GitHub Pages 배포본: 설치형 앱 파일이 있고, 한 번 연 뒤에는 인터넷 없이도 열리고 새 퍼즐을 만들 수 있다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { buildPages } from "../../tools/build.mjs";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { launchOptions } from "../helpers/browser.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
};
let dir, server, base, browser;
/** 서버 장애 흉내: index.html을 이 상태로 돌려준다 */
let shellStatus = 200;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-pages-"));
  await buildPages({ outDir: dir });
  server = http.createServer((req, res) => {
    const name = req.url === "/" ? "index.html" : decodeURIComponent((req.url ?? "/").split("?")[0].slice(1));
    if (name === "index.html" && shellStatus !== 200) {
      res.writeHead(shellStatus, { "Content-Type": "text/html" });
      return res.end("<title>Unavailable</title>");
    }
    if (name === "other.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end("<title>Other page</title>");
    }
    const file = path.join(dir, name);
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const menuReady = page => page.locator("#mode-list .menu-row").first().waitFor();
const boardReady = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
/** 번호로 열기 */
const openPuzzle = async (page, seed, difficulty = "easy") => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await boardReady(page);
};

test("한 번 연 뒤에는 서버 장애·오프라인에서도 열리고, 이어서 하기와 새 퍼즐 만들기가 된다", async () => {
  const context = await browser.newContext({ locale: "ko-KR" });
  const errors = [];
  try {
    await context.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      window.d1Opens = 0;
      IDBFactory.prototype.open = function (...args) {
        window.d1Opens++;
        return open.apply(this, args);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(base);
    await menuReady(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => window.d1Opens), 0);

    // 서버가 페이지를 못 주면 저장본을 연다. 같은 주소 아래 다른 페이지는 가로채지 않는다
    shellStatus = 503;
    await page.reload();
    await menuReady(page);
    await page.goto(new URL("other.html", base).href);
    assert.equal(await page.title(), "Other page");
    await page.close();
    shellStatus = 200;

    await context.setOffline(true);
    const offline = await context.newPage();
    offline.on("pageerror", e => errors.push(e.message));
    await offline.goto(new URL("index.html", base).href);
    await menuReady(offline);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));
    const icon = await offline.evaluate(async src => (await fetch(src)).text(), manifest.icons[0].src);
    assert.equal(icon, fs.readFileSync(path.join(dir, "icon.svg"), "utf8"), "설치 아이콘도 오프라인에서 열린다");

    // 오프라인에서 새 퍼즐을 만들고(Worker), 숫자를 넣고, 다시 열어 이어서 한다
    const seed = 777;
    const { puzzle, solution } = generate(seed, "easy");
    await openPuzzle(offline, seed);
    const empty = puzzle.indexOf(0);
    await offline.locator(`.cell[data-index="${empty}"]`).click();
    await offline.keyboard.press(String(solution[empty]));
    // 저장은 비동기 전환이라, 적힌 것을 확인한 뒤 다시 연다
    await offline.waitForFunction(
      ([at, digit]) => JSON.parse(localStorage.getItem("sudoku.current") ?? "{}").board?.[at] === digit,
      [empty, String(solution[empty])]
    );
    assert.equal(await offline.evaluate(() => window.d1Opens), 0);
    await offline.reload();
    await menuReady(offline);
    await offline.locator("#continue-game").click();
    await boardReady(offline);
    assert.equal(await offline.locator(`.cell[data-index="${empty}"]`).textContent(), String(solution[empty]));
    assert.equal(await offline.evaluate(() => window.d1Opens), 0);
    assert.deepEqual(errors, []);
  } finally {
    shellStatus = 200;
    await context.close();
  }
});
