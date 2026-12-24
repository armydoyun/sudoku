// SAVE-01D3-R5: 저장 상태 창 · 복구 안내 · 다시 열기 확인 · 저장 방식 전환 창의 반응형·접근성을 실제 Chromium에서 확인한다.
// 세 화면 크기(좁은 터치 320×740 · 중간 터치 768×1024 · 넓은 1280×800)에서 가로 넘침·잘림·터치 영역·판 좌표·초점·Esc·접근성 이름과
// 상태 알림·두 번 확인·중복 알림·관리 창의 시계 hold와 판 가림·늦게 끝난 파일 확인을 본다. 측정값은 "SURFACE" 줄로 남긴다.
// 확인하지 않은 것: 실제 스크린 리더·실기기 터치·Safari/Firefox(Chromium만) — docs/SAVE_01D3_DESIGN.md §13.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createGame, serializeGame } from "../../js/core/game.js";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";
import { useProductStartup } from "./helpers/save-product.mjs";
import { skipWriterLock } from "./helpers/writer-lock.mjs";
import { openSettings } from "./helpers/app.mjs";

let browser, server;
before(async () => {
  browser = await chromium.launch(launchOptions(chromium));
  server = await startSourceServer(resolve(import.meta.dirname, "../.."));
});
after(async () => {
  const errors = await closeAll([browser, server]);
  if (errors.length) throw errors[0];
});

const SIZES = [
  { name: "좁은 터치", viewport: { width: 320, height: 740 }, touch: true },
  { name: "중간 터치", viewport: { width: 768, height: 1024 }, touch: true },
  { name: "넓은 화면", viewport: { width: 1280, height: 800 }, touch: false },
];

async function open(t, size) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: size.viewport,
    isMobile: size.touch,
    hasTouch: size.touch,
  });
  t.after(() => context.close());
  return context;
}

/** 새 방식(IDB)으로 옮겨진 저장소 위의 제품 탭(저장 상태 창) */
async function idbProduct(t, size) {
  const context = await open(t, size);
  const peer = await context.newPage();
  const lab = server.origin + "/surface-peer.html";
  await peer.route(lab, route => route.fulfill({ contentType: "text/html", body: "<title>Surface peer</title>" }));
  await peer.goto(lab);
  const initial = { ...serializeGame(createGame(42, "easy")), attemptId: "initial" };
  assert.equal(
    await peer.evaluate(async initial => {
      const { migrateSave, exportMigrationSource } = await import("/js/app/save-migration.js");
      localStorage.setItem("sudoku.current", JSON.stringify(initial));
      const result = await migrateSave({
        area: localStorage,
        locks: navigator.locks,
        tab: "migration",
        confirmed: true,
        backup: exportMigrationSource(localStorage),
      });
      return result.kind;
    }, initial),
    "migrated"
  );
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2026-12-14T10:00:00+09:00") });
  await useProductStartup(page, { recovery: true });
  await page.goto(server.origin);
  await page.waitForFunction(() => window.testSaveSession && window.testStartup.store.status === "clean");
  assert.equal(await page.evaluate(() => window.testStartup.kind), "idb");
  return { page, context, peer };
}

/** 옛 방식(localStorage)으로 시작한 제품 탭(저장 방식 전환 창) */
async function legacyProduct(t, size) {
  const context = await open(t, size);
  const lab = await context.newPage();
  const url = server.origin + "/surface-lab.html";
  await lab.route(url, route => route.fulfill({ contentType: "text/html", body: "<title>Surface lab</title>" }));
  await lab.goto(url);
  const game = { ...serializeGame(createGame(42, "easy")), attemptId: "surface-source" };
  await lab.evaluate(game => localStorage.setItem("sudoku.current", JSON.stringify(game)), game);
  const page = await context.newPage();
  await useProductStartup(page);
  await page.addInitScript(() => {
    window.testHoldReload = true;
  });
  await page.goto(server.origin);
  await page.locator("#continue-game").waitFor();
  return { page, context, lab };
}

