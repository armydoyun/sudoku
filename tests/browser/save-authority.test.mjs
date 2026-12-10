import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import { startSourceServer, closeAll } from "../helpers/source-server.mjs";
import { launchOptions } from "../helpers/browser.mjs";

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
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("injected", "QuotaExceededError");
    };
    const quota = await attempt(() => db.operation(increment).run());
    IDBObjectStore.prototype.put = orig;
    const afterQuota = await db.refresh();
    const count = interceptPut(() => puts++);
    const op = db.operation(increment, new Map(), () => "first");
    await op.run(); // discard entire response
    const fresh = await open();
    const confirmed = await fresh.confirm(op.id);
    const replay = await op.run();
    const noop = await db.operation(() => ({ writes: { [K.records]: 1, [K.current]: null } })).run();
    const after = await fresh.operation(() => ({ writes: { [K.settings]: false } })).run();
    const displaced = await attempt(() => op.run());
    count();
    return { old, aborted, published, disk, quota, afterQuota, confirmed, replay, noop, after, displaced, puts, plans };
  });
  assert.equal(result.aborted.error, "abort");
  assert.deepEqual(result.published, result.old);
  assert.deepEqual(result.disk, result.old);
  assert.equal(result.quota.error, "quota");
  assert.deepEqual(result.afterQuota, result.old);
  assert.equal(result.confirmed.outcome, "first");
  assert.deepEqual(result.replay, result.confirmed);
  assert.deepEqual(result.noop.head, result.confirmed.head);
  assert.deepEqual(JSON.parse(result.noop.head.raw["sudoku.unreadable"]), [
    { key: "sudoku.current", reason: "json", text: "broken" },
  ]);
  assert.equal(result.after.head.rev.n, 2);
  assert.equal(result.after.head.raw["sudoku.records"], "1");
  assert.equal(result.displaced.error, "unconfirmed");
  assert.equal(result.puts, 3);
  assert.equal(result.plans, 3);
});

test("명시적 동시 초기화 · 누락된 head 재생성 차단 · 손상 및 epoch", async t => {
  const { page } = await session(t);
  const state = await page.evaluate(async () => {
    const { open, K, attempt, damage } = window.lab;
    const missing = await attempt(() => open());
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
