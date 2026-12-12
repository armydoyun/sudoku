// SAVE-01B2B2 후속: 오래된 성공 증거·증거 정합성·prepare 응답 유실·증거 정리·보류 뒤 미저장 메모리. Real Chromium IndexedDB.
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

async function lab(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await context.route("**/save-lab.html", route =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>save lab</title>" })
  );
  await page.goto(server.origin + "/save-lab.html");
  await page.evaluate(async () => {
    window.lab = await import("/tests/browser/helpers/save-authority.mjs");
  });
  return { page };
}
const PREP = `
  const { open, K, attempt, interceptPut, nextCommit, nativeOpen } = window.lab;
  const { createIdbStore } = await import("/js/app/idb-store.js");
  window.plans = 0;
  const inc = read => ({ writes: { [K.records]: (read(K.records).value ?? 0) + 1 }, value: ++window.plans });
  const records = async db => (await db.refresh()).raw[K.records];
  const mute = tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null });
  // Replace or delete one raw record in the save database (test-only tampering).
  const tamper = async (name, key, change) => {
    const db = await nativeOpen(name);
    await new Promise((resolve, reject) => {
      const tx = db.transaction("save", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("save");
      store.get(key).onsuccess = event => {
        const next = change(event.target.result);
        if (next === undefined) store.delete(key);
        else store.put(next, key);
      };
    });
    db.close();
  };
`;
const run = async (page, body, arg) => {
  const out = await page.evaluate(
    `(async (arg) => { try { ${PREP} ${body} } catch (e) { return { thrown: "mark " + window.mark + " " + String(e.code ?? e.message) + "\\n" + e.stack }; } })(${JSON.stringify(arg ?? null)})`
  );
  assert.equal(out?.thrown, undefined, out?.thrown);
  return out;
};

// P1-3
test("prepare 응답 유실 뒤 revoke·acknowledge로 레코드가 사라져도 같은 작업의 pending은 다시 만들어지지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "fu1", initial: { [K.records]: "0" }, deadline: 300 });
    const peer = await open({ name: "fu1", tab: "B" });
    const op = db.operation(inc);
    nextCommit(mute, "intent"); // the record is created, its completion never arrives
    const lost = await attempt(() => op.prepare());
    const [written] = (await peer.inspectIntents()).intents;
    const revoked = await peer.resolveIntent(written.id, "revoke");
    const acknowledged = await peer.resolveIntent(written.id, "acknowledge");
    const afterAck = (await peer.inspectIntents()).intents.length;
    const retry = await attempt(() => op.run());
    const again = await attempt(() => op.run());
    return {
      lost: lost.error, written: [written.class, written.state], revoked: revoked.state, acknowledged: acknowledged.state,
      afterAck, retry: retry.error, again: again.error, state: op.state,
      intents: (await peer.inspectIntents()).intents.length, plans: window.plans, stored: await records(peer),
      rev: peer.display.rev.n,
    };
    `
  );
  assert.equal(r.lost, "unconfirmed"); // the creation's outcome is unknown, not a definite failure
  assert.deepEqual(
    [r.written, r.revoked, r.acknowledged, r.afterAck],
    [["undetermined", "pending"], "revoked", "revoked", 0]
  );
  assert.equal(r.state, "unknown");
  assert.deepEqual([r.retry, r.again], ["unconfirmed", "unconfirmed"]);
  assert.deepEqual([r.intents, r.plans, r.stored, r.rev], [0, 0, "0", 0]); // no new pending, nothing planned or written
});

test("prepare가 확정 실패(abort)면 같은 작업이 이후 한 번 실행된다(결과 불명과 구분)", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "fu2", initial: { [K.records]: "0" } });
    const op = db.operation(inc);
    const restore = interceptPut((_s, tx) => tx.abort(), "intent");
    const failed = await attempt(() => op.run());
    restore();
    const retry = await attempt(() => op.run());
    return { failed: failed.error, state: [op.state], retry: retry.value?.head.rev.n, plans: window.plans };
    `
  );
  assert.deepEqual([r.failed, r.retry, r.plans], ["abort", 1, 1]);
});

