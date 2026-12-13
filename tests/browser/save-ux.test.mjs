// SAVE-01D3-R1: 신규 저장 권위의 상태를 기존 머리글 표시·저장 상태 창으로 보여 준다. 실제 제품 시작 조립(IDB)과
// D 보류 전용 조립에서, 상태별 문구·허용 동작·낡은 버튼 보호·판 좌표 불변을 실제 Chromium으로 확인한다.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { readRecoveryFile } from "../../js/app/save-recovery-format.js";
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
async function held(t, { marker = true, locks = true, legacy = {}, idb = null } = {}) {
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
  // 실제 IDB(전환 완료 상태)를 만들고 필요한 레코드만 지우거나 LS 원본을 바꿔 보류를 만든다
  if (idb)
    await lab.evaluate(async idb => {
      const d1 = await import("/tests/browser/helpers/recovery-d1.mjs");
      await d1.seed({ "sudoku.current": '{"seeded":true}' });
      await d1.nativeTx("readwrite", store => {
        for (const key of idb.remove ?? []) store.delete(key);
        for (const key of idb.add ?? []) store.put({ other: true }, key);
        return () => 0;
      });
      if (idb.dropMarker) localStorage.removeItem("sudoku.saveAuthority");
      if (idb.legacyChange) localStorage.setItem("sudoku.current", idb.legacyChange);
    }, idb);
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

const quotaFault = page =>
  page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.restoreQuota = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") throw new DOMException("injected", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
const reportLines = page =>
  page.evaluate(() => [...document.querySelectorAll("#save-status-recovery-report li")].map(li => li.textContent));
const status = page => page.locator("#save-status .notice-slot").textContent();
const download = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), click()]);
  assert.equal(await file.failure(), null);
  const text = await readFile(await file.path(), "utf8");
  return { file, text, recovery: readRecoveryFile(text) };
};

test("recovery from a failed live save reads only, keeps the unsaved work, and reports what it collected", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  const before = await page.evaluate(() => ({
    waiting: window.testStartup.store.waitingIds,
    status: window.testStartup.store.status,
    memory: JSON.stringify(window.testSaveSession.memoryRecovery()),
  }));
  await page.evaluate(async () => {
    const { audit } = await import("/tests/browser/helpers/recovery-d1.mjs");
    window.stopAudit = audit();
  });
  const box = await boardBox(page);
  const { file, recovery } = await download(page, () => page.locator("#save-status-recovery").click());
  assert.ok(recovery, "내려받은 파일을 별도 해석기가 읽는다");
  assert.match(file.suggestedFilename(), /^sudoku-recovery-.*\.json$/);
  assert.equal(recovery.memory.status, "read");
  assert.ok(recovery.memory.data.pending, "저장하지 못한 진행이 파일에 담겼다");
  await page.waitForFunction(() => /요청했어요/.test(document.querySelector("#save-status .notice-slot").textContent));
  assert.doesNotMatch(await status(page), /저장했어요|저장됐어요/);
  const lines = await reportLines(page);
  assert.equal(lines[0], "읽을 수 있는 자료를 모두 담았어요.");
  assert.ok(lines.some(line => line.startsWith("이 탭에만 남은 진행: 담았어요")));
  assert.ok(lines.includes("이 탭의 진행을 파일에 담았어요. 파일은 받은 때의 사본이에요."));
  const calls = await page.evaluate(() => window.stopAudit());
  assert.deepEqual(calls.writes, [], "복구 자료를 받는 동안 어떤 저장도 쓰지 않았다");
  assert.ok(calls.modes.every(mode => mode === "readonly"));
  const after = await page.evaluate(() => ({
    waiting: window.testStartup.store.waitingIds,
    status: window.testStartup.store.status,
    memory: JSON.stringify(window.testSaveSession.memoryRecovery()),
  }));
  assert.deepEqual(after, before, "대기 작업·상태·메모리 그대로(재시도·persist 없음)");
  assert.deepEqual(await boardBox(page), box);
  assert.equal(await heading(page), "저장 공간이 부족해요", "받은 뒤에도 같은 확정 실패");
});

test("a partly unreadable collection is reported as partial and never says the tab's work is safe", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  await page.evaluate(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...rest) {
      if (name === "sudoku.save") throw new DOMException("", "SecurityError");
      return open.call(this, name, ...rest);
    };
  });
  const { recovery } = await download(page, () => page.locator("#save-status-recovery").click());
  assert.equal(recovery.observedHead.status, "unreadable");
  assert.equal(recovery.memory.status, "read");
  const lines = await reportLines(page);
  assert.equal(lines[0], "일부만 담았어요.");
  assert.ok(lines.includes("지금 읽은 저장된 판과 기록: 읽지 못했어요"));
  assert.ok(lines.includes("이 탭의 진행은 담았지만, 일부 자료를 읽지 못해 파일이 완전하다고 할 수 없어요."));
  assert.doesNotMatch([await status(page), ...lines].join("\n"), /안전|보존/);
});

test("a held start reports a missing database as a loss while a pristine one is not damage", async t => {
  const lost = await held(t, { legacy: { "sudoku.current": '{"keep":"me"}' } });
  await lost.locator("#save-alert").click();
  const first = await download(lost, () => lost.locator("#save-status-recovery").click());
  assert.equal(first.recovery.legacy.data.raw["sudoku.current"], '{"keep":"me"}');
  assert.equal(first.recovery.observedHead.problem, "database-absent");
  const lines = await reportLines(lost);
  assert.equal(lines[0], "일부만 담았어요.");
  assert.ok(lines.includes("지금 읽은 저장된 판과 기록: 있어야 하는데 찾지 못했어요"));
  assert.ok(lines.includes("이 탭에만 남은 진행: 이번에는 해당 없어요"));
  assert.ok(lines.includes("이전에 열려 있던 문서의 이 탭 진행은 읽을 수 없어요."));
  assert.equal(await lost.evaluate(() => localStorage.getItem("sudoku.current")), '{"keep":"me"}', "원본 무변경");

  const pristine = await held(t, { marker: false, locks: false });
  await pristine.locator("#save-alert").click();
  await download(pristine, () => pristine.locator("#save-status-recovery").click());
  const clean = await reportLines(pristine);
  assert.equal(clean[0], "읽을 수 있는 자료를 모두 담았어요.");
  assert.ok(clean.includes("지금 읽은 저장된 판과 기록: 없어요(처음부터 없는 것은 정상이에요)"));
});

