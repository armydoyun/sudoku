import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { startSourceServer, closeAll } from "../helpers/source-server.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { createGame, serializeGame } from "../../js/core/game.js";
import { openSettings } from "./helpers/app.mjs";

let browser, server;
const engine = process.env.SAVE_BROWSER ?? "chromium";
before(async () => {
  const type = { chromium, firefox, webkit }[engine];
  browser = await type.launch(
    engine === "chromium" ? launchOptions(type) : { executablePath: process.env.SAVE_BROWSER_PATH }
  );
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
async function session(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  return { context, page: await tab(context) };
}

test("put 성공 뒤 실제 abort · quota 주입 · no-op · 완료 통지 유실", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { K, open, attempt, interceptPut } = window.lab;
    const db = await open({ initial: { [K.current]: "broken", [K.settings]: "null" } });
    const old = db.display;
    let puts = 0;
    const restore = interceptPut((_store, tx) => {
      puts++;
      tx.abort();
    });
    let plans = 0;
    const increment = read => ({
      writes: { [K.records]: (read(K.records).value ?? 0) + 1, [K.current]: null },
      value: ++plans,
    });
    const aborted = await attempt(() => db.operation(increment).run());
    const published = db.display;
    restore();
    const disk = await db.refresh();
    const orig = IDBObjectStore.prototype.put;
    // Quota at the head put (after planning). A quota at the durable record's put is its own test below.
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] !== "head") return orig.apply(this, args);
      throw new DOMException("injected", "QuotaExceededError");
    };
    const quota = await attempt(() => db.operation(increment).run());
    IDBObjectStore.prototype.put = orig;
    const afterQuota = await db.refresh();
    const count = interceptPut(() => puts++);
    const op = db.operation(increment, new Map(), () => "first");
    const first = await op.run();
    const fresh = await open(); // a new connection has only the ID, as after a lost response
    const confirmed = await fresh.confirm(op.id);
    const replay = await op.run();
    const noop = await db.operation(() => ({ writes: { [K.records]: 1, [K.current]: null } })).run();
    const after = await fresh.operation(() => ({ writes: { [K.settings]: false } })).run();
    // The durable record keeps the proof after another commit displaced the receipt (SAVE-01B2B2) ...
    const byRecord = await attempt(() => fresh.confirm(op.id));
    // ... and only once the record is gone does the displaced receipt leave the ID unprovable again.
    await fresh.resolveIntent(op.id, "acknowledge");
    const displaced = await attempt(() => fresh.confirm(op.id));
    const known = await op.run();
    count();
    return {
      old,
      aborted,
      published,
      disk,
      quota,
      afterQuota,
      first,
      confirmed,
      replay,
      noop,
      after,
      byRecord,
      displaced,
      known,
      puts,
      plans,
    };
  });
  assert.equal(result.aborted.error, "abort");
  assert.deepEqual(result.published, result.old);
  assert.deepEqual(result.disk, result.old);
  assert.equal(result.quota.error, "quota");
  assert.deepEqual(result.afterQuota, result.old);
  assert.equal(result.confirmed.outcome, "first");
  assert.deepEqual(result.confirmed.head, result.first.head);
  assert.deepEqual(result.replay, result.first);
  assert.deepEqual(result.noop.head, result.confirmed.head);
  assert.deepEqual(JSON.parse(result.noop.head.raw["sudoku.unreadable"]), [
    { key: "sudoku.current", reason: "json", text: "broken" },
  ]);
  assert.equal(result.after.head.rev.n, 2);
  assert.equal(result.after.head.raw["sudoku.records"], "1");
  assert.equal(result.byRecord.value.outcome, "first");
  assert.equal(result.displaced.error, "unconfirmed"); // the ID alone cannot prove a displaced receipt
  assert.deepEqual(result.known, result.first); // the tab that saw complete keeps its result without re-planning
  assert.equal(result.puts, 3);
  assert.equal(result.plans, 3);
});

test("명시적 동시 초기화 · 누락된 head 재생성 차단 · 손상 및 epoch", async t => {
  const { page } = await session(t);
  const state = await page.evaluate(async () => {
    const { open, K, attempt, damage } = window.lab;
    const missing = await attempt(() => open());
    // The probe's aborted upgrade must leave no database behind: nothing is created by looking.
    const probed = (await indexedDB.databases()).map(info => info.name);
    const raw = { [K.current]: ' { "v" : 7 } ', [K.settings]: "null" };
    const starts = await Promise.all([open({ initial: raw }), open({ initial: raw, tab: "B" })]);
    const unlike = await Promise.all(
      ["first", "other"].map(text =>
        attempt(async () => (await open({ name: "other-seed", initial: { [K.current]: text } })).display)
      )
    );
    const wrong = await attempt(() => open({ epoch: "wrong" }));
    const db = starts[0],
      initial = db.display;
    await damage(h => {
      delete h.raw[K.settings];
      return h;
    });
    const partial = await attempt(() => db.operation(() => ({ writes: { [K.settings]: true } })).run());
    await damage(h => {
      delete h.rev;
      return h;
    });
    const format = await attempt(() => db.refresh());
    await damage(() => undefined);
    const gone = await attempt(() => db.refresh());
    const reset = await attempt(() => open({ initial: {} }));
    return {
      missing,
      probed,
      raw,
      initial,
      other: starts[1].display,
      unlike,
      wrong,
      partial,
      format,
      gone,
      reset,
      display: db.display,
    };
  });
  assert.equal(state.missing.error, "missing-head");
  assert.deepEqual(state.probed, []);
  assert.deepEqual(state.initial.raw, state.raw);
  assert.deepEqual(state.other, state.initial);
  assert.deepEqual(state.unlike.map(r => r.error ?? "ok").sort(), ["initial-conflict", "ok"]);
  assert.equal(state.wrong.error, "epoch");
  assert.equal(state.partial.error, "partial-head");
  assert.equal(state.format.error, "format");
  assert.equal(state.gone.error, "missing-head");
  assert.equal(state.reset.error, "missing-head");
  assert.deepEqual(state.display, state.initial);
});

test("실제 blocked/versionchange · 대기 중 취소 · 제한 환경", async t => {
  const { page } = await session(t);
  const result = await page.evaluate(async () => {
    const { open, options, attempt, nativeOpen, K } = window.lab;
    localStorage.setItem("other.score", "17");
    localStorage.setItem(K.current, "legacy");
    Object.defineProperty(navigator, "locks", {
      get() {
        throw Error("locks denied");
      },
    });
    const denied = await attempt(() =>
      open({
        initial: {},
        factory: {
          open() {
            throw new DOMException("denied", "SecurityError");
          },
        },
      })
    );
    const db = await open({ initial: { [K.current]: "123" } });
    const blocker = await nativeOpen();
    // A real higher-version request through the open boundary forces blocked even for schema v1.
    const blocked = await attempt(() => open({ factory: { open: () => indexedDB.open(options.name, 2) } }));
    const retired = await attempt(() => db.refresh());
    const controller = new AbortController();
    const pending = attempt(() => open({ signal: controller.signal }));
    controller.abort();
    const cancelled = await pending;
    blocker.close();
    const reopened = await open(); // queued after the abandoned upgrade/open
    const before = reopened.display;
    localStorage.setItem(K.current, "changed");
    localStorage.removeItem(K.current);
    const after = await reopened.refresh();
    const live = new AbortController();
    const leaving = await open({ signal: live.signal });
    const queued = attempt(() => leaving.operation(() => ({ writes: { [K.current]: 456 } })).run());
    live.abort();
    return {
      denied,
      blocked,
      retired,
      cancelled,
      queued: await queued,
      before,
      after,
      last: await reopened.refresh(),
      other: localStorage.getItem("other.score"),
    };
  });
  for (const [key, code] of Object.entries({
    denied: "open",
    blocked: "blocked",
    retired: "versionchange",
    cancelled: "cancelled",
    queued: "cancelled",
  }))
    assert.equal(result[key].error, code);
  assert.deepEqual(result.after, result.before);
  assert.deepEqual(result.last, result.before);
  assert.equal(result.other, "17");
});

test("put 성공 후 complete 전 실제 탭을 닫으면 이전 head 전체 보존", async t => {
  const { context, page } = await session(t);
  const before = await page.evaluate(async () => {
    window.authority = await window.lab.open({ initial: window.lab.initial() });
    return window.authority.display;
  });
  const writer = await tab(context);
  let arrived;
  const pending = new Promise(resolve => {
    arrived = resolve;
  });
  await writer.exposeFunction("putReached", arrived);
  await writer.evaluate(async () => {
    const { open, K, interceptPut } = window.lab;
    const db = await open({ tab: "B" });
    interceptPut(store => {
      // Keep this transaction active until the test driver closes the tab.
      const hold = () => {
        store.get("head").onsuccess = hold;
      };
      hold();
      void window.putReached();
    });
    window.inFlight = db.operation(() => ({ writes: { [K.current]: null, [K.library]: null, [K.records]: 1 } })).run();
  });
  await pending;
  await writer.close();
  const disk = await page.evaluate(() => window.authority.refresh());
  assert.deepEqual(disk, before);
});

