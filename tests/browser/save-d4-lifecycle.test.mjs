// SAVE-01D4 D4-3: 실제 비공개 검증 산출물(deploy-d4)의 네이티브 BFCache 왕복과 생명주기(docs/SAVE_01D4_DESIGN.md §13).
// Chromium을 DevTools 연결 없이 직접 띄우고(helpers/native-d4.mjs), 실제 뒤로 가기로 문서가 BFCache에서 돌아오는지(pagehide·pageshow의
// isTrusted·persisted)를 먼저 확인한다 — 돌아오지 않은 실행은 성공으로 세지 않고 실패시킨다(notRestoredReasons를 함께 보인다).
// 다른 탭은 opener 없이 연다(noopener). 장애 주입은 시험이 HTML 앞에 끼운 스크립트의 IDB 완료 알림 지연·재검증 읽기 중단뿐이다.
// 원자료는 `D4-NATIVE` 진단 줄로 남는다(docs/evidence/save-01d4/README.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, serializeGame } from "../../js/core/game.js";
import { SAVE_DB } from "../../js/app/save-authority.js";
import { nativeD4Suite, readDbInPage } from "./helpers/native-d4.mjs";

const suite = nativeD4Suite("save-d4-native");
const LEASE = "sudoku.saveAuthority";

const evidence = (t, name, data) => t.diagnostic(`D4-NATIVE ${JSON.stringify({ name, ...data })}`);
const game = attemptId => ({ ...serializeGame(createGame(9, "easy")), attemptId });

/** @typedef {Awaited<ReturnType<Awaited<ReturnType<typeof suite.start>>["doc"]>>} Doc */

/** 시작 전 저장소를 채우고 제품 문서를 연다 */
async function openProduct(run, raw) {
  const seed = await run.doc("/seed.html");
  await seed.eval(raw => {
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
  }, raw);
  await seed.leave("assign", "/index.html");
  return run.doc("/index.html");
}

/** 옛 방식으로 시작한 문서에서 실제 전환 UI로 IDB로 바꾸고, 전환 결과의 다시 열기로 새 문서를 연다 */
async function switchToIdb(run, doc) {
  const result = await doc.eval(async () => {
    const until = window.__until;
    const click = sel => document.querySelector(sel).click();
    await until(() => document.body.dataset.screen === "menu");
    click("#open-records");
    await until(() => document.querySelector("#backup-switch"));
    click("#backup-switch");
    await until(() => document.querySelector("#save-switch[open]"));
    click("#save-switch-export");
    await until(() => !document.querySelector("#save-switch-kept").disabled);
    click("#save-switch-kept");
    await until(() => !document.querySelector("#save-switch-confirm").disabled);
    click("#save-switch-confirm");
    click("#save-switch-confirm");
    await until(() => document.querySelector("#save-switch-result"));
    return document.querySelector("#save-switch-result").textContent;
  });
  assert.match(result, /저장 방식을 바꿨어요/);
  await doc.eval(() => document.querySelector("#save-switch-reload").click());
  return run.doc("/index.html");
}

/** 판 화면에 들어가 숫자 하나를 넣고 그 저장(head 트랜잭션 완료)까지 기다린다(idb) 또는 localStorage 쓰기(legacy) */
async function playAndSave(doc, digit = "5", nth = 0) {
  return doc.eval(
    async ({ digit, nth }) => {
      if (document.body.dataset.screen !== "play") await window.__play();
      const before = window.__n.length;
      const cell = window.__enter(digit, nth);
      await window.__until(() =>
        window.__n
          .slice(before)
          .some(
            e =>
              (e.kind === "idb:tx-complete" && e.detail.kind === "head") ||
              (e.kind === "ls:setItem" && e.detail === "sudoku.current")
          )
      );
      return cell;
    },
    { digit, nth }
  );
}

const mark = doc => doc.eval(() => window.__n.length);
const since = (doc, from) => doc.eval(from => window.__n.slice(from), from);
const status = doc => doc.eval(() => window.__status());
const lsRaw = doc =>
  doc.eval(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter(k => k.startsWith("sudoku."))
        .sort()
        .map(k => [k, localStorage.getItem(k)])
    )
  );
