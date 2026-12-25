// SAVE-01D4 D4-4A CP-c·CP-d: 실제 비공개 검증 산출물(deploy-d4)의 legacy → IDB 전환 UI(실제 runSwitch → migrateSave → startSave)에서
// 초기화 장애(M1~M4)·검증/marker 실패·전환 경쟁을 주입하고, 실패 직후의 저장소와 새 문서의 실제 시작(M6)을 따로 관측한다.
// 장애는 시험이 컨텍스트에 심은 probe(helpers/d4-product.mjs)의 __fault·__gate로만 넣는다 — 확정 직전에 문서 안에서 켠다.
// 시험이 DB·marker를 직접 만들어 실패 상태를 흉내 내지 않는다. 원문은 키 목록과 정확한 문자열 전체(sudoku.* 밖의 키 포함)로 비교한다.
// M5(검증과 marker 사이의 실제 문서 종료)는 브라우저 프로세스를 죽여야 해서 네이티브 시험(save-d4-native-race.test.mjs)에 있다.
// docs/SAVE_01D4_DESIGN.md §14 · 원자료 D4-INIT 줄
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, serializeGame } from "../../js/core/game.js";
import { SAVE_DB } from "../../js/app/save-authority.js";
import * as P from "./helpers/d4-product.mjs";
import { savesDone } from "./helpers/app.mjs";

const env = P.d4Suite("save-d4-init");

/**
 * K5 원문 fixture: 키 없음(sudoku.records 없음) · 빈 문자열 · 원문 "null" · 공백과 유니코드 · 잘못된 JSON · 다른 Sudoku 키(알려지지 않은 것 포함) ·
 * origin의 관련 없는 키. 현재 판은 이어 할 수 있는 정상 판
 */
export const K5 = Object.freeze({
  "sudoku.current": JSON.stringify({ ...serializeGame(createGame(9, "easy")), attemptId: "k5" }),
  "sudoku.favorites": "",
  "sudoku.quiz": "null",
  "sudoku.techniqueTier": "  \t한글 é \u2603 \n",
  "sudoku.skills": '{"broken":',
  "sudoku.tutorial.naked-single": " [1,2] ",
  "sudoku.future-key": "미래 키 \u{1F600}",
  "other-app.data": "관련 없는 앱 값",
});

const log = (t, name, data) => t.diagnostic(`D4-INIT ${JSON.stringify({ name, ...data })}`);

async function legacyDoc(t, raw = K5) {
  const ctx = await P.context(env, t);
  const labPage = await P.lab(env, ctx);
  await labPage.evaluate(raw => {
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
  }, raw);
  const seeded = await P.allLs(labPage);
  const errors = [];
  const a = await P.openD4(env, ctx, errors);
  await a.locator("#mode-list .menu-row").first().waitFor();
  await savesDone(a); // 시작 저장(sudoku.unreadable)까지 끝난 원문이 기준이다
  const before = await P.allLs(labPage);
  // 옛 방식 시작은 원문을 바꾸지 않는다. 읽지 못한 원문(잘못된 JSON)은 기존 보호대로 sudoku.unreadable에 따로 남길 수 있다(원래 키는 그대로).
  // 아래 시험의 기준(before)은 전환 직전의 전체 원문이다
  for (const key of seeded.keys) assert.equal(before.raw[key], seeded.raw[key], `시작이 ${key} 원문을 바꾸지 않았다`);
  const added = before.keys.filter(k => !seeded.keys.includes(k));
  assert.ok(
    added.every(k => k === "sudoku.unreadable"),
    `시작이 더한 키: ${added}`
  );
  t.diagnostic(`D4-INIT ${JSON.stringify({ name: "legacy-start-added", added })}`);
  return { ctx, labPage, a, before, errors };
}

/**
 * 새 문서의 실제 시작(M6): 판정·첫 화면·저장 권위·쓰기 계측. 돌려주는 값: 시작 종류와 계측
 * @returns {Promise<{ kind: "legacy" | "idb" | "hold", page: import("playwright").Page, counts: any, reason: string | null }>}
 */