// P1-2
test("증거 정합성: 작성자·ID·epoch·revision 모순은 성공도 재실행 허가도 아니다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "fu3", initial: { [K.records]: "0" } });
    const peer = await open({ name: "fu3", tab: "B" });
    const op = db.operation(inc);
    await op.run(); // committed at revision 1 by tab A
    const key = "intent:" + op.id;
    const stored = async () => (await peer.inspectIntents()).intents.find(i => i.id === op.id);
    const original = await (async () => {
      const handle = await nativeOpen("fu3");
      const value = await new Promise(res => { const q = handle.transaction("save").objectStore("save").get(key); q.onsuccess = () => res(q.result); });
      handle.close();
      return value;
    })();
    const checks = {};
    const bad = async (name, change) => {
      await tamper("fu3", key, () => change(structuredClone(original)));
      const fresh = await open({ name: "fu3", tab: "A" });
      checks[name] = {
        confirm: (await attempt(() => fresh.confirm(op.id))).error ?? "ok",
        other: (await attempt(async () => (await open({ name: "fu3", tab: "C" })).confirm(op.id))).error ?? "ok",
        class: (await stored())?.class,
        problem: (await stored())?.problem,
      };
      fresh.close();
    };
    await bad("future-rev", e => ({ ...e, rev: { n: 9, tab: "A" } }));
    await bad("same-rev-other-author", e => ({ ...e, tab: "B", rev: { n: 1, tab: "B" } }));
    await bad("same-rev-other-outcome", e => ({ ...e, outcome: "forged" }));
    await bad("other-epoch", e => ({ ...e, epoch: "elsewhere" }));
    await bad("other-id", e => ({ ...e, id: "another" }));
    await bad("noop-future-rev", e => ({ epoch: e.epoch, format: 1, id: e.id, tab: e.tab, state: "noop", rev: { n: 5, tab: "A" } }));
    await tamper("fu3", key, () => original);
    // settle (an operation with unknown outcome) must agree with confirm on the same damaged evidence
    const settleOp = db.operation(inc);
    nextCommit(mute);
    const lost = await attempt(() => settleOp.run());
    await tamper("fu3", "intent:" + settleOp.id, e => ({ ...e, rev: { n: 9, tab: "A" } }));
    const settled = await attempt(() => settleOp.run());
    // resolveIntent must not revoke a pending record that does not belong to its key
    await tamper("fu3", "intent:ghost", () => ({ format: 1, epoch: "fu3-epoch", id: "other", tab: "Z", state: "pending" }));
    const resolved = await peer.resolveIntent("ghost", "revoke");
    const kept = await new Promise(async res => { const h = await nativeOpen("fu3"); const q = h.transaction("save").objectStore("save").get("intent:ghost"); q.onsuccess = () => { h.close(); res(q.result.state); }; });
    return { checks, lost: lost.error, settled: settled.error, resolved: resolved.state, kept, plans: window.plans };
    `
  );
  for (const [name, c] of Object.entries(r.checks)) {
    assert.notEqual(c.confirm, "ok", name + " must not confirm");
    assert.notEqual(c.other, "ok", name + " must not confirm for another author");
    assert.equal(c.class, "damaged", name);
  }
  assert.equal(r.checks["future-rev"].confirm, "evidence-corrupt");
  assert.equal(r.checks["same-rev-other-author"].confirm, "evidence-owner"); // not the author asking
  assert.equal(r.checks["same-rev-other-outcome"].confirm, "evidence-corrupt");
  assert.equal(r.checks["other-epoch"].confirm, "evidence-epoch");
  assert.equal(r.checks["other-id"].confirm, "evidence-owner");
  assert.equal(r.checks["noop-future-rev"].confirm, "evidence-corrupt");
  assert.equal(r.lost, "unconfirmed");
  assert.equal(r.settled, "evidence-corrupt"); // settle agrees with confirm
  assert.deepEqual([r.resolved, r.kept], ["damaged", "pending"]); // not revoked
  assert.equal(r.plans, 2);
});

// P1-1
test("오래된 성공 증거는 다른 탭이 바꾼 최신 원문을 seen에 반영하지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const mk = async name => {
      const db = await open({ name, initial: { [K.records]: "0" }, deadline: 300 });
      const store = createIdbStore(db, "A");
      store.note(K.settings, null); // the guard basis: this tab last saw no settings
      return { db, peer: await open({ name, tab: "B" }), store };
    };
    const job = tx => async transact => (await transact(read => ({ writes: { [K.settings]: { a: 1 } }, guard: [K.settings], value: 1 }))).result;
    const out = {};
    const step = (name, f) => f().catch(e => { out[name + "Error"] = e.code + ":" + e.stack; });
    // lost response, then another tab changes the SAME key
    {
      const { db, peer, store } = await mk("fu4");
      nextCommit(mute);
      const first = await store.keepAsync("settings", job());
      await peer.operation(() => ({ writes: { [K.settings]: { b: 2 } } })).run();
      const retried = await store.retry(); window.mark = "d";
      const head = await peer.refresh();
      out.same = {
        first, retried, recovery: store.recovery, seen: store.seen(K.settings) ?? null, head: head.raw[K.settings], rev: head.rev.n,
        displayed: store.text(K.settings),
      };
      const barrier = await store.transaction(() => ({ writes: { [K.settings]: { c: 3 } }, guard: [K.settings], value: 1 }));
      out.same.barrier = barrier.result;
      out.same.after = (await peer.refresh()).raw[K.settings];
    }
    // lost response, then another tab changes only ANOTHER key: the committed revision is still older than the head
    {
      const { peer, store } = await mk("fu5");
      nextCommit(mute);
      const first = await store.keepAsync("settings", job());
      await peer.operation(() => ({ writes: { [K.current]: null, [K.records]: "7" } })).run();
      const retried = await store.retry();
      const head = await peer.refresh();
      out.other = { first, retried, recovery: store.recovery, seen: store.seen(K.settings) ?? null, head: head.raw[K.settings] };
    }
    // lost response and nothing else happened: the proven commit is the head itself and settles normally
    {
      const { peer, store } = await mk("fu6");
      nextCommit(mute);
      const first = await store.keepAsync("settings", job());
      const retried = await store.retry();
      out.none = { first, retried, recovery: store.recovery, seen: store.seen(K.settings), head: (await peer.refresh()).raw[K.settings] };
    }
    return out;
    `
  );
  // the other tab's newer value of the same key is never recorded as what this tab saw
  assert.equal(r.same.first, "failed");
  assert.equal(r.same.retried, false);
  assert.equal(r.same.recovery, "reload-required");
  assert.notEqual(r.same.seen, '{"b":2}');
  assert.equal(r.same.head, '{"b":2}');
  assert.equal(r.same.rev, 2);
  assert.equal(r.same.barrier, "failed");
  assert.equal(r.same.after, '{"b":2}'); // the newer head is never moved back or overwritten
  // a later change of another key also leaves this tab unable to tell its own value from the head's
  assert.equal(r.other.recovery, "reload-required");
  assert.notEqual(r.other.seen, r.other.head);
  // the head is the proven commit itself: a normal settlement
  assert.deepEqual([r.none.retried, r.none.recovery, r.none.seen, r.none.head], [true, null, '{"a":1}', '{"a":1}']);
});

