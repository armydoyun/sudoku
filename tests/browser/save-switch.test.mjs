// SAVE-01D3-R4: 명시적 저장 방식 전환 UX를 실제 Chromium에서 사용자 조작으로 확인한다.
// 옛 방식(localStorage)으로 시작한 시험 조립에서 기록 → 백업 → "저장 방식 전환 안내"를 열어 원본 파일 받기·보관 확인·두 번 눌러 확정까지
// 가고, 저장된 원문·revision·marker·DB·실제 쓰기 횟수를 경계마다 관찰한다. 공개 제품(시험 조립 없음)은 IDB를 열지 않고 진입도 없다.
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
import { audit } from "./helpers/recovery-d1.mjs";
import { SAVE_DB } from "../../js/app/save-authority.js";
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

const MARKER = "sudoku.saveAuthority";

/** 시드 탭(저장소 준비 전용, 제품 조립 없음)과 옛 방식으로 시작한 제품 탭 */
async function legacy(t, { seed = true } = {}) {
  const context = await browser.newContext({ acceptDownloads: true });
  t.after(() => context.close());
  const lab = await context.newPage();
  const url = server.origin + "/switch-lab.html";
  await lab.route(url, route => route.fulfill({ contentType: "text/html", body: "<title>Switch lab</title>" }));
  await lab.goto(url);
  if (seed) {
    const game = { ...serializeGame(createGame(42, "easy")), attemptId: "switch-source" };
    await lab.evaluate(game => {
      localStorage.setItem("sudoku.current", JSON.stringify(game));
      localStorage.setItem("sudoku.favorites", "[ ]\n"); // 정규화되지 않은 원문도 그대로 옮겨져야 한다
    }, game);
  }
  const page = await product(context);
  return { context, lab, page };
}

async function product(context, own) {
  const page = await context.newPage();
  if (own) await page.addInitScript(own);
  await useProductStartup(page);
  await page.addInitScript(() => {
    window.testHoldReload = true;
  });
  await page.goto(server.origin);
  await page.locator("#continue-game").waitFor();
  assert.equal(await page.evaluate(() => window.testStartup.kind), "legacy");
  return page;
}

/** R2: 전환이 DB 생성 직전에 남기는 G. 그 밖의 sudoku.* 원문은 before와 같아야 한다 */
const GUARD = "sudoku.saveTransition";
async function withoutGuard(page) {
  const { [GUARD]: guard, ...rest } = await sudokuRaw(page);
  return { guard: guard === undefined ? null : JSON.parse(guard), rest };
}
const sudokuRaw = page =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter(key => key.startsWith("sudoku."))
        .sort()
        .map(key => [key, localStorage.getItem(key)])
    )
  );
const databases = page => page.evaluate(async () => (await indexedDB.databases()).map(db => db.name));
const openSwitch = async page => {
  if (!(await page.locator("#settings[open]").count())) {
    if (await page.locator("#go-home").isVisible()) await page.locator("#go-home").click();
    await openSettings(page, "data");
  }
  await page.locator("#backup-switch").click();
  await page.locator("#save-switch[open]").waitFor();
};
const receive = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), click()]);
  assert.equal(await file.failure(), null);
  return { file, text: await readFile(await file.path(), "utf8") };
};
const getSource = page => receive(page, () => page.locator("#save-switch-export").click());
const keep = page => page.locator("#save-switch-kept").check({ force: true });
const confirm = async page => {
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-confirm").click();
};
const dialogText = page => page.locator("#save-switch").innerText();
const done = page => page.locator("#save-switch-result").waitFor();
const enterDigit = async page => {
  await page.locator("#board .cell:not(.is-given)").first().click();
  await page.keyboard.press("5");
};
/** 저장이 가라앉았는지(쓰기 대기열이 비었다) */
const settled = page => page.waitForFunction(() => window.testStartup.store.status === "clean");
/** 지금 마지막 판의 "닫은 세션" 증거: 어떤 쓰기도 저장소에 닿지 않아야 한다 */
const lateWrites = page =>
  page.evaluate(async () => {
    const { store } = window.testStartup;
    const attempts = [];
    attempts.push(
      await store.transaction(read => ({
        writes: { "sudoku.settings": '{"late":1}' },
        guard: [],
        value: read("sudoku.current"),
      }))
    );
    attempts.push(
      await store.keep(
        "late",
        async () =>
          (await store.transaction(() => ({ writes: { "sudoku.records": '{"late":2}' }, guard: [], value: 1 }))).result
      )
    );
    return attempts.map(entry => entry?.result ?? entry);
  });

