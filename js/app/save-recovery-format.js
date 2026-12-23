// File-only rules. Verification checks the exported evidence and its internal relationships.
import { KEYS, parseStored } from "./storage.js";
import { isJournal, isRevision } from "./store.js";
import { checkedHead, gameKey, identifier, INTENT, intentProblem, judgeIntent, SaveError } from "./save-head.js";
import { validMigrationSource, validSource } from "./save-migration.js";
import { judgeSaveMarker, judgeTransition } from "./save-startup.js";

export const RECOVERY_FORMAT = "sudoku-recovery";
const SOURCES = ["lastConfirmedHead", "observedHead", "migrationSource", "legacy", "marker", "intents", "memory"];
// R2: version 2 adds the transition evidence G. Version 1 files stay readable but carry no G observation.
export const RECOVERY_VERSION = 2;
const SOURCES_BY_VERSION = { 1: SOURCES, 2: [...SOURCES, "transition"] };
/** Marker and G share one observation shape; only the problem codes and the judge differ. */
const LOCAL_KEYS = {
  marker: { prefix: "marker", judge: judgeSaveMarker },
  transition: { prefix: "transition", judge: judgeTransition },
};
const STATUSES = ["read", "absent", "unreadable", "invalid", "partial", "not-available"];
const VERIFICATIONS = ["confirmed", "structural-only", "unconfirmed", "mismatch", "not-applicable"];
const EMPTY = ["absent", "unreadable", "not-available"];
const plain = value => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
const isoTime = value =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const matching = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** @typedef {{ status: string, observedAt: string, verification: string, data: any, problem?: string }} Observation */
/** @returns {Observation} */
export const observation = (status, observedAt, verification, data, problem = "") => ({
  status,
  observedAt,
  verification,
  data,
  ...(problem ? { problem } : {}),
});

/**
 * Snapshot JSON values without invoking toJSON, converting a structured-clone type, or erasing values.
 * A non-JSON record carries only text that can be recovered and the paths where its representation failed.
 * @param {unknown} value
 */
export function recoveryValue(value) {
  /** @type {{path: (string | number)[], text: string}[]} */
  const rawStrings = [];
  /** @type {{path: (string | number)[], problem: string}[]} */
  const omissions = [];
  const seen = new WeakSet();
  let remaining = 50_000;
  const omit = (path, problem) => {
    omissions.push({ path, problem });
    return null;
  };
  /** @param {any} item @param {(string | number)[]} path @returns {any} */
  const copy = (item, path) => {
    if (--remaining < 0 || path.length > 64) return omit(path, "structure-limit");
    if (typeof item === "string") {
      rawStrings.push({ path, text: item });
      return item;
    }
    if (item === null || typeof item === "boolean") return item;
    if (typeof item === "number" && Number.isFinite(item) && !Object.is(item, -0)) return item;
    if (typeof item !== "object") return omit(path, typeof item);
    if (seen.has(item)) return omit(path, "reference");
    seen.add(item);
    const array = Array.isArray(item);
    if (!array && !plain(item)) return omit(path, "structured-type");
    if (array && Object.keys(item).length !== item.length) omit(path, "array-shape");
    const entries = [];
    for (const key of Object.keys(item)) {
      if (remaining <= 0) {
        omit(path, "structure-limit");
        break;
      }
      const index = Number(key);
      if (array && (!Number.isInteger(index) || String(index) !== key || index >= item.length || index < 0)) {
        omit([...path, key], "array-property");
        copy(item[key], [...path, key]);
        continue;
      }
      entries.push([key, copy(item[key], [...path, array ? index : key])]);
    }
    return array ? entries.map(([, item]) => item) : Object.fromEntries(entries);
  };
  const data = copy(value, []);
  return omissions.length ? { data: { rawStrings, omissions }, problem: "non-json" } : { data };
}

/** @typedef {(string | number)[]} RecoveryPath */
/** @typedef {{path: RecoveryPath, problem: string, remainingItems?: number, remainingKeys?: number}} MemoryOmission */
const memoryLimits = ["size-limit", "depth-limit"];
const memoryProblem = omissions =>
  omissions.some(entry => !memoryLimits.includes(entry.problem)) ? "non-json" : "memory-structure-limit";
const OMITTED = Symbol();

/**
 * Retain a bounded JSON projection of the already detached memory. Charge JSON code units (including keys and
 * punctuation), so many small history entries do not exhaust an unrelated node count. Shared values are copied
 * separately. Omitted object fields are absent and incomplete arrays keep their original prefix.
 * @param {Record<string, unknown>} value
 */
