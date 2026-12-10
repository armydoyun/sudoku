import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { startSourceServer, closeAll } from "../helpers/source-server.mjs";
import { launchOptions } from "../helpers/browser.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});
async function tab(context) {
  const page = await context.newPage();
  await page.route("**/migration-lab.html", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Migration lab</title>" })
  );
  await page.goto(server.origin + "/migration-lab.html");
  return page;
}
async function session(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  return { context, page: await tab(context) };
}

test("startup evidence matrix and non-creating probe", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { inspectSaveStartup, SAVE_MARKER } = await import("/js/app/save-startup.js");
    const { SAVE_DB, openAuthority } = await import("/js/app/save-authority.js");
    const { nativeOpen } = await import("/tests/browser/helpers/save-authority.mjs");
    const inspect = options => inspectSaveStartup(localStorage, options);
    const marker = epoch => localStorage.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch }));
    const forge = fn => ({ factory: { open: fn } });
    const eraseDb = () =>
      new Promise(resolve => indexedDB.deleteDatabase(SAVE_DB).addEventListener("success", resolve));
    const rows = {};
    rows.fresh = await inspect();
    const databasesAfterProbe = await indexedDB.databases();
    rows.deniedMarker = await inspectSaveStartup(null);
    rows.deniedDb = await inspect(
      forge(() => {
        throw new DOMException("", "SecurityError");
      })
    );
    rows.openTimeout = await inspect({ ...forge(() => ({})), deadline: 1 });
    localStorage.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch: "A", name: "another" }));
    rows.invalid = await inspect();
    marker("A");
    rows.dbDeleted = await inspect();
    const authority = await openAuthority({ name: SAVE_DB, epoch: "A", tab: "A", initial: {} });
    rows.valid = await inspect();
    marker("B");
    rows.epochMismatch = await inspect();
    localStorage.removeItem(SAVE_MARKER);
    rows.markerDeleted = await inspect();
    const held = await nativeOpen(SAVE_DB);
    rows.blocked = await inspect(forge(() => indexedDB.open(SAVE_DB, 2)));
    held.close();
    authority.close();
    (await nativeOpen(SAVE_DB, 2)).close();
    rows.version = await inspect();
    await eraseDb();
    rows.bothDeleted = await inspect();
    (await nativeOpen(SAVE_DB)).close();
    rows.schema = await inspect();
    await eraseDb();
    (await openAuthority({ name: SAVE_DB, epoch: "A", tab: "A", initial: {} })).close();
    const db = await nativeOpen(SAVE_DB);
    const edit = run =>
      new Promise(resolve => {
        const tx = db.transaction("save", "readwrite");
        tx.oncomplete = resolve;
        run(tx.objectStore("save"));
      });
    await edit(store => {
      const get = store.get("head");
      get.onsuccess = () => store.put({ ...get.result, keys: ["sudoku.current"] }, "head");
    });
    rows.manifest = await inspect();
    await edit(store => store.put({ format: 0 }, "head"));
    rows.format = await inspect();
    await edit(store => store.delete("head"));
    rows.missingHead = await inspect();
    db.close();
    return {
      rows: Object.fromEntries(
        Object.entries(rows).map(([name, row]) => [name, [row.kind, row.marker.state, row.database.state]])
      ),
      databasesAfterProbe,
    };
  });
  assert.deepEqual(result.databasesAfterProbe, []);
  assert.deepEqual(result.rows, {
    fresh: ["legacy-candidate", "absent", "absent"],
    deniedMarker: ["hold", "denied", "absent"],
    deniedDb: ["hold", "absent", "denied"],
    openTimeout: ["hold", "absent", "open-timeout"],
    invalid: ["hold", "invalid", "absent"],
    dbDeleted: ["hold", "present", "absent"],
    valid: ["idb", "present", "head"],
    epochMismatch: ["hold", "present", "head"],
    markerDeleted: ["hold", "absent", "head"],
    blocked: ["hold", "absent", "blocked"],
    version: ["hold", "absent", "version"],
    bothDeleted: ["legacy-candidate", "absent", "absent"],
    schema: ["hold", "absent", "schema"],
    manifest: ["hold", "absent", "partial-head"],
    format: ["hold", "absent", "format"],
    missingHead: ["hold", "absent", "missing-head"],
  });
});
