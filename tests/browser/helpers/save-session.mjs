// Test-only composition of the same storage consumers that main.js uses.
import { createIdbStore } from "../../../js/app/idb-store.js";
import { createCompletion } from "../../../js/app/completion.js";
import { createCollections } from "../../../js/app/collections.js";
import { createPersistence } from "../../../js/app/persistence.js";
import { createPracticeSlots } from "../../../js/app/practice-slots.js";
import { createSession } from "../../../js/app/session.js";
import { createStore } from "../../../js/app/store.js";
import { nextCommit } from "./save-authority.mjs";

export function productSession(store, onQuarantined = () => {}) {
  const persistence = createPersistence({ store, onQuarantined });
  const slots = createPracticeSlots({ store });
  const completion = createCompletion({ slots, parseLibrary: persistence.parseLibrary });
  const session = createSession({ store, persistence, slots, completion });
  const collections = createCollections({ store, readIn: persistence.readIn });
  return { store, persistence, session, slots, collections };
}

export const legacySession = tab => productSession(createStore({ area: localStorage, locks: navigator.locks, tab }));

export const afterDirty = store =>
  store.status !== "dirty"
    ? Promise.resolve(store.status)
    : new Promise(resolve => store.onStatus(status => status !== "dirty" && resolve(status)));

export const idbSession = (authority, tab, onQuarantined) =>
  productSession(createIdbStore(authority, tab), onQuarantined);

// Observe the native complete event of the head commit without delivering it to the facade yet.
export function delayNextComplete() {
  return new Promise(resolve => {
    nextCommit(tx => {
      const callback = tx.engineHandlers.complete;
      Object.defineProperty(tx, "oncomplete", {
        configurable: true,
        get: () => event => resolve(() => callback.call(tx, event)),
      });
    });
  });
}
