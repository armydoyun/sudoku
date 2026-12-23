// SAVE-01D3-R6: 공개 제품(빌드한 한 파일 배포본)에서 신규 저장 권위가 비활성임을 실제 Chromium으로 확인한다.
// IDB open 0회 · 전환 진입 없음 · 시험 전역 객체·진입 경로 없음 · 기존 localStorage 저장과 일반 백업·가져오기 유지 ·
// 자동 삭제 없음 · 복구 자료 받기는 공개 제품 화면에 나오지 않는다(새 방식 전용). 시험 조립 쪽 계약은 save-ux·save-switch가 본다.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { createGame, serializeGame } from "../../js/core/game.js";
import { createOpenApp, openPuzzle } from "./helpers/app.mjs";
import { singleFileSuite } from "./helpers/single-file.mjs";

const env = singleFileSuite("save-public");
const openApp = createOpenApp(env);

/** 열기 전에 IDB·저장소 호출을 센다(IDB 열기·삭제, localStorage 삭제·전체 비우기) */
const counters = () => {
  const calls = { removed: [], idbOpen: 0, idbDelete: 0, lsRemove: 0, lsClear: 0, lsSet: 0, databases: 0 };
  /** @type {any} */ (window).__calls = calls;
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    calls.idbOpen++;
    return open.apply(this, args);
  };
  const drop = IDBFactory.prototype.deleteDatabase;
  IDBFactory.prototype.deleteDatabase = function (...args) {
    calls.idbDelete++;
    return drop.apply(this, args);
  };
  const databases = IDBFactory.prototype.databases;
  IDBFactory.prototype.databases = function (...args) {
    calls.databases++;
    return databases.apply(this, args);
  };
  const remove = Storage.prototype.removeItem;
  Storage.prototype.removeItem = function (...args) {
    calls.lsRemove++;
    if (this.getItem(args[0]) !== null) calls.removed.push(args[0]);
    return remove.apply(this, args);
  };
  const clear = Storage.prototype.clear;
  Storage.prototype.clear = function (...args) {
    calls.lsClear++;
    return clear.apply(this, args);
  };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (...args) {
    calls.lsSet++;
    return set.apply(this, args);
  };
};

test("배포 파일: 신규 저장 권위·전환·시험 진입 코드와 이름이 들어 있지 않다", () => {
  const html = env.html;
  // 새 방식(IDB)의 문자열·전역은 번들에 없다
  for (const absent of [
    "indexedDB",
    "sudoku.saveAuthority",
    "sudoku.saveTransition",
    "review-open",
    "review-revoke",
    "review-delete",
    "#review-saved-",
    "migration-source",
    "sudoku-migration-source",
    "testStartup",
    "testMigrateSave",
    "testSaveSession",
    "testHoldReload",
    "testReloaded",
    "testRecoveryDownload",
    "window.test",
  ])
    assert.equal(html.includes(absent), false, absent);
  // 전환 창은 비어 있는 틀뿐이다(내용을 그리는 코드는 번들에 없다)
  assert.equal(html.includes("save-switch-confirm"), false);
  assert.equal(html.includes("save-switch-export"), false);
  assert.match(html, /<dialog id="save-switch" class="dialog"><\/dialog>/);
});

