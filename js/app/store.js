// 저장 세션(S04): 이 탭이 저장소에 쓰는 길을 한 곳에 모은다. 계약은 docs/UX_SESSION_HANDOFF.md "S04 — 채택한 계약".
//
// - 상태: clean(다 저장함) · dirty(전환이 차례를 기다리는 중) · failed(저장소가 거절함 — 메모리의 진행은 그대로이고 다시 저장할 수 있다)
//   · conflict(이 탭이 쓰던 판 칸을 다른 탭이 바꿨다 — 덮어쓰지 않고 사용자가 고를 때까지 멈춘다)
// - 읽기 revision: 키마다 이 탭이 마지막으로 읽거나 쓴 글자(seen). 판 칸은 저장소 글자가 seen과 같을 때만 고쳐 쓴다(guard).
//   sudoku.rev = { n, tab }은 이 세션을 거친 쓰기마다 n이 1 늘고(쓴 탭), 저널이 아직 유효한지(그 뒤에 다른 쓰기가 없었는지) 가린다
// - 여러 키 쓰기: 저널(바꿀 글자·예상 revision)을 먼저 쓰고, 키를 쓰고, revision을 올리고, 저널을 지운다.
//   쓰다가 거절되면 쓴 키를 되돌리고 실패를 돌려준다. 강제 종료로 저널이 남으면 다음 쓰기·다음 시작이 끝까지 다시 쓴다(멱등)
// - 직렬화: Web Locks가 있으면 앱의 저장과 저널 복구를 탭 사이에서 하나씩 돌린다. 없거나 거절되면 best-effort다.
import { KEYS, parseStored } from "./storage.js";

/** @typedef {import("./storage.js").ReadResult} ReadResult */
/** @typedef {"ok" | "failed" | "conflict"} WriteResult */
/** @typedef {"clean" | "dirty" | "failed" | "conflict"} SaveStatus */
/** @typedef {{ n: number, tab: string }} Revision */
/**
 * @template T
 * @typedef {{ result: WriteResult, value: T | null, revision?: Revision, recovered?: boolean }} TransactionResult
 */
/**
 * Synchronous settlement for a direct IDB transaction whose original result is current.
 * Return false if the local transition could not finish, or reload-required if it ended the session.
 * @template T
 * @typedef {(value: T | null) => boolean | "reload-required"} SettleTransition
 */
/** @typedef {<T>(plan: Plan<T>, settle?: SettleTransition<T>) => Promise<TransactionResult<T>>} Transaction */
/** @typedef {(transact: Transaction) => WriteResult | Promise<WriteResult>} SaveJob */
/** @typedef {Pick<Storage, "getItem" | "setItem" | "removeItem">} Area */
/**
 * 협력 문서(writeLease)만 signal을 넘긴다(navigator.locks의 옵션 형태). 공개 store는 두 인자 형태만 쓴다
 * @typedef {{ request: ((name: string, callback: () => unknown) => Promise<unknown>) &
 *   ((name: string, options: { signal: AbortSignal }, callback: () => unknown) => Promise<unknown>) }} Locks
 */
/**
 * 전환 계획: 저장소의 지금 값을 읽어 쓸 값을 정한다. null이면 아무것도 쓰지 않는다
 * @template T
 * @typedef {(read: (key: string) => ReadResult) => { writes: Record<string, unknown>, guard?: string[], mergeUnreadable?: unknown[], value: T } | null} Plan
 */

export const LOCK_NAME = "sudoku.storage";
/** 따로 남기는 읽지 못한 원문 수(오래된 것부터 버린다) */
export const UNREADABLE_KEEP = 20;

/** @param {unknown[]} entries */
export const mergeUnreadable = entries => {
  const byText = new Map();
  for (const entry of entries) {
    const record = /** @type {{ key?: unknown, text?: unknown } | null} */ (entry);
    const id =
      typeof record?.key === "string" && typeof record.text === "string"
        ? JSON.stringify([record.key, record.text])
        : "value:" + JSON.stringify(entry);
    byText.delete(id);
    byText.set(id, entry);
  }
  return [...byText.values()].slice(-UNREADABLE_KEEP);
};