const db = doc => doc.eval(readDbInPage, SAVE_DB);
const heldLeases = doc =>
  doc.eval(async name => (await navigator.locks.query()).held.filter(l => l.name === name).length, LEASE);
const cellText = (doc, i) =>
  doc.eval(i => document.querySelector(`#board .cell[data-index="${i}"]`).textContent.trim(), i);
/** 사용자 입력: 열린 저장 상태 창이 있으면 닫고(판 키는 대화상자가 열려 있으면 받지 않는다) 숫자를 넣는다. 칸 번호 */
const typeDigit = (doc, digit, nth) =>
  doc.eval(
    ({ digit, nth }) => {
      const dialog = document.querySelector("#save-status");
      if (dialog.open) dialog.close();
      return window.__enter(digit, nth);
    },
    { digit, nth }
  );
const pause = (doc, ms) => doc.eval(ms => new Promise(resolve => setTimeout(resolve, ms)), ms);

/** 실제 BFCache 왕복: away 문서로 갔다가(그 사이 onAway) 뒤로 돌아온다. 돌아오지 않으면 실패(성공 표본 아님) */
async function roundTrip(run, doc, onAway = async () => {}) {
  const from = await mark(doc);
  await doc.leave("assign", "/away.html");
  const away = await run.doc("/away.html");
  await onAway(away);
  await away.leave("back");
  const show = await doc.returned();
  if (!show) {
    const fresh = [...run.docs.values()].filter(d => d.path === doc.path && d !== doc).at(-1);
    assert.fail(`BFCache 복귀 없음(이 실행은 표본이 아니다): ${JSON.stringify(fresh?.hello ?? null)}`);
  }
  return { from, show };
}

/** 생명주기 원자료 요약: 브라우저 이벤트(isTrusted·persisted)·제품 리스너 순서·쓰기 */
const lifecycle = events =>
  events
    .filter(e => (e.kind === "ev" && ["pagehide", "pageshow"].includes(e.detail.type)) || e.kind === "run")
    .filter(e => e.kind === "ev" || ["pagehide", "pageshow"].includes(e.detail.type))
    .map(e =>
      e.kind === "ev"
        ? `${e.detail.type}(trusted=${e.detail.trusted},persisted=${e.detail.persisted})`
        : `listener:${e.detail.type}:${e.detail.capture ? "capture" : "bubble"}#${e.detail.n}`
    );
const idbWrites = events => events.filter(e => e.kind === "idb:put" || e.kind === "idb:add");
const lsWrites = events => events.filter(e => /^ls:/.test(e.kind));
const index = (events, test) => events.findIndex(test);
const isEv = type => e => e.kind === "ev" && e.detail.type === type;

/** 브라우저가 낸 실제 pagehide·pageshow 한 쌍(trusted·persisted)과, capture(시작 entry)가 bubble(main.js 저장)보다 먼저 돌았는지 */
function assertNativeTrip(events) {
  const hide = events.find(isEv("pagehide"));
  const show = events.find(isEv("pageshow"));
  assert.deepEqual([hide?.detail.trusted, hide?.detail.persisted], [true, true], "네이티브 persisted pagehide");
  assert.deepEqual([show?.detail.trusted, show?.detail.persisted], [true, true], "네이티브 persisted pageshow");
  const runs = events.filter(e => e.kind === "run" && e.detail.type === "pagehide");
  const capture = runs.findIndex(e => e.detail.capture);
  const bubble = runs.findIndex(e => !e.detail.capture);
  assert.ok(
    capture >= 0 && bubble > capture,
    "시작 entry의 capture pagehide가 main.js의 bubble pagehide 저장보다 먼저"
  );
}

// ───────── CP-b: 옛 방식(legacy) ─────────