async function nextStart(ctx) {
  const page = await P.openD4(env, ctx);
  await page.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen));
  await page.waitForTimeout(1000);
  const list = await P.events(page);
  const screen = await page.evaluate(() => document.body.dataset.screen);
  const first = P.firstScreen(list, screen);
  const writesBefore = P.writes(list.filter(e => e.at <= first.at));
  const all = P.writes(list);
  const counts = {
    screen,
    firstScreenMs: first.at,
    writesBeforeFirstScreen: writesBefore.length,
    transactions: list.filter(e => e.kind === "idb:tx-start").length,
    readwrite: list.filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite").length,
    prepare: all.filter(e => e.kind === "idb:put" && e.detail.state === "pending").length,
    headPut: all.filter(e => e.kind === "idb:put" && e.detail.key === "head").length,
    created: all.filter(e => e.kind === "idb:created").length,
    deleted: all.filter(e => e.kind === "idb:deleteDatabase").length,
    ls: all.filter(e => e.kind.startsWith("ls:")).length,
    ss: all.filter(e => e.kind.startsWith("ss:")).length,
    leases: await P.heldLeases(page),
  };
  const reason = screen === "hold" ? await page.locator("#start-panel").getAttribute("data-hold-reason") : null;
  let kind;
  if (screen === "hold") kind = "hold";
  else kind = counts.leases.includes("shared") ? "legacy" : "idb";
  return { kind, page, counts, reason };
}

/** 확정 직전에 문서 안에서 장애를 켠다 */
const arm = (page, faults = [], gates = []) =>
  page.evaluate(
    ([faults, gates]) => {
      for (const [at, action, skip] of faults) window.__fault(at, action, 1, skip ?? 0);
      for (const [kind, action] of gates) window.__gate(kind, action);
    },
    [faults, gates]
  );

/** 실패 직후(새 문서 전) 저장소: 원문 전체·DB 목록·DB 내용·marker */
async function afterFailure(labPage) {
  const ls = await P.allLs(labPage);
  const dbs = await P.databases(labPage);
  const db = dbs.includes(SAVE_DB) ? await P.readDb(labPage) : null;
  return { ls, dbs, db, marker: ls.raw[P.MARKER] ?? null };
}

/**
 * R2: 전환은 DB 생성 직전에 G를 기록한다. G 밖의 원문·키 목록은 전환 직전(before) 그대로이고 G는 {format:1, epoch} 하나다
 * @returns {string} G의 epoch
 */
function onlyGuardAdded(ls, before) {
  const { [P.GUARD]: guard, ...rest } = ls.raw;
  assert.equal(typeof guard, "string", "G가 DB 초기화 전에 기록되어 남았다");
  assert.deepEqual(rest, before.raw, "G 밖의 원문 그대로(byte-for-byte)");
  assert.deepEqual(
    ls.keys.filter(k => k !== P.GUARD),
    before.keys,
    "G 밖의 키 목록 그대로"
  );
  const parsed = P.parse(guard);
  assert.deepEqual(Object.keys(parsed), ["format", "epoch"]);
  assert.equal(parsed.format, 1);
  return parsed.epoch;
}

/** R2: G만 남은 프로필(초기화 중단 또는 R10, 구분 불가)의 다음 시작은 판 표시 전 hold, G·원문 보존 */
async function heldWithGuard(ctx, labPage, expected) {
  const next = await nextStart(ctx);
  assert.equal(next.kind, "hold", "G가 남으면 legacy로 시작하지 않는다");
  assert.equal(next.reason, "startup-evidence");
  assert.deepEqual(next.counts.leases, [], "legacy lease·store 0");
  assert.deepEqual(
    [next.counts.created, next.counts.deleted, next.counts.readwrite, next.counts.ls, next.counts.ss],
    [0, 0, 0, 0, 0],
    "DB 생성·삭제·쓰기 0, 자동 G 삭제 0"
  );
  assert.deepEqual(await P.allLs(labPage), expected, "새 문서 시작 뒤에도 G·원문 그대로");
  return next;
}

const INIT_CASES = {
  "M1 open 직전 예외": { faults: [["open-save", "throw", 1]], cause: "open" },
  "M2 createObjectStore 예외": { faults: [["createObjectStore", "throw"]], cause: "open" },
  "M3a head add 요청 오류(source add 요청 뒤 비동기)": { faults: [["add-head", "error"]], cause: "open" },
  "M3b head add 동기 예외": { faults: [["add-head", "throw"]], cause: "open" },
  "M4 source add quota": { faults: [["add-source", "quota"]], cause: "quota" },
  "M4 versionchange abort": { faults: [["add-source", "abort"]], cause: "abort" },
};

