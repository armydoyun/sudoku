// SAVE-01D4 D4-4A: 실제 비공개 검증 산출물(deploy-d4)을 Playwright Chromium에서 여는 경쟁·장애 시험의 공통 도구.
// 산출물은 그대로 두고, 계측·장애 주입은 시험이 컨텍스트에 심는 init 스크립트(probe)에만 있다(제품에 시험 전역·쿼리·플래그 없음).
// 판정 원자료는 시험대 문서(lab, 제품 코드 없음)가 별도 연결로 직접 읽는다: IDB head·revision·receipt·migration-source·intent 기록,
// localStorage 전체 키 목록과 원문(sudoku.* 밖의 키 포함). 컨텍스트마다 새 프로필·임시 origin이라 실제 사용자 자료와 섞이지 않는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createGame, serializeGame } from "../../../js/core/game.js";
import { SAVE_DB } from "../../../js/app/save-authority.js";
import { ENTRIES } from "../../../tools/build.mjs";
import { LAB_PATH, singleFileSuite } from "./single-file.mjs";
import { openSettings } from "./app.mjs";

export const MARKER = "sudoku.saveAuthority";
/** SAVE-01D4-R2 전환 증거 G(marker와 다른 예약 키) */
export const GUARD = "sudoku.saveTransition";
export const LEASE = "sudoku.saveAuthority";

/** @param {string} name */
export const d4Suite = name => singleFileSuite(name, { entry: ENTRIES.d4, lab: true });

/**
 * 문서마다 맨 먼저 실행되는 계측(시험 전용, 문자열로 들어간다 — 바깥 변수를 쓰지 않는다).
 * window.__d4: 저장소 쓰기(ls/ss), IDB open·upgrade·생성·삭제·트랜잭션 시작/완료/중단(종류 분류)·put/add/delete, Web Lock 요청·허가, 화면 전환.
 * window.__gate(kind, action, n): kind = prepare·head·upgrade, action = hold(완료 알림을 제품에 늦게 전함, __release로 전함) ·
 *   spin(첫 쓰기 뒤 읽기를 이어 붙여 트랜잭션을 커밋 전 진행 중으로 붙잡음, __unspin으로 놓음).
 * window.__fault(at, action, n): 다음 지점의 브라우저 호출을 실패시킨다(문서 안에서만, 횟수만큼).
 *   open-save(n번째 이후 "sudoku.save" open throw) · createObjectStore · add-head(error|throw) · add-source(quota|abort) ·
 *   put-head(quota) · marker-set(throw|hang) · marker-get(mismatch) · tx-abort-head ·
 *   R2 G: guard-set(throw = 쓰기 전 quota | after = 쓴 뒤 예외, 응답 불명) · guard-get(mismatch|deny|absent)
 */
