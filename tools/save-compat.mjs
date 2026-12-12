/* global addEventListener, caches, document, indexedDB, isSecureContext, localStorage, matchMedia, self, sessionStorage, window */
// SAVE-01B2B3. Run with pinned Playwright: node tools/save-compat.mjs > compat.json
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { createServer as createHttpServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { build as esbuild } from "esbuild";
import { build, buildPages, shortHash } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";
import { productStartupSource, useProductStartup } from "../tests/browser/helpers/save-product.mjs";
import { createGame, serializeGame } from "../js/core/game.js";

const root = join(import.meta.dirname, "..");
const source = await startSourceServer(root);
const dir = await mkdtemp(join(tmpdir(), "sudoku-save-compat-"));
const built = await buildPages({ outDir: join(dir, "pages") });
const single = await build({ outFile: join(dir, "single.html") });
const patched = await productStartupSource();
const importsEnd = patched.indexOf("/** @typedef");
assert.ok(importsEnd > 0);
const saveImports = patched.match(/import \{ [^\n]+ \} from "\.\/app\/save-(?:entry|migration)\.js";/g);
assert.equal(saveImports.length, 2);
const startup = patched.slice(importsEnd).replace(saveImports[0], "").replace(saveImports[1], "");
const testBundle = await esbuild({
  entryPoints: [join(root, "js/bundle.js")],
  bundle: true,
  format: "iife",
  define: { "globalThis.__SUDOKU_BUNDLED__": "true" },
  write: false,
  plugins: [
    {
      name: "test-save-startup",
      setup(plugin) {
        plugin.onLoad({ filter: /\/js\/main\.js$/ }, () => ({
          contents:
            patched.slice(0, importsEnd) + saveImports.join("\n") + "\nvoid (async () => {\n" + startup + "\n})();",
          resolveDir: join(root, "js"),
          loader: "js",
        }));
      },
    },
  ],
});
const bundledPage = await readFile(built.outFile, "utf8");
assert.equal((bundledPage.match(/<script>/g) ?? []).length, 1);
const idbHtml = bundledPage.replace(
  /<script>[\s\S]*?<\/script>/,
  () => "<script>" + testBundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script") + "</script>"
);
const idbVersion = shortHash(idbHtml);
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-keyout",
    join(dir, "key"),
    "-out",
    join(dir, "cert"),
  ],
  { stdio: "ignore" }
);

