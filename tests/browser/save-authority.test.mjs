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
