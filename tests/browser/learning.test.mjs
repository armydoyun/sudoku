// 학습 시스템(S09·S10): 해법 상세(7-1) · 학습 요약(7-2) · 코스 자유 연습(7-3) · 튜토리얼 처음부터(7-4)
// · 퀴즈 세션(7-5) · 결과→해법 상세(7-6) · 단계적 힌트(5-2). 빌드한 한 파일 배포본(deploy/index.html)을 로컬 HTTP로 연다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { serializeGame } from "../../js/core/game.js";
import { createPractice, generatePractice, practiceScene } from "../../js/core/practice.js";
import { COURSE } from "../../js/core/course.js";
import { SUMMARY } from "../../js/core/glossary.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { newSession } from "../../js/core/quiz-session.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { closeByEscape, openHomeRow, openResultMore, openSettings, waitSaved, savesDone } from "./helpers/app.mjs";

const env = singleFileSuite("learning");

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
    await openHomeRow(page, "#open-glossary");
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
    await openHomeRow(page, "#open-glossary");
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
    await openHomeRow(page, "#open-glossary");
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
    await openHomeRow(page, "#open-glossary");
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
    await openHomeRow(page, "#open-course");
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
    await openHomeRow(page, "#open-course");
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
    await page.locator("#open-game-menu").click();
    const restart = page.locator("#restart-puzzle");
    await restart.click();
    await restart.click(); // 두 번 눌러 확정
    await page.locator("#game-menu:not([open])").waitFor({ state: "attached" });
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

// ---- 해법 퀴즈 세션(S10, 설계 §7-5) ----

/** 문제의 해법을 정한 저장 라운드(문제는 아직 만들기 전) */
const quizOf = (techniques, roundId = "t1abc") => {
  const s = newSession(roundId, "basic", 777);
  s.picks = s.picks.map((p, i) => ({ ...p, technique: techniques[i] ?? techniques.at(-1) }));
  return s;
};
/** 퀴즈 Worker 스텁: localStorage의 test.fail에 든 해법은 문제를 만들지 못하고(null), test.hold가 있으면 응답하지 않는다 */
const stubQuizWorker = () => {
  const Real = window.Worker;
  window.Worker = class extends Real {
    postMessage(msg, ...rest) {
      if (msg?.task === "quiz") {
        if (localStorage.getItem("test.hold")) return;
        const fail = JSON.parse(localStorage.getItem("test.fail") ?? "[]");
        if (fail.includes(msg.args[0].technique)) {
          setTimeout(() => this.onmessage?.({ data: { id: msg.id, result: null } }), 0);
          return;
        }
      }
      super.postMessage(msg, ...rest);
    }
  };
};
/** 라운드의 확정된 부분(라운드 ID·문제 번호·답한 문제): 미리 만들어 두는 다음 문제의 저장은 제외한다 */
const quizCore = async page => {
  const q = await read(page, "sudoku.quiz");
  return JSON.stringify({
    round: q.roundId,
    index: q.index,
    finished: q.finished,
    answered: q.items.filter(i => i.status === "answered"),
  });
};
const quizOptions = page => page.locator("#quiz .quiz-option");
const quizProgress = async page => ((await page.locator("#quiz .quiz-progress").textContent()) ?? "").trim();
/** 지금 문제의 정답 보기를 누른다(정답은 pick의 해법) */
const answerRight = async (page, technique) => {
  await quizOptions(page).first().waitFor();
  await page.locator(`#quiz .quiz-option[data-technique="${technique}"]`).click();
};
const answerWrong = async (page, technique) => {
  await quizOptions(page).first().waitFor();
  await page.locator(`#quiz .quiz-option:not([data-technique="${technique}"])`).first().click();
};