const enterDigit = async page => {
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press("5");
};
const openPlay = async page => {
  await page.locator("#continue-game").click();
  await page.waitForFunction(() => document.body.dataset.screen === "play");
};
const quotaFault = page =>
  page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.restoreQuota = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === "head") throw new DOMException("injected", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
const readonlyFault = page =>
  page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    window.restoreRead = () => (IDBDatabase.prototype.transaction = transaction);
    IDBDatabase.prototype.transaction = function (scope, mode, options) {
      if (mode === "readonly") throw new DOMException("", "InvalidStateError");
      return transaction.call(this, scope, mode, options);
    };
  });
const boardBox = page => page.locator("#board").boundingBox();
const receive = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), click()]);
  assert.equal(await file.failure(), null);
  return readFile(await file.path(), "utf8");
};

/** 열린 창의 가로 넘침·잘림·터치 영역을 잰다. 위반 목록과 측정값을 돌려준다 */
function measure(page, dialogId, touch) {
  return page.evaluate(
    ({ dialogId, touch }) => {
      const dialog = /** @type {HTMLDialogElement} */ (document.getElementById(dialogId));
      const vw = innerWidth;
      const vh = innerHeight;
      const problems = [];
      const rect = dialog.getBoundingClientRect();
      if (!dialog.open) problems.push("창이 열려 있지 않다");
      if (document.documentElement.scrollWidth > vw)
        problems.push(`문서 가로 넘침 ${document.documentElement.scrollWidth}>${vw}`);
      if (rect.left < -0.5 || rect.right > vw + 0.5) problems.push(`창이 가로로 화면 밖 ${rect.left}..${rect.right}`);
      if (rect.top < -0.5 || rect.bottom > vh + 0.5) problems.push(`창이 세로로 화면 밖 ${rect.top}..${rect.bottom}`);
      if (dialog.scrollWidth > dialog.clientWidth + 1)
        problems.push(`창 안 가로 넘침 ${dialog.scrollWidth}>${dialog.clientWidth}`);
      let minHeight = Infinity;
      let minWidth = Infinity;
      let buttons = 0;
      for (const control of dialog.querySelectorAll("button, label.btn, a.btn")) {
        const box = control.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        buttons++;
        minHeight = Math.min(minHeight, box.height);
        minWidth = Math.min(minWidth, box.width);
        const name = control.id || control.className;
        if (box.left < rect.left - 1 || box.right > rect.right + 1) problems.push(`버튼이 창 밖 ${name}`);
        if (touch && box.height < 43.5) problems.push(`터치 높이 ${box.height} < 44: ${name}`);
        const label = control.querySelector(".btn-label");
        if (label && label.scrollWidth > label.clientWidth + 1) problems.push(`버튼 글자가 잘림 ${name}`);
        if (control.scrollWidth > control.clientWidth + 1) problems.push(`버튼 내용이 넘침 ${name}`);
        const accessible = control.getAttribute("aria-label") || control.textContent?.trim();
        if (!accessible) problems.push(`접근성 이름 없음 ${name}`);
      }
      // 글자가 창 오른쪽 가장자리를 넘지 않는다(긴 문구가 줄바꿈된다)
      for (const text of dialog.querySelectorAll("li, p, h2, h3, small, strong")) {
        const box = text.getBoundingClientRect();
        if (box.width && box.right > rect.right + 1) problems.push(`글이 창 밖 ${text.id || text.tagName}`);
      }
      return {
        problems,
        minHeight: buttons ? minHeight : null,
        minWidth: buttons ? minWidth : null,
        buttons,
        dialog: [Math.round(rect.width), Math.round(rect.height)],
      };
    },
    { dialogId, touch }
  );
}

const report = (state, size, measured) =>
  console.log(
    `SURFACE ${state} | ${size.viewport.width}x${size.viewport.height} | 창 ${measured.dialog.join("x")} | 버튼 ${measured.buttons}개 최소 ${Math.round(measured.minWidth)}x${Math.round(measured.minHeight)} | 위반 ${measured.problems.length}`
  );

