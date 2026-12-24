// SAVE-01D4 D4-1 + D4-2: 실제 비공개 검증 build(js/bundle-d4.js → 한 파일 배포본)를 localhost origin에서 연다.
// 시험 전용 조립(save-product.mjs)을 쓰지 않는다 — 산출물의 실제 시작 판정·main.js 조립·보류 화면·전환 UI를 사용자 조작과
// 저장소 원자료(localStorage·sessionStorage·IndexedDB·Web Locks 호출 기록)로만 관측한다. 컨텍스트마다 새 프로필이라 실제 사용자 자료와 섞이지 않는다.
// 계측은 시험이 addInitScript로 심는 것뿐이다(산출물에는 시험 전역·런타임 플래그가 없다 — 마지막 시험이 확인).
// 시작 쓰기 원자료는 `D4-EVIDENCE` 진단 줄로 남는다(docs/evidence/save-01d4/README.md).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { createGame, serializeGame } from "../../js/core/game.js";
import { newSession } from "../../js/core/quiz-session.js";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
import { SAVE_DB } from "../../js/app/save-authority.js";
import { START_LIMIT_MS } from "../../js/startup-d4.js";
import { ENTRIES } from "../../tools/build.mjs";
import { openPuzzle } from "./helpers/app.mjs";
import { LAB_PATH, singleFileSuite } from "./helpers/single-file.mjs";

const env = singleFileSuite("save-d4", { entry: ENTRIES.d4, lab: true });
const MARKER = "sudoku.saveAuthority";
const LOCK = "sudoku.saveAuthority";

/** 문서가 뜨기 전에 심는 계측: 저장소 쓰기·IDB 열기/생성/쓰기·Web Lock 요청과 허가·화면 전환을 시각과 함께 적는다 */
function probe() {
  const t0 = performance.now();
  /** @type {{ kind: string, detail: unknown, at: number }[]} */
  const events = [];
  /** @type {any} */ (window).__d4 = events;
  const note = (/** @type {string} */ kind, /** @type {unknown} */ detail) =>
    events.push({ kind, detail, at: Math.round(performance.now() - t0) });
  for (const name of ["setItem", "removeItem", "clear"]) {
    const old = Storage.prototype[name];
    Storage.prototype[name] = function (...args) {
      note(`${this === sessionStorage ? "ss" : "ls"}:${name}`, args[0] ?? null);
      return old.apply(this, args);
    };
  }
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const name = String(args[0]);
    note("idb:open", name);
    const request = open.apply(this, args);
    request.addEventListener("upgradeneeded", event => {
      note("idb:upgrade", { name, old: event.oldVersion });
      const tx = request.transaction;
      tx?.addEventListener("complete", () => note("idb:created", name));
      tx?.addEventListener("abort", () => note("idb:upgrade-aborted", name));
    });
    return request;
  };
  const drop = IDBFactory.prototype.deleteDatabase;
  IDBFactory.prototype.deleteDatabase = function (...args) {
    note("idb:deleteDatabase", String(args[0]));
    return drop.apply(this, args);
  };
  for (const name of ["put", "add", "delete", "clear"]) {
    const old = IDBObjectStore.prototype[name];
    IDBObjectStore.prototype[name] = function (...args) {
      const [value, key] = name === "delete" ? [undefined, args[0]] : args;
      const k = String(key ?? "");
      note(`idb:${name}`, {
        key: k.startsWith("intent:") ? "intent" : k,
        id: k.startsWith("intent:") ? k : null,
        state: value?.state ?? null,
        rev: value?.rev ?? null,
      });
      return old.apply(this, args);
    };
  }
  const request = LockManager.prototype.request;
  LockManager.prototype.request = function (name, a, b) {
    const callback = typeof a === "function" ? a : b;
    const options = typeof a === "function" ? {} : a;
    const mode = options?.mode ?? "exclusive";
    note("lock:request", { name, mode });
    const wrapped = (/** @type {Lock | null} */ lock) => {
      note("lock:grant", { name, mode, granted: Boolean(lock) });
      return callback(lock);
    };
    return typeof a === "function" ? request.call(this, name, wrapped) : request.call(this, name, a, wrapped);
  };
  new MutationObserver(records => {
    for (const r of records)
      if (r.attributeName === "data-screen") note("screen", /** @type {HTMLElement} */ (r.target).dataset.screen);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-screen"] });
}

const WRITE = /^(ls|ss):|^idb:(put|add|delete|clear|created|deleteDatabase)$/;

async function context(t) {
  const ctx = await env.browser.newContext({
    acceptDownloads: true,
    locale: "ko-KR",
    viewport: { width: 1280, height: 800 },
  });
  t.after(() => ctx.close());
  return ctx;
}

async function lab(ctx) {
  const page = await ctx.newPage();
  await page.goto(env.origin + LAB_PATH);
  return page;
}

/** 실제 D4 산출물을 연다(계측만 먼저 심는다) */
async function openD4(ctx, { hash = "", errors = [] } = {}) {
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(probe);
  await page.goto(`${env.origin}/index.html${hash}`);
  return page;
}

const events = page => page.evaluate(() => /** @type {any} */ (window).__d4);
const writes = list => list.filter(e => WRITE.test(e.kind));
const firstScreen = (list, screen) => list.find(e => e.kind === "screen" && e.detail === screen);
const sudokuRaw = page =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter(k => k.startsWith("sudoku."))
        .sort()
        .map(k => [k, localStorage.getItem(k)])
    )
  );
const databases = page => page.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
const heldLeases = page =>
  page.evaluate(async name => (await navigator.locks.query()).held.filter(l => l.name === name).map(l => l.mode), LOCK);
/** 시험대 문서에서 전환 잠금을 배타로 쥔다(옛 방식 시작이 lease를 기다리게). 돌려준 함수로 놓는다 */
async function holdExclusive(labPage) {
  await labPage.evaluate(
    name =>
      new Promise(granted => {
        navigator.locks.request(name, { mode: "exclusive" }, () => {
          granted(undefined);
          return new Promise(release => {
            /** @type {any} */ (window).__release = release;
          });
        });
      }),
    LOCK
  );
  return () => labPage.evaluate(() => /** @type {any} */ (window).__release());
}
/** 이 산출물이 IDB를 생성 없이 읽는다(시험대에서 직접 원자료를 본다) */
const readDb = page =>
  page.evaluate(
    name =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onupgradeneeded = () => request.transaction?.abort();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("save", "readonly");
          const store = tx.objectStore("save");
          const keys = store.getAllKeys();
          const head = store.get("head");
          const source = store.get("migration-source");
          tx.oncomplete = () => {
            db.close();
            resolve({ keys: keys.result.map(String), head: head.result, source: source.result });
          };
        };
      }),
    SAVE_DB
  );
const enterDigit = async (page, digit = "5") => {
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press(digit);
};
const download = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), click()]);
  assert.equal(await file.failure(), null);
  return fs.readFileSync(await file.path(), "utf8");
};
const openRecords = async page => {
  if (await page.locator('body[data-screen="play"]').count()) await page.locator("#go-home").click();
  await page.locator("#open-records").click();
};
const closeRecords = page => page.locator("#records-close").click();
const evidence = (t, name, data) => t.diagnostic(`D4-EVIDENCE ${JSON.stringify({ name, ...data })}`);

// ───────── 정상 시작: 옛 방식(legacy) ─────────

test("legacy: 판정 전 쓰기 0, lease 하나로 실제 main 조립, 10초 뒤에도 저장, pagehide 뒤 모든 쓰기 거절", async t => {
  const ctx = await context(t);
  const errors = [];
  const page = await openD4(ctx, { errors });
  await page.locator("#mode-list .menu-row").first().waitFor();
  const start = await events(page);
  const menu = firstScreen(start, "menu");
  assert.ok(menu, "첫 화면으로 넘어갔다");
  assert.equal(firstScreen(start, "starting")?.at <= menu.at, true, "시작 확인 화면이 먼저다");
  // 판정 완료(첫 화면) 전 저장 쓰기 0. IDB는 생성 없는 탐색만(upgrade가 중단되고 DB가 남지 않는다)
  const beforeMenu = start.filter(e => e.at <= menu.at);
  assert.deepEqual(writes(beforeMenu), []);
  assert.ok(
    beforeMenu.some(e => e.kind === "idb:open"),
    "생성 없는 probe는 연다"
  );
  assert.equal(
    beforeMenu.filter(e => e.kind === "idb:upgrade").length,
    beforeMenu.filter(e => e.kind === "idb:upgrade-aborted").length
  );
  assert.deepEqual(await databases(page), []);
  // 공유 lease 하나(이 문서), 배타 없음
  const leaseRequest = start.find(e => e.kind === "lock:request" && e.detail.name === LOCK);
  const leaseGrant = start.find(e => e.kind === "lock:grant" && e.detail.name === LOCK);
  assert.equal(leaseRequest.detail.mode, "shared");
  assert.equal(leaseGrant.detail.granted, true);
  assert.deepEqual(await heldLeases(page), ["shared"]);
  // 첫 화면 직후(1초) 동안의 시작 쓰기도 기록한다(옛 방식은 v3 판이 없으면 0)
  await page.waitForTimeout(1000);
  const settled = await events(page);
  evidence(t, "legacy-start", {
    leaseWaitMs: leaseGrant.at - leaseRequest.at,
    firstScreenMs: menu.at,
    writesBeforeFirstScreen: writes(beforeMenu).length,
    writesFirstSecondAfter: writes(settled.filter(e => e.at > menu.at)).map(e => `${e.kind} ${e.detail}`),
    idbOpensBeforeFirstScreen: beforeMenu.filter(e => e.kind === "idb:open").length,
  });

  // 실제 게임: 같은 store(lease 있는)로 localStorage에 저장한다
  await openPuzzle(page, 4242, "easy");
  await enterDigit(page, "5");
  await page.waitForFunction(() => localStorage.getItem("sudoku.current") !== null);
  // 시작 제한(10초)보다 오래 지난 뒤에도 lease와 쓰기 권한이 그대로다
  await page.waitForTimeout(START_LIMIT_MS + 500);
  assert.deepEqual(await heldLeases(page), ["shared"]);
  const before = await page.evaluate(() => localStorage.getItem("sudoku.current"));
  await enterDigit(page, "6");
  await page.waitForFunction(old => localStorage.getItem("sudoku.current") !== old, before);
  assert.equal(await page.locator("#save-alert").evaluate(b => b.classList.contains("is-invisible")), true);

  // C1(legacy): capture pagehide가 lease를 먼저 거둔다 → main.js의 pagehide 저장과 그 뒤의 모든 쓰기가 거절된다.
  // 두 번째 store(lease 없는)가 있었다면 여기서 쓰기가 통과한다 — 소비자 전체가 같은 store임을 행동으로 확인한다
  const frozen = await page.evaluate(() => localStorage.getItem("sudoku.current"));
  const mark = (await events(page)).length;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await page.waitForFunction(async name => (await navigator.locks.query()).held.every(l => l.name !== name), LOCK);
  // main.js의 pagehide 저장(game.persist)이 거절돼 저장 실패로 알린다
  await page.locator("#save-alert:not(.is-invisible)").waitFor();
  await page.locator("#save-status[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#save-status[open]").waitFor({ state: "detached" });
  await page.keyboard.press("7"); // 선택된 칸에 다시 입력
  await page.locator("#go-home").click(); // 메뉴로 나가며 저장 시도
  await page.waitForTimeout(500);
  const late = (await events(page)).slice(mark).filter(e => e.kind.startsWith("ls:"));
  assert.deepEqual(late, [], "lease를 거둔 뒤 localStorage 쓰기 0");
  assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), frozen);
  assert.deepEqual(errors, []);
});

