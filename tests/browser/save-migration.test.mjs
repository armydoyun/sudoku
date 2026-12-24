import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createGame, serializeGame } from "../../js/core/game.js";
import { after, before, test } from "node:test";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { startSourceServer, closeAll } from "../helpers/source-server.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { useProductStartup } from "./helpers/save-product.mjs";
import { openSettings } from "./helpers/app.mjs";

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
    const { inspectSaveStartup, SAVE_MARKER, SAVE_TRANSITION } = await import("/js/app/save-startup.js");
    const { SAVE_DB, openAuthority } = await import("/js/app/save-authority.js");
    const { nativeOpen } = await import("/tests/browser/helpers/save-authority.mjs");
    const inspect = options => inspectSaveStartup(localStorage, options);
    const marker = epoch => localStorage.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch }));
    const guard = epoch => localStorage.setItem(SAVE_TRANSITION, JSON.stringify({ format: 1, epoch }));
    // R2: G read denied while the marker and DB stay readable
    const deniedGuard = new Proxy(localStorage, {
      get(area, property) {
        if (property === "getItem")
          return key => {
            if (key === SAVE_TRANSITION) throw new DOMException("", "SecurityError");
            return area.getItem(key);
          };
        const value = Reflect.get(area, property, area);
        return typeof value === "function" ? value.bind(area) : value;
      },
    });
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
    // An old D4 profile (DB and marker, no G) cannot be told apart from one whose G was removed.
    rows.withoutGuard = await inspect();
    guard("A");
    rows.valid = await inspect();
    rows.guardDenied = await inspectSaveStartup(deniedGuard);
    guard("B");
    rows.guardMismatch = await inspect();
    localStorage.setItem(SAVE_TRANSITION, "broken");
    rows.guardInvalid = await inspect();
    guard("A");
    marker("B");
    rows.epochMismatch = await inspect();
    localStorage.removeItem(SAVE_MARKER);
    rows.markerDeleted = await inspect();
    const held = await nativeOpen(SAVE_DB);
    rows.blocked = await inspect(forge(() => indexedDB.open(SAVE_DB, 2)));
    held.close();
    authority.close();
    // If the abandoned blocked probe upgraded late, opening v1 would fail here.
    (await nativeOpen(SAVE_DB, 1)).close();
    (await nativeOpen(SAVE_DB, 2)).close();
    rows.version = await inspect();
    await eraseDb();
    // R10: DB and marker gone, G survives
    rows.bothDeleted = await inspect();
    localStorage.removeItem(SAVE_TRANSITION);
    rows.allDeleted = await inspect();
    guard("A");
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
        Object.entries(rows).map(([name, row]) => [
          name,
          [row.kind, row.marker.state, row.transition.state, row.database.state],
        ])
      ),
      databasesAfterProbe,
    };
  });
  assert.deepEqual(result.databasesAfterProbe, []);
  assert.deepEqual(result.rows, {
    fresh: ["legacy-candidate", "absent", "absent", "absent"],
    deniedMarker: ["hold", "denied", "denied", "absent"],
    deniedDb: ["hold", "absent", "absent", "denied"],
    openTimeout: ["hold", "absent", "absent", "open-timeout"],
    invalid: ["hold", "invalid", "absent", "absent"],
    dbDeleted: ["hold", "present", "absent", "absent"],
    withoutGuard: ["hold", "present", "absent", "head"],
    valid: ["idb", "present", "present", "head"],
    guardDenied: ["hold", "present", "denied", "head"],
    guardMismatch: ["hold", "present", "present", "head"],
    guardInvalid: ["hold", "present", "invalid", "head"],
    epochMismatch: ["hold", "present", "present", "head"],
    markerDeleted: ["hold", "absent", "present", "head"],
    blocked: ["hold", "absent", "present", "blocked"],
    version: ["hold", "absent", "present", "version"],
    bothDeleted: ["hold", "absent", "present", "absent"],
    allDeleted: ["legacy-candidate", "absent", "absent", "absent"],
    schema: ["hold", "absent", "present", "schema"],
    manifest: ["hold", "absent", "present", "partial-head"],
    format: ["hold", "absent", "present", "format"],
    missingHead: ["hold", "absent", "present", "missing-head"],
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

test("explicit migration preserves an exact pre-recovery archive and leaves localStorage intact", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { captureLegacySource, exportMigrationSource, migrateSave } = await import("/js/app/save-migration.js");
    const { SAVE_DB, openAuthority } = await import("/js/app/save-authority.js");
    const { KEYS: K } = await import("/js/app/storage.js");
    const { inspectSaveStartup } = await import("/js/app/save-startup.js");
    const base = { n: 1, tab: "legacy" };
    const source = {
      [K.current]: " { broken ",
      [K.settings]: "  null  ",
      [K.rev]: JSON.stringify(base),
      [K.legacy]: '  {"old": 2}  ',
      [K.unreadable]: "unreadable raw",
      [K.journal]: JSON.stringify({
        expect: base,
        next: { n: 2, tab: "legacy" },
        writes: { [K.records]: '  {"wins":1}  ', [`${K.practice}.new`]: "null" },
      }),
    };
    for (const [key, text] of Object.entries({ ...source, [K.techniqueTier]: "3", "other.game": "25" }))
      localStorage.setItem(key, text);
    const input = { area: localStorage, locks: navigator.locks, tab: "A", backup: exportMigrationSource(localStorage) };
    const unconfirmed = await migrateSave(input);
    const invalidInput = await migrateSave({ ...input, confirmed: true, backup: '{"version":2,"data":{}}' });
    localStorage.setItem(K.settings, "null");
    const stale = await migrateSave({ ...input, confirmed: true });
    localStorage.setItem(K.settings, source[K.settings]);
    const migrated = await migrateSave({ ...input, confirmed: true });
    const authority = await openAuthority({ name: SAVE_DB, epoch: migrated.epoch, tab: "data" });
    const records = await authority.readMigration();
    authority.close();
    return {
      noConfirmation: unconfirmed.reason,
      invalidInput: invalidInput.reason,
      stale: stale.reason,
      startup: (await inspectSaveStartup(localStorage)).kind,
      epoch: migrated.epoch,
      records,
      source,
      local: captureLegacySource(localStorage),
      other: [localStorage.getItem(K.techniqueTier), localStorage.getItem("other.game")],
    };
  });
  assert.equal(result.noConfirmation, "confirmation-required");
  assert.equal(result.invalidInput, "source-format");
  assert.equal(result.stale, "source-changed");
  assert.equal(result.startup, "idb");
  assert.equal(result.records.head.epoch, result.epoch);
  assert.deepEqual(result.records.source, { format: 1, epoch: result.epoch, raw: result.source });
  assert.deepEqual(result.local, result.source);
  assert.deepEqual(result.records.head.raw, {
    "sudoku.current": " { broken ",
    "sudoku.settings": "  null  ",
    "sudoku.legacy.v3": '  {"old": 2}  ',
    "sudoku.unreadable": "unreadable raw",
    "sudoku.records": '  {"wins":1}  ',
    "sudoku.practice.new": "null",
  });
  assert.deepEqual(result.other, ["3", "25"]);
});

