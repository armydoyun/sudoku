// SAVE-01D4 D4-4B P1: 엔진별 핵심 저장 안전성. 실제 비공개 D4 산출물(deploy-d4)을 DevTools 연결 없이 직접 띄운 브라우저에서 연다
// (tests/browser/helpers/native-d4.mjs의 에이전트 — Chromium 시험과 같은 도구). 엔진은 ENGINE 환경 변수로 고른다:
//   chromium(기본, CHROMIUM_PATH 또는 Playwright 경로) · firefox(SUDOKU_FIREFOX) · webkitgtk(SUDOKU_WEBKITGTK, MiniBrowser — X 화면 필요)
// 실행 파일이 없으면 시험은 건너뛴다(그 엔진은 NOT TESTED이지 PASS가 아니다). 필수 CI(npm run test:browser)에 들어가지 않는다.
// 판정 원자료: 각 시험의 D4-COMPAT 진단 줄(엔진·UA·관측). docs/SAVE_01D4_DESIGN.md §15 · docs/evidence/save-01d4/d4-4b-engines-*.txt
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, serializeGame } from "../../js/core/game.js";
import { SAVE_DB } from "../../js/app/save-authority.js";
import { enginePath, nativeD4Suite } from "../browser/helpers/native-d4.mjs";
import {
  assertNativeTrip,
  db,
  game,
  heldLeases,
  idbWrites,
  lifecycle,
  lsRaw,
  lsWrites,
  mark,
  openProduct,
  pause,
  playAndSave,
  since,
  status,
  switchToIdb,
} from "../browser/helpers/native-d4-flow.mjs";

const ENGINE = /** @type {"chromium" | "firefox" | "webkitgtk"} */ (process.env.ENGINE ?? "chromium");
const MARKER = "sudoku.saveAuthority";
const skip = enginePath(ENGINE) ? false : `${ENGINE} 실행 파일 없음(NOT TESTED)`;
const suite = nativeD4Suite(`d4-compat-${ENGINE}`, { engine: ENGINE });
/** 다른 엔진은 처음 띄우는 데 오래 걸린다(프로필 생성) */
const WAIT = 60_000;

const evidence = (t, name, data) => t.diagnostic(`D4-COMPAT ${JSON.stringify({ engine: ENGINE, name, ...data })}`);
const WRITE = e => /^ls:/.test(e.kind) || e.kind === "idb:put" || e.kind === "idb:add" || e.kind === "idb:delete";

/** 시작 판정이 끝날 때까지(첫 화면·보류) 기다리고 판정과 그때까지의 쓰기를 돌려준다 */
const settle = doc =>
  doc.eval(async () => {
    await window.__until(() => !["starting", undefined, ""].includes(document.body.dataset.screen), 20_000);
    const screen = document.body.dataset.screen;
    return {
      screen,
      reason: screen === "hold" ? document.querySelector("#start-panel")?.getAttribute("data-hold-reason") : null,
      events: window.__n.slice(),
    };
  });

/** 같은 탭에서 다시 연다(새로고침 — BFCache를 쓰지 않는 새 문서) */
async function restart(run, doc) {
  await doc.leave("reload");
  const next = await run.doc("/index.html", WAIT);
  const s = await settle(next);
  return { doc: next, ...s, writes: s.events.filter(WRITE) };
}

/** 제품 없는 문서에서 저장소 상태(생성 없이): DB 이름 목록, marker 원문, sudoku.* 원문 전체 */
const storageState = doc =>
  doc.eval(async marker => {
    // WebKitGTK는 중단한 첫 upgrade(생성 없는 탐색)의 이름을 version 0으로 목록에 남긴다 — 제품은 databases()를 쓰지 않고, 다음 탐색도
    // 다시 upgrade·중단(부재)이다. 그래서 "DB 생성"은 version ≥ 1인 항목으로 세고, 목록 원문은 따로 남긴다
    const list = indexedDB.databases ? await indexedDB.databases() : null;
    const names = list ? list.filter(d => d.version > 0).map(d => d.name) : null;
    const listed = list ? list.map(d => `${d.name}@${d.version}`) : null;
    const raw = Object.fromEntries(
      Object.keys(localStorage)
        .sort()
        .map(k => [k, localStorage.getItem(k)])
    );
    return { names, listed, marker: localStorage.getItem(marker), raw };
  }, MARKER);

