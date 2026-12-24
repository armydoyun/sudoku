// SAVE-01D4 D4-4A CP-e·CP-f·R10: 실제 비공개 검증 산출물(deploy-d4)에서 저장 API 장애·권위 불일치(CP-e), pending 작업 증거 누적과 한도(CP-f),
// 현 스키마의 알려진 탐지 한계(R10)를 관측한다. 저장 권위는 실제 전환 UI로 만든다. 장애는 init 스크립트(probe)나 시험대 문서의 원자료 조작으로 넣고,
// 그 조작이 무엇인지 각 시험에 적는다(손상·외부 삭제는 시험대가 직접 만든다 — 그것이 시험하려는 상황이다).
// docs/SAVE_01D4_DESIGN.md §14 · 원자료 D4-FAULT 줄
import assert from "node:assert/strict";
import { test } from "node:test";
import { SAVE_DB, MAX_INTENTS } from "../../js/app/save-authority.js";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
import * as P from "./helpers/d4-product.mjs";
import { openSettings } from "./helpers/app.mjs";

const env = P.d4Suite("save-d4-faults");
const log = (t, name, data) => t.diagnostic(`D4-FAULT ${JSON.stringify({ name, ...data })}`);

async function idbProfile(t, { scripts = [] } = {}) {
  const ctx = await P.context(env, t);
  const labPage = await P.lab(env, ctx);
  await labPage.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(9, "fault"));
  const a = await P.openD4(env, ctx);
  await P.switchToIdb(a);
  for (const script of scripts) await ctx.addInitScript(script);
  return { ctx, labPage, a };
}

/** 새 문서를 열고 판정(첫 화면 또는 보류)까지 기다린다. 계측 요약 */
async function start(ctx) {
  const page = await P.openD4(env, ctx);
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, { timeout: 15_000 });
  await page.waitForTimeout(800);
  const list = await P.events(page);
  const screen = await page.evaluate(() => document.body.dataset.screen);
  return {
    page,
    screen,
    reason: screen === "hold" ? await page.locator("#start-panel").getAttribute("data-hold-reason") : null,
    writes: P.writes(list).map(e => `${e.kind}:${e.detail?.key ?? e.detail ?? ""}`),
    list,
  };
}

const settle = page => page.waitForTimeout(800);
/** 증거 기록을 ID 순으로(비교용) */
const byId = list => [...list].sort((x, y) => (x.id < y.id ? -1 : 1));

// ───────── CP-e 저장 API 장애 ─────────

test("CP-e Web Locks 없음·접근 거부: legacy 후보는 lease 없이 시작하지 않고 hold(쓰기 0) — IDB 권위는 잠금 없이 시작", async t => {
  const ctx = await P.context(env, t);
  const labPage = await P.lab(env, ctx);
  await labPage.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(9, "locks"));
  const before = await P.allLs(labPage);
  const outcomes = {};
  for (const [name, script] of Object.entries({
    unavailable: () => Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined }),
    denied: () => {
      LockManager.prototype.request = () => Promise.reject(new DOMException("injected", "SecurityError"));
    },
  })) {
    const page = await ctx.newPage();
    await page.addInitScript(script);
    await page.goto(`${env.origin}/index.html`);
    await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, {
      timeout: 15_000,
    });
    await page.waitForTimeout(500);
    const screen = await page.evaluate(() => document.body.dataset.screen);
    const reason = await page.locator("#start-panel").getAttribute("data-hold-reason");
    outcomes[name] = { screen, reason, writes: P.writes(await P.events(page)).length };
    assert.equal(screen, "hold", `${name}: legacy로 들어가지 않는다`);
    assert.equal(outcomes[name].writes, 0);
    await page.close();
  }
  assert.deepEqual(await P.allLs(labPage), before);
  assert.deepEqual(await P.databases(labPage), []);
  // IDB 권위 프로필: 잠금 없이도 IDB 시작(IDB 쓰기는 Web Locks를 쓰지 않는다 — 관측)
  const a = await P.openD4(env, ctx);
  await P.switchToIdb(a);
  const page = await ctx.newPage();
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined }));
  await page.goto(`${env.origin}/index.html`);
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen));
  outcomes.idbWithoutLocks = await page.evaluate(() => document.body.dataset.screen);
  log(t, "locks", outcomes);
  assert.equal(outcomes.idbWithoutLocks, "menu");
});

test("CP-e localStorage 읽기 거부: marker를 읽지 못하면 legacy·IDB 프로필 모두 hold(DB 생성·쓰기 0)", async t => {
  const { ctx, labPage } = await idbProfile(t);
  const legacyCtx = await P.context(env, t);
  const legacyLab = await P.lab(env, legacyCtx);
  await legacyLab.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(9, "ls-denied"));
  const deny = () =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("injected", "SecurityError");
      },
    });
  const out = {};
  for (const [name, c, l] of [
    ["idb", ctx, labPage],
    ["legacy", legacyCtx, legacyLab],
  ]) {
    const dbBefore = (await P.databases(l)).includes(SAVE_DB) ? await P.readDb(l) : null;
    const lsBefore = await P.allLs(l);
    const page = await c.newPage();
    await page.addInitScript(deny);
    await page.goto(`${env.origin}/index.html`);
    await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, {
      timeout: 15_000,
    });
    await page.waitForTimeout(500);
    out[name] = {
      screen: await page.evaluate(() => document.body.dataset.screen),
      reason: await page.locator("#start-panel").getAttribute("data-hold-reason"),
      writes: P.writes(await P.events(page)).length,
    };
    assert.equal(out[name].screen, "hold");
    assert.equal(out[name].writes, 0);
    assert.deepEqual(await P.allLs(l), lsBefore);
    if (dbBefore) assert.deepEqual(await P.readDb(l), dbBefore);
    else assert.deepEqual(await P.databases(l), []);
  }
  log(t, "ls-read-denied", out);
});

test("CP-e localStorage 쓰기 거부: legacy 문서는 저장 실패로 멈추고 IDB로 조용히 넘어가지 않는다 · IDB 문서는 영향 없음", async t => {
  const ctx = await P.context(env, t);
  const labPage = await P.lab(env, ctx);
  await labPage.evaluate(raw => localStorage.setItem("sudoku.current", raw), P.plainGame(9, "ls-write"));
  const before = await P.allLs(labPage);
  const page = await P.openD4(env, ctx);
  await page.locator("#mode-list .menu-row").first().waitFor();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (this === localStorage && String(k).startsWith("sudoku."))
        throw new DOMException("injected", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await P.continueGame(page);
  const from = await P.mark(page);
  await P.enterAt(page, P.emptyCells(9)[0], 5);
  await page.waitForTimeout(800);
  const after = await P.since(page, from);
  const alert = await page.locator("#save-alert .btn-label").textContent();
  log(t, "ls-write-denied", { alert, idbOpens: after.filter(e => e.kind === "idb:open").length });
  assert.ok(alert && alert.length > 0, "저장 실패를 표시한다");
  assert.equal(after.filter(e => e.kind === "idb:open").length, 0, "IDB로 fallback하지 않는다");
  assert.deepEqual(await P.allLs(labPage), before);
  assert.deepEqual(await P.databases(labPage), []);
});

test("CP-e IDB versionchange(다른 연결의 upgrade): 실행 중 문서는 연결을 놓고 새 쓰기를 멈춘다(fallback·삭제 0), 다음 시작은 version 불일치로 hold", async t => {
  const { ctx, labPage, a } = await idbProfile(t);
  await P.continueGame(a);
  await P.enterAt(a, P.emptyCells(9)[0], 5);
  await settle(a);
  const disk = await P.readDb(labPage);
  // 다른 문서(예: 새 schema의 미래 번들)가 version 2로 연다 — 자료는 바꾸지 않는다
  await labPage.evaluate(
    name =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open(name, 2);
        r.onupgradeneeded = () => {};
        r.onsuccess = () => {
          r.result.close();
          resolve(undefined);
        };
        r.onerror = () => reject(r.error);
      }),
    SAVE_DB
  );
  const from = await P.mark(a);
  await P.enterAt(a, P.emptyCells(9)[1], 6);
  await settle(a);
  const after = await P.since(a, from);
  const alert = await a.locator("#save-alert .btn-label").textContent();
  assert.equal(after.filter(e => e.kind === "idb:put" && e.detail.key === "head").length, 0, "새 head 쓰기 0");
  assert.equal(P.writes(after).filter(e => e.kind.startsWith("ls:")).length, 0, "localStorage fallback 0");
  assert.equal(after.filter(e => e.kind === "idb:deleteDatabase").length, 0);
  const now = await P.readDb(labPage);
  assert.deepEqual(now.head, disk.head, "head 그대로");
  const next = await start(ctx);
  log(t, "versionchange", { alert, next: { screen: next.screen, reason: next.reason, writes: next.writes } });
  assert.equal(next.screen, "hold");
  assert.deepEqual(next.writes, []);
});

