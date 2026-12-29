// UI 기준선 측정(docs/UI_ARCHITECTURE_BLUEPRINT.md §11.1). 제품 코드를 바꾸지 않고 배포본을 실제 Chromium으로 열어
// 같은 퍼즐(보통 4242)·같은 설정·같은 viewport에서 노출 수·보드 좌표·넘침을 잰다. UI-03~06이 같은 조건으로 다시 돌려 비교한다.
//   node tools/ui-baseline.mjs [--out docs/ui-baseline] [--shots | --shots-all] [--only 390x844t,1280x800] [--part base,results,screens]
//   --shots: 대표 화면 PNG · --shots-all: 잰 화면 모두 · --only·--part: 고른 viewport·구간만(고치는 동안 빠르게 볼 때)
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "./build.mjs";
import { createGame, serializeGame } from "../js/core/game.js";
import { generatePuzzle } from "../js/core/generator.js";
import { dailyPuzzle } from "../js/core/daily.js";
import { createPractice, practiceScene } from "../js/core/practice.js";
import { newSession } from "../js/core/quiz-session.js";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { homeTab, openHomeRow, openSettings } from "../tests/browser/helpers/app.mjs";

const args = process.argv.slice(2);
const outDir = path.resolve(args.includes("--out") ? args[args.indexOf("--out") + 1] : "docs/ui-baseline");
const shotsAll = args.includes("--shots-all");
const shots = shotsAll || args.includes("--shots");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const onlyParts = args.includes("--part") ? args[args.indexOf("--part") + 1].split(",") : null;
const SEED = 4242;

const VIEWPORTS = [
  { id: "1280x800", width: 1280, height: 800 },
  { id: "1280x720", width: 1280, height: 720 },
  { id: "820x1180", width: 820, height: 1180 },
  { id: "680x900", width: 680, height: 900 },
  { id: "390x844t", width: 390, height: 844, touch: true },
  { id: "320x568t", width: 320, height: 568, touch: true },
  { id: "844x390t", width: 844, height: 390, touch: true },
].filter(vp => !only || only.includes(vp.id));