/** 이 엔진·문서의 지원 API(관측) */
const apis = doc =>
  doc.eval(async () => ({
    ua: navigator.userAgent,
    secure: isSecureContext,
    locks: typeof navigator.locks?.request === "function",
    locksQuery: typeof navigator.locks?.query === "function",
    idb: typeof indexedDB?.open === "function",
    databases: typeof indexedDB?.databases === "function",
    storageManager: typeof navigator.storage?.estimate === "function",
    persist: typeof navigator.storage?.persist === "function",
    broadcast: typeof BroadcastChannel === "function",
    abortAny: typeof AbortSignal.any === "function",
    notRestoredReasons:
      "notRestoredReasons" in /** @type {any} */ (performance.getEntriesByType("navigation")[0] ?? {}),
  }));

/** 옛 방식 판 하나를 가진 프로필을 열고 실제 전환 UI로 IDB로 바꾼다 */
async function idbProfile(t, raw, options = {}) {
  const run = await suite.start(t, options);
  const legacy = await openProduct(run, raw);
  await settle(legacy);
  const doc = await switchToIdb(run, legacy);
  await settle(doc);
  return { run, doc };
}

test(`[${ENGINE}] E0 환경: 실행 파일·UA·지원 API`, { skip }, async t => {
  const run = await suite.start(t);
  const seed = await run.doc("/seed.html", WAIT);
  const info = await apis(seed);
  evidence(t, "env", { executable: enginePath(ENGINE), ...info });
  assert.equal(info.secure, true, "127.0.0.1은 보안 컨텍스트");
  assert.equal(info.idb, true);
});

test(`[${ENGINE}] E1 legacy 시작과 저장: 공유 lease 하나, localStorage에 저장, DB 생성 0`, { skip }, async t => {
  const run = await suite.start(t);
  const doc = await openProduct(run, { "sudoku.current": JSON.stringify(game("e1")) });
  const s = await settle(doc);
  assert.equal(s.screen, "menu");
  assert.deepEqual(s.events.filter(WRITE), [], "판정 전 쓰기 0");
  const leases = await heldLeases(doc);
  const cell = await playAndSave(doc, "5", 0);
  const after = await lsRaw(doc);
  const board = JSON.parse(after["sudoku.current"]).board;
  const state = await storageState(doc);
  const names = state.names;
  const opens = s.events.filter(e => e.kind === "idb:open").length;
  evidence(t, "legacy", {
    leases,
    cell,
    value: board[cell],
    dbs: names,
    listed: state.listed,
    idbOpensBeforeMenu: opens,
  });
  assert.equal(leases, 1, "legacy 공유 lease 하나");
  assert.equal(Number(board[cell]), 5, "localStorage에 입력이 저장됐다");
  if (names) assert.equal(names.includes(SAVE_DB), false, "legacy 시작은 DB를 만들지 않는다");
});