export function probe() {
  const w = /** @type {any} */ (window);
  const t0 = performance.now();
  /** @type {{ kind: string, detail: any, at: number }[]} */
  const events = [];
  w.__d4 = events;
  const note = (/** @type {string} */ kind, /** @type {unknown} */ detail = null) =>
    events.push({ kind, detail, at: Math.round(performance.now() - t0) });
  w.__note = note;
  addEventListener("error", e => note("page-error", String(e.message)));

  /** @type {{ at: string, action: string, remaining: number, skip: number }[]} */
  const faults = [];
  w.__fault = (/** @type {string} */ at, /** @type {string} */ action, remaining = 1, skip = 0) =>
    faults.push({ at, action, remaining, skip });
  const takeFault = (/** @type {string} */ at) => {
    const f = faults.find(x => x.at === at && x.remaining > 0);
    if (!f) return null;
    if (f.skip > 0) {
      f.skip--;
      return null;
    }
    f.remaining--;
    note("fault", `${at}:${f.action}`);
    return f.action;
  };

  const MARK = "sudoku.saveAuthority";
  const GUARD = "sudoku.saveTransition";
  const setItem = Storage.prototype.setItem;
  const getItem = Storage.prototype.getItem;
  for (const name of ["setItem", "removeItem", "clear"]) {
    const old = Storage.prototype[name];
    Storage.prototype[name] = function (...args) {
      note(`${this === sessionStorage ? "ss" : "ls"}:${name}`, args[0] ?? null);
      if (name === "setItem" && args[0] === MARK && this === localStorage) {
        const action = takeFault("marker-set");
        if (action === "throw") throw new DOMException("injected", "QuotaExceededError");
      }
      if (name === "setItem" && args[0] === GUARD && this === localStorage) {
        const action = takeFault("guard-set");
        if (action === "throw") throw new DOMException("injected", "QuotaExceededError");
        if (action === "after") {
          old.apply(this, args);
          throw new DOMException("injected after write", "UnknownError");
        }
      }
      return old.apply(this, args);
    };
  }
  Storage.prototype.getItem = function (key) {
    if (key === GUARD && this === localStorage) {
      const action = takeFault("guard-get");
      if (action === "deny") throw new DOMException("injected", "SecurityError");
      if (action === "absent") return null;
      if (action === "mismatch") return JSON.stringify({ format: 1, epoch: "00000000-0000-4000-8000-00000000000g" });
    }
    const value = getItem.call(this, key);
    if (key === MARK && this === localStorage && value !== null && takeFault("marker-get") === "mismatch")
      return JSON.stringify({ format: 1, epoch: "00000000-0000-4000-8000-000000000000" });
    return value;
  };
  void setItem;

  // ── IDB ──
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    const name = String(args[0]);
    note("idb:open", name);
    if (name === "sudoku.save" && takeFault("open-save")) throw new DOMException("injected", "UnknownError");
    const request = open.apply(this, args);
    request.addEventListener("upgradeneeded", event => {
      note("idb:upgrade", { name, old: event.oldVersion });
      const tx = request.transaction;
      tx?.addEventListener("complete", () => note("idb:created", name));
      tx?.addEventListener("abort", () => note("idb:upgrade-aborted", name));
    });
    return request;
  };
  const drop = IDBFactory.prototype.deleteDatabase;
  IDBFactory.prototype.deleteDatabase = function (...args) {
    note("idb:deleteDatabase", String(args[0]));
    return drop.apply(this, args);
  };
  const createStore = IDBDatabase.prototype.createObjectStore;
  IDBDatabase.prototype.createObjectStore = function (...args) {
    note("idb:createObjectStore", String(args[0]));
    if (takeFault("createObjectStore")) throw new DOMException("injected", "UnknownError");
    return createStore.apply(this, args);
  };
  const closeDb = IDBDatabase.prototype.close;
  w.__rawClose = closeDb;
  IDBDatabase.prototype.close = function () {
    note("idb:close", this.name);
    return closeDb.call(this);
  };

  /** @type {WeakMap<IDBTransaction, any>} */
  const metas = new WeakMap();
  let txSeq = 0;
  /** @type {{ kind: string, action: string, remaining: number }[]} */
  const gates = [];
  /** @type {{ id: number, kind: string, run: () => void }[]} */
  const held = [];
  w.__held = held;
  w.__gate = (/** @type {string} */ kind, /** @type {string} */ action, remaining = 1) =>
    gates.push({ kind, action, remaining });
  w.__release = (/** @type {string | undefined} */ kind) => {
    const i = held.findIndex(h => !kind || h.kind === kind);
    if (i < 0) return null;
    const [h] = held.splice(i, 1);
    note("gate:release", { tx: h.id, kind: h.kind });
    h.run();
    return h.id;
  };
  const takeGate = (/** @type {string} */ kind, /** @type {string} */ action) => {
    const g = gates.find(x => x.kind === kind && x.action === action && x.remaining > 0);
    if (!g) return false;
    g.remaining--;
    return true;
  };
  const classify = (/** @type {any} */ m) => {
    if (m.mode === "readonly") return m.gets.includes("migration-source") ? "revalidate" : "read";
    if (m.mode === "versionchange") return "upgrade";
    if (m.puts.some((/** @type {any} */ p) => p.key === "head")) return "head";
    if (m.puts.some((/** @type {any} */ p) => p.state === "noop" || p.state === "committed")) return "head";
    if (m.puts.some((/** @type {any} */ p) => p.state === "pending")) return "prepare";
    if (m.puts.length === 0 && m.deletes > 0) return "cleanup";
    return "other";
  };
  const get = IDBObjectStore.prototype.get;
  /** @type {any[]} */
  const spinning = [];
  const spin = (/** @type {IDBObjectStore} */ store, /** @type {any} */ meta) => {
    meta.spinning = true;
    spinning.push(meta);
    note("gate:spin", { tx: meta.id, kind: classify(meta) });
    const loop = () => {
      if (meta.spinning) get.call(store, "head").onsuccess = loop;
    };
    loop();
  };
  w.__unspin = () => {
    for (const meta of spinning.splice(0)) {
      meta.spinning = false;
      note("gate:unspin", { tx: meta.id });
    }
  };
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args);
    const meta = { id: ++txSeq, mode: args[1] ?? "readonly", puts: [], gets: [], deletes: 0 };
    metas.set(tx, meta);
    note("idb:tx-start", { tx: meta.id, mode: meta.mode });
    /** @type {Record<string, any>} */
    const handlers = {};
    for (const type of ["complete", "abort", "error"]) {
      Object.defineProperty(tx, "on" + type, {
        configurable: true,
        get: () => handlers[type] ?? null,
        set: fn => {
          handlers[type] = fn;
        },
      });
      tx.addEventListener(type, event => {
        const kind = classify(meta);
        if (type !== "error") note(`idb:tx-${type}`, { tx: meta.id, mode: meta.mode, kind });
        const run = () => handlers[type]?.call(tx, event);
        if (type === "complete" && takeGate(kind, "hold")) {
          note("gate:held", { tx: meta.id, kind });
          held.push({ id: meta.id, kind, run });
        } else run();
      });
    }
    return tx;
  };
  const describe = (/** @type {string} */ key, /** @type {any} */ value) => ({
    key: key.startsWith("intent:") ? "intent" : key,
    id: key.startsWith("intent:") ? key.slice(7) : null,
    state: value?.state ?? null,
    rev: value?.rev ?? null,
  });
  for (const name of ["put", "add"]) {
    const old = IDBObjectStore.prototype[name];
    IDBObjectStore.prototype[name] = function (...args) {
      const key = String(args[1] ?? "");
      const d = describe(key, args[0]);
      const meta = metas.get(this.transaction) ?? { id: "upgrade", puts: [], mode: "versionchange" };
      meta.puts?.push(d);
      note(`idb:${name}`, { tx: meta.id, ...d });
      if (name === "add" && key === "head") {
        const action = takeFault("add-head");
        if (action === "throw") throw new DOMException("injected", "DataError");
        if (action === "error") {
          // 같은 키를 두 번 더해 두 번째 요청이 ConstraintError로 실패하게 한다(요청 오류는 비동기로 온다)
          old.apply(this, args);
          return old.apply(this, args);
        }
      }
      if (name === "add" && key === "migration-source") {
        const action = takeFault("add-source");
        if (action === "quota") throw new DOMException("injected", "QuotaExceededError");
        if (action === "abort") {
          const request = old.apply(this, args);
          request.addEventListener("success", () => this.transaction.abort());
          return request;
        }
      }
      if (name === "put" && key === "head") {
        const action = takeFault("put-head");
        if (action === "quota") throw new DOMException("injected", "QuotaExceededError");
        if (action === "abort") {
          const out = old.apply(this, args);
          this.transaction.abort();
          return out;
        }
      }
      const out = old.apply(this, args);
      if (metas.has(this.transaction) && !meta.spinning && takeGate(classify(meta), "spin")) spin(this, meta);
      return out;
    };
  }
  const del = IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.delete = function (...args) {
    const meta = metas.get(this.transaction);
    if (meta) meta.deletes++;
    note("idb:delete", { tx: meta?.id, ...describe(String(args[0] ?? ""), null) });
    return del.apply(this, args);
  };
  IDBObjectStore.prototype.get = function (...args) {
    const meta = metas.get(this.transaction);
    meta?.gets.push(String(args[0]));
    return get.apply(this, args);
  };
  // versionchange(초기화) 트랜잭션도 붙잡을 수 있게: createObjectStore 뒤 첫 add에서 spin
  const upgradeSpin = (/** @type {IDBObjectStore} */ store) => {
    if (!takeGate("upgrade", "spin")) return;
    const meta = { id: "upgrade", spinning: true, puts: [], gets: [], deletes: 0, mode: "versionchange" };
    spinning.push(meta);
    note("gate:spin", { tx: "upgrade", kind: "upgrade" });
    const loop = () => {
      if (meta.spinning) get.call(store, "head").onsuccess = loop;
    };
    loop();
  };
  const add = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (...args) {
    const out = add.apply(this, args);
    if (String(args[1]) === "migration-source" && this.transaction.mode === "versionchange") upgradeSpin(this);
    return out;
  };

  // ── Web Locks ──
  if (globalThis.LockManager) {
    const request = LockManager.prototype.request;
    LockManager.prototype.request = function (name, a, b) {
      const callback = typeof a === "function" ? a : b;
      const options = typeof a === "function" ? {} : a;
      const mode = options?.mode ?? "exclusive";
      note("lock:request", { name, mode, ifAvailable: Boolean(options?.ifAvailable) });
      const wrapped = (/** @type {Lock | null} */ lock) => {
        note("lock:grant", { name, mode, granted: Boolean(lock) });
        return callback(lock);
      };
      return typeof a === "function" ? request.call(this, name, wrapped) : request.call(this, name, a, wrapped);
    };
  }
  new MutationObserver(records => {
    for (const r of records)
      if (r.attributeName === "data-screen") note("screen", /** @type {HTMLElement} */ (r.target).dataset.screen);
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-screen"] });
}

export const WRITE = /^(ls|ss):|^idb:(put|add|delete|clear|created|deleteDatabase)$/;

/** 새 프로필 컨텍스트(계측은 컨텍스트 단위: window.open으로 연 탭에도 들어간다) */
export async function context(env, t) {
  const ctx = await env.browser.newContext({
    acceptDownloads: true,
    locale: "ko-KR",
    viewport: { width: 1280, height: 800 },
  });
  t.after(() => ctx.close());
  await ctx.addInitScript(probe);
  return ctx;
}

export async function lab(env, ctx) {
  const page = await ctx.newPage();
  await page.goto(env.origin + LAB_PATH);
  return page;
}

/** opener 없는 새 탭에서 D4 산출물을 연다 */
export async function openD4(env, ctx, errors = []) {
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${env.origin}/index.html`);
  return page;
}

/** 이미 열린 문서에서 window.open으로 D4 산출물을 연다(opener가 있는 탭) */
export async function openFrom(env, ctx, from, errors = []) {
  const [page] = await Promise.all([
    ctx.waitForEvent("page"),
    from.evaluate(url => void window.open(url, "_blank"), `${env.origin}/index.html`),
  ]);
  page.on("pageerror", e => errors.push(e.message));
  await page.waitForLoadState("domcontentloaded");
  assert.equal(await page.evaluate(() => window.opener !== null), true, "opener가 있는 탭");
  return page;
}

export const events = page => page.evaluate(() => /** @type {any} */ (window).__d4);
export const writes = list => list.filter(e => WRITE.test(e.kind));
export const firstScreen = (list, screen) => list.find(e => e.kind === "screen" && e.detail === screen);
export const mark = page => page.evaluate(() => /** @type {any} */ (window).__d4.length);
export const since = (page, from) => page.evaluate(from => /** @type {any} */ (window).__d4.slice(from), from);

/** localStorage 전체(키 목록 + 정확한 원문). sudoku.* 밖의 키도 담는다 */
export const allLs = page =>
  page.evaluate(() => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(/** @type {string} */ (localStorage.key(i)));
    keys.sort();
    return { keys, raw: Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])) };
  });
export const databases = page => page.evaluate(async () => (await indexedDB.databases()).map(d => d.name));
export const heldLeases = page =>
  page.evaluate(
    async name => (await navigator.locks.query()).held.filter(l => l.name === name).map(l => l.mode),
    LEASE
  );

/** 별도 연결로 IDB 전체를 생성 없이 읽는다(없으면 null) */
export const readDb = page =>
  page.evaluate(
    name =>
      new Promise((resolve, reject) => {
        let created = false;
        const request = indexedDB.open(name);
        request.onupgradeneeded = () => {
          created = true;
          request.transaction?.abort();
        };
        request.onerror = () => (created ? resolve(null) : reject(request.error));
        request.onsuccess = () => {
          const db = request.result;
          const close = () => /** @type {any} */ (window.__rawClose ?? db.close).call(db);
          if (!db.objectStoreNames.contains("save")) {
            close();
            resolve({ stores: [...db.objectStoreNames], head: null, source: null, intents: [], keys: [] });
            return;
          }
          const tx = db.transaction("save", "readonly");
          const store = tx.objectStore("save");
          const keys = store.getAllKeys();
          const values = store.getAll();
          tx.oncomplete = () => {
            close();
            const all = Object.fromEntries(keys.result.map((k, i) => [String(k), values.result[i]]));
            resolve({
              stores: ["save"],
              keys: keys.result.map(String),
              head: all.head ?? null,
              source: all["migration-source"] ?? null,
              intents: Object.entries(all)
                .filter(([k]) => k.startsWith("intent:"))
                .map(([k, v]) => ({
                  id: k.slice(7),
                  state: v?.state ?? null,
                  rev: v?.rev ?? null,
                  tab: v?.tab ?? null,
                  outcome: v?.outcome ?? null,
                })),
            });
          };
        };
      }),
    SAVE_DB
  );

export const download = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), click()]);
  assert.equal(await file.failure(), null);
  return fs.readFileSync(/** @type {string} */ (await file.path()), "utf8");
};
/** 데이터 관리(설정의 데이터 분류: 백업·저장 방식 전환 안내) */
export const openData = async page => {
  if (await page.locator('body[data-screen="play"]').count()) await page.locator("#go-home").click();
  await openSettings(page, "data");
};
export const closeData = page => page.locator("#settings-close").click();

/** 실제 전환 UI의 확정 직전까지(원본 받기·보관 확인). 받은 원본 파일(JSON)을 돌려준다 */
export async function prepareSwitch(page) {
  await page.locator("#mode-list .menu-row").first().waitFor();
  await openData(page);
  await page.locator("#backup-switch").click();
  await page.locator("#save-switch[open]").waitFor();
  const source = await download(page, () => page.locator("#save-switch-export").click());
  await page.locator("#save-switch-kept").check({ force: true });
  return JSON.parse(source);
}
/** 확정(두 번 누름) 뒤 결과 글 */
export async function confirmSwitch(page) {
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-confirm").click();
  await page.locator("#save-switch-result").waitFor({ timeout: 30_000 });
  return page.locator("#save-switch-result").innerText();
}
/** 실제 전환 UI로 IDB로 바꾸고 다시 열기(같은 탭의 새 문서)까지 */
export async function switchToIdb(page) {
  const source = await prepareSwitch(page);
  assert.match(await confirmSwitch(page), /저장 방식을 바꿨어요/);
  await Promise.all([page.waitForEvent("load"), page.locator("#save-switch-reload").click()]);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return source;
}

/** 마지막 빈칸 하나만 남긴 판(키 한 번이면 끝난다) */
export function almostDone(seed, attemptId, difficulty = "easy") {
  const g = createGame(seed, difficulty);
  const empties = g.puzzle.flatMap((v, i) => (v ? [] : [i]));
  const last = /** @type {number} */ (empties.at(-1));
  g.board = g.solution.slice();
  g.board[last] = 0;
  /** @type {any} */ (g).attemptId = attemptId;
  g.elapsed = 90_000;
  return { raw: JSON.stringify(serializeGame(g)), last, digit: String(g.solution[last]), attemptId };
}
export const plainGame = (seed, attemptId) => JSON.stringify({ ...serializeGame(createGame(seed, "easy")), attemptId });
export const emptyCells = (seed, n = 6) =>
  createGame(seed, "easy")
    .puzzle.flatMap((v, i) => (v ? [] : [i]))
    .slice(0, n);

/** 첫 화면에서 이어 하기 */
export async function continueGame(page) {
  await page.locator("#continue-game").click();
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
}
/** 칸 index에 숫자를 넣는다(키 입력) */
export async function enterAt(page, index, digit) {
  // 도감 상세의 예제 판에도 같은 번호의 칸이 있다 → 게임 판으로 좁힌다
  await page.locator(`#board .cell[data-index="${index}"]`).click();
  await page.keyboard.press(String(digit));
}
/** 그 문서가 표시한 자리 뒤에 head 트랜잭션이 완료(또는 중단)될 때까지 */
export const waitTx = (page, from, kinds = ["complete"], kind = "head") =>
  page.waitForFunction(
    ([from, kinds, kind]) =>
      /** @type {any} */ (window).__d4
        .slice(from)
        .some(e => kinds.some(k => e.kind === `idb:tx-${k}`) && e.detail.kind === kind),
    [from, kinds, kind],
    { timeout: 20_000 }
  );
/** 이 문서가 쓴 대상 작업의 prepare 기록 ID들(표시한 자리 뒤) */
export const preparedIds = list =>
  list
    .filter(e => e.kind === "idb:put" && e.detail.key === "intent" && e.detail.state === "pending")
    .map(e => e.detail.id);
/** 기록 ID별 마지막 상태(이 문서가 쓴 것) */
export const intentWrites = list =>
  list
    .filter(e => e.kind === "idb:put" && e.detail.key === "intent")
    .map(e => `${e.detail.id.slice(0, 8)}:${e.detail.state}`);

export const evidence = (t, name, data) => t.diagnostic(`D4-RACE ${JSON.stringify({ name, ...data })}`);
export const parse = text => (text === null || text === undefined ? null : JSON.parse(text));
