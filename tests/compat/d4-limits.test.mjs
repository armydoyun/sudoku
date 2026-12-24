// SAVE-01D4 D4-4B P2: 추가·제한 환경(Playwright Chromium). 각 시험은 관측 종류를 진단 줄에 적는다:
//   실제(그 환경에서 엔진·산출물이 낸 동작) · 에뮬레이션(뷰포트·터치·호스트 이름 매핑) · 주입(없음 — 이 파일은 장애를 주입하지 않는다).
// L1 file:// · L2 비보안 HTTP(호스트 매핑 sudoku.test → 127.0.0.1, localhost 아님) · L3 모바일 뷰포트·터치·방향 전환(에뮬레이션)
// L4 실제 localStorage 한도(origin 한도까지 다른 키로 채움 — 저장 공간 고갈 주입이 아니라 엔진의 실제 한도) · L5 쿠키·사이트 데이터 차단 프로필
// L6 D4-4A에서 남긴 해법 연습 칸 완료 경쟁·튜토리얼 단계 칸 저장·완료 경쟁(결정적 spin, 대표 Chromium)
// 필수 CI(npm run test:browser)에 들어가지 않는다. 원자료: D4-LIMIT 진단 줄.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "playwright";
import { SAVE_DB } from "../../js/app/save-authority.js";
import { serializeGame } from "../../js/core/game.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { exampleId, normalizeSkills, skillOf } from "../../js/core/skills.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { build } from "../../tools/build.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { openHomeRow } from "../browser/helpers/app.mjs";
import * as P from "../browser/helpers/d4-product.mjs";

const env = P.d4Suite("d4-limits");
const evidence = (t, name, data) => t.diagnostic(`D4-LIMIT ${JSON.stringify({ name, ...data })}`);
const SEED = 9;
const CELLS = P.emptyCells(SEED, 4);

/** 시작 판정(첫 화면·보류)까지 기다린 뒤 판정·쓰기·지원 API */
async function settled(page) {
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, { timeout: 20_000 });
  return page.evaluate(() => ({
    screen: document.body.dataset.screen,
    reason: document.querySelector("#start-panel")?.getAttribute("data-hold-reason") ?? null,
    secure: isSecureContext,
    origin: location.origin,
    locks: typeof navigator.locks?.request === "function",
    randomUUID: typeof crypto.randomUUID === "function",
    idb: typeof indexedDB?.open === "function",
    writes:
      /** @type {any} */ (window).__d4?.filter((/** @type {any} */ e) =>
        /^(ls|ss):|^idb:(put|add|delete|created)/.test(e.kind)
      ).length ?? null,
  }));
}

async function enterSaved(page, index, digit, { tap = false } = {}) {
  if (!(await page.locator('body[data-screen="play"]').count())) {
    if (tap) await page.locator("#continue-game").tap();
    else await page.locator("#continue-game").click();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  }
  const from = await P.mark(page);
  if (tap) {
    await page.locator(`.cell[data-index="${index}"]`).tap();
    await page.locator(`.pad-key[data-value="${digit}"]`).tap();
  } else await P.enterAt(page, index, digit);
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
}

test("L1 file:// 단일 HTML: 공개본은 localStorage로 저장, D4는 관측한 판정 그대로 기록", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-file-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await build({ outFile: path.join(dir, "public.html") });
  fs.copyFileSync(path.join(env.dir, "index.html"), path.join(dir, "d4.html"));
  const out = {};
  for (const name of ["public", "d4"]) {
    const ctx = await env.browser.newContext({ acceptDownloads: true, locale: "ko-KR" });
    t.after(() => ctx.close());
    await ctx.addInitScript(P.probe);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(dir, `${name}.html`)).href);
    await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, `file-${name}`));
    await page.reload();
    const s = await settled(page);
    let saved = null;
    let switched = null;
    if (s.screen === "menu") {
      await enterSaved(page, CELLS[0], 5);
      saved = JSON.parse(/** @type {string} */ (await page.evaluate(() => localStorage.getItem("sudoku.current"))))
        .board[CELLS[0]];
      if (name === "d4") {
        await page.locator("#go-home").click();
        await P.openData(page);
        switched = await page.locator("#backup-switch").count();
        assert.equal(switched, 0);
        assert.deepEqual(await P.databases(page), []);
        assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.saveTransition")), null);
      }
    }
    out[name] = { ...s, saved, switched, errors };
  }
  evidence(t, "file", { kind: "실제(Chromium file://)", ...out });
  assert.equal(out.public.screen, "menu");
  assert.equal(out.public.saved, "5", "공개본은 file://에서 localStorage에 저장");
  assert.deepEqual(out.public.errors, []);
  assert.ok(["menu", "hold"].includes(out.d4.screen), "D4는 판정한다(조용한 실패 없음)");
});

