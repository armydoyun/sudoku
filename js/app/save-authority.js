// Independent SAVE-01B1 engine. The caller owns the epoch, guard bases and all session/UI state.
import { checkedHead, displayHead, fail, identifier, initialHead, planHead, SaveError } from "./save-head.js";

export const SAVE_DB = "sudoku.save";

const STORE = "save";
const HEAD = "head";
const SOURCE = "migration-source";
const DEADLINE = 15000;
const errorCode = (error, fallback) =>
  error?.name === "QuotaExceededError" ? "quota" : error instanceof SaveError ? error.code : fallback;

const openError = error => {
  switch (error?.name) {
    case "SecurityError":
    case "NotAllowedError":
      return "denied";
    case "VersionError":
      return "version";
    case "AbortError":
      return "abort";
    default:
      return errorCode(error, "open");
  }
};

/** @typedef {{ factory?: IDBFactory, signal?: AbortSignal, deadline?: number }} OpenOptions */
/** @typedef {OpenOptions & {name:string, epoch:string, tab:string, initial?:Record<string,string>,
 * durability?:IDBTransactionDurability}} AuthorityOptions */

/** @param {AuthorityOptions} options */
export function openAuthority(options) {
  return connect(options, false);
}

/** Check the fixed database without leaving an upgrade, even if a blocked open resumes later.
 * @param {OpenOptions} [options]
 */
export async function probeAuthority(options = {}) {
  const authority = await connect({ ...options, name: SAVE_DB, tab: "probe" }, true);
  try {
    return { epoch: authority.display.epoch };
  } finally {
    authority.close();
  }
}

/**
 * Recovery-only raw read of the fixed database: never creates or changes anything and does not require a normal head.
 * Both records come from one readonly snapshot and are returned unvalidated; the caller judges each independently.
 * @param {OpenOptions} [options]
 * @returns {Promise<{head: unknown, source: unknown}>}
 */
export async function readRecovery({ factory, signal, deadline = DEADLINE } = {}) {
  if (!(deadline > 0 && deadline <= DEADLINE)) fail("format");
  if (signal?.aborted) fail("cancelled");
  const db = await new Promise((resolve, reject) => {
    let stopped = false;
    let upgrade;
    let absent = false;
    const stop = code => {
      stopped = true;
      try {
        upgrade?.abort();
      } catch {
        /* already finished */
      }
      cleanup();
      reject(new SaveError(code));
    };
    const cancel = () => stop("cancelled");
    const timer = setTimeout(() => stop("open-timeout"), deadline);
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const request = (factory === undefined ? globalThis.indexedDB : factory).open(SAVE_DB, 1);
      request.onblocked = () => stop("blocked");
      request.onupgradeneeded = () => {
        // A recovery read never upgrades: a missing database is reported only after the abort is confirmed.
        upgrade = request.transaction;
        absent = true;
        upgrade.abort();
      };
      request.onerror = () =>
        stop(absent && request.error?.name === "AbortError" ? "absent" : openError(request.error));
      request.onsuccess = () => {
        cleanup();
        if (stopped) request.result.close();
        else resolve(request.result);
      };
    } catch (error) {
      stop(openError(error));
    }
  });
  try {
    if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(STORE)) fail("schema");
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      if (store.keyPath !== null || store.autoIncrement || store.indexNames.length !== 0) {
        tx.abort();
        reject(new SaveError("schema"));
        return;
      }
      const source = store.get(SOURCE);
      const head = store.get(HEAD);
      const timer = setTimeout(() => {
        try {
          tx.abort();
        } catch {
          /* finished */
        }
        reject(new SaveError("timeout"));
      }, deadline);
      tx.oncomplete = () => {
        clearTimeout(timer);
        resolve({ head: head.result, source: source.result });
      };
      tx.onabort = tx.onerror = () => {
        clearTimeout(timer);
        reject(new SaveError(errorCode(tx.error, "abort")));
      };
    });
  } finally {
    db.close();
  }
}

/** Create the head and original source within a single versionchange.
 * @param {OpenOptions & {epoch:string, tab:string, initial:Record<string,string>, original:Record<string,string>}} options
 */
export function createMigratedAuthority({ original, ...options }) {
  return connect({ ...options, name: SAVE_DB }, false, Object.freeze({ ...original }));
}

/** @param {Omit<AuthorityOptions, "epoch"> & {epoch?: string}} options @param {boolean} probe
 * @param {Readonly<Record<string,string>>} [original]
 */