// P2-1
test("직접 transaction의 확정 실패는 증거를 쌓지 않고 작은 한도에서도 정상 저장이 이어진다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "fu7", initial: { [K.records]: "0" }, maxIntents: 2 });
    const store = createIdbStore(db, "A");
    const count = async () => (await db.inspectIntents()).intents.map(i => i.state);
    const results = [];
    for (let i = 0; i < 8; i++) {
      const restore = interceptPut((_s, tx) => tx.abort());
      results.push((await store.transaction(inc)).result);
      restore();
    }
    await db.flushEvidence();
    const leftover = await count();
    const ok = await store.transaction(inc);
    await db.flushEvidence();
    return { results, leftover, ok: ok.result, afterOk: await count(), stored: await records(db) };
    `
  );
  assert.deepEqual(r.results, Array(8).fill("failed"));
  assert.deepEqual([r.leftover, r.ok, r.afterOk, r.stored], [[], "ok", [], "1"]);
});

test("keepAsync 취소·교체와 연결 교체 뒤 버려진 idle 작업의 증거가 정리된다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const first = await open({ name: "fu8", initial: { [K.records]: "0" }, maxIntents: 2 });
    const store = createIdbStore(first, "A");
    const count = async db => (await db.inspectIntents()).intents.map(i => i.state);
    // a failing job waits with a pending record; replacing it (same id) abandons that record
    for (let i = 0; i < 6; i++) {
      const restore = interceptPut((_s, tx) => tx.abort());
      await store.keepAsync("job", async tx => (await tx(inc)).result);
      restore();
    }
    await first.flushEvidence();
    const afterReplace = await count(first);
    // swap the connection while one job waits: the old connection's record must not accumulate
    const restore = interceptPut((_s, tx) => tx.abort());
    await store.keepAsync("swap", async tx => (await tx(inc)).result);
    restore();
    const second = await open({ name: "fu8", tab: "A", maxIntents: 2 });
    await store.replaceAuthority(second);
    await store.retry();
    await second.flushEvidence();
    const afterSwap = await count(second);
    const ok = await store.transaction(inc);
    await second.flushEvidence();
    // a different tab's pending evidence is never touched by this tab's cleanup
    const other = await open({ name: "fu8", tab: "B", maxIntents: 2 });
    const foreign = other.operation(inc);
    await foreign.prepare();
    const mine = await store.transaction(inc);
    await second.flushEvidence();
    return { afterReplace, afterSwap, ok: ok.result, mine: mine.result, foreign: await count(second), stored: await records(second) };
    `
  );
  assert.deepEqual(r.afterReplace.length <= 1, true, "only the live job's record remains: " + r.afterReplace);
  assert.deepEqual(r.afterSwap, []);
  assert.deepEqual([r.ok, r.mine], ["ok", "ok"]);
  assert.deepEqual(r.foreign, ["pending"]); // another document's pending record stays
});

