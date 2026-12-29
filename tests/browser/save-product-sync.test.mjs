import assert from "node:assert/strict";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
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

async function product(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const peer = await context.newPage();
  const lab = server.origin + "/sync-peer.html";
  await peer.route(lab, route => route.fulfill({ contentType: "text/html", body: "<title>Save peer</title>" }));
  await peer.goto(lab);
  const initial = { ...serializeGame(createGame(42, "easy")), attemptId: "initial" };
  assert.equal(
    await peer.evaluate(async initial => {
      const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
      const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
      localStorage.setItem("sudoku.current", JSON.stringify(initial));
      const result = await migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: "migration",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
      });
      window.peer = await openAuthority({ name: SAVE_DB, epoch: result.epoch, tab: "peer" });
      return result.kind;
    }, initial),
    "migrated"
  );
  const page = await context.newPage();
  await useProductStartup(page);
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveSession && window.testStartup.store.status === "clean");
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  return { page, peer };
}

const peerCommit = (peer, attemptId) =>
  peer.evaluate(async attemptId => {
    const { head } = await window.peer
      .operation(read => ({
        writes: { "sudoku.current": { ...read("sudoku.current").value, attemptId, elapsed: 700 } },
      }))
      .run();
    return { raw: head.raw["sudoku.current"], revision: head.rev };
  }, attemptId);
const disk = peer =>
  peer.evaluate(async () => {
    const head = await window.peer.refresh();
    return { raw: head.raw["sudoku.current"], revision: head.rev };
  });
const adopted = (page, raw) =>
  page.waitForFunction(
    raw => {
      const { store } = window.testStartup;
      return (
        store.text("sudoku.current") === raw &&
        store.seen("sudoku.current") === raw &&
        window.testSaveSession.saved()?.attemptId === JSON.parse(raw).attemptId
      );
    },
    raw,
    { timeout: 3000 }
  );
/**
 * peer 탭에서 저장 표식을 다른 epoch로 바꾸고, page에서도 그 값이 보일 때까지 기다린다. 두 탭은 렌더러가 달라 localStorage 변경이
 * 늦게 전해질 수 있다 — 기다리지 않으면 바뀌기 전의 표식으로 복원돼 다른 경우를 시험하게 된다
 */
const replaceMarker = async (page, peer) => {
  const marker = '{"format":1,"epoch":"different-epoch"}';
  const key = await peer.evaluate(async marker => {
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    localStorage.setItem(SAVE_MARKER, marker);
    return SAVE_MARKER;
  }, marker);
  await page.waitForFunction(([key, marker]) => localStorage.getItem(key) === marker, [key, marker]);
};

const pageshow = page => page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

