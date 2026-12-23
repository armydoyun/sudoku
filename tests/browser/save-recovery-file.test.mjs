import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";
import { useProductStartup } from "./helpers/save-product.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

async function lab(t) {
  const context = await browser.newContext({ acceptDownloads: true });
  t.after(() => context.close());
  return tab(context);
}

async function tab(context) {
  const page = await context.newPage();
  await page.route("**/d1-lab.html", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Recovery fixture</title>" })
  );
  await page.goto(server.origin + "/d1-lab.html");
  await page.evaluate(async () => {
    window.d1 = await import("/tests/browser/helpers/recovery-d1.mjs");
    window.recovery = await import("/js/app/save-recovery.js");
  });
  return page;
}

async function actualDownload(page, action) {
  const [download, result] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    page.evaluate(action),
  ]);
  assert.deepEqual(result, { requested: true });
  assert.equal(await download.failure(), null);
  const bytes = await readFile(await download.path());
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  assert.deepEqual(bytes, Buffer.from(text, "utf8"));
  const file = readRecoveryFile(text);
  assert.ok(file, "the separate file reader validates the downloaded bytes");
  assert.equal(download.suggestedFilename(), "sudoku-recovery-" + file.capturedAt.replaceAll(":", "-") + ".json");
  return { file, text, bytes };
}

const verify = file => assert.deepEqual(readRecoveryFile(JSON.stringify(file)), file);

test("live product session downloads independently without banking time, stamping its Game, or writing", async t => {
  const peer = await lab(t);
  const built = { ...serializeGame(createGame(42, "easy")), attemptId: "d1-running", elapsed: 1200 };
  await peer.evaluate(game => window.d1.seed({ "sudoku.current": " " + JSON.stringify(game) + "\n" }), built);
  const page = await peer.context().newPage();
  await page.addInitScript(() => {
    window.d1Now = 0;
    Object.defineProperty(performance, "now", { value: () => window.d1Now });
  });
  await useProductStartup(page, { recovery: true });
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testStartup?.store.status === "clean" && window.testRecoveryDownload);
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  await page.locator("#continue-game").click();
  await page.waitForFunction(
    () => document.body.dataset.screen === "play" && window.testStartup.store.status === "clean"
  );

  // Continuing can settle before its scheduled evidence cleanup has committed.
  const disk = await peer.evaluate(async () => {
    const limit = performance.now() + 5000;
    do {
      const snapshot = await window.d1.state();
      if (snapshot.records[0].every(key => !key.startsWith("intent:"))) return snapshot;
      await new Promise(resolve => setTimeout(resolve, 20));
    } while (performance.now() < limit);
    throw new Error("Opening the game left evidence cleanup outstanding before the recovery test");
  });
  const before = await page.evaluate(async () => {
    const { audit } = await import("/tests/browser/helpers/recovery-d1.mjs");
    const originalTimer = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) => (ms === 600 ? 0 : originalTimer(fn, ms, ...args));
    window.d1StopAudit = audit();
    window.d1Now += 4200;
    const game = window.testSaveSession.saved();
    const view = JSON.stringify(game.view);
    document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true })
    );
    return { elapsed: game.elapsed, view, state: window.testSaveSession.memoryRecovery() };
  });
  const first = await actualDownload(page, () => window.testRecoveryDownload());
  const second = await actualDownload(page, () => window.testRecoveryDownload());
  const after = await page.evaluate(() => {
    const game = window.testSaveSession.saved();
    return {
      elapsed: game.elapsed,
      view: JSON.stringify(game.view),
      state: window.testSaveSession.memoryRecovery(),
      calls: window.d1StopAudit(),
    };
  });
  assert.deepEqual(after, {
    ...before,
    calls: {
      modes: ["readonly", "readonly"],
      writes: [],
      opens: [
        ["sudoku.save", 1],
        ["sudoku.save", 1],
      ],
    },
  });
  for (const { file } of [first, second]) {
    assert.equal(file.lastConfirmedHead.verification, "confirmed");
    assert.equal(file.observedHead.verification, "structural-only");
    assert.deepEqual(file.lastConfirmedHead.data, file.observedHead.data);
    assert.equal(file.memory.data.screen.game.elapsed, before.elapsed + 4200);
    assert.notDeepEqual(file.memory.data.screen.game.view, JSON.parse(before.view ?? "null"));
    assert.equal(file.memory.data.screen.courseStep, null);
  }
  assert.deepEqual(await peer.evaluate(() => window.d1.state()), disk);
});