test(`[${ENGINE}] E2 실제 전환 UI → IDB, 저장, 두 번 다시 열어도 idb(LS 원문 불변)`, { skip }, async t => {
  const raw = { "sudoku.current": JSON.stringify(game("e2")), "other-app.data": "keep" };
  const { run, doc } = await idbProfile(t, raw);
  const disk0 = await db(doc);
  const ls0 = await storageState(doc);
  assert.ok(ls0.marker, "marker 있음");
  assert.equal(disk0.source?.raw?.["sudoku.current"] ?? null, raw["sudoku.current"], "migration-source = 전환 전 원문");
  const from = await mark(doc);
  await playAndSave(doc, "5", 0);
  const disk1 = await db(doc);
  const writes1 = await since(doc, from);
  assert.equal(disk1.head.rev.n, disk0.head.rev.n + 1, "head rev +1");
  assert.deepEqual(lsWrites(writes1), [], "IDB 저장 중 localStorage 쓰기 0");
  const r1 = await restart(run, doc);
  const r2 = await restart(run, r1.doc);
  const disk2 = await db(r2.doc);
  const ls2 = await storageState(r2.doc);
  evidence(t, "switch", {
    screens: [r1.screen, r2.screen],
    rev: [disk0.head.rev.n, disk1.head.rev.n, disk2.head.rev.n],
    restartWrites: [r1.writes.map(e => e.kind), r2.writes.map(e => e.kind)],
    intents: disk2.intents,
  });
  assert.deepEqual([r1.screen, r2.screen], ["menu", "menu"]);
  assert.equal(disk2.head.rev.n, disk1.head.rev.n, "다시 열기는 head를 바꾸지 않는다");
  assert.deepEqual(ls2.raw, ls0.raw, "localStorage 전체 원문 그대로(marker 포함)");
  for (const r of [r1, r2]) assert.deepEqual(lsWrites(r.writes), [], "다시 열기의 localStorage 쓰기 0");
});

for (const [name, prelude, expected] of [
  [
    "Web Locks 없음",
    `Object.defineProperty(Navigator.prototype, "locks", { configurable: true, get() { return undefined; } });`,
    "lock-unavailable",
  ],
  [
    "Web Locks request 거부",
    `LockManager.prototype.request = function () { return Promise.reject(new DOMException("denied", "SecurityError")); };`,
    "lock-error",
  ],
])
  test(`[${ENGINE}] E3 ${name}: legacy 후보는 hold, 쓰기·DB 생성 0`, { skip }, async t => {
    const run = await suite.start(t, { prelude });
    const raw = { "sudoku.current": JSON.stringify(game("e3")) };
    const doc = await openProduct(run, raw);
    const s = await settle(doc);
    const state = await storageState(doc);
    evidence(t, "locks", { case: name, screen: s.screen, reason: s.reason, writes: s.events.filter(WRITE).length });
    assert.equal(s.screen, "hold");
    assert.equal(s.reason, expected);
    assert.deepEqual(s.events.filter(WRITE), []);
    assert.equal(state.raw["sudoku.current"], raw["sudoku.current"]);
    if (state.names) assert.equal(state.names.includes(SAVE_DB), false, "DB 생성 0");
  });

for (const side of ["DB 외부 삭제(marker만)", "marker 외부 삭제(DB만)"])
  test(`[${ENGINE}] E4 ${side}: 다음 시작 hold, 쓰기·삭제·재생성 0`, { skip }, async t => {
    const { run, doc } = await idbProfile(t, { "sudoku.current": JSON.stringify(game("e4")) });
    await doc.leave("assign", "/seed.html");
    const seed = await run.doc("/seed.html", WAIT);
    const done = await seed.eval(
      async ({ side, name, marker }) => {
        if (side.startsWith("DB")) {
          const r = indexedDB.deleteDatabase(name);
          return new Promise(resolve => {
            r.onsuccess = () => resolve("deleted");
            r.onerror = () => resolve("error");
            r.onblocked = () => resolve("blocked");
          });
        }
        localStorage.removeItem(marker);
        return "marker-removed";
      },
      { side, name: SAVE_DB, marker: MARKER }
    );
    const before = await storageState(seed);
    await seed.leave("assign", "/index.html");
    const next = await run.doc("/index.html", WAIT);
    const s = await settle(next);
    await pause(next, 500);
    const all = await since(next, 0);
    const after = await storageState(next);
    evidence(t, "mismatch", {
      side,
      done,
      screen: s.screen,
      reason: s.reason,
      writes: all.filter(WRITE).length,
      listed: [before.listed, after.listed],
    });
    assert.equal(s.screen, "hold");
    assert.deepEqual(all.filter(WRITE), [], "보류 문서의 쓰기 0");
    assert.equal(await heldLeases(next), 0, "legacy lease 0");
    const { listed: _b, ...keep } = before;
    const { listed: _a, ...now } = after;
    assert.deepEqual(now, keep, "DB(version ≥ 1) 목록·marker·localStorage 그대로");
  });

