// Every test opens a fresh browser context on this source-only page.
import { openAuthority } from "../../../js/app/save-authority.js";
import { KEYS } from "../../../js/app/storage.js";
import { fixture, plan, facts } from "../../helpers/save-race.mjs";
export { KEYS as K, openAuthority, plan, facts };
export const initial = () => {
  const raw = fixture();
  delete raw[KEYS.rev];
  return raw;
};
export const options = { name: "save-01b1-lab", epoch: "epoch", tab: "A" };
// Plans receive this instead of a legacy store: any read or write escaping the transaction fails the test.
const escaped = name => () => {
  throw Error("escaped authority: " + name);
};
export const inert = Object.fromEntries(
  ["read", "note", "protect", "quarantine", "transaction", "commit"].map(name => [name, escaped(name)])
);
export const duplicate = result => result.value?.score?.duplicate ?? null;
export { planHead } from "../../../js/app/save-head.js";
export const open = (extra = {}) => openAuthority({ ...options, ...extra });
export const attempt = async job => {
  try {
    return { value: await job() };
  } catch (error) {
    return { error: error.code ?? error.message };
  }
};
export const nativeOpen = (name = options.name, version = 1) =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
export async function damage(change) {
  const db = await nativeOpen();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("save", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("save");
      const get = store.get("head");
      get.onsuccess = () => {
        const head = change(get.result);
        if (head === undefined) store.delete("head");
        else store.put(head, "head");
      };
    });
  } finally {
    db.close();
  }
}
// Remove every durable operation record, as if the evidence had been lost. Only a record can prove more than the
// single head receipt, so tests of the receipt-only (ambiguous) boundary call this.
export async function dropEvidence(name = options.name) {
  const db = await nativeOpen(name);
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("save", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("save");
      store.getAllKeys(IDBKeyRange.bound("intent:", "intent:\uffff")).onsuccess = event => {
        for (const key of event.target.result) store.delete(key);
      };
    });
  } finally {
    db.close();
  }
}
// Observe the actual request from the engine. Event listeners run before auto-commit.
// By default only puts of the head are observed, as before the durable operation records existed. Pass
// `which: "intent"` to observe the records' puts, or "any" for every put.
export function interceptPut(hook, which = "head") {
  const original = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = original.apply(this, args);
    const key = String(args[1]);
    if (which === "any" || (which === "head" ? key === "head" : key.startsWith("intent:")))
      request.addEventListener("success", () => hook(this, this.transaction));
    return request;
  };
  return () => {
    IDBObjectStore.prototype.put = original;
  };
}
// One-shot hook for the transaction that commits the head. Since SAVE-01B2B2 every operation first runs a small
// readwrite transaction for its durable record, so "the next readwrite transaction" is no longer the commit. The
// hook runs when the engine requests the head put, after the transaction exists and its handlers are set. The
// engine's handlers are routed through `tx.oncomplete` / `tx.onabort` so a hook can mute or defer them.
export function nextCommit(hook, which = "head") {
  const transaction = IDBDatabase.prototype.transaction;
  const put = IDBObjectStore.prototype.put;
  const restore = () => {
    IDBDatabase.prototype.transaction = transaction;
    IDBObjectStore.prototype.put = put;
  };
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    if (args[1] === "readwrite") {
      const handlers = {};
      for (const type of ["complete", "abort"]) {
        Object.defineProperty(tx, "on" + type, {
          configurable: true,
          get: () => handlers[type] ?? null,
          set: callback => {
            handlers[type] = callback;
          },
        });
        tx.addEventListener(type, event => tx["on" + type]?.call(tx, event));
      }
      Object.defineProperty(tx, "engineHandlers", { value: handlers });
    }
    return tx;
  };
  IDBObjectStore.prototype.put = function (...args) {
    if (
      (which === "head" ? args[1] === "head" : String(args[1]).startsWith("intent:")) &&
      this.transaction.engineHandlers
    ) {
      restore();
      hook(this.transaction);
      return IDBObjectStore.prototype.put.apply(this, args);
    }
    return put.apply(this, args);
  };
  return restore;
}
