/* global window, document, Storage, IDBObjectStore, LockManager, MutationObserver */
// SAVE-01D4 D4-1 시작 계측: 새 프로필(격리 localhost origin)에서 비공개 D4 build를 N번 열어
// legacy lease 대기, "starting" → "menu" 판정 시간, 판정 전 저장 쓰기 수를 잰다.
// 사용: npm run build:d4 && node tools/save-d4-measure.mjs [deploy-d4/index.html] [표본 수]
import { readFile } from "node:fs/promises";
import http from "node:http";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";

const [file = "deploy-d4/index.html", count = "20"] = process.argv.slice(2);
const html = await readFile(file, "utf8");
const samples = Number(count);

const server = http.createServer((req, res) => {
  if (new URL(req.url ?? "/", "http://x").pathname !== "/index.html") return void res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(undefined)));
const address = server.address();
const origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

const probe = () => {
  const t0 = performance.now();
  /** @type {{ k: string, d: unknown, at: number }[]} */
  const events = [];
  Object.assign(window, { __d4: events });
  const note = (/** @type {string} */ k, /** @type {unknown} */ d) => events.push({ k, d, at: performance.now() - t0 });
  for (const name of /** @type {const} */ (["setItem", "removeItem", "clear"])) {
    const original = Storage.prototype[name];
    Storage.prototype[name] = /** @type {any} */ (
      function (/** @type {any[]} */ ...args) {
        note("w:ls:" + name, args[0]);
        return /** @type {Function} */ (original).apply(this, args);
      }
    );
  }
  for (const name of /** @type {const} */ (["put", "add", "delete"])) {
    const original = IDBObjectStore.prototype[name];
    IDBObjectStore.prototype[name] = /** @type {any} */ (
      function (/** @type {any[]} */ ...args) {
        note("w:idb:" + name, args[1]);
        return /** @type {Function} */ (original).apply(this, args);
      }
    );
  }
  const request = LockManager.prototype.request;
  LockManager.prototype.request = /** @type {any} */ (
    function (/** @type {string} */ name, /** @type {any} */ a, /** @type {any} */ b) {
      const callback = typeof a === "function" ? a : b;
      note("lock:req", name);
      const wrapped = (/** @type {unknown} */ lock) => (note("lock:grant", name), callback(lock));
      return typeof a === "function" ? request.call(this, name, wrapped) : request.call(this, name, a, wrapped);
    }
  );
  new MutationObserver(records => {
    for (const r of records) note("screen", /** @type {HTMLElement} */ (r.target).dataset.screen);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-screen"] });
};

const browser = await chromium.launch(launchOptions(chromium));
const rows = [];
for (let i = 0; i < samples; i++) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(probe);
  await page.goto(origin + "/index.html");
  await page.locator("#mode-list .menu-row").first().waitFor();
  /** @type {{ k: string, d: unknown, at: number }[]} */
  const events = await page.evaluate(() => /** @type {any} */ (window).__d4);
  const at = (/** @type {string} */ k, /** @type {unknown} */ d) => {
    const found = events.find(e => e.k === k && e.d === d);
    if (!found) throw new Error(`no ${k} ${String(d)} event`);
    return found.at;
  };
  const menu = at("screen", "menu");
  rows.push({
    leaseWaitMs: +(at("lock:grant", "sudoku.saveAuthority") - at("lock:req", "sudoku.saveAuthority")).toFixed(1),
    decideMs: +(menu - at("screen", "starting")).toFixed(1),
    writesBeforeMenu: events.filter(e => e.k.startsWith("w:") && e.at <= menu).length,
  });
  await context.close();
}

// 최근접 순위 백분위수(소표본의 p95는 관측치).
const stat = (/** @type {"leaseWaitMs" | "decideMs"} */ key) => {
  const v = rows.map(r => r[key]).sort((a, b) => a - b);
  const rank = (/** @type {number} */ p) => v[Math.min(v.length - 1, Math.ceil(v.length * p) - 1)];
  return { min: v[0], median: rank(0.5), p95: rank(0.95), max: v[v.length - 1] };
};
const summary = {
  samples,
  chromium: browser.version(),
  leaseWaitMs: stat("leaseWaitMs"),
  decideMs: stat("decideMs"),
  writesBeforeMenu: rows.reduce((sum, r) => sum + r.writesBeforeMenu, 0),
  rows,
};
process.stdout.write(JSON.stringify(summary, null, 1) + "\n");
await browser.close();
server.close();