test("legacy: 공유 링크로 바로 판 생성(Worker), Worker 안에서는 저장 시작·화면 조립이 없다", async t => {
  const ctx = await context(t);
  const errors = [];
  const page = await openD4(ctx, { hash: "#puzzle=easy-4242", errors });
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  // 주소의 링크는 소비됐다(takeLink) — 실제 main 조립 경로
  assert.equal(await page.evaluate(() => location.hash), "");
  await enterDigit(page, "5");
  await page.waitForFunction(() => localStorage.getItem("sudoku.current") !== null);
  // 생성 Worker는 같은 산출물 글로 떴다. 그 안에는 문서가 없고, 이 origin의 전환 잠금은 페이지의 공유 lease 하나뿐이다
  const workers = page.workers();
  assert.ok(workers.length >= 1, "생성 Worker가 있다");
  for (const worker of workers) assert.equal(await worker.evaluate(() => typeof document), "undefined");
  const locks = await page.evaluate(async name => {
    const q = await navigator.locks.query();
    return { held: q.held.filter(l => l.name === name).length, pending: q.pending.filter(l => l.name === name).length };
  }, LOCK);
  assert.deepEqual(locks, { held: 1, pending: 0 });
  assert.deepEqual(await databases(page), []);
  assert.deepEqual(errors, []);
});

// ───────── 읽기 전용 보류(hold) ─────────

/** 보류 화면 공통 단언: 일반 앱 조립 0, 첫 화면·게임 화면·머리글 명령에 닿지 않는다 */
async function assertHoldScreen(page) {
  await page.locator('body[data-screen="hold"]').waitFor();
  assert.equal(await page.locator("#mode-list .menu-row").count(), 0, "main.js를 조립하지 않았다(첫 화면 목록 없음)");
  for (const id of ["menu", "stage", "open-settings", "open-help", "share-game", "open-game-menu"])
    assert.equal(await page.locator(`#${id}`).isVisible(), false, id);
  assert.equal(await page.locator("#go-home").evaluate(b => /** @type {HTMLElement} */ (b).inert), true);
  assert.equal(await page.locator("#start-panel").isVisible(), true);
  // 키보드: Tab으로 닿는 것은 저장 상태 버튼과 패널 버튼뿐이다
  const reached = new Set();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    reached.add(await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
  }
  for (const id of reached) assert.ok(["save-alert", "start-status", "BODY"].includes(id), `Tab 도달: ${id}`);
  assert.ok(reached.has("start-status"));
  // 판 단축키·Esc가 아무것도 열지 않는다
  for (const key of ["Escape", "h", "1", "n"]) await page.keyboard.press(key);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
}

test("hold(marker만 있음): 일반 조립 0, 쓰기 0(LS·sessionStorage·IDB 생성), 링크 미실행, 복구 파일 받기와 다시 열기만", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "hold-source" };
  await labPage.evaluate(
    ([marker, game]) => {
      localStorage.setItem(marker, JSON.stringify({ format: 1, epoch: "hold-epoch" }));
      localStorage.setItem("sudoku.current", JSON.stringify(game));
    },
    [MARKER, game]
  );
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openD4(ctx, { hash: "#puzzle=easy-4242", errors });
  await assertHoldScreen(page);
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "startup-evidence");
  assert.match(await page.locator("#start-panel").innerText(), /서로 다른 저장 자료/);
  // 공유 링크는 실행하지도 지우지도 않는다(주소에 남고 sessionStorage에 옮기지 않는다)
  assert.equal(await page.evaluate(() => location.hash), "#puzzle=easy-4242");
  assert.equal(await page.evaluate(() => sessionStorage.length), 0);

  // 출처별 복구 자료를 담은 읽기 전용 파일
  await page.locator("#start-status").click();
  await page.locator("#save-status[open]").waitFor();
  // 서로 다른 자료(mismatch)의 보류는 D3 정책대로 다시 열기를 내지 않는다(같은 판정이 되풀이될 뿐이다). 시간 초과·접근 불가는 낸다(아래)
  assert.equal(await page.locator("#save-status-reload").count(), 0);
  for (const id of ["save-status-retry", "save-status-takeover", "save-status-backup"])
    assert.equal(await page.locator(`#${id}`).count(), 0, id);
  const text = await download(page, () => page.locator("#save-status-recovery").click());
  assert.ok(readRecoveryFile(text), "복구 파일 형식");
  const recovery = JSON.parse(text);
  assert.equal(recovery.legacy.status, "read");
  assert.equal(recovery.marker.status, "read");
  assert.equal(recovery.observedHead.status, "absent");

  const list = await events(page);
  assert.deepEqual(writes(list), [], "LS·sessionStorage·IDB 영속 쓰기와 DB 생성 0");
  assert.equal(list.filter(e => e.kind === "lock:request").length, 0, "옛 방식 후보가 아니라 lease를 요청하지 않는다");
  assert.deepEqual(await databases(page), []);
  assert.deepEqual(await sudokuRaw(labPage), raw, "저장 원문 그대로");
  evidence(t, "hold-marker-only", {
    idbOpens: list.filter(e => e.kind === "idb:open").length,
    idbCreated: list.filter(e => e.kind === "idb:created").length,
    writes: writes(list).length,
  });
  assert.deepEqual(errors, []);
});

test("hold(IDB 열기 거부): 파일 만들기 실패·부분 복구 자료에서도 보류와 쓰기 0이 유지된다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  await labPage.evaluate(m => localStorage.setItem(m, JSON.stringify({ format: 1, epoch: "denied-epoch" })), MARKER);
  const page = await ctx.newPage();
  await page.addInitScript(probe);
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const create = URL.createObjectURL;
    /** @type {any} */ (window).__failDownload = true;
    URL.createObjectURL = function (...args) {
      if (/** @type {any} */ (window).__failDownload) throw new Error("blocked");
      return create.apply(this, args);
    };
  });
  await page.goto(`${env.origin}/index.html`);
  await assertHoldScreen(page);
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "startup-evidence");
  await page.locator("#start-status").click();
  await page.locator("#save-status-recovery").click();
  await page.locator("#save-status-recovery-report").waitFor();
  assert.match(await page.locator("#save-status").innerText(), /파일로 내려받지 못했어요/);
  assert.equal(await page.locator("#save-status-reload").count(), 1, "접근 불가 보류는 다시 열기를 낸다");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
  // 같은 창에서 다시 받기: IDB를 읽지 못한 부분 자료지만 파일은 받는다
  await page.evaluate(() => {
    /** @type {any} */ (window).__failDownload = false;
  });
  const text = await download(page, () => page.locator("#save-status-recovery").click());
  const recovery = JSON.parse(text);
  assert.equal(recovery.legacy.status, "read");
  assert.notEqual(recovery.observedHead.status, "read", "IDB는 읽지 못했다(부분 자료)");
  assert.deepEqual(writes(await events(page)), []);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
  // 시작 판정의 보류는 이 문서에 둔 진행이 없어 그대로 바로 다시 연다(확인 안내는 조립이 멈춘 보류에만)
  await Promise.all([page.waitForEvent("load"), page.locator("#save-status-reload").click()]);
  await assertHoldScreen(page);
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "startup-evidence");
});