test("CP-e quota·transaction abort(head 쓰기): 실패로 표시하고 head·원문 그대로, fallback 0, 장애가 걷히면 사용자 입력으로 이어 저장", async t => {
  const { labPage, a } = await idbProfile(t);
  await P.continueGame(a);
  const cells = P.emptyCells(9);
  const out = {};
  for (const [i, action] of [
    [0, "quota"],
    [1, "abort"],
  ]) {
    const disk = await P.readDb(labPage);
    const ls = await P.allLs(labPage);
    await a.evaluate(action => window.__fault("put-head", action), action);
    const from = await P.mark(a);
    await P.enterAt(a, cells[i], 5);
    await settle(a);
    const after = await P.since(a, from);
    out[action] = {
      alert: await a.locator("#save-alert .btn-label").textContent(),
      tx: after.filter(e => /^idb:tx-(complete|abort)$/.test(e.kind)).map(e => `${e.kind.slice(7)}:${e.detail.kind}`),
    };
    assert.deepEqual((await P.readDb(labPage)).head, disk.head, `${action}: head 그대로`);
    assert.deepEqual(await P.allLs(labPage), ls, `${action}: 원문 그대로`);
    assert.notEqual(out[action].alert, "", `${action}: 실패를 표시한다`);
    // 장애가 걷힌 뒤 다음 입력: 메모리의 판 전체가 저장된다(앞 입력 포함)
    await a
      .locator("#save-status")
      .evaluate(d => /** @type {HTMLDialogElement} */ (d).open && /** @type {HTMLDialogElement} */ (d).close());
    await P.enterAt(a, cells[i + 4], 6);
    await settle(a);
    const board = P.parse((await P.readDb(labPage)).head.raw["sudoku.current"]).board;
    assert.equal(board[cells[i]], "5", `${action}: 실패했던 입력도 다음 저장에 담긴다`);
    out[action].left = (await P.readDb(labPage)).intents.map(x => x.state);
  }
  log(t, "quota-abort", out);
});

/** 시험대가 IDB 원자료를 직접 바꾼다(손상·외부 변경 상황 만들기) */
const mutateDb = (labPage, fn) =>
  labPage.evaluate(
    ([name, fn]) =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => {
          const db = r.result;
          const tx = db.transaction("save", "readwrite");
          new Function("store", fn)(tx.objectStore("save"));
          tx.oncomplete = () => {
            db.close();
            resolve(undefined);
          };
          tx.onabort = () => reject(tx.error);
        };
        r.onerror = () => reject(r.error);
      }),
    [SAVE_DB, fn]
  );

const MISMATCH = {
  "marker epoch 다름": { ls: () => JSON.stringify({ format: 1, epoch: "11111111-1111-4111-8111-111111111111" }) },
  "marker 손상": { ls: () => "{not json" },
  "marker만 있음(DB 외부 삭제)": { drop: true },
  "DB만 있음(marker 외부 삭제)": { ls: () => null },
  "head 손상": { db: "store.put({ broken: true }, 'head')" },
  "head epoch 다름": {
    db: "const r = store.get('head'); r.onsuccess = () => store.put({ ...r.result, epoch: '22222222-2222-4222-8222-222222222222' }, 'head')",
  },
  "migration-source 없음": { db: "store.delete('migration-source')" },
  "migration-source epoch 다름": {
    db: "const r = store.get('migration-source'); r.onsuccess = () => store.put({ ...r.result, epoch: '33333333-3333-4333-8333-333333333333' }, 'migration-source')",
  },
};
for (const [name, spec] of Object.entries(MISMATCH))
  test(`CP-e 권위 불일치·손상(${name}): 다음 시작 hold, legacy lease·쓰기·삭제·자동 초기화 0, 복구 파일 받기는 쓰지 않는다`, async t => {
    const { ctx, labPage, a } = await idbProfile(t);
    await a.close();
    if (spec.ls) {
      const marker = (await P.allLs(labPage)).raw[P.MARKER];
      const next = spec.ls(marker);
      await labPage.evaluate(
        ([k, v]) => (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)),
        [P.MARKER, next]
      );
    }
    if (spec.db) await mutateDb(labPage, spec.db);
    if (spec.drop)
      await labPage.evaluate(
        name =>
          new Promise((resolve, reject) => {
            const r = indexedDB.deleteDatabase(name);
            r.onsuccess = () => resolve(undefined);
            r.onerror = () => reject(r.error);
          }),
        SAVE_DB
      );
    const ls = await P.allLs(labPage);
    const db = (await P.databases(labPage)).includes(SAVE_DB) ? await P.readDb(labPage) : null;
    const next = await start(ctx);
    assert.equal(next.screen, "hold", `${name}: hold`);
    assert.deepEqual(next.writes, [], "쓰기 0(DB 생성·삭제 포함)");
    assert.deepEqual(await P.heldLeases(next.page), [], "legacy lease 없음");
    await next.page.locator("#start-status").click();
    await P.download(next.page, () => next.page.locator("#save-status-recovery").click());
    assert.deepEqual(P.writes(await P.events(next.page)), [], "복구 파일 받기도 쓰지 않는다");
    assert.deepEqual(await P.allLs(labPage), ls);
    if (db) assert.deepEqual(await P.readDb(labPage), db);
    else assert.deepEqual(await P.databases(labPage), []);
    log(t, "mismatch", { case: name, reason: next.reason });
  });

// ───────── CP-f pending 작업 증거 누적 ─────────

/** C 상태 한 번: prepare 완료 알림을 붙잡은 채 BFCache로 들어가는 pagehide(capture가 재검증을 요구) → 놓으면 head 단계는 멈춘다 → 돌아옴 */
async function cState(a, cell, digit) {
  await a.evaluate(() => window.__gate("prepare", "hold"));
  await P.enterAt(a, cell, digit);
  await a.waitForFunction(() => window.__held.length > 0);
  await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await a.evaluate(() => window.__release("prepare"));
  await a.waitForTimeout(300);
  await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await a.waitForTimeout(600);
  await a
    .locator("#save-status")
    .evaluate(d => /** @type {HTMLDialogElement} */ (d).open && /** @type {HTMLDialogElement} */ (d).close());
}