/**
 * 사용자 입력: 열린 저장 상태 창을 닫고, 숨어서 일시정지된 판이면 실제 "계속" 버튼을 누른 뒤 숫자를 넣는다(칸 번호).
 * 직접 띄운 headless 창은 새 창을 열면 opener 쪽이 숨겨진다(visibilitychange) — 제품은 숨을 때 판을 일시정지·저장한다
 */
const typeIn = (doc, digit, nth) =>
  doc.eval(
    ({ digit, nth }) => {
      const dialog = document.querySelector("#save-status");
      if (dialog.open) dialog.close();
      if (!document.querySelector("#pause-card").hidden) document.querySelector("#resume").click();
      return window.__enter(digit, nth);
    },
    { digit, nth }
  );

/** 두 탭(같은 프로필, opener 없음)이 같은 IDB 판을 판 화면에 연다 */
async function twoTabs(t, raw) {
  const { run, doc: a } = await idbProfile(t, raw);
  await a.eval(() => window.__play());
  await a.eval(() => void window.open("/peer.html", "_blank", "noopener"));
  const b = await run.doc("/peer.html", WAIT);
  await settle(b);
  await b.eval(() => window.__play());
  // 숨김·일시정지 저장이 끝나기를 기다린다(그 뒤를 경쟁 기준으로 삼는다)
  await pause(a, 800);
  return { run, a, b };
}

const opsOf = list => {
  const ops = {};
  for (const e of list) if (e.kind === "idb:put" && e.detail.key === "intent") ops[e.detail.id] = e.detail.state;
  return ops;
};

/**
 * 결정적 경쟁: first의 head 트랜잭션을 커밋 전으로 붙잡고(spin) second가 저장을 요청한 뒤 놓는다.
 * second의 저장 요청은 같은 저장소의 트랜잭션이라 붙잡힌 트랜잭션 뒤에서 기다린다. second의 저장 큐가 앞선 읽기(창 전환이 부른 refresh)를
 * 먼저 기다리면 readwrite 요청이 아직 없을 수 있다 — 어느 쪽이었는지 돌려준다(판단 근거는 입력 시점의 메모리 판이다)
 */
async function interleave(first, second, actFirst, actSecond) {
  // first를 깨우는(숨은 판의 "계속") 동안 second가 숨으며 일시정지 저장을 요청할 수 있다 — 그것도 second의 요청으로 센다
  const from = await mark(second);
  await first.eval(() => window.__gate("head", "spin"));
  await actFirst();
  await first.eval(() => window.__until(() => window.__n.some(e => e.kind === "gate:spin")));
  await actSecond();
  await second.eval(from => window.__until(() => window.__n.slice(from).some(e => e.kind === "idb:tx-start")), from);
  await pause(second, 500);
  const waiting = (await since(second, from)).filter(e => e.kind === "idb:tx-start").map(e => e.detail.mode);
  await first.eval(() => window.__unspin());
  return waiting;
}

/**
 * 그 문서가 표시한 자리 뒤에 head 단계 트랜잭션이 끝날 때까지(완료 또는 중단). guard 충돌은 head 트랜잭션 안에서 쓰기 없이 중단되므로
 * 에이전트 분류로는 "other"다 — prepare·읽기가 아닌 readwrite의 끝을 센다
 */
const headDone = (doc, from) =>
  doc.eval(
    from =>
      window.__until(() =>
        window.__n
          .slice(from)
          .some(
            e =>
              (e.kind === "idb:tx-complete" || e.kind === "idb:tx-abort") &&
              e.detail.mode === "readwrite" &&
              ["head", "other"].includes(e.detail.kind)
          )
      ),
    from
  );

