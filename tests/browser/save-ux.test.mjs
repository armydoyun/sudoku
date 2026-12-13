// SAVE-01D3-R1: 신규 저장 권위의 상태를 기존 머리글 표시·저장 상태 창으로 보여 준다. 실제 제품 시작 조립(IDB)과
// D 보류 전용 조립에서, 상태별 문구·허용 동작·낡은 버튼 보호·판 좌표 불변을 실제 Chromium으로 확인한다.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createGame, serializeGame } from "../../js/core/game.js";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";
import { useHoldStartup, useProductStartup } from "./helpers/save-product.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

/** 같은 프로필의 연습장 탭(저장소 준비)과 제품 시작 조립으로 연 탭 */
async function product(t, { recovery = false } = {}) {
  const context = await browser.newContext({ acceptDownloads: true });
  t.after(() => context.close());
  const peer = await context.newPage();
  const lab = server.origin + "/ux-peer.html";
  await peer.route(lab, route => route.fulfill({ contentType: "text/html", body: "<title>Save UX peer</title>" }));
  await peer.goto(lab);
  const initial = { ...serializeGame(createGame(42, "easy")), attemptId: "initial" };
  assert.equal(
    await peer.evaluate(async initial => {
      const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
      const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
      localStorage.setItem("sudoku.current", JSON.stringify(initial));
      const result = await migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: "migration",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
      });
      window.peer = await openAuthority({ name: SAVE_DB, epoch: result.epoch, tab: "peer" });
      return result.kind;
    }, initial),
    "migrated"
  );
  const page = await context.newPage();
  await useProductStartup(page, { recovery });
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveSession && window.testStartup.store.status === "clean");
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  return { page, peer, context };
}

const openPlay = async page => {
  await page.locator("#continue-game").click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
};
const enterDigit = async page => {
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press("5");
};
const boardBox = page => page.locator("#board").boundingBox();
const alertShown = page => page.locator("#save-alert:not(.is-invisible)").waitFor();
const heading = page => page.locator("#save-status-heading").textContent();
const buttons = page =>
  page.evaluate(() => [...document.querySelectorAll("#save-status .save-actions button")].map(b => b.id));
const settled = page => page.waitForFunction(() => window.testStartup.store.status !== "dirty");

test("a healthy IDB product keeps the header quiet and shows no storage indicator", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await enterDigit(page);
  await settled(page);
  assert.equal(await page.locator("#save-alert").evaluate(el => el.classList.contains("is-invisible")), true);
  assert.equal(await page.locator("#save-status").evaluate(el => el.open), false);
});

test("quota failure names its cause, keeps the board still, and the same job saves after space returns", async t => {
  const { page } = await product(t);
  await openPlay(page);
  const before = await boardBox(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.restoreQuota = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") throw new DOMException("injected", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await enterDigit(page);
  await alertShown(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장 공간이 부족해요");
  assert.equal(await page.locator("#save-alert .btn-label").textContent(), "저장 안 됨");
  assert.deepEqual(await buttons(page), [
    "save-status-retry",
    "save-status-recovery",
    "save-status-recovery-cancel",
    "save-status-backup",
  ]);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-close");
  assert.deepEqual(await boardBox(page), before, "상태가 바뀌어도 판 좌표는 그대로");

  await page.locator("#save-status-retry").click();
  await page.waitForFunction(() =>
    /아직 저장하지 못했어요/.test(document.querySelector("#save-status .notice-slot").textContent)
  );
  assert.equal(await heading(page), "저장 공간이 부족해요");
  await page.evaluate(() => window.restoreQuota());
  await page.locator("#save-status-retry").click();
  await page.waitForFunction(
    () => document.querySelector("#save-status .notice-slot").textContent === "모두 저장했어요."
  );
  assert.equal(await heading(page), "저장했어요");
  assert.equal(await page.locator("#save-alert").evaluate(el => el.classList.contains("is-invisible")), true);
  assert.equal(await page.locator("#sr-status").textContent(), "모두 저장했어요.");
  assert.deepEqual(await boardBox(page), before);
});

test("evidence limit stops new saves and offers files only, no retry", async t => {
  const { page, peer } = await product(t);
  await openPlay(page);
  await peer.evaluate(async () => {
    const { nativeTx } = await import("/tests/browser/helpers/recovery-d1.mjs");
    await nativeTx("readwrite", store => {
      for (let i = 0; i < 256; i++) store.put({ other: true }, `intent:other-writer-${i}`);
      return () => 0;
    });
  });
  await enterDigit(page);
  await alertShown(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "새 저장을 멈췄어요");
  assert.deepEqual(
    await buttons(page),
    ["save-status-recovery", "save-status-recovery-cancel", "save-status-backup"],
    "파일만 있고 재시도·정리는 없다"
  );
});

test("an unconfirmed save is confirmed by the same job, never replayed or offered a new save", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
    window.planCount = 0;
  });
  await enterDigit(page);
  await alertShown(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장을 마쳤는지 확인이 필요해요");
  assert.deepEqual(await buttons(page), ["save-status-confirm", "save-status-recovery", "save-status-recovery-cancel"]);
  assert.equal(
    await page.locator("#save-status-backup").count(),
    0,
    "보류 중에는 진행 판을 다시 저장해 보는 백업을 내지 않는다"
  );
  await page.locator("#save-status-confirm").click();
  await page.waitForFunction(
    () => document.querySelector("#save-status .notice-slot").textContent === "저장된 것을 확인했어요."
  );
  assert.equal(await heading(page), "저장했어요");
  assert.equal(await page.locator("#save-alert").evaluate(el => el.classList.contains("is-invisible")), true);
});