test("guidance, cancel keeps the memory, the session and the legacy authority, and nothing is written or opened", async t => {
  const { page } = await legacy(t);
  const before = await sudokuRaw(page);
  await page.evaluate(`window.collect = (${audit})()`);
  await openSwitch(page);
  const text = await dialogText(page);
  for (const note of [
    "다른 Sudoku 탭과 창, 설치한 앱, 예전에 내려받은 HTML",
    "알 수 없어요",
    "브라우저 데이터를 지우면",
    "호환되지 않아요",
  ])
    assert.ok(text.includes(note), note);
  assert.equal(
    await page.locator("#save-switch-confirm").isDisabled(),
    true,
    "원본 파일도 보관 확인도 없이는 못 바꾼다"
  );
  assert.equal(await page.locator("#save-switch-kept").isDisabled(), true);
  assert.equal(
    await page
      .locator("#save-switch-close")
      .textContent()
      .then(s => s.trim()),
    "취소"
  );
  await page.locator("#save-switch-close").click();
  assert.equal(await page.locator("#save-switch[open]").count(), 0);
  await page.locator("#settings .dialog-head button").first().click();
  // 취소 뒤에도 같은 세션이 옛 방식으로 계속 저장한다
  const calls = await page.evaluate(() => window.collect());
  assert.deepEqual(calls.writes, [], "안내를 열고 취소하는 동안 어떤 쓰기도 없다");
  assert.deepEqual(calls.opens, [], "IDB를 열지 않는다");
  assert.deepEqual(await sudokuRaw(page), before);
  assert.equal(await page.evaluate(() => window.testStartup.kind), "legacy");
  assert.equal(await page.evaluate(() => window.testStartup.store.status), "clean");
  await page.locator("#continue-game").click();
  await enterDigit(page);
  await settled(page);
  assert.notEqual(
    (await sudokuRaw(page))["sudoku.current"],
    before["sudoku.current"],
    "취소한 뒤에도 옛 방식으로 저장한다"
  );
  assert.deepEqual(await databases(page), []);
});

test("an unsaved play blocks the switch: no source file, no confirm, the session stays alive", async t => {
  const { page } = await legacy(t);
  await page.locator("#continue-game").click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    window.restoreStorage = () => (Storage.prototype.setItem = set);
    Storage.prototype.setItem = function (key, value) {
      if (key === "sudoku.current") throw new DOMException("injected", "QuotaExceededError");
      return set.call(this, key, value);
    };
  });
  await enterDigit(page);
  await page.waitForFunction(() => window.testStartup.store.status === "failed");
  await page.locator("#save-status[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#go-home").click();
  await openSwitch(page);
  assert.match(await page.locator("#save-switch-ready").textContent(), /저장하지 못한 진행이 있어요/);
  assert.equal(await page.locator("#save-switch-export").isDisabled(), true);
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true);
  assert.equal(await page.locator("#save-switch-status").count(), 1, "저장 상태 창으로 가는 길을 남긴다");
  assert.deepEqual(await databases(page), []);
  assert.equal(await page.evaluate(m => localStorage.getItem(m), MARKER), null);
  // 저장 공간이 돌아오면 같은 작업이 저장되고 준비 상태가 풀린다
  await page.evaluate(() => window.restoreStorage());
  await page.evaluate(() => window.testStartup.store.transaction(() => null));
});

test("an unconfirmed result blocks the switch and is never reported as success", async t => {
  const { page } = await legacy(t);
  await page.evaluate(() => {
    const session = window.testSaveSession;
    const risk = session.reopenRisk;
    window.releaseRisk = () => (session.reopenRisk = risk);
    session.reopenRisk = () => ({ unsaved: true, unconfirmed: true, stamp: "unconfirmed" });
  });
  await openSwitch(page);
  assert.match(await page.locator("#save-switch-ready").textContent(), /저장됐는지 확인되지 않은 작업/);
  assert.equal(await page.locator("#save-switch-export").isDisabled(), true);
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true);
  assert.equal(await page.locator("#save-switch-result").count(), 0);
  assert.deepEqual(await databases(page), []);
});