test("legacy 네이티브 BFCache: capture에서 lease 반납, 돌아와도 재획득·쓰기 0, 다시 열기만 안내, 다른 탭의 lease·자료 불침범, 새 문서에서만 권위", async t => {
  const run = await suite.start(t);
  const a = await openProduct(run, { "sudoku.current": JSON.stringify(game("native-legacy")) });
  await playAndSave(a);
  const afterA = await lsRaw(a);
  let peer;
  /** @type {any} */
  const away = {};
  const { from, show } = await roundTrip(run, a, async doc => {
    // a가 BFCache에 있는 동안: a의 lease는 이미 반납됐다
    away.leasesWhileAway = await heldLeases(doc);
    await doc.eval(() => void window.open("/peer.html", "_blank", "noopener"));
    peer = await run.doc("/peer.html");
    assert.equal(peer.hello.opener, false, "다른 탭은 opener가 없다");
    await playAndSave(peer, "7", 1);
    away.leasesWithPeer = await heldLeases(peer);
    away.peerRaw = await lsRaw(peer);
  });
  const events = await since(a, from);
  assertNativeTrip(events);
  assert.equal(away.leasesWhileAway, 0, "BFCache에 있는 a는 lease를 쥐지 않는다");
  assert.equal(away.leasesWithPeer, 1, "다른 탭(b)의 lease 하나뿐");
  assert.notDeepEqual(away.peerRaw, afterA, "다른 탭이 a 뒤에 저장했다");
  // pagehide 뒤 a의 localStorage 쓰기 0(main.js bubble 저장도 거절). 일반 저장 실패 알림 없이 다시 열기 안내
  const hide = index(events, isEv("pagehide"));
  assert.deepEqual(lsWrites(events.slice(hide)), [], "pagehide 뒤 a의 LS 쓰기 0");
  const announced = events.filter(e => e.kind === "announce").map(e => e.detail);
  assert.ok(!announced.some(text => /저장하지 못했어요/.test(text)), `일반 저장 실패를 알리지 않는다: ${announced}`);
  assert.ok(
    announced.some(text => /다시 열어야 저장할 수 있어요/.test(text)),
    "다시 열기 필요를 알린다"
  );

  // 돌아온 뒤: 상태 창은 다시 열기 안내(다시 저장·인수·백업 없음)
  await pause(a, 300);
  const shown = await status(a);
  assert.equal(shown.title, "다시 열어야 저장할 수 있어요");
  assert.equal(shown.alert, "다시 열기");
  for (const id of ["save-status-retry", "save-status-takeover", "save-status-backup"])
    assert.ok(!shown.actions.includes(id), `${id} 없음`);
  assert.ok(shown.actions.includes("save-status-recovery") && shown.actions.includes("save-status-reload"));

  // 사용자 입력·다른 탭의 저장(실제 storage 이벤트)·합성 focus/visibilitychange(보조): 재획득·쓰기 0, 원문은 다른 탭 것 그대로
  const before = await mark(a);
  const typed = await typeDigit(a, "3", 2);
  await playAndSave(peer, "8", 3);
  const peerRaw = await lsRaw(peer);
  await a.eval(() => {
    dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await pause(a, 500);
  const later = await since(a, before);
  assert.ok(
    later.some(e => e.kind === "ev" && e.detail.type === "storage" && e.detail.trusted),
    "다른 탭 저장의 실제 storage 이벤트"
  );
  assert.deepEqual(lsWrites(later), [], "돌아온 뒤 LS 쓰기 0");
  const reacquire = [...events, ...later].filter(e => e.kind === "lock:request" && e.detail.name === LEASE);
  assert.deepEqual(reacquire, [], "lease 재요청 0");
  assert.deepEqual(await lsRaw(a), peerRaw, "원문은 다른 탭의 마지막 저장 그대로");
  assert.equal(await heldLeases(peer), 1, "다른 탭의 lease 그대로");
  assert.equal(await cellText(a, typed), "3", "a의 메모리(화면) 보존");

  // 명시적 다시 열기: D3 확인 흐름(안내 → 두 번 눌러 확정) 뒤 새 문서의 시작 판정으로만 권위
  const guide = await a.eval(async () => {
    const until = window.__until;
    document.querySelector("#save-alert").click();
    await until(() => document.querySelector("#save-status[open] #save-status-reload"));
    document.querySelector("#save-status-reload").click();
    await until(() => document.querySelector("#save-status-reopen"));
    return window.__status().guide;
  });
  await a.eval(() => document.querySelector("#save-status-reopen").click());
  await pause(a, 200);
  await a.eval(() => document.querySelector("#save-status-reopen").click(), null, { timeout: 5000 }).catch(() => null);
  const fresh = await run.doc("/index.html");
  await fresh.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
  const freshEvents = await since(fresh, 0);
  assert.ok(
    freshEvents.some(e => e.kind === "lock:grant" && e.detail.name === LEASE && e.detail.granted),
    "새 문서가 시작 판정에서 lease를 얻는다"
  );
  assert.deepEqual(await lsRaw(fresh), peerRaw, "새 문서는 다른 탭의 저장을 읽는다");
  assert.equal(await heldLeases(fresh), 2, "새 문서 + 다른 탭");
  evidence(t, "legacy-bfcache", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    lifecycle: lifecycle(events),
    leasesWhileAway: away.leasesWhileAway,
    leasesWithPeer: away.leasesWithPeer,
    lsWritesAfterPagehide: lsWrites(events.slice(hide)).length,
    leaseRequestsAfterReturn: reacquire.length,
    announced,
    status: shown,
    guide,
    freshLease: true,
  });
});

// ───────── CP-c: 새 방식(IDB) — 재검증 전 쓰기 0, 오래된 guard 덮어쓰기 0 ─────────

/** 옛 방식 판을 실제 전환 UI로 IDB로 바꾼 새 문서. 판 화면에서 숫자 하나를 저장해 둔다 */
async function idbDocument(run, attemptId) {
  const legacy = await openProduct(run, { "sudoku.current": JSON.stringify(game(attemptId)) });
  const doc = await switchToIdb(run, legacy);
  await playAndSave(doc);
  return doc;
}

/** away 문서에서 opener 없는 다른 탭을 연다(같은 제품) */
async function openPeer(run, away) {
  await away.eval(() => void window.open("/peer.html", "_blank", "noopener"));
  const peer = await run.doc("/peer.html");
  assert.equal(peer.hello.opener, false, "다른 탭은 opener가 없다");
  await peer.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
  return peer;
}

/** 다른 탭이 설정(화면 색)을 바꿔 head·revision을 올린다(현재 판 guard와 무관한 키) */
const peerSettings = peer =>
  peer.eval(async () => {
    const until = window.__until;
    const before = window.__n.length;
    document.querySelector("#open-settings").click();
    await until(() => document.querySelector("#settings[open] #set-scheme"));
    const next = [...document.querySelectorAll("#set-scheme button")].find(
      b => b.getAttribute("aria-pressed") !== "true"
    );
    next.click();
    await until(() => window.__n.slice(before).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head"));
    document.querySelector("#settings").close();
  });

/**
 * 재검증 경계: pagehide 뒤 IDB 쓰기(prepare intent·head)는 돌아온 뒤 재검증 읽기가 완료(제품에 전달)되기 전에는 하나도 없다.
 * 돌아온 뒤 첫 재검증 완료의 위치와 그 앞뒤 쓰기를 돌려준다
 */
function revalidationBoundary(events) {
  const hide = index(events, isEv("pagehide"));
  const show = index(events, isEv("pageshow"));
  const after = events.slice(hide);
  const firstCheck = after.findIndex(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate");
  const delivered = after.findIndex(
    e =>
      (e.kind === "gate:release" && e.detail.kind === "revalidate") ||
      (e.kind === "idb:tx-complete" &&
        e.detail.kind === "revalidate" &&
        !after.some(h => h.kind === "gate:held" && h.detail.tx === e.detail.tx))
  );
  const writes = idbWrites(after);
  const early = delivered < 0 ? writes : writes.filter(w => after.indexOf(w) < delivered);
  return { hide, show, firstCheck, delivered, writesBeforeCheck: early, writesAfter: writes.length };
}

const headRev = head => head && `${head.rev.n}:${head.rev.tab}`;

test("IDB 네이티브 BFCache 1: 변경 없이 복귀 — capture가 bubble 저장보다 먼저 재검증을 요구, 재검증 전 쓰기 0, 그 뒤 쓰기 재개", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-clean");
  const before = await db(a);
  const { from, show } = await roundTrip(run, a);
  await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
  await pause(a, 300);
  const events = await since(a, from);
  assertNativeTrip(events);
  const boundary = revalidationBoundary(events);
  assert.ok(boundary.firstCheck >= 0, "돌아온 뒤 재검증 읽기(migration-source 포함)");
  assert.deepEqual(boundary.writesBeforeCheck, [], "재검증 전 IDB 쓰기 0(pagehide의 main.js 저장 포함)");
  // pageshow 전에 오는 visibilitychange(visible)의 일반 refresh가 있다 — 그것은 재검증을 대신하지 않는다
  const early = events
    .slice(boundary.hide, boundary.show)
    .filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readonly");
  const paused = await status(a);
  // pagehide에서 멈춘 저장은 메모리에 남아(대기) 다시 저장할 수 있다. 사용자의 다음 수는 재검증 뒤 저장된다
  const cell = await playAndSave(a, "6", 4);
  const after = await db(a);
  assert.equal(after.head.rev.n, before.head.rev.n + 1, "a의 다음 저장 하나");
  assert.match(JSON.parse(after.head.raw["sudoku.current"]).board, /6/);
  await pause(a, 200);
  const settled = await status(a);
  evidence(t, "idb-clean", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    lifecycle: lifecycle(events),
    readsBeforePageshow: early.length,
    writesBeforeRevalidation: boundary.writesBeforeCheck.length,
    statusAfterReturn: { alert: paused.alert, title: paused.title, actions: paused.actions },
    headBefore: headRev(before.head),
    headAfter: headRev(after.head),
    cell,
    statusAfterNextMove: settled.alert,
  });
});

test("IDB 네이티브 BFCache 2: 다른 탭(opener 없음)이 head·revision을 바꾼 뒤 복귀 — 재검증 뒤 그 위에 쓰고 다른 탭의 값을 덮지 않는다", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-peer-settings");
  let peerHead;
  const { from, show } = await roundTrip(run, a, async away => {
    const peer = await openPeer(run, away);
    await peerSettings(peer);
    await peer.leave("close");
    // 닫히는 다른 탭의 pagehide 저장까지 끝난 뒤의 head(그 탭이 마지막으로 쓴 것)
    await pause(away, 500);
    peerHead = (await db(away)).head;
  });
  await pause(a, 400);
  const events = await since(a, from);
  assertNativeTrip(events);
  const boundary = revalidationBoundary(events);
  assert.deepEqual(boundary.writesBeforeCheck, [], "재검증 전 IDB 쓰기 0");
  await playAndSave(a, "6", 4);
  const after = (await db(a)).head;
  assert.equal(after.rev.n, peerHead.rev.n + 1, "다른 탭의 revision 위에 하나");
  assert.equal(after.raw["sudoku.settings"], peerHead.raw["sudoku.settings"], "다른 탭의 설정 원문 그대로");
  evidence(t, "idb-peer-head", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    peerHead: headRev(peerHead),
    after: headRev(after),
    writesBeforeRevalidation: boundary.writesBeforeCheck.length,
    settingsKept: after.raw["sudoku.settings"] === peerHead.raw["sudoku.settings"],
  });
});