test(
  `[${ENGINE}] E5 두 탭 stale guard: commit 1, 진 쪽은 저장 충돌·pending 보존, 새 ID 재실행 0`,
  { skip },
  async t => {
    const { a, b } = await twoTabs(t, { "sudoku.current": JSON.stringify(game("e5")) });
    const base = await db(a);
    const ma = await mark(a);
    const mb = await mark(b);
    const waiting = await interleave(
      a,
      b,
      () => typeIn(a, "5", 0),
      () => typeIn(b, "6", 0)
    );
    await headDone(a, ma);
    await headDone(b, mb);
    await pause(b, 500);
    const disk = await db(a);
    const opsA = opsOf(await since(a, ma));
    const opsB = opsOf(await since(b, mb));
    const st = await status(b);
    evidence(t, "stale-guard", {
      waiting,
      rev: [base.head.rev.n, disk.head.rev.n],
      a: opsA,
      b: opsB,
      bAlert: st.alert,
      intents: disk.intents,
    });
    assert.equal(disk.head.rev.n, base.head.rev.n + 1, "commit 하나");
    assert.deepEqual(Object.values(opsA), ["committed"], "A가 commit(같은 ID의 pending → committed)");
    assert.equal(
      disk.head.receipt.id,
      Object.keys(opsA).find(id => opsA[id] === "committed")
    );
    assert.ok(Object.keys(opsB).length >= 1, "B도 저장을 요청했다");
    assert.deepEqual(
      Object.values(opsB).filter(s => s !== "pending"),
      [],
      "B의 작업은 commit하지 않았다(pending만, 새 ID 재실행 0)"
    );
    assert.deepEqual(
      disk.intents.map(i => [i.id, i.state]).sort(),
      Object.keys(opsB)
        .map(id => [id, "pending"])
        .sort(),
      "B의 pending 보존(남은 기록은 B의 것뿐)"
    );
    assert.equal(st.alert, "저장 충돌");
  }
);

test(`[${ENGINE}] E6 같은 시도 동시 완료: committed 1 + noop 1, 이력·승수 1`, { skip }, async t => {
  const g = createGame(4243, "easy");
  const empties = g.puzzle.flatMap((v, i) => (v ? [] : [i]));
  const last = /** @type {number} */ (empties.at(-1));
  g.board = g.solution.slice();
  g.board[last] = 0;
  g.elapsed = 90_000;
  const raw = JSON.stringify({ ...serializeGame(g), attemptId: "e6" });
  const digit = String(g.solution[last]);
  const { a, b } = await twoTabs(t, { "sudoku.current": raw });
  const base = await db(a);
  const ma = await mark(a);
  const mb = await mark(b);
  const waiting = await interleave(
    a,
    b,
    () => typeIn(a, digit, 0),
    () => typeIn(b, digit, 0)
  );
  await headDone(a, ma);
  await headDone(b, mb);
  await pause(b, 500);
  const disk = await db(a);
  const opsA = opsOf(await since(a, ma));
  const opsB = opsOf(await since(b, mb));
  const parse = k => (disk.head.raw[k] ? JSON.parse(disk.head.raw[k]) : null);
  const done = parse("sudoku.attempts").done.filter(id => id === "e6");
  const history = parse("sudoku.history").items.length;
  const wins = parse("sudoku.records").levels.easy.wins;
  evidence(t, "same-attempt", {
    waiting,
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsA,
    b: opsB,
    done,
    history,
    wins,
    intents: disk.intents,
  });
  assert.deepEqual([...Object.values(opsA), ...Object.values(opsB)].sort(), ["committed", "noop"]);
  assert.equal(disk.head.rev.n, base.head.rev.n + 1);
  assert.deepEqual(done, ["e6"]);
  assert.equal(history, 1);
  assert.equal(wins, 1);
  assert.equal(disk.head.raw["sudoku.current"], undefined, "끝낸 판은 지워졌다");
});