test("L2 비보안 HTTP(localhost 아님): 보안 컨텍스트 아님 — 공개본·D4의 실제 시작과 저장", async t => {
  const browser = await chromium.launch({
    ...launchOptions(chromium),
    args: ["--no-sandbox", "--no-proxy-server", "--host-resolver-rules=MAP sudoku.test 127.0.0.1"],
  });
  t.after(() => browser.close());
  const port = new URL(env.origin).port;
  const insecure = `http://sudoku.test:${port}`;
  const out = {};
  const ctx = await browser.newContext({ acceptDownloads: true, locale: "ko-KR" });
  await ctx.addInitScript(P.probe);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${insecure}/lab.html`);
  await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "insecure"));
  await page.goto(`${insecure}/index.html`);
  const s = await settled(page);
  const dbs = await page.evaluate(async () =>
    indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : null
  );
  out.d4 = { ...s, dbs, errors, raw: (await page.evaluate(() => localStorage.getItem("sudoku.current")))?.length };
  // 같은 프로필의 공개 산출물(실제 공개 번들): 페이지 안에서 문서를 바꿔 쓴다(같은 비보안 origin)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-insecure-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await build({ outFile: path.join(dir, "index.html") });
  await ctx.route(`${insecure}/public.html`, route =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: fs.readFileSync(path.join(dir, "index.html"), "utf8"),
    })
  );
  const p2 = await ctx.newPage();
  const errors2 = [];
  p2.on("pageerror", e => errors2.push(e.message));
  await p2.goto(`${insecure}/public.html`);
  const s2 = await settled(p2);
  let saved = null;
  if (s2.screen === "menu") {
    await enterSaved(p2, CELLS[0], 5).catch(e => (saved = `error:${String(e).slice(0, 80)}`));
    saved ??= JSON.parse(/** @type {string} */ (await p2.evaluate(() => localStorage.getItem("sudoku.current")))).board[
      CELLS[0]
    ];
  }
  out.public = { ...s2, saved, errors: errors2 };
  evidence(t, "insecure-http", { kind: "실제 비보안 컨텍스트(호스트 이름 매핑 에뮬레이션)", ...out });
  assert.equal(out.d4.secure, false);
  assert.equal(out.d4.locks, false, "비보안 컨텍스트에는 Web Locks가 없다");
  assert.equal(out.d4.screen, "hold", "D4는 lease를 얻을 수 없어 멈춘다(무단 fallback 0)");
  assert.equal(out.d4.writes, 0);
  if (out.d4.dbs) assert.equal(out.d4.dbs.includes(SAVE_DB), false);
});

test("L3 모바일 뷰포트·터치(에뮬레이션) + 방향 전환: 실제 전환 UI·터치 입력 저장, 회전 중 쓰기 0·가로 넘침 0", async t => {
  const out = {};
  for (const name of ["Pixel 7", "iPad Mini"]) {
    const ctx = await env.browser.newContext({ ...devices[name], acceptDownloads: true, locale: "ko-KR" });
    t.after(() => ctx.close());
    await ctx.addInitScript(P.probe);
    const lab = await P.lab(env, ctx);
    await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, `mobile-${name}`));
    const page = await P.openD4(env, ctx);
    const s = await settled(page);
    await enterSaved(page, CELLS[0], 5, { tap: true });
    await page.locator("#go-home").tap();
    await P.switchToIdb(page);
    await enterSaved(page, CELLS[1], 6, { tap: true });
    // 지연 저장(칸 선택의 view)까지 가라앉힌 뒤를 회전 전 기준으로 삼는다
    await quiet(page);
    const disk = await P.readDb(lab);
    const ls = await P.allLs(lab);
    const vp = /** @type {{ width: number, height: number }} */ (page.viewportSize());
    const from = await P.mark(page);
    const rotations = [];
    for (const size of [
      { width: vp.height, height: vp.width },
      { width: vp.width, height: vp.height },
    ]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(400);
      rotations.push(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.waitForTimeout(1200);
    const rotateWrites = P.writes(await P.since(page, from));
    const diskAfter = await P.readDb(lab);
    const lsAfter = await P.allLs(lab);
    const g = JSON.parse(disk.head.raw["sudoku.current"]);
    out[name] = {
      start: s.screen,
      cells: [g.board[CELLS[0]], g.board[CELLS[1]]],
      rotateWrites: rotateWrites.map(e => `${e.kind}:${e.detail?.key ?? e.detail}`),
      noOverflow: rotations,
      hasTouch: await page.evaluate(() => navigator.maxTouchPoints),
      headSame: JSON.stringify(diskAfter) === JSON.stringify(disk),
      lsSame: JSON.stringify(lsAfter) === JSON.stringify(ls),
      rev: [disk.head.rev.n, diskAfter.head.rev.n],
    };
    assert.deepEqual(rotateWrites, [], `${name}: 회전 2번 동안 저장소 쓰기 0`);
    assert.deepEqual(diskAfter, disk, `${name}: 회전 전후 IDB head·source·intent 그대로`);
    assert.deepEqual(lsAfter, ls, `${name}: 회전 전후 localStorage 전체 원문 그대로`);
  }
  evidence(t, "mobile-emulation", { kind: "에뮬레이션(실제 기기 아님)", ...out });
  for (const row of Object.values(out)) {
    assert.equal(row.start, "menu");
    assert.deepEqual(row.cells, ["5", "6"], "터치 입력이 legacy·IDB 양쪽에서 저장");
    assert.deepEqual(row.noOverflow, [true, true]);
    assert.deepEqual(row.rotateWrites, []);
    assert.ok(row.hasTouch > 0, "터치 에뮬레이션(실제 기기 아님)");
  }
});

/** 이 문서의 localStorage를 origin 한도까지 다른 앱 키로 채운다(실제 한도: 더 이상 한 글자도 못 넣을 때까지) */
const fillToQuota = page =>
  page.evaluate(() => {
    let size = 1 << 22;
    let n = 0;
    while (size >= 1) {
      try {
        localStorage.setItem(`other-app.fill${n}`, "x".repeat(size));
        n++;
      } catch {
        size = Math.floor(size / 2);
      }
    }
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = /** @type {string} */ (localStorage.key(i));
      total += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
    return { keys: n, chars: total };
  });

test("L4 실제 localStorage 한도: legacy 저장 실패는 실패로 보이고 원문 그대로, G 전 quota와 G 이후 marker quota를 구분", async t => {
  // (a) legacy 실행 중 한도
  const ctx = await P.context(env, t);
  const lab = await P.lab(env, ctx);
  await lab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "quota-a"));
  const a = await P.openD4(env, ctx);
  await settled(a);
  await enterSaved(a, CELLS[0], 5);
  const quota = await fillToQuota(lab);
  const before = await P.allLs(lab);
  const from = await P.mark(a);
  await P.enterAt(a, CELLS[1], 6);
  await a.waitForTimeout(800);
  const trace = await P.since(a, from);
  const alert = await a.locator("#save-alert .btn-label").textContent();
  const after = await P.allLs(lab);
  // (b) 전환: 한도까지 찬 프로필에서 G 기록 전 중지
  const ctx2 = await P.context(env, t);
  const lab2 = await P.lab(env, ctx2);
  await lab2.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(SEED, "quota-b"));
  const quota2 = await fillToQuota(lab2);
  const b = await P.openD4(env, ctx2);
  const sb = await settled(b);
  const ls2 = await P.allLs(lab2);
  await P.prepareSwitch(b);
  const text = await P.confirmSwitch(b);
  const dbs = await P.databases(lab2);
  const marker = await lab2.evaluate(() => localStorage.getItem("sudoku.saveAuthority"));
  const ls2After = await P.allLs(lab2);
  const next = await P.openD4(env, ctx2);
  const sn = await settled(next);
  const idbFree = { head: (await P.readDb(lab2))?.head?.rev ?? null };
  evidence(t, "quota", {
    kind: "실제 엔진 한도(localStorage origin 한도까지 채움, 주입 아님)",
    legacy: {
      quota,
      lsSetAttempts: trace.filter(e => e.kind === "ls:setItem").map(e => e.detail),
      alert,
      unchanged: JSON.stringify(after) === JSON.stringify(before),
      idbOpen: trace.filter(e => e.kind === "idb:open").length,
    },
    switch: {
      quota: quota2,
      start: sb.screen,
      text: text.split("\n")[0],
      dbs,
      marker,
      lsUnchanged: JSON.stringify(ls2After) === JSON.stringify(ls2),
      next: { screen: sn.screen, reason: sn.reason, writes: sn.writes },
      idbFree,
    },
  });
  assert.ok(
    trace.some(e => e.kind === "ls:setItem" && e.detail === "sudoku.current"),
    "저장을 실제로 시도했다"
  );
  assert.equal(alert, "저장 안 됨", "실패를 실패로 보인다(가짜 성공 0)");
  assert.deepEqual(after, before, "한도에서 원문 그대로(부분 쓰기·삭제 0)");
  assert.equal(trace.filter(e => e.kind === "idb:open").length, 0, "IDB fallback 0");
  assert.equal(sb.screen, "menu");
  assert.doesNotMatch(text, /저장 방식을 바꿨어요/, "marker를 못 쓰면 성공이라 말하지 않는다");
  assert.equal(marker, null);
  assert.deepEqual(ls2After, ls2, "전환 실패 뒤 localStorage 전체 그대로");
  assert.deepEqual(dbs, []);
  assert.equal(sn.screen, "menu", "G·marker·DB 모두 없음");
  await next.close();
  await b.close();
  // Leave space for G alone. The next real quota failure must still exercise marker, after DB commit.
  await lab2.evaluate(() => {
    const key = "other-app.fill0";
    localStorage.setItem(key, localStorage.getItem(key).slice(100));
  });
  const original = await P.allLs(lab2);
  const c = await P.openD4(env, ctx2);
  await P.prepareSwitch(c);
  const failure = await P.confirmSwitch(c);
  assert.match(failure, /시작 표시를 확인하지 못했어요/);
  const disk = await P.readDb(lab2);
  assert.equal(disk.head.rev.n, 0);
  const retained = await P.allLs(lab2);
  assert.deepEqual(retained.raw, { ...original.raw, [P.GUARD]: JSON.stringify({ format: 1, epoch: disk.head.epoch }) });
  const held = await settled(await P.openD4(env, ctx2));
  assert.deepEqual([held.screen, held.reason, held.writes], ["hold", "startup-evidence", 0]);
  assert.deepEqual(await P.readDb(lab2), disk);
  assert.deepEqual(await P.allLs(lab2), retained);
  evidence(t, "marker-quota", { epoch: disk.head.epoch, screen: held.screen, writes: held.writes });
  assert.equal(sn.writes, 0);
});

test("L5 쿠키·사이트 데이터 차단 프로필(실제 Chromium 설정): D4는 판정(쓰기 0), 공개본은 관측한 그대로 기록", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-blocked-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "Default"));
  fs.writeFileSync(
    path.join(dir, "Default", "Preferences"),
    JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } })
  );
  const ctx = await chromium.launchPersistentContext(dir, { ...launchOptions(chromium), locale: "ko-KR" });
  t.after(() => ctx.close());
  await ctx.addInitScript(P.probe);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${env.origin}/index.html`);
  const s = await settled(page).catch(async e => ({
    error: String(e).slice(0, 120),
    screen: await page.evaluate(() => document.body.dataset.screen),
  }));
  const access = await page.evaluate(() => {
    const r = {};
    try {
      localStorage.length;
      r.localStorage = "ok";
    } catch (e) {
      r.localStorage = /** @type {Error} */ (e).name;
    }
    r.indexedDB = typeof indexedDB?.open;
    return r;
  });
  // 같은 프로필·origin에서 공개 산출물(실제 공개 번들)
  const pubDir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-blocked-pub-"));
  t.after(() => fs.rmSync(pubDir, { recursive: true, force: true }));
  await build({ outFile: path.join(pubDir, "index.html") });
  await ctx.route(`${env.origin}/public.html`, route =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: fs.readFileSync(path.join(pubDir, "index.html"), "utf8"),
    })
  );
  const pub = await ctx.newPage();
  const pubErrors = [];
  pub.on("pageerror", e => pubErrors.push(e.message));
  await pub.goto(`${env.origin}/public.html`);
  await pub.waitForTimeout(3000);
  const pubState = await pub.evaluate(() => ({
    screen: document.body.dataset.screen ?? null,
    menuRows: document.querySelectorAll("#mode-list .menu-row").length,
    notice: document.querySelector("#save-alert:not([hidden]) .btn-label")?.textContent ?? null,
  }));
  evidence(t, "blocked-site-data", {
    kind: "실제(Chromium 쿠키 차단 설정)",
    d4: { ...s, errors },
    access,
    public: { ...pubState, errors: pubErrors },
  });
  assert.ok(["hold", "menu"].includes(/** @type {string} */ (s.screen)), "판정한다");
  if (access.localStorage !== "ok") {
    assert.equal(s.screen, "hold", "localStorage를 못 읽으면 hold");
    assert.equal(s.writes, 0);
  }
});

