// SAVE-01B2B2 R1 후보 비교 PoC: 영속 작업 증거 방식의 비용을 실제 Chromium IndexedDB에서 잰다. 제품 경로·CI와 무관하다.
// 실행: node tools/save-evidence-poc.mjs [작업 수, 기본 150] — 결과 JSON을 표준 출력에 쓴다.
// 후보: base(증거 없음) · A(sessionStorage write-ahead ID + 기존 receipt) · B(head 안 최근 receipt 8개)
//       C-head(head 안 pending 필드를 쓰기 전에 head 전체로 커밋) · C-meta(별도 `intent:<id>` 레코드, 채택).
// 측정치는 이 호스트·이 표본의 값이며 최종 제품 성능 평가가 아니다(B2B3).
import { resolve } from "node:path";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { closeAll, startSourceServer } from "../tests/helpers/source-server.mjs";
import { KEYS } from "../js/app/storage.js";
import { createGame, fillNotes, place, serializeGame } from "../js/core/game.js";

const ops = Number(process.argv[2] ?? 150);
const played = i => {
  const g = Object.assign(createGame(1000 + (i % 24), ["easy", "medium", "hard"][i % 3]), { attemptId: "poc-" + i });
  fillNotes(g);
  for (let c = 0, n = 0; c < 81 && n < 25; c++) if (g.board[c] === 0) place(g, c, g.solution[c]), n++;
  return g;
};
const profile = games => {
  const list = Array.from({ length: games }, (_, i) => played(i));
  return {
    [KEYS.current]: JSON.stringify(serializeGame(list[0])),
    [KEYS.library]: JSON.stringify(list.map(serializeGame)),
  };
};

// Runs in the page. Every variant is one operation = the transactions its candidate needs, with strict durability.
function inPage({ raw, ops, variant, name }) {
  const open = () =>
    new Promise((resolve, reject) => {
      const r = globalThis.indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("save");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  const tx = (db, fn) =>
    new Promise((resolve, reject) => {
      const t = db.transaction("save", "readwrite", { durability: "strict" });
      let out;
      fn(t.objectStore("save"), v => (out = v));
      t.oncomplete = () => resolve(out);
      t.onerror = t.onabort = () => reject(t.error);
    });
  const get = (s, k) => new Promise(r => (s.get(k).onsuccess = e => r(e.target.result)));
  const stat = { tx: 0, bytes: 0 };
  const put = (s, v, k) => {
    stat.bytes += JSON.stringify(v).length;
    s.put(v, k);
  };
  const commit = async (db, id, extra) => {
    stat.tx++;
    await tx(db, async s => {
      const head = await get(s, "head");
      const next = { ...head, rev: { n: head.rev.n + 1, tab: "A" }, receipt: { id, outcome: "ok" }, ...extra(head) };
      put(s, next, "head");
      if (variant === "C-meta")
        put(
          s,
          { format: 1, epoch: "e", id, tab: "A", state: "committed", outcome: "ok", rev: next.rev },
          "intent:" + id
        );
    });
  };
  const one = {
    base: async (db, id) => commit(db, id, () => ({})),
    A: async (db, id) => {
      globalThis.sessionStorage.setItem("op", id);
      await commit(db, id, () => ({}));
      globalThis.sessionStorage.removeItem("op");
    },
    B: async (db, id) => commit(db, id, h => ({ receipts: [...(h.receipts ?? []), { id, outcome: "ok" }].slice(-8) })),
    "C-head": async (db, id) => {
      stat.tx++;
      await tx(db, async s => {
        const head = await get(s, "head");
        put(s, { ...head, pending: { id } }, "head"); // the whole head is rewritten just to carry the id
      });
      await commit(db, id, () => ({ pending: null }));
    },
    "C-meta": async (db, id) => {
      stat.tx++;
      await tx(db, s => put(s, { format: 1, epoch: "e", id, tab: "A", state: "pending" }, "intent:" + id));
      await commit(db, id, () => ({}));
    },
    "C-meta+cleanup": async (db, id) => {
      await one["C-meta"](db, id);
      stat.tx++;
      await tx(db, s => s.delete("intent:" + id));
    },
  };
  return (async () => {
    const db = await open();
    await tx(db, async s => {
      if ((await get(s, "head")) === undefined)
        s.put({ format: 1, epoch: "e", rev: { n: 0, tab: "" }, keys: Object.keys(raw), raw, receipt: null }, "head");
    });
    const times = [];
    const start = performance.now();
    for (let i = 0; i < ops; i++) {
      const t0 = performance.now();
      await one[variant](db, `${name}-${i}`);
      times.push(performance.now() - t0);
    }
    const total = performance.now() - start;
    times.sort((a, b) => a - b);
    db.close();
    return { stat, total, p50: times[Math.floor(ops * 0.5)], p95: times[Math.floor(ops * 0.95)] };
  })();
}

const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(resolve(import.meta.dirname, ".."));
const results = {};
try {
  const context = await browser.newContext();
  const page = async () => {
    const p = await context.newPage();
    await p.route("**/poc.html", r => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await p.goto(server.origin + "/poc.html");
    return p;
  };
  const variants = ["base", "A", "B", "C-head", "C-meta", "C-meta+cleanup"];
  for (const [label, games] of [
    ["small", 2],
    ["heavy", 60],
  ]) {
    const raw = profile(games);
    const headBytes = JSON.stringify(raw).length;
    const p = await page();
    for (const variant of variants) {
      const r = await p.evaluate(`(${inPage})(${JSON.stringify({ raw, ops, variant, name: `${label}-${variant}` })})`);
      results[`${label}/${variant}`] = {
        headBytes,
        txPerOp: r.stat.tx / ops,
        bytesPerOp: Math.round(r.stat.bytes / ops),
        p50: +r.p50.toFixed(2),
        p95: +r.p95.toFixed(2),
      };
    }
    // two documents hammer one database at once: total wall time for 2 x ops operations
    for (const variant of ["base", "C-head", "C-meta"]) {
      const [x, y] = await Promise.all([await page(), await page()]).then(async ([a, b]) => [a, b]);
      const name = `${label}-multi-${variant}`;
      const started = Date.now();
      await x.evaluate(`(${inPage})(${JSON.stringify({ raw, ops: 1, variant: "base", name })})`);
      const [r1, r2] = await Promise.all(
        [x, y].map(pg =>
          pg
            .evaluate(`(${inPage})(${JSON.stringify({ raw, ops: Math.round(ops / 2), variant, name })})`)
            .catch(e => ({ error: String(e) }))
        )
      );
      results[`${label}/two-tabs/${variant}`] = {
        wallMs: Date.now() - started,
        note: r1.error || r2.error ? "seed conflict" : "ok",
      };
    }
    await p.close();
  }
} finally {
  results.closeErrors = (await closeAll([browser, server])).map(String);
}
console.log(JSON.stringify(results, null, 1));