test("CP-f 누적 조건(결정적, 합성 생명주기 이벤트): C 상태마다 대체된 operation의 pending 하나가 남고, 다음 입력이 새 ID로 최신 판을 커밋한다 — 남은 기록은 다시 열어도 그대로(삭제·만료 0)", async t => {
  const { ctx, labPage, a } = await idbProfile(t);
  await P.continueGame(a);
  const cells = P.emptyCells(9, 8);
  const rows = [];
  for (let i = 0; i < 3; i++) {
    const from = await P.mark(a);
    await cState(a, cells[i], 5);
    await P.enterAt(a, cells[i + 4], 6);
    await settle(a);
    const trace = await P.since(a, from);
    const ids = P.preparedIds(trace);
    const disk = await P.readDb(labPage);
    const board = P.parse(disk.head.raw["sudoku.current"]).board;
    rows.push({
      prepared: ids.length,
      left: disk.intents.length,
      deletes: trace.filter(e => e.kind === "idb:delete").map(e => e.detail.id === ids[0]),
    });
    assert.equal(ids.length, 2, "C의 대상 + 다음 입력의 새 operation");
    assert.equal(disk.intents.length, i + 1, "C마다 pending 하나씩 늘어난다");
    assert.ok(
      disk.intents.some(r => r.id === ids[0] && r.state === "pending"),
      "대체된 대상 ID의 pending"
    );
    assert.equal(disk.head.receipt.id, ids[1], "최신 판은 새 ID로 커밋");
    assert.equal(board[cells[i]], "5", "C의 입력도 최신 판에 담겼다(진행 손실 없음)");
    assert.ok(!trace.some(e => e.kind === "idb:delete" && e.detail.id === ids[0]), "대체된 pending을 지우지 않는다");
  }
  await a.reload();
  await a.locator("#mode-list .menu-row").first().waitFor();
  await settle(a);
  const after = await P.readDb(labPage);
  assert.equal(after.intents.filter(r => r.state === "pending").length, 3, "새 문서도 지우지 않는다(다른 문서의 기록)");
  log(t, "c-accumulation", { rows, afterReload: after.intents.map(r => r.state) });
  void ctx;
});

