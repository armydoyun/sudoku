/* global document, IDBDatabase, IDBObjectStore, IDBFactory, Storage, localStorage, requestAnimationFrame, window */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { productStartupSource } from "../tests/browser/helpers/save-product.mjs";

// Every edit is applied only to a response served to this measurement context.
const patches = {
  "js/ui/game.js": [
    [
      'document.addEventListener("keydown", onKey);',
      'document.addEventListener("keydown", event => window.d2.key(event, onKey));',
    ],
  ],
  "js/app/store.js": [
    ["const p = plan(read);", "const p = plan(read);\n        window.d2.plan(p);"],
    ["    active.set(id, job);", "    window.d2.queue(waiting.has(id));\n    active.set(id, job);"],
  ],
  "js/app/idb-store.js": [
    ["const p = plan(read);", "const p = plan(read);\n        window.d2.plan(p);"],
    [
      "      prior.cancelled = true;\n      release(prior.intent);",
      '      window.d2.mark("replace-active");\n      prior.cancelled = true;\n      release(prior.intent);',
    ],
    [
      "      pending.cancelled = true;\n      release(pending.intent);",
      '      window.d2.mark("replace-waiting");\n      pending.cancelled = true;\n      release(pending.intent);',
    ],
    [
      "    waiting.delete(id);\n    active.set(id, job);",
      "    window.d2.queue(waiting.has(id));\n    waiting.delete(id);\n    active.set(id, job);",
    ],
    [
      "if (owner?.cancelled && unknown !== intent) {",
      'if (owner?.cancelled && unknown !== intent) {\n              window.d2.mark("cancel-before-run");',
    ],
    [
      "if (owner?.cancelled) return null;",
      'if (owner?.cancelled) { window.d2.mark("cancel-before-plan"); return null; }',
    ],
  ],
  "js/app/save-authority.js": [
    ["    garbage.add(id);", '    window.d2.mark("discard");\n    garbage.add(id);'],
    [
      "    flushTimer = setTimeout(() => void flush().catch(() => {}), cleanupDelay);",
      '    flushTimer = setTimeout(() => { window.d2.mark("flush"); void flush().catch(() => {}); }, cleanupDelay);',
    ],
  ],
};

export async function routeD2(context, idb) {
  const main = idb
    ? (await productStartupSource({ recovery: true })).replace(
        "started = window.testStartup = await startSave(options);",
        "window.d2.boot.authorityStart = performance.now(); started = window.testStartup = await startSave(options); window.d2.boot.authorityEnd = performance.now();"
      )
    : await readFile(new URL("../js/main.js", import.meta.url), "utf8");
  await context.route("**/js/main.js", route =>
    route.fulfill({
      contentType: "text/javascript",
      body: main + "\nwindow.d2.attach(store, session);\n",
    })
  );
  for (const [name, edits] of Object.entries(patches)) {
    let source = await readFile(new URL("../" + name, import.meta.url), "utf8");
    for (const [before, after] of edits) {
      assert.equal(source.split(before).length, 2, name + " " + before);
      source = source.replace(before, after);
    }
    const body = source;
    await context.route("**/" + name, route => route.fulfill({ contentType: "text/javascript", body }));
  }
}