test("두 탭이 같은 한도에 동시에 닿아도 한도를 넘기지 않고 거절은 쓰기 전이다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const a = await open({ name: "fu9", initial: { [K.records]: "0" }, maxIntents: 3 });
    const b = await open({ name: "fu9", tab: "B", maxIntents: 3 });
    const ops = [];
    for (let i = 0; i < 4; i++) { ops.push(a.operation(inc)); ops.push(b.operation(inc)); }
    const settled = await Promise.all(ops.map(op => attempt(() => op.prepare().then(() => op.state))));
    const intents = (await a.inspectIntents()).intents;
    return { total: intents.length, errors: settled.map(s => s.error ?? "ok"), plans: window.plans };
    `
  );
  assert.equal(r.total, 3);
  assert.equal(r.errors.filter(e => e === "evidence-full").length, 5);
  assert.equal(r.plans, 0);
});

// P2-2
test("reload-required 뒤 새로 바뀐 설정·판·퀴즈도 복구 내보내기에 남고 null 삭제와 부재를 구분한다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { initial } = window.lab;
    const db = await open({ name: "fu10", initial: initial(), deadline: 300 });
    const peer = await open({ name: "fu10", tab: "B" });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const before = session.memoryRecovery();
    // nothing is waiting, then the record of a first job is revoked from outside: reload-required
    const restore = interceptPut((_s, tx) => tx.abort());
    const game = session.saved();
    game.elapsed = 111;
    session.persistGame(game);
    await afterDirty(store);
    restore();
    const [waiting] = (await peer.inspectIntents()).intents.filter(i => i.state === "pending");
    await peer.resolveIntent(waiting.id, "revoke");
    await store.retry();
    const held = store.recovery;
    // after the hold: changes of other keys that had no waiting job before
    session.saveSettings({ ...session.settings(), scheme: "light" });
    const exported = session.memoryRecovery();
    return { before, held, exported, status: store.status };
    `
  );
  assert.deepEqual(r.before.pending, []);
  assert.equal(r.held, "reload-required");
  assert.ok(r.exported.pending.includes("sudoku.current"));
  assert.ok(r.exported.pending.includes("sudoku.settings")); // changed after the hold, no waiting job before it
  assert.equal(r.exported.settings.scheme, "light");
  assert.equal(r.exported.current.elapsed, 111);
  assert.equal(r.status, "failed");
});

