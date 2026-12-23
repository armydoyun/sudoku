// D4 only. The file is evidence, never a source of writes or a restoration plan.
import { MAX_INTENTS } from "./save-authority.js";
import { sameSnapshot } from "./save-exact.js";
import { fail } from "./save-head.js";
import { captureLegacySource, sameRaw } from "./save-migration.js";
import { observeSaveMarker, observeTransition } from "./save-startup.js";
import { observeMemory, snapshotRecovery } from "./save-recovery.js";
import { readRecoveryFile } from "./save-recovery-format.js";
import { requestJsonDownload } from "./json-download.js";

// R2: a file without a read, matching G (a version 1 file included) never authorizes cleanup or resume.
const authorityRecords = file => [file.observedHead, file.migrationSource, file.legacy, file.marker, file.transition];

function disk(file) {
  const { observedHead, migrationSource, legacy, marker, intents, transition } = file;
  for (const record of [...authorityRecords(file), intents])
    if (!record || record.status !== "read" || record.problem) fail("incomplete");
  if (!sameRaw(migrationSource.data.raw, legacy.data.raw)) fail("late-legacy");
  return {
    head: observedHead.data,
    source: migrationSource.data,
    legacy: legacy.data.raw,
    marker: marker.data.text,
    transition: transition.data.text,
    intents: intents.data.map(({ key, value }) => ({ key, value })),
  };
}

function localMatches(area, expected) {
  const transition = observeTransition(area);
  return (
    observeSaveMarker(area).text === expected.marker &&
    transition.reading.state !== "denied" &&
    transition.text === expected.transition &&
    sameRaw(captureLegacySource(area), expected.legacy)
  );
}

// Only a digest goes in the fragment. No game data, LS key or durable handoff.
// Even an independently opened link must pass normal startup and a new full comparison.
const prefix = "#review-saved-";
async function fingerprint(records) {
  const bytes = new TextEncoder().encode(JSON.stringify(records));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return prefix + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

export async function verifyReviewStart(result, area, signal) {
  const hash = location.hash;
  if (!hash.startsWith(prefix)) return result;
  try {
    if (result.kind !== "idb") fail("conflict");
    const records = disk(await snapshotRecovery({ area, signal }));
    if (records.intents.length >= MAX_INTENTS || !sameSnapshot(result.store.display, records.head)) fail("conflict");
    const digest = await fingerprint(records);
    // Another tab may change head, receipt or intents while the digest is pending. Read IDB again
    // after the last await and assemble only if it still equals the hashed snapshot. This narrows,
    // but cannot close, the gap to IDB, LS and the screen; the write guards still compare exact values.
    const latest = disk(await snapshotRecovery({ area, signal }));
    if (
      signal?.aborted ||
      !sameSnapshot(latest, records) ||
      latest.intents.length >= MAX_INTENTS ||
      !sameSnapshot(result.store.display, latest.head) ||
      hash !== digest ||
      hash !== location.hash ||
      !localMatches(area, latest)
    )
      fail("conflict");
    history.replaceState(history.state, "", location.pathname + location.search);
    return result;
  } catch (error) {
    if (result.kind !== "hold") result.close();
    throw error;
  }
}

export function createReview({ area, store, session, captureScreen, intents, active }) {
  const input = { area, store, session, captureScreen };
  const ready = () => active() && store.canReview;
  function hold() {
    store.holdAuthority();
    fail("authority");
  }
  function current(expected) {
    if (!ready()) return false;
    try {
      if (!localMatches(area, expected)) fail("authority");
    } catch {
      store.holdAuthority();
      return false;
    }
    const memory = observeMemory(session, captureScreen, "");
    return (
      memory.status === "read" &&
      sameSnapshot(memory.data, expected.memory) &&
      sameSnapshot(store.display, expected.confirmed) &&
      ready()
    );
  }
  function checked(file) {
    let records;
    try {
      records = disk(file);
    } catch (error) {
      // A damaged intent prevents cleanup. An uncertain authority also stops normal writes.
      if (
        authorityRecords(file).some(record => !record || record.status !== "read" || record.problem) ||
        !sameRaw(file.migrationSource.data.raw, file.legacy.data.raw)
      )
        hold();
      throw error;
    }
    if (file.memory.status !== "read" || file.lastConfirmedHead.status !== "read") fail("partial");
    const expected = { ...records, memory: file.memory.data, confirmed: file.lastConfirmedHead.data };
    if (
      expected.head.epoch !== expected.confirmed.epoch ||
      expected.head.rev.n < expected.confirmed.rev.n ||
      (expected.head.rev.n === expected.confirmed.rev.n && !sameSnapshot(expected.head, expected.confirmed))
    )
      hold();
    if (!current(expected)) fail("conflict");
    return expected;
  }
  const collect = async () => {
    if (!ready()) fail("conflict");
    const file = await snapshotRecovery(input);
    return { file, expected: checked(file) };
  };
  return {
    async download() {
      const { file } = await collect();
      const text = JSON.stringify(file);
      if (!requestJsonDownload(text, `sudoku-recovery-${file.capturedAt.replaceAll(":", "-")}.json`)) fail("cancelled");
      return text;
    },
    async verify(file, issued) {
      if (file.size !== new TextEncoder().encode(issued).length) fail("format");
      const bytes = await file.arrayBuffer();
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      const parsed = readRecoveryFile(text);
      if (!parsed || text !== issued) fail("format");
      const expected = checked(parsed);
      if (!sameSnapshot((await collect()).expected, expected)) fail("conflict");
      return expected;
    },
    async settle(expected, id) {
      const row = expected.intents.find(item => item.value.id === id);
      if (!row || !current(expected)) fail("conflict");
      const pending = row.value.state === "pending";
      store.pauseForReview();
      let outcome;
      try {
        outcome = await intents.resolve(id, pending ? "revoke" : "acknowledge", {
          ...expected,
          current: () => current(expected),
        });
      } finally {
        // LS and document lifetime cannot be part of the IDB commit. Do not infer success,
        // compensate, or replay if the transaction completed but the response was lost.
        if (!current(expected)) fail("unconfirmed");
      }
      const after = structuredClone(expected);
      if (pending) after.intents.find(item => item.value.id === id).value.state = "revoked";
      else after.intents = after.intents.filter(item => item.value.id !== id);
      if (!outcome?.changed || !sameSnapshot(after, (await collect()).expected)) fail("unconfirmed");
      return after;
    },
    async inspect() {
      return (await collect()).expected;
    },
    async resume(expected) {
      const { file, expected: latest } = await collect();
      if (!sameSnapshot(expected, latest) || latest.intents.length >= MAX_INTENTS) fail("conflict");
      const hash = await fingerprint(disk(file));
      if (!current(latest)) fail("conflict");
      store.pauseForReview();
      window.open(location.pathname + location.search + hash, "_blank", "noopener");
    },
  };
}