export function installD2({ bytes, seedData, blankUrl }) {
  const now = () => performance.now();
  const encoder = new TextEncoder();
  const size = value => encoder.encode(value).length;
  if (window.location.pathname === blankUrl) {
    for (const [key, text] of Object.entries(seedData)) localStorage.setItem(key, text);
    return;
  }

  let sample;
  const boot = { opens: 0, tx: [], writes: [] };
  const vis = [];
  const tasks = [];
  const rows = name => (sample ?? boot)[name];
  const mark = (name, value) => sample?.marks.push({ name, value, at: now() });
  const visibility = () => vis.push({ value: document.visibilityState, at: now() });
  visibility();
  document.addEventListener("visibilitychange", visibility);
  if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) tasks.push([entry.startTime, entry.duration]);
    }).observe({ entryTypes: ["longtask"] });
  }

  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    boot.opens++;
    mark("idb-open");
    return open.apply(this, args);
  };
  const txs = new WeakMap();
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    const entry = { at: now(), mode: tx.mode, durability: tx.durability, writes: [] };
    rows("tx").push(entry);
    txs.set(tx, entry);
    for (const state of ["complete", "abort"])
      tx.addEventListener(state, () => Object.assign(entry, { state, end: now() }), { once: true });
    return tx;
  };

  for (const method of ["put", "delete"]) {
    const original = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function (value, key) {
      const entry = txs.get(this.transaction);
      if (entry) {
        const at = now();
        const name = String(method === "put" ? key : value);
        const intent = name.startsWith("intent:");
        const record = {
          at,
          method,
          key: intent ? "intent" : name,
          state: method === "put" && intent ? value.state : undefined,
          bytes: bytes && method === "put" ? size(JSON.stringify(value)) : undefined,
        };
        record.probeMs = now() - at;
        entry.writes.push(record);
      }
      return original.apply(this, arguments);
    };
  }

  for (const method of ["setItem", "removeItem"]) {
    const original = Storage.prototype[method];
    Storage.prototype[method] = function (key, value) {
      if (this === localStorage && key.startsWith("sudoku.")) {
        const at = now();
        const count = bytes && method === "setItem" ? size(value) : undefined;
        const probeMs = now() - at;
        try {
          return original.apply(this, arguments);
        } finally {
          rows("writes").push({ method, key, at, end: now(), bytes: count, probeMs });
        }
      }
      return original.apply(this, arguments);
    };
  }

  const probe = {
    boot,
    now,
    mark,
    queue: waiting => mark("register", { waiting }),
    plan(p) {
      if (!sample) return;
      const at = now();
      const values = p
        ? Object.entries(p.writes).map(([key, value]) => [key, bytes ? size(JSON.stringify(value) ?? "") : null])
        : [];
      mark("plan", { values, returned: Boolean(p), probeMs: now() - at });
    },
    key(event, callback) {
      const active = sample;
      if (!active) return callback(event);
      const started = now();
      const input = {
        at: started,
        eventAt: event.timeStamp,
        key: event.key,
        trusted: event.isTrusted,
        visible: document.visibilityState,
      };
      active.inputs.push(input);
      requestAnimationFrame(() => {
        input.raf = now();
        requestAnimationFrame(() => {
          input.following = now();
        });
      });
      try {
        return callback(event);
      } finally {
        input.end = now();
      }
    },
    attach(store, session) {
      probe.store = store;
      probe.session = session;
      boot.ready = now();
      boot.kind = store.kind;
      window.addEventListener("pagehide", event => {
        if (!sample?.captureOnLeave) return;
        console.debug(
          "d2-leaving " +
            JSON.stringify({
              ...sample,
              actionEnd: now(),
              status: store.status,
              pagehide: { trusted: event.isTrusted, persisted: event.persisted },
            })
        );
      });
      store.onStatus(status => mark("status", status));
      for (const method of ["keepAsync", "keep", "transaction"]) {
        const original = store[method];
        if (!original) continue;
        store[method] = (...args) => {
          const entry = sample && {
            at: now(),
            method,
            key: method === "transaction" ? undefined : args[0],
          };
          if (entry) sample.calls.push(entry);
          const out = original(...args);
          if (entry) {
            const done = result => Object.assign(entry, { end: now(), result: result?.result ?? result });
            if (out?.then) void out.then(done, () => done("rejected"));
            else done(out);
          }
          return out;
        };
      }
    },
    synthetic(keys) {
      for (const key of keys)
        document.activeElement.dispatchEvent(
          new window.KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key,
            code: key === "Delete" ? key : "Digit" + key,
          })
        );
    },
    arm(label, captureOnLeave = false) {
      sample = {
        label,
        captureOnLeave,
        start: now(),
        visible: document.visibilityState,
        inputs: [],
        marks: [],
        calls: [],
        tx: [],
        writes: [],
      };
    },
    async finish({ wait = 0, frames = true } = {}) {
      const current = sample;
      current.actionEnd = current.inputs.at(-1)?.end ?? now();
      const minEnd = now() + wait;
      const deadline = now() + 2500 + wait;
      const pending = () => current.calls.some(x => x.end === undefined) || current.tx.some(x => x.end === undefined);
      const missingFrame = () => frames && current.visible === "visible" && current.inputs.some(x => !x.following);
      while (now() < deadline && (now() < minEnd || pending() || missingFrame() || probe.store.status === "dirty"))
        await new Promise(resolve => setTimeout(resolve, 8));
      // Allow the already scheduled discard timer and PerformanceObserver delivery to be observed.
      if (current.calls.length || current.tx.length) await new Promise(resolve => setTimeout(resolve, 30));
      current.pending = pending() || probe.store.status === "dirty";
      current.status = probe.store.status;
      current.visibility = vis.filter(x => x.at >= current.start);
      current.longTasks = tasks.filter(([at, duration]) => at < now() && at + duration >= current.start);
      sample = undefined;
      return current;
    },
  };
  window.d2 = probe;
}
