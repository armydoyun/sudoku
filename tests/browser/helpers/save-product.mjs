import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function productStartupSource({ recovery = false } = {}) {
  const source = await readFile(new URL("../../../js/main.js", import.meta.url), "utf8");
  // 공개 조립 구간(인계 없음 → createStore)만 바꾼다. 인계 받기(takeStartup)는 구간 밖이라 그대로 null을 돌려준다(이 조립은 인계를 맡기지 않는다)
  const start = source.indexOf("const store =\n  startup?.store ?? createStore(");
  const end = source.indexOf("/** 저장 읽기 정책", start);
  assert.ok(start >= 0 && end > start && source.slice(start, end).includes("store.previewRecovery()"));
  assert.ok(source.slice(0, start).includes("const startup = takeStartup();"));
  return (
    source.slice(0, start) +
    `import { startSave } from "./app/save-entry.js";
         import { downloadRecovery, downloadRecoveryReport } from "./app/save-recovery.js";
         import { exportMigrationSource, migrateSave } from "./app/save-migration.js";
         import { mountSaveSwitch } from "./ui/save-switch.js";
         import { captureSwitchSource, migrationFileName, runSwitch, sourceUnchanged, switchReadiness } from "./app/save-switch.js";
         import { requestJsonDownload } from "./app/json-download.js";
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
         const recoveryInput = signal => ({
           ...options, signal: signal ? AbortSignal.any([options.signal, signal]) : options.signal,
           store: started.kind === "idb" ? store : undefined, session,
           captureScreen: () => {
             const captured = game.recoveryView();
             return captured ? { game: captured, courseStep, courseFree } : null;
           },
         });
         requestRecovery = async signal => {
           await window.testRecoveryGate;
           return downloadRecoveryReport(recoveryInput(signal));
         };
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
           // 저장 방식 전환 안내(R4): 공개 제품에는 없는 시험 조립의 진입. 옛 방식으로 시작했을 때만 기록의 백업 영역에 명령이 나온다
           let switchUi;
           requestSwitch = () => {
             switchUi ??= mountSaveSwitch({
               announce,
               readiness: () => switchReadiness({ store, session }),
               captureSource: () => captureSwitchSource(options.area),
               unchanged: raw => sourceUnchanged(options.area, raw),
               download: text => {
                 try {
                   return requestJsonDownload(text, migrationFileName(new Date().toISOString()));
                 } catch {
                   return false;
                 }
               },
               run: source =>
                 runSwitch({
                   ...options,
                   source,
                   seal: () => {
                     const ready = switchReadiness({ store, session });
                     if (!ready.ok) return ready;
                     session.leave();
                     saveStatus.retire();
                     return ready;
                   },
                   releaseLease: () => started.close(),
                 }),
               onReload: result => {
                 if (result && "close" in result) result.close();
                 window.testReloaded = (window.testReloaded ?? 0) + 1;
                 if (!window.testHoldReload) location.reload();
               },
               onRecovery: () => downloadRecoveryReport(recoveryInput()),
               onOpenStatus: () => saveStatus.open(),
               subscribe: fn => store.onStatus(fn),
             });
             switchUi.open();
           };
           window.testMigrateSave = async backup => {
             session.leave();
             await started.close();
             return migrateSave({ ...options, confirmed: true, backup });
           };
         }
        ` +
    source.slice(end) +
    "\nwindow.testSaveSession = session;\n" +
    (recovery ? "window.testRecoveryDownload = () => downloadRecovery(recoveryInput());" : "")
  );
}

export async function useProductStartup(page, options) {
  const body = await productStartupSource(options);
  await page.route("**/js/main.js", route => route.fulfill({ contentType: "text/javascript", body }));
}

/**
 * D 보류 전용 시험 조립(공개 번들·URL에는 없다). 실제 index.html의 머리글·상태 창에 mountSaveStatus만 연결한다 —
 * 판 세션·메뉴는 만들지 않는다. 읽기와 복구 파일 내보내기를 시험한다(실제 진입 통합은 SAVE-01D4).
 */
export function productHoldSource() {
  return `
    import { hydrateIcons } from "./ui/icons.js";
    import { startSave } from "./app/save-entry.js";
    import { storageArea } from "./app/storage.js";
    import { newAttemptId } from "./app/attempt.js";
    import { mountSaveStatus } from "./ui/save-status.js";
    hydrateIcons();
    const options = { area: storageArea(), tab: newAttemptId() };
    try { options.locks = navigator.locks ?? null; } catch { options.locks = null; }
    const started = window.testStartup = await startSave(options);
    if (started.kind !== "hold") throw new Error("expected a held start");
    window.testAnnounced = [];
    window.testSaveStatus = mountSaveStatus({
      store: null,
      hold: started,
      announce: text => window.testAnnounced.push(text),
      onBackup: async () => ({ downloaded: false, complete: false }),
      onTakeOver: async () => false,
      onReload: () => { window.testReloaded = true; },
      onRecovery: async signal => {
        await window.testRecoveryGate;
        return started.downloadRecoveryReport(signal);
      },
    });
    document.body.dataset.screen = "hold";
  `;
}

export async function useHoldStartup(page) {
  const body = productHoldSource();
  await page.route("**/js/main.js", route => route.fulfill({ contentType: "text/javascript", body }));
}
