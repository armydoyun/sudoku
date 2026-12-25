// 학습: 해법 연습·도감·튜토리얼·코스·퀴즈(읽기 전용 판 포함).
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { place, serializeGame } from "../../js/core/game.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { COURSE, COURSE_INTRO } from "../../js/core/course.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  openPuzzle,
  waitBoard,
  boardDigits,
  cell,
  solveAll,
  waitHint,
  savePractice,
  chooseTechnique,
  hintText,
  openHomeRow,
  waitSaved,
} from "./helpers/app.mjs";

const env = singleFileSuite("learning-flows");
const openApp = createOpenApp(env);

test("해법 연습은 히든 싱글을 한 칸에 적용하면 빈칸이 남아도 끝난다", async () => {
  const { ctx, page } = await openApp();
  await savePractice(page, "hidden-single");
  await chooseTechnique(page, "hidden-single");
  await waitBoard(page);
  const original = await boardDigits(page);
  assert.equal(await page.locator("#session-title").textContent(), "해법 연습 · 히든 싱글");
  await cell(page, 31).click();
  await page.keyboard.press("1");
  assert.equal(await page.locator("#result-card").isVisible(), false);
  await page.keyboard.press("7");
  await page.locator("#result-card").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "해법 적용 완료");
  assert.ok((await boardDigits(page)).includes(0));
  // 다음 판은 새로 만든 판(Worker)
  await page.locator("#result-next").click();
  await waitBoard(page);
  assert.equal(await page.locator("#result-card").isVisible(), false);
  assert.notDeepEqual(await boardDigits(page), original);
  assert.equal(await page.locator("#session-title").textContent(), "해법 연습 · 히든 싱글");
  await ctx.close();
});

test("좁은 홈에서는 따라 하며 배우기가 입문 위에 한 번만 나온다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  const tutorial = page.locator("#open-tutorial");
  const intro = page.locator('[data-difficulty="intro"]');
  assert.equal(await tutorial.count(), 1);
  assert.ok((await tutorial.boundingBox()).y < (await intro.boundingBox()).y);
  await tutorial.tap();
  assert.ok(await page.locator("#tutorial").isVisible());
  await ctx.close();
});

test("따라 하며 배우기: 단계 목록에서 열고, 안내를 보며 풀면 결과 카드의 다음 퍼즐로 다음 단계가 열린다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  const row = page.locator("#open-tutorial");
  assert.match((await row.textContent()) ?? "", /따라 하며 배우기.*0\/4/);
  await row.click();
  const lessons = page.locator("#tutorial [data-lesson]");
  assert.equal(await lessons.count(), TUTORIAL.length);
  // 처음 열면 아직 안 한 첫 단계에 초점
  assert.equal(await lessons.first().evaluate(node => node === document.activeElement), true);
  await lessons.first().click();
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), `따라 하며 배우기 1/4 · ${TUTORIAL[0].title}`);
  assert.equal(await page.locator("#hint-feedback").textContent(), TUTORIAL[0].guide);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // 1단계(풀 하우스)를 풀면 결과 카드의 "다음 퍼즐"이 2단계를 연다
  const [[cellIndex, digit]] = practiceScene(createPractice(TUTORIAL[0].technique, 0)).step.placements;
  await cell(page, cellIndex).click();
  await page.keyboard.press(String(digit));
  await page.locator("#result-card").waitFor();
  await page.locator("#result-next").click();
  // 다음 판은 저장 전환을 마친 뒤에 놓인다(결과 카드가 닫힐 때까지 기다린다)
  await page.locator("#result-card").waitFor({ state: "hidden" });
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), `따라 하며 배우기 2/4 · ${TUTORIAL[1].title}`);
  assert.equal(await page.locator("#hint-feedback").textContent(), TUTORIAL[1].guide);
  // 메뉴로 돌아가면 진행(1/4)이 보이고, 해법 연습으로 같은 판을 열면 배우기 안내는 없다
  await page.keyboard.press("Escape");
  assert.match((await page.locator("#open-tutorial").textContent()) ?? "", /1\/4/);
  await chooseTechnique(page, "hidden-single");
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "해법 연습 · 히든 싱글");
  assert.notEqual(await page.locator("#hint-feedback").textContent(), TUTORIAL[1].guide);
  // 해법 연습은 안내 아래 이름의 뜻을 보인다
  assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /이름 · .*숨어\(hidden\)/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("네이키드 싱글의 두 번째 정답을 넣거나 저장된 판에서 이어서 열면 완료된다", async () => {
  const { ctx, page } = await openApp();
  await savePractice(page, "naked-single");
  await chooseTechnique(page, "naked-single");
  await waitBoard(page);
  await cell(page, 67).click();
  await page.keyboard.press("8");
  await page.locator("#result-card").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "해법 적용 완료");

  await page.locator("#result-home").click();
  const previouslySaved = createPractice("naked-single");
  place(previouslySaved, 67, 8);
  await page.evaluate(
    raw => localStorage.setItem("sudoku.practice.naked-single", raw),
    JSON.stringify(serializeGame(previouslySaved))
  );
  await chooseTechnique(page, "naked-single");
  await page.locator("#result-card").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "해법 적용 완료");
  await ctx.close();
});

