/* global indexedDB, IDBObjectStore, localStorage */
// SAVE-01B2B3. Native IndexedDB events in a throwaway origin, with bounded quota traffic.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";

const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(join(import.meta.dirname, ".."));
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(server.origin);
const out = { chromium: browser.version(), node: process.version };
try {
  out.versionchange = await page.evaluate(async () => {
    const { openAuthority } = await import("/js/app/save-authority.js");
    const { nativeOpen, attempt, nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const name = "native-change";
    const db = await openAuthority({ name, tab: "owner", epoch: "native", initial: {}, deadline: 5000 });
    const observed = new Promise(resolve => {
      nextCommit(tx => {
        tx.oncomplete = () => resolve();
      });
    });
    const operation = db.operation(() => ({ writes: { "sudoku.settings": { scheme: "dark" } } }));
    const running = attempt(() => operation.run());
    await observed;
    const blocker = await nativeOpen(name);
    let blocked = false;
    const upgraded = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 2);
      request.onblocked = () => {
        blocked = true;
        blocker.close();
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = await running;
    const closed = (await attempt(() => db.refresh())).error;
    const head = await new Promise((resolve, reject) => {
      const tx = upgraded.transaction("save");
      const get = tx.objectStore("save").get("head");
      tx.oncomplete = () => resolve(get.result);
      tx.onabort = () => reject(tx.error);
    });
    upgraded.close();
    return {
      blocked,
      version: upgraded.version,
      closed,
      running: result.error,
      committed: head.raw["sudoku.settings"],
    };
  });
  assert.deepEqual(out.versionchange, {
    blocked: true,
    version: 2,
    closed: "versionchange",
    running: "unconfirmed",
    committed: '{"scheme":"dark"}',
  });

  out.evidence = await page.evaluate(async () => {
    const { MAX_INTENTS, openAuthority } = await import("/js/app/save-authority.js");
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const { attempt } = await import("/tests/browser/helpers/save-authority.mjs");
    const name = "default-cap";
    const epoch = "default";
    const longCleanup = 60_000;
    const authority = await openAuthority({ name, epoch, tab: "closing", initial: {}, cleanupDelay: longCleanup });
    const store = createIdbStore(authority, "closing");
    const plan = n => () => ({ writes: { "sudoku.records": n }, value: n });
    for (let i = 0; i < 24; i++) await store.transaction(plan(i));
    const beforeClose = await authority.inspectIntents();
    // Closing before the scheduled cleanup fires preserves the last settled record.
    authority.close();
    const peer = await openAuthority({ name, epoch, tab: "peer", cleanupDelay: longCleanup });
    const restart = (await peer.inspectIntents()).intents;
    let plans = 0;
    const ids = [];
    const prepare = () =>
      peer.operation(() => {
        plans++;
        return null;
      });
    for (let i = restart.length; i < MAX_INTENTS; i++) {
      const operation = prepare();
      await operation.prepare();
      ids.push(operation.id);
    }
    const revision = (await peer.refresh()).rev.n;
    const denied = await attempt(() => prepare().run());
    const capped = (await peer.inspectIntents()).intents;
    const unchanged = (await peer.refresh()).rev.n === revision;
    const unresolvedPreserved = ids.every(id => capped.some(item => item.id === id && item.state === "pending"));
    const old = restart[0];
    await peer.resolveIntent(old.id, "acknowledge");
    const admitted = await prepare().prepare();
    const final = (await peer.inspectIntents()).intents;
    peer.close();
    return {
      normalSaves: 24,
      beforeClose: beforeClose.intents.map(i => i.state),
      restart: restart.map(i => [i.state, i.class]),
      revision,
      denied: denied.error,
      limit: MAX_INTENTS,
      total: capped.length,
      unresolvedPreserved,
      unchanged,
      plans,
      admitted,
      afterExplicitAcknowledge: final.length,
    };
  });
  assert.equal(out.evidence.limit, 256);
  assert.equal(out.evidence.total, 256);
  assert.equal(out.evidence.denied, "evidence-full");
  assert.equal(out.evidence.plans, 0);
  assert.equal(out.evidence.unresolvedPreserved, true);
  assert.equal(out.evidence.unchanged, true);
  assert.deepEqual(out.evidence.beforeClose, ["committed"]);
  assert.deepEqual(out.evidence.restart, [["committed", "reassemble"]]);
  assert.equal(out.evidence.afterExplicitAcknowledge, 256);

  const origin = server.origin;
  out.quota = {};
  for (const quotaSize of [undefined, 1024 * 1024]) {
    const quotaContext = await browser.newContext();
    const quotaPage = await quotaContext.newPage();
    await quotaPage.goto(origin);
    const devtools = await quotaContext.newCDPSession(quotaPage);
    const mode = quotaSize ? "engine-enforced-override" : "native-default";
    if (quotaSize) await devtools.send("Storage.overrideQuotaForOrigin", { origin, quotaSize });
    const estimate = await devtools.send("Storage.getUsageAndQuota", { origin });
    const quota = await quotaPage.evaluate(
      async ({ mode, limitBytes }) => {
        const { openAuthority } = await import("/js/app/save-authority.js");
        const { attempt } = await import("/tests/browser/helpers/save-authority.mjs");
        const name = "quota-" + mode;
        const authority = await openAuthority({ name, tab: "quota", epoch: "quota", initial: {}, deadline: 1500 });
        const nativeErrors = [];
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          const request = put.apply(this, args);
          request.addEventListener("error", () => nativeErrors.push(request.error?.name));
          request.transaction.addEventListener("abort", () => nativeErrors.push(request.transaction.error?.name));
          return request;
        };
        const block = 256 * 1024;
        let attemptedBytes = 0;
        const start = performance.now();
        let failure = null;
        let lastHead;
        let unchangedOnFailure;
        try {
          for (
            let bytes = block;
            attemptedBytes + bytes <= limitBytes && performance.now() - start < 8000;
            bytes += block
          ) {
            const random = new Uint8Array(bytes);
            for (let offset = 0; offset < bytes; offset += 65536)
              crypto.getRandomValues(random.subarray(offset, offset + 65536));
            const payload = BufferlessBase64(random);
            attemptedBytes += bytes;
            lastHead = await authority.refresh();
            const op = authority.operation(() => ({ writes: { "sudoku.unreadable": [payload] } }));
            const result = await attempt(() => op.run());
            if (result.error) {
              failure = result.error;
              unchangedOnFailure = (await authority.refresh()).rev.n === lastHead.rev.n;
              break;
            }
            authority.discard(op.id);
          }
          return {
            limitBytes,
            attemptedBytes,
            elapsedMs: performance.now() - start,
            nativeErrors,
            failure,
            unchangedOnFailure,
            fallback: localStorage.getItem("sudoku.unreadable"),
          };
        } finally {
          IDBObjectStore.prototype.put = put;
          authority.close();
        }
        function BufferlessBase64(bytes) {
          const blocks = [];
          for (let offset = 0; offset < bytes.length; offset += 8192)
            blocks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
          return btoa(blocks.join(""));
        }
      },
      { mode, limitBytes: quotaSize ? 2 * 1024 * 1024 : 12 * 1024 * 1024 }
    );
    out.quota[mode] = { estimate, ...quota };
    if (quotaSize) await devtools.send("Storage.overrideQuotaForOrigin", { origin });
    await quotaContext.close();
  }
  assert.equal(out.quota["engine-enforced-override"].failure, "quota");
  assert.equal(out.quota["engine-enforced-override"].unchangedOnFailure, true);
  assert.equal(out.quota["engine-enforced-override"].fallback, null);
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(out, null, 2));