test("공개 제품: 첫 화면·판 풀이·기록·백업 내보내기 동안 IDB open 0회, 전환 메뉴와 시험 전역 객체 없음, 자동 삭제 없음", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.close();
    const fresh = await ctx.newPage();
    await fresh.addInitScript(counters);
    fresh.on("pageerror", e => errors.push(e.message));
    await fresh.goto(`${env.origin}/index.html`);
    await fresh.locator("#mode-list .menu-row").first().waitFor();
    await openPuzzle(fresh, 4242, "easy");
    await fresh.locator("#board .cell:not(.is-given)").first().click();
    await fresh.keyboard.press("5");
    await fresh.waitForFunction(() => localStorage.getItem("sudoku.current") !== null);
    await fresh.locator("#go-home").click();
    await fresh.locator("#open-records").click();
    assert.equal(await fresh.locator("#backup-switch").count(), 0, "전환 진입이 없다");
    assert.equal(await fresh.locator("#backup-export").count(), 1);
    assert.equal((await fresh.locator("#save-switch").innerText()).trim(), "");
    assert.equal(await fresh.locator("#save-switch").evaluate(d => d.children.length), 0);
    const [download] = await Promise.all([fresh.waitForEvent("download"), fresh.locator("#backup-export").click()]);
    const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.equal(file.app, "sudoku");
    assert.equal(file.version, 2);
    // 신규 권위 흔적·시험 전역 객체 없음
    const probe = await fresh.evaluate(() => ({
      calls: /** @type {any} */ (window).__calls,
      testKeys: Object.keys(window).filter(key => /^test[A-Z]/.test(key)),
      marker: localStorage.getItem("sudoku.saveAuthority"),
      transition: localStorage.getItem("sudoku.saveTransition"),
      keys: Object.keys(localStorage).sort(),
    }));
    assert.deepEqual(probe.testKeys, []);
    assert.equal(probe.marker, null);
    assert.equal(probe.transition, null, "공개 제품은 전환 증거 G를 만들지 않는다");
    assert.equal(probe.calls.idbOpen, 0);
    assert.equal(probe.calls.idbDelete, 0);
    assert.equal(probe.calls.databases, 0);
    // 값이 있던 키는 옛 저장소의 쓰기 저널(sudoku.journal)을 커밋 뒤 정리하는 것 외에 지우지 않는다(없던 키의 removeItem은 변화가 없다)
    assert.deepEqual(
      probe.calls.removed.filter(key => key !== "sudoku.journal"),
      [],
      "정상 사용 중 저장 원문을 지우지 않는다"
    );
    assert.equal(probe.calls.lsClear, 0);
    assert.ok(probe.calls.lsSet > 0, "기존 localStorage 저장은 그대로 쓴다");
    assert.ok(probe.keys.includes("sudoku.current"));
    // 저장 상태·복구 자료 받기 화면은 공개 제품에 열리지 않는다
    assert.equal(await fresh.locator("#save-status[open]").count(), 0);
    assert.equal(
      await fresh.evaluate(() => document.getElementById("save-alert")?.classList.contains("is-invisible")),
      true
    );
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("공개 제품: 새 방식의 흔적(marker·DB)이 있는 프로필에서도 옛 방식 그대로 열고 IDB를 열지 않는다", async () => {
  const { ctx, page } = await openApp();
  try {
    await page.close();
    const raw = JSON.stringify({ ...serializeGame(createGame(7, "easy")), attemptId: "public-legacy" });
    const fresh = await ctx.newPage();
    await fresh.addInitScript(counters);
    await fresh.addInitScript(raw => {
      localStorage.setItem("sudoku.current", raw);
      localStorage.setItem("sudoku.saveAuthority", JSON.stringify({ format: 1, epoch: "someone-else" }));
      localStorage.setItem("sudoku.saveTransition", JSON.stringify({ format: 1, epoch: "someone-else" }));
    }, raw);
    await fresh.goto(`${env.origin}/index.html`);
    await fresh.locator("#continue-game").click();
    await fresh.waitForFunction(() => document.body.dataset.screen === "play");
    await fresh.locator("#board .cell:not(.is-given)").first().click();
    await fresh.keyboard.press("5");
    await fresh.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current")).board !== undefined);
    const calls = await fresh.evaluate(() => /** @type {any} */ (window).__calls);
    assert.equal(calls.idbOpen, 0);
    assert.equal(calls.databases, 0);
    assert.equal(calls.idbDelete, 0);
    assert.equal(calls.lsRemove, 0);
    assert.equal(
      await fresh.evaluate(() => localStorage.getItem("sudoku.saveAuthority")),
      JSON.stringify({ format: 1, epoch: "someone-else" }),
      "공개 제품은 marker를 읽지도 지우지도 않는다"
    );
    assert.equal(
      await fresh.evaluate(() => localStorage.getItem("sudoku.saveTransition")),
      JSON.stringify({ format: 1, epoch: "someone-else" }),
      "공개 제품은 전환 증거 G를 지우지 않는다"
    );
  } finally {
    await ctx.close();
  }
});

test("공개 제품: 일반 백업 파일을 고르고 두 번 눌러 가져오면 기존 방식으로 복원되고 새 저장 권위를 만들지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.close();
    const fresh = await ctx.newPage();
    await fresh.addInitScript(counters);
    fresh.on("pageerror", e => errors.push(e.message));
    await fresh.goto(`${env.origin}/index.html`);
    await fresh.locator("#mode-list .menu-row").first().waitFor();
    await fresh.locator("#open-records").click();
    const backup = {
      app: "sudoku",
      version: 2,
      savedAt: "2026-12-01T00:00:00.000Z",
      data: { "sudoku.settings": { mistakeLimit: 5 } },
    };
    const pick = async text => {
      const [chooser] = await Promise.all([fresh.waitForEvent("filechooser"), fresh.locator("#backup-import").click()]);
      await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(text) });
    };
    // 전환 원본 파일 모양과 복구 파일 모양은 일반 백업으로 받지 않는다
    await pick(JSON.stringify({ format: 1, raw: { "sudoku.current": "{}" } }));
    await fresh.locator("#records .notice-slot", { hasText: "이 게임의 백업 파일이 아니에요" }).waitFor();
    assert.equal(await fresh.locator("#backup-restore").isDisabled(), true);
    await pick(JSON.stringify({ format: "sudoku-recovery", version: 1 }));
    await fresh.waitForFunction(() =>
      /이 게임의 백업 파일이 아니에요/.test(document.querySelector("#records .notice-slot").textContent)
    );
    assert.equal(await fresh.locator("#backup-restore").isDisabled(), true);
    await pick(JSON.stringify(backup));
    await fresh.locator("#records .notice-slot", { hasText: "에 만든 백업이에요" }).waitFor();
    await fresh.locator("#backup-restore").click();
    assert.equal(await fresh.locator("#backup-restore").getAttribute("data-armed"), "1");
    await Promise.all([fresh.waitForEvent("load"), fresh.locator("#backup-restore").click()]);
    await fresh.locator("#mode-list .menu-row").first().waitFor();
    const stored = await fresh.evaluate(() => ({
      settings: JSON.parse(localStorage.getItem("sudoku.settings")),
      marker: localStorage.getItem("sudoku.saveAuthority"),
    }));
    assert.equal(stored.settings.mistakeLimit, 5);
    assert.equal(stored.marker, null);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