/**
 * 결정적 경쟁(D4-4A CP-a와 같은 방식): first의 head 트랜잭션을 커밋 전으로 붙잡고 second가 트랜잭션을 요청한 뒤 놓는다.
 * 칸 선택은 지연 저장(view)을 낳는다: 경쟁 전에 quiet로 가라앉혀야 second의 요청이 그 저장 뒤에 줄 서지 않는다.
 * 붙잡은 채 15초(제품 트랜잭션 기한)를 넘기면 제품이 스스로 중단한다(관측) — 시험 구간은 그보다 짧아야 한다
 */
async function interleave(first, second, actFirst, actSecond) {
  await first.evaluate(() => window.__gate("head", "spin"));
  await actFirst();
  await first.waitForFunction(() => window.__d4.some(e => e.kind === "gate:spin"));
  const from = await P.mark(second);
  await actSecond();
  await orDump([first, second], () =>
    second.waitForFunction(from => window.__d4.slice(from).some(e => e.kind === "idb:tx-start"), from, {
      timeout: 12_000,
    })
  );
  await second.waitForTimeout(200);
  await first.evaluate(() => window.__unspin());
}
/** 실패 진단: 화면·결과 카드·저장 표시·마지막 계측 기록 */
const stateOf = page =>
  page.evaluate(() => ({
    screen: document.body.dataset.screen,
    card: /** @type {HTMLElement} */ (document.querySelector("#result-card")).hidden,
    alert: document.querySelector("#save-alert .btn-label")?.textContent,
    log: window.__d4.slice(-14).map(e => [e.at, e.kind, e.detail]),
  }));
