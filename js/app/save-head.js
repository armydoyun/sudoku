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