test(`CP-f 한도 도달(${MAX_INTENTS}): 새 쓰기는 prepare에서 멈추고(head 0) 기록을 지우지 않으며, "저장 멈춤"과 복구·백업 안내 · 복구 파일에 미확정 증거와 진행이 담기고 조회는 쓰지 않는다`, async t => {
  const { ctx, labPage, a } = await idbProfile(t);
  await P.continueGame(a);
  const cells = P.emptyCells(9, 8);
  // 실제 제품 경로로 2개를 쌓고(위 시험과 같은 C), 나머지는 같은 모양의 다른 문서 기록(tab만 다름)으로 채운다 —
  // 이전 문서들이 남긴 pending과 같은 형식이다(엔진의 prepare가 쓰는 { format, epoch, id, tab, state })
  await cState(a, cells[0], 5);
  await cState(a, cells[1], 5);
  await P.enterAt(a, cells[5], 6);
  await settle(a);
  const real = (await P.readDb(labPage)).intents.length;
  const epoch = (await P.readDb(labPage)).head.epoch;
  await mutateDb(
    labPage,
    `for (let i = 0; i < ${MAX_INTENTS - real}; i++) { const id = crypto.randomUUID(); store.put({ format: 1, epoch: "${epoch}", id, tab: "00000000-0000-4000-8000-00000000dead", state: "pending" }, "intent:" + id); }`
  );
  const full = await P.readDb(labPage);
  assert.equal(full.intents.length, MAX_INTENTS);
  const from = await P.mark(a);
  await P.enterAt(a, cells[2], 7);
  await settle(a);
  const trace = await P.since(a, from);
  const alert = await a.locator("#save-alert .btn-label").textContent();
  const disk = await P.readDb(labPage);
  assert.equal(alert, "저장 멈춤");
  assert.deepEqual(disk.head, full.head, "head 그대로");
  assert.equal(disk.intents.length, MAX_INTENTS, "기록 수 그대로(지우거나 만료 0)");
  assert.deepEqual(byId(disk.intents), byId(full.intents), "기록의 ID·상태·탭 그대로");
  assert.equal(trace.filter(e => e.kind === "idb:put" && e.detail.key === "head").length, 0);
  assert.equal(trace.filter(e => e.kind === "idb:delete").length, 0);
  assert.equal(P.writes(trace).filter(e => e.kind.startsWith("ls:")).length, 0, "fallback 0");
  if (!(await a.locator("#save-status[open]").count())) await a.locator("#save-alert").click();
  const opened = await a.locator("#save-status[open]").count();
  const text = await a.locator("#save-status").innerText();
  assert.match(text, /확인할 항목이 쌓여 새 저장을 멈췄어요/);
  const mark = await P.mark(a);
  const file = await P.download(a, () => a.locator("#save-status-recovery").click());
  const read = /** @type {any} */ (readRecoveryFile(file));
  assert.ok(read, "복구 파일을 읽을 수 있다(형식 검사 통과)");
  assert.deepEqual(P.writes(await P.since(a, mark)), [], "조회·복구 파일 받기의 쓰기 0");
  // 메모리: 복구 형식(save-recovery.js observeMemory → session.memoryRecovery)의 current는 직렬화한 판, pending은 저장되지 않은 키
  assert.equal(read.memory.status, "read", "메모리를 온전히 읽었다");
  assert.equal(read.memory.verification, "unconfirmed");
  const memory = read.memory.data;
  assert.ok(memory.pending.includes("sudoku.current"), "현재 판이 저장되지 않은 키로 표시된다");
  const memoryGame = memory.current;
  assert.ok(
    memoryGame && typeof memoryGame.board === "string" && memoryGame.board.length === 81,
    "메모리의 현재 판(직렬화한 9×9 판)이 복구 파일에 있다"
  );
  const headGame = P.parse(disk.head.raw["sudoku.current"]);
  assert.equal(memoryGame.attemptId, headGame.attemptId, "같은 판(같은 시도)");
  assert.equal(memoryGame.board[cells[2]], "7", "저장이 멈춘 칸의 입력이 복구 파일 메모리에 정확히 있다");
  assert.notEqual(headGame.board[cells[2]], "7", "저장된 head에는 그 입력이 없다");
  assert.equal(
    headGame.board[cells[2]],
    P.parse(full.head.raw["sudoku.current"]).board[cells[2]],
    "head의 그 칸은 한도 전 값"
  );
  const differs = [...memoryGame.board].flatMap((d, i) => (d === headGame.board[i] ? [] : [i]));
  assert.deepEqual(differs, [cells[2]], "메모리와 head의 판 차이는 멈춘 입력 한 칸뿐");
  // 증거: 개수만이 아니라 ID·상태가 디스크와 같다
  const fileIntents = read.intents.data.map(entry => ({
    id: String(entry.key).slice("intent:".length),
    keyOk: entry.key === `intent:${entry.value?.id}`,
    state: entry.value?.state,
    tab: entry.value?.tab,
  }));
  assert.equal(read.intents.status, "read");
  assert.ok(
    fileIntents.every(x => x.keyOk),
    "키와 기록 ID가 일치"
  );
  assert.deepEqual(
    byId(fileIntents.map(({ id, state, tab }) => ({ id, state, tab }))),
    byId(disk.intents.map(({ id, state, tab }) => ({ id, state, tab }))),
    "복구 파일의 증거 256개 = 디스크 증거(ID·상태·탭)"
  );
  assert.equal(new Set(fileIntents.map(x => x.id)).size, MAX_INTENTS, "ID 중복 없음");
  assert.ok(
    fileIntents.every(x => x.state === "pending"),
    "모두 미확정(pending) 그대로"
  );

  // 새 문서: 시작 판정 전 쓰기 0, 첫 화면 menu, 실제 저장을 시도해도 evidence-full로 멈춘다
  const lsBefore = await P.allLs(labPage);
  const next = await start(ctx);
  assert.equal(next.screen, "menu", "새 문서는 IDB 권위로 시작(hold 아님)");
  assert.deepEqual(next.writes, [], "새 문서의 시작 전후 쓰기 0(시작 intent도 한도에 걸린다)");
  await settle(next.page);
  const startAlert = await next.page.locator("#save-alert .btn-label").textContent();
  assert.equal(startAlert, "저장 멈춤", "새 문서도 시작부터 저장 멈춤");
  await next.page
    .locator("#save-status")
    .evaluate(d => /** @type {HTMLDialogElement} */ (d).open && /** @type {HTMLDialogElement} */ (d).close());
  // (1) 이어서 하기: 판을 여는 길도 저장을 시도한다 → 한도에 걸려 판을 열지 못하고 메뉴에 남는다(관측, 쓰기 0)
  const openFrom = await P.mark(next.page);
  await next.page.locator("#continue-game").click();
  await settle(next.page);
  const openTrace = await P.since(next.page, openFrom);
  const openScreen = await next.page.evaluate(() => document.body.dataset.screen);
  const openNotice = await next.page.locator("#menu-notice").textContent();
  assert.equal(openScreen, "menu", "한도에서는 새 문서가 판을 열지 못한다(관측)");
  assert.equal(
    openNotice,
    "이전 저장 확인 항목이 가득 차 저장을 멈췄어요. 이 탭을 닫기 전에 복구 자료를 받아 주세요.",
    "한도 원인과 진행 보호"
  );
  assert.deepEqual(P.writes(openTrace), [], "판 열기 시도의 쓰기 0");
  // (2) 설정 바꾸기: 실제 저장 시도 → evidence-full
  const nextFrom = await P.mark(next.page);
  await openSettings(next.page, "screen");
  await next.page.locator("#settings[open] #set-scheme").waitFor();
  await next.page.locator('#set-scheme button[aria-pressed="false"]').first().click();
  await settle(next.page);
  await next.page.locator("#settings").evaluate(d => /** @type {HTMLDialogElement} */ (d).close());
  const nextTrace = await P.since(next.page, nextFrom);
  const nextWhole = await P.events(next.page);
  assert.ok(
    nextTrace.some(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite"),
    "새 문서가 실제로 저장(prepare)을 시도했다"
  );
  if (!(await next.page.locator("#save-status[open]").count())) await next.page.locator("#save-alert").click();
  const nextText = await next.page.locator("#save-status").innerText();
  const nextAlert = await next.page.locator("#save-alert .btn-label").textContent();
  assert.equal(nextAlert, "저장 멈춤");
  assert.doesNotMatch(openNotice + nextText, /저장 공간/);
  assert.match(nextText, /새 저장을 멈췄어요/);
  assert.match(nextText, /확인할 항목이 쌓여 새 저장을 멈췄어요/);
  assert.deepEqual(P.writes(nextTrace), [], "새 문서의 저장 시도: IDB·localStorage 쓰기 0(fallback·삭제 0)");
  const forbidden = nextWhole.filter(
    e => ["idb:deleteDatabase", "idb:created", "idb:upgrade", "idb:delete"].includes(e.kind) || /^ls:/.test(e.kind)
  );
  assert.deepEqual(forbidden, [], "새 문서 전체: 자동 초기화·DB 삭제·증거 삭제·localStorage 쓰기 0");
  const end = await P.readDb(labPage);
  assert.deepEqual(end.head, disk.head, "head 그대로(rev·receipt·raw)");
  assert.deepEqual(byId(end.intents), byId(disk.intents), "증거 256개의 ID·상태·탭 그대로");
  assert.deepEqual(end.source, disk.source, "migration-source 그대로");
  assert.deepEqual(await P.allLs(labPage), lsBefore, "localStorage 전체 원문·키 목록 그대로");
  log(t, "evidence-full", {
    realPending: real,
    alert,
    dialogOpened: opened,
    recovery: {
      intents: read.intents.status,
      count: fileIntents.length,
      matchesDisk: true,
      memoryCell: memoryGame.board[cells[2]],
      headCell: headGame.board[cells[2]],
      pending: memory.pending,
    },
    next: {
      screen: next.screen,
      startWrites: next.writes.length,
      startAlert,
      open: {
        screen: openScreen,
        notice: openNotice,
        readwrite: openTrace.filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite").length,
      },
      settingsSave: { alert: nextAlert, writes: 0 },
    },
  });
});

// ───────── R10 ─────────

/** 전환 뒤 IDB에만 세 칸을 저장한 프로필(R10 준비). 기준 main 33709a2에서는 이 뒤 DB·marker 삭제가 조용한 legacy 시작이었다 */
async function r10Profile(t) {
  const { ctx, labPage, a } = await idbProfile(t);
  const lsAtSwitch = await P.allLs(labPage);
  await P.continueGame(a);
  const cells = P.emptyCells(9, 3);
  for (const cell of cells) await P.enterAt(a, cell, 4);
  await settle(a);
  const idb = await P.readDb(labPage);
  const idbBoard = P.parse(idb.head.raw["sudoku.current"]).board;
  assert.ok(
    cells.every(c => idbBoard[c] === "4"),
    "IDB에 최신 진행"
  );
  assert.equal(idb.head.rev.n, 3);
  const guard = P.parse(lsAtSwitch.raw[P.GUARD]);
  assert.deepEqual(guard, { format: 1, epoch: idb.head.epoch }, "전환이 G를 남겼다(marker와 같은 epoch)");
  assert.equal(lsAtSwitch.raw[P.GUARD], lsAtSwitch.raw[P.MARKER], "G와 marker는 같은 모양, 다른 키");
  await a.close();
  return { ctx, labPage, lsAtSwitch, cells, idb, idbBoard };
}

/** 외부 삭제(브라우저의 사이트 데이터 일부 정리 등을 흉내): DB와 지정한 LS 키를 함께 지운다 */
const removeExternally = (labPage, keys) =>
  labPage.evaluate(
    ([name, keys]) =>
      new Promise((resolve, reject) => {
        for (const key of keys) localStorage.removeItem(key);
        const r = indexedDB.deleteDatabase(name);
        r.onsuccess = () => resolve(undefined);
        r.onerror = () => reject(r.error);
      }),
    [SAVE_DB, keys]
  );

test("R10(R2 G 생존): IDB 전환 뒤 진행을 저장하고 DB와 marker가 함께 외부 삭제돼도 G가 남으면 판 표시 전 hold — 옛 판 첫 프레임·LS 쓰기·DB 재생성 0", async t => {
  const { ctx, labPage, lsAtSwitch, idb } = await r10Profile(t);
  await removeExternally(labPage, [P.MARKER]);
  const lsBefore = await P.allLs(labPage);
  assert.equal(lsBefore.raw[P.GUARD], lsAtSwitch.raw[P.GUARD], "G만 남았다");
  const next = await start(ctx);
  assert.equal(next.screen, "hold", "옛 LS로 시작하지 않는다");
  assert.equal(next.reason, "startup-evidence");
  assert.equal(P.firstScreen(next.list, "menu"), undefined, "첫 화면 프레임 0");
  assert.equal(P.firstScreen(next.list, "play"), undefined, "옛 판 프레임 0");
  assert.deepEqual(next.writes, [], "LS·IDB 쓰기 0");
  assert.deepEqual(await P.heldLeases(next.page), [], "legacy lease 없음");
  assert.deepEqual(await P.allLs(labPage), lsBefore, "G·옛 원문 그대로(자동 G 삭제·marker 복원 0)");
  assert.deepEqual(await P.databases(labPage), [], "DB 재생성 0");
  assert.equal(await next.page.locator("#start-status").count(), 1, "복구 파일 받기만 연다");
  log(t, "r10-guard", {
    idbRev: idb.head.rev.n,
    screen: next.screen,
    reason: next.reason,
    writes: next.writes.length,
    lsKeys: lsBefore.keys,
    databases: 0,
  });
});

test("R10 대조군(탐지 한계, 정상 보존 아님): DB·marker·G가 모두 외부 삭제되면 다음 시작은 legacy — 최신 IDB 진행 없이 옛 원문으로 조용히 시작", async t => {
  const { ctx, labPage, lsAtSwitch, cells, idb, idbBoard } = await r10Profile(t);
  await removeExternally(labPage, [P.MARKER, P.GUARD]);
  const next = await start(ctx);
  assert.equal(next.screen, "menu", "hold가 아니다(모든 전환 증거가 없으면 미전환 사용자와 구분하지 못한다)");
  assert.deepEqual(await P.heldLeases(next.page), ["shared"], "legacy로 시작");
  const { [P.MARKER]: _m, [P.GUARD]: _g, ...ls } = (await P.allLs(labPage)).raw;
  const { [P.MARKER]: _n, [P.GUARD]: _h, ...atSwitch } = lsAtSwitch.raw;
  assert.deepEqual(ls, atSwitch, "옛 원문은 전환 시점 그대로(최신 IDB 진행이 없다)");
  const legacyBoard = P.parse(ls["sudoku.current"]).board;
  const lost = cells.filter(c => legacyBoard[c] !== idbBoard[c]);
  assert.equal(lost.length, cells.length, "IDB에서 저장한 진행이 legacy 원문에는 없다");
  await P.continueGame(next.page);
  const shown = await Promise.all(cells.map(c => next.page.locator(`.cell[data-index="${c}"]`).textContent()));
  assert.deepEqual(
    shown,
    cells.map(() => ""),
    "화면은 옛 판을 보인다"
  );
  assert.equal(
    await next.page.locator("#save-alert").evaluate(n => n.classList.contains("is-invisible")),
    true,
    "경고 없이 시작"
  );
  log(t, "r10-all-evidence-lost", {
    idbRev: idb.head.rev.n,
    lostCells: lost.length,
    startedAs: "legacy",
    warning: false,
  });
});

/**
 * R2 부분 소실·변조 행렬(완전한 전환 + IDB 진행 rev 3 뒤). 시험대 문서가 직접 지우거나 바꾼다(외부 변경이 시험 대상).
 * remove: 지울 LS 키 · db: DB 삭제 · set: 바꿀 LS 원문 · deny: 새 문서에서 G 읽기 거부 · reason: 기대하는 보류 이유
 */
const LOSS_CASES = {
  "G만 삭제(구 D4 DB+marker·G 없음과 구분 불가)": { remove: [P.GUARD] },
  "DB만 삭제": { db: true },
  "marker만 삭제": { remove: [P.MARKER] },
  "G·marker 삭제(DB만 남음)": { remove: [P.GUARD, P.MARKER] },
  "G·DB 삭제(marker만 남음)": { remove: [P.GUARD], db: true },
  "다른 epoch의 G": { set: { [P.GUARD]: JSON.stringify({ format: 1, epoch: "other-epoch" }) } },
  "형식이 깨진 G": { set: { [P.GUARD]: '{"format":1,"epoch":"e","extra":true}' } },
  "G 읽기 거부": { deny: true },
  "원본 LS 변경": { set: { "sudoku.current": P.plainGame(10, "late") }, reason: "late-legacy" },
};
for (const [name, spec] of Object.entries(LOSS_CASES))
  test(`R2 ${name}: 판 표시 전 hold — 옛 판 첫 프레임·LS/IDB 쓰기·DB 생성·자동 G 기록/삭제·marker 복원 0`, async t => {
    const { ctx, labPage, idb } = await r10Profile(t);
    await labPage.evaluate(
      ([remove, set]) => {
        for (const key of remove) localStorage.removeItem(key);
        for (const [key, text] of Object.entries(set)) localStorage.setItem(key, text);
      },
      [spec.remove ?? [], spec.set ?? {}]
    );
    if (spec.db) await removeExternally(labPage, []);
    if (spec.deny)
      await ctx.addInitScript(() => {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key) {
          if (key === "sudoku.saveTransition") throw new DOMException("injected", "SecurityError");
          return get.call(this, key);
        };
      });
    const lsBefore = await P.allLs(labPage);
    const dbBefore = spec.db ? null : await P.readDb(labPage);
    const next = await start(ctx);
    assert.equal(next.screen, "hold");
    assert.equal(next.reason, spec.reason ?? "startup-evidence");
    assert.equal(P.firstScreen(next.list, "menu"), undefined, "첫 화면 프레임 0");
    assert.equal(P.firstScreen(next.list, "play"), undefined, "옛 판 프레임 0");
    assert.deepEqual(next.writes, [], "LS·IDB 쓰기 0");
    assert.deepEqual(await P.heldLeases(next.page), [], "legacy lease 없음");
    assert.deepEqual(await P.allLs(labPage), lsBefore, "LS 전체 원문 그대로(G 소급 기록·삭제·marker 복원 0)");
    if (dbBefore) assert.deepEqual(await P.readDb(labPage), dbBefore, "DB 그대로");
    else assert.deepEqual(await P.databases(labPage), [], "DB 재생성 0");
    // 읽기 전용 복구 자료에 G의 관측(원문 또는 실패)이 담긴다
    await next.page.locator("#start-status").click();
    const file = readRecoveryFile(
      await P.download(next.page, () => next.page.locator("#save-status-recovery").click())
    );
    assert.ok(file, "복구 파일 형식 검사 통과");
    assert.equal(file.version, 2);
    if (spec.deny)
      assert.deepEqual([file.transition.status, file.transition.problem], ["unreadable", "transition-denied"]);
    else assert.equal(file.transition.data.text, lsBefore.raw[P.GUARD] ?? null, "G 원문 그대로");
    assert.deepEqual(await P.allLs(labPage), lsBefore, "복구 파일 받기도 쓰지 않는다");
    log(t, "r2-loss", {
      case: name,
      idbRev: idb.head.rev.n,
      reason: next.reason,
      writes: next.writes.length,
      guard: lsBefore.raw[P.GUARD] ?? null,
      marker: lsBefore.raw[P.MARKER] ?? null,
      db: dbBefore ? dbBefore.head?.rev.n : null,
      fileTransition: [file.transition.status, file.transition.problem ?? ""],
    });
  });

