/* global document, window */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cpus, loadavg, release, totalmem } from "node:os";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { createGame, fillNotes, place, serializeGame } from "../js/core/game.js";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";
import { installD2, routeD2 } from "./save-d2-trace.mjs";

const { values } = parseArgs({
  options: {
    profiles: { type: "string", default: "2,60,400" },
    trials: { type: "string", default: "5" },
    quick: { type: "boolean" },
    light: { type: "boolean" },
    throttle: { type: "string", default: "1" },
  },
});
const { quick, light } = values;
const trials = Number(values.trials);
const throttle = Number(values.throttle);
assert.ok(Number.isInteger(trials) && trials > 0);
assert.ok(Number.isFinite(throttle) && throttle >= 1);
const profiles = values.profiles.split(",").map(Number);
assert.ok(profiles.every(n => Number.isInteger(n) && n >= 0));
const blankUrl = "/d2-seed";
const emit = row => console.log(JSON.stringify(row));
const utf8 = text => Buffer.byteLength(text);
const game = Object.assign(createGame(4242, "easy"), { attemptId: "product-bench" });
const [field, last] = game.puzzle.flatMap((digit, index) => (digit ? [] : [index]));
const digit = String(game.solution[field]);
const lastDigit = String(game.solution[last]);
game.board = game.solution.slice();
game.board[field] = game.board[last] = 0;
const current = JSON.stringify(serializeGame(game));
const keep = count =>
  Array.from({ length: count }, (_, i) => {
    const kept = Object.assign(createGame(2000 + i, "easy"), { attemptId: "bench-kept-" + i });
    fillNotes(kept);
    const open = kept.puzzle.flatMap((digit, index) => (digit ? [] : [index]));
    for (const index of open.slice(0, 25)) place(kept, index, kept.solution[index]);
    return serializeGame(kept);
  });
const large = keep(Math.max(...profiles));
const fixture = count =>
  count ? { "sudoku.current": current, "sudoku.library": JSON.stringify(large.slice(0, count)) } : {};
const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(new URL("../", import.meta.url).pathname);
const readSystem = path =>
  readFile(path, "utf8").then(
    text => text.trim(),
    () => null
  );
emit({
  kind: "environment",
  browser: browser.version(),
  node: process.version,
  os: await readSystem("/etc/os-release"),
  kernel: release(),
  cpu: cpus()[0]?.model,
  vcpus: cpus().length,
  memory: totalmem(),
  quota: await readSystem("/sys/fs/cgroup/cpu.max"),
  memoryLimit: await readSystem("/sys/fs/cgroup/memory.max"),
  cpuAtStart: await readSystem("/sys/fs/cgroup/cpu.stat"),
  loadAtStart: loadavg(),
  launch: launchOptions(chromium),
  options: values,
  puzzleSeed: 4242,
  keptSeeds: [2000, 2000 + large.length - 1],
});

async function newPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  if (throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  }
  return page;
}

const ready = async page => {
  await page.waitForFunction(() => window.d2?.boot.ready);
  return page.evaluate(() => ({
    ...window.d2.boot,
    nav: performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd,
    visible: document.visibilityState,
  }));
};

const arm = (page, name) => page.evaluate(name => window.d2.arm(name), name);
const finish = (page, options = {}) => page.evaluate(options => window.d2.finish(options), options);
const measure = async (page, name, action, wait = 0) => {
  await arm(page, name);
  try {
    await action();
  } catch (error) {
    return { ...(await finish(page, { wait })), error: String(error) };
  }
  return finish(page, { wait });
};
const click = (page, selector) => page.locator(selector).click();
const fieldClick = page => click(page, `.cell[data-index="${field}"]`);
const settings = (page, tone) => click(page, `#set-scheme button[data-value="${tone}"]`);
const board = page => page.evaluate(() => window.d2.store.read("sudoku.current").value?.board);
const basic = async (page, rows) => {
  await click(page, "#continue-game");
  await fieldClick(page);
  for (const key of [digit, "Delete"]) await measure(page, "warmup", () => page.keyboard.press(key));
  for (let i = 0; i < (quick ? 4 : 40); i++) {
    const key = i % 2 ? "Delete" : digit;
    const row = await measure(page, "input", () => page.keyboard.press(key));
    row.expected = i % 2 ? "0" : digit;
    row.observed = (await board(page))?.[field];
    rows.push(row);
  }
  for (let i = 0; i < (quick ? 2 : 6); i++) {
    const keys = Array.from({ length: 12 }, (_, j) => (j % 2 ? "Delete" : digit));
    const row = await measure(page, "burst", () => page.evaluate(keys => window.d2.synthetic(keys), keys));
    rows.push({ ...row, expected: "0", observed: (await board(page))?.[field] });
  }
  if (light) return;
  await click(page, "#note-mode");
  for (let i = 0; i < (quick ? 2 : 20); i++) {
    const row = await measure(page, "candidate", () => page.keyboard.press(digit));
    const note = await page.evaluate(field => window.d2.store.read("sudoku.current").value?.notes?.[field], field);
    rows.push({ ...row, expected: i % 2 ? false : true, observed: Boolean(note & (1 << (Number(digit) - 1))) });
  }
  await click(page, "#note-mode");
  for (let i = 0; i < (quick ? 2 : 20); i++) {
    rows.push(await measure(page, "undo", () => page.keyboard.press("Control+z")));
    rows.push(await measure(page, "redo", () => page.keyboard.press("Control+y")));
  }
  if (!quick) {
    const row = await measure(page, "paced-stream", async () => {
      for (let i = 0; i < 40; i++) await page.keyboard.press(i % 2 ? "Delete" : digit, { delay: 18 });
    });
    rows.push({ ...row, expected: "0", observed: (await board(page))?.[field] });
  }
};

