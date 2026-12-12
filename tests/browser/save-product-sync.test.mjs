import assert from "node:assert/strict";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createGame, serializeGame } from "../../js/core/game.js";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";
import { useProductStartup } from "./helpers/save-product.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

async function product(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const peer = await context.newPage();
  const lab = server.origin + "/sync-peer.html";
  await peer.route(lab, route => route.fulfill({ contentType: "text/html", body: "<title>Save peer</title>" }));
  await peer.goto(lab);
  const initial = { ...serializeGame(createGame(42, "easy")), attemptId: "initial" };
  assert.equal(
    await peer.evaluate(async initial => {
      const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
      const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
      localStorage.setItem("sudoku.current", JSON.stringify(initial));
      const result = await migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: "migration",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
      });
      window.peer = await openAuthority({ name: SAVE_DB, epoch: result.epoch, tab: "peer" });
      return result.kind;
    }, initial),
    "migrated"
  );
  const page = await context.newPage();
  await useProductStartup(page);
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveSession && window.testStartup.store.status === "clean");
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  return { page, peer };
}

const peerCommit = (peer, attemptId) =>
  peer.evaluate(async attemptId => {
    const { head } = await window.peer
      .operation(read => ({
        writes: { "sudoku.current": { ...read("sudoku.current").value, attemptId, elapsed: 700 } },
      }))
      .run();
    return { raw: head.raw["sudoku.current"], revision: head.rev };
  }, attemptId);
const disk = peer =>
  peer.evaluate(async () => {
    const head = await window.peer.refresh();
    return { raw: head.raw["sudoku.current"], revision: head.rev };
  });
const adopted = (page, raw) =>
  page.waitForFunction(
    raw => {
      const { store } = window.testStartup;
      return (
        store.text("sudoku.current") === raw &&
        store.seen("sudoku.current") === raw &&
        window.testSaveSession.saved()?.attemptId === JSON.parse(raw).attemptId
      );
    },
    raw,
    { timeout: 3000 }
  );
const pageshow = page => page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