// 디자인 시스템 검사와 같은 기준(tests/browser/layout.test.mjs): 가로 넘침 없음, 보이는 버튼의 내용이 턱을 뺀 면의 가운데 1px 안
const layoutProblems = page =>
  page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > window.innerWidth)
      problems.push(`가로 넘침 ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    for (const b of document.querySelectorAll(".btn")) {
      const box = b.getBoundingClientRect();
      if (!box.width || getComputedStyle(b).visibility === "hidden") continue;
      if (box.right > window.innerWidth + 0.5 || box.left < -0.5) problems.push(`화면 밖 버튼 ${b.id}`);
      if (b.scrollWidth > b.clientWidth + 1) problems.push(`내용이 넘침 ${b.id}`);
      const kids = [...b.children].filter(k => getComputedStyle(k).display !== "none");
      if (!kids.length) continue;
      const top = Math.min(...kids.map(k => k.getBoundingClientRect().top));
      const bottom = Math.max(...kids.map(k => k.getBoundingClientRect().bottom));
      const ledge = b.classList.contains("btn-ghost") ? 0 : 3;
      const face = (box.top + box.bottom - ledge) / 2;
      if (Math.abs((top + bottom) / 2 - face) > 1)
        problems.push(`가운데 어긋남 ${b.id}: ${((top + bottom) / 2 - face).toFixed(2)}px`);
    }
    return problems;
  });

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
])
  test(`hold 화면 ${viewport.width}px: 가로 넘침 없음, 버튼 가운데 맞춤, 머리글 자리는 첫 화면과 같다`, async t => {
    const ctx = await env.browser.newContext({ viewport, locale: "ko-KR" });
    t.after(() => ctx.close());
    const normal = await openD4(ctx);
    await normal.locator("#mode-list .menu-row").first().waitFor();
    const header = await normal.locator(".app-header").boundingBox();
    await normal.close();
    const labPage = await lab(ctx);
    await labPage.evaluate(m => localStorage.setItem(m, JSON.stringify({ format: 1, epoch: "layout" })), MARKER);
    const page = await openD4(ctx);
    await page.locator('body[data-screen="hold"]').waitFor();
    assert.deepEqual(await page.locator(".app-header").boundingBox(), header);
    assert.deepEqual(await layoutProblems(page), []);
    await page.locator("#start-status").click();
    await page.locator("#save-status[open]").waitFor();
    assert.deepEqual(await layoutProblems(page), []);
  });

// ───────── 시작 제한·취소·늦은 결과 ─────────

test("시작 제한: lease를 못 얻으면 10초에 보류, 그 뒤 lease가 풀려도 조립·lease 획득 없음, 복구 파일은 받을 수 있다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const release = await holdExclusive(labPage);
  const page = await openD4(ctx);
  await page.locator('body[data-screen="starting"]').waitFor();
  assert.match(await page.locator("#start-panel").innerText(), /확인하는 중/);
  assert.equal(await page.locator("#menu").isVisible(), false);
  assert.equal(await page.locator("#mode-list .menu-row").count(), 0);
  await page.locator('body[data-screen="hold"]').waitFor({ timeout: START_LIMIT_MS + 5000 });
  const list = await events(page);
  const holdAt = firstScreen(list, "hold").at;
  // 타이머는 시작 확인 화면을 거는 같은 동기 구간에서 시작한다 → 그 시각부터 잰다
  const startAt = firstScreen(list, "starting").at;
  const request = list.find(e => e.kind === "lock:request" && e.detail.name === LOCK);
  assert.ok(request, "옛 방식 lease를 요청했다");
  assert.ok(holdAt - startAt >= START_LIMIT_MS - 20, `제한 전에 보류하지 않는다(${holdAt - startAt}ms)`);
  assert.ok(holdAt - startAt < START_LIMIT_MS + 2000, `제한을 넘겨 기다리지 않는다(${holdAt - startAt}ms)`);
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "timeout");
  assert.match(await page.locator("#start-panel").innerText(), /시작을 마치지 못했어요/);
  await assertHoldScreen(page);
  // lease가 풀려도 늦은 결과가 앱을 조립하거나 lease를 쥐지 않는다(자동 재획득·fallback 없음)
  await release();
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
  assert.equal(await page.locator("#mode-list .menu-row").count(), 0);
  assert.deepEqual(await heldLeases(page), []);
  assert.equal((await events(page)).filter(e => e.kind === "lock:grant" && e.detail.name === LOCK).length, 0);
  // 시간 제한으로 abort된 signal이 복구 파일 받기를 막지 않는다
  await page.locator("#start-status").click();
  const text = await download(page, () => page.locator("#save-status-recovery").click());
  assert.equal(JSON.parse(text).legacy.status, "read");
  assert.deepEqual(writes(await events(page)), []);
  evidence(t, "timeout", {
    limitMs: START_LIMIT_MS,
    holdAfterStartingMs: holdAt - startAt,
    leaseRequestAfterStartingMs: request.at - startAt,
  });
});

test("판정 중 pagehide: 시작을 취소하고 lease를 쥐지 않으며 늦은 결과로 조립하지 않는다(취소와 시간 초과를 구분)", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const release = await holdExclusive(labPage);
  const page = await openD4(ctx);
  await page.locator('body[data-screen="starting"]').waitFor();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await page.locator('body[data-screen="hold"]').waitFor({ timeout: 3000 });
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "cancelled");
  await release();
  await page.waitForTimeout(START_LIMIT_MS + 500); // 시작 제한이 지나도 다른 판정으로 바뀌지 않는다(타이머 해제)
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), "cancelled");
  assert.equal(await page.locator("#mode-list .menu-row").count(), 0);
  assert.deepEqual(await heldLeases(page), []);
  assert.deepEqual(writes(await events(page)), []);
});

// ───────── 실제 전환 → 새 문서의 IDB 시작 ─────────

/** 옛 방식 시작에서 실제 전환 UI로 IDB로 바꾸고, 다시 열기로 새 문서를 연다 */
async function switchToIdb(page) {
  await openRecords(page);
  await page.locator("#backup-switch").click();
  await page.locator("#save-switch[open]").waitFor();
  const source = await download(page, () => page.locator("#save-switch-export").click());
  await page.locator("#save-switch-kept").check({ force: true });
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-result").waitFor();
  assert.match(await page.locator("#save-switch-result").innerText(), /저장 방식을 바꿨어요/);
  await Promise.all([page.waitForEvent("load"), page.locator("#save-switch-reload").click()]);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return JSON.parse(source);
}

const backupData = async page => {
  await openRecords(page);
  const file = JSON.parse(await download(page, () => page.locator("#backup-export").click()));
  await closeRecords(page);
  return file;
};

test("D4-5 혼합 원문: v3 보존본·v4 판·퀴즈·연습·기록·손상 단계는 실제 전환과 재열기 후에도 같다", async t => {
  const ctx = await context(t);
  const observer = await lab(ctx);
  const old = JSON.parse(fs.readFileSync(new URL("../fixtures/storage-v3.json", import.meta.url), "utf8")).profiles
    .normal;
  const mixed = {
    ...old,
    "sudoku.current": JSON.stringify({ ...serializeGame(createGame(42, "easy")), attemptId: "d4-5" }),
    "sudoku.quiz": JSON.stringify(newSession("d4-5-quiz", "basic", 4242)),
    "sudoku.tutorial.full-house": " {broken: 한글 ",
  };
  await observer.evaluate(raw => {
    for (const [key, value] of Object.entries(raw)) localStorage.setItem(key, value);
  }, mixed);
  const page = await openD4(ctx);
  await page.locator("#continue-game").waitFor();
  const before = await backupData(page);
  const ls = await sudokuRaw(observer);
  assert.ok(ls["sudoku.legacy.v3"]);
  for (const [key, value] of Object.entries(mixed)) assert.equal(ls[key], value, key);
  const source = await switchToIdb(page);
  // UI-only preference stays in LS, outside gameKey (activation blueprint §3.1).
  const { "sudoku.techniqueTier": preference, ...migrationRaw } = ls;
  assert.equal(preference, old["sudoku.techniqueTier"]);
  assert.deepEqual(source.raw, migrationRaw);
  const disk = await readDb(observer);
  assert.deepEqual(disk.source.raw, migrationRaw);
  const { "sudoku.rev": rev, ...gameRaw } = migrationRaw;
  assert.deepEqual(disk.head.raw, gameRaw);
  const retained = {
    ...ls,
    [MARKER]: JSON.stringify({ format: 1, epoch: disk.head.epoch }),
    "sudoku.saveTransition": JSON.stringify({ format: 1, epoch: disk.head.epoch }),
  };
  for (let i = 0; i < 2; i++) {
    if (i) await page.reload();
    await page.locator("#continue-game").waitFor();
    const backup = await backupData(page);
    // snapshotBackup stores corrupt JSON verbatim in the IDB export. Compare the entire file data,
    // including this extra row that the LS export omits. Both source copies must keep the original.
    assert.equal(before.data["sudoku.unreadable"], undefined);
    assert.deepEqual(backup.data, {
      ...before.data,
      "sudoku.unreadable": [
        { key: "sudoku.tutorial.full-house", text: mixed["sudoku.tutorial.full-house"], reason: "json" },
      ],
    });
    assert.deepEqual(await sudokuRaw(observer), retained);
    const latest = await readDb(observer);
    assert.deepEqual(latest.source, disk.source);
    assert.deepEqual(latest.head, disk.head);
  }
  evidence(t, "mixed-reopen", {
    lsKeys: Object.keys(ls).sort(),
    sourceKeys: Object.keys(source.raw).sort(),
    rev: !!rev,
    headRev: disk.head.rev,
    backupVersion: before.version,
    reopens: 2,
    extraIdbBackupRow: "sudoku.unreadable (tutorial.full-house, json)",
  });
});

test("전환: legacy 시작 → 실제 전환 UI → 새 문서가 IDB 권위로 시작·저장, 원문·marker·source·head 대조와 데이터 동등성", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "d4-switch" };
  await labPage.evaluate(game => {
    localStorage.setItem("sudoku.current", JSON.stringify(game));
    localStorage.setItem("sudoku.favorites", "[ ]\n"); // K5: 정규화되지 않은 원문
    localStorage.setItem("sudoku.settings", JSON.stringify({ scheme: "light" }));
  }, game);
  const errors = [];
  const page = await openD4(ctx, { errors });
  await page.locator("#continue-game").waitFor();
  assert.deepEqual(await heldLeases(page), ["shared"]);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.scheme), "light");
  const legacyBackup = await backupData(page);
  const rawBefore = await sudokuRaw(labPage);

  const source = await switchToIdb(page);
  // 새 문서(같은 탭의 다시 열기)의 실제 시작 판정: IDB. 옛 문서의 lease는 남지 않았다
  assert.deepEqual(await heldLeases(page), []);
  assert.deepEqual(await databases(page), [SAVE_DB]);
  const marker = JSON.parse(await labPage.evaluate(m => localStorage.getItem(m), MARKER));
  const db = await readDb(labPage);
  assert.equal(db.head.epoch, marker.epoch);
  assert.equal(db.source.epoch, marker.epoch);
  assert.deepEqual(db.source.raw, source.raw, "DB의 이동 원본 = 받은 원본 파일");
  const { [MARKER]: added, "sudoku.saveTransition": guard, ...rawAfter } = await sudokuRaw(labPage);
  assert.equal(added, JSON.stringify(marker));
  assert.equal(guard, JSON.stringify(marker), "R2: 같은 epoch의 전환 증거 G가 남는다");
  assert.deepEqual(rawAfter, rawBefore, "옛 원문은 그대로(marker와 G만 늘었다)");
  assert.equal(rawAfter["sudoku.favorites"], "[ ]\n");

  // 시작 쓰기 계측(Q6): 판정 전 0, 첫 화면 뒤 preserveLegacySaves의 intent prepare·noop만, head 변화 없음
  const list = await events(page);
  const menu = firstScreen(list, "menu");
  assert.deepEqual(writes(list.filter(e => e.at <= menu.at)), [], "판정 완료(첫 화면) 전 쓰기 0");
  await page.waitForTimeout(1000);
  const startup = writes(await events(page));
  const headAfterStart = (await readDb(labPage)).head;
  const count = (kind, state) =>
    startup.filter(e => e.kind === kind && (state === undefined || e.detail.state === state));
  evidence(t, "idb-start", {
    firstScreenMs: menu.at,
    writesBeforeFirstScreen: 0,
    prepare: count("idb:put", "pending").length,
    commit: count("idb:put", "committed").length,
    noop: count("idb:put", "noop").length,
    headPut: startup.filter(e => e.kind === "idb:put" && e.detail.key === "head").length,
    lsWrites: startup.filter(e => e.kind.startsWith("ls:")).length,
    ssWrites: startup.filter(e => e.kind.startsWith("ss:")).length,
    headRevBefore: db.head.rev,
    headRevAfter: headAfterStart.rev,
    headChanged: JSON.stringify(headAfterStart) !== JSON.stringify(db.head),
  });
  assert.equal(startup.filter(e => e.kind.startsWith("ls:") || e.kind.startsWith("ss:")).length, 0);
  assert.equal(startup.filter(e => e.kind === "idb:created").length, 0);
  assert.deepEqual(headAfterStart, db.head, "시작만으로는 저장된 데이터가 바뀌지 않는다");

  // 데이터 동등성: 같은 설정·판·즐겨찾기가 보이고, 일반 백업(v2)의 내용이 전환 전과 같다
  assert.equal(await page.evaluate(() => document.documentElement.dataset.scheme), "light");
  const idbBackup = await backupData(page);
  assert.equal(idbBackup.version, 2);
  assert.deepEqual(idbBackup.data, legacyBackup.data);

  // 실제 게임 저장은 IDB head로 가고 localStorage는 그대로다. 10초 뒤에도 같다(정상 시작한 연결은 제한과 무관)
  await page.locator("#continue-game").click();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  await enterDigit(page, "5");
  await page.waitForFunction(
    rev =>
      /** @type {any} */ (window).__d4.some(
        e => e.kind === "idb:put" && e.detail.key === "head" && e.detail.rev?.n > rev
      ),
    db.head.rev.n
  );
  await page.waitForTimeout(START_LIMIT_MS + 500);
  const revBefore = (await readDb(labPage)).head.rev.n;
  await enterDigit(page, "6");
  await page.waitForFunction(
    async ([name, rev]) => {
      const head = await new Promise(resolve => {
        const r = indexedDB.open(name);
        r.onsuccess = () => {
          const tx = r.result.transaction("save", "readonly");
          const g = tx.objectStore("save").get("head");
          tx.oncomplete = () => {
            r.result.close();
            resolve(g.result);
          };
        };
      });
      return /** @type {any} */ (head).rev.n > rev;
    },
    [SAVE_DB, revBefore]
  );
  assert.equal(await page.locator("#save-alert").evaluate(b => b.classList.contains("is-invisible")), true);
  const { [MARKER]: _m, "sudoku.saveTransition": _g, ...rawPlayed } = await sudokuRaw(labPage);
  assert.deepEqual(rawPlayed, rawBefore, "IDB 문서는 옛 원문을 쓰지 않는다");

  // C1(idb): BFCache로 들어가는 persisted pagehide 뒤에는 재검증 전 head 쓰기 0. 같은 pagehide의 main.js 저장(game.persist)과
  // 그 뒤 키 입력이 쓰기 시도다(판은 일시정지로 가려질 수 있어 선택된 칸에 키만 보낸다)
  const mark = (await events(page)).length;
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await page.keyboard.press("7");
  await page.waitForTimeout(800);
  const after = (await events(page)).slice(mark).filter(e => e.kind.startsWith("idb:put"));
  evidence(t, "idb-persisted-pagehide", { putsAfter: after.map(e => `${e.detail.key}:${e.detail.state ?? ""}`) });
  assert.deepEqual(
    after.filter(e => e.detail.key === "head"),
    [],
    "재검증 전 head 쓰기 0"
  );
  assert.deepEqual(errors, []);
});

test("전환 뒤 IDB 문서: 일반 백업 v2·v1 가져오기와 다시 시작이 같은 내용을 돌려준다(옛 원문 불변)", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(7, "medium")), attemptId: "d4-backup" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const page = await openD4(ctx);
  await page.locator("#continue-game").waitFor();
  await switchToIdb(page);
  const rawBefore = await sudokuRaw(labPage);
  const original = await backupData(page);

  for (const version of [2, 1]) {
    // 판을 하나 새로 열어 내용을 바꾼 뒤(IDB에 저장), 앞서 받은 백업으로 되돌린다
    await openPuzzle(page, 900 + version, "easy");
    await enterDigit(page, "5");
    await page.waitForTimeout(300);
    const file = { ...original, version };
    await openRecords(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    await page.waitForFunction(
      () => !(/** @type {HTMLButtonElement} */ (document.querySelector("#backup-restore"))?.disabled)
    );
    await page.locator("#backup-restore").click();
    await Promise.all([page.waitForEvent("load"), page.locator("#backup-restore").click()]);
    await page.locator("#mode-list .menu-row").first().waitFor();
    assert.deepEqual(await databases(page), [SAVE_DB]);
    assert.deepEqual((await backupData(page)).data, original.data, `v${version} 복원 뒤 같은 내용`);
  }
  assert.deepEqual(await sudokuRaw(labPage), rawBefore, "IDB 문서의 복원은 옛 원문을 바꾸지 않는다");
});

// ───────── 조립 실패(P1-8): 판정은 끝났지만 main.js 조립이 중간에 멈춘 문서 ─────────

/**
 * 장애 주입(시험이 addInitScript로만 심는다 — 산출물에는 시험 전역·분기가 없다). 시작 판정이 끝나 main.js로 넘기는 순간(첫 "menu")부터
 * 겨누고, 그 뒤 처음 맞는 브라우저 호출 하나를 한 번만 실패시킨다:
 * - freeze: Object.freeze — main.js만 쓰는 모듈의 초기화(본문보다 먼저 평가된다) → 인계를 받기 전(before-main)
 * - narrow: matchMedia("(max-width: 680px)") — 판 화면을 단 뒤, 저장 상태 창 전 → 세션 뒤(after-session)
 * - storage: window.addEventListener("storage") — 저장 상태 창을 단 바로 뒤
 * - manifest: document.querySelector('link[rel="manifest"]') — 링크 처리·hashchange·뒤로 가기까지 모두 건 맨 끝(서비스 워커 확인)
 * 실패 지점은 계측 목록에 "fault"로 남긴다(그 뒤 쓰기는 실패 뒤의 것이다). 저장 상태 창이 열리는 것(showModal)과 화면 읽기 알림
 * (#sr-status)도 함께 적는다 — 물린 옛 창이 잠깐이라도 열리거나 알리면 드러난다
 */
function fault(/** @type {string} */ at) {
  // 장애는 첫 문서에만: 다시 열어 시작한 새 문서는 깨끗하게 시작한다(window.name은 같은 탭의 다음 문서로 이어지고, 저장소 쓰기가 아니다)
  if (window.name === "d4-faulted") return;
  let armed = false;
  let fired = false;
  const fire = (/** @type {string} */ what) => {
    fired = true;
    window.name = "d4-faulted";
    /** @type {any} */ (window).__d4?.push({ kind: "fault", detail: what, at: -1 });
    throw new Error(`injected fault: ${what}`);
  };
  new MutationObserver(records => {
    for (const r of records)
      if (/** @type {HTMLElement} */ (r.target).dataset.screen === "menu" && !fired) armed = true;
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-screen"] });
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    /** @type {any} */ (window).__d4?.push({ kind: "modal", detail: this.id, at: -1 });
    return showModal.call(this);
  };
  // 알림은 쓰는 순간에 적는다(MutationObserver는 늦게 전해져 실패 전 알림이 실패 뒤로 섞인다)
  const text = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(Node.prototype, "textContent"));
  Object.defineProperty(Node.prototype, "textContent", {
    ...text,
    set(value) {
      if (/** @type {Element} */ (this).id === "sr-status")
        /** @type {any} */ (window).__d4?.push({ kind: "announce", detail: String(value), at: -1 });
      text.set?.call(this, value);
    },
  });
  // 저장 상태 표시(#save-alert)에 걸린 클릭 처리 = 각 저장 상태 창의 open. 물린 옛 창의 open을 시험이 늦게 직접 부르는 데 쓴다(시험 쪽 계측)
  /** @type {EventListener[]} */
  const openers = [];
  /** @type {any} */ (window).__statusOpeners = openers;
  const listen = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, ...rest) {
    if (type === "click" && /** @type {Element} */ (this).id === "save-alert" && typeof listener === "function")
      openers.push(listener);
    return listen.call(this, type, listener, ...rest);
  };
  if (at === "freeze") {
    const freeze = Object.freeze;
    Object.freeze = /** @type {any} */ (o => (armed && !fired ? fire("freeze") : freeze(o)));
  } else if (at === "narrow") {
    const match = window.matchMedia;
    window.matchMedia = q => (armed && !fired && q === "(max-width: 680px)" ? fire("narrow") : match.call(window, q));
  } else if (at === "status-build") {
    // 저장 상태 창을 만드는 도중에 멈춘다: 표시 버튼·저장소 구독을 건 뒤의 첫 표시가 새 방식의 이탈 경고 판단으로 진행 요약
    // (session.reopenRisk)을 처음 읽는 순간 — 그 요약의 직렬화만 한 번 실패시킨다
    const stringify = JSON.stringify;
    JSON.stringify = /** @type {any} */ (
      function (/** @type {any} */ value, /** @type {any[]} */ ...rest) {
        if (armed && !fired && value && typeof value === "object" && "pendingJobs" in value) fire("status-build");
        return stringify.call(JSON, value, ...rest);
      }
    );
  } else if (at === "manifest") {
    const query = Document.prototype.querySelector;
    Document.prototype.querySelector = function (selector) {
      if (armed && !fired && selector === 'link[rel="manifest"]') fire("manifest");
      return query.call(this, selector);
    };
  } else {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, ...rest) {
      if (armed && !fired && this === window && type === at) fire(at);
      return add.call(this, type, ...rest);
    };
  }
}

/**
 * 첫 화면 뒤 처음 시작되는 IDB 쓰기 트랜잭션(세션이 받은 시작 작업의 intent 기록) 하나의 완료 알림을 엔진에 늦게 전한다.
 * window.__releaseCommit()을 부르면 전한다. 끝까지 부르지 않으면 엔진의 시간 제한이 그 작업을 결과 불명으로 만든다(트랜잭션은 이미 끝나
 * abort가 거절된다). 엔진의 abort 시도는 "idb:abort-call"로 적는다
 */
function holdCommit() {
  if (window.name === "d4-faulted") return;
  let armed = false;
  let held = false;
  new MutationObserver(records => {
    for (const r of records) if (/** @type {HTMLElement} */ (r.target).dataset.screen === "menu") armed = true;
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-screen"] });
  /** @type {(() => void)[]} */
  const queue = [];
  let released = false;
  /** @type {any} */ (window).__releaseCommit = () => {
    released = true;
    for (const run of queue.splice(0)) run();
  };
  const abort = IDBTransaction.prototype.abort;
  IDBTransaction.prototype.abort = function () {
    /** @type {any} */ (window).__d4?.push({ kind: "idb:abort-call", detail: null, at: -1 });
    return abort.call(this);
  };
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    if (!armed || held || args[1] !== "readwrite") return tx;
    held = true;
    /** @type {((this: IDBTransaction, ev: Event) => unknown) | null} */
    let handler = null;
    Object.defineProperty(tx, "oncomplete", {
      configurable: true,
      get: () => handler,
      set: fn => {
        handler = fn;
      },
    });
    tx.addEventListener("complete", event => {
      const run = () => handler?.call(tx, event);
      if (released) run();
      else queue.push(run);
    });
    return tx;
  };
}

/** 장애를 심고 실제 D4 산출물을 연다 */
async function openFaulted(ctx, at, { hash = "", errors = [], scripts = [] } = {}) {
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(probe);
  await page.addInitScript(fault, at);
  for (const script of scripts) await page.addInitScript(script);
  await page.goto(`${env.origin}/index.html${hash}`);
  return page;
}

const ASSEMBLY_TITLE = /앱을 여는 중에 멈췄어요/;
const OLD_ACTIONS = ["save-status-retry", "save-status-takeover", "save-status-backup", "save-status-recheck"];

/**
 * 조립이 멈춘 문서의 공통 단언: 같은 보류 화면(원인 assembly, 멈춘 곳 기록), 저장 상태 창 한 벌, 옛 앱으로 들어가는 길(키·공유 링크·
 * 뒤로 가기)이 닫혔다. 돌려준 값은 실패 지점(fault) 뒤의 계측이다
 */
async function assertHalted(page, where) {
  await page.locator('body[data-screen="hold"]').waitFor();
  await page.waitForTimeout(300);
  // 물린 옛 창은 실패 뒤 한 번도 열리거나 알리지 않았다(알림은 조립 실패 안내뿐)
  const early = await events(page);
  const since = early.slice(early.findIndex(e => e.kind === "fault"));
  assert.deepEqual(
    since.filter(e => e.kind === "modal"),
    [],
    "실패 뒤 저절로 열린 창 없음"
  );
  for (const a of since.filter(e => e.kind === "announce"))
    assert.match(a.detail, /^$|앱을 여는 중에 멈췄어요/, `실패 뒤 알림: ${a.detail}`);
  assert.equal(await page.locator("#start-panel").getAttribute("data-hold-reason"), `assembly-${where}`);
  assert.equal(await page.evaluate(() => document.body.dataset.halted), where);
  assert.match(await page.locator("#start-panel").innerText(), ASSEMBLY_TITLE);
  for (const id of ["menu", "stage", "open-settings", "open-help", "share-game", "open-game-menu", "open-records"])
    assert.equal(await page.locator(`#${id}`).isVisible(), false, id);
  assert.equal(await page.locator("#go-home").evaluate(b => /** @type {HTMLElement} */ (b).inert), true);
  // 저장 상태 창은 한 벌: 요소 하나, 열면 조립 실패 안내와 복구·다시 열기뿐(옛 창의 다시 저장·인수·백업·재확인 없음)
  assert.equal(await page.locator("dialog#save-status").count(), 1);
  assert.equal(await page.locator("#save-alert").count(), 1);
  assert.equal(await page.locator("#save-status[open]").count(), 0, "옛 창이 스스로 열리지 않았다");
  await page.locator("#save-alert").click();
  await page.locator("#save-status[open]").waitFor();
  assert.match(await page.locator("#save-status").innerText(), ASSEMBLY_TITLE);
  for (const id of OLD_ACTIONS) assert.equal(await page.locator(`#${id}`).count(), 0, id);
  assert.equal(await page.locator("#save-status-recovery").count(), 1);
  assert.equal(await page.locator("#save-status-reload").count(), 1, "명시적인 다시 열기만(자동 reload 없음)");
  assert.equal(await page.locator("#save-status-reopen").count(), 0, "다시 열기는 확인 안내를 거친다");
  await page.keyboard.press("Escape");
  await page.locator("#save-status[open]").waitFor({ state: "detached" });
  // Tab으로 닿는 것은 저장 상태 버튼과 패널 버튼뿐
  const reached = new Set();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    reached.add(await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
  }
  for (const id of reached) assert.ok(["save-alert", "start-status", "BODY"].includes(id), `Tab 도달: ${id}`);
  // 판 키·단축키, 공유 링크(hashchange), 뒤로 가기(popstate)가 옛 앱을 다시 열지 않는다
  await page.evaluate(() => /** @type {any} */ (window.__sentinel = true));
  for (const key of ["1", "5", "ArrowRight", "h", "n", "z", "Escape"]) await page.keyboard.press(key);
  await page.evaluate(() => {
    location.hash = "#puzzle=easy-777";
  });
  await page.evaluate(() => {
    history.pushState(null, "", location.href);
    history.back();
  });
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => location.hash), "#puzzle=easy-777", "링크를 소비·실행하지 않았다");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
  assert.equal(await page.locator("#stage").isVisible(), false);
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).__sentinel), true, "자동 reload 없음");
  const list = await events(page);
  const at = list.findIndex(e => e.kind === "fault");
  assert.ok(at >= 0, "장애가 실제로 일어났다");
  return list.slice(at + 1);
}