test("a journal with revision ahead of the exact writes is held", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { exportMigrationSource, migrateSave } = await import("/js/app/save-migration.js");
    const { KEYS: K } = await import("/js/app/storage.js");
    const next = { n: 1, tab: "legacy" };
    const journal = JSON.stringify({
      expect: { n: 0, tab: "" },
      next,
      writes: { [K.current]: '"new"' },
    });
    localStorage.setItem(K.current, '"old"');
    localStorage.setItem(K.rev, JSON.stringify(next));
    localStorage.setItem(K.journal, journal);
    const result = await migrateSave({
      area: localStorage,
      locks: navigator.locks,
      tab: "A",
      backup: exportMigrationSource(localStorage),
      confirmed: true,
    });
    return [result, localStorage.getItem(K.journal) === journal, await indexedDB.databases()];
  });
  assert.deepEqual(result, [{ kind: "hold", reason: "source", cause: "journal-uncertain" }, true, []]);
});

for (const scenario of ["abort", "quota", "cancel", "reopen", "marker"]) {
  test(`migration ${scenario} preserves source and G and never selects legacy after the guard is written`, async t => {
    const { page } = await session(t);
    const result = await page.evaluate(async scenario => {
      const { exportMigrationSource, migrateSave } = await import("/js/app/save-migration.js");
      const { inspectSaveStartup, SAVE_MARKER, SAVE_TRANSITION } = await import("/js/app/save-startup.js");
      const { enterLegacy } = await import("/js/app/save-startup.js");
      const { KEYS: K } = await import("/js/app/storage.js");
      const native = IDBObjectStore.prototype.add;
      const controller = new AbortController();
      localStorage.setItem(K.current, "  null  ");
      if (["abort", "quota", "cancel"].includes(scenario)) {
        IDBObjectStore.prototype.add = function (value, key) {
          if (key === "migration-source" && scenario === "quota") throw new DOMException("", "QuotaExceededError");
          const request = native.call(this, value, key);
          if (key === "migration-source")
            request.addEventListener("success", () => {
              if (scenario === "abort") this.transaction.abort();
              else controller.abort();
            });
          return request;
        };
      }
      let opens = 0;
      const factory = {
        open(name, version) {
          if (++opens === 3 && scenario === "reopen") throw new DOMException("", "SecurityError");
          return indexedDB.open(name, version);
        },
      };
      const area = new Proxy(localStorage, {
        get(area, property) {
          if (property === "setItem" && scenario === "marker")
            return (key, value) => {
              if (key === SAVE_MARKER) throw new DOMException("", "QuotaExceededError");
              return area.setItem(key, value);
            };
          const value = Reflect.get(area, property, area);
          return typeof value === "function" ? value.bind(area) : value;
        },
      });
      const out = await migrateSave({
        area,
        locks: navigator.locks,
        tab: "A",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
        factory,
        signal: controller.signal,
      });
      IDBObjectStore.prototype.add = native;
      const startup = await inspectSaveStartup(localStorage);
      const entered = await enterLegacy(localStorage, navigator.locks, "B");
      if (entered.kind === "legacy") entered.close();
      return [
        out,
        startup.kind,
        startup.database.state,
        entered.kind,
        localStorage.getItem(K.current),
        localStorage.getItem(SAVE_MARKER),
        JSON.parse(localStorage.getItem(SAVE_TRANSITION)),
      ];
    }, scenario);
    const committed = ["reopen", "marker"].includes(scenario);
    // R2: G was written before initialization, so every case keeps it and holds. Nothing deletes it.
    const guard = result.pop();
    assert.equal(guard.format, 1);
    assert.match(guard.epoch, /^[0-9a-f-]{36}$/);
    assert.deepEqual(result, [
      {
        kind: "hold",
        reason: { reopen: "verify", marker: "marker" }[scenario] ?? "initialize",
        cause: { reopen: "open", marker: "quota", abort: "abort", cancel: "cancelled", quota: "quota" }[scenario],
      },
      "hold",
      committed ? "head" : "absent",
      "hold",
      "  null  ",
      null,
    ]);
  });
}

