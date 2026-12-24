// SAVE-01D4 D4-4B P0(B1~B4): 실제 구버전 산출물·업데이트·롤백·서비스 워커 캐시. Playwright Chromium, 시험마다 새 브라우저 컨텍스트(임시 프로필),
// origin은 127.0.0.1의 임시 포트 하나 — 같은 주소(/index.html)에 "배포된" 산출물을 시험 중에 바꿔 끼운다(배포·롤백 흉내).
// 산출물:
//   old-public / old-pages: D4 통합 이전 실제 커밋(OLD_COMMIT, 기본 cc748223 = PR #148 병합)을 임시 git worktree에서 그 커밋의 tools/build.mjs로 만든 것
//   new-public / new-pages: 현재 소스의 npm run build / build:pages와 같은 함수
//   d4: 현재 소스의 build:d4와 같은 함수(비공개). d4-pages: 격리 시험대에서만 d4 + 현재 sw-template로 만든 서비스 워커(공식 Pages 산출물 아님)
// 구버전의 동작은 실제 구버전 번들이 한다(localStorage 직접 조작으로 대신하지 않는다). 계측은 d4-product.mjs의 probe(init script)뿐이다.
// 오프라인은 서버가 소켓을 끊는 것으로 만든다(실제 네트워크 단절 아님 — 브라우저에는 연결 실패로 보인다).
// 필수 CI(npm run test:browser)에 들어가지 않는다: git 기록(구 커밋)이 필요하다. 원자료: D4-VERSION 진단 줄.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { SAVE_DB } from "../../js/app/save-authority.js";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
import { build, buildPages, ENTRIES } from "../../tools/build.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { candidate } from "../browser/helpers/r3-pages.mjs";
import * as P from "../browser/helpers/d4-product.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OLD = process.env.OLD_COMMIT ?? "cc748223f25180968df6af84e6aa7f3db5c45b81";
const sha256 = (/** @type {string | Buffer} */ b) => crypto.createHash("sha256").update(b).digest("hex");
const haveOld = (() => {
  try {
    execFileSync("git", ["cat-file", "-e", `${OLD}^{commit}`], { cwd: ROOT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const skip = haveOld ? false : `구 커밋 ${OLD} 없음(얕은 clone) — NOT TESTED`;

/** @type {{ dir: string, origin: string, server: http.Server, browser: import("playwright").Browser, deploys: Record<string, Record<string, Buffer>>, scripts: Record<string, number>, state: { deploy: string, offline: boolean, fail: Set<string> }, log: string[] }} */
const env = /** @type {never} */ ({ state: { deploy: "old-public", offline: false, fail: new Set() }, log: [] });

/** 한 파일 산출물에서 본문 스크립트(마지막 <script>)의 길이 — 문서가 어느 산출물을 실행 중인지 가리는 표식 */
const scriptLength = (/** @type {string} */ html) => {
  const at = html.lastIndexOf("<script>");
  return html.slice(at + 8, html.indexOf("</script>", at)).length;
};
const readDir = (/** @type {string} */ dir) =>
  Object.fromEntries(
    fs
      .readdirSync(dir)
      .filter(f => !f.startsWith("."))
      .map(f => [f, fs.readFileSync(path.join(dir, f))])
  );

before(async () => {
  if (!haveOld) return;
  env.dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-d4-versions-"));
  const tree = path.join(env.dir, "old-tree");
  execFileSync("git", ["worktree", "add", "--detach", tree, OLD], { cwd: ROOT, stdio: "ignore" });
  try {
    // 구 커밋의 package-lock이 같으면(같은 esbuild) 현재 node_modules를 그대로 쓴다
    const lockOld = execFileSync("git", ["show", `${OLD}:package-lock.json`], { cwd: ROOT });
    assert.equal(
      sha256(lockOld),
      sha256(fs.readFileSync(path.join(ROOT, "package-lock.json"))),
      "구 커밋과 도구 버전이 같다"
    );
    fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(tree, "node_modules"));
    execFileSync("node", ["tools/build.mjs", `--out=${path.join(env.dir, "old-public", "index.html")}`], { cwd: tree });
    execFileSync("node", ["tools/build.mjs", "--pages", `--out=${path.join(env.dir, "old-pages")}`], { cwd: tree });
  } finally {
    execFileSync("git", ["worktree", "remove", "--force", tree], { cwd: ROOT, stdio: "ignore" });
  }
  await build({ outFile: path.join(env.dir, "new-public", "index.html") });
  await buildPages({ outDir: path.join(env.dir, "new-pages") });
  await build({ entry: ENTRIES.d4, outFile: path.join(env.dir, "d4", "index.html") });
  // 격리 시험대: d4 산출물 + 현재 서비스 워커 틀(버전 표식은 d4 내용으로). 공식 Pages·CI 산출물에는 없다
  const pages = path.join(env.dir, "d4-pages");
  fs.cpSync(path.join(env.dir, "new-pages"), pages, { recursive: true });
  const d4 = fs.readFileSync(path.join(env.dir, "d4", "index.html"), "utf8");
  const d4Html = d4.replace("</head>", '  <link rel="manifest" href="./manifest.webmanifest">\n  </head>');
  fs.writeFileSync(path.join(pages, "index.html"), d4Html);
  const icon = /** @type {string} */ (
    /\.\/(icon\.svg\?v=\w+)/.exec(fs.readFileSync(path.join(pages, "sw.js"), "utf8"))?.[1]
  );
  const sw = fs
    .readFileSync(path.join(ROOT, "tools", "sw-template.js"), "utf8")
    .replace("__VERSION__", `d4lab-${sha256(d4Html).slice(0, 12)}`)
    .replace("__APP_ICON__", icon);
  fs.writeFileSync(path.join(pages, "sw.js"), sw);
  env.deploys = Object.fromEntries(
    ["old-public", "old-pages", "new-public", "new-pages", "d4", "d4-pages"].map(name => [
      name,
      readDir(path.join(env.dir, name)),
    ])
  );
  // 번들 계열(본문 스크립트 길이): 공개 단일 HTML과 Pages 본문은 같은 번들, d4-pages도 d4와 같은 번들
  env.scripts = Object.fromEntries(
    [
      ["old", "old-public"],
      ["new", "new-public"],
      ["d4", "d4"],
    ].map(([family, name]) => [family, scriptLength(env.deploys[name]["index.html"].toString("utf8"))])
  );
  env.server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (env.state.offline && url.pathname !== "/lab.html") {
      env.log.push(`offline ${url.pathname}`);
      req.socket.destroy();
      return;
    }
    if (url.pathname === "/lab.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>lab</title>");
      return;
    }
    const files = env.deploys[env.state.deploy];
    const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const file = files[name];
    env.log.push(`${env.state.deploy} ${url.pathname}${file ? "" : " 404"}`);
    if (!file || (!files["sw.js"] && name !== "index.html")) return void res.writeHead(404).end();
    if (env.state.fail.has(url.pathname)) return void res.writeHead(500).end();
    const type = name.endsWith(".html")
      ? "text/html; charset=utf-8"
      : name.endsWith(".js")
        ? "text/javascript"
        : name.endsWith(".svg")
          ? "image/svg+xml"
          : name.endsWith(".png")
            ? "image/png"
            : "application/manifest+json";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }).end(file);
  });
  await new Promise(resolve => env.server.listen(0, "127.0.0.1", () => resolve(undefined)));
  env.origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (env.server.address()).port}`;
  env.browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await env.browser?.close();
  env.server?.closeAllConnections();
  await new Promise(resolve => (env.server ? env.server.close(() => resolve(undefined)) : resolve(undefined)));
  if (env.dir) fs.rmSync(env.dir, { recursive: true, force: true });
});

const evidence = (t, name, data) => t.diagnostic(`D4-VERSION ${JSON.stringify({ name, ...data })}`);
const deploy = (/** @type {string} */ name, { fail = [] } = {}) => {
  env.state.deploy = name;
  env.state.fail = new Set(fail);
};

async function profile(t, { serviceWorkers = "block" } = {}) {
  deploy("old-public");
  env.state.offline = false;
  const ctx = await env.browser.newContext({
    acceptDownloads: true,
    locale: "ko-KR",
    viewport: { width: 1280, height: 800 },
    serviceWorkers: /** @type {"allow" | "block"} */ (serviceWorkers),
  });
  t.after(() => ctx.close());
  await ctx.addInitScript(P.probe);
  const lab = await ctx.newPage();
  await lab.goto(env.origin + "/lab.html");
  return { ctx, lab };
}

/** 이 문서가 실행 중인 번들 계열: old · new · d4(본문 스크립트 길이로 가린다) */
const running = page =>
  page
    .evaluate(() => {
      const s = document.scripts[document.scripts.length - 1];
      return s ? s.text.length : -1;
    })
    .then(n => Object.entries(env.scripts).find(([, v]) => v === n)?.[0] ?? `unknown:${n}`);

/** 보류 사유(공개 산출물에는 시작 보류 판이 없다 → null) */
const holdReason = page =>
  page.evaluate(() => document.querySelector("#start-panel")?.getAttribute("data-hold-reason") ?? null);

/** 새 탭에서 /index.html을 열고 시작 판정(첫 화면 또는 보류)까지 */
async function open(ctx, url = "/index.html") {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(env.origin + url);
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, { timeout: 20_000 });
  const screen = await page.evaluate(() => document.body.dataset.screen);
  const reason = screen === "hold" ? await holdReason(page) : null;
  return { page, screen, reason, errors, version: await running(page) };
}

/** 판 화면에서 칸에 숫자를 넣고 그 저장(localStorage 또는 IDB head)이 끝날 때까지 */
async function enter(page, index, digit) {
  if (!(await page.locator('body[data-screen="play"]').count())) await P.continueGame(page);
  const from = await P.mark(page);
  await P.enterAt(page, index, digit);
  await page.waitForFunction(
    from =>
      window.__d4
        .slice(from)
        .some(
          e =>
            (e.kind === "ls:setItem" && e.detail === "sudoku.current") ||
            (e.kind === "idb:tx-complete" && e.detail.kind === "head")
        ),
    from,
    { timeout: 10_000 }
  );
  await page.waitForTimeout(300);
}

const lsGame = async lab => {
  const raw = (await P.allLs(lab)).raw["sudoku.current"];
  return raw ? JSON.parse(raw) : null;
};
const headGame = disk => (disk?.head?.raw?.["sudoku.current"] ? JSON.parse(disk.head.raw["sudoku.current"]) : null);
const cellOf = (g, i) => (g ? g.board[i] : null);
const marker = lab => lab.evaluate(() => localStorage.getItem("sudoku.saveAuthority"));

/**
 * 받은 복구 파일(readRecoveryFile로 형식·내부 관계 검증)을 디스크·localStorage와 출처별로 대조한다(포함 문자열이 아니라 값 대조).
 * cells: 칸 번호 → [observedHead 판의 값, legacy 판의 값]
 * @param {any} file @param {{ disk: any, ls: { raw: Record<string, string | null> }, markerText: string | null }} truth
 * @param {Record<number, [string, string]>} cells
 */
function assertRecovery(file, { disk, ls, markerText }, cells) {
  assert.equal(file.observedHead.status, "read", "observedHead를 읽었다");
  assert.deepEqual(file.observedHead.data, disk.head, "observedHead = 디스크 head 전체(판·rev·epoch·receipt·원문)");
  assert.equal(file.migrationSource.status, "read");
  assert.deepEqual(file.migrationSource.data, disk.source, "migrationSource = 디스크 migration-source 전체");
  assert.equal(file.legacy.data.raw["sudoku.current"], ls.raw["sudoku.current"], "legacy = 지금 localStorage 판 원문");
  for (const [key, text] of Object.entries(file.legacy.data.raw))
    assert.equal(text, ls.raw[key], `legacy ${key} = localStorage 원문`);
  assert.equal(file.transition.status, "read");
  assert.equal(file.transition.data.text, ls.raw[P.GUARD]);
  assert.equal(JSON.parse(file.transition.data.text).epoch, disk.head.epoch);
  assert.equal(file.marker.status, "read");
  assert.equal(file.marker.data.text, markerText, "marker 원문");
  assert.deepEqual(file.intents.data, disk.intents, "작업 증거 전체");
  const head = JSON.parse(file.observedHead.data.raw["sudoku.current"]);
  const legacy = JSON.parse(file.legacy.data.raw["sudoku.current"]);
  for (const [cell, [h, l]] of Object.entries(cells)) {
    assert.equal(head.board[Number(cell)], h, `복구 파일 observedHead 판 칸 ${cell}`);
    assert.equal(legacy.board[Number(cell)], l, `복구 파일 legacy 판 칸 ${cell}`);
  }
}
/** 복구 파일을 받기 전후 저장소 전체가 같다(head·source·intent·marker·localStorage 전체 원문) */
async function assertUntouched(lab, before, label) {
  const now = { db: await P.readDb(lab), ls: await P.allLs(lab), marker: await marker(lab) };
  assert.deepEqual(now.db, before.db, `${label}: IDB head·source·intent 그대로`);
  assert.deepEqual(now.ls, before.ls, `${label}: localStorage 전체 원문·키 그대로`);
  assert.equal(now.marker, before.marker, `${label}: marker 그대로`);
}

/** 실제 전환 UI(두 번 눌러 확정). 결과 글 */
async function switchUi(page) {
  const source = await P.prepareSwitch(page);
  const text = await P.confirmSwitch(page);
  return { source, text };
}

const SEED = 9;
const CELLS = P.emptyCells(SEED, 6);

test("B1 산출물: 구 커밋·현재 공개·Pages·비공개 D4의 SHA-256, 크기, IDB 문자열", { skip }, async t => {
  const rows = {};
  for (const [name, files] of Object.entries(env.deploys)) {
    const html = files["index.html"].toString("utf8");
    rows[name] = {
      files: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, { bytes: b.length, sha256: sha256(b) }])),
      indexedDB: (html.match(/indexedDB/g) ?? []).length,
      saveDb: (html.match(/sudoku\.save\b/g) ?? []).length,
      switchUi: html.includes("save-switch-confirm"),
    };
  }
  evidence(t, "artifacts", { old: OLD, rows });
  assert.equal(rows["old-public"].indexedDB, 0, "구 공개 산출물에 IDB 코드 없음");
  assert.equal(rows["new-public"].indexedDB, 0, "현재 공개 산출물에 IDB 코드 없음");
  assert.equal(rows["new-pages"].indexedDB, 0, "현재 Pages 산출물에 IDB 코드 없음");
  for (const name of ["new-pages", "new-public"])
    for (const key of [P.MARKER, P.GUARD, "migration-source", "sudoku-release", "save-switch-confirm"])
      assert.equal(env.deploys[name]["index.html"].includes(key), false, key);
  assert.ok(rows.d4.indexedDB > 0, "비공개 D4에만 IDB 코드");
  for (const age of ["old", "new"])
    assert.equal(
      env.deploys[`${age}-pages`]["index.html"].toString("utf8"),
      env.deploys[`${age}-public`]["index.html"]
        .toString("utf8")
        .replace("</head>", '  <link rel="manifest" href="./manifest.webmanifest">\n  </head>'),
      `${age}: Pages 본문 = 공개 단일 HTML + manifest 링크`
    );
  assert.equal(new Set(Object.values(env.scripts)).size, 3, "구·신·D4 번들을 서로 가릴 수 있다");
});

test("B4 공개 단일 HTML·Pages 산출물: 기존 LS 권위, IDB open 0, 전환 UI 없음(실제 탭에서)", { skip }, async t => {
  const out = {};
  for (const name of ["new-public", "new-pages", "old-public"]) {
    const { ctx, lab } = await profile(t, { serviceWorkers: name.endsWith("pages") ? "allow" : "block" });
    deploy(name);
    await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, `b4-${name}`));
    const a = await open(ctx, name.endsWith("pages") ? "/" : "/index.html");
    await enter(a.page, CELLS[0], 5);
    const list = await P.events(a.page);
    // 구버전은 기록 창 아래에, 지금은 설정의 데이터 분류에 백업이 있다
    if (name.startsWith("old")) {
      if (await a.page.locator('body[data-screen="play"]').count()) await a.page.locator("#go-home").click();
      await a.page.locator("#open-records").click();
    } else await P.openData(a.page);
    await a.page.locator("#backup-export").waitFor();
    const switchButton = await a.page.locator("#backup-switch").count();
    out[name] = {
      version: a.version,
      screen: a.screen,
      idbOpen: list.filter(e => e.kind === "idb:open").length,
      idbWrites: list.filter(e => /^idb:(put|add|delete|created)/.test(e.kind)).length,
      lsSaved: cellOf(await lsGame(lab), CELLS[0]),
      switchButton,
      dbs: await P.databases(lab),
      errors: a.errors,
    };
    await ctx.close();
  }
  evidence(t, "public-isolation", out);
  for (const [name, row] of Object.entries(out)) {
    assert.equal(row.version, name.replace(/-(public|pages)$/, ""), `${name}가 실행됐다`);
    assert.equal(row.idbOpen, 0, `${name}: IDB open 0`);
    assert.equal(row.idbWrites, 0);
    assert.equal(row.lsSaved, "5", `${name}: localStorage에 저장`);
    assert.equal(row.switchButton, 0, `${name}: 전환 진입 없음`);
    assert.deepEqual(row.dbs, []);
  }
});

test("B2a 협력 문서: D4 legacy 탭이 열려 있으면 전환이 거절된다(초기화 0)", { skip }, async t => {
  const { ctx, lab } = await profile(t);
  await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b2a"));
  deploy("d4");
  const other = await open(ctx);
  const n = await open(ctx);
  const before = await P.allLs(lab);
  const { text } = await switchUi(n.page);
  evidence(t, "cooperative", {
    versions: [other.version, n.version],
    text: text.split("\n")[0],
    dbs: await P.databases(lab),
  });
  assert.match(text, /다른 Sudoku 창이 아직 열려 있어서/);
  assert.deepEqual(await P.databases(lab), []);
  assert.deepEqual(await P.allLs(lab), before);
});

function noncooperative(version) {
  return async t => {
    const { ctx, lab } = await profile(t, { serviceWorkers: version === "r3" ? "allow" : "block" });
    if (version === "r3") {
      env.deploys.r3 = await candidate("on", true);
      env.scripts.r3 = scriptLength(env.deploys.r3["index.html"].toString("utf8"));
    }
    await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b2b"));
    // 1. 구버전 배포: 실제 구버전 탭에서 저장
    const o = await open(ctx);
    assert.equal(o.version, "old");
    await enter(o.page, CELLS[0], 1);
    const leasesOld = await P.heldLeases(lab);
    // 2. D4 배포: 새 탭은 legacy로 시작(구버전 탭은 lease를 쥐지 않는다)
    deploy(version);
    const n = await open(ctx);
    assert.equal(n.version, version);
    if (version === "r3") {
      await controlled(n.page);
      await n.page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
      assert.equal((await reloadSettled(n.page)).version, version);
    }
    assert.equal(n.screen, "menu");
    const { source, text } = await switchUi(n.page);
    const afterSwitch = { ls: await P.allLs(lab), db: await P.readDb(lab), marker: await marker(lab) };
    // 3. 전환 직후(결과 화면, 다시 열기 전) 구버전 탭이 저장한다
    const oFrom = await P.mark(o.page);
    await enter(o.page, CELLS[1], 2);
    const oWrites = P.writes(await P.since(o.page, oFrom)).map(e => `${e.kind}:${e.detail}`);
    // 4. 전환한 탭을 다시 연다(같은 탭의 새 문서)
    await Promise.all([n.page.waitForEvent("load"), n.page.locator("#save-switch-reload").click()]);
    await n.page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen));
    const n2 = {
      screen: await n.page.evaluate(() => document.body.dataset.screen),
      reason: await holdReason(n.page),
    };
    const final = { ls: await P.allLs(lab), db: await P.readDb(lab), marker: await marker(lab) };
    const file =
      n2.screen === "hold"
        ? await (async () => {
            await n.page.locator("#start-status").click();
            return P.download(n.page, () => n.page.locator("#save-status-recovery").click());
          })()
        : null;
    const recovery = file ? /** @type {any} */ (readRecoveryFile(file)) : null;
    // 보류 문서(다시 연 전환 탭)의 쓰기: 시작부터 복구 파일 받기까지 전체
    const n2Writes = P.writes(await P.events(n.page)).map(e => `${e.kind}:${e.detail?.key ?? e.detail}`);
    await assertUntouched(lab, final, "복구 파일 받기");
    // 5. 구버전 탭 새로고침(배포는 D4) — 새 문서는 D4. 새로고침이 원문을 바꾸는지(구버전이 떠날 때 저장) 대조한다
    const beforeReloadLs = await P.allLs(lab);
    await o.page.reload();
    await o.page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen));
    await o.page.waitForTimeout(800);
    const o2 = {
      version: await running(o.page),
      screen: await o.page.evaluate(() => document.body.dataset.screen),
      reason: await holdReason(o.page),
      lsChangedByReload: JSON.stringify(await P.allLs(lab)) !== JSON.stringify(beforeReloadLs),
      writes: P.writes(await P.events(o.page)).map(e => `${e.kind}:${e.detail?.key ?? e.detail}`),
    };
    evidence(t, "noncooperative-old", {
      version,
      leasesWhileOldOpen: leasesOld,
      switch: text.split("\n")[0],
      oldWritesAfterSwitch: oWrites,
      next: n2,
      oldReload: o2,
      marker: { same: final.marker === afterSwitch.marker, epoch: JSON.parse(final.marker ?? "null")?.epoch },
      epochs: { head: final.db.head.epoch, source: final.db.source.epoch },
      rev: [afterSwitch.db.head.rev, final.db.head.rev],
      intents: final.db.intents,
      cells: {
        sourceCell0: cellOf(
          JSON.parse(source.raw?.["sudoku.current"] ?? source.legacy?.raw?.["sudoku.current"] ?? "null"),
          CELLS[0]
        ),
        ls: [cellOf(await lsGame(lab), CELLS[0]), cellOf(await lsGame(lab), CELLS[1])],
        head: [cellOf(headGame(final.db), CELLS[0]), cellOf(headGame(final.db), CELLS[1])],
      },
      recoveryKeys: recovery ? Object.keys(recovery) : null,
      holdWrites: { switched: n2Writes, oldReloaded: o2.writes },
      recovery: recovery && {
        observedHead: recovery.observedHead.status,
        legacy: [recovery.legacy.status, recovery.legacy.problem ?? null],
        marker: recovery.marker.status,
        intents: recovery.intents.data.length,
      },
    });
    assert.deepEqual(leasesOld, [], "구버전 탭은 협력 lease를 쥐지 않는다");
    assert.match(
      text,
      /저장 방식을 바꿨어요/,
      "구버전 탭이 열려 있어도 전환은 진행된다(탐지 불가 — 안내 문구로만 경고)"
    );
    assert.ok(
      oWrites.some(w => w === "ls:setItem:sudoku.current"),
      "전환 뒤 구버전 탭은 localStorage에 계속 쓴다(막지 못함)"
    );
    assert.equal(n2.screen, "hold", "다음 시작이 늦은 legacy 쓰기를 탐지한다");
    assert.equal(n2.reason, "late-legacy");
    assert.equal(final.ls.raw[P.GUARD], afterSwitch.ls.raw[P.GUARD]);
    assert.equal(final.marker, afterSwitch.marker, "marker 그대로");
    assert.deepEqual(final.db.head, afterSwitch.db.head, "IDB head 그대로(자동 병합 0)");
    assert.deepEqual(final.db.source, afterSwitch.db.source, "migration-source 그대로");
    assert.equal(final.db.head.epoch, JSON.parse(/** @type {string} */ (final.marker)).epoch);
    assert.equal(cellOf(await lsGame(lab), CELLS[1]), "2", "구버전의 늦은 저장은 localStorage에 남는다(덮지 않음)");
    assert.equal(cellOf(headGame(final.db), CELLS[1]), "0", "IDB head에는 섞이지 않는다");
    assert.equal(o2.version, version);
    assert.equal(o2.screen, "hold");
    assert.equal(o2.reason, "late-legacy");
    assert.deepEqual(n2Writes, [], "보류 문서의 쓰기 0(시작부터 복구 파일 받기까지)");
    assert.deepEqual(o2.writes, [], "새로고침한 구버전 탭(이제 D4)의 보류 쓰기 0");
    assert.equal(o2.lsChangedByReload, false, "새로고침이 localStorage를 바꾸지 않았다");
    assert.deepEqual(final.db.intents, afterSwitch.db.intents, "작업 증거(intent) 그대로 — 지운 것·새로 쓴 것 0");
    assert.ok(recovery, "hold에서 복구 파일을 받을 수 있다");
    // 두 출처가 각각 복구 파일에: IDB head(전환 뒤 IDB 쓰기 없음 → c0=1, c1=0) · legacy(구버전의 늦은 저장 c1=2)
    assertRecovery(
      recovery,
      { disk: final.db, ls: final.ls, markerText: final.marker },
      { [CELLS[0]]: ["1", "1"], [CELLS[1]]: ["0", "2"] }
    );
  };
}

for (const version of ["d4", "r3"])
  test(
    version +
      " B2b 비협력 실제 구버전 탭: 전환을 막지 못한다 — 전환 뒤 구버전 저장은 실행 중 IDB 문서가 모르고, 다음 시작이 late-legacy로 hold, 두 출처 보존",
    { skip },
    noncooperative(version)
  );

test("B3a 롤백 — legacy 프로필: 구버전 → D4 → 구버전 → D4, 진행 연속·DB·marker 0", { skip }, async t => {
  const { ctx, lab } = await profile(t);
  await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b3a"));
  const steps = [];
  const seq = [
    ["old-public", 1],
    ["d4", 2],
    ["old-public", 3],
    ["d4", 4],
  ];
  for (const [i, [name, digit]] of seq.entries()) {
    deploy(name);
    const a = await open(ctx);
    await P.continueGame(a.page);
    const board = await a.page.evaluate(
      cells => cells.map(c => document.querySelector(`.cell[data-index="${c}"]`).textContent.trim()),
      CELLS.slice(0, 4)
    );
    await enter(a.page, CELLS[i], digit);
    const lsKeys = (await P.allLs(lab)).keys;
    steps.push({ version: a.version, screen: a.screen, board, lsKeys, dbs: await P.databases(lab), errors: a.errors });
    await a.page.close();
  }
  const g = await lsGame(lab);
  evidence(t, "rollback-legacy", { steps, final: CELLS.slice(0, 4).map(c => cellOf(g, c)), marker: await marker(lab) });
  assert.deepEqual(
    steps.map(s => s.version),
    ["old", "d4", "old", "d4"]
  );
  assert.deepEqual(
    steps.map(s => s.screen),
    ["menu", "menu", "menu", "menu"]
  );
  for (const [i, s] of steps.entries())
    assert.deepEqual(
      s.board.slice(0, i),
      ["1", "2", "3", "4"].slice(0, i),
      `${i + 1}번째(${s.version}) 문서가 앞 진행을 모두 본다`
    );
  assert.deepEqual(
    CELLS.slice(0, 4).map(c => cellOf(g, c)),
    ["1", "2", "3", "4"]
  );
  assert.deepEqual(await P.databases(lab), [], "legacy 프로필에 DB 생성 0");
  assert.equal(await marker(lab), null);
});

test(
  "B3b 롤백 — IDB 전환 프로필: 구버전은 최신 IDB를 읽지 못한다(전환 시점 LS). 구버전이 쓰면 D4 다음 시작은 hold, 두 출처 보존·역마이그레이션·삭제·병합 0",
  { skip },
  async t => {
    const { ctx, lab } = await profile(t);
    await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b3b"));
    // 구버전에서 c0
    const o1 = await open(ctx);
    await enter(o1.page, CELLS[0], 1);
    await o1.page.close();
    // D4 배포: 전환 → IDB에서 c1
    deploy("d4");
    const n1 = await open(ctx);
    const { text } = await switchUi(n1.page);
    assert.match(text, /저장 방식을 바꿨어요/);
    await Promise.all([n1.page.waitForEvent("load"), n1.page.locator("#save-switch-reload").click()]);
    await n1.page.waitForFunction(() => document.body.dataset.screen === "menu");
    await enter(n1.page, CELLS[1], 2);
    const idb1 = await P.readDb(lab);
    const ls1 = await P.allLs(lab);
    const marker1 = await marker(lab);
    await n1.page.close();
    // 롤백: 구버전이 다시 배포된다 — (1) 첫 화면만 열고 닫는다
    deploy("old-public");
    const o2m = await open(ctx);
    const o2mWrites = P.writes(await P.events(o2m.page)).map(e => `${e.kind}:${e.detail}`);
    await o2m.page.close();
    const lsAfterMenu = await P.allLs(lab);
    deploy("d4");
    const n2m = await open(ctx);
    await n2m.page.close();
    // (2) 판을 이어 보기만(입력 없음) 하고 닫는다
    deploy("old-public");
    const o2 = await open(ctx);
    await P.continueGame(o2.page);
    const o2Board = await o2.page.evaluate(
      cells => cells.map(c => document.querySelector(`.cell[data-index="${c}"]`).textContent.trim()),
      CELLS.slice(0, 2)
    );
    // 사용자가 몇 초 보다가 창을 닫는 것처럼: 시계가 흐른 뒤 실제 닫기(pagehide가 돈다 — 구버전은 이때 흐른 시간을 저장한다)
    await o2.page.waitForTimeout(2500);
    const o2Writes = P.writes(await P.events(o2.page)).map(e => `${e.kind}:${e.detail}`);
    await o2.page.close({ runBeforeUnload: true });
    await lab.waitForTimeout(500);
    const lsAfterView = await P.allLs(lab);
    // 다시 D4: 보기만 한 구버전이 원문을 바꿨는지에 따라 판정
    deploy("d4");
    const n2 = await open(ctx);
    await n2.page.close();
    // 롤백 다시: 구버전에서 c2 입력(실제 저장)
    deploy("old-public");
    const o3 = await open(ctx);
    await enter(o3.page, CELLS[2], 3);
    await o3.page.close();
    // 다시 D4
    deploy("d4");
    const n3 = await open(ctx);
    const idb3 = await P.readDb(lab);
    const ls3 = await P.allLs(lab);
    const mark3 = await P.mark(n3.page);
    const before3 = { db: idb3, ls: ls3, marker: await marker(lab) };
    let recovery = null;
    if (n3.screen === "hold") {
      await n3.page.locator("#start-status").click();
      recovery = /** @type {any} */ (
        readRecoveryFile(await P.download(n3.page, () => n3.page.locator("#save-status-recovery").click()))
      );
    }
    const n3Writes = P.writes(await P.events(n3.page));
    await assertUntouched(lab, before3, "복구 파일 받기");
    const changed = (a, b) => [...new Set([...a.keys, ...b.keys])].filter(k => a.raw[k] !== b.raw[k]);
    evidence(t, "rollback-idb", {
      oldMenuOnly: {
        writesBeforeClose: o2mWrites,
        changedKeys: changed(ls1, lsAfterMenu),
        d4Next: { screen: n2m.screen, reason: n2m.reason },
      },
      oldContinueOnly: { changedKeys: changed(lsAfterMenu, lsAfterView) },
      oldSeesAfterIdb: o2Board,
      oldViewWrites: o2Writes,
      lsChangedByOldView: JSON.stringify(lsAfterView) !== JSON.stringify(ls1),
      afterView: { version: n2.version, screen: n2.screen, reason: n2.reason },
      afterOldWrite: { version: n3.version, screen: n3.screen, reason: n3.reason, writes: n3Writes.length },
      head: CELLS.slice(0, 3).map(c => cellOf(headGame(idb3), c)),
      ls: CELLS.slice(0, 3).map(c => cellOf(JSON.parse(ls3.raw["sudoku.current"]), c)),
      rev: [idb1.head.rev, idb3.head.rev],
      markerSame: (await marker(lab)) === marker1,
      recovery: recovery && {
        keys: Object.keys(recovery),
        observedHead: [
          recovery.observedHead.status,
          CELLS.slice(0, 3).map(c => cellOf(JSON.parse(recovery.observedHead.data.raw["sudoku.current"]), c)),
        ],
        legacy: [
          recovery.legacy.status,
          CELLS.slice(0, 3).map(c => cellOf(JSON.parse(recovery.legacy.data.raw["sudoku.current"]), c)),
        ],
        marker: recovery.marker.status,
        intents: recovery.intents.data.length,
      },
      writesAfterRecovery: P.writes(await P.since(n3.page, mark3)).length,
    });
    assert.equal(o2.version, "old");
    assert.deepEqual(
      o2Board,
      ["1", ""],
      "구버전은 전환 시점 LS를 본다 — IDB에서 저장한 c1은 보이지 않는다(명시적 한계)"
    );
    // 보기만 한 구버전이 LS 원문을 바꿨으면(흐른 시간 저장) 다음 D4는 hold, 아니면 IDB 그대로 첫 화면
    if (JSON.stringify(lsAfterView) !== JSON.stringify(ls1))
      assert.deepEqual([n2.screen, n2.reason], ["hold", "late-legacy"]);
    else assert.deepEqual([n2.screen, n2.reason], ["menu", null]);
    assert.equal(n3.version, "d4");
    assert.equal(n3.screen, "hold", "구버전이 쓴 뒤 D4는 조용히 한쪽을 고르지 않는다");
    assert.equal(n3.reason, "late-legacy");
    assert.deepEqual(n3Writes, [], "보류 문서의 쓰기 0(복구 파일 받기 포함)");
    assert.deepEqual(idb3.head, idb1.head, "IDB head 그대로(삭제·병합 0)");
    assert.deepEqual(idb3.source, idb1.source, "migration-source 그대로");
    assert.equal(cellOf(headGame(idb3), CELLS[1]), "2", "IDB의 진행 보존");
    assert.equal(cellOf(JSON.parse(ls3.raw["sudoku.current"]), CELLS[2]), "3", "구버전의 진행 보존");
    assert.equal(
      cellOf(JSON.parse(ls3.raw["sudoku.current"]), CELLS[1]),
      "0",
      "자동 역마이그레이션 0(LS에 IDB 진행 없음)"
    );
    assert.equal(await marker(lab), marker1, "구버전은 marker를 지우거나 바꾸지 않았다");
    assert.deepEqual(await P.databases(lab), [SAVE_DB]);
    assert.ok(recovery, "hold에서 복구 파일을 받았다");
    // 기존 IDB 진행(c1=2)은 observedHead에만, 구버전이 더한 LS 진행(c2=3)은 legacy에만 — 출처별로 정확히
    assertRecovery(
      recovery,
      { disk: idb3, ls: ls3, markerText: marker1 },
      { [CELLS[0]]: ["1", "1"], [CELLS[1]]: ["2", "0"], [CELLS[2]]: ["0", "3"] }
    );
  }
);

/** 서비스 워커가 이 페이지를 제어할 때까지(처음 설치 뒤 한 번 다시 연다) */
async function controlled(page) {
  await page.evaluate(() => navigator.serviceWorker.register("./sw.js"));
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}
const swState = page =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return {
      caches: (await caches.keys()).sort(),
      active: reg?.active ? new URL(reg.active.scriptURL).pathname : null,
      waiting: Boolean(reg?.waiting),
      installing: Boolean(reg?.installing),
      controller: Boolean(navigator.serviceWorker.controller),
    };
  });
async function reloadSettled(page) {
  await page.reload();
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, { timeout: 20_000 });
  return {
    version: await running(page),
    screen: await page.evaluate(() => document.body.dataset.screen),
    reason: await holdReason(page),
  };
}
/** 새 서비스 워커를 확인하게 하고 설치 결과가 날 때까지 */
async function updateSw(page) {
  return page.evaluate(async () => {
    const reg = /** @type {ServiceWorkerRegistration} */ (await navigator.serviceWorker.getRegistration());
    try {
      await reg.update();
    } catch (e) {
      return `update-error:${/** @type {Error} */ (e).name}`;
    }
    const sw = reg.installing ?? reg.waiting;
    if (!sw) return "no-new";
    return new Promise(resolve => {
      const done = () => {
        if (sw.state === "activated") resolve("activated");
        if (sw.state === "redundant") resolve("redundant");
      };
      sw.addEventListener("statechange", done);
      done();
      setTimeout(() => resolve(`timeout:${sw.state}`), 10_000);
    });
  });
}

test(
  "B3c 서비스 워커(공개 Pages): 구 → 새 배포 갱신, 오프라인 재실행, 갱신 실패로 오래된 캐시가 남은 경우",
  { skip },
  async t => {
    const rows = {};
    // 정상 갱신
    {
      const { ctx, lab } = await profile(t, { serviceWorkers: "allow" });
      deploy("old-pages");
      await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b3c"));
      const a = await open(ctx, "/");
      await controlled(a.page);
      await enter(a.page, CELLS[0], 1);
      const installed = await swState(a.page);
      deploy("new-pages");
      const online = await reloadSettled(a.page);
      const update = await updateSw(a.page);
      const updated = await swState(a.page);
      env.state.offline = true;
      const offline = await reloadSettled(a.page);
      await P.continueGame(a.page);
      const offlineBoard = await a.page.locator(`.cell[data-index="${CELLS[0]}"]`).textContent();
      env.state.offline = false;
      rows.normal = { installed, online, update, updated, offline, offlineBoard };
      await ctx.close();
    }
    // 갱신 실패: 새 배포의 매니페스트가 500 → 새 서비스 워커 설치 실패, 옛 워커·캐시 유지
    {
      const { ctx, lab } = await profile(t, { serviceWorkers: "allow" });
      deploy("old-pages");
      await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "b3c-stale"));
      const a = await open(ctx, "/");
      await controlled(a.page);
      deploy("new-pages", { fail: ["/manifest.webmanifest"] });
      const online = await reloadSettled(a.page);
      const update = await updateSw(a.page);
      const after = await swState(a.page);
      env.state.offline = true;
      const offline = await reloadSettled(a.page);
      env.state.offline = false;
      deploy("new-pages");
      const recovered = await reloadSettled(a.page);
      const update2 = await updateSw(a.page);
      rows.stale = { online, update, after, offline, recovered, update2, final: await swState(a.page) };
      await ctx.close();
    }
    evidence(t, "service-worker-public", rows);
    assert.equal(rows.normal.installed.controller, true);
    assert.equal(rows.normal.online.version, "new", "온라인 새로고침은 네트워크 우선 — 새 본문");
    assert.equal(rows.normal.update, "activated", "새 워커는 기다리지 않고 활성화(skipWaiting)");
    assert.equal(rows.normal.updated.caches.length, 1, "옛 캐시는 지워진다");
    assert.equal(rows.normal.offline.version, "new", "오프라인 재실행은 새 캐시");
    assert.equal(rows.normal.offlineBoard?.trim(), "1", "localStorage 진행 그대로");
    assert.equal(rows.stale.online.version, "new", "갱신 실패여도 온라인 본문은 새 것");
    assert.notEqual(rows.stale.update, "activated", "새 워커 설치 실패");
    assert.equal(rows.stale.offline.version, "old", "오프라인에서는 오래된 캐시의 구버전이 열린다(관측)");
    assert.equal(rows.stale.recovered.version, "new");
  }
);

test(
  "B3d 격리 시험대(D4 + 서비스 워커): IDB 전환 뒤 오프라인에서 오래된 캐시의 구 공개본이 열리면 LS에 쓰고, 온라인 D4는 hold — 두 출처 보존",
  { skip },
  async t => {
    const rows = {};
    for (const stale of [false, true]) {
      const { ctx, lab } = await profile(t, { serviceWorkers: "allow" });
      deploy("old-pages");
      await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, `b3d-${stale}`));
      const a = await open(ctx, "/");
      await controlled(a.page);
      await enter(a.page, CELLS[0], 1);
      deploy("d4-pages", { fail: stale ? ["/manifest.webmanifest"] : [] });
      const online = await reloadSettled(a.page);
      const update = await updateSw(a.page);
      const { text } = await switchUi(a.page);
      await Promise.all([a.page.waitForEvent("load"), a.page.locator("#save-switch-reload").click()]);
      await a.page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen));
      await enter(a.page, CELLS[1], 2);
      const idb1 = await P.readDb(lab);
      env.state.offline = true;
      const offline = await reloadSettled(a.page);
      let offlineWrite = null;
      if (offline.version === "old") {
        await enter(a.page, CELLS[2], 3);
        offlineWrite = cellOf(await lsGame(lab), CELLS[2]);
      }
      env.state.offline = false;
      deploy("d4-pages");
      const back = await reloadSettled(a.page);
      const idb2 = await P.readDb(lab);
      rows[stale ? "stale" : "fresh"] = {
        online,
        update,
        switch: text.split("\n")[0],
        offline,
        offlineSees: offline.version === "old" ? cellOf(await lsGame(lab), CELLS[1]) : null,
        offlineWrite,
        back,
        headSame: JSON.stringify(idb2.head) === JSON.stringify(idb1.head),
        head: CELLS.slice(0, 3).map(c => cellOf(headGame(idb2), c)),
      };
      const g = await lsGame(lab);
      rows[stale ? "stale" : "fresh"].ls = CELLS.slice(0, 3).map(c => cellOf(g, c));
      await ctx.close();
    }
    evidence(t, "service-worker-d4-lab", rows);
    assert.equal(rows.fresh.offline.version, "d4", "캐시 갱신이 됐으면 오프라인에서도 D4");
    assert.equal(rows.fresh.offline.screen, "menu", "D4 오프라인 재실행은 idb");
    assert.equal(rows.fresh.back.screen, "menu");
    assert.equal(rows.stale.offline.version, "old", "캐시 갱신 실패: 오프라인에서 구 공개본이 열린다");
    assert.equal(rows.stale.offlineSees, "0", "구 공개본은 IDB 진행을 보지 못한다");
    assert.equal(rows.stale.offlineWrite, "3", "구 공개본은 localStorage에 쓴다(막을 수 없음)");
    assert.equal(rows.stale.back.screen, "hold", "온라인 D4는 늦은 legacy 쓰기를 탐지해 멈춘다");
    assert.equal(rows.stale.back.reason, "late-legacy");
    assert.equal(rows.stale.headSame, true, "IDB head 보존");
    assert.deepEqual(rows.stale.head, ["1", "2", "0"]);
    assert.deepEqual(rows.stale.ls, ["1", "0", "3"], "두 출처가 따로 남는다(병합·역마이그레이션 0)");
  }
);