test("product focus, visible visibilitychange and storage hints adopt exact idle IDB heads", async t => {
  const { page, peer } = await product(t);
  await page.locator("#continue-game").click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
  await page.locator("#go-home").click();
  await page.waitForFunction(() => window.testStartup.store.status === "clean");

  for (const tab of [page, peer]) {
    const cdp = await tab.context().newCDPSession(tab);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  }
  await page.bringToFront();
  await page.evaluate(() => {
    window.nativeFocus = 0;
    // Browser tab activation can also deliver visibilitychange. Isolate the focus listener.
    window.ignoreVisibility = event => event.stopImmediatePropagation();
    document.addEventListener("visibilitychange", window.ignoreVisibility, true);
    addEventListener("focus", event => {
      if (event.isTrusted) window.nativeFocus++;
    });
  });
  await peer.bringToFront();
  await page.waitForFunction(() => !document.hasFocus(), undefined, { timeout: 3000, polling: 20 });
  const focused = await peerCommit(peer, "focus");
  await page.bringToFront();
  await adopted(page, focused.raw);
  assert.equal(await page.evaluate(() => window.nativeFocus), 1);

  const visible = await peerCommit(peer, "visibility");
  await page.evaluate(() => {
    document.removeEventListener("visibilitychange", window.ignoreVisibility, true);
    if (document.visibilityState !== "visible") throw new Error("visible tab required");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await adopted(page, visible.raw);

  const storage = await peerCommit(peer, "storage");
  await page.evaluate(() => {
    addEventListener("storage", event => {
      if (event.isTrusted) window.nativeStorageKey = event.key;
    });
  });
  await peer.evaluate(() => localStorage.setItem("save-sync-test-hint", "unrelated payload"));
  await adopted(page, storage.raw);
  assert.equal(await page.evaluate(() => window.nativeStorageKey), "save-sync-test-hint");
  assert.deepEqual(await disk(peer), storage);
});

for (const state of ["playing", "unsaved in menu"]) {
  test(`product sync preserves ${state} progress and its old guard against a peer commit`, async t => {
    const { page, peer } = await product(t);
    await page.locator("#continue-game").click();
    await page.waitForFunction(() => document.body.dataset.screen === "play");
    const before = await page.evaluate(async state => {
      const { store } = window.testStartup;
      const ourGame = (window.ourGame = window.testSaveSession.saved());
      if (state === "unsaved in menu") {
        document.getElementById("go-home").click();
        await store.transaction(() => null);
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (scope, mode, options) {
          if (mode === "readwrite") throw new DOMException("", "InvalidStateError");
          return transaction.call(this, scope, mode, options);
        };
        try {
          ourGame.elapsed = 1234;
          window.testSaveSession.persistGame(ourGame);
          const { afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
          await afterDirty(store);
          if (!store.pending("sudoku.current")) throw new Error("expected failed local save");
        } finally {
          IDBDatabase.prototype.transaction = transaction;
        }
      }
      return store.seen("sudoku.current");
    }, state);
    const latest = await peerCommit(peer, "peer-conflict");
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await page.waitForFunction(() => window.testStartup.store.conflictId === "sudoku.current", undefined, {
      timeout: 3000,
    });
    assert.deepEqual(
      await page.evaluate(() => {
        const { store } = window.testStartup;
        return [
          window.testSaveSession.saved() === window.ourGame,
          store.pending("sudoku.current"),
          store.seen("sudoku.current"),
          store.text("sudoku.current"),
          store.status,
        ];
      }),
      [true, true, before, latest.raw, "conflict"]
    );
    assert.equal(
      await page.evaluate(async () => {
        const { store } = window.testStartup;
        const key = "sudoku.current";
        return (await store.transaction(() => ({ writes: { [key]: { attemptId: "overwrite" } }, guard: [key] })))
          .result;
      }),
      "conflict"
    );
    assert.deepEqual(await disk(peer), latest);
  });
}

test("product persisted pageshow revalidates IDB and adopts a peer commit", async t => {
  const { page, peer } = await product(t);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  const latest = await peerCommit(peer, "restored");
  await pageshow(page);
  await adopted(page, latest.raw);
  assert.equal(
    await page.evaluate(async () => {
      const { store } = window.testStartup;
      return (await store.transaction(() => ({ writes: { "sudoku.records": { restored: true } } }))).result;
    }),
    "ok"
  );
});

for (const failure of ["closed", "refresh", "marker", "legacy-source", "transition", "transition-removed"]) {
  test(`product IDB synchronization does not grant writes after ${failure} failure`, async t => {
    const { page, peer } = await product(t);
    const original = await disk(peer);
    const state = await page.evaluate(async failure => {
      const { store, close } = window.testStartup;
      const { SAVE_MARKER, SAVE_TRANSITION } = await import("/js/app/save-startup.js");
      const marker = localStorage.getItem(SAVE_MARKER);
      const guard = localStorage.getItem(SAVE_TRANSITION);
      if (guard === null) throw new Error("the product transition left no G");
      const legacy = localStorage.getItem("sudoku.current");
      const authorityChanged = failure !== "closed" && failure !== "refresh";
      const transaction = IDBDatabase.prototype.transaction;
      if (failure === "closed") close();
      if (failure === "refresh") {
        IDBDatabase.prototype.transaction = function (scope, mode, options) {
          if (mode === "readonly") throw new DOMException("", "InvalidStateError");
          return transaction.call(this, scope, mode, options);
        };
      }
      if (failure === "marker") localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"invalid-on-return"}');
      if (failure === "legacy-source") localStorage.setItem("sudoku.current", " null");
      // R2·D′: G changed or removed after the authority was accepted stops writes like a marker change.
      if (failure === "transition") localStorage.setItem(SAVE_TRANSITION, '{"format":1,"epoch":"invalid-on-return"}');
      if (failure === "transition-removed") localStorage.removeItem(SAVE_TRANSITION);
      const changed = new Promise(resolve => store.onStatus(status => status === "failed" && resolve()));
      let planned = false;
      const write = () =>
        store.transaction(() => {
          planned = true;
          return { writes: { "sudoku.current": { attemptId: "should-not-write" } } };
        });
      if (authorityChanged) dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      else dispatchEvent(new Event("focus"));
      // A write scheduled directly after a persisted pageshow must wait for revalidation.
      const immediate = authorityChanged ? write() : null;
      try {
        await Promise.race([
          changed,
          new Promise((_, reject) => setTimeout(() => reject(new Error("sync did not report failure")), 3000)),
        ]);
      } finally {
        IDBDatabase.prototype.transaction = transaction;
        if (failure === "marker") localStorage.setItem(SAVE_MARKER, marker);
        if (failure === "legacy-source") localStorage.setItem("sudoku.current", legacy);
        if (failure.startsWith("transition")) localStorage.setItem(SAVE_TRANSITION, guard);
      }
      const denied = await (immediate ?? write());
      if (failure !== "refresh") {
        dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        await write();
      }
      return [denied.result, planned, store.status, store.recovery];
    }, failure);
    assert.deepEqual(state, ["failed", false, "failed", failure === "refresh" ? null : "reload-required"]);
    assert.deepEqual(await disk(peer), original);
    if (failure === "refresh") {
      const latest = await peerCommit(peer, "rechecked");
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await adopted(page, latest.raw);
      assert.equal(await page.evaluate(() => window.testStartup.store.status), "clean");
    }
  });
}

test("product synchronization keeps unconfirmed work and subsequent reload-required state", async t => {
  const { page, peer } = await product(t);
  const initial = await disk(peer);
  const unconfirmed = await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { store } = window.testStartup;
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
    const result = await store.transaction(read => ({
      writes: { "sudoku.current": { ...read("sudoku.current").value, attemptId: "unconfirmed" } },
    }));
    return [result.result, store.held, store.recovery];
  });
  assert.deepEqual(unconfirmed, ["failed", true, "unconfirmed"]);
  const latest = await peerCommit(peer, "while-held");
  await pageshow(page);
  await page.waitForFunction(raw => window.testStartup.store.text("sudoku.current") === raw, latest.raw, {
    timeout: 3000,
  });

  const localState = () =>
    page.evaluate(async () => {
      const { store } = window.testStartup;
      let planned = false;
      const outcome = await store.transaction(() => {
        planned = true;
        return null;
      });
      if (planned) throw new Error("held operation allowed the plan to run");
      return [
        store.held,
        store.recovery,
        store.status,
        store.seen("sudoku.current"),
        window.testSaveSession.saved().attemptId,
        outcome.result,
      ];
    });
  assert.deepEqual(await localState(), [true, "unconfirmed", "failed", initial.raw, "initial", "failed"]);
  assert.equal(await page.evaluate(() => window.testStartup.store.retry()), false);
  const later = await peerCommit(peer, "after-confirmation");
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await page.waitForFunction(raw => window.testStartup.store.text("sudoku.current") === raw, later.raw, {
    timeout: 3000,
  });
  assert.deepEqual(await localState(), [true, "reload-required", "failed", initial.raw, "initial", "failed"]);
  assert.deepEqual(await disk(peer), later);
});