export function recoveryMemoryValue(value) {
  let remaining = 512 * 1024;
  const ancestors = new WeakSet();
  /** @type {MemoryOmission[]} */
  const omissions = [];
  const spend = size => {
    if (size > remaining) return false;
    remaining -= size;
    return true;
  };
  /** @param {RecoveryPath} path @param {string} problem */
  const omit = (path, problem) => {
    omissions.push({ path, problem });
    return OMITTED;
  };

  /** @param {any} item @param {RecoveryPath} path @returns {any} */
  const copy = (item, path) => {
    if (path.length > 64) return omit(path, "depth-limit");
    if (item === null || ["string", "boolean", "number"].includes(typeof item)) {
      if (typeof item === "number" && (!Number.isFinite(item) || Object.is(item, -0))) return omit(path, "number");
      // Don't stringify a single string that already exceeds the remaining budget before escaping.
      const fits = !(typeof item === "string" && item.length > remaining) && spend(JSON.stringify(item).length);
      return fits ? item : omit(path, "size-limit");
    }
    if (typeof item !== "object") return omit(path, typeof item);
    if (ancestors.has(item)) return omit(path, "reference");
    const array = Array.isArray(item);
    if (!array && !plain(item)) return omit(path, "structured-type");
    if (!spend(2)) return omit(path, "size-limit");
    ancestors.add(item);
    const result = array ? copyArray(item, path) : copyObject(item, path);
    ancestors.delete(item);
    return result;
  };

  /** @param {any[]} list @param {RecoveryPath} path */
  const copyArray = (list, path) => {
    const prefix = [];
    for (let index = 0; index < list.length; index++) {
      const at = [...path, index];
      const entry = !Object.hasOwn(list, index)
        ? omit(at, "array-shape")
        : !spend(1)
          ? omit(at, "size-limit")
          : copy(list[index], at);
      if (entry === OMITTED) {
        omissions.at(-1).remainingItems = list.length - index;
        return prefix;
      }
      prefix.push(entry);
    }
    if (Object.keys(list).length !== list.length) omit(path, "array-property");
    return prefix;
  };

  /** @param {Record<string, unknown>} record @param {RecoveryPath} path */
  const copyObject = (record, path) => {
    const keys = Object.keys(record);
    const entries = [];
    for (const [index, key] of keys.entries()) {
      if (key.length > remaining || !spend(JSON.stringify(key).length + 2)) {
        omissions.push({ path, problem: "size-limit", remainingKeys: keys.length - index });
        break;
      }
      const entry = copy(record[key], [...path, key]);
      if (entry !== OMITTED) entries.push([key, entry]);
    }
    return Object.fromEntries(entries);
  };

  const retained = copy(value, []);
  return omissions.length ? { data: { retained, omissions }, problem: memoryProblem(omissions) } : { data: retained };
}

export function headProblem(value) {
  try {
    checkedHead(value, undefined, true);
    return "";
  } catch (error) {
    return error instanceof SaveError ? error.code : "format";
  }
}

// A valid observation may still conflict with another observed epoch.
export const epochProblem = (epoch, peers) => (peers.some(peer => peer && peer !== epoch) ? "epoch-mismatch" : "");

export function issueForIntent(key, value, head) {
  const { intent, problem } = judgeIntent(value);
  if (!intent || key !== INTENT + intent.id)
    return { verification: "not-applicable", problem: problem ?? "evidence-key" };
  if (!head) return { verification: "unconfirmed" };
  const crossProblem = intentProblem(intent, { id: intent.id, epoch: head.epoch, head });
  const hasReceipt = head.receipt?.id === intent.id;
  if (crossProblem || (hasReceipt && (intent.state !== "committed" || intent.rev.n !== head.rev.n)))
    return { verification: "mismatch", problem: crossProblem ?? "evidence-receipt" };
  return {
    verification: hasReceipt ? "confirmed" : intent.state === "pending" ? "unconfirmed" : "structural-only",
  };
}

export function legacyContents(raw) {
  const rev = parseStored(raw[KEYS.rev] ?? null);
  const revision = isRevision(rev.value) ? { n: rev.value.n, tab: rev.value.tab } : null;
  const invalidKeys = Object.entries(raw)
    .filter(([key, text]) => {
      if (key === KEYS.rev) return revision === null;
      const parsed = parseStored(text);
      return parsed.state === "corrupt" || (key === KEYS.journal && !isJournal(parsed.value));
    })
    .map(([key]) => key);
  return { revision, invalidKeys };
}