test("R2 대조군(탐지 한계): origin의 LS와 DB가 모두 사라지면 첫 사용자와 같다 — legacy 빈 시작, 이전 사용을 증명할 단서 0", async t => {
  const { ctx, labPage } = await r10Profile(t);
  await labPage.evaluate(() => localStorage.clear());
  await removeExternally(labPage, []);
  const next = await start(ctx);
  assert.equal(next.screen, "menu", "모든 자료 소실은 탐지하지 못한다");
  assert.deepEqual(await P.heldLeases(next.page), ["shared"]);
  assert.equal(await next.page.locator("#continue-game").isVisible(), false, "이어 할 판이 없다");
  assert.deepEqual(await P.databases(labPage), []);
  log(t, "r2-origin-cleared", { screen: next.screen, ls: (await P.allLs(labPage)).keys });
});

// R1: read every unprojected value independently, including malformed fields.
async function rawReview(lab) {
  const records = await lab.evaluate(
    name =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("save");
          const store = tx.objectStore("save");
          const keys = store.getAllKeys(),
            values = store.getAll();
          tx.oncomplete = () => {
            db.close();
            resolve(Object.fromEntries(keys.result.map((key, i) => [key, values.result[i]])));
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    SAVE_DB
  );
  return { records, ls: await P.allLs(lab) };
}
async function fillReview(lab, n) {
  const { head } = await P.readDb(lab);
  await mutateDb(
    lab,
    `for(let i=0;i<${n};i++){
    const id="test-"+i;
    store.put({format:1,epoch:"${head.epoch}",id,tab:"other",state:i===0?"revoked":"pending"},"intent:"+id);
  }`
  );
}
const reviewDownload = page => P.download(page, () => page.locator("#review-download").click());
async function selectFile(page, text) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#review-file").click()]);
  await chooser.setFiles(
    text === null ? [] : [{ name: "recovery.json", mimeType: "application/json", buffer: Buffer.from(text) }]
  );
}
async function target(page, id) {
  await selectFile(page, await reviewDownload(page));
  await page.locator(`[data-record="${id}"]`).click({ timeout: 6000 });
}
async function twice(page, id) {
  const action = page.locator("#review-" + id);
  const box = await action.boundingBox();
  await action.click();
  assert.deepEqual(await action.boundingBox(), box);
  await action.click();
}
async function fullReview(t) {
  const profile = await idbProfile(t);
  const { labPage, a } = profile;
  await P.continueGame(a);
  await settle(a);
  await fillReview(labPage, 256);
  const cell = P.emptyCells(9, 1)[0];
  await P.enterAt(a, cell, 7);
  await a.locator("#review-open").click();
  await a.locator("#review-download").waitFor({ timeout: 5000 });
  return { ...profile, cell };
}