for (const [name, spec] of Object.entries(INIT_CASES))
  test(`CP-d ${name}: 초기화 transaction이 commit되지 않고(DB·marker 0) G 밖의 원문·키 목록이 그대로, G가 남아 다음 시작은 hold(R2)`, async t => {
    const { ctx, labPage, a, before, errors } = await legacyDoc(t);
    await P.prepareSwitch(a);
    const from = await P.mark(a);
    await arm(a, spec.faults);
    const text = await P.confirmSwitch(a);
    assert.match(text, /새 저장 방식을 만드는 도중에 멈췄어요/);
    assert.equal(await a.locator("#save-switch-reload").count(), 0, "초기화 이후 멈춤은 다시 열기를 내지 않는다");
    const trace = await P.since(a, from);
    assert.ok(
      trace.some(e => e.kind === "fault"),
      "장애가 실제로 들어갔다"
    );
    const order = trace
      .filter(e =>
        ["fault", "idb:add", "idb:createObjectStore", "idb:upgrade", "idb:upgrade-aborted", "idb:created"].includes(
          e.kind
        )
      )
      .map(e => (e.kind === "idb:add" ? `add:${e.detail.key}` : e.kind === "fault" ? `fault:${e.detail}` : e.kind));
    assert.ok(!order.includes("idb:created"), "초기화 transaction이 commit되지 않았다");
    if (name.startsWith("M3a")) {
      // 요청 오류는 비동기: 실패 전 source add까지 이미 요청됐다
      assert.deepEqual(order.slice(order.lastIndexOf("add:head")), [
        "add:head",
        "fault:add-head:error",
        "add:migration-source",
        "idb:upgrade-aborted",
      ]);
    }
    const failed = await afterFailure(labPage);
    assert.deepEqual(failed.dbs, [], "DB가 남지 않았다");
    assert.equal(failed.marker, null, "marker 없음");
    const epoch = onlyGuardAdded(failed.ls, before);
    // 전환 문서의 저장소 쓰기는 DB 생성 직전의 G 한 번뿐이고, 초기화 요청보다 앞선다
    const storageWrites = P.writes(trace).filter(e => e.kind.startsWith("ls:") || e.kind.startsWith("ss:"));
    assert.deepEqual(
      storageWrites.map(e => `${e.kind}:${e.detail}`),
      [`ls:setItem:${P.GUARD}`],
      "localStorage·sessionStorage 쓰기는 G 하나"
    );
    // 시작 판정의 비생성 probe(upgrade 후 abort)는 생성이 아니다. 실제 생성 단계(createObjectStore·add)보다 G가 앞선다
    const guardAt = trace.findIndex(e => e.kind === "ls:setItem" && e.detail === P.GUARD);
    const createAt = trace.findIndex(e => e.kind === "idb:createObjectStore" || e.kind === "idb:add");
    assert.ok(guardAt >= 0 && (createAt === -1 || guardAt < createAt), "G 기록이 DB 생성 단계보다 먼저");
    const next = await heldWithGuard(ctx, labPage, failed.ls);
    log(t, "init-failure", {
      case: name,
      order,
      result: text.split("\n")[0],
      failed: { dbs: failed.dbs, marker: failed.marker, guardEpoch: epoch },
      next: next.counts,
      reason: next.reason,
    });
    assert.deepEqual(await P.databases(labPage), []);
    // 읽기 전용 보류: 판을 열지 않고 복구 파일만 연다. 자동 G 삭제·자동 취소·자동 재전환은 없었다
    assert.equal(await next.page.locator("#start-status").count(), 1);
    assert.deepEqual(errors, []);
  });

/**
 * R2 G 기록·재독 실패(DB 생성 전). 재독 실패는 inspect(1)·부재 확인(2) 뒤 세 번째 G 읽기에 넣는다.
 * written: 실패 뒤 G가 디스크에 남는가 · next: 새 문서의 실제 시작
 */
