// Explicit, source-only transition. The original localStorage game keys are never written here.
import { createMigratedAuthority, openAuthority, SAVE_DB } from "./save-authority.js";
import { fail, gameKey, SaveError } from "./save-head.js";
import { inspectSaveStartup, readSaveMarker, SAVE_MARKER } from "./save-startup.js";
import { TRANSITION_LOCK } from "./save-transition.js";
import { KEYS, parseStored } from "./storage.js";
import { createStore, isJournal, isRevision, sameRevision } from "./store.js";

const sourceKey = key => gameKey(key) || key === KEYS.rev || key === KEYS.journal;

/** @param {Pick<Storage, "length" | "key" | "getItem"> | null} area */
export function captureLegacySource(area) {
  if (!area) fail("source-denied");
  const raw = {};
  try {
    const length = area.length;
    for (let index = 0; index < length; index++) {
      const key = area.key(index);
      if (key === null) fail("source-changed");
      if (!sourceKey(key)) continue;
      const text = area.getItem(key);
      if (text === null || Object.hasOwn(raw, key)) fail("source-changed");
      raw[key] = text;
    }
    if (area.length !== length) fail("source-changed");
  } catch (error) {
    if (error instanceof SaveError) throw error;
    fail("source-denied");
  }
  return Object.freeze(raw);
}

export const validSource = raw =>
  raw !== null &&
  typeof raw === "object" &&
  Object.getPrototypeOf(raw) === Object.prototype &&
  Object.entries(raw).every(([key, text]) => sourceKey(key) && typeof text === "string");

export const sameRaw = (left, right) =>
  Object.keys(left).length === Object.keys(right).length &&
  Object.keys(left).every(key => Object.hasOwn(right, key) && left[key] === right[key]);

/** @param {Storage | null} area */
export const exportMigrationSource = area => JSON.stringify({ format: 1, raw: captureLegacySource(area) });

/** Prepare the migration input with existing recovery on a detached copy.
 * @param {Readonly<Record<string,string>>} original
 * @param {string} tab
 */
function recoveredRaw(original, tab) {
  const copy = new Map(Object.entries(original));
  const journal = parseStored(copy.get(KEYS.journal) ?? null).value;
  if (isJournal(journal)) {
    const revision = parseStored(copy.get(KEYS.rev) ?? null);
    const now = revision.state === "missing" ? { n: 0, tab: "" } : revision.value;
    if (
      !isRevision(now) ||
      Object.keys(journal.writes).some(key => !gameKey(key)) ||
      (!sameRevision(journal.expect, journal.next) && journal.next.n !== journal.expect.n + 1)
    )
      return fail("journal-uncertain");
    // A revision can arrive before the writes in a legacy view. Require every exact write.
    if (sameRevision(now, journal.next)) {
      for (const [key, text] of Object.entries(journal.writes)) {
        if ((copy.get(key) ?? null) !== text) fail("journal-uncertain");
      }
    }
  }
  const work = createStore({
    tab,
    area: {
      getItem: key => copy.get(key) ?? null,
      setItem(key, text) {
        copy.set(key, text);
      },
      removeItem(key) {
        copy.delete(key);
      },
    },
  });
  if (!work.recover()) fail("journal-recovery");
  return Object.freeze(Object.fromEntries([...copy].filter(([key]) => gameKey(key))));
}

const hold = reason => ({ kind: /** @type {const} */ ("hold"), reason });

/** The caller confirms an independently retained exact-raw export and the closure of old versions.
 * @param {{
 *   area: Storage | null, locks: LockManager | null, tab: string, confirmed: boolean, backup: string,
 *   signal?: AbortSignal, factory?: IDBFactory, deadline?: number
 * }} input
 */
export async function migrateSave({ area, locks, tab, confirmed, backup, signal, factory, deadline }) {
  if (!confirmed) return hold("confirmation-required");
  if (!locks) return hold("lock-unavailable");
  let approved;
  try {
    const file = JSON.parse(backup);
    if (file?.format !== 1 || !validSource(file.raw)) return hold("source-format");
    approved = Object.freeze(file.raw);
  } catch {
    return hold("source-format");
  }

  let stage = "lock";
  const options = { factory, signal, deadline };
  const checkCancelled = () => {
    if (signal?.aborted) fail("cancelled");
  };
  try {
    checkCancelled();
    return await locks.request(TRANSITION_LOCK, { mode: "exclusive", ifAvailable: true }, async lock => {
      if (!lock) return hold("legacy-active");
      stage = "inspect";
      checkCancelled();
      const evidence = await inspectSaveStartup(area, options);
      if (evidence.kind !== "legacy-candidate") return { ...hold("existing-evidence"), evidence };

      stage = "source";
      const original = captureLegacySource(area);
      if (!sameRaw(approved, original)) return hold("source-changed");
      const initial = recoveredRaw(original, tab);
      const epoch = crypto.randomUUID();
      checkCancelled();

      stage = "initialize";
      (await createMigratedAuthority({ ...options, epoch, tab, initial, original })).close();

      stage = "verify";
      const reopened = await openAuthority({ ...options, name: SAVE_DB, epoch, tab });
      try {
        const { head, source } = await reopened.readMigration();
        if (
          head.rev.n !== 0 ||
          !sameRaw(head.raw, initial) ||
          source?.format !== 1 ||
          source.epoch !== epoch ||
          !validSource(source.raw) ||
          !sameRaw(source.raw, original)
        )
          fail("migration-mismatch");
        if (!sameRaw(captureLegacySource(area), original)) fail("source-changed");
        if (readSaveMarker(area).state !== "absent") fail("marker-changed");
        checkCancelled();

        stage = "marker";
        area.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch }));
        const marker = readSaveMarker(area);
        if (marker.state !== "present" || marker.epoch !== epoch) fail("marker-mismatch");
        return { kind: /** @type {const} */ ("migrated"), epoch };
      } finally {
        reopened.close();
      }
    });
  } catch (error) {
    const cause = error instanceof SaveError ? error.code : error?.name === "QuotaExceededError" ? "quota" : "failed";
    return { ...hold(stage), cause };
  }
}
