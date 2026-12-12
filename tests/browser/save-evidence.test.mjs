// SAVE-01B2B2: durable operation records. Real Chromium IndexedDB; every document shares one browser context.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

async function tab(context) {
  const page = await context.newPage();
  await page.route("**/save-lab.html", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>save lab</title>" })
  );
  await page.goto(server.origin + "/save-lab.html");
  await page.evaluate(async () => {
    window.lab = await import("/tests/browser/helpers/save-authority.mjs");
  });
  return page;
}
async function lab(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  return { context, page: await tab(context) };
}
// Shared in-page helpers: an incrementing plan whose runs are counted.
const PREP = `
  const { open, K, attempt, interceptPut, nextCommit, dropEvidence } = window.lab;
  window.plans = 0;
  const inc = read => ({ writes: { [K.records]: (read(K.records).value ?? 0) + 1 }, value: ++window.plans });
  const records = async db => (await db.refresh()).raw[K.records];
`;
const run = (page, body, arg) => page.evaluate(`(async (arg) => { ${PREP} ${body} })(${JSON.stringify(arg ?? null)})`);

test("증거는 쓰기 전에 남고 결과는 head와 같은 트랜잭션에서 확정된다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev1", initial: { [K.records]: "0" }, cleanupDelay: 600000 });
    const op = db.operation(inc);
    const none = await db.inspectIntents();
    await op.prepare();
    const prepared = await db.inspectIntents();
    const plansBeforeRun = window.plans;
    const first = await op.run();
    const done = await db.inspectIntents();
    db.discard(op.id); // the caller settled it: the next operation's record transaction removes it
    // cost of one ordinary operation: readwrite transactions and puts by key
    const counts = { tx: 0, puts: [] };
    const nativeTx = IDBDatabase.prototype.transaction;
    const nativePut = IDBObjectStore.prototype.put;
    IDBDatabase.prototype.transaction = function (...a) { if (a[1] === "readwrite") counts.tx++; return nativeTx.apply(this, a); };
    IDBObjectStore.prototype.put = function (...a) { counts.puts.push(String(a[1]).split(":")[0]); return nativePut.apply(this, a); };
    const counted = db.operation(inc);
    await counted.run();
    const leftAfterRun = (await db.inspectIntents()).intents.map(i => i.id === counted.id);
    db.discard(counted.id);
    const cleanupStart = counts.tx;
    await db.flushEvidence();
    IDBDatabase.prototype.transaction = nativeTx;
    IDBObjectStore.prototype.put = nativePut;
    return { none: none.intents, prepared, plansBeforeRun, first, done, counts, flushTx: counts.tx - cleanupStart, leftAfterRun, head: db.display.rev };
    `
  );
  assert.deepEqual(r.none, []);
  assert.equal(r.prepared.intents.length, 1);
  assert.deepEqual([r.prepared.intents[0].state, r.prepared.intents[0].class], ["pending", "undetermined"]);
  assert.equal(r.prepared.head.rev.n, 0); // the record exists while nothing has been planned or written
  assert.equal(r.plansBeforeRun, 0);
  assert.equal(r.first.head.rev.n, 1);
  // the record turns committed with the head's own revision (one transaction)
  assert.deepEqual(
    r.done.intents.map(i => [i.state, i.class, i.rev.n, i.outcome]),
    [["committed", "settleable", 1, "ok"]]
  );
  // an ordinary operation: record transaction + commit transaction (head put + record put); one batched cleanup
  assert.deepEqual([r.counts.tx - r.flushTx, r.counts.puts], [2, ["intent", "head", "intent"]]);
  assert.equal(r.flushTx, 1);
  assert.deepEqual(r.leftAfterRun, [true]); // the first operation's record was deleted with the second one's write
});

test("증거 기록 실패(quota·실제 abort)는 계획과 영구 쓰기를 시작하지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev2", initial: { [K.records]: "0" } });
    const op = db.operation(inc);
    const nativePut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (String(a[1]).startsWith("intent:")) throw new DOMException("injected", "QuotaExceededError");
      return nativePut.apply(this, a);
    };
    const quota = await attempt(() => op.run());
    IDBObjectStore.prototype.put = nativePut;
    const afterQuota = [window.plans, await records(db), (await db.inspectIntents()).intents.length, op.state];
    const restore = interceptPut((_s, tx) => tx.abort(), "intent");
    const aborted = await attempt(() => op.run());
    restore();
    const afterAbort = [window.plans, await records(db), (await db.inspectIntents()).intents.length, op.state];
    const retry = await attempt(() => op.run());
    return { quota, afterQuota, aborted, afterAbort, retry: retry.value?.head.rev.n, plans: window.plans };
    `
  );
  assert.equal(r.quota.error, "quota");
  assert.deepEqual(r.afterQuota, [0, "0", 0, "idle"]);
  assert.equal(r.aborted.error, "abort");
  assert.deepEqual(r.afterAbort, [0, "0", 0, "idle"]);
  assert.deepEqual([r.retry, r.plans], [1, 1]); // the same operation then runs once
});