/** 기다리다 못 가면 두 탭의 상태를 오류 글에 붙여 실패한다 */
async function orDump(pages, wait) {
  try {
    return await wait();
  } catch (error) {
    const states = await Promise.all(pages.map(stateOf));
    if (process.env.D4_SHOTS)
      for (const [i, page] of pages.entries()) await page.screenshot({ path: `${process.env.D4_SHOTS}/fail-${i}.png` });
    throw new Error(`${/** @type {Error} */ (error).message}\nD4-LIMIT-FAIL ${JSON.stringify(states)}`);
  }
}
/** 두 탭 모두 결과 카드까지 */
const bothCards = (t, ...pages) =>
  orDump(pages, async () => {
    for (const page of pages) await page.locator("#result-card:not([hidden])").waitFor({ timeout: 20_000 });
  });
const opsOf = list => {
  const ops = {};
  for (const e of list) if (e.kind === "idb:put" && e.detail.key === "intent") ops[e.detail.id] = e.detail.state;
  return ops;
};
async function idbTwoTabs(t, raw) {
  const ctx = await P.context(env, t);
  const lab = await P.lab(env, ctx);
  await lab.evaluate(raw => {
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
  }, raw);
  const a = await P.openD4(env, ctx);
  await P.switchToIdb(a);
  const b = await P.openD4(env, ctx);
  await b.locator("#mode-list .menu-row").first().waitFor();
  return { lab, a, b };
}
/** 두 탭 모두 트랜잭션이 끝났고 1초 동안 새 요청이 없을 때까지(지연 저장이 붙잡힌 쓰기 뒤에 끼어들지 않게) */
const quiet = async (...pages) => {
  // 칸 선택·화면 전환 뒤의 지연 저장은 아직 요청 전일 수 있다: 먼저 기다린 뒤 본다
  await pages[0].waitForTimeout(1500);
  for (const p of pages)
    await p.waitForFunction(() => {
      const log = window.__d4;
      const ends = new Set(log.filter(e => /^idb:tx-(complete|abort)$/.test(e.kind)).map(e => e.detail.tx));
      const starts = log.filter(e => e.kind === "idb:tx-start");
      return starts.every(e => ends.has(e.detail.tx)) && performance.now() - (starts.at(-1)?.at ?? 0) > 1000;
    });
};