test("held startup downloads exact distinct migration, LS and marker strings", async t => {
  const page = await lab(t);
  const original = {
    "sudoku.settings": ' \r\n {"scheme":"dark","note":"한글 🧩 \\u2028"} \t',
    "sudoku.practice.empty": "",
    "sudoku.practice.null": "null",
    "sudoku.legacy.v3": " [ broken Ω \\ ",
    "sudoku.journal": "null",
    "sudoku.rev": ' {"n":7,"tab":"legacy"} \n',
  };
  const sourceAfter = ' \t {"scheme":"light"} \r\n';
  const differentMarker = ' \r\n {"format":1,"epoch":"other"} \t';
  await page.evaluate(
    async ({ original, sourceAfter, differentMarker }) => {
      await window.d1.seed({}, original);
      localStorage.setItem("sudoku.settings", sourceAfter);
      localStorage.setItem("sudoku.techniqueTier", "hidden");
      localStorage.setItem("other.game", "private");
      localStorage.setItem("sudoku.saveAuthority", differentMarker);
      const { startSave } = await import("/js/app/save-entry.js");
      window.d1Start = await startSave({ area: localStorage, locks: navigator.locks, tab: "held" });
    },
    { original, sourceAfter, differentMarker }
  );
  const before = await page.evaluate(() => window.d1.state());
  assert.equal(await page.evaluate(() => window.d1Start.kind), "hold");
  const { file, text } = await actualDownload(page, () => window.d1Start.downloadRecovery());
  assert.deepEqual(file.migrationSource.data.raw, original);
  assert.deepEqual(file.legacy.data.raw, { ...original, "sudoku.settings": sourceAfter });
  assert.deepEqual(file.legacy.data.revision, { n: 7, tab: "legacy" });
  assert.deepEqual([...file.legacy.data.invalidKeys].sort(), [
    "sudoku.journal",
    "sudoku.legacy.v3",
    "sudoku.practice.empty",
  ]);
  assert.equal(file.legacy.status, "invalid");
  assert.equal(file.marker.data.text, differentMarker);
  assert.deepEqual(file.marker.data.reading, { state: "present", epoch: "other" });
  assert.equal(file.marker.verification, "mismatch");
  assert.equal(file.observedHead.verification, "mismatch");
  assert.equal(file.lastConfirmedHead.status, "not-available");
  assert.equal(file.memory.status, "not-available");
  assert.equal(text.includes("techniqueTier"), false);
  assert.deepEqual(await page.evaluate(() => window.d1.state()), before);
});

test("a missing or invalid head preserves observed migration and durable evidence independently", async t => {
  const page = await lab(t);
  const files = await page.evaluate(async () => {
    const { seed, nativeTx, epoch } = window.d1;
    await seed({}, { "sudoku.legacy.v3": " old " });
    await nativeTx("readwrite", s => {
      s.delete("head");
      s.put(
        { format: 1, epoch, id: "old", tab: "writer", state: "committed", rev: { n: 1, tab: "writer" }, outcome: "ok" },
        "intent:old"
      );
      s.put({ format: 1, epoch, id: "\uffffext", tab: "writer", state: "pending" }, "intent:\uffffext");
      return () => null;
    });
    const read = () => window.recovery.snapshotRecovery({ area: localStorage });
    const absent = await read();
    await nativeTx("readwrite", s => {
      const raw = { "sudoku.settings": " \r\n{broken é" };
      const deep = [];
      deep[1] = "keep";
      const invalid = { raw, date: new Date(0), big: 3n, missing: undefined, deep };
      invalid.cycle = invalid;
      s.put(invalid, "head");
      return () => null;
    });
    return [absent, await read()];
  });
  files.forEach(verify);
  for (const file of files) {
    assert.equal(file.migrationSource.data.raw["sudoku.legacy.v3"], " old ");
    assert.deepEqual(
      file.intents.data.map(i => [i.key, i.value.state, i.verification]),
      [
        ["intent:old", "committed", "unconfirmed"],
        ["intent:\uffffext", "pending", "unconfirmed"],
      ]
    );
  }
  assert.equal(files[0].observedHead.problem, "missing-head");
  assert.equal(files[1].observedHead.problem, "non-json");
  assert.deepEqual(files[1].observedHead.data.rawStrings, [
    { path: ["raw", "sudoku.settings"], text: " \r\n{broken é" },
    { path: ["deep", 1], text: "keep" },
  ]);
  assert.deepEqual(
    files[1].observedHead.data.omissions.map(item => item.path),
    [["date"], ["big"], ["missing"], ["deep"], ["cycle"]]
  );
});

test("evidence key, epoch, author, revision, outcome and receipt are checked within the file", async t => {
  const page = await lab(t);
  const file = await page.evaluate(async () => {
    const { seed, nativeTx, writer, epoch } = window.d1;
    await seed();
    const authority = await writer();
    const older = authority.operation(() => ({ writes: { "sudoku.records": 1 } }));
    const latest = authority.operation(() => ({ writes: { "sudoku.records": 2 } }));
    await older.run();
    await latest.run();
    await nativeTx("readwrite", s => {
      const pending = (id, patch) => ({ format: 1, epoch, id, tab: "writer", state: "pending", ...patch });
      const committed = (id, patch) =>
        pending(id, { state: "committed", rev: { n: 2, tab: "writer" }, outcome: "ok", ...patch });
      s.put(pending("wrong"), "intent:key");
      s.put(pending("foreign", { epoch: "foreign" }), "intent:foreign");
      s.put(committed("ahead", { rev: { n: 3, tab: "writer" } }), "intent:ahead");
      s.put(committed("bad-author", { rev: { n: 2, tab: "other" } }), "intent:bad-author");
      s.put(committed("receipt", {}), "intent:receipt");
      s.put(pending("staged"), "intent:staged");
      s.put(pending("shape", { state: "invalid", text: " broken " }), "intent:shape");
      s.put(pending("rich", { extra: new Map([["x", 1]]) }), "intent:rich");
      return () => null;
    });
    const file = await window.recovery.snapshotRecovery({ area: localStorage });
    authority.close();
    return file;
  });
  verify(file);
  assert.equal(file.intents.status, "invalid");
  const entries = Object.fromEntries(file.intents.data.map(entry => [entry.key.slice(7), entry]));
  for (const [id, problem] of Object.entries({
    key: "evidence-key",
    foreign: "evidence-epoch",
    ahead: "evidence-corrupt",
    "bad-author": "evidence-corrupt",
    receipt: "evidence-corrupt",
    shape: "evidence-corrupt",
    rich: "non-json",
  }))
    assert.equal(entries[id].problem, problem, id);
  assert.equal(entries.shape.value.text, " broken ");
  assert.equal(entries.staged.verification, "unconfirmed");
  assert.equal(entries[file.observedHead.data.receipt.id].verification, "confirmed");
  assert.equal(Object.values(entries).find(entry => entry.value.rev?.n === 1).verification, "structural-only");
  const changed = structuredClone(file);
  changed.observedHead.data.receipt.outcome = "different";
  assert.equal(readRecoveryFile(JSON.stringify(changed)), null);
  changed.observedHead.data.receipt.outcome = "ok";
  changed.intents.data.find(entry => entry.key === "intent:staged").verification = "confirmed";
  assert.equal(readRecoveryFile(JSON.stringify(changed)), null);
});

