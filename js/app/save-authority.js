// Independent SAVE-01B1 engine. The caller owns the epoch, guard bases and all session/UI state.
import { checkedHead, displayHead, fail, identifier, initialHead, planHead, SaveError } from "./save-head.js";

const STORE = "save";
const HEAD = "head";
const DEADLINE = 15000;
const errorCode = (error, fallback) =>
  error?.name === "QuotaExceededError" ? "quota" : error instanceof SaveError ? error.code : fallback;

/** @param {{name:string, epoch:string, tab:string, initial?:Record<string,string>, factory?: IDBFactory,
 * signal?: AbortSignal, durability?:IDBTransactionDurability}} options */
export async function openAuthority({ name, epoch, tab, initial, factory, signal, durability = "strict" }) {
  if (!identifier(epoch) || !identifier(tab) || !name) fail("format");
  const seed = initial === undefined ? undefined : initialHead(epoch, initial);
  if (signal?.aborted) fail("cancelled");
  const db = await new Promise((resolve, reject) => {
    let stopped = false;
    let upgrade;
    const stop = code => {
      stopped = true;
      if (upgrade) {
        try {
          upgrade.abort();
        } catch {
          /* already committing */
        }
      }
      cleanup();
      reject(new SaveError(code));
    };
    const cancel = () => stop("cancelled");
    const timer = setTimeout(() => stop("open-timeout"), DEADLINE);
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const request = (factory === undefined ? globalThis.indexedDB : factory).open(name, 1);
      request.onblocked = () => stop("blocked");
      request.onupgradeneeded = event => {
        upgrade = request.transaction;
        if (stopped || event.oldVersion !== 0 || !seed) {
          stop("missing-head");
          return;
        }
        // The store and its first immutable input are created atomically or neither exists.
        request.result.createObjectStore(STORE).add(seed, HEAD);
      };
      request.onerror = () => stop(errorCode(request.error, "open"));
      request.onsuccess = () => {
        cleanup();
        if (stopped) request.result.close();
        else resolve(request.result);
      };
    } catch {
      stop("open");
    }
  });
  let closed;
  let display;
  const active = new Set();
  const cancel = () => close("cancelled");
  function close(reason = "closed") {
    if (closed) return;
    closed = reason;
    signal?.removeEventListener("abort", cancel);
    for (const stop of active) stop(reason);
    db.close();
  }
  db.onversionchange = () => close("versionchange");
  db.onclose = () => close("disconnected");
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();

  // inspect runs synchronously in get.onsuccess. Only complete publishes and resolves.
  function access(mode, inspect) {
    return new Promise((resolve, reject) => {
      if (closed) {
        reject(new SaveError(closed));
        return;
      }
      let tx;
      try {
        tx = db.transaction(STORE, mode, { durability });
      } catch {
        reject(new SaveError("open"));
        return;
      }
      let next;
      let cause;
      const stop = reason => {
        try {
          tx.abort();
        } catch {
          /* commit may already be irreversible */
        }
        cleanup();
        reject(new SaveError(reason));
      };
      const timer = setTimeout(() => stop("unconfirmed"), DEADLINE);
      const cleanup = () => {
        clearTimeout(timer);
        active.delete(stop);
      };
      active.add(stop);
      tx.onerror = event => {
        cause ??= errorCode(event.target.error, "abort");
      };
      tx.onabort = () => {
        cleanup();
        reject(new SaveError(cause ?? errorCode(tx.error, "abort")));
      };
      tx.oncomplete = () => {
        if (!active.has(stop)) return;
        cleanup();
        try {
          display = displayHead(display, next.head);
          resolve(next);
        } catch (error) {
          close("conflict");
          reject(error);
        }
      };
      const store = tx.objectStore(STORE);
      const get = store.get(HEAD);
      get.onsuccess = () => {
        try {
          const head = checkedHead(get.result, epoch);
          if (
            display &&
            (head.rev.n < display.rev.n || (head.rev.n === display.rev.n && head.rev.tab !== display.rev.tab))
          )
            fail("conflict");
          next = inspect(head);
          if (next.head !== head) store.put(next.head, HEAD);
        } catch (error) {
          cause = errorCode(error, "plan");
          tx.abort();
        }
      };
    });
  }

  const refresh = async () => (await access("readonly", head => ({ head }))).head;
  try {
    if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(STORE)) fail("partial-head");
    const head = await refresh();
    if (
      seed &&
      (head.rev.n !== 0 ||
        seed.keys.length !== head.keys.length ||
        seed.keys.some(key => seed.raw[key] !== head.raw[key]))
    )
      fail("initial-conflict");
  } catch (error) {
    close();
    throw error;
  }

  // Recovery takes only an ID, never a plan. A displaced receipt or a no-op cannot prove success.
  const confirm = async id => {
    const head = await refresh();
    if (head.receipt?.id !== id || !identifier(id)) fail("unconfirmed");
    return { head, outcome: head.receipt.outcome };
  };
  return {
    close: () => close(),
    refresh,
    confirm,
    get display() {
      return display;
    },
    operation(plan, seen = new Map(), summarize = () => "ok") {
      const id = crypto.randomUUID();
      const basis = new Map(seen);
      let submitted = false;
      return {
        id,
        run() {
          if (submitted) return confirm(id);
          submitted = true;
          return access("readwrite", head => planHead(head, tab, id, basis, plan, summarize));
        },
      };
    },
  };
}