test("IDB 네이티브 BFCache 3: 다른 탭이 이 판(guard 원문)을 바꾼 뒤 복귀 — 재검증 성공만으로 새 guard를 얻지 않고 충돌로 멈춘다(덮어쓰기 0)", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-peer-current");
  let peerHead;
  const { from, show } = await roundTrip(run, a, async away => {
    const peer = await openPeer(run, away);
    await playAndSave(peer, "7", 1);
    await peer.leave("close");
    await pause(away, 500);
    peerHead = (await db(away)).head;
  });
  await pause(a, 400);
  const events = await since(a, from);
  assertNativeTrip(events);
  assert.deepEqual(revalidationBoundary(events).writesBeforeCheck, [], "재검증 전 IDB 쓰기 0");
  const typed = await typeDigit(a, "6", 4);
  await pause(a, 600);
  const later = await since(a, from);
  const headPuts = idbWrites(later).filter(w => w.detail.key === "head");
  const now = (await db(a)).head;
  assert.deepEqual(headPuts, [], "a의 head put 0");
  assert.equal(headRev(now), headRev(peerHead));
  assert.equal(now.raw["sudoku.current"], peerHead.raw["sudoku.current"], "다른 탭의 판 원문 그대로");
  const shown = await status(a);
  assert.equal(shown.alert, "저장 충돌");
  assert.ok(!shown.actions.includes("save-status-retry"), "충돌에서 다시 저장 없음");
  assert.equal(await cellText(a, typed), "6", "a의 메모리 보존");
  evidence(t, "idb-peer-current", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    peerHead: headRev(peerHead),
    after: headRev(now),
    headPutsByA: headPuts.length,
    prepares: idbWrites(later).filter(w => w.detail.state === "pending").length,
    status: { alert: shown.alert, title: shown.title, actions: shown.actions },
  });
});