test("the exact source file is downloaded, parsed independently, and distinct from backup and recovery files", async t => {
  const { page, lab } = await legacy(t);
  const stored = await sudokuRaw(lab);
  await openSwitch(page);
  const { file, text } = await getSource(page);
  assert.match(file.suggestedFilename(), /^sudoku-migration-source-\d{4}-\d{2}-\d{2}\.json$/);
  const parsed = JSON.parse(text);
  assert.deepEqual(Object.keys(parsed).sort(), ["format", "raw"]);
  assert.equal(parsed.format, 1);
  assert.deepEqual(parsed.raw, stored, "저장 자료 전체가 글자까지 그대로");
  assert.equal(parsed.raw["sudoku.favorites"], "[ ]\n");
  assert.ok(!readRecoveryFile(text), "복구 파일로 읽히지 않는다");
  assert.equal(parsed.app, undefined, "일반 백업 모양이 아니다");
  // 일반 백업 파일과 이름·모양이 다르다
  await page.locator("#save-switch-close").click();
  const backup = await receive(page, () => page.locator("#backup-export").click());
  assert.notEqual(backup.file.suggestedFilename(), file.suggestedFilename());
  assert.equal(JSON.parse(backup.text).format, undefined);
  assert.ok(JSON.parse(backup.text).data, "일반 백업은 data를 담는다");
});

test("a download that cannot be made, and a missing keep confirmation, both leave the switch closed", async t => {
  const { page } = await legacy(t);
  await openSwitch(page);
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    window.restoreUrl = () => (URL.createObjectURL = create);
    URL.createObjectURL = () => {
      throw new Error("injected");
    };
  });
  await page.locator("#save-switch-export").click();
  assert.match(await page.locator("#save-switch-source").textContent(), /받지 못했어요/);
  assert.equal(await page.locator("#save-switch-kept").isDisabled(), true, "파일을 받지 못했으면 보관 확인도 못 한다");
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true);
  await page.evaluate(() => window.restoreUrl());
  await getSource(page);
  assert.equal(await page.locator("#save-switch-kept").isDisabled(), false);
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true, "받았어도 보관 확인 없이는 못 바꾼다");
  await keep(page);
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), false);
  await page.locator("#save-switch-kept").uncheck({ force: true });
  assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true);
  assert.deepEqual(await databases(page), []);
  assert.equal(await page.evaluate(m => localStorage.getItem(m), MARKER), null);
});

test("a changed value or key after the file was received invalidates the confirmation and closes nothing", async t => {
  const { page, lab } = await legacy(t);
  for (const change of [
    () => localStorage.setItem("sudoku.favorites", "[]"),
    () => localStorage.setItem("sudoku.history", "[]"),
    () => localStorage.removeItem("sudoku.favorites"),
  ]) {
    await openSwitch(page);
    await getSource(page);
    await keep(page);
    assert.equal(await page.locator("#save-switch-confirm").isDisabled(), false);
    // 다른 탭이 아니라 같은 문서 안의 변화도 확정 직전에 다시 대조된다 — 화면이 다시 그려지기 전에 눌러도 막힌다
    await page.evaluate(change);
    await page.locator("#save-switch-confirm").click();
    await page.locator("#save-switch-confirm").click();
    await page.locator("#save-switch-source").waitFor({ state: "detached" });
    assert.match(
      await page.locator("#save-switch .notice-slot").textContent(),
      /원본 파일을 받은 뒤 저장 자료가 바뀌었어요/
    );
    assert.equal(await page.locator("#save-switch-confirm").isDisabled(), true, "새 파일을 받기 전에는 못 바꾼다");
    assert.equal(await page.evaluate(() => window.testStartup.store.status), "clean");
    assert.deepEqual(await databases(page), [], "아무것도 시작하지 않았다");
    assert.equal(await page.evaluate(m => localStorage.getItem(m), MARKER), null);
    assert.equal(await page.locator("#save-switch-result").count(), 0, "세션을 닫지 않았다");
    await page.locator("#save-switch-close").click();
  }
  assert.equal(await page.evaluate(() => window.testStartup.kind), "legacy");
  void lab;
});