// SAVE-01A의 12조합(공유·지연·rev 먼저·attempts 먼저 × 세 유형)은 tests/unit/save-race에서 기존 저장소의 결함을 재현한다.
// 새 권위에는 부분 전파가 없다(head 한 레코드). 남는 축은 B가 A의 커밋을 보았는가와 두 쓰기가 겹치는가다.
test("신규 권위: 두 탭의 동일 완료·서로 다른 완료·같은 칸 guard를 지연·갱신·동시 일정에서 모두 지킨다", async t => {
  const { context, page: a } = await session(t);
  const b = await tab(context);
  const open = (page, name, tabId, seed) =>
    page.evaluate(
      async ([name, tabId, seed]) => {
        const { open, initial, K } = window.lab;
        window.dbs ??= {};
        window.seen ??= {};
        const db = await open({ name, tab: tabId, ...(seed ? { initial: initial() } : {}) });
        window.dbs[name] = db;
        // The screen's guard basis is what this tab displayed before either write.
        window.seen[name] = new Map([[K.current, db.display.raw[K.current]]]);
        return db.display.rev;
      },
      [name, tabId, seed]
    );
  const write = (page, name, kind, refresh) =>
    page.evaluate(
      async ([name, kind, refresh]) => {
        const { plan, inert, attempt, duplicate } = window.lab;
        const db = window.dbs[name];
        if (refresh) await db.refresh();
        const r = await attempt(() => db.operation(plan(inert, window.tabId, kind), window.seen[name]).run());
        return { error: r.error ?? null, duplicate: r.value ? duplicate(r.value) : null };
      },
      [name, kind, refresh]
    );
  await a.evaluate(() => (window.tabId = "A"));
  await b.evaluate(() => (window.tabId = "B"));
  for (const kind of ["same", "different", "guard"]) {
    for (const order of ["stale", "refreshed", "concurrent"]) {
      const name = `race-${kind}-${order}`;
      assert.deepEqual(await open(a, name, "A", true), { n: 0, tab: "" });
      assert.deepEqual(await open(b, name, "B", false), { n: 0, tab: "" });
      let results;
      if (order === "concurrent") results = await Promise.all([write(a, name, kind), write(b, name, kind)]);
      else {
        const first = await write(a, name, kind);
        results = [first, await write(b, name, kind, order === "refreshed")];
      }
      const final = await a.evaluate(async name => {
        const head = await window.dbs[name].refresh();
        return { rev: head.rev, facts: window.lab.facts(head.raw) };
      }, name);
      const label = `${kind}/${order}`;
      const errors = results.map(r => r.error);
      if (kind === "guard") {
        // Exactly one writer of the shown text wins; the other is refused, never silently overwritten.
        assert.deepEqual([...errors].sort(), ["conflict", null], label);
        assert.equal(final.facts.current, errors[0] === null ? "A" : "B", label);
        assert.equal(final.rev.n, 1, label);
        continue;
      }
      // A stale-revision refusal would also stop the defect; completions must still succeed.
      assert.deepEqual(errors, [null, null], label);
      if (kind === "same") {
        assert.deepEqual(results.map(r => r.duplicate).sort(), [false, true], label);
        assert.equal(final.facts.wins, 1, label);
        assert.equal(final.facts.history, 1, label);
        assert.equal(final.rev.n, 1, label); // the duplicate is a no-op
      } else {
        assert.deepEqual(
          results.map(r => r.duplicate),
          [false, false],
          label
        );
        assert.deepEqual([...final.facts.done].sort(), ["lab-0", "lab-1"], label);
        assert.equal(final.facts.wins, 2, label);
        assert.equal(final.facts.history, 2, label);
        assert.deepEqual(final.facts.library, [], label);
        assert.equal(final.rev.n, 2, label);
      }
    }
  }
});

// 위 단언의 검출력: B가 트랜잭션의 최신 head 대신 자기 표시본으로 계획하는 변이는 기존 결함을 그대로 되살린다.
test("검출력: 표시본으로 계획하는 변이는 중복 판정·완료 손실·guard 덮어쓰기를 되살린다", async t => {
  const { page } = await session(t);
  const mutated = await page.evaluate(async () => {
    const { open, initial, plan, inert, planHead, facts, duplicate, K } = window.lab;
    const out = {};
    for (const kind of ["same", "different", "guard"]) {
      const name = "mutant-" + kind;
      const a = await open({ name, initial: initial() });
      const b = await open({ name, tab: "B" });
      const stale = b.display;
      const seen = new Map([[K.current, stale.raw[K.current]]]);
      await a.operation(plan(inert, "A", kind), seen).run();
      // The mutant engine: plan B on the display snapshot, then publish over the committed head.
      let r;
      try {
        r = planHead(stale, "B", "mutant", seen, plan(inert, "B", kind), () => "ok");
      } catch (error) {
        r = { error: error.code };
      }
      out[kind] = {
        error: r.error ?? null,
        duplicate: r.value ? duplicate(r) : null,
        facts: r.head && facts(r.head.raw),
      };
      a.close();
      b.close();
    }
    return out;
  });
  assert.equal(mutated.same.duplicate, false); // the second tab believes it finished first
  assert.equal(mutated.different.facts.wins, 1); // A's win is lost
  assert.deepEqual(mutated.different.facts.library, ["lab-0"]); // and A's finished game returns
  assert.equal(mutated.guard.error, null); // B overwrites A's cell without a conflict
  assert.equal(mutated.guard.facts.current, "B");
});

// 엔진이 받을 complete/abort 통지를 실제 트랜잭션에서 지운다. 저장소에는 실제 결과가 남고 엔진만 모른다.
test("불명확한 결과: 통지 유실은 head로만 판정하고 애매하면 다시 계획하지 않는다", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, K, attempt } = window.lab;
    const db = await open({ name: "unknown", initial: { [K.records]: "0" }, deadline: 300 });
    const other = await open({ name: "unknown", tab: "B" });
    let plans = 0;
    const inc = read => {
      plans++;
      return { writes: { [K.records]: (read(K.records).value ?? 0) + 1 } };
    };
    // One-shot hooks on the next readwrite transaction (only the engine under test creates one).
    const nextWrite = hook => window.lab.nextCommit(hook);
    const mute = (tx, type) => Object.defineProperty(tx, "on" + type, { set() {}, get: () => null });
    const abortAfterPut = tx => {
      mute(tx, "abort");
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        request.addEventListener("success", () => tx.abort());
        return request;
      };
    };
    const records = async () => (await other.refresh()).raw[K.records];
    const step = async (label, arrange, between, lose) => {
      const op = db.operation(inc);
      nextWrite(arrange);
      const first = await attempt(() => op.run());
      const stored = await records();
      const unknownState = op.state;
      if (between) await other.operation(between).run();
      if (lose) await window.lab.dropEvidence("unknown");
      const second = await attempt(() => op.run());
      return {
        label,
        first: first.error,
        unknownState,
        stored,
        second: second.error ?? second.value.outcome ?? "ran",
        state: op.state,
        records: await records(),
        plans,
      };
    };
    const out = [];
    // committed, complete event lost → own receipt proves success, no second plan
    out.push(await step("applied", tx => mute(tx, "complete")));
    // aborted, abort event lost → unchanged next revision proves failure, plan again on the latest head
    out.push(await step("aborted", abortAfterPut));
    // aborted unseen, then another commit took the next revision → still provably not applied
    out.push(await step("aborted-then-other", abortAfterPut, () => ({ writes: { [K.settings]: true } })));
    // committed unseen, then another commit displaced the receipt → the durable record still proves it: no re-plan
    out.push(
      await step(
        "applied-then-other-recorded",
        tx => mute(tx, "complete"),
        () => ({ writes: { [K.settings]: false } })
      )
    );
    // the same, but the record is gone → ambiguous from a single receipt: refuse, never re-plan
    out.push(
      await step(
        "applied-then-other",
        tx => mute(tx, "complete"),
        () => ({ writes: { [K.settings]: true } }),
        true
      )
    );
    // The last step left an unresolved operation on db: a new operation is held without planning or writing.
    const plansBefore = plans;
    const held = await attempt(() => db.operation(inc).run());
    const heldPlanned = plans - plansBefore;
    const heldStored = await records();
    // The deadline and abort checks below need a connection with nothing unresolved.
    const fresh = await open({ name: "unknown", tab: "C", deadline: 300 });
    const op = fresh.operation(inc);
    // Kept open past the deadline before commit: abort() succeeds, so the failure is definite.
    nextWrite(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        const hold = () => {
          this.get("head").onsuccess = hold;
        };
        request.addEventListener("success", hold);
        return request;
      };
    });
    const late = await attempt(() => op.run());
    const lateState = op.state;
    const lateStored = await records();
    await op.run();
    return { out, held, heldPlanned, heldStored, late, lateState, lateStored, final: await records(), plans };
  });
  const [applied, aborted, abortedOther, recorded, ambiguous] = r.out;
  for (const step of r.out) {
    assert.equal(step.first, "unconfirmed", step.label);
    assert.equal(step.unknownState, "unknown", step.label);
  }
  assert.deepEqual([applied.stored, applied.second, applied.state, applied.plans], ["1", "ok", "applied", 1]);
  assert.deepEqual(
    [aborted.stored, aborted.second, aborted.state, aborted.records, aborted.plans],
    ["1", "ran", "applied", "2", 3]
  );
  assert.deepEqual(
    [abortedOther.stored, abortedOther.state, abortedOther.records, abortedOther.plans],
    ["2", "applied", "3", 5]
  );
  assert.deepEqual(
    [recorded.stored, recorded.second, recorded.state, recorded.records, recorded.plans],
    ["4", "ok", "applied", "4", 6]
  );
  assert.deepEqual(
    [ambiguous.stored, ambiguous.second, ambiguous.state, ambiguous.records, ambiguous.plans],
    ["5", "unconfirmed", "unknown", "5", 7]
  );
  // An unresolved operation holds new writes on its connection (see the next test for the full contract).
  assert.deepEqual([r.held.error, r.heldPlanned, r.heldStored], ["held", 0, "5"]);
  assert.deepEqual([r.late.error, r.lateState, r.lateStored], ["timeout", "idle", "5"]);
  assert.deepEqual([r.final, r.plans], ["6", 9]);
});