test("퀴즈 재개(7-5): 4번째 문제에서 닫았다 열면 이어서 풀고, 답한 직후 새로고침해도 정답을 다시 세지 않는다", async () => {
  const picks = quizOf(["hidden-single"]);
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.quiz": picks } });
  try {
    await openHomeRow(page, "#open-quiz");
    for (let i = 0; i < 3; i++) {
      await (i === 1 ? answerWrong : answerRight)(page, "hidden-single");
      await page.locator("#quiz-next").click();
    }
    await quizOptions(page).first().waitFor();
    assert.equal(await quizProgress(page), "4/10 · 맞힘 2");
    await page.keyboard.press("Escape");
    await page.locator("#quiz").waitFor({ state: "hidden" });
    // 다음 문제로 넘어간 저장은 클릭 뒤 비동기 → 저장소에 index 3이 적힐 때까지 기다린 뒤 읽는다
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.quiz") ?? "null")?.index === 3);
    const saved = await read(page, "sudoku.quiz");
    assert.equal(saved.index, 3);
    assert.deepEqual(
      saved.items.slice(0, 3).map(i => [i.status, i.verdict]),
      [
        ["answered", "right"],
        ["answered", "wrong"],
        ["answered", "right"],
      ]
    );
    // 닫았다 열기: 4번째 문제 그대로, 점수 그대로
    await openHomeRow(page, "#open-quiz");
    await quizOptions(page).first().waitFor();
    assert.equal(await quizProgress(page), "4/10 · 맞힘 2");
    // 4번째에 답하고(저장된 뒤) 새로고침 → 다시 열면 답한 모양(고른 보기·해설)이 그대로이고 맞힘은 3
    await answerRight(page, "hidden-single");
    assert.equal(await quizProgress(page), "4/10 · 맞힘 3");
    await waitSaved(page, "sudoku.quiz", quiz => quiz.items[3].status === "answered");
    await page.reload();
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz .quiz-option.is-correct").waitFor();
    assert.equal(await quizProgress(page), "4/10 · 맞힘 3");
    assert.equal(await quizOptions(page).evaluateAll(list => list.every(b => b.disabled)), true);
    assert.equal(await page.locator("#quiz-next").isDisabled(), false);
    assert.ok(((await page.locator("#quiz .quiz-summary").textContent()) ?? "").length > 10);
    // 답한 것은 네 문제뿐이다: 5번째는 미리 만들어 두기만 하고(ready) 그 뒤는 아직 만들지 않았다
    await waitSaved(page, "sudoku.quiz", quiz => quiz.items[4].status !== "pending");
    const after = await read(page, "sudoku.quiz");
    assert.equal(after.index, 3);
    assert.deepEqual(
      after.items.map(i => i.status),
      [...Array(4).fill("answered"), "ready", ...Array(5).fill("pending")]
    );
    assert.deepEqual(
      after.items.map(i => i.verdict),
      ["right", "wrong", "right", "right", ...Array(6).fill(undefined)]
    );
    // 같은 문제를 다시 눌러도(비활성) 판정은 그대로, 다음 문제로 넘어가면 5번째
    await page.locator("#quiz-next").click();
    await quizOptions(page).first().waitFor();
    assert.equal(await quizProgress(page), "5/10 · 맞힘 3");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 복귀(7-5·7-6): 오답에서 연습하고 퀴즈로 돌아오면 같은 문제의 피드백이고, 해법 상세에서도 돌아온다 — 기록은 한 번만", async () => {
  const technique = "hidden-single";
  const practice = serializeGame(createPractice(technique, 0));
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.quiz": quizOf([technique]), [`sudoku.practice.${technique}`]: practice },
  });
  try {
    await openHomeRow(page, "#open-quiz");
    await answerWrong(page, technique);
    assert.match((await page.locator("#quiz .quiz-verdict").textContent()) ?? "", /아쉬워요/);
    // 해법 상세: 퀴즈 위에 열리고, 닫으면 같은 피드백 화면
    await page.locator("#quiz-detail").click();
    await page.locator("#technique .technique-detail").waitFor();
    assert.ok(await page.locator("#quiz").isVisible());
    await page.keyboard.press("Escape");
    assert.match((await page.locator("#quiz .quiz-verdict").textContent()) ?? "", /아쉬워요/);
    await waitSaved(page, "sudoku.quiz", quiz => quiz.items[0].status === "answered");
    const before = await quizCore(page);
    // 연습: 퀴즈 창이 닫히고 저장된 연습 판을 이어서 푼다
    await page.locator("#quiz-practice").click();
    await waitBoard(page);
    assert.equal(await page.locator("#session-title").textContent(), "해법 연습 · 히든 싱글");
    await savesDone(page);
    assert.equal(await quizCore(page), before, "연습 중에도 퀴즈 라운드는 그대로");
    const [at, digit] = practiceScene(createPractice(technique, 0)).step.placements[0];
    await cell(page, at).click();
    await page.keyboard.press(String(digit));
    await page.locator("#result-card:not([hidden])").waitFor();
    await waitSaved(page, "sudoku.attempts", attempts => attempts.done.length > 0);
    const { done } = await read(page, "sudoku.attempts");
    assert.equal(done.length, 1, "연습 완료를 한 번 적었다");
    assert.equal(await page.locator("#result-back .btn-label").textContent(), "퀴즈로 돌아가기");
    await page.locator("#result-back").click();
    await page.locator('body[data-screen="menu"]').waitFor();
    await page.locator("#quiz .quiz-option.is-wrong").waitFor();
    assert.equal(await quizProgress(page), "1/10 · 맞힘 0");
    assert.equal(await page.locator("#quiz-next").isDisabled(), false, "다음 문제로 자동으로 넘어가지 않는다");
    await waitSaved(page, `sudoku.practice.${technique}`, game => game.practiced === true);
    await savesDone(page);
    assert.equal(await quizCore(page), before, "돌아와도 라운드·점수는 그대로");
    assert.deepEqual((await read(page, "sudoku.attempts")).done, done, "완료를 다시 세지 않는다");
    assert.equal((await read(page, `sudoku.practice.${technique}`)).practiced, true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 범위 변경(7-5): 진행이 있으면 새 라운드를 확인하고, 취소하면 그대로, 진행이 없으면 바로 바꾼다", async () => {
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.quiz": quizOf(["hidden-single"], "keep1") } });
  try {
    await openHomeRow(page, "#open-quiz");
    // 진행이 없으면 확인 없이 바꾼다
    await quizOptions(page).first().waitFor();
    await page.locator('#quiz-level [data-value="advanced"]').click();
    await quizOptions(page).first().waitFor();
    await waitSaved(page, "sudoku.quiz", quiz => quiz.level === "advanced");
    const fresh = await read(page, "sudoku.quiz");
    assert.equal(fresh.level, "advanced");
    assert.notEqual(fresh.roundId, "keep1");
    // 한 문제 답한 뒤에는 확인한다
    await answerRight(page, fresh.picks[0].technique);
    // 답이 저장소에 적힐 때까지 기다린 뒤의 값을 "묻는 동안 그대로"의 기준으로 삼는다(저장은 클릭 뒤 비동기)
    await page.waitForFunction(() =>
      JSON.parse(localStorage.getItem("sudoku.quiz") ?? "null")?.items?.some(i => i.status === "answered")
    );
    const kept = await quizCore(page);
    await page.locator('#quiz-level [data-value="expert"]').click();
    await page.locator("#quiz-switch-confirm").waitFor();
    await savesDone(page);
    assert.equal(await quizCore(page), kept, "묻는 동안 저장은 그대로");
    await page.locator("#quiz-switch-cancel").click();
    await page.locator("#quiz .quiz-option.is-correct").waitFor();
    await savesDone(page);
    assert.equal(await quizCore(page), kept);
    // 다시 바꾸려고 두 번 눌러 확정 → 새 라운드(1번 문제, 맞힘 0)
    await page.locator('#quiz-level [data-value="expert"]').click();
    const confirm = page.locator("#quiz-switch-confirm");
    await confirm.click();
    await confirm.click();
    await quizOptions(page).first().waitFor();
    assert.equal(await quizProgress(page), "1/10 · 맞힘 0");
    await waitSaved(page, "sudoku.quiz", quiz => quiz.level === "expert");
    const next = await read(page, "sudoku.quiz");
    assert.equal(next.level, "expert");
    assert.notEqual(next.roundId, fresh.roundId);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 생성 실패(7-5): 2문제를 만들지 못해도 오답이 아니고 점수 분모는 답한 8문제, 전 문제 실패도 끝낼 수 있다", async () => {
  const hs = "hidden-single";
  const picks = quizOf([hs, hs, hs, "x-wing", hs, hs, "swordfish", hs, hs, hs]);
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.quiz": picks, "test.fail": ["x-wing", "swordfish"] },
    init: stubQuizWorker,
  });
  try {
    await openHomeRow(page, "#open-quiz");
    for (let i = 0; i < 10; i++) {
      const technique = picks.picks[i].technique;
      if (technique === "x-wing" || technique === "swordfish") {
        await page.locator("#quiz-retry").waitFor();
        assert.match((await page.locator("#quiz .quiz-question").first().textContent()) ?? "", /만들지 못했어요/);
        assert.equal(await page.locator("#quiz-next").isDisabled(), false);
      } else await answerRight(page, technique);
      await page.locator("#quiz-next").click();
    }
    await page.locator("#quiz .quiz-score").waitFor();
    assert.equal(await page.locator("#quiz .quiz-score").textContent(), "8/8");
    assert.equal(
      await page.locator("#quiz .quiz-score-line").textContent(),
      "10개 중 8개 답변 · 8/8 정답 · 2개 생성 불가"
    );
    await waitSaved(page, "sudoku.quiz", quiz => quiz.finished);
    const saved = await read(page, "sudoku.quiz");
    assert.deepEqual(saved.items.map(i => i.status).filter(s => s === "unavailable").length, 2);
    // 결과를 연 채 새로고침해도 같은 결과
    await page.reload();
    await openHomeRow(page, "#open-quiz");
    assert.equal(
      await page.locator("#quiz .quiz-score-line").textContent(),
      "10개 중 8개 답변 · 8/8 정답 · 2개 생성 불가"
    );
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 전 문제 생성 실패(7-5): '채점할 문제 없음'으로 끝나고, 다시 만들기는 몇 번이든 무한 반복하지 않는다", async () => {
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.quiz": quizOf(["hidden-single"]), "test.fail": ["hidden-single"] },
    init: stubQuizWorker,
  });
  try {
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz-retry").waitFor();
    // 명시적으로 다시 만들어도 같은 결과: 한 번 더 시도하고 멈춘다
    await page.locator("#quiz-retry").click();
    await page.locator("#quiz-retry").waitFor();
    for (let i = 0; i < 10; i++) {
      await page.locator("#quiz-retry").waitFor();
      await page.locator("#quiz-next").click();
    }
    await page.locator("#quiz .quiz-score").waitFor();
    assert.equal(await page.locator("#quiz .quiz-score").textContent(), "–");
    assert.equal(await page.locator("#quiz .quiz-score-line").textContent(), "채점할 문제 없음 · 10개 생성 불가");
    assert.equal(await page.locator("#quiz .quiz-verdict").count(), 0, "0%라는 말은 없다");
    await waitSaved(page, "sudoku.quiz", quiz => quiz.finished);
    assert.equal(
      (await read(page, "sudoku.quiz")).items.every(i => i.status === "unavailable"),
      true
    );
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 취소(7-5, §4-6): 문제를 만드는 중에 닫으면 계산을 멈추고 실패도 오답도 기록하지 않으며, 다시 열면 이어서 만든다", async () => {
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.quiz": quizOf(["hidden-single"]), "test.hold": 1 },
    init: stubQuizWorker,
  });
  try {
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz .quiz-loading").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#quiz").waitFor({ state: "hidden" });
    await savesDone(page);
    const saved = await read(page, "sudoku.quiz");
    assert.equal(
      saved.items.every(i => i.status === "pending"),
      true
    );
    assert.equal(saved.index, 0);
    await page.evaluate(() => localStorage.removeItem("test.hold"));
    await openHomeRow(page, "#open-quiz");
    await quizOptions(page).first().waitFor();
    assert.equal(await quizProgress(page), "1/10 · 맞힘 0");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("퀴즈 백업(7-5): 풀던 라운드와 학습 요약이 백업에 담기고, 가져오면 그대로 이어서 푼다(없는 예전 백업은 빈 라운드)", async () => {
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.quiz": quizOf(["hidden-single"]) } });
  try {
    await openHomeRow(page, "#open-quiz");
    await answerRight(page, "hidden-single");
    await page.keyboard.press("Escape");
    await page.locator("#quiz").waitFor({ state: "hidden" });
    await page.evaluate(() =>
      localStorage.setItem(
        "sudoku.skills",
        JSON.stringify({ v: 1, items: { "x-wing": { independentWins: 2, independentExamples: ["a"] } } })
      )
    );
    await waitSaved(page, "sudoku.quiz", quiz => quiz.items[0].status === "answered");
    const quiz = await quizCore(page);
    await openSettings(page, "data");
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-export").click()]);
    const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.equal(file.data["sudoku.quiz"].items[0].status, "answered");
    assert.equal(file.data["sudoku.quiz"].roundId, "t1abc");
    assert.equal(file.data["sudoku.skills"].items["x-wing"].independentWins, 2);
    await page.locator("#settings-close").click();
    await page.evaluate(() => {
      localStorage.removeItem("sudoku.quiz");
      localStorage.removeItem("sudoku.skills");
    });
    await openSettings(page, "data");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    await page.locator("#backup-restore").waitFor();
    await page.waitForFunction(() => !document.querySelector("#backup-restore")?.disabled);
    await page.locator("#backup-restore").click();
    await Promise.all([page.waitForEvent("load"), page.locator("#backup-restore").click()]);
    await page.locator("#mode-list .menu-row").first().waitFor();
    assert.equal(await quizCore(page), quiz);
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz .quiz-option.is-correct").waitFor();
    assert.equal(await quizProgress(page), "1/10 · 맞힘 1");
    // 학습 요약도 돌아왔다
    await page.locator("#quiz-close").click();
    await openHomeRow(page, "#open-glossary");
    await page.locator("#technique-search").fill("x-wing");
    assert.match((await page.locator('#glossary [data-technique="x-wing"]').textContent()) ?? "", /독립 성공/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("결과→해법 상세(7-6): 풀이기가 사용한 해법을 눌러 상세를 열고 닫아도 완료는 다시 세지 않으며, 다음 퍼즐을 막지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const { generatePuzzle } = await import("../../js/core/generator.js");
    const level = "hard";
    // 기초 해법만이 아닌 판: 풀이기 요약에 중급 이상 해법이 있는 번호를 찾는다
    let made = null;
    for (let seed = 4000; seed < 4040 && !made; seed++) {
      const g = generatePuzzle(seed, level);
      if (Object.keys(g.rating?.counts ?? {}).length > 1) made = { seed, g };
    }
    assert.ok(made, "해법 요약이 있는 판을 찾았다");
    await page.locator("#open-difficulty").click();
    await page.locator(`#open-difficulty-list [data-value="${level}"]`).click();
    await page.locator("#open-seed").fill(String(made.seed));
    await page.locator("#open-seed-go").click();
    await waitBoard(page);
    for (let i = 0; i < 81; i++) {
      if (made.g.puzzle[i]) continue;
      await cell(page, i).click();
      await page.keyboard.press(String(made.g.solution[i]));
    }
    await page.locator("#result-card:not([hidden])").waitFor();
    const summary = page.locator("#result-techniques");
    const text = (await summary.textContent()) ?? "";
    assert.match(text, /^풀이기가 사용한 해법: /, "집계 주체를 밝힌다");
    const records = await raw(page, "sudoku.records");
    const attempts = await raw(page, "sudoku.attempts");
    const buttons = summary.locator("button[data-technique]");
    if (await buttons.count()) {
      await openResultMore(page); // 퍼즐 분석은 더 보기 창에 있다
      const id = await buttons.first().getAttribute("data-technique");
      await buttons.first().click();
      await page.locator("#technique .technique-detail").waitFor();
      assert.equal(await page.locator("#technique .technique-detail").getAttribute("data-technique"), id);
      await page.keyboard.press("Escape");
      await page.locator("#technique").waitFor({ state: "hidden" });
      assert.equal(
        await buttons.first().evaluate(node => node === document.activeElement),
        true,
        "닫으면 누른 해법으로 초점이 돌아온다"
      );
      await closeByEscape(page, "#result-tools");
    }
    assert.equal(await raw(page, "sudoku.records"), records);
    assert.equal(await raw(page, "sudoku.attempts"), attempts);
    assert.equal(await page.locator("#result-next").isEnabled(), true);
    await page.locator("#result-next").click();
    await waitBoard(page);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

// ---- 단계적 힌트(5-2): 설정으로 켜는 선택 기능. 기존 힌트 결과만 재사용한다 ----

const hintSurface = page =>
  page.evaluate(() => {
    const card = document.querySelector("#hint-card");
    const attrs = [...card.querySelectorAll("*"), card].flatMap(e => [
      e.getAttribute("aria-label"),
      e.getAttribute("title"),
      e.getAttribute("aria-description"),
      e.getAttribute("aria-valuetext"),
    ]);
    return {
      text: card.textContent,
      attrs: attrs.filter(Boolean).join(" | "),
      tip: document.querySelector("#hint-timeline-tip")?.textContent ?? "",
      apply: document.querySelector("#hint-apply")?.textContent ?? "",
    };
  });

test("단계적 힌트(5-2): 켜면 해법 → 살펴볼 곳 → 근거 → 결론 순서이고 결론 전에는 칸·숫자·적용 버튼이 드러나지 않는다", async () => {
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.settings": { hintStaged: true } } });
  try {
    await page.locator("#open-tutorial").click();
    await page.locator("#tutorial [data-lesson]").first().click();
    await waitBoard(page);
    const [at, digit] = lessonTarget();
    const cellText = `${Math.floor(at / 9) + 1}행 ${(at % 9) + 1}열`;
    const boardBefore = await page.evaluate(() =>
      [...document.querySelectorAll(".cell")].map(c => c.textContent).join("")
    );
    await page.locator("#hint-step").click();
    await waitHint(page);
    // 1단계: 해법 이름만
    assert.equal((await page.locator("#hint-chip").textContent()).trim(), "해법");
    let s = await hintSurface(page);
    assert.ok(s.text.includes("로 찾을 수 있어요"), s.text);
    for (const part of [s.text, s.attrs, s.tip]) {
      assert.ok(!part.includes(cellText), `칸 이름이 새면 안 된다: ${part}`);
    }
    assert.equal(await page.locator("#hint-apply").isDisabled(), true, "결론 전에는 적용할 수 없다");
    assert.ok(!s.apply.includes(String(digit)) || !/넣기/.test(s.apply), s.apply);
    assert.ok(!s.attrs.includes("넣을 숫자"), s.attrs);
    // 2단계: 살펴볼 곳(있다면) — 칸·숫자 없이 영역만
    await page.getByRole("button", { name: "다음 장면" }).click();
    s = await hintSurface(page);
    assert.ok(!s.text.includes(cellText) || /살펴보세요/.test(s.text), s.text);
    assert.equal(await page.locator("#hint-apply").isDisabled(), true);
    // 닫아도 판은 그대로, 힌트 횟수는 한 번
    await page.keyboard.press("Escape");
    const boardAfter = await page.evaluate(() =>
      [...document.querySelectorAll(".cell")].map(c => c.textContent).join("")
    );
    assert.equal(boardAfter, boardBefore, "단계를 보다 닫아도 판은 바뀌지 않는다");
    const hints = await page.evaluate(() =>
      Object.entries(localStorage)
        .map(([, v]) => {
          try {
            return JSON.parse(v)?.hints;
          } catch {
            return undefined;
          }
        })
        .filter(h => typeof h === "number")
    );
    assert.ok(
      hints.every(h => h <= 1),
      `힌트 횟수는 한 번만: ${hints}`
    );
    // 다시 열어 마지막 장면까지 가면 그때 적용할 수 있다
    await page.locator("#hint-step").click();
    await waitHint(page);
    await page.getByRole("button", { name: "결과로 건너뛰기" }).click();
    assert.equal(await page.locator("#hint-apply").isDisabled(), false, "마지막 장면에서 적용");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("단계적 힌트(5-2): 꺼져 있으면(기본) 장면 구성이 그대로다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator("#open-tutorial").click();
    await page.locator("#tutorial [data-lesson]").first().click();
    await waitBoard(page);
    await page.locator("#hint-step").click();
    await waitHint(page);
    assert.notEqual((await page.locator("#hint-chip").textContent()).trim(), "해법", "기본은 켜지지 않는다");
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