test("head put 뒤 실제 abort는 레코드도 함께 되돌리고, 응답 유실은 레코드가 증명한다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev3", initial: { [K.records]: "0" } });
    const peer = await open({ name: "ev3", tab: "B" });
    // abort after the head put succeeded: the record in the same transaction must still read "pending"
    const restore = interceptPut((_s, tx) => tx.abort());
    const op = db.operation(inc);
    const aborted = await attempt(() => op.run());
    restore();
    const afterAbort = (await peer.inspectIntents());
    // lost complete: both the head and the record committed together
    const op2 = db.operation(inc, new Map(), () => "twice");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null }));
    const lost = await attempt(() => op2.run());
    const fresh = await open({ name: "ev3" }); // a new connection of the same author (tab A)
    const confirmed = await fresh.confirm(op2.id);
    // another commit displaces the single receipt; the record still proves the earlier commit
    await peer.operation(() => ({ writes: { [K.settings]: true } })).run();
    const displaced = await fresh.confirm(op2.id);
    const head = await fresh.refresh();
    return { aborted, afterAbort, lost, confirmed, displaced, receipt: head.receipt.id === op2.id, plans: window.plans };
    `
  );
  assert.equal(r.aborted.error, "abort");
  assert.deepEqual(
    [r.afterAbort.head.rev.n, r.afterAbort.intents.map(i => i.state)],
    [0, ["pending"]],
    "head and record roll back together"
  );
  assert.equal(r.lost.error, "unconfirmed");
  assert.deepEqual([r.confirmed.outcome, r.confirmed.head.rev.n], ["twice", 1]);
  assert.deepEqual([r.displaced.outcome, r.receipt], ["twice", false]);
  assert.equal(r.plans, 2); // the aborted attempt and the lost one; confirm never plans
});

test("no-op은 head revision을 올리지 않고 noop 레코드로 확정된다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev4", initial: { [K.records]: "1" } });
    const before = db.display.rev;
    const same = db.operation(() => ({ writes: { [K.records]: 1 } }));
    const out = await same.run();
    const none = await db.operation(() => null).run();
    const listed = (await db.inspectIntents()).intents.map(i => [i.state, i.class]);
    const fresh = await open({ name: "ev4" }); // a new connection of the same author (tab A)
    const confirmed = await fresh.confirm(same.id);
    return { before, after: (await db.refresh()).rev, same: out.head === db.display || out.head.rev.n, none: none.head.rev.n, listed, confirmed };
    `
  );
  assert.deepEqual(r.after, r.before);
  assert.deepEqual(r.listed, [
    ["noop", "settleable"],
    ["noop", "settleable"],
  ]);
  assert.deepEqual([r.confirmed.noop, r.confirmed.head.rev.n], [true, 0]);
});