/** 보류 화면의 복구 파일을 실제로 내려받아 형식으로 다시 읽는다 */
async function haltedRecovery(page) {
  await page.locator("#start-status").click();
  await page.locator("#save-status[open]").waitFor();
  const text = await download(page, () => page.locator("#save-status-recovery").click());
  assert.ok(readRecoveryFile(text), "복구 파일 형식");
  await page.keyboard.press("Escape");
  return JSON.parse(text);
}

test("조립 실패(인계 전): main.js 본문 전에 멈추면 같은 보류, 쓰기 0, lease 반납·재획득 없음, 메모리 없음으로 표시", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "halt-before" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "freeze", { errors });
  const after = await assertHalted(page, "before-main");
  assert.equal(await page.locator("#mode-list .menu-row").count(), 0, "첫 화면을 조립하지 않았다");
  assert.deepEqual(writes(after), [], "실패 뒤 LS·sessionStorage·IDB 쓰기 0");
  assert.deepEqual(await heldLeases(page), [], "lease를 놓았다");
  assert.equal(after.filter(e => e.kind === "lock:request" && e.detail.name === LOCK).length, 0, "다시 얻지 않는다");
  const recovery = await haltedRecovery(page);
  assert.equal(recovery.memory.status, "not-available", "세션이 없었다 — 메모리를 완전하다고 쓰지 않는다");
  assert.equal(recovery.legacy.status, "read");
  assert.deepEqual(await sudokuRaw(labPage), raw, "저장 원문 그대로");
  assert.deepEqual(await databases(page), []);
  assert.deepEqual(errors, [], "주입한 실패는 경계가 받았다(잡히지 않은 오류 없음)");
  evidence(t, "assembly-before-main", { writesAfter: writes(after).length, memory: recovery.memory.status });
});

