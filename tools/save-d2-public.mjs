/* global localStorage, window */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { createGame, serializeGame } from "../js/core/game.js";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";

const [base, candidate = process.cwd()] = process.argv.slice(2);
assert.ok(base, "usage: node tools/save-d2-public.mjs BASE_BUILD_DIR [CURRENT_BUILD_DIR]");
const files = ["deploy/index.html", ...(await readdir(join(base, "deploy-pages"))).map(n => "deploy-pages/" + n)];
assert.deepEqual(await readdir(join(base, "deploy-pages")), await readdir(join(candidate, "deploy-pages")));
const hashes = {};
for (const name of files) {
  const first = await readFile(join(base, name));
  const second = await readFile(join(candidate, name));
  assert.ok(first.equals(second), name);
  hashes[name] = { bytes: second.length, sha256: createHash("sha256").update(second).digest("hex") };
}

const game = createGame(4242, "easy");
const field = game.puzzle.indexOf(0);
const digit = String(game.solution[field]);
const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(candidate);
const modes = [
  { name: "file", url: pathToFileURL(join(candidate, "deploy/index.html")).href },
  { name: "http", url: server.origin + "/deploy/index.html" },
  { name: "pages-offline", url: server.origin + "/deploy-pages/index.html" },
];
try {
  for (const mode of modes) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.addInitScript(game => {
        if (localStorage.getItem("sudoku.current") === null)
          localStorage.setItem("sudoku.current", JSON.stringify(game));
        const original = window.IDBFactory.prototype.open;
        window.openCount = 0;
        window.IDBFactory.prototype.open = function (...args) {
          window.openCount++;
          return original.apply(this, args);
        };
      }, serializeGame(game));
      await page.goto(mode.url);
      if (mode.name === "pages-offline") {
        await page.waitForFunction(() => window.navigator.serviceWorker.controller);
        await context.setOffline(true);
      }
      await page.locator("#continue-game").click();
      await page.locator(`.cell[data-index="${field}"]`).click();
      await page.keyboard.press(digit);
      await page.waitForFunction(
        ([field, digit]) => JSON.parse(localStorage.getItem("sudoku.current")).board[field] === digit,
        [field, digit]
      );
      mode.before = await page.evaluate(() => window.openCount);
      await page.reload();
      await page.locator("#continue-game").click();
      const value = await page.locator(`.cell[data-index="${field}"]`).textContent();
      assert.equal(value.trim(), digit);
      mode.after = await page.evaluate(() => window.openCount);
      assert.deepEqual([mode.before, mode.after], [0, 0]);
      mode.saved = value.trim();
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(
  JSON.stringify(
    { hashes, modes: modes.map(({ name, before, after, saved }) => ({ name, before, after, saved })) },
    null,
    2
  )
);