test("R1 원본 파일만 허용 · 확인 취소 · revoke와 삭제 분리 · 보존과 새 세션", async t => {
  const { ctx, a, labPage, cell } = await fullReview(t);
  const before = await rawReview(labPage);
  const from = await P.mark(a);
  const file = await reviewDownload(a);
  assert.equal(readRecoveryFile(file).memory.data.current.board[cell], "7");
  await selectFile(a, null);
  assert.equal(await a.locator("[data-record]").count(), 0);
  for (const alter of [
    () => "{",
    () => "{}",
    text => text + " ",
    // Keep every disk and memory observation identical. Only the issued file's timestamp differs.
    text => {
      const parsed = JSON.parse(text);
      parsed.capturedAt = new Date(Date.parse(parsed.capturedAt) - 1).toISOString();
      const other = JSON.stringify(parsed);
      assert.notEqual(other, text);
      assert.equal(other.length, text.length);
      assert.ok(readRecoveryFile(other));
      return other;
    },
    text => text.replace('"memory":', '"missing":'),
    text => {
      const other = text.replace('"tab":"other"', '"tab":"older"');
      assert.notEqual(other, text);
      assert.equal(other.length, text.length);
      assert.ok(readRecoveryFile(other));
      return other;
    },
  ]) {
    const issued = (await a.locator("#review-file").count()) ? file : await reviewDownload(a);
    await selectFile(a, alter(issued));
    await a.locator("#review-download, [data-record]").first().waitFor({ timeout: 6000 });
    assert.equal(await a.locator("[data-record]").count(), 0);
  }
  await target(a, "test-1");
  await a.setViewportSize({ width: 360, height: 740 });
  assert.ok(await a.locator("#save-review .dialog-body").evaluate(body => body.scrollWidth <= body.clientWidth));
  await a.locator("#review-revoke").click();
  await a.locator("#review-close").click();
  await a.locator("#save-review").waitFor({ state: "detached" });
  assert.equal(await a.evaluate(() => document.activeElement.id), "review-open");
  assert.deepEqual(P.writes(await P.since(a, from)), []);
  await a.setViewportSize({ width: 1280, height: 800 });
  await a.locator("#review-open").click();
  await target(a, "test-1");
  await twice(a, "revoke");
  await a.getByText(/취소 기록을 확인했어요/).waitFor({ timeout: 5000 });
  before.records["intent:test-1"].state = "revoked";
  assert.deepEqual(await rawReview(labPage), before);
  assert.equal(await a.locator("#review-resume").count(), 0);
  await a.getByRole("button", { name: "처음으로" }).click();
  await reviewDownload(a);
  await selectFile(a, file);
  await a.locator("#review-download").waitFor();
  assert.deepEqual(await rawReview(labPage), before);
  await target(a, "test-1");
  await twice(a, "delete");
  await a.locator("#review-resume, #review-inspect").first().waitFor({ timeout: 5000 });
  delete before.records["intent:test-1"];
  assert.deepEqual(await rawReview(labPage), before);
  assert.equal((await P.readDb(labPage)).intents.length, 255);
  const [next] = await Promise.all([ctx.waitForEvent("page"), a.locator("#review-resume").click()]);
  await next.locator('body[data-screen="menu"]').waitFor({ timeout: 10000 });
  assert.equal(await next.evaluate(() => window.opener === null), true);
  await P.continueGame(next);
  await settle(next);
  assert.equal(P.parse((await P.readDb(labPage)).head.raw["sudoku.current"]).board[cell], "0");
  await a.getByRole("button", { name: "처음으로" }).click();
  assert.equal(readRecoveryFile(await reviewDownload(a)).memory.data.current.board[cell], "7");
  await mutateDb(
    labPage,
    `store.put(${JSON.stringify(before.records["intent:test-0"]).replace("test-0", "test-1")},"intent:test-1")`
  );
  const full = await rawReview(labPage);
  await P.enterAt(next, cell, 8);
  await next.locator("#review-open").waitFor();
  assert.deepEqual(await rawReview(labPage), full);
});

test("R1 승인 뒤 같은 키 교체·타 기록·같은 rev 판 한 칸·source·epoch·손상·문서 변경은 쓰기 0", async t => {
  const { a, labPage, cell } = await fullReview(t);
  const { records } = await rawReview(labPage);
  const head = structuredClone(records.head);
  const game = P.parse(head.raw["sudoku.current"]);
  game.board = game.board.slice(0, cell) + "3" + game.board.slice(cell + 1);
  head.raw["sudoku.current"] = JSON.stringify(game);
  const from = await P.mark(a);
  for (const [key, value] of [
    ["intent:test-0", { ...records["intent:test-0"], tab: "replacement" }],
    ["intent:test-3", { ...records["intent:test-3"], tab: "peer" }],
    ["head", head],
    ["migration-source", { ...records["migration-source"], raw: {} }],
    ["intent:test-0", { ...records["intent:test-0"], epoch: "foreign" }],
    ["intent:test-3", { ...records["intent:test-3"], id: "wrong" }],
    ["intent:test-0", {}],
  ]) {
    await target(a, "test-0");
    await mutateDb(labPage, `store.put(${JSON.stringify(value)},"${key}")`);
    const before = await rawReview(labPage);
    await twice(a, "delete");
    await a.locator("#review-inspect").waitFor({ timeout: 4000 });
    assert.deepEqual(await rawReview(labPage), before, key);
    await mutateDb(labPage, `store.put(${JSON.stringify(records[key])},"${key}")`);
  }
  await target(a, "test-0");
  await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  await twice(a, "delete");
  await a.locator("#review-inspect").waitFor({ timeout: 4000 });
  assert.deepEqual(P.writes(await P.since(a, from)), []);
  assert.deepEqual((await rawReview(labPage)).records, records);
});

