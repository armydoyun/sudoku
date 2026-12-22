// SAVE-01D4 D4-3: 실제 비공개 검증 산출물(deploy-d4)을 DevTools 연결 없이 띄운 Chromium에서 연다 — 네이티브 BFCache 왕복을 관측하기 위해서다.
// Playwright가 붙은 페이지는 BFCache에 들어가지 않는다(notRestoredReasons "masked"). 그래서 Chromium을 직접 실행하고, 문서마다 시험이 심은
// 작은 에이전트가 이 서버에 명령을 물어 실행한다(HTTP 왕복 — 탐색 직전에는 열린 요청을 남기지 않는다: 열린 요청은 BFCache를 막는다).
// 계측·장애 주입은 시험이 HTML 앞에 끼워 넣은 스크립트에만 있다. 산출물(제품 코드)에는 시험 전역·query·플래그가 없다.
// 프로필은 실행마다 새 임시 폴더, origin은 127.0.0.1의 임시 포트다(실제 사용자 자료와 섞이지 않는다).
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before } from "node:test";
import { chromium } from "playwright";
import { build, ENTRIES } from "../../../tools/build.mjs";
import { chromiumPath } from "../../helpers/browser.mjs";

/**
 * 문서마다 맨 먼저 실행되는 계측 + 명령 에이전트(시험 전용). 문자열로 HTML에 들어간다 — 바깥 변수를 쓰지 않는다.
 * 기록(window.__n): 저장소 쓰기, IDB 열기·트랜잭션 시작/완료/중단(브라우저가 실제로 낸 이벤트)·put/delete, Web Lock 요청·허가·반납,
 * 생명주기 이벤트(isTrusted·persisted), 제품이 건 생명주기 리스너의 실행 순서(capture/bubble), 화면 전환, 화면 읽기 알림.
 * 장애 주입(window.__gates): IDB 트랜잭션 완료 알림을 제품에 늦게 전하거나(hold), 재검증 읽기를 중단시키거나(abort),
 * 제품의 쓰기 트랜잭션이 첫 쓰기를 낸 뒤 읽기를 이어 붙여 그 트랜잭션을 실제로 진행 중(커밋 전)으로 붙잡는다(spin, __unspin으로 놓는다).
 * @param {{ mirror: boolean }} config
 */