test("조립 실패(세션 뒤): 세션을 닫고 lease를 반납, 키·링크·뒤로 가기가 판을 열지 않으며 복구 파일에 메모리를 담는다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "halt-session" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "narrow", { errors });
  const after = await assertHalted(page, "after-session");
  assert.deepEqual(writes(after), [], "실패 뒤 LS·sessionStorage·IDB 쓰기 0");
  assert.deepEqual(await heldLeases(page), []);
  assert.equal(after.filter(e => e.kind === "lock:request" && e.detail.name === LOCK).length, 0);
  const recovery = await haltedRecovery(page);
  assert.notEqual(recovery.memory.status, "not-available", "세션의 메모리를 담았다");
  assert.deepEqual(await sudokuRaw(labPage), raw, "저장 원문 그대로");
  assert.deepEqual(errors, [], "주입한 실패는 경계가 받았다(잡히지 않은 오류 없음)");
  evidence(t, "assembly-after-session", { writesAfter: writes(after).length, memory: recovery.memory.status });
});

test("조립 실패(저장 상태 창 뒤, IDB): 이미 받은 시작 intent는 제 결과로 끝나고 새 prepare·head 쓰기 0, 옛 창은 물러난다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(9, "easy")), attemptId: "halt-idb" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const switched = await openD4(ctx);
  await switched.locator("#continue-game").waitFor();
  await switchToIdb(switched);
  await switched.close();
  const rawBefore = await sudokuRaw(labPage);
  const dbBefore = await readDb(labPage);

  const errors = [];
  const page = await openFaulted(ctx, "storage", { errors });
  const settled = await assertHalted(page, "after-status");
  const idb = settled.filter(e => WRITE.test(e.kind) && e.kind.startsWith("idb:"));
  // 실패 전에 세션이 받은 시작 작업(preserveLegacySaves)은 실패 뒤에 제 결과로 정산된다: 같은 intent 하나의 prepare → noop → 정리.
  // 지우거나 성공(commit)으로 꾸민 것이 없고, head·다른 intent 쓰기는 없다
  const ids = new Set(idb.map(e => e.detail.id));
  assert.equal(ids.size, 1, "intent 하나(실패 전에 받은 작업)");
  assert.deepEqual(
    idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
    ["idb:put:intent:pending", "idb:put:intent:noop", "idb:delete:intent:"],
    "접수된 작업은 제 결과(noop)로 끝났다"
  );
  assert.equal(settled.filter(e => e.kind.startsWith("ls:") || e.kind.startsWith("ss:")).length, 0);
  // 실패 뒤 새 작업 시도(키·링크·뒤로 가기·pagehide)는 접수되지 않는다: 그 뒤 쓰기 0
  const mark = (await events(page)).length;
  await page.keyboard.press("5");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
  await page.waitForTimeout(800);
  assert.deepEqual(writes((await events(page)).slice(mark)), [], "실패 뒤 새 prepare·head put·LS 쓰기 0");
  const dbAfter = await readDb(labPage);
  assert.deepEqual(dbAfter.head, dbBefore.head, "head 그대로");
  assert.deepEqual(dbAfter.source, dbBefore.source, "이동 원본 그대로");
  assert.deepEqual(await sudokuRaw(labPage), rawBefore, "옛 원문·marker 그대로");
  // 옛 창이 남긴 알림이 없다(조립 실패 안내만)
  assert.doesNotMatch(await page.locator("#sr-status").innerText(), /저장했어요|저장하지 못했어요/);
  const recovery = await haltedRecovery(page);
  assert.equal(recovery.observedHead.status, "read");
  assert.notEqual(recovery.memory.status, "not-available", "세션 메모리를 담았다");
  assert.deepEqual(errors, [], "주입한 실패는 경계가 받았다(잡히지 않은 오류 없음)");
  evidence(t, "assembly-after-status-idb", {
    acceptedBefore: idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
    newAfterInteraction: 0,
    headChanged: JSON.stringify(dbAfter.head) !== JSON.stringify(dbBefore.head),
    memory: recovery.memory.status,
  });
});