const GUARD_CASES = {
  "G 쓰기 전 quota": { faults: [["guard-set", "throw"]], written: false, next: "legacy" },
  "G 쓴 뒤 예외(응답 불명)": { faults: [["guard-set", "after"]], written: true, next: "hold" },
  "G 재독 불일치": { faults: [["guard-get", "mismatch", 2]], written: true, next: "hold" },
  "G 재독 거부": { faults: [["guard-get", "deny", 2]], written: true, next: "hold" },
};
for (const [name, spec] of Object.entries(GUARD_CASES))
  test(`R2 ${name}: DB 초기화 0, 성공 표시 0 — 세 증거 모두 확정 부재일 때만 legacy, G가 남으면 hold`, async t => {
    const { ctx, labPage, a, before, errors } = await legacyDoc(t);
    await P.prepareSwitch(a);
    const from = await P.mark(a);
    await arm(a, spec.faults);
    const text = await P.confirmSwitch(a);
    assert.doesNotMatch(text, /저장 방식을 바꿨어요/);
    const trace = await P.since(a, from);
    assert.ok(
      trace.some(e => e.kind === "fault"),
      "장애가 실제로 들어갔다"
    );
    assert.deepEqual(
      trace.filter(e => ["idb:createObjectStore", "idb:add", "idb:created"].includes(e.kind)),
      [],
      "DB 초기화 0(시작 판정의 비생성 probe는 생성이 아니다)"
    );
    const failed = await afterFailure(labPage);
    assert.deepEqual(failed.dbs, []);
    assert.equal(failed.marker, null);
    if (spec.written) onlyGuardAdded(failed.ls, before);
    else assert.deepEqual(failed.ls, before, "G를 쓰지 못했다: 원문·키 목록 그대로");
    let next;
    if (spec.next === "hold") next = await heldWithGuard(ctx, labPage, failed.ls);
    else {
      next = await nextStart(ctx);
      assert.equal(next.kind, "legacy", "marker·G·DB 모두 확정 부재 → lease 안에서 다시 확인한 legacy");
      assert.equal(next.counts.writesBeforeFirstScreen, 0);
      assert.deepEqual(await P.allLs(labPage), before);
      assert.deepEqual(await P.databases(labPage), []);
    }
    log(t, "guard-failure", {
      case: name,
      result: text.split("\n")[0],
      guard: failed.ls.raw[P.GUARD] ?? null,
      next: next.counts,
      kind: next.kind,
      reason: next.reason,
    });
    assert.deepEqual(errors, []);
  });

/** 초기화가 commit된 뒤의 실패(DB는 있고 marker는 없다): 다음 시작은 hold, legacy store·쓰기 0 */
const AFTER_CASES = {
  "검증 재개방 실패": { faults: [["open-save", "throw", 2]], text: /내용을 확인하지 못했어요/ },
  "marker 쓰기 실패": { faults: [["marker-set", "throw"]], text: /시작 표시를 확인하지 못했어요/ },
};
for (const [name, spec] of Object.entries(AFTER_CASES))
  test(`CP-d ${name}(기존 보호 유지): DB만 남고 marker 없음 → 다음 시작 hold, legacy store·lease·쓰기·삭제·재전환 0, 읽기 전용 복구 자료`, async t => {
    const { ctx, labPage, a, before } = await legacyDoc(t);
    const source = await P.prepareSwitch(a);
    await arm(a, spec.faults);
    assert.match(await P.confirmSwitch(a), spec.text);
    const failed = await afterFailure(labPage);
    assert.deepEqual(failed.dbs, [SAVE_DB]);
    assert.equal(failed.marker, null);
    const epoch = onlyGuardAdded(failed.ls, before);
    assert.equal(failed.db.head.epoch, epoch, "G와 DB는 같은 전환 시도");
    assert.deepEqual(failed.db.source.raw, source.raw, "DB의 이동 원본 = 받은 원본 파일");
    assert.equal(failed.db.head.rev.n, 0);
    const next = await nextStart(ctx);
    log(t, "after-init-failure", { case: name, next: next.counts, reason: next.reason });
    assert.equal(next.kind, "hold");
    assert.equal(next.reason, "startup-evidence");
    assert.deepEqual(next.counts.leases, [], "legacy lease 없음(legacy store 생성 0)");
    assert.deepEqual(
      [next.counts.created, next.counts.deleted, next.counts.readwrite, next.counts.ls, next.counts.ss],
      [0, 0, 0, 0, 0]
    );
    const again = await afterFailure(labPage);
    assert.deepEqual(again.ls, failed.ls, "G·원문 그대로");
    assert.deepEqual(again.db, failed.db, "DB 내용 그대로(자동 초기화·삭제·재전환 0)");
    // 읽기 전용 복구 자료: 복구 파일에 두 출처와 G 원문이 담긴다
    await next.page.locator("#start-status").click();
    const file = JSON.parse(await P.download(next.page, () => next.page.locator("#save-status-recovery").click()));
    assert.ok(JSON.stringify(file).includes("k5"), "복구 파일에 옛 원문이 담긴다");
    assert.equal(file.version, 2);
    assert.equal(file.transition.data.text, failed.ls.raw[P.GUARD], "복구 파일에 G 원문");
    assert.deepEqual(await P.allLs(labPage), failed.ls, "복구 파일 받기도 쓰지 않는다");
  });

