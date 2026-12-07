// 학습 시스템(S09·S10): 해법 상세(7-1) · 학습 요약(7-2) · 코스 자유 연습(7-3) · 튜토리얼 처음부터(7-4)
// · 퀴즈 세션(7-5) · 결과→해법 상세(7-6) · 단계적 힌트(5-2). 빌드한 한 파일 배포본(deploy/index.html)을 로컬 HTTP로 연다
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { serializeGame } from "../../js/core/game.js";
import { createPractice, generatePractice, practiceScene } from "../../js/core/practice.js";
import { COURSE } from "../../js/core/course.js";
import { SUMMARY } from "../../js/core/glossary.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { launchOptions } from "../helpers/browser.mjs";

let dir, html, server, origin, browser;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-learning-"));
  const result = await build({ outFile: path.join(dir, "index.html") });
  html = fs.readFileSync(result.outFile, "utf8");
  server = http.createServer((req, res) => {
    if (new URL(req.url ?? "/", "http://x").pathname !== "/index.html") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(launchOptions(chromium));
});

after(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * 새 프로필로 앱을 연다. clock: 가짜 시계의 시작 시각(서울 시간) — 주면 시계를 멈춘 채 시작하고 테스트가 runFor로 흘린다
 * @param {{ init?: () => void, clock?: string, storage?: Record<string, unknown> }} [o]
 */
const openApp = async ({ init, clock, storage } = {}) => {
  const ctx = await browser.newContext({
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
  await page.goto(`${origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};

const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const waitHint = page =>
  page.waitForFunction(() => {
    const card = document.querySelector("#hint-card");
    const chipText = document.querySelector("#hint-chip")?.textContent?.trim();
    const feedback = document.querySelector("#hint-feedback")?.textContent ?? "";
    return Boolean(card && !card.hasAttribute("hidden") && chipText) && !feedback.includes("찾는 중");
  });
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const raw = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const dump = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

/** 따라 하며 배우기 1단계(정해 둔 예제)를 열어 목표 한 수를 넣고 끝낸다. hint: 먼저 힌트를 연다 · place: 목표 대신 넣을 [칸, 숫자] */
const lessonTarget = () => practiceScene(createPractice(TUTORIAL[0].technique, TUTORIAL[0].example)).step.placements[0];
const playLesson = async (page, { hint = false, place = null } = {}) => {
  await page.locator("#open-tutorial").click();
  await page.locator("#tutorial [data-lesson]").first().click();
  await waitBoard(page);
  if (hint) {
    await page.locator("#hint-step").click();
    await waitHint(page);
    await page.keyboard.press("Escape");
  }
  const [at, digit] = place ?? lessonTarget();
  await cell(page, at).click();
  await page.keyboard.press(String(digit));
  await page.locator("#result-card:not([hidden])").waitFor();
};
const backToMenu = async page => {
  await page.locator("#result-home").click();
  await page.locator('body[data-screen="menu"]').waitFor();
};

test("해법 상세(7-1): 50개 해법이 모두 열리고 요약·예제를 읽기 전용으로 보이며 저장소는 그대로, 닫으면 도감으로 돌아온다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator("#open-glossary").click();
    const search = page.locator("#technique-search");
    const before = await dump(page);
    assert.equal(ALL_TECHNIQUES.length, 50);
    for (const { id } of ALL_TECHNIQUES) {
      await search.fill(id);
      const row = page.locator(`#glossary [data-technique="${id}"]`);
      await row.click();
      const detail = page.locator("#technique");
      await detail.locator(".technique-detail").waitFor();
      assert.equal(await detail.locator(".technique-summary").textContent(), SUMMARY[id], id);
      // 고정 예제: 판(81칸)과 설명 장면. 만들지 못하면 실패 안내가 보여야 한다(조용히 비지 않는다)
      await detail.locator(".technique-example .board, .technique-example-failed").first().waitFor();
      assert.equal(await detail.locator(".technique-example-failed").count(), 0, `${id}: 예제를 만들었다`);
      assert.equal(await detail.locator(".technique-example .cell").count(), 81, id);
      assert.match((await detail.locator(".technique-frames .quiz-progress").textContent()) ?? "", /^장면 1\/\d+$/);
      assert.ok(await detail.locator("#technique-practice").isVisible(), id);
      await page.keyboard.press("Escape");
      await detail.waitFor({ state: "hidden" });
      // 도감의 검색어와 목록은 그대로, 눌렀던 줄로 초점이 돌아온다
      assert.equal(await search.inputValue(), id);
      assert.equal(await row.evaluate(node => node === document.activeElement), true, id);
    }
    assert.equal(await dump(page), before, "열람만으로는 저장소에 아무것도 쓰지 않는다(연습 기록 불변)");
    assert.equal(await page.locator('body[data-screen="menu"]').count(), 1, "연습이 시작되지 않았다");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("해법 상세(7-1): 장면을 넘길 수 있고, 연습하기를 눌러야 연습이 시작된다 — 닫기·뒤로는 시작하지 않는다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  try {
    await page.locator("#open-glossary").click();
    await page.locator("#technique-search").fill("x-wing");
    await page.locator('#glossary [data-technique="x-wing"]').click();
    const detail = page.locator("#technique");
    await detail.locator(".technique-example .board").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const next = detail.locator("#technique-next");
    assert.equal(await detail.locator("#technique-prev").isDisabled(), true);
    const total = Number((await detail.locator(".technique-frames .quiz-progress").textContent()).split("/")[1]);
    assert.ok(total >= 2);
    for (let i = 1; i < total; i++) await next.click();
    assert.equal(await next.isDisabled(), true);
    assert.equal(
      await detail.locator(".technique-example .board").evaluate(b => b.classList.contains("has-hint")),
      true
    );
    await detail.locator("#technique-close").click();
    assert.equal(await page.locator('body[data-screen="menu"]').count(), 1);
    assert.ok(await page.locator("#glossary").isVisible(), "도감으로 돌아왔다");
    await page.locator('#glossary [data-technique="x-wing"]').click();
    await detail.locator("#technique-practice").click();
    await waitBoard(page);
    assert.match((await page.locator("#session-title").textContent()) ?? "", /X-Wing/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("학습 요약(7-2): 힌트 없이 끝내면 독립 성공, 힌트나 다른 해법이면 도움 받은 성공 — 같은 예제 반복은 익숙함이 아니다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const id = TUTORIAL[0].technique;
    const skills = async () => (await read(page, "sudoku.skills"))?.items?.[id];
    // 1) 힌트 없이 목표 해법으로
    await playLesson(page);
    assert.deepEqual(
      [(await skills()).independentWins, (await skills()).assistedWins, (await skills()).independentExamples.length],
      [1, 0, 1]
    );
    await backToMenu(page);
    // 2) 힌트를 본 뒤
    await playLesson(page, { hint: true });
    assert.deepEqual([(await skills()).independentWins, (await skills()).assistedWins], [1, 1]);
    await backToMenu(page);
    // 3) 다른 유효 해법(네이키드 싱글)으로 찾은 수: 완료는 되지만 목표 해법의 독립 성공이 아니다
    await playLesson(page, { place: [20, 3] });
    assert.deepEqual([(await skills()).independentWins, (await skills()).assistedWins], [1, 2]);
    await backToMenu(page);
    // 4) 같은 고정 예제를 다시 혼자: 독립 성공 횟수만 늘고 서로 다른 예제는 그대로 1개
    await playLesson(page);
    assert.deepEqual([(await skills()).independentWins, (await skills()).independentExamples.length], [2, 1]);
    // 새로고침 뒤에도 도감 줄과 상세에 단계와 횟수가 그대로
    await page.reload();
    await page.locator("#open-glossary").click();
    await page.locator("#technique-search").fill(id);
    const row = page.locator(`#glossary [data-technique="${id}"]`);
    assert.match((await row.textContent()) ?? "", /독립 성공/);
    assert.doesNotMatch((await row.textContent()) ?? "", /익숙함/);
    await row.click();
    const status = await page.locator("#technique .technique-status").textContent();
    assert.match(status ?? "", /독립 성공 · 혼자 2번\(서로 다른 예제 1개\) · 도움 받아 2번/);
    // 기존 "연습함"(practiced)과 도감 진행 수는 그대로 셈한다
    assert.equal((await read(page, `sudoku.practice.${id}`)).practiced, true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("학습 요약(7-2): 예전 practiced 표시만 있으면 연습함이고 독립 성공으로 추정하지 않는다", async () => {
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.practice.x-wing": { next: 3, practiced: true } } });
  try {
    await page.locator("#open-glossary").click();
    await page.locator("#technique-search").fill("x-wing");
    const row = page.locator('#glossary [data-technique="x-wing"]');
    assert.match((await row.textContent()) ?? "", /연습함/);
    assert.doesNotMatch((await row.textContent()) ?? "", /독립 성공/);
    assert.equal(await page.locator("#glossary .notice-slot").textContent(), `1/${ALL_TECHNIQUES.length}가지 연습함`);
    assert.equal(await raw(page, "sudoku.skills"), null);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("코스 자유 연습(7-3): 잠긴 해법 익히기 단계를 미리 해도 앞 단계는 그대로이고, 끝내면 코스 목록으로 돌아온다", async () => {
  const stage = COURSE.findIndex(s => s.kind === "practice");
  const { technique } = COURSE[stage];
  const saved = serializeGame(createPractice(technique, 0));
  const { ctx, page, errors } = await openApp({ storage: { [`sudoku.practice.${technique}`]: saved } });
  try {
    await page.locator("#open-course").click();
    const row = page.locator(`#course [data-stage="${stage + 1}"]`);
    assert.equal(await row.getAttribute("data-locked"), "true");
    assert.match((await row.textContent()) ?? "", /자유 연습/);
    // 단순 열람은 완료가 아니다: 상세가 코스 목록 위에 열리고, 닫으면 그대로
    await row.click();
    await page.locator("#technique .technique-detail").waitFor();
    assert.ok(await page.locator("#course").isVisible(), "코스 목록은 열린 채");
    await page.keyboard.press("Escape");
    assert.match((await row.textContent()) ?? "", /자유 연습/);
    assert.equal(await raw(page, "sudoku.course"), null);
    // 연습하기 → 저장된 연습 판을 이어서 코스 단계로 푼다
    await row.click();
    await page.locator("#technique-practice").click();
    await waitBoard(page);
    assert.equal(
      await page.locator("#session-title").textContent(),
      `단계별 코스 ${stage + 1}/50 · 해법 익히기 · 히든 싱글`
    );
    const [at, digit] = practiceScene(createPractice(technique, 0)).step.placements[0];
    await cell(page, at).click();
    await page.keyboard.press(String(digit));
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.equal(await page.locator("#result-next .btn-label").textContent(), "코스 목록으로");
    assert.equal((await read(page, `sudoku.practice.${technique}`)).practiced, true);
    assert.equal(await raw(page, "sudoku.course"), null, "앞의 퍼즐 단계를 완료로 적지 않는다");
    await page.locator("#result-next").click();
    await page.locator('body[data-screen="menu"]').waitFor();
    await page.locator("#course").waitFor();
    assert.match((await row.textContent()) ?? "", /완료/);
    assert.match((await page.locator('#course [data-stage="1"]').textContent()) ?? "", /다음/);
    assert.match((await page.locator('#course [data-stage="2"]').textContent()) ?? "", /자유 연습/);
    assert.match((await page.locator("#open-course").textContent()) ?? "", /1\/50/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("코스 자유 연습(7-3): 잠긴 퍼즐 단계를 끝내면 그 단계만 완료로 적히고 앞 단계는 그대로", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator("#open-course").click();
    const row = page.locator('#course [data-stage="3"]');
    assert.equal(await row.getAttribute("data-locked"), "true");
    await row.click();
    await waitBoard(page);
    assert.equal(await page.locator("#session-title").textContent(), "단계별 코스 3/50 · 입문 퍼즐");
    assert.equal(await raw(page, "sudoku.course"), null, "시작만으로는 완료가 아니다");
    const { generatePuzzle } = await import("../../js/core/generator.js");
    const made = generatePuzzle(COURSE[2].seed, COURSE[2].difficulty);
    for (let i = 0; i < 81; i++) {
      if (made.puzzle[i]) continue;
      await cell(page, i).click();
      await page.keyboard.press(String(made.solution[i]));
    }
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.deepEqual(await read(page, "sudoku.course"), { done: [2] });
    assert.equal(await page.locator("#result-next .btn-label").textContent(), "코스 목록으로");
    await page.locator("#result-next").click();
    await page.locator("#course").waitFor();
    assert.match((await page.locator('#course [data-stage="3"]').textContent()) ?? "", /완료/);
    assert.match((await page.locator('#course [data-stage="1"]').textContent()) ?? "", /다음/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("튜토리얼 처음부터(7-4): 단계 판만 처음 상태로 돌아가고 안내는 남으며, 같은 해법의 랜덤 연습은 그대로", async () => {
  const lesson = TUTORIAL[0];
  const random = generatePractice(lesson.technique, 123456);
  const randomSaved = { ...serializeGame(random), practiced: false };
  const fixed = createPractice(lesson.technique, lesson.example);
  const { ctx, page, errors } = await openApp({ storage: { [`sudoku.practice.${lesson.technique}`]: randomSaved } });
  try {
    const practiceText = await raw(page, `sudoku.practice.${lesson.technique}`);
    await page.locator("#open-tutorial").click();
    await page.locator("#tutorial [data-lesson]").first().click();
    await waitBoard(page);
    const [target] = lessonTarget();
    const other = fixed.puzzle.findIndex((d, i) => d === 0 && i !== target);
    await cell(page, other).click();
    await page.locator("#color-mode").click();
    await page.keyboard.press("1");
    await page.locator("#color-mode").click();
    await page.waitForFunction(
      ([key, at]) => JSON.parse(localStorage.getItem(key) ?? "null")?.colors?.[at] === "1",
      [`sudoku.tutorial.${lesson.id}`, other]
    );
    const before = await read(page, `sudoku.tutorial.${lesson.id}`);
    await page.locator("#open-play-tools").click();
    const restart = page.locator("#restart-puzzle");
    await restart.click();
    await restart.click(); // 두 번 눌러 확정
    await page.locator("#play-tools:not([open])").waitFor({ state: "attached" });
    await page.waitForFunction(
      ([key, id, at]) => {
        const v = JSON.parse(localStorage.getItem(key) ?? "null");
        return v && v.attemptId !== id && v.colors?.[at] !== "1";
      },
      [`sudoku.tutorial.${lesson.id}`, before.attemptId, other]
    );
    const after = await read(page, `sudoku.tutorial.${lesson.id}`);
    assert.equal(after.puzzle, fixed.puzzle.join(""), "같은 고정 예제");
    assert.equal(after.example, `${lesson.technique}#${lesson.example}`);
    assert.equal(after.origin.kind, "tutorial");
    assert.equal(await raw(page, `sudoku.practice.${lesson.technique}`), practiceText, "일반 연습 칸은 그대로");
    assert.ok(
      ((await page.locator("#hint-feedback").textContent()) ?? "").includes(lesson.guide.slice(0, 12)),
      "안내 유지"
    );
    assert.equal((await page.locator("#session-title").textContent()) ?? "", `따라 하며 배우기 1/4 · ${lesson.title}`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