for (const writerWins of [true, false])
  test(
    "R1 실제 두 탭 255→256 · " + (writerWins ? "commit 선행이면 취소 거절" : "취소 선행이면 늦은 commit 거절"),
    async t => {
      const { ctx, labPage, a } = await idbProfile(t);
      await P.continueGame(a);
      await settle(a);
      await fillReview(labPage, 255);
      assert.equal((await P.readDb(labPage)).intents.length, 255);
      await a.evaluate(() => window.__gate("prepare", "hold"));
      const cell = P.emptyCells(9, 1)[0];
      await P.enterAt(a, cell, 6);
      await a.waitForFunction(() => window.__held.length > 0);
      const disk = await rawReview(labPage);
      const keys = Object.keys(disk.records).filter(k => k.startsWith("intent:"));
      assert.equal(keys.length, 256);
      const key = keys.find(k => !k.startsWith("intent:test-"));
      const { page: b, writes } = await start(ctx);
      assert.deepEqual(writes, []);
      if (!(await b.locator("#save-status[open]").count())) await b.locator("#save-alert").click();
      await b.locator("#review-open").click();
      await target(b, disk.records[key].id);
      const from = await P.mark(b);
      if (writerWins) {
        await a.evaluate(() => window.__release("prepare"));
        await settle(a);
        const after = await rawReview(labPage);
        assert.equal(P.parse(after.records.head.raw["sudoku.current"]).board[cell], "6");
        await twice(b, "revoke");
        await b.locator("#review-inspect").waitFor({ timeout: 4000 });
        assert.deepEqual(P.writes(await P.since(b, from)), []);
        assert.deepEqual(await rawReview(labPage), after);
      } else {
        await twice(b, "revoke");
        await b.getByText(/취소 기록을 확인했어요/).waitFor({ timeout: 5000 });
        disk.records[key].state = "revoked";
        assert.deepEqual(await rawReview(labPage), disk);
        await a.evaluate(() => window.__release("prepare"));
        await settle(a);
        assert.deepEqual(await rawReview(labPage), disk);
        assert.equal(await a.locator("#save-alert .btn-label").innerText(), "다시 열기");
      }
    }
  );

test("R1 삭제 완료 전달 전 닫기 · 재조회만, 자동 재실행 0", async t => {
  const { a, labPage } = await fullReview(t);
  const before = await rawReview(labPage);
  await target(a, "test-0");
  await a.evaluate(() => window.__gate("cleanup", "hold"));
  const from = await P.mark(a);
  await twice(a, "delete");
  await a.waitForFunction(() => window.__held.length > 0);
  delete before.records["intent:test-0"];
  assert.deepEqual(await rawReview(labPage), before);
  await a.locator("#review-close").click();
  await a.locator("#save-review").waitFor({ state: "detached" });
  await a.evaluate(() => window.__release("cleanup"));
  await a.locator("#review-open").click();
  await a.locator("#review-inspect").click();
  await a.getByText(/이전 요청의 성공 여부는 알 수 없어요/).waitFor();
  assert.deepEqual(await rawReview(labPage), before);
  assert.equal(P.writes(await P.since(a, from)).length, 1);
});

test("R1 메모리 재검증 · 판/시도/미저장 키 변경 거절 · marker 원문 변경 시 권위 보류", async t => {
  const { a, labPage } = await fullReview(t);
  const before = await rawReview(labPage);
  const from = await P.mark(a);
  // Inject a changed capture at the product memory boundary. Never touch the live game.
  await a.evaluate(() => {
    const clone = window.structuredClone;
    window.structuredClone = (value, ...args) => {
      const result = clone(value, ...args);
      if (result?.pendingJobs && result?.current?.board) {
        if (window.change === "board") result.current.board = "0".repeat(81);
        if (window.change === "attempt") result.current.attemptId = "other";
        if (window.change === "pending") result.pending.push("sudoku.settings");
      }
      return result;
    };
  });
  for (const change of ["board", "attempt", "pending"]) {
    await target(a, "test-0");
    await a.evaluate(mode => {
      window.change = mode;
    }, change);
    await twice(a, "delete");
    await a.locator("#review-download").waitFor({ timeout: 5000 });
    await a.evaluate(() => {
      window.change = null;
    });
    assert.deepEqual(await rawReview(labPage), before, change);
  }
  await target(a, "test-0");
  await labPage.evaluate(key => localStorage.setItem(key, localStorage.getItem(key) + " "), P.MARKER);
  const changed = await rawReview(labPage);
  await twice(a, "delete");
  await a.locator("#review-close").click();
  await a.getByText("저장 자료가 서로 달라서 저장을 멈췄어요", { exact: true }).first().waitFor();
  assert.deepEqual(P.writes(await P.since(a, from)), []);
  assert.deepEqual(await rawReview(labPage), changed);
});

test("R1 완료 직후 LS 변경은 사후 보류 · 완료 추정/롤백/재실행 0", async t => {
  const { a, labPage } = await fullReview(t);
  await target(a, "test-0");
  await a.evaluate(() => window.__gate("cleanup", "hold"));
  const from = await P.mark(a);
  await twice(a, "delete");
  await a.waitForFunction(() => window.__held.length > 0);
  await labPage.evaluate(() => localStorage.setItem("sudoku.current", "null"));
  const after = await rawReview(labPage);
  assert.equal(Object.hasOwn(after.records, "intent:test-0"), false);
  await a.evaluate(() => window.__release("cleanup"));
  await a.getByText(/처리 결과를 확인할 수 없어요/).waitFor({ timeout: 5000 });
  assert.equal(await a.locator("#review-resume").count(), 0);
  await a.locator("#review-close").click();
  assert.match(await a.locator("#save-status").innerText(), /저장 자료가 서로 달라서/);
  assert.deepEqual(await rawReview(labPage), after);
  assert.equal(P.writes(await P.since(a, from)).length, 1);
});

test("R1 새 문서 인계 중 재포화하면 시작 hold · 원래 탭 보존", async t => {
  const { ctx, a, labPage } = await fullReview(t);
  const before = await rawReview(labPage);
  await target(a, "test-0");
  await twice(a, "delete");
  await a.locator("#review-resume").waitFor();
  await ctx.route("**/index.html*", async route => {
    await mutateDb(labPage, `store.put(${JSON.stringify(before.records["intent:test-0"])},"intent:test-0")`);
    await route.continue();
  });
  const [next] = await Promise.all([ctx.waitForEvent("page"), a.locator("#review-resume").click()]);
  await next.locator('body[data-screen="hold"]').waitFor({ timeout: 10000 });
  assert.deepEqual(P.writes(await P.events(next)), []);
  assert.deepEqual(await rawReview(labPage), before);
  assert.equal(await a.locator("#save-review[open]").count(), 1);
});

test("R1 취소 응답이 오기 전에 문서 종료 · 새 문서가 tombstone 재조회", async t => {
  const { ctx, a, labPage } = await fullReview(t);
  const before = await rawReview(labPage);
  await target(a, "test-1");
  await a.evaluate(() => window.__gate("other", "hold"));
  await twice(a, "revoke");
  await a.waitForFunction(() => window.__held.some(item => item.kind === "other"));
  before.records["intent:test-1"].state = "revoked";
  assert.deepEqual(await rawReview(labPage), before);
  await a.close();
  const { page, writes } = await start(ctx);
  assert.deepEqual(writes, []);
  if (!(await page.locator("#save-status[open]").count())) await page.locator("#save-alert").click();
  await page.locator("#review-open").click();
  await page.locator("#review-inspect").click();
  await page
    .locator("#save-review")
    .getByText(/작업 "test-1" .*취소됨/)
    .waitFor({ timeout: 6000 });
  assert.deepEqual(await rawReview(labPage), before);
  assert.deepEqual(P.writes(await P.events(page)), []);
});

