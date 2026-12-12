/* global localStorage, PageTransitionEvent, window */
// SAVE-01C: real IndexedDB and a synthetic persisted pageshow. The contract check returns 1 if a stale queued write lands.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { useProductStartup } from "../tests/browser/helpers/save-product.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { closeAll, startSourceServer } from "../tests/helpers/source-server.mjs";

const server = await startSourceServer(fileURLToPath(new URL("..", import.meta.url)));
const browser = await chromium.launch(launchOptions(chromium));
let closeErrors;
try {
  const context = await browser.newContext();
  const peer = await context.newPage();
  await peer.route("**/save-restore-peer", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Save peer</title>" })
  );
  await peer.goto(server.origin + "/save-restore-peer");
  const migration = await peer.evaluate(async () => {
    const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
    return migrateSave({
      area: localStorage,
      locks: navigator.locks,
      confirmed: true,
      tab: "migration",
      backup: exportMigrationSource(localStorage),
    });
  });
  assert.equal(migration.kind, "migrated");

  const page = await context.newPage();
  await useProductStartup(page);
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveSession && window.testStartup?.kind === "idb");
  const result = await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    const { store } = window.testStartup;
    const events = [];
    let deliver;
    const nativeComplete = new Promise(resolve => {
      nextCommit(tx => {
        const handler = tx.oncomplete;
        tx.oncomplete = event => {
          deliver = () => handler.call(tx, event);
          events.push("first native complete");
          resolve();
        };
      });
    });
    const first = store.transaction(() => ({ writes: { "sudoku.settings": { scheme: "dark" } } }));
    await nativeComplete;
    const queued = store.transaction(() => {
      events.push("old queued plan");
      return { writes: { "sudoku.records": { queuedBeforeRestore: true } } };
    });
    let reportFailure;
    const failed = new Promise(resolve => (reportFailure = resolve));
    store.onStatus(status => {
      if (status === "failed") {
        events.push("restoration failed");
        reportFailure();
      }
    });
    localStorage.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch: "changed-while-away" }));
    events.push("persisted pageshow");
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    const postRestore = store.transaction(() => {
      events.push("new plan");
      return { writes: { "sudoku.course": { queuedAfterRestore: true } } };
    });
    deliver();
    const [before, previouslyQueued, after] = await Promise.all([first, queued, postRestore]);
    await failed;
    return {
      events,
      first: before.result,
      previouslyQueued: previouslyQueued.result,
      after: after.result,
      recovery: store.recovery,
    };
  });
  const disk = await peer.evaluate(async epoch => {
    const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
    const authority = await openAuthority({ name: SAVE_DB, epoch, tab: "observer" });
    try {
      const { raw, rev } = await authority.refresh();
      return { raw, rev };
    } finally {
      authority.close();
    }
  }, migration.epoch);

  assert.equal(result.first, "ok", "the first write committed before the restoration event");
  assert.equal(result.after, "failed");
  assert.equal(result.recovery, "reload-required");
  assert.equal(disk.raw["sudoku.course"], undefined);
  const violation = result.previouslyQueued === "ok" || Object.hasOwn(disk.raw, "sudoku.records");
  console.log(
    JSON.stringify({ chromium: browser.version(), syntheticPageshow: true, ...result, disk, violation }, null, 2)
  );
  if (violation) process.exitCode = 1;
} finally {
  closeErrors = await closeAll([browser, server]);
}
if (closeErrors.length) throw closeErrors[0];
