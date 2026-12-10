// Test-only composition of the same storage consumers that main.js uses.
import { createCompletion } from "../../../js/app/completion.js";
import { createCollections } from "../../../js/app/collections.js";
import { createPersistence } from "../../../js/app/persistence.js";
import { createPracticeSlots } from "../../../js/app/practice-slots.js";
import { createSession } from "../../../js/app/session.js";
import { createStore } from "../../../js/app/store.js";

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