test("cancelling while collecting is observed and no file is requested", async t => {
  const page = await held(t, { legacy: { "sudoku.current": "{}" } });
  await page.evaluate(() => {
    window.testRecoveryGate = new Promise(resolve => (window.openGate = resolve));
    window.downloads = 0;
    document.addEventListener("click", event => event.target.closest?.("a[download]") && window.downloads++, true);
  });
  await page.locator("#save-alert").click();
  assert.equal(await page.locator("#save-status-recovery-cancel").isDisabled(), true);
  await page.locator("#save-status-recovery").click();
  assert.equal(await page.locator("#save-status-recovery-cancel").isDisabled(), false);
  await page.locator("#save-status-recovery-cancel").click();
  await page.evaluate(() => window.openGate());
  await page.waitForFunction(() => /취소했어요/.test(document.querySelector("#save-status .notice-slot").textContent));
  assert.equal(await page.evaluate(() => window.downloads), 0);
  assert.equal(await page.locator("#save-status-recovery-cancel").isDisabled(), true);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-recovery", "초점은 받기 버튼으로");
});

// 세 화면 크기: 상태 창(결과 목록 포함)이 가로로 넘치지 않고, 버튼 내용은 턱을 뺀 면의 가운데(1px 안)이며, 터치 목표는 44px 이상
const audit = page =>
  page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > window.innerWidth) problems.push("문서 가로 넘침");
    const dialog = document.querySelector("#save-status");
    if (dialog.scrollWidth > dialog.clientWidth + 1) problems.push(`창 가로 넘침 ${dialog.scrollWidth}`);
    const room = dialog.getBoundingClientRect();
    if (room.left < -0.5 || room.right > window.innerWidth + 0.5) problems.push("창이 화면 밖");
    for (const b of dialog.querySelectorAll(".btn")) {
      const box = b.getBoundingClientRect();
      if (!box.width) continue;
      if (box.right > room.right + 0.5 || box.left < room.left - 0.5) problems.push(`버튼이 창 밖 ${b.id}`);
      if (b.scrollWidth > b.clientWidth + 1) problems.push(`내용이 넘침 ${b.id}`);
      const kids = [...b.children].filter(k => getComputedStyle(k).display !== "none");
      const top = Math.min(...kids.map(k => k.getBoundingClientRect().top));
      const bottom = Math.max(...kids.map(k => k.getBoundingClientRect().bottom));
      const ledge = b.classList.contains("btn-ghost") ? 0 : 3;
      if (Math.abs((top + bottom) / 2 - (box.top + box.bottom - ledge) / 2) > 1) problems.push(`가운데 어긋남 ${b.id}`);
      if (matchMedia("(pointer: coarse)").matches && box.height < 44) problems.push(`터치 목표 ${b.id} ${box.height}`);
    }
    return problems;
  });

for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 320, height: 640 }, true],
]) {
  test(`${viewport.width}px: 저장 상태 창과 복구 결과가 넘치지 않고 버튼이 가운데에 있다`, async t => {
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport,
      locale: "ko-KR",
      ...(mobile ? { hasTouch: true, isMobile: true } : {}),
    });
    t.after(() => context.close());
    const lab = await context.newPage();
    const url = server.origin + "/ux-size.html";
    await lab.route(url, route => route.fulfill({ contentType: "text/html", body: "<title>Size fixture</title>" }));
    await lab.goto(url);
    await lab.evaluate(() => {
      localStorage.setItem("sudoku.current", '{"keep":"me"}');
      localStorage.setItem("sudoku.saveAuthority", JSON.stringify({ format: 1, epoch: "lonely" }));
    });
    const page = await context.newPage();
    await useHoldStartup(page);
    await page.goto(server.origin);
    await page.waitForFunction(() => window.testSaveStatus);
    await page.locator("#save-alert").click();
    assert.deepEqual(await audit(page), []);
    await download(page, () => page.locator("#save-status-recovery").click());
    await page.locator("#save-status-recovery-report").waitFor();
    assert.deepEqual(await audit(page), []);
    assert.ok((await page.locator("#save-status-recovery-report li").count()) >= 8);
  });
}

// ---- SAVE-01D3-R3: 독립 검토 P1-1 · P1-2 · P2 ----

const readonlyFault = page =>
  page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    window.restoreRead = () => (IDBDatabase.prototype.transaction = transaction);
    IDBDatabase.prototype.transaction = function (scope, mode, options) {
      if (mode === "readonly") throw new DOMException("", "InvalidStateError");
      return transaction.call(this, scope, mode, options);
    };
  });
const headFault = (page, name) =>
  page.evaluate(name => {
    const put = IDBObjectStore.prototype.put;
    window.restoreHead = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") throw new DOMException("injected", name);
      return put.apply(this, args);
    };
  }, name);
const watch = page =>
  page.evaluate(() => {
    const { store } = window.testStartup;
    window.heard = [];
    store.onStatus(status => window.heard.push(`${status}|${JSON.stringify(store.detail)}`));
  });
const heard = page => page.evaluate(() => window.heard);
const pageshow = page => page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