for (const size of SIZES) {
  test(`${size.name} ${size.viewport.width}px: 저장 상태 창·복구 안내·다시 열기 확인이 넘치지 않고, 판 좌표는 0px 그대로다`, async t => {
    const { page } = await idbProduct(t, size);
    await openPlay(page);
    const box = await boardBox(page);

    // 1) 저장 공간 부족: 창이 저절로 열린다
    await quotaFault(page);
    await enterDigit(page);
    await page.locator("#save-status[open]").waitFor();
    let measured = await measure(page, "save-status", size.touch);
    report("저장 상태(공간 부족)", size, measured);
    assert.deepEqual(measured.problems, []);
    assert.deepEqual(await boardBox(page), box, "상태가 바뀌어도 판 좌표는 그대로");

    // 2) 복구 파일 받기 뒤의 안내
    const text = await receive(page, () => page.locator("#save-status-recovery").click());
    assert.ok(text.length > 0);
    await page.locator("#save-status-recovery-report").waitFor();
    measured = await measure(page, "save-status", size.touch);
    report("복구 안내", size, measured);
    assert.deepEqual(measured.problems, []);
    assert.deepEqual(await boardBox(page), box);

    // 3) 다시 열기 확인(저장하지 못한 진행이 있는 채로 다시 열어야 하는 상태)
    await page.keyboard.press("Escape");
    await readonlyFault(page);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForFunction(
      () => document.getElementById("save-status-heading").textContent === "저장을 계속하려면 다시 열어야 해요"
    );
    await page.evaluate(() => window.restoreRead());
    if (!(await page.locator("#save-status[open]").count())) await page.locator("#save-alert").click();
    await page.locator("#save-status-reload").click();
    await page.locator("#save-status-reopen").waitFor();
    measured = await measure(page, "save-status", size.touch);
    report("다시 열기 확인", size, measured);
    assert.deepEqual(measured.problems, []);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "save-status-reopen-back", "안전한 쪽에 초점");
    assert.deepEqual(await boardBox(page), box);
    // 두 번 확인: 첫 번째 누름은 확정하지 않는다(돌아가기·닫기는 취소)
    await page.locator("#save-status-reopen-back").click();
    assert.equal(await page.locator("#save-status-reopen").count(), 0);
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "save-status-reload",
      "취소하면 눌렀던 자리로 돌아온다"
    );
  });

  test(`${size.name} ${size.viewport.width}px: 저장 방식 전환 창의 안내·원본 파일·결과가 넘치지 않는다`, async t => {
    const { page, lab } = await legacyProduct(t, size);
    await openSettings(page, "data");
    await page.locator("#backup-switch").click();
    await page.locator("#save-switch[open]").waitFor();
    let measured = await measure(page, "save-switch", size.touch);
    report("전환 안내", size, measured);
    assert.deepEqual(measured.problems, []);
    await receive(page, () => page.locator("#save-switch-export").click());
    await page.locator("#save-switch-kept").check({ force: true });
    measured = await measure(page, "save-switch", size.touch);
    report("전환 원본 파일 받음", size, measured);
    assert.deepEqual(measured.problems, []);
    // 다른 협력 탭이 있어서 멈추는 결과(가장 긴 문구 중 하나)
    const peer = await page.context().newPage();
    await useProductStartup(peer);
    await peer.addInitScript(skipWriterLock);
    await peer.goto(server.origin);
    await peer.locator("#continue-game").waitFor();
    await page.locator("#save-switch-confirm").click();
    await page.locator("#save-switch-confirm").click();
    await page.locator("#save-switch-result").waitFor();
    measured = await measure(page, "save-switch", size.touch);
    report("전환 결과(다른 창이 열려 있음)", size, measured);
    assert.deepEqual(measured.problems, []);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "save-switch-reload");
    assert.equal(await lab.evaluate(() => localStorage.getItem("sudoku.saveAuthority")), null);
  });
}