test("해법 도감: 좁은 화면에서 등급과 전체 검색으로 해법을 찾아 연습한다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  const trigger = page.locator("#open-glossary");
  assert.equal(await page.locator("#practice-controls").count(), 0);
  await openHomeRow(page, "#open-glossary");
  const picker = page.getByRole("dialog", { name: "해법 도감" });
  const rows = picker.locator("[data-technique]");
  assert.equal(await rows.count(), 3);
  const seen = new Set();
  for (const name of ["기초", "중급", "고급", "전문가", "확장"]) {
    await picker.getByRole("button", { name, exact: true }).click();
    assert.ok((await rows.count()) < ALL_TECHNIQUES.length);
    for (const id of await rows.evaluateAll(nodes => nodes.map(node => node.dataset.technique))) seen.add(id);
  }
  assert.deepEqual([...seen].sort(), ALL_TECHNIQUES.map(({ id }) => id).sort());
  await page.keyboard.press("Escape");
  await picker.waitFor({ state: "hidden" });
  assert.ok(await trigger.evaluate(node => node === document.activeElement));
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  await openHomeRow(page, "#open-glossary");
  assert.equal(await picker.getByRole("button", { name: "확장", exact: true }).getAttribute("aria-pressed"), "true");

  const search = picker.getByRole("searchbox", { name: "전체 등급 검색" });
  await search.fill("윙");
  assert.ok(await picker.locator('[data-technique="x-wing"]').isVisible());
  await search.fill("Franken");
  assert.equal(await rows.count(), 1);
  assert.ok(await picker.locator('[data-technique="franken-swordfish"]').isVisible());
  await search.fill("Remote Pairs");
  assert.equal(await rows.count(), 1);
  assert.ok(await picker.locator('[data-technique="remote-pairs"]').isVisible());
  await search.fill("없는 해법");
  assert.ok(await picker.getByText("해당하는 해법이 없어요.").isVisible());
  await search.fill("ALS Chain");
  assert.equal(await rows.count(), 1);
  await search.press("ArrowDown");
  assert.ok(await rows.first().evaluate(node => node === document.activeElement));
  await page.keyboard.press("Enter");
  // Enter도 연습이 아니라 해법 상세를 연다(설계 §7-1) — 연습은 상세의 "연습하기"로
  await page.locator("#technique-practice").click();
  await picker.waitFor({ state: "hidden" });
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "해법 연습 · ALS 체인");
  await page.locator("#hint-step").click();
  assert.match((await page.locator("#hint-chip").textContent()) ?? "", /ALS 체인/);
  await ctx.close();
});