test("another cooperating tab holds the switch: nothing initialised, source unchanged, resume is a new document", async t => {
  const { context, page, lab } = await legacy(t);
  const peer = await product(context, skipWriterLock);
  const before = await sudokuRaw(lab);
  await page.evaluate(`window.collect = (${audit})()`);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  await confirm(page);
  await done(page);
  assert.match(await page.locator("#save-switch-result").innerText(), /다른 Sudoku 창이 아직 열려 있어서/);
  assert.match(await page.locator("#save-switch-result").innerText(), /저장 자료는 바뀌지 않았어요/);
  assert.equal(await page.locator("#save-switch-close").isDisabled(), true, "닫은 세션은 취소로 되살리지 않는다");
  assert.equal(await page.locator("#save-switch-recovery").count(), 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#save-switch[open]").count(), 1, "닫은 세션의 결과 창은 Esc로 닫히지 않는다");
  assert.deepEqual(await sudokuRaw(lab), before);
  assert.deepEqual(await databases(lab), []);
  assert.equal(await lab.evaluate(m => localStorage.getItem(m), MARKER), null);
  // 옛 세션의 쓰기는 이미 막혔다
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  assert.deepEqual(await sudokuRaw(lab), before);
  const calls = await page.evaluate(() => window.collect());
  assert.equal(calls.writes.filter(w => w.startsWith("idb:")).length, 0, "DB 쓰기 0");
  // 새 관측이 얻은 협력 lease는 "다시 열기"에서 반납되고, 다른 탭의 lease만 남는다
  await Promise.all([
    page.waitForFunction(() => window.testReloaded === 1),
    page.locator("#save-switch-reload").click(),
  ]);
  const held = await lab.evaluate(async () => {
    const { TRANSITION_LOCK } = await import("/js/app/save-transition.js");
    const query = await navigator.locks.query();
    return query.held.filter(lock => lock.name === TRANSITION_LOCK).map(lock => lock.mode);
  });
  assert.deepEqual(held, ["shared"], "이 문서의 lease는 반납되고 다른 탭 하나만 남는다");
  assert.equal(await peer.evaluate(() => window.testStartup.store.status), "clean");
});

test("a successful switch is reported only after the real start decision chooses IDB, and keeps every source", async t => {
  const { page, lab } = await legacy(t);
  const before = await sudokuRaw(lab);
  await openSwitch(page);
  const { text } = await getSource(page);
  await keep(page);
  await page.evaluate(`window.collect = (${audit})()`);
  await confirm(page);
  await done(page);
  const result = await page.locator("#save-switch-result").innerText();
  assert.match(result, /저장 방식을 바꿨어요/);
  assert.equal(await page.locator("#save-switch-close").isDisabled(), true);
  assert.equal(await page.locator("#save-switch-recovery").count(), 0);
  // 저장된 증거: DB·marker·이동 원본
  const marker = JSON.parse(await lab.evaluate(m => localStorage.getItem(m), MARKER));
  assert.equal(marker.format, 1);
  assert.ok(marker.epoch);
  assert.deepEqual(await databases(lab), [SAVE_DB]);
  const observed = await lab.evaluate(async () => {
    const { startSave } = await import("/js/app/save-entry.js");
    const started = await startSave({ area: localStorage, locks: navigator.locks, tab: "verify" });
    const epoch = started.kind === "idb" ? started.store.read("sudoku.current").value?.attemptId : null;
    await started.close?.();
    return {
      kind: started.kind,
      attempt: epoch,
      marker: JSON.parse(localStorage.getItem("sudoku.saveAuthority")).epoch,
    };
  });
  assert.equal(observed.kind, "idb");
  assert.equal(observed.attempt, "switch-source");
  assert.equal(observed.marker, marker.epoch);
  const migration = await lab.evaluate(async () => {
    const { openAuthority, SAVE_DB } = await import("/js/app/save-authority.js");
    const epoch = JSON.parse(localStorage.getItem("sudoku.saveAuthority")).epoch;
    const authority = await openAuthority({ name: SAVE_DB, epoch, tab: "verify-source" });
    const { source } = await authority.readMigration();
    authority.close();
    return source;
  });
  assert.equal(migration.epoch, marker.epoch);
  assert.deepEqual(migration.raw, JSON.parse(text).raw, "DB의 이동 원본은 받은 원본 파일과 같다");
  // 옛 저장 자료는 지우지 않았고 marker와 같은 epoch의 G만 늘었다
  const { "sudoku.saveAuthority": added, [GUARD]: guard, ...after } = await sudokuRaw(lab);
  assert.equal(added, JSON.stringify(marker));
  assert.equal(guard, JSON.stringify(marker), "R2: 전환 증거 G는 완료 뒤에도 남는다");
  assert.deepEqual(after, before);
  const calls = await page.evaluate(() => window.collect());
  assert.deepEqual(
    calls.writes.filter(w => w.startsWith("ls:")),
    ["ls:setItem", "ls:setItem"],
    "localStorage 쓰기는 G(초기화 전)와 marker(검증 뒤) 한 번씩뿐"
  );
  assert.equal(await page.evaluate(() => window.testReloaded ?? 0), 0, "다시 열기를 누르기 전에는 열지 않는다");
  // 옛 세션의 늦은 쓰기는 어떤 저장소에도 닿지 않는다
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  const { "sudoku.saveAuthority": same, [GUARD]: sameGuard, ...late } = await sudokuRaw(lab);
  assert.equal(sameGuard, guard, "G 그대로");
  assert.equal(same, added);
  assert.deepEqual(late, before);
  // 다시 열면 새 문서가 새 방식으로 시작한다
  await Promise.all([
    page.waitForFunction(() => window.testReloaded === 1),
    page.locator("#save-switch-reload").click(),
  ]);
  const fresh = await product2(page);
  assert.equal(fresh, "idb");
});

/** 실제 새 문서(같은 컨텍스트의 새 탭)로 시작해 판정을 읽는다 */
async function product2(page) {
  const next = await page.context().newPage();
  await useProductStartup(next);
  await next.addInitScript(skipWriterLock);
  await next.goto(server.origin);
  await next.locator("#continue-game").waitFor();
  const kind = await next.evaluate(() => window.testStartup.kind);
  await next.close();
  return kind;
}

test("a failure before initialisation resumes only through a new legacy observation, never the closed session", async t => {
  const { context, page, lab } = await legacy(t);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  // 배타 lease를 얻지 못하게 한다: 다른 탭(안내 창과 별개의 제품 탭)이 협력 lease를 쥐고 있다
  const peer = await product(context, skipWriterLock);
  const before = await sudokuRaw(lab);
  await confirm(page);
  await done(page);
  assert.match(await page.locator("#save-switch-result").innerText(), /다시 열면 새로 시작해요/);
  assert.equal(await lab.evaluate(m => localStorage.getItem(m), MARKER), null);
  assert.deepEqual(await databases(lab), []);
  assert.deepEqual(await sudokuRaw(lab), before);
  // 같은 세션 객체는 되살아나지 않는다
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  await peer.close();
  await Promise.all([
    page.waitForFunction(() => window.testReloaded === 1),
    page.locator("#save-switch-reload").click(),
  ]);
  // 다른 탭이 사라진 뒤 새 문서는 옛 방식으로 정상 시작한다
  const fresh = await product(context, skipWriterLock);
  assert.equal(await fresh.evaluate(() => window.testStartup.kind), "legacy");
});

test("evidence that appears before initialisation holds read-only: nothing is deleted, nothing is resumed", async t => {
  const { page, lab } = await legacy(t);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  await lab.evaluate(m => localStorage.setItem(m, JSON.stringify({ format: 1, epoch: "stray" })), MARKER);
  await page.evaluate(`window.collect = (${audit})()`);
  await page.evaluate(() => {
    window.deleted = [];
    const drop = IDBFactory.prototype.deleteDatabase;
    IDBFactory.prototype.deleteDatabase = function (...args) {
      window.deleted.push(args[0]);
      return drop.apply(this, args);
    };
  });
  const before = await sudokuRaw(lab);
  await confirm(page);
  await done(page);
  const result = await page.locator("#save-switch-result").innerText();
  assert.match(result, /읽기 전용/);
  assert.equal(await page.locator("#save-switch-recovery").count(), 1, "복구 자료 받기만 낸다");
  assert.equal(await page.locator("#save-switch-confirm").count(), 0, "새 시도는 없다");
  assert.equal(
    await lab.evaluate(m => localStorage.getItem(m), MARKER),
    JSON.stringify({ format: 1, epoch: "stray" }),
    "marker를 지우지 않았다"
  );
  assert.deepEqual(await sudokuRaw(lab), before);
  assert.deepEqual(await page.evaluate(() => window.deleted), [], "DB를 지우지 않았다");
  const calls = await page.evaluate(() => window.collect());
  assert.equal(calls.writes.filter(w => w.startsWith("ls:removeItem")).length, 0);
  assert.equal(calls.writes.filter(w => w.startsWith("idb:")).length, 0);
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  // 복구 파일(읽기 전용)은 받을 수 있고, 새 판 놀이로는 이어지지 않는다
  const recovery = await receive(page, () => page.locator("#save-switch-recovery").click());
  assert.ok(readRecoveryFile(recovery.text), "복구 파일 모양으로 받는다");
});

test("a failure after initialisation holds read-only without fallback, deletion or a second run", async t => {
  const { context, page, lab } = await legacy(t);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  const before = await sudokuRaw(lab);
  await page.evaluate(`window.collect = (${audit})()`);
  await page.evaluate(() => {
    window.deleted = [];
    const drop = IDBFactory.prototype.deleteDatabase;
    IDBFactory.prototype.deleteDatabase = function (...args) {
      window.deleted.push(args[0]);
      return drop.apply(this, args);
    };
    // 이동은 끝났지만 marker를 못 쓰는 경우: 초기화 뒤의 실패
    const set = Storage.prototype.setItem;
    window.markerTries = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key === "sudoku.saveAuthority") {
        window.markerTries++;
        throw new DOMException("injected", "QuotaExceededError");
      }
      return set.call(this, key, value);
    };
  });
  await confirm(page);
  await done(page);
  const result = await page.locator("#save-switch-result").innerText();
  assert.match(result, /읽기 전용/);
  assert.match(result, /되돌리거나 다시 시도하지 않았어요/);
  assert.doesNotMatch(result, /저장 방식을 바꿨어요/);
  assert.equal(await page.locator("#save-switch-recovery").count(), 1);
  assert.equal(await page.locator("#save-switch-confirm").count(), 0);
  assert.equal(
    await lab.evaluate(m => localStorage.getItem(m), MARKER),
    null,
    "marker를 쓰지 못했고 대신 쓰지도 않았다"
  );
  assert.deepEqual(await databases(lab), [SAVE_DB], "DB를 지우지 않았다");
  const left = await withoutGuard(lab);
  assert.deepEqual(left.rest, before, "옛 저장 자료는 그대로");
  assert.equal(left.guard?.format, 1, "R2: 초기화 전에 쓴 G가 남는다(자동 삭제 0)");
  assert.deepEqual(await page.evaluate(() => window.deleted), []);
  const calls = await page.evaluate(() => window.collect());
  assert.equal(calls.writes.filter(w => w === "ls:removeItem" || w === "ls:clear").length, 0);
  assert.equal(await page.evaluate(() => window.markerTries), 1, "marker는 한 번만 시도했다(다시 시도하지 않았다)");
  assert.equal(calls.writes.filter(w => w === "ls:setItem").length, 1, "그 밖의 localStorage 쓰기는 G 하나뿐");
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  // 초기화 이후의 멈춤에는 일반 다시 열기 길이 없다(새 문서의 시작 판정을 이 화면이 열어 주지 않는다)
  assert.equal(await page.locator("#save-switch-reload").count(), 0);
  assert.equal(await page.evaluate(() => window.testReloaded ?? 0), 0);
  assert.match(result, /앱이 막을 수 없어요/);
  // 실제 새 문서의 시작 판정도 "읽기 전용 보류"다(DB는 있고 marker가 없으므로 옛 방식으로 되돌아가지 않는다)
  const fresh = await context.newPage();
  await useHoldStartup(fresh);
  await fresh.addInitScript(skipWriterLock);
  await fresh.goto(server.origin);
  await fresh.waitForFunction(() => window.testStartup?.kind === "hold");
  assert.equal(await fresh.evaluate(() => window.testStartup.kind), "hold");
  assert.deepEqual(await databases(lab), [SAVE_DB], "관측도 DB를 지우거나 만들지 않았다");
  assert.equal(await lab.evaluate(m => localStorage.getItem(m), MARKER), null);
  assert.deepEqual((await withoutGuard(lab)).rest, before);
  assert.deepEqual((await withoutGuard(lab)).guard, left.guard);
});