// ---- UI-05: 채워 둔 목록과 출처별 결과(날짜는 고정값 — 화면 글 길이를 같게 한다) ----
const PRACTICE = "hidden-single";
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 3);
/** 앞에서부터 n칸을 정답으로 채운 판 */
const filled = (seed, difficulty, id, n, extra = {}, patch = {}) => {
  const g = createGame(seed, difficulty, extra);
  g.attemptId = id;
  let left = n;
  for (let i = 0; i < 81 && left > 0; i++) {
    if (g.puzzle[i]) continue;
    g.board[i] = g.solution[i];
    left--;
  }
  return Object.assign(g, { elapsed: 60_000 + n * 11_000 }, patch);
};
const LEVELS = /** @type {const} */ (["easy", "medium", "hard", "expert", "intro", "medium-plus"]);
const library = Array.from({ length: 12 }, (_, i) =>
  serializeGame(
    filled(100 + i * 37, LEVELS[i % 6], `lib-${i}`, 3 + i * 2, {}, { lastPlayedAt: NOW - i * DAY, pinned: i === 4 })
  )
);
const summary = i => {
  const g = createGame(500 + i * 13, LEVELS[i % 6]);
  return {
    attemptId: `his-${i}`,
    puzzleKey: `#puzzle=${g.difficulty}-${g.seed}`,
    puzzle: g.puzzle.join(""),
    difficulty: g.difficulty,
    seed: g.seed,
    daily: null,
    custom: false,
    rating: null,
    elapsed: 300_000 + i * 21_000,
    mistakes: i % 4,
    hints: i % 3,
    completedAt: NOW - (14 - i) * DAY,
  };
};
const historyItems = Array.from({ length: 14 }, (_, i) => summary(i));
const favorite = i => {
  const { attemptId: _attempt, elapsed: _elapsed, mistakes: _m, hints: _h, completedAt, ...original } = historyItems[i];
  return { ...original, savedAt: completedAt };
};
const levelRecord = wins => ({
  best: 312_000,
  cleanBest: 341_000,
  wins,
  cleanWins: wins - 1,
  perfectWins: 1,
  totalMs: 400_000 * wins,
  timed: wins,
});
const quizRound = (() => {
  const s = newSession("base5", "basic", 777);
  return { ...s, picks: s.picks.map(p => ({ ...p, technique: PRACTICE })) };
})();
const SCREEN_STORAGE = {
  "sudoku.current": serializeGame(filled(SEED, "medium", "cur", 12, {}, { lastPlayedAt: NOW + DAY })),
  "sudoku.library": library,
  "sudoku.history": { v: 1, items: historyItems },
  "sudoku.favorites": { v: 1, items: [favorite(3), favorite(7), favorite(11)] },
  "sudoku.records": {
    levels: { easy: levelRecord(6), medium: levelRecord(5), hard: levelRecord(3) },
    streak: { current: 4, best: 9 },
  },
  "sudoku.quiz": quizRound,
};
/** 마지막 한 칸만 남긴 판과 그 답 @returns {[string, Record<string, unknown>, [number, number][]]} */
const lastMove = (name, seed, difficulty, extra = {}, patch = {}, settings = undefined) => {
  const empty = createGame(seed, difficulty, extra).puzzle.filter(d => !d).length;
  const g = filled(seed, difficulty, `result-${seed}`, empty - 1, extra, { elapsed: 522_000, ...patch });
  const at = g.board.indexOf(0);
  return [
    name,
    { "sudoku.current": serializeGame(g), ...(settings ? { "sudoku.settings": settings } : {}) },
    [[at, g.solution[at]]],
  ];
};
const RESULT_CASES = (() => {
  const daily = new Date().toLocaleDateString("sv-SE");
  const p = dailyPuzzle(daily);
  const practice = createPractice(PRACTICE, 0);
  const fail = createGame(SEED, "medium");
  fail.attemptId = "result-fail";
  const wrong = fail.puzzle
    .flatMap((d, i) => (d ? [] : [i]))
    .slice(0, 3)
    .map(i => /** @type {[number, number]} */ ([i, (fail.solution[i] % 9) + 1]));
  return /** @type {[string, Record<string, unknown>, [number, number][]][]} */ ([
    lastMove("일반", 8, "expert-plus", {}, { mistakes: 1, hints: 2 }),
    lastMove("일일", p.seed, p.difficulty, { daily }),
    lastMove("직접입력", 31, "easy", { custom: true }),
    lastMove("클래식", 8, "hard-plus", {}, { mistakes: 2 }, { mistakes: "off", showMistakes: false, mistakeLimit: 0 }),
    [
      "연습",
      { [`sudoku.practice.${PRACTICE}`]: serializeGame(practice) },
      [practiceScene(practice).step.placements[0]],
    ],
    ["실패", { "sudoku.current": serializeGame(fail), "sudoku.settings": { mistakeLimit: 3 } }, wrong],
  ]);
})();

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-baseline-"));
const { outFile } = await build({ outFile: path.join(dir, "index.html") });
const html = fs.readFileSync(outFile, "utf8");
const server = http.createServer((_, res) =>
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html)
);
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}/index.html`;
const browser = await chromium.launch(launchOptions(chromium));

/** @param {typeof VIEWPORTS[number] & { scheme?: "light" | "dark", settings?: object, storage?: Record<string, unknown> }} vp storage: 미리 넣을 저장값 */
const openApp = async vp => {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    locale: "ko-KR",
    colorScheme: vp.scheme ?? "light",
    ...(vp.touch ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await ctx.newPage();
  const errors = /** @type {string[]} */ ([]);
  page.on("pageerror", e => errors.push(e.message));
  if (vp.settings)
    await page.addInitScript(s => {
      if (!sessionStorage.getItem("seeded")) {
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("sudoku.settings", JSON.stringify(s));
      }
    }, vp.settings);
  if (vp.storage)
    await page.addInitScript(data => {
      if (sessionStorage.getItem("stored")) return;
      sessionStorage.setItem("stored", "1");
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
    }, vp.storage);
  await page.goto(origin);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};

const openPuzzle = async (/** @type {import("playwright").Page} */ page) => {
  await page.locator("#open-difficulty").click();
  await page.locator('#open-difficulty-list [data-value="medium"]').click();
  await page.locator("#open-seed").fill(String(SEED));
  await page.locator("#open-seed-go").click();
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};

/** 눈에 보이고 누를 수 있는 조작 요소(판 칸 제외)를 영역별로 센다. */
const measureControls = (/** @type {import("playwright").Page} */ page, scope) =>
  page.evaluate(root => {
    const sel = "button, input, select, textarea, [role=button], [role=tab], [role=slider], a[href], summary";
    const shown = e => {
      if (e.closest("[hidden],[inert],.sr-only,.is-invisible")) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let p = e; p; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.visibility === "hidden" || cs.display === "none") return false;
      }
      return true;
    };
    const region = e =>
      e.closest(".app-header")
        ? "header"
        : e.closest("#hint-panel")
          ? "hint-panel"
          : e.closest("#digit-strip")
            ? "digit-strip"
            : e.closest("#pad")
              ? "pad"
              : e.closest("#play-controls")
                ? "play-controls"
                : e.closest("#mode-tools")
                  ? "mode-tools"
                  : e.closest("#color-strip")
                    ? "color-strip"
                    : e.closest("#edit-bar")
                      ? "edit-bar"
                      : e.closest("#hint-card")
                        ? "hint-card"
                        : e.closest("dialog")
                          ? `dialog#${e.closest("dialog").id}`
                          : e.closest("#menu > [id]")
                            ? e.closest("#menu > [id]").id
                            : e.closest(".home-top")
                              ? "home-top"
                              : "other";
    const rows = [...document.querySelector(root).querySelectorAll(sel)]
      .filter(e => !e.classList.contains("cell") && shown(e))
      .map(e => {
        const r = e.getBoundingClientRect();
        return {
          region: region(e),
          name: (e.getAttribute("aria-label") || e.textContent || e.getAttribute("placeholder") || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 36),
          below: r.bottom > innerHeight + 1,
          clipped: r.right > innerWidth + 1 || r.left < -1,
        };
      });
    /** @type {Record<string, number>} */
    const byRegion = {};
    for (const r of rows) byRegion[r.region] = (byRegion[r.region] ?? 0) + 1;
    return {
      total: rows.length,
      byRegion,
      belowFold: rows.filter(r => r.below).length,
      clipped: rows.filter(r => r.clipped).length,
      names: rows.map(r => `${r.region}:${r.name}`),
    };
  }, scope);