test("P1-1: a change of the known cause is announced even when the coarse status stays failed, and repeats are not", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await watch(page);
  // 일반 실패
  await headFault(page, "InvalidStateError");
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장하지 못했어요");
  const first = (await heard(page)).length;
  // 같은 원인의 반복 실패는 다시 알리지 않는다
  assert.equal(await page.evaluate(() => window.testStartup.store.retry()), false);
  assert.equal((await heard(page)).length, first, "동일 세부 상태 반복은 중복 알림 없음");
  // 일반 실패 → 결과 불명(status는 계속 failed)
  await page.evaluate(async () => {
    window.restoreHead();
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
    await window.testStartup.store.retry();
  });
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 마쳤는지 확인이 필요해요"
  );
  assert.ok((await heard(page)).length > first);
  assert.equal(await page.evaluate(() => window.testStartup.store.status), "failed");
  // 결과 불명 → 재열기 필요
  await readonlyFault(page);
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
  );
  // 상위 보류에서는 쓰기 버튼이 남지 않는다
  assert.equal(await page.locator("#save-status-confirm, #save-status-retry, #save-status-backup").count(), 0);
  const seen = await heard(page);
  assert.equal(new Set(seen).size, seen.length, "연속된 같은 상태 통지가 없다");
});

test("P1-1: unreadable data becoming a mismatch, and a failure cause changing, update the window", async t => {
  const { page, peer } = await product(t);
  await readonlyFault(page);
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    () => document.getElementById("save-status-heading")?.textContent === "저장 자료를 열 수 없어요"
  );
  await page.evaluate(async () => {
    window.restoreRead();
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"changed-by-another-document"}');
  });
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장 자료가 서로 달라서 저장을 멈췄어요"
  );
  assert.equal(await page.locator("#save-status-recheck, #save-status-retry").count(), 0);

  // 실패 원인 변경: 공간 부족 → 증거 한도
  const other = await product(t);
  await openPlay(other.page);
  await quotaFault(other.page);
  await enterDigit(other.page);
  await other.page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(other.page), "저장 공간이 부족해요");
  await other.page.evaluate(() => window.restoreQuota());
  await other.peer.evaluate(async () => {
    const { nativeTx } = await import("/tests/browser/helpers/recovery-d1.mjs");
    await nativeTx("readwrite", store => {
      for (let i = 0; i < 256; i++) store.put({ other: true }, `intent:other-writer-${i}`);
      return () => 0;
    });
  });
  // 새 입력은 새 작업 기록을 만들어야 해서 한도에 걸린다(같은 작업의 재시도는 이미 만든 기록을 쓴다)
  await other.page.locator("#save-status-close").click();
  await other.page.locator("#board .cell:not(.is-given)").first().click();
  await other.page.keyboard.press("6");
  await other.page.locator("#save-status[open]").waitFor();
  await other.page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "새 저장을 멈췄어요"
  );
  assert.equal(await other.page.locator("#save-status-retry").count(), 0);
  void peer;
});

test("P2: confirming an unconfirmed save uses the same job and then retries other waiting saves, saying so", async t => {
  const { page, peer } = await product(t);
  await openPlay(page);
  await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
  });
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장을 마쳤는지 확인이 필요해요");
  // 결과 불명인 동안 다른 저장(설정)이 기다린다
  await page.evaluate(() => {
    const settings = window.testSaveSession.settings();
    window.testSaveSession.saveSettings({ ...settings, scheme: settings.scheme === "dark" ? "light" : "dark" });
  });
  await page.waitForFunction(() => window.testStartup.store.waitingIds.includes("sudoku.settings"));
  const unknown = await page.evaluate(() =>
    window.testStartup.store.recoveryMemory().operations.find(operation => operation.state === "unknown")
  );
  assert.ok(unknown, "결과 불명 작업이 있다");
  // 첫 쓰기는 이미 일어났다(그 직후 일회용 가로채기가 풀린다). 이제부터의 head 쓰기만 센다
  await page.evaluate(() => {
    window.headPuts = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") window.headPuts++;
      return put.apply(this, args);
    };
  });
  await page.locator("#save-status-confirm").click();
  await page.waitForFunction(() =>
    /결과는 확인했어요|저장된 것을 확인했어요/.test(document.querySelector("#save-status .notice-slot").textContent)
  );
  const after = await page.evaluate(() => ({
    puts: window.headPuts,
    unconfirmed: window.testStartup.store.detail.unconfirmed,
    waiting: window.testStartup.store.waitingIds,
    operations: window.testStartup.store.recoveryMemory().operations.filter(operation => operation.state === "unknown"),
  }));
  assert.equal(after.unconfirmed, false);
  assert.deepEqual(after.operations, []);
  assert.equal(after.puts, 1, "결과 불명 작업은 확인만 했고(재실행 없음), 기다리던 설정 저장만 새로 썼다");
  assert.deepEqual(after.waiting, []);
  const head = await peer.evaluate(async () => (await window.peer.refresh()).raw);
  assert.ok(head["sudoku.settings"] && head["sudoku.current"]);
  assert.equal(await status(page), "저장된 것을 확인했어요.");
});

/** 저장 확인 기록을 일부러 어긋나게 만들기 위한 도구: 결과 불명 작업을 만들고(head 또는 의도 기록 쓰기 뒤 완료를 숨긴다) 그 상태를 기다린다 */
async function unknownJob(page, which = "head") {
  await openPlay(page);
  await page.evaluate(async which => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }), which);
  }, which);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장을 마쳤는지 확인이 필요해요");
  return page.evaluate(
    () => window.testStartup.store.recoveryMemory().operations.find(operation => operation.state === "unknown").id
  );
}
const confirmed = (page, pattern) =>
  page.waitForFunction(
    source => new RegExp(source).test(document.querySelector("#save-status .notice-slot").textContent),
    pattern.source
  );
const SUCCESS = /저장된 것을 확인했어요\.|저장했어요/;

