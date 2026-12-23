// Standalone diagnostic. Run with node --test tests/compat/d4-crash.mjs.
// Only kill the temporary Chromium process created by this test. Observe LS flush timing,
// then remove just the synthetic DB in the isolated origin to distinguish a second failure.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeD4Suite } from "../browser/helpers/native-d4.mjs";
import {
  db,
  game,
  lsRaw,
  openProduct,
  pause,
  playAndSave,
  since,
  switchToIdb,
} from "../browser/helpers/native-d4-flow.mjs";

const suite = nativeD4Suite("d4-crash");
const G = "sudoku.saveTransition";
const M = "sudoku.saveAuthority";
const K = "sudoku.current";
const write = e => /^(ls:|idb:(put|add|delete|created))/.test(e.kind);

async function start(run, seed, path) {
  const token = await seed.eval(() => crypto.randomUUID());
  await seed.leave("assign", path + "?visit=" + token);
  const doc = await run.doc(path);
  assert.equal(await doc.eval(() => new URL(location.href).searchParams.get("visit")), token);
  await doc.eval(() => window.__until(() => ["hold", "menu"].includes(document.body.dataset.screen)));
  await pause(doc, 800);
  const state = await doc.eval(() => ({
    screen: document.body.dataset.screen,
    reason: document.querySelector("#start-panel")?.dataset.holdReason ?? null,
  }));
  return { doc, state: { ...state, writes: (await since(doc, 0)).filter(write).map(e => e.kind) } };
}

for (const delay of [0, 7000]) {
  test("R10 after confirmed transition and input, SIGKILL delay " + delay, async t => {
    const run = await suite.start(t);
    const raw = JSON.stringify(game("flush-" + delay));
    const legacy = await openProduct(run, { [K]: raw });
    await pause(legacy, 7000);
    const a = await switchToIdb(run, legacy);
    const cell = await playAndSave(a);
    const before = await lsRaw(a);
    const confirmed = await db(a);
    assert.equal(JSON.parse(confirmed.head.raw[K]).board[cell], "5");
    assert.equal(confirmed.source.raw[K], raw);
    assert.equal(before[G], before[M]);
    assert.equal(JSON.parse(before[G]).epoch, confirmed.head.epoch);
    if (delay) await pause(a, delay);
    run.process.kill("SIGKILL");
    await run.exited;
    await run.launch();
    const seed = await run.doc("/seed.html");
    t.diagnostic(JSON.stringify({ docs: [...run.docs.values()].map(d => [d.path, d.claimed]) }));
    const ls = await lsRaw(seed);
    const names = await seed.eval(async () => (await indexedDB.databases()).map(d => d.name));
    const report = {
      delay,
      cell,
      confirmedRev: confirmed.head.rev,
      receipt: confirmed.head.receipt.id,
      guard: !!ls[G],
      marker: !!ls[M],
      names,
    };
    t.diagnostic(JSON.stringify(report));
    assert.equal(ls[K], raw);
    assert.deepEqual(names, ["sudoku.save"]);
    const disk = await db(seed);
    assert.deepEqual(disk.head, confirmed.head);
    assert.deepEqual(disk.source, confirmed.source);
    if (ls[G]) assert.equal(ls[G], before[G]);
    if (ls[M]) assert.equal(ls[M], before[M]);
    const { doc, state } = await start(run, seed, "/peer.html");
    t.diagnostic(JSON.stringify({ afterKill: state }));
    assert.equal(state.screen, ls[G] && ls[M] ? "menu" : "hold");
    if (state.screen === "hold") assert.deepEqual(state.writes, []);
    assert.deepEqual((await db(doc)).head, confirmed.head);
    assert.deepEqual(await lsRaw(doc), ls);
    // Second failure is injected, never inferred from SIGKILL.
    await doc.leave("assign", "/seed.html");
    const lab = await run.doc("/seed.html");
    await lab.eval(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.deleteDatabase("sudoku.save");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => resolve(true);
        })
    );
    const afterDelete = await lab.eval(async () => ({
      names: await indexedDB.databases(),
      g: localStorage.getItem("sudoku.saveTransition"),
      m: localStorage.getItem("sudoku.saveAuthority"),
    }));
    t.diagnostic(JSON.stringify({ afterDelete }));
    assert.deepEqual(afterDelete.names, []);
    assert.deepEqual(await lsRaw(lab), ls);
    const next = await start(run, lab, "/peer.html");
    const rest = await lsRaw(next.doc);
    const oldValue = JSON.parse(rest[K]).board[cell];
    t.diagnostic(JSON.stringify({ afterExternalDbDeletion: next.state, oldValue }));
    t.diagnostic(
      JSON.stringify({
        navigation: next.doc.hello.navigation,
        observed: await next.doc.eval(async () => ({
          keys: Object.keys(localStorage),
          names: await indexedDB.databases(),
        })),
        events: (await since(next.doc, 0)).filter(e => e.kind.startsWith("idb:")),
      })
    );
    assert.equal(next.state.screen, ls[G] || ls[M] ? "hold" : "menu");
    assert.deepEqual(next.state.writes, []);
    assert.deepEqual(rest, ls);
    assert.equal(oldValue, "0");
    assert.deepEqual(await next.doc.eval(async () => (await indexedDB.databases()).map(d => d.name)), []);
  });
}