test("연결 정리: 진행 중 close는 확정 실패이며 다른 연결과 저장소는 그대로다", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, K, attempt, interceptPut } = window.lab;
    const db = await open({ name: "closing", initial: { [K.records]: "0" } });
    const other = await open({ name: "closing", tab: "B" });
    let release;
    const reached = new Promise(resolve => (release = resolve));
    const restore = interceptPut(store => {
      restore();
      const hold = () => {
        store.get("head").onsuccess = hold;
      };
      hold();
      release();
    });
    const op = db.operation(() => ({ writes: { [K.records]: 1 } }));
    const inFlight = attempt(() => op.run());
    await reached;
    db.close();
    const closed = await inFlight;
    const state = op.state;
    const again = await attempt(() => op.run());
    const refresh = await attempt(() => db.refresh());
    const fresh = await attempt(() => db.operation(() => null).run());
    const stored = (await other.refresh()).raw[K.records];
    const written = await other.operation(() => ({ writes: { [K.records]: 2 } })).run();
    return { closed, state, again, refresh, fresh, stored, written: written.head.raw[K.records] };
  });
  assert.deepEqual(
    [r.closed.error, r.state, r.again.error, r.refresh.error, r.fresh.error],
    ["closed", "idle", "closed", "closed", "closed"]
  );
  assert.deepEqual([r.stored, r.written], ["0", "2"]);
});

// The hold is per connection and per unresolved operation. It never plans or writes; it only refuses to start.
test("불명확한 작업이 남으면 같은 연결의 신규 쓰기를 보류하고 같은 작업의 확인·정산은 허용한다", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, K, attempt } = window.lab;
    const db = await open({ name: "hold", initial: { [K.records]: "0" }, deadline: 300 });
    const other = await open({ name: "hold", tab: "B" });
    let plans = 0;
    const inc = read => {
      plans++;
      return { writes: { [K.records]: (read(K.records).value ?? 0) + 1 } };
    };
    const nextWrite = hook => window.lab.nextCommit(hook);
    const mute = (tx, type) => Object.defineProperty(tx, "on" + type, { set() {}, get: () => null });
    const abortAfterPut = tx => {
      mute(tx, "abort");
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        IDBObjectStore.prototype.put = put;
        const request = put.apply(this, args);
        request.addEventListener("success", () => tx.abort());
        return request;
      };
    };
    const stored = async () => (await other.refresh()).raw[K.records];
    const out = {};
    // Run `arrange` on the next transaction so the first run() ends unknown; `late` is created before and run after.
    const unknown = async (arrange, between) => {
      const late = db.operation(inc);
      const op = db.operation(inc);
      nextWrite(arrange);
      const first = await attempt(() => op.run());
      if (between) await other.operation(between).run();
      return { op, late, first: first.error };
    };

    // 1. committed, complete lost. The waiting operation is held; refresh, confirm and the operation's own run work.
    let s = await unknown(tx => mute(tx, "complete"));
    let before = plans;
    out.applied = {
      first: s.first,
      held: (await attempt(() => s.late.run())).error,
      heldAgain: (await attempt(() => db.operation(inc).run())).error,
      heldState: s.late.state,
      planned: plans - before,
      stored: await stored(),
      refresh: (await attempt(() => db.refresh())).error ?? null,
      confirm: (await attempt(() => db.confirm(s.op.id))).value?.outcome,
      settled: (await attempt(() => s.op.run())).value?.outcome,
      state: s.op.state,
      planned2: plans - before,
    };
    out.applied.released = (await attempt(() => s.late.run())).error ?? "ran";
    out.applied.releasedStored = await stored();

    // 2. aborted, abort lost: proven not applied, so the operation's own run plans again; then the hold ends.
    s = await unknown(abortAfterPut);
    before = plans;
    out.aborted = {
      first: s.first,
      held: (await attempt(() => s.late.run())).error,
      planned: plans - before,
      stored: await stored(),
      settled: (await attempt(() => s.op.run())).value?.outcome ?? "ran",
      plannedSettle: plans - before,
    };
    out.aborted.released = (await attempt(() => s.late.run())).error ?? "ran";
    out.aborted.releasedStored = await stored();

    // 3. committed, complete lost, then another commit moved on: ambiguous. Stays held; nothing is planned.
    s = await unknown(
      tx => mute(tx, "complete"),
      () => ({ writes: { [K.settings]: true } })
    );
    await other.operation(() => ({ writes: { [K.settings]: false } })).run();
    await window.lab.dropEvidence("hold"); // a durable record would prove it; this is the receipt-only boundary
    before = plans;
    const heldStored = await stored();
    out.ambiguous = {
      first: s.first,
      held: (await attempt(() => s.late.run())).error,
      settled: (await attempt(() => s.op.run())).error,
      confirm: (await attempt(() => db.confirm(s.op.id))).error,
      heldAgain: (await attempt(() => s.late.run())).error,
      refresh: (await attempt(() => db.refresh())).error ?? null,
      state: s.op.state,
      planned: plans - before,
      unchanged: heldStored === (await stored()),
    };
    // A reconnect forgets the hold: carrying the operation across it is the B2 integration's job.
    db.close();
    const again = await open({ name: "hold", tab: "A", deadline: 300 });
    out.reconnect = {
      closed: (await attempt(() => s.late.run())).error,
      confirm: (await attempt(() => again.confirm(s.op.id))).error,
      fresh: (await attempt(() => again.operation(inc).run())).error ?? "ran",
    };
    again.close();
    other.close();

    // 4. in flight: an operation already running when another becomes unknown is neither blocked nor aborted. It
    // displaces the receipt, so the first stays unresolved and the next new operation is held.
    const db2 = await open({ name: "hold2", initial: { [K.records]: "0" }, deadline: 300 });
    const peer = await open({ name: "hold2", tab: "B" });
    const op = db2.operation(inc);
    nextWrite(tx => mute(tx, "complete"));
    const first = op.run().then(
      () => null,
      error => error.code
    );
    const running = db2.operation(inc);
    const flight = attempt(() => running.run());
    out.flight = {
      first: await first,
      running: (await flight).error ?? "ran",
      state: [op.state, running.state],
      stored: (await peer.refresh()).raw[K.records],
    };
    await window.lab.dropEvidence("hold2"); // receipt-only boundary: the displaced receipt alone proves nothing
    out.flight.held = (await attempt(() => db2.operation(inc).run())).error;
    out.flight.settled = (await attempt(() => op.run())).error;
    db2.close();
    peer.close();
    return out;
  });
  const a = r.applied;
  assert.deepEqual(
    [a.first, a.held, a.heldAgain, a.heldState, a.planned, a.stored],
    ["unconfirmed", "held", "held", "idle", 0, "1"]
  );
  assert.deepEqual([a.refresh, a.confirm, a.settled, a.state, a.planned2], [null, "ok", "ok", "applied", 0]);
  assert.deepEqual([a.released, a.releasedStored], ["ran", "2"]);
  const b = r.aborted;
  assert.deepEqual([b.first, b.held, b.planned, b.stored], ["unconfirmed", "held", 0, "2"]);
  assert.deepEqual([b.settled, b.plannedSettle, b.released, b.releasedStored], ["ran", 1, "ran", "4"]);
  const c = r.ambiguous;
  assert.deepEqual(
    [c.first, c.held, c.settled, c.confirm, c.heldAgain, c.refresh, c.state, c.planned, c.unchanged],
    ["unconfirmed", "held", "unconfirmed", "unconfirmed", "held", null, "unknown", 0, true]
  );
  assert.deepEqual([r.reconnect.closed, r.reconnect.confirm, r.reconnect.fresh], ["closed", "unconfirmed", "ran"]);
  const d = r.flight;
  assert.deepEqual([d.first, d.running, d.state, d.stored], ["unconfirmed", "ran", ["unknown", "applied"], "2"]);
  assert.deepEqual([d.held, d.settled], ["held", "unconfirmed"]);
});

test("제품 세션의 Web Locks 대조군: 동일 완료·다른 완료·같은 칸 guard", async t => {
  const { page } = await session(t);
  const races = await page.evaluate(async () => {
    const { K, initial, facts } = window.lab;
    const { legacySession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const out = [];
    // Run both sessions in one document to share a synchronous localStorage view.
    // The actual cross-document schedules are exercised by the separate IDB matrix.
    for (const kind of ["same", "different", "guard"]) {
      localStorage.clear();
      for (const [key, text] of Object.entries(initial())) localStorage.setItem(key, text);
      const apps = ["A", "B"].map(legacySession);
      await Promise.all(apps.map(app => afterDirty(app.store)));
      const results = await Promise.all(
        apps.map(async ({ store, session }, i) => {
          const g = kind === "different" && i === 1 ? session.archived()[1] : session.saved();
          if (kind !== "guard") return (await session.finishGame(g, null, null)).duplicate;
          g.elapsed = i ? 200 : 100;
          session.persistGame(g);
          return { status: await afterDirty(store), sameGame: session.saved() === g };
        })
      );
      const raw = Object.fromEntries(Object.values(K).map(key => [key, localStorage.getItem(key)]));
      out.push({ kind, results, final: { ...facts(raw), elapsed: JSON.parse(raw[K.current])?.elapsed } });
    }
    return out;
  });
  for (const { kind, results, final } of races) {
    if (kind === "guard") {
      assert.deepEqual(results.map(r => r.status).sort(), ["clean", "conflict"]);
      assert.ok(results.every(r => r.sameGame));
      assert.equal(final.elapsed, results[0].status === "clean" ? 100 : 200);
    } else {
      assert.deepEqual(results.sort(), kind === "same" ? [false, true] : [false, false]);
      assert.equal(final.wins, kind === "same" ? 1 : 2);
      assert.equal(final.history, final.wins);
      assert.deepEqual(final.library, kind === "same" ? ["lab-1"] : []);
    }
  }
});

test("IDB store: exact-text seen, no-op, dirty/failed/conflict 및 확인된 쓰기", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { K, open, attempt, interceptPut } = window.lab;
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ initial: { [K.current]: "null", [K.settings]: " {} " } });
    const store = createIdbStore(db, "A");
    const peer = await open({ tab: "B" });
    const states = [];
    store.onStatus(status => states.push(status));
    const deniedSync = await attempt(() => store.commit({ [K.settings]: true }));
    const deniedKeep = await attempt(() => store.keep(K.settings, () => "ok"));
    store.note(K.current, store.text(K.current));
    const original = store.seen(K.current);
    await peer.operation(() => ({ writes: { [K.current]: null } })).run();
    await store.refresh();
    const missing = store.read(K.current);
    const seenAfterRefresh = store.seen(K.current);
    const guard = await store.keepAsync(
      K.current,
      async tx => (await tx(() => ({ writes: { [K.current]: { attempt: "A" } }, guard: [K.current] }))).result
    );
    const conflict = store.conflictId;
    store.resolve();
    store.note(K.current, null);
    const noop = await store.transaction(() => ({ writes: { [K.current]: null }, guard: [K.current], value: 42 }));
    const during = [];
    const restore = interceptPut((_object, tx) => {
      during.push({ status: store.status, text: store.text(K.settings) });
      tx.abort();
    });
    const write = async tx => (await tx(() => ({ writes: { [K.settings]: {} }, value: "done" }))).result;
    const failed = await store.keepAsync(K.settings, write);
    restore();
    const pending = store.waitingIds;
    const retried = await store.retry();
    return {
      original,
      missing,
      seenAfterRefresh,
      deniedSync,
      deniedKeep,
      guard,
      conflict,
      noop,
      during,
      failed,
      pending,
      retried,
      states,
      status: store.status,
      settings: store.seen(K.settings),
      revision: store.revision(),
    };
  });
  assert.equal(r.original, "null");
  assert.deepEqual(r.missing, { text: null, state: "missing", value: null });
  assert.equal(r.seenAfterRefresh, "null");
  assert.equal(r.deniedSync.error, "legacy-only");
  assert.equal(r.deniedKeep.error, "async-required");
  assert.equal(r.guard, "conflict");
  assert.equal(r.conflict, "sudoku.current");
  assert.equal(r.noop.value, 42);
  assert.deepEqual(r.noop.revision, { n: 1, tab: "B" });
  assert.deepEqual(r.during, [{ status: "dirty", text: " {} " }]);
  assert.equal(r.failed, "failed");
  assert.deepEqual(r.pending, ["sudoku.settings"]);
  assert.equal(r.retried, true);
  assert.ok(r.states.includes("failed") && r.states.includes("conflict"));
  assert.equal(r.status, "clean");
  assert.equal(r.settings, "{}");
  assert.deepEqual(r.revision, { n: 2, tab: "A" });
});

