import { createMigratedAuthority, openAuthority, SAVE_DB } from "../../../js/app/save-authority.js";
import { SAVE_MARKER, SAVE_TRANSITION } from "../../../js/app/save-startup.js";
import { nativeOpen } from "./save-authority.mjs";

export const epoch = "d1-epoch";
export const marker = JSON.stringify({ format: 1, epoch });
/** A completed transition. R2 writes G before the database; `guard: false` models an old D4 profile without G. */
export async function seed(initial = {}, original = initial, { guard = true } = {}) {
  if (guard) localStorage.setItem(SAVE_TRANSITION, marker);
  const authority = await createMigratedAuthority({ initial, original, epoch, tab: "seed" });
  authority.close();
  for (const [key, text] of Object.entries(original)) localStorage.setItem(key, text);
  localStorage.setItem(SAVE_MARKER, marker);
}
export const writer = (tab = "writer", options = {}) =>
  openAuthority({ name: SAVE_DB, epoch, tab, cleanupDelay: 60_000, ...options });

export async function nativeTx(mode, work) {
  const db = await nativeOpen(SAVE_DB);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("save", mode);
      const value = work(tx.objectStore("save"));
      tx.oncomplete = () => resolve(value());
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function state() {
  const records = await nativeTx("readonly", store => {
    const keys = store.getAllKeys();
    const values = store.getAll();
    return () => [keys.result, values.result];
  });
  return { records, legacy: Object.entries(localStorage).sort(([a], [b]) => a.localeCompare(b)) };
}

// Count the actual requests in the collecting document. The peer writer and cleanup use their own connections.
export function audit() {
  const calls = { modes: [], writes: [], opens: [] };
  const patches = [
    [IDBFactory.prototype, "open", args => calls.opens.push(args)],
    [IDBDatabase.prototype, "transaction", args => calls.modes.push(args[1])],
    ...["put", "add", "delete", "clear"].map(name => [
      IDBObjectStore.prototype,
      name,
      () => calls.writes.push("idb:" + name),
    ]),
    ...["setItem", "removeItem", "clear"].map(name => [Storage.prototype, name, () => calls.writes.push("ls:" + name)]),
  ];
  const restore = patches.map(([target, name, note]) => {
    const old = target[name];
    target[name] = function (...args) {
      note(args);
      return old.apply(this, args);
    };
    return () => {
      target[name] = old;
    };
  });
  return () => {
    for (const undo of restore) undo();
    return calls;
  };
}