function agent(config) {
  const doc = crypto.randomUUID();
  const t0 = performance.now();
  const setItem = Storage.prototype.setItem;
  /** @type {any[]} */
  const log = [];
  /** @type {any} */ (window).__n = log;
  let seq = 0;
  const note = (kind, detail = null) => {
    log.push({ seq: seq++, kind, detail, at: Math.round(performance.now() - t0) });
    // 문서가 사라지는 경우(일반 탐색·새로고침)에도 같은 탭의 다음 문서가 읽을 수 있게 sessionStorage에 비춘다(계측 쓰기는 세지 않는다)
    if (config.mirror)
      try {
        setItem.call(sessionStorage, `__native:${doc}`, JSON.stringify(log));
      } catch {
        /* 가득 차면 비추지 않는다 */
      }
  };
  /** @type {any} */ (window).__note = note;
  // 제품 코드가 던진 잡히지 않은 예외(장애 주입이 만든 것 포함)
  addEventListener("error", event => note("page-error", String(event.message)));
  /** 조건이 참이 될 때까지 기다린다(명령 함수 안에서 쓴다) */
  /** @type {any} */ (window).__until = async (/** @type {() => unknown} */ condition, ms = 10_000) => {
    const end = Date.now() + ms;
    while (!condition()) {
      if (Date.now() > end) throw new Error(`기다림 시간 초과: ${condition}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };

  // ── 시험 조작(제품 화면을 사용자처럼 누른다) ──
  /** 빈칸 하나(nth번째)를 골라 숫자를 넣는다. 고른 칸 번호를 돌려준다 */
  /** @type {any} */ (window).__enter = (/** @type {string} */ digit = "5", nth = 0) => {
    const cells = [...document.querySelectorAll("#board .cell:not(.is-given)")].filter(c => !c.textContent?.trim());
    const cell = /** @type {HTMLElement} */ (cells[nth]);
    const pointer = { bubbles: true, isPrimary: true, button: 0, pointerType: "mouse" };
    cell.dispatchEvent(new PointerEvent("pointerdown", pointer));
    cell.dispatchEvent(new PointerEvent("pointerup", pointer));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: digit, code: `Digit${digit}`, bubbles: true }));
    return Number(cell.dataset.index);
  };
  /** 첫 화면에서 이어 하기로 판 화면에 들어간다 */
  /** @type {any} */ (window).__play = async () => {
    const until = /** @type {any} */ (window).__until;
    await until(() => document.body.dataset.screen === "menu" && !document.querySelector("#continue-game")?.hidden);
    /** @type {HTMLElement} */ (document.querySelector("#continue-game")).click();
    await until(() => document.body.dataset.screen === "play" && document.querySelector("#board .cell.is-given"));
  };
  /** 저장 상태 표시·창의 지금 모습 */
  /** @type {any} */ (window).__status = () => {
    const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#save-status"));
    const alert = document.querySelector("#save-alert");
    return {
      alert: alert && !alert.classList.contains("is-invisible") ? alert.querySelector(".btn-label")?.textContent : null,
      open: dialog.open,
      title: dialog.open ? (dialog.querySelector("h2")?.textContent ?? null) : null,
      actions: dialog.open ? [...dialog.querySelectorAll("button[id^='save-status-']")].map(b => b.id) : [],
      guide: [...dialog.querySelectorAll("#save-status-reopen-guard li")].map(li => li.textContent),
      sr: document.querySelector("#sr-status")?.textContent ?? null,
    };
  };

  // ── 저장소 쓰기 ──
  for (const name of ["setItem", "removeItem", "clear"]) {
    const old = Storage.prototype[name];
    Storage.prototype[name] = function (...args) {
      if (!String(args[0] ?? "").startsWith("__native:"))
        note(`${this === sessionStorage ? "ss" : "ls"}:${name}`, args[0] ?? null);
      return old.apply(this, args);
    };
  }

  // ── IDB ──
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    note("idb:open", String(args[0]));
    return open.apply(this, args);
  };
  // 제품이 IDB 연결을 닫는가(이미 받은 작업을 끊는다). 시험 자신의 읽기는 원래 close를 쓴다(__rawClose)
  const closeDb = IDBDatabase.prototype.close;
  /** @type {any} */ (window).__rawClose = closeDb;
  IDBDatabase.prototype.close = function () {
    note("idb:close", this.name);
    return closeDb.call(this);
  };
  /** @type {WeakMap<IDBTransaction, any>} */
  const metas = new WeakMap();
  let txSeq = 0;
  /** @type {{ kind: string, action: "hold" | "abort" | "spin", remaining: number }[]} */
  const gates = [];
  /** @type {{ id: number, kind: string, run: () => void }[]} */
  const held = [];
  /** @type {any} */ (window).__gates = gates;
  /** @type {any} */ (window).__held = held;
  /** @type {any} */ (window).__gate = (
    /** @type {string} */ kind,
    /** @type {"hold" | "abort" | "spin"} */ action,
    remaining = 1
  ) => gates.push({ kind, action, remaining });
  /** 붙잡아 둔 완료 알림 하나(가장 오래된 것, kind를 주면 그 종류)를 제품에 전한다 */
  /** @type {any} */ (window).__release = (/** @type {string | undefined} */ kind) => {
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
  /** @type {any[]} */
  const spinning = [];
  /** 이 트랜잭션에 읽기를 이어 붙여 커밋하지 못하게 붙잡는다(트랜잭션은 시작했고 쓰기도 냈지만 진행 중이다) */
  const spin = (/** @type {IDBObjectStore} */ store, /** @type {any} */ meta) => {
    meta.spinning = true;
    spinning.push(meta);
    note("gate:spin", { tx: meta.id, kind: classify(meta) });
    const loop = () => {
      if (meta.spinning) get.call(store, "head").onsuccess = loop;
    };
    loop();
  };
  /** 붙잡은 트랜잭션을 놓는다(이어 붙인 읽기가 끝나면 커밋한다) */
  /** @type {any} */ (window).__unspin = () => {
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
      const d = describe(String(args[1] ?? ""), args[0]);
      const meta = metas.get(this.transaction);
      meta?.puts.push(d);
      note(`idb:${name}`, { tx: meta?.id, ...d });
      const out = old.apply(this, args);
      if (meta && !meta.spinning && takeGate(classify(meta), "spin")) spin(this, meta);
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
  const get = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function (...args) {
    const meta = metas.get(this.transaction);
    meta?.gets.push(String(args[0]));
    const request = get.apply(this, args);
    // 재검증 읽기(head와 migration-source를 한 readonly 트랜잭션에서 읽는다)를 중단시킨다: 접근 실패 주입
    if (meta && String(args[0]) === "migration-source" && takeGate("revalidate", "abort")) {
      note("gate:abort", { tx: meta.id, kind: "revalidate" });
      this.transaction.abort();
    }
    return request;
  };

  // ── Web Locks ──
  const request = LockManager.prototype.request;
  LockManager.prototype.request = function (name, a, b) {
    const callback = typeof a === "function" ? a : b;
    const options = typeof a === "function" ? {} : a;
    const mode = options?.mode ?? "exclusive";
    note("lock:request", { name, mode });
    const wrapped = (/** @type {Lock | null} */ lock) => {
      note("lock:grant", { name, mode, granted: Boolean(lock) });
      const out = callback(lock);
      Promise.resolve(out).then(
        () => note("lock:release", { name, mode }),
        () => note("lock:release", { name, mode })
      );
      return out;
    };
    return typeof a === "function" ? request.call(this, name, wrapped) : request.call(this, name, a, wrapped);
  };

  // ── 생명주기: 브라우저 이벤트(이 스크립트가 가장 먼저 건 capture) + 제품 리스너 실행 순서 ──
  const LIFE = new Set([
    "pagehide",
    "pageshow",
    "focus",
    "blur",
    "visibilitychange",
    "storage",
    "beforeunload",
    "freeze",
    "resume",
  ]);
  for (const type of LIFE) {
    const target = type === "visibilitychange" || type === "freeze" || type === "resume" ? document : window;
    target.addEventListener(
      type,
      event => {
        const e = /** @type {any} */ (event);
        note("ev", {
          type,
          trusted: event.isTrusted,
          persisted: "persisted" in e ? e.persisted : null,
          visibility: document.visibilityState,
          key: type === "storage" ? e.key : undefined,
        });
      },
      { capture: true }
    );
  }
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  /** @type {Map<unknown, Map<boolean, EventListener>>} */
  const wrappedOf = new Map();
  let listenerSeq = 0;
  const captureOf = (/** @type {any} */ options) =>
    typeof options === "boolean" ? options : Boolean(options?.capture);
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (!LIFE.has(type) || (this !== window && this !== document) || !listener)
      return add.call(this, type, listener, options);
    const capture = captureOf(options);
    const n = ++listenerSeq;
    note("listen", { type, capture, n, at: this === window ? "window" : "document" });
    const fn = typeof listener === "function" ? listener : (/** @type {Event} */ e) => listener.handleEvent(e);
    const wrapped = function (/** @type {Event} */ event) {
      note("run", { type, capture, n });
      return fn.call(this, event);
    };
    const byCapture = wrappedOf.get(listener) ?? new Map();
    byCapture.set(capture, wrapped);
    wrappedOf.set(listener, byCapture);
    return add.call(this, type, wrapped, options);
  };
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const wrapped = LIFE.has(type) ? wrappedOf.get(listener)?.get(captureOf(options)) : undefined;
    if (wrapped) note("unlisten", { type });
    return remove.call(this, type, wrapped ?? listener, options);
  };

  // ── 화면 전환·알림 ──
  new MutationObserver(records => {
    for (const r of records) {
      const target = /** @type {HTMLElement} */ (r.target);
      if (r.type === "attributes" && r.attributeName === "data-screen") note("screen", target.dataset.screen);
      const sr = target.nodeType === 1 ? target.closest?.("#sr-status") : target.parentElement?.closest("#sr-status");
      if (sr && r.type !== "attributes") note("announce", sr.textContent);
    }
  }).observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-screen"],
    childList: true,
    characterData: true,
  });

  // ── 명령 에이전트 ──
  const post = (/** @type {string} */ where, /** @type {unknown} */ body) =>
    fetch(where, { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  let stopped = false;
  let polling = false;
  const leave = (/** @type {{ how: string, url?: string }} */ how) => {
    note("leave", how);
    if (how.how === "back") history.back();
    else if (how.how === "assign") location.assign(/** @type {string} */ (how.url));
    else if (how.how === "replace") location.replace(/** @type {string} */ (how.url));
    else if (how.how === "reload") location.reload();
    else if (how.how === "close") window.close();
  };
  /**
   * 문서가 사라지는 시험: 맨 마지막 pagehide 리스너로 그때까지의 기록을 서버에 보낸다(sendBeacon). 제품의 pagehide 처리(저장 요청)까지는
   * 담기지만, 그 뒤 문서가 없어질 때까지의 일(트랜잭션 결과 등)은 이 문서에서 관측할 수 없다
   */
  /** @type {any} */ (window).__flushOnHide = () =>
    add.call(window, "pagehide", () => {
      note("flush");
      navigator.sendBeacon("/rpc/final", JSON.stringify({ doc, log }));
    });
  const loop = async () => {
    if (polling) return;
    polling = true;
    try {
      while (!stopped) {
        const response = await fetch(`/rpc/next?doc=${doc}`, { cache: "no-store" });
        if (response.status !== 200) continue;
        const command = await response.json();
        let out;
        try {
          const fn = (0, eval)(`(${command.fn})`);
          out = { ok: true, value: await fn(command.arg) };
        } catch (error) {
          out = { ok: false, error: String(/** @type {any} */ (error)?.stack ?? error) };
        }
        if (command.leave) stopped = true;
        await post("/rpc/done", { doc, id: command.id, ...out });
        // 결과를 보낸 뒤에만 떠난다: 열린 요청 없이(BFCache 적격) 탐색한다. 돌아오면(pageshow persisted) 다시 묻기 시작한다
        if (command.leave) setTimeout(() => leave(command.leave), 0);
      }
    } catch (error) {
      note("agent-error", String(error));
    } finally {
      polling = false;
    }
  };
  addEventListener("pageshow", event => {
    if (!event.persisted) return;
    const nav = /** @type {any} */ (performance.getEntriesByType("navigation")[0]);
    void post("/rpc/show", { doc, persisted: event.persisted, trusted: event.isTrusted, type: nav?.type ?? null }).then(
      () => {
        stopped = false;
        void loop();
      }
    );
  });
  const hello = () => {
    const nav = /** @type {any} */ (performance.getEntriesByType("navigation")[0]);
    void post("/rpc/hello", {
      doc,
      path: location.pathname,
      opener: window.opener !== null,
      navigation: nav?.type ?? null,
      notRestored: nav?.notRestoredReasons ? JSON.parse(JSON.stringify(nav.notRestoredReasons)) : null,
    }).then(() => void loop());
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hello, { once: true });
  else hello();
}

const AGENT_PAGE = (/** @type {string} */ script) =>
  `<!doctype html><meta charset="utf-8"><title>native</title><script>${script}</script>`;

/**
 * D4-4B: 같은 에이전트로 다른 엔진도 띄운다. 기본은 Chromium(기존 시험 그대로). 다른 엔진의 실행 파일은 환경 변수로만 받는다:
 * SUDOKU_FIREFOX(Firefox 실행 파일), SUDOKU_WEBKITGTK(WebKitGTK MiniBrowser, X 화면 필요 — xvfb-run). 없으면 null(시험이 건너뛴다)
 * @param {"chromium" | "firefox" | "webkitgtk"} engine
 */
export const enginePath = engine =>
  engine === "chromium"
    ? (chromiumPath(chromium) ?? null)
    : ((engine === "firefox" ? process.env.SUDOKU_FIREFOX : process.env.SUDOKU_WEBKITGTK) ?? null);

/** Firefox 새 프로필의 기본값: 팝업 허용·스크립트 창 닫기·프록시 없음(127.0.0.1)·시작 화면·갱신·원격 설정 끔 */
const FIREFOX_PREFS = {
  "dom.disable_open_during_load": false,
  "dom.allow_scripts_to_close_windows": true,
  "network.proxy.type": 0,
  "browser.shell.checkDefaultBrowser": false,
  "browser.startup.homepage_override.mstone": "ignore",
  "browser.aboutwelcome.enabled": false,
  "browser.sessionstore.resume_from_crash": false,
  "browser.tabs.warnOnClose": false,
  "datareporting.policy.dataSubmissionEnabled": false,
  "toolkit.telemetry.reportingpolicy.firstRun": false,
  "app.update.disabledForTesting": true,
  "services.settings.server": "http://127.0.0.1:9/",
  "network.captive-portal-service.enabled": false,
  "network.connectivity-service.enabled": false,
};

/**
 * 파일 맨 위에서 한 번 부른다. D4 산출물을 만들고 서버를 연다. 반환값의 start(t)가 실행마다 새 프로필의 브라우저(기본 Chromium)를 띄운다.
 * 경로: /index.html(제품) · /peer.html(같은 제품, 다른 탭용 이름) · /away.html(제품 없는 다른 문서) · /seed.html(시작 전 저장소 준비).
 * @param {string} name @param {{ engine?: "chromium" | "firefox" | "webkitgtk", html?: string }} [options] html: 이미 만든 산출물(없으면 D4를 빌드)
 */
export const nativeD4Suite = (name, { engine = "chromium", html } = {}) => {
  /** @type {{ dir: string, html: string, origin: string, server: http.Server, executable: string, engine: string }} */
  const env = /** @type {never} */ ({ engine });
  /** @type {Run | null} */
  let active = null;

  before(async () => {
    env.dir = fs.mkdtempSync(path.join(os.tmpdir(), `sudoku-${name}-`));
    if (html) env.html = html;
    else {
      const result = await build({ outFile: path.join(env.dir, "index.html"), entry: ENTRIES.d4 });
      env.html = fs.readFileSync(result.outFile, "utf8");
    }
    env.executable = /** @type {string} */ (enginePath(engine));
    env.server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://x");
      try {
        if (url.pathname.startsWith("/rpc/")) {
          if (!active) return void res.writeHead(410).end();
          await active.handle(url, req, res);
          return;
        }
        const script = `(${agent})(${JSON.stringify({ mirror: active?.mirror ?? false })})`;
        res.setHeader("Cache-Control", "no-cache");
        if (url.pathname === "/index.html" || url.pathname === "/peer.html") {
          // prelude: 실행(run)마다 시험이 정한 장애 주입(D4-4B, 제품 문서에만). 없으면 기존과 같다
          const prelude = active?.prelude ? `\n<script>${active.prelude}</script>` : "";
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(
            env.html.replace(
              '<meta charset="UTF-8" />',
              `<meta charset="UTF-8" />\n<script>${script}</script>${prelude}`
            )
          );
          return;
        }
        if (url.pathname === "/away.html" || url.pathname === "/seed.html") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(AGENT_PAGE(script));
          return;
        }
        res.writeHead(404).end();
      } catch (error) {
        res.writeHead(500).end(String(error));
      }
    });
    await new Promise(resolve => env.server.listen(0, "127.0.0.1", () => resolve(undefined)));
    env.origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (env.server.address()).port}`;
  });

  after(async () => {
    await active?.close();
    env.server?.closeAllConnections();
    await new Promise(resolve => (env.server ? env.server.close(() => resolve(undefined)) : resolve(undefined)));
    if (env.dir) fs.rmSync(env.dir, { recursive: true, force: true });
  });

  return {
    env,
    /**
     * 새 프로필로 Chromium을 띄우고 /seed.html을 연다. 시험이 끝나면 닫는다
     * @param {import("node:test").TestContext} t @param {{ mirror?: boolean, prelude?: string }} [options] mirror: 문서 기록을 sessionStorage에 비춘다
     * prelude: 제품 문서에 넣을 장애 주입(D4-4B)
     */
    async start(t, { mirror = false, prelude = "" } = {}) {
      await active?.close();
      const run = new Run(env);
      run.mirror = mirror;
      run.prelude = prelude;
      active = run;
      t.after(() => run.close());
      await run.launch();
      return run;
    },
  };
};

/** 한 번의 Chromium 실행: 문서 등록·명령 큐·돌아옴 알림 */
export class Run {
  /** @param {{ origin: string, executable: string, engine: string }} env */
  constructor(env) {
    this.env = env;
    /** @type {Map<string, Doc>} */
    this.docs = new Map();
    /** @type {((doc: Doc) => void)[]} */
    this.waiters = [];
    this.profile = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-native-profile-"));
    /** @type {import("node:child_process").ChildProcess | null} */
    this.process = null;
    this.closed = false;
    /** 문서 기록을 sessionStorage에 비춘다(문서가 사라지는 시험만: 비추기 자체가 같은 탭의 다른 문서에 storage 이벤트를 낸다) */
    this.mirror = false;
    /** 제품 문서에 에이전트 뒤에 넣을 장애 주입 스크립트(D4-4B). 빈 문자열이면 넣지 않는다 */
    this.prelude = "";
    /** __flushOnHide가 문서 끝(마지막 pagehide 리스너)에서 보낸 기록 @type {Map<string, any[]>} */
    this.finals = new Map();
    /** @type {(() => void)[]} */
    this.finalWaiters = [];
  }

  /** 그 문서가 끝에서 보낸 기록을 기다린다(오지 않으면 null: 관측하지 못함) @param {string} id */
  async final(id, timeout = 5000) {
    const end = Date.now() + timeout;
    while (!this.finals.has(id) && Date.now() < end)
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 100);
        this.finalWaiters.push(() => {
          clearTimeout(timer);
          resolve(undefined);
        });
      });
    return this.finals.get(id) ?? null;
  }

  async launch() {
    const url = `${this.env.origin}/seed.html`;
    if (this.env.engine === "firefox") {
      const prefs = Object.entries(FIREFOX_PREFS).map(
        ([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`
      );
      fs.writeFileSync(path.join(this.profile, "user.js"), prefs.join("\n") + "\n");
      this.process = spawn(this.env.executable, ["--headless", "--no-remote", "--profile", this.profile, url], {
        stdio: "ignore",
        env: { ...process.env, MOZ_CRASHREPORTER_DISABLE: "1" },
      });
      this.exited = once(this.process, "exit");
      return;
    }
    if (this.env.engine === "webkitgtk") {
      // MiniBrowser는 XDG 폴더를 프로필로 쓴다(실행마다 새 임시 폴더). 프록시 변수는 지운다(127.0.0.1)
      const env = { ...process.env, HOME: this.profile, XDG_DATA_HOME: path.join(this.profile, "data") };
      Object.assign(env, {
        XDG_CACHE_HOME: path.join(this.profile, "cache"),
        XDG_CONFIG_HOME: path.join(this.profile, "config"),
      });
      for (const k of ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"])
        delete env[k];
      this.process = spawn(
        this.env.executable,
        ["--javascript-can-open-windows-automatically=true", "--enable-page-cache=true", url],
        { stdio: "ignore", env }
      );
      this.exited = once(this.process, "exit");
      return;
    }
    this.process = spawn(
      this.env.executable,
      [
        // SUDOKU_HEADED=1: 화면 있는 Chromium(DISPLAY 필요, 예: Xvfb). 기본·CI는 headless
        ...(process.env.SUDOKU_HEADED === "1" ? [] : ["--headless"]),
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-popup-blocking",
        "--no-first-run",
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        `--user-data-dir=${this.profile}`,
        url,
      ],
      { stdio: "ignore" }
    );
    this.exited = once(this.process, "exit");
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.process?.kill();
    await this.exited;
    // Chromium의 보조 프로세스가 프로필에 늦게 쓸 수 있다: 지우기는 시도만 한다(임시 폴더)
    for (let n = 0; n < 5; n++)
      try {
        fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        return;
      } catch {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
  }

  /** 아직 시험이 받지 않은 새 문서(그 경로) 하나를 기다린다 @param {string} pathname */
  doc(pathname, timeout = 20_000) {
    const free = [...this.docs.values()].find(d => d.path === pathname && !d.claimed);
    if (free) {
      free.claimed = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`문서 ${pathname}가 열리지 않았다`)), timeout);
      this.waiters.push(d => {
        if (d.path !== pathname || d.claimed) return false;
        clearTimeout(timer);
        d.claimed = true;
        resolve(d);
        return true;
      });
    });
  }

  /** @param {URL} url @param {http.IncomingMessage} req @param {http.ServerResponse} res */
  async handle(url, req, res) {
    let body = "";
    for await (const chunk of req) body += chunk;
    const data = body ? JSON.parse(body) : null;
    res.setHeader("Cache-Control", "no-store");
    switch (url.pathname) {
      case "/rpc/hello": {
        const doc = new Doc(data);
        this.docs.set(doc.id, doc);
        this.waiters = this.waiters.filter(w => !w(doc));
        res.end("ok");
        return;
      }
      case "/rpc/show": {
        this.docs.get(data.doc)?.shown(data);
        res.end("ok");
        return;
      }
      case "/rpc/final": {
        this.finals.set(data.doc, data.log);
        for (const w of this.finalWaiters.splice(0)) w();
        res.end("ok");
        return;
      }
      case "/rpc/done": {
        this.docs.get(data.doc)?.done(data);
        res.end("ok");
        return;
      }
      case "/rpc/next": {
        const doc = this.docs.get(url.searchParams.get("doc") ?? "");
        const command = doc ? await doc.next(1000) : null;
        if (!command) res.writeHead(204).end();
        else res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(command));
        return;
      }
    }
    res.writeHead(404).end();
  }
}

let commandSeq = 0;

/** 한 문서(제품 문서 또는 에이전트 문서) */
export class Doc {
  /** @param {{ doc: string, path: string, opener: boolean, navigation: string | null, notRestored: unknown }} hello */
  constructor(hello) {
    this.id = hello.doc;
    this.path = hello.path;
    this.hello = hello;
    this.claimed = false;
    /** @type {any[]} */
    this.queue = [];
    /** @type {((command: any) => void) | null} */
    this.taker = null;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>} */
    this.pending = new Map();
    /** @type {any[]} */
    this.shows = [];
    /** @type {((show: any) => void)[]} */
    this.showWaiters = [];
  }

  /** @param {number} wait */
  next(wait) {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.taker = null;
        resolve(null);
      }, wait);
      this.taker = command => {
        clearTimeout(timer);
        this.taker = null;
        resolve(command);
      };
    });
  }

  /** @param {any} command */
  send(command) {
    if (this.taker) this.taker(command);
    else this.queue.push(command);
  }

  /** @param {any} data */
  done(data) {
    const p = this.pending.get(data.id);
    if (!p) return;
    this.pending.delete(data.id);
    if (data.ok) p.resolve(data.value);
    else p.reject(new Error(`[${this.path}] ${data.error}`));
  }

  /** @param {any} data */
  shown(data) {
    this.shows.push(data);
    for (const w of this.showWaiters.splice(0)) w(data);
  }

  /**
   * 함수를 이 문서에서 실행한다(함수 원문이 문서로 간다 — 바깥 변수를 쓰지 않는다). leave를 주면 결과를 보낸 뒤 그대로 떠난다
   * @template T @param {(arg: any) => T | Promise<T>} fn @param {unknown} [arg]
   * @param {{ leave?: { how: "back" | "assign" | "replace" | "reload" | "close", url?: string }, timeout?: number }} [options]
   * @returns {Promise<Awaited<T>>}
   */
  eval(fn, arg, { leave, timeout = 30_000 } = {}) {
    const id = ++commandSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`[${this.path}] 명령 ${id} 시간 초과`));
      }, timeout);
      this.pending.set(id, {
        resolve: v => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: e => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.send({ id, fn: String(fn), arg, leave });
    });
  }

  /** 떠난다(결과를 보낸 뒤 탐색) @param {"back" | "assign" | "replace" | "reload" | "close"} how @param {string} [url] */
  leave(how, url) {
    return this.eval(() => null, null, { leave: { how, url } });
  }

  /** 이 문서가 BFCache에서 돌아온 pageshow(persisted)를 기다린다. 돌아오지 않으면 null @param {number} [timeout] */
  returned(timeout = 15_000) {
    const already = this.shows.length;
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), timeout);
      const check = (/** @type {any} */ show) => {
        clearTimeout(timer);
        resolve(show);
      };
      if (this.shows.length > already) check(this.shows.at(-1));
      else this.showWaiters.push(check);
    });
  }
}

/** 시험대 문서에서 IDB를 생성 없이 읽는다(head·migration-source·intent 기록 전부). 제품 코드를 쓰지 않는다 */
export function readDbInPage(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("save", "readonly");
      const store = tx.objectStore("save");
      const keys = store.getAllKeys();
      const values = store.getAll();
      tx.oncomplete = () => {
        const w = /** @type {any} */ (window);
        (w.__rawClose ?? db.close).call(db);
        const all = Object.fromEntries(keys.result.map((k, i) => [String(k), values.result[i]]));
        resolve({
          head: all.head ?? null,
          source: all["migration-source"] ?? null,
          intents: Object.entries(all)
            .filter(([k]) => k.startsWith("intent:"))
            .map(([k, v]) => ({ id: k.slice(7), state: v?.state ?? null, rev: v?.rev ?? null, tab: v?.tab ?? null })),
        });
      };
    };
  });
}