for (const kind of ["legacy", "idb"])
  test(`조립 실패(맨 끝, ${kind}): 링크로 시작한 판 생성이 실패 뒤에 끝나도 게임 화면·새 저장이 없고 옛 창 알림이 없다`, async t => {
    const ctx = await context(t);
    const labPage = await lab(ctx);
    if (kind === "idb") {
      const game = { ...serializeGame(createGame(11, "easy")), attemptId: "halt-late" };
      await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
      const switched = await openD4(ctx);
      await switched.locator("#continue-game").waitFor();
      await switchToIdb(switched);
      await switched.close();
    }
    const raw = await sudokuRaw(labPage);
    const dbBefore = kind === "idb" ? await readDb(labPage) : null;
    const errors = [];
    const page = await openFaulted(ctx, "manifest", { hash: "#puzzle=easy-4242", errors });
    await page.locator('body[data-screen="hold"]').waitFor();
    // 링크는 실패 전에 소비됐고(takeLink) 판 생성 Worker의 결과는 실패 뒤에 온다. 그 결과가 판을 열려 해도(세션 활성화·게임 화면)
    // 세션은 닫혔고(leave) 화면은 곧바로 보류로 되돌아간다
    const fault = (await events(page)).findIndex(e => e.kind === "fault");
    await page.waitForFunction(
      at => /** @type {any} */ (window).__d4.slice(at).some(e => e.kind === "screen" && e.detail === "play"),
      fault
    );
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "hold");
    assert.equal(await page.locator("#stage").isVisible(), false, "게임 화면이 보이지 않는다");
    const after = await assertHalted(page, "after-status");
    assert.equal(after.filter(e => e.kind === "lock:request" && e.detail.name === LOCK).length, 0, "lease 재획득 없음");
    assert.equal(after.filter(e => e.kind.startsWith("ls:") || e.kind.startsWith("ss:")).length, 0, "LS 쓰기 0");
    const idb = after.filter(e => WRITE.test(e.kind) && e.kind.startsWith("idb:"));
    if (kind === "legacy") {
      assert.deepEqual(idb, []);
      assert.deepEqual(await heldLeases(page), [], "lease를 놓았다");
    } else {
      // 실패 뒤 IDB 쓰기는 실패 전에 받은 시작 intent 하나의 정산뿐이다(늦은 판 생성은 새 intent·head를 만들지 못한다)
      assert.equal(new Set(idb.map(e => e.detail.id)).size, 1);
      assert.equal(idb.filter(e => e.detail.key === "head").length, 0, "head put 0");
      assert.equal(idb.filter(e => e.detail.state === "committed").length, 0);
      assert.deepEqual((await readDb(labPage)).head, dbBefore?.head, "head 그대로");
    }
    assert.doesNotMatch(
      await page.locator("#sr-status").innerText(),
      /저장했어요|저장하지 못했어요/,
      "옛 창 알림 없음"
    );
    assert.deepEqual(await sudokuRaw(labPage), raw, "옛 원문·marker 그대로");
    const recovery = await haltedRecovery(page);
    assert.notEqual(recovery.memory.status, "not-available");
    assert.deepEqual(errors, [], "주입한 실패는 경계가 받았다(잡히지 않은 오류 없음)");
    evidence(t, `assembly-late-${kind}`, {
      lateScreenPlay: true,
      idbWritesAfter: idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
      lsWritesAfter: 0,
      memory: recovery.memory.status,
    });
  });

// ───────── 조립 실패 보류의 다시 열기 · 물린 창(SAVE-01D4-1/2B) ─────────

const LINE = {
  unsaved: "이 탭에만 남은, 저장하지 못한 진행이 있어요. 다시 열면 이 탭에서는 사라져요.",
  unconfirmed: "저장됐는지 알 수 없는 작업이 있어요. 다시 열면 그 결과를 확인할 방법이 없어요.",
  unknown: "이 탭의 진행을 읽지 못했어요. 저장하지 못한 진행이나 결과를 모르는 작업이 있는지 확인할 수 없어요.",
  none: "이 탭에는 저장하지 못한 진행이 없다고 알고 있어요.",
  sessionless: "앱이 판을 불러오기 전에 멈춰서, 이 탭에서 새로 둔 진행은 없어요.",
  noFile: "복구 파일을 아직 받지 않았어요.",
};
/** 다시 열기 안내가 안전·보존을 말하지 않는다 */
const SAFE = /안전|보존|문제없|저장했어요|저장됐어요|모두 담겼어요\./;
const guide = page =>
  page.evaluate(() => [...document.querySelectorAll("#save-status-reopen-guard li")].map(li => li.textContent ?? ""));