for (const valid of [false, true]) {
  test(`BFCache write queue preserves committed work and handles ${valid ? "valid" : "invalid"} restored authority`, async t => {
    const { page, peer } = await product(t);
    await page.evaluate(async () => {
      const { delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
      const { store } = window.testStartup;
      const completed = delayNextComplete();
      const plans = { direct: 0, kept: 0, after: 0, guarded: 0 };
      const first = store.transaction(() => ({ writes: { "sudoku.settings": { scheme: "dark" } } }));
      const deliver = await completed;
      const direct = store.transaction(() => {
        plans.direct++;
        return { writes: { "sudoku.records": "queued-direct" } };
      });
      const kept = store.keepAsync("kept", async transact => {
        const result = await transact(() => {
          plans.kept++;
          return {
            guard: ["sudoku.current"],
            writes: { "sudoku.current": { attemptId: "queued-old-game" } },
          };
        });
        return result.result;
      });
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.restoreRace = { first, deliver, direct, kept, plans };
    });
    const committed = await peer.evaluate(() => window.peer.inspectIntents());
    assert.equal(committed.head.rev.n, 1);
    assert.equal(committed.head.raw["sudoku.settings"], '{"scheme":"dark"}');
    assert.deepEqual(
      committed.intents.map(item => [item.state, item.rev?.n]),
      [["committed", 1]]
    );
    const latest = await peerCommit(peer, "changed-while-away");
    if (!valid) await replaceMarker(page, peer);
    const beforeShow = await page.evaluate(async () => {
      const { store } = window.testStartup;
      const { first, deliver, direct, kept, plans } = window.restoreRace;
      // A plain read can succeed and the previously committed transaction can finish in this interval.
      const head = await store.refresh();
      deliver();
      return {
        head: head.rev.n,
        results: [(await first).result, (await direct).result, await kept],
        held: store.held,
        retried: await store.retry(),
        plans: { ...plans },
      };
    });
    assert.deepEqual(beforeShow, {
      head: 2,
      results: ["ok", "failed", "failed"],
      held: true,
      retried: false,
      plans: { direct: 0, kept: 0, after: 0, guarded: 0 },
    });
    const suspended = await peer.evaluate(() => window.peer.inspectIntents());
    assert.equal(suspended.head.rev.n, 2);
    assert.ok(suspended.intents.every(record => record.state !== "pending"));

    const restored = await page.evaluate(async () => {
      const { store } = window.testStartup;
      const { plans } = window.restoreRace;
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      const after = store.transaction(() => {
        plans.after++;
        return { writes: { "sudoku.course": "new-job" } };
      });
      const guarded = store.transaction(() => {
        plans.guarded++;
        return {
          guard: ["sudoku.current"],
          writes: { "sudoku.current": { attemptId: "stale-new-job" } },
        };
      });
      const results = [(await after).result, (await guarded).result];
      await store.refresh();
      const retried = await store.retry();
      return { results, plans, retried, waiting: store.waitingIds, recovery: store.recovery };
    });
    assert.deepEqual(restored, {
      results: valid ? ["ok", "conflict"] : ["failed", "failed"],
      plans: { direct: 0, kept: valid ? 1 : 0, after: valid ? 1 : 0, guarded: valid ? 1 : 0 },
      retried: false,
      waiting: ["kept"],
      recovery: valid ? null : "reload-required",
    });
    const after = await peer.evaluate(() => window.peer.inspectIntents());
    assert.equal(after.head.rev.n, valid ? 3 : 2);
    assert.equal(after.head.raw["sudoku.current"], latest.raw);
    assert.equal(after.head.raw["sudoku.records"], undefined);
    assert.equal(after.head.raw["sudoku.settings"], '{"scheme":"dark"}');
    assert.equal(after.head.raw["sudoku.course"], valid ? '"new-job"' : undefined);
  });
}

for (const kept of [false, true]) {
  test(`BFCache prepare continuation keeps durable intent and blocks head start for a ${kept ? "kept" : "direct"} write`, async t => {
    const { page, peer } = await product(t);
    await page.evaluate(async kept => {
      const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
      const { store } = window.testStartup;
      let deliver;
      const completed = new Promise(resolve => {
        nextCommit(tx => {
          const handler = tx.oncomplete;
          tx.oncomplete = event => {
            deliver = () => handler.call(tx, event);
            resolve();
          };
        }, "intent");
      });
      let plans = 0;
      const plan = () => {
        plans++;
        return { writes: { "sudoku.records": "prepared-value" } };
      };
      const pending = kept
        ? store.keepAsync("prepared", async transact => (await transact(plan)).result)
        : store.transaction(plan).then(result => result.result);
      await completed;
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      window.preparedRace = { pending, deliver: () => deliver(), plans: () => plans };
    }, kept);
    const before = await peer.evaluate(() => window.peer.inspectIntents());
    assert.equal(before.head.rev.n, 0);
    assert.deepEqual(
      before.intents.map(item => item.state),
      ["pending"]
    );

    const suspended = await page.evaluate(async () => {
      const { pending, deliver, plans } = window.preparedRace;
      const { store } = window.testStartup;
      deliver();
      return { result: await pending, plans: plans(), held: store.held };
    });
    assert.deepEqual(suspended, { result: "failed", plans: 0, held: true });
    assert.deepEqual(await peer.evaluate(() => window.peer.inspectIntents()), before);

    if (!kept) await replaceMarker(page, peer);
    await pageshow(page);
    await page.waitForFunction(() => {
      const { store } = window.testStartup;
      return store.recovery === "reload-required" || !store.held;
    });
    if (kept) {
      await page.evaluate(async () => {
        const { delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
        const completed = delayNextComplete();
        const retry = window.testStartup.store.retry();
        window.preparedRace.deliverRetry = await completed;
        window.preparedRace.retry = retry;
      });
      const committed = await peer.evaluate(() => window.peer.inspectIntents());
      assert.equal(committed.head.rev.n, 1);
      assert.equal(committed.head.raw["sudoku.records"], '"prepared-value"');
      assert.deepEqual(
        committed.intents.map(item => [item.id, item.state, item.rev?.n]),
        [[before.intents[0].id, "committed", 1]]
      );
      assert.deepEqual(
        await page.evaluate(async () => {
          const { deliverRetry, retry, plans } = window.preparedRace;
          deliverRetry();
          return [await retry, plans()];
        }),
        [true, 1]
      );
    } else {
      assert.deepEqual(
        await page.evaluate(async () => {
          const { store } = window.testStartup;
          await store.refresh();
          return [store.recovery, await store.retry(), window.preparedRace.plans()];
        }),
        ["reload-required", false, 0]
      );
      assert.deepEqual(await peer.evaluate(() => window.peer.inspectIntents()), before);
    }
  });
}

for (const abort of [false, true]) {
  test(`BFCache lets a running native head transaction report its real ${abort ? "abort" : "commit"}`, async t => {
    const { page, peer } = await product(t);
    const result = await page.evaluate(async abort => {
      const { interceptPut } = await import("/tests/browser/helpers/save-authority.mjs");
      const { SAVE_MARKER } = await import("/js/app/save-startup.js");
      const { store } = window.testStartup;
      let later;
      let laterPlans = 0;
      const unhook = interceptPut((_object, tx) => {
        unhook();
        dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"different-epoch"}');
        dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        later = store.transaction(() => {
          laterPlans++;
          return { writes: { "sudoku.course": "must not run" } };
        });
        if (abort) tx.abort();
      });
      const first = await store.transaction(() => ({ writes: { "sudoku.records": "active transaction" } }));
      return [first.result, (await later).result, laterPlans, store.recovery];
    }, abort);
    assert.deepEqual(result, [abort ? "failed" : "ok", "failed", 0, "reload-required"]);
    const { head } = await peer.evaluate(() => window.peer.inspectIntents());
    assert.equal(head.rev.n, abort ? 0 : 1);
    assert.equal(head.raw["sudoku.records"], abort ? undefined : '"active transaction"');
    assert.equal(head.raw["sudoku.course"], undefined);
  });
}

test(
  "overlapping restorations hold writes even after an ordinary refresh and an earlier revalidation",
  { timeout: 30000 },
  async t => {
    const { page } = await product(t);
    const state = await page.evaluate(async () => {
      const { openAuthority } = await import("/js/app/save-authority.js");
      const { createIdbStore } = await import("/js/app/idb-store.js");
      const authority = await openAuthority({ name: "overlap", epoch: "overlap", tab: "owner", initial: {} });
      const gates = [Promise.withResolvers(), Promise.withResolvers()];
      let checks = 0;
      const store = createIdbStore(authority, "owner", async db => {
        await gates[checks++].promise;
        return db.refresh();
      });
      let plans = 0;
      const write = () =>
        store.transaction(() => {
          plans++;
          return { writes: { "sudoku.records": plans } };
        });
      const first = store.refresh(true);
      const between = write();
      const second = store.refresh(true);
      const last = write();
      await store.refresh();
      const readHeld = store.held;
      gates[0].resolve();
      await first;
      const result = await between;
      const stillHeld = store.held;
      const before = (await authority.refresh()).rev.n;
      gates[1].resolve();
      await second;
      const end = await last;
      const final = await authority.refresh();
      authority.close();
      return [readHeld, result.result, stillHeld, before, end.result, final.rev.n, plans, store.held];
    });
    assert.deepEqual(state, [true, "failed", true, 0, "ok", 1, 1, false]);
  }
);

test("authority mismatch keeps an unknown operation, its evidence and unsaved session data", async t => {
  const { page, peer } = await product(t);
  const state = await page.evaluate(async () => {
    const { createGame } = await import("/js/core/game.js");
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    const { store } = window.testStartup;
    const session = window.testSaveSession;
    let plans = 0;
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
    const unknown = await store.keepAsync(
      "unknown",
      async transact =>
        (
          await transact(() => {
            plans++;
            return { writes: { "sudoku.records": "unconfirmed" } };
          })
        ).result
    );

    dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    const game = session.saved();
    game.elapsed = 1234;
    session.persistGame(game);
    session.saveQuiz(null);
    session.saveSettings({ ...session.settings(), scheme: "light" });
    const completed = Object.assign(createGame(78, "easy"), { attemptId: "finish-during-hold" });
    completed.board = completed.solution.slice();
    await session.finishGame(completed, null, null);
    localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"different-epoch"}');
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    await store.transaction(() => {
      plans++;
      return null;
    });
    await store.refresh();
    const memory = session.memoryRecovery();
    return {
      unknown,
      recovery: store.recovery,
      held: store.held,
      unconfirmed: store.unconfirmed("unknown"),
      retry: await store.retry(),
      plans,
      pending: memory.pending.sort(),
      elapsed: memory.current.elapsed,
      quiz: memory.quiz,
      scheme: memory.settings.scheme,
      finishes: memory.finishes.map(finish => [finish.id, finish.state]),
    };
  });
  assert.deepEqual(state, {
    unknown: "failed",
    recovery: "reload-required",
    held: true,
    unconfirmed: true,
    retry: false,
    plans: 1,
    pending: ["sudoku.current", "sudoku.quiz", "sudoku.settings"],
    elapsed: 1234,
    quiz: null,
    scheme: "light",
    finishes: [["finish-during-hold", "unsaved"]],
  });
  const { head, intents } = await peer.evaluate(() => window.peer.inspectIntents());
  assert.equal(head.rev.n, 1);
  assert.equal(head.raw["sudoku.records"], '"unconfirmed"');
  assert.deepEqual(
    intents.map(item => [item.state, item.rev?.n]),
    [["committed", 1]]
  );
});