test("a failure while initialising leaves no reopen path, and the G it leaves holds the restart (R2)", async t => {
  const { context, page, lab } = await legacy(t);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  const before = await sudokuRaw(lab);
  await page.evaluate(() => {
    // 새 DB는 만들어지는 중에 실패하면 통째로 취소된다(원자적 생성): 원본 기록 저장이 거절되는 경우
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (args[1] === "migration-source") throw new DOMException("injected", "QuotaExceededError");
      return add.apply(this, args);
    };
  });
  await confirm(page);
  await done(page);
  const result = await page.locator("#save-switch-result").innerText();
  assert.match(result, /만드는 도중에 멈췄어요. 만들어졌는지 확인하지 못했어요/);
  assert.match(result, /읽기 전용/);
  assert.doesNotMatch(result, /저장 방식을 바꿨어요/);
  assert.equal(await page.locator("#save-switch-reload").count(), 0, "초기화 결과가 불명이면 다시 열기를 내지 않는다");
  assert.equal(await page.locator("#save-switch-recovery").count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "save-switch-recovery");
  const left = await withoutGuard(lab);
  assert.deepEqual(left.rest, before, "옛 저장 자료는 그대로");
  assert.equal(left.guard?.format, 1);
  assert.deepEqual(await lateWrites(page), ["failed", "failed"]);
  // R2 이전(33709a2)에는 DB도 marker도 남지 않아 새 문서가 옛 방식 후보가 됐다. 이제 DB 생성 직전에 쓴 G가 남아,
  // R10과 구분할 수 없는 이 중단은 사용자가 직접 새로 열어도 읽기 전용 보류다(자동 G 삭제·취소·재시도 0)
  assert.deepEqual(await databases(lab), []);
  assert.equal(await lab.evaluate(m => localStorage.getItem(m), MARKER), null);
  const manual = await context.newPage();
  await useHoldStartup(manual);
  await manual.addInitScript(skipWriterLock);
  await manual.goto(server.origin);
  await manual.waitForFunction(() => window.testStartup?.kind === "hold");
  assert.equal(await manual.evaluate(() => window.testStartup.reason), "startup-evidence");
  assert.deepEqual(await withoutGuard(lab), left);
});

