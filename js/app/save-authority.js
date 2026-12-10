// Independent SAVE-01B1 engine. The caller owns the epoch, guard bases and all session/UI state.
import { checkedHead, displayHead, fail, identifier, initialHead, planHead, SaveError } from "./save-head.js";

const STORE = "save";
const HEAD = "head";
const DEADLINE = 15000;
const errorCode = (error, fallback) =>
  error?.name === "QuotaExceededError" ? "quota" : error instanceof SaveError ? error.code : fallback;

/** @param {{name:string, epoch:string, tab:string, initial?:Record<string,string>, factory?: IDBFactory,
 * signal?: AbortSignal, durability?:IDBTransactionDurability, deadline?: number}} options */
export async function openAuthority({
  name,
  epoch,
  tab,
  initial,
  factory,
  signal,
  durability = "strict",
  deadline = DEADLINE,
}) {
  if (!identifier(epoch) || !identifier(tab) || !name || !(deadline > 0 && deadline <= DEADLINE)) fail("format");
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
  function access(mode, inspect, trace = {}) {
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
      const get = store.get(HEAD);
      get.onsuccess = () => {
        try {
          const head = checkedHead(get.result, epoch);
          if (
            display &&
            (head.rev.n < display.rev.n || (head.rev.n === display.rev.n && head.rev.tab !== display.rev.tab))
          )
            fail("conflict");
          trace.read = head.rev;
          next = inspect(head);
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