test(
  `[${ENGINE}] E7 IDB versionchange(다른 연결이 v2로 연다): 실행 중 문서 새 head 쓰기·LS 쓰기·삭제 0, 다음 시작 hold`,
  { skip },
  async t => {
    const { run, doc } = await idbProfile(t, { "sudoku.current": JSON.stringify(game("e7")) });
    await playAndSave(doc, "5", 0);
    await doc.eval(() => void window.open("/away.html", "_blank", "noopener"));
    const other = await run.doc("/away.html", WAIT);
    await pause(doc, 800);
    const disk = await db(doc);
    const upgraded = await other.eval(
      name =>
        new Promise(resolve => {
          const r = indexedDB.open(name, 2);
          r.onupgradeneeded = () => {};
          r.onsuccess = () => {
            r.result.close();
            resolve("ok");
          };
          r.onerror = () => resolve(`error:${r.error?.name}`);
          r.onblocked = () => resolve("blocked");
        }),
      SAVE_DB
    );
    const from = await mark(doc);
    await typeIn(doc, "6", 1);
    await pause(doc, 1500);
    const after = await since(doc, from);
    const st = await status(doc);
    const now = await db(other);
    evidence(t, "versionchange", {
      upgraded,
      events: after
        .filter(e => /^idb:|^ls:|^ev$/.test(e.kind))
        .map(e => e.kind + (e.detail?.kind ? `:${e.detail.kind}` : "")),
      alert: st.alert,
    });
    assert.equal(upgraded, "ok", "다른 연결의 upgrade가 막히지 않았다(실행 중 문서가 연결을 놓았다)");
    assert.equal(after.filter(e => e.kind === "idb:put" && e.detail.key === "head").length, 0, "새 head 쓰기 0");
    assert.deepEqual(lsWrites(after), [], "localStorage fallback 0");
    assert.deepEqual(now.head, disk.head, "head 그대로");
    assert.equal(st.alert, "저장 안 됨");
    const next = await restart(run, doc);
    evidence(t, "versionchange-next", { screen: next.screen, reason: next.reason, writes: next.writes.length });
    assert.equal(next.screen, "hold");
    assert.deepEqual(next.writes, []);
  }
);

for (const [name, prelude] of [
  [
    "createObjectStore 예외(M2)",
    `{ const o = IDBDatabase.prototype.createObjectStore; IDBDatabase.prototype.createObjectStore = function (...a) { if (a[0] === "save") throw new DOMException("injected", "UnknownError"); return o.apply(this, a); }; }`,
  ],
  [
    "migration-source add quota(M4)",
    `{ const o = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function (...a) { if (a[1] === "migration-source" && this.transaction.mode === "versionchange") throw new DOMException("injected", "QuotaExceededError"); return o.apply(this, a); }; }`,
  ],
])
  test(
    `[${ENGINE}] E8 초기화 abort: ${name} → DB·marker 0, localStorage 전체 원문 그대로, 다음 시작 legacy`,
    { skip },
    async t => {
      const run = await suite.start(t, { prelude });
      const raw = {
        "sudoku.current": JSON.stringify(game("e8")),
        "sudoku.records": "",
        "sudoku.unknownFuture": "null",
        "sudoku.space": "  공백 ✓ ",
        "other-app.data": "keep",
      };
      const legacy = await openProduct(run, raw);
      await settle(legacy);
      const before = await storageState(legacy);
      const result = await legacy.eval(async () => {
        const until = window.__until;
        const click = sel => document.querySelector(sel).click();
        click("#open-records");
        await until(() => document.querySelector("#backup-switch"));
        click("#backup-switch");
        await until(() => document.querySelector("#save-switch[open]"));
        await until(() => !document.querySelector("#save-switch-export").disabled);
        click("#save-switch-export");
        await until(() => !document.querySelector("#save-switch-kept").disabled);
        click("#save-switch-kept");
        await until(() => !document.querySelector("#save-switch-confirm").disabled);
        click("#save-switch-confirm");
        click("#save-switch-confirm");
        await until(() => document.querySelector("#save-switch-result"), 30_000);
        return {
          text: document.querySelector("#save-switch-result").textContent,
          reload: Boolean(document.querySelector("#save-switch-reload")),
        };
      });
      const after = await storageState(legacy);
      const aborts = (await since(legacy, 0)).filter(e => e.kind === "idb:tx-abort").map(e => e.detail.mode);
      const next = await restart(run, legacy);
      const leases = await heldLeases(next.doc);
      evidence(t, "init-abort", {
        case: name,
        text: result.text.slice(0, 80),
        aborts,
        dbs: after.names,
        listed: after.listed,
        next: next.screen,
        reason: next.reason,
        leases,
        writes: next.writes.length,
      });
      assert.match(result.text, /새 저장 방식을 만드는 도중에 멈췄어요/, "실패를 실패로 알린다(가짜 성공 0)");
      assert.equal(result.reload, false, "초기화 이후 멈춤은 다시 열기를 내지 않는다");
      if (after.names) assert.equal(after.names.includes(SAVE_DB), false, "DB 없음(부분 head·source commit 0)");
      assert.equal(after.marker, null, "marker 없음");
      assert.deepEqual(after.raw, before.raw, "localStorage 전체 원문·키 그대로");
      assert.equal(next.screen, "menu", "다음 시작 legacy");
      assert.equal(leases, 1);
    }
  );