test("IDB store: 같은 operation 정산, 대기 작업 교체와 drop, 연결 교체 뒤 보류", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { K, open } = window.lab;
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const db = await open({ initial: {}, deadline: 300 });
    const store = createIdbStore(db, "A");
    const peer = await open({ tab: "B" });
    const lostComplete = () =>
      window.lab.nextCommit(tx => Object.defineProperty(tx, "oncomplete", { set() {}, get: () => null }));
    let plans = 0;
    const results = [];
    const inc = async tx => {
      const out = await tx(read => ({
        writes: { [K.records]: (read(K.records).value ?? 0) + 1 },
        value: ++plans,
      }));
      results.push({ result: out.result, value: out.value, recovered: out.recovered ?? false });
      return out.result;
    };
    lostComplete();
    const lost = store.keepAsync("job", inc);
    let laterPlans = 0;
    const later = tx => tx(() => ({ writes: { [K.settings]: ++laterPlans } })).then(out => out.result);
    const first = await lost;
    const held = await store.keepAsync("job", later);
    const snapshot = [plans, laterPlans, store.status, store.held, store.pending("job")];
    store.drop("job");
    const dropped = [store.held, store.pending("job")];
    const settled = await store.retry();

    lostComplete();
    await store.keepAsync("job", inc);
    await peer.operation(() => ({ writes: { [K.settings]: true } })).run();
    await window.lab.dropEvidence(); // receipt-only boundary: without a record the displaced receipt proves nothing
    const reopened = await open({ tab: "C" });
    db.close();
    await store.replaceAuthority(reopened);
    const stillHeld = await store.keepAsync("new", later);
    const finalRetry = await store.retry();
    return {
      first,
      held,
      snapshot,
      dropped,
      settled,
      stillHeld,
      finalRetry,
      results,
      plans,
      laterPlans,
      revision: store.revision(),
      value: store.read(K.records).value,
      status: store.status,
    };
  });
  assert.deepEqual(r.snapshot, [1, 0, "failed", true, true]);
  assert.equal(r.first, "failed");
  assert.equal(r.held, "failed");
  assert.deepEqual(r.dropped, [true, true]);
  assert.equal(r.settled, true);
  assert.deepEqual(r.results.slice(0, 2), [
    { result: "failed", value: null, recovered: false },
    { result: "ok", value: null, recovered: true },
  ]);
  assert.equal(r.stillHeld, "failed");
  assert.equal(r.finalRetry, false);
  assert.equal(r.plans, 2);
  assert.equal(r.laterPlans, 0);
  assert.deepEqual(r.revision, { n: 3, tab: "B" });
  assert.equal(r.value, 2);
  assert.equal(r.status, "failed");
});

test("제품 IDB session: 두 탭의 완료와 guard, Undo/Redo 및 Game 동일성", async t => {
  const { context, page: a } = await session(t);
  const b = await tab(context);
  const start = (page, name, tabId) =>
    page.evaluate(
      async ([name, tabId]) => {
        const { K, open, initial } = window.lab;
        const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
        const { createGame, serializeGame } = await import("/js/core/game.js");
        const raw = initial();
        const survivor = Object.assign(createGame(111, "easy"), { attemptId: "survivor" });
        raw[K.library] = JSON.stringify([...JSON.parse(raw[K.library]), serializeGame(survivor)]);
        const db = await open({ name, tab: tabId, ...(tabId === "A" ? { initial: raw } : {}) });
        window.app = idbSession(db, tabId);
        await afterDirty(window.app.store);
        return window.app.session.saved().attemptId;
      },
      [name, tabId]
    );
  const act = (page, kind, tabId, refresh) =>
    page.evaluate(
      async ([kind, tabId, refresh]) => {
        const { store, session } = window.app;
        if (refresh) await store.refresh();
        const g = kind === "different" && tabId === "B" ? session.archived()[1] : session.saved();
        if (kind !== "guard") {
          const score = await session.finishGame(g, null, null);
          return { duplicate: score?.duplicate ?? null, status: store.status };
        }
        const { afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
        const { place, undo, redo } = await import("/js/core/game.js");
        const i = g.board.indexOf(0);
        place(g, i, g.solution[i]);
        const undoWorks = undo(g) === i && g.board[i] === 0;
        const redoWorks = redo(g) === i && g.board[i] === g.solution[i];
        g.elapsed = tabId === "A" ? 100 : 200;
        session.persistGame(g);
        return { status: await afterDirty(store), sameGame: session.saved() === g, undoWorks, redoWorks };
      },
      [kind, tabId, refresh]
    );
  for (const kind of ["same", "different", "guard"]) {
    for (const order of ["stale", "refreshed", "concurrent"]) {
      const label = `${kind}/${order}`;
      assert.equal(await start(a, label, "A"), "lab-0");
      assert.equal(await start(b, label, "B"), "lab-0");
      const results =
        order === "concurrent"
          ? await Promise.all([act(a, kind, "A"), act(b, kind, "B")])
          : [await act(a, kind, "A"), await act(b, kind, "B", order === "refreshed")];
      const final = await a.evaluate(async () => {
        const { K, facts } = window.lab;
        const head = await window.app.store.refresh();
        return { ...facts(head.raw), elapsed: JSON.parse(head.raw[K.current] ?? "null")?.elapsed, rev: head.rev.n };
      });
      if (kind === "guard") {
        assert.deepEqual(results.map(r => r.status).sort(), ["clean", "conflict"], label);
        assert.ok(
          results.every(r => r.sameGame && r.undoWorks && r.redoWorks),
          label
        );
        assert.equal(final.elapsed, results[0].status === "clean" ? 100 : 200, label);
        assert.equal(final.rev, 1, label);
      } else {
        assert.deepEqual(
          results.map(r => r.status),
          ["clean", "clean"],
          label
        );
        assert.deepEqual(results.map(r => r.duplicate).sort(), kind === "same" ? [false, true] : [false, false], label);
        assert.equal(final.wins, kind === "same" ? 1 : 2, label);
        assert.equal(final.history, final.wins, label);
        assert.equal(final.rev, final.wins, label);
        assert.deepEqual(final.library, kind === "same" ? ["lab-1", "survivor"] : ["survivor"], label);
        assert.deepEqual([...final.done].sort(), kind === "same" ? ["lab-0"] : ["lab-0", "lab-1"], label);
      }
    }
  }
});

test("제품 IDB session: 늦은 완료 응답 동안 표시본과 새 활성 Game 유지", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, initial, K } = window.lab;
    const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const { createGame } = await import("/js/core/game.js");
    const db = await open({ initial: initial() });
    const other = await open({ tab: "B" });
    const app = idbSession(db, "A");
    const peer = idbSession(other, "B");
    await Promise.all([afterDirty(app.store), afterDirty(peer.store)]);
    const later = Object.assign(createGame(111, "easy"), { attemptId: "later" });
    const won = app.session.saved();
    let answered = false;
    const complete = delayNextComplete();
    const finish = app.session.finishGame(won, null, null).then(score => {
      answered = true;
      return score;
    });
    const release = await complete;
    const before = [answered, app.session.records().levels.easy.wins, app.store.status, app.store.revision().n];
    await peer.session.finishGame(peer.session.archived()[1], null, null);
    await app.store.refresh();
    app.store.note(K.current, app.store.text(K.current));
    app.session.persistGame(later);
    release();
    const score = await finish;
    await afterDirty(app.store);
    return {
      before,
      duplicate: score?.duplicate,
      wins: app.session.records().levels.easy.wins,
      sameGame: app.session.saved() === later,
      revision: app.store.revision().n,
      current: app.store.read(K.current).value.attemptId,
    };
  });
  assert.deepEqual(r.before, [false, 0, "dirty", 0]);
  assert.equal(r.duplicate, false);
  assert.equal(r.wins, 2);
  assert.equal(r.sameGame, true);
  assert.equal(r.revision, 3);
  assert.equal(r.current, "later");
});

