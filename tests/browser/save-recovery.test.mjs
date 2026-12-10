// SAVE-01B2B1 P1: a held start reads the IDB head and migration-source independently, without creating or changing anything.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

async function lab(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.route("**/recovery-lab.html", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Recovery lab</title>" })
  );
  await page.goto(server.origin + "/recovery-lab.html");
  return page;
}

// Runs in the page: migrate a legacy source, damage the database as the scenario says, then start and read copies.
async function scenario(page, { raw, damage, marker, area }) {
  return page.evaluate(
    async ({ raw, damage, marker, area }) => {
      const { startSave } = await import("/js/app/save-entry.js");
      const { exportMigrationSource, migrateSave } = await import("/js/app/save-migration.js");
      const { SAVE_MARKER } = await import("/js/app/save-startup.js");
      for (const [key, text] of Object.entries(raw)) localStorage.setItem(key, text);
      const migrated = await migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: "migration",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
      });
      if (migrated.kind !== "migrated") throw new Error(JSON.stringify(migrated));
      const withStore = fn =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("sudoku.save", 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction("save", "readwrite");
            const store = tx.objectStore("save");
            const done = fn(store);
            tx.oncomplete = () => (db.close(), resolve(done));
            tx.onerror = () => reject(tx.error);
          };
        });
      const read = () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("sudoku.save", 1);
          open.onsuccess = () => {
            const tx = open.result.transaction("save", "readonly");
            const keys = tx.objectStore("save").getAllKeys();
            const all = tx.objectStore("save").getAll();
            tx.oncomplete = () => (open.result.close(), resolve(JSON.stringify([keys.result, all.result])));
            tx.onerror = () => reject(tx.error);
          };
        });
      const epoch = migrated.epoch;
      await withStore(store => damage && eval(`(${damage})`)(store, epoch));
      if (marker === "absent") localStorage.removeItem(SAVE_MARKER);
      if (marker === "other") localStorage.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch: "other-epoch" }));
      const before = await read();
      const denied = {
        get length() {
          throw new DOMException("", "SecurityError");
        },
        key() {
          throw new DOMException("", "SecurityError");
        },
        getItem() {
          throw new DOMException("", "SecurityError");
        },
      };
      const started = await startSave({
        area: area === "denied" ? denied : localStorage,
        locks: navigator.locks,
        tab: "recovery",
      });
      const copies = started.kind === "hold" ? await started.readCopies() : null;
      started.close?.();
      return {
        kind: started.kind,
        canWrite: Boolean(started.store),
        copies,
        epoch,
        unchanged: before === (await read()),
        databases: (await indexedDB.databases()).map(d => d.name),
      };
    },
    { raw, damage, marker, area }
  );
}

const RAW = { "sudoku.current": '  {"n": 1}  ', "sudoku.practice.x": "é raw" };
const EXPECT = RAW;

test("a deleted head leaves the exact migration source readable", async t => {
  const r = await scenario(await lab(t), { raw: RAW, damage: "(s) => s.delete('head')" });
  assert.equal(r.kind, "hold");
  assert.equal(r.canWrite, false);
  assert.equal(r.copies.idbFailure, null);
  assert.equal(r.copies.idb.confirmed, true);
  assert.equal(r.copies.idb.head, null);
  assert.equal(r.copies.idb.headProblem, "missing-head");
  assert.deepEqual(r.copies.idb.original, EXPECT);
  assert.equal(r.unchanged, true);
});

for (const [name, damage, problem] of [
  ["format", "(s) => s.put({ format: 2 }, 'head')", "format"],
  [
    "manifest",
    "(s, e) => s.put({ format: 1, epoch: e, rev: { n: 0, tab: '' }, keys: ['x'], raw: {}, receipt: null }, 'head')",
    "partial-head",
  ],
]) {
  test(`a head with a damaged ${name} is not returned but the source stays readable`, async t => {
    const r = await scenario(await lab(t), { raw: RAW, damage });
    assert.equal(r.kind, "hold");
    assert.equal(r.canWrite, false);
    assert.equal(r.copies.idb.head, null);
    assert.equal(r.copies.idb.headProblem, problem);
    assert.deepEqual(r.copies.idb.original, EXPECT);
    assert.equal(r.unchanged, true);
  });
}