test("a changed stored state shows a mismatch with the file only, and a failed reread shows reopen", async t => {
  const authority = await product(t);
  await authority.page.evaluate(async () => {
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"changed-by-another-document"}');
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await alertShown(authority.page);
  await authority.page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(authority.page), "저장 자료가 서로 달라서 저장을 멈췄어요");
  assert.deepEqual(
    await buttons(authority.page),
    ["save-status-recovery", "save-status-recovery-cancel", "save-status-reload"],
    "다시 열기는 두 번 확인"
  );

  const other = await product(t);
  await other.page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (scope, mode, options) {
      if (mode === "readonly") throw new DOMException("", "InvalidStateError");
      return transaction.call(this, scope, mode, options);
    };
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  await alertShown(other.page);
  await other.page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(other.page), "저장을 계속하려면 다시 열어야 해요");
  assert.deepEqual(await buttons(other.page), [
    "save-status-recovery",
    "save-status-recovery-cancel",
    "save-status-reload",
  ]);
});

test("a read failure shows that saved data cannot be opened and recheck reads again", async t => {
  const { page } = await product(t);
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    window.restoreRead = () => (IDBDatabase.prototype.transaction = transaction);
    IDBDatabase.prototype.transaction = function (scope, mode, options) {
      if (mode === "readonly") throw new DOMException("", "InvalidStateError");
      return transaction.call(this, scope, mode, options);
    };
    dispatchEvent(new Event("focus"));
  });
  await alertShown(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장 자료를 열 수 없어요");
  assert.deepEqual(await buttons(page), ["save-status-recheck", "save-status-recovery", "save-status-recovery-cancel"]);
  await page.evaluate(() => window.restoreRead());
  await page.locator("#save-status-recheck").click();
  await page.waitForFunction(
    () => document.querySelector("#save-status .notice-slot").textContent === "저장 자료를 다시 읽었어요."
  );
  assert.equal(await heading(page), "저장했어요");
});

test("a stale button from an earlier state cannot run in the current state", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") throw new DOMException("injected", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  const outcome = await page.evaluate(async () => {
    const { store } = window.testStartup;
    const stale = document.getElementById("save-status-retry");
    const calls = [];
    const retry = store.retry;
    store.retry = (...args) => (calls.push("retry"), retry.apply(store, args));
    // 이 탭의 상태가 다시 열기 필요로 바뀐다 → 창은 새 상태로 다시 그려지고, 붙잡아 둔 낡은 버튼은 떨어져 있다
    store.requireRevalidation();
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (scope, mode, options) {
      if (mode === "readonly") throw new DOMException("", "InvalidStateError");
      return transaction.call(this, scope, mode, options);
    };
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    await new Promise(resolve => setTimeout(resolve, 300));
    stale.click();
    await new Promise(resolve => setTimeout(resolve, 100));
    return { calls, detached: !stale.isConnected, heading: document.getElementById("save-status-heading").textContent };
  });
  assert.deepEqual(outcome.calls, []);
  assert.equal(outcome.detached, true);
  assert.equal(outcome.heading, "저장을 계속하려면 다시 열어야 해요");
});

/** 보류 전용 조립: 실제 index.html의 머리글·상태 창에 읽기·내보내기만 연결한다 */
async function held(t, { marker = true, locks = true, legacy = {} } = {}) {
  const context = await browser.newContext({ acceptDownloads: true });
  t.after(() => context.close());
  const lab = await context.newPage();
  const url = server.origin + "/ux-hold.html";
  await lab.route(url, route => route.fulfill({ contentType: "text/html", body: "<title>Hold fixture</title>" }));
  await lab.goto(url);
  await lab.evaluate(
    ({ marker, legacy }) => {
      for (const [key, text] of Object.entries(legacy)) localStorage.setItem(key, text);
      if (marker) localStorage.setItem("sudoku.saveAuthority", JSON.stringify({ format: 1, epoch: "lonely" }));
    },
    { marker, legacy }
  );
  const page = await context.newPage();
  if (!locks) await page.addInitScript(() => Object.defineProperty(navigator, "locks", { get: () => undefined }));
  await useHoldStartup(page);
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveStatus);
  return page;
}

test("a held start with disagreeing evidence offers reading and the recovery file only", async t => {
  const page = await held(t, { legacy: { "sudoku.current": '{"keep":"me"}' } });
  assert.equal(await page.locator("#save-alert").evaluate(el => el.classList.contains("is-invisible")), false);
  assert.equal(await page.locator("#save-alert .btn-label").textContent(), "저장 멈춤");
  await page.locator("#save-alert").click();
  assert.equal(await heading(page), "저장 자료가 서로 달라서 저장을 멈췄어요");
  assert.deepEqual(await buttons(page), ["save-status-recovery", "save-status-recovery-cancel"]);
  assert.equal(await page.locator("#save-status-recovery-cancel").isDisabled(), true);
  assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), '{"keep":"me"}');
});

test("a held start without the shared lock reports an unreadable environment and may reopen", async t => {
  const page = await held(t, { marker: false, locks: false });
  await page.locator("#save-alert").click();
  assert.equal(await heading(page), "저장 자료를 열 수 없어요");
  assert.deepEqual(await buttons(page), ["save-status-recovery", "save-status-recovery-cancel", "save-status-reload"]);
  await page.locator("#save-status-reload").click();
  assert.equal(await page.evaluate(() => window.testReloaded), true);
});