export function legacyChanges(first, second) {
  const failures = [...first.failures, ...second.failures];
  const failed = new Set(failures.map(issue => issue.key));
  const keys = [...new Set([...Object.keys(first.raw), ...Object.keys(second.raw)])].filter(
    key =>
      !failed.has(key) &&
      first.raw[key] !== second.raw[key] &&
      ((Object.hasOwn(first.raw, key) && Object.hasOwn(second.raw, key)) || (first.listed && second.listed))
  );
  return { keys, changed: keys.length > 0 || failures.some(issue => issue.problem === "source-changed") };
}

const validPath = path =>
  Array.isArray(path) && path.every(part => typeof part === "string" || (Number.isSafeInteger(part) && part >= 0));
const fallback = data =>
  plain(data) &&
  Array.isArray(data.rawStrings) &&
  Array.isArray(data.omissions) &&
  data.omissions.length > 0 &&
  [...data.rawStrings, ...data.omissions].every(entry => plain(entry) && validPath(entry.path)) &&
  data.rawStrings.every(entry => typeof entry.text === "string") &&
  data.omissions.every(entry => typeof entry.problem === "string");
const inspected = value => ["read", "invalid", "partial"].includes(value.status);
const expectedState = (value, status, verification, problem) =>
  value.status === status && value.verification === verification && (value.problem ?? "") === (problem ?? "");
const recordMatches = (source, problem, epochMismatch, confirmed = false) =>
  !inspected(source) ||
  (source.problem === "non-json"
    ? expectedState(source, "invalid", "not-applicable", "non-json") && fallback(source.data)
    : problem
      ? expectedState(source, "invalid", "not-applicable", problem)
      : expectedState(
          source,
          "read",
          epochMismatch ? "mismatch" : confirmed ? "confirmed" : "structural-only",
          epochMismatch
        ));

const useEpoch = source => (source.status === "read" ? source.data.epoch : null);
const uniqueStrings = list =>
  Array.isArray(list) && list.every(item => typeof item === "string") && new Set(list).size === list.length;
const sourceKey = key => gameKey(key) || key === KEYS.rev || key === KEYS.journal;
const storedFailure = entry =>
  plain(entry) &&
  (entry.key === null || (typeof entry.key === "string" && sourceKey(entry.key))) &&
  ["source-denied", "source-changed"].includes(entry.problem);

function validLegacy(source) {
  if (!inspected(source)) return ["unreadable"].includes(source.status);
  const { data } = source;
  if (
    !plain(data) ||
    !validSource(data.raw) ||
    typeof data.listed !== "boolean" ||
    !Array.isArray(data.failures) ||
    !data.failures.every(storedFailure)
  )
    return false;
  const { revision, invalidKeys } = legacyContents(data.raw);
  const { recheck } = data;
  if (
    !matching(data.revision, revision) ||
    !matching(data.invalidKeys, invalidKeys) ||
    !plain(recheck) ||
    !isoTime(recheck.observedAt) ||
    !["same", "changed", "unconfirmed"].includes(recheck.state) ||
    !uniqueStrings(recheck.keys) ||
    !recheck.keys.every(sourceKey) ||
    !Array.isArray(recheck.failures) ||
    !recheck.failures.every(storedFailure)
  )
    return false;
  const observedAgain = Object.hasOwn(recheck, "raw");
  if (observedAgain && (!validSource(recheck.raw) || typeof recheck.listed !== "boolean")) return false;
  if (recheck.state !== "same") {
    const { keys, changed } = legacyChanges(data, observedAgain ? recheck : { ...recheck, raw: {}, listed: false });
    if (changed !== (recheck.state === "changed") || !matching(keys, recheck.keys)) return false;
    return expectedState(source, "partial", "unconfirmed", changed ? "source-changed" : "source-partial");
  }
  return (
    !observedAgain &&
    !recheck.keys.length &&
    !data.failures.length &&
    !recheck.failures.length &&
    data.listed &&
    (invalidKeys.length
      ? expectedState(source, "invalid", "not-applicable", "source-value")
      : expectedState(source, "read", "structural-only", ""))
  );
}

function validMarker(source, epochs, name = "marker") {
  const { prefix, judge } = LOCAL_KEYS[name];
  // Version 1 marker files are read as before; G (version 2 only) must name its denied read.
  if (source.status === "unreadable") return name === "marker" || source.problem === `${prefix}-denied`;
  const { data } = source;
  if (
    !plain(data) ||
    !(data.text === null || typeof data.text === "string") ||
    !matching(data.reading, judge(data.text))
  )
    return false;
  const second = data.recheck;
  if (!plain(second) || !isoTime(second.observedAt) || !(second.text === null || typeof second.text === "string"))
    return false;
  if (second.state === "denied")
    return second.text === null && expectedState(source, "partial", "unconfirmed", `${prefix}-partial`);
  if (second.state !== "compared") return false;
  if (second.text !== data.text) return expectedState(source, "partial", "unconfirmed", `${prefix}-changed`);
  if (data.reading.state === "absent") return expectedState(source, "absent", "not-applicable", `${prefix}-absent`);
  if (data.reading.state === "invalid") return expectedState(source, "invalid", "not-applicable", `${prefix}-format`);
  const problem = epochProblem(data.reading.epoch, epochs);
  return expectedState(source, "read", problem ? "mismatch" : "structural-only", problem);
}

