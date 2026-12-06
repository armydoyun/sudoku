import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { build, buildPages } from "../../tools/build.mjs";
import { serializeGame } from "../../js/core/game.js";
import { findNextStep } from "../../js/core/hint.js";
import { explainStepForDetail } from "../../js/core/hint-explanation.js";
import { launchOptions } from "../helpers/browser.mjs";
import { fixtureGame, forcingFixtures } from "../helpers/forcing-hints.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};
const cases = [
  forcingFixtures.find(f => f.step.forcing && f.fullFrames === 11),
  forcingFixtures.find(f => f.step.forcingNet && !f.step.forcingNet.split),
  forcingFixtures.find(f => f.step.forcingNet?.split),
];
let origin, server, browser, dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-forcing-"));
  await build({ outFile: path.join(dir, "standalone", "index.html") });
  await buildPages({ outDir: path.join(dir, "pages") });
  server = http.createServer((req, res) => {
    const route = new URL(req.url, "http://localhost").pathname;
    const [, variant, ...parts] = route.split("/");
    const base = variant === "native" ? root : path.join(dir, variant);
    const file = path.resolve(base, parts.join("/") || "index.html");
    if (
      !["native", "standalone", "pages"].includes(variant) ||
      !file.startsWith(path.resolve(base) + path.sep) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    )
      return res.writeHead(404).end();
    res
      .writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" })
      .end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await browser?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

async function openFixture(t, fixture, config = {}) {
  const {
    variant = "standalone",
    beta = true,
    scheme = "light",
    viewport,
    mobile = false,
    worker,
    settingsProbe = false,
  } = config;
  const ctx = await browser.newContext({ locale: "ko-KR", viewport, isMobile: mobile, hasTouch: mobile });
  t.after(() => ctx.close());
  const game = fixtureGame(fixture);
  await ctx.addInitScript(
    ({ saved, beta, scheme }) => {
      if (sessionStorage.fixture) return;
      sessionStorage.fixture = "1";
      localStorage.setItem("sudoku.current", JSON.stringify(saved));
      localStorage.setItem("sudoku.settings", JSON.stringify({ simplifyForcingHints: beta, scheme, pad: "show" }));
    },
    { saved: serializeGame(game), beta, scheme }
  );
  if (worker) await ctx.addInitScript(worker);
  if (settingsProbe) {
    // Drive the real settings callback without shipping a switch before the release gate passes.
    await ctx.route("**/native/js/ui/dialogs.js", async route => {
      const response = await route.fetch();
      const source = await response.text();
      const anchor = "const set = patch => onChange({ ...getSettings(), ...patch });";
      assert.ok(source.includes(anchor));
      const body = source.replace(
        anchor,
        anchor + '\n    dialog.addEventListener("test-setting-change", event => set(event.detail));'
      );
      await route.fulfill({ response, body });
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  const workers = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("worker", worker => workers.push(worker.url()));
  await page.goto(`${origin}/${variant}/index.html`);
  await page.locator("#continue-game").click();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  return { ctx, page, game, workers, errors };
}

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current")));
const btn = page => page.locator("#hint-step");
const card = page => page.locator("#hint-card");
const dots = page => page.locator("#hint-dots");
const apply = page => page.locator("#hint-apply");
const slider = page => page.getByRole("slider", { name: "힌트 장면" });
const jump = async (page, key) => {
  await slider(page).focus();
  await page.keyboard.press(key);
};

for (const config of [
  { variant: "native", viewport: { width: 1280, height: 800 } },
  { viewport: { width: 390, height: 844 }, mobile: true, scheme: "dark" },
  { viewport: { width: 320, height: 568 }, mobile: true },
  { viewport: { width: 740, height: 360 }, mobile: true, scheme: "dark" },
]) {
  for (const [index, fixture] of cases.entries()) {
    for (const beta of [false, true]) {
      test(`G ${fixture.step.technique}${index === 2 ? " 분기" : ""}, ${config.variant ?? "Blob"} ${config.viewport.width}×${config.viewport.height}, Beta ${beta}`, async t => {
        const { page, game, workers, errors } = await openFixture(t, fixture, { ...config, beta });
        const hint = findNextStep(game, { simplifyForcingHints: beta });
        const frames = explainStepForDetail(hint.scene, game.board, "full");
        await page.locator('.cell[data-index="' + game.board.indexOf(0) + '"]').click();
        await page.keyboard.press("g");
        await card(page).waitFor();
        assert.equal(await dots(page).textContent(), `1/${frames.length}`);
        assert.equal(await apply(page).isDisabled(), true);
        assert.equal(await slider(page).getAttribute("aria-valuemax"), String(frames.length));
        assert.equal((await saved(page)).hints, 1);
        assert.deepEqual((await saved(page)).notes, game.notes);
        assert.equal((await saved(page)).board, game.board.join(""));
        assert.deepEqual((await saved(page)).history, []);
        await jump(page, "ArrowRight");
        assert.equal(await dots(page).textContent(), `2/${frames.length}`);
        assert.equal(await page.locator("#hint-text p").first().textContent(), frames[1].text);
        assert.ok(await page.locator(".hint-overlay .mark-assumed-in").count());
        await jump(page, "End");
        assert.equal(await dots(page).textContent(), `${frames.length}/${frames.length}`);
        const [cell, digit] = hint.scene.step.eliminations[0];
        const offMark = page.locator(`.hint-overlay .hint-candidates[data-cell="${cell}"] .mark-off`);
        assert.equal(await offMark.textContent(), String(digit));
        await page.getByRole("radio", { name: "결과만" }).click();
        assert.equal(await page.locator(".hint-overlay .mark-on").count(), 0);
        assert.equal(await offMark.textContent(), String(digit));
        await page.getByRole("radio", { name: "근거와 결과" }).click();
        await page.locator("#hint-detail-toggle").click();
        assert.equal(await dots(page).textContent(), "2/2");
        assert.equal(await apply(page).isEnabled(), true);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)
        );
        await apply(page).click();
        const done = await saved(page);
        assert.equal(done.board, game.board.join(""));
        assert.equal(done.hints, 1);
        assert.equal(done.history.length, 1);
        assert.equal(done.notes[cell], game.notes[cell] & ~(1 << (digit - 1)));
        await page.locator("#undo").click();
        assert.deepEqual((await saved(page)).notes, game.notes);
        await page.locator("#redo").click();
        assert.deepEqual((await saved(page)).notes, done.notes);
        assert.deepEqual(errors, []);
        assert.ok(
          workers.some(url =>
            config.variant === "native" ? url.endsWith("/js/workers/generate.js") : url.startsWith("blob:")
          )
        );
      });
    }
  }
}

test("a saved Beta G runs after the installed Pages app reloads offline", async t => {
  const { ctx, page, game, workers, errors } = await openFixture(t, cases[2], { variant: "pages" });
  const frames = explainStepForDetail(findNextStep(game, { simplifyForcingHints: true }).scene, game.board);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload();
  await page.locator("#continue-game").click();
  await btn(page).click();
  await card(page).waitFor();
  assert.equal(await dots(page).textContent(), `1/${frames.length}`);
  assert.ok(workers.some(url => url.startsWith("blob:")));
  assert.deepEqual(errors, []);
});

// Hold responses at the UI/Worker boundary to exercise exact interleavings.
const holdWorker = () => {
  window.hintJobs = [];
  window.Worker = class {
    postMessage(message) {
      window.hintJobs.push({ message, reply: response => this.onmessage({ data: { id: message.id, ...response } }) });
    }
  };
};
const jobs = page => page.evaluate(() => window.hintJobs.map(({ message }) => message));
const reply = (page, i, result, error) =>
  page.evaluate(({ i, result, error }) => window.hintJobs[i].reply({ result, error }), { i, result, error });
const setOption = async (page, value) => {
  await page.locator("#open-settings").click();
  const timer = page.locator("#set-timer");
  await timer.focus();
  await page.locator("#settings").evaluate((dialog, detail) => {
    dialog.dispatchEvent(new CustomEvent("test-setting-change", { detail: { simplifyForcingHints: detail } }));
  }, value);
  assert.equal(await timer.evaluate(input => document.activeElement === input), true);
  await page.locator("#settings-close").click();
};

test("setting changes invalidate pending G tickets while leaving older Worker jobs to finish", async t => {
  const { page, game, errors } = await openFixture(t, cases[0], {
    variant: "native",
    worker: holdWorker,
    settingsProbe: true,
  });
  const original = findNextStep(game);
  const simplified = findNextStep(game, { simplifyForcingHints: true });
  await btn(page).click();
  assert.equal(await btn(page).isDisabled(), true);
  assert.equal((await jobs(page))[0].args[1].simplifyForcingHints, true);
  await setOption(page, false);
  await setOption(page, true);
  await btn(page).click();
  assert.equal((await jobs(page))[1].args.length, 1, "abandoned job still holds the Beta slot");
  await reply(page, 0, simplified);
  assert.equal(await card(page).isHidden(), true);
  await reply(page, 1, original);
  await card(page).waitFor();
  assert.equal(await dots(page).textContent(), `1/${cases[0].fullFrames}`);
  await jump(page, "End");
  await page.locator("#hint").click();
  assert.equal((await jobs(page))[2].task, "hint");
  await apply(page).click();
  assert.equal((await saved(page)).history.length, 1);
  await reply(page, 2, original);
  assert.equal(await card(page).isHidden(), true, "applying ON G discards another pending hint");
  await page.locator("#undo").click();
  await btn(page).click();
  assert.equal((await jobs(page))[3].args[1].simplifyForcingHints, true);
  await reply(page, 3, null, "Invalid original forcing-chain proof");
  assert.match(await page.locator("#hint-feedback").textContent(), /힌트를 찾지 못했어요/);
  assert.equal(await card(page).isHidden(), true);
  assert.equal(await btn(page).isEnabled(), true);
  assert.deepEqual(errors, []);
});

test("setting changes keep H-only state, clear mixed G/H state, and preserve dialogue focus", async t => {
  const { page, game, errors } = await openFixture(t, cases[0], {
    variant: "native",
    worker: holdWorker,
    settingsProbe: true,
  });
  const original = findNextStep(game);
  const digit = page.locator("#hint");
  await digit.click();
  await setOption(page, false);
  assert.equal(await digit.isDisabled(), true);
  await reply(page, 0, original);
  await card(page).waitFor();
  await setOption(page, true);
  assert.equal(await card(page).isVisible(), true, "H open survives");
  await btn(page).click();
  await setOption(page, false);
  assert.equal(await card(page).isHidden(), true, "H open and G pending clear together");
  await reply(page, 1, original);
  assert.equal(await card(page).isHidden(), true);
  await btn(page).click();
  await reply(page, 2, original);
  await card(page).waitFor();

  await page.locator("#open-settings").click();
  await page.locator("#set-timer").click();
  await page.locator("#settings-close").click();
  assert.equal(await card(page).isVisible(), true, "an unrelated setting keeps G open");
  await digit.click();
  await setOption(page, true);
  assert.equal(await card(page).isHidden(), true, "G open and H pending clear together");
  await reply(page, 3, original);
  assert.equal(await card(page).isHidden(), true);
  assert.deepEqual(errors, []);
});

test("worker unavailability displays and applies the original G", async t => {
  const { page, game, workers, errors } = await openFixture(t, cases[0], {
    worker: () => {
      window.Worker = undefined;
    },
  });
  await btn(page).click();
  await card(page).waitFor();
  assert.equal(await dots(page).textContent(), `1/${cases[0].fullFrames}`);
  await jump(page, "End");
  await apply(page).click();
  const [cell, digit] = cases[0].step.eliminations[0];
  assert.equal((await saved(page)).notes[cell], game.notes[cell] & ~(1 << (digit - 1)));
  assert.equal((await saved(page)).history.length, 1);
  assert.deepEqual(workers, []);
  assert.deepEqual(errors, []);
});

test("G discards in-flight results after a move, pause and leaving the board", async t => {
  const { page, game } = await openFixture(t, cases[0], { worker: holdWorker });
  const result = findNextStep(game, { simplifyForcingHints: true });
  const target = game.board.indexOf(0);
  await btn(page).click();
  await page.locator(`.cell[data-index="${target}"]`).click();
  await page.keyboard.press(String(game.solution[target]));
  await reply(page, 0, result);
  assert.equal(await card(page).isHidden(), true);
  assert.equal((await saved(page)).board[target], String(game.solution[target]));
  await page.locator("#undo").click();

  await btn(page).click();
  await page.locator("#pause").click();
  await reply(page, 1, result);
  assert.equal(await card(page).isHidden(), true);
  await page.locator("#resume").click();

  await btn(page).click();
  await page.locator("#go-home").click();
  await reply(page, 2, result);
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
  assert.equal(await card(page).isHidden(), true);
  assert.equal((await saved(page)).hints, 0);
});
