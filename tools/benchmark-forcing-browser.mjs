// Compare G to first rendered explanation in the real single-file build.
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { serializeGame } from "../js/core/game.js";
import { fixtureGame, forcingFixtures } from "../tests/helpers/forcing-hints.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";

const fixtures = [
  forcingFixtures.find(f => f.step.forcing && f.fullFrames === 11),
  forcingFixtures.find(f => f.step.forcingNet && !f.step.forcingNet.split),
  forcingFixtures.find(f => f.step.forcingNet?.split),
];

const summarize = values => {
  const sorted = values.slice().sort((a, b) => a - b);
  const q = p => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
  return { median: q(0.5), p95: q(0.95), max: q(1) };
};

const dir = mkdtempSync(path.join(os.tmpdir(), "sudoku-forcing-perf-"));
const app = await build({ outFile: path.join(dir, "index.html") });
const html = readFileSync(app.outFile);
const server = http.createServer((req, res) => {
  if (req.url !== "/index.html") return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "text/html" }).end(html);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch(launchOptions(chromium));

async function pageFor(saved, beta, rate, fallback) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript(
    ({ saved, beta, fallback }) => {
      globalThis.localStorage.setItem("sudoku.current", JSON.stringify(saved));
      globalThis.localStorage.setItem("sudoku.settings", JSON.stringify({ simplifyForcingHints: beta, pad: "show" }));
      if (fallback) {
        globalThis.Worker = class extends globalThis.Worker {
          postMessage() {
            throw new Error("benchmark Worker postMessage unavailable");
          }
        };
      }
    },
    { saved, beta, fallback }
  );
  const page = await context.newPage();
  if (rate > 1) {
    const session = await context.newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate });
  }
  await page.goto(url);
  await page.locator("#continue-game").click();
  return { context, page };
}

const sample = ({ page }) =>
  page.evaluate(async () => {
    const card = globalThis.document.querySelector("#hint-card");
    const step = globalThis.document.querySelector("#hint-step");
    const start = performance.now();
    const view = await new Promise((resolve, reject) => {
      const observer = new globalThis.MutationObserver(() => {
        if (card.hasAttribute("hidden")) return;
        observer.disconnect();
        clearTimeout(timeout);
        const updated = performance.now();
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(() =>
            resolve({
              total: performance.now() - start,
              updated: updated - start,
            })
          )
        );
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        reject(new Error("G did not open"));
      }, 15000);
      observer.observe(card, { attributes: true, attributeFilter: ["hidden"] });
      step.click();
    });
    globalThis.document.querySelector('button[aria-label="힌트 닫기"]').click();
    return view;
  });

try {
  // The last profile pairs a failed postMessage at both settings, with real main-thread fallback.
  for (const [rate, fallback] of [
    [1, false],
    [4, false],
    [1, true],
  ]) {
    const off = [],
      on = [],
      added = [],
      updateOff = [],
      updateOn = [];
    for (const [i, fixture] of fixtures.entries()) {
      const saved = serializeGame(fixtureGame(fixture));
      const contexts = [await pageFor(saved, false, rate, fallback), await pageFor(saved, true, rate, fallback)];
      try {
        for (let k = -2; k < 10; k++) {
          const pair = [];
          for (const j of (i + k) % 2 ? [1, 0] : [0, 1]) {
            await contexts[j].page.bringToFront();
            pair[j] = await sample(contexts[j]);
          }
          if (k < 0) continue;
          off.push(pair[0].total);
          on.push(pair[1].total);
          updateOff.push(pair[0].updated);
          updateOn.push(pair[1].updated);
          added.push(pair[1].total - pair[0].total);
        }
        const notes = await contexts[1].page.evaluate(() =>
          JSON.parse(globalThis.localStorage.getItem("sudoku.current"))
        );
        assert.equal(notes.board, saved.board);
        assert.deepEqual(notes.notes, saved.notes);
        assert.deepEqual(notes.history, []);
      } finally {
        for (const entry of contexts) await entry.context.close();
      }
    }
    console.log(
      JSON.stringify({
        browser: browser.version(),
        rate,
        fallback,
        cases: fixtures.length,
        repeats: 10,
        endToEndOff: summarize(off),
        endToEndOn: summarize(on),
        added: summarize(added),
        domOff: summarize(updateOff),
        domOn: summarize(updateOn),
      })
    );
  }
} finally {
  await browser.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