for (const [name, change, expect] of [
  [
    "marker",
    () => localStorage.setItem("sudoku.saveAuthority", JSON.stringify({ format: 1, epoch: crypto.randomUUID() })),
    "mismatch",
  ],
  // 전환 원본(migration-source)과 옛 원문이 어긋나게 된다(late-legacy): 옛 저장 키를 바꾼다
  ["migration-source", () => localStorage.setItem("sudoku.current", "late legacy write"), "mismatch"],
])
  test(`IDB 네이티브 BFCache 4: ${name}가 어긋난 뒤 복귀 — 재검증 실패, 모든 새 쓰기 차단, 메모리 보존`, async t => {
    const run = await suite.start(t);
    const a = await idbDocument(run, `native-idb-${name}`);
    const before = await db(a);
    let raw;
    const { from, show } = await roundTrip(run, a, async away => {
      await away.eval(change);
      raw = await lsRaw(away);
    });
    await pause(a, 400);
    const typed = await typeDigit(a, "6", 4);
    await pause(a, 600);
    const events = await since(a, from);
    assertNativeTrip(events);
    const after = await db(a);
    assert.deepEqual(idbWrites(events.slice(index(events, isEv("pagehide")))), [], "pagehide 뒤 IDB 쓰기 0");
    assert.deepEqual(after.head, before.head, "head 그대로");
    assert.deepEqual(await lsRaw(a), raw, "localStorage 원문 그대로(되돌리거나 고치지 않는다)");
    const shown = await status(a);
    assert.equal(shown.alert, "저장 멈춤");
    assert.ok(!shown.actions.includes("save-status-retry"));
    assert.equal(await cellText(a, typed), "6", "메모리 보존");
    evidence(t, `idb-${name}-mismatch`, {
      trip: { trusted: show.trusted, persisted: show.persisted },
      writesAfterPagehide: 0,
      expect,
      status: { alert: shown.alert, title: shown.title, actions: shown.actions },
    });
  });