test("P1-5: a discarded (revoked) unknown save is reported as discarded, never as saved", async t => {
  const { page, peer } = await product(t);
  const id = await unknownJob(page, "intent");
  const revoked = await peer.evaluate(async () => {
    const { intents } = await window.peer.inspectIntents();
    const [pending] = intents.filter(entry => entry.state === "pending");
    return (await window.peer.resolveIntent(pending.id, "revoke")).state;
  });
  assert.equal(revoked, "revoked");
  await page.locator("#save-status-confirm").click();
  await confirmed(page, /취소된 것으로 기록/);
  assert.doesNotMatch(await status(page), SUCCESS);
  assert.equal(await heading(page), "저장을 계속하려면 다시 열어야 해요");
  const after = await page.evaluate(() => ({
    kind: window.testStartup.store.confirmation?.kind,
    detail: window.testStartup.store.detail,
    waiting: window.testStartup.store.waitingIds,
    unsaved: window.testSaveSession.reopenRisk().unsaved,
  }));
  assert.equal(after.kind, "revoked");
  assert.equal(after.detail.unconfirmed, false, "결과 불명은 풀렸지만 성공이 아니다");
  assert.equal(after.detail.reload, "evidence");
  assert.ok(after.waiting.includes("sudoku.current"), id);
  assert.equal(after.unsaved, true, "그 진행은 이 탭에만 남아 있다고 센다");
});

test("P1-5: an unknown save whose evidence is damaged is reported as undeterminable, never as saved", async t => {
  const { page, peer } = await product(t);
  const id = await unknownJob(page, "intent");
  await peer.evaluate(async id => {
    const { nativeTx } = await import("/tests/browser/helpers/recovery-d1.mjs");
    await nativeTx("readwrite", store => {
      store.put({ other: true }, `intent:${id}`);
      return () => 0;
    });
  }, id);
  await page.locator("#save-status-confirm").click();
  await confirmed(page, /알 수 없어요/);
  assert.doesNotMatch(await status(page), SUCCESS);
  assert.match(await status(page), /저장됐다고도, 안 됐다고도 말할 수 없어요/);
  assert.equal(await page.evaluate(() => window.testStartup.store.confirmation?.kind), "evidence-lost");
  assert.equal(await heading(page), "저장을 계속하려면 다시 열어야 해요");
});

test("P1-5: a confirmed save followed by a failing waiting save says both, and keeps the waiting one", async t => {
  const { page } = await product(t);
  await unknownJob(page, "head");
  await page.evaluate(() => {
    const settings = window.testSaveSession.settings();
    window.testSaveSession.saveSettings({ ...settings, scheme: settings.scheme === "dark" ? "light" : "dark" });
  });
  await page.waitForFunction(() => window.testStartup.store.waitingIds.includes("sudoku.settings"));
  await quotaFault(page);
  await page.locator("#save-status-confirm").click();
  await confirmed(page, /기다리던 다른 저장은 아직 끝나지 않았어요/);
  assert.match(await status(page), /^그 저장은 저장된 것으로 확인했어요\./);
  assert.doesNotMatch(await status(page), /^저장된 것을 확인했어요\./);
  const after = await page.evaluate(() => ({
    kind: window.testStartup.store.confirmation?.kind,
    unconfirmed: window.testStartup.store.detail.unconfirmed,
    waiting: window.testStartup.store.waitingIds,
  }));
  assert.equal(after.kind, "committed");
  assert.equal(after.unconfirmed, false);
  assert.deepEqual(after.waiting, ["sudoku.settings"], "확인된 저장은 빠지고 실패한 저장만 남는다");
});

test("P1-5: a confirmation that finishes after the state became reload-required never says saved", async t => {
  const { page } = await product(t);
  await unknownJob(page, "head");
  // 확인(retry)을 붙잡아 두고, 그사이 되돌아온 문서의 재검증이 실패해 다시 열기가 필요해진다
  await page.evaluate(() => {
    const { store } = window.testStartup;
    const retry = store.retry;
    window.confirmGate = new Promise(resolve => (window.openConfirm = resolve));
    store.retry = async () => {
      await window.confirmGate;
      return retry.call(store);
    };
  });
  await page.locator("#save-status-confirm").click();
  await readonlyFault(page);
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
  );
  await page.evaluate(() => window.openConfirm());
  await page.waitForTimeout(500);
  assert.doesNotMatch(await status(page), SUCCESS, "상위 보류 상태를 늦은 성공이 덮지 않는다");
  assert.equal(await heading(page), "저장을 계속하려면 다시 열어야 해요");
  assert.equal(await page.evaluate(() => window.testStartup.store.detail.reload !== null), true);
});

const loss = "있어야 하는데 찾지 못했어요";
for (const [name, idb, expected] of [
  [
    "head missing in an existing database",
    { remove: ["head"] },
    { headline: "일부만 담았어요.", observedHead: loss, migrationSource: "담았어요" },
  ],
  [
    "migration source missing in an existing database",
    { remove: ["migration-source"] },
    { headline: "일부만 담았어요.", observedHead: "담았어요", migrationSource: loss },
  ],
  [
    "marker, head and source all missing while the database exists",
    { remove: ["head", "migration-source"], dropMarker: true },
    { headline: "일부만 담았어요.", observedHead: loss, migrationSource: loss, marker: loss },
  ],
  [
    "only work evidence left in the database",
    { remove: ["head", "migration-source"], add: ["intent:orphan"], dropMarker: true },
    {
      headline: "일부만 담았어요.",
      observedHead: loss,
      migrationSource: loss,
      intents: "손상됐지만 읽을 수 있는 부분은 담았어요",
    },
  ],
  [
    "a healthy database whose original was changed later keeps an empty evidence list as read",
    { legacyChange: '{"changed":"after"}' },
    { headline: "읽을 수 있는 자료를 모두 담았어요.", observedHead: "담았어요", intents: "담았어요" },
  ],
]) {
  test(`P1-2: ${name} is reported as read, lost or complete from the same download`, async t => {
    const page = await held(t, { marker: false, idb });
    await page.locator("#save-alert").click();
    const { recovery } = await download(page, () => page.locator("#save-status-recovery").click());
    assert.ok(recovery);
    const lines = await reportLines(page);
    assert.equal(lines[0], expected.headline);
    const label = {
      observedHead: "지금 읽은 저장된 판과 기록",
      migrationSource: "저장 방식을 바꾸기 전 원본",
      marker: "저장 방식 표시",
      intents: "저장 확인 기록",
    };
    for (const [key, text] of Object.entries(expected))
      if (key !== "headline") assert.ok(lines.includes(`${label[key]}: ${text}`), `${key}: ${lines.join(" / ")}`);
    if (expected.headline !== "읽을 수 있는 자료를 모두 담았어요.")
      assert.ok(!lines.some(line => line === "읽을 수 있는 자료를 모두 담았어요."));
  });
}