test("키보드: 창 안에서만 Tab이 돈다, 초점은 닫기에서 시작하고 Esc·닫기는 눌렀던 자리로 돌아온다", async t => {
  const size = SIZES[2];
  const { page } = await legacyProduct(t, size);
  await openSettings(page, "data");
  await page.locator("#backup-switch").focus();
  await page.keyboard.press("Enter");
  await page.locator("#save-switch[open]").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-switch-close");
  const seen = new Set();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => ({
      inside: document.activeElement?.closest("dialog")?.id,
      id: document.activeElement?.id,
      body: document.activeElement === document.body,
    }));
    // 모달 창의 마지막에서 Tab을 누르면 Chromium은 초점을 브라우저 화면 쪽으로 넘긴다(document.activeElement는 body). 배경 문서 요소로는 가지 않는다
    assert.ok(
      where.inside === "save-switch" || where.body,
      `Tab ${i}: 초점이 배경 문서로 나가지 않는다 ${JSON.stringify(where)}`
    );
    seen.add(where.id);
  }
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Shift+Tab");
    assert.ok(
      await page.evaluate(
        () =>
          document.activeElement?.closest("dialog")?.id === "save-switch" || document.activeElement === document.body
      )
    );
  }
  assert.ok(seen.has("save-switch-export") && seen.has("save-switch-close"), [...seen].join());
  // Esc로 취소하면 설정 창(데이터) 위의 눌렀던 자리로
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#save-switch[open]").count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "backup-switch");
  // 닫기 버튼도 같다
  await page.locator("#backup-switch").click();
  await page.locator("#save-switch-close").click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "backup-switch");
});

test("접근성: 창 이름·알림 영역·설명 연결·버튼 이름이 있고, 상태 문구가 role=status로 읽힌다", async t => {
  const { page } = await idbProduct(t, SIZES[2]);
  await openPlay(page);
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  const info = await page.evaluate(() => {
    const dialog = document.getElementById("save-status");
    const name = document.getElementById(dialog.getAttribute("aria-labelledby"))?.textContent;
    const describedby = dialog.getAttribute("aria-describedby");
    const slot = dialog.querySelector(".notice-slot");
    return {
      name,
      describedBy: Boolean(describedby && document.getElementById(describedby)),
      role: slot?.getAttribute("role"),
      buttons: [...dialog.querySelectorAll("button")].map(b => (b.getAttribute("aria-label") || b.textContent).trim()),
      alertName: document.getElementById("save-alert").getAttribute("aria-label"),
      live: document.getElementById("sr-status").getAttribute("role"),
    };
  });
  assert.equal(info.name, "저장 공간이 부족해요");
  assert.equal(info.describedBy, true);
  assert.equal(info.role, "status");
  assert.ok(
    info.buttons.every(label => label.length > 0),
    info.buttons.join("|")
  );
  assert.match(info.alertName, /저장 상태 보기/);
  assert.equal(info.live, "status");
  // 전환 창
  const legacy = await legacyProduct(t, SIZES[2]);
  await openSettings(legacy.page, "data");
  await legacy.page.locator("#backup-switch").click();
  const switchInfo = await legacy.page.evaluate(() => {
    const dialog = document.getElementById("save-switch");
    return {
      name: document.getElementById(dialog.getAttribute("aria-labelledby"))?.textContent,
      role: dialog.querySelector(".notice-slot")?.getAttribute("role"),
      kept: document.getElementById("save-switch-kept")?.getAttribute("role"),
      labelFor: document.querySelector("label[for='save-switch-kept']")?.textContent?.trim(),
      buttons: [...dialog.querySelectorAll("button, label.btn")].map(b =>
        (b.getAttribute("aria-label") || b.textContent).trim()
      ),
    };
  });
  assert.equal(switchInfo.name, "저장 방식 전환 안내");
  assert.equal(switchInfo.role, "status");
  assert.equal(switchInfo.kept, "switch");
  assert.match(switchInfo.labelFor, /받은 파일을 따로 보관했어요/);
  assert.ok(
    switchInfo.buttons.every(label => label.length > 0),
    switchInfo.buttons.join("|")
  );
});