function validIntents(source, head) {
  if (!inspected(source)) return ["unreadable", "absent"].includes(source.status);
  const { data } = source;
  if (!Array.isArray(data) || !uniqueStrings(data.map(entry => entry?.key))) return false;
  let damaged = false;
  for (const entry of data) {
    if (!entry.key.startsWith(INTENT) || !Object.hasOwn(entry, "value")) return false;
    if (entry.problem === "non-json") {
      if (entry.verification !== "not-applicable" || !fallback(entry.value)) return false;
    } else {
      const expected = issueForIntent(entry.key, entry.value, head);
      if (entry.verification !== expected.verification || entry.problem !== expected.problem) return false;
    }
    damaged ||= Boolean(entry.problem);
  }
  if (source.status === "partial") return source.verification === "unconfirmed" && Boolean(source.problem);
  if (damaged)
    return expectedState(
      source,
      "invalid",
      data.some(entry => entry.verification === "mismatch") ? "mismatch" : "not-applicable",
      "evidence-damaged"
    );
  return expectedState(source, "read", head ? "structural-only" : "unconfirmed", "");
}

function validMemoryOmission(retained, entry) {
  if (!plain(entry) || !validPath(entry.path) || typeof entry.problem !== "string" || !entry.problem) return false;
  const { path, problem, remainingItems, remainingKeys } = entry;
  const at = parts =>
    parts.reduce(
      (value, part) => (value && typeof value === "object" && Object.hasOwn(value, part) ? value[part] : undefined),
      retained
    );
  const positive = n => Number.isSafeInteger(n) && n > 0;
  if (remainingKeys !== undefined)
    return remainingItems === undefined && positive(remainingKeys) && problem === "size-limit" && plain(at(path));
  if (problem === "array-property") return remainingItems === undefined && Array.isArray(at(path));
  const parent = at(path.slice(0, -1));
  const last = path.at(-1);
  if (remainingItems !== undefined) return positive(remainingItems) && Array.isArray(parent) && last === parent.length;
  return typeof last === "string" && plain(parent) && !Object.hasOwn(parent, last);
}

function validMemory(source) {
  if (!inspected(source)) return ["not-available", "unreadable"].includes(source.status);
  const { data } = source;
  if (plain(data) && Object.hasOwn(data, "retained")) {
    if (
      !plain(data.retained) ||
      !Array.isArray(data.omissions) ||
      !data.omissions.length ||
      !data.omissions.every(entry => validMemoryOmission(data.retained, entry))
    )
      return false;
    const problem = memoryProblem(data.omissions);
    return problem === "non-json"
      ? expectedState(source, "invalid", "not-applicable", problem)
      : expectedState(source, "partial", "unconfirmed", problem);
  }
  if (source.problem === "non-json")
    return expectedState(source, "invalid", "not-applicable", "non-json") && fallback(data);
  if (
    !plain(data) ||
    !uniqueStrings(data.pending) ||
    !uniqueStrings(data.pendingJobs) ||
    !uniqueStrings(data.unavailableJobs) ||
    !plain(data.practice) ||
    !Array.isArray(data.finishes) ||
    !Array.isArray(data.operations) ||
    !Array.isArray(data.protectedRaw) ||
    !plain(data.course) ||
    !Array.isArray(data.course.done) ||
    !data.course.done.every(Number.isInteger) ||
    !["read", "absent", "not-available", "unreadable"].includes(data.screenState)
  )
    return false;
  if (
    data.screenState === "read"
      ? !plain(data.screen) ||
        !plain(data.screen.game) ||
        data.screen.game.v !== 4 ||
        !(data.screen.courseStep === null || Number.isInteger(data.screen.courseStep)) ||
        typeof data.screen.courseFree !== "boolean"
      : data.screen !== null
  )
    return false;
  const slots = { [KEYS.settings]: "settings", [KEYS.current]: "current", [KEYS.quiz]: "quiz" };
  if (
    !Object.values(slots).every(slot => Object.hasOwn(data, slot)) ||
    Object.entries(slots).some(([key, slot]) => !data.pending.includes(key) && data[slot] !== null)
  )
    return false;
  const practice = Object.keys(data.practice);
  if (
    !practice.every(
      key => gameKey(key) && (key.startsWith(KEYS.practice + ".") || key.startsWith(KEYS.tutorial + "."))
    ) ||
    !matching(data.pending.filter(key => !Object.hasOwn(slots, key)).sort(), practice.sort()) ||
    !data.pending.every(key => data.pendingJobs.includes(key))
  )
    return false;
  if (
    !data.operations.every(
      op =>
        plain(op) &&
        identifier(op.id) &&
        (op.key === null || typeof op.key === "string") &&
        typeof op.state === "string"
    ) ||
    !uniqueStrings(data.operations.map(op => op.id)) ||
    !data.finishes.every(
      finish =>
        plain(finish) &&
        typeof finish.id === "string" &&
        ["unsaved", "unconfirmed"].includes(finish.state) &&
        plain(finish.game) &&
        (finish.stage === null || Number.isInteger(finish.stage)) &&
        Number.isFinite(finish.completedAt) &&
        (!Object.hasOwn(finish, "operationId") ||
          data.operations.some(op => op.id === finish.operationId && op.key === "finish:" + finish.id))
    ) ||
    !data.protectedRaw.every(
      item => plain(item) && gameKey(item.key) && typeof item.text === "string" && typeof item.reason === "string"
    )
  )
    return false;
  const unavailable = data.pendingJobs.filter(
    key => !data.pending.includes(key) && !data.finishes.some(finish => key === "finish:" + finish.id)
  );
  if (!matching(unavailable, data.unavailableJobs)) return false;
  const partial =
    unavailable.length || data.operations.some(op => op.key === null) || data.screenState === "unreadable";
  return expectedState(source, partial ? "partial" : "read", "unconfirmed", partial ? "memory-input-unavailable" : "");
}

