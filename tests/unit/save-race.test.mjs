import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../../js/app/store.js";
import { KEYS as K } from "../../js/app/storage.js";
import { fixture, plan, facts, propagation } from "../helpers/save-race.mjs";

function old(area, locks, tab, kind, basis) {
  const store = createStore({ area, tab, locks });
  store.note(K.current, basis);
  return store.transaction(plan(store, tab, kind)).then(r => ({ result: r.result, dup: r.value?.score?.duplicate }));
}

for (const mode of ["shared", "delayed", "rev-first", "attempts-first"]) {
  for (const kind of ["same", "different", "guard"]) {
    test(mode + " / " + kind, async () => {
      const { disk, areas, propagate } = propagation(fixture(), mode === "shared");
      const queue = [],
        trace = [],
        results = [];
      let live = 0,
        max = 0;
      const basis = disk.get(K.current);
      const locks = {
        request(name, job) {
          return new Promise(resolve =>
            queue.push(() => {
              max = Math.max(max, ++live);
              trace.push("enter");
              const out = job();
              trace.push("exit");
              live--;
              resolve(out);
            })
          );
        },
      };
      const jobs = areas.map((area, i) => old(area, locks, i ? "B" : "A", kind, basis));
      assert.equal(queue.length, 2);
      queue.shift()();
      if (mode === "rev-first" || mode === "attempts-first") propagate(mode === "rev-first" ? K.rev : K.attempts);
      queue.shift()();
      results.push(...(await Promise.all(jobs)));
      const f = facts(Object.fromEntries(disk));
      assert.equal(max, 1);
      assert.deepEqual(trace, ["enter", "exit", "enter", "exit"]);
      if (kind === "guard") assert.equal(results[1].result, mode === "shared" ? "conflict" : "ok");
      if (kind === "same") assert.equal(results[1].dup, ["shared", "attempts-first"].includes(mode));
      if (kind === "different") {
        assert.equal(f.wins, mode === "shared" ? 2 : 1);
        assert.equal(f.history, mode === "shared" ? 2 : 1);
        assert.equal(f.library.length, ["shared", "attempts-first"].includes(mode) ? 0 : 1);
      }
      assert.equal(results[0].result, "ok");
      if (kind === "guard") assert.equal(f.current, mode === "shared" ? "A" : "B");
      else {
        assert.equal(results[1].result, "ok");
        assert.equal(results[0].dup, false);
        if (kind === "same") {
          assert.equal(f.wins, 1);
          assert.equal(f.history, 1);
          assert.equal(f.rev.n, mode === "rev-first" ? 3 : 2);
        } else {
          assert.equal(results[1].dup, false);
          assert.deepEqual(
            [...f.done].sort(),
            ["shared", "attempts-first"].includes(mode) ? ["lab-0", "lab-1"] : ["lab-1"]
          );
          assert.deepEqual(f.library, ["shared", "attempts-first"].includes(mode) ? [] : ["lab-0"]);
        }
      }
    });
  }
}

test("per-write recheck needs durable evidence and all synchronous store paths", async () => {
  const marker = "sudoku.saveAuthority";
  const {
    disk,
    areas: [migration, stale],
  } = propagation(fixture());
  const locks = { request: async (_name, job) => job() };
  const store = createStore({ area: stale, locks, tab: "old" });
  // A migration and a per-write marker check both take the old exclusive lock.
  await locks.request("sudoku.storage", () => migration.setItem(marker, "new"));
  const missed = await store.transaction(() =>
    stale.getItem(marker) === null ? { writes: { [K.current]: "masked by stale marker" }, value: "wrote" } : null
  );
  assert.equal(missed.value, "wrote");
  // An IDB recheck inside the asynchronous transaction could see the new head. The direct
  // synchronous API still performs disk writes without ever entering that callback.
  assert.equal(await locks.request("sudoku.storage", async () => "head-exists"), "head-exists");
  assert.equal(store.commit({ [K.current]: "bypassed the transaction" }), "ok");
  assert.equal(store.quarantine(K.current, "unreadable", "json"), true);
  assert.equal(disk.get(K.current), '"bypassed the transaction"');
  assert.equal(disk.get(marker), "new");
});
