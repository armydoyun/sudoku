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