test("IDB 네이티브 BFCache 5a: 재검증 읽기 접근 실패(장애 주입) — 다시 열기 필요, 모든 새 쓰기 차단, 메모리 보존", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-revalidate-abort");
  const before = await db(a);
  await a.eval(() => window.__gate("revalidate", "abort"));
  const { from, show } = await roundTrip(run, a);
  await pause(a, 400);
  const shown = await status(a);
  const typed = await typeDigit(a, "6", 4);
  await pause(a, 600);
  const events = await since(a, from);
  assertNativeTrip(events);
  assert.ok(
    events.some(e => e.kind === "gate:abort"),
    "재검증 읽기를 중단시켰다"
  );
  assert.deepEqual(idbWrites(events), [], "IDB 쓰기 0");
  assert.deepEqual((await db(a)).head, before.head);
  assert.equal(shown.title, "저장을 계속하려면 다시 열어야 해요");
  assert.ok(!shown.actions.includes("save-status-retry"));
  assert.equal(await cellText(a, typed), "6");
  evidence(t, "idb-revalidate-abort", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    writes: 0,
    status: { alert: shown.alert, title: shown.title, actions: shown.actions },
  });
});

test("IDB 네이티브 BFCache 5b: 재검증 결과 전달 지연 — 그동안 입력·focus·visibilitychange·storage refresh로 쓰기가 풀리지 않고, 전달 뒤에만 재개", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-revalidate-hold");
  await a.eval(() => window.__gate("revalidate", "hold"));
  const { from, show } = await roundTrip(run, a);
  await a.eval(() => window.__until(() => window.__held.some(h => h.kind === "revalidate")));
  // 재검증이 붙잡혀 있는 동안: 사용자 입력 · 실제 storage 이벤트(같은 origin의 다른 문서가 쓴다) · 합성 focus/visibilitychange(보조)
  const typed = await typeDigit(a, "6", 4);
  await a.eval(async () => {
    const popup = window.open("/away.html", "_blank");
    await window.__until(() => popup?.document?.readyState === "complete");
    popup.localStorage.setItem("lab.ping", String(Date.now()));
    popup.close();
    await new Promise(resolve => setTimeout(resolve, 200));
    dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise(resolve => setTimeout(resolve, 400));
  });
  const held = await since(a, from);
  assertNativeTrip(held);
  assert.ok(
    held.some(e => e.kind === "ev" && e.detail.type === "storage" && e.detail.trusted),
    "재검증 중 실제 storage 이벤트"
  );
  const refreshes = held.filter(
    e => e.kind === "idb:tx-complete" && e.detail.kind === "read" && index(held, isEv("pageshow")) < held.indexOf(e)
  );
  assert.ok(refreshes.length > 0, "재검증 중 일반 refresh 읽기가 실제로 돌았다");
  assert.deepEqual(idbWrites(held), [], "전달 전 IDB 쓰기 0(일반 refresh가 재검증을 대신하지 않는다)");
  assert.equal(await cellText(a, typed), "6", "입력은 메모리에 있다");
  const releaseAt = await mark(a);
  await a.eval(() => window.__release("revalidate"));
  await playAndSave(a, "4", 5);
  const after = await since(a, releaseAt);
  assert.ok(
    idbWrites(after).some(w => w.detail.key === "head"),
    "전달 뒤에만 head 쓰기"
  );
  evidence(t, "idb-revalidate-hold", {
    trip: { trusted: show.trusted, persisted: show.persisted },
    refreshReadsWhileHeld: refreshes.length,
    storageEventsWhileHeld: held.filter(e => e.kind === "ev" && e.detail.type === "storage").length,
    writesWhileHeld: 0,
    headWritesAfterRelease: idbWrites(after).filter(w => w.detail.key === "head").length,
  });
});