test("제품 IDB session: 응답 유실 뒤 완료 값을 지어내지 않고 확인된 head만 반영", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, initial, K } = window.lab;
    const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const db = await open({ initial: initial(), deadline: 300 });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const game = session.saved();
    const complete = delayNextComplete();
    const win = session.finishGame(game, null, null);
    await complete;
    const result = await win;
    const before = [store.held, store.status, session.records().levels.easy.wins, store.waitingIds];
    const { snapshotBackup } = await import("/js/app/backup.js");
    const fresh = await open({ tab: "A" });
    db.close();
    const unavailable = await snapshotBackup(store, session.overlayBackup);
    await store.replaceAuthority(fresh);
    const overlay = Object.fromEntries(store.keys().map(key => [key, store.read(key).value]));
    session.overlayBackup(overlay);
    return {
      result,
      before,
      unavailable: { complete: unavailable.complete, guessed: Object.hasOwn(unavailable.backup.data, K.attempts) },
      wins: session.records().levels.easy.wins,
      attempts: overlay[K.attempts].done,
      status: store.status,
      waiting: store.waitingIds,
      rev: store.revision().n,
    };
  });
  assert.equal(r.result, null);
  assert.deepEqual(r.before, [true, "failed", 0, ["finish:lab-0"]]);
  assert.deepEqual(r.unavailable, { complete: false, guessed: false });
  assert.equal(r.wins, 1);
  assert.deepEqual(r.attempts, ["lab-0"]);
  assert.equal(r.status, "clean");
  assert.deepEqual(r.waiting, []);
  assert.equal(r.rev, 1);
});

test("제품 IDB 원문: 중첩 보호의 취소·guard·abort, 격리 전용 커밋, 20개와 중복", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, initial, damage, interceptPut, K } = window.lab;
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const db = await open({ initial: initial() });
    let notifications = 0;
    const { store, persistence, session, collections } = idbSession(db, "A", () => notifications++);
    await afterDirty(store);
    const original = store.display;
    const libraryText = '  {"broken":"library"} ';
    await damage(head => {
      Object.assign(head.raw, {
        [K.library]: libraryText,
        [K.unreadable]: " null ",
        [K.favorites]: "broken favorites",
      });
      return { ...head, keys: Object.keys(head.raw) };
    });
    const nested = read => persistence.parseLibrary(persistence.readIn(read, K.library).value, new Set());
    const cancelled = await store.transaction(read => {
      nested(read);
      return null;
    });
    store.note(K.current, "wrong basis");
    const conflict = await store.transaction(read => {
      nested(read);
      return { writes: { [K.current]: null }, guard: [K.current] };
    });
    const abort = interceptPut((_object, tx) => tx.abort());
    const score = await session.finishGame(session.saved(), null, null);
    abort();
    const unchanged = (await store.refresh()).raw;
    // A plan may retain raw text on its own, with no application writes.
    const protection = await store.transaction(read => {
      nested(read);
      return { writes: {}, value: true };
    });
    const protectedList = store.read(K.unreadable).value;
    const duplicate = await store.transaction(read => {
      nested(read);
      return { writes: {}, value: true };
    });
    const favorite = await collections.setFavorite(
      { puzzle: JSON.parse(original.raw[K.current]).puzzle, difficulty: "easy", seed: 5 },
      true
    );
    const collectionsList = store.read(K.unreadable).value;
    const retried = await store.retry();
    const protectMany = await store.transaction(() => {
      for (let n = 0; n < 21; n++) store.quarantine(K.settings, "raw-" + n, "test");
      store.quarantine(K.settings, "raw-20", "duplicate");
      return { writes: {}, value: null };
    });
    return {
      cancelled,
      conflict,
      score,
      unchanged: unchanged[K.unreadable],
      protection,
      duplicate,
      protectedList,
      favorite,
      collectionsList,
      retried,
      protectMany,
      list: store.read(K.unreadable).value,
      notifications,
      wins: session.records().levels.easy.wins,
    };
  });
  assert.equal(r.cancelled.result, "ok");
  assert.deepEqual(r.cancelled.revision, { n: 0, tab: "" });
  assert.equal(r.conflict.result, "conflict");
  assert.equal(r.score, null);
  assert.equal(r.unchanged, " null ");
  assert.equal(r.protection.result, "ok");
  assert.deepEqual(r.protection.revision, r.duplicate.revision);
  assert.deepEqual(r.protectedList, [
    { key: "sudoku.unreadable", text: " null ", reason: "json" },
    { key: "sudoku.library", text: '  {"broken":"library"} ', reason: "library" },
  ]);
  assert.equal(r.favorite, "ok");
  assert.deepEqual(r.collectionsList.at(-1), {
    key: "sudoku.favorites",
    text: "broken favorites",
    reason: "json",
  });
  assert.equal(r.retried, true);
  assert.equal(r.wins, 1);
  assert.equal(r.protectMany.result, "ok");
  assert.equal(r.list.length, 20);
  assert.equal(r.list[0].text, "raw-1");
  assert.deepEqual(r.list.at(-1), { key: "sudoku.settings", text: "raw-20", reason: "test" });
  assert.equal(r.notifications, 3);
});

test("제품 IDB 원문: 연습 칸을 원문과 함께 커밋하고 deferred 보호 실패는 알리지 않는다", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, interceptPut, K } = window.lab;
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { createPractice } = await import("/js/core/practice.js");
    const { TUTORIAL } = await import("/js/core/tutorial.js");
    const technique = TUTORIAL[0].technique;
    const key = K.practice + "." + technique;
    const settingsText = " {broken settings ";
    const practiceText = '  {"broken":"practice"} ';
    const db = await open({ initial: { [K.settings]: settingsText, [key]: practiceText } });
    let notices = 0;
    const abort = interceptPut((_object, tx) => tx.abort());
    const { store, session } = idbSession(db, "A", () => notices++);
    const failed = await afterDirty(store);
    const before = [failed, notices, store.read(K.unreadable).state];
    const g = Object.assign(createPractice(technique, 0), { attemptId: "practice-A" });
    const rejected = await session.activate(g, { wanted: () => true });
    abort();
    const retried = await store.retry();
    const active = await session.activate(g, { wanted: () => true });
    return {
      before,
      rejected,
      retried,
      same: active === g,
      list: store.read(K.unreadable).value,
      notices,
      raw: store.read(key).value.attemptId,
    };
  });
  assert.deepEqual(r.before, ["failed", 0, "missing"]);
  assert.equal(r.rejected, null);
  assert.equal(r.retried, true);
  assert.equal(r.same, true);
  assert.deepEqual(r.list, [
    { key: "sudoku.settings", text: " {broken settings ", reason: "json" },
    { key: r.list[1].key, text: '  {"broken":"practice"} ', reason: "practice" },
  ]);
  assert.match(r.list[1].key, /^sudoku\.practice\./);
  assert.equal(r.notices, 2);
  assert.equal(r.raw, "practice-A");
});

test("제품 IDB 백업: readonly head, 마지막 확인본에 미저장 진행과 완료 overlay", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, initial, interceptPut, K } = window.lab;
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { snapshotBackup } = await import("/js/app/backup.js");
    const db = await open({ initial: initial() });
    const peer = await open({ tab: "B" });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    localStorage.setItem(K.settings, '{"scheme":"dark","oldMirror":true}');
    localStorage.setItem(K.current, '{"attemptId":"mirror"}');
    const abort = interceptPut((_object, tx) => tx.abort());
    const active = session.saved();
    active.elapsed = 987;
    session.persistGame(active);
    const finished = await session.finishGame(session.archived()[1], null, null);
    await afterDirty(store);
    abort();
    await peer.operation(() => ({ writes: { [K.settings]: { scheme: "light" } } })).run();
    const count = [];
    const native = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode, ...options) {
      count.push(mode);
      return native.call(this, names, mode, ...options);
    };
    const live = await snapshotBackup(store, session.overlayBackup);
    db.close();
    const fallback = await snapshotBackup(store, session.overlayBackup);
    IDBDatabase.prototype.transaction = native;
    const facts = ({ backup, complete }) => ({
      complete,
      version: backup.version,
      elapsed: backup.data[K.current].elapsed,
      current: backup.data[K.current].attemptId,
      attempts: backup.data[K.attempts].done,
      records: backup.data[K.records].levels.easy.wins,
      settings: backup.data[K.settings],
    });
    return {
      finished,
      live: facts(live),
      fallback: facts(fallback),
      count,
      onDisk: (await peer.refresh()).raw[K.attempts] ?? null,
      sameGame: session.saved() === active,
    };
  });
  assert.equal(r.finished, null);
  assert.deepEqual(r.count, ["readonly"]);
  assert.deepEqual(r.live, {
    complete: true,
    version: 2,
    elapsed: 987,
    current: "lab-0",
    attempts: ["lab-1"],
    records: 1,
    settings: { scheme: "light" },
  });
  assert.deepEqual(r.fallback, { ...r.live, complete: false });
  assert.equal(r.onDisk, null);
  assert.equal(r.sameGame, true);
});