// ---- SAVE-01D3-R3: 다시 열기와 미저장 보호 ----

const prevented = page =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    dispatchEvent(event);
    return event.defaultPrevented;
  });
const guideLines = page =>
  page.evaluate(() => [...document.querySelectorAll("#save-status-reopen-guard li")].map(li => li.textContent));
const memory = page =>
  page.evaluate(() => ({
    memory: JSON.stringify(window.testSaveSession.memoryRecovery()),
    waiting: window.testStartup.store.waitingIds,
    status: window.testStartup.store.status,
  }));
/** 흐르는 시간(elapsed)은 비교에서 뺀다 */
const stable_ = snapshot => ({ ...snapshot, memory: snapshot.memory.replace(/"elapsed":\d+/, '"elapsed":0') });
const stable = async page => stable_(await memory(page));
/** 공간 부족으로 저장하지 못한 진행이 있는 채로, 되돌아온 문서의 재검증이 읽기 실패해 다시 열기가 필요한 상태 */
async function unsavedThenReopenNeeded(page, { keepReadFault = false } = {}) {
  await openPlay(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  await readonlyFault(page);
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
  );
  if (!keepReadFault) await page.evaluate(() => window.restoreRead());
}

test("R3: reopening with unsaved progress asks first, shows the real file state, and cancelling changes nothing", async t => {
  const { page, peer } = await product(t);
  await unsavedThenReopenNeeded(page);
  const before = await memory(page);
  const head = await peer.evaluate(async () => JSON.stringify((await window.peer.refresh()).raw));
  const box = await boardBox(page);
  await page.locator("#save-status-reload").click();
  assert.deepEqual(await buttons(page), [
    "save-status-recovery",
    "save-status-recovery-cancel",
    "save-status-reopen-back",
    "save-status-reopen",
  ]);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-reopen-back", "안전한 쪽에 초점");
  let lines = await guideLines(page);
  assert.ok(lines.includes("이 탭에만 남은, 저장하지 못한 진행이 있어요. 다시 열면 이 탭에서는 사라져요."));
  assert.ok(lines.includes("복구 파일을 아직 받지 않았어요."));
  assert.match(await page.locator("#save-status-reopen").textContent(), /^진행을 두고 다시 열기/);
  // 파일을 받는다: 요청했다는 사실만 말하고, 보관됐다고 하지 않는다
  await download(page, () => page.locator("#save-status-recovery").click());
  await page.waitForFunction(() => /요청했어요/.test(document.getElementById("save-status-reopen-guard").textContent));
  lines = await guideLines(page);
  assert.ok(
    lines.some(line =>
      line.startsWith("복구 파일 내려받기를 요청했어요. 브라우저가 파일을 저장했는지는 이 앱이 확인할 수 없어요.")
    )
  );
  assert.doesNotMatch([...lines, await status(page)].join("\n"), /안전|보존|저장했어요|저장됐어요/);
  // 돌아가기와 닫기는 취소다
  await page.locator("#save-status-reopen-back").click();
  assert.equal(await page.locator("#save-status-reopen-guard").count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-reload");
  await page.locator("#save-status-reload").click();
  await page.keyboard.press("Escape");
  await page.locator("#save-alert").click();
  assert.equal(await page.locator("#save-status-reopen-guard").count(), 0, "닫으면 확인 단계에서 나온다");
  assert.deepEqual(await stable(page), stable_(before), "취소 뒤 메모리·대기 작업·상태 그대로");
  assert.equal(
    await peer.evaluate(async () => JSON.stringify((await window.peer.refresh()).raw)),
    head,
    "저장 데이터 그대로"
  );
  assert.deepEqual(await boardBox(page), box);
  assert.equal(await page.evaluate(() => window.testSaveSession.reopenRisk().unsaved), true);
});

test("R3: an unknown save result is called out as a risk that reopening cannot resolve", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
  });
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await heading(page), "저장을 마쳤는지 확인이 필요해요");
  assert.equal(await page.locator("#save-status-reload").count(), 0, "결과 불명에서는 확인이 먼저다");
  await readonlyFault(page);
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
  );
  await page.locator("#save-status-reload").click();
  const lines = await guideLines(page);
  assert.ok(lines.includes("저장됐는지 알 수 없는 작업이 있어요. 다시 열면 그 결과를 확인할 방법이 없어요."));
  assert.ok(lines.includes("복구 파일을 아직 받지 않았어요."));
});

test("R3: a partial or failed recovery file never produces a safe-to-reopen message", async t => {
  const { page } = await product(t);
  await unsavedThenReopenNeeded(page, { keepReadFault: true });
  await page.locator("#save-status-reload").click();
  // 수집은 읽기 실패로 일부만
  const { recovery } = await download(page, () => page.locator("#save-status-recovery").click());
  assert.equal(recovery.observedHead.status, "unreadable");
  await page.waitForFunction(() =>
    /일부만 담겼어요/.test(document.getElementById("save-status-reopen-guard").textContent)
  );
  let text = [...(await guideLines(page)), await status(page)].join("\n");
  assert.doesNotMatch(text, /안전|보존|문제없|모두 담겼어요\./);
  assert.match(text, /이 탭의 진행이 모두 담겼다고 할 수 없어요/);
  // 요청 자체가 실패
  await page.evaluate(() => {
    URL.createObjectURL = () => {
      throw new Error("blocked");
    };
  });
  await page.locator("#save-status-recovery").click();
  await page.waitForFunction(() =>
    /파일로 내려받지 못했어요/.test(document.querySelector("#save-status .notice-slot").textContent)
  );
  text = [...(await guideLines(page)), await status(page)].join("\n");
  assert.match(text, /복구 파일을 받지 못했어요\./);
  assert.doesNotMatch(text, /안전|보존|요청했어요/);
  assert.match(await page.locator("#save-status-reopen").textContent(), /^진행을 두고 다시 열기/);
});