test("증거 정리: 정산된 레코드만 지우고, 정리 실패는 커밋을 실패로 오인하지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ name: "ev5", initial: { [K.records]: "0" }, cleanupDelay: 60000 });
    const store = createIdbStore(db, "A");
    const out = await store.transaction(inc);
    const settled = [out.result, out.value];
    const before = (await db.inspectIntents()).intents.map(i => i.state);
    // a failing cleanup transaction: the committed data and the evidence stay
    const nativeDelete = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function () { throw new DOMException("injected", "QuotaExceededError"); };
    const failed = await attempt(() => db.flushEvidence());
    IDBObjectStore.prototype.delete = nativeDelete;
    const kept = (await db.inspectIntents()).intents.map(i => i.state);
    const stored = await records(db);
    // a new document of the same tab id sees it as another document's committed change, never as a failed write
    db.close();
    const next = await open({ name: "ev5", tab: "A2" });
    const restart = (await next.inspectIntents()).intents.map(i => [i.state, i.class]);
    return { settled, before, failed, kept, stored, restart, plans: window.plans };
    `
  );
  assert.deepEqual(r.settled, ["ok", 1]);
  assert.deepEqual(r.before, ["committed"]);
  assert.ok(r.failed.error);
  assert.deepEqual(r.kept, ["committed"]);
  assert.equal(r.stored, "1");
  assert.deepEqual(r.restart, [["committed", "reassemble"]]);
  assert.equal(r.plans, 1);
});

test("정산된 레코드는 지연 정리되고 다음 작업의 기록과 함께 지워진다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ name: "ev6", initial: { [K.records]: "0" }, cleanupDelay: 60000 });
    const store = createIdbStore(db, "A");
    await store.transaction(inc);
    const one = (await db.inspectIntents()).intents.length;
    await store.transaction(inc); // its record transaction deletes the previous settled record
    const two = (await db.inspectIntents()).intents.map(i => i.state);
    await db.flushEvidence();
    const zero = (await db.inspectIntents()).intents.length;
    return { one, two, zero, plans: window.plans };
    `
  );
  assert.deepEqual([r.one, r.two, r.zero, r.plans], [1, ["committed"], 0, 2]);
});