test("리모트 페어와 프랑켄 소드피시를 도감에서 열고 힌트를 적용한다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    for (const [id, label] of [
      ["remote-pairs", "리모트 페어"],
      ["franken-swordfish", "프랑켄 소드피시"],
    ]) {
      await savePractice(page, id);
      await chooseTechnique(page, id);
      await waitBoard(page);
      await page.locator("#hint-step").click();
      assert.ok((await page.locator("#hint-chip").textContent()).includes(label));
      const next = page.getByRole("button", { name: "다음 장면", exact: true });
      for (let i = 0; i < 8 && (await next.isEnabled()); i++) await next.click();
      await page.locator("#hint-apply").click();
      await page.getByText("해법 적용 완료", { exact: true }).waitFor();
      await page.locator("#result-home").click();
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("데스 블로섬과 니시오 강제 체인의 자세한 근거와 요약을 보고 적용한다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    for (const [id, name, evidence] of [
      ["death-blossom", "데스 블로섬", /후보 묶음/],
      ["forcing-chain", "강제 체인 (니시오)", /가정해 봐요/],
    ]) {
      await savePractice(page, id);
      await chooseTechnique(page, id);
      await waitBoard(page);
      await page.locator("#hint-step").click();
      assert.ok((await page.locator("#hint-chip").textContent()).includes(name));
      assert.match(await hintText(page), evidence);
      assert.equal(await page.locator("#hint-apply").isDisabled(), true);
      if (id === "forcing-chain") {
        await page.keyboard.press("ArrowRight");
        assert.match(await hintText(page), /같은 8열에 있는 3행 8열의 7.*빠져요/);
        assert.equal(await page.locator('.hint-candidates[data-cell="25"] .mark-assumed-out').textContent(), "7");
        assert.equal(await page.locator('.hint-candidates[data-cell="25"] .mark-assumed-in').textContent(), "3");
        await page.keyboard.press("Home");
      }
      const detail = page.locator("#hint-detail-toggle");
      await detail.click();
      assert.equal(await page.locator("#hint-dots").textContent(), "1/2");
      await detail.click();
      await page.keyboard.press("End");
      assert.equal(await page.locator("#hint-apply .btn-label").textContent(), "후보 지우기");
      await page.locator("#hint-apply").click();
      await page.getByText("해법 적용 완료", { exact: true }).waitFor();
      await page.locator("#result-home").click();
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("X-Wing 연습은 후보를 모두 지워야 끝나고 일반 게임의 저장을 지킨다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  const { puzzle, solution } = await openPuzzle(page);
  const target = puzzle.indexOf(0);
  await cell(page, target).click();
  await page.locator(`#pad button[data-value="${solution[target]}"]`).click();
  await page.locator("#go-home").click();
  await savePractice(page, "x-wing");
  await chooseTechnique(page, "x-wing");
  await waitBoard(page);
  const original = await page.locator(".cell").evaluateAll(cells => cells.map(cell => cell.getAttribute("aria-label")));
  const remove = async index => {
    await cell(page, index).click();
    await page.locator('#pad button[data-value="7"]').click();
  };
  await remove(32);
  assert.equal(await page.locator("#result-card").isVisible(), false);
  await page.locator("#go-home").click();
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await waitSaved(page, "sudoku.practice.x-wing", game => !(game.notes[32] & (1 << 6))); // 32번 칸의 메모 7을 지웠다
  await page.reload();
  await chooseTechnique(page, "x-wing");
  await waitBoard(page);
  assert.doesNotMatch((await cell(page, 32).getAttribute("aria-label")) ?? "", /메모[^,]*\b7\b/);
  await page.locator("#hint-step").click();
  assert.match((await page.locator("#hint-chip").textContent()) ?? "", /X-Wing/);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  for (let scene = 0; scene < 10 && (await next.isEnabled()); scene++) await next.click();
  await page.locator("#hint-apply").click();
  await page.locator("#result-card").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "해법 적용 완료");
  assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.records")), null);
  await page.locator("#result-home").click();
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  // 끝낸 연습을 다시 열면 새로 만든 판
  await chooseTechnique(page, "x-wing");
  await waitBoard(page);
  assert.notDeepEqual(
    await page.locator(".cell").evaluateAll(cells => cells.map(cell => cell.getAttribute("aria-label"))),
    original
  );
  await page.locator("#go-home").click();
  await openHomeRow(page, "#continue-game");
  await waitBoard(page);
  assert.equal(await cell(page, target).textContent(), String(solution[target]));
  await ctx.close();
});