test("R3: confirming leaves the session once, right before reopening, and late saves of the old game stop", async t => {
  const { page, peer } = await product(t);
  const head = await peer.evaluate(async () => JSON.stringify((await window.peer.refresh()).raw));
  await unsavedThenReopenNeeded(page);
  await page.evaluate(() => {
    const session = window.testSaveSession;
    const leave = session.leave;
    sessionStorage.leaves = "0";
    session.leave = () => {
      sessionStorage.leaves = String(Number(sessionStorage.leaves) + 1);
      return leave.call(session);
    };
    addEventListener("pagehide", () => (sessionStorage.leavesAtHide = sessionStorage.leaves), true);
  });
  await page.locator("#save-status-reload").click();
  const reloaded = page.waitForEvent("load");
  const box = page.locator("#save-status-reopen");
  await box.click(); // 두 번 눌러 확정: 첫 번째는 확인 문구로 바뀐다
  assert.match(await box.textContent(), /정말 다시 열기 — 한 번 더/);
  assert.equal(await page.evaluate(() => sessionStorage.leaves), "0", "확정하기 전에는 세션을 닫지 않는다");
  await Promise.all([reloaded, box.click(), box.click({ timeout: 500 }).catch(() => {})]);
  await page.waitForFunction(() => window.testStartup?.store.status === "clean");
  assert.equal(await page.evaluate(() => sessionStorage.leaves), "1", "반복 클릭에도 한 번");
  assert.equal(await page.evaluate(() => sessionStorage.leavesAtHide), "1", "새로 열기 전에 이미 닫혀 있었다");
  assert.equal(await peer.evaluate(async () => JSON.stringify((await window.peer.refresh()).raw)), head);
});

test("R3: after leaving, the old game and settings cannot save late", async t => {
  const { page } = await product(t);
  await openPlay(page);
  // 열기 전에 이미 시작된 저장은 늦은 저장이 아니다 — 먼저 끝까지 기다린 뒤 닫는다
  await page.waitForFunction(
    () => window.testStartup.store.status === "clean" && window.testStartup.store.waitingIds.length === 0
  );
  const before = await memory(page);
  await page.evaluate(async () => {
    const { audit } = await import("/tests/browser/helpers/recovery-d1.mjs");
    window.stopAudit = audit();
    window.testSaveSession.leave();
  });
  await enterDigit(page);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
  await page.evaluate(() => {
    const current = window.testSaveSession.settings();
    window.testSaveSession.saveSettings({ ...current, scheme: current.scheme === "dark" ? "light" : "dark" });
  });
  await page.waitForTimeout(800);
  const calls = await page.evaluate(() => window.stopAudit());
  assert.deepEqual(calls.writes, [], "닫은 세션은 어떤 쓰기도 시작하지 않는다");
  assert.deepEqual(
    await page.evaluate(() => window.testStartup.store.waitingIds),
    before.waiting,
    "늦은 입력이 대기 작업을 만들지 않았다"
  );
});

test("R3A: after leaving, no public write API starts a new transaction or evidence record", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await page.waitForFunction(
    () => window.testStartup.store.status === "clean" && window.testStartup.store.waitingIds.length === 0
  );
  const before = await memory(page);
  await page.evaluate(async () => {
    const { audit } = await import("/tests/browser/helpers/recovery-d1.mjs");
    window.stopAudit = audit();
    window.testSaveSession.leave();
  });
  const results = await page.evaluate(async () => {
    const s = window.testSaveSession;
    const g = s.saved();
    if (!g) throw new Error("no saved game to act on");
    const out = {};
    const wanted = () => true;
    out.reset = await s.resetRecords();
    out.pin = await s.pinGame(g, true);
    out.keep = await s.keepCurrent(g);
    out.restart = await s.restart(g);
    out.activate = (await s.activate(g, { wanted, force: true })) === g;
    out.delete = await s.deleteSaved(g);
    out.discard = await s.discard(g);
    s.saveQuiz(s.quiz());
    s.saveSettings({ ...s.settings(), scheme: s.settings().scheme === "dark" ? "light" : "dark" });
    s.failedAttempt(g);
    out.finish = await s.finishGame(g, null, null);
    s.persistGame(g);
    await new Promise(resolve => setTimeout(resolve, 600));
    return out;
  });
  const calls = await page.evaluate(() => window.stopAudit());
  assert.deepEqual(calls.writes, [], `새 의도 기록·head·삭제가 시작되지 않는다: ${JSON.stringify(results)}`);
  assert.deepEqual(calls.modes, [], "readwrite 트랜잭션도 열지 않는다");
  assert.equal(results.reset, false);
  assert.equal(results.pin, false);
  assert.equal(results.keep, false);
  assert.equal(results.restart, false);
  assert.equal(results.finish, null);
  assert.deepEqual((await memory(page)).waiting, before.waiting, "닫힌 세션이 대기 작업을 만들지 않았다");
});

test("R3A: a write accepted just before leaving is not reported as saved and stays as unsaved progress", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await page.waitForFunction(
    () => window.testStartup.store.status === "clean" && window.testStartup.store.waitingIds.length === 0
  );
  await page.evaluate(() => {
    const s = window.testSaveSession;
    const g = s.saved();
    // 접수한 직후(계획이 돌기 전) 닫는다: 새 쓰기가 아니라 이미 접수된 작업이다
    s.persistGame(g);
    s.leave();
  });
  await page.waitForFunction(() => window.testStartup.store.status !== "dirty");
  const after = await page.evaluate(() => ({
    status: window.testStartup.store.status,
    waiting: window.testStartup.store.waitingIds,
    risk: window.testSaveSession.reopenRisk().unsaved,
  }));
  assert.notEqual(after.status, "clean", "저장됐다고 처리하지 않는다");
  assert.deepEqual(after.waiting, ["sudoku.current"], "기다리는 작업으로 남는다");
  assert.equal(after.risk, true, "복구·다시 열기 안내가 그 진행을 계속 센다");
});