test("simultaneous explicit migrations and racing epoch initialization preserve the winner", async t => {
  const { context, page } = await session(t);
  const other = await tab(context);
  await page.evaluate(() => localStorage.setItem("sudoku.current", "  null  "));
  const run = page =>
    page.evaluate(async () => {
      const { migrateSave } = await import("/js/app/save-migration.js");
      return migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: crypto.randomUUID(),
        confirmed: true,
        backup: '{"format":1,"raw":{"sudoku.current":"  null  "}}',
      });
    });
  const results = await Promise.all([run(page), run(other)]);
  assert.deepEqual(results.map(result => result.kind).sort(), ["hold", "migrated"]);
  const winner = results.find(result => result.kind === "migrated").epoch;
  const read = await other.evaluate(async () => {
    const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
    const { inspectSaveStartup } = await import("/js/app/save-startup.js");
    const { epoch } = await inspectSaveStartup(localStorage);
    const authority = await openAuthority({ name: SAVE_DB, epoch, tab: "read" });
    try {
      return await authority.readMigration();
    } finally {
      authority.close();
    }
  });
  assert.deepEqual([read.head.epoch, read.source.epoch, read.head.raw["sudoku.current"]], [winner, winner, "  null  "]);

  const { page: race } = await session(t);
  assert.deepEqual(
    await race.evaluate(async () => {
      const { createMigratedAuthority } = await import("/js/app/save-authority.js");
      const run = epoch => {
        const raw = { "sudoku.current": epoch };
        return createMigratedAuthority({ epoch, tab: "race", original: raw, initial: raw });
      };
      return Promise.all(
        ["epoch-A", "epoch-B"].map(epoch =>
          run(epoch).then(
            async authority => {
              const { head, source } = await authority.readMigration();
              authority.close();
              return [head.epoch, source.epoch, head.raw["sudoku.current"]];
            },
            error => error.code
          )
        )
      );
    }),
    [["epoch-A", "epoch-A", "epoch-A"], "initial-conflict"]
  );
});