test("미확정 증거는 한도에서 버려지지 않고 새 쓰기만 시작 전에 거절된다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev7", initial: { [K.records]: "0" }, maxIntents: 3 });
    const ops = [0, 1, 2].map(() => db.operation(inc));
    for (const op of ops) await op.prepare();
    const full = db.operation(inc);
    const refused = await attempt(() => full.run());
    const kept = (await db.inspectIntents()).intents.map(i => i.state);
    // finished own records make room (they are deleted before the count); pending ones never are
    const other = await open({ name: "ev7", tab: "B", maxIntents: 3 });
    const blocked = await attempt(() => other.operation(inc).run());
    return { refused, kept, plans: window.plans, stored: await records(db), blocked, after: (await other.inspectIntents()).intents.length };
    `
  );
  assert.equal(r.refused.error, "evidence-full");
  assert.deepEqual(r.kept, ["pending", "pending", "pending"]);
  assert.deepEqual([r.plans, r.stored, r.blocked.error, r.after], [0, "0", "evidence-full", 3]);
});

test("다른 문서에서 남은 pending은 작성자가 죽었다고 단정하지 않고, 명시적 revoke 뒤의 늦은 커밋은 막힌다", async t => {
  const { context, page: a } = await lab(t);
  const b = await tab(context);
  // document A prepares and stays alive; its plan has not run
  await run(
    a,
    `
    window.db = await open({ name: "ev8", initial: { [K.records]: "0" } });
    window.op = window.db.operation(inc);
    await window.op.prepare();
    window.id = window.op.id;
    `
  );
  const id = await a.evaluate("window.id");
  const seen = await run(
    b,
    `
    const db = await open({ name: "ev8", tab: "B" });
    const report = await db.inspectIntents();
    // own writes proceed while the foreign record is pending: nothing blocks this document
    const mine = await db.operation(inc).run();
    return { report: report.intents.map(i => [i.id, i.class, i.state]), mine: mine.head.rev.n };
    `
  );
  assert.deepEqual(seen.report, [[id, "undetermined", "pending"]]);
  assert.equal(seen.mine, 1);
  // acknowledging a pending record never removes it
  const ack = await run(
    b,
    `const db = await open({ name: "ev8", tab: "B" }); return db.resolveIntent(arg, "acknowledge");`,
    id
  );
  assert.deepEqual([ack.state, ack.changed], ["pending", false]);
  const revoked = await run(
    b,
    `const db = await open({ name: "ev8", tab: "B" }); return db.resolveIntent(arg, "revoke");`,
    id
  );
  assert.deepEqual([revoked.state, revoked.changed], ["revoked", true]);
  // the still-alive writer finally commits: refused, not planned, head untouched
  const late = await a.evaluate(`(async () => {
    const before = window.plans;
    let code = null;
    try { await window.op.run(); } catch (error) { code = error.code; }
    return { code, planned: window.plans - before, state: window.op.state, head: (await window.db.refresh()).raw["sudoku.records"] };
  })()`);
  assert.deepEqual(late, { code: "revoked", planned: 0, state: "idle", head: "1" });
  // the tombstone is only removed by an explicit acknowledge
  const gone = await run(
    b,
    `const db = await open({ name: "ev8", tab: "B" }); return db.resolveIntent(arg, "acknowledge");`,
    id
  );
  assert.deepEqual([gone.state, gone.changed], ["revoked", true]);
});

test("revoke와 작성자의 커밋 경쟁: 결과는 항상 둘 중 하나이고 둘 다·둘 다 아님은 없다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const out = [];
    for (let i = 0; i < 40; i++) {
      const name = "ev9-" + i;
      const writer = await open({ name, initial: { [K.records]: "0" } });
      const other = await open({ name, tab: "B" });
      const op = writer.operation(inc);
      await op.prepare();
      const id = op.id;
      // revoke from another connection started first or second, never awaiting in between
      const pair = i % 2 ? [other.resolveIntent(id, "revoke"), attempt(() => op.run())] : [attempt(() => op.run()), other.resolveIntent(id, "revoke")];
      const [x, y] = await Promise.all(pair);
      const res = i % 2 ? { revoke: x, run: y } : { run: x, revoke: y };
      const head = await other.refresh();
      out.push({
        committed: res.run.value !== undefined,
        revokeState: res.revoke.state,
        runCode: res.run.error ?? null,
        rev: head.rev.n,
        record: (await other.inspectIntents()).intents[0].state,
      });
    }
    return out;
    `
  );
  for (const x of r) {
    if (x.committed) assert.deepEqual([x.revokeState, x.rev, x.record], ["committed", 1, "committed"]);
    else assert.deepEqual([x.runCode, x.revokeState, x.rev, x.record], ["revoked", "revoked", 0, "revoked"]);
  }
  assert.ok(r.some(x => x.committed) && r.some(x => !x.committed), "both interleavings were exercised");
});

