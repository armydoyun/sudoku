// Source/test entry only. A recovery request never uses the session's saving or refresh paths.
import { readRecovery } from "./save-authority.js";
import { requestJsonDownload } from "./json-download.js";
import { SaveError } from "./save-head.js";
import { inspectLegacySource, validMigrationSource } from "./save-migration.js";
import { observeSaveMarker, observeTransition } from "./save-startup.js";
import { summarizeRecovery } from "./save-recovery-summary.js";
import {
  epochProblem,
  headProblem,
  issueForIntent,
  legacyChanges,
  legacyContents,
  observation,
  RECOVERY_FORMAT,
  RECOVERY_VERSION,
  recoveryMemoryValue,
  recoveryValue,
} from "./save-recovery-format.js";

const now = () => new Date().toISOString();
const unavailable = (status, at, problem) => observation(status, at, "not-applicable", null, problem);

/** @typedef {ReturnType<typeof import("./idb-store.js").createIdbStore>} IdBStore */
/** @typedef {ReturnType<typeof import("./session.js").createSession>} Session */
/** @typedef {{ store?: IdBStore, session?: Session, captureScreen?: () => {
 *   game: ReturnType<ReturnType<typeof import("../ui/game.js").mountGame>["recoveryView"]>,
 *   courseStep: number | null, courseFree: boolean,
 * } | null, area: Parameters<typeof inspectLegacySource>[0] } &
 * NonNullable<Parameters<typeof readRecovery>[0]>} RecoveryOptions */

function observedRecord(value, at, shapeProblem, confirmed = false) {
  const encoded = recoveryValue(value);
  if (encoded.problem || shapeProblem)
    return observation("invalid", at, "not-applicable", encoded.data, encoded.problem ?? shapeProblem);
  return observation("read", at, confirmed ? "confirmed" : "structural-only", encoded.data);
}

/** @param {import("./save-recovery-format.js").Observation} record */
function compareEpoch(record, peers) {
  if (record.status !== "read") return record;
  const problem = epochProblem(record.data.epoch, peers);
  return problem ? { ...record, verification: "mismatch", problem } : record;
}

export function observeMemory(session, captureScreen, at) {
  if (!session) return unavailable("not-available", at, "no-live-session");
  try {
    const memory = session.memoryRecovery();
    let screen = null;
    let screenState = "not-available";
    try {
      if (captureScreen) {
        screen = captureScreen();
        screenState = screen ? "read" : "absent";
      }
    } catch {
      screenState = "unreadable";
    }
    const partial =
      screenState === "unreadable" ||
      memory.unavailableJobs.length > 0 ||
      memory.operations.some(op => op.key === null);
    // Preserve pending keys and small values before the histories of the games.
    const { current, practice, finishes, protectedRaw, ...summary } = memory;
    const encoded = recoveryMemoryValue({ ...summary, screenState, protectedRaw, current, practice, finishes, screen });
    if (encoded.problem === "non-json")
      return observation("invalid", at, "not-applicable", encoded.data, encoded.problem);
    if (encoded.problem) return observation("partial", at, "unconfirmed", encoded.data, encoded.problem);
    return observation(
      partial ? "partial" : "read",
      at,
      "unconfirmed",
      encoded.data,
      partial ? "memory-input-unavailable" : ""
    );
  } catch {
    return unavailable("unreadable", at, "memory-capture");
  }
}

function readLocal(area) {
  return {
    at: now(),
    legacy: inspectLegacySource(area),
    marker: observeSaveMarker(area),
    transition: observeTransition(area),
  };
}

function observedLegacy(before, after) {
  const firstRead = before.legacy.readable ? before : after;
  const other = firstRead === before ? after : before;
  const {
    at,
    legacy: { raw, failures, readable, listed },
  } = firstRead;
  if (!readable) return unavailable("unreadable", at, "source-denied");
  const complete = !failures.length && !other.legacy.failures.length && other.legacy.readable;
  const { keys, changed } = legacyChanges(firstRead.legacy, other.legacy);
  const state = changed ? "changed" : complete ? "same" : "unconfirmed";
  const contents = legacyContents(raw);
  const data = {
    raw,
    ...contents,
    listed,
    failures,
    recheck: {
      observedAt: other.at,
      state,
      keys,
      failures: other.legacy.failures,
      ...(state !== "same" && other.legacy.readable ? { raw: other.legacy.raw, listed: other.legacy.listed } : {}),
    },
  };
  if (state !== "same")
    return observation("partial", at, "unconfirmed", data, changed ? "source-changed" : "source-partial");
  return contents.invalidKeys.length
    ? observation("invalid", at, "not-applicable", data, "source-value")
    : observation("read", at, "structural-only", data);
}

