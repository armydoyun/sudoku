// Explicit, source-only transition. The original localStorage game keys are never written here.
import { createMigratedAuthority, openAuthority, SAVE_DB } from "./save-authority.js";
import { fail, gameKey, identifier, SaveError } from "./save-head.js";
import { inspectSaveStartup, readSaveMarker, readTransition, SAVE_MARKER, SAVE_TRANSITION } from "./save-startup.js";
import { TRANSITION_LOCK } from "./save-transition.js";
import { KEYS, parseStored } from "./storage.js";
import { createStore, isJournal, isRevision, sameRevision } from "./store.js";

const sourceKey = key => gameKey(key) || key === KEYS.rev || key === KEYS.journal;

/**
 * @param {Pick<Storage, "length" | "key" | "getItem"> | null} area
 * @param {boolean} [strict] Migration requires a complete scan. Recovery retains independently read keys.
 */
export function inspectLegacySource(area, strict = false) {
  /** @type {Record<string, string>} */
  const raw = {};
  /** @type {{key: string | null, problem: string}[]} */
  const failures = [];
  /** @type {Set<string>} */
  const visited = new Set();
  let listed = true;
  let readable = false;
  const problem = (code, key = null) => {
    if (strict) fail(code);
    failures.push({ key, problem: code });
    if (key === null) listed = false;
  };
  const read = (key, expected) => {
    visited.add(key);
    let text;
    try {
      text = area.getItem(key);
    } catch {
      problem("source-denied", key);
      return;
    }
    readable = true;
    if (text !== null) raw[key] = text;
    else if (expected) problem("source-changed", key);
  };
  let length;
  try {
    length = area.length;
    readable = true;
  } catch {
    problem("source-denied");
  }
  for (let index = 0; index < (length ?? 0); index++) {
    let key;
    try {
      key = area.key(index);
    } catch {
      problem("source-denied");
      continue;
    }
    if (key === null || visited.has(key)) problem("source-changed");
    else if (sourceKey(key)) read(key, true);
  }
  if (length !== undefined) {
    let after;
    try {
      after = area.length;
    } catch {
      problem("source-denied");
    }
    if (after !== undefined && after !== length) problem("source-changed");
  }
  if (!listed && area) for (const key of Object.values(KEYS).filter(sourceKey)) if (!visited.has(key)) read(key, false);
  return { raw: Object.freeze(raw), failures, listed, readable };
}

/** @param {Parameters<typeof inspectLegacySource>[0]} area */
export function captureLegacySource(area) {
  return inspectLegacySource(area, true).raw;
}

export const validSource = raw =>
  raw !== null &&
  typeof raw === "object" &&
  Object.getPrototypeOf(raw) === Object.prototype &&
  Object.entries(raw).every(([key, text]) => sourceKey(key) && typeof text === "string");

export const validMigrationSource = value =>
  value !== null &&
  typeof value === "object" &&
  Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === 3 &&
  value.format === 1 &&
  identifier(value.epoch) &&
  validSource(value.raw);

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
 *   signal?: AbortSignal, factory?: IDBFactory, deadline?: number, release?: () => Promise<boolean>
 * }} input
 */
export async function migrateSave({ area, locks, tab, confirmed, backup, signal, factory, deadline, release }) {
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

      // Recheck inside the exclusive lease, before synchronously comparing raw and writing G.
      if (release && (!(await release()) || readSaveMarker(area).state !== "absent")) return hold("inspect");
      stage = "source";
      const original = captureLegacySource(area);
      if (!sameRaw(approved, original)) return hold("source-changed");
      const initial = recoveredRaw(original, tab);
      const epoch = crypto.randomUUID();
      checkCancelled();

      // R2: G is written and read back before any database exists. Any doubt stops here, before initialization.
      stage = "guard";
      if (readTransition(area).state !== "absent") fail("guard-present");
      area.setItem(SAVE_TRANSITION, JSON.stringify({ format: 1, epoch }));
      const guard = () => {
        const reading = readTransition(area);
        if (reading.state !== "present" || reading.epoch !== epoch) fail("guard-mismatch");
      };
      guard();
      if (!sameRaw(captureLegacySource(area), original)) fail("source-changed");
      if (readSaveMarker(area).state !== "absent") fail("marker-changed");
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
        guard();
        checkCancelled();

        stage = "marker";
        area.setItem(SAVE_MARKER, JSON.stringify({ format: 1, epoch }));
        const marker = readSaveMarker(area);
        if (marker.state !== "present" || marker.epoch !== epoch) fail("marker-mismatch");
        guard();
        if (!sameRaw(captureLegacySource(area), original)) fail("source-changed");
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