test("L6a 해법 연습 칸 완료 경쟁(같은 시도, 결정적): committed 1 + noop 1, 끝낸 시도·연습 기록 한 번, 칸은 다음 판 표시", async t => {
  const { technique } = TUTORIAL[0];
  // 연습은 목표 해법의 한 수(빈 판에서 그 칸 하나)로 끝난다(practiceProgress): 이어 열 수 있는 시작 판을 칸에 둔다
  const practice = createPractice(technique, 1) ?? createPractice(technique, 0);
  const [[last, answer]] = /** @type {any} */ (practiceScene(practice)).step.placements;
  const key = `sudoku.practice.${technique}`;
  // 도감에서 연 연습의 칸 그대로(연 곳 표시 포함): 두 탭이 열 때 쓰는 값이 저장된 값과 같아 noop이다
  const value = {
    ...serializeGame(practice),
    attemptId: "practice-race",
    practiced: false,
    origin: { kind: "glossary" },
  };
  const { lab, a, b } = await idbTwoTabs(t, { [key]: JSON.stringify(value) });
  // 연습을 열면 칸을 저장한다(연 곳 표시): A가 쓴 뒤 B를 다시 열어 같은 head에서 시작한다(아니면 B의 여는 저장이 stale guard로 충돌 — 관측)
  for (const page of [a, b]) {
    if (page === b) {
      await quiet(a);
      await b.reload();
      await b.locator("#mode-list .menu-row").first().waitFor();
    }
    await openHomeRow(page, "#open-glossary");
    await page.locator(`#glossary [data-technique="${technique}"]`).click();
    await page.locator("#technique-practice").click();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
    await page.locator(`#board button.cell[data-index="${last}"]`).click();
  }
  await quiet(a, b);
  const base = await P.readDb(lab);
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  const digit = String(answer);
  await interleave(
    a,
    b,
    () => a.keyboard.press(digit),
    () => b.keyboard.press(digit)
  );
  await bothCards(t, a, b);
  await quiet(a, b);
  const disk = await P.readDb(lab);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const raw = disk.head.raw;
  const done = P.parse(raw["sudoku.attempts"]).done.filter(id => id === "practice-race");
  const skillsBefore = P.parse(base.head.raw["sudoku.skills"] ?? "null");
  const skills = P.parse(raw["sudoku.skills"]);
  const slot = P.parse(raw[key]);
  // skills 실제 스키마(normalizeSkills·skillOf)로 그 해법의 변화량을 센다
  const was = skillOf(normalizeSkills(skillsBefore), technique);
  const now = skillOf(normalizeSkills(skills), technique);
  const example = exampleId(technique, practice.puzzle, practice.practiceCandidates);
  const delta = {
    assistedWins: now.assistedWins - was.assistedWins,
    independentWins: now.independentWins - was.independentWins,
    newExamples: now.independentExamples.filter(x => !was.independentExamples.includes(x)),
  };
  const others = Object.keys(normalizeSkills(skills).items).filter(id => id !== technique);
  evidence(t, "practice-complete", {
    kind: "실제(Chromium, 결정적 spin)",
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsA,
    b: opsB,
    done,
    slot,
    skills: { before: skillsBefore, after: skills, delta, others },
    intents: disk.intents,
  });
  assert.deepEqual([...Object.values(opsA), ...Object.values(opsB)].sort(), ["committed", "noop"]);
  assert.equal(disk.head.rev.n, base.head.rev.n + 1);
  assert.deepEqual(done, ["practice-race"], "끝낸 시도 ID 한 번");
  assert.deepEqual(
    slot,
    { next: (practice.seed + 1) >>> 0, practiced: true },
    "칸은 다음 연습 판 표시(next = 이 판 번호 + 1, practiced)"
  );
  assert.deepEqual(
    delta,
    { assistedWins: 0, independentWins: 1, newExamples: [example] },
    "힌트 없이 목표 해법으로 끝낸 완료가 정확히 한 번(독립 성공 +1, 도움 성공 +0, 이 예제 하나)"
  );
  assert.deepEqual(others, [], "다른 해법 기록 변화 0");
  assert.equal(typeof now.lastIndependentAt, "number");
  assert.deepEqual(disk.intents, []);
});