/** 문서 기준 판 좌표(스크롤 무관) */
const boardRect = (/** @type {import("playwright").Page} */ page) =>
  page.evaluate(() => {
    const r = document.querySelector("#board").getBoundingClientRect();
    return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10);
  });

const layoutOf = (/** @type {import("playwright").Page} */ page) =>
  page.evaluate(() => {
    const visible = id => {
      const e = document.getElementById(id);
      return Boolean(e && e.offsetParent && getComputedStyle(e).visibility !== "hidden");
    };
    return {
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight,
      overflowY: document.documentElement.scrollHeight - innerHeight,
      overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
      keyGuide: visible("key-guide"),
      pad: visible("pad"),
    };
  });

/** 결과 카드: 카드 안에서 스크롤해야 보이는 높이, 겹친 글·버튼 쌍, 화면 아래로 넘어간 높이 */
const measureCard = (/** @type {import("playwright").Page} */ page) =>
  page.evaluate(() => {
    const card = document.querySelector("#result-card");
    const items = [...card.querySelectorAll("p, button, .result-techniques > :not(.sr-only)")]
      .filter(e => getComputedStyle(e).visibility !== "hidden")
      .map(e => e.getBoundingClientRect())
      .filter(r => r.width && r.height);
    let overlaps = 0;
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
      }
    const r = card.getBoundingClientRect();
    return {
      hiddenHeight: card.scrollHeight - card.clientHeight,
      overlaps,
      card: [r.x, r.y, r.width, r.height].map(Math.round),
      nextBottom: Math.round(document.querySelector("#result-next").getBoundingClientRect().bottom - innerHeight),
    };
  });