// ───────── CP-d: 반복 왕복과 오래된 재검증 세대 ─────────

test("IDB 네이티브 반복 왕복(3회): 왕복마다 재검증 전 쓰기 0, 재검증 뒤 저장 재개", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-repeat");
  const trips = [];
  for (let n = 0; n < 3; n++) {
    const { from, show } = await roundTrip(run, a);
    await a.eval(() => window.__until(() => window.__n.some(e => e.kind === "ev" && e.detail.type === "pageshow")));
    await pause(a, 300);
    const typed = await typeDigit(a, String(n + 2), 6 + n);
    await a.eval(
      from => window.__until(() => window.__n.slice(from).some(e => e.kind === "idb:put" && e.detail.key === "head")),
      from
    );
    const events = await since(a, from);
    assertNativeTrip(events);
    const boundary = revalidationBoundary(events);
    assert.deepEqual(boundary.writesBeforeCheck, [], `왕복 ${n + 1}: 재검증 전 쓰기 0`);
    assert.equal(await cellText(a, typed), String(n + 2));
    trips.push({
      trusted: show.trusted,
      persisted: show.persisted,
      revalidations: events.filter(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate").length,
      writesBeforeRevalidation: boundary.writesBeforeCheck.length,
      headWrites: idbWrites(events).filter(w => w.detail.key === "head").length,
    });
  }
  const head = (await db(a)).head;
  evidence(t, "idb-repeat", { trips, head: headRev(head) });
});