// P1-3A: the recovery read proved the record exists; the commit path may only consume it.
test("복구 읽기 뒤 revoke·acknowledge가 끼어들어도 기존 ID의 증거는 다시 만들어지지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const db = await open({ name: "fu11", initial: { [K.records]: "0" }, deadline: 300 });
    const handle = await nativeOpen("fu11");
    const op = db.operation(inc);
    nextCommit(mute, "intent"); // 1. the record is created, the completion is lost
    const lost = await attempt(() => op.prepare());
    const key = "intent:" + op.id;
    // 3. revoke + acknowledge (the record is gone) is queued the moment the author's recovery read starts, so it is
    // ordered after that read and before anything the author writes next
    const transaction = IDBDatabase.prototype.transaction;
    let armed = true;
    IDBDatabase.prototype.transaction = function (...a) {
      const tx = transaction.apply(this, a);
      if (armed && a[1] === "readonly") {
        armed = false;
        handle.transaction("save", "readwrite").objectStore("save").delete(key);
      }
      return tx;
    };
    const resumed = await attempt(() => op.run()); // 2. read pending, 4. resume the commit path
    IDBDatabase.prototype.transaction = transaction;
    const peer = await open({ name: "fu11", tab: "B" });
    const again = await attempt(() => op.run());
    return {
      lost: lost.error, resumed: resumed.error ?? "ok", again: again.error ?? "ok", plans: window.plans,
      intents: (await peer.inspectIntents()).intents.length, stored: await records(peer), rev: peer.display.rev.n,
    };
    `
  );
  assert.equal(r.lost, "unconfirmed");
  assert.notEqual(r.resumed, "ok");
  assert.notEqual(r.again, "ok");
  // 5. no record was recreated, nothing was planned, the game data did not change
  assert.deepEqual([r.intents, r.plans, r.stored, r.rev], [0, 0, "0", 0]);
});

// P1-2A
test("영속 증거가 없을 때의 receipt fallback도 작성자가 맞아야 성공으로 인정한다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const out = {};
    for (const [name, author] of [["fu12", "A"], ["fu13", "B"]]) {
      const db = await open({ name, initial: { [K.records]: "0" }, deadline: 300 });
      const op = db.operation(inc);
      nextCommit(mute); // committed, response lost: the operation is unknown
      const lost = await attempt(() => op.run());
      // the record is gone; the head's receipt is the only evidence, written by "author"
      await tamper(name, "intent:" + op.id, () => undefined);
      if (author !== "A") await tamper(name, "head", h => ({ ...h, rev: { ...h.rev, tab: author } }));
      const confirm = await attempt(async () => (await open({ name })).confirm(op.id));
      const settled = await attempt(() => op.run());
      out[name] = { lost: lost.error, confirm: confirm.error ?? "ok", settled: settled.error ?? "ok" };
    }
    // neither a record nor a receipt: held, never replanned
    const db = await open({ name: "fu14", initial: { [K.records]: "0" }, deadline: 300 });
    const op = db.operation(inc);
    nextCommit(mute);
    await attempt(() => op.run());
    await tamper("fu14", "intent:" + op.id, () => undefined);
    await tamper("fu14", "head", h => ({ ...h, receipt: { id: "other", outcome: "ok" } }));
    out.none = {
      confirm: (await attempt(async () => (await open({ name: "fu14" })).confirm(op.id))).error,
      settled: (await attempt(() => op.run())).error,
      plans: window.plans,
    };
    return out;
    `
  );
  assert.deepEqual(r.fu12, { lost: "unconfirmed", confirm: "ok", settled: "ok" }); // same author: normal recovery
  assert.deepEqual(r.fu13, { lost: "unconfirmed", confirm: "unconfirmed", settled: "unconfirmed" }); // other author
  assert.deepEqual(r.none, { confirm: "unconfirmed", settled: "unconfirmed", plans: 3 });
});