const statusButtons = page =>
  page.evaluate(() => [...document.querySelectorAll("#save-status .save-actions button")].map(b => b.id));
/** 창을 닫거나 새로고침하려 할 때 브라우저가 묻는가(beforeunload가 막히는가) */
const leaveAsked = page =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    dispatchEvent(event);
    return event.defaultPrevented;
  });
const notReloaded = async (page, what = "문서를 다시 열지 않았다") =>
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).__sentinel), true, what);
/** 보류 창을 열고 "다시 열기"를 처음 누른다: 확인 안내로만 들어간다 */
async function enterGuide(page) {
  if (!(await page.locator("#save-status[open]").count())) await page.locator("#save-alert").click();
  await page.locator("#save-status[open]").waitFor();
  await page.locator("#save-status-reload").click();
  await page.locator("#save-status-reopen-guard").waitFor();
  await page.waitForTimeout(300);
  await notReloaded(page, "첫 누름은 다시 열지 않는다");
}
/** 두 번 눌러 확정하는 다시 열기를 확정한다(새 문서가 열리지 않는 경우) */
async function confirmWithoutReload(page) {
  await page.locator("#save-status-reopen").click();
  await page.locator("#save-status-reopen").click();
  await page.waitForFunction(() =>
    /진행이 바뀌었어요/.test(document.querySelector("#save-status .notice-slot")?.textContent ?? "")
  );
  await page.waitForTimeout(300);
  await notReloaded(page, "안내를 본 뒤 바뀐 진행이면 앞 확인으로 열지 않는다");
}
/** 복구 파일의 메모리 부분(흐르는 시간은 뺀다) */
const memoryOf = (/** @type {string} */ text) =>
  JSON.stringify(JSON.parse(text).memory)
    .replace(/"elapsed":\d+/g, '"elapsed":0')
    .replace(/"observedAt":"[^"]*"/g, '"observedAt":""');
/** 물린 옛 창(main.js가 단 첫 창)의 open을 늦게 직접 부른다. 돌려준 값: 던진 오류 이름 또는 "ok" */
const lateOldOpen = page =>
  page.evaluate(() => {
    try {
      /** @type {any} */ (window).__statusOpeners[0](new MouseEvent("click"));
      return "ok";
    } catch (error) {
      return String(/** @type {any} */ (error)?.name ?? error);
    }
  });
async function assertLateOpenInert(page) {
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).__statusOpeners.length), 2, "옛 창과 보류 창");
  const mark = (await events(page)).length;
  assert.equal(await lateOldOpen(page), "ok", "물린 창의 늦은 open은 오류 없이 아무 일도 하지 않는다");
  await page.waitForTimeout(200);
  const late = (await events(page)).slice(mark);
  assert.deepEqual(
    late.filter(e => e.kind === "modal" || e.kind === "announce"),
    [],
    "열리거나 알리지 않는다"
  );
  assert.equal(await page.locator("#save-status[open]").count(), 0);
  assert.equal(await page.locator("dialog#save-status").count(), 1);
}
async function idbDocument(ctx, labPage, attemptId) {
  const game = { ...serializeGame(createGame(9, "easy")), attemptId };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const switched = await openD4(ctx);
  await switched.locator("#continue-game").waitFor();
  await switchToIdb(switched);
  await switched.close();
}

test("조립 실패 보류의 다시 열기(IDB): 첫 누름은 안내뿐, 돌아가기는 메모리·복구 자료를 그대로 두고, 바뀐 진행엔 앞 확인을 쓰지 않으며 마지막 확인에서만 새 문서", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  await idbDocument(ctx, labPage, "reopen-idb");
  const dbBefore = await readDb(labPage);
  const rawBefore = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "storage", { errors, scripts: [holdCommit] });
  // 붙잡은 작업이 엔진의 시간 제한(15초) 전에 끝나도록 공통 단언(assertHalted)은 다른 시험에 맡기고 바로 본다
  await page.locator('body[data-screen="hold"]').waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.halted), "after-status");
  await page.evaluate(() => /** @type {any} */ (window.__sentinel = true));
  // 물린 옛 창: 늦게 직접 불러도 열리지 않는다
  await assertLateOpenInert(page);
  // 세션이 받은 시작 작업이 아직 끝나지 않았다 — 새 방식이므로 D3 정책대로 이탈 경고가 붙어 있다
  assert.equal(await leaveAsked(page), true, "위험이 있는 동안 이탈 경고");
  await page.locator("#save-alert").click();
  await page.locator("#save-status[open]").waitFor();
  const first = await download(page, () => page.locator("#save-status-recovery").click());
  await enterGuide(page);
  assert.deepEqual(await statusButtons(page), [
    "save-status-recovery",
    "save-status-recovery-cancel",
    "save-status-reopen-back",
    "save-status-reopen",
  ]);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-reopen-back", "안전한 쪽에 초점");
  let lines = await guide(page);
  // 세션이 받아 진행 중인 작업(시작 intent)은 결과를 아직 모른다 — 잃을 것이 없다고 하지 않는다
  assert.ok(lines.includes(LINE.unconfirmed), lines.join(" / "));
  assert.ok(!lines.includes(LINE.none));
  assert.ok(
    lines.some(line => /^복구 파일 내려받기를 요청했/.test(line)),
    "받은 파일은 요청했다는 사실만 말한다"
  );
  assert.doesNotMatch(lines.join("\n"), SAFE);
  assert.match(await page.locator("#save-status-reopen").textContent(), /^진행을 두고 다시 열기/);
  // 돌아가기 = 취소: 문서·메모리·복구 자료·저장 자료 그대로
  await page.locator("#save-status-reopen-back").click();
  assert.equal(await page.locator("#save-status-reopen-guard").count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-reload");
  const second = await download(page, () => page.locator("#save-status-recovery").click());
  assert.equal(memoryOf(second), memoryOf(first), "취소 뒤 메모리 그대로");
  assert.deepEqual((await readDb(labPage)).head, dbBefore.head, "저장 자료 그대로");
  await notReloaded(page);
  // 안내를 다시 본 뒤 받은 작업이 끝난다(진행이 바뀜): 앞서 본 안내의 확인은 쓰지 않는다
  await enterGuide(page);
  assert.ok((await guide(page)).includes(LINE.unconfirmed));
  await page.evaluate(() => /** @type {any} */ (window).__releaseCommit());
  await page.waitForFunction(() => /** @type {any} */ (window).__d4.some(e => e.kind === "idb:delete"));
  await page.waitForFunction(() => {
    const event = new Event("beforeunload", { cancelable: true });
    dispatchEvent(event);
    return !event.defaultPrevented;
  });
  await confirmWithoutReload(page);
  lines = await guide(page);
  assert.ok(lines.includes(LINE.none), lines.join(" / "));
  assert.match(await page.locator("#save-status-reopen").textContent(), /^다시 열기/);
  // 실패 뒤 쓰기는 실패 전에 받은 시작 작업 하나의 정산뿐
  const list = await events(page);
  const idb = writes(list.slice(list.findIndex(e => e.kind === "fault"))).filter(e => e.kind.startsWith("idb:"));
  assert.equal(new Set(idb.map(e => e.detail.id)).size, 1, "intent 하나");
  assert.equal(idb.filter(e => e.detail.key === "head").length, 0, "head put 0");
  // 마지막 확인(두 번째 누름)에서만 새 문서
  await page.locator("#save-status-reopen").click();
  await page.waitForTimeout(300);
  await notReloaded(page, "확인 첫 누름은 열지 않는다");
  await Promise.all([page.waitForEvent("load"), page.locator("#save-status-reopen").click()]);
  await page.locator("#continue-game").waitFor();
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).__sentinel), undefined, "새 문서");
  assert.equal(await page.evaluate(() => document.body.dataset.halted), undefined);
  assert.deepEqual((await readDb(labPage)).head, dbBefore.head, "head 그대로");
  assert.deepEqual(await sudokuRaw(labPage), rawBefore, "옛 원문·marker 그대로");
  assert.deepEqual(errors, []);
  evidence(t, "assembly-reopen-idb", {
    firstClickReloaded: false,
    cancelKeptMemory: true,
    staleConfirmUsed: false,
    idbWritesAfterFault: idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
  });
});

test("조립 실패 보류의 다시 열기(IDB, 결과 불명): 시간 제한으로 결과를 모르게 된 작업을 위험으로 알리고 바뀐 안내는 다시 확인하게 한다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  await idbDocument(ctx, labPage, "reopen-unknown");
  const dbBefore = await readDb(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "storage", { errors, scripts: [holdCommit] });
  await page.locator('body[data-screen="hold"]').waitFor();
  await page.evaluate(() => /** @type {any} */ (window.__sentinel = true));
  await enterGuide(page);
  assert.ok((await guide(page)).includes(LINE.unconfirmed), "진행 중인 작업");
  // 완료 알림을 끝내 전하지 않는다: 엔진의 시간 제한이 abort를 시도하지만 이미 끝난 트랜잭션이라 결과 불명이 된다
  await page.waitForFunction(() => /** @type {any} */ (window).__d4.some(e => e.kind === "idb:abort-call"), null, {
    timeout: 40_000,
  });
  await page.waitForTimeout(300);
  await confirmWithoutReload(page);
  let lines = await guide(page);
  assert.ok(lines.includes(LINE.unconfirmed), lines.join(" / "));
  assert.ok(lines.includes(LINE.noFile));
  assert.ok(!lines.includes(LINE.none));
  // 복구 파일: 요청했다는 사실 또는 일부만 담겼다는 사실만 말한다
  const text = await download(page, () => page.locator("#save-status-recovery").click());
  assert.match(JSON.stringify(JSON.parse(text).memory), /"unknown"/, "파일의 메모리에 결과 불명 작업");
  await page.waitForFunction(() =>
    /복구 파일 내려받기를 요청했/.test(document.getElementById("save-status-reopen-guard")?.textContent ?? "")
  );
  lines = await guide(page);
  assert.doesNotMatch([...lines, await page.locator("#save-status .notice-slot").innerText()].join("\n"), SAFE);
  assert.equal(await leaveAsked(page), true, "결과 불명이 남아 있는 동안 이탈 경고");
  // 닫기 = 취소
  await page.keyboard.press("Escape");
  await page.locator("#save-alert").click();
  assert.equal(await page.locator("#save-status-reopen-guard").count(), 0, "닫으면 확인 단계에서 나온다");
  await notReloaded(page);
  const list = await events(page);
  const idb = writes(list.slice(list.findIndex(e => e.kind === "fault"))).filter(e => e.kind.startsWith("idb:"));
  assert.equal(idb.filter(e => e.detail.key === "head").length, 0, "head put 0");
  assert.deepEqual((await readDb(labPage)).head, dbBefore.head);
  assert.deepEqual(errors, []);
  evidence(t, "assembly-reopen-unknown", {
    unconfirmedShown: true,
    staleConfirmUsed: false,
    idbWritesAfterFault: idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
  });
});