let release = 1;
const serve = async (req, res) => {
  try {
    const url = new URL(req.url, "https://localhost");
    if (url.pathname === "/outside.html") {
      res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Outside</title>");
      return;
    }
    if (url.pathname === "/bf/js/main.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(patched);
      return;
    }
    const prefix = ["/pages/", "/idb-pages/"].find(prefix => url.pathname.startsWith(prefix));
    if (!prefix) {
      const response = await fetch(source.origin + url.pathname.replace(/^\/bf\//, "/") + url.search);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const idb = prefix === "/idb-pages/";
    const version = idb ? idbVersion : built.version;
    const name = url.pathname.slice(prefix.length) || "index.html";
    assert.ok(built.files.includes(name));
    const types = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".webmanifest": "application/manifest+json",
      ".svg": "image/svg+xml",
      ".png": "image/png",
    };
    let data = await readFile(join(built.outDir, name));
    if (name === "index.html")
      data = Buffer.from(
        (idb ? idbHtml : data.toString()).replace(
          "</head>",
          `<meta name="save-probe-release" content="${release}"></head>`
        )
      );
    if (name === "sw.js")
      data = Buffer.from(data.toString().replace(built.version, release === 2 ? version + "-2" : version));
    res.writeHead(200, { "Content-Type": types[name.slice(name.lastIndexOf("."))], "Cache-Control": "no-cache" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
};
const https = createServer({ key: await readFile(join(dir, "key")), cert: await readFile(join(dir, "cert")) }, serve);
const http = createHttpServer(serve);
await Promise.all([https, http].map(server => new Promise(resolve => server.listen(0, "127.0.0.1", resolve))));
const pagesOrigin = "http://127.0.0.1:" + http.address().port;
const tls = "https://localhost:" + https.address().port;
const game = Object.assign(createGame(42, "easy"), { attemptId: "compat" });
const raw = JSON.stringify(serializeGame(game));
const index = game.puzzle.indexOf(0);
const digit = String(game.solution[index]);
const nextIndex = game.puzzle.indexOf(0, index + 1);
const nextDigit = String(game.solution[nextIndex]);

async function capabilities(page) {
  return page.evaluate(async () => {
    const run = async fn => {
      try {
        return await fn();
      } catch (error) {
        return error.name;
      }
    };
    const ls = await run(() => {
      localStorage.setItem("compat", "ok");
      return localStorage.getItem("compat");
    });
    const locks = await run(async () => {
      if (!navigator.locks) return { exposed: false };
      const request = lock => navigator.locks.request("save-compat-lock", { ifAvailable: true }, lock);
      return { exposed: true, exclusion: await request(async lock => Boolean(lock) && !(await request(Boolean))) };
    });
    const idb = await run(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("save-compat-capability");
        request.onupgradeneeded = () => request.result.createObjectStore("x");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const durability = {};
      for (const mode of ["default", "strict", "relaxed"]) {
        durability[mode] = await run(
          () =>
            new Promise((resolve, reject) => {
              const tx = db.transaction("x", "readwrite", { durability: mode });
              tx.objectStore("x").put(mode, mode);
              tx.onabort = () => reject(tx.error);
              tx.oncomplete = () => resolve({ observed: tx.durability ?? null, completed: true });
            })
        );
      }
      db.close();
      const reopened = await new Promise((resolve, reject) => {
        const request = indexedDB.open("save-compat-capability");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const value = await new Promise((resolve, reject) => {
        const tx = reopened.transaction("x");
        const keys = ["default", "strict", "relaxed"];
        const reads = keys.map(key => tx.objectStore("x").get(key));
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve(Object.fromEntries(keys.map((key, i) => [key, reads[i].result ?? null])));
      });
      reopened.close();
      return { durability, value };
    });
    return {
      secure: isSecureContext,
      exposed: { idb: "indexedDB" in self, locks: "locks" in navigator, serviceWorker: "serviceWorker" in navigator },
      ls,
      locks,
      idb,
    };
  });
}

async function move(page, waitForSave) {
  await page.locator("#continue-game").click();
  await page.locator(`.cell[data-index="${index}"]`).click();
  await page.keyboard.press(digit);
  await page.waitForFunction(waitForSave, { index, digit });
}

const out = {
  playwright: "1.63.0",
  fixture: { bytes: Buffer.byteLength(raw), index, digit },
  node: process.version,
  rows: {},
};
try {
  for (const engine of [chromium, firefox, webkit]) {
    const results = (out.rows[engine.name()] = {});
    let browser;
    try {
      browser = await engine.launch(
        engine === chromium
          ? {
              ...launchOptions(chromium),
              ignoreDefaultArgs: ["--disable-back-forward-cache"],
              args: [
                ...launchOptions(chromium).args,
                "--no-proxy-server",
                "--host-resolver-rules=MAP sudoku-save.test 127.0.0.1",
              ],
            }
          : { headless: true }
      );
      results.version = browser.version();
    } catch (error) {
      results.launchError = error.message;
      continue;
    }
    const row = async (name, run) => {
      const context = await browser.newContext({ ignoreHTTPSErrors: true });
      context.setDefaultTimeout(8000);
      try {
        results[name] = await run(context);
      } catch (error) {
        results[name] = { error: error.message };
      } finally {
        await context.close();
      }
    };

    for (const [name, origin] of [
      ["http-loopback", source.origin],
      ...(engine === chromium ? [["http-insecure", source.origin.replace("127.0.0.1", "sudoku-save.test")]] : []),
      ["https-local", tls],
    ]) {
      await row(name, async context => {
        const seed = await context.newPage();
        await seed.goto(origin + "/index.html");
        const apis = await capabilities(seed);
        await seed.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
        await seed.reload();
        await move(
          seed,
          ({ index, digit }) => JSON.parse(localStorage.getItem("sudoku.current")).board[index] === digit
        );
        await seed.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await useProductStartup(page);
        await page.goto(origin);
        await page.waitForFunction(() => window.testStartup);
        const initial = await page.evaluate(() => ({
          kind: window.testStartup.kind,
          reason: window.testStartup.reason ?? null,
        }));
        if (initial.kind !== "legacy") return { apis, lsUiSaved: true, initial, errors };
        const migrated = await page.evaluate(async () => {
          const { exportMigrationSource } = await import("/js/app/save-migration.js");
          return (await window.testMigrateSave(exportMigrationSource(localStorage))).kind;
        });
        assert.equal(migrated, "migrated");
        await page.reload();
        await page.waitForFunction(() => window.testStartup);
        assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
        await move(
          page,
          ({ index, digit }) => window.testStartup.store.read("sudoku.current").value?.board?.[index] === digit
        );
        await page.reload();
        await page.locator("#continue-game").click();
        await page.locator(`.cell[data-index="${index}"]`).filter({ hasText: digit }).waitFor();
        const sourceUntouched = await page.evaluate(raw => localStorage.getItem("sudoku.current") === raw, raw);
        assert.equal(sourceUntouched, true);
        return { apis, lsUiSaved: true, initial, migrated, idbUiReopened: true, sourceUntouched, errors };
      });
    }
    await row("file", async context => {
      const page = await context.newPage();
      await page.goto(pathToFileURL(single.outFile).href);
      await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
      await page.reload();
      await move(page, ({ index, digit }) => JSON.parse(localStorage.getItem("sudoku.current")).board[index] === digit);
      await page.reload();
      await page.locator("#continue-game").click();
      await page.locator(`.cell[data-index="${index}"]`).filter({ hasText: digit }).waitFor();
      return { apis: await capabilities(page), lsUiReopened: true };
    });
    for (const mode of ["ls", "idb"]) {
      await row("pwa-update-" + mode, async context => {
        release = 1;
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const prefix = mode === "idb" ? "/idb-pages/" : "/pages/";
        const oldCache = "sudoku-" + (mode === "idb" ? idbVersion : built.version);
        await page.goto(pagesOrigin + prefix);
        await page.waitForFunction(() => navigator.serviceWorker.controller);
        await page.waitForFunction(key => caches.keys().then(keys => keys.includes(key)), oldCache);
        await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
        await page.reload();
        if (mode === "idb") {
          await page.waitForFunction(() => typeof window.testMigrateSave === "function");
          assert.equal(
            await page.evaluate(async () => (await window.testMigrateSave(window.testMigrationSource())).kind),
            "migrated"
          );
          await page.reload();
          await move(
            page,
            ({ index, digit }) => window.testStartup.store.read("sudoku.current").value?.board?.[index] === digit
          );
        } else {
          await move(
            page,
            ({ index, digit }) => JSON.parse(localStorage.getItem("sudoku.current")).board[index] === digit
          );
        }
        release = 2;
        await page.evaluate(async () => {
          const sw = navigator.serviceWorker;
          const previous = sw.controller;
          window.saveUpdated = new Promise(resolve =>
            sw.addEventListener(
              "controllerchange",
              () => {
                if (sw.controller !== previous) resolve();
              },
              { once: true }
            )
          );
          await (await sw.getRegistration()).update();
        });
        const cache = oldCache + "-2";
        await page.waitForFunction(cache => caches.keys().then(keys => keys.length === 1 && keys[0] === cache), cache);
        await page.waitForFunction(() => window.saveUpdated.then(() => true));
        const cachedRelease = await page.evaluate(async cache => {
          const match = await (await caches.open(cache)).match("./index.html");
          return (await match.text()).match(/name="save-probe-release" content="(\d+)"/)[1];
        }, cache);
        assert.equal(cachedRelease, "2");
        await context.setOffline(true);
        const offline = await context.newPage();
        await offline.goto(pagesOrigin + prefix);
        await offline.locator("#continue-game").click();
        await offline.locator(`.cell[data-index="${index}"]`).filter({ hasText: digit }).waitFor();
        assert.equal(await offline.getAttribute("meta[name=save-probe-release]", "content"), "2");
        await offline.locator(`.cell[data-index="${nextIndex}"]`).click();
        await offline.keyboard.press(nextDigit);
        await offline.waitForFunction(
          ({ mode, nextIndex, nextDigit }) => {
            const saved =
              mode === "idb"
                ? window.testStartup.store.read("sudoku.current").value
                : JSON.parse(localStorage.getItem("sudoku.current"));
            return saved?.board?.[nextIndex] === nextDigit;
          },
          { mode, nextIndex, nextDigit }
        );
        await offline.reload();
        await offline.locator("#continue-game").click();
        await offline.locator(`.cell[data-index="${nextIndex}"]`).filter({ hasText: nextDigit }).waitFor();
        const sourceUntouched =
          mode === "idb" ? await page.evaluate(raw => localStorage.getItem("sudoku.current") === raw, raw) : null;
        if (mode === "idb") assert.equal(sourceUntouched, true);
        return {
          from: oldCache,
          to: cache,
          offlineRelease: 2,
          uiReopened: true,
          offlineSaveReopened: true,
          sourceUntouched,
          errors,
          standalone: await offline.evaluate(() => matchMedia("(display-mode: standalone)").matches),
        };
      });
    }
    for (const mode of ["ordinary-ls", "ls", "idb"]) {
      await row("bfcache-" + mode, async context => {
        const seed = await context.newPage();
        await seed.goto(pagesOrigin + "/outside.html");
        await seed.evaluate(raw => localStorage.setItem("sudoku.current", raw), raw);
        const page = await context.newPage();
        await page.addInitScript(() => {
          for (const type of ["pagehide", "pageshow"]) {
            addEventListener(type, event => {
              const previous = JSON.parse(sessionStorage.getItem("save-events") ?? "[]");
              const path = window.location.pathname;
              sessionStorage.setItem("save-events", JSON.stringify([...previous, [type, event.persisted, path]]));
            });
          }
        });
        const cdpReasons = [];
        let cdp;
        if (engine === chromium) {
          cdp = await context.newCDPSession(page);
          await cdp.send("Page.enable");
          cdp.on("Page.backForwardCacheNotUsed", details => cdpReasons.push(...details.notRestoredExplanations));
        }
        const app = pagesOrigin + (mode === "ordinary-ls" ? "/index.html" : "/bf/");
        await page.goto(app);
        if (mode === "idb") {
          await page.waitForFunction(() => typeof window.testMigrateSave === "function");
          assert.equal(
            await page.evaluate(async () => (await window.testMigrateSave(window.testMigrationSource())).kind),
            "migrated"
          );
          await page.reload();
        }
        await page.locator("#continue-game").click();
        await page.locator(`.cell[data-index="${index}"]`).waitFor();
        await page.goto(pagesOrigin + "/outside.html");
        const peerRaw = JSON.stringify({ ...JSON.parse(raw), elapsed: 3600 });
        const peer = async read =>
          seed.evaluate(
            async ({ mode, peerRaw, read }) => {
              if (mode !== "idb") {
                if (!read) localStorage.setItem("sudoku.current", peerRaw);
                return localStorage.getItem("sudoku.current");
              }
              const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
              const { readSaveMarker } = await import("/js/app/save-startup.js");
              const db = await openAuthority({ name: SAVE_DB, tab: "peer", epoch: readSaveMarker(localStorage).epoch });
              try {
                if (!read) await db.operation(() => ({ writes: { "sudoku.current": JSON.parse(peerRaw) } })).run();
                return (await db.refresh()).raw["sudoku.current"];
              } finally {
                db.close();
              }
            },
            { mode, peerRaw, read }
          );
        const latest = await peer(mode === "ordinary-ls");
        if (cdp) {
          const history = await cdp.send("Page.getNavigationHistory");
          const target = history.entries[history.currentIndex - 1];
          assert.equal(target.url, app);
          await Promise.all([page.waitForURL(app), cdp.send("Page.navigateToHistoryEntry", { entryId: target.id })]);
        } else {
          await page.goBack({ waitUntil: "commit" });
        }
        await page.waitForFunction(
          () =>
            performance.getEntriesByType("navigation").length > 0 &&
            JSON.parse(sessionStorage.getItem("save-events")).at(-1)?.[0] === "pageshow"
        );
        if (mode !== "ordinary-ls") await page.waitForFunction(() => window.testStartup);
        const resumed = await page.evaluate(() => ({
          events: JSON.parse(sessionStorage.getItem("save-events")),
          status: window.testStartup?.store.status ?? null,
          screen: document.body.dataset.screen,
          notRestoredReasons: performance.getEntriesByType("navigation")[0]?.notRestoredReasons?.toJSON() ?? null,
        }));
        resumed.cdpReasons = cdpReasons;
        if (mode === "ls" && resumed.events.at(-1)?.[1]) {
          resumed.write = await page.evaluate(() => window.testStartup.store.commit({ "sudoku.current": "stale" }));
          resumed.latestUnchanged = (await peer(true)) === latest;
          assert.equal(resumed.status, "failed");
          assert.equal(resumed.write, "failed");
          assert.equal(resumed.latestUnchanged, true);
        }
        if (mode === "idb" && resumed.events.at(-1)?.[1]) {
          const cell = page.locator(`.cell[data-index="${index}"]`);
          await cell.click();
          await page.keyboard.press(digit);
          await page.waitForFunction(() => ["failed", "conflict"].includes(window.testStartup.store.status));
          resumed.afterInput = await page.evaluate(() => window.testStartup.store.status);
          resumed.latestUnchanged = (await peer(true)) === latest;
          assert.equal(resumed.latestUnchanged, true);
        }
        return resumed;
      });
    }
    await row("opaque-denial", async context => {
      const page = await context.newPage();
      await page.goto(source.origin);
      await page.locator("body").evaluate(body => {
        const frame = document.createElement("iframe");
        frame.sandbox = "allow-scripts";
        frame.srcdoc = "<title>opaque</title>";
        body.append(frame);
      });
      await page.waitForFunction(() => document.querySelector("iframe"));
      return capabilities(page.frames().at(-1));
    });
    await browser.close();
  }
} finally {
  await Promise.all(
    [https, http].map(server => {
      server.closeAllConnections();
      return new Promise(resolve => server.close(resolve));
    })
  );
  await source.close();
  await rm(dir, { recursive: true, force: true });
}
console.log(JSON.stringify(out, null, 2));