test("CP-e marker 다시 읽기 불일치(쓰기는 성공): 전환은 결과를 성공으로 말하지 않고 멈춘다 — 디스크는 일치하므로 다음 시작은 idb(관측 기록)", async t => {
  const { ctx, labPage, a, before } = await legacyDoc(t);
  await P.prepareSwitch(a);
  await arm(a, [["marker-get", "mismatch"]]);
  const text = await P.confirmSwitch(a);
  assert.match(text, /시작 표시를 확인하지 못했어요/);
  assert.equal(await a.locator("#save-switch-reload").count(), 0);
  const failed = await afterFailure(labPage);
  assert.deepEqual(failed.dbs, [SAVE_DB]);
  assert.equal(
    JSON.parse(/** @type {string} */ (failed.marker)).epoch,
    failed.db.head.epoch,
    "디스크의 marker는 실제로 일치"
  );
  const { [P.MARKER]: _m, [P.GUARD]: guard, ...rest } = failed.ls.raw;
  assert.deepEqual(rest, before.raw, "marker·G 밖의 원문 그대로");
  assert.equal(guard, failed.marker, "G와 marker는 같은 epoch");
  const next = await nextStart(ctx);
  log(t, "marker-reread-mismatch", { next: next.counts });
  assert.equal(next.kind, "idb", "주입은 읽기에만 있었으므로 새 문서는 일치하는 증거로 idb를 고른다");
  assert.equal(next.counts.headPut, 0);
});

// ───────── CP-c 전환 경쟁 ─────────

test("CP-c 취소·중복 시작: 시작 intent를 연 문서의 pagehide(취소)는 초기화를 abort하고, G가 남아 다음 시작은 hold(R2)", async t => {
  const { ctx, labPage, a, before } = await legacyDoc(t);
  await P.prepareSwitch(a);
  await arm(a, [], [["upgrade", "spin"]]);
  await a.locator("#save-switch-confirm").click();
  await a.locator("#save-switch-confirm").click();
  await a.waitForFunction(() => window.__d4.some(e => e.kind === "gate:spin"));
  // 같은 확정을 한 번 더 눌러도 두 번째 전환은 시작하지 않는다(버튼이 잠긴다)
  assert.equal(
    await a
      .locator("#save-switch-confirm")
      .isDisabled()
      .catch(() => true),
    true
  );
  await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
  await a.evaluate(() => window.__unspin());
  await a.locator("#save-switch-result").waitFor({ timeout: 20_000 });
  const trace = await P.events(a);
  assert.equal(trace.filter(e => e.kind === "idb:createObjectStore").length, 1, "초기화는 한 번만 시작");
  assert.ok(trace.some(e => e.kind === "idb:upgrade-aborted"));
  const failed = await afterFailure(labPage);
  assert.deepEqual(failed.dbs, []);
  onlyGuardAdded(failed.ls, before);
  const next = await heldWithGuard(ctx, labPage, failed.ls);
  log(t, "cancel", { result: (await a.locator("#save-switch-result").innerText()).split("\n")[0], next: next.counts });
});

test("CP-c 전환 도중 페이지 종료(초기화 진행 중 탭 닫기): 새 문서의 시작 판정은 남은 증거대로 — 부분 commit 0, G만 남아 hold(R2)", async t => {
  const { ctx, labPage, a, before } = await legacyDoc(t);
  await P.prepareSwitch(a);
  await arm(a, [], [["upgrade", "spin"]]);
  await a.locator("#save-switch-confirm").click();
  await a.locator("#save-switch-confirm").click();
  await a.waitForFunction(() => window.__d4.some(e => e.kind === "gate:spin"));
  await a.close({ runBeforeUnload: false });
  await labPage.waitForTimeout(500);
  const failed = await afterFailure(labPage);
  onlyGuardAdded(failed.ls, before);
  assert.equal(failed.marker, null);
  // 초기화 transaction은 문서가 사라지며 abort됐다: DB가 남지 않았다. G만 남은 중단은 R10과 구분할 수 없어 hold
  assert.deepEqual(failed.dbs, []);
  const next = await heldWithGuard(ctx, labPage, failed.ls);
  log(t, "close-during-init", { dbs: failed.dbs, marker: failed.marker, next: next.counts, kind: next.kind });
});