/** 대화상자·전용 화면: 크기, 안쪽 스크롤(가장 긴 것), 넘치거나 잘린 요소 수, 스크롤 없이 온전히 보이는 목록 줄 수 */
const measureScreen = (/** @type {import("playwright").Page} */ page, scope) =>
  page.evaluate(root => {
    const dialog = document.querySelector(root);
    const box = dialog.getBoundingClientRect();
    const visible = e => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    const all = [...dialog.querySelectorAll("*")].filter(visible);
    const scrollers = all.filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY));
    const inside = e => {
      const r = e.getBoundingClientRect();
      const frame = scrollers.filter(s => s.contains(e)).map(s => s.getBoundingClientRect());
      return [box, ...frame].every(f => r.top >= f.top - 1 && r.bottom <= f.bottom + 1);
    };
    const wide = e => {
      const r = e.getBoundingClientRect();
      return r.right > Math.min(box.right, innerWidth) + 1 || r.left < Math.max(box.left, 0) - 1;
    };
    return {
      size: [box.width, box.height].map(Math.round),
      innerScroll: Math.max(0, ...scrollers.map(e => e.scrollHeight - e.clientHeight)),
      overflowX: scrollers.filter(e => e.scrollWidth > e.clientWidth + 1).length + all.filter(wide).length,
      cut: all.filter(
        e => e.matches(".btn, .menu-row, .segmented > button, .select") && e.scrollWidth > e.clientWidth + 1
      ).length,
      rows: all.filter(e => e.matches(".menu-row") && inside(e)).length,
    };
  }, scope);

const waitHint = (/** @type {import("playwright").Page} */ page) =>
  page.waitForFunction(() => {
    const card = document.querySelector("#hint-card");
    return (
      Boolean(card && !card.hasAttribute("hidden") && document.querySelector("#hint-chip")?.textContent?.trim()) &&
      !(document.querySelector("#hint-feedback")?.textContent ?? "").includes("찾는 중")
    );
  });

