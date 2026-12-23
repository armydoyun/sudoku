import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { chromium } from "playwright";
import { launchOptions } from "../helpers/browser.mjs";
import { candidate } from "./helpers/r3-pages.mjs";
import * as P from "./helpers/d4-product.mjs";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
import { createHash } from "node:crypto";

let browser, on, off, rollback, legacy;
const hash = data => createHash("sha256").update(data).digest("hex");
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  [on, off, rollback, legacy] = await Promise.all([
    candidate("on", true),
    candidate("off", false),
    candidate("rollback", false),
    candidate("public", false),
  ]);
});
after(async () => browser?.close());

async function fixture(t, files = on) {
  const state = { files };
  const server = http.createServer(async (req, res) => {
    const file = new URL(req.url, "http://localhost").pathname.slice(5) || "index.html";

    if (file === "manifest.webmanifest" && state.pause) await state.pause;
    if (file === state.fail) return res.writeHead(500).end();
    const type = file.endsWith(".js")
      ? "text/javascript"
      : file.endsWith(".html")
        ? "text/html"
        : "application/octet-stream";
    res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(state.files[file]);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/app/`;
  const ctx = await browser.newContext();
  t.after(async () => {
    await ctx.close();
    server.closeAllConnections();
    server.close();
  });
  await ctx.addInitScript(P.probe);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const visit = async (expected = "menu") => {
    await page.goto(url);
    await page.locator('body[data-screen="' + expected + '"]').waitFor();
    if (expected === "menu") await page.locator("#mode-list .menu-row").first().waitFor();
    t.diagnostic(
      JSON.stringify(
        await page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          return {
            screen: document.body.dataset.screen,
            controller: navigator.serviceWorker.controller?.state,
            active: reg?.active?.state,
            caches: await caches.keys(),
            trace: window.__d4.filter(e => e.kind === "screen" || e.kind === "ls:setItem"),
          };
        })
      )
    );
  };
  await visit();
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistration())?.active?.state === "activated"
  );
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await command(page, 0);
  await visit();
  return { state, page, visit, ctx, url };
}
async function command(page, n) {
  await P.openRecords(page);
  assert.equal(await page.locator("#backup-switch").count(), n);
  await P.closeRecords(page);
}
async function update(page) {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    // A background update from navigation can already be in flight. Observe
    // the new worker, never report success from an unchanged active one.
    const previous = navigator.serviceWorker.controller;
    let worker;
    for (let attempt = 0; attempt < 2; attempt++) {
      await reg.update();
      worker = reg.installing ?? reg.waiting ?? reg.active;
      if (worker !== previous) break;
    }
    if (!worker || worker === previous) return "unchanged";
    return new Promise(resolve => {
      const done = () => {
        if (["activated", "redundant"].includes(worker.state)) resolve(worker.state);
      };
      worker.addEventListener("statechange", done);
      done();
      setTimeout(() => resolve(worker.state), 15000);
    });
  });
}
const snapshot = async page => ({ ls: await P.allLs(page), db: await P.readDb(page) });

test("R3 OFF → ON → compatible OFF preserves legacy and IDB. Late LS holds with exact recovery", async t => {
  const { state, page, visit } = await fixture(t, off);
  for (const files of [off, on, rollback])
    t.diagnostic(JSON.stringify({ html: hash(files["index.html"]), sw: hash(files["sw.js"]) }));
  await command(page, 0);
  const raw = P.plainGame(9, "r3");
  await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
  state.files = on;
  assert.equal(await update(page), "activated");
  await visit();
  const source = await P.switchToIdb(page);
  assert.equal(source.raw["sudoku.current"], raw);
  await P.continueGame(page);
  const [cell] = P.emptyCells(9);
  const mark = await P.mark(page);
  await P.enterAt(page, cell, 5);
  await P.waitTx(page, mark);
  await page.waitForFunction(() => window.__d4.some(e => e.kind === "idb:tx-complete" && e.detail.kind === "cleanup"));
  const saved = await snapshot(page);
  assert.equal(JSON.parse(saved.db.head.raw["sudoku.current"]).board[cell], "5");
  assert.equal(saved.db.head.rev.n, 1);
  assert.equal(saved.ls.raw["sudoku.current"], raw);
  for (const key of [P.GUARD, P.MARKER]) assert.equal(JSON.parse(saved.ls.raw[key]).epoch, saved.db.head.epoch);
  state.files = rollback;
  assert.equal(await update(page), "activated");
  await visit();
  await command(page, 0);
  assert.deepEqual(await snapshot(page), saved);
  assert.deepEqual(
    P.writes(await P.events(page)).filter(e => e.kind.startsWith("ls:")),
    []
  );
  await page.evaluate(() => localStorage.setItem("sudoku.current", localStorage.getItem("sudoku.current") + " "));
  const late = await snapshot(page);
  await visit("hold");
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "late-legacy");
  await page.locator("#start-status").click();
  const text = await P.download(page, () => page.locator("#save-status-recovery").click());
  const file = readRecoveryFile(text);
  assert.ok(file, "recovery format and source relationships");
  assert.deepEqual(file.observedHead.data, saved.db.head);
  assert.deepEqual(file.migrationSource.data, saved.db.source);
  assert.equal(file.legacy.data.raw["sudoku.current"], raw + " ");
  assert.equal(file.transition.data.text, saved.ls.raw[P.GUARD]);
  assert.equal(file.marker.data.text, saved.ls.raw[P.MARKER]);
  assert.deepEqual(file.intents.data, saved.db.intents);
  assert.equal(file.memory.status, "not-available");
  assert.deepEqual(P.writes(await P.events(page)), []);
  assert.deepEqual(await snapshot(page), late);
  t.diagnostic(
    JSON.stringify({
      recovery: hash(text),
      rev: saved.db.head.rev,
      receipt: saved.db.head.receipt,
      memory: file.memory?.status,
    })
  );
});

async function rejectStale(page) {
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-confirm").click();
  await page.getByText(/새 버전을 확인할 수 없어/).waitFor();
  assert.deepEqual(await P.databases(page), []);
  assert.deepEqual(P.writes(await P.events(page)), []);
  assert.equal((await P.allLs(page)).raw[P.GUARD], undefined);
}

test("R3 controller replacement revokes an open confirmation, rollback keeps legacy", async t => {
  const { page, state, visit } = await fixture(t);
  const raw = P.plainGame(9, "legacy");
  await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
  await visit();
  await P.prepareSwitch(page);
  state.files = rollback;
  assert.equal(await update(page), "activated");
  await rejectStale(page);
  await visit();
  await command(page, 0);
  assert.equal((await P.allLs(page)).raw["sudoku.current"], raw);
  assert.deepEqual(await P.databases(page), []);
});

test("R3 controlled navigation rejects 200 old HTML, 500 and offline partial/empty cache", async t => {
  const { page, state, ctx, visit, url } = await fixture(t);
  await command(page, 1);
  const cache = await page.evaluate(async () => {
    const [name] = await caches.keys();
    const foreign = await caches.open("sudoku-r3:" + location.origin + "/other/:old");
    await foreign.put(
      "index.html",
      new Response("<title>foreign</title>", { headers: { "Content-Type": "text/html" } })
    );
    return name;
  });
  const check = async () => {
    const response = await page.goto(url + "index.html");
    assert.equal(hash(await response.body()), hash(on["index.html"]));
    await page.locator("#mode-list .menu-row").first().waitFor();
    await command(page, 0);
  };
  state.files = { ...on, "index.html": legacy["index.html"] };
  await check();
  state.fail = "index.html";
  await check();
  state.files = on;
  state.fail = null;
  await ctx.setOffline(true);
  await check();
  await ctx.setOffline(false);
  await visit();
  await P.prepareSwitch(page);
  await page.evaluate(async name => (await caches.open(name)).delete("manifest.webmanifest"), cache);
  await rejectStale(page);
  await ctx.setOffline(true);
  for (const empty of [false, true]) {
    if (empty)
      await page.evaluate(async name => {
        await caches.delete(name);
        await caches.open(name);
      }, cache);
    const tab = await ctx.newPage();
    await assert.rejects(tab.goto(url + "index.html"), /net::ERR_FAILED/);
    await tab.close();
  }
  assert.equal(await page.evaluate(async () => (await caches.keys()).some(k => k.includes("/other/"))), true);
});

test("R3 manifest 500 discards only this install and leaves previous complete cache", async t => {
  const { page, state, visit, ctx } = await fixture(t, off);
  const keys = () => page.evaluate(() => caches.keys());
  const before = await keys();
  state.files = on;
  state.fail = "manifest.webmanifest";
  assert.equal(await update(page), "redundant");
  assert.deepEqual(await keys(), before);
  await ctx.setOffline(true);
  await visit();
  await command(page, 0);
  assert.deepEqual(await P.databases(page), []);
});

for (const phase of ["activate", "claim"]) {
  test("R3 failed " + phase + " never grants a switch", async t => {
    const { page, state, visit } = await fixture(t, off);
    const sw = on["sw.js"]
      .toString()
      .replace(
        phase === "activate" ? "async function activate() {" : "await self.clients.claim();",
        phase === "activate" ? 'async function activate() { throw Error("activate");' : 'throw Error("claim");'
      );
    assert.notEqual(sw, on["sw.js"].toString());
    state.files = { ...on, "sw.js": Buffer.from(sw) };
    const result = await update(page);
    assert.ok(["activated", "redundant"].includes(result));
    await visit();
    await command(page, 0);
    assert.deepEqual(await P.databases(page), []);
    const sealed = await page.evaluate(async () =>
      Promise.all(
        (await caches.keys()).map(
          async key => !!(await caches.match(new URL(".activated", location.href), { cacheName: key }))
        )
      )
    );
    assert.deepEqual(sealed.sort(), [false, true]);
    t.diagnostic(JSON.stringify({ phase, result }));
  });
}

test("R3 actual public controller cannot authorize a new online D4 document", async t => {
  const { page, state, visit } = await fixture(t, legacy);
  state.files = on;
  state.fail = "manifest.webmanifest";
  await visit();
  await command(page, 0);
  assert.deepEqual(await P.databases(page), []);
  assert.ok((await page.evaluate(() => caches.keys())).some(key => /^sudoku-[0-9a-f]+$/.test(key)));
});

test("R3 installing and waiting deny permission even when the server returns the active HTML", async t => {
  const { page, state, visit } = await fixture(t);
  await P.prepareSwitch(page);
  let resume;
  state.pause = new Promise(resolve => {
    resume = resolve;
  });
  t.after(() => resume());
  state.files = {
    ...rollback,
    "sw.js": Buffer.from(rollback["sw.js"].toString().replace("await self.skipWaiting();", "")),
  };
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration()).update();
  });
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).installing);
  try {
    await rejectStale(page);
  } finally {
    resume();
  }
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);
  state.files = { ...state.files, "index.html": on["index.html"] };
  await visit();
  await command(page, 0);
  assert.deepEqual(await P.databases(page), []);
});

test("R3 failed install cleanup leaves an untrusted orphan and blocks even the previous ON build", async t => {
  const { page, state, visit } = await fixture(t);
  state.files = {
    ...rollback,
    "sw.js": Buffer.from(
      rollback["sw.js"].toString().replace("await caches.delete(cacheName);", 'throw Error("cleanup");')
    ),
  };
  state.fail = "manifest.webmanifest";
  assert.equal(await update(page), "redundant");
  state.files = on;
  state.fail = null;
  await visit();
  await command(page, 0);
  assert.equal((await page.evaluate(() => caches.keys())).length, 2);
  assert.deepEqual(await P.databases(page), []);
});