/** @param {unknown} r @returns {r is Revision} */
export const isRevision = r =>
  Boolean(r) &&
  typeof r === "object" &&
  Number.isInteger(/** @type {Revision} */ (r).n) &&
  /** @type {Revision} */ (r).n >= 0 &&
  typeof (/** @type {Revision} */ (r).tab) === "string";

/** @param {Revision} a @param {Revision} b */
export const sameRevision = (a, b) => a.n === b.n && a.tab === b.tab;

/** @param {unknown} j @returns {j is { expect: Revision, next: Revision, writes: Record<string, string | null> }} */
export const isJournal = j => {
  if (!j || typeof j !== "object") return false;
  const o = /** @type {Record<string, any>} */ (j);
  return (
    isRevision(o.expect) &&
    isRevision(o.next) &&
    Boolean(o.writes) &&
    typeof o.writes === "object" &&
    Object.values(o.writes).every(v => v === null || typeof v === "string")
  );
};

/**
 * @param {{ area: Area | null, locks?: Locks | null, tab: string, writeLease?: AbortSignal, owns?: () => Promise<boolean> }} o
 *   area: localStorage(막혔으면 null) · locks: navigator.locks(없으면 null) · tab: 이 탭의 ID ·
 *   owns: 협력 문서가 지금도 저장 탭 잠금의 보유자인가(SAVE-02 — 빼앗긴 것을 늦게 알 수 있어 저장 잠금 안, 쓰기 직전에 묻는다)
 */
