/* global localStorage, window */
// SAVE-01C: identical fixtures and four parallel contexts per batch, with final reads in a third page.
import assert from "node:assert/strict";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { KEYS } from "../js/app/storage.js";
import { facts, fixture } from "../tests/helpers/save-race.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";

const counts = { same: 80, different: 20, guard: 20, import: 20 };
const parallel = 4;
const backupData = {
  [KEYS.current]: { ...JSON.parse(fixture()[KEYS.current]), elapsed: 1234 },
  [KEYS.settings]: { scheme: "dark" },
};

const root = fileURLToPath(new URL("..", import.meta.url));
const browser = await chromium.launch(launchOptions(chromium));
const report = {
  browser: browser.version(),
  node: process.version,
  availableParallelism: availableParallelism(),
  parallel,
  counts,
  samples: [],
};

async function loadPage(page, origin) {
  await page.goto(origin + "/save-independent-races");
  await page.evaluate(async () => {
    const [authority, idb, legacy, appBackup, coreBackup, saveRace, storage] = await Promise.all(
      [
        "/js/app/save-authority.js",
        "/js/app/idb-store.js",
        "/js/app/store.js",
        "/js/app/backup.js",
        "/js/core/backup.js",
        "/tests/helpers/save-race.mjs",
        "/js/app/storage.js",
      ].map(path => import(path))
    );
    window.race = { ...authority, ...idb, ...legacy, ...appBackup, ...coreBackup, ...saveRace, ...storage };
  });
}

function prepare(page, input) {
  return page.evaluate(async ({ backend, name, tab, reset }) => {
    const { KEYS: K, fixture, openAuthority, createStore, createIdbStore } = window.race;
    const initial = fixture();
    if (backend === "ls" && reset) {
      for (const [key, value] of Object.entries(initial)) localStorage.setItem(key, value);
    }
    if (reset) localStorage.setItem("other-game.current", "kept");
    const authority =
      backend === "idb"
        ? await openAuthority({
            name,
            tab,
            epoch: "race",
            ...(reset ? { initial: Object.fromEntries(Object.entries(initial).filter(([key]) => key !== K.rev)) } : {}),
          })
        : null;
    const store = authority
      ? createIdbStore(authority, tab)
      : createStore({ tab, area: localStorage, locks: navigator.locks });
    window.raceStore = { store, authority };
    store.note(K.current, store.read(K.current).text);
    const raw = authority
      ? authority.display.raw
      : Object.fromEntries(
          Object.keys(localStorage)
            .filter(key => key.startsWith("sudoku."))
            .map(key => [key, localStorage.getItem(key)])
        );
    return raw;
  }, input);
}

function write(page, tab, scenario) {
  return page.evaluate(
    async ({ tab, scenario, backupData }) => {
      const { plan, readBackup, makeBackup, restoreBackup } = window.race;
      const { store } = window.raceStore;
      const start = performance.now();
      if (scenario === "import" && tab === "A") {
        const decoded = readBackup(JSON.stringify(makeBackup(backupData, "2026-12-10T00:00:00.000Z")), [
          "easy",
          "medium",
          "hard",
          "expert",
        ]);
        if (!decoded?.data) throw new Error("Import fixture did not decode");
        const imported = await restoreBackup(store, decoded.data);
        return { imported, ms: performance.now() - start };
      }
      const { result, value } = await store.transaction(plan(store, tab, scenario === "import" ? "guard" : scenario));
      return { result, duplicate: value?.score?.duplicate ?? null, ms: performance.now() - start };
    },
    { tab, scenario, backupData }
  );
}

function readDisk(page, backend, name) {
  return page.evaluate(
    async ({ backend, name }) => {
      const { KEYS: K, openAuthority } = window.race;
      const authority = backend === "idb" && (await openAuthority({ name, epoch: "race", tab: "observer" }));
      try {
        if (authority) {
          const { raw, rev } = await authority.refresh();
          return { raw, rev: rev.n, otherGame: localStorage.getItem("other-game.current") };
        }
        const raw = Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)]));
        return { raw, rev: JSON.parse(raw[K.rev]).n - 1, otherGame: raw["other-game.current"] };
      } finally {
        if (authority) authority.close();
      }
    },
    { backend, name }
  );
}