test("L6b 튜토리얼 단계 칸: 같은 판 stale guard 저장 경쟁(commit 1·충돌·pending 보존)과 같은 시도 완료 경쟁(committed 1 + noop 1)", async t => {
  const lesson = TUTORIAL[0];
  const g = createPractice(lesson.technique, 0);
  const [[cellIndex, digit]] = practiceScene(g).step.placements;
  const ctx = await P.context(env, t);
  const lab = await P.lab(env, ctx);
  const a = await P.openD4(env, ctx);
  await P.switchToIdb(a);
  // A가 첫 단계를 열고 다른 칸에 메모를 두어 단계 칸을 저장한다(같은 시도를 B가 이어 열 수 있게)
  await a.locator("#open-tutorial").click();
  await a.locator("#tutorial [data-lesson]").first().click();
  await a.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  const other = g.puzzle.flatMap((d, i) => (d || i === cellIndex ? [] : [i]));
  const from0 = await P.mark(a);
  await P.enterAt(a, other[0], 1);
  await a.waitForFunction(
    from => window.__d4.slice(from).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head"),
    from0
  );
  const keys = Object.keys((await P.readDb(lab)).head.raw).filter(k => k.startsWith("sudoku.tutorial."));
  const b = await P.openD4(env, ctx);
  await b.locator("#open-tutorial").click();
  await b.locator("#tutorial [data-lesson]").first().click();
  await b.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  const bSees = await b.locator(`.cell[data-index="${other[0]}"]`).textContent();
  await quiet(a, b);
  // (1) 저장 경쟁: 같은 단계 칸의 서로 다른 칸
  let base = await P.readDb(lab);
  let ma = await P.mark(a);
  let mb = await P.mark(b);
  await interleave(
    a,
    b,
    () => P.enterAt(a, other[1], 2),
    () => P.enterAt(b, other[2], 3)
  );
  await quiet(a, b);
  let disk = await P.readDb(lab);
  const save = {
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsOf(await P.since(a, ma)),
    b: opsOf(await P.since(b, mb)),
  };
  const bAlert = await b.locator("#save-alert .btn-label").textContent();
  evidence(t, "tutorial-save", {
    kind: "실제(Chromium, 결정적 spin)",
    keys,
    bSees,
    ...save,
    bAlert,
    intents: disk.intents,
  });
  assert.equal(keys.length, 1, "단계 칸 하나");
  assert.equal(disk.head.rev.n, base.head.rev.n + 1, "commit 하나");
  assert.deepEqual(Object.values(save.a), ["committed"]);
  assert.deepEqual(Object.values(save.b), ["pending"], "진 쪽은 pending 보존, 새 ID 재실행 0");
  assert.equal(bAlert, "저장 충돌");
  // (2) 완료 경쟁: 단계 판은 빈 판에서 목표 칸 하나로 끝난다(practiceProgress). A가 커밋한 두 수(위 준비·경쟁)를 되돌리기(Z)로 빼고
  //     (각각 커밋), 그 판을 B가 이어 열고, 같은 한 수를 동시에 둔다
  await a.reload();
  await a.locator("#mode-list .menu-row").first().waitFor();
  await a.locator("#open-tutorial").click();
  await a.locator("#tutorial [data-lesson]").first().click();
  await a.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  const entered = () =>
    P.readDb(lab).then(d => {
      const g2 = P.parse(d.head.raw[keys[0]]);
      return [...g2.board].flatMap((v, i) => (v !== "0" && g2.puzzle[i] === "0" ? [i] : []));
    });
  const before = await entered();
  for (let i = 0; i < before.length; i++) {
    const from = await P.mark(a);
    await a.keyboard.press("z");
    await a.waitForFunction(
      from => window.__d4.slice(from).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head"),
      from
    );
  }
  const cleared = await entered();
  await a.locator(`.cell[data-index="${cellIndex}"]`).click();
  await quiet(a);
  await b.reload();
  for (const page of [b]) {
    await page.locator("#mode-list .menu-row").first().waitFor();
    await page.locator("#open-tutorial").click();
    await page.locator("#tutorial [data-lesson]").first().click();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
    await page.locator(`.cell[data-index="${cellIndex}"]`).click();
  }
  await quiet(a, b);
  base = await P.readDb(lab);
  ma = await P.mark(a);
  mb = await P.mark(b);
  const attempt = P.parse(base.head.raw[keys[0]])?.attemptId ?? null;
  await interleave(
    a,
    b,
    () => a.keyboard.press(String(digit)),
    () => b.keyboard.press(String(digit))
  );
  await bothCards(t, a, b);
  await quiet(a, b);
  disk = await P.readDb(lab);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const bShown = await stateOf(b);
  const done = P.parse(disk.head.raw["sudoku.attempts"]).done.filter(id => id === attempt);
  const history = P.parse(disk.head.raw["sudoku.history"] ?? "null");
  // 진 탭을 다시 열면: 시작 판정·단계 진행 표시·남은 기록
  await b.reload();
  await b.locator("#mode-list .menu-row").first().waitFor();
  const reopened = {
    screen: await b.evaluate(() => document.body.dataset.screen),
    tutorialRow: (await b.locator("#open-tutorial").innerText()).replace(/\s+/g, " "),
    writes: P.writes(await b.evaluate(() => window.__d4)).length,
    intents: (await P.readDb(lab)).intents,
  };
  evidence(t, "tutorial-complete", {
    kind: "실제(Chromium, 결정적 spin)",
    attempt,
    undo: { before, after: cleared },
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsA,
    b: opsB,
    bShown: { card: !bShown.card, alert: bShown.alert },
    done,
    historyItems: Array.isArray(history?.items) ? history.items.length : null,
    slot: disk.head.raw[keys[0]] ?? null,
    practiced: P.parse(disk.head.raw[`sudoku.practice.${lesson.technique}`] ?? "null"),
    intents: disk.intents,
    bAfterReload: reopened,
  });
  assert.ok(attempt, "같은 시도");
  assert.deepEqual(Object.values(opsA), ["committed"]);
  assert.equal(disk.head.rev.n, base.head.rev.n + 1, "커밋 하나(중복 커밋 0)");
  assert.deepEqual(done, [attempt], "끝낸 시도 한 번(중복 완료 0)");
  assert.deepEqual(Object.values(opsB), ["noop"], "진 탭은 같은 시도를 다시 세지 않는다(새 ID 재실행 0)");
  assert.equal(bShown.card, false, "진 탭도 결과 카드");
  assert.equal(disk.head.raw[keys[0]], undefined, "끝낸 단계 판은 지워졌다");
  // 남은 기록은 (1)에서 진 탭의 pending 하나뿐(자동 삭제 0)
  assert.deepEqual(
    disk.intents.map(r => [r.id, r.state]),
    Object.keys(save.b).map(id => [id, "pending"])
  );
});