export const createStore = ({ area, locks = null, tab, writeLease, owns }) => {
  // A participating legacy session may never use the pre-transition best-effort fallback.
  const canWrite = () => !writeLease?.aborted;
  /** 키마다 이 탭이 마지막으로 읽거나 쓴 글자 @type {Map<string, string | null>} */
  const seen = new Map();
  /** 저장소가 거절했거나(failed) 다른 탭과 부딪혀(conflict) 아직 못 한 저장. 같은 id의 새 일이 앞의 일을 대신한다 */
  /** @type {Map<string, SaveJob>} */
  const waiting = new Map();
  /** 같은 키에 새 저장이 들어오면 앞서 대기한 저장의 결과를 무시한다 */
  /** @type {Map<string, (transact: Transaction) => Promise<WriteResult>>} */
  const active = new Map();
  /** 다른 탭과 부딪힌 저장의 id */
  const conflicts = new Set();
  /** 차례를 기다리는 전환 수 */
  let busy = 0;
  /** 다시 쓰지 못한 저널(저장소가 거절) — 읽을 때 이 글자를 먼저 본다 */
  let stuck = /** @type {Record<string, string | null> | null} */ (null);
  /** 따로 남기지 못한 읽지 못한 원문(키 전체 또는 보관함 원소 하나): 남기기 전에는 그 키를 덮어쓰지 않는다 */
  /** @type {{ key: string, text: string, reason: string }[]} */
  let unsafe = [];
  /** @type {Set<(status: SaveStatus) => void>} */
  const listeners = new Set();
  /** @type {SaveStatus} */
  let last = "clean";
  /** 이 탭이 새로 따로 남긴 읽지 못한 원문 수 */
  let added = 0;

  /** @param {string} key */
  const raw = key => {
    try {
      return area ? area.getItem(key) : null;
    } catch {
      return null;
    }
  };
  /** @param {string} key @param {string | null} text */
  const put = (key, text) => {
    if (!area || !canWrite()) return false;
    try {
      if (text === null) area.removeItem(key);
      else area.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  };
  /** @returns {Revision} */
  const revision = () => {
    const r = parseStored(raw(KEYS.rev));
    return isRevision(r.value) ? { n: r.value.n, tab: r.value.tab } : { n: 0, tab: "" };
  };
  /**
   * @param {string} key
   * @returns {ReadResult}
   */
  const read = key => {
    if (!area) return { state: "denied", value: null, text: null };
    if (stuck && Object.hasOwn(stuck, key)) return parseStored(stuck[key]);
    try {
      return parseStored(area.getItem(key));
    } catch {
      return { state: "denied", value: null, text: null };
    }
  };

  /**
   * 읽지 못한 원문을 sudoku.unreadable에 따로 남긴다(같은 키·같은 글자는 한 번)
   * @param {string} key @param {string} text @param {string} reason
   * @returns {boolean} 남겼는가(이미 있으면 true)
   */
  const quarantine = (key, text, reason) => {
    if (!canWrite()) return false;
    const stored = parseStored(raw(KEYS.unreadable));
    const list = Array.isArray(stored.value) ? stored.value : [];
    if (list.some(e => e && e.key === key && e.text === text)) return true;
    if (stored.state === "corrupt" && stored.text !== null)
      list.push({ key: KEYS.unreadable, reason: "json", text: stored.text });
    if (!put(KEYS.unreadable, JSON.stringify([...list, { key, reason, text }].slice(-UNREADABLE_KEEP)))) return false;
    added++;
    return true;
  };

  /**
   * 남은 저널을 끝까지 다시 쓴다(같은 글자를 다시 쓰므로 몇 번이어도 같다).
   * 저널 뒤에 다른 쓰기가 있었으면(revision이 예상과 다르면) 낡은 저널이므로 따로 남기고 지운다
   * @returns {boolean} 남은 저널이 없는가
   */
  const recover = () => {
    if (!canWrite()) return false;
    const entry = read(KEYS.journal);
    if (entry.state === "denied") return false;
    const text = entry.text;
    if (text === null) {
      stuck = null;
      return true;
    }
    const j = parseStored(text).value;
    const now = revision();
    if (!isJournal(j) || !(sameRevision(now, j.expect) || sameRevision(now, j.next))) {
      if (!quarantine(KEYS.journal, text, "journal") || !put(KEYS.journal, null)) return false;
      stuck = null;
      return true;
    }
    if (sameRevision(now, j.next)) {
      stuck = null;
      return put(KEYS.journal, null);
    }
    for (const [key, value] of Object.entries(j.writes)) {
      if (!put(key, value)) {
        stuck = j.writes;
        return false;
      }
    }
    stuck = null;
    return put(KEYS.rev, JSON.stringify(j.next)) && put(KEYS.journal, null);
  };

  /**
   * 따로 남기지 못한 원문을 다시 남겨 본다. 그 원문이 저장소에서 이미 사라졌으면(다른 탭이 바꿨다) 더 지킬 것이 없다
   * @param {string[]} keys @returns {boolean} 그 키들을 써도 되는가
   */
  const safeToWrite = keys => {
    unsafe = unsafe.filter(hold => {
      if (!keys.includes(hold.key)) return true;
      const r = read(hold.key);
      if (r.state === "denied") return true;
      if (r.text !== hold.text && !(Array.isArray(r.value) && r.value.some(v => JSON.stringify(v) === hold.text)))
        return false;
      return !quarantine(hold.key, hold.text, hold.reason);
    });
    return !unsafe.some(hold => keys.includes(hold.key));
  };

  /**
   * 키들을 한 번에 쓴다(값 null은 지우기). 둘 이상이면 저널을 먼저 쓰고, 하나라도 거절되면 쓴 키를 되돌린다.
   * guard의 키는 저장소 글자가 이 탭의 seen과 같아야 한다(다르면 아무것도 쓰지 않고 "conflict")
   * @param {Record<string, unknown>} writes
   * @param {{ guard?: string[] }} [o]
   * @returns {WriteResult}
   */
  const commit = (writes, { guard = [] } = {}) => {
    const keys = Object.keys(writes);
    if (!area || !safeToWrite(keys)) return "failed";
    const previous = new Map();
    for (const key of new Set([...keys, ...guard])) {
      const r = read(key);
      if (r.state === "denied") return "failed";
      previous.set(key, r.text);
    }
    for (const key of guard) if (previous.get(key) !== seen.get(key)) return "conflict";
    /** @type {Record<string, string | null>} */
    const texts = {};
    for (const key of keys) texts[key] = writes[key] === null ? null : JSON.stringify(writes[key]);
    const before = keys.map(key => /** @type {const} */ ([key, previous.get(key)]));
    if (before.every(([key, text]) => text === texts[key])) {
      for (const key of keys) seen.set(key, texts[key]);
      return "ok";
    }
    if (read(KEYS.rev).state === "denied") return "failed";
    const expect = revision();
    const next = { n: expect.n + 1, tab };
    const journaled = keys.length > 1;
    if (journaled && !put(KEYS.journal, JSON.stringify({ expect, next, writes: texts }))) return "failed";
    let written = 0;
    while (written < keys.length && put(keys[written], texts[keys[written]])) written++;
    if (written !== keys.length || !put(KEYS.rev, JSON.stringify(next))) {
      let undone = true;
      for (const [key, text] of before.slice(0, written).reverse()) if (!put(key, text)) undone = false;
      if (journaled && undone && !put(KEYS.journal, null))
        put(KEYS.journal, JSON.stringify({ expect, next: expect, writes: Object.fromEntries(before) }));
      return "failed";
    }
    // revision까지 남았으면 전환은 커밋됐다. 다음 복구는 이 저널을 지우기만 한다.
    if (journaled) put(KEYS.journal, null);
    for (const key of keys) seen.set(key, texts[key]);
    return "ok";
  };

  /** @returns {SaveStatus} */
  const status = () => {
    if (!canWrite()) return "failed";
    return conflicts.size ? "conflict" : waiting.size || !area ? "failed" : busy || active.size ? "dirty" : "clean";
  };
  const notify = () => {
    const now = status();
    if (now === last) return;
    last = now;
    for (const fn of listeners) fn(now);
  };
  writeLease?.addEventListener("abort", notify, { once: true });

  /**
   * 전환: Web Locks 안에서(없으면 바로) 저장소의 지금 값으로 계획을 세우고 한 번에 쓴다.
   * @template T
   * @param {Plan<T>} plan
   * @returns {Promise<TransactionResult<T>>}
   */
  const transaction = plan => {
    const job = () => {
      try {
        if (!area || !recover()) return { result: /** @type {WriteResult} */ ("failed"), value: null };
        const p = plan(read);
        if (!p) return { result: /** @type {WriteResult} */ ("ok"), value: null };
        return { result: commit(p.writes, { guard: p.guard }), value: p.value };
      } catch {
        return { result: /** @type {WriteResult} */ ("failed"), value: null };
      }
    };
    busy++;
    notify();
    /** @type {Promise<{ result: WriteResult, value: T | null }>} */
    let run;
    const refused = () => ({ result: /** @type {WriteResult} */ ("failed"), value: null });
    const onLockFailure = () => (writeLease ? refused() : job());
    const owned = owns ? async () => ((await owns().catch(() => false)) ? job() : refused()) : job;
    try {
      // 협력 문서(writeLease): 권한을 거둔 뒤에는 잠금을 요청하지도, 기다리던 요청을 이어가지도 않는다(signal). 거둔 문서가 쓰지도 못할 잠금을
      // 쥔 채 BFCache에 얼면 다른 탭의 저장이 그 잠금을 기다린다(SAVE-01D4 D4-3 — Chromium은 그 문서를 BFCache에서 내쫓는다). 공개 store는 그대로다
      run = locks
        ? /** @type {Promise<any>} */ (
            writeLease ? locks.request(LOCK_NAME, { signal: writeLease }, owned) : locks.request(LOCK_NAME, job)
          ).catch(onLockFailure)
        : Promise.resolve(onLockFailure());
    } catch {
      run = Promise.resolve(onLockFailure());
    }
    return run.then(out => {
      busy--;
      notify();
      return out;
    });
  };

  /** @param {string} id @param {SaveJob} job @param {WriteResult} result */
  const settle = (id, job, result) => {
    if (result === "ok") {
      waiting.delete(id);
      conflicts.delete(id);
    } else waiting.set(id, job);
    if (result === "conflict") conflicts.add(id);
    notify();
    return result;
  };
  let retrying = false;
  /** 기다리던 저장을 모두 다시 한다(충돌 중인 것은 그대로 부딪힌다) @returns {Promise<boolean>} 모두 저장했는가 */
  const retry = async () => {
    if (retrying) return waiting.size === 0;
    retrying = true;
    try {
      for (const [id, job] of [...waiting]) {
        if (active.has(id) || waiting.get(id) !== job) continue;
        const result = await job(transaction);
        if (!active.has(id) && waiting.get(id) === job) settle(id, job, result);
      }
    } finally {
      retrying = false;
    }
    return waiting.size === 0;
  };

  /**
   * 다시 할 수 있는 저장(판 칸·설정·완료 기록). 거절되면 기억했다가 retry()나 다음 성공한 저장 뒤에 다시 한다
   * @param {string} id 같은 id의 새 일이 앞의 일을 대신한다
   * @param {() => WriteResult} job
   * @returns {WriteResult}
   */
  const keep = (id, job) => {
    const result = settle(id, job, job());
    if (result === "ok" && waiting.size && !conflicts.size) queueMicrotask(() => void retry());
    return result;
  };
  /**
   * keep의 전환판(완료 기록처럼 Web Locks 안에서 해야 하는 일)
   * @param {string} id @param {(transact: Transaction) => Promise<WriteResult>} job
   */
  const keepAsync = async (id, job) => {
    active.set(id, job);
    const result = await job(transaction);
    if (active.get(id) === job) {
      active.delete(id);
      if (settle(id, job, result) === "ok" && waiting.size && !conflicts.size) queueMicrotask(() => void retry());
    }
    return result;
  };

  return {
    kind: /** @type {const} */ ("legacy"),
    tab,
    read,
    /** 저널 복구와 쓰기를 직접 실행한다. 잠금 없는 저장 단위 테스트에서도 쓴다. */
    commit: (/** @type {Record<string, unknown>} */ writes, /** @type {{ guard?: string[] }} */ options = {}) =>
      recover() ? commit(writes, options) : "failed",
    transaction,
    keep,
    keepAsync,
    retry,
    recover,
    /** 시작할 때 복구가 잠금을 기다리는 동안도 한 전환의 값을 함께 읽는다. */
    previewRecovery() {
      const j = parseStored(raw(KEYS.journal)).value;
      if (isJournal(j) && sameRevision(revision(), j.expect) && !sameRevision(j.expect, j.next)) stuck = j.writes;
    },
    quarantine,
    /**
     * 읽지 못한(일부만 읽힌) 원문을 따로 남긴다. 남기지 못하면 남길 때까지 그 키를 덮어쓰지 않는다
     * @param {string} key @param {string} text 키 전체 또는 그 안의 원소 하나의 원문 @param {string} reason
     * @param {{ defer?: boolean }} [options]
     */
    protect(key, text, reason, { defer = false } = {}) {
      if ((defer || !quarantine(key, text, reason)) && !unsafe.some(h => h.key === key && h.text === text))
        unsafe.push({ key, text, reason });
    },
    /** 저장소의 지금 글자 @param {string} key */
    text: raw,
    /** 이 탭이 그 키의 지금 글자를 읽었다(판 칸 guard의 기준) @param {string} key @param {string | null} text */
    note(key, text) {
      seen.set(key, text);
    },
    /** 이 탭이 마지막으로 읽거나 쓴 글자 @param {string} key */
    seen: (/** @type {string} */ key) => seen.get(key),
    revision,
    /** @param {string} id */
    pending: id => waiting.has(id) || active.has(id),
    /** 기다리는 저장의 id들 */
    get waitingIds() {
      return [...new Set([...waiting.keys(), ...active.keys()])];
    },
    /** 그 저장을 더 기다리지 않는다(사용자가 다른 쪽을 골랐다) @param {string} id */
    drop(id) {
      waiting.delete(id);
      active.delete(id);
      conflicts.delete(id);
      notify();
    },
    /** 다른 탭과 부딪혔다(판 칸이 바뀐 것을 먼저 알아챘다) @param {string} id @param {SaveJob} job */
    markConflict(id, job) {
      settle(id, job, "conflict");
    },
    /** 충돌을 풀었다(사용자가 이 탭의 판을 다시 쓰기로 했다) */
    resolve() {
      const id = conflicts.values().next().value;
      if (id !== undefined) {
        waiting.delete(id);
        conflicts.delete(id);
      }
      notify();
    },
    get conflictId() {
      return conflicts.values().next().value ?? null;
    },
    /** 이 탭이 새로 따로 남긴 읽지 못한 원문 수 */
    get quarantined() {
      return added;
    },
    get status() {
      return status();
    },
    /** @param {(status: SaveStatus) => void} fn */
    onStatus(fn) {
      listeners.add(fn);
    },
  };
};

/** @typedef {ReturnType<typeof createStore>} Store */
