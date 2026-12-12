// IndexedDB head rules. Only the isolated authority and tests import this module.
import { isBackupKey } from "../core/backup.js";
import { KEYS, parseStored } from "./storage.js";
import { mergeUnreadable, UNREADABLE_KEEP } from "./store.js";

export class SaveError extends Error {
  /** @param {string} code @param {boolean} [unknown] the write may or may not have committed */
  constructor(code, unknown = false) {
    super(code);
    this.code = code;
    this.unknown = unknown;
  }
}
export const fail = code => {
  throw new SaveError(code);
};
const record = value =>
  value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
export const identifier = value => typeof value === "string" && value.length > 0 && value.length <= 128;
export const gameKey = key => isBackupKey(key) || key === KEYS.legacy;
const validRaw = raw =>
  record(raw) && Object.entries(raw).every(([key, text]) => gameKey(key) && typeof text === "string");
const outcomeCode = value => typeof value === "string" && value.length <= 128;

export const INTENT = "intent:";
const INTENT_STATES = ["pending", "committed", "noop", "revoked"];

/**
 * Judge one durable operation record (SAVE-01B2B2). `pending` is written before the head is touched; the commit
 * transaction turns it into `committed` (head changed, outcome and revision attached) or `noop` in the same
 * transaction as the head; `revoked` is an explicit tombstone from a recovery decision.
 * @typedef {{ format: 1, epoch: string, id: string, tab: string, state: string, outcome?: string,
 * rev?: { n: number, tab: string } }} Intent
 * @param {any} value
 * @returns {{ intent: Intent, problem?: undefined } | { intent?: undefined, problem: string }}
 */
export function judgeIntent(value) {
  if (value === undefined) return { problem: "evidence-missing" };
  if (
    !record(value) ||
    value.format !== 1 ||
    !identifier(value.epoch) ||
    !identifier(value.id) ||
    !identifier(value.tab) ||
    !INTENT_STATES.includes(value.state)
  )
    return { problem: "evidence-corrupt" };
  const keys = Object.keys(value).sort().join();
  const committed = value.state === "committed";
  const based = committed || value.state === "noop";
  if (
    keys !==
    (committed
      ? "epoch,format,id,outcome,rev,state,tab"
      : based
        ? "epoch,format,id,rev,state,tab"
        : "epoch,format,id,state,tab")
  )
    return { problem: "evidence-corrupt" };
  if (
    committed &&
    !(
      outcomeCode(value.outcome) &&
      record(value.rev) &&
      Number.isSafeInteger(value.rev.n) &&
      value.rev.n >= 1 &&
      value.rev.tab === value.tab
    )
  )
    return { problem: "evidence-corrupt" };
  // A no-op records the head revision it observed (it changed nothing, so that revision may belong to any tab).
  if (
    value.state === "noop" &&
    !(
      record(value.rev) &&
      Number.isSafeInteger(value.rev.n) &&
      value.rev.n >= 0 &&
      (value.rev.n === 0 ? value.rev.tab === "" : identifier(value.rev.tab))
    )
  )
    return { problem: "evidence-corrupt" };
  return { intent: value };
}

/**
 * One consistency check shared by every reader and writer of a record (confirm, settle, prepare, decide, resolve,
 * cleanup, classify). Returns the problem code or null. `id` is the operation ID (and the key the record was read
 * from), `tab` the author the caller expects (omit for a bystander), `head` the head read in the same snapshot.
 * A committed record's revision can never be newer than the head, and at the head's own revision it must agree with
 * the head's author and receipt. A complete rollback of well-formed data cannot be detected from inside the store.
 * @param {Intent} entry @param {{ id: string, epoch: string, tab?: string, head?: any }} expect
 */
export function intentProblem(entry, { id, epoch, tab, head }) {
  if (entry.id !== id || (tab !== undefined && entry.tab !== tab)) return "evidence-owner";
  if (entry.epoch !== epoch || (head && entry.epoch !== head.epoch)) return "evidence-epoch";
  if (head && entry.rev) {
    if (entry.rev.n > head.rev.n) return "evidence-corrupt";
    if (entry.rev.n === head.rev.n) {
      if (entry.rev.tab !== head.rev.tab) return "evidence-corrupt";
      if (entry.state === "committed" && (head.receipt?.id !== id || head.receipt.outcome !== entry.outcome))
        return "evidence-corrupt";
    }
  }
  return null;
}

/**
 * Classify a stored record for restart recovery. `own` means this connection still holds that operation.
 * A pending record never proves its writer is gone.
 * @param {unknown} key @param {unknown} value @param {string} epoch @param {boolean} own @param {any} [head]
 */
export function classifyIntent(key, value, epoch, own, head) {
  const judged = judgeIntent(value);
  const id = typeof key === "string" ? key.slice(INTENT.length) : "";
  if (!judged.intent || judged.intent.id !== id || key !== INTENT + id)
    return { id, class: "damaged", problem: judged.problem ?? "evidence-key" };
  const entry = judged.intent;
  const problem = intentProblem(entry, { id, epoch, head });
  if (problem) return { id, class: "damaged", problem };
  const base = { id, tab: entry.tab, state: entry.state, outcome: entry.outcome ?? null, rev: entry.rev ?? null };
  switch (entry.state) {
    case "committed":
      return { ...base, class: own ? "settleable" : "reassemble" };
    case "noop":
      return { ...base, class: own ? "settleable" : "unchanged" };
    case "revoked":
      return { ...base, class: "revoked" };
    default:
      return { ...base, class: "undetermined" };
  }
}