/** Read a file independently of the live sources and check its internal format and evidence. @param {string} text */
export function readRecoveryFile(text) {
  try {
    const file = JSON.parse(text);
    if (
      !plain(file) ||
      file.format !== RECOVERY_FORMAT ||
      !Object.hasOwn(SOURCES_BY_VERSION, file.version) ||
      !isoTime(file.capturedAt)
    )
      return null;
    const sources = SOURCES_BY_VERSION[file.version];
    if (Object.keys(file).length !== sources.length + 3) return null;
    for (const name of sources) {
      const entry = file[name];
      if (
        !plain(entry) ||
        !STATUSES.includes(entry.status) ||
        !VERIFICATIONS.includes(entry.verification) ||
        !isoTime(entry.observedAt) ||
        !Object.hasOwn(entry, "data") ||
        (entry.status !== "read" && (typeof entry.problem !== "string" || !entry.problem))
      )
        return null;
      if (
        EMPTY.includes(entry.status) &&
        (entry.verification !== "not-applicable" ||
          (entry.data !== null && !(name in LOCAL_KEYS && entry.status === "absent")))
      )
        return null;
    }
    const { lastConfirmedHead, observedHead, migrationSource, legacy, marker, intents, memory } = file;
    const markerEpoch = marker.status === "read" ? marker.data?.reading?.epoch : null;
    const observedEpoch = useEpoch(observedHead);
    const sourceEpoch = useEpoch(migrationSource);
    const lastProblem = inspected(lastConfirmedHead) ? headProblem(lastConfirmedHead.data) : "";
    const observedProblem = inspected(observedHead) ? headProblem(observedHead.data) : "";
    if (
      !recordMatches(lastConfirmedHead, lastProblem, "", true) ||
      !["read", "invalid", "unreadable", "not-available"].includes(lastConfirmedHead.status) ||
      !recordMatches(
        observedHead,
        observedProblem,
        epochProblem(observedEpoch, observedEpoch ? [markerEpoch, sourceEpoch] : [])
      ) ||
      observedHead.status === "not-available" ||
      !recordMatches(
        migrationSource,
        validMigrationSource(migrationSource.data) ? "" : "source-format",
        epochProblem(sourceEpoch, sourceEpoch ? [markerEpoch, observedEpoch] : [])
      ) ||
      migrationSource.status === "not-available" ||
      !validLegacy(legacy) ||
      !validMarker(marker, [observedEpoch, sourceEpoch]) ||
      (file.version >= 2 && !validMarker(file.transition, [observedEpoch, sourceEpoch, markerEpoch], "transition")) ||
      !validIntents(intents, observedHead.status === "read" ? observedHead.data : null) ||
      !validMemory(memory)
    )
      return null;
    return file;
  } catch {
    return null;
  }
}