/** 실제 BFCache 왕복(뒤로). 돌아오지 않으면 null — 성공으로 세지 않는다 */
async function tryTrip(run, doc, onAway = async () => {}) {
  const from = await mark(doc);
  await doc.leave("assign", "/away.html");
  const away = await run.doc("/away.html", WAIT);
  await onAway(away);
  await away.leave("back");
  const show = await doc.returned(15_000);
  if (!show) {
    const fresh = await run.doc(doc.path, 15_000).catch(() => null);
    return { restored: false, fresh, from };
  }
  return { restored: true, from, events: await since(doc, from) };
}

test(
  `[${ENGINE}] E9a BFCache legacy(Q5): 떠난 동안 lease 0·다른 탭 저장, 돌아오면 다시 열기 필요·쓰기 0 — 미복귀는 따로 기록`,
  { skip },
  async t => {
    const run = await suite.start(t);
    const doc = await openProduct(run, { "sudoku.current": JSON.stringify(game("e9a")) });
    await settle(doc);
    await playAndSave(doc, "5", 0);
    let peerSaved = null;
    const trip = await tryTrip(run, doc, async away => {
      await away.eval(() => void window.open("/peer.html", "_blank", "noopener"));
      const peer = await run.doc("/peer.html", WAIT);
      const s = await settle(peer);
      peerSaved = { screen: s.screen, leases: await heldLeases(peer) };
      if (s.screen === "menu") await playAndSave(peer, "6", 1);
      peerSaved.raw = (await lsRaw(peer))["sudoku.current"];
      await peer.leave("close");
    });
    if (!trip.restored) {
      const s = trip.fresh ? await settle(trip.fresh) : null;
      evidence(t, "bfcache-legacy", {
        restored: false,
        hello: trip.fresh?.hello ?? null,
        peer: peerSaved,
        fresh: s && { screen: s.screen, writes: s.events.filter(WRITE).length },
      });
      assert.equal(peerSaved?.screen, "menu", "떠난 문서가 lease를 놓아 다른 탭이 시작했다");
      if (s) assert.equal(s.screen, "menu", "돌아오지 않으면 같은 자리 새 문서가 정상 시작");
      t.diagnostic("BFCache 미복귀: 왕복 성공 표본 아님");
      return;
    }
    assertNativeTrip(trip.events);
    const from = await mark(doc);
    await typeIn(doc, "7", 2);
    await pause(doc, 800);
    const after = await since(doc, from);
    const st = await status(doc);
    const ls = await lsRaw(doc);
    evidence(t, "bfcache-legacy", {
      restored: true,
      trip: lifecycle(trip.events),
      peer: peerSaved,
      alert: st.alert,
      writesAfter: after.filter(WRITE).length,
      lockRequests: after.filter(e => e.kind === "lock:request").map(e => e.detail.name),
    });
    assert.equal(peerSaved.screen, "menu");
    assert.equal(st.alert, "다시 열기");
    assert.deepEqual(after.filter(WRITE), [], "돌아온 문서의 쓰기 0");
    assert.equal(after.filter(e => e.kind === "lock:request" && e.detail.name === MARKER).length, 0, "lease 재요청 0");
    assert.equal(ls["sudoku.current"], peerSaved.raw, "다른 탭의 원문 그대로");
  }
);