test("a start decision that fails after a completed migration is a read-only hold without a reopen path", async t => {
  const { page, lab } = await legacy(t);
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  await page.evaluate(() => {
    // marker를 쓴 뒤의 새 시작 관측이 새 DB를 열지 못하게 한다(결과 확인 실패)
    const set = Storage.prototype.setItem;
    const open = IDBFactory.prototype.open;
    let marked = false;
    Storage.prototype.setItem = function (key, value) {
      const result = set.call(this, key, value);
      if (key === "sudoku.saveAuthority") marked = true;
      return result;
    };
    IDBFactory.prototype.open = function (...args) {
      if (marked) throw new DOMException("injected", "SecurityError");
      return open.apply(this, args);
    };
  });
  await confirm(page);
  await done(page);
  const result = await page.locator("#save-switch-result").innerText();
  assert.doesNotMatch(result, /저장 방식을 바꿨어요/);
  assert.match(result, /읽기 전용/);
  assert.equal(await page.locator("#save-switch-reload").count(), 0);
  assert.equal(await page.locator("#save-switch-recovery").count(), 1);
  assert.deepEqual(await databases(lab), [SAVE_DB], "이미 만든 DB를 지우지 않았다");
  assert.ok(await lab.evaluate(m => localStorage.getItem(m), MARKER), "marker도 지우지 않았다");
});