test("test product startup migrates by explicit call, saves through IDB without locks, and keeps production on legacy", async t => {
  const { context, page: seed } = await session(t);
  const g = createGame(42, "easy");
  g.attemptId = "migration-product";
  await seed.evaluate(raw => localStorage.setItem("sudoku.current", raw), JSON.stringify(serializeGame(g)));
  const page = await context.newPage();
  await useProductStartup(page);
  await page.goto(server.origin);
  await page.locator("#continue-game").waitFor();
  assert.equal(await page.evaluate(() => window.testStartup.kind), "legacy");
  const migrated = await page.evaluate(async () => {
    const { exportMigrationSource } = await import("/js/app/save-migration.js");
    return window.testMigrateSave(exportMigrationSource(localStorage));
  });
  assert.equal(migrated.kind, "migrated", JSON.stringify(migrated));

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "locks", {
      get() {
        throw new DOMException("", "SecurityError");
      },
    });
  });
  await page.reload();
  await page.locator("#continue-game").click();
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  const field = g.puzzle.indexOf(0);
  const value = String(g.solution[field]);
  await page.locator(`.cell[data-index="${field}"]`).click();
  await page.keyboard.press(String(value));
  await page.waitForFunction(
    ({ field, value }) => window.testStartup.store.read("sudoku.current").value?.board?.[field] === value,
    { field, value }
  );
  assert.equal(
    await seed.evaluate(field => JSON.parse(localStorage.getItem("sudoku.current")).board[field], field),
    "0"
  );
  await page.locator("#go-home").click();
  await openSettings(page, "data");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-export").click()]);
  const exported = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(exported.data["sudoku.current"].board[field], value);

  const ordinary = await context.newPage();
  await ordinary.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    window.idbOpens = 0;
    IDBFactory.prototype.open = function (...args) {
      window.idbOpens++;
      return open.apply(this, args);
    };
  });
  await ordinary.goto(server.origin);
  await ordinary.locator("#continue-game").click();
  assert.equal(await ordinary.evaluate(() => window.idbOpens), 0);
  assert.equal(await ordinary.locator(`.cell[data-index="${field}"]`).textContent(), "");
});

test("real main pagehide revokes the legacy store before game.persist and queued work can write", async t => {
  const { context, page: seed } = await session(t);
  const g = createGame(91, "easy");
  g.attemptId = "leaving-product";
  const raw = JSON.stringify(serializeGame(g));
  await seed.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
  const page = await context.newPage();
  await useProductStartup(page);
  await page.goto(server.origin);
  await page.locator("#continue-game").click();
  const observed = await page.evaluate(async () => {
    const { LOCK_NAME } = await import("/js/app/store.js");
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    const { store } = window.testStartup;
    const statuses = [];
    store.onStatus(status => statuses.push(status));
    let releaseWrites;
    await new Promise(held => {
      void navigator.locks.request(
        LOCK_NAME,
        () =>
          new Promise(release => {
            releaseWrites = release;
            held();
          })
      );
    });
    const delayed = store.transaction(() => ({ writes: { "sudoku.current": "late" } }));
    dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    const atHide = store.status;
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    const direct = store.commit({ "sudoku.current": "explicitly late" });
    const lock = await navigator.locks.request(TRANSITION_LOCK, { signal: AbortSignal.timeout(5_000) }, Boolean);
    releaseWrites();
    return {
      lock,
      direct,
      delayed: (await delayed).result,
      pendingGame: store.pending("sudoku.current"),
      atHide,
      statuses,
    };
  });
  assert.deepEqual(observed, {
    lock: true,
    direct: "failed",
    delayed: "failed",
    pendingGame: true,
    atHide: "failed",
    statuses: ["dirty", "failed"],
  });
  assert.equal(await seed.evaluate(() => localStorage.getItem("sudoku.current")), raw);
});

