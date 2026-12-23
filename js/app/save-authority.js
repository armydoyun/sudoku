// Independent SAVE-01B1 engine. The caller owns the epoch, guard bases and all session/UI state.
import { sameSnapshot } from "./save-exact.js";
import {
  checkedHead,
  classifyIntent,
  displayHead,
  fail,
  identifier,
  initialHead,
  INTENT,
  intentProblem,
  judgeIntent,
  planHead,
  SaveError,
} from "./save-head.js";

export const SAVE_DB = "sudoku.save";

const STORE = "save";
const HEAD = "head";
const SOURCE = "migration-source";
const DEADLINE = 15000;
/** Most durable operation records one database may hold. Creation is refused beyond it; nothing is ever dropped. */
export const MAX_INTENTS = 256;
const intentRange = () => IDBKeyRange.bound(INTENT, INTENT + "\uffff");
// Recovery also covers malformed keys and stores inflated beyond the normal write limit.
export const MAX_RECOVERY_INTENTS = 1024;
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
 * durability?:IDBTransactionDurability, maxIntents?:number, cleanupDelay?:number}} AuthorityOptions */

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
 * All records come from one readonly snapshot. The caller judges the unvalidated records independently.
 * @param {OpenOptions} [options]
 * @returns {Promise<{head?: unknown, source?: unknown, headPresent?: boolean, sourcePresent?: boolean,
 *   intents: {key: string, value: unknown}[], problems: Partial<Record<"head" | "source" | "intents", string>>,
 *   completionProblem?: string}>}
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
    if (signal?.aborted) fail("cancelled");
    if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(STORE)) fail("schema");
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      if (store.keyPath !== null || store.autoIncrement || store.indexNames.length !== 0) {
        tx.abort();
        reject(new SaveError("schema"));
        return;
      }
      /** @type {Awaited<ReturnType<typeof readRecovery>>} */
      const result = { intents: [], problems: {} };
      const unfinished = new Set(/** @type {const} */ (["head", "source", "intents"]));
      /** @param {"head" | "source" | "intents"} name @param {IDBRequest} request */
      const onError = (name, request) => {
        request.onerror = event => {
          // Allow independent requests in the same readonly transaction to settle.
          event.preventDefault();
          event.stopPropagation();
          result.problems[name] = errorCode(request.error, "read");
          unfinished.delete(name);
        };
      };
      /** @param {"head" | "source"} name @param {string} key */
      const readRecord = (name, key) => {
        const request = store.openCursor(key);
        onError(name, request);
        request.onsuccess = () => {
          const cursor = request.result;
          result[`${name}Present`] = cursor !== null;
          if (cursor) result[name] = cursor.value;
          unfinished.delete(name);
        };
      };
      readRecord("head", HEAD);
      readRecord("source", SOURCE);
      // "intent;" is the exclusive successor of the prefix "intent:" in IDB string key order.
      const intents = store.openCursor(IDBKeyRange.bound(INTENT, "intent;", false, true));
      onError("intents", intents);
      intents.onsuccess = () => {
        const cursor = intents.result;
        if (cursor && result.intents.length < MAX_RECOVERY_INTENTS) {
          result.intents.push({ key: String(cursor.key), value: cursor.value });
          cursor.continue();
          return;
        }
        if (cursor) result.problems.intents = "intent-limit";
        unfinished.delete("intents");
      };
      let settled = false;
      const finish = (problem, interrupted = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        if (interrupted && unfinished.size === 3 && result.intents.length === 0) {
          reject(new SaveError(problem));
          return;
        }
        if (interrupted) result.completionProblem = problem;
        for (const name of unfinished) result.problems[name] = problem;
        resolve(result);
      };
      const stop = code => {
        finish(code, true);
        try {
          tx.abort();
        } catch {
          /* finished */
        }
      };
      const cancel = () => stop("cancelled");
      const timer = setTimeout(() => stop("timeout"), deadline);
      tx.oncomplete = () => finish("read");
      tx.onabort = () => finish(errorCode(tx.error, "abort"), true);
      signal?.addEventListener("abort", cancel, { once: true });
      if (signal?.aborted) cancel();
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
  {
    name,
    epoch,
    tab,
    initial,
    factory,
    signal,
    durability = "strict",
    deadline = DEADLINE,
    maxIntents = MAX_INTENTS,
    cleanupDelay = 0,
  },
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

  // One transaction with the shared plumbing. setup() issues the requests and reports its result with set();
  // abort(error) cancels with a code. Only complete publishes and resolves, through finish().
  function transact(mode, setup, trace = {}, finish = value => value) {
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
      let value;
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
          resolve(finish(value));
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
      const abort = error => {
        cause = errorCode(error, "plan");
        tx.abort();
      };
      try {
        setup(store, result => (value = result), abort);
      } catch (error) {
        abort(error);
      }
    });
  }

  // inspect runs synchronously in get.onsuccess and may return {head, intent?}: the head and its operation record
  // are written by the same transaction. trace.read is the revision the transaction planned on; trace.put says a
  // write was requested. extra: source (migration-source), intent (one record id) or list (every record).
  function access(mode, inspect, trace = {}, extra = {}) {
    return transact(
      mode,
      (store, set, abort) => {
        // Requests in a transaction are processed in order. Every record comes from the same snapshot.
        const source = extra.source ? store.get(SOURCE) : null;
        const stored = extra.intent ? store.get(INTENT + extra.intent) : null;
        const keys = extra.list ? store.getAllKeys(intentRange()) : null;
        const values = extra.list ? store.getAll(intentRange()) : null;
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
            const listed = keys && values ? { keys: keys.result, values: values.result } : undefined;
            const next = inspect(head, source?.result, stored?.result, listed);
            set(next);
            if (next.head !== head) {
              trace.put = true;
              store.put(next.head, HEAD);
            }
            if (next.intent) {
              trace.put = true;
              store.put(next.intent, INTENT + next.intent.id);
            }
          } catch (error) {
            abort(error);
          }
        };
      },
      trace,
      next => {
        display = displayHead(display, next.head);
        return next;
      }
    );
  }

  // Own settled operation records waiting to be deleted. Deleting is not needed for safety: a record is only evidence.
  const garbage = new Set();
  /** Own operations this connection still holds, so recovery can tell them from other documents'. */
  const live = new Set();
  let flushTimer;
  /** Delete own, finished records in one small transaction. Nothing else is ever deleted here. */
  const flush = () => {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    const ids = [...garbage];
    if (!ids.length || closed) return Promise.resolve();
    return transact(
      "readwrite",
      (store, set) => {
        const reads = ids.map(id => store.get(INTENT + id));
        const last = reads[reads.length - 1];
        last.onsuccess = () => {
          const removed = [];
          ids.forEach((id, i) => {
            // Only a record that is verifiably this connection's own (ID, epoch, author) is deleted. A damaged one is
            // left for the user's explicit decision and merely forgotten here.
            const judged = judgeIntent(reads[i].result);
            if (!judged.intent) removed.push(id);
            else if (judged.intent.state !== "revoked" && !intentProblem(judged.intent, { id, epoch, tab })) {
              store.delete(INTENT + id);
              removed.push(id);
            } else removed.push(id);
          });
          set(removed);
        };
      },
      {},
      removed => {
        for (const id of removed ?? []) garbage.delete(id);
      }
    );
  };
  const discard = id => {
    // An operation whose outcome is unknown may still have a write landing: its record is its only proof.
    if (unresolved.has(id)) return;
    garbage.add(id);
    live.delete(id);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => void flush().catch(() => {}), cleanupDelay);
  };
  // Write-ahead record, created before the head is touched. Idempotent for the same operation. A definite failure
  // means no record was written. If the outcome of the creating transaction is unknown (its completion was lost) the
  // error is `unknown`: the record may exist, may even have been revoked and acknowledged by now, so the caller may
  // never create it again — only read it.
  const prepare = id =>
    transact(
      "readwrite",
      (store, set, abort) => {
        const own = [...garbage];
        const trash = own.map(g => store.get(INTENT + g));
        const stored = store.get(INTENT + id);
        const count = store.count(intentRange());
        count.onsuccess = () => {
          try {
            const removed = [];
            let deleted = 0;
            own.forEach((g, i) => {
              const judged = judgeIntent(trash[i].result);
              if (
                judged.intent &&
                judged.intent.state !== "revoked" &&
                g !== id &&
                !intentProblem(judged.intent, { id: g, epoch, tab })
              ) {
                store.delete(INTENT + g);
                removed.push(g);
                deleted++;
              } else if (g !== id) removed.push(g); // missing, damaged or foreign: forgotten, never deleted here
            });
            const judged = judgeIntent(stored.result);
            if (!judged.intent) {
              if (judged.problem !== "evidence-missing") fail(judged.problem);
              if (count.result - deleted >= maxIntents) fail("evidence-full");
              const record = { format: 1, epoch, id, tab, state: "pending" };
              store.put(record, INTENT + id);
              set({ state: "pending", removed });
              return;
            }
            const entry = judged.intent;
            const problem = intentProblem(entry, { id, epoch, tab });
            if (problem) fail(problem);
            if (entry.state === "revoked") fail("revoked");
            set({ state: entry.state, removed });
          } catch (error) {
            abort(error);
          }
        };
      },
      { put: true },
      value => {
        for (const g of value?.removed ?? []) garbage.delete(g);
        return value;
      }
    );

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

  // Recovery takes only an ID, never a plan. The durable operation record is the proof; a head receipt that has not
  // been displaced is the only fallback. A pending record proves nothing committed but is never replayed from here.
  const confirm = async id => {
    if (!identifier(id)) fail("unconfirmed");
    const { head, stored } = await access(
      "readonly",
      (head, _source, stored) => ({ head, stored }),
      {},
      { intent: id }
    );
    const judged = judgeIntent(stored);
    if (judged.intent) {
      const entry = judged.intent;
      const problem = intentProblem(entry, { id, epoch, tab, head });
      if (problem) fail(problem);
      // `rev` is the revision this operation committed; `head` may be newer.
      if (entry.state === "committed") return { head, outcome: entry.outcome, rev: entry.rev };
      if (entry.state === "noop") return { head, outcome: "", noop: true, rev: entry.rev };
      if (entry.state === "revoked") fail("revoked");
      fail("unconfirmed");
    }
    if (judged.problem !== "evidence-missing") fail(judged.problem);
    // Without a record the receipt must name this operation and its author, as a record would.
    if (head.receipt?.id !== id || head.rev.tab !== tab) fail("unconfirmed");
    return { head, outcome: head.receipt.outcome, rev: head.rev };
  };
  return {
    close: () => close(),
    refresh,
    readMigration: () => access("readonly", (head, source) => ({ head, source }), {}, { source: true }),
    confirm,
    /** Delete own finished records now (they are also deleted lazily with the next operation). */
    flushEvidence: flush,
    /** Mark an own operation record deletable. The caller has consumed its outcome or abandoned an idle operation. */
    discard,
    /**
     * Restart report: the head and every durable operation record, classified. Reads only.
     * `settleable` (own, outcome known) · `reassemble` (another document's committed change; a new session sees it in
     * the head) · `unchanged` (no head change) · `undetermined` (pending: its writer may still be alive) ·
     * `revoked` (tombstone) · `damaged` (unreadable, wrong key or wrong epoch).
     */
    async inspectIntents() {
      const { head, listed } = await access(
        "readonly",
        (head, _source, _stored, listed) => ({ head, listed }),
        {},
        { list: true }
      );
      const intents = listed.keys.map((key, i) =>
        classifyIntent(key, listed.values[i], epoch, live.has(String(key).slice(INTENT.length)), head)
      );
      return { head, intents };
    },
    /**
     * Explicit user decision about one record, atomic with the writer's commit transaction (both are readwrite on the
     * same store, and a commit requires its record to be pending). `revoke`: a pending record becomes a tombstone, so
     * a late commit by its writer fails definitively; if the writer won first the real state is returned.
     * `acknowledge`: removes a finished (committed, noop, revoked) or damaged record; a pending one is never removed.
     */
    async resolveIntent(id, decision, expected = undefined) {
      if (!identifier(id) || (decision !== "revoke" && decision !== "acknowledge")) fail("format");
      if (live.has(id)) fail("own-operation");
      return transact(
        "readwrite",
        (store, set, abort) => {
          // The product supplies a validated recovery snapshot. Legacy engine callers retain
          // the original two-argument contract, including explicit damaged-record handling.
          const range = IDBKeyRange.bound(INTENT, "intent;", false, true);
          const headRead = expected && store.get(HEAD);
          const sourceRead = expected && store.get(SOURCE);
          const keys = expected && store.getAllKeys(range, MAX_RECOVERY_INTENTS + 1);
          const values = expected && store.getAll(range, MAX_RECOVERY_INTENTS + 1);
          const get = store.get(INTENT + id);
          get.onsuccess = () => {
            try {
              if (expected) {
                const head = checkedHead(headRead.result, epoch);
                const source = sourceRead.result;
                if (live.has(id)) fail("own-operation");
                if (
                  head.rev.n < display.rev.n ||
                  (head.rev.n === display.rev.n && !sameSnapshot(head, display)) ||
                  !sameSnapshot(head, expected.head) ||
                  source?.epoch !== epoch ||
                  !sameSnapshot(source, expected.source) ||
                  keys.result.length !== expected.intents.length ||
                  keys.result.length > MAX_RECOVERY_INTENTS
                )
                  fail("conflict");
                const records = expected.intents;
                for (const [i, key] of keys.result.entries()) {
                  const value = values.result[i];
                  if (
                    key !== records[i].key ||
                    !sameSnapshot(value, records[i].value) ||
                    classifyIntent(key, value, epoch, false, head).class === "damaged"
                  )
                    fail("conflict");
                }
                const target = records.find(row => row.key === INTENT + id);
                if (
                  !target ||
                  !sameSnapshot(get.result, target.value) ||
                  (decision === "revoke") !== (target.value.state === "pending") ||
                  !expected.current()
                )
                  fail("conflict");
              }
              const judged = judgeIntent(get.result);
              // A record whose content does not belong to this key and epoch is damaged evidence: never revoked as if
              // it were a real operation, only removable by acknowledging.
              if (judged.intent && intentProblem(judged.intent, { id, epoch })) judged.problem = "evidence-key";
              if (!judged.intent || judged.problem) {
                if (judged.problem === "evidence-missing") set({ state: "missing", changed: false });
                else if (decision === "acknowledge") {
                  store.delete(INTENT + id);
                  set({ state: "damaged", changed: true });
                } else set({ state: "damaged", changed: false });
                return;
              }
              const entry = judged.intent;
              if (decision === "revoke" && entry.state === "pending") {
                store.put({ ...entry, state: "revoked" }, INTENT + id);
                set({ state: "revoked", changed: true });
              } else if (decision === "acknowledge" && entry.state !== "pending") {
                store.delete(INTENT + id);
                set({ state: entry.state, changed: true });
              } else set({ state: entry.state, changed: false });
            } catch (error) {
              abort(error);
            }
          };
        },
        { put: true }
      );
    },
    get display() {
      return display;
    },
    // One logical write. Its ID and epoch exist before anything is written, and the durable record is written first
    // ("pending"); if that fails no permanent write starts. The commit transaction reads the record and the latest
    // head, plans, and writes the head and the record's result together, so the record says "committed" exactly when
    // the head changed. A definite failure (abort, quota, conflict, timeout before commit) leaves it idle and run()
    // plans again on the latest head. An unknown result is resolved only from the record: committed/noop prove it
    // applied, revoked proves it never will, pending proves nothing landed (the later read is ordered after the write)
    // and re-submits. A record that is gone is never re-planned automatically; only an unreplaced head receipt proves it.
    // While an operation is unknown, run() of any other operation that is not already in flight is held ("held",
    // nothing planned or written): a write can still be landing that this connection cannot see. refresh, confirm and
    // the unknown operation's own run() stay allowed. In-flight operations are not interrupted: each finishes on its
    // own result and joins the unresolved set if it is unknown too. The hold covers this connection only.
    operation(plan, seen = new Map(), summarize = () => "ok", canCommit = () => true) {
      const id = crypto.randomUUID();
      live.add(id);
      const basis = new Map(seen);
      let state = "idle";
      let prepared = false;
      let dead = null;
      const enter = next => {
        state = next;
        if (next === "unknown") unresolved.add(id);
        else if (next !== "running") unresolved.delete(id);
      };
      let pending;
      let result;
      const decide = (head, _source, stored) => {
        const judged = judgeIntent(stored);
        if (!judged.intent) fail(judged.problem);
        const entry = judged.intent;
        const problem = intentProblem(entry, { id, epoch, tab, head });
        if (problem) fail(problem);
        if (entry.state === "revoked") fail("revoked");
        // Already finished although this operation believed it had not: only a read can tell what it did.
        if (entry.state !== "pending") throw new SaveError("unconfirmed", true);
        const next = planHead(head, tab, id, basis, plan, summarize);
        const done =
          next.head === head
            ? { ...entry, state: "noop", rev: head.rev }
            : { ...entry, state: "committed", outcome: next.head.receipt.outcome, rev: next.head.rev };
        return { ...next, intent: done };
      };
      const submit = async (settling = false) => {
        const trace = {};
        state = "running";
        try {
          if (dead) fail(dead);
          if (!prepared) {
            const evidence = await prepare(id);
            if (evidence.state !== "pending") throw new SaveError("unconfirmed", true);
            prepared = true;
          }
          // A suspended document can resume here after the prepare transaction completes.
          // Check synchronously at the head transaction boundary, including after a pending receipt read.
          if (!canCommit()) throw new SaveError("revalidation-required", settling);
          const value = await access("readwrite", decide, trace, { intent: id });
          enter("applied");
          result = value;
          return value;
        } catch (error) {
          if (error?.code === "revoked") dead = "revoked";
          enter(error?.unknown ? "unknown" : "idle");
          throw error;
        }
      };
      // A settled result carries the durable outcome summary; the plan's in-memory value died with the response.
      const settle = async () => {
        state = "running";
        let seenRecord;
        try {
          seenRecord = await access("readonly", (head, _s, stored) => ({ head, stored }), {}, { intent: id });
        } catch (error) {
          enter("unknown");
          throw error;
        }
        const { head, stored } = seenRecord;
        const judged = judgeIntent(stored);
        if (judged.intent) {
          const entry = judged.intent;
          const problem = intentProblem(entry, { id, epoch, tab, head });
          if (problem) {
            enter("unknown");
            fail(problem);
          }
          if (entry.state === "committed") {
            enter("applied");
            result = { head, outcome: entry.outcome, rev: entry.rev };
            return result;
          }
          if (entry.state === "noop") {
            enter("applied");
            result = { head, outcome: "", noop: true, rev: entry.rev };
            return result;
          }
          if (entry.state === "revoked") {
            dead = "revoked";
            enter("idle");
            fail("revoked");
          }
          // pending: the record and the head change commit together, so nothing landed. This read proved the record
          // exists: the commit path only consumes it (a record revoked or removed since is refused before planning)
          // and must never create it again.
          prepared = true;
          return submit(true);
        }
        if (judged.problem === "evidence-missing" && head.receipt?.id === id && head.rev.tab === tab) {
          enter("applied");
          result = { head, outcome: head.receipt.outcome, rev: head.rev };
          return result;
        }
        enter("unknown");
        fail(judged.problem === "evidence-missing" ? "unconfirmed" : judged.problem);
      };
      return {
        id,
        get state() {
          return state;
        },
        /** Write only the durable record (idempotent). Normally run() does this first. */
        async prepare() {
          if (prepared || state !== "idle") return;
          try {
            const evidence = await prepare(id);
            if (evidence.state === "pending") prepared = true;
          } catch (error) {
            // The record may exist: from now on it is only read (settle), never created again.
            if (error?.unknown) enter("unknown");
            throw error;
          }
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
