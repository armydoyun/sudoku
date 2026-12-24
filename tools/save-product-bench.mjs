/* global document, IDBDatabase, IDBObjectStore, KeyboardEvent, localStorage, requestAnimationFrame, Storage, window */
// SAVE-01B2B3. Runs the product UI with its ordinary store or the existing migration test entry.
// node tools/save-product-bench.mjs [repetitions=3] > product-bench.json
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { createGame, fillNotes, place, serializeGame } from "../js/core/game.js";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";
import { openSettings } from "../tests/browser/helpers/app.mjs";
import { useProductStartup } from "../tests/browser/helpers/save-product.mjs";

const root = join(import.meta.dirname, "..");
const source = await readFile(join(root, "js/main.js"), "utf8");
const repetitions = Number(process.argv[2] ?? 3);
assert.ok(Number.isInteger(repetitions) && repetitions > 0);
const fields = [];
const game = Object.assign(createGame(4242, "easy"), { attemptId: "product-bench" });
game.puzzle.forEach((digit, index) => {
  if (!digit) fields.push(index);
});
const [field, last] = fields;
const digit = String(game.solution[field]);
const lastDigit = String(game.solution[last]);
game.board = game.solution.slice();
game.board[field] = game.board[last] = 0;
const current = JSON.stringify(serializeGame(game));

function fixture(count) {
  const library = Array.from({ length: count }, (_, i) => {
    const kept = Object.assign(createGame(2000 + i, "easy"), { attemptId: "bench-kept-" + i });
    fillNotes(kept);
    for (const index of kept.puzzle
      .map((digit, index) => (digit ? -1 : index))
      .filter(i => i >= 0)
      .slice(0, 25))
      place(kept, index, kept.solution[index]);
    return serializeGame(kept);
  });
  return { "sudoku.current": current, "sudoku.library": JSON.stringify(library) };
}

const profiles = { small: fixture(2), large: fixture(60) };
const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(root);
const report = { chromium: browser.version(), node: process.version, repetitions, profiles: {}, samples: [] };
for (const [name, raw] of Object.entries(profiles)) {
  report.profiles[name] = {
    rawMapBytes: Buffer.byteLength(JSON.stringify(raw)),
    currentBytes: Buffer.byteLength(current),
    libraryGames: JSON.parse(raw["sudoku.library"]).length,
  };
}

async function legacy(page) {
  await page.route("**/js/main.js", route =>
    route.fulfill({
      contentType: "text/javascript",
      body: source + "\nwindow.testStore = store;\n",
    })
  );
}

async function instrument(page) {
  await page.evaluate(async () => {
    const store = window.testStartup?.store ?? window.testStore;
    const { afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    await afterDirty(store);
    const trace = { tx: [], writes: [], jobs: [], longTasks: [], statuses: [] };
    const bytes = text => new TextEncoder().encode(text).length;
    const begin = (collection, args) => {
      const entry = { ...args, at: performance.now() };
      trace[collection].push(entry);
      return entry;
    };
    store.onStatus(status => begin("statuses", { status }));
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args);
      const entry = begin("tx", { mode: tx.mode, durability: tx.durability });
      for (const state of ["complete", "abort"])
        tx.addEventListener(state, () => Object.assign(entry, { state, end: performance.now() }));
      return tx;
    };
    for (const method of ["put", "delete"]) {
      const original = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        const key = String(method === "put" ? args[1] : args[0]);
        begin("writes", {
          method,
          key: key.startsWith("intent:") ? "intent" : key,
          bytes: method === "put" ? bytes(JSON.stringify(args[0])) : 0,
        });
        return original.apply(this, args);
      };
    }
    if (!window.testStartup) {
      for (const method of ["setItem", "removeItem"]) {
        const original = Storage.prototype[method];
        Storage.prototype[method] = function (key, value) {
          if (this === localStorage && key.startsWith("sudoku."))
            begin("writes", { method, key, bytes: method === "setItem" ? bytes(value) : 0 });
          return original.apply(this, arguments);
        };
      }
    }
    for (const method of ["keepAsync", "transaction"]) {
      const original = store[method];
      store[method] = async (...args) => {
        const entry = begin("jobs", { method, id: method === "keepAsync" ? args[0] : null });
        try {
          return await original(...args);
        } finally {
          entry.end = performance.now();
        }
      };
    }
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) trace.longTasks.push({ at: entry.startTime, duration: entry.duration });
      }).observe({ entryTypes: ["longtask"] });
    }
    window.saveBench = { store, trace, afterDirty };
  });
}

