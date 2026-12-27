// 진행 복원(S05): 탐색 맥락 복원(4-1, U06) · 보관 기준(4-2) · 일일 진행 표시와 자정(4-5, U02) · 생성 취소(4-6)
// · 풀이 시계와 관리 창(4-7) · 튜토리얼 단계 판과 일반 연습의 분리(7-4). 빌드한 한 파일 배포본(deploy/index.html)을 로컬 HTTP로 연다
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { createPractice, generatePractice, practiceScene } from "../../js/core/practice.js";
import { dailyLabel, dailyPuzzle } from "../../js/core/daily.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { waitHint, openHomeRow, viewCandidates } from "./helpers/app.mjs";

const env = singleFileSuite("progress");

/**
 * 새 프로필로 앱을 연다. clock: 가짜 시계의 시작 시각(서울 시간) — 주면 시계를 멈춘 채 시작하고 테스트가 runFor로 흘린다
 * @param {{ init?: () => void, clock?: string, storage?: Record<string, unknown> }} [o]
 */
const openApp = async ({ init, clock, storage } = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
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
  if (clock) {
    await page.clock.install({ time: new Date(clock) });
    await page.clock.pauseAt(new Date(clock));
  }
  await page.goto(`${env.origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};

const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const openPuzzle = async (page, seed, difficulty) => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(seed, difficulty);
};
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const raw = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const toMenu = async page => {
  await page.locator("#go-home").click();
  await page.locator('body[data-screen="menu"]').waitFor();
};
const empties = made => made.puzzle.flatMap((d, i) => (d ? [] : [i]));
const head = page => page.locator(".cell.is-head").getAttribute("data-index").then(Number);
const pressed = (page, id) => page.locator(`#${id}`).getAttribute("aria-pressed");
const hud = page => page.locator("#hud-time").textContent();

test("이 판 창(UI-03B): 관리 창이라 시계가 멈추고 판을 가리며, 닫으면 연 버튼으로 돌아온다. 일시정지·힌트 중에는 인쇄만", async () => {
  const { ctx, page, errors } = await openApp({ clock: "2026-12-07T10:00:00+09:00" });
  try {
    await openPuzzle(page, 4242, "medium");
    const opener = page.locator("#open-game-menu");
    const menu = page.locator("#game-menu");
    const ACTIONS = [
      "restart-puzzle",
      "other-puzzle",
      "archive-puzzle",
      "favorite-puzzle",
      "copy-puzzle",
      "copy-board",
    ];
    const enabled = () =>
      menu.evaluate((d, ids) => [...ids, "discard-puzzle"].filter(id => !d.querySelector(`#${id}`).disabled), ACTIONS);
    const openMenu = async () => {
      await opener.click();
      await page.locator("#game-menu[open]").waitFor();
    };
    const closed = () => page.locator("#game-menu[open]").waitFor({ state: "detached" });
    const focused = () => page.evaluate(() => document.activeElement?.id);

    await page.clock.runFor(5_000);
    await openMenu();
    assert.equal((await enabled()).length, ACTIONS.length + 1, "푸는 중에는 모두 누를 수 있다");
    assert.equal(await page.locator("#game-menu-blocked").count(), 0);
    assert.equal(await page.locator("#board").getAttribute("aria-hidden"), "true", "관리 창 동안 판을 가린다");
    await page.clock.runFor(20_000);
    await page.keyboard.press("Escape");
    await closed();
    assert.equal(await focused(), "open-game-menu", "Esc 뒤 연 버튼으로");
    assert.equal(await page.locator("#board").getAttribute("aria-hidden"), null);
    await page.clock.runFor(1_000);
    assert.equal(await hud(page), "00:06", "창이 열린 시간은 풀이 시간에 들지 않는다");

    // 뒤로가기로도 닫히고 포커스가 돌아온다
    await openMenu();
    await page.goBack();
    await closed();
    assert.equal(await focused(), "open-game-menu", "뒤로가기 뒤 연 버튼으로");
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play");

    // 인쇄: 이 판 창을 닫고 인쇄 창을 연다. 닫으면 머리글 버튼으로
    await openMenu();
    await page.locator("#print-game").click();
    await page.locator("#print-dialog[open]").waitFor();
    assert.equal(await page.locator("#game-menu").evaluate(d => d.open), false);
    await page.keyboard.press("Escape");
    await page.locator("#print-dialog[open]").waitFor({ state: "detached" });
    assert.equal(await focused(), "open-game-menu", "인쇄 창을 닫으면 연 버튼으로");

    // 일시정지·힌트 중에는 관리 명령이 새로 실행 가능해지지 않는다(이유 표시), 인쇄는 그대로
    for (const [key, reason, restore] of [
      ["p", /일시정지 중에는 인쇄만/, "p"],
      ["h", /힌트를 보는 동안은 인쇄만/, "Escape"],
    ]) {
      await page.keyboard.press(key);
      if (key === "h") await waitHint(page);
      await openMenu();
      assert.deepEqual(await enabled(), [], `${key}: 관리 명령은 모두 꺼짐`);
      assert.match((await page.locator("#game-menu-blocked").textContent()) ?? "", reason);
      assert.equal(await page.locator("#print-game").isEnabled(), true, `${key}: 인쇄는 남는다`);
      await page.keyboard.press("Escape");
      await closed();
      await page.keyboard.press(restore);
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("이 판 창(UI-03B): 다 푼 판에서는 인쇄만, 직접 입력 중에는 머리글 버튼이 숨는다", async () => {
  const made = createGame(4242, "easy");
  const last = made.puzzle.flatMap((d, i) => (d ? [] : [i])).at(-1);
  made.board = made.solution.slice();
  made.board[last] = 0;
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.current": serializeGame(made) } });
  try {
    await page.locator("#continue-game").click();
    await waitBoard(page);
    await cell(page, last).click();
    await page.keyboard.press(String(made.solution[last]));
    await page.locator("#result-card:not([hidden])").waitFor();
    await page.locator("#open-game-menu").click();
    await page.locator("#game-menu[open]").waitFor();
    assert.equal(
      await page.locator("#game-menu button:not(:disabled) .btn-label").allTextContents().then(String),
      "인쇄,닫기"
    );
    assert.match((await page.locator("#game-menu-blocked").textContent()) ?? "", /끝난 판에서는 인쇄만/);
    await page.keyboard.press("Escape");

    await toMenu(page);
    await page.locator('#open-tabs button[data-value="custom"]').click();
    await page.locator("#open-editor").click();
    await page.locator("#edit-check").waitFor();
    assert.equal(await page.locator("#open-game-menu").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("탐색 맥락(4-1, U06): 판마다 선택·모드·강조를 기억해 새로고침·보관함 왕복 뒤에도 그대로 — 손상된 맥락은 첫 빈칸", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const a = await openPuzzle(page, 4242, "medium");
    const [a1, a2, a3] = empties(a).slice(10);
    // A: 메모 하나(보관할 판) → 칸 둘을 고르고 메모 모드 · 후보 위치 보기
    await cell(page, a1).click();
    await page.keyboard.press("n");
    await page.keyboard.press(String(a.solution[a1]));
    await cell(page, a2).click();
    await cell(page, a3).click({ modifiers: ["Shift"] });
    await viewCandidates(page);
    await page.waitForFunction(k => JSON.parse(localStorage.getItem("sudoku.current"))?.view?.head === k, a3);
    const saved = (await read(page, "sudoku.current")).view;
    assert.deepEqual([saved.selection, saved.mode, saved.strip], [[a2, a3], "note", true]);
    assert.equal((await read(page, "sudoku.current")).history.length, 1, "선택·모드는 되돌리기 기록을 만들지 않는다");

    // B: 다른 판, 색칠 모드 · 다른 칸
    await toMenu(page);
    const b = await openPuzzle(page, 777, "easy");
    const b1 = empties(b)[5];
    await cell(page, b1).click();
    await page.keyboard.press("n");
    await page.keyboard.press(String(b.solution[b1]));
    await page.keyboard.press("n");
    await page.locator("#color-mode").click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current"))?.view?.mode === "color");

    // 새로고침 → 이어서 하기(B) → 색칠 모드·칸 그대로, 숫자 입력 없음
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await head(page), b1);
    assert.equal(await pressed(page, "color-mode"), "true");
    assert.equal(await pressed(page, "note-mode"), "false");
    assert.equal((await read(page, "sudoku.current")).history.length, 1, "다시 열며 입력하지 않는다");

    // 보관함에서 A → A의 맥락(두 칸 선택 · 메모 모드 · 후보 위치 보기)
    await toMenu(page);
    await page.locator("#open-library").click();
    await page.locator('#library [data-puzzle="#puzzle=medium-4242"]').click();
    await waitBoard(page);
    assert.equal(await head(page), a3);
    assert.equal(await page.locator(".cell.is-selected").count(), 2);
    assert.equal(await pressed(page, "note-mode"), "true");
    assert.equal(await pressed(page, "view-mode"), "true");
    assert.equal(await page.locator('#view-kind button[data-value="candidate"]').getAttribute("aria-pressed"), "true");
    assert.equal(await pressed(page, "color-mode"), "false");

    // 손상된 맥락: 판은 그대로 열리고 첫 빈칸
    await page.evaluate(() => {
      const g = JSON.parse(localStorage.getItem("sudoku.current"));
      localStorage.setItem("sudoku.current", JSON.stringify({ ...g, view: { head: "x", selection: 5, mode: 9 } }));
    });
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await head(page), empties(a)[0]);
    assert.equal(await pressed(page, "note-mode"), "false");
    assert.deepEqual(await read(page, "sudoku.unreadable"), null, "맥락은 진행이 아니라 원문을 따로 남기지 않는다");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("탐색 맥락 동결(AICO-04B): 힌트를 보는 동안 저장되는 맥락은 힌트 직전 것이고, 닫거나 이어서 열면 선택 순서·기준 셀·모드가 돌아온다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const made = await openPuzzle(page, 4242, "medium");
    const [a, b, c] = empties(made).slice(20);
    const view = async () => (await read(page, "sudoku.current"))?.view;
    // 넣은 순서가 곧 조작 순서: a·b·c를 고른 뒤 a를 빼고 다시 더하면 [b, c, a], 기준 셀 a
    await cell(page, a).click();
    await cell(page, b).click({ modifiers: ["Shift"] });
    await cell(page, c).click({ modifiers: ["Shift"] });
    await cell(page, a).click({ modifiers: ["Shift"] });
    await cell(page, a).click({ modifiers: ["Shift"] });
    await page.keyboard.press("n");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current"))?.view?.mode === "note");
    const before = await view();
    assert.deepEqual([before.selection, before.head, before.mode], [[b, c, a], a, "note"]);

    // 힌트를 열면 판의 선택은 비지만, 저장되는 맥락은 힌트 직전 것 그대로(떠나도)
    await page.locator("#hint").click();
    await waitHint(page);
    assert.equal(await page.locator(".cell.is-selected").count(), 0);
    assert.deepEqual(await view(), before);
    // 닫으면 선택·기준 셀이 돌아오고, 이어지는 모드 변경의 저장에도 순서가 그대로
    await page.getByRole("button", { name: "힌트 닫기" }).click();
    assert.equal(await page.locator(".cell.is-selected").count(), 3);
    assert.equal(await head(page), a);
    await page.keyboard.press("n");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current"))?.view?.mode === "value");
    assert.deepEqual([(await view()).selection, (await view()).head], [[b, c, a], a]);

    // 힌트를 연 채 떠나도 힌트 직전 맥락을 저장하고, 이어서 열면 그것으로 돌아온다
    await page.keyboard.press("n");
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.current"))?.view?.mode === "note");
    await page.locator("#hint").click();
    await waitHint(page);
    await toMenu(page);
    assert.deepEqual(await view(), before);
    assert.equal(
      (await read(page, "sudoku.current")).history.length,
      0,
      "선택·모드·힌트는 되돌리기 기록을 만들지 않는다"
    );
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await page.locator("#hint-card").getAttribute("hidden"), "");
    assert.equal(await head(page), a);
    assert.equal(await page.locator(".cell.is-selected").count(), 3);
    assert.equal(await pressed(page, "note-mode"), "true");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("보관 기준(4-2): 31초 분석·힌트만 본 판은 보관하고, 잠깐 본 판은 쌓지 않는다", async () => {
  const { ctx, page, errors } = await openApp({ clock: "2026-12-07T10:00:00+09:00" });
  try {
    const library = async () =>
      ((await read(page, "sudoku.library")) ?? []).map(g => `${g.difficulty}-${g.seed}`).sort();
    await openPuzzle(page, 11, "easy");
    await page.clock.runFor(31_000);
    await toMenu(page);
    await openPuzzle(page, 12, "easy");
    assert.deepEqual(await library(), ["easy-11"], "31초 분석한 무입력 판");
    await page.clock.runFor(5_000);
    await toMenu(page);
    await openPuzzle(page, 13, "easy");
    assert.deepEqual(await library(), ["easy-11"], "5초 본 판은 보관하지 않는다");
    await page.keyboard.press("h");
    await page.locator("#hint-card:not([hidden])").waitFor();
    await toMenu(page);
    await openPuzzle(page, 14, "easy");
    assert.deepEqual(await library(), ["easy-11", "easy-13"], "힌트만 본 판");
    assert.equal((await read(page, "sudoku.records"))?.streak?.current ?? 0, 0);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("일일 진행(4-5, U02): 다른 판을 열어 보관함으로 간 오늘 판도 '이어서 풀기', 다 푼 뒤 다시 푸는 중이면 둘 다 보인다", async () => {
  const today = "2026-12-07";
  const { ctx, page, errors } = await openApp({ clock: `${today}T10:00:00+09:00` });
  try {
    const p = dailyPuzzle(today);
    await page.locator("#daily-puzzle").click();
    await waitBoard(page);
    const made = generate(p.seed, p.difficulty);
    const at = empties(made)[0];
    await cell(page, at).click();
    await page.keyboard.press(String(made.solution[at]));
    await toMenu(page);
    await openPuzzle(page, 99, "easy");
    await toMenu(page);
    assert.equal(await page.locator("#daily-puzzle .daily-action").textContent(), "이어서 풀기");
    assert.match((await page.locator("#daily-badges").textContent()) ?? "", /푸는 중/);
    await openHomeRow(page, "#open-calendar");
    assert.equal(await page.locator(`.cal-day[data-date="${today}"]`).getAttribute("data-playing"), "1");
    await page.locator(`.cal-day[data-date="${today}"]`).click();
    await waitBoard(page);
    assert.equal(await cell(page, at).textContent(), String(made.solution[at]), "보관함의 일일 판을 이어서 연다");

    // 다 푼 날을 다시 푸는 중: 완료 표시는 지우지 않고 "다시 푸는 중"과 "이어서 풀기"
    await page.evaluate(day => {
      const r = JSON.parse(localStorage.getItem("sudoku.records")) ?? {};
      localStorage.setItem("sudoku.records", JSON.stringify({ ...r, daily: { ...r.daily, done: { [day]: 300000 } } }));
    }, today);
    await page.reload();
    await page.waitForFunction(() => !document.body.dataset.writer);
    const badges = (await page.locator("#daily-badges").textContent()) ?? "";
    assert.match(badges, /완료 05:00/);
    assert.match(badges, /다시 푸는 중/);
    assert.equal(await page.locator("#daily-puzzle .daily-action").textContent(), "이어서 풀기");
    await openHomeRow(page, "#open-calendar");
    const day = page.locator(`.cal-day[data-date="${today}"]`);
    assert.deepEqual([await day.getAttribute("data-done"), await day.getAttribute("data-playing")], ["1", "1"]);
    assert.match((await day.getAttribute("aria-label")) ?? "", /완료 05:00 · 다시 푸는 중/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("일일 진행(4-5): 자정이 지나면 홈·열린 달력이 새 날짜로 바뀌고, 푸는 판은 그대로다", async () => {
  const { ctx, page, errors } = await openApp({ clock: "2026-12-07T23:59:40+09:00" });
  try {
    assert.match((await page.locator("#daily-info").textContent()) ?? "", new RegExp(dailyLabel("2026-12-07")));
    await openHomeRow(page, "#open-calendar");
    assert.equal(await page.locator(".cal-day[data-today]").getAttribute("data-date"), "2026-12-07");
    await page.clock.runFor(25_000);
    assert.equal(await page.locator(".cal-day[data-today]").getAttribute("data-date"), "2026-12-08");
    assert.equal(await page.locator('.cal-day[data-date="2026-12-08"]').isDisabled(), false, "새 오늘은 열 수 있다");
    await page.keyboard.press("Escape");
    assert.match((await page.locator("#daily-info").textContent()) ?? "", new RegExp(dailyLabel("2026-12-08")));

    // 푸는 중에 자정: 판은 바꾸지 않고, 메뉴로 가면 새 날짜
    await openHomeRow(page, "#daily-puzzle");
    await waitBoard(page);
    const title = await page.locator("#session-title").textContent();
    // 하루 동안의 250ms 풀이 시계 콜백을 모두 실행할 필요 없이 날짜 경계만 넘긴다.
    await page.clock.fastForward(24 * 60 * 60 * 1000);
    assert.equal(await page.locator("#session-title").textContent(), title);
    assert.equal(await page.locator('body[data-screen="play"]').count(), 1);
    await toMenu(page);
    assert.match((await page.locator("#daily-info").textContent()) ?? "", new RegExp(dailyLabel("2026-12-09")));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("풀이 시계(4-7): 풀이 10초 → 설정 20초 → 닫고 5초 = 15초, 힌트·풀이 도구는 흐르고, 관리 창 동안 판을 가린다", async () => {
  const { ctx, page, errors } = await openApp({ clock: "2026-12-07T10:00:00+09:00" });
  try {
    await openPuzzle(page, 4242, "medium");
    await page.clock.runFor(10_000);
    await page.locator("#open-settings").click();
    await page.locator("#settings[open]").waitFor();
    assert.equal(
      await page.locator("#board").getAttribute("aria-hidden"),
      "true",
      "관리 창 동안 판은 접근성 트리에서 빠진다"
    );
    assert.equal(await page.locator("#board").evaluate(b => getComputedStyle(b).visibility), "hidden");
    await page.clock.runFor(20_000);
    await page.keyboard.press("Escape");
    await page.locator("#settings[open]").waitFor({ state: "detached" });
    assert.equal(await page.locator("#board").getAttribute("aria-hidden"), null);
    await page.clock.runFor(5_000);
    assert.equal(await hud(page), "00:15");

    // 힌트 10초는 풀이 시간에 든다
    await page.keyboard.press("g");
    await page.locator("#hint-card:not([hidden])").waitFor();
    await page.clock.runFor(10_000);
    assert.equal(await hud(page), "00:25");
    await page.keyboard.press("Escape");
    // 풀이 도구도 풀이다
    await page.locator("#open-play-tools").click();
    await page.locator("#play-tools[open]").waitFor();
    await page.clock.runFor(5_000);
    await page.keyboard.press("Escape");
    assert.equal(await hud(page), "00:30");

    // 일시정지 중 설정을 열고 닫아도 다시 흐르지 않는다
    await page.keyboard.press("p");
    await page.locator("#pause-card").waitFor();
    await page.locator("#open-settings").click();
    await page.locator("#settings[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#settings[open]").waitFor({ state: "detached" });
    await page.clock.runFor(30_000);
    assert.equal(await page.locator("#pause-card").isVisible(), true);
    await page.locator("#resume").click();
    await page.clock.runFor(1_000);
    assert.equal(await hud(page), "00:31");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.waitForFunction(
      () => Math.round(JSON.parse(localStorage.getItem("sudoku.current"))?.elapsed / 1000) === 31
    );
    assert.equal(Math.round((await read(page, "sudoku.current")).elapsed / 1000), 31);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("생성 취소(4-6): 오래 걸리는 판을 만들다 메뉴로 가면 Worker 계산을 끝내고, 다음 판은 기다리지 않는다", async () => {
  const { ctx, page, errors } = await openApp({
    init: () => {
      const terminate = Worker.prototype.terminate;
      Worker.prototype.terminate = function () {
        window.__terminated = (window.__terminated ?? 0) + 1;
        return terminate.call(this);
      };
    },
  });
  try {
    const previous = await openPuzzle(page, 21, "easy");
    const at = empties(previous)[0];
    await cell(page, at).click();
    await page.keyboard.press(String(previous.solution[at]));
    // master 1번은 이 환경에서 약 6초 걸린다(Node 측정). 만들기 시작하자마자 메뉴로
    await page.locator("#go-home").click();
    await page.locator("#open-difficulty").click();
    await page.locator('#open-difficulty-list [data-value="master"]').click();
    await page.locator("#open-seed").fill("1");
    await page.locator("#open-seed-go").click();
    await page.locator(".board-wrap.is-loading").waitFor();
    await page.locator("#go-home").click();
    await page.waitForFunction(() => (window.__terminated ?? 0) >= 1);
    assert.equal(await page.locator("#menu-notice").textContent(), "", "취소는 실패로 알리지 않는다");
    const started = Date.now();
    await openPuzzle(page, 22, "easy");
    const waited = Date.now() - started;
    assert.ok(waited < 2500, `쉬운 판이 앞 계산을 기다리지 않는다(${waited}ms)`);
    // 취소 전의 판은 그대로(보관함)
    const kept = (await read(page, "sudoku.library")).find(g => g.seed === 21);
    assert.equal(kept.board[at], String(previous.solution[at]));
    console.log(`# 4-6 취소 뒤 쉬운 판까지 ${waited}ms`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("생성 취소(4-6): Worker를 쓸 수 없는 환경(이 자리 생성)에서도 판을 만들고, 시작 전 취소는 유령 화면을 남기지 않는다", async () => {
  const { ctx, page, errors } = await openApp({
    init: () => {
      // @ts-ignore 테스트: Worker 없는 브라우저
      window.Worker = undefined;
    },
  });
  try {
    await page.locator("#open-difficulty").click();
    await page.locator('#open-difficulty-list [data-value="easy"]').click();
    await page.locator("#open-seed").fill("31");
    await page.locator("#open-seed-go").click();
    await page.locator("#go-home").click();
    await page.waitForTimeout(500);
    assert.equal(await page.locator('body[data-screen="menu"]').count(), 1, "취소한 판이 나중에 열리지 않는다");
    assert.equal(await page.locator("#menu-notice").textContent(), "");
    await openPuzzle(page, 32, "easy");
    assert.equal((await read(page, "sudoku.current")).seed, 32);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("튜토리얼 분리(7-4): 같은 해법의 랜덤 연습을 열지도 덮지도 않고, 단계 판과 연습 판이 따로 이어진다", async () => {
  const lesson = TUTORIAL[0];
  const random = generatePractice(lesson.technique, 123456);
  const randomSaved = { ...serializeGame(random), practiced: false };
  const fixed = createPractice(lesson.technique, lesson.example);
  const target = practiceScene(fixed).step.placements[0];
  const { ctx, page, errors } = await openApp({ storage: { [`sudoku.practice.${lesson.technique}`]: randomSaved } });
  try {
    const practiceText = await raw(page, `sudoku.practice.${lesson.technique}`);
    const board = () =>
      page.locator(".cell").evaluateAll(cells => cells.map(c => c.textContent?.trim() || "0").join(""));
    const openLesson = async () => {
      await openHomeRow(page, "#open-tutorial");
      await page.locator("#tutorial [data-lesson]").first().click();
      await waitBoard(page);
    };
    // 튜토리얼 1단계는 정해 둔 예제(랜덤 판이 아니다)
    await openLesson();
    assert.equal((await board()).slice(0, 81).length, 81);
    const step = await read(page, `sudoku.tutorial.${lesson.id}`);
    assert.equal(step.puzzle, fixed.puzzle.join(""));
    assert.equal(step.example, `${lesson.technique}#${lesson.example}`);
    assert.notEqual(step.puzzle, random.puzzle.join(""));
    // 단계 판에 색 하나(진행) → 메뉴
    const other = fixed.puzzle.findIndex((d, i) => d === 0 && i !== target[0]);
    await cell(page, other).click();
    await page.locator("#color-mode").click();
    await page.keyboard.press("1");
    await page.locator("#color-mode").click();
    await toMenu(page);
    assert.equal(await raw(page, `sudoku.practice.${lesson.technique}`), practiceText, "일반 연습 칸은 그대로");

    // 도감에서 같은 해법 연습 → 랜덤 판을 이어서
    await openHomeRow(page, "#open-glossary");
    await page.locator(`#glossary [data-technique="${lesson.technique}"]`).click();
    await page.locator("#technique-practice").click();
    await waitBoard(page);
    assert.equal(
      await page
        .locator(".cell")
        .evaluateAll(cells => cells.map(c => (c.classList.contains("is-given") ? c.textContent : "0")).join("")),
      random.puzzle.join("")
    );
    await toMenu(page);

    // 튜토리얼 1단계 다시 → 색칠한 단계 판을 이어서, 끝내면 단계 판만 지우고 연습 칸에는 "끝냈다"만
    await openLesson();
    assert.equal((await read(page, `sudoku.tutorial.${lesson.id}`)).colors[other], "1");
    await cell(page, target[0]).click();
    await page.keyboard.press(String(target[1]));
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.equal(await read(page, `sudoku.tutorial.${lesson.id}`), null);
    const after = await read(page, `sudoku.practice.${lesson.technique}`);
    assert.equal(after.practiced, true);
    assert.equal(after.puzzle, random.puzzle.join(""), "랜덤 연습 판은 그대로 남는다");
    assert.equal(after.board, randomSaved.board);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("튜토리얼 분리(7-4): 예전 저장(연습 칸에 단계 예제가 들어 있던 판)은 일반 연습으로 두고, 단계는 새로 시작한다", async () => {
  const lesson = TUTORIAL[1];
  const legacy = createPractice(lesson.technique, 0);
  const at = legacy.puzzle.indexOf(0);
  legacy.colors[at] = 2;
  const old = { ...serializeGame(legacy), practiced: false };
  const plain = createGame(5, "easy");
  const { ctx, page, errors } = await openApp({
    storage: { [`sudoku.practice.${lesson.technique}`]: old, "sudoku.current": serializeGame(plain) },
  });
  try {
    const before = await raw(page, `sudoku.practice.${lesson.technique}`);
    await openHomeRow(page, "#open-tutorial");
    await page.locator("#tutorial [data-lesson]").nth(1).click();
    await waitBoard(page);
    assert.equal(
      await cell(page, at).evaluate(c => c.classList.contains("has-mark")),
      false,
      "단계는 새 예제로 시작한다"
    );
    await toMenu(page);
    assert.equal(await raw(page, `sudoku.practice.${lesson.technique}`), before, "예전 연습 진행은 지우지 않는다");
    assert.equal((await read(page, "sudoku.current")).seed, 5, "현재 칸도 그대로");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