test("the missing database probe leaves no schema or database behind", async t => {
  const page = await lab(t);
  const result = await page.evaluate(async () => {
    const stop = window.d1.audit();
    const missing = await window.recovery.snapshotRecovery({ area: localStorage });
    const calls = stop();
    return { missing, calls, databases: await indexedDB.databases() };
  });
  verify(result.missing);
  assert.deepEqual(result.calls, { opens: [["sudoku.save", 1]], modes: [], writes: [] });
  assert.deepEqual(result.databases, []);
  assert.equal(result.missing.observedHead.problem, "database-absent");
  assert.equal(result.missing.intents.status, "absent");
  assert.equal(result.missing.legacy.status, "read");
  assert.deepEqual(result.missing.legacy.data.raw, {});
  assert.deepEqual(result.missing.marker.data.reading, { state: "absent" });
});

test("reports denial, timeout, empty storage, and capped partial reads separately", async t => {
  const page = await lab(t);
  const result = await page.evaluate(async () => {
    const { epoch, nativeTx, seed } = window.d1;
    const { MAX_INTENTS, MAX_RECOVERY_INTENTS } = await import("/js/app/save-authority.js");
    const read = opts => window.recovery.snapshotRecovery({ area: localStorage, ...opts });
    const denied = () => {
      throw new DOMException("", "SecurityError");
    };
    const deniedRead = await read({
      factory: { open: denied },
      area: {
        get length() {
          return denied();
        },
        getItem: denied,
      },
    });
    const timeout = await read({ factory: { open: () => ({}) }, deadline: 25 });
    await seed();
    const empty = await read();
    const native = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = native.apply(this, args);
      // Native reads finish, but the collection deadline elapses before completion is delivered.
      Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null });
      return tx;
    };
    let txTimeout;
    try {
      txTimeout = await read({ deadline: 900 });
    } finally {
      IDBDatabase.prototype.transaction = native;
    }
    await nativeTx("readwrite", s => {
      for (let n = 0; n <= MAX_RECOVERY_INTENTS; n++) {
        const id = String(n).padStart(4, "0");
        s.put({ format: 1, epoch, id, tab: "writer", state: "pending" }, "intent:" + id);
      }
      return () => null;
    });
    const partial = await read();
    return {
      deniedRead,
      timeout,
      txTimeout,
      empty,
      partial,
      MAX_INTENTS,
      MAX_RECOVERY_INTENTS,
    };
  });
  const { deniedRead, timeout, txTimeout, empty, partial, MAX_INTENTS, MAX_RECOVERY_INTENTS } = result;
  [deniedRead, timeout, txTimeout, empty, partial].forEach(verify);
  assert.equal(deniedRead.observedHead.problem, "denied");
  assert.equal(deniedRead.legacy.status, "unreadable");
  assert.equal(deniedRead.marker.status, "unreadable");
  assert.equal(timeout.observedHead.problem, "open-timeout");
  assert.equal(txTimeout.observedHead.status, "read");
  assert.deepEqual([txTimeout.intents.status, txTimeout.intents.problem], ["partial", "timeout"]);
  assert.equal(empty.intents.status, "read");
  assert.deepEqual(empty.intents.data, []);
  assert.equal(MAX_INTENTS, 256);
  assert.equal(partial.intents.status, "partial");
  assert.equal(partial.intents.problem, "intent-limit");
  assert.equal(partial.intents.data.length, MAX_RECOVERY_INTENTS);
});

test("independent LS and IDB request failures retain other exact records and a malformed marker", async t => {
  const page = await lab(t);
  const result = await page.evaluate(async () => {
    await window.d1.seed({ "sudoku.settings": "null" });
    localStorage.setItem("sudoku.current", " bad ");
    localStorage.setItem("sudoku.saveAuthority", " \n {é \\ ");
    const denial = new DOMException("", "SecurityError");
    const area = {
      get length() {
        return localStorage.length;
      },
      key: i => localStorage.key(i),
      getItem: key => {
        if (key === "sudoku.current") throw denial;
        return localStorage.getItem(key);
      },
    };
    const nativeCursor = IDBObjectStore.prototype.openCursor;
    IDBObjectStore.prototype.openCursor = function (key, ...args) {
      const request = nativeCursor.call(this, key, ...args);
      if (key === "migration-source") {
        // Deliver a request failure without requiring a browser-internal I/O fault.
        request.addEventListener("success", event => {
          event.stopImmediatePropagation();
          request.onerror(new Event("error", { cancelable: true }));
        });
      }
      return request;
    };
    try {
      return await window.recovery.snapshotRecovery({ area });
    } finally {
      IDBObjectStore.prototype.openCursor = nativeCursor;
    }
  });
  verify(result);
  assert.equal(result.migrationSource.status, "unreadable");
  assert.equal(result.migrationSource.problem, "read");
  assert.equal(result.observedHead.data.raw["sudoku.settings"], "null");
  assert.deepEqual(result.intents.data, []);
  assert.equal(result.legacy.status, "partial");
  assert.deepEqual(result.legacy.data.raw, { "sudoku.settings": "null" });
  assert.deepEqual(result.legacy.data.failures, [{ key: "sudoku.current", problem: "source-denied" }]);
  assert.equal(result.marker.status, "invalid");
  assert.equal(result.marker.data.text, " \n {é \\ ");
});

