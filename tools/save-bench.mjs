// SAVE-01B1 측정 도구: 독립 IndexedDB 권위(js/app/save-authority.js)의 head 크기·쓰기량·지연을 실제 Chromium에서 잰다.
// 제품 경로·CI와 무관하다. 실행: node tools/save-bench.mjs [반복 수, 기본 60] — 결과 JSON을 표준 출력에 쓴다.
// 프로필은 실제 직렬화 함수로 만든다(진행한 판·메모·되돌리기 기록 포함). 측정치는 이 호스트·이 표본의 값이며 상한 증명이 아니다.
import { resolve } from "node:path";
import { chromium } from "playwright";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer, closeAll } from "../tests/helpers/source-server.mjs";
import { KEYS } from "../js/app/storage.js";
import { createGame, place, fillNotes, serializeGame } from "../js/core/game.js";
import { originalOf, summarizeAttempt, HISTORY_KEEP, FAVORITES_KEEP } from "../js/core/ledger.js";
import { ATTEMPTS_KEEP } from "../js/app/attempt.js";
import { UNREADABLE_KEEP } from "../js/app/store.js";
import { practiceKey } from "../js/app/practice-slots.js";
import { ALL_TECHNIQUES } from "../js/core/logic/extended.js";

const runs = Number(process.argv[2] ?? 60);
const levels = ["easy", "medium", "hard"];

/** A played game: notes filled, then about half of the empty cells placed, which grows the undo log. */
const played = i => {
  const g = Object.assign(createGame(1000 + (i % 24), levels[i % 3]), { attemptId: "bench-" + i });
  fillNotes(g);
  let moves = 0;
  for (let c = 0; c < 81 && moves < 25; c++) {
    if (g.board[c] === 0) {
      place(g, c, g.solution[c]);
      moves++;
    }
  }
  return g;
};

const profiles = {
  // The SAVE-01A fixture: two fresh games.
  small: () => {
    const games = [0, 1].map(played);
    return {
      [KEYS.current]: JSON.stringify(serializeGame(games[0])),
      [KEYS.library]: JSON.stringify(games.map(serializeGame)),
    };
  },
  // Every capped key at its cap, a played current, 60 library games, a slot per technique and 20 large corrupt texts.
  heavy: () => capped(60),
  // The library has no cap: the same profile with 400 kept games shows how cost scales with it.
  huge: () => capped(400),
};

/** Every capped key at its cap plus `kept` library games. @param {number} kept */
function capped(kept) {
  const games = Array.from({ length: kept }, (_, i) => played(i));
  const raw = {
    [KEYS.current]: JSON.stringify(serializeGame(games[0])),
    [KEYS.library]: JSON.stringify(games.map(serializeGame)),
    [KEYS.attempts]: JSON.stringify({ done: Array.from({ length: ATTEMPTS_KEEP }, (_, i) => "done-" + i) }),
    [KEYS.history]: JSON.stringify({
      v: 1,
      items: Array.from({ length: HISTORY_KEEP }, (_, i) => ({
        ...summarizeAttempt(games[i % games.length], "p" + i, 1_700_000_000_000 + i),
        attemptId: "h-" + i,
      })),
    }),
    [KEYS.favorites]: JSON.stringify({
      v: 1,
      items: Array.from({ length: FAVORITES_KEEP }, (_, i) => ({
        ...originalOf(games[i % games.length], "f" + i),
        savedAt: i,
      })),
    }),
    [KEYS.unreadable]: JSON.stringify(
      Array.from({ length: UNREADABLE_KEEP }, (_, i) => ({
        key: KEYS.current,
        reason: "json",
        text: "x".repeat(8192) + i,
      }))
    ),
    [KEYS.settings]: JSON.stringify({ theme: "dark" }),
  };
  for (const t of ALL_TECHNIQUES)
    raw[practiceKey(t.id)] = JSON.stringify({ ...serializeGame(games[1]), practiced: true });
  return raw;
}

const utf8 = text => Buffer.byteLength(text, "utf8");
const browser = await chromium.launch(launchOptions(chromium));
const server = await startSourceServer(resolve(import.meta.dirname, ".."));
const out = { runs, chromium: browser.version(), profiles: {} };
try {
  for (const [label, build] of Object.entries(profiles)) {
    const raw = build();
    const keys = Object.entries(raw).map(([key, text]) => [key, utf8(text)]);
    const headBytes = utf8(JSON.stringify(raw));
    const result = {
      keys: keys.length,
      headBytes,
      currentBytes: utf8(raw[KEYS.current]),
      largest: keys.sort((a, b) => b[1] - a[1]).slice(0, 4),
    };
    for (const durability of ["strict", "relaxed"]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route("**/save-bench.html", route =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><title>bench</title>" })
      );
      await page.goto(server.origin + "/save-bench.html");
      result[durability] = await page.evaluate(
        async ([raw, runs, durability, current]) => {
          const { openAuthority } = await import("/js/app/save-authority.js");
          const stats = list => {
            const s = [...list].sort((a, b) => a - b);
            const at = q => s[Math.min(s.length - 1, Math.floor(q * s.length))];
            return { p50: +at(0.5).toFixed(2), p95: +at(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2) };
          };
          const time = async job => {
            const t = performance.now();
            await job();
            return performance.now() - t;
          };
          const before = (await navigator.storage.estimate()).usage;
          let db;
          const seed = await time(async () => {
            db = await openAuthority({ name: "bench", epoch: "bench", tab: "A", initial: raw, durability });
          });
          const reopen = await time(async () =>
            (await openAuthority({ name: "bench", epoch: "bench", tab: "B" })).close()
          );
          const read = [],
            write = [],
            noop = [],
            legacy = [];
          const original = raw[current];
          for (let i = 0; i < runs; i++) {
            read.push(await time(() => db.refresh()));
            // One cell's worth of change: the whole head is still rewritten.
            const next = JSON.parse(original);
            next.elapsed = i + 1;
            write.push(await time(() => db.operation(() => ({ writes: { [current]: next } })).run()));
            noop.push(await time(() => db.operation(() => ({ writes: { [current]: next } })).run()));
            // The legacy single-key path writes the slot and the revision.
            legacy.push(
              await time(async () => {
                globalThis.localStorage.setItem(current, JSON.stringify(next));
                globalThis.localStorage.setItem("sudoku.rev", JSON.stringify({ n: i + 2, tab: "A" }));
              })
            );
          }
          const after = (await navigator.storage.estimate()).usage;
          db.close();
          return {
            seedMs: +seed.toFixed(2),
            reopenMs: +reopen.toFixed(2),
            refresh: stats(read),
            write: stats(write),
            noop: stats(noop),
            legacyWrite: stats(legacy),
            usageBefore: before,
            usageAfter: after,
          };
        },
        [raw, runs, durability, KEYS.current]
      );
      await context.close();
    }
    out.profiles[label] = result;
  }
} finally {
  out.closeErrors = (await closeAll([browser, server])).map(String);
}
console.log(JSON.stringify(out, null, 2));