test("R3: the browser's leave warning exists only while progress is unsaved or unconfirmed", async t => {
  const { page } = await product(t);
  assert.equal(await prevented(page), false, "정상 상태");
  await openPlay(page);
  await enterDigit(page);
  await settled(page);
  assert.equal(await prevented(page), false, "저장이 끝난 정상 상태에는 경고가 없다");
  await quotaFault(page);
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press("6");
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await prevented(page), true, "저장하지 못한 진행이 있으면 묻는다");
  await page.evaluate(() => window.restoreQuota());
  await page.locator("#save-status-retry").click();
  await page.waitForFunction(() => document.getElementById("save-status-heading").textContent === "저장했어요");
  assert.equal(await prevented(page), false, "저장되면 다시 없다");
  // 경고 상태라도 잃을 진행이 없으면 묻지 않는다
  const quiet = await product(t);
  await quiet.page.evaluate(async () => {
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"changed-by-another-document"}');
  });
  await pageshow(quiet.page);
  await quiet.page.locator("#save-status[open]").waitFor();
  assert.equal(await prevented(quiet.page), false);
});

/** 실제 beforeunload 리스너 등록 수를 센다(추가 − 해제, 같은 함수는 한 번만). 이벤트의 defaultPrevented만으로는 등록 시점을 알 수 없다 */
const countGuards = page =>
  page.evaluate(() => {
    const live = new Set();
    window.guardLog = [];
    const add = window.addEventListener;
    const remove = window.removeEventListener;
    window.addEventListener = function (type, listener, ...rest) {
      if (type === "beforeunload") {
        live.add(listener);
        window.guardLog.push("add");
      }
      return add.call(this, type, listener, ...rest);
    };
    window.removeEventListener = function (type, listener, ...rest) {
      if (type === "beforeunload" && live.delete(listener)) window.guardLog.push("remove");
      return remove.call(this, type, listener, ...rest);
    };
    window.guards = () => live.size;
  });
const guards = page => page.evaluate(() => window.guards());

test("P2-3: the leave listener is registered exactly while unsaved or unconfirmed work exists", async t => {
  const { page } = await product(t);
  await countGuards(page);
  assert.equal(await guards(page), 0, "정상 상태: 리스너 없음");
  await openPlay(page);
  await enterDigit(page);
  await settled(page);
  assert.equal(await guards(page), 0, "저장이 끝난 정상 상태: 리스너 없음");
  assert.deepEqual(
    await page.evaluate(() => window.guardLog),
    ["add", "remove"],
    "정상 입력도 저장 작업이 시작되면 붙고 성공하면 떼어진다(저장 중에는 실제 위험이 있다)"
  );

  // 확정 실패(저장하지 못한 진행): 등록
  await quotaFault(page);
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press("6");
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await guards(page), 1);
  assert.equal(await prevented(page), true);
  // 다시 시도하는 동안(저장 중)에도 진행이 그대로이니 유지, 성공하면 해제
  await page.evaluate(() => window.restoreQuota());
  await page.locator("#save-status-retry").click();
  await page.waitForFunction(() => document.getElementById("save-status-heading").textContent === "저장했어요");
  assert.equal(await guards(page), 0, "저장되면 해제");
  assert.equal(await prevented(page), false);

  // 결과 불명: 등록, 같은 작업 확인 뒤 해제
  await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
  });
  await page
    .locator("#save-status-close")
    .click()
    .catch(() => {});
  await page.locator("#board .cell:not(.is-given)").nth(1).click();
  await page.keyboard.press("7");
  await page.waitForFunction(
    () => document.getElementById("save-status-heading")?.textContent === "저장을 마쳤는지 확인이 필요해요"
  );
  assert.equal(await guards(page), 1);
  assert.equal(await prevented(page), true);
  await page.locator("#save-status-confirm").click();
  await page.waitForFunction(() => document.getElementById("save-status-heading").textContent === "저장했어요");
  assert.equal(await guards(page), 0);
  assert.equal(await prevented(page), false);
});

/** 다른 탭의 읽기·쓰기 트랜잭션이 저장 칸을 붙들고 있는 동안 제품의 저장은 시작 직후 기다린다(저장 중 구간을 결정적으로 만든다) */
const holdStore = peer =>
  peer.evaluate(async () => {
    const { SAVE_DB } = await import("/js/app/save-authority.js");
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(SAVE_DB);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    window.releaseHold = false;
    const tx = db.transaction("save", "readwrite");
    const store = tx.objectStore("save");
    const pump = () => {
      store.get("head").onsuccess = () => {
        if (!window.releaseHold) pump();
      };
    };
    pump();
    window.heldDone = new Promise(resolve => (tx.oncomplete = () => resolve(db.close())));
  });
const releaseStore = peer =>
  peer.evaluate(async () => {
    window.releaseHold = true;
    await window.heldDone;
  });

test("P2-4: the listener is registered as soon as a save starts and released when it succeeds", async t => {
  const { page, peer } = await product(t);
  await countGuards(page);
  await openPlay(page);
  await settled(page);
  assert.equal(await guards(page), 0, "정상 상태: 없음");
  assert.equal(await prevented(page), false);
  await holdStore(peer);
  await enterDigit(page);
  await page.waitForFunction(() => window.testStartup.store.status === "dirty");
  const during = await page.evaluate(() => ({
    status: window.testStartup.store.status,
    active: window.testStartup.store.waitingIds,
    unsaved: window.testSaveSession.reopenRisk().unsaved,
  }));
  assert.deepEqual(during.active, ["sudoku.current"], "저장 작업이 시작됐고 아직 끝나지 않았다");
  assert.equal(during.unsaved, true);
  assert.equal(await guards(page), 1, "저장 중에도 실제 위험이 있으면 등록돼 있다");
  assert.equal(await prevented(page), true);
  await releaseStore(peer);
  await page.waitForFunction(() => window.testStartup.store.status === "clean");
  assert.equal(await guards(page), 0, "저장이 성공하면 해제");
  assert.equal(await prevented(page), false);
  assert.deepEqual(await page.evaluate(() => window.guardLog), ["add", "remove"]);
});