test("memory preserves detached games, learning progress, settings, null quiz and unsettled finishes", async t => {
  const page = await lab(t);
  const result = await page.evaluate(async () => {
    const { audit, seed, state, writer } = window.d1;
    const { createGame, serializeGame } = await import("/js/core/game.js");
    const { TUTORIAL } = await import("/js/core/tutorial.js");
    const { COURSE } = await import("/js/core/course.js");
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { afterDirty, idbSession } = await import("/tests/browser/helpers/save-session.mjs");
    const game = (seed, id) => Object.assign(createGame(seed, "easy"), { attemptId: id });
    const stage = COURSE.findIndex(item => item.kind === "puzzle");
    await seed({
      "sudoku.current": JSON.stringify(serializeGame(game(12, "unsaved-current"))),
      "sudoku.course": JSON.stringify({ done: [stage] }),
    });
    const authority = await writer("live", { deadline: 300 });
    const { store, session, slots } = idbSession(authority, "live");
    await afterDirty(store);
    const first = game(13, "unknown-finish");
    first.board = first.solution.slice();
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null }));
    await session.finishGame(first, stage, null);
    const second = game(14, "pending-finish");
    second.board = second.solution.slice();
    await session.finishGame(second, null, null);
    const current = session.saved();
    const practice = Object.assign(game(15, "practice"), { practice: "naked-single", elapsed: 21 });
    slots.setOrigin(practice, { kind: "course", stage });
    const lesson = Object.assign(game(16, "lesson"), { practice: "naked-single", elapsed: 22 });
    slots.setOrigin(lesson, { kind: "tutorial", step: TUTORIAL[0].id });
    current.elapsed = 555;
    session.persistGame(current);
    session.persistGame(practice);
    session.persistGame(lesson);
    const settings = { ...session.settings(), scheme: "light" };
    session.saveSettings(settings);
    session.saveQuiz(null);
    store.protect("sudoku.current", " \r\n invalid Ａ ", "synthetic-memory");
    await afterDirty(store);
    const disk = await state();
    const stop = audit();
    const awaiting = window.recovery.snapshotRecovery({ area: localStorage, store, session });
    const snapshot = session.memoryRecovery();
    current.elapsed = 999;
    current.history.push("later");
    practice.elapsed = 400;
    settings.scheme = "dark";
    const file = await awaiting;
    const calls = stop();
    const unchanged = JSON.stringify(await state()) === JSON.stringify(disk);
    authority.close();
    return { file, snapshot, unchanged, calls, stage, lesson: TUTORIAL[0].id };
  });
  const { file, snapshot, stage, lesson } = result;
  verify(file);
  assert.equal(result.unchanged, true);
  assert.deepEqual(result.calls.writes, []);
  assert.deepEqual(result.calls.modes, ["readonly"]);
  assert.equal(file.memory.status, "read");
  const { data } = file.memory;
  assert.equal(data.current.elapsed, 555);
  assert.deepEqual(data.current.history, []);
  assert.deepEqual(snapshot.current.history, []);
  assert.equal(snapshot.settings.scheme, "light");
  assert.equal(data.settings.scheme, "light");
  assert.deepEqual(data.course.done, [stage]);
  assert.equal(data.practice["sudoku.practice.naked-single"].elapsed, 21);
  assert.deepEqual(data.practice["sudoku.practice.naked-single"].origin, { kind: "course", stage });
  assert.equal(data.practice["sudoku.tutorial." + lesson].elapsed, 22);
  assert.deepEqual(data.protectedRaw, [
    { key: "sudoku.current", text: " \r\n invalid Ａ ", reason: "synthetic-memory" },
  ]);
  assert.equal(data.quiz, null);
  assert.ok(data.pending.includes("sudoku.quiz"));
  assert.deepEqual(
    data.finishes.map(f => [f.id, f.state, f.stage]),
    [
      ["unknown-finish", "unconfirmed", stage],
      ["pending-finish", "unsaved", null],
    ]
  );
  assert.equal(data.finishes[0].operationId, file.observedHead.data.receipt.id);
  assert.equal(Object.hasOwn(data.finishes[1], "operationId"), false);
  const incompatible = structuredClone(file);
  incompatible.memory.data.pending = incompatible.memory.data.pending.filter(key => key !== "sudoku.quiz");
  assert.equal(readRecoveryFile(JSON.stringify(incompatible)), null);
});

test("lost direct transaction reply preserves the assigned ID and marks its input unavailable", async t => {
  const page = await lab(t);
  const result = await page.evaluate(async () => {
    await window.d1.seed();
    const authority = await window.d1.writer("live", { deadline: 300 });
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { afterDirty, idbSession } = await import("/tests/browser/helpers/save-session.mjs");
    const { store, session } = idbSession(authority, "live");
    await afterDirty(store);
    let plans = 0;
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null }));
    const outcome = await store.transaction(() => {
      plans++;
      return { writes: { "sudoku.records": 1 } };
    });
    const file = await window.recovery.snapshotRecovery({ area: localStorage, store, session });
    authority.close();
    return { file, plans, outcome: outcome.result, state: store.recovery };
  });
  verify(result.file);
  assert.deepEqual([result.outcome, result.state, result.plans], ["failed", "unconfirmed", 1]);
  const { memory, observedHead } = result.file;
  assert.deepEqual([memory.status, memory.problem], ["partial", "memory-input-unavailable"]);
  assert.deepEqual(memory.data.operations, [{ id: observedHead.data.receipt.id, key: null, state: "unknown" }]);
});

