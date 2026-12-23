// SAVE-01C1. Native Chromium history traversal, with only the first IDB completion callback delayed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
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
const startup = (await productStartupSource()).replaceAll('from "./', 'from "/js/');
const game = serializeGame(Object.assign(createGame(42, "easy"), { attemptId: "native-restore-race" }));
const executable = chromiumPath(chromium);
assert.ok(executable, "Chromium executable required");
const source = await startSourceServer(root);

const reportCode = `
  const report = result => fetch("/report", { method: "POST", body: JSON.stringify(result) });
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
`;
const boot = `
  import { migrateSave, exportMigrationSource } from "/js/app/save-migration.js";
  ${reportCode}
  try {
    const area = localStorage;
    area.setItem("sudoku.current", ${JSON.stringify(JSON.stringify(game))});
    const setup = await migrateSave({
      area, locks: navigator.locks, tab: "migration", confirmed: true, backup: exportMigrationSource(area),
    });
    if (setup.kind !== "migrated") throw new Error(JSON.stringify(setup));
    location.replace("/app");
  } catch (error) {
    await report({ error: error.message });
  }
`;
const observe = `
  ${reportCode}
  const trace = () => JSON.parse(sessionStorage.trace ?? "[]");
  const record = event => {
    const events = [...trace(), { type: event.type, persisted: event.persisted, trusted: event.isTrusted }];
    sessionStorage.trace = JSON.stringify(events);
  };
  let pending;
  addEventListener("pagehide", record);
  addEventListener("pageshow", async event => {
    record(event);
    try {
      if (sessionStorage.departed) {
        if (!pending || !event.persisted) {
          await report({ error: "Document did not return from BFCache", trace: trace() });
          return;
        }
        // Let the product pageshow handler register the authority check on this native event.
        await delay(0);
        const { store } = window.testStartup;
        let newPlans = 0;
        const later = store.transaction(() => {
          newPlans++;
          return { writes: { "sudoku.course": "after return" } };
        });
        pending.deliver();
        const results = (await Promise.all([pending.first, pending.queued, later])).map(result => result.result);
        const { SAVE_DB, openAuthority } = await import("/js/app/save-authority.js");
        const db = await openAuthority({ name: SAVE_DB, epoch: store.display.epoch, tab: "independent-observer" });
        const disk = await db.inspectIntents();
        db.close();
        await report({ trace: trace(), results, plans: [pending.oldPlans(), newPlans], recovery: store.recovery, disk });
        return;
      }

      for (let n = 0; !window.testSaveSession && n < 150; n++) await delay(20);
      if (window.testStartup?.kind !== "idb") throw new Error("IDB product startup unavailable");
      const { delayNextComplete } = await import("/tests/browser/helpers/save-session.mjs");
      const { store } = window.testStartup;
      const complete = delayNextComplete();
      const first = store.transaction(() => ({ writes: { "sudoku.settings": { scheme: "dark" } } }));
      const deliver = await complete;
      let oldPlans = 0;
      const queued = store.transaction(() => {
        oldPlans++;
        return { writes: { "sudoku.records": { queuedBeforeRestore: true } } };
      });
      pending = { first, queued, deliver, oldPlans: () => oldPlans };
      sessionStorage.departed = "1";
      location.assign("/away");
    } catch (error) {
      await report({ error: error.message, trace: trace() });
    }
  });
`;
const away = `
  ${reportCode}
  window.open("/peer", "_blank", "noopener");
  (async () => {
    for (let n = 0; n < 120; n++) {
      if ((await (await fetch("/peer-state")).json()) !== null) {
        history.back();
        return;
      }
      await delay(100);
    }
    await report({ error: "The separate tab did not report its commit" });
  })();
`;
const peer = `
  import { SAVE_DB, openAuthority } from "/js/app/save-authority.js";
  import { SAVE_MARKER, readSaveMarker } from "/js/app/save-startup.js";
  ${reportCode}
  try {
    const { epoch } = readSaveMarker(localStorage);
    const db = await openAuthority({ name: SAVE_DB, epoch, tab: "separate-tab" });
    const before = await db.inspectIntents();
    const after = await db.operation(() => ({ writes: {
      "sudoku.current": ${JSON.stringify({ ...game, elapsed: 3600 })},
      "sudoku.records": { separateTab: true },
    } })).run();
    db.close();
    const marker = JSON.stringify({ format: 1, epoch: "invalid-after-peer-commit" });
    localStorage.setItem(SAVE_MARKER, marker);
    await fetch("/peer-state", { method: "POST", body: JSON.stringify({ before, head: after.head, marker }) });
    window.close();
  } catch (error) {
    await report({ error: error.message });
  }
`;

const outcome = Promise.withResolvers();
let peerState = null;
const server = createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://fixture");
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (pathname === "/report") outcome.resolve(JSON.parse(body));
      else if (pathname === "/peer-state") peerState = JSON.parse(body);
      res.end("ok");
      return;
    }
    if (pathname === "/peer-state") {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(peerState));
    } else if (pathname === "/app") {
      const html = app.replace('src="./js/bundle.js"', 'src="/test-main.js"');
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html.replace("</head>", `<script>${observe}</script></head>`));
    } else if (pathname === "/test-main.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(startup);
    } else if (pathname === "/boot" || pathname === "/away" || pathname === "/peer") {
      const script = { "/boot": boot, "/away": away, "/peer": peer }[pathname];
      res.writeHead(200, { "Content-Type": "text/html" }).end(`<script type="module">${script}</script>`);
    } else {
      const upstream = await fetch(source.origin + req.url);
      res.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      res.end(Buffer.from(await upstream.arrayBuffer()));
    }
  } catch (error) {
    res.writeHead(500).end(String(error));
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));

const profile = await mkdtemp(join(tmpdir(), "sudoku-native-restore-"));
const process = spawn(
  executable,
  [
    "--headless",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-popup-blocking",
    "--user-data-dir=" + profile,
    "http://127.0.0.1:" + server.address().port + "/boot",
  ],
  { stdio: "ignore" }
);
const exited = once(process, "exit");
const timeout = setTimeout(() => outcome.resolve({ error: "Timed out waiting for native navigation" }), 30000);
try {
  const result = await Promise.race([outcome.promise, exited.then(([code]) => ({ error: "Chromium exit " + code }))]);
  console.log(JSON.stringify({ ...result, peer: peerState, completionDelayInjected: true }, null, 2));
  assert.ifError(result.error);
  assert.ok(result.trace.some(event => event.type === "pagehide" && event.persisted && event.trusted));
  assert.ok(result.trace.some(event => event.type === "pageshow" && event.persisted && event.trusted));
  assert.deepEqual(
    peerState.before.intents.map(record => [record.state, record.rev?.n]),
    [["committed", 1]]
  );
  assert.equal(peerState.head.rev.n, 2);
  assert.deepEqual(result.results, ["ok", "failed", "failed"]);
  assert.deepEqual(result.plans, [0, 0]);
  assert.equal(result.recovery, "reload-required");
  assert.deepEqual(result.disk.head, peerState.head);
} finally {
  clearTimeout(timeout);
  process.kill();
  await exited;
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await source.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
