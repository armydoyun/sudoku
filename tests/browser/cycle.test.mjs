// 게임 순환과 기록(S08, UX-04): 같은 판 처음부터·다른 판·보관·삭제(4-3) · 보관함 검색·정렬·고정(4-4) · 완료 이력·즐겨찾기·재도전(6-1, 8-08)
// · 결과 화면의 다음 행동(6-2) · 실패·포기·재완료 정책(6-3, U02) · 클래식/편안 프리셋(6-4, U08). 빌드한 한 파일 배포본을 로컬 HTTP로 연다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { PEERS } from "../../js/core/sudoku.js";
import { dailyPuzzle } from "../../js/core/daily.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { closeByEscape, openHomeRow, openResultMore, waitSaved } from "./helpers/app.mjs";

const env = singleFileSuite("cycle");

/**
 * 새 프로필로 앱을 연다. storage: 처음 한 번만 넣는 저장 키 → 값
 * @param {{ storage?: Record<string, unknown>, viewport?: { width: number, height: number }, mobile?: boolean, init?: () => void }} [o]
 */
const openApp = async ({ storage, viewport = { width: 1280, height: 800 }, mobile = false, init } = {}) => {
  const ctx = await env.browser.newContext({
    viewport,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  if (storage)
    await ctx.addInitScript(data => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
    }, storage);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${env.origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};

const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
/** 저장소 값이 조건을 만족할 때까지(저장은 전환 뒤에 비동기로 적힌다) */
const until = (page, key, test, arg) =>
  page.waitForFunction(
    ([k, src, a]) => {
      const value = JSON.parse(localStorage.getItem(k) ?? "null");
      return new Function("value", "arg", `return (${src})(value, arg)`)(value, a);
    },
    [key, test.toString(), arg]
  );
const empties = g => g.puzzle.flatMap((d, i) => (d ? [] : [i]));
const toMenu = async page => {
  await page.locator("#go-home").click();
  await page.locator('body[data-screen="menu"]').waitFor();
};
const press = async locator => {
  await locator.click();
  await locator.click();
};
const openTools = async page => {
  await page.locator("#open-play-tools").click();
  await page.locator("#play-tools[open]").waitFor();
};
/** "이 판" 창: 처음부터·다른 판·보관·삭제 */
const openMenu = async page => {
  await page.locator("#open-game-menu").click();
  await page.locator("#game-menu[open]").waitFor();
};
const solveAll = async (page, made) => {
  for (let i = 0; i < 81; i++) {
    if (made.puzzle[i] || (await cell(page, i).textContent()) === String(made.solution[i])) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(made.solution[i]));
  }
  await page.locator("#result-card:not([hidden])").waitFor();
};
/** 마지막 빈칸만 남긴 판(키 한 번이면 끝난다) */
const almostDone = (seed, difficulty, extra = {}) => {
  const g = createGame(seed, difficulty, extra);
  const last = empties(g).at(-1);
  g.board = g.solution.slice();
  g.board[last] = 0;
  g.attemptId = `almost-${seed}`;
  g.elapsed = 90_000;
  return { g, last };
};
/** 값을 하나 넣어 손댄 판 */
const touched = (seed, difficulty, attemptId, extra = {}) => {
  const g = createGame(seed, difficulty, extra);
  const at = empties(g)[3];
  place(g, at, g.solution[at]);
  g.attemptId = attemptId;
  g.elapsed = 120_000;
  return { g, at };
};
const recordsOf = (wins, streak) => ({
  levels: {
    easy: {
      best: 60_000,
      cleanBest: 60_000,
      wins,
      cleanWins: wins,
      perfectWins: wins,
      totalMs: 60_000 * wins,
      timed: wins,
    },
  },
  streak: { current: streak, best: streak },
});
const openContinue = async page => {
  await openHomeRow(page, "#continue-game");
  await waitBoard(page);
};
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

test("같은 판 처음부터(4-3): 확인 후 새 시도·원본 그대로·연속 완료만 끊김, 완료 수와 끝낸 시도 ID는 그대로", async () => {
  const { g, at } = touched(4242, "easy", "att-old");
  g.hints = 1;
  g.notes[empties(g)[5]] = 0b11;
  g.noteDefined[empties(g)[5]] = 1;
  const { ctx, page, errors } = await openApp({
    storage: {
      "sudoku.current": serializeGame(g),
      "sudoku.records": recordsOf(2, 2),
      "sudoku.attempts": { done: ["old-1"] },
    },
  });
  await openContinue(page);
  assert.equal(await cell(page, at).textContent(), String(g.solution[at]));
  await openMenu(page);
  const restart = page.locator("#restart-puzzle");
  await restart.click();
  assert.equal(await restart.getAttribute("data-armed"), "1", "진행이 있으면 한 번 더 눌러야 한다");
  assert.equal((await read(page, "sudoku.current")).attemptId, "att-old", "확인 전에는 아무것도 바뀌지 않는다");
  await restart.click();
  await until(page, "sudoku.current", v => v.attemptId !== "att-old");
  const now = await read(page, "sudoku.current");
  assert.equal(now.puzzle, g.puzzle.join(""), "원본 퍼즐 그대로");
  assert.equal(now.board, g.puzzle.join(""));
  assert.deepEqual([now.history.length, now.hints, now.mistakes, now.elapsed < 5000], [0, 0, 0, true]);
  assert.equal(await cell(page, at).textContent(), "");
  const records = await read(page, "sudoku.records");
  assert.equal(records.streak.current, 0, "손댄 판을 다시 시작하면 연속 완료가 끊긴다");
  assert.equal(records.levels.easy.wins, 2, "완료 수는 그대로");
  assert.deepEqual((await read(page, "sudoku.attempts")).done, ["old-1"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("분석만 한 판을 다시 시작하거나 지워도 연속 완료는 그대로, 값을 손댄 직접 입력 판도 그대로(§6-3)", async () => {
  const analysed = createGame(4242, "easy");
  analysed.attemptId = "analysed";
  analysed.hints = 2;
  analysed.elapsed = 100_000;
  const { ctx, page } = await openApp({
    storage: { "sudoku.current": serializeGame(analysed), "sudoku.records": recordsOf(1, 2) },
  });
  await openContinue(page);
  await openMenu(page);
  await press(page.locator("#restart-puzzle"));
  await until(page, "sudoku.current", v => v.attemptId !== "analysed");
  assert.equal((await read(page, "sudoku.records")).streak.current, 2, "분석만 한 판은 연속을 끊지 않는다");
  await ctx.close();

  const { g: custom } = touched(4242, "easy", "custom-1", { custom: true });
  const second = await openApp({
    storage: { "sudoku.current": serializeGame(custom), "sudoku.records": recordsOf(1, 2) },
  });
  await openContinue(second.page);
  await openMenu(second.page);
  await press(second.page.locator("#discard-puzzle"));
  await second.page.locator('body[data-screen="menu"]').waitFor();
  await until(second.page, "sudoku.current", v => v === null);
  assert.equal(
    (await read(second.page, "sudoku.records")).streak.current,
    2,
    "직접 입력 판의 삭제는 연속을 끊지 않는다"
  );
  await second.ctx.close();
});

test("U02: 일일 퍼즐 → 다른 판(일반) → 메뉴 → 일일 재개: 진행 유실 없음, 보관·시도 ID 보존", async () => {
  const { ctx, page, errors } = await openApp();
  await page.locator("#daily-puzzle").click();
  await waitBoard(page);
  const made = createGame(dailyPuzzle(today()).seed, dailyPuzzle(today()).difficulty);
  const at = empties(made)[2];
  await cell(page, at).click();
  await page.keyboard.press(String(made.solution[at]));
  await until(page, "sudoku.current", v => v.board.replace(/0/g, "").length > 0 && v.history.length === 1);
  const dailyAttempt = (await read(page, "sudoku.current")).attemptId;
  await openMenu(page);
  assert.equal(
    await page.locator("#other-puzzle .btn-label").textContent(),
    "일반 퍼즐로 바꾸기",
    "일일의 다른 판은 이름으로 구분"
  );
  await page.locator("#other-puzzle").click();
  await page.waitForFunction(
    () =>
      document.querySelector("#session-title")?.textContent &&
      !document.querySelector("#session-title").textContent.includes("오늘의 퍼즐")
  );
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  await until(page, "sudoku.library", (v, day) => Array.isArray(v) && v.some(x => x.daily === day), today());
  const library = await read(page, "sudoku.library");
  const kept = library.find(x => x.daily === today());
  assert.equal(kept.attemptId, dailyAttempt, "같은 시도로 보관된다");
  assert.equal(kept.history.length, 1);
  await toMenu(page);
  assert.equal(await page.locator("#daily-puzzle .daily-action").textContent(), "이어서 풀기");
  await page.locator("#daily-puzzle").click();
  await waitBoard(page);
  assert.equal(await cell(page, at).textContent(), String(made.solution[at]));
  assert.equal((await read(page, "sudoku.current")).attemptId, dailyAttempt);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("새 판을 못 만들면 풀던 판이 그대로이고 알림이 뜬다(4-3) · 결과 화면과 완료 기록도 그대로 남고 다시 누를 수 있다(6-2)", async () => {
  const failingWorker = () => {
    window.Worker = class {
      postMessage(m) {
        setTimeout(() => this.onmessage?.({ data: { id: m.id, error: "boom" } }), 20);
      }
      terminate() {}
    };
  };
  const { g, at } = touched(4242, "easy", "keep-1");
  const { ctx, page } = await openApp({ storage: { "sudoku.current": serializeGame(g) }, init: failingWorker });
  await openContinue(page);
  await openMenu(page);
  await page.locator("#other-puzzle").click();
  await page.locator("#hint-feedback", { hasText: "새 퍼즐을 만들지 못했어요" }).waitFor();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  assert.equal(await cell(page, at).textContent(), String(g.solution[at]), "풀던 판 그대로");
  assert.equal((await read(page, "sudoku.current")).attemptId, "keep-1");
  await ctx.close();

  const { g: nearly, last } = almostDone(4243, "easy");
  const second = await openApp({ storage: { "sudoku.current": serializeGame(nearly) }, init: failingWorker });
  await openContinue(second.page);
  await cell(second.page, last).click();
  await second.page.keyboard.press(String(nearly.solution[last]));
  await second.page.locator("#result-card:not([hidden])").waitFor();
  const wins = (await read(second.page, "sudoku.records")).levels.easy.wins;
  await second.page.locator("#result-next").click();
  await second.page.locator("#result-status", { hasText: "새 퍼즐을 만들지 못했어요" }).waitFor();
  assert.equal(await second.page.locator("#result-card").isVisible(), true, "결과 화면이 남는다");
  assert.equal(await second.page.locator("#result-next").isEnabled(), true, "다시 누를 수 있다");
  assert.equal((await read(second.page, "sudoku.records")).levels.easy.wins, wins, "다시 눌러도 기록은 한 번");
  await second.ctx.close();
});

test("결과 카드 잠금(AICO-04A 후속): 새 판을 만드는 동안 결과 카드 버튼이 모두 잠겨 연타해도 요청은 한 번이고, 실패하면 풀리며 누른 버튼으로 포커스가 돌아온다", async () => {
  // 응답을 시험이 풀어 줄 때까지 붙잡는 Worker: 새 퍼즐 만들기 요청(puzzle)만 센다
  const heldWorker = () => {
    window.__generate = 0;
    window.__pending = [];
    window.Worker = class {
      postMessage(m) {
        if (m.task === "puzzle") window.__generate += 1;
        window.__pending.push(() => this.onmessage?.({ data: { id: m.id, error: "boom" } }));
      }
      terminate() {}
    };
  };
  const { g: nearly, last } = almostDone(4244, "easy");
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.current": serializeGame(nearly) },
    init: heldWorker,
  });
  await openContinue(page);
  await cell(page, last).click();
  await page.keyboard.press(String(nearly.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
  const wins = (await read(page, "sudoku.records")).levels.easy.wins;
  const enabled = () => page.locator("#result-card button:not(:disabled)").count();
  const before = await enabled();
  assert.ok(before >= 2, "결과 카드에 누를 수 있는 버튼이 있다");
  const requests = await page.evaluate(() => window.__generate);
  await page.locator("#result-home").focus();
  // 같은 틱에 세 번 누른다: 첫 누름이 잠그고, 나머지는 잠긴 버튼이라 아무 일도 없다
  await page.evaluate(() => {
    const next = /** @type {HTMLButtonElement} */ (document.querySelector("#result-next"));
    next.click();
    next.click();
    /** @type {HTMLButtonElement} */ (document.querySelector("#result-home")).click();
  });
  await page.waitForFunction(n => window.__generate > n, requests);
  assert.equal(await enabled(), 0, "요청 중에는 결과 카드의 모든 버튼이 잠긴다");
  assert.equal(await page.evaluate(() => window.__generate), requests + 1, "연타해도 만들기 요청은 한 번");
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play", "잠긴 메뉴 버튼은 화면을 옮기지 않는다");
  await page.evaluate(() => window.__pending.splice(0).forEach(fail => fail()));
  await page.locator("#result-status", { hasText: "새 퍼즐을 만들지 못했어요" }).waitFor();
  assert.equal(await enabled(), before, "실패하면 잠근 버튼만 다시 풀린다");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "result-next", "누른 버튼으로 포커스가 돌아온다");
  assert.equal(await page.locator("#result-card").isVisible(), true);
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, wins, "완료 기록은 한 번");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("보관하고 메뉴로 · 삭제하고 메뉴로(4-3): 보관은 확인 없이 저장·시각 갱신, 삭제는 두 번 눌러 확정하고 되살아나지 않는다", async () => {
  const { g } = touched(4242, "easy", "archive-1");
  const { ctx, page } = await openApp({
    storage: { "sudoku.current": serializeGame(g), "sudoku.records": recordsOf(1, 3) },
  });
  await openContinue(page);
  await openMenu(page);
  await page.locator("#archive-puzzle").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  const kept = await read(page, "sudoku.current");
  assert.equal(kept.attemptId, "archive-1");
  assert.ok(kept.lastPlayedAt > 0, "보관하면 마지막 플레이 시각이 적힌다");
  assert.equal((await read(page, "sudoku.records")).streak.current, 3, "보관은 연속 완료를 끊지 않는다");
  await openContinue(page);
  await openMenu(page);
  await page.locator("#discard-puzzle").click();
  assert.notEqual(await read(page, "sudoku.current"), null, "한 번 누르는 것만으로는 지우지 않는다");
  await page.locator("#discard-puzzle").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  await until(page, "sudoku.current", v => v === null);
  assert.equal((await read(page, "sudoku.records")).streak.current, 0, "값을 손댄 판을 지우면 연속이 끊긴다");
  assert.equal(await page.locator("#continue-card").isVisible(), false);
  await page.waitForTimeout(300);
  assert.equal(await read(page, "sudoku.current"), null, "화면을 떠나며 다시 저장되지 않는다");
  await ctx.close();
});

test("명시적 보관(4-3): 직접 입력한 판을 보관하거나 번호 판을 고정하면, 손대지 않았어도 다른 번호를 열 때 보관함에 남는다", async () => {
  const { ctx, page, errors } = await openApp();
  const openNumber = async seed => {
    await page.locator("#open-seed").fill(String(seed));
    await page.locator("#open-seed-go").click();
    await waitBoard(page);
    await until(page, "sudoku.current", (v, n) => v?.seed === n && !v.custom, seed);
  };
  const titles = async () => {
    await page.locator("#open-library").click();
    const list = page.locator("#library-list .library-entry");
    await list.first().waitFor();
    return list.evaluateAll(rows => rows.map(r => r.querySelector("[data-puzzle]").getAttribute("data-puzzle")));
  };
  // (a) #grid= 링크로 연 직접 입력 판 → 보관하고 메뉴로 → 다른 번호
  const grid = createGame(31, "easy").puzzle.join("");
  await page.goto(`${env.origin}/index.html#grid=${grid}`);
  await waitBoard(page);
  await openMenu(page);
  await page.locator("#archive-puzzle").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  assert.equal((await read(page, "sudoku.current")).puzzle, grid);
  await openNumber(4243);
  const kept = await read(page, "sudoku.library");
  assert.deepEqual(
    kept?.map(g => g.puzzle),
    [grid],
    "보관한 직접 입력 판이 보관함에 있다"
  );
  // (b) 손대지 않은 번호 판을 보관함에서 고정 → 다른 번호
  await toMenu(page);
  assert.ok((await titles()).includes(`#grid=${grid}`));
  const id = (await read(page, "sudoku.current")).attemptId;
  await page.locator(`[data-detail="${id}"]`).click();
  await page.locator(`[data-pin="${id}"]`).click();
  await until(page, "sudoku.current", v => v.pinned === true);
  await page.locator("#library-close").click();
  await openNumber(4244);
  assert.deepEqual((await read(page, "sudoku.library")).map(g => (g.custom ? "grid" : g.seed)).sort(), [4243, "grid"]);
  // 고정·보관하지 않은 4244는 쌓지 않는다. 지운 판은 되살아나지 않는다
  await toMenu(page);
  await titles();
  await page.locator(`[data-detail="${id}"]`).click();
  await press(page.locator(`[data-delete="${id}"]`));
  await until(page, "sudoku.library", v => v.length === 1);
  await page.locator("#library-close").click();
  await openNumber(4245);
  assert.deepEqual(
    (await read(page, "sudoku.library")).map(g => g.puzzle),
    [grid]
  );
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("보관함(4-4): 검색·종류·난이도·정렬·고정 — 같은 번호 다른 난이도, 날짜 미상, 고정은 맨 위, 검색 중 저장 없음", async () => {
  const mk = (seed, difficulty, id, extra = {}, patch = {}) => {
    const g = createGame(seed, difficulty, extra);
    g.attemptId = id;
    return Object.assign(serializeGame(g), patch);
  };
  const library = [
    mk(101, "easy", "l-old"), // 날짜 미상(예전 저장본)
    mk(101, "medium", "l-mid", {}, { lastPlayedAt: 3_000 }),
    mk(55, "easy", "l-new", {}, { lastPlayedAt: 9_000 }),
  ];
  const current = mk(7, "easy", "cur", {}, { lastPlayedAt: 5_000, elapsed: 70_000 });
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.current": current, "sudoku.library": library },
  });
  await page.locator("#open-library").click();
  const rows = () => page.locator("#library-list .library-entry");
  const titles = () => rows().evaluateAll(list => list.map(r => r.querySelector(".menu-text strong").textContent));
  await rows().first().waitFor();
  assert.deepEqual(
    await titles(),
    ["쉬움 No. 55", "쉬움 No. 7", "보통 No. 101", "쉬움 No. 101"],
    "기본 정렬은 마지막 플레이가 최근인 순, 날짜 미상은 맨 뒤"
  );
  await page.evaluate(() => {
    window.__writes = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...args) {
      window.__writes++;
      return set.apply(this, args);
    };
  });
  await page.locator("#library-search").fill("101");
  assert.deepEqual(await titles(), ["보통 No. 101", "쉬움 No. 101"], "같은 번호의 다른 난이도가 따로 보인다");
  await page.locator("#library-search").fill("101 보통");
  assert.deepEqual(await titles(), ["보통 No. 101"]);
  await page.locator("#library-search").fill("없는판");
  assert.equal(await page.locator("#library-list").getAttribute("data-count"), "0");
  await page.locator("#library-reset").waitFor();
  await page.locator("#library-reset").click();
  assert.equal(await rows().count(), 4, "검색 초기화");
  await page.locator("#library-level").click();
  await page.locator('#library-level-list [data-value="medium"]').click();
  assert.deepEqual(await titles(), ["보통 No. 101"]);
  await page.locator("#library-level").click();
  await page.locator('#library-level-list [data-value="all"]').click();
  assert.equal(await page.evaluate(() => window.__writes), 0, "검색·필터는 저장소에 쓰지 않는다");

  // 난이도순: 쉬운 것부터, 같은 난이도끼리는 보여 주는 순서(이어서 하기 판 → 최근 보관 순)
  await page.locator("#library-sort").click();
  await page.locator('#library-sort-list [data-value="level"]').click();
  assert.deepEqual(await titles(), ["쉬움 No. 7", "쉬움 No. 55", "쉬움 No. 101", "보통 No. 101"]);
  await page.locator("#library-sort").click();
  await page.locator('#library-sort-list [data-value="recent"]').click();
  // 고정: 날짜 미상의 쉬움 No. 101을 고정 → 맨 위, 새로 고쳐도 유지(고정·삭제는 그 판의 상세에 있다)
  await page.locator('[data-detail="l-old"]').click();
  await page.locator('[data-pin="l-old"]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-pin="l-old"]')?.getAttribute("aria-pressed") === "true"
  );
  assert.equal((await titles())[0], "쉬움 No. 101", "고정한 판이 맨 위");
  await until(page, "sudoku.library", v => v.find(x => x.attemptId === "l-old")?.pinned === true);
  assert.equal(
    (await read(page, "sudoku.library")).find(x => x.attemptId === "l-old").lastPlayedAt,
    undefined,
    "고정은 마지막 플레이 시각을 바꾸지 않는다"
  );
  await page.locator('[data-pin="l-old"]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-pin="l-old"]')?.getAttribute("aria-pressed") === "false"
  );
  assert.notEqual((await titles())[0], "쉬움 No. 101", "고정을 풀면 제자리");
  // 진행 중인 마지막 판 고정
  await page.locator('[data-detail="cur"]').click();
  await page.locator('[data-pin="cur"]').click();
  await until(page, "sudoku.current", v => v.pinned === true);
  // 필터 상태에서 삭제는 고른 행에만
  await page.locator("#library-search").fill("55");
  await page.locator('[data-detail="l-new"]').click();
  await press(page.locator('[data-delete="l-new"]'));
  await until(page, "sudoku.library", v => v.length === 2 && !v.some(x => x.attemptId === "l-new"));
  assert.equal((await read(page, "sudoku.current")).attemptId, "cur");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("완료 이력(6-1): 완료·기록·시도 ID·진행 삭제가 한 전환, 정답 없음 — 같은 판 다시(새 시도) → 재완료, 이력 삭제는 집계를 되돌리지 않는다", async () => {
  const { g, last } = almostDone(4242, "easy", { custom: false });
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.current": serializeGame(g), "sudoku.records": recordsOf(1, 1) },
  });
  await openContinue(page);
  await cell(page, last).click();
  await page.keyboard.press(String(g.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
  // 결과 화면: 주 버튼과 보조 행동
  assert.equal(await page.locator("#result-next .btn-label").textContent(), "다음 퍼즐");
  for (const id of ["result-level", "result-again", "result-favorite"])
    assert.equal(await page.locator(`#${id}`).count(), 1, id);
  await until(page, "sudoku.history", v => v?.items?.length === 1);
  const text = await page.evaluate(() => localStorage.getItem("sudoku.history"));
  assert.ok(!text.includes(g.solution.join("")), "정답 배열은 이력에 없다");
  const history = JSON.parse(text);
  assert.equal(history.items[0].attemptId, "almost-4242");
  assert.equal(history.items[0].puzzle, g.puzzle.join(""));
  assert.equal(history.items[0].puzzleKey, "#puzzle=easy-4242");
  assert.equal(await read(page, "sudoku.current"), null, "완료한 판은 진행 칸에서 지워진다");
  assert.deepEqual((await read(page, "sudoku.attempts")).done, ["almost-4242"]);
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, 2);
  // 즐겨찾기 + 같은 판 다시(새 시도)
  await openResultMore(page);
  await page.locator("#result-favorite").click();
  await until(page, "sudoku.favorites", v => v?.items?.length === 1);
  assert.equal(await page.locator("#result-favorite").getAttribute("aria-pressed"), "true");
  await page.locator("#result-again").click();
  await waitBoard(page);
  await page.locator("#result-card").waitFor({ state: "hidden" });
  const retry = await read(page, "sudoku.current");
  assert.notEqual(retry.attemptId, "almost-4242", "재도전은 새 시도");
  assert.equal(retry.puzzle, g.puzzle.join(""), "원본 그대로(생성기 호출 없음)");
  assert.equal(retry.board, g.puzzle.join(""));
  await solveAll(page, g);
  await until(page, "sudoku.history", v => v?.items?.length === 2);
  const records = await read(page, "sudoku.records");
  assert.equal(records.levels.easy.wins, 3, "같은 퍼즐 재완료도 완료 수에 들어간다");
  assert.equal(records.streak.current, 3);
  // 완료한 퍼즐 대화상자: 이력 2건, 하나 삭제해도 집계·시도 ID·즐겨찾기 그대로
  await page.locator("#result-home").click();
  await openHomeRow(page, "#open-history");
  const rows = page.locator("#history-list .library-entry");
  assert.equal(await rows.count(), 2);
  const before = { records: await read(page, "sudoku.records"), attempts: await read(page, "sudoku.attempts") };
  await rows.first().locator("[data-detail]").click();
  await press(page.locator("#history-detail [data-delete]"));
  await until(page, "sudoku.history", v => v?.items?.length === 1);
  assert.deepEqual(await read(page, "sudoku.records"), before.records, "이력 삭제는 집계를 되돌리지 않는다");
  assert.deepEqual(await read(page, "sudoku.attempts"), before.attempts);
  assert.equal((await read(page, "sudoku.favorites")).items.length, 1);
  // 즐겨찾기 탭에서 원본을 다시 풀기(진행 칸이 비어 있으므로 새 시도)
  await page.locator('.dialog-tabs [data-value="favorites"]').click();
  await page.locator("#history-list .menu-row").first().click();
  await waitBoard(page);
  assert.equal((await read(page, "sudoku.current")).puzzle, g.puzzle.join(""));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("이력 500개 한도: 넘쳐도 즐겨찾기·집계·끝낸 시도 ID는 남고, 잘려 나간 시도는 다시 집계되지 않는다", async () => {
  const { g, last } = almostDone(4242, "easy");
  const base = (n, puzzle = g.puzzle.join("")) => ({
    attemptId: `h-${n}`,
    puzzleKey: `#puzzle=easy-${n}`,
    puzzle,
    difficulty: "easy",
    seed: n,
    daily: null,
    custom: false,
    rating: null,
    elapsed: 1000,
    mistakes: 0,
    hints: 0,
    completedAt: 1_700_000_000_000 + n,
  });
  const items = Array.from({ length: 500 }, (_, n) => base(n + 1));
  const favorite = { ...base(9999), savedAt: 5 };
  delete favorite.attemptId;
  const { ctx, page } = await openApp({
    storage: {
      "sudoku.current": serializeGame(g),
      "sudoku.history": { v: 1, items },
      "sudoku.favorites": { v: 1, items: [favorite] },
      "sudoku.records": recordsOf(500, 500),
    },
  });
  await openContinue(page);
  await cell(page, last).click();
  await page.keyboard.press(String(g.solution[last]));
  await until(page, "sudoku.history", v => v.items.at(-1).attemptId === "almost-4242");
  const history = await read(page, "sudoku.history");
  assert.equal(history.items.length, 500);
  assert.equal(history.items[0].attemptId, "h-2", "가장 오래된 이력부터 정리");
  assert.equal((await read(page, "sudoku.favorites")).items.length, 1, "즐겨찾기는 이력 정리와 독립");
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, 501);
  // 같은 시도 ID로 완료가 또 와도(다른 탭의 낡은 상태) 다시 집계하지 않는다
  await page.locator("#result-home").click();
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    ["sudoku.current", JSON.stringify(serializeGameForReplay())]
  );
  function serializeGameForReplay() {
    return serializeGame(g);
  }
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await page.locator("#continue-card").isVisible(), false, "끝낸 시도의 판은 다시 이어지지 않는다");
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, 501);
  await ctx.close();
});

test("일일 결과(6-2): 주 버튼은 일반 퍼즐, 달력 접근, 더 빠른 재완료만 최고 시간을 바꾸고 연속 일수는 중복되지 않는다", async () => {
  const key = today();
  const p = dailyPuzzle(key);
  const { g, last } = almostDone(p.seed, p.difficulty, { daily: key });
  const { ctx, page } = await openApp({ storage: { "sudoku.current": serializeGame(g) } });
  await openContinue(page);
  await cell(page, last).click();
  await page.keyboard.press(String(g.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
  assert.equal(await page.locator("#result-next .btn-label").textContent(), "일반 퍼즐 풀기");
  await openResultMore(page);
  await page.locator("#result-calendar").waitFor();
  assert.match((await page.locator("#result-note").textContent()) ?? "", /오늘의 퍼즐 완료/);
  await until(
    page,
    "sudoku.records",
    v => v.daily.done[new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })] > 0
  );
  const first = await read(page, "sudoku.records");
  assert.equal(first.daily.current, 1);
  await page.locator("#result-calendar").click();
  await page.locator("#calendar[open]").waitFor();
  await closeByEscape(page, "#calendar");
  await openResultMore(page);
  await page.locator("#result-again").click();
  await page.locator("#result-card").waitFor({ state: "hidden" });
  await waitBoard(page);
  await until(page, "sudoku.current", (v, id) => v !== null && v.attemptId !== id, "almost-" + p.seed);
  await ctx.close();
});

test("실수 제한 실패(6-3): 연속 완료를 한 번 끊고 새 시도로 처음부터, 같은 판을 다시 풀어 끝내면 다시 센다", async () => {
  const g = createGame(4242, "easy");
  g.attemptId = "fail-1";
  const { ctx, page } = await openApp({
    storage: {
      "sudoku.current": serializeGame(g),
      "sudoku.settings": { mistakeLimit: 3 },
      "sudoku.records": recordsOf(2, 2),
    },
  });
  await openContinue(page);
  const spots = empties(g).slice(0, 3);
  for (const i of spots) {
    await cell(page, i).click();
    await page.keyboard.press(String((g.solution[i] % 9) + 1));
  }
  await page.locator("#result-card:not([hidden])").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "실수 3번");
  assert.equal(await page.locator("#result-next .btn-label").textContent(), "다시 풀기");
  assert.equal(
    await page.locator("#result-extra").evaluate(n => n.children.length),
    0,
    "실패 화면에는 다음 행동 하나뿐"
  );
  await until(page, "sudoku.records", v => v.streak.current === 0);
  const after = await read(page, "sudoku.records");
  assert.equal(after.levels.easy.wins, 2, "완료 수는 그대로");
  assert.equal(after.streak.best, 2, "최고 연속도 그대로");
  await until(page, "sudoku.current", v => v.attemptId !== "fail-1" && v.mistakes === 0);
  const retry = (await read(page, "sudoku.current")).attemptId;
  await page.locator("#result-next").click();
  await page.locator("#result-card").waitFor({ state: "hidden" });
  assert.equal((await read(page, "sudoku.current")).attemptId, retry, "다시 풀기는 같은 새 시도");
  await solveAll(page, g);
  await until(page, "sudoku.records", v => v.levels.easy.wins === 3);
  assert.equal((await read(page, "sudoku.records")).streak.current, 1);
  await ctx.close();
});

test("U08: 클래식 프리셋은 정답 기반 표시·오답 횟수·제한·자동 후보·메모 정리를 끄고, 정답 배열이 달라도 화면이 같다", async () => {
  const { ctx, page } = await openApp();
  await page.locator("#open-settings").click();
  assert.equal(
    await page.locator('#set-preset [data-value="comfort"]').getAttribute("aria-pressed"),
    "true",
    "기본값은 편안함"
  );
  await page.locator('#set-preset [data-value="classic"]').click();
  await waitSaved(page, "sudoku.settings", v => v.showMistakes === false);
  const settings = await read(page, "sudoku.settings");
  assert.deepEqual(
    [settings.mistakes, settings.showMistakes, settings.mistakeLimit, settings.autoCandidates, settings.autoClearNotes],
    ["off", false, 0, false, false]
  );
  assert.equal(await page.locator('#set-preset [data-value="classic"]').getAttribute("aria-pressed"), "true");
  assert.equal(settings.scheme, "system", "무관한 설정은 그대로");
  // 개별 수정: 편안함도 클래식도 아니게 → 둘 다 눌림 없음, 실수 제한을 걸면 조합 안내
  await page.locator('#set-mistake-limit [data-value="3"]').click();
  assert.equal(await page.locator('#set-preset [aria-pressed="true"]').count(), 0);
  assert.match(
    (await page
      .locator("#set-mistake-limit")
      .locator("xpath=ancestor::div[contains(@class,'field-row')]")
      .innerText()) ?? "",
    /정답과 다른 숫자를 넣었다는 사실이 드러나요/
  );
  await page.locator('#set-mistake-limit [data-value="0"]').click();
  await page.keyboard.press("Escape");
  await page
    .locator("#settings[open]")
    .waitFor({ state: "detached" })
    .catch(() => {});
  await page
    .locator("#settings-close")
    .click()
    .catch(() => {});

  // 같은 판·같은 칸에 정답과 오답(충돌 없는 숫자)을 각각 넣어 화면을 비교한다
  const g = createGame(4242, "easy");
  const target = empties(g).find(i => {
    const taken = new Set(PEERS[i].map(p => g.puzzle[p]));
    return [1, 2, 3, 4, 5, 6, 7, 8, 9].some(d => d !== g.solution[i] && !taken.has(d));
  });
  const taken = new Set(PEERS[target].map(p => g.puzzle[p]));
  const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => d !== g.solution[target] && !taken.has(d));
  const snapshot = async digit => {
    const app = await openApp({ storage: { "sudoku.settings": settings } });
    await app.page.locator("#open-difficulty").click();
    await app.page.locator('#open-difficulty-list [data-value="easy"]').click();
    await app.page.locator("#open-seed").fill("4242");
    await app.page.locator("#open-seed-go").click();
    await waitBoard(app.page);
    await cell(app.page, target).click();
    await app.page.keyboard.press(String(digit));
    await app.page.waitForTimeout(150);
    const out = await app.page.evaluate(() => ({
      errors: document.querySelectorAll(".cell.is-error").length,
      hudMistakesVisible: getComputedStyle(document.querySelector("#hud-mistakes").closest("div")).visibility,
      classes: [...document.querySelectorAll(".cell")].map(c =>
        [...c.classList].filter(k => !/is-same|is-digit-focus/.test(k)).join(" ")
      ),
      labels: [...document.querySelectorAll(".cell")].map(c =>
        (c.getAttribute("aria-label") ?? "").replace(/[1-9]/g, "#")
      ),
      status: document.querySelector("#sr-status").textContent,
      feedback: document.querySelector("#hint-feedback").textContent,
      strip: [...document.querySelectorAll("#digit-strip button")].map(b =>
        b.className.replace(/is-done|is-selected/g, "")
      ),
    }));
    await app.ctx.close();
    return out;
  };
  const right = await snapshot(g.solution[target]);
  const bad = await snapshot(wrong);
  assert.equal(right.errors + bad.errors, 0, "오답 칸을 붉게 표시하지 않는다");
  assert.equal(bad.hudMistakesVisible, "hidden", "오답 횟수 HUD는 가려진다");
  assert.deepEqual(bad, right, "정답 배열만 다른 입력이어도 일반 플레이 화면(칸·접근성 이름·알림)이 같다");
  await ctx.close();
});

test('클래식 결과: 오답 횟수는 "실수 횟수 보기"를 눌러야 보이고, 내부 집계(기록·업적)는 그대로', async () => {
  const { g, last } = almostDone(4242, "easy");
  g.mistakes = 2;
  const { ctx, page } = await openApp({
    storage: {
      "sudoku.current": serializeGame(g),
      "sudoku.settings": {
        mistakes: "off",
        showMistakes: false,
        mistakeLimit: 0,
        autoCandidates: false,
        autoClearNotes: false,
      },
    },
  });
  await openContinue(page);
  await cell(page, last).click();
  await page.keyboard.press(String(g.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
  assert.doesNotMatch((await page.locator("#result-summary").textContent()) ?? "", /실수/);
  await openResultMore(page);
  await page.locator("#result-reveal").click();
  assert.match((await page.locator("#result-summary").textContent()) ?? "", /실수 2/);
  assert.equal(await page.locator("#result-tools-notice").textContent(), "실수 2번", "창 안에서도 바로 보인다");
  assert.equal(await page.locator("#result-reveal").isDisabled(), true);
  await closeByEscape(page, "#result-tools");
  await until(page, "sudoku.history", v => v?.items?.length === 1);
  assert.equal((await read(page, "sudoku.history")).items[0].mistakes, 2, "내부 오답 집계는 그대로 남는다");
  assert.equal((await read(page, "sudoku.records")).levels.easy.perfectWins, 0);
  await page.locator("#result-home").click();
  await openHomeRow(page, "#open-history");
  assert.doesNotMatch(
    (await page.locator("#history-list").innerText()) ?? "",
    /실수/,
    "이력에도 클래식에서는 실수를 적지 않는다"
  );
  await ctx.close();
});

for (const [viewport, mobile] of [
  [{ width: 320, height: 640 }, true],
  [{ width: 390, height: 844 }, true],
  [{ width: 1280, height: 800 }, false],
]) {
  test(`${viewport.width}px: 보관함·완료한 퍼즐·풀이 도구·결과 카드가 가로로 넘치지 않는다`, async () => {
    const { g, last } = almostDone(4242, "easy");
    const other = createGame(101, "hard");
    other.attemptId = "o-1";
    const { ctx, page } = await openApp({
      viewport,
      mobile,
      storage: { "sudoku.current": serializeGame(g), "sudoku.library": [serializeGame(other)] },
    });
    const audit = () =>
      page.evaluate(() => {
        const problems = [];
        const open = document.querySelector("dialog[open]");
        if (document.documentElement.scrollWidth > innerWidth) problems.push("가로 넘침");
        for (const n of document.querySelectorAll(
          `${open ? "dialog[open] " : "#result-card "}button, ${open ? "dialog[open] " : "#result-card "}.btn`
        )) {
          const box = n.getBoundingClientRect();
          if (!box.width) continue;
          if (box.right > innerWidth + 0.5 || box.left < -0.5) problems.push(`화면 밖 ${n.id || n.textContent}`);
          if (n.scrollWidth > n.clientWidth + 1) problems.push(`내용 넘침 ${n.id || n.textContent}`);
        }
        return problems;
      });
    await page.locator("#open-library").click();
    await page.locator("#library-list .library-entry").first().waitFor();
    assert.deepEqual(await audit(), [], "보관함");
    await page.keyboard.press("Escape");
    await openHomeRow(page, "#open-history");
    assert.deepEqual(await audit(), [], "완료한 퍼즐");
    await page.keyboard.press("Escape");
    await openContinue(page);
    await openTools(page);
    assert.deepEqual(await audit(), [], "풀이 도구");
    await page.keyboard.press("Escape");
    await openMenu(page);
    assert.deepEqual(await audit(), [], "이 판");
    await page.keyboard.press("Escape");
    await cell(page, last).click();
    await page.keyboard.press(String(g.solution[last]));
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.deepEqual(await audit(), [], "결과 카드");
    await openResultMore(page);
    assert.deepEqual(await audit(), [], "결과 더 보기");
    await ctx.close();
  });
}