test("제품 IDB 백업: 최신 키로 가져오기, 실제 손상 입력의 protection-conflict와 원자적 원문 병합", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { open, attempt, K, interceptPut } = window.lab;
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const { restoreBackup } = await import("/js/app/backup.js");
    const { delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const { readBackup } = await import("/js/core/backup.js");
    const { LEVELS } = await import("/js/core/difficulty.js");
    const { ATTEMPTS_KEEP } = await import("/js/app/attempt.js");
    const { HISTORY_KEEP, summarizeAttempt } = await import("/js/core/ledger.js");
    const { createGame } = await import("/js/core/game.js");
    const { linkHash } = await import("/js/app/links.js");
    const fixture = await fetch("/tests/fixtures/storage-v3.json").then(r => r.json());
    const v1 = readBackup(fixture.backups.v1, LEVELS);
    const raw = { [K.current]: " {broken progress ", [K.unreadable]: "broken list", [K.legacy]: '{"original":true}' };
    const db = await open({ initial: raw });
    const store = createIdbStore(db, "A");
    const peer = await open({ tab: "B" });
    localStorage.setItem("tetri.save", "keep");
    localStorage.setItem(K.current, "legacy mirror");
    const badPlan = await attempt(() =>
      db
        .operation(() => ({
          writes: { [K.current]: null, [K.unreadable]: [] },
        }))
        .run()
    );
    const original = await peer.refresh();
    const abort = interceptPut((_object, tx) => tx.abort());
    const rejected = await restoreBackup(store, v1.data);
    abort();
    const afterAbort = await peer.refresh();
    const completed = delayNextComplete();
    const extra = K.practice + ".new";
    const write = peer.operation(() => ({ writes: { [extra]: { practiced: true } } })).run();
    const release = await completed;
    const kept = Array.from({ length: 24 }, (_, i) => ({ key: K.settings, text: "import-" + i, reason: "file" }));
    const game = Object.assign(createGame(5, "easy"), { attemptId: "summary" });
    const summary = summarizeAttempt(game, linkHash(game), 1);
    const attemptIds = Array.from({ length: ATTEMPTS_KEEP }, (_, i) => "id-" + i);
    const history = Array.from({ length: HISTORY_KEEP }, (_, i) => ({ ...summary, attemptId: "history-" + i }));
    const data = {
      ...v1.data,
      [K.attempts]: { v: 1, done: attemptIds },
      [K.history]: { v: 1, items: history },
      [K.unreadable]: kept,
      "tetri.save": "ignored",
    };
    const restored = await restoreBackup(store, data);
    release();
    await write;
    const head = await peer.refresh();
    const { snapshotBackup } = await import("/js/app/backup.js");
    const file = await snapshotBackup(store, () => {});
    const v2 = readBackup(JSON.stringify(file.backup), LEVELS);
    const restoredV2 = await restoreBackup(store, v2.data);
    return {
      v1: v1.ok,
      badPlan: badPlan.error,
      rejected,
      aborted: afterAbort.raw,
      original: original.raw,
      restored,
      rev: head.rev.n,
      legacy: head.raw[K.legacy],
      obsolete: head.raw[extra] ?? null,
      storedAttemptVersion: store.read(K.current).value.v,
      v2: v2.ok,
      restoredV2,
      v2Rev: store.revision().n,
      history: v2.data[K.history].items.length,
      attempts: v2.data[K.attempts].done.length,
      unreadable: v2.data[K.unreadable],
      other: localStorage.getItem("tetri.save"),
      mirror: localStorage.getItem(K.current),
    };
  });
  assert.equal(r.v1, true);
  assert.equal(r.badPlan, "protection-conflict");
  assert.equal(r.rejected, false);
  assert.deepEqual(r.aborted, r.original);
  assert.equal(r.restored, true);
  assert.equal(r.rev, 2);
  assert.equal(r.legacy, '{"original":true}');
  assert.equal(r.obsolete, null);
  assert.equal(r.storedAttemptVersion, 3);
  assert.equal(r.v2, true);
  assert.equal(r.restoredV2, true);
  assert.equal(r.v2Rev, 2);
  assert.equal(r.history, 500);
  assert.equal(r.attempts, 50);
  assert.equal(r.unreadable.length, 20);
  assert.deepEqual(r.unreadable.slice(-2), [
    { key: "sudoku.unreadable", text: "broken list", reason: "json" },
    { key: "sudoku.current", text: " {broken progress ", reason: "json" },
  ]);
  assert.equal(r.other, "keep");
  assert.equal(r.mirror, "legacy mirror");
});

async function useProductIdb(page, raw, deadline = 15_000) {
  const source = await readFile(new URL("../../js/main.js", import.meta.url), "utf8");
  // 공개 조립 구간(인계 없음 → createStore)만 바꾼다. 인계 받기(takeStartup)는 구간 밖이라 그대로 null을 돌려준다.
  const start = source.indexOf("const store =\n  startup?.store ?? createStore(");
  const end = source.indexOf("/** 저장 읽기 정책", start);
  assert.ok(start >= 0 && end > start && source.slice(start, end).includes("store.previewRecovery()"));
  assert.ok(source.slice(0, start).includes("const startup = takeStartup();"));
  // Only this browser context substitutes the constructor. UI, session and backup stay in main.js.
  await page.route("**/js/main.js", route =>
    route.fulfill({
      contentType: "text/javascript",
      body:
        source.slice(0, start) +
        `import { openAuthority } from "./app/save-authority.js";
         import { createIdbStore } from "./app/idb-store.js";
         const db = await openAuthority({
           name: "test-product", tab: "test", epoch: "test",
           initial: sessionStorage.productIdb ? undefined : ${JSON.stringify(raw)}, deadline: ${deadline}
         });
         sessionStorage.productIdb = "1";
         const store = createIdbStore(db, "test");
         window.testAuthority = db;
         window.testStore = store;
        ` +
        source.slice(end),
    })
  );
}