test("CP-c 다른 협력 legacy 문서가 lease를 쥔 채 전환: 초기화 0, 원문 그대로, 닫힌 세션은 되살리지 않고 새 문서로만 이어 감, 다른 문서는 계속 저장", async t => {
  const { ctx, labPage, a, before } = await legacyDoc(t);
  const b = await P.openD4(env, ctx);
  await b.locator("#mode-list .menu-row").first().waitFor();
  await P.prepareSwitch(a);
  const from = await P.mark(a);
  const text = await P.confirmSwitch(a);
  assert.match(text, /다른 Sudoku 창이 아직 열려 있어서/);
  const trace = await P.since(a, from);
  assert.deepEqual(P.writes(trace), [], "전환 문서의 쓰기 0");
  assert.ok(
    trace.some(e => e.kind === "lock:grant" && e.detail.mode === "exclusive" && !e.detail.granted),
    "배타 lease를 얻지 못했다"
  );
  assert.deepEqual(await P.databases(labPage), []);
  assert.deepEqual(await P.allLs(labPage), before);
  // 닫힌 세션: A에서 판을 고쳐도 쓰지 않는다
  await a.locator("#save-switch").evaluate(d => /** @type {HTMLDialogElement} */ (d).close());
  // B는 여전히 lease를 쥐고 저장한다
  await P.continueGame(b);
  const [cell] = P.emptyCells(9);
  await P.enterAt(b, cell, 5);
  await labPage.waitForFunction(cell => JSON.parse(localStorage.getItem("sudoku.current")).board[cell] === "5", cell);
  // 공유 lease: B의 것 + A가 "다시 열기"용 새 관측(startSave → legacy)으로 쥔 것. A의 닫힌 세션은 쓰지 않는다
  assert.deepEqual(await P.heldLeases(b), ["shared", "shared"]);
  const aWrites = P.writes(await P.since(a, from));
  assert.deepEqual(aWrites, [], "A(닫힌 세션)의 쓰기 0");
  log(t, "legacy-active", { result: text.split("\n")[0] });
});

test("CP-c 두 문서가 동시에 전환을 확정: epoch 하나 · 초기화 하나 이하, 원문 그대로, 이중 권위 0 (반복 6)", async t => {
  const outcomes = [];
  for (let i = 0; i < 6; i++) {
    const ctx = await P.context(env, t);
    const labPage = await P.lab(env, ctx);
    await labPage.evaluate(raw => {
      for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
    }, K5);
    const a = await P.openD4(env, ctx);
    const b = await P.openD4(env, ctx);
    await a.locator("#mode-list .menu-row").first().waitFor();
    await b.locator("#mode-list .menu-row").first().waitFor();
    // 두 문서의 시작 저장(읽지 못한 원문을 sudoku.unreadable에 따로 남기기)까지 끝난 원문이 기준이다
    await savesDone(a);
    await savesDone(b);
    const before = await P.allLs(labPage);
    await P.prepareSwitch(a);
    await P.prepareSwitch(b);
    const click = async page => {
      await page.locator("#save-switch-confirm").click();
      await page.locator("#save-switch-confirm").click();
    };
    await Promise.all(i % 2 ? [click(a), click(b)] : [click(b), click(a)]);
    const texts = [];
    for (const page of [a, b]) {
      await page.locator("#save-switch-result").waitFor({ timeout: 30_000 });
      texts.push((await page.locator("#save-switch-result").innerText()).split("\n")[0]);
    }
    const upgrades = [...(await P.events(a)), ...(await P.events(b))].filter(e => e.kind === "idb:created").length;
    const state = await afterFailure(labPage);
    const { [P.MARKER]: marker, ...rest } = state.ls.raw;
    assert.deepEqual(rest, before.raw, "marker 밖의 원문 그대로");
    assert.ok(upgrades <= 1, "초기화 commit은 많아야 하나");
    if (state.db) {
      assert.equal(upgrades, 1);
      assert.ok(marker, "DB가 있으면 marker가 그 epoch를 가리킨다(이 경우 경쟁은 둘 다 성공 경로)");
      assert.equal(JSON.parse(marker).epoch, state.db.head.epoch);
      assert.equal(state.db.source.epoch, state.db.head.epoch);
      assert.ok(
        texts.some(t => /저장 방식을 바꿨어요/.test(t)),
        "한쪽만 바꿨다고 말한다"
      );
      assert.equal(texts.filter(t => /저장 방식을 바꿨어요/.test(t)).length, 1, "둘 다 성공이라 말하지 않는다");
    } else {
      assert.equal(marker, undefined);
      assert.ok(
        texts.every(t => /다른 Sudoku 창이 아직 열려 있어서/.test(t)),
        `둘 다 서로의 lease에 막혔다: ${texts}`
      );
    }
    outcomes.push({ texts, upgrades, db: Boolean(state.db) });
    await ctx.close();
  }
  log(t, "double-switch", { outcomes });
});

