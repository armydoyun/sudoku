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

test("a shared lease guards direct, queued, and retry writes through an exclusive transition", async t => {
  const { context, page } = await session(t);
  const other = await tab(context);
  await page.evaluate(async () => {
    const { enterLegacy, inspectSaveStartup } = await import("/js/app/save-startup.js");
    const { LOCK_NAME } = await import("/js/app/store.js");
    window.firstObservation = await inspectSaveStartup(localStorage);
    window.legacy = await enterLegacy(localStorage, navigator.locks, "legacy");
    const { store } = window.legacy;
    store.commit({ "sudoku.current": "before" });
    await new Promise(held => {
      void navigator.locks.request(
        LOCK_NAME,
        () =>
          new Promise(release => {
            window.releaseWrites = release;
            held();
          })
      );
    });
    window.phases = [];
    window.waitingWrite = store.keepAsync(
      "leave",
      async transact =>
        (
          await transact(() => {
            window.phases.push("planned");
            return { writes: { "sudoku.current": "late" } };
          })
        ).result
    );
  });
  const before = await other.evaluate(async () => {
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    return navigator.locks.request(TRANSITION_LOCK, { ifAvailable: true }, lock => Boolean(lock));
  });
  assert.equal(before, false);
  await page.evaluate(() => window.legacy.close());
  await other.evaluate(async () => {
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    const { SAVE_DB, openAuthority } = await import("/js/app/save-authority.js");
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    await new Promise(held => {
      window.transition = navigator.locks.request(TRANSITION_LOCK, async () => {
        await new Promise(release => {
          window.finishTransition = release;
          held();
        });
        (await openAuthority({ name: SAVE_DB, epoch: "new", tab: "migration", initial: {} })).close();
        localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"new"}');
      });
    });
  });
  const during = await page.evaluate(async () => {
    const { enterLegacy, SAVE_MARKER } = await import("/js/app/save-startup.js");
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    const stale = new Proxy(localStorage, {
      get(area, name) {
        if (name === "getItem") return key => (key === SAVE_MARKER ? null : area.getItem(key));
        return Reflect.get(area, name, area);
      },
    });
    const { store } = window.legacy;
    const cancelled = new AbortController();
    const abortable = enterLegacy(stale, navigator.locks, "cancel", { signal: cancelled.signal });
    cancelled.abort();
    window.waitingStartup = enterLegacy(stale, navigator.locks, "stale");
    const { pending } = await navigator.locks.query();
    window.releaseWrites();
    return {
      startupPending: pending.some(lock => lock.name === TRANSITION_LOCK && lock.mode === "shared"),
      first: window.firstObservation.kind,
      cancelled: (await abortable).reason,
      commit: store.commit({ "sudoku.current": "late" }),
      recover: store.recover(),
      quarantine: store.quarantine("sudoku.current", "bad", "json"),
      write: await window.waitingWrite,
      retry: await store.retry(),
      planned: window.phases,
      pendingWrite: store.pending("leave"),
    };
  });
  assert.deepEqual(during, {
    startupPending: true,
    first: "legacy-candidate",
    cancelled: "cancelled",
    commit: "failed",
    recover: false,
    quarantine: false,
    write: "failed",
    retry: false,
    planned: [],
    pendingWrite: true,
  });
  await other.evaluate(() => {
    window.finishTransition();
    return window.transition;
  });
  assert.deepEqual(
    await page.evaluate(async () => ({
      result: (await window.waitingStartup).kind,
      raw: localStorage.getItem("sudoku.current"),
      unreadable: localStorage.getItem("sudoku.unreadable"),
    })),
    { result: "hold", raw: '"before"', unreadable: null }
  );
});

test("separate lock names avoid nesting deadlock; lock failures and document disposal revoke access", async t => {
  const { context, page } = await session(t);
  const other = await tab(context);
  const results = await page.evaluate(async () => {
    const { enterLegacy } = await import("/js/app/save-startup.js");
    const { LOCK_NAME } = await import("/js/app/store.js");
    const deny = { request: () => Promise.reject(new Error("denied")) };
    const one = await enterLegacy(localStorage, navigator.locks, "one");
    const two = await enterLegacy(
      localStorage,
      {
        request: (name, ...args) => (name === LOCK_NAME ? deny.request() : navigator.locks.request(name, ...args)),
      },
      "two"
    );
    window.leases = [one, two]; // This document has no pagehide cleanup handler.
    const startupFailure = await enterLegacy(localStorage, deny, "denied");
    const unsupported = await enterLegacy(localStorage, null, "unsupported");
    const plan = () => ({ writes: { "sudoku.records": "one" } });
    const forbidden = await two.store.transaction(() => ({ writes: { "sudoku.records": "bad" } }));
    const allowed = await one.store.transaction(plan);
    return [startupFailure.reason, unsupported.reason, forbidden.result, allowed.result];
  });
  assert.deepEqual(results, ["lock-error", "lock-unavailable", "failed", "ok"]);
  await page.close({ runBeforeUnload: false });
  const after = await other.evaluate(async () => {
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    return navigator.locks.request(TRANSITION_LOCK, () => localStorage.getItem("sudoku.records"));
  });
  assert.equal(after, '"one"');
});
