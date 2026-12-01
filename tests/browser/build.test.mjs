// 한 파일짜리 배포본을 임시 폴더에 만들고, 그 파일 하나만 제공하는 서버에서 실제 Chromium으로 연다.
// 다른 요청은 모두 막는다 → 번들이 외부 파일 없이 혼자 도는지 확인한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { generate } from "../../js/core/sudoku.js";
import { launchOptions } from "../helpers/browser.mjs";

const SEED = 4242;
let dir, html, server, origin, browser;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-build-"));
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

/** 페이지를 열고, 오류와 바깥 요청을 모은다 */
const openPage = async (query = `?seed=${SEED}`) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  page.on("request", r => requests.push(r.url()));
  await page.goto(`${origin}/index.html${query}`);
  await page.locator(".cell").first().waitFor();
  return { page, errors, requests };
};

test("배포본은 오류 없이 열리고 바깥 파일을 요청하지 않는다", async () => {
  const { page, errors, requests } = await openPage();
  assert.deepEqual(errors, []);
  assert.deepEqual(
    requests.filter(u => !u.startsWith(`${origin}/index.html`) && !u.startsWith("data:")),
    []
  );
  assert.equal(await page.locator(".cell").count(), 81);
  await page.close();
});

test("시드로 연 판은 코어가 만든 퍼즐과 같다", async () => {
  const { page } = await openPage();
  const { puzzle } = generate(SEED, "medium");
  const shown = await page.locator(".cell").evaluateAll(cells => cells.map(c => Number(c.textContent || 0)));
  assert.deepEqual(shown, puzzle);
  const givens = await page.locator(".cell.given").count();
  assert.equal(givens, puzzle.filter(d => d).length);
  await page.close();
});

test("빈칸에 숫자를 넣고 지울 수 있고, 주어진 칸은 바뀌지 않는다", async () => {
  const { page } = await openPage();
  const { puzzle, solution } = generate(SEED, "medium");
  const empty = puzzle.indexOf(0);
  const given = puzzle.findIndex(d => d);
  const cell = page.locator(`.cell[data-index="${empty}"]`);

  await cell.click();
  await page.keyboard.press(String(solution[empty]));
  assert.equal(await cell.textContent(), String(solution[empty]));
  await page.keyboard.press("Backspace");
  assert.equal(await cell.textContent(), "");

  await page.locator(`.cell[data-index="${given}"]`).click();
  await page.locator('.pad .btn[data-value="0"]').click();
  assert.equal(await page.locator(`.cell[data-index="${given}"]`).textContent(), String(puzzle[given]));
  await page.close();
});

test("겹치는 숫자는 충돌로 표시된다", async () => {
  const { page } = await openPage();
  const { puzzle } = generate(SEED, "medium");
  // 같은 행에 이미 있는 숫자를 빈칸에 넣는다
  const empty = puzzle.indexOf(0);
  const row = Math.floor(empty / 9);
  const dup = puzzle.slice(row * 9, row * 9 + 9).find(d => d);
  await page.locator(`.cell[data-index="${empty}"]`).click();
  await page.locator(`.pad .btn[data-value="${dup}"]`).click();
  assert.ok((await page.locator(".cell.conflict").count()) >= 2);
  await page.close();
});

test("정답을 모두 채우면 완성 메시지가 뜬다", async () => {
  const { page } = await openPage();
  const { puzzle, solution } = generate(SEED, "medium");
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await page.locator(`.cell[data-index="${i}"]`).click();
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator(".status.won").waitFor();
  assert.match((await page.getByTestId("status").textContent()) ?? "", /완성/);
  await page.close();
});

test("새 게임은 난이도에 맞는 새 판을 만든다", async () => {
  const { page } = await openPage();
  await page.getByTestId("difficulty").selectOption("easy");
  await page.getByTestId("new-game").click();
  const givens = await page.locator(".cell.given").count();
  assert.ok(givens >= 40, `힌트 ${givens}개`);
  await page.close();
});