function verify(scenario, results, disk) {
  assert.equal(disk.otherGame, "kept");
  const observed = facts(disk.raw);
  const [a, b] = results;
  if (scenario === "import") {
    assert.equal(a.imported, true);
    assert.ok(["conflict", "ok"].includes(b.result));
    assert.deepEqual(JSON.parse(disk.raw[KEYS.current]), backupData[KEYS.current]);
    assert.deepEqual(JSON.parse(disk.raw[KEYS.settings]), backupData[KEYS.settings]);
    assert.equal(disk.raw[KEYS.library], undefined);
    assert.equal(disk.rev, b.result === "ok" ? 2 : 1);
  } else if (scenario === "guard") {
    assert.deepEqual(results.map(item => item.result).sort(), ["conflict", "ok"]);
    assert.equal(observed.current, a.result === "ok" ? "A" : "B");
    assert.equal(disk.rev, 1);
  } else {
    const same = scenario === "same";
    const wins = same ? 1 : 2;
    assert.deepEqual(
      results.map(item => item.result),
      ["ok", "ok"]
    );
    assert.deepEqual(results.map(item => item.duplicate).sort(), same ? [false, true] : [false, false]);
    assert.deepEqual(observed.done.sort(), same ? ["lab-0"] : ["lab-0", "lab-1"]);
    assert.deepEqual(observed.library, same ? ["lab-1"] : []);
    assert.equal(disk.raw[KEYS.current], undefined);
    assert.equal(observed.wins, wins);
    assert.equal(observed.history, wins);
    assert.equal(disk.rev, wins);
  }
}

try {
  const workers = await Promise.all(
    Array.from({ length: parallel }, async () => {
      const context = await browser.newContext();
      await context.route("**/save-independent-races", route =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Save race</title>" })
      );
      const [a, b, observer] = await Promise.all(Array.from({ length: 3 }, () => context.newPage()));
      return { a, b, observer };
    })
  );
  for (const [scenario, count] of Object.entries(counts)) {
    for (let base = 0; base < count; base += parallel) {
      await Promise.all(
        workers.map(async ({ a, b, observer }, offset) => {
          const trial = base + offset;
          if (trial >= count) return;
          const server = await startSourceServer(root);
          try {
            await loadPage(a, server.origin);
            for (const backend of trial % 2 ? ["idb", "ls"] : ["ls", "idb"]) {
              const name = "sudoku-save-independent";
              const sample = { scenario, trial, backend };
              try {
                const expected = fixture();
                if (backend === "idb") delete expected[KEYS.rev];
                assert.deepEqual(await prepare(a, { backend, name, tab: "A", reset: true }), expected);
                await loadPage(b, server.origin);
                assert.deepEqual(await prepare(b, { backend, name, tab: "B", reset: false }), expected);
                sample.bothSawSeed = true;
                const results = await Promise.all([write(a, "A", scenario), write(b, "B", scenario)]);
                sample.results = results;
                await loadPage(observer, server.origin);
                const disk = await readDisk(observer, backend, name);
                sample.final = { ...facts(disk.raw), rev: disk.rev };
                verify(scenario, results, disk);
              } catch (error) {
                sample.failure = error.message;
              } finally {
                await Promise.all([a, b].map(page => page.evaluate(() => window.raceStore?.authority?.close())));
                report.samples.push(sample);
              }
            }
          } finally {
            await server.close();
          }
        })
      );
    }
  }
} finally {
  await browser.close();
}
report.samples.sort(
  (a, b) => a.scenario.localeCompare(b.scenario) || a.trial - b.trial || a.backend.localeCompare(b.backend)
);
console.log(JSON.stringify(report, null, 2));
if (report.samples.some(sample => sample.failure && (sample.backend === "idb" || !sample.bothSawSeed)))
  process.exitCode = 1;
