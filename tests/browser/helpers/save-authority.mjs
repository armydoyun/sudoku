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
// Observe the actual request from the engine. Event listeners run before auto-commit.
export function interceptPut(hook) {
  const original = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = original.apply(this, args);
    request.addEventListener("success", () => hook(this, this.transaction));
    return request;
  };
  return () => {
    IDBObjectStore.prototype.put = original;
  };
}