test("중복 알림: 같은 저장 상태가 반복돼도 화면 낭독 알림은 한 번이고, 회복하면 한 번 더 알린다", async t => {
  const { page } = await idbProduct(t, SIZES[2]);
  await openPlay(page);
  await page.evaluate(() => {
    window.announced = [];
    new MutationObserver(() => window.announced.push(document.getElementById("sr-status").textContent)).observe(
      document.getElementById("sr-status"),
      { childList: true, characterData: true, subtree: true }
    );
  });
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  const first = await page.evaluate(() => window.announced.length);
  assert.ok(first >= 1);
  // 같은 원인으로 다시 실패한다
  await page.evaluate(() => window.testStartup.store.retry());
  await page.keyboard.press("Escape");
  await page.locator("#board .cell:not(.is-given)").nth(1).click();
  await page.keyboard.press("6");
  await page.waitForFunction(() => window.testStartup.store.status === "failed");
  assert.equal(await page.evaluate(() => window.announced.length), first, "같은 상태는 다시 알리지 않는다");
  await page.evaluate(() => window.restoreQuota());
  await page.evaluate(() => window.testStartup.store.retry());
  await page.waitForFunction(() => window.testStartup.store.status === "clean");
  await page.waitForFunction(count => window.announced.length > count, first);
  assert.equal((await page.evaluate(() => window.announced)).at(-1), "모두 저장했어요.");
});

test("관리 창의 시계 hold와 판 가림: 저장 상태·전환 창이 열린 동안 시계가 멈추고 판이 가려지며 좌표는 그대로다", async t => {
  const { page } = await idbProduct(t, SIZES[2]);
  await openPlay(page);
  const box = await boardBox(page);
  const hud = () => page.locator("#hud-time").textContent();
  await page.clock.runFor(5_000);
  const running = await hud();
  await quotaFault(page);
  await enterDigit(page);
  await page.locator("#save-status[open]").waitFor();
  const held = await hud();
  await page.clock.runFor(20_000);
  assert.equal(await hud(), held, "창이 열려 있는 동안 시계가 멈춘다");
  assert.equal(await page.locator("#board").getAttribute("aria-hidden"), "true");
  assert.equal(await page.locator("#board").evaluate(b => getComputedStyle(b).visibility), "hidden");
  assert.deepEqual(await boardBox(page), box, "가려도 좌표는 그대로");
  await page.keyboard.press("Escape");
  await page.locator("#save-status[open]").waitFor({ state: "detached" });
  assert.equal(await page.locator("#board").getAttribute("aria-hidden"), null);
  await page.clock.runFor(3_000);
  assert.notEqual(await hud(), held, "닫으면 다시 흐른다");
  assert.notEqual(running, undefined);
  assert.deepEqual(await boardBox(page), box);
});

test("늦게 끝난 파일 확인은 취소하거나 새로 연 전환 창에 반영되지 않는다", async t => {
  const { page } = await legacyProduct(t, SIZES[2]);
  await openSettings(page, "data");
  await page.evaluate(() => {
    // 파일 읽기를 사용자가 끝낼 때까지 붙잡는다
    const text = File.prototype.text;
    window.releaseFile = null;
    File.prototype.text = function () {
      const gate = new Promise(resolve => (window.releaseFile = resolve));
      return gate.then(() => text.call(this));
    };
  });
  await page.locator("#backup-switch").click();
  const source = await receive(page, () => page.locator("#save-switch-export").click());
  await page.locator("#save-switch-kept").check({ force: true });
  // 같은 원본 파일을 고르지만 읽기가 끝나기 전에 취소하고 새로 연다
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#save-switch-verify").click()]);
  await chooser.setFiles({ name: "source.json", mimeType: "application/json", buffer: Buffer.from(source) });
  await page.waitForFunction(() => typeof window.releaseFile === "function");
  const release = () => page.evaluate(() => window.releaseFile());
  await page.locator("#save-switch-close").click();
  await page.locator("#backup-switch").click();
  await receive(page, () => page.locator("#save-switch-export").click());
  assert.equal(await page.locator("#save-switch-kept").isChecked(), false);
  const before = await page.locator("#save-switch .notice-slot").textContent();
  await release();
  await page.waitForTimeout(150);
  assert.equal(await page.locator("#save-switch-kept").isChecked(), false, "늦은 결과가 새 창의 확인을 바꾸지 않는다");
  assert.equal(
    await page.locator("#save-switch .notice-slot").textContent(),
    before,
    "늦은 결과가 새 창의 안내를 바꾸지 않는다"
  );
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true);
});