test("조립 실패 보류의 다시 열기(옛 방식, 세션 전): 근거대로 '새로 둔 진행 없음'을 말하고, 이탈 경고 없이 두 번 확인한 뒤에만 새 문서로 시작한다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "reopen-before" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "freeze", { errors });
  await page.locator('body[data-screen="hold"]').waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.halted), "before-main");
  await page.evaluate(() => /** @type {any} */ (window.__sentinel = true));
  assert.equal(await leaveAsked(page), false, "옛 방식은 이탈 경고를 쓰지 않는다(D3 정책)");
  await enterGuide(page);
  const lines = await guide(page);
  assert.ok(lines.includes(LINE.sessionless), lines.join(" / "));
  assert.doesNotMatch(lines.join("\n"), SAFE);
  assert.match(await page.locator("#save-status-reopen").textContent(), /^다시 열기/);
  await page.locator("#save-status-reopen").click();
  await page.waitForTimeout(300);
  await notReloaded(page, "확인 첫 누름은 열지 않는다");
  assert.deepEqual(writes((await events(page)).slice((await events(page)).findIndex(e => e.kind === "fault"))), []);
  await Promise.all([page.waitForEvent("load"), page.locator("#save-status-reopen").click()]);
  await page.locator("#continue-game").waitFor();
  assert.equal(await page.evaluate(() => /** @type {any} */ (window).__sentinel), undefined, "새 문서");
  assert.equal(await page.evaluate(() => document.body.dataset.halted), undefined);
  assert.deepEqual(await sudokuRaw(labPage), raw, "저장 원문 그대로");
  assert.deepEqual(errors, []);
});

test("조립 실패 보류의 다시 열기(옛 방식, 세션 뒤): 진행을 읽지 못하면 위험으로 안내하고, 읽게 되어 바뀐 안내는 다시 확인하게 하며 돌아가기·닫기는 아무것도 바꾸지 않는다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "reopen-unreadable" };
  await labPage.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "narrow", { errors });
  await page.locator('body[data-screen="hold"]').waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.halted), "after-session");
  await page.evaluate(() => /** @type {any} */ (window.__sentinel = true));
  await page.locator("#save-alert").click();
  const first = await download(page, () => page.locator("#save-status-recovery").click());
  // 진행 요약을 읽다 실패하게 한다(시험 쪽 계측: 다시 열기 위험 요약의 직렬화만 막는다)
  await page.evaluate(() => {
    const stringify = JSON.stringify;
    /** @type {any} */ (window).__restoreStringify = () => {
      JSON.stringify = stringify;
    };
    JSON.stringify = /** @type {any} */ (
      function (/** @type {any} */ value, /** @type {any[]} */ ...rest) {
        if (value && typeof value === "object" && "pendingJobs" in value) throw new Error("unreadable");
        return stringify.call(JSON, value, ...rest);
      }
    );
  });
  await enterGuide(page);
  let lines = await guide(page);
  assert.ok(lines.includes(LINE.unknown), lines.join(" / "));
  assert.ok(lines.includes(LINE.noFile) || lines.some(line => /^복구 파일 내려받기를 요청했/.test(line)));
  assert.ok(!lines.includes(LINE.none) && !lines.includes(LINE.sessionless), "읽지 못한 것을 없다고 하지 않는다");
  assert.match(await page.locator("#save-status-reopen").textContent(), /^진행을 두고 다시 열기/);
  // 다시 읽을 수 있게 되면 안내가 바뀐다: 앞서 본 안내의 확인으로 열지 않는다
  await page.evaluate(() => /** @type {any} */ (window).__restoreStringify());
  await confirmWithoutReload(page);
  lines = await guide(page);
  assert.ok(!lines.includes(LINE.unknown), lines.join(" / "));
  // 돌아가기·닫기는 취소: 문서·메모리·저장 원문 그대로
  await page.locator("#save-status-reopen-back").click();
  await page.keyboard.press("Escape");
  await page.locator("#save-alert").click();
  assert.equal(await page.locator("#save-status-reopen-guard").count(), 0);
  const second = await download(page, () => page.locator("#save-status-recovery").click());
  assert.equal(memoryOf(second), memoryOf(first), "취소 뒤 메모리 그대로");
  await notReloaded(page);
  const list = await events(page);
  assert.deepEqual(writes(list.slice(list.findIndex(e => e.kind === "fault"))), [], "실패 뒤 쓰기 0");
  assert.deepEqual(await sudokuRaw(labPage), raw);
  assert.deepEqual(errors, []);
});

test("조립 실패(저장 상태 창을 만드는 중, IDB): 다 만들지 못한 옛 창은 스스로 물러나 보류 창과 겹치거나 저절로 열리지 않고, 늦은 open도 효과가 없다", async t => {
  const ctx = await context(t);
  const labPage = await lab(ctx);
  await idbDocument(ctx, labPage, "halt-status-build");
  const dbBefore = await readDb(labPage);
  const raw = await sudokuRaw(labPage);
  const errors = [];
  const page = await openFaulted(ctx, "status-build", { errors });
  // 창을 다 만들기 전에 멈춰 저장 상태 창 뒤로 치지 않는다(인계 mounted 전). 공통 단언이 자동으로 열린 창·옛 알림·옛 동작이 없고
  // 표시 버튼을 누르면 보류 창(조립 실패 안내) 한 벌만 열림을 본다 — 다 만들지 못한 창의 표시 버튼 처리·저장소 구독이 남아 있으면 깨진다
  const after = await assertHalted(page, "after-session");
  await assertLateOpenInert(page);
  const idb = writes(after).filter(e => e.kind.startsWith("idb:"));
  assert.ok(new Set(idb.map(e => e.detail.id)).size <= 1, "실패 전에 받은 작업 하나의 정산뿐");
  assert.equal(idb.filter(e => e.detail.key === "head").length, 0, "head put 0");
  assert.equal(writes(after).filter(e => !e.kind.startsWith("idb:")).length, 0, "LS 쓰기 0");
  assert.doesNotMatch(await page.locator("#sr-status").innerText(), /저장했어요|저장하지 못했어요/, "옛 창 알림 없음");
  assert.deepEqual((await readDb(labPage)).head, dbBefore.head);
  assert.deepEqual(await sudokuRaw(labPage), raw);
  assert.deepEqual(errors, []);
  evidence(t, "assembly-status-build-idb", {
    idbWritesAfter: idb.map(e => `${e.kind}:${e.detail.key}:${e.detail.state ?? ""}`),
    lateOpen: "inert",
  });
});

// ───────── 산출물 계약 ─────────

test("비공개 산출물: 시험 전역·런타임 활성화 플래그가 없다(경로 선택은 build-time 진입점뿐)", async t => {
  assert.equal(env.html.includes("window.test"), false);
  assert.equal(/\btest[A-Z]\w*/.test(env.html.replace(/<style>[\s\S]*?<\/style>/, "")), false);
  // 비공개 시작 코드는 주소·저장소 플래그를 읽어 경로를 고르지 않는다
  for (const file of ["js/bundle-d4.js", "js/startup-d4.js", "js/app/startup-handoff.js"]) {
    const source = fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    for (const flag of [
      "location.search",
      "location.hash",
      "URLSearchParams",
      "getItem(",
      "sessionStorage",
      "window.test",
    ])
      assert.equal(source.includes(flag), false, `${file}: ${flag}`);
  }
  const ctx = await context(t);
  const page = await openD4(ctx);
  await page.locator("#mode-list .menu-row").first().waitFor();
  const own = await page.evaluate(() => Object.keys(window).filter(k => /^test[A-Z]/.test(k)));
  assert.deepEqual(own, []);
});

test("R3 file:// D4 legacy has no switch even with Web Locks", async t => {
  const ctx = await env.browser.newContext({ offline: true });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(path.join(env.dir, "index.html")).href);
  await page.locator("#mode-list .menu-row").first().waitFor();
  await page.locator("#open-records").click();
  assert.equal(await page.locator("#backup-switch").count(), 0);
  assert.deepEqual(
    await page.evaluate(async () => [
      typeof navigator.locks?.request,
      localStorage.getItem("sudoku.saveTransition"),
      localStorage.getItem("sudoku.saveAuthority"),
      await indexedDB.databases(),
    ]),
    ["function", null, null, []]
  );
});