// 문서(docs/UI_ARCHITECTURE_HANDOFF.md)에 싣는 대표 화면만 저장한다
const REPRESENTATIVE = new Set([
  "home-1280x800",
  "home-390x844t",
  "game-1280x800",
  "game-1280x720",
  "game-820x1180",
  "game-390x844t",
  "game-844x390t",
  "game-320x568t",
  "hint-1280x800",
  "hint-390x844t",
  "tools-1280x800",
  "settings-1280x800",
  "records-1280x800",
  "library-1280x800",
  "quiz-390x844t",
  "result-1280x800",
  "result-844x390t",
  "game-1280x800-dark",
  "game-daily-1280x800",
  "game-practice-1280x800",
  "game-1280x800-pad-show",
  "save-failure-1280x800",
]);
const shot = async (/** @type {import("playwright").Page} */ page, name) => {
  if (!shots || !(shotsAll || REPRESENTATIVE.has(name))) return;
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

const result = /** @type {Record<string, any>} */ ({
  base: "UI-01 기준선",
  puzzle: `보통 #${SEED}`,
  browser: browser.version(),
  viewports: {},
});

/** 홈·게임·설정·완성까지(UI-01부터 같은 항목) @param {typeof VIEWPORTS[number]} vp @param {Record<string, any>} out */
const measureBase = async (vp, out) => {
  // 1) 홈 — 빈 프로필
  {
    const { ctx, page, errors } = await openApp(vp);
    out.home = { ...(await measureControls(page, "#menu")), ...(await layoutOf(page)) };
    out.headerHome = (await measureControls(page, ".app-header")).total;
    // 구역이 시작하는 문서 y(스크롤을 얼마나 내려야 보이는가)
    out.homeSectionTops = await page.evaluate(() =>
      Object.fromEntries(
        [
          ["탭", "#home-tabs"],
          ["새 게임", "#new-game-title"],
          ["난이도 목록", "#mode-list"],
          ["다른 퍼즐 열기", "#open-other-title"],
        ].map(([name, sel]) => [name, Math.round(document.querySelector(sel).getBoundingClientRect().top + scrollY)])
      )
    );
    await shot(page, `home-${vp.id}`);
    // 학습·기록 탭(UI-04): 한 번 눌러 바꾼 뒤의 제목 위치와 스크롤 길이
    for (const [tab, name, title] of [
      ["learn", "배우기", "#practice-title"],
      ["records", "기록", "#records-title"],
    ]) {
      await homeTab(page, tab);
      out.homeSectionTops[name] = await page
        .locator(title)
        .evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY));
      out[`home-${tab}`] = { ...(await measureControls(page, "#menu")), ...(await layoutOf(page)) };
      await shot(page, `home-${tab}-${vp.id}`);
    }
    await homeTab(page, "play");
    // 2) 게임 기본 상태
    await openPuzzle(page);
    out.game = { ...(await measureControls(page, "#app")), ...(await layoutOf(page)), board: await boardRect(page) };
    await shot(page, `game-${vp.id}`);
    // 3) 같은 작업 안의 상태 전환 — 판 문서 좌표가 얼마나 움직이는가
    const base = await boardRect(page);
    /** @type {Record<string, number[]>} */
    const moved = {};
    const step = async (name, fn) => {
      await fn();
      await page.waitForTimeout(60);
      const now = await boardRect(page);
      moved[name] = now.map((v, i) => Math.round((v - base[i]) * 10) / 10);
    };
    await step("칸 선택", () => page.locator('.cell[data-index="1"]').click());
    await step("숫자 입력", () => page.keyboard.press("3"));
    await step("메모 모드", () => page.keyboard.press("n"));
    await step("메모 입력", () => page.keyboard.press("4"));
    await step("메모 모드 해제", () => page.keyboard.press("n"));
    await step("색칠 켜기", () => page.keyboard.press("k"));
    await step("색칠 끄기", () => page.keyboard.press("k"));
    await step("후보 위치 켜기", () => page.keyboard.press("v"));
    await step("후보 위치 끄기", () => page.keyboard.press("v"));
    await step("다중 선택 도구", () => page.locator("#play-controls button", { hasText: "다중 선택" }).click());
    await step("행 선택", () => page.keyboard.press("r"));
    await step("힌트 열기", async () => {
      await page.keyboard.press("h");
      await waitHint(page);
    });
    out.hintOpen = { ...(await measureControls(page, "#app")), ...(await layoutOf(page)) };
    await shot(page, `hint-${vp.id}`);
    await step("힌트 닫기", () => page.keyboard.press("Escape"));
    out.boardMoved = moved;
    // 4) 풀이 도구 대화상자(IA-03)
    await page.keyboard.press("t");
    await page.locator("#play-tools[open]").waitFor();
    out.playTools = await measureControls(page, "#play-tools");
    out.playToolsOverflow = await page.evaluate(() => {
      const b = document.querySelector("#play-tools .dialog-body");
      return b ? b.scrollHeight - b.clientHeight : null;
    });
    await shot(page, `tools-${vp.id}`);
    await page.keyboard.press("Escape");
    // 4-1) "이 판" 대화상자(UI-03B)
    await page.locator("#open-game-menu").click();
    await page.locator("#game-menu[open]").waitFor();
    out.gameMenu = await measureControls(page, "#game-menu");
    out.gameMenuOverflow = await page.evaluate(() => {
      const b = document.querySelector("#game-menu .dialog-body");
      return b ? b.scrollHeight - b.clientHeight : null;
    });
    await shot(page, `menu-${vp.id}`);
    await page.keyboard.press("Escape");
    // 5) 설정·기록 (IA-06/07)
    out.settings = {};
    for (const section of ["play", "screen", "keys", "hint", "data"]) {
      await openSettings(page, section);
      out.settings[section] = {
        ...(await measureControls(page, "#settings")),
        fields: await page.locator("#settings .field-row:not(.key-row)").count(),
        // 몸통 안쪽 스크롤(보이지 않는 높이)
        overflow: await page.locator("#settings .dialog-body").evaluate(b => b.scrollHeight - b.clientHeight),
      };
      await shot(page, `settings-${section}-${vp.id}`);
      await page.keyboard.press("Escape");
    }
    out.errors = errors;
    await ctx.close();
  }
  // 6) 홈 — 진행 중인 판이 있을 때(이어서 하기 카드)
  {
    const { ctx, page } = await openApp(vp);
    await openPuzzle(page);
    await page.locator('.cell[data-index="1"]').click();
    await page.keyboard.press("3");
    await page.locator("#go-home").click();
    await page.locator("#continue-game").waitFor();
    out.homeContinue = { ...(await measureControls(page, "#menu")), ...(await layoutOf(page)) };
    // 기록·보관함·퀴즈 대화상자
    for (const id of ["open-records", "open-library", "open-history", "open-quiz"]) {
      await openHomeRow(page, `#${id}`);
      const dialogId = id.replace("open-", "");
      await page
        .locator(`#${dialogId}[open]`)
        .waitFor({ timeout: 4000 })
        .catch(() => {});
      out[`dialog-${dialogId}`] = await measureControls(page, `#${dialogId}`);
      await shot(page, `${dialogId}-${vp.id}`);
      await page.keyboard.press("Escape");
    }
    await ctx.close();
  }
  // 7) 결과 카드 — 정답을 모두 넣어 완성
  {
    const { ctx, page } = await openApp(vp);
    await openPuzzle(page);
    const { puzzle, solution } = generatePuzzle(SEED, "medium");
    for (let i = 0; i < 81; i++) {
      if (puzzle[i]) continue;
      await page.locator(`.cell[data-index="${i}"]`).click();
      await page.keyboard.press(String(solution[i]));
    }
    await page.locator("#result-card:not([hidden])").waitFor();
    out.result = { ...(await measureControls(page, "#result-card")), ...(await layoutOf(page)) };
    // 카드 안 스크롤(보이지 않는 높이)과 겹친 글·버튼 쌍
    out.resultCard = await page.evaluate(() => {
      const card = document.querySelector("#result-card");
      const items = [...card.querySelectorAll("p, button, .result-techniques > :not(.sr-only)")]
        .map(e => e.getBoundingClientRect())
        .filter(r => r.width && r.height);
      let overlaps = 0;
      for (let i = 0; i < items.length; i++)
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
        }
      return { hiddenHeight: card.scrollHeight - card.clientHeight, overlaps };
    });
    out.resultText = await page.evaluate(() =>
      document.querySelector("#result-card").innerText.replace(/\s+/g, " ").slice(0, 160)
    );
    await shot(page, `result-${vp.id}`);
    await ctx.close();
  }
};