test(
  "an explicit retry interrupted after its pending receipt read retains the same unknown operation",
  { timeout: 30000 },
  async t => {
    const { page } = await product(t);
    const state = await page.evaluate(async () => {
      const { openAuthority } = await import("/js/app/save-authority.js");
      const { createIdbStore } = await import("/js/app/idb-store.js");
      const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
      const config = { name: "restore-pending-receipt", epoch: "epoch", cleanupDelay: 60000 };
      const db = await openAuthority({ ...config, tab: "writer", initial: {}, deadline: 600 });
      const observer = await openAuthority({ ...config, tab: "observer" });
      const store = createIdbStore(db, "writer");
      let plans = 0;
      nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }), "intent");
      const original = await store.keepAsync(
        "unknown",
        async transact =>
          (
            await transact(() => {
              plans++;
              return { writes: { "sudoku.records": "resolved" } };
            })
          ).result
      );
      const before = await observer.inspectIntents();

      const transaction = IDBDatabase.prototype.transaction;
      const read = Promise.withResolvers();
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args);
        if (args[1] === "readonly") {
          IDBDatabase.prototype.transaction = transaction;
          let handler;
          Object.defineProperty(tx, "oncomplete", {
            set(callback) {
              handler = callback;
            },
          });
          tx.addEventListener("complete", event => read.resolve(() => handler.call(tx, event)));
        }
        return tx;
      };
      const retry = store.retry();
      const deliver = await read.promise;
      const restore = store.refresh(true);
      deliver();
      const interrupted = await retry;
      await restore;
      const stillUnknown = store.unconfirmed("unknown");
      const paused = await observer.inspectIntents();

      const allowed = await store.retry();
      const final = await observer.inspectIntents();
      db.close();
      observer.close();
      return { original, interrupted, stillUnknown, before, paused, allowed, final, plans };
    });
    assert.equal(state.original, "failed");
    assert.equal(state.interrupted, false);
    assert.equal(state.stillUnknown, true);
    assert.equal(state.before.head.rev.n, 0);
    assert.deepEqual(
      state.before.intents.map(record => record.state),
      ["pending"]
    );
    assert.deepEqual(state.paused, state.before);
    assert.equal(state.allowed, true);
    assert.equal(state.plans, 1);
    assert.equal(state.final.head.rev.n, 1);
    assert.equal(state.final.head.raw["sudoku.records"], '"resolved"');
    assert.deepEqual(
      state.final.intents.map(record => [record.id, record.state, record.rev?.n]),
      [[state.before.intents[0].id, "committed", 1]]
    );
  }
);
