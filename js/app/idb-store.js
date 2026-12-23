// SAVE-01B2A. Only the test entry imports this factory.
import { displayHead, fail } from "./save-head.js";
import { KEYS, parseStored } from "./storage.js";

/** @typedef {Awaited<ReturnType<typeof import("./save-authority.js").openAuthority>>} Authority */
/** @typedef {ReturnType<Authority["operation"]>} Operation */
/** @typedef {import("./store.js").Plan<any>} Plan */
/** @typedef {import("./store.js").WriteResult} WriteResult */
/** @typedef {import("./store.js").SaveStatus} SaveStatus */
/** @typedef {import("./store.js").Transaction} Transaction */
/** @typedef {import("./store.js").SaveJob} SaveJob */
/** @typedef {{ key: string, text: string, reason: string }} ProtectedText */
/** @typedef {{ id: string, run: () => Promise<WriteResult>, cancelled: boolean, intent?: Intent }} Job */
/** @typedef {{ owner: Job | null, connection: Authority, operation: Operation, run: TransactionRun }} Intent */
/** @typedef {() => Promise<import("./store.js").TransactionResult<any>>} TransactionRun */

/** @param {Authority} authority @param {string} tab */
// The durable record of an operation is gone, revoked or unreadable: its writer cannot be told whether it committed,
// and a recovery decision may have discarded it on purpose. Never re-plan from memory; the user reloads.
const EVIDENCE_LOST = new Set(["revoked", "evidence-missing", "evidence-corrupt", "evidence-epoch", "evidence-owner"]);
// Revalidation failures that show the stored authority no longer agrees with this document (not just a failed read).
const AUTHORITY_CHANGED = new Set([
  "late-legacy",
  "marker-changed",
  "migration-source",
  "epoch",
  "missing-head",
  "partial-head",
  "schema",
]);
// Typed causes of a definite write failure that the UI may explain. Anything else stays an ordinary failure.
const KNOWN_CAUSES = new Set(["quota", "evidence-full"]);

/**
 * @param {Authority} authority
 * @param {string} tab
 * @param {(connection: Authority) => Promise<Authority["display"]>} [revalidate]
 */