/** The marker and G (R2) are observed the same way under their own keys and problem codes. */
function observedMarker(before, after, peers, name = "marker") {
  const firstRead = before[name].reading.state === "denied" ? after : before;
  const other = firstRead === before ? after : before;
  const { at } = firstRead;
  const { text, reading } = firstRead[name];
  if (reading.state === "denied") return unavailable("unreadable", at, `${name}-denied`);
  const denied = other[name].reading.state === "denied";
  const recheck = { observedAt: other.at, text: other[name].text, state: denied ? "denied" : "compared" };
  const data = { text, reading, recheck };
  if (denied || other[name].text !== text)
    return observation("partial", at, "unconfirmed", data, denied ? `${name}-partial` : `${name}-changed`);
  if (reading.state === "absent") return observation("absent", at, "not-applicable", data, `${name}-absent`);
  if (reading.state === "invalid") return observation("invalid", at, "not-applicable", data, `${name}-format`);
  const mismatch = epochProblem(reading.epoch, peers);
  return observation("read", at, mismatch ? "mismatch" : "structural-only", data, mismatch);
}

/**
 * Memory and the last confirmed projection are copied before the first asynchronous request.
 * An independent IDB snapshot sits between two localStorage samples. There is no shared transaction.
 * @param {RecoveryOptions} input
 */
export async function snapshotRecovery({ area, store, session, captureScreen, ...options }) {
  const capturedAt = now();
  const memory = observeMemory(session, captureScreen, capturedAt);
  const lastConfirmedHead = store
    ? observedRecord(store.display, store.confirmedAt, headProblem(store.display), true)
    : unavailable("not-available", capturedAt, "no-confirmed-head");

  const before = readLocal(area);
  let records;
  let failure;
  try {
    records = await readRecovery(options);
  } catch (error) {
    failure = error instanceof SaveError ? error.code : "open";
  }
  const idbAt = now();
  const after = readLocal(area);

  const absent = failure === "absent";
  const notRead = key =>
    unavailable(
      absent ? "absent" : "unreadable",
      idbAt,
      absent ? "database-absent" : (failure ?? records.problems[key])
    );

  const observedHead =
    !records || records.problems.head
      ? notRead("head")
      : !records.headPresent
        ? unavailable("absent", idbAt, "missing-head")
        : observedRecord(records.head, idbAt, headProblem(records.head));
  const migrationSource =
    !records || records.problems.source
      ? notRead("source")
      : !records.sourcePresent
        ? unavailable("absent", idbAt, "source-missing")
        : observedRecord(records.source, idbAt, validMigrationSource(records.source) ? "" : "source-format");
  const checked = observedHead.status === "read" ? observedHead.data : null;
  const original = migrationSource.status === "read" ? migrationSource.data : null;
  const marker = observedMarker(before, after, [checked?.epoch, original?.epoch]);
  const markerEpoch = marker.status === "read" ? marker.data.reading.epoch : null;
  const transition = observedMarker(before, after, [checked?.epoch, original?.epoch, markerEpoch], "transition");
  let intents;
  if (!records || (records.problems.intents && !records.intents.length && !records.completionProblem))
    intents = notRead("intents");
  else {
    const data = records.intents.map(({ key, value }) => {
      const encoded = recoveryValue(value);
      const result = encoded.problem
        ? { verification: "not-applicable", problem: encoded.problem }
        : issueForIntent(key, value, checked);
      return { key, value: encoded.data, ...result };
    });
    const problem = records.completionProblem ?? records.problems.intents;
    intents = problem
      ? observation("partial", idbAt, "unconfirmed", data, problem)
      : data.some(entry => entry.problem)
        ? observation(
            "invalid",
            idbAt,
            data.some(entry => entry.verification === "mismatch") ? "mismatch" : "not-applicable",
            data,
            "evidence-damaged"
          )
        : observation("read", idbAt, checked ? "structural-only" : "unconfirmed", data);
  }
  return {
    format: RECOVERY_FORMAT,
    version: RECOVERY_VERSION,
    capturedAt,
    lastConfirmedHead,
    observedHead: compareEpoch(observedHead, [original?.epoch, markerEpoch]),
    migrationSource: compareEpoch(migrationSource, [checked?.epoch, markerEpoch]),
    legacy: observedLegacy(before, after),
    marker,
    intents,
    memory,
    transition,
  };
}

/**
 * Request a download and report what the same snapshot collected. Browser acceptance of the click is the limit of
 * `requested`; the report never claims the file reached the disk. `stage` tells where a failure happened.
 * @param {RecoveryOptions} input
 * @returns {Promise<{ requested: boolean, problem?: string, stage?: "start" | "collect" | "request",
 *   summary?: import("./save-recovery-summary.js").RecoverySummary }>}
 */
export async function downloadRecoveryReport(input) {
  const { signal } = input;
  if (signal?.aborted) return { requested: false, problem: "cancelled", stage: "start" };
  let recovery;
  try {
    recovery = await snapshotRecovery(input);
  } catch {
    return { requested: false, problem: "download", stage: "collect" };
  }
  const summary = summarizeRecovery(recovery);
  try {
    const name = `sudoku-recovery-${recovery.capturedAt.replaceAll(":", "-")}.json`;
    const requested = requestJsonDownload(JSON.stringify(recovery), name, signal);
    return requested ? { requested, summary } : { requested, problem: "cancelled", stage: "request", summary };
  } catch {
    return { requested: false, problem: "download", stage: "request", summary };
  }
}

/** Request a download. Browser acceptance of the click is the limit of this result. @param {RecoveryOptions} input */
export async function downloadRecovery(input) {
  const { requested, problem } = await downloadRecoveryReport(input);
  return problem ? { requested, problem } : { requested };
}
