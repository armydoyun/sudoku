// Test-only startup composition. The ordinary main.js entry never imports this module.
import { createIdbStore } from "./idb-store.js";
import { openAuthority, readRecovery, SAVE_DB } from "./save-authority.js";
import { checkedHead, fail, SaveError } from "./save-head.js";
import { captureLegacySource, sameRaw, validMigrationSource, validSource } from "./save-migration.js";
import { enterLegacy, inspectSaveStartup, readSaveMarker, readTransition } from "./save-startup.js";
import { downloadRecovery, downloadRecoveryReport, snapshotRecovery } from "./save-recovery.js";

const originalRaw = (source, epoch) =>
  source?.format === 1 && source.epoch === epoch && validSource(source.raw) ? Object.freeze(source.raw) : null;

/** @typedef {Awaited<ReturnType<typeof inspectSaveStartup>>} Evidence */
/** @typedef {{ area: Storage | null, locks: LockManager | null, tab: string } &
 * NonNullable<Parameters<typeof inspectSaveStartup>[1]>} StartupOptions */

/** Strictly judge a raw migration-source record without reference to the head or the marker. */
function judgeSource(value) {
  if (value === undefined) return { problem: "source-missing" };
  if (!validMigrationSource(value)) return { problem: "source-format" };
  return { epoch: value.epoch, raw: Object.freeze(value.raw) };
}

/** Judge the head with the normal structural rules, but accept any epoch. */
function judgeHead(value) {
  try {
    return { head: checkedHead(value, undefined, true) };
  } catch (error) {
    return { problem: error instanceof SaveError ? error.code : "format" };
  }
}

/**
 * Read the IDB history for a held start without a usable head. Head and source are judged separately. The result
 * is `confirmed` (usable as the marker's authority evidence) only when the marker and every valid record agree on one
 * epoch; otherwise the valid records are offered only as unadopted `recovery` evidence.
 */
/** @param {Pick<StartupOptions, "area" | "factory" | "deadline">} input */
async function readIdbCopy({ area, factory, deadline }) {
  let records;
  try {
    records = await readRecovery({ factory, deadline });
  } catch (error) {
    return { idb: null, idbFailure: error instanceof SaveError ? error.code : "open" };
  }
  const source = records.problems.source ? { problem: records.problems.source } : judgeSource(records.source);
  const head = records.problems.head ? { problem: records.problems.head } : judgeHead(records.head);
  const marker = readSaveMarker(area);
  const transition = readTransition(area);
  let mismatch = null;
  if (!("epoch" in source)) mismatch = "source-unusable";
  else if (marker.state !== "present") mismatch = `marker-${marker.state}`;
  else if (marker.epoch !== source.epoch) mismatch = "epoch-mismatch";
  else if (transition.state !== "present") mismatch = `transition-${transition.state}`;
  else if (transition.epoch !== source.epoch) mismatch = "transition-epoch-mismatch";
  else if ("head" in head && head.head.epoch !== source.epoch) mismatch = "head-epoch-mismatch";
  const confirmed = mismatch === null;
  const evidence = {
    sourceEpoch: source.epoch ?? null,
    headEpoch: head.head?.epoch ?? null,
    sourceProblem: source.problem ?? null,
    headProblem: head.problem ?? null,
  };
  const idb = {
    confirmed,
    mismatch,
    ...evidence,
    head: confirmed ? (head.head ?? null) : null,
    original: confirmed ? source.raw : null,
    // Valid records that no marker confirmed are evidence only, never an authority.
    recovery: confirmed ? null : { head: head.head ?? null, original: source.raw ?? null },
  };
  return { idb, idbFailure: null };
}

// Database read codes that mean the stored history disagrees with itself, as opposed to a read that could not happen.
const INCONSISTENT = new Set(["missing-head", "partial-head", "format", "schema", "epoch"]);
const CHANGED = new Set(["migration-source", "late-legacy", "marker-changed", "transition-changed"]);

/**
 * The start boundary's own account of why it holds, for display: `mismatch` (the stored evidence disagrees, so no
 * authority is chosen) or `inaccessible` (the evidence could not be read or the required exclusion was not granted).
 * The UI shows this and never re-derives it from codes or messages.
 * @param {Evidence} evidence @param {string} reason @returns {"mismatch" | "inaccessible"}
 */
export function holdCause(evidence, reason) {
  if (CHANGED.has(reason)) return "mismatch";
  if (reason !== "startup-evidence") return "inaccessible";
  const { marker, transition, database } = evidence;
  if (INCONSISTENT.has(database.state)) return "mismatch";
  const readable =
    marker.state !== "denied" &&
    transition.state !== "denied" &&
    (database.state === "head" || database.state === "absent");
  return readable ? "mismatch" : "inaccessible";
}

/**
 * D exposes separate, best-effort read-only export inputs. A null copy means unreadable; an empty object is a readable
 * empty copy. The IDB read neither needs a normal head nor creates or changes anything.
 * @param {StartupOptions} input
 * @param {Evidence} evidence
 * @param {string} reason
 */
function held(input, evidence, reason) {
  const { area } = input;
  return {
    kind: /** @type {const} */ ("hold"),
    evidence,
    reason,
    cause: holdCause(evidence, reason),
    snapshotRecovery: () => snapshotRecovery(input),
    downloadRecovery: (/** @type {AbortSignal | undefined} */ signal) =>
      downloadRecovery({ ...input, signal: signal ?? input.signal }),
    downloadRecoveryReport: (/** @type {AbortSignal | undefined} */ signal) =>
      downloadRecoveryReport({ ...input, signal: signal ?? input.signal }),
    async readCopies() {
      let legacy = null;
      try {
        legacy = captureLegacySource(area);
      } catch {
        // Storage denial must remain distinguishable from an empty, readable source.
      }
      const { idb, idbFailure } = await readIdbCopy(input);
      return { legacy, idb, idbFailure };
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
    const revalidate = async (/** @type {typeof authority} */ connection) => {
      const { head, source } = await connection.readMigration();
      const original = originalRaw(source, epoch);
      if (!original) fail("migration-source");
      if (!sameRaw(original, captureLegacySource(area))) fail("late-legacy");
      const marker = readSaveMarker(area);
      if (marker.state !== "present" || marker.epoch !== epoch) fail("marker-changed");
      // R2 and D′: a later revalidation also stops on any change or denied read of G.
      const transition = readTransition(area);
      if (transition.state !== "present" || transition.epoch !== epoch) fail("transition-changed");
      return head;
    };
    await revalidate(authority);
    const store = createIdbStore(authority, tab, revalidate);
    ready = true;
    // Restart report and explicit decisions about other documents' operation records. Nothing here runs by itself.
    const intents = {
      list: () => authority.inspectIntents(),
      resolve: (/** @type {string} */ id, /** @type {"revoke" | "acknowledge"} */ decision, expected = undefined) =>
        authority.resolveIntent(id, decision, expected),
    };
    return { kind: /** @type {const} */ ("idb"), store, close: authority.close, intents };
  } catch (error) {
    const reason = error instanceof SaveError && CHANGED.has(error.code) ? error.code : "startup-read";
    return held(input, evidence, reason);
  } finally {
    if (!ready) authority?.close();
  }
}