export function createIdbStore(authority, tab, revalidate) {
  let display = authority.display;
  let confirmedAt = new Date().toISOString();
  /** @type {Map<string, { text: string | null, n: number }>} */
  const seen = new Map();
  /** @type {Map<string, Job>} */
  const waiting = new Map();
  /** @type {Map<string, Job>} */
  const active = new Map();
  const conflicts = new Set();
  /** @type {Set<(status: SaveStatus) => void>} */
  const listeners = new Set();
  /** @type {ProtectedText[]} */
  const unsafe = [];
  /** @type {{ head: Authority["display"], quarantine: (key: string, text: string, reason: string) => boolean } | null} */
  let planning = null;
  /** @type {Intent | null} */
  let unknown = null;
  /** @type {Intent | null} */
  let running = null;
  let tail = Promise.resolve();
  let busy = 0;
  let added = 0;
  let unavailable = false;
  let reloadRequired = false;
  // After authorizing evidence settlement, this session keeps its memory but cannot
  // race a fresh session for the freed slot (including on focus, exit or a queued retry).
  let reviewing = false;
  /** @type {"authority" | "evidence"} why a reload became required (read-only report; never grants anything) */
  let reloadCause = "evidence";
  /** @type {"quota" | "evidence-full" | null} typed cause of the latest definite write failure */
  let failure = null;
  let restoreGeneration = 0;
  let validatedGeneration = 0;
  let onQuarantined = () => {};
  /** @type {SaveStatus} */
  let last = "clean";
  let lastDetail = "";
  /** @type {{ intent: Intent, code: string | null } | null} typed code of the latest failed run (read-only report) */
  let lastError = null;
  /**
   * What the latest retry() found out about the unknown job it confirmed (display only; never grants anything):
   * committed = its own record proves it was saved · revoked = a recovery decision discarded it · evidence-lost = its record
   * is missing/damaged/foreign, so nobody can tell · authority = the stored authority no longer agrees with this document ·
   * unfinished = confirmed but not saved (or not settled into this tab). `unknown` clearing alone proves none of these.
   * @type {{ kind: "committed" | "revoked" | "evidence-lost" | "authority" | "unfinished" } | null}
   */
  let confirmation = null;

  const status = () =>
    reviewing || reloadRequired || unavailable
      ? "failed"
      : conflicts.size
        ? "conflict"
        : unknown || waiting.size
          ? "failed"
          : busy || active.size || needsRevalidation()
            ? "dirty"
            : "clean";
  // The coarse status hides which known cause is behind a failure. A change of that cause is also a change of what
  // the screen shows, so it is announced with the same listener (no second event channel). Repeats stay silent.
  // Whether anything is waiting is part of it: a leave warning is attached exactly while unsaved work exists.
  const detailKey = () =>
    `${unknown !== null}|${reloadRequired ? reloadCause : ""}|${unavailable ? "unavailable" : failure}|${waiting.size > 0}`;
  const notify = () => {
    const next = status();
    const detail = detailKey();
    if (next === last && detail === lastDetail) return;
    last = next;
    lastDetail = detail;
    for (const listener of listeners) listener(next);
  };
  const needsRevalidation = () => restoreGeneration !== validatedGeneration;
  const requireRevalidation = () => {
    const generation = ++restoreGeneration;
    notify();
    return generation;
  };
  /** @template T @param {() => Promise<T>} fn */
  const enqueue = fn => {
    const result = tail.then(fn);
    tail = result.then(
      () => {},
      () => {}
    );
    return result;
  };
  /** @param {Authority["display"]} head */
  const publish = head => {
    const previous = display;
    display = displayHead(display, head);
    if (display !== previous) confirmedAt = new Date().toISOString();
    return head;
  };
  /** @param {boolean} restored */
  const refresh = (restored = false) => {
    const generation = restored ? requireRevalidation() : restoreGeneration;
    const readLatest = async () => {
      try {
        const head = restored && revalidate ? await revalidate(authority) : await authority.refresh();
        if (restored && generation === restoreGeneration) {
          publish(head);
          validatedGeneration = generation;
        } else if (!restored && !needsRevalidation()) publish(head);
        unavailable = false;
        return head;
      } catch (error) {
        unavailable = true;
        if (restored) {
          reloadRequired = true;
          if (AUTHORITY_CHANGED.has(error?.code)) reloadCause = "authority";
        }
        throw error;
      } finally {
        notify();
      }
    };
    // Earlier writers either settle their real transaction or return while suspended. Neither
    // waits inside this queue for the revalidation that follows it.
    return restored ? enqueue(readLatest) : readLatest();
  };

  /** @param {string} key */
  const text = key => {
    const { raw } = planning?.head ?? display;
    return Object.hasOwn(raw, key) ? raw[key] : null;
  };
  /** @param {string} key */
  const read = key => parseStored(text(key));
  /** @param {string} key @param {string | null} value @param {number} n */
  const note = (key, value, n = display.rev.n) => {
    if (!(seen.get(key)?.n > n)) seen.set(key, { text: value, n });
  };
  /** @param {string} key @param {string} raw @param {string} reason */
  const quarantine = (key, raw, reason) => {
    if (!planning) fail("outside-transaction");
    return planning.quarantine(key, raw, reason);
  };

  /** Let the authority delete a finished or abandoned operation's record. Unknown or running ones keep their evidence. */
  const release = (/** @type {Intent | undefined} */ intent) => {
    const op = intent?.operation;
    if (op && (op.state === "applied" || op.state === "idle")) authority.discard(op.id);
  };

  /** @param {Plan} plan @param {Job | null} owner @param {import("./store.js").SettleTransition<any>} [settleTransition] */
  const makeIntent = (plan, owner, settleTransition) => {
    /** @type {Authority["display"]} */
    let basis;
    let approved = [];
    const guardBasis = () => new Map([...seen].map(([key, entry]) => [key, entry.text]));
    /** @type {ReturnType<typeof guardBasis> | undefined} */
    let pausedBasis;
    const planInside = (read, stage, head) => {
      basis = head;
      approved = [];
      if (owner?.cancelled) return null;
      planning = { head, quarantine: stage };
      try {
        const p = plan(read);
        if (p) {
          approved = [...new Set([...Object.keys(p.writes), ...(p.guard ?? [])])];
          if (p.mergeUnreadable !== undefined) approved.push(KEYS.unreadable);
          for (const hold of unsafe) {
            if (!Object.hasOwn(p.writes, hold.key)) continue;
            const current = read(hold.key);
            if (
              current.text === hold.text ||
              (Array.isArray(current.value) && current.value.some(value => JSON.stringify(value) === hold.text))
            )
              stage(hold.key, hold.text, hold.reason);
          }
        }
        return p;
      } finally {
        planning = null;
      }
    };
    /** @type {Intent} */
    const intent = { owner, connection: authority, operation: null, run: () => run() };
    if (owner) owner.intent = intent;
    /** @type {TransactionRun} */
    const run = () => {
      if (needsRevalidation()) pausedBasis ??= guardBasis();
      busy++;
      notify();
      return enqueue(
        /** @type {TransactionRun} */ (
          async () => {
            if (needsRevalidation()) {
              pausedBasis ??= guardBasis();
              return { result: "failed", value: null };
            }
            if (reviewing || reloadRequired || unavailable || (unknown && unknown !== intent))
              return { result: "failed", value: null };
            if (owner?.cancelled && unknown !== intent) {
              release(intent);
              return { result: "ok", value: null };
            }
            if (!intent.operation || (intent.connection !== authority && unknown !== intent)) {
              // The replaced connection's idle operation can never run again: its record is abandoned evidence.
              if (intent.operation) release(intent);
              intent.connection = authority;
              intent.operation = authority.operation(
                planInside,
                pausedBasis ?? guardBasis(),
                undefined,
                () => !needsRevalidation() && !reloadRequired
              );
            }
            running = intent;
            try {
              const out =
                unknown === intent && (!owner || intent.connection !== authority)
                  ? await authority.confirm(intent.operation.id)
                  : await intent.operation.run();
              publish(out.head);
              const committed = out.head;
              const recovered = "outcome" in out;
              const value = "value" in out ? out.value : null;
              // A direct caller has already returned on a lost response. Its receipt can prove the
              // commit, but cannot finish the caller's in-memory transition or grant a new guard basis.
              // The proven commit may be older than the head a lost response is confirmed against. This tab then cannot
              // tell its own values from later ones in the head, so the success is not settled into memory or guards
              // (the reload-required boundary below applies). The head is never moved back.
              const older =
                recovered && out.rev && (out.rev.n !== committed.rev.n || out.rev.tab !== committed.rev.tab);
              let settled = !(recovered && !owner) && !older;
              if (settleTransition && settled) {
                try {
                  const decision = display.rev.n === committed.rev.n && settleTransition(value);
                  if (decision === "reload-required") reloadRequired = true;
                  settled = Boolean(decision);
                } catch {
                  settled = false;
                }
              }
              if (!settled && committed.rev.n !== basis.rev.n) reloadRequired = true;
              if (settled && !reloadRequired)
                for (const key of approved) note(key, committed.raw[key] ?? null, committed.rev.n);
              const beforeAdded = added;
              const previous = basis.raw[KEYS.unreadable];
              const current = committed.raw[KEYS.unreadable];
              if (current !== previous && current !== undefined) {
                const entries = parseStored(current).value;
                const old = parseStored(previous ?? null).value;
                if (Array.isArray(entries)) {
                  const prior = Array.isArray(old) ? old : [];
                  added += entries.filter(
                    entry => !prior.some(e => e?.key === entry?.key && e?.text === entry?.text)
                  ).length;
                  for (let i = unsafe.length - 1; i >= 0; i--) {
                    const hold = unsafe[i];
                    if (entries.some(e => e?.key === hold.key && e?.text === hold.text)) unsafe.splice(i, 1);
                  }
                }
              }
              if (unknown === intent) unknown = null;
              if ((settled && !reloadRequired) || !owner) release(intent);
              unavailable = false;
              if (settled) failure = null;
              if (added !== beforeAdded) queueMicrotask(onQuarantined);
              return {
                result: settled ? "ok" : "failed",
                value: settled ? value : null,
                revision: committed.rev,
                recovered,
              };
            } catch (error) {
              if (intent.operation.state === "unknown" || (unknown === intent && intent.connection !== authority)) {
                unknown = intent;
              } else if (unknown === intent) unknown = null;
              failure = KNOWN_CAUSES.has(error?.code) ? error.code : null;
              lastError = { intent, code: typeof error?.code === "string" ? error.code : null };
              if (EVIDENCE_LOST.has(error?.code)) {
                reloadRequired = true;
                notify();
              }
              // A definite failure of a call nobody will repeat leaves an idle record that could never be used again.
              if ((!owner || owner.cancelled) && error?.code !== "revalidation-required") {
                if (unknown !== intent) release(intent);
              }
              return { result: error?.code === "conflict" && unknown !== intent ? "conflict" : "failed", value: null };
            } finally {
              running = null;
            }
          }
        )
      ).finally(() => {
        busy--;
        notify();
      });
    };
    return run;
  };

  /** @type {Transaction} */
  const transaction = (plan, settle) => makeIntent(plan, null, settle)();
  /** @param {string} id @param {SaveJob} save */
  const jobFor = (id, save) => {
    /** @type {TransactionRun | null} */
    let run = null;
    /** @type {Job} */
    const job = {
      id,
      cancelled: false,
      async run() {
        let submitted = false;
        return save(plan => {
          if (submitted) fail("multiple-transactions");
          submitted = true;
          return (run ??= makeIntent(plan, job))();
        });
      },
    };
    return job;
  };

  /** @param {Job} job @param {WriteResult} result */
  const settle = (job, result) => {
    // A newer job can start while retry waits for the older job's receipt.
    // The unknown intent remains tracked independently of the latest waiting job.
    const latest = active.get(job.id) ?? waiting.get(job.id);
    if (!latest || latest === job) {
      if (result === "ok" || (job.cancelled && unknown?.owner !== job)) {
        waiting.delete(job.id);
        conflicts.delete(job.id);
      } else {
        waiting.set(job.id, job);
        if (result === "conflict") conflicts.add(job.id);
      }
    }
    notify();
    return result;
  };

  /** @type {Promise<boolean> | null} */
  let retrying = null;
  const retry = () =>
    (retrying ??= (async () => {
      confirmation = null;
      if (reviewing || reloadRequired || needsRevalidation()) return false;
      const uncertain = unknown;
      if (uncertain) {
        const job = uncertain.owner;
        lastError = null;
        /** @type {string} */
        let outcome;
        if (job) settle(job, (outcome = await job.run()));
        else outcome = (await uncertain.run()).result;
        const code = lastError?.intent === uncertain ? lastError.code : null;
        confirmation = {
          kind:
            outcome === "ok"
              ? "committed"
              : code === "revoked"
                ? "revoked"
                : EVIDENCE_LOST.has(code ?? "")
                  ? "evidence-lost"
                  : AUTHORITY_CHANGED.has(code ?? "")
                    ? "authority"
                    : "unfinished",
        };
        if (unknown || reloadRequired) return false;
      }
      for (const job of [...waiting.values()]) {
        if (job === uncertain?.owner || active.has(job.id) || waiting.get(job.id) !== job) continue;
        settle(job, await job.run());
        if (unknown || reloadRequired) break;
      }
      return !reloadRequired && !needsRevalidation() && !unknown && !waiting.size && !active.size && !unavailable;
    })().finally(() => {
      retrying = null;
    }));

  /** @param {string} id @param {SaveJob} save */
  const keepAsync = async (id, save) => {
    const job = jobFor(id, save);
    if (reviewing || reloadRequired) {
      // Nothing runs any more, but this change is still unsaved memory: keep it visible to recovery export.
      for (const prior of [active.get(id), waiting.get(id)]) if (prior) prior.cancelled = true;
      active.delete(id);
      waiting.set(id, job);
      notify();
      return "failed";
    }
    const prior = active.get(id);
    if (prior && running?.owner !== prior && unknown?.owner !== prior) {
      prior.cancelled = true;
      release(prior.intent);
    }
    const pending = waiting.get(id);
    if (pending && unknown?.owner !== pending) {
      pending.cancelled = true;
      release(pending.intent);
    }
    waiting.delete(id);
    active.set(id, job);
    notify();
    const result = await job.run();
    if (active.get(id) === job) {
      active.delete(id);
      settle(job, result);
      if (result === "ok" && waiting.size && !conflicts.size && !unknown && !reloadRequired && !needsRevalidation())
        queueMicrotask(() => void retry());
    }
    return result;
  };

  /** @param {string} id */
  const pending = id => waiting.has(id) || active.has(id) || unknown?.owner?.id === id;
  /** @param {string} id */
  const drop = id => {
    for (const job of [waiting.get(id), active.get(id), running?.owner, unknown?.owner])
      if (job?.id === id) {
        job.cancelled = true;
        if (job !== running?.owner && job !== unknown?.owner) release(job.intent);
      }
    waiting.delete(id);
    active.delete(id);
    conflicts.delete(id);
    notify();
  };

  return {
    kind: /** @type {const} */ ("idb"),
    tab,
    read,
    text,
    note: (/** @type {string} */ key, /** @type {string | null} */ raw) => note(key, raw),
    seen: (/** @type {string} */ key) => seen.get(key)?.text,
    changed: (/** @type {string} */ key) => text(key) !== seen.get(key)?.text,
    revision: () => display.rev,
    keys: () => (planning?.head ?? display).keys,
    get display() {
      return display;
    },
    get reviewing() {
      return reviewing;
    },
    get canReview() {
      return (
        failure === "evidence-full" &&
        !reloadRequired &&
        !unavailable &&
        !needsRevalidation() &&
        !unknown &&
        !running &&
        !busy &&
        !active.size &&
        !conflicts.size &&
        !retrying
      );
    },
    pauseForReview() {
      if (!this.canReview) fail("conflict");
      reviewing = true;
    },
    holdAuthority() {
      reloadRequired = true;
      reloadCause = "authority";
      notify();
    },
    get confirmedAt() {
      return confirmedAt;
    },
    recoveryMemory() {
      const tracked = new Set([running, unknown, ...[...waiting.values(), ...active.values()].map(job => job.intent)]);
      return {
        protectedRaw: unsafe.map(entry => ({ ...entry })),
        operations: [...tracked].flatMap(intent =>
          intent?.operation
            ? [{ id: intent.operation.id, key: intent.owner?.id ?? null, state: intent.operation.state }]
            : []
        ),
      };
    },
    refresh,
    requireRevalidation,
    /** @param {Authority} connection */
    async replaceAuthority(connection) {
      await enqueue(async () => {
        publish(connection.display);
        authority = connection;
        unavailable = false;
      });
      if (retrying) await retrying;
      if (unknown) await retry();
      notify();
    },
    transaction,
    keep: () => fail("async-required"),
    commit: () => fail("legacy-only"),
    recover: () => fail("legacy-only"),
    previewRecovery: () => fail("legacy-only"),
    quarantine,
    /** @param {string} key @param {string} raw @param {string} reason */
    protect(key, raw, reason) {
      if (planning) quarantine(key, raw, reason);
      else if (!unsafe.some(h => h.key === key && h.text === raw)) unsafe.push({ key, text: raw, reason });
    },
    keepAsync,
    retry,
    pending,
    get inTransaction() {
      return planning !== null;
    },
    unconfirmed: (/** @type {string} */ id) => unknown?.owner?.id === id,
    get held() {
      return reviewing || reloadRequired || needsRevalidation() || unknown !== null;
    },
    get recovery() {
      return reloadRequired ? "reload-required" : unknown && !unknown.owner ? "unconfirmed" : null;
    },
    /**
     * Read-only account of what the facade already knows, for display only. It grants no permission: writes are still
     * decided by `held`, `retry` and the guards. `cause` comes from typed error codes, never from message text.
     */
    get detail() {
      return Object.freeze({
        unconfirmed: unknown !== null,
        reload: reloadRequired ? reloadCause : null,
        revalidating: needsRevalidation(),
        cause: unavailable ? /** @type {const} */ ("unavailable") : failure,
      });
    },
    /** Result of the latest retry()'s confirmation of an unknown job (null when there was none). Display only. */
    get confirmation() {
      return confirmation && Object.freeze({ ...confirmation });
    },
    get waitingIds() {
      return [...new Set([...waiting.keys(), ...active.keys(), ...(unknown?.owner ? [unknown.owner.id] : [])])];
    },
    drop,
    /** @param {string} id @param {SaveJob} save */
    markConflict(id, save) {
      conflicts.add(id);
      if (!pending(id)) waiting.set(id, jobFor(id, save));
      notify();
    },
    resolve() {
      const id = conflicts.values().next().value;
      if (id !== undefined) drop(id);
    },
    get conflictId() {
      return conflicts.values().next().value ?? null;
    },
    get quarantined() {
      return added;
    },
    onQuarantined(/** @type {() => void} */ listener) {
      onQuarantined = listener;
    },
    get status() {
      return status();
    },
    /** @param {(status: SaveStatus) => void} fn */
    onStatus(fn) {
      listeners.add(fn);
    },
  };
}

/** @typedef {import("./store.js").Store | ReturnType<typeof createIdbStore>} SessionStore */