export function initialHead(epoch, raw) {
  if (!identifier(epoch) || !validRaw(raw)) fail("format");
  return { format: 1, epoch, rev: { n: 0, tab: "" }, keys: Object.keys(raw), raw: { ...raw }, receipt: null };
}

export function checkedHead(head, epoch, probe = false) {
  if (head === undefined) fail("missing-head");
  if (
    !record(head) ||
    head.format !== 1 ||
    !identifier(head.epoch) ||
    !record(head.rev) ||
    !Number.isSafeInteger(head.rev.n) ||
    head.rev.n < 0 ||
    !(head.rev.n === 0
      ? head.rev.tab === "" && head.receipt === null
      : identifier(head.rev.tab) &&
        record(head.receipt) &&
        identifier(head.receipt.id) &&
        outcomeCode(head.receipt.outcome)) ||
    !Array.isArray(head.keys) ||
    !validRaw(head.raw)
  )
    fail("format");
  if (
    head.keys.length !== Object.keys(head.raw).length ||
    new Set(head.keys).size !== head.keys.length ||
    ![...head.keys].every(key => typeof key === "string" && Object.hasOwn(head.raw, key))
  )
    fail("partial-head");
  if (!probe && head.epoch !== epoch) fail("epoch");
  return head;
}

// Only committed observations enter the display projection. A refresh never acknowledges a guard.
export function displayHead(current, incoming) {
  if (
    current &&
    (current.epoch !== incoming.epoch || (current.rev.n === incoming.rev.n && current.rev.tab !== incoming.rev.tab))
  )
    fail("conflict");
  if (current && current.rev.n >= incoming.rev.n) return current;
  Object.freeze(incoming.raw);
  Object.freeze(incoming.keys);
  Object.freeze(incoming.rev);
  Object.freeze(incoming.receipt);
  return Object.freeze(incoming);
}

export function planHead(head, tab, id, seen, plan, summarize) {
  const read = key => parseStored(head.raw[key] ?? null);
  let protectedText;
  // A plan stages quarantine locally. Cancel, conflict and abort discard it with the other writes.
  const quarantine = (key, text, reason) => {
    if (!gameKey(key) || typeof text !== "string" || typeof reason !== "string") fail("format");
    const previous = parseStored(protectedText ?? head.raw[KEYS.unreadable] ?? null);
    const entries = Array.isArray(previous.value) ? previous.value : [];
    if (entries.some(entry => entry?.key === key && entry.text === text)) return true;
    if (previous.text !== null && !Array.isArray(previous.value))
      entries.push({ key: KEYS.unreadable, reason: "json", text: previous.text });
    if (!entries.some(entry => entry?.key === key && entry.text === text)) entries.push({ key, reason, text });
    protectedText = JSON.stringify(entries.slice(-UNREADABLE_KEEP));
    return true;
  };
  const p = plan(read, quarantine, head);
  if (p === null) return { head };
  if (!record(p) || !record(p.writes)) fail("plan");
  for (const key of p.guard ?? []) {
    if (!gameKey(key) || seen.get(key) !== (head.raw[key] ?? null)) fail("conflict");
  }
  const raw = { ...head.raw };
  for (const [key, value] of Object.entries(p.writes)) {
    if (!gameKey(key)) fail("format");
    const prior = read(key);
    if (prior.state === "corrupt") quarantine(key, prior.text, "json");
    if (value === null) delete raw[key];
    else {
      const text = JSON.stringify(value);
      if (text === undefined) fail("format");
      raw[key] = text;
    }
  }
  if (p.mergeUnreadable !== undefined) {
    if (!Array.isArray(p.mergeUnreadable)) fail("plan");
    if (Object.hasOwn(p.writes, KEYS.unreadable)) fail("protection-conflict");
    const before = read(KEYS.unreadable);
    if (before.text !== null && !Array.isArray(before.value)) quarantine(KEYS.unreadable, before.text, "json");
    const current = Array.isArray(before.value) ? before.value : [];
    const staged = protectedText === undefined ? [] : JSON.parse(protectedText);
    const additions = staged.filter(entry => !current.some(e => e?.key === entry?.key && e?.text === entry?.text));
    // New protections from this transaction take priority over entries from the backup file.
    const merged = mergeUnreadable([...current, ...p.mergeUnreadable, ...additions]);
    if (merged.length) raw[KEYS.unreadable] = JSON.stringify(merged);
    else delete raw[KEYS.unreadable];
  } else if (protectedText !== undefined) {
    if (Object.hasOwn(p.writes, KEYS.unreadable)) fail("protection-conflict");
    raw[KEYS.unreadable] = protectedText;
  }
  const keys = Object.keys(raw);
  if (keys.length === head.keys.length && keys.every(key => raw[key] === head.raw[key]))
    return { head, value: p.value };
  const outcome = summarize(p.value);
  if (!outcomeCode(outcome) || head.rev.n === Number.MAX_SAFE_INTEGER) fail("format");
  return { head: { ...head, keys, raw, rev: { n: head.rev.n + 1, tab }, receipt: { id, outcome } }, value: p.value };
}