test("단계별 코스: 첫 단계만 열려 있고, 퍼즐 단계를 끝내면 적히고 결과 카드의 다음 퍼즐로 다음 단계가 열린다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  const row = page.locator("#open-course");
  assert.match((await row.textContent()) ?? "", /단계별 코스.*0\/50/);
  await openHomeRow(page, "#open-course");
  const stages = page.locator("#course [data-stage]");
  assert.equal(await stages.count(), COURSE.length);
  assert.equal(await stages.nth(0).isDisabled(), false);
  // 아직 열리지 않은 단계는 누를 수 있다(자유 연습, 설계 §7-3) — 잠금은 data-locked와 "자유 연습" 표시로 드러난다
  assert.equal(await stages.nth(1).isDisabled(), false);
  assert.equal(await stages.nth(1).getAttribute("data-locked"), "true");
  assert.match((await stages.nth(1).textContent()) ?? "", /자유 연습/);
  assert.equal(await page.locator("#course .course-chapter").count(), 9);
  assert.equal(await stages.nth(0).evaluate(node => node === document.activeElement), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await stages.nth(0).click();
  await waitBoard(page);
  const [first, second] = COURSE;
  assert.equal(await page.locator("#session-title").textContent(), "단계별 코스 1/50 · 입문 퍼즐");
  await solveAll(page, generate(first.seed, first.difficulty));
  await page.locator("#result-next").click();
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "단계별 코스 2/50 · 입문 퍼즐");
  assert.deepEqual(await boardDigits(page), generate(second.seed, second.difficulty).puzzle);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.course") ?? "null")), {
    done: [0],
  });
  // 메뉴: 1/50, 지도에서 두 번째 단계가 "다음"으로 열리고 세 번째는 잠겨 있다
  await page.keyboard.press("Escape");
  assert.match((await page.locator("#open-course").textContent()) ?? "", /1\/50/);
  await openHomeRow(page, "#open-course");
  assert.match((await stages.nth(0).textContent()) ?? "", /완료/);
  assert.match((await stages.nth(1).textContent()) ?? "", /다음/);
  assert.equal(await stages.nth(2).getAttribute("data-locked"), "true");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("단계별 코스: 해법 익히기 단계는 판 아래에 그 해법의 도입 설명을 보이고, 따로 연 해법 연습은 이름의 뜻을 보인다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  const stage = COURSE.findIndex(s => s.kind === "practice");
  const { technique } = /** @type {{ technique: string }} */ (COURSE[stage]);
  // 앞의 퍼즐 단계를 끝낸 것으로 두면 첫 해법 익히기 단계가 열린다
  await page.evaluate(
    done => localStorage.setItem("sudoku.course", JSON.stringify({ done })),
    Array.from({ length: stage }, (_, i) => i)
  );
  await page.reload();
  await openHomeRow(page, "#open-course");
  await page.locator(`#course [data-stage="${stage + 1}"]`).click();
  await waitBoard(page);
  const feedback = page.locator("#hint-feedback");
  assert.equal(await feedback.textContent(), `${COURSE_INTRO[technique]}\n숫자를 확정할 칸을 찾아 그 숫자를 넣어요.`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // 힌트를 열었다 닫아도 도입 설명으로 돌아온다
  await page.locator("#hint-step").click();
  await waitHint(page);
  await page.keyboard.press("Escape");
  assert.equal(await feedback.textContent(), `${COURSE_INTRO[technique]}\n숫자를 확정할 칸을 찾아 그 숫자를 넣어요.`);
  // 코스 밖에서 연 같은 해법 연습: 기본 안내와 이름의 뜻
  await page.keyboard.press("Escape");
  await chooseTechnique(page, technique);
  await waitBoard(page);
  assert.match((await feedback.textContent()) ?? "", /^숫자를 확정할 칸을 찾아 그 숫자를 넣어요\.\n이름 · /);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("해법 퀴즈: 스켈레톤에서 문제로 바뀌어도 창, 보드, 보기 크기를 유지한다", async () => {
  for (const [width, height, mobile] of [
    [1280, 900, false],
    [820, 960, true],
    [390, 844, true],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile });
    try {
      await page.addInitScript(() => {
        const post = Worker.prototype.postMessage;
        const held = [];
        Worker.prototype.postMessage = function (message, ...args) {
          if (message?.task === "quiz") held.push(() => post.call(this, message, ...args));
          else post.call(this, message, ...args);
        };
        addEventListener("release-quiz", () => held.splice(0).forEach(send => send()));
      });
      await page.reload();
      await openHomeRow(page, "#open-quiz");
      const dialog = page.locator("#quiz");
      const geometry = () =>
        dialog.evaluate(node => {
          const measure = element => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return [x, y, width, height];
          };
          return Object.fromEntries([
            ["dialog", measure(node)],
            ["board", measure(node.querySelector(".quiz-loading, .quiz-stage .board-wrap"))],
            ["options", measure(node.querySelector(".quiz-options"))],
            ["footer", measure(node.querySelector(".dialog-foot"))],
          ]);
        });
      await dialog.locator(".quiz-loading").waitFor();
      const before = await geometry();
      await page.evaluate(() => dispatchEvent(new Event("release-quiz")));
      await dialog.locator(".quiz-option[data-technique]").first().waitFor();
      const after = await geometry();
      for (const [part, bounds] of Object.entries(before)) {
        assert.ok(
          bounds.every((value, i) => Math.abs(value - after[part][i]) <= 1),
          `${width}px ${part}: ${bounds.join(", ")} → ${after[part].join(", ")}`
        );
      }
    } finally {
      await ctx.close();
    }
  }
});