const peerWork = async (context, page, rows) => {
  await click(page, "#go-home");
  await click(page, "#open-settings");
  const peer = await newPage(context);
  try {
    await peer.goto(server.origin);
    await ready(peer);
    await click(peer, "#open-settings");
    for (let i = 0; i < (quick ? 1 : 10); i++) {
      const tone = i % 2 ? "dark" : "light";
      const opposite = i % 2 ? "light" : "dark";
      const a = await measure(page, "peer-alternate", () => settings(page, tone));
      const b = await measure(peer, "peer-alternate", () => settings(peer, opposite));
      rows.push({ label: "peer-alternate-pair", a, b });
    }
    for (let i = 0; i < (quick ? 1 : 10); i++) {
      const tone = i % 2 ? "light" : "dark";
      const opposite = i % 2 ? "dark" : "light";
      const [a, b] = await Promise.all([
        measure(page, "peer-simultaneous", () => settings(page, tone)),
        measure(peer, "peer-simultaneous", () => settings(peer, opposite)),
      ]);
      rows.push({ label: "peer-simultaneous-pair", a, b });
    }
  } finally {
    await peer.close();
  }
  await page.keyboard.press("Escape");
};

const download = async (page, name, action, rows) => {
  const start = performance.now();
  const [file, row] = await Promise.all([
    page.waitForEvent("download").then(
      file => ({ file, eventMs: performance.now() - start }),
      error => ({ error: String(error) })
    ),
    measure(page, name, action),
  ]);
  const contents = file.file && (await readFile(await file.file.path(), "utf8"));
  rows.push({
    ...row,
    downloadMs: file.eventMs,
    downloadError: file.error,
    fileBytes: contents ? utf8(contents) : undefined,
    format: contents ? (JSON.parse(contents).format ?? JSON.parse(contents).version) : undefined,
  });
  return contents;
};

async function lifecycle(page, idb, rows) {
  await click(page, "#open-records");
  const backup = await download(page, "export", () => click(page, "#backup-export"), rows);
  await page.keyboard.press("Escape");
  await click(page, "#continue-game");
  await fieldClick(page);
  if (idb) await download(page, "recovery", () => page.evaluate(() => window.testRecoveryDownload()), rows);
  await measure(page, "setup-last", () => page.keyboard.press(digit));
  await click(page, `.cell[data-index="${last}"]`);
  rows.push(
    await measure(page, "complete", async () => {
      await page.keyboard.press(lastDigit);
      await page.locator("#result-card:not([hidden])").waitFor();
    })
  );
  rows.at(-1).credited = await page.evaluate(
    () => window.d2.store.read("sudoku.attempts").value?.done?.includes("product-bench") ?? false
  );
  if (!backup) return;
  await click(page, "#go-home");
  await click(page, "#open-records");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), click(page, "#backup-import")]);
  await chooser.setFiles({ name: "d2.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await click(page, "#backup-restore");
  const start = performance.now();
  const [navigation] = await Promise.all([page.waitForEvent("framenavigated"), click(page, "#backup-restore")]);
  rows.push({
    label: "import-and-reopen",
    wallMs: performance.now() - start,
    url: navigation.url(),
    boot: await ready(page),
  });
}

let failures = 0;
try {
  for (let trial = 0; trial < trials; trial++) {
    for (const count of profiles) {
      const raw = fixture(count);
      for (const idb of trial % 2 ? [true, false] : [false, true]) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const recorded = {
          kind: "trial",
          count,
          idb,
          trial,
          rawMapBytes: utf8(JSON.stringify(raw)),
          sourceBytes: Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, utf8(value)])),
          load: loadavg(),
          rows: [],
        };
        try {
          await context.route("**" + blankUrl, route =>
            route.fulfill({ contentType: "text/html", body: "<!doctype html>" })
          );
          await context.addInitScript(installD2, { bytes: !light, seedData: raw, blankUrl });
          await routeD2(context, idb);
          const page = await newPage(context);
          await page.goto(server.origin + blankUrl);
          await page.goto(server.origin);
          recorded.initial = await ready(page);
          assert.equal(recorded.initial.kind, "legacy");
          if (idb) {
            recorded.migration = await page.evaluate(async () => {
              const backup = window.testMigrationSource();
              const start = performance.now();
              const result = await window.testMigrateSave(backup);
              return { kind: result.kind, ms: performance.now() - start };
            });
            assert.equal(recorded.migration.kind, "migrated");
            await page.reload();
            recorded.activated = await ready(page);
            assert.equal(recorded.activated.kind, "idb");
          }
          if (count) {
            await basic(page, recorded.rows);
            if (!light) {
              await peerWork(context, page, recorded.rows);
              await lifecycle(page, idb, recorded.rows);
            }
          }
          await page.reload();
          recorded.reopen = await ready(page);
          recorded.origin = await page.evaluate(() => window.navigator.storage.estimate());
          recorded.storage = await page.evaluate(() => {
            const store = window.d2.store;
            return {
              status: store.status,
              current: store.text("sudoku.current")?.length,
              library: store.read("sudoku.library").value?.length,
            };
          });
          assert.equal(recorded.reopen.kind, idb ? "idb" : "legacy");
          if (!idb) assert.equal(recorded.reopen.opens, 0);
        } catch (error) {
          failures++;
          recorded.error = String(error.stack ?? error);
        } finally {
          await context.close();
          emit(recorded);
        }
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
  emit({ kind: "end", cpu: await readSystem("/sys/fs/cgroup/cpu.stat"), load: loadavg(), failures });
}
process.exitCode = failures ? 1 : 0;