test("a peer saves while collection is pending and the LS recheck reports exact in-scope changes", async t => {
  const page = await lab(t);
  const peer = await tab(page.context());
  await peer.evaluate(() => window.d1.seed({ "sudoku.settings": "  null \n" }));
  await page.evaluate(() => {
    const native = IDBDatabase.prototype.transaction;
    const audit = window.d1.audit();
    const audited = IDBDatabase.prototype.transaction;
    window.d1Pause = null;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = audited.apply(this, args);
      let oncomplete;
      Object.defineProperty(tx, "oncomplete", {
        set: fn => {
          oncomplete = fn;
        },
      });
      tx.addEventListener("complete", event => {
        window.d1Pause = () => oncomplete.call(tx, event);
      });
      return tx;
    };
    window.d1Running = window.recovery.snapshotRecovery({ area: localStorage }).then(file => {
      IDBDatabase.prototype.transaction = audited;
      const calls = audit();
      IDBDatabase.prototype.transaction = native;
      return { file, calls };
    });
  });
  await page.waitForFunction(() => Boolean(window.d1Pause));
  const newer = await peer.evaluate(async () => {
    const authority = await window.d1.writer("peer");
    const { head } = await authority.operation(() => ({ writes: { "sudoku.settings": { scheme: "dark" } } })).run();
    localStorage.setItem("sudoku.settings", "null");
    localStorage.setItem("sudoku.saveAuthority", "broken");
    authority.close();
    return head;
  });
  const { file, calls } = await page.evaluate(() => {
    window.d1Pause();
    return window.d1Running;
  });
  verify(file);
  assert.deepEqual(calls, { modes: ["readonly"], writes: [], opens: [["sudoku.save", 1]] });
  assert.equal(newer.rev.n, 1);
  assert.equal(file.observedHead.data.rev.n, 0);
  assert.deepEqual(file.intents.data, []);
  assert.equal(file.legacy.data.raw["sudoku.settings"], "  null \n");
  assert.deepEqual(file.legacy.data.recheck.keys, ["sudoku.settings"]);
  assert.equal(file.legacy.data.recheck.raw["sudoku.settings"], "null");
  assert.equal(file.legacy.problem, "source-changed");
  assert.equal(file.marker.problem, "marker-changed");
  assert.equal(file.marker.data.recheck.text, "broken");
});

test("failed and cancelled download requests release resources and leave all inputs unchanged", async t => {
  const page = await lab(t);
  await page.evaluate(() => window.d1.seed({ "sudoku.records": "null" }));
  const disk = await page.evaluate(() => window.d1.state());
  await page.clock.install();
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    window.d1Urls = { made: [], revoked: [], attempts: 0 };
    URL.createObjectURL = blob => {
      const url = create(blob);
      window.d1Urls.made.push(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      revoke(url);
      window.d1Urls.revoked.push(url);
    };
  });
  const failed = await page.evaluate(async () => {
    const { downloadRecovery } = window.recovery;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = () => {
      window.d1Urls.attempts++;
      throw Error("download failure");
    };
    try {
      return await downloadRecovery({ area: localStorage });
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });
  assert.deepEqual(failed, { requested: false, problem: "download" });
  const cancelled = await page.evaluate(async () => {
    const abort = new AbortController();
    const originalAppend = document.body.append;
    document.body.append = function (...args) {
      originalAppend.apply(this, args);
      abort.abort();
    };
    try {
      return await window.recovery.downloadRecovery({ area: localStorage, signal: abort.signal });
    } finally {
      document.body.append = originalAppend;
    }
  });
  assert.deepEqual(cancelled, { requested: false, problem: "cancelled" });
  const preCancelled = await page.evaluate(() =>
    window.recovery.downloadRecovery({ area: localStorage, signal: AbortSignal.abort() })
  );
  assert.deepEqual(preCancelled, cancelled);
  await actualDownload(page, () => window.recovery.downloadRecovery({ area: localStorage }));
  await page.clock.fastForward(10_001);
  const urls = await page.evaluate(() => ({
    ...window.d1Urls,
    links: document.querySelectorAll("a[download]").length,
  }));
  assert.equal(urls.made.length, 3);
  assert.equal(urls.attempts, 1);
  assert.equal(urls.links, 0);
  assert.deepEqual(urls.revoked, urls.made);
  assert.deepEqual(await page.evaluate(() => window.d1.state()), disk);
});