test("제품 결과 UI는 IDB complete 뒤에 표시하고 receipt 복구 뒤에는 결과를 만들지 않는다", async t => {
  const g = createGame(4242, "easy");
  const last = g.puzzle.lastIndexOf(0);
  g.board = g.solution.slice();
  g.board[last] = 0;
  g.attemptId = "product-ui";
  const raw = { "sudoku.current": JSON.stringify(serializeGame(g)) };
  for (const lost of [false, true]) {
    const context = await browser.newContext();
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await useProductIdb(page, raw, lost ? 800 : 15_000);
    await page.goto(server.origin);
    await page.locator("#continue-game").click();
    await page.locator('body[data-screen="play"]').waitFor();
    await page.locator(`.cell[data-index="${last}"]`).click();
    await page.evaluate(async digit => {
      const { delayNextComplete, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
      await afterDirty(window.testStore);
      window.testComplete = delayNextComplete();
      document.activeElement.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: digit, code: "Digit" + digit })
      );
    }, String(g.solution[last]));
    await page.evaluate(async () => {
      window.testRelease = await window.testComplete;
    });
    assert.equal(await page.locator("#result-card").isVisible(), false);
    if (lost) {
      await page.locator("#save-status[open]").waitFor();
      assert.equal(await page.evaluate(() => window.testStore.held), true);
      assert.equal(await page.evaluate(() => window.testStore.retry()), true);
      assert.equal(await page.locator("#result-card").isVisible(), false);
    } else {
      await page.evaluate(() => window.testRelease());
      await page.locator("#result-card:not([hidden])").waitFor();
    }
    assert.deepEqual(await page.evaluate(() => window.testStore.read("sudoku.attempts").value.done), ["product-ui"]);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("일반 제품 진입점은 기존 localStorage로 저장하고 IndexedDB를 열지 않는다", async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const g = createGame(4242, "easy");
  const last = g.puzzle.lastIndexOf(0);
  g.board = g.solution.slice();
  g.board[last] = 0;
  g.attemptId = "legacy-entry";
  await context.addInitScript(
    raw => {
      localStorage.setItem("sudoku.current", raw);
      window.idbOpens = 0;
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        window.idbOpens++;
        return open.apply(this, args);
      };
    },
    JSON.stringify(serializeGame(g))
  );
  const page = await context.newPage();
  await page.goto(server.origin);
  await page.locator("#continue-game").click();
  await page.locator(`.cell[data-index="${last}"]`).click();
  await page.keyboard.press(String(g.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
  assert.deepEqual(
    await page.evaluate(() => [window.idbOpens, JSON.parse(localStorage.getItem("sudoku.attempts")).done]),
    [0, ["legacy-entry"]]
  );
});

test("IDB store: retry 도중 미확정이 된 작업과 같은 ID의 후속 저장을 모두 보존", async t => {
  const { page } = await session(t);
  const r = await page.evaluate(async () => {
    const { K, open, interceptPut } = window.lab;
    const { createIdbStore } = await import("/js/app/idb-store.js");
    const { delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const db = await open({ initial: {}, deadline: 300 });
    const store = createIdbStore(db, "A");
    let firstPlans = 0;
    let secondPlans = 0;
    const first = async tx =>
      (
        await tx(read => {
          firstPlans++;
          return { writes: { [K.records]: (read(K.records).value ?? 0) + 1 } };
        })
      ).result;
    const abort = interceptPut((_object, tx) => tx.abort());
    const failure = await store.keepAsync("replace", first);
    abort();
    const complete = delayNextComplete();
    const retry = store.retry();
    await complete;
    const successor = store.keepAsync(
      "replace",
      async tx => (await tx(() => ({ writes: { [K.settings]: ++secondPlans } }))).result
    );
    const during = await Promise.all([retry, successor]);
    const held = [store.held, store.status, firstPlans, secondPlans];
    const settled = await store.retry();
    return {
      failure,
      during,
      held,
      settled,
      firstPlans,
      secondPlans,
      record: store.read(K.records).value,
      settings: store.read(K.settings).value,
      rev: store.revision().n,
    };
  });
  assert.equal(r.failure, "failed");
  assert.deepEqual(r.during, [false, "failed"]);
  assert.deepEqual(r.held, [true, "failed", 2, 0]);
  assert.equal(r.settled, true);
  assert.equal(r.firstPlans, 2);
  assert.equal(r.secondPlans, 1);
  assert.deepEqual([r.record, r.settings, r.rev], [1, 1, 2]);
});

for (const transition of ["restart", "import"]) {
  test(`제품 직접 전환 ${transition}: complete 유실 뒤 이전 Game과 대기 쓰기를 차단한다`, async t => {
    const { page } = await session(t);
    const result = await page.evaluate(async transition => {
      const { open, initial, K } = window.lab;
      const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
      const { restoreBackup } = await import("/js/app/backup.js");
      const db = await open({ initial: initial(), deadline: 300 });
      const peer = await open({ tab: "B" });
      const { store, session } = idbSession(db, "A");
      await afterDirty(store);
      const game = session.saved();
      const original = game.attemptId;
      const originalText = store.seen(K.current);
      const complete = delayNextComplete();
      const request =
        transition === "restart"
          ? session.restart(game)
          : restoreBackup(store, {
              [K.current]: { ...JSON.parse(originalText), attemptId: "from-backup", elapsed: 123 },
              [K.settings]: { scheme: "light" },
            });
      await complete;
      const first = await request;
      const committed = await peer.refresh();
      const held = store.held;
      // A save while the intent is unknown waits. A save after confirmation also must not plan.
      session.saveSettings({ ...session.settings(), scheme: "dark" });
      await store.keepAsync("barrier", async tx => (await tx(() => null)).result);
      if (transition === "import") {
        db.close();
        await store.replaceAuthority(await open({ tab: "A" }));
      }
      const retry = await store.retry();
      if (transition === "restart") {
        db.close();
        await store.replaceAuthority(await open({ tab: "A" }));
      }
      game.elapsed = 987;
      session.persistGame(game);
      await store.keepAsync("barrier", async tx => (await tx(() => null)).result);
      const after = await peer.refresh();
      return {
        first,
        held,
        retry,
        recovery: store.recovery ?? null,
        same: session.saved() === game,
        original,
        memory: game.attemptId,
        seenUnchanged: store.seen(K.current) === originalText,
        committedId: JSON.parse(committed.raw[K.current]).attemptId,
        afterId: JSON.parse(after.raw[K.current]).attemptId,
        afterElapsed: JSON.parse(after.raw[K.current]).elapsed,
        unchanged: JSON.stringify(after) === JSON.stringify(committed),
      };
    }, transition);
    assert.equal(result.first, false);
    assert.equal(result.held, true);
    assert.notEqual(result.committedId, result.original);
    assert.deepEqual([result.afterId, result.unchanged], [result.committedId, true], JSON.stringify(result));
    assert.equal(result.retry, false);
    assert.equal(result.recovery, "reload-required");
    assert.equal(result.seenUnchanged, true);
    assert.equal(result.same, true);
    assert.equal(result.memory, result.original);
  });
}

for (const transition of ["restart", "import"]) {
  test(`제품 직접 전환 ${transition}: 실제 abort는 쓰기를 풀고, 밀린 receipt는 연결을 바꿔도 보류한다`, async t => {
    const { page } = await session(t);
    const facts = await page.evaluate(async transition => {
      const { open, initial, K, interceptPut } = window.lab;
      const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
      const { restoreBackup } = await import("/js/app/backup.js");
      const db = await open({ initial: initial(), deadline: 300 });
      const peer = await open({ tab: "B" });
      const { store, session } = idbSession(db, "A");
      await afterDirty(store);
      const game = session.saved();
      const save = () =>
        transition === "restart"
          ? session.restart(game)
          : restoreBackup(store, { [K.current]: { ...store.read(K.current).value, attemptId: "from-backup" } });
      const original = await peer.refresh();
      const abort = interceptPut((_object, tx) => tx.abort());
      const aborted = await save();
      abort();
      const afterAbort = await peer.refresh();
      const abortRecovery = store.recovery;
      const abortRetry = await store.retry();
      game.elapsed = 321;
      session.persistGame(game);
      const barrier = () => store.transaction(() => null);
      await barrier();
      const afterPersist = await peer.refresh();

      const done = delayNextComplete();
      const active = save();
      await done;
      const lost = await active;
      const committed = await peer.refresh();
      await peer.operation(() => ({ writes: { [K.settings]: { scheme: "light" } } })).run();
      await window.lab.dropEvidence(); // receipt-only boundary: a durable record would prove the commit
      const moved = await peer.refresh();
      let plans = 0;
      const queued = await store.keepAsync(
        "pending",
        async tx => (await tx(() => ({ writes: { [K.settings]: { scheme: "dark" } }, value: ++plans }))).result
      );
      const pending = store.recovery;
      const retry = await store.retry();
      db.close();
      await store.replaceAuthority(await open({ tab: "A" }));
      const retryReopened = await store.retry();
      const attempted = await store.transaction(() => ({ writes: { [K.current]: null }, value: ++plans }));
      return {
        aborted,
        abortRecovery,
        abortRetry,
        afterAbort,
        original,
        afterPersist: JSON.parse(afterPersist.raw[K.current]),
        lost,
        committed: JSON.parse(committed.raw[K.current]),
        moved,
        final: await peer.refresh(),
        pending,
        queued,
        retry,
        retryReopened,
        attempted: attempted.result,
        recovery: store.recovery,
        plans,
        same: session.saved() === game,
        gameId: game.attemptId,
        seen: store.seen(K.current),
        prior: afterPersist.raw[K.current],
      };
    }, transition);
    assert.equal(facts.aborted, false);
    assert.equal(facts.abortRecovery, null);
    assert.equal(facts.abortRetry, true);
    assert.deepEqual(facts.afterAbort, facts.original);
    assert.deepEqual([facts.afterPersist.attemptId, facts.afterPersist.elapsed], ["lab-0", 321]);
    assert.equal(facts.lost, false);
    assert.notEqual(facts.committed.attemptId, "lab-0");
    assert.equal(facts.queued, "failed");
    assert.deepEqual([facts.pending, facts.recovery], ["unconfirmed", "unconfirmed"]);
    assert.deepEqual([facts.retry, facts.retryReopened, facts.attempted, facts.plans], [false, false, "failed", 0]);
    assert.deepEqual(facts.final, facts.moved);
    assert.deepEqual([facts.same, facts.gameId, facts.seen], [true, "lab-0", facts.prior]);
  });
}

test("제품 재시작: 지연된 정상 완료가 먼저 Game을 정산하고, 최신 revision이 보이면 쓰기를 닫는다", async t => {
  const { page } = await session(t);
  const results = await page.evaluate(async () => {
    const { open, initial, K } = window.lab;
    const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const result = [];
    for (const newer of [false, true]) {
      const name = newer ? "restart-newer" : "restart-delayed";
      const db = await open({ name, initial: initial() });
      const peer = await open({ name, tab: "B" });
      const { store, session } = idbSession(db, "A");
      await afterDirty(store);
      const game = session.saved();
      game.elapsed = 777;
      const oldSeen = store.seen(K.current);
      const done = delayNextComplete();
      const active = session.restart(game);
      const release = await done;
      const committed = await peer.refresh();
      if (newer) {
        await peer
          .operation(() => ({
            writes: { [K.current]: { ...JSON.parse(committed.raw[K.current]), attemptId: "peer", elapsed: 456 } },
          }))
          .run();
        await store.refresh();
      }
      const disk = await peer.refresh();
      session.persistGame(game);
      const barrier = store.transaction(() => null);
      release();
      const success = await active;
      await barrier;
      const final = await peer.refresh();
      result.push({
        success,
        same: session.saved() === game,
        memory: [game.attemptId, game.elapsed],
        disk: JSON.parse(final.raw[K.current]),
        committedId: JSON.parse(committed.raw[K.current]).attemptId,
        peerPreserved: final.raw[K.current] === disk.raw[K.current],
        recovery: store.recovery,
        seen: store.seen(K.current),
        oldSeen,
        finalText: final.raw[K.current],
      });
    }
    return result;
  });
  const [same, newer] = results;
  assert.equal(same.success, true);
  assert.equal(same.same, true);
  assert.deepEqual(same.memory, [same.committedId, 0]);
  assert.deepEqual(
    [same.disk.attemptId, same.disk.elapsed, same.recovery, same.seen],
    [same.committedId, 0, null, same.finalText]
  );
  assert.equal(newer.success, false);
  assert.equal(newer.same, true);
  assert.deepEqual(newer.memory, ["lab-0", 777]);
  assert.deepEqual([newer.disk.attemptId, newer.disk.elapsed], ["peer", 456]);
  assert.deepEqual([newer.peerPreserved, newer.recovery, newer.seen], [true, "reload-required", newer.oldSeen]);
});

test("제품 내보내기: 다운로드와 내용 완전성을 실제 기록 화면에서 구분한다", async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const { initial } = await import("./helpers/save-authority.mjs");
  await useProductIdb(page, initial());
  await page.goto(server.origin);
  await openSettings(page, "data");
  const notice = page.locator("#settings .notice-slot");
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-export").click()]);
    assert.equal(await file.failure(), null);
    return JSON.parse(await readFile(await file.path(), "utf8"));
  };
  const complete = await download();
  await notice.filter({ hasText: "안전한 곳에 보관해 주세요" }).waitFor();
  await page.evaluate(() => window.testAuthority.close());
  const partial = await download();
  await notice.filter({ hasText: "전체 내용은 확인되지 않았어요" }).waitFor();
  assert.match(await notice.textContent(), /파일을 내려받았어요/);
  assert.deepEqual(partial.data, complete.data);
  assert.equal(partial.data["sudoku.current"].attemptId, "lab-0");
});