// Session level: an old commit proof never grants the newest text as the guard basis (normal and practice slots).
test("실제 session의 일반 판·연습 판: 오래된 커밋 증거가 최신 guard를 부여하지 않는다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { createPractice } = await import("/js/core/practice.js");
    const { TUTORIAL } = await import("/js/core/tutorial.js");
    const { initial } = window.lab;
    const out = {};
    const practiceKey = K.practice + "." + TUTORIAL[0].technique;
    for (const kind of ["normal", "practice"]) {
      const name = "fu-" + kind;
      const db = await open({ name, initial: initial(), deadline: 300 });
      const peer = await open({ name, tab: "B" });
      const { store, session } = idbSession(db, "A");
      await afterDirty(store);
      const key = kind === "normal" ? K.current : practiceKey;
      let game;
      if (kind === "normal") game = session.saved();
      else {
        game = Object.assign(createPractice(TUTORIAL[0].technique, 0), { attemptId: "practice-A" });
        store.note(key, null);
      }
      game.elapsed = 777;
      nextCommit(mute); // the commit lands, its response is lost
      session.persistGame(game);
      await afterDirty(store);
      // another tab then changes the SAME key
      await peer.operation(() => ({ writes: { [key]: { other: kind } } })).run();
      const peerText = (await peer.refresh()).raw[key];
      await store.retry();
      out[kind] = {
        recovery: store.recovery,
        seenIsPeer: store.seen(key) === peerText,
        after: (await peer.refresh()).raw[key] === peerText,
      };
      game.elapsed = 888;
      session.persistGame(game); // a later save of the old Game must not overwrite
      await store.retry();
      out[kind].later = (await peer.refresh()).raw[key] === peerText;
    }
    return out;
    `
  );
  for (const kind of ["normal", "practice"]) {
    assert.deepEqual(r[kind], { recovery: "reload-required", seenIsPeer: false, after: true, later: true }, kind);
  }
});

test("reload-required 뒤 퀴즈 변경과 null 삭제 의도는 변경 없음과 구분된다", async t => {
  const { page } = await lab(t);
  const r = await run(
    page,
    `
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { initial } = window.lab;
    const db = await open({ name: "fu15", initial: initial(), deadline: 300 });
    const peer = await open({ name: "fu15", tab: "B" });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const restore = interceptPut((_s, tx) => tx.abort());
    const game = session.saved();
    game.elapsed = 5;
    session.persistGame(game);
    await afterDirty(store);
    restore();
    const [waiting] = (await peer.inspectIntents()).intents.filter(i => i.state === "pending");
    await peer.resolveIntent(waiting.id, "revoke");
    await store.retry();
    const held = store.recovery;
    const unchanged = session.memoryRecovery();
    session.saveQuiz({ round: 3 });
    const changed = session.memoryRecovery();
    session.saveQuiz(null); // the user cleared the quiz: a deletion intent, not "no change"
    const cleared = session.memoryRecovery();
    return { held, unchanged, changed, cleared };
    `
  );
  assert.equal(r.held, "reload-required");
  assert.equal(r.unchanged.pending.includes("sudoku.quiz"), false);
  assert.equal(r.unchanged.quiz, null);
  assert.equal(r.changed.pending.includes("sudoku.quiz"), true);
  assert.deepEqual(r.changed.quiz, { round: 3 });
  assert.equal(r.cleared.pending.includes("sudoku.quiz"), true);
  assert.equal(r.cleared.quiz, null); // null value + pending key = deletion intent
});

test("default evidence limit admits one of two writers at 255 without losing pending records", async t => {
  const { page: a } = await lab(t);
  const b = await a.context().newPage();
  await b.goto(a.url());
  const pending = await a.evaluate(async () => {
    const { MAX_INTENTS, openAuthority } = await import("/js/app/save-authority.js");
    const authority = await openAuthority({ name: "save-default-limit", epoch: "limit", tab: "A", initial: {} });
    window.limitAuthority = authority;
    window.limitOperation = () =>
      authority.operation(() => {
        throw new Error("prepare must not run a save plan");
      });
    const ids = [];
    for (let n = 0; n < MAX_INTENTS - 1; n++) {
      const operation = window.limitOperation();
      await operation.prepare();
      ids.push(operation.id);
    }
    return ids;
  });
  assert.equal(pending.length, 255);
  await b.evaluate(async () => {
    const { openAuthority } = await import("/js/app/save-authority.js");
    const authority = await openAuthority({ name: "save-default-limit", epoch: "limit", tab: "B" });
    window.limitOperation = () =>
      authority.operation(() => {
        throw new Error("prepare must not run a save plan");
      });
  });
  const raced = await Promise.all(
    [a, b].map(page =>
      page.evaluate(async () => {
        const operation = window.limitOperation();
        try {
          await operation.prepare();
          return { id: operation.id, outcome: "prepared" };
        } catch (error) {
          return { id: operation.id, outcome: error.code };
        }
      })
    )
  );
  assert.deepEqual(raced.map(item => item.outcome).sort(), ["evidence-full", "prepared"]);
  const { head, intents } = await a.evaluate(() => window.limitAuthority.inspectIntents());
  assert.deepEqual(head.rev, { n: 0, tab: "" });
  assert.ok(intents.every(intent => intent.state === "pending"));
  assert.deepEqual(
    intents.map(intent => intent.id).sort(),
    [...pending, raced.find(item => item.outcome === "prepared").id].sort()
  );
});