/** 재검증 완료 알림이 붙잡힌 채로 한 번 더 왕복한다: 붙잡힌 앞 재검증(R1)과 새 재검증(R2)의 순서를 본다 */
async function twoGenerations(run, a, gates, between = []) {
  const arm = list =>
    a.eval(list => {
      for (const [action, n] of list) window.__gate("revalidate", action, n);
    }, list);
  await arm(gates);
  const first = await roundTrip(run, a);
  await a.eval(() => window.__until(() => window.__held.some(h => h.kind === "revalidate")));
  // R1이 붙잡힌 뒤에 거는 장애(R2에만 걸린다)
  await arm(between);
  const second = await roundTrip(run, a);
  await pause(a, 400);
  const events = await since(a, first.from);
  const shows = events.filter(isEv("pageshow"));
  assert.equal(shows.length, 2, "실제 왕복 두 번");
  for (const e of [...shows, ...events.filter(isEv("pagehide"))])
    assert.deepEqual([e.detail.trusted, e.detail.persisted], [true, true]);
  // 큐가 재검증을 한 줄로 세운다: R1의 결과가 전달되기 전에는 R2의 읽기 트랜잭션이 시작되지 않는다
  const secondShow = events.indexOf(shows[1]);
  const startedWhileHeld = events
    .slice(secondShow)
    .filter(e => e.kind === "idb:tx-start" && e.detail.mode === "readonly")
    .map(e => e.detail.tx);
  const revalidateTx = events
    .filter(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate")
    .map(e => e.detail.tx);
  return { first, second, events, startedWhileHeld, revalidateTx };
}

test("IDB 오래된 재검증 세대(네이티브 2회 왕복 + 완료 알림 지연): 앞 세대의 성공은 쓰기 보류를 풀지 못하고, 최신 세대만 푼다", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-stale-ok");
  const { first, events, startedWhileHeld, revalidateTx } = await twoGenerations(run, a, [["hold", 2]]);
  assert.equal(revalidateTx.length, 1, "R1만 읽었다(R2는 R1 전달을 기다린다)");
  assert.ok(
    !startedWhileHeld.some(
      tx =>
        tx > revalidateTx[0] &&
        events.some(e => e.kind === "idb:tx-complete" && e.detail.tx === tx && e.detail.kind === "revalidate")
    )
  );
  // R1(앞 세대)을 전달: 성공했지만 오래된 세대 → 보류 유지
  const r1 = await mark(a);
  await a.eval(() => window.__release("revalidate"));
  await a.eval(() => window.__until(() => window.__held.some(h => h.kind === "revalidate")));
  const typed = await typeDigit(a, "6", 4);
  await pause(a, 500);
  const afterR1 = await since(a, r1);
  assert.deepEqual(idbWrites(afterR1), [], "앞 세대 성공 뒤에도 쓰기 0");
  assert.equal(await cellText(a, typed), "6");
  // R2(최신 세대)를 전달: 보류가 풀린다
  const r2 = await mark(a);
  await a.eval(() => window.__release("revalidate"));
  await playAndSave(a, "4", 5);
  const afterR2 = await since(a, r2);
  assert.ok(
    idbWrites(afterR2).some(w => w.detail.key === "head"),
    "최신 세대 뒤에만 head 쓰기"
  );
  const order = (await since(a, first.from))
    .filter(
      e =>
        e.kind === "gate:release" ||
        (e.kind === "idb:tx-start" && e.detail.mode === "readonly") ||
        e.kind === "gate:held"
    )
    .map(e => `${e.kind}:${e.detail.tx}`);
  evidence(t, "idb-stale-generation-ok", {
    injected: "revalidate completion held x2",
    nativeTrips: 2,
    writesAfterStaleSuccess: idbWrites(afterR1).length,
    headWritesAfterLatest: idbWrites(afterR2).filter(w => w.detail.key === "head").length,
    order,
  });
});

test("IDB 오래된 재검증 세대: 최신 세대가 실패하고 앞 세대가 성공하면 다시 열기 필요 — 모든 새 쓰기 차단", async t => {
  const run = await suite.start(t);
  const a = await idbDocument(run, "native-idb-stale-fail");
  const before = await db(a);
  const { first } = await twoGenerations(run, a, [["hold", 1]], [["abort", 1]]);
  await a.eval(() => window.__release("revalidate"));
  await pause(a, 500);
  const shown = await status(a);
  const typed = await typeDigit(a, "6", 4);
  await pause(a, 500);
  const events = await since(a, first.from);
  assert.ok(
    events.some(e => e.kind === "gate:abort"),
    "최신 세대(R2)의 읽기를 중단시켰다"
  );
  assert.deepEqual(idbWrites(events), [], "쓰기 0");
  assert.deepEqual((await db(a)).head, before.head);
  assert.equal(shown.title, "저장을 계속하려면 다시 열어야 해요");
  assert.equal(await cellText(a, typed), "6");
  evidence(t, "idb-stale-generation-fail", {
    injected: "R1 completion held, R2 read aborted",
    nativeTrips: 2,
    writes: 0,
    status: { alert: shown.alert, title: shown.title, actions: shown.actions },
  });
});