test("a detected late noncooperating write opens D with both exact histories available for export", async t => {
  const { page: seed, context } = await session(t);
  const patch = async () => {
    const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
    localStorage.setItem("sudoku.current", "  null ");
    localStorage.setItem("sudoku.rev", '{"n":1,"tab":"old"}');
    const outcome = await migrateSave({
      area: localStorage,
      locks: navigator.locks,
      tab: "migration",
      confirmed: true,
      backup: exportMigrationSource(localStorage),
    });
    // An old writer ignores the migration lease and leaves the revision untouched.
    localStorage.setItem("sudoku.current", "null");
    localStorage.setItem("sudoku.practice.late", " damaged ");
    return outcome;
  };
  assert.equal((await seed.evaluate(patch)).kind, "migrated");
  const masked = await seed.evaluate(async () => {
    const { startSave } = await import("/js/app/save-entry.js");
    const original = { "sudoku.current": "  null ", "sudoku.rev": '{"n":1,"tab":"old"}' };
    const keys = Object.keys(original);
    const stale = {
      length: keys.length,
      key: index => keys[index] ?? null,
      getItem: key => (Object.hasOwn(original, key) ? original[key] : localStorage.getItem(key)),
    };
    const started = await startSave({ area: stale, locks: null, tab: "stale-reader" });
    started.close?.();
    return started.kind;
  });
  assert.equal(masked, "idb");

  const page = await context.newPage();
  await useProductStartup(page);
  const stopped = page.waitForEvent("pageerror");
  await page.goto(server.origin);
  assert.equal((await stopped).message, "test startup held");
  const result = await page.evaluate(async () => {
    const { kind, reason, readCopies, store } = window.testStartup;
    return { kind, reason, copies: await readCopies(), canWrite: Boolean(store) };
  });
  assert.deepEqual([result.kind, result.reason, result.canWrite], ["hold", "late-legacy", false]);
  assert.deepEqual(result.copies.legacy, {
    "sudoku.current": "null",
    "sudoku.rev": '{"n":1,"tab":"old"}',
    "sudoku.practice.late": " damaged ",
  });
  assert.equal(result.copies.idb.head.raw["sudoku.current"], "  null ");
  assert.equal(result.copies.idb.original["sudoku.current"], "  null ");
});

test("a visible noncooperating write before marker publication preserves both histories and holds", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { startSave } = await import("/js/app/save-entry.js");
    const { exportMigrationSource, migrateSave } = await import("/js/app/save-migration.js");
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    const key = "sudoku.current";
    localStorage.setItem(key, "  null  ");
    const backup = exportMigrationSource(localStorage);
    const input = { area: localStorage, tab: "migration", confirmed: true, backup };
    const denied = await migrateSave({
      ...input,
      locks: { request: () => Promise.reject(new Error("denied")) },
    });
    const unsupported = await migrateSave({ ...input, locks: null });
    let opens = 0;
    const factory = {
      open(name, version) {
        // An old HTML tab could write after DB initialization, while the new entry verifies it.
        if (++opens === 3) localStorage.setItem(key, "foreign");
        return indexedDB.open(name, version);
      },
    };
    const migration = await migrateSave({ ...input, locks: navigator.locks, factory });
    const startup = await startSave({ ...input, locks: navigator.locks });
    const { legacy, idb } = await startup.readCopies();
    return {
      denied: denied.reason,
      unsupported: unsupported.reason,
      migration,
      kind: startup.kind,
      marker: localStorage.getItem(SAVE_MARKER),
      copies: [legacy[key], idb.recovery.head.raw[key], idb.recovery.original[key]],
      adopted: [idb.confirmed, idb.mismatch, idb.head, idb.original],
    };
  });
  assert.deepEqual(result, {
    denied: "lock",
    unsupported: "lock-unavailable",
    migration: { kind: "hold", reason: "verify", cause: "source-changed" },
    kind: "hold",
    marker: null,
    copies: ["foreign", "  null  ", "  null  "],
    adopted: [false, "marker-absent", null, null],
  });
});