/** 7-1) 결과 카드 — 출처별(UI-05). 마지막 한 칸을 남긴 판을 이어서 끝낸다 @type {typeof measureBase} */
const measureResults = async (vp, out) => {
  out.results = {};
  for (const [name, storage, last] of RESULT_CASES) {
    const { ctx, page } = await openApp({ ...vp, storage });
    if (name === "연습") {
      await openHomeRow(page, "#open-glossary");
      await page.locator("#technique-search").fill(PRACTICE);
      await page.locator(`#glossary [data-technique="${PRACTICE}"]`).click();
      await page.locator("#technique-practice").click();
    } else await page.locator("#continue-game").click();
    await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
    const before = await boardRect(page);
    for (const [at, digit] of last) {
      await page.locator(`#board .cell[data-index="${at}"]`).click();
      await page.keyboard.press(String(digit));
    }
    await page.locator("#result-card:not([hidden])").waitFor();
    await page.waitForTimeout(100);
    const measured = async () => ({
      ...(await measureControls(page, "#result-card")),
      ...(await measureCard(page)),
      board: (await boardRect(page)).map((v, i) => Math.round((v - before[i]) * 10) / 10),
      overflowX: (await layoutOf(page)).overflowX,
    });
    out.results[name] = await measured();
    await shot(page, `result-${name}-${vp.id}`);
    // "더 보기" 창이 있으면 그 창도 잰다
    const more = page.locator("#result-more");
    if (await more.isVisible()) {
      await more.click();
      await page.locator("#result-tools[open]").waitFor();
      out.results[`${name} 상세`] = await measureScreen(page, "#result-tools");
      await shot(page, `result-${name}-detail-${vp.id}`);
    }
    await ctx.close();
  }
};

/** 7-2) 목록·학습·기록 화면(UI-05) — 채워 둔 저장값으로 @type {typeof measureBase} */
const measureScreens = async (vp, out) => {
  {
    const { ctx, page, errors } = await openApp({ ...vp, storage: SCREEN_STORAGE });
    out.screens = {};
    const screen = async (name, scope) => {
      out.screens[name] = { ...(await measureControls(page, scope)), ...(await measureScreen(page, scope)) };
      await shot(page, `screen-${name}-${vp.id}`);
    };
    const closeAll = async () => {
      for (let i = 0; i < 4 && (await page.locator("dialog[open]").count()); i++) await page.keyboard.press("Escape");
    };
    for (const id of ["library", "history", "glossary", "course", "tutorial", "records", "calendar", "quiz"]) {
      await openHomeRow(page, `#open-${id}`);
      await page.locator(`#${id}[open]`).waitFor();
      if (id === "quiz") await page.locator("#quiz .quiz-option").first().waitFor();
      await screen(id, `#${id}`);
      // 항목 하나의 상세(목록·상세로 나눈 화면만)
      const detail = page.locator(`#${id} [data-detail]`);
      if (await detail.count()) {
        await detail.nth(1).click();
        await screen(`${id}-detail`, `#${id}`);
      }
      if (id === "history") {
        await closeAll();
        await openHomeRow(page, "#open-history");
        await page.locator('.dialog-tabs [data-value="favorites"]').click();
        await screen("favorites", "#history");
      }
      if (id === "glossary") {
        await page.locator("#glossary [data-technique]").nth(1).click();
        await page.locator("#technique .technique-example .board").waitFor();
        await screen("technique", "#technique");
      }
      if (id === "quiz") {
        await page.locator("#quiz .quiz-option").first().click();
        await screen("quiz-answered", "#quiz");
      }
      await closeAll();
    }
    out.screenErrors = errors;
    await ctx.close();
  }
};