test("해법 도감과 퀴즈: 도감에서 해법을 누르면 그 연습, 퀴즈는 답하면 해설이 나오고 보기·판은 제자리", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  await openHomeRow(page, "#open-glossary");
  assert.equal(await page.locator("#glossary [data-technique]").count(), 3);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // 해법마다 이름의 뜻이 한 줄 붙는다
  assert.equal(await page.locator("#glossary .menu-note").count(), 3);
  await page.locator("#technique-search").fill("X Wing");
  assert.match((await page.locator('#glossary [data-technique="x-wing"] .menu-note').textContent()) ?? "", /X자/);
  await page.locator('#glossary [data-technique="x-wing"]').click();
  assert.ok(await page.locator("#technique").isVisible(), "누르면 연습 판이 아니라 해법 상세가 열린다");
  await page.locator("#technique-practice").click();
  await waitBoard(page);
  assert.match((await page.locator("#session-title").textContent()) ?? "", /X-Wing/);
  await page.keyboard.press("Escape");
  // 새 판은 번호가 무작위다 — 열기만 하고 끝내지 않은 연습은 "연습함"으로 세지 않는다
  assert.match((await page.locator("#open-glossary").textContent()) ?? "", new RegExp(`0/${ALL_TECHNIQUES.length}`));

  await openHomeRow(page, "#open-quiz");
  const options = page.locator("#quiz .quiz-option");
  // 문제는 Worker에서 새 판으로 만든다: 만드는 동안은 판 자리를 비워 두고, 다 되면 보기 넷
  await options.first().waitFor();
  assert.equal(await options.count(), 4);
  assert.equal(await page.locator("#quiz-next").isDisabled(), true);
  assert.match((await page.locator("#quiz .quiz-progress").textContent()) ?? "", /1\/10/);
  // 위치는 퀴즈 칸 안에서 잰다(좁은 화면에서는 누르기 전에 대화상자 몸통이 굴러갈 수 있다)
  const offsets = () =>
    page.locator("#quiz .quiz-stage").evaluate(stage => {
      const top = stage.getBoundingClientRect().top;
      return [stage.querySelector(".board"), ...stage.querySelectorAll(".quiz-option")].map(
        node => node.getBoundingClientRect().top - top
      );
    });
  const before = await offsets();
  await options.first().click();
  assert.equal(await page.locator("#quiz .quiz-option.is-correct").count(), 1);
  assert.match((await page.locator("#quiz .quiz-verdict").textContent()) ?? "", /맞았어요|정답은/);
  assert.ok(((await page.locator("#quiz .quiz-summary").textContent()) ?? "").length > 10);
  assert.deepEqual(await offsets(), before);
  assert.equal(await page.locator("#quiz .board").evaluate(b => b.classList.contains("has-hint")), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // 열 문제를 끝내면 점수와 한 판 더
  for (let i = 0; i < 10; i++) {
    if (i) await options.first().click();
    await page.locator("#quiz-next").click();
  }
  assert.match((await page.locator("#quiz .quiz-score").textContent()) ?? "", /^\d+\/10$/);
  await page.locator("#quiz-again").click();
  assert.match((await page.locator("#quiz .quiz-progress").textContent()) ?? "", /1\/10 · 맞힘 0/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("해법 퀴즈의 읽기 전용 판은 행·열과 숫자·후보를 읽고 이동할 수 있다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  await openHomeRow(page, "#open-quiz");
  const grid = page.getByRole("grid", { name: "퀴즈 스도쿠 판" });
  const rows = grid.getByRole("row");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 9);
  const snapshot = await grid.ariaSnapshot();
  assert.match(snapshot, /row "1행":\n\s+- gridcell "1행 1열/);
  assert.match(snapshot, /빈칸, 후보/);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(":focus").getAttribute("data-index"), "1");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator(":focus").getAttribute("data-index"), "10");
  await page.locator(".quiz-option").first().tap();
  const verdict = page.locator(".quiz-verdict");
  assert.match(await verdict.innerText(), /맞았어요|정답은/);
  const verdictBox = await verdict.boundingBox();
  const bodyBox = await page.locator("#quiz .dialog-body").boundingBox();
  assert.ok(verdictBox.y >= bodyBox.y && verdictBox.y + verdictBox.height <= bodyBox.y + bodyBox.height);
  await ctx.close();
});
