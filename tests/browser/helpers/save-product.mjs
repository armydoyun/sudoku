import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function productStartupSource({ recovery = false } = {}) {
  const source = await readFile(new URL("../../../js/main.js", import.meta.url), "utf8");
  const start = source.indexOf("const store = createStore(");
  const end = source.indexOf("/** 저장 읽기 정책", start);
  assert.ok(start >= 0 && end > start && source.slice(start, end).includes("store.previewRecovery()"));
  return (
    source.slice(0, start) +
    `import { startSave } from "./app/save-entry.js";
         import { exportMigrationSource, migrateSave } from "./app/save-migration.js";
         const lifetime = new AbortController();
         const options = { area: storageArea(), tab: newAttemptId(), signal: lifetime.signal };
         try { options.locks = navigator.locks ?? null; } catch { options.locks = null; }
         let started;
         window.addEventListener("pagehide", () => {
           if (!started || started.kind === "legacy") lifetime.abort();
         }, { capture: true, once: true });
         started = window.testStartup = await startSave(options);
         if (started.kind === "hold") throw new Error("test startup held");
         const store = started.store;
         if (started.kind === "idb") {
           window.addEventListener("pagehide", event => {
             if (event.persisted) store.requireRevalidation();
           }, { capture: true });
         }
         if (started.kind === "legacy") {
           store.previewRecovery();
           if (store.text(KEYS.journal) !== null)
             void store.keepAsync(KEYS.journal, async () => (await store.transaction(() => null)).result);
           window.testMigrationSource = () => exportMigrationSource(options.area);
           window.testMigrateSave = async backup => {
             session.leave();
             await started.close();
             return migrateSave({ ...options, confirmed: true, backup });
           };
         }
        ` +
    source.slice(end) +
    "\nwindow.testSaveSession = session;\n" +
    (recovery
      ? `import { downloadRecovery } from "./app/save-recovery.js";
         window.testRecoveryDownload = () => downloadRecovery({
           ...options, store: started.kind === "idb" ? store : undefined, session,
           captureScreen: () => {
             const captured = game.recoveryView();
             return captured ? { game: captured, courseStep, courseFree } : null;
           },
         });`
      : "")
  );
}

export async function useProductStartup(page, options) {
  const body = await productStartupSource(options);
  await page.route("**/js/main.js", route => route.fulfill({ contentType: "text/javascript", body }));
}