test("CP-c 원본 파일을 받은 뒤 다른 탭이 원문을 바꿈: 확정 전에 멈추고 세션을 닫지 않으며 초기화 0", async t => {
  const { ctx, labPage, a } = await legacyDoc(t);
  const b = await P.openD4(env, ctx);
  await P.prepareSwitch(a);
  await P.continueGame(b);
  const [cell] = P.emptyCells(9);
  await P.enterAt(b, cell, 7);
  await labPage.waitForFunction(cell => JSON.parse(localStorage.getItem("sudoku.current")).board[cell] === "7", cell);
  const changed = await P.allLs(labPage);
  const from = await P.mark(a);
  // 원본이 바뀌면 확정 버튼이 잠긴다(받은 원본과 지금 원문을 비교). 눌러도 아무 일이 없다
  await a.waitForFunction(
    () => /** @type {HTMLButtonElement} */ (document.querySelector("#save-switch-confirm")).disabled
  );
  await a
    .locator("#save-switch-confirm")
    .click({ force: true })
    .catch(() => {});
  await a.waitForTimeout(800);
  const trace = await P.since(a, from);
  assert.ok(!trace.some(e => e.kind === "idb:upgrade"), "초기화 시작 0");
  assert.ok(!trace.some(e => e.kind === "lock:request" && e.detail.mode === "exclusive"), "배타 lease 요청 0");
  assert.deepEqual(await P.databases(labPage), []);
  assert.deepEqual(await P.allLs(labPage), changed, "B의 저장이 남는다");
  log(t, "source-changed-before-confirm", {
    text: await a
      .locator("#save-switch")
      .innerText()
      .then(s => s.slice(0, 200)),
  });
});

test("CP-c 비협력 구버전 쓰기(초기화 뒤·marker 전): 검증이 원문 변경을 탐지해 멈추고 두 이력을 보존, 다음 시작 hold", async t => {
  const { ctx, labPage, a } = await legacyDoc(t);
  const source = await P.prepareSwitch(a);
  // lease·잠금을 쓰지 않는 옛 저장 코드의 쓰기를 초기화 transaction이 끝난 직후에 흉내 낸다(같은 origin의 원문 쓰기)
  await a.evaluate(() => {
    const add = IDBFactory.prototype.open;
    let n = 0;
    IDBFactory.prototype.open = function (...args) {
      // 검증 재개방(초기화 뒤 세 번째 sudoku.save open) 직전
      if (args[0] === "sudoku.save" && ++n === 3) {
        Storage.prototype.setItem.call(localStorage, "sudoku.current", '{"old":"version"}');
        window.__note("noncooperating-write", "sudoku.current");
      }
      return add.apply(this, args);
    };
  });
  assert.match(await P.confirmSwitch(a), /내용을 확인하지 못했어요/);
  const failed = await afterFailure(labPage);
  assert.equal(failed.ls.raw["sudoku.current"], '{"old":"version"}', "늦은 legacy 쓰기는 지우거나 되돌리지 않는다");
  assert.deepEqual(failed.db.source.raw, source.raw, "DB에는 전환 시점의 원본");
  assert.equal(failed.marker, null);
  const next = await nextStart(ctx);
  assert.equal(next.kind, "hold");
  assert.deepEqual(next.counts.leases, []);
  log(t, "noncooperating-before-marker", { next: next.counts, reason: next.reason });
});