test(
  `[${ENGINE}] E9b BFCache IDB: 재검증 전 쓰기 0, 그 뒤 다른 탭 rev 위에 쓴다 — 미복귀는 따로 기록`,
  { skip },
  async t => {
    const { run, doc } = await idbProfile(t, { "sudoku.current": JSON.stringify(game("e9b")) });
    await playAndSave(doc, "5", 0);
    const base = await db(doc);
    let peerRev = null;
    const trip = await tryTrip(run, doc, async away => {
      await away.eval(() => void window.open("/peer.html", "_blank", "noopener"));
      const peer = await run.doc("/peer.html", WAIT);
      const s = await settle(peer);
      if (s.screen === "menu") {
        await peer.eval(async () => {
          const until = window.__until;
          const before = window.__n.length;
          document.querySelector("#open-settings").click();
          await until(() => document.querySelector("#settings[open] #set-scheme"));
          [...document.querySelectorAll("#set-scheme button")]
            .find(b => b.getAttribute("aria-pressed") !== "true")
            .click();
          await until(() =>
            window.__n.slice(before).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head")
          );
        });
      }
      peerRev = { screen: s.screen, rev: (await db(peer)).head.rev.n };
      await peer.leave("close");
    });
    if (!trip.restored) {
      const s = trip.fresh ? await settle(trip.fresh) : null;
      const disk = await db(trip.fresh ?? doc).catch(() => null);
      evidence(t, "bfcache-idb", {
        restored: false,
        hello: trip.fresh?.hello ?? null,
        peer: peerRev,
        fresh: s && { screen: s.screen, writes: s.events.filter(WRITE).map(e => e.kind) },
        rev: disk?.head?.rev?.n,
      });
      assert.equal(peerRev?.screen, "menu");
      assert.equal(disk.head.rev.n, peerRev.rev, "돌아오지 않은 문서는 쓰지 않았다(다른 탭 rev 그대로)");
      t.diagnostic("BFCache 미복귀: 왕복 성공 표본 아님");
      return;
    }
    assertNativeTrip(trip.events);
    const ev = trip.events;
    const hide = ev.findIndex(e => e.kind === "ev" && e.detail.type === "pagehide");
    const after = ev.slice(hide);
    const check = after.findIndex(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate");
    const early = idbWrites(after).filter(w => check < 0 || after.indexOf(w) < check);
    const from = await mark(doc);
    const cell = await typeIn(doc, "6", 1);
    await doc.eval(
      from =>
        window.__until(() =>
          window.__n.slice(from).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head")
        ),
      from
    );
    const disk = await db(doc);
    evidence(t, "bfcache-idb", {
      restored: true,
      trip: lifecycle(ev),
      peer: peerRev,
      earlyWrites: early.length,
      revalidated: check >= 0,
      rev: [base.head.rev.n, peerRev.rev, disk.head.rev.n],
    });
    assert.ok(check >= 0, "돌아온 뒤 재검증 읽기");
    assert.deepEqual(early, [], "재검증 전 쓰기 0");
    assert.equal(disk.head.rev.n, peerRev.rev + 1, "다른 탭 rev 위에 쓴다");
    assert.equal(Number(JSON.parse(disk.head.raw["sudoku.current"]).board[cell]), 6);
  }
);