test("제품 가져오기: main은 정상 완료 때 새 세션을 열고 영수증 확인 때 기존 세션 쓰기를 닫는다", async t => {
  const { initial } = await import("./helpers/save-authority.mjs");
  const raw = initial();
  const imported = {
    ...JSON.parse(raw["sudoku.current"]),
    attemptId: "import-product",
    elapsed: 123,
  };
  for (const lost of [false, true]) {
    const context = await browser.newContext();
    t.after(() => context.close());
    const page = await context.newPage();
    await useProductIdb(page, raw, lost ? 800 : 15_000);
    await page.goto(server.origin);
    await openSettings(page, "data");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    const { makeBackup } = await import("../../js/core/backup.js");
    await chooser.setFiles({
      name: "import.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(makeBackup({ "sudoku.current": imported }, new Date().toISOString()))),
    });
    const restore = page.locator("#backup-restore");
    await restore.click();
    assert.equal(await restore.getAttribute("data-armed"), "1");
    if (lost) {
      await page.evaluate(async () => {
        const { afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
        await afterDirty(window.testStore);
        window.importComplete = delayNextComplete();
      });
      await restore.click();
      await page.evaluate(async () => {
        await window.importComplete;
      });
      await page.locator("#settings .notice-slot", { hasText: "백업을 저장하지 못했어요" }).waitFor();
      assert.deepEqual(
        await page.evaluate(async () => {
          const retry = await window.testStore.retry();
          return [retry, window.testStore.recovery, window.testStore.read("sudoku.current").value.attemptId];
        }),
        [false, "reload-required", "import-product"]
      );
    } else {
      await Promise.all([page.waitForEvent("load"), restore.click()]);
      // load can fire while the test entry is still awaiting the IndexedDB connection.
      await page.waitForFunction(() => Boolean(window.testStore));
      assert.deepEqual(
        await page.evaluate(() => [window.testStore.recovery, window.testStore.read("sudoku.current").value.attemptId]),
        [null, "import-product"]
      );
    }
    await context.close();
  }
});

test("제품 판 전환: 진행 중인 이전 Game이 응답 대기 중 바뀌면 메모리와 커밋을 보존한다", async t => {
  const { page } = await session(t);
  const facts = await page.evaluate(async () => {
    const { open, initial, K } = window.lab;
    const { idbSession, afterDirty, delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
    const db = await open({ initial: initial() });
    const peer = await open({ tab: "B" });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const old = session.saved();
    const next = session.archived()[0];
    const oldSeen = store.seen(K.current);
    const done = delayNextComplete();
    const active = session.activate(next, { wanted: () => true });
    const release = await done;
    const committed = await peer.refresh();
    old.elapsed = 4321;
    session.persistGame(old);
    const barrier = store.transaction(() => null);
    release();
    const opened = await active;
    await barrier;
    return {
      opened,
      same: session.saved() === old,
      progress: old.elapsed,
      recovery: store.recovery,
      committed: JSON.parse(committed.raw[K.current]).attemptId,
      next: next.attemptId,
      seenUnchanged: store.seen(K.current) === oldSeen,
      final: await peer.refresh(),
      head: committed,
    };
  });
  assert.equal(facts.opened, null);
  assert.equal(facts.same, true);
  assert.equal(facts.progress, 4321);
  assert.equal(facts.recovery, "reload-required");
  assert.equal(facts.committed, facts.next);
  assert.equal(facts.seenUnchanged, true);
  assert.deepEqual(facts.final, facts.head);
});

test("IDB 제품 세션: 전환 완료 뒤 이전 Game의 늦은 저장은 새 판을 덮지 않는다", async t => {
  const { page } = await session(t);
  const facts = await page.evaluate(async () => {
    const { open, initial, K } = window.lab;
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const db = await open({ initial: initial() });
    const { store, session } = idbSession(db, "A");
    await afterDirty(store);
    const old = session.saved();
    const next = await session.activate(
      session.archived().find(g => g.attemptId === "lab-1"),
      { wanted: () => true }
    );
    const before = (await db.refresh()).raw[K.current];
    old.elapsed = 4321;
    session.persistGame(old);
    await afterDirty(store);
    const afterActivation = {
      next: next.attemptId,
      active: session.saved().attemptId,
      unchanged: (await db.refresh()).raw[K.current] === before,
    };
    const peer = await open({ tab: "B" });
    const latest = { ...JSON.parse(before), elapsed: 3600 };
    await peer.operation(() => ({ writes: { [K.current]: latest } })).run();
    await store.refresh();
    session.syncOtherTabs({ playing: () => null, settingsChanged() {}, refreshed() {} });
    const adopted = session.saved();
    session.persistGame(next);
    await afterDirty(store);
    const elapsed = JSON.parse((await peer.refresh()).raw[K.current]).elapsed;
    peer.close();
    return { afterActivation, keptAdopted: adopted !== next && session.saved() === adopted, elapsed };
  });
  assert.deepEqual(facts, {
    afterActivation: { next: "lab-1", active: "lab-1", unchanged: true },
    keptAdopted: true,
    elapsed: 3600,
  });
});

for (const pending of [false, true]) {
  test(`IDB practice slot rejects a late save after replacement with ${pending ? "pending" : "settled"} progress`, async t => {
    const { page } = await session(t);
    const facts = await page.evaluate(async pending => {
      const { open, initial, interceptPut } = window.lab;
      const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
      const { createPractice } = await import("/js/core/practice.js");
      const db = await open({ initial: initial() });
      const peer = await open({ tab: "B" });
      const { store, session, slots } = idbSession(db, "A");
      const a = createPractice("naked-single");
      const b = createPractice("naked-single", 1);
      a.attemptId = "practice-a";
      b.attemptId = "practice-b";
      const key = slots.slotKey(a);
      const read = async () => {
        const { raw, rev } = await peer.refresh();
        return { text: raw[key], rev };
      };
      const activate = game => session.activate(game, { wanted: () => true, force: true });
      const save = async (game, elapsed) => {
        game.elapsed = elapsed;
        session.persistGame(game);
        await afterDirty(store);
      };
      await afterDirty(store);
      if ((await activate(a)) !== a) throw new Error("practice A did not open");
      await save(a, 100);
      const savedA = JSON.parse((await read()).text);
      if (pending) {
        const restore = interceptPut((_store, tx) => tx.abort());
        try {
          await save(a, 200);
        } finally {
          restore();
        }
      }
      const waitingBefore = session.waitingPractice(key) === a;
      if ((await activate(b)) !== b) throw new Error("practice B did not open");
      const waitingAfter = store.pending(key);
      const before = await read();
      await save(a, 900);
      const afterLate = await read();

      // Reopening the same object is explicit and may restore its ability to save.
      if ((await activate(a)) !== a) throw new Error("practice A did not reopen");
      const reopened = await read();
      await save(a, 1200);
      const afterReopen = await read();
      await save(b, 1300);
      const afterLateB = await read();
      return { savedA, waitingBefore, waitingAfter, before, afterLate, reopened, afterReopen, afterLateB };
    }, pending);
    assert.deepEqual([facts.savedA.attemptId, facts.savedA.elapsed], ["practice-a", 100]);
    assert.deepEqual([facts.waitingBefore, facts.waitingAfter], [pending, false]);
    assert.equal(JSON.parse(facts.before.text).attemptId, "practice-b");
    assert.deepEqual(facts.afterLate, facts.before);
    assert.deepEqual(
      [JSON.parse(facts.afterReopen.text).attemptId, JSON.parse(facts.afterReopen.text).elapsed],
      ["practice-a", 1200]
    );
    assert.equal(facts.afterReopen.rev.n, facts.reopened.rev.n + 1);
    assert.deepEqual(facts.afterLateB, facts.afterReopen);
  });
}

test("IDB tutorial replacement protects the lesson slot and course completion commits independently", async t => {
  const { page } = await session(t);
  const observed = await page.evaluate(async () => {
    const { open, K } = window.lab;
    const { idbSession, afterDirty } = await import("/tests/browser/helpers/save-session.mjs");
    const { createPractice } = await import("/js/core/practice.js");
    const { createGame } = await import("/js/core/game.js");
    const { TUTORIAL } = await import("/js/core/tutorial.js");
    const { COURSE } = await import("/js/core/course.js");
    const authority = await open({ initial: {} });
    const peer = await open({ tab: "B" });
    const { session, store, slots } = idbSession(authority, "A");
    const [lesson] = TUTORIAL;
    const makePractice = attemptId => Object.assign(createPractice(lesson.technique, lesson.example), { attemptId });
    const practice = makePractice("ordinary-practice");
    const original = makePractice("original-lesson");
    const replacement = makePractice("replacement-lesson");
    for (const game of [original, replacement]) slots.setOrigin(game, { kind: "tutorial", step: lesson.id });
    const activate = game => session.activate(game, { wanted: () => true, force: true });
    for (const game of [practice, original, replacement]) {
      if ((await activate(game)) !== game) throw new Error("Expected the requested session Game");
    }
    const before = await peer.refresh();
    original.elapsed = 900;
    session.persistGame(original);
    await afterDirty(store);
    const afterLate = await peer.refresh();

    const [stage] = COURSE;
    const course = Object.assign(createGame(stage.seed, stage.difficulty), { attemptId: "course-stage" });
    if ((await activate(course)) !== course) throw new Error("Expected the course Game");
    course.board = course.solution.slice();
    const beforeFinish = await peer.refresh();
    const score = await session.finishGame(course, 0, null);
    const afterFinish = await peer.refresh();
    const tutorialKey = slots.slotKey(replacement);
    const practiceKey = slots.slotKey(practice);
    peer.close();
    authority.close();
    return {
      tutorialKey,
      practiceKey,
      before,
      afterLate,
      stepDelta: afterFinish.rev.n - beforeFinish.rev.n,
      duplicate: score?.duplicate,
      tutorial: JSON.parse(afterFinish.raw[tutorialKey]).attemptId,
      practice: JSON.parse(afterFinish.raw[practiceKey]).attemptId,
      done: JSON.parse(afterFinish.raw[K.course]).done,
      attempts: JSON.parse(afterFinish.raw[K.attempts]).done,
      history: JSON.parse(afterFinish.raw[K.history]).items.map(item => item.attemptId),
      current: afterFinish.raw[K.current] ?? null,
    };
  });
  assert.match(observed.tutorialKey, /^sudoku\.tutorial\./);
  assert.match(observed.practiceKey, /^sudoku\.practice\./);
  assert.deepEqual(observed.afterLate, observed.before);
  assert.equal(observed.stepDelta, 1);
  assert.equal(observed.duplicate, false);
  assert.equal(observed.tutorial, "replacement-lesson");
  assert.equal(observed.practice, "ordinary-practice");
  assert.deepEqual(observed.done, [0]);
  assert.deepEqual(observed.attempts, ["course-stage"]);
  assert.deepEqual(observed.history, ["course-stage"]);
  assert.equal(observed.current, null);
});