test("epoch 불일치·손상된 증거는 구분되고 쓰기는 head를 바꾸지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev10", initial: { [K.records]: "0" } });
    const put = (key, value) => new Promise((resolve, reject) => {
      const request = indexedDB.open("ev10", 1);
      request.onsuccess = () => {
        const tx = request.result.transaction("save", "readwrite");
        if (value === undefined) tx.objectStore("save").delete(key); else tx.objectStore("save").put(value, key);
        tx.oncomplete = () => (request.result.close(), resolve());
        tx.onerror = () => reject(tx.error);
      };
    });
    await put("intent:wrong", { format: 1, epoch: "other", id: "wrong", tab: "X", state: "pending" });
    await put("intent:bad", { format: 1, epoch: "epoch", id: "bad", tab: "X", state: "committed" });
    await put("intent:mismatch", { format: 1, epoch: "epoch", id: "different", tab: "X", state: "pending" });
    const report = (await db.inspectIntents()).intents.map(i => [i.id, i.class, i.problem ?? null]).sort();
    const op = db.operation(inc);
    await op.prepare();
    await put("intent:" + op.id, { format: 1, epoch: "epoch", id: op.id, tab: "A", state: "bogus" });
    const corrupt = await attempt(() => op.run());
    const second = db.operation(inc);
    await second.prepare();
    await put("intent:" + second.id, undefined);
    const missing = await attempt(() => second.run());
    return { report, corrupt, missing, plans: window.plans, stored: await records(db) };
    `
  );
  assert.deepEqual(r.report, [
    ["bad", "damaged", "evidence-corrupt"],
    ["mismatch", "damaged", "evidence-key"],
    ["wrong", "damaged", "evidence-epoch"],
  ]);
  assert.equal(r.corrupt.error, "evidence-corrupt");
  assert.equal(r.missing.error, "evidence-missing");
  assert.deepEqual([r.plans, r.stored], [0, "0"]);
});

test("문서가 증거 기록 뒤·커밋 직후 종료돼도 새 문서는 재계획 없이 결과만 판정한다", async t => {
  const { context, page: a } = await lab(t);
  // A: one operation committed (cleanup never runs), one prepared only; then the document disappears
  const ids = await run(
    a,
    `
    const db = await open({ name: "ev11", initial: { [K.records]: "0" }, cleanupDelay: 600000 });
    const committed = db.operation(inc, new Map(), () => "saved");
    await committed.run();
    const prepared = db.operation(inc);
    await prepared.prepare();
    return { committed: committed.id, prepared: prepared.id, plans: window.plans };
    `
  );
  assert.equal(ids.plans, 1);
  await a.close();
  const b = await tab(context);
  const r = await run(
    b,
    `
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ name: "ev11", tab: "B" });
    const store = createIdbStore(db, "B");
    const report = (await db.inspectIntents()).intents.map(i => [i.id, i.class, i.state, i.outcome]);
    // another document never confirms a record it did not write: it reads the report and sees the head
    const confirmed = await db.confirm(arg.committed).then(x => x.outcome, e => e.code);
    const pending = await db.confirm(arg.prepared).then(x => x.outcome, e => e.code);
    // the new document starts working immediately; it neither blocks nor replays the old plans
    const written = await store.transaction(read => ({ writes: { [K.settings]: true }, value: read(K.records).value }));
    return { report, confirmed, pending, written: [written.result, written.value], recovery: store.recovery, plans: window.plans, stored: await records(db) };
    `,
    ids
  );
  assert.deepEqual(r.report.map(x => x.slice(1)).sort(), [
    ["reassemble", "committed", "saved"],
    ["undetermined", "pending", null],
  ]);
  assert.equal(r.confirmed, "evidence-owner"); // confirm is the author's; the committed change is read via the report/head
  assert.equal(r.pending, "evidence-owner");
  assert.deepEqual([r.written, r.recovery, r.plans, r.stored], [["ok", 1], null, 0, "1"]);
});

test("증거가 사라진 미확정 작업은 다시 계획하지 않고 reload-required로 막는다(store)", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ name: "ev12", initial: { [K.records]: "0" }, deadline: 300 });
    const peer = await open({ name: "ev12", tab: "B" });
    const store = createIdbStore(db, "A");
    // the first attempt aborts after planning: the job waits with its record pending
    const restore = interceptPut((_s, tx) => tx.abort());
    const first = await store.keepAsync("job", async tx => (await tx(inc)).result);
    restore();
    const [waiting] = (await peer.inspectIntents()).intents;
    const revoked = await peer.resolveIntent(waiting.id, "revoke");
    const plansBefore = window.plans;
    const retried = await store.retry();
    const healthy = await peer.operation(() => ({ writes: { [K.settings]: true } })).run();
    return {
      first, waiting: [waiting.class, waiting.state], revoked: revoked.state, retried,
      recovery: store.recovery, held: store.held, planned: window.plans - plansBefore,
      stored: await records(peer), peerRev: healthy.head.rev.n,
    };
    `
  );
  assert.equal(r.first, "failed");
  assert.deepEqual([r.waiting, r.revoked, r.retried], [["undetermined", "pending"], "revoked", false]);
  assert.deepEqual([r.recovery, r.held, r.planned, r.stored], ["reload-required", true, 0, "0"]);
  assert.equal(r.peerRev, 1); // the other tab is not blocked by this tab's recovery state
});