async function connect(
  { name, epoch, tab, initial, factory, signal, durability = "strict", deadline = DEADLINE },
  probe,
  original
) {
  if ((!probe && !identifier(epoch)) || !identifier(tab) || !name || !(deadline > 0 && deadline <= DEADLINE))
    fail("format");
  const seed = initial === undefined ? undefined : initialHead(epoch, initial);
  if (signal?.aborted) fail("cancelled");
  const openFailure = error => (probe || original ? openError(error) : errorCode(error, "open"));
  const db = await new Promise((resolve, reject) => {
    let stopped = false;
    let upgrade;
    let abortedNewDatabase = false;
    let seeded = false;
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
    const timer = setTimeout(() => stop("open-timeout"), deadline);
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
        if (stopped) {
          stop("cancelled");
          return;
        }
        if (event.oldVersion !== 0 || !seed) {
          if (probe && event.oldVersion === 0) {
            // Report absence only after the request confirms the aborted versionchange.
            abortedNewDatabase = true;
            upgrade.abort();
          } else stop("missing-head");
          return;
        }
        // The store and its first immutable input are created atomically or neither exists.
        try {
          const store = request.result.createObjectStore(STORE);
          const initialize = (data, key) => {
            const add = store.add(data, key);
            if (original) add.addEventListener("error", () => stop(openFailure(add.error)));
          };
          initialize(seed, HEAD);
          if (original) initialize({ format: 1, epoch, raw: original }, SOURCE);
          seeded = true;
        } catch (error) {
          stop(openFailure(error));
        }
      };
      request.onerror = () =>
        stop(abortedNewDatabase && request.error?.name === "AbortError" ? "absent" : openFailure(request.error));
      request.onsuccess = () => {
        cleanup();
        if (stopped || (original && !seeded)) {
          request.result.close();
          stop("initial-conflict");
        } else resolve(request.result);
      };
    } catch (error) {
      stop(openFailure(error));
    }
  });
  let closed;
  let display;
  const active = new Set();
  // IDs of this connection's operations whose outcome is unknown. While any exists, no other operation may start.
  // The set lives and dies with the connection; B2 must carry an unresolved operation across a reconnect.
  const unresolved = new Set();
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
  // trace.read is the revision the transaction planned on; trace.put says a write was requested.
  function access(mode, inspect, trace = {}, includeSource = false) {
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
      // A successful abort() proves nothing commits. If it throws, the transaction already finished or is
      // committing and only a later read can tell whether a requested write landed.
      const stop = reason => {
        let unknown = false;
        try {
          tx.abort();
        } catch {
          unknown = trace.put === true;
        }
        cleanup();
        reject(new SaveError(unknown ? "unconfirmed" : reason, unknown));
      };
      const timer = setTimeout(() => stop("timeout"), deadline);
      const cleanup = () => {
        clearTimeout(timer);
        active.delete(stop);
      };
      active.add(stop);
      tx.onerror = event => {
        cause ??= errorCode(event.target.error, "abort");
      };
      tx.onabort = () => {
        if (!active.has(stop)) return;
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
      if (store.keyPath !== null || store.autoIncrement || store.indexNames.length !== 0) {
        cause = "schema";
        tx.abort();
        return;
      }
      // Requests in a transaction are processed in order. Both records come from the same snapshot.
      const source = includeSource ? store.get(SOURCE) : null;
      const get = store.get(HEAD);
      get.onsuccess = () => {
        try {
          const head = checkedHead(get.result, epoch, probe);
          if (
            display &&
            (head.rev.n < display.rev.n || (head.rev.n === display.rev.n && head.rev.tab !== display.rev.tab))
          )
            fail("conflict");
          trace.read = head.rev;
          next = inspect(head, source?.result);
          if (next.head !== head) {
            trace.put = true;
            store.put(next.head, HEAD);
          }
        } catch (error) {
          cause = errorCode(error, "plan");
          tx.abort();
        }
      };
    });
  }

  const refresh = async () => (await access("readonly", head => ({ head }))).head;
  try {
    if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(STORE))
      fail(probe ? "schema" : "partial-head");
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
    readMigration: () => access("readonly", (head, source) => ({ head, source }), {}, true),
    confirm,
    get display() {
      return display;
    },
    // One logical write. A definite failure (abort, quota, conflict, timeout before commit) leaves it idle and run()
    // plans again on the latest head. An unknown result is resolved only from the head: the own receipt proves it
    // applied; a head whose next revision belongs to another commit proves it did not, since every committed change
    // takes the next revision. Anything later is ambiguous and is never re-planned automatically.
    // While an operation is unknown, run() of any other operation that is not already in flight is held ("held",
    // nothing planned or written): a write can still be landing that this connection cannot see. refresh, confirm and
    // the unknown operation's own run() stay allowed. In-flight operations are not interrupted: each finishes on its
    // own result and joins the unresolved set if it is unknown too. The hold covers this connection only.
    operation(plan, seen = new Map(), summarize = () => "ok") {
      const id = crypto.randomUUID();
      const basis = new Map(seen);
      let state = "idle";
      const enter = next => {
        state = next;
        if (next === "unknown") unresolved.add(id);
        else if (next !== "running") unresolved.delete(id);
      };
      let pending;
      let result;
      let read;
      const submit = () => {
        const trace = {};
        state = "running";
        return access("readwrite", head => planHead(head, tab, id, basis, plan, summarize), trace).then(
          value => {
            enter("applied");
            result = value;
            return value;
          },
          error => {
            enter(error?.unknown ? "unknown" : "idle");
            read = trace.read;
            throw error;
          }
        );
      };
      // A settled result carries the durable outcome summary; the plan's in-memory value died with the response.
      const settle = async () => {
        state = "running";
        let head;
        try {
          head = await refresh();
        } catch (error) {
          enter("unknown");
          throw error;
        }
        if (head.receipt?.id === id) {
          enter("applied");
          result = { head, outcome: head.receipt.outcome };
          return result;
        }
        if (head.rev.n <= read.n + 1) return submit();
        enter("unknown");
        fail("unconfirmed");
      };
      return {
        id,
        get state() {
          return state;
        },
        run() {
          if (state === "applied") return Promise.resolve(result);
          if (state === "idle" && unresolved.size > 0 && !closed) return Promise.reject(new SaveError("held"));
          if (state !== "running") pending = state === "unknown" ? settle() : submit();
          return pending;
        },
      };
    },
  };
}