// Hold only the new document's real WebCrypto result, after its first snapshot.
for (const change of ["head", "replace", "refill", "hash", "cancel"]) {
  test("R1 digest 대기 중 변경은 첫 화면부터 hold · " + change, async t => {
    const { ctx, a, labPage, cell } = await fullReview(t);
    const before = await rawReview(labPage);
    await target(a, "test-0");
    await twice(a, "delete");
    await a.locator("#review-resume").waitFor();
    await ctx.addInitScript(() => {
      if (!location.hash.startsWith("#review-saved-")) return;
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = async (...args) => {
        const result = await digest(...args);
        await new Promise(resolve => {
          window.releaseDigest = resolve;
        });
        return result;
      };
    });
    const [next] = await Promise.all([ctx.waitForEvent("page"), a.locator("#review-resume").click()]);
    await next.waitForFunction(() => typeof window.releaseDigest === "function", null, { timeout: 8000 });
    assert.equal(await next.evaluate(() => document.body.dataset.screen), "starting");
    const expected = await rawReview(labPage);
    const { records } = expected;
    assert.equal(Object.keys(records).filter(key => key.startsWith("intent:")).length, 255);
    if (change === "head") {
      const head = records.head;
      head.rev = { n: head.rev.n + 1, tab: "peer" };
      head.receipt = { id: "late-commit", outcome: "saved" };
      const game = P.parse(head.raw["sudoku.current"]);
      game.board = game.board.slice(0, cell) + "3" + game.board.slice(cell + 1);
      head.raw["sudoku.current"] = JSON.stringify(game);
      await mutateDb(labPage, `store.put(${JSON.stringify(head)},"head")`);
    } else if (change === "replace" || change === "refill") {
      const key = change === "replace" ? "intent:test-1" : "intent:test-0";
      records[key] = { ...before.records[key], tab: "peer", state: "pending" };
      await mutateDb(labPage, `store.put(${JSON.stringify(records[key])},"${key}")`);
    } else if (change === "hash") await next.evaluate(() => history.replaceState(null, "", "#changed"));
    else await next.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    assert.deepEqual(expected.ls, before.ls);
    assert.deepEqual(await rawReview(labPage), expected);
    await next.evaluate(() => window.releaseDigest());
    await next.waitForFunction(() => document.body.dataset.screen !== "starting");
    await settle(next);
    const trace = await P.events(next);
    const screens = trace.filter(e => e.kind === "screen").map(e => e.detail);
    const writes = P.writes(trace);
    log(t, "review-digest", { change, screens, writes: writes.map(e => e.kind) });
    assert.deepEqual([...new Set(screens)], ["starting", "hold"]);
    // 판정 전 pagehide는 기존 계약대로 취소(cancelled), 나머지는 시작 대조 거절(startup-error)
    assert.equal(
      await next.locator("#start-panel").getAttribute("data-hold-reason"),
      change === "cancel" ? "cancelled" : "startup-error"
    );
    assert.deepEqual(writes, []);
    assert.equal(await next.locator("#continue-game").isVisible(), false);
    assert.equal(await a.locator("#save-review[open]").count(), 1);
    await a.locator("#review-close").click();
    const recovery = readRecoveryFile(await P.download(a, () => a.locator("#save-status-recovery").click()));
    assert.equal(recovery.memory.data.current.board[cell], "7");
    assert.equal(recovery.memory.data.current.attemptId, P.parse(before.records.head.raw["sudoku.current"]).attemptId);
    assert.deepEqual(await rawReview(labPage), expected);
  });
}

// ───────── R2 × R1: G is part of the approved exact snapshot ─────────

for (const change of ["changed", "removed", "denied"])
  test(`R1·R2 승인 뒤 G ${change}: 정리 중지·권위 보류, 쓰기 0, 증거·미저장 진행 보존`, async t => {
    const { a, labPage, cell } = await fullReview(t);
    await target(a, "test-0");
    const from = await P.mark(a);
    if (change === "changed")
      await labPage.evaluate(key => localStorage.setItem(key, localStorage.getItem(key) + " "), P.GUARD);
    if (change === "removed") await labPage.evaluate(key => localStorage.removeItem(key), P.GUARD);
    if (change === "denied")
      await a.evaluate(key => {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (name) {
          if (name === key) throw new DOMException("injected", "SecurityError");
          return get.call(this, name);
        };
      }, P.GUARD);
    const changed = await rawReview(labPage);
    await twice(a, "delete");
    await settle(a);
    // 승인 뒤 G가 다르면 정산 트랜잭션 전에 멈춘다: 판정 문구를 기다리기 전에 쓰기와 원문부터 단언한다
    assert.deepEqual(P.writes(await P.since(a, from)), [], "정리·head·LS 쓰기 0");
    assert.deepEqual(await rawReview(labPage), changed, "증거 256개·G·LS 그대로");
    await a.locator("#review-close").click();
    await a.getByText("저장 자료가 서로 달라서 저장을 멈췄어요", { exact: true }).first().waitFor({ timeout: 5000 });
    if (change !== "denied") {
      const recovery = readRecoveryFile(await P.download(a, () => a.locator("#save-status-recovery").click()));
      assert.equal(recovery.memory.data.current.board[cell], "7", "미저장 진행 보존");
      assert.equal(recovery.transition.data.text, changed.ls.raw[P.GUARD] ?? null);
    }
    log(t, "r1-guard", { change, writes: 0 });
  });

test("R1·R2 정리 완료 응답 전 G 변경은 사후 보류 · 성공 추정/롤백/재실행 0", async t => {
  const { a, labPage } = await fullReview(t);
  await target(a, "test-0");
  await a.evaluate(() => window.__gate("cleanup", "hold"));
  const from = await P.mark(a);
  await twice(a, "delete");
  await a.waitForFunction(() => window.__held.length > 0);
  await labPage.evaluate(key => localStorage.setItem(key, JSON.stringify({ format: 1, epoch: "late" })), P.GUARD);
  const after = await rawReview(labPage);
  assert.equal(Object.hasOwn(after.records, "intent:test-0"), false, "IDB 정리는 이미 끝났다(LS와 원자화 불가)");
  await a.evaluate(() => window.__release("cleanup"));
  await a.getByText(/처리 결과를 확인할 수 없어요/).waitFor({ timeout: 5000 });
  assert.equal(await a.locator("#review-resume").count(), 0, "재개 0");
  await a.locator("#review-close").click();
  assert.match(await a.locator("#save-status").innerText(), /저장 자료가 서로 달라서/);
  assert.deepEqual(await rawReview(labPage), after);
  assert.equal(P.writes(await P.since(a, from)).length, 1, "승인한 삭제 한 건 밖의 쓰기 0");
});

test("R1·R2 새 탭 재개 digest 대기 중 G 변경은 첫 화면부터 hold · 원래 탭 보존", async t => {
  const { ctx, a, labPage, cell } = await fullReview(t);
  await target(a, "test-0");
  await twice(a, "delete");
  await a.locator("#review-resume").waitFor();
  await ctx.addInitScript(() => {
    if (!location.hash.startsWith("#review-saved-")) return;
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args) => {
      const result = await digest(...args);
      await new Promise(resolve => {
        window.releaseDigest = resolve;
      });
      return result;
    };
  });
  const [next] = await Promise.all([ctx.waitForEvent("page"), a.locator("#review-resume").click()]);
  await next.waitForFunction(() => typeof window.releaseDigest === "function", null, { timeout: 8000 });
  assert.equal(await next.evaluate(() => document.body.dataset.screen), "starting");
  await labPage.evaluate(key => localStorage.setItem(key, localStorage.getItem(key) + "\n"), P.GUARD);
  const expected = await rawReview(labPage);
  await next.evaluate(() => window.releaseDigest());
  await next.waitForFunction(() => document.body.dataset.screen !== "starting");
  await settle(next);
  const trace = await P.events(next);
  const screens = trace.filter(e => e.kind === "screen").map(e => e.detail);
  assert.deepEqual([...new Set(screens)], ["starting", "hold"]);
  assert.equal(await next.locator("#start-panel").getAttribute("data-hold-reason"), "startup-error");
  assert.deepEqual(P.writes(trace), []);
  assert.equal(await a.locator("#save-review[open]").count(), 1, "원래 탭 유지");
  await a.locator("#review-close").click();
  const recovery = readRecoveryFile(await P.download(a, () => a.locator("#save-status-recovery").click()));
  assert.equal(recovery.memory.data.current.board[cell], "7");
  assert.deepEqual(await rawReview(labPage), expected);
  log(t, "review-digest", { change: "guard", screens, writes: 0 });
});