// R4: reload-required keeps the old Game from overwriting, and the unsaved memory is exportable as its own evidence.
test("reload-required 뒤 이전 Game은 덮어쓰지 못하고, 복구 내보내기는 IDB·원본·메모리를 섞지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { snapshotBackup } = await import("/js/app/backup.js");
    const { snapshotRecovery } = await import("/js/app/save-recovery.js");
    const { readRecoveryFile } = await import("/js/app/save-recovery-format.js");
    const { createMigratedAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
    const { readBackup } = await import("/js/core/backup.js");
    const { LEVELS } = await import("/js/core/difficulty.js");
    const { initial } = window.lab;
    const db = await createMigratedAuthority({
      initial: initial(), original: { [K.records]: "{}" }, epoch: "epoch", tab: "A", deadline: 300,
    });
    const peer = await open({ name: SAVE_DB, tab: "B" });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const game = session.saved();
    const diskElapsed = game.elapsed;
    // an unsaved memory-only value: the first commit aborts after planning
    const restore = interceptPut((_s, tx) => tx.abort());
    game.elapsed = 4321;
    session.persistGame(game);
    await afterDirty(store);
    restore();
    const waiting = (await peer.inspectIntents()).intents.filter(i => i.state === "pending");
    await peer.resolveIntent(waiting[0].id, "revoke");
    const retried = await store.retry();
    const recovery = store.recovery;
    // a newer head from another tab arrives; the held Game must neither plan nor write
    await peer.operation(() => ({ writes: { [K.settings]: { scheme: "light" } } })).run();
    const headBefore = await peer.refresh();
    game.elapsed = 5555;
    session.persistGame(game);
    await store.retry();
    const barrier = await store.transaction(() => ({ writes: { [K.current]: null }, value: 1 }));
    const headAfter = await peer.refresh();
    // backup overlay is omitted while held (it would resurrect stale memory over the new head)
    const data = {};
    session.overlayBackup(data);
    const exported = await snapshotRecovery({ area: localStorage, store, session });
    const file = readRecoveryFile(JSON.stringify(exported));
    const backup = await snapshotBackup(store, session.overlayBackup);
    return {
      retried, recovery, barrier: barrier.result, same: JSON.stringify(headBefore) === JSON.stringify(headAfter),
      overlay: Object.keys(data), complete: backup.complete,
      file, diskElapsed, diskCurrent: JSON.parse(headAfter.raw[K.current]).elapsed,
      accepted: readBackup(JSON.stringify(exported), LEVELS),
    };
    `
  );
  assert.deepEqual([r.retried, r.recovery, r.barrier], [false, "reload-required", "failed"]);
  assert.equal(r.same, true); // nothing from the old Game or its pending job reached the disk
  assert.deepEqual(r.overlay, []);
  assert.equal(r.complete, false);
  assert.equal(r.file.format, "sudoku-recovery");
  assert.equal(r.file.lastConfirmedHead.data.rev.n, 0);
  assert.equal(JSON.parse(r.file.observedHead.data.raw["sudoku.current"]).elapsed, r.diskElapsed);
  assert.equal(r.file.observedHead.data.raw["sudoku.settings"], '{"scheme":"light"}');
  assert.equal(r.file.memory.data.current.elapsed, 5555);
  assert.equal(r.file.migrationSource.data.raw["sudoku.records"], "{}");
  assert.equal(r.file.observedHead.data.rev.n, 1); // only the other tab's commit
  assert.notEqual(r.file.memory.data.current.elapsed, r.diskCurrent);
  assert.equal(r.accepted.ok, false); // not importable as a v1/v2 backup
});

test("결과를 증명할 레코드도 receipt도 없으면 같은 작업을 자동으로 다시 계획하지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "ev14", initial: { [K.records]: "0" }, deadline: 300 });
    const peer = await open({ name: "ev14", tab: "B" });
    const op = db.operation(inc);
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null }));
    const first = await attempt(() => op.run());
    await peer.operation(() => ({ writes: { [K.settings]: true } })).run(); // the receipt is displaced
    await dropEvidence("ev14"); // and the record is gone: nothing can prove what happened
    const second = await attempt(() => op.run());
    const third = await attempt(() => db.operation(inc).run());
    return { first: first.error, second: second.error, third: third.error, state: op.state, plans: window.plans, stored: await records(peer) };
    `
  );
  assert.deepEqual([r.first, r.second, r.third, r.state], ["unconfirmed", "unconfirmed", "held", "unknown"]);
  assert.deepEqual([r.plans, r.stored], [1, "1"]);
});