for (const [name, damage, problem] of [
  ["deleted", "(s) => s.delete('migration-source')", "source-missing"],
  [
    "of a foreign key",
    "(s, e) => s.put({ format: 1, epoch: e, raw: { 'other.key': 'x' } }, 'migration-source')",
    "source-format",
  ],
  [
    "with an extra field",
    "(s, e) => s.put({ format: 1, epoch: e, raw: {}, extra: 1 }, 'migration-source')",
    "source-format",
  ],
  [
    "with a non-string value",
    "(s, e) => s.put({ format: 1, epoch: e, raw: { 'sudoku.current': 1 } }, 'migration-source')",
    "source-format",
  ],
]) {
  test(`a healthy head is read while a source ${name} is reported, not returned`, async t => {
    const r = await scenario(await lab(t), { raw: RAW, damage });
    // The strict start refuses a missing or damaged source and stays held.
    assert.equal(r.kind, "hold");
    assert.equal(r.canWrite, false);
    assert.equal(r.copies.idb.original, null);
    assert.equal(r.copies.idb.recovery?.original ?? null, null);
    assert.equal(r.copies.idb.sourceProblem, problem);
    assert.equal(r.copies.idb.mismatch, "source-unusable");
    assert.equal(r.copies.idb.head, null);
    assert.deepEqual(r.copies.idb.recovery.head.raw, EXPECT);
    assert.equal(r.unchanged, true);
  });
}

test("a marker with another epoch makes the valid source unadopted recovery evidence", async t => {
  const r = await scenario(await lab(t), { raw: RAW, marker: "other" });
  assert.equal(r.kind, "hold");
  assert.equal(r.canWrite, false);
  assert.equal(r.copies.idb.confirmed, false);
  assert.equal(r.copies.idb.mismatch, "epoch-mismatch");
  assert.equal(r.copies.idb.original, null);
  assert.equal(r.copies.idb.head, null);
  assert.deepEqual(r.copies.idb.recovery.original, EXPECT);
  assert.equal(r.copies.idb.sourceEpoch, r.epoch);
  assert.equal(r.unchanged, true);
});

test("an absent marker with a head-less valid source is recovery evidence, not authority", async t => {
  const r = await scenario(await lab(t), { raw: RAW, marker: "absent", damage: "(s) => s.delete('head')" });
  assert.equal(r.kind, "hold");
  assert.equal(r.canWrite, false);
  assert.equal(r.copies.idb.confirmed, false);
  assert.equal(r.copies.idb.mismatch, "marker-absent");
  assert.equal(r.copies.idb.original, null);
  assert.deepEqual(r.copies.idb.recovery.original, EXPECT);
  assert.equal(r.copies.idb.recovery.head, null);
  assert.equal(r.unchanged, true);
});

test("denied localStorage still exposes the independently readable IDB source as unconfirmed evidence", async t => {
  const r = await scenario(await lab(t), {
    raw: RAW,
    area: "denied",
    damage: "(s) => s.delete('head')",
  });
  assert.equal(r.kind, "hold");
  assert.equal(r.canWrite, false);
  assert.equal(r.copies.legacy, null);
  assert.equal(r.copies.idb.mismatch, "marker-denied");
  assert.deepEqual(r.copies.idb.recovery.original, EXPECT);
  assert.equal(r.unchanged, true);
});

test("a readable empty source is distinct from an unreadable copy", async t => {
  const r = await scenario(await lab(t), { raw: {}, damage: "(s) => s.delete('head')" });
  assert.deepEqual(r.copies.idb.original, {});
  assert.equal(r.copies.idbFailure, null);
});

test("a recovery read never creates a missing database", async t => {
  const page = await lab(t);
  const r = await page.evaluate(async () => {
    const { startSave } = await import("/js/app/save-entry.js");
    // A marker without any database holds the start; reading the copies must leave no database behind.
    localStorage.setItem("sudoku.saveAuthority", JSON.stringify({ format: 1, epoch: "e1" }));
    const started = await startSave({ area: localStorage, locks: navigator.locks, tab: "recovery" });
    const copies = await started.readCopies();
    return {
      kind: started.kind,
      canWrite: Boolean(started.store),
      idb: copies.idb,
      failure: copies.idbFailure,
      databases: (await indexedDB.databases()).map(d => d.name),
    };
  });
  assert.deepEqual(r, { kind: "hold", canWrite: false, idb: null, failure: "absent", databases: [] });
});

test("a newer database version is a distinct unreadable copy and stays untouched", async t => {
  const page = await lab(t);
  const r = await page.evaluate(async () => {
    const { startSave } = await import("/js/app/save-entry.js");
    await new Promise((resolve, reject) => {
      const open = indexedDB.open("sudoku.save", 2);
      open.onupgradeneeded = () => open.result.createObjectStore("save");
      open.onsuccess = () => (open.result.close(), resolve());
      open.onerror = () => reject(open.error);
    });
    const started = await startSave({ area: localStorage, locks: navigator.locks, tab: "recovery" });
    const copies = await started.readCopies();
    const open = await new Promise(resolve => {
      const request = indexedDB.open("sudoku.save");
      request.onsuccess = () => resolve(request.result);
    });
    const version = open.version;
    open.close();
    return { kind: started.kind, idb: copies.idb, failure: copies.idbFailure, version };
  });
  assert.deepEqual(r, { kind: "hold", idb: null, failure: "version", version: 2 });
});