test("regular backup still downloads and imports v1/v2 and rejects both recovery formats", async t => {
  const page = await lab(t);
  await page.evaluate(async () => {
    const { legacySession } = await import("/tests/browser/helpers/save-session.mjs");
    const { downloadBackup } = await import("/js/app/backup.js");
    localStorage.setItem("sudoku.settings", '{"scheme":"light"}');
    const { store, session } = legacySession("backup");
    window.d1NormalBackup = () => downloadBackup(store, session.overlayBackup);
  });
  const [download, request] = await Promise.all([
    page.waitForEvent("download"),
    page.evaluate(() => window.d1NormalBackup()),
  ]);
  assert.deepEqual(request, { downloaded: true, complete: true });
  assert.match(download.suggestedFilename(), /^sudoku-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const normal = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(normal.version, 2);
  const { text } = await actualDownload(page, () => window.recovery.downloadRecovery({ area: localStorage }));
  const result = await page.evaluate(
    async ({ normal, text }) => {
      const { readBackup } = await import("/js/core/backup.js");
      const { restoreBackup } = await import("/js/app/backup.js");
      const { exportMigrationSource } = await import("/js/app/save-migration.js");
      const { legacySession } = await import("/tests/browser/helpers/save-session.mjs");
      const { LEVELS } = await import("/js/core/difficulty.js");
      const { store } = legacySession("restore");
      const imported = [];
      for (const [version, scheme] of [
        [1, "dark"],
        [2, "light"],
      ]) {
        const parsed = readBackup(
          JSON.stringify({ ...normal, version, data: { "sudoku.settings": { scheme } } }),
          LEVELS
        );
        imported.push([
          parsed.ok && (await restoreBackup(store, parsed.data)),
          JSON.parse(localStorage.getItem("sudoku.settings")).scheme,
        ]);
      }
      return {
        imported,
        preferences: normal.data["sudoku.settings"],
        rejected: [text, exportMigrationSource(localStorage)].map(raw => readBackup(raw, LEVELS)),
      };
    },
    { normal, text }
  );
  assert.deepEqual(result.imported, [
    [true, "dark"],
    [true, "light"],
  ]);
  assert.deepEqual(result.preferences, { scheme: "light" });
  assert.deepEqual(result.rejected, [
    { ok: false, reason: "app" },
    { ok: false, reason: "app" },
  ]);
});

test("large real Game histories from pending slots and the screen round-trip without losing typed memory", async t => {
  const page = await lab(t);
  const original = { "sudoku.records": " \r\n null \t" };
  await page.evaluate(async original => {
    const { audit, seed, state, writer } = window.d1;
    const { createGame, place, serializeGame, setNotes, undo } = await import("/js/core/game.js");
    const { afterDirty, idbSession } = await import("/tests/browser/helpers/save-session.mjs");
    const large = game => {
      const cell = game.board.indexOf(0);
      setNotes(game, [cell], 1, true, cell, { autoClear: false });
      for (let i = 0; i < 9000; i++) place(game, cell, (i % 2) + 1);
      for (let i = 0; i < 8; i++) undo(game);
      return game;
    };
    const initial = Object.assign(createGame(42, "easy"), { attemptId: "long-current" });
    await seed({ "sudoku.current": JSON.stringify(serializeGame(initial)) }, original);
    const authority = await writer("large-memory");
    const { store, session } = idbSession(authority, "large-memory");
    await afterDirty(store);
    await authority.operation(() => null).prepare();
    store.requireRevalidation();
    const current = large(session.saved());
    const practice = large(
      Object.assign(createGame(43, "easy"), { attemptId: "long-practice", practice: "naked-single" })
    );
    const other = large(Object.assign(createGame(44, "easy"), { attemptId: "long-other", practice: "hidden-single" }));
    for (const game of [current, practice, other]) session.persistGame(game);
    session.saveSettings({ ...session.settings(), mistakeLimit: 3, showMistakes: false });
    session.saveQuiz(null);
    store.protect("sudoku.current", " \n protected 🧩 \\ ", "large-memory");
    const captureScreen = () => ({ game: structuredClone(serializeGame(current)), courseStep: 0, courseFree: false });
    const expectedMemory = session.memoryRecovery();
    const expected = { ...expectedMemory, screen: captureScreen(), screenState: "read" };
    const before = await state();
    window.largeMemory = {
      expected,
      request: () => {
        const stop = audit();
        return window.recovery.downloadRecovery({ area: localStorage, store, session, captureScreen }).finally(() => {
          window.largeMemory.calls = stop();
        });
      },
      unchanged: async () =>
        JSON.stringify(before) === JSON.stringify(await state()) &&
        JSON.stringify(session.memoryRecovery()) === JSON.stringify(expectedMemory),
    };
  }, original);

  const { file, bytes } = await actualDownload(page, () => window.largeMemory.request());
  assert.equal(
    file.memory.status,
    "read",
    "the Game history exceeds the old visit cap, while its values are valid JSON"
  );
  const expected = await page.evaluate(() => window.largeMemory.expected);
  assert.deepEqual(file.memory.data, expected);
  assert.equal(file.memory.data.current.history.length, 8993);
  assert.equal(file.memory.data.current.future.length, 8);
  t.diagnostic(`Complete UTF-8 file: ${bytes.length} bytes, 3 pending games and 1 screen projection`);
  assert.ok(file.memory.data.current.notes.includes(1));
  assert.equal(file.memory.data.settings.mistakeLimit, 3);
  assert.equal(file.memory.data.settings.showMistakes, false);
  assert.ok(file.memory.data.pending.includes("sudoku.quiz"));
  assert.equal(file.memory.data.quiz, null);
  assert.deepEqual(file.migrationSource.data.raw, original);
  assert.deepEqual(file.legacy.data.raw, original);
  assert.equal(file.observedHead.data.rev.n, 0);
  assert.deepEqual(
    file.intents.data.map(entry => entry.value.state),
    ["pending"]
  );
  assert.deepEqual(
    await page.evaluate(async () => ({
      unchanged: await window.largeMemory.unchanged(),
      calls: window.largeMemory.calls,
    })),
    { unchanged: true, calls: { modes: ["readonly"], writes: [], opens: [["sudoku.save", 1]] } }
  );
});

test("an actual memory limit retains the original history prefix and evidence from other sources", async t => {
  const page = await lab(t);
  const original = { "sudoku.records": "\t null \n" };
  await page.evaluate(async original => {
    const { audit, seed, state, writer } = window.d1;
    const { createGame, place, serializeGame } = await import("/js/core/game.js");
    const { afterDirty, idbSession } = await import("/tests/browser/helpers/save-session.mjs");
    const game = Object.assign(createGame(42, "easy"), { attemptId: "capped" });
    await seed({ "sudoku.current": JSON.stringify(serializeGame(game)) }, original);
    const authority = await writer("capped-memory");
    const { store, session } = idbSession(authority, "capped-memory");
    await afterDirty(store);
    await authority.operation(() => null).prepare();
    store.requireRevalidation();
    const current = session.saved();
    const cell = current.board.indexOf(0);
    for (let i = 0; i < 52000; i++) place(current, cell, (i % 2) + 1);
    session.persistGame(current);
    session.saveSettings({ ...session.settings(), mistakeLimit: 3, showMistakes: false });
    session.saveQuiz(null);
    store.protect("sudoku.current", " \r\n intact 🧩 \\ ", "capped");
    const before = await state();
    const memoryBefore = JSON.stringify(session.memoryRecovery());
    window.cappedMemory = {
      request: () => {
        const stop = audit();
        return window.recovery.downloadRecovery({ area: localStorage, store, session }).finally(() => {
          window.cappedMemory.calls = stop();
        });
      },
      check: async length => ({
        unchanged:
          JSON.stringify(await state()) === JSON.stringify(before) &&
          JSON.stringify(session.memoryRecovery()) === memoryBefore,
        fullLength: current.history.length,
        prefix: current.history.slice(0, length),
        calls: window.cappedMemory.calls,
      }),
    };
  }, original);
  const { file } = await actualDownload(page, () => window.cappedMemory.request());
  assert.deepEqual(
    [file.memory.status, file.memory.verification, file.memory.problem],
    ["partial", "unconfirmed", "memory-structure-limit"]
  );
  const { retained, omissions } = file.memory.data;
  assert.equal(retained.settings.mistakeLimit, 3);
  assert.equal(retained.settings.showMistakes, false);
  assert.deepEqual(retained.protectedRaw, [{ key: "sudoku.current", text: " \r\n intact 🧩 \\ ", reason: "capped" }]);
  assert.ok(retained.pending.includes("sudoku.quiz"));
  assert.equal(retained.quiz, null);
  const { history } = retained.current;
  const { unchanged, fullLength, prefix, calls } = await page.evaluate(
    length => window.cappedMemory.check(length),
    history.length
  );
  assert.ok(history.length > 9000 && history.length < fullLength);
  t.diagnostic(`Size-limited history: retained ${history.length} of ${fullLength} frames with omission paths`);
  for (const [index, frame] of history.entries()) {
    // The final frame may itself be a prefix. Every retained value keeps its original index.
    assert.deepEqual(
      frame.map((change, i) => prefix[index][i].slice(0, change.length)),
      frame
    );
  }
  assert.ok(
    omissions.some(
      entry =>
        entry.problem === "size-limit" &&
        entry.remainingItems === fullLength - history.length &&
        entry.path.join(".") === "current.history." + history.length
    )
  );
  assert.equal(Object.hasOwn(retained.current, "future"), false);
  assert.equal(unchanged, true);
  assert.deepEqual(calls, { modes: ["readonly"], writes: [], opens: [["sudoku.save", 1]] });
  assert.deepEqual(file.migrationSource.data.raw, original);
  assert.deepEqual(file.legacy.data.raw, original);
  assert.equal(file.observedHead.data.rev.n, 0);
  assert.deepEqual(
    file.intents.data.map(entry => entry.value.state),
    ["pending"]
  );

  const altered = structuredClone(file);
  altered.memory.status = "invalid";
  assert.equal(readRecoveryFile(JSON.stringify(altered)), null);
});

test("memory depth limits and corrupt structures have distinct, independently verified reports", async t => {
  const page = await lab(t);
  await page.evaluate(async () => {
    await window.d1.seed();
    const authority = await window.d1.writer();
    const { idbSession } = await import("/tests/browser/helpers/save-session.mjs");
    const { store, session } = idbSession(authority, "writer");
    const base = session.memoryRecovery();
    const capture = kind => {
      const shared = { enabled: true, level: 3 };
      const settings = { shared, sameValue: shared, explicit: null, label: " \r\n keep é \\ " };
      if (kind === "depth") {
        let node = { label: "too deep" };
        for (let i = 0; i < 66; i++) node = { next: node };
        settings.nested = node;
      } else {
        const loop = { readable: 7 };
        loop.self = loop;
        settings.loop = loop;
        settings.map = new Map([["a", 1]]);
        settings.sparse = [false];
        settings.sparse[2] = 9;
      }
      return window.recovery.downloadRecovery({
        area: localStorage,
        store,
        session: {
          memoryRecovery: () => ({
            ...base,
            settings,
            quiz: null,
            pending: ["sudoku.settings", "sudoku.quiz"],
            pendingJobs: ["sudoku.settings", "sudoku.quiz"],
          }),
        },
      });
    };
    window.d1MemoryFault = capture;
  });

  const { file: limited } = await actualDownload(page, () => window.d1MemoryFault("depth"));
  assert.deepEqual([limited.memory.status, limited.memory.problem], ["partial", "memory-structure-limit"]);
  assert.equal(limited.memory.data.omissions.length, 1);
  assert.equal(limited.memory.data.omissions[0].path.length, 65);
  assert.equal(limited.memory.data.omissions[0].problem, "depth-limit");
  const { file: corrupt } = await actualDownload(page, () => window.d1MemoryFault("corrupt"));
  assert.deepEqual([corrupt.memory.status, corrupt.memory.problem], ["invalid", "non-json"]);
  const { retained, omissions } = corrupt.memory.data;
  assert.deepEqual(retained.settings, {
    shared: { enabled: true, level: 3 },
    sameValue: { enabled: true, level: 3 },
    explicit: null,
    label: " \r\n keep é \\ ",
    loop: { readable: 7 },
    sparse: [false],
  });
  assert.deepEqual(omissions, [
    { path: ["settings", "loop", "self"], problem: "reference" },
    { path: ["settings", "map"], problem: "structured-type" },
    { path: ["settings", "sparse", 1], problem: "array-shape", remainingItems: 2 },
  ]);
  assert.ok(retained.pending.includes("sudoku.quiz"));
  assert.equal(retained.quiz, null);
  const changed = structuredClone(corrupt);
  changed.memory.data.retained.settings.map = null;
  assert.equal(readRecoveryFile(JSON.stringify(changed)), null);
  changed.memory.data = {
    rawStrings: [{ path: ["settings", "label"], text: retained.settings.label }],
    omissions: [{ path: ["settings", "map"], problem: "structured-type" }],
  };
  verify(changed); // The previous v1 representation remains readable.
});

test("R2: version 2 carries G's exact text and failures; version 1 files stay readable; G-less or altered version 2 is rejected", async t => {
  const page = await lab(t);
  const guardText = ' \n{"format":1,"epoch":"d1-epoch"}';
  await page.evaluate(async guardText => {
    await window.d1.seed({ "sudoku.current": '{"seeded":true}' });
    localStorage.setItem("sudoku.saveTransition", guardText);
  }, guardText);
  const before = await page.evaluate(() => window.d1.state());
  const { file } = await actualDownload(page, () => window.recovery.downloadRecovery({ area: localStorage }));
  assert.equal(file.version, 2);
  // 앞뒤 공백은 JSON으로 읽히므로(marker와 같은 판정) read이고, 정규화하지 않은 원문 그대로 담는다
  assert.deepEqual([file.transition.status, file.transition.verification], ["read", "structural-only"]);
  assert.equal(file.transition.data.text, guardText);
  assert.deepEqual(await page.evaluate(() => window.d1.state()), before, "수집은 쓰지 않는다");

  // 정상 G: 같은 epoch이면 read, 다른 epoch이면 mismatch
  const observe = text =>
    page.evaluate(async text => {
      localStorage.setItem("sudoku.saveTransition", text);
      return window.recovery.snapshotRecovery({ area: localStorage });
    }, text);
  const same = await observe('{"format":1,"epoch":"d1-epoch"}');
  assert.deepEqual([same.transition.status, same.transition.verification], ["read", "structural-only"]);
  verify(same);
  const other = await observe('{"format":1,"epoch":"other"}');
  assert.deepEqual([other.transition.verification, other.transition.problem], ["mismatch", "epoch-mismatch"]);
  verify(other);
  const malformed = await observe('{"format":1,"epoch":"d1-epoch","extra":1}');
  assert.deepEqual([malformed.transition.status, malformed.transition.problem], ["invalid", "transition-format"]);
  assert.equal(malformed.transition.data.text, '{"format":1,"epoch":"d1-epoch","extra":1}', "손상 원문 보존");
  verify(malformed);
  const absent = await page.evaluate(async () => {
    localStorage.removeItem("sudoku.saveTransition");
    return window.recovery.snapshotRecovery({ area: localStorage });
  });
  assert.deepEqual([absent.transition.status, absent.transition.problem], ["absent", "transition-absent"]);
  verify(absent);

  // 두 LS 표본 사이에 G가 바뀌거나 거부되면 부분 관측(원문은 첫 표본, 다시 읽은 값은 recheck)
  const raced = await page.evaluate(async () => {
    const get = Storage.prototype.getItem;
    const out = {};
    for (const mode of ["changed", "denied", "denied-first"]) {
      localStorage.setItem("sudoku.saveTransition", '{"format":1,"epoch":"d1-epoch"}');
      let reads = 0;
      Storage.prototype.getItem = function (key) {
        if (key === "sudoku.saveTransition") {
          reads++;
          if (mode === "changed" && reads === 2) return '{"format":1,"epoch":"late"}';
          if (mode === "denied" && reads === 2) throw new DOMException("", "SecurityError");
          if (mode === "denied-first") throw new DOMException("", "SecurityError");
        }
        return get.call(this, key);
      };
      try {
        out[mode] = await window.recovery.snapshotRecovery({ area: localStorage });
      } finally {
        Storage.prototype.getItem = get;
      }
    }
    return out;
  });
  assert.deepEqual(
    [raced.changed.transition.status, raced.changed.transition.problem],
    ["partial", "transition-changed"]
  );
  assert.equal(raced.changed.transition.data.recheck.text, '{"format":1,"epoch":"late"}');
  assert.deepEqual(
    [raced.denied.transition.status, raced.denied.transition.problem],
    ["partial", "transition-partial"]
  );
  assert.deepEqual(
    [raced["denied-first"].transition.status, raced["denied-first"].transition.problem],
    ["unreadable", "transition-denied"]
  );
  for (const recovery of Object.values(raced)) verify(recovery);
  const { summarizeRecovery } = await import("../../js/app/save-recovery-summary.js");
  assert.equal(summarizeRecovery(raced.changed).changed, true);
  assert.equal(states(summarizeRecovery(raced["denied-first"])).transition, "unreadable");

  // 판독 호환: G가 없는 version 1 파일은 그대로 읽는다. version과 출처 목록이 어긋나거나 G 원문만 고친 파일은 거절
  const { transition, ...v1 } = same;
  assert.deepEqual(readRecoveryFile(JSON.stringify({ ...v1, version: 1 })), { ...v1, version: 1 });
  assert.equal(readRecoveryFile(JSON.stringify(v1)), null, "version 2에 G가 없다");
  assert.equal(readRecoveryFile(JSON.stringify({ ...same, version: 1 })), null, "version 1에 G가 있다");
  const altered = structuredClone(same);
  altered.transition.data.text = '{"format":1,"epoch":"forged"}';
  assert.equal(readRecoveryFile(JSON.stringify(altered)), null, "판독 결과와 어긋난 G 원문");
  const deniedWithText = structuredClone(raced["denied-first"]);
  deniedWithText.transition.problem = "marker-denied";
  assert.equal(readRecoveryFile(JSON.stringify(deniedWithText)), null, "G 실패 코드는 G 이름이어야 한다");
  assert.ok(transition);
});

const states = summary => Object.fromEntries(summary.sources.map(({ key, state }) => [key, state]));