test("P2-4: a failed or unknown result keeps the listener, including while retrying", async t => {
  const { page, peer } = await product(t);
  await countGuards(page);
  await openPlay(page);
  await settled(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await guards(page), 1, "저장 실패: 유지");
  // 다시 시도하는 동안(저장 중)에도 같은 위험이 있어 떼지 않는다
  await holdStore(peer);
  await page.evaluate(() => window.restoreQuota());
  await page.evaluate(() => {
    window.retried = false;
    void window.testStartup.store.retry().then(() => (window.retried = true));
  });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.retried), false, "재시도가 다른 탭의 트랜잭션에 막혀 아직 진행 중이다");
  assert.equal(await guards(page), 1, "재시도 중: 유지");
  assert.deepEqual(await page.evaluate(() => window.guardLog), ["add"], "붙은 뒤 한 번도 떼어지지 않았다");
  await releaseStore(peer);
  await page.waitForFunction(() => window.testStartup.store.status === "clean");
  assert.equal(await guards(page), 0, "성공하면 해제");

  // 결과 불명: 유지
  await page.evaluate(async () => {
    const { nextCommit } = await import("/tests/browser/helpers/save-authority.mjs");
    nextCommit(tx => Object.defineProperty(tx, "oncomplete", { get: () => null }));
  });
  await page
    .locator("#save-status-close")
    .click()
    .catch(() => {});
  await page.locator("#board .cell:not(.is-given)").nth(1).click();
  await page.keyboard.press("7");
  await page.waitForFunction(
    () => document.getElementById("save-status-heading")?.textContent === "저장을 마쳤는지 확인이 필요해요"
  );
  assert.equal(await guards(page), 1, "결과 불명: 유지");
  assert.equal(await prevented(page), true);
});

test("P2-3: a warning with nothing to lose adds no listener, and work typed during a hold adds one", async t => {
  const { page } = await product(t);
  await countGuards(page);
  await page.evaluate(async () => {
    const { SAVE_MARKER } = await import("/js/app/save-startup.js");
    localStorage.setItem(SAVE_MARKER, '{"format":1,"epoch":"changed-by-another-document"}');
  });
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading")?.textContent === "저장 자료가 서로 달라서 저장을 멈췄어요"
  );
  assert.equal(await guards(page), 0, "잃을 진행이 없는 경고에는 없다");
  assert.equal(await prevented(page), false);
  // 보류 중에 이 탭에서 진행하면 그 진행은 이 탭에만 남는다 — 같은 상태(failed)라도 리스너가 붙는다
  await page
    .locator("#save-status-close")
    .click()
    .catch(() => {});
  await page.evaluate(() => {
    const game = window.testSaveSession.saved();
    window.testSaveSession.persistGame(game);
  });
  await page.waitForFunction(() => window.testSaveSession.reopenRisk().unsaved);
  assert.equal(await guards(page), 1, "미저장 진행이 생기면 붙는다");
  assert.equal(await prevented(page), true);
});

test("P2-3: confirming the reopen removes the listener before the page goes away", async t => {
  const { page } = await product(t);
  await countGuards(page);
  await unsavedThenReopenNeeded(page);
  assert.equal(await guards(page), 1, "다시 열기 전에는 등록돼 있다");
  assert.equal(await prevented(page), true);
  await page.evaluate(() => {
    addEventListener("pagehide", () => (sessionStorage.guardsAtHide = String(window.guards())), true);
    sessionStorage.removeItem("guardsAtHide");
  });
  await page.locator("#save-status-reload").click();
  assert.equal(await guards(page), 1, "안내 단계(취소 가능)에서는 그대로");
  const box = page.locator("#save-status-reopen");
  const reloaded = page.waitForEvent("load");
  await box.click();
  await Promise.all([reloaded, box.click()]);
  await page.waitForFunction(() => window.testStartup?.store.status === "clean");
  assert.equal(await page.evaluate(() => sessionStorage.guardsAtHide), "0", "확정한 뒤 닫히기 전에 이미 떼어졌다");
  assert.equal(await prevented(page), false, "새로 열린 문서는 정상 상태: 경고 없음");
});

test("R3: a late recovery result from an earlier state cannot show or settle in the current one", async t => {
  const { page } = await product(t);
  await openPlay(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  await page.evaluate(() => {
    window.testRecoveryGate = new Promise(resolve => (window.openGate = resolve));
  });
  await page.locator("#save-status-recovery").click();
  await readonlyFault(page);
  await pageshow(page);
  await page.waitForFunction(
    () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
  );
  await page.evaluate(() => window.restoreRead());
  const [file] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => window.openGate())]);
  assert.ok(file);
  await page.waitForTimeout(300);
  assert.doesNotMatch(await status(page), /요청했어요/, "이전 상태의 결과가 지금 상태에 표시되지 않는다");
  assert.equal(await page.locator("#save-status-recovery-report").count(), 0);
  await page.locator("#save-status-reload").click();
  assert.ok(
    (await guideLines(page)).includes("복구 파일을 아직 받지 않았어요."),
    "이전 상태의 파일을 지금의 안전 근거로 세지 않는다"
  );
});

test("the public product still opens no IndexedDB, adds no leave warning and keeps the local save screen", async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.idbOpens = 0;
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      window.idbOpens++;
      return open.apply(this, args);
    };
  });
  await page.goto(server.origin);
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await prevented(page), false);
  assert.equal(await page.locator("#save-alert").evaluate(el => el.classList.contains("is-invisible")), true);
  assert.equal(await page.evaluate(() => window.idbOpens), 0);
});
