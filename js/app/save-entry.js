// Test-only startup composition. The ordinary main.js entry never imports this module.
import { createIdbStore } from "./idb-store.js";
import { openAuthority, SAVE_DB } from "./save-authority.js";
import { captureLegacySource, sameRaw, validSource } from "./save-migration.js";
import { enterLegacy, inspectSaveStartup, readSaveMarker } from "./save-startup.js";

const originalRaw = (source, epoch) =>
  source?.format === 1 && source.epoch === epoch && validSource(source.raw) ? Object.freeze(source.raw) : null;

/** @typedef {Awaited<ReturnType<typeof inspectSaveStartup>>} Evidence */
/** @typedef {{ area: Storage | null, locks: LockManager | null, tab: string } &
 * NonNullable<Parameters<typeof inspectSaveStartup>[1]>} StartupOptions */

/**
 * D exposes separate, best-effort read-only export inputs. A null copy means unavailable.
 * @param {StartupOptions} input
 * @param {Evidence} evidence
 * @param {string} reason
 */
function held(input, evidence, reason) {
  const { area, tab, factory, deadline } = input;
  return {
    kind: /** @type {const} */ ("hold"),
    evidence,
    reason,
    async readCopies() {
      let legacy = null;
      let idb = null;
      try {
        legacy = captureLegacySource(area);
      } catch {
        // Storage denial must remain distinguishable from an empty, readable source.
      }
      if ("epoch" in evidence.database) {
        const epoch = evidence.database.epoch;
        let authority;
        try {
          authority = await openAuthority({ name: SAVE_DB, epoch, tab, factory, deadline });
          const { head, source } = await authority.readMigration();
          idb = { head, original: originalRaw(source, epoch) };
        } catch {
          // Leave this history unavailable without interfering with the other copy.
        } finally {
          authority?.close();
        }
      }
      return { legacy, idb };
    },
  };
}

/** @param {StartupOptions} input */
export async function startSave(input) {
  const { area, locks, tab, ...options } = input;
  let evidence = await inspectSaveStartup(area, options);
  if (evidence.kind === "legacy-candidate") {
    const entered = await enterLegacy(area, locks, tab, options);
    if (entered.kind === "legacy") return entered;
    if ("reason" in entered) return held(input, evidence, entered.reason);
    evidence = entered;
  }
  if (evidence.kind !== "idb") return held(input, evidence, "startup-evidence");

  let authority;
  let ready = false;
  try {
    const { epoch } = evidence;
    authority = await openAuthority({ ...options, name: SAVE_DB, epoch, tab });
    const { source } = await authority.readMigration();
    const original = originalRaw(source, epoch);
    if (!original) return held(input, evidence, "migration-source");
    if (!sameRaw(original, captureLegacySource(area))) return held(input, evidence, "late-legacy");
    const marker = readSaveMarker(area);
    if (marker.state !== "present" || marker.epoch !== epoch) return held(input, evidence, "marker-changed");
    const store = createIdbStore(authority, tab);
    ready = true;
    return { kind: /** @type {const} */ ("idb"), store, close: authority.close };
  } catch {
    return held(input, evidence, "startup-read");
  } finally {
    if (!ready) authority?.close();
  }
}