test("repeated presses start exactly one switch and one session close", async t => {
  const { page, lab } = await legacy(t);
  await page.evaluate(() => {
    const session = window.testSaveSession;
    const leave = session.leave;
    window.leaves = 0;
    session.leave = () => {
      window.leaves++;
      return leave();
    };
    const marker = [];
    window.markers = marker;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "sudoku.saveAuthority") marker.push(value);
      return set.call(this, key, value);
    };
  });
  await openSwitch(page);
  await getSource(page);
  await keep(page);
  await page.evaluate(async () => {
    const button = document.querySelector("#save-switch-confirm");
    for (let i = 0; i < 6; i++) button.click();
  });
  await done(page);
  await page.locator("#save-switch-reload").click({ trial: true });
  assert.equal(await page.evaluate(() => window.leaves), 1);
  assert.equal(await page.evaluate(() => window.markers.length), 1);
  assert.deepEqual(await databases(lab), [SAVE_DB]);
});

test("general backup export, selection, confirmation and restore still work; migration and recovery files are refused", async t => {
  const { page, lab } = await legacy(t);
  await openSettings(page, "data");
  const notice = () => page.locator("#settings .notice-slot");
  const pick = async (name, text) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  };
  // 내보내기: 일반 백업 모양(v2)과 파일 이름
  const exported = await receive(page, () => page.locator("#backup-export").click());
  assert.match(exported.file.suggestedFilename(), /^sudoku-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const backup = JSON.parse(exported.text);
  assert.equal(backup.app, "sudoku");
  assert.equal(backup.version, 2);
  assert.equal(backup.raw, undefined);
  assert.equal(backup.data["sudoku.current"].attemptId, "switch-source");
  await notice().filter({ hasText: "백업 파일을 내려받았어요" }).waitFor();
  // 가져오기 전에는 바꾸기가 닫혀 있다
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);

  // 전환 원본 파일과 복구 파일은 일반 백업으로 받지 않는다(바꾸기가 열리지 않고 저장 자료도 그대로)
  const before = await sudokuRaw(lab);
  await page.locator("#open-records").isVisible();
  const source = await (async () => {
    await page.locator("#backup-switch").click();
    const made = await getSource(page);
    await page.locator("#save-switch-close").click();
    return made.text;
  })();
  assert.ok(JSON.parse(source).raw, "전환 원본 파일 모양");
  await pick("sudoku-migration-source.json", source);
  await notice().filter({ hasText: "이 게임의 백업 파일이 아니에요" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  const recoveryText = JSON.stringify({
    format: "sudoku-recovery",
    version: 1,
    capturedAt: "2026-12-14T00:00:00.000Z",
  });
  await pick("sudoku-recovery.json", recoveryText);
  await page.waitForFunction(
    () => !/^백업이에요|에 만든 백업이에요/.test(document.querySelector("#settings .notice-slot").textContent)
  );
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  assert.deepEqual(await sudokuRaw(lab), before, "거절된 파일은 아무것도 바꾸지 않는다");

  // v2 백업: 무엇이 들었는지 보이고 두 번 눌러 바꾼다 → 새 문서에서 반영
  const v2 = {
    app: "sudoku",
    version: 2,
    savedAt: "2026-12-01T00:00:00.000Z",
    data: { "sudoku.settings": { mistakeLimit: 5 } },
  };
  await pick("v2.json", JSON.stringify(v2));
  await notice().filter({ hasText: "에 만든 백업이에요" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), false);
  await page.locator("#backup-restore").click();
  assert.equal(await page.locator("#backup-restore").getAttribute("data-armed"), "1");
  await Promise.all([page.waitForEvent("load"), page.locator("#backup-restore").click()]);
  await page.locator("#open-settings").waitFor();
  const stored = await sudokuRaw(lab);
  assert.equal(JSON.parse(stored["sudoku.settings"]).mistakeLimit, 5, "v2 백업을 복원했다");
  assert.equal(stored["sudoku.saveAuthority"], undefined, "일반 백업 복원은 새 저장 권위를 만들지 않는다");
  assert.deepEqual(await databases(lab), []);

  // v1 백업도 같은 계약으로 읽는다
  await openSettings(page, "data");
  const v1 = { app: "sudoku", version: 1, data: { "sudoku.settings": { mistakeLimit: 7 } } };
  await pick("v1.json", JSON.stringify(v1));
  await notice().filter({ hasText: "백업이에요" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), false);
  assert.equal(await page.locator("#backup-switch").count(), 1);
});

test("the public product has no switch entry and never opens IndexedDB", async t => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    window.idbOpens = 0;
    IDBFactory.prototype.open = function (...args) {
      window.idbOpens++;
      return open.apply(this, args);
    };
  });
  await page.goto(server.origin);
  await openSettings(page, "data");
  assert.equal(await page.locator("#backup-export").count(), 1);
  assert.equal(await page.locator("#backup-switch").count(), 0, "공개 제품에는 진입이 없다");
  assert.equal((await page.locator("#save-switch").innerText()).trim(), "");
  assert.equal(await page.evaluate(() => window.idbOpens), 0);
});