test("product focus, visible visibilitychange and storage hints adopt exact idle IDB heads", async t => {
  const { page, peer } = await product(t);
  await page.locator("#continue-game").click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.locator("#go-home").click();
  await page.waitForFunction(() => window.testStartup.store.status === "clean");

  for (const tab of [page, peer]) {
    const cdp = await tab.context().newCDPSession(tab);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  }
  await page.bringToFront();
  await page.evaluate(() => {
    window.nativeFocus = 0;
    // Browser tab activation can also deliver visibilitychange. Isolate the focus listener.
    window.ignoreVisibility = event => event.stopImmediatePropagation();
    document.addEventListener("visibilitychange", window.ignoreVisibility, true);
    addEventListener("focus", event => {
      if (event.isTrusted) window.nativeFocus++;
    });
  });
  await peer.bringToFront();
  await page.waitForFunction(() => !document.hasFocus(), undefined, { timeout: 3000, polling: 20 });
  const focused = await peerCommit(peer, "focus");
  await page.bringToFront();
  await adopted(page, focused.raw);
  assert.equal(await page.evaluate(() => window.nativeFocus), 1);

  const visible = await peerCommit(peer, "visibility");
  await page.evaluate(() => {
    document.removeEventListener("visibilitychange", window.ignoreVisibility, true);
    if (document.visibilityState !== "visible") throw new Error("visible tab required");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await adopted(page, visible.raw);

  const storage = await peerCommit(peer, "storage");
  await page.evaluate(() => {
    addEventListener("storage", event => {
      if (event.isTrusted) window.nativeStorageKey = event.key;
    });
  });
  await peer.evaluate(() => localStorage.setItem("save-sync-test-hint", "unrelated payload"));
  await adopted(page, storage.raw);
  assert.equal(await page.evaluate(() => window.nativeStorageKey), "save-sync-test-hint");
  assert.deepEqual(await disk(peer), storage);
});

for (const state of ["playing", "unsaved in menu"]) {
  test(`product sync preserves ${state} progress and its old guard against a peer commit`, async t => {
    const { page, peer } = await product(t);
    await page.locator("#continue-game").click();
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    const before = await page.evaluate(async state => {
      const { store } = window.testStartup;
      const ourGame = (window.ourGame = window.testSaveSession.saved());
      if (state === "unsaved in menu") {
        document.getElementById("go-home").click();
        await store.transaction(() => null);
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (scope, mode, options) {
          if (mode === "readwrite") throw new DOMException("", "InvalidStateError");
          return transaction.call(this, scope, mode, options);
        };
        try {
          ourGame.elapsed = 1234;
          window.testSaveSession.persistGame(ourGame);
          const { afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
          await afterDirty(store);
          if (!store.pending("sudoku.current")) throw new Error("expected failed local save");
        } finally {
          IDBDatabase.prototype.transaction = transaction;
        }
      }
      return store.seen("sudoku.current");
    }, state);
    const latest = await peerCommit(peer, "peer-conflict");
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await page.waitForFunction(() => window.testStartup.store.conflictId === "sudoku.current", undefined, {
      timeout: 3000,
    });
    assert.deepEqual(
      await page.evaluate(() => {
        const { store } = window.testStartup;
        return [
          window.testSaveSession.saved() === window.ourGame,
          store.pending("sudoku.current"),
          store.seen("sudoku.current"),
          store.text("sudoku.current"),
          store.status,
        ];
      }),
      [true, true, before, latest.raw, "conflict"]
    );
    assert.equal(
      await page.evaluate(async () => {
        const { store } = window.testStartup;
        const key = "sudoku.current";
        return (await store.transaction(() => ({ writes: { [key]: { attemptId: "overwrite" } }, guard: [key] })))
          .result;
      }),
      "conflict"
    );
    assert.deepEqual(await disk(peer), latest);
  });
}

test("product persisted pageshow revalidates IDB and adopts a peer commit", async t => {
  const { page, peer } = await product(t);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  const latest = await peerCommit(peer, "restored");
  await pageshow(page);
  await adopted(page, latest.raw);
  assert.equal(
    await page.evaluate(async () => {
      const { store } = window.testStartup;
      return (await store.transaction(() => ({ writes: { "sudoku.records": { restored: true } } }))).result;
    }),
    "ok"
  );
});

for (const failure of ["closed", "refresh", "marker", "legacy-source"]) {
  test(`product IDB synchronization does not grant writes after ${failure} failure`, async t => {
    const { page, peer } = await product(t);
    const original = await disk(peer);
    const state = await page.evaluate(async failure => {
      const { store, close } = window.testStartup;
      const { SAVE_MARKER } = await import("/js/app/save-startup.js");
      const marker = localStorage.getItem(SAVE_MARKER);
      const legacy = localStorage.getItem("sudoku.current");
      const authorityChanged = failure === "marker" || failure === "legacy-source";
      const transaction = IDBDatabase.prototype.transaction;
      if (failure === "closed") close();
      if (failure === "refresh") {
        IDBDatabase.prototype.transaction = function (scope, mode, options) {
          if (mode === "readonly") throw new DOMException("", "InvalidStateError");
          return transaction.call(this, scope, mode, options);
        };
      }
      if (failure === "marker") localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"invalid-on-return"}');
      if (failure === "legacy-source") localStorage.setItem("sudoku.current", " null");
      const changed = new Promise(resolve => store.onStatus(status => status === "failed" && resolve()));
      let planned = false;
      const write = () =>
        store.transaction(() => {
          planned = true;
          return { writes: { "sudoku.current": { attemptId: "should-not-write" } } };
        });
      if (authorityChanged) dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      else dispatchEvent(new Event("focus"));
      // A write scheduled directly after a persisted pageshow must wait for revalidation.
      const immediate = authorityChanged ? write() : null;
      try {
        await Promise.race([
          changed,
          new Promise((_, reject) => setTimeout(() => reject(new Error("sync did not report failure")), 3000)),
        ]);
      } finally {
        IDBDatabase.prototype.transaction = transaction;
        if (failure === "marker") localStorage.setItem(SAVE_MARKER, marker);
        if (failure === "legacy-source") localStorage.setItem("sudoku.current", legacy);
      }
      const denied = await (immediate ?? write());
      if (failure !== "refresh") {
        dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        await write();
      }
      return [denied.result, planned, store.status, store.recovery];
    }, failure);
    assert.deepEqual(state, ["failed", false, "failed", failure === "refresh" ? null : "reload-required"]);
    assert.deepEqual(await disk(peer), original);
    if (failure === "refresh") {
      const latest = await peerCommit(peer, "rechecked");
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await adopted(page, latest.raw);
      assert.equal(await page.evaluate(() => window.testStartup.store.status), "clean");
    }
  });
}

test("product synchronization keeps unconfirmed work and subsequent reload-required state", async t => {
  const { page, peer } = await product(t);
  const initial = await disk(peer);
  const unconfirmed = await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { store } = window.testStartup;
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
    const result = await store.transaction(read => ({
      writes: { "sudoku.current": { ...read("sudoku.current").value, attemptId: "unconfirmed" } },
    }));
    return [result.result, store.held, store.recovery];
  });
  assert.deepEqual(unconfirmed, ["failed", true, "unconfirmed"]);
  const latest = await peerCommit(peer, "while-held");
  await pageshow(page);
  await page.waitForFunction(raw => window.testStartup.store.text("sudoku.current") === raw, latest.raw, {
    timeout: 3000,
  });

  const localState = () =>
    page.evaluate(async () => {
      const { store } = window.testStartup;
      let planned = false;
      const outcome = await store.transaction(() => {
        planned = true;
        return null;
      });
      if (planned) throw new Error("held operation allowed the plan to run");
      return [
        store.held,
        store.recovery,
        store.status,
        store.seen("sudoku.current"),
        window.testSaveSession.saved().attemptId,
        outcome.result,
      ];
    });
  assert.deepEqual(await localState(), [true, "unconfirmed", "failed", initial.raw, "initial", "failed"]);
  assert.equal(await page.evaluate(() => window.testStartup.store.retry()), false);
  const later = await peerCommit(peer, "after-confirmation");
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await page.waitForFunction(raw => window.testStartup.store.text("sudoku.current") === raw, later.raw, {
    timeout: 3000,
  });
  assert.deepEqual(await localState(), [true, "reload-required", "failed", initial.raw, "initial", "failed"]);
  assert.deepEqual(await disk(peer), later);
});