async function timed(page, selector, keys) {
  return page.evaluate(
    async ({ selector, keys }) => {
      const { store, trace, afterDirty } = window.saveBench;
      const start = performance.now();
      const eventMs = [];
      const frame = new Promise(resolve =>
        requestAnimationFrame(() => {
          const first = performance.now();
          requestAnimationFrame(() =>
            resolve({
              nextFrameMs: first - start,
              frameGapMs: performance.now() - first,
            })
          );
        })
      );
      if (selector) document.querySelector(selector).click();
      else
        for (const key of keys) {
          const before = performance.now();
          document.activeElement.dispatchEvent(
            new KeyboardEvent("keydown", {
              bubbles: true,
              cancelable: true,
              key,
              code: key === "Delete" ? key : "Digit" + key,
            })
          );
          eventMs.push(performance.now() - before);
        }
      const dispatchMs = performance.now() - start;
      const outcome = await afterDirty(store);
      const settledMs = performance.now() - start;
      const frames = await frame;
      const end = performance.now();
      const clip = entries =>
        entries
          .filter(e => e.at >= start && e.at < end)
          .map(e => ({
            ...e,
            at: e.at - start,
            ...(e.end === undefined ? {} : { end: e.end - start }),
          }));
      const jobs = clip(trace.jobs);
      const saves = jobs.filter(job => job.method === "keepAsync");
      let peakJobs = 0;
      for (const { at } of saves)
        peakJobs = Math.max(peakJobs, saves.filter(job => job.at <= at && (job.end ?? Infinity) >= at).length);
      return {
        dispatchMs,
        eventMs,
        settledMs,
        ...frames,
        outcome,
        peakJobs,
        status: clip(trace.statuses),
        jobs,
        tx: clip(trace.tx),
        writes: clip(trace.writes),
        longTasks: clip(trace.longTasks),
      };
    },
    { selector, keys }
  );
}

async function readDigit(page, field) {
  return page.evaluate(field => window.saveBench.store.read("sudoku.current").value?.board?.[field], field);
}

async function start(page, backend) {
  await (backend === "idb" ? useProductStartup(page) : legacy(page));
  await page.goto(server.origin);
  await page.waitForFunction(
    backend => (backend === "idb" ? window.testStartup?.kind === "idb" : window.testStore),
    backend
  );
  await instrument(page);
}

try {
  for (let trial = 0; trial < repetitions; trial++) {
    for (const [profile, raw] of Object.entries(profiles)) {
      for (const backend of trial % 2 ? ["idb", "ls"] : ["ls", "idb"]) {
        const context = await browser.newContext();
        try {
          const page = await context.newPage();
          page.setDefaultTimeout(8000);
          await page.goto(server.origin);
          await page.evaluate(raw => Object.entries(raw).forEach(([k, v]) => localStorage.setItem(k, v)), raw);
          if (backend === "idb") {
            await useProductStartup(page);
            await page.reload();
            await page.waitForFunction(() => typeof window.testMigrateSave === "function");
            const migrated = await page.evaluate(async () => {
              const { exportMigrationSource } = await import("/js/app/save-migration.js");
              return (await window.testMigrateSave(exportMigrationSource(localStorage))).kind;
            });
            assert.equal(migrated, "migrated");
            await page.reload();
            await page.waitForFunction(() => window.testStartup?.kind === "idb");
            await instrument(page);
          } else {
            await start(page, backend);
          }
          const sample = { trial, profile, backend, progress: [], burst: [], settings: [], peer: [] };
          await page.locator("#continue-game").click();
          await page.locator(`.cell[data-index="${field}"]`).click();
          await timed(page, null, [digit]);
          await timed(page, null, ["Delete"]);
          for (let i = 0; i < 18; i++) {
            sample.progress.push(await timed(page, null, [i % 2 ? "Delete" : digit]));
            assert.equal(await readDigit(page, field), i % 2 ? "0" : digit);
          }
          for (let i = 0; i < 6; i++) {
            const burst = Array.from({ length: 12 }, (_, i) => (i % 2 ? "Delete" : digit));
            sample.burst.push(await timed(page, null, burst));
            assert.equal(await readDigit(page, field), "0");
          }
          await page.locator("#go-home").click();
          await openSettings(page, "screen");
          const scheme = i => `#set-scheme button[data-value="${i % 2 ? "light" : "dark"}"]`;
          for (let i = 0; i < 8; i++) sample.settings.push(await timed(page, scheme(i)));
          const peer = await context.newPage();
          await start(peer, backend);
          await openSettings(peer, "screen");
          for (let i = 0; i < 8; i++) {
            const [writer, contender] = await Promise.all([timed(page, scheme(i)), timed(peer, scheme(i + 1))]);
            sample.peer.push({ writer, contender });
          }
          await peer.close();
          await page.keyboard.press("Escape");
          await openSettings(page, "data");
          const backupStart = performance.now();
          const [exportedFile, backup] = await Promise.all([
            page
              .waitForEvent("download")
              .then(download => ({ download, downloadEventMs: performance.now() - backupStart })),
            timed(page, "#backup-export"),
          ]);
          const { download, downloadEventMs } = exportedFile;
          const exported = await readFile(await download.path(), "utf8");
          assert.equal(JSON.parse(exported).data["sudoku.current"].attemptId, game.attemptId);
          sample.backup = { ...backup, downloadEventMs, bytes: Buffer.byteLength(exported) };
          await page.keyboard.press("Escape");
          await page.locator("#continue-game").click();
          await page.locator(`.cell[data-index="${field}"]`).click();
          await timed(page, null, [digit]);
          await page.locator(`.cell[data-index="${last}"]`).click();
          sample.finish = await timed(page, null, [lastDigit]);
          await page.locator("#result-card:not([hidden])").waitFor();
          const done = await page.evaluate(() => window.saveBench.store.read("sudoku.attempts").value.done);
          assert.ok(done.includes(game.attemptId));
          sample.intentsAfter = await page.evaluate(async () =>
            window.testStartup ? (await window.testStartup.intents.list()).intents.length : null
          );
          assert.equal(sample.finish.outcome, "clean");
          report.samples.push(sample);
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(report));
