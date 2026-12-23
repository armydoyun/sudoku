// SAVE-01B2B3. Real history traversal in Chromium without Playwright page automation or a DevTools session.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { createGame, serializeGame } from "../js/core/game.js";
import { productStartupSource } from "../tests/browser/helpers/save-product.mjs";
import { chromiumPath } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";

const root = join(import.meta.dirname, "..");
const app = await readFile(join(root, "index.html"), "utf8");
const patched = (await productStartupSource()).replaceAll('from "./', 'from "/js/');
const first = serializeGame(Object.assign(createGame(42, "easy"), { attemptId: "native-bfcache" }));
const later = { ...first, elapsed: 3600 };
const source = await startSourceServer(root);

const observer = `
const query = new URLSearchParams(location.search);
const mode = query.get("mode");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(condition) {
  for (let n = 0; n < 150; n++) {
    if (condition()) return;
    await delay(20);
  }
  throw new Error("Readiness timeout");
}
function add(type, persisted) {
  const events = JSON.parse(sessionStorage.trace ?? "[]");
  sessionStorage.trace = JSON.stringify([...events, [type, persisted]]);
}
function report(value) {
  return fetch("/report", {
    method: "POST",
    body: JSON.stringify({ mode, changedWhileAway: query.has("change"), ...value, trace: JSON.parse(sessionStorage.trace) }),
  });
}
addEventListener("pagehide", event => add("pagehide", event.persisted));
addEventListener("pageshow", async event => {
  add("pageshow", event.persisted);
  try {
    if (mode !== "ordinary-ls") await waitFor(() => window.testStartup?.store);
    if (sessionStorage.went) {
      const store = window.testStartup?.store;
      const status = store?.status ?? null;
      let write = null;
      if (event.persisted && mode === "cooperative-ls") {
        write = store.commit({ "sudoku.current": "stale" });
      }
      if (mode === "idb") {
        if (event.persisted) {
          const beforeRefresh = store.read("sudoku.current").value;
          const result = await store.transaction(() => ({
            guard: ["sudoku.current"],
            writes: { "sudoku.current": beforeRefresh },
          }));
          write = result.result;
        }
        await store.refresh();
      }
      const latest = mode === "idb" ? store.read("sudoku.current").value : JSON.parse(localStorage.getItem("sudoku.current"));
      await report({
        persisted: event.persisted, status, write, latestElapsed: latest.elapsed,
        notRestoredReasons: performance.getEntriesByType("navigation")[0]?.notRestoredReasons?.toJSON() ?? null,
      });
      return;
    }
    if (mode === "idb" && !sessionStorage.migrated) {
      const migration = await window.testMigrateSave(window.testMigrationSource());
      if (migration.kind !== "migrated") throw new Error("Migration: " + migration.kind);
      sessionStorage.migrated = "1";
      location.reload();
      return;
    }
    await waitFor(() => !document.querySelector("#continue-game").hidden);
    document.querySelector("#continue-game").click();
    await waitFor(() => document.body.dataset.screen === "play" && document.querySelector(".cell.is-given"));
    await delay(250);
    sessionStorage.went = "1";
    location.assign("/away" + location.search);
  } catch (error) {
    await report({ error: error.message });
  }
});
`;

function away(mode, changed) {
  const write =
    mode === "idb"
      ? `
    const [{ SAVE_DB, openAuthority }, { readSaveMarker }] = await Promise.all([
      import("/js/app/save-authority.js"),
      import("/js/app/save-startup.js"),
    ]);
    const db = await openAuthority({ name: SAVE_DB, tab: "away", epoch: readSaveMarker(localStorage).epoch });
    await db.operation(() => ({ writes: { "sudoku.current": ${JSON.stringify(later)} } })).run();
    db.close();
  `
      : `localStorage.setItem("sudoku.current", ${JSON.stringify(JSON.stringify(later))});`;
  return `<script type="module">${changed ? write : ""}\nsetTimeout(() => history.back(), 150);</script>`;
}

let receive;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://fixture");
  const mode = url.searchParams.get("mode");
  try {
    switch (url.pathname) {
      case "/report": {
        let body = "";
        for await (const chunk of req) body += chunk;
        res.end("ok");
        receive?.(JSON.parse(body));
        return;
      }
      case "/boot":
        res.setHeader("Content-Type", "text/html");
        res.end(`<script>
          localStorage.setItem("sudoku.current", ${JSON.stringify(JSON.stringify(first))});
          location.replace("/app" + location.search);
        </script>`);
        return;
      case "/app": {
        res.setHeader("Content-Type", "text/html");
        const html = mode === "ordinary-ls" ? app : app.replace('src="./js/bundle.js"', 'src="/test-main.js"');
        res.end(html.replace("</head>", `<script>${observer}</script></head>`));
        return;
      }
      case "/test-main.js":
        res.writeHead(200, { "Content-Type": "text/javascript" }).end(patched);
        return;
      case "/away":
        res.writeHead(200, { "Content-Type": "text/html" }).end(away(mode, url.searchParams.has("change")));
        return;
    }
    const upstream = await fetch(source.origin + url.pathname + url.search);
    res.writeHead(upstream.status, Object.fromEntries(upstream.headers));
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    res.writeHead(500).end(String(error));
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const executable = chromiumPath(chromium);
const origin = "http://127.0.0.1:" + server.address().port;
const observations = [];
try {
  assert.ok(executable, "Chromium executable required");
  for (const changed of [false, true]) {
    for (const mode of ["ordinary-ls", "cooperative-ls", "idb"]) {
      const profile = await mkdtemp(join(tmpdir(), "sudoku-bfcache-"));
      const url = origin + "/boot?mode=" + mode + (changed ? "&change" : "");
      const process = spawn(
        executable,
        ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--user-data-dir=" + profile, url],
        { stdio: "ignore" }
      );
      const exited = once(process, "exit");
      let timeout;
      try {
        const report = new Promise(resolve => {
          receive = resolve;
          timeout = setTimeout(() => resolve({ mode, changedWhileAway: changed, error: "timeout" }), 15000);
        });
        observations.push(
          await Promise.race([
            report,
            exited.then(([code]) => ({ mode, changedWhileAway: changed, error: "Chromium exit " + code })),
          ])
        );
      } finally {
        clearTimeout(timeout);
        receive = undefined;
        process.kill();
        await exited;
        await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      }
    }
  }
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await source.close();
}
console.log(JSON.stringify(observations, null, 2));
