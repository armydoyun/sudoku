// Only the source test entry uses this selection. Production startup still opens its legacy store directly.
import { probeAuthority } from "./save-authority.js";
import { identifier, SaveError } from "./save-head.js";
import { acquireLegacyLease } from "./save-transition.js";
import { createStore } from "./store.js";

export const SAVE_MARKER = "sudoku.saveAuthority";
/**
 * R2 transition evidence G. Written under the exclusive transition lock before the database exists and kept after a
 * completed transition. It never grants authority by itself: only G, marker, a valid head and migration-source with
 * one epoch and an unchanged localStorage source make an IDB candidate. Not a game, backup, revision or journal key.
 */
export const SAVE_TRANSITION = "sudoku.saveTransition";

/** @param {string | null} text */
export function judgeSaveMarker(text) {
  if (text === null) return { state: /** @type {const} */ ("absent") };
  try {
    const marker = JSON.parse(text);
    if (marker?.format === 1 && identifier(marker.epoch) && Object.keys(marker).length === 2)
      return { state: /** @type {const} */ ("present"), epoch: /** @type {string} */ (marker.epoch) };
  } catch {
    // A malformed marker is evidence, including an empty string or JSON null.
  }
  return { state: /** @type {const} */ ("invalid") };
}

/** @param {Pick<Storage, "getItem"> | null} area */
export function observeSaveMarker(area) {
  try {
    if (area) {
      const text = area.getItem(SAVE_MARKER);
      return { text, reading: judgeSaveMarker(text) };
    }
  } catch {
    // Access denial is independent of the other localStorage reads.
  }
  return { text: null, reading: { state: /** @type {const} */ ("denied") } };
}

/** @param {Pick<Storage, "getItem"> | null} area */
export function readSaveMarker(area) {
  return observeSaveMarker(area).reading;
}

/** G has the same two-field shape as the marker under a separate key. @param {string | null} text */
export const judgeTransition = text => judgeSaveMarker(text);

/** A denied read is never treated as absence. @param {Pick<Storage, "getItem"> | null} area */
export function observeTransition(area) {
  try {
    if (area) {
      const text = area.getItem(SAVE_TRANSITION);
      return { text, reading: judgeTransition(text) };
    }
  } catch {
    // Separate from the marker read: one key can be denied or removed without the other.
  }
  return { text: null, reading: { state: /** @type {const} */ ("denied") } };
}

/** @param {Pick<Storage, "getItem"> | null} area */
export function readTransition(area) {
  return observeTransition(area).reading;
}

/** A legacy candidate must still enter under the transition boundary.
 * @param {Pick<Storage, "getItem"> | null} area
 * @param {Parameters<typeof probeAuthority>[0]} [options]
 */
export async function inspectSaveStartup(area, options) {
  const marker = readSaveMarker(area);
  const transition = readTransition(area);
  const database = await probeAuthority(options).then(
    ({ epoch }) => ({ state: /** @type {const} */ ("head"), epoch }),
    error => ({ state: error instanceof SaveError ? error.code : "open" })
  );
  const evidence = { marker, transition, database };
  // R2: legacy only when all three are confirmed absent. G alone (an interrupted transition or R10) holds.
  if (marker.state === "absent" && transition.state === "absent" && database.state === "absent")
    return { kind: /** @type {const} */ ("legacy-candidate"), ...evidence };
  // An old D4 profile without G cannot be told apart from one whose G was removed: hold, never retrofit.
  if (
    marker.state === "present" &&
    transition.state === "present" &&
    transition.epoch === marker.epoch &&
    "epoch" in database &&
    database.epoch === marker.epoch
  )
    return { kind: /** @type {const} */ ("idb"), epoch: marker.epoch, ...evidence };
  return { kind: /** @type {const} */ ("hold"), ...evidence };
}

/** Re-probe while migration is excluded, regardless of what the first observation showed.
 * @param {Storage | null} area @param {LockManager | null} locks @param {string} tab
 * @param {Parameters<typeof probeAuthority>[0]} [options]
 */
export async function enterLegacy(area, locks, tab, options) {
  let lease;
  try {
    lease = await acquireLegacyLease(locks, options?.signal);
    const evidence = await inspectSaveStartup(area, options);
    if (evidence.kind === "legacy-candidate" && lease.active()) {
      const store = createStore({ area, locks, tab, writeLease: lease.signal });
      return { kind: /** @type {const} */ ("legacy"), store, close: lease.close };
    }
    lease.close();
    return evidence.kind === "legacy-candidate"
      ? { kind: /** @type {const} */ ("hold"), reason: "cancelled" }
      : evidence;
  } catch (error) {
    lease?.close();
    const reason = error instanceof SaveError ? error.code : error?.name === "AbortError" ? "cancelled" : "lock-error";
    return { kind: /** @type {const} */ ("hold"), reason };
  }
}