/** 기준 화면(1280×800)에서만 보는 것 */
const measureExtras = async () => {
  // 8) 마우스 화면에서 숫자 패드 강제 표시(1280×800, 설정 "보이기")와 다크 테마
  {
    const { ctx, page } = await openApp({ ...VIEWPORTS[0], settings: { pad: "show" } });
    await openPuzzle(page);
    result.padShow1280 = {
      ...(await measureControls(page, "#app")),
      ...(await layoutOf(page)),
      board: await boardRect(page),
    };
    await shot(page, "game-1280x800-pad-show");
    await ctx.close();
  }
  {
    const { ctx, page } = await openApp({ ...VIEWPORTS[0], scheme: "dark" });
    await openPuzzle(page);
    await shot(page, "game-1280x800-dark");
    await ctx.close();
  }
  // 8-1) 오늘의 퍼즐과 해법 연습(도감 → 첫 해법 → 연습) 판 — 게임 화면의 출처별 차이
  for (const [name, enter] of /** @type {const} */ ([
    ["daily", page => page.locator("#daily-puzzle").click()],
    [
      "practice",
      async page => {
        await openHomeRow(page, "#open-glossary");
        await page.locator("#glossary [data-technique]").first().click();
        await page.locator("#technique-practice").click();
      },
    ],
  ])) {
    const { ctx, page } = await openApp(VIEWPORTS[0]);
    await enter(page);
    await page.locator('body[data-screen="play"]').waitFor();
    await page.locator(".board-wrap:not(.is-loading) .cell").first().waitFor();
    await page.waitForTimeout(300);
    result[`${name}1280`] = {
      ...(await measureControls(page, "#app")),
      ...(await layoutOf(page)),
      board: await boardRect(page),
    };
    await shot(page, `game-${name}-1280x800`);
    await ctx.close();
  }
  // 9) 저장 실패(IA-05 상태 표시줄 가설): setItem이 막힌 상태
  {
    const { ctx, page } = await openApp(VIEWPORTS[0]);
    await openPuzzle(page);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await page.locator('.cell[data-index="1"]').click();
    await page.keyboard.press("3");
    await page.waitForTimeout(400);
    result.saveFailure = await page.evaluate(() => {
      const b = document.getElementById("save-alert");
      return { visible: Boolean(b && !b.classList.contains("is-invisible")), text: b?.textContent?.trim() ?? "" };
    });
    await shot(page, "save-failure-1280x800");
    await ctx.close();
  }
};

const PARTS = { base: measureBase, results: measureResults, screens: measureScreens };

// 화면 크기와 구간끼리는 서로 기대지 않는다 → 코어 수만큼 함께 잰다(결과는 VIEWPORTS 순서로 적는다)
{
  const done = VIEWPORTS.map(() => /** @type {Record<string, any>} */ ({}));
  const queue = VIEWPORTS.flatMap((vp, i) =>
    Object.entries(PARTS).flatMap(([name, measure]) =>
      !onlyParts || onlyParts.includes(name) ? [{ vp, i, measure }] : []
    )
  );
  if (!onlyParts || onlyParts.includes("base")) queue.unshift({ vp: VIEWPORTS[0], i: 0, measure: measureExtras });
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job.measure(job.vp, done[job.i]);
  };
  await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, worker));
  VIEWPORTS.forEach((vp, i) => {
    const out = done[i];
    // 이름 목록은 기준 화면(1280×800)에서만 남긴다 — 나머지는 개수만으로 비교한다
    if (i)
      for (const v of [out, out.results ?? {}, out.screens ?? {}].flatMap(group => Object.values(group)))
        if (v && typeof v === "object" && "names" in v) delete v.names;
    result.viewports[vp.id] = out;
  });
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "baseline.json"), `${JSON.stringify(result, null, 2)}\n`);
await browser.close();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`기준선 저장: ${path.relative(process.cwd(), path.join(outDir, "baseline.json"))}`);