test("CP-c 전환 완료 뒤 비협력 구버전 쓰기: 실행 중 IDB 문서는 막지 못하고(탐지 안 됨), 다음 시작이 late-legacy로 탐지해 hold — 두 출처 보존", async t => {
  const { ctx, labPage, a } = await legacyDoc(t);
  const source = await P.switchToIdb(a);
  await P.continueGame(a);
  const [cell] = P.emptyCells(9);
  await P.enterAt(a, cell, 2);
  await a.waitForFunction(() => window.__d4.some(e => e.kind === "idb:put" && e.detail.key === "head"));
  await a.waitForTimeout(500);
  // 옛 번들(협력하지 않음)이 localStorage에 쓴다
  await labPage.evaluate(() => localStorage.setItem("sudoku.current", '{"old":"bundle"}'));
  const from = await P.mark(a);
  await P.enterAt(a, P.emptyCells(9)[1], 3);
  await a.waitForTimeout(800);
  const running = await P.since(a, from);
  const headWrites = running.filter(e => e.kind === "idb:put" && e.detail.key === "head").length;
  const disk = await P.readDb(labPage);
  assert.equal(headWrites, 1, "실행 중 문서는 늦은 legacy 쓰기를 모르고 IDB에 계속 저장한다(탐지 한계, 관측)");
  const next = await nextStart(ctx);
  log(t, "noncooperating-after-marker", { runningHeadWrites: headWrites, next: next.counts, reason: next.reason });
  assert.equal(next.kind, "hold");
  assert.equal(next.reason, "late-legacy");
  assert.equal((await P.allLs(labPage)).raw["sudoku.current"], '{"old":"bundle"}', "늦은 legacy 쓰기 보존");
  assert.deepEqual((await P.readDb(labPage)).head, disk.head, "IDB head 보존");
  assert.deepEqual(disk.source.raw, source.raw);
});

test("CP-c 전환 중 시작한 다른 문서: 초기화가 끝나기를 기다린 뒤 남은 증거대로 판정 — legacy store·LS 쓰기 0, 관측한 판정을 기록", async t => {
  const { ctx, labPage, a } = await legacyDoc(t);
  await P.prepareSwitch(a);
  await arm(a, [], [["upgrade", "spin"]]);
  await a.locator("#save-switch-confirm").click();
  await a.locator("#save-switch-confirm").click();
  await a.waitForFunction(() => window.__d4.some(e => e.kind === "gate:spin"));
  const b = await P.openD4(env, ctx);
  // B의 생성 없는 탐색(open)은 A의 초기화(versionchange)가 끝나기를 기다린다
  await b.waitForTimeout(800);
  assert.equal(await b.evaluate(() => document.body.dataset.screen), "starting", "판정을 내리지 않고 기다린다");
  await a.evaluate(() => window.__unspin());
  assert.match(await a.locator("#save-switch-result").innerText({ timeout: 20_000 }), /저장 방식을 바꿨어요/);
  await b.waitForFunction(() => ["menu", "hold"].includes(document.body.dataset.screen), null, { timeout: 15_000 });
  await b.waitForTimeout(800);
  const list = await P.events(b);
  const screen = await b.evaluate(() => document.body.dataset.screen);
  const reason = screen === "hold" ? await b.locator("#start-panel").getAttribute("data-hold-reason") : null;
  assert.equal(
    P.writes(list).filter(e => e.kind.startsWith("ls:") || e.kind.startsWith("ss:")).length,
    0,
    "B의 저장소 쓰기 0"
  );
  assert.deepEqual(await P.heldLeases(b), [], "어느 문서도 legacy lease를 쥐지 않는다(legacy store 0)");
  assert.equal(P.writes(list).filter(e => e.kind === "idb:created" || e.kind === "idb:deleteDatabase").length, 0);
  // B가 본 순간 DB는 있고 marker가 아직 없을 수 있다(전환은 DB를 만든 뒤 검증하고 marker를 쓴다): 그때는 hold(읽기 전용)다
  if (screen === "hold") assert.equal(reason, "startup-evidence");
  const disk = await P.readDb(labPage);
  assert.equal(JSON.parse((await P.allLs(labPage)).raw[P.MARKER]).epoch, disk.head.epoch);
  log(t, "start-during-switch", { screen, reason, decidedMs: P.firstScreen(list, screen).at });
});
