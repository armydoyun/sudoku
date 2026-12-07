// 한 파일짜리 배포본을 임시 폴더에 만들고, 그 파일 하나만 제공하는 서버에서 실제 Chromium으로 연다.
// 다른 요청은 모두 막는다 → 번들이 외부 파일 없이 혼자 도는지 확인한다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";
import { chromium } from "playwright";
import { build } from "../../tools/build.mjs";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { canPlace } from "../../js/core/sudoku.js";
import { findHint } from "../../js/core/hint.js";
import { dailySeed } from "../../js/core/daily.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { COURSE, COURSE_INTRO } from "../../js/core/course.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { EASTER_MONSTER } from "../helpers/puzzles.mjs";
import { launchOptions } from "../helpers/browser.mjs";

const SEED = 4242;
let dir, html, server, origin, browser;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-build-"));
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

/** 새 브라우저 프로필(저장소가 빈 상태)로 첫 화면을 연다. 오류와 바깥 요청을 모은다 */
const openApp = async ({ viewport = { width: 1280, height: 800 }, mobile = false, deviceScaleFactor = 1 } = {}) => {
  const ctx = await browser.newContext({
    viewport,
    locale: "ko-KR",
    deviceScaleFactor,
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  page.on("request", r => requests.push(r.url()));
  await page.goto(`${origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors, requests };
};

/** 번호로 열기: 난이도 선택, 번호 입력, 열기 */
const chooseDifficulty = async (page, difficulty) => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
};
const openPuzzle = async (page, seed = SEED, difficulty = "medium") => {
  await chooseDifficulty(page, difficulty);
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(seed, difficulty);
};

/** 다른 퍼즐 열기의 "직접 입력" 탭으로 바꾼다(번호로 열기 탭이 기본) */
const openCustomTab = page => page.locator('#open-tabs button[data-value="custom"]').click();

/** 퍼즐 생성(Worker)이 끝나 판이 그려질 때까지 */
const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};

/** 힌트 탐색(Worker)이 끝나 힌트 카드가 그려질 때까지 */
const waitHint = page =>
  page.waitForFunction(() => {
    const card = document.querySelector("#hint-card");
    const chipText = document.querySelector("#hint-chip")?.textContent?.trim();
    const feedback = document.querySelector("#hint-feedback")?.textContent ?? "";
    return Boolean(card && !card.hasAttribute("hidden") && chipText) && !feedback.includes("찾는 중");
  });

/** 해법 연습은 열 때마다 새 판이다 → 정해진 판이 필요한 테스트는 예제 판을 "푸는 중"으로 저장해 두고 이어서 연다 */
const savePractice = (page, id, sequence = 0) =>
  page.evaluate(
    ([key, raw]) => localStorage.setItem(key, raw),
    [`sudoku.practice.${id}`, JSON.stringify(serializeGame(createPractice(id, sequence)))]
  );

const boardDigits = page => page.locator(".cell").evaluateAll(cells => cells.map(c => Number(c.textContent || 0)));
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const chooseTechnique = async (page, id) => {
  await page.locator("#open-glossary").click();
  await page.locator("#technique-search").fill(id);
  await page.locator(`#glossary [data-technique="${id}"]`).click();
  // 도감의 해법은 상세로 열린다(설계 §7-1) — 연습은 상세에서 명시적으로 시작한다
  await page.locator("#technique-practice").click();
};
const confirmPuzzleChange = async page => {
  const confirm = page.locator("#puzzle-confirm-action");
  await confirm.click();
  await confirm.click();
};

test("첫 화면(메뉴)이 먼저 보이고, 오류도 바깥 요청도 없다", async () => {
  const { ctx, page, errors, requests } = await openApp();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
  assert.ok(await page.locator("#menu").isVisible());
  assert.equal(await page.locator("#stage").isVisible(), false);
  assert.deepEqual(await page.locator("#mode-list .menu-row strong").allTextContents(), [
    "입문",
    "쉬움",
    "보통",
    "보통+",
    "어려움",
    "어려움+",
    "전문가",
    "전문가+",
    "마스터",
  ]);
  assert.equal(await page.locator("#continue-game").isVisible(), false, "저장된 판이 없으면 이어서 하기가 없다");
  assert.deepEqual(errors, []);
  assert.deepEqual(
    requests.filter(u => !u.startsWith(`${origin}/index.html`) && !u.startsWith("data:")),
    []
  );
  await ctx.close();
});

test("첫 화면: 난이도는 묶음으로 나뉘고, 다른 퍼즐 열기는 탭으로, 도구에는 머리글과 겹치는 항목이 없다", async () => {
  const { ctx, page } = await openApp();
  // 난이도 묶음: 기초 · 중급 · 고급 · 전문가
  assert.deepEqual(await page.locator("#mode-list .level-group-title").allTextContents(), [
    "기초",
    "중급",
    "고급",
    "전문가",
  ]);
  assert.deepEqual(
    await page
      .locator('#mode-list [data-group="expert"] .menu-row')
      .evaluateAll(rows => rows.map(r => r.dataset.difficulty)),
    ["expert", "expert-plus", "master"]
  );
  // 넓은 화면에서는 2열: 같은 묶음의 첫 두 줄이 같은 높이에 나란히
  const [intro, easy] = await Promise.all(
    ["intro", "easy"].map(d => page.locator(`#mode-list [data-difficulty="${d}"]`).boundingBox())
  );
  assert.ok(Math.abs(intro.y - easy.y) < 1 && easy.x > intro.x + intro.width, JSON.stringify({ intro, easy }));

  // 진행 중인 판이 없으면 오늘의 퍼즐이 주 버튼
  assert.equal(await page.locator("#continue-card").isVisible(), false);
  assert.match((await page.locator("#daily-puzzle").getAttribute("class")) ?? "", /btn-primary/);

  // 기록과 도구: 머리글의 도움말·설정과 겹치는 줄은 없다
  assert.deepEqual(await page.locator(".tool-list .tool-label").allTextContents(), [
    "퍼즐 보관함",
    "완료한 퍼즐",
    "기록",
    "오늘의 퍼즐 달력",
    "학습지 인쇄",
  ]);

  // 다른 퍼즐 열기: 번호로 열기가 기본, 직접 입력 칸은 자리만 남기고 포커스를 받지 않는다. 바꿔도 높이 그대로
  const panels = page.locator(".open-panels");
  const before = await panels.boundingBox();
  assert.equal(await page.locator("#paste-puzzle").isVisible(), false);
  assert.equal(await page.locator("#open-panel-custom").evaluate(p => p.inert), true);
  await openCustomTab(page);
  assert.equal(await page.locator('#open-tabs button[data-value="custom"]').getAttribute("aria-pressed"), "true");
  assert.ok(await page.locator("#paste-puzzle").isVisible());
  assert.equal(await page.locator("#open-seed").isVisible(), false);
  assert.deepEqual(await panels.boundingBox(), before, "탭을 바꿔도 아래가 밀리지 않는다");
  await page.locator('#open-tabs button[data-value="custom"]').press("ArrowLeft");
  assert.ok(await page.locator("#open-seed").isVisible(), "화살표로 탭을 옮긴다");
  await ctx.close();
});

test("목록에서 난이도를 고르면 그 난이도의 새 판이 시작된다", async () => {
  const { ctx, page } = await openApp();
  await page.locator('#mode-list .menu-row[data-difficulty="easy"]').click();
  await waitBoard(page);
  assert.equal(await page.locator("#hud-difficulty").textContent(), "쉬움");
  const title = (await page.locator("#session-title").textContent()) ?? "";
  const seed = Number(/No\. (\d+)/.exec(title)?.[1]);
  assert.deepEqual(await boardDigits(page), generate(seed, "easy").puzzle);
  await ctx.close();
});

test("퍼즐 인쇄: 320px에서 원본과 풀던 판을 구분하고 정답을 A4 별도 페이지에 담는다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 740 }, mobile: true });
  try {
    const { puzzle, solution } = await openPuzzle(page, SEED, "intro");
    const [first, second] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
    await cell(page, first).click();
    await page.keyboard.press(String(solution[first]));
    await cell(page, second).click();
    await page.keyboard.press("N");
    await page.keyboard.press(String(solution[second]));
    await page.keyboard.press("K");
    await page.keyboard.press("3");
    const opener = page.locator("#print-game");
    assert.ok(await opener.isEnabled());
    assert.ok(
      await page.evaluate(() => document.querySelector(".header-actions").getBoundingClientRect().right <= innerWidth)
    );
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "퍼즐 인쇄" });
    const grid = dialog.locator(".print-grid").first();
    assert.deepEqual(await grid.locator("text").allTextContents(), puzzle.filter(Boolean).map(String));
    await dialog.getByRole("button", { name: "풀던 상태" }).click();
    assert.deepEqual(await grid.locator(".print-digit").allTextContents(), [String(solution[first])]);
    assert.deepEqual(await grid.locator(".print-note").allTextContents(), [String(solution[second])]);
    assert.deepEqual(await grid.locator(".print-mark").allTextContents(), ["C"]);
    await dialog.getByRole("switch", { name: "정답지 포함" }).check();
    assert.deepEqual(
      await dialog.locator(".print-grid").last().locator("text").allTextContents(),
      solution.map(String)
    );

    await page.evaluate(() => {
      window.print = () => document.body.setAttribute("data-print-called", "true");
    });
    await dialog.locator("#print-submit").click();
    assert.equal(await page.locator("body").getAttribute("data-print-called"), "true");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#app").isVisible(), false);
    assert.equal(await dialog.isVisible(), false);
    assert.ok(await page.locator("#print-output").isVisible());
    for (const scale of [1, 1.2]) {
      const pdf = await page.pdf({ preferCSSPageSize: true, scale });
      assert.equal(pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length, 2);
    }
    // 한 판짜리 장: 판이 장 폭을 거의 다 쓰고, 남는 아래 자리는 메모 칸
    const sheet = await page.locator("#print-output .print-page").first().boundingBox();
    const board = await page.locator("#print-output .print-grid").first().boundingBox();
    assert.ok(board.width > sheet.width * 0.95, JSON.stringify({ sheet, board }));
    assert.ok(Math.abs(board.width - board.height) < 1);
    const memo = await page.locator("#print-output .print-memo").boundingBox();
    assert.ok(memo.y >= board.y + board.height && memo.y + memo.height <= sheet.y + sheet.height, JSON.stringify(memo));
    await page.emulateMedia({ media: "screen" });
    await dialog.getByRole("switch", { name: "정답지 포함" }).uncheck();
    await dialog.locator("#print-submit").click();
    await page.emulateMedia({ media: "print" });
    const puzzleOnly = await page.pdf({ preferCSSPageSize: true, scale: 1.2 });
    assert.equal(puzzleOnly.toString("latin1").match(/\/Type \/Page\b/g)?.length, 1);
    await page.emulateMedia({ media: "screen" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await cell(page, first).textContent(), String(solution[first]));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("학습지 인쇄: 난이도와 문제 수로 다른 퍼즐을 만들고 문제 번호에 맞는 정답지를 출력한다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator("#open-worksheet").click();
    const dialog = page.getByRole("dialog", { name: "학습지 인쇄" });
    const print = dialog.locator("#print-submit");
    assert.ok(await print.isDisabled());
    await dialog.locator("#print-difficulty").click();
    await dialog.locator('#print-difficulty-list [data-value="intro"]').click();
    await dialog.locator("#print-quantity").click();
    await dialog.locator('#print-quantity-list [data-value="6"]').click();
    await dialog.locator("#print-generate").click();
    await dialog.getByText("6문제를 만들었어요.").waitFor();
    const problems = dialog.locator(".print-worksheet .print-puzzle");
    assert.equal(await problems.count(), 6);
    assert.equal(await dialog.locator(".print-worksheet").count(), 3);
    assert.equal(await dialog.locator(".print-answer-sheet").count(), 0);
    const captions = await problems.locator("figcaption").allTextContents();
    const seeds = captions.map(caption => Number(/No\. (\d+)$/.exec(caption)?.[1]));
    assert.equal(new Set(seeds).size, 6);

    await dialog.getByRole("switch", { name: "정답지 포함" }).check();
    const answers = dialog.locator(".print-answer-sheet .print-puzzle");
    assert.deepEqual(await answers.locator("figcaption").allTextContents(), captions);
    const boards = await problems.evaluateAll(nodes =>
      nodes.map(node => [...node.querySelectorAll(".print-given")].map(digit => Number(digit.textContent)))
    );
    const solutions = await answers.evaluateAll(nodes =>
      nodes.map(node => [...node.querySelectorAll(".print-grid text")].map(digit => Number(digit.textContent)))
    );
    for (const [i, seed] of seeds.entries()) {
      const expected = generate(seed, "intro");
      assert.deepEqual(boards[i], expected.puzzle.filter(Boolean));
      assert.deepEqual(solutions[i], expected.solution);
    }

    await page.evaluate(() => {
      window.print = () => {};
    });
    await print.click();
    const pageCount = async (/** @type {import("playwright").PDFOptions} */ options) =>
      (await page.pdf(options)).toString("latin1").match(/\/Type \/Page\b/g)?.length;
    assert.equal(
      await pageCount({ preferCSSPageSize: true, scale: 1.2 }),
      4,
      "120%에서도 한 장에 두 문제, 정답지는 장당 9개"
    );
    // 장당 2문제: 두 판이 위아래로 겹치지 않고, 각각 장 높이의 30%보다 크게(한 줄에 하나씩 장을 채운다)
    await page.emulateMedia({ media: "print" });
    const [a, b] = await page.locator("#print-output .print-worksheet").first().locator(".print-grid").all();
    const [boxA, boxB] = [await a.boundingBox(), await b.boundingBox()];
    const sheetBox = await page.locator("#print-output .print-page").first().boundingBox();
    assert.ok(boxA.y + boxA.height <= boxB.y, JSON.stringify({ boxA, boxB }));
    assert.ok(boxA.height > sheetBox.height * 0.3, JSON.stringify({ boxA, sheetBox }));
    assert.ok(boxB.y + boxB.height <= sheetBox.y + sheetBox.height);
    // null: 기본으로 되돌린다("screen"으로 두면 page.pdf도 화면 매체로 그린다)
    await page.emulateMedia({ media: null });

    const compact = dialog.getByRole("button", { name: "장당 4문제" });
    await compact.click();
    assert.equal(await compact.getAttribute("aria-pressed"), "true");
    assert.equal(await dialog.locator(".print-worksheet").count(), 2);
    assert.equal(await dialog.locator(".print-worksheet").first().locator(".print-grid").count(), 4);
    assert.deepEqual(await problems.locator("figcaption").allTextContents(), captions);
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true }), 3);
    assert.equal(await pageCount({ format: "Letter", scale: 1.2 }), 3);

    // 장당 6문제(2열 × 3줄): 여섯 문제가 한 장에
    const dense = dialog.getByRole("button", { name: "장당 6문제" });
    await dense.click();
    assert.equal(await dialog.locator(".print-worksheet").count(), 1);
    assert.equal(await dialog.locator(".print-worksheet .print-grid").count(), 6);
    assert.deepEqual(await problems.locator("figcaption").allTextContents(), captions);
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true, scale: 1.2 }), 2);
    assert.equal(await pageCount({ format: "Letter", scale: 1.2 }), 2);
    await compact.click();
    await dialog.getByRole("switch", { name: "정답지 포함" }).uncheck();
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true, scale: 1.2 }), 2);
    await dialog.locator("#print-quantity").click();
    await dialog.locator('#print-quantity-list [data-value="2"]').click();
    assert.ok(await print.isDisabled());
    assert.equal(await problems.count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), null);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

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
  await trigger.click();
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
  await trigger.click();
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
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await cell(page, target).textContent(), String(solution[target]));
  await ctx.close();
});

test("번호로 열기는 코어가 만든 퍼즐과 같은 판을 연다. 잘못된 번호는 알린다", async () => {
  const { ctx, page } = await openApp();
  await page.locator("#open-seed").fill("abc");
  await page.locator("#open-seed").press("Enter");
  assert.match((await page.locator("#open-seed-error").textContent()) ?? "", /퍼즐 번호는/);
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");

  const { puzzle } = await openPuzzle(page, SEED, "hard-plus");
  assert.deepEqual(await boardDigits(page), puzzle);
  assert.equal(await page.locator(".cell.is-given").count(), puzzle.filter(d => d).length);
  assert.equal(await page.locator("#session-title").textContent(), `어려움+ · No. ${SEED}`);
  await ctx.close();
});

test("같은 번호로 이어서 풀고 색칠만 한 판도 보관했다가 다시 연다", async () => {
  const { ctx, page } = await openApp();
  await page.evaluate(() =>
    localStorage.setItem("sudoku.records", JSON.stringify({ streak: { current: 4, best: 4 } }))
  );
  await page.reload();
  const { puzzle } = await openPuzzle(page, SEED, "intro");
  const at = puzzle.indexOf(0);
  await cell(page, at).click();
  await page.keyboard.press("k");
  await page.keyboard.press("2");
  await page.keyboard.press("k");
  await page.keyboard.press("Escape");
  await openPuzzle(page, SEED, "intro");
  assert.ok(await cell(page, at).evaluate(c => c.classList.contains("has-mark")));
  await page.evaluate(() => (location.hash = "#puzzle=easy-17"));
  await page.locator("#incoming-puzzle").click();
  await waitBoard(page);
  assert.match(await page.locator("#session-title").textContent(), /No\. 17/);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("#open-library").click();
  await page.locator(`#library [data-puzzle="#puzzle=intro-${SEED}"]`).click();
  await waitBoard(page);
  assert.ok(await cell(page, at).evaluate(c => c.classList.contains("has-mark")));
  await ctx.close();
});

test("새 판 생성이 실패하거나 취소되면 이전 진행과 연속 기록을 보존한다", async () => {
  const { ctx, page } = await openApp();
  const g = createGame(SEED, "easy");
  const at = g.puzzle.indexOf(0);
  place(g, at, g.solution[at]);
  const saved = serializeGame(g);
  await page.evaluate(saved => {
    localStorage.setItem("sudoku.current", JSON.stringify(saved));
    localStorage.setItem("sudoku.records", JSON.stringify({ streak: { current: 4, best: 4 } }));
  }, saved);
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.task !== "puzzle" || ![17, 18].includes(message.args[0])) return post.call(this, message, ...args);
      const fail = () => this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, error: "test" } }));
      if (message.args[0] === 17) queueMicrotask(fail);
      else window.addEventListener("test-worker-answer", fail, { once: true });
    };
  });
  await page.reload();
  await chooseDifficulty(page, "easy");
  const submit = async seed => {
    await page.locator("#open-seed").fill(String(seed));
    await page.locator("#open-seed-go").click();
  };
  await submit(17);
  await page.locator("#menu-notice").filter({ hasText: "퍼즐을 만들지 못했어요" }).waitFor();
  await submit(18);
  await page.locator("#loading-card").waitFor();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new Event("test-worker-answer")));
  const retained = await page.evaluate(() => ({
    game: JSON.parse(localStorage.getItem("sudoku.current")),
    streak: JSON.parse(localStorage.getItem("sudoku.records")).streak.current,
  }));
  assert.deepEqual(retained.game, saved);
  assert.equal(retained.streak, 4);
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await cell(page, at).textContent(), String(g.solution[at]));
  await ctx.close();
});

test("숫자 현황: 배치 수를 보이고, 누르면 그 숫자 칸을 강조하고 다시 누르면 끈다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page);
  const chip = d => page.locator(`#digit-strip .digit-chip[data-digit="${d}"]`);
  const where = (board, d) => board.flatMap((v, i) => (v === d ? [i] : []));
  const indices = selector =>
    page.locator(selector).evaluateAll(cs => cs.map(c => Number(c.getAttribute("data-index"))).sort((a, b) => a - b));
  // 숫자 1을 9개 놓아도 배치 수만 나타난다.
  const d = 1;
  assert.equal(await chip(d).locator(".btn-meta").textContent(), `${where(puzzle, d).length}/9`);
  for (const i of where(solution, d).filter(i => !puzzle[i])) {
    await cell(page, i).click();
    await page.keyboard.press(String(d));
  }
  assert.equal(await chip(d).locator(".btn-meta").textContent(), "9/9");
  assert.equal(await chip(d).locator(".btn-meta svg.icon").count(), 0);
  assert.match((await chip(d).getAttribute("aria-label")) ?? "", /9개 배치/);

  // 다른 숫자를 누르면 그 숫자가 놓인 칸이 강조되고, 선택은 그대로다(강조는 보기 전용 상태)
  const e = 2;
  const placed = where(puzzle, e);
  const head = await indices(".cell.is-selected");
  const saved = await page.evaluate(() => localStorage.getItem("sudoku.current"));
  const undoable = await page.locator("#undo").isDisabled();
  await chip(e).click();
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);
  assert.deepEqual(await indices(".cell.is-selected"), head, "숫자 보기는 선택을 바꾸지 않는다");
  assert.equal(await chip(e).getAttribute("aria-pressed"), "true");
  assert.equal(await chip(d).getAttribute("aria-pressed"), "false");
  assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), saved, "강조는 저장본에 남지 않는다");
  assert.equal(await page.locator("#undo").isDisabled(), undoable, "강조는 되돌리기 기록에 남지 않는다");

  // 강조한 채로 다른 칸을 고르고 숫자를 넣으면 강조가 그 칸까지 바로 따라간다
  const [a, b] = where(solution, e).filter(i => !puzzle[i]);
  await cell(page, a).click();
  assert.deepEqual(await indices(".cell.is-selected"), [a]);
  await page.keyboard.press(String(e));
  assert.equal(await cell(page, a).textContent(), String(e));
  assert.deepEqual(
    await indices(".cell.is-digit-focus"),
    [...placed, a].sort((x, y) => x - y)
  );
  assert.equal(await chip(e).getAttribute("aria-pressed"), "true", "입력해도 강조는 그대로");
  // 지우면 강조에서도 바로 빠진다
  await page.keyboard.press("Delete");
  assert.equal(await cell(page, a).textContent(), "");
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);
  // 되돌리기·다시 하기도 강조 대상을 판에 맞춰 다시 찾는다
  await page.keyboard.press("z");
  assert.ok((await indices(".cell.is-digit-focus")).includes(a));
  await page.keyboard.press("z");
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);

  // 다중 선택·메모도 강조와 함께 쓴다
  await cell(page, b).click({ modifiers: ["Shift"] });
  assert.deepEqual(
    await indices(".cell.is-selected"),
    [a, b].sort((x, y) => x - y)
  );
  // 메모할 숫자는 두 칸 모두에 들어갈 수 있는 것(자동 정리가 켜져 있으면 불가능한 숫자는 메모하지 않는다)
  await page.keyboard.press("n");
  await page.keyboard.press(String(e));
  await page.keyboard.press("n");
  for (const i of [a, b]) assert.ok((await cell(page, i).locator(".note").allTextContents()).includes(String(e)));
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);

  // 힌트를 보는 동안은 감췄다가 닫으면 다시 보인다
  await page.keyboard.press("h");
  await page.locator("#hint-card").waitFor({ state: "visible" });
  assert.equal(await page.locator(".cell.is-digit-focus").count(), 0);
  await page.keyboard.press("Escape");
  await page.locator("#hint-card").waitFor({ state: "hidden" });
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);

  // 다시 누르면 끈다(선택은 그대로)
  const before = await indices(".cell.is-selected");
  await chip(e).click();
  assert.equal(await page.locator(".cell.is-digit-focus").count(), 0);
  assert.equal(await chip(e).getAttribute("aria-pressed"), "false");
  assert.deepEqual(await indices(".cell.is-selected"), before);

  // Esc는 힌트·색칠·다중 선택 다음으로 강조를 끄고, 게임 화면에 머문다
  await chip(e).click();
  await cell(page, a).click();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".cell.is-digit-focus").count(), 0, "Esc는 다중 선택 다음에 강조를 끈다");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "play");

  // 일시정지 중에는 누를 수 없다
  await page.keyboard.press("p");
  assert.ok(await chip(e).isDisabled());
  await ctx.close();
});

test("선택 채우기와 후보 위치 보기: Shift+F는 한 칸만 채우고 후보 강조는 선택을 유지한다", async () => {
  const { ctx, page } = await openApp();
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [first, other] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
    await cell(page, first).click();
    await page.locator("#fill-notes").click();
    assert.ok((await cell(page, first).locator(".note").allTextContents()).includes(String(solution[first])));
    assert.equal(await cell(page, other).locator(".note").count(), 0);

    await page.keyboard.press("KeyV");
    assert.ok(await page.locator("#board").evaluate(node => node.classList.contains("is-candidate-view")));
    assert.ok(await page.locator("#digit-strip").evaluate(node => node.classList.contains("is-candidate-mode")));
    assert.ok((await page.locator("#board .note.is-inspected").count()) > 0);
    const candidate = page.getByRole("button", { name: `후보 ${solution[first]}, 1칸` });
    if ((await candidate.getAttribute("aria-pressed")) !== "true") await candidate.click();
    assert.equal(await candidate.getAttribute("aria-pressed"), "true");
    assert.deepEqual(await page.locator("#board .note.is-inspected").allTextContents(), [String(solution[first])]);
    assert.equal(await cell(page, first).getAttribute("aria-selected"), "true");
    await candidate.click();
    assert.equal(await page.locator("#board .note.is-inspected").count(), 0);

    await page.keyboard.press("z");
    assert.equal(await cell(page, first).locator(".note").count(), 0);
    await page.keyboard.press("f");
    assert.ok(await cell(page, other).locator(".note").count());
  } finally {
    await ctx.close();
  }
});

test("터치 편의 도구: 고른 칸만 채우고 같은 색을 골라 한꺼번에 바꾼다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  try {
    const { puzzle } = await openPuzzle(page);
    const [a, b, c] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
    const given = puzzle.findIndex(Boolean);
    await cell(page, a).tap();
    await page.locator("#multi-select").tap();
    await cell(page, b).tap();
    await page.getByRole("button", { name: "선택 채우기" }).tap();
    for (const i of [a, b]) assert.ok(await cell(page, i).locator(".note").count());
    assert.equal(await cell(page, c).locator(".note").count(), 0);
    await page.locator("#undo").tap();
    for (const i of [a, b]) assert.equal(await cell(page, i).locator(".note").count(), 0);

    await page.locator("#multi-select").tap();
    await page.locator("#color-mode").tap();
    const color = d => page.locator(`#color-strip [data-color="${d}"]`);
    await cell(page, a).tap();
    await color(2).tap();
    await cell(page, given).tap();
    await color(2).tap();
    await cell(page, c).tap();
    await color(3).tap();
    const mark = i => cell(page, i).evaluate(node => node.style.getPropertyValue("--mark"));
    await page.getByRole("button", { name: "같은 색 선택" }).tap();
    assert.ok(await color(1).isDisabled());
    await color(2).tap();
    assert.equal(await page.locator(".cell.is-selected").count(), 2);
    for (const i of [a, given]) assert.equal(await cell(page, i).getAttribute("aria-selected"), "true");
    assert.equal(await mark(c), "var(--mark-3)");
    await color(5).tap();
    for (const i of [a, given]) assert.equal(await mark(i), "var(--mark-5)");
    assert.equal(await mark(c), "var(--mark-3)");
    await page.getByRole("button", { name: "같은 색 선택" }).tap();
    await page.keyboard.press("3");
    assert.equal(await page.locator(".cell.is-selected").count(), 1);
    assert.equal(await cell(page, c).getAttribute("aria-selected"), "true");
    for (const i of [a, given]) assert.equal(await mark(i), "var(--mark-5)");
  } finally {
    await ctx.close();
  }
});

test("풀이 도구: 후보 다시 계산·자동 후보·체크포인트는 각각의 상태를 지킨다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 740 }, mobile: true });
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [a, b] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
    const open = () => page.locator("#open-play-tools").tap();
    const notes = i => cell(page, i).locator(".note").allTextContents();
    await cell(page, a).tap();
    await page.keyboard.press(`Shift+Digit${solution[a]}`);
    await open();
    await page.locator("#auto-candidates").check();
    await page.locator("#play-tools-close").tap();
    assert.ok(await cell(page, b).evaluate(node => node.classList.contains("has-auto-notes")));
    assert.equal((await notes(a)).filter(Boolean).length, 1);
    await open();
    await page.getByRole("button", { name: "체크포인트 저장" }).tap();
    await page.keyboard.press(String(solution[a]));
    assert.equal(await cell(page, a).textContent(), String(solution[a]));

    await page.keyboard.press("Escape");
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    await open();
    await page.getByRole("button", { name: "체크포인트로 돌아가기" }).tap();
    assert.deepEqual((await notes(a)).filter(Boolean), [String(solution[a])]);
    assert.ok(await cell(page, b).evaluate(node => node.classList.contains("has-auto-notes")));
    await page.keyboard.press("z");
    assert.equal(await cell(page, a).textContent(), String(solution[a]));
    await page.keyboard.press("y");
    await cell(page, a).tap();
    await open();
    assert.ok(await page.locator("#auto-candidates").isChecked());
    await page.locator("#auto-candidates").uncheck();
    await page.locator("#recalculate-notes").tap();
    assert.ok((await notes(a)).includes(String(solution[a])));
    assert.equal(await cell(page, b).locator(".note").count(), 0);
  } finally {
    await ctx.close();
  }
});

test("빈칸에 넣고 지우고 되돌리고 다시 한다. 주어진 칸은 바뀌지 않는다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page);
  const empty = puzzle.indexOf(0);
  const given = puzzle.findIndex(d => d);

  await cell(page, empty).click();
  await page.keyboard.press(String(solution[empty]));
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await page.keyboard.press("Delete");
  assert.equal(await cell(page, empty).textContent(), "");
  await page.keyboard.press("Control+z");
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await page.keyboard.press("z");
  assert.equal(await cell(page, empty).textContent(), "");
  // 다시 하기: Y, Ctrl+Y, Ctrl+Shift+Z
  await page.keyboard.press("y");
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await page.keyboard.press("Control+y");
  assert.equal(await cell(page, empty).textContent(), "");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await cell(page, empty).textContent(), "");

  await cell(page, given).click();
  await page.keyboard.press("1");
  assert.equal(await cell(page, given).textContent(), String(puzzle[given]));
  await ctx.close();
});

test("겹치는 숫자는 실수로 표시되고, 설정에서 표시 기준을 바꿀 수 있다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const empty = puzzle.indexOf(0);
  const row = Math.floor(empty / 9);
  const dup = puzzle.slice(row * 9, row * 9 + 9).find(d => d);
  await cell(page, empty).click();
  await page.keyboard.press(String(dup));
  assert.deepEqual(await page.locator(".cell.is-error").evaluateAll(c => c.map(x => x.dataset.index)), [String(empty)]);

  // 드롭다운: "표시 안 함"
  await page.locator("#open-settings").click();
  await page.locator("#set-mistakes").click();
  await page.locator('#set-mistakes-list [data-value="off"]').click();
  assert.equal(await page.locator("#set-mistakes").getAttribute("data-value"), "off");
  await page.locator("#settings-close").click();
  assert.equal(await page.locator(".cell.is-error").count(), 0);
  await ctx.close();
});

/** 정답을 모두 넣어 판을 끝낸다 */
const solveAll = async (page, { puzzle, solution }) => {
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator("#result-card").waitFor();
};

test("정답을 모두 채우면 결과 카드가 뜨고 기록이 남는다", async () => {
  const { ctx, page } = await openApp();
  const puzzle = await openPuzzle(page, SEED, "easy");
  // 칠한 칸이 있어도 결과 카드 뒤에는 색이 남아 보이지 않는다
  const blank = puzzle.puzzle.findIndex(v => !v);
  await page.keyboard.press("k");
  await cell(page, blank).click();
  await page.keyboard.press("2");
  await page.keyboard.press("k");
  assert.equal(await page.locator(".board-fills .cell-mark").evaluate(m => getComputedStyle(m).display), "inline");
  await solveAll(page, puzzle);
  assert.equal(await page.locator(".board-fills .cell-mark").evaluate(m => getComputedStyle(m).display), "none");
  assert.equal(await page.locator("#result-title").textContent(), "완성");
  assert.match((await page.locator("#result-summary").textContent()) ?? "", /^\d\d:\d\d · 실수 0$/);
  assert.equal(await page.locator("#result-note").textContent(), "첫 기록 · 힌트 없이");
  assert.match(
    (await page.locator("#result-rating").textContent()) ?? "",
    /^가장 어려운 해법: (풀 하우스|네이키드 싱글|히든 싱글)\(기초\) · 난이도 점수 \d+$/,
    "쉬움은 기초 해법만"
  );

  await page.locator("#result-home").click();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
  assert.match(
    (await page.locator('#mode-list .menu-row[data-difficulty="easy"] .mode-best').textContent()) ?? "",
    /^최고 \d\d:\d\d · 완료 1회$/
  );
  assert.equal(await page.locator("#continue-game").isVisible(), false, "끝낸 판은 이어서 하지 않는다");

  // 둘째 판: 연속 완료
  await solveAll(page, await openPuzzle(page, SEED + 1, "easy"));
  assert.match((await page.locator("#result-note").textContent()) ?? "", /연속 2판$/);
  await page.locator("#result-home").click();
  assert.match((await page.locator("#records-meta").textContent()) ?? "", /^완료 2회 · 연속 2판$/);

  // 손댄 판은 보관하는 동안 연속 기록을 유지하고, 명시적으로 지울 때 끊는다
  const third = await openPuzzle(page, SEED + 2, "easy");
  await cell(page, third.puzzle.indexOf(0)).click();
  await page.keyboard.press("1");
  await page.keyboard.press("Escape");
  await page.locator("#open-seed").fill(String(SEED + 3));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  await page.keyboard.press("Escape");
  assert.match(await page.locator("#records-meta").textContent(), /연속 2판/);
  await page.locator("#open-library").click();
  const discard = page
    .locator(".library-entry")
    .filter({ hasText: `No. ${SEED + 2}` })
    .getByRole("button", { name: "삭제" });
  await discard.click();
  await page.getByRole("button", { name: "정말 삭제" }).click();
  await page.locator("#library .notice-slot", { hasText: "판을 삭제했어요" }).waitFor();
  await page.locator("#library-close").click();

  // 기록 대화상자: 요약과 난이도별 [최고 | 힌트 없이 | 평균 | 완료]
  await page.locator("#open-records").click();
  const level = (d, key) => page.locator(`#records [data-difficulty="${d}"] [data-stat="${key}"]`);
  const stat = key => page.locator(`#records .record-summary [data-stat="${key}"] dd`).textContent();
  assert.equal(await stat("streak"), "0판");
  assert.equal(await stat("streak-best"), "2판");
  assert.equal(await stat("clean"), "2회");
  for (const k of ["best", "clean-best", "average"])
    assert.match((await level("easy", k).locator("dd").textContent()) ?? "", /^\d\d:\d\d$/);
  assert.equal(await level("easy", "wins").textContent(), "완료 2회");
  assert.equal(await level("hard", "average").locator("dd").textContent(), "-");
  // 두 번 눌러 지운다
  await page.locator("#records-reset").click();
  assert.equal(await page.locator("#records-reset").getAttribute("data-armed"), "1");
  await page.locator("#records-reset").click();
  await page.locator("#records .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
  assert.equal(await level("easy", "wins").textContent(), "완료 0회");
  assert.equal(await stat("streak-best"), "0판");
  await page.locator("#records-close").click();
  assert.equal(await page.locator('#mode-list .menu-row[data-difficulty="easy"] .mode-best').textContent(), "");
  await ctx.close();
});

test("단계별 코스: 첫 단계만 열려 있고, 퍼즐 단계를 끝내면 적히고 결과 카드의 다음 퍼즐로 다음 단계가 열린다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 700 }, mobile: true });
  const row = page.locator("#open-course");
  assert.match((await row.textContent()) ?? "", /단계별 코스.*0\/50/);
  await row.click();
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
  await page.locator("#open-course").click();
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
  await page.locator("#open-course").click();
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
      await page.locator("#open-quiz").click();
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
  await page.locator("#open-glossary").click();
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

  await page.locator("#open-quiz").click();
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

test("백업: 파일로 내보내고, 다른 기록 위에 가져오면 두 번 눌러 바꾼 뒤 다시 연다(다른 게임 저장은 그대로)", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 640 }, mobile: true });
  const level = { best: 61_000, cleanBest: 61_000, wins: 3, cleanWins: 3, perfectWins: 0, totalMs: 183_000, timed: 3 };
  const archived = createGame(SEED, "intro");
  const at = archived.puzzle.indexOf(0);
  archived.colors[at] = 2;
  await page.evaluate(
    ({ level, archived }) => {
      localStorage.setItem("sudoku.records", JSON.stringify({ levels: { easy: level } }));
      localStorage.setItem("sudoku.practice.x-wing", JSON.stringify({ next: 2 }));
      localStorage.setItem("sudoku.library", JSON.stringify([archived]));
      localStorage.setItem("tetris.records", JSON.stringify({ best: 7 }));
    },
    { level, archived: serializeGame(archived) }
  );
  await page.reload();
  await page.locator("#open-records").click();
  // 가져올 백업을 고르기 전에는 바꾸기를 누를 수 없다(자리는 그대로)
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-export").click()]);
  assert.match(download.suggestedFilename(), /^sudoku-backup-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(file.app, "sudoku");
  assert.deepEqual(Object.keys(file.data).sort(), ["sudoku.library", "sudoku.practice.x-wing", "sudoku.records"]);
  assert.match((await page.locator("#records .notice-slot").textContent()) ?? "", /내려받았어요/);
  // 가로 넘침 없음
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  // 기록을 지운 뒤, 다른 게임의 백업이면 이유를 알리고 바꾸기는 그대로 막힌다
  await page.locator("#records-reset").click();
  await page.locator("#records-reset").click();
  await page.locator("#records .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
  await page.evaluate(() => localStorage.removeItem("sudoku.library"));
  const pick = async (name, text) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  };
  await pick("other.json", JSON.stringify({ app: "tetri-sharp", version: 1, data: {} }));
  await page.locator("#records .notice-slot", { hasText: "이 게임의 백업 파일이 아니에요" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  // 이 게임의 백업: 무엇이 들었는지 보이고, 두 번 눌러 바꾼다
  await pick("sudoku-backup.json", JSON.stringify(file));
  await page.locator("#records .notice-slot", { hasText: "완료 3판 · 해법 연습 1개" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), false);
  await page.locator("#backup-restore").click();
  assert.equal(await page.locator("#backup-restore").getAttribute("data-armed"), "1");
  await Promise.all([page.waitForEvent("load"), page.locator("#backup-restore").click()]);
  await page.locator("#mode-list .menu-row").first().waitFor();
  const stored = await page.evaluate(() => ({
    records: JSON.parse(localStorage.getItem("sudoku.records") ?? "null"),
    practice: localStorage.getItem("sudoku.practice.x-wing"),
    tetris: localStorage.getItem("tetris.records"),
  }));
  assert.equal(stored.records.levels.easy.wins, 3);
  assert.equal(stored.practice, JSON.stringify({ next: 2 }));
  assert.equal(stored.tetris, JSON.stringify({ best: 7 }));
  await page.locator("#open-library").click();
  await page.locator(`#library [data-puzzle="#puzzle=intro-${SEED}"]`).click();
  await waitBoard(page);
  assert.ok(await cell(page, at).evaluate(c => c.classList.contains("has-mark")));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("320px: 긴 기록(1시간 넘는 시간)도 기록 대화상자 안에 들어간다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 640 }, mobile: true });
  const level = { best: 3_725_000, cleanBest: 3_725_000, wins: 99, cleanWins: 99, totalMs: 99 * 3_725_000, timed: 99 };
  await page.evaluate(
    l =>
      localStorage.setItem(
        "sudoku.records",
        JSON.stringify({ levels: { easy: l, medium: l, hard: l, expert: l }, streak: { current: 120, best: 999 } })
      ),
    level
  );
  await page.reload();
  await page.locator("#open-records").click();
  await page.locator("#records").waitFor();
  const overflow = await page.evaluate(() => {
    const dialog = document.getElementById("records");
    const edge = dialog.getBoundingClientRect().right;
    return [...dialog.querySelectorAll(".record-level dd, .record-summary dd, .record-level-head > *")]
      .filter(n => n.getBoundingClientRect().right > edge - 1 || n.scrollWidth > n.clientWidth + 1)
      .map(n => n.textContent);
  });
  assert.deepEqual(overflow, []);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await ctx.close();
});

test("결과 카드: 중급 이상이면 가장 어려운 등급의 해법이 몇 번 필요했는지 보인다", async () => {
  const { ctx, page } = await openApp();
  const made = await openPuzzle(page, SEED, "medium");
  await solveAll(page, made);
  assert.match(
    (await page.locator("#result-rating").textContent()) ?? "",
    /^가장 어려운 해법: .+\(중급\) · 중급 해법 \d+번 필요 · 난이도 점수 \d+$/
  );
  // 풀이 요약: 이 판에 쓴 중급 이상 해법과 횟수
  assert.match((await page.locator("#result-techniques").textContent()) ?? "", /^풀이기가 사용한 해법: .+ \d+번/);
  await ctx.close();
});

test("메뉴로 나가면 이어서 하기로 같은 판에 돌아오고, 새로 열어도 남아 있다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page);
  const empty = puzzle.indexOf(0);
  await cell(page, empty).click();
  await page.keyboard.press(String(solution[empty]));
  await page.locator("#go-home").click();

  assert.ok(await page.locator("#continue-game").isVisible());
  assert.match((await page.locator("#continue-info").textContent()) ?? "", new RegExp(`^보통 · No\\.\\s${SEED}$`));
  assert.equal(await page.locator("#continue-left").textContent(), String(puzzle.filter(d => d === 0).length - 1));
  assert.equal(
    await page.locator("#continue-progress").getAttribute("aria-valuetext"),
    `1/${puzzle.filter(d => d === 0).length}칸`
  );

  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), `보통 · No. ${SEED}`);
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await ctx.close();
});

test("설정: 화면 색(세그먼트)과 시간 표시(스위치)가 바로 반영되고 저장된다", async () => {
  const { ctx, page } = await openApp();
  await page.locator("#open-settings").click();
  await page.locator('#set-scheme button[data-value="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-scheme"), "light");
  assert.equal(await page.locator('#set-scheme button[data-value="light"]').getAttribute("aria-pressed"), "true");
  await page.locator("#set-timer").click();
  await page.keyboard.press("Escape");

  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("data-scheme"), "light");
  await openPuzzle(page);
  assert.ok(await page.locator(".hud-time").evaluate(e => e.classList.contains("is-invisible")));
  await ctx.close();
});

test("뒤로가기: 게임·대화상자에서는 페이지를 떠나지 않고 앱 안에서 한 단계씩 물러난다", async () => {
  for (const mobile of [false, true]) {
    const { ctx, page, errors } = await openApp(mobile ? { viewport: { width: 390, height: 844 }, mobile } : {});
    const url = page.url();
    const back = () => page.evaluate(() => history.back());
    const screen = value =>
      page.waitForFunction(v => document.body.dataset.screen === v, value, { polling: 25, timeout: 3000 });
    const guard = value =>
      page.waitForFunction(v => (history.state?.sudokuBack === true) === v, value, { polling: 25, timeout: 3000 });
    await guard(false);

    // 플레이: 힌트 닫기 → 다중 선택 해제 → 일시정지 → 메뉴(판은 이어서 하기로 남는다)
    const { puzzle } = await openPuzzle(page);
    await guard(true);
    await cell(page, puzzle.indexOf(0)).click();
    await page.keyboard.press("h");
    await page.locator("#hint-card").waitFor({ state: "visible" });
    await back();
    await page.locator("#hint-card").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "play");
    await page
      .locator(".cell.is-given")
      .first()
      .click({ modifiers: ["Shift"] });
    assert.ok((await page.locator(".cell.is-selected").count()) > 1);
    await page.locator('#digit-strip .digit-chip:not(.is-done)[data-digit="1"]').click();
    assert.ok((await page.locator(".cell.is-digit-focus").count()) > 0);
    await back();
    await page.waitForFunction(() => document.querySelectorAll(".cell.is-selected").length === 1, null, {
      polling: 25,
    });
    assert.ok((await page.locator(".cell.is-digit-focus").count()) > 0, "다중 선택을 먼저 푼다");
    await back();
    await page.waitForFunction(() => document.querySelectorAll(".cell.is-digit-focus").length === 0, null, {
      polling: 25,
    });
    assert.equal(await page.locator("#pause-card").isVisible(), false);
    await back();
    await page.locator("#pause-card").waitFor({ state: "visible" });
    await back();
    await screen("menu");
    assert.ok(await page.locator("#continue-game").isVisible(), "뒤로가기로 나가도 판은 이어서 할 수 있다");
    // 첫 화면으로 돌아오면 칸을 치워, 다음 뒤로가기는 원래대로 페이지를 떠난다
    await guard(false);

    // 대화상자: 뒤로가기는 대화상자만 닫는다
    await page.locator("#open-settings").click();
    await page.locator("#settings").waitFor({ state: "visible" });
    await guard(true);
    await back();
    await page.locator("#settings").waitFor({ state: "hidden" });
    await guard(false);
    assert.equal(page.url(), url);
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "menu");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

const peekCells = (page, layer = "fill") =>
  page.locator(`.board-lines .loc-peek-${layer}`).evaluate(fill => {
    const inverse = fill.getScreenCTM().inverse();
    return [...document.querySelectorAll("#board .cell")].flatMap((cell, index) => {
      const { x, y, width, height } = cell.getBoundingClientRect();
      const center = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(inverse);
      return fill.isPointInFill(center) ? [index] : [];
    });
  });

test("힌트 글의 위치 이름: 올리면 판에서 그 자리를 보이고, 누르면 다시 누를 때까지 남고, 장면이 바뀌면 지운다", async () => {
  const { ctx, page, errors } = await openApp();
  await openPuzzle(page, SEED, "hard-plus");
  await page.locator("#hint").click();
  await page.locator("#hint-card").waitFor();
  const refs = page.locator("#hint-text p .loc-ref");
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  for (let k = 0; k < 12 && (await refs.count()) < 2; k++) await next.click();
  assert.ok((await refs.count()) >= 2, "위치가 둘 이상 나오는 장면");
  const peek = page.locator(".board-lines .loc-peek");

  // 올리면 보이고, 떼면 사라진다
  const first = refs.first();
  await first.hover();
  assert.equal(await peek.count(), 1);
  const want = await first.getAttribute("data-cell");
  if (want !== null) assert.deepEqual(await peekCells(page), [Number(want)]);
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 0);

  // 누르면 남는다(다른 데로 옮겨도). 다시 누르면 사라진다
  const second = refs.nth(1);
  await second.click();
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 1);
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  await second.click();
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 0);

  // 키보드: Tab으로 옮기면 보이고, Space는 메모 모드를 바꾸지 않고 고정한다
  await second.focus();
  await page.keyboard.press("Space");
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#key-guide-mode").textContent(), "숫자", "Space가 메모 모드로 새지 않는다");
  assert.equal(await peek.count(), 1);

  // 장면이 바뀌면 지운다
  await next.click();
  assert.equal(await peek.count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("위치 짚기는 떨어진 칸·하우스·연결된 묶음에 같은 바탕과 외곽선 규칙을 쓴다", async () => {
  const { ctx, page, errors } = await openApp();
  await openPuzzle(page, SEED, "hard-plus");
  await page.locator("#hint").click();
  await waitHint(page);
  const ref = page.locator("#hint-text .loc-ref").first();
  const show = async (target, expected) => {
    await ref.evaluate((node, data) => {
      for (const key of ["cell", "unit", "cells", "units", "cands"]) delete node.dataset[key];
      Object.assign(node.dataset, data);
      node.click();
    }, target);
    assert.deepEqual(await peekCells(page), expected);
    const surrounding = Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !expected.includes(cell));
    assert.deepEqual(await peekCells(page, "dim"), surrounding);
  };
  const point = (index, horizontal, vertical) =>
    page.locator(".board-lines .loc-peek").evaluate(
      (layer, [index, horizontal, vertical]) => {
        const cell = document.querySelector(`#board .cell[data-index="${index}"]`);
        const { x, y, width, height } = cell.getBoundingClientRect();
        const pixel = new DOMPoint(x + width * horizontal, y + height * vertical).matrixTransform(
          layer.getScreenCTM().inverse()
        );
        return [...layer.querySelectorAll(".loc-peek-fill, .loc-peek-outline")].map(path => path.isPointInFill(pixel));
      },
      [index, horizontal, vertical]
    );

  await show({ cells: "0,80" }, [0, 80]);
  assert.deepEqual(await point(0, 0.5, 0.02), [true, true], "떨어진 칸도 외곽선을 갖는다");
  assert.deepEqual(await point(0, 0.99, 0.5), [false, false], "강조 영역 바깥의 구분선은 바탕과 테두리가 덮지 않는다");
  assert.deepEqual(await point(1, 0.5, 0.5), [false, false], "두 칸 사이에는 강조가 없다");
  await ref.evaluate(node => node.click());

  await show({ unit: "0" }, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(await point(2, 0.98, 0.5), [true, false], "하우스 안의 굵은 구분선까지 바탕이 이어진다");
  await ref.evaluate(node => node.click());

  const group = [0, 1, 2, 3, 9, 10, 11, 12, 18, 19];
  await show({ cells: group.join(",") }, group);
  assert.deepEqual(await point(2, 0.98, 0.5), [true, false], "묶음 안의 굵은 구분선까지 바탕이 이어진다");
  assert.deepEqual(await point(1, 0.98, 0.98), [true, false], "내부 가로·세로 구분선 교차점도 채운다");
  assert.deepEqual(await point(10, 0.96, 0.96), [true, true], "오목한 모서리 안쪽에도 외곽선을 그린다");
  assert.deepEqual(await point(20, 0.5, 0.5), [false, false], "묶음이 꺾이는 곳의 바깥 칸은 비어 있다");
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 다음 숫자 힌트가 여러 해법 단계를 거치는 판(전문가+ 1번을 쉬운 수부터 채워 나간다) */
const multiStepGame = () => {
  const g = createGame(1, "expert-plus");
  for (let k = 0; k < 81; k++) {
    const h = findHint(g);
    if (h?.kind !== "step") break;
    if (h.scenes.length >= 3) return { saved: serializeGame(g), scenes: h.scenes.length };
    place(g, h.cell, h.digit);
  }
  throw new Error("여러 단계 힌트가 나오는 판을 찾지 못했어요");
};

const timelineTipBounds = bar =>
  bar.evaluate(node => {
    const tip = node.querySelector('[role="tooltip"]');
    const viewport = document.documentElement;
    const rect = node.getBoundingClientRect();
    const left = rect.left + node.clientLeft;
    const edges = element => {
      const { left, right, width } = element.getBoundingClientRect();
      return { left, right, width, overflow: element.scrollWidth - element.clientWidth };
    };
    return {
      viewport: viewport.clientWidth,
      scrollWidth: viewport.scrollWidth,
      left: Math.max(0, left),
      right: Math.min(viewport.clientWidth, left + node.clientWidth),
      tip: edges(tip),
      children: [...tip.children].map(edges),
    };
  });

const assertTimelineTipBounds = (box, label) => {
  const message = `${label}: ${JSON.stringify(box)}`;
  assert.ok(box.tip.width > 0, message);
  for (const { left, right, overflow } of [box.tip, ...box.children]) {
    assert.ok(left >= box.left - 0.5 && right <= box.right + 0.5, message);
    assert.equal(overflow, 0, message);
  }
};

const assertTimelineTipFits = async (bar, label) => {
  const box = await timelineTipBounds(bar);
  assertTimelineTipBounds(box, label);
  assert.ok(box.scrollWidth <= box.viewport, `${label}: ${box.scrollWidth}px > ${box.viewport}px`);
};

// 앱의 resize 콜백보다 먼저 등록해 카드가 아직 좁은 도크에 든 순간을 잰다.
const observeWideDockMove = page =>
  page.addInitScript(() => {
    addEventListener("resize", () => {
      const card = document.querySelector("#hint-dock-pad > #hint-card");
      if (!card || !matchMedia("(min-width: 1280px)").matches) return;
      const bar = card.querySelector(".hint-timeline");
      const pad = document.getElementById("pad");
      bar.dataset.visibleBeforeDockMove = String(bar.getClientRects().length > 0);
      pad.dataset.topBeforeDockMove = String(pad.getBoundingClientRect().top + scrollY);
    });
  });

test("힌트 툴팁: 모바일에서 처음 End를 눌러도 페이지 가로 폭을 늘리지 않는다", async t => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await observeWideDockMove(page);
  await page.reload();
  await page.locator("#continue-game").tap();
  await waitBoard(page);
  await page.locator("#hint").tap();
  await waitHint(page);

  const bar = page.getByRole("slider", { name: "힌트 장면" });
  const tip = bar.locator("#hint-timeline-tip");
  const total = await bar.getAttribute("aria-valuemax");
  assert.equal(await bar.getAttribute("aria-valuemin"), "1");
  assert.equal(await bar.getAttribute("aria-describedby"), "hint-timeline-tip");
  await bar.focus();
  assert.equal(await tip.isVisible(), false);
  await page.keyboard.press("End");
  assert.equal(await bar.getAttribute("aria-valuenow"), total);
  assert.match(await bar.getAttribute("aria-valuetext"), new RegExp(`^장면 ${total}/${total}, `));
  const {
    viewport,
    scrollWidth,
    tip: { right },
  } = await timelineTipBounds(bar);
  t.diagnostic(`390px End: clientWidth=${viewport}, scrollWidth=${scrollWidth}, tip.right=${right.toFixed(2)}`);
  await assertTimelineTipFits(bar, "390px End");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#hint-dock .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.getAttribute("data-visible-before-dock-move"), "true", "카드가 옮겨지기 전의 타임라인");
  const pad = page.locator("#pad");
  assert.equal(
    await pad.getAttribute("data-top-before-dock-move"),
    await pad.evaluate(node => String(node.getBoundingClientRect().top + scrollY)),
    "힌트가 열린 채로 도크를 옮겨도 숫자 패드의 위치가 그대로"
  );
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("End");
  await assertTimelineTipFits(bar, "1280px End (현재 장면)");
  await page.setViewportSize({ width: 1100, height: 800 });
  await tip.waitFor({ state: "hidden" });
  await page.keyboard.press("End");
  await assertTimelineTipFits(bar, "1100px End (같은 도크)");

  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#hint-dock-pad .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("ArrowLeft");
  assert.equal(Number(await bar.getAttribute("aria-valuenow")), Number(total) - 1);
  await assertTimelineTipFits(bar, "844px 가로 화면 (좁은 도크)");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#hint-dock-pad .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("Home");
  assert.equal(await bar.getAttribute("aria-valuenow"), "1");
  await assertTimelineTipFits(bar, "390px Home (좁은 도크로 복귀)");
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });

  const touch = await ctx.newCDPSession(page);
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await page.locator("#hint").tap();
    await waitHint(page);
    await bar.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await bar.boundingBox();
    const point = offset => [{ x: x + offset, y: y + height / 2 }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(1) });
    await tip.waitFor({ state: "visible" });
    await assertTimelineTipFits(bar, `${viewport.width}px touch start`);
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(width - 1) });
    await page.waitForFunction(
      max => document.querySelector(".hint-timeline").getAttribute("aria-valuenow") === max,
      total
    );
    await assertTimelineTipFits(bar, `${viewport.width}px touch drag`);
    await touch.send("Input.dispatchTouchEvent", {
      type: viewport.width === 320 ? "touchEnd" : "touchCancel",
      touchPoints: [],
    });
    await tip.waitFor({ state: "hidden" });
    if (viewport.width === 844) {
      await bar.evaluate(node => {
        node.addEventListener("pointerdown", e => (node.dataset.touchPointerId = String(e.pointerId)), { once: true });
      });
      const hasCapture = () => bar.evaluate(node => node.hasPointerCapture(Number(node.dataset.touchPointerId)));
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(1) });
      await tip.waitFor({ state: "visible" });
      assert.equal(await hasCapture(), true);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator("#hint-dock .hint-timeline").waitFor();
      await tip.waitFor({ state: "hidden" });
      assert.equal(await hasCapture(), false, "도크가 바뀌면 드래그 캡처를 해제한다");
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(errors, []);
});

test("힌트 툴팁: 긴 제목과 설명도 타임라인과 화면이 겹치는 범위 안에서 줄바꿈된다", async t => {
  const { outputFiles } = await bundle({
    entryPoints: [fileURLToPath(new URL("../../js/ui/hint-timeline.js", import.meta.url))],
    bundle: true,
    format: "iife",
    globalName: "timelineFixture",
    write: false,
  });
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  await page.addScriptTag({ content: outputFiles[0].text });
  const bar = page.locator("#timeline-fixture .hint-timeline");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [left, text] of [
      [32, "힌트 장면"],
      [32, "W".repeat(160)],
      [-120, "힌트 장면"],
      [width - 120, "힌트 장면"],
    ]) {
      await page.evaluate(
        ({ left, text }) => {
          document.querySelector("#timeline-fixture")?.remove();
          const host = document.createElement("div");
          host.id = "timeline-fixture";
          host.style.cssText = `position: fixed; top: 200px; left: ${left}px; width: 240px`;
          const groups = [{ title: text, detail: text, start: 0, count: 6 }];
          const timeline = window.timelineFixture.createTimeline({ onJump: frame => timeline.render(groups, frame) });
          host.addEventListener("replace-groups", () => timeline.render([...groups], 5));
          host.append(timeline.element);
          document.body.append(host);
          timeline.render(groups, 0);
          timeline.element.focus({ preventScroll: true });
        },
        { left, text }
      );
      await page.keyboard.press("End");
      assert.equal(await bar.getAttribute("aria-valuenow"), "6");
      assert.equal(await bar.locator(".timeline-tip strong").textContent(), text);
      // 가려진 타임라인 자체가 문서 경계 밖에 있으므로 이 구성에서는 툴팁과 자식만 잰다.
      assertTimelineTipBounds(await timelineTipBounds(bar), `${width}px, left=${left}, text=${text.length}`);
    }
  }
  const tip = bar.locator(".timeline-tip");
  await bar.evaluate(node => node.parentElement.dispatchEvent(new Event("replace-groups")));
  assert.equal(await tip.isVisible(), false);
  await page.keyboard.press("End");
  assert.equal(await tip.isVisible(), true);
  await bar.evaluate(node => Object.assign(node.parentElement.style, { left: "32px", width: "31px" }));
  await page.keyboard.press("End");
  assert.equal(await tip.isVisible(), false);
  assert.deepEqual(errors, []);
});

test("힌트 장면 바: 단계마다 칸, 올리면 툴팁, 누르면 그 장면으로, 키보드로도 옮긴다", async () => {
  const { saved, scenes } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.locator("#hint").click();
  const bar = page.locator(".hint-timeline");
  const segs = bar.locator(".timeline-seg");
  const dots = () => page.locator("#hint-dots").textContent();
  await page.locator("#hint-card").waitFor();
  assert.equal(await bar.evaluate(b => b.classList.contains("is-invisible")), false);
  assert.equal(await segs.count(), scenes + 1, "시작 + 해법 단계마다 한 칸");
  const total = Number(await bar.getAttribute("aria-valuemax"));
  assert.equal(await dots(), `1/${total}`);

  // 셋째 칸 왼쪽 끝에 올리면 툴팁, 누르면 그 단계의 첫 장면
  const third = await segs.nth(2).boundingBox();
  await page.mouse.move(third.x + 1, third.y + third.height / 2);
  const tip = bar.locator(".timeline-tip");
  await tip.waitFor({ state: "visible" });
  await assertTimelineTipFits(bar, "1280px mouse hover");
  assert.match(await tip.innerText(), new RegExp(`^3/${scenes + 1}단계 · `));
  await page.mouse.down();
  await page.mouse.up();
  const at = Number(((await dots()) ?? "").split("/")[0]);
  assert.match(await tip.innerText(), new RegExp(`장면 ${at}/${total}`));
  assert.equal(await bar.getAttribute("aria-valuenow"), String(at));
  assert.ok(await segs.nth(2).evaluate(s => s.classList.contains("is-current")));
  assert.ok(await segs.nth(0).evaluate(s => s.classList.contains("is-done")));

  // 누르는 도중 캡처가 풀리면 툴팁을 닫고 이후 마우스 이동으로 장면을 옮기지 않는다.
  await bar.evaluate(node => {
    node.addEventListener("gotpointercapture", e => node.releasePointerCapture(e.pointerId), { once: true });
    node.addEventListener(
      "lostpointercapture",
      () => (node.dataset.tipAtCaptureLoss = String(node.classList.contains("is-tip"))),
      { once: true }
    );
  });
  await page.mouse.down();
  await page.mouse.move(third.x + 2, third.y + third.height / 2);
  const last = await segs.last().boundingBox();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
  await page.mouse.up();
  assert.equal(await bar.getAttribute("data-tip-at-capture-loss"), "false");
  assert.equal(await bar.getAttribute("aria-valuenow"), String(at));
  await page.mouse.move(1, 1);
  assert.equal(await tip.isVisible(), false, "떠나면 툴팁을 닫는다");

  // 키보드: End 끝, ← 하나 앞, Home 처음, ↓ 다음 단계 첫 장면. 방향키는 판으로 새지 않는다
  await bar.focus();
  await page.keyboard.press("End");
  assert.equal(await dots(), `${total}/${total}`);
  assert.equal(await page.locator("#hint-apply").isDisabled(), false, "마지막 장면이면 넣을 수 있다");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await dots(), `${total - 1}/${total}`);
  await page.keyboard.press("Home");
  assert.equal(await dots(), `1/${total}`);
  await page.keyboard.press("ArrowDown");
  assert.equal(await dots(), `2/${total}`, "시작 다음 단계의 첫 장면");
  assert.equal(await page.locator(".cell.is-selected").count(), 0, "힌트 중에는 판 선택이 없다");

  // 해법 한 단계짜리 힌트(다음 한 수)는 바 자리만 남긴다
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.locator("#hint-card").waitFor();
  assert.equal(await bar.evaluate(b => b.classList.contains("is-invisible")), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다음 숫자의 중간 단계: 취소선으로 미리 보고 마지막에 적용하며 한 번에 되돌린다", async () => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.keyboard.press("f"); // 후보 채우기: 지울 후보가 메모에 있게
  await page.locator("#hint").click();
  await waitHint(page);
  const bar = page.locator(".hint-timeline");
  const apply = page.locator("#hint-apply");
  const gone = page.locator(".cell .note.is-gone");
  const goneList = () =>
    gone.evaluateAll(ns =>
      ns.map(n => [Number(n.closest(".cell").dataset.index), [...n.parentElement.children].indexOf(n) + 1])
    );
  const savedNote = ([c, d]) =>
    page.evaluate(
      ([c, d]) => Boolean(JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1))),
      [c, d]
    );

  // 시작 → 첫 해법 단계: 아직 지운 것이 없다
  await bar.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  assert.equal(await gone.count(), 0);
  const label = await apply.innerText();
  assert.equal(label, "적용");

  // 둘째 단계로 넘어가면 첫 단계가 지운 후보를 그 자리에 옅은 취소선으로 표시한다
  await page.keyboard.press("ArrowDown");
  const left = await goneList();
  assert.ok(left.length > 0);
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 저장된 메모는 그대로`);
  assert.equal(await page.locator("#hint-text .hint-tag-carried").textContent(), "앞 단계에서 지워진 후보");
  assert.equal(await apply.innerText(), label, "따로 누를 버튼은 없다");
  assert.equal(await apply.isDisabled(), true);

  await page.keyboard.press("Home");
  assert.equal(await gone.count(), 0, "앞 장면으로 돌아가면 취소선이 사라진다");
  await page.keyboard.press("End");
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 결론까지 건너뛰어도 저장된 메모는 그대로`);
  await page.keyboard.press("Escape");
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 닫은 뒤 메모는 그대로`);
  const before = await boardDigits(page);

  // 다음 장면 버튼으로 끝까지 가도 같다. 마지막 넣기 뒤에는 지운 후보가 메모에 없다
  await page.locator("#hint").click();
  await waitHint(page);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  while (!(await next.isDisabled())) await next.click();
  await apply.click();
  await page.waitForFunction(
    pairs => pairs.every(([c, d]) => !(JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1)))),
    left
  );
  for (const at of left) assert.equal(await savedNote(at), false);
  assert.equal(await gone.count(), 0, "힌트를 닫으면 취소선도 없다");
  await page.keyboard.press("z");
  await page.waitForFunction(
    pairs => pairs.every(([c, d]) => JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1))),
    left
  );
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 숫자와 함께 되돌림`);
  assert.deepEqual(await boardDigits(page), before);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("힌트 범례: 그룹·역할 꼬리표에 올리거나 누르면 그 칸들을 판에서 짚는다", async () => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.locator("#hint").click();
  await waitHint(page);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  const groupTags = page.locator("#hint-text .hint-tag[data-group]");
  for (let k = 0; k < 20 && (await groupTags.count()) < 2; k++) await next.click();
  assert.ok((await groupTags.count()) >= 2, "그룹이 둘 이상인 장면");
  // 그룹 꼬리표는 [글자 견본 | 이름], 판의 그룹 칸에도 같은 글자 꼬리표
  const tag = groupTags.nth(1);
  const group = await tag.getAttribute("data-group");
  assert.equal(await tag.locator(".tag-key").textContent(), group);
  assert.ok((await page.locator(`#board .group-badge`).filter({ hasText: group }).count()) > 0);

  const peeks = page.locator(".board-lines .loc-peek, #board .loc-peek-cands");
  const expected = async t =>
    ((await t.getAttribute("data-cells")) ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
  const rings = () =>
    page
      .locator("#board .loc-peek-cands > span")
      .evaluateAll(ns => ns.map(n => `${n.parentElement.style.gridArea}|${n.style.gridArea}`).sort());
  const expectedRings = async t =>
    ((await t.getAttribute("data-cands")) ?? "")
      .split(",")
      .filter(Boolean)
      .map(p => p.split(":").map(Number))
      .map(
        ([c, d]) =>
          `${Math.floor(c / 9) + 1} / ${(c % 9) + 1} / span 1 / span 1|${Math.floor((d - 1) / 3) + 1} / ${((d - 1) % 3) + 1}`
      )
      .sort();
  await tag.hover();
  assert.deepEqual(await peekCells(page), await expected(tag), "그룹의 칸을 모두 짚는다");
  await page.mouse.move(1, 1);
  assert.equal(await peeks.count(), 0);
  // 누르면 남는다(다시 누르면 사라진다)
  await tag.click();
  await page.mouse.move(1, 1);
  assert.equal(await tag.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await peekCells(page), await expected(tag));
  await tag.click();
  await page.mouse.move(1, 1);
  assert.equal(await peeks.count(), 0);
  // 후보를 가리키는 꼬리표(지울 후보·후보 그룹)는 칸이 아니라 그 후보 자리에 고리
  for (let k = 0; k < 20 && !(await page.locator("#hint-text .hint-tag-remove").count()); k++) await next.click();
  const remove = page.locator("#hint-text .hint-tag-remove");
  assert.ok(await remove.count(), "지울 후보가 있는 장면");
  await remove.hover();
  assert.equal(await page.locator(".board-lines .loc-peek-outline").count(), 0);
  assert.deepEqual(await rings(), await expectedRings(remove));
  assert.ok((await rings()).length > 0);
  const candidateCells = (await remove.getAttribute("data-cands")).split(",").map(pair => Number(pair.split(":")[0]));
  const surrounding = Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !candidateCells.includes(cell));
  assert.deepEqual(await peekCells(page, "dim"), surrounding, "후보가 있는 칸 전체를 선명하게 남긴다");
  // 지울 후보는 그 꼬리표 색(빨강 계열)으로 짚는다
  const ink = await page
    .locator("#board .loc-peek-cands")
    .first()
    .evaluate(n => n.style.getPropertyValue("--peek-ink"));
  assert.notEqual(ink, "");
  const ring = page.locator("#board .loc-peek-cands > span").first();
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { shadow, opacity, animations } = await ring.evaluate(node => ({
      shadow: getComputedStyle(node).boxShadow,
      opacity: getComputedStyle(node.parentElement).opacity,
      animations: node.parentElement.getAnimations().length,
    }));
    assert.equal(shadow.match(/rgba?\([^)]*\)/g)?.length, 1, "후보 고리는 한 겹만 그린다");
    assert.equal(opacity, "1");
    assert.equal(animations, 0);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 시계를 고정한 새 프로필로 연다(오늘의 퍼즐은 날짜로 정해진다) */
const openOn = async (when, { hash = "", permissions = [] } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR" });
  if (permissions.length) await ctx.grantPermissions(permissions, { origin });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(when));
  await page.goto(`${origin}/index.html${hash}`);
  await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  return { ctx, page, errors };
};

test("오늘의 퍼즐: 날짜로 정한 판, 완료 기록과 다음 날 연속 일수", async () => {
  // 2026-12-06은 일요일 → 입문
  const { ctx, page, errors } = await openOn("2026-12-06T12:00:00");
  const row = page.locator("#daily-card");
  assert.match(await row.innerText(), /오늘의 퍼즐/);
  assert.match(await row.innerText(), /아직 안 풀었어요/);
  assert.match(await row.innerText(), /12월 6일 · 입문/);
  await page.locator("#daily-puzzle").click();
  await waitBoard(page);
  assert.match((await page.locator("#session-title").textContent()) ?? "", /^오늘의 퍼즐 12월 6일 · 입문 · No\. \d+$/);
  const made = generate(dailySeed("2026-12-06"), "intro");
  assert.deepEqual(await boardDigits(page), made.puzzle, "날짜로 정한 판");

  // 메뉴로 나갔다가 오늘의 퍼즐을 누르면 이어서
  await cell(page, made.puzzle.indexOf(0)).click();
  await page.keyboard.press(String(made.solution[made.puzzle.indexOf(0)]));
  await page.keyboard.press("Escape");
  assert.match(await row.innerText(), /푸는 중/);
  assert.equal(await page.locator("#daily-puzzle").innerText(), "이어서 풀기");
  await page.locator("#daily-puzzle").click();
  await waitBoard(page);
  assert.equal(await cell(page, made.puzzle.indexOf(0)).textContent(), String(made.solution[made.puzzle.indexOf(0)]));

  await solveAll(page, made);
  assert.match((await page.locator("#result-note").textContent()) ?? "", /^오늘의 퍼즐 완료/);
  await page.locator("#result-home").click();
  assert.match(await row.innerText(), /완료 \d\d:\d\d/);
  assert.equal(await page.locator("#daily-puzzle").innerText(), "다시 풀기");

  // 다음 날: 새 판, 어제 풀었으니 연속 1일(오늘 풀면 2일)
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00"));
  await page.reload();
  await page.locator("#daily-puzzle").waitFor();
  assert.match(await row.innerText(), /12월 7일 · 쉬움/);
  assert.match(await row.innerText(), /연속 1일/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("아직 오지 않은 일일 퍼즐의 공유 링크는 열리지 않는다", async () => {
  const { ctx, page } = await openOn("2026-12-06T12:00:00", { hash: "#daily=2026-12-07" });
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
  assert.match(await page.locator("#menu-notice").innerText(), /아직 열 수 없는 날짜/);
  assert.equal(await page.locator("#incoming-puzzle").count(), 0);
  await ctx.close();
});

test("공유 링크: 링크로 열면 그 판, 손댄 판이 있으면 받은 퍼즐 줄로, 공유 버튼은 링크를 복사한다", async () => {
  const { ctx, page, errors } = await openOn("2026-12-06T12:00:00", {
    hash: `#puzzle=hard-plus-${SEED}`,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await waitBoard(page);
  assert.match((await page.locator("#session-title").textContent()) ?? "", new RegExp(`^어려움\\+ · No\\. ${SEED}$`));
  assert.equal(await page.evaluate(() => location.hash), "", "꺼낸 해시는 지운다");
  const { puzzle, solution } = generate(SEED, "hard-plus");
  assert.deepEqual(await boardDigits(page), puzzle);

  // 공유 버튼: 링크를 복사(게임 중에만 보인다)
  assert.equal(await page.locator("#share-game").isVisible(), true);
  await page.locator("#share-game").click();
  await page.locator("#hint-feedback").filter({ hasText: "링크를 복사했어요" }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, new RegExp(`어려움\\+ No\\. ${SEED}`));
  assert.match(copied, new RegExp(`/index\\.html#puzzle=hard-plus-${SEED}$`));

  // 손댄 판이 있으면 받은 링크를 바로 열지 않는다 → 메뉴 맨 위 "받은 퍼즐"
  await cell(page, puzzle.indexOf(0)).click();
  await page.keyboard.press(String(solution[puzzle.indexOf(0)]));
  await page.evaluate(() => (location.hash = "#daily=2026-12-03"));
  const incoming = page.locator("#incoming-puzzle");
  await incoming.waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "menu");
  assert.match(await incoming.innerText(), /오늘의 퍼즐 12월 3일/);
  assert.ok(await page.locator("#continue-game").isVisible(), "진행 중인 판은 그대로");
  await page.reload();
  await incoming.click();
  await waitBoard(page);
  assert.equal(await incoming.count(), 0);
  assert.match((await page.locator("#session-title").textContent()) ?? "", /^오늘의 퍼즐 12월 3일 · /);
  assert.equal(await page.locator("#share-game").isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#share-game").isVisible(), false, "메뉴에서는 공유 버튼이 숨는다");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("칸 옆 숫자판: 오른쪽 클릭·더블클릭으로 칸 옆에 뜨고, 숫자는 넣고 닫히며 메모는 열린 채, 색칠 모드는 색", async () => {
  const { ctx, page, errors } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const [a, b, c] = puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 3);
  const given = puzzle.findIndex(d => d);
  const picker = page.locator(".cell-picker");
  const isOpen = () => picker.evaluate(n => n.classList.contains("is-open"));
  assert.equal(await isOpen(), false, "평소에는 보이지 않는다");
  const boardBox = await page.locator("#board").boundingBox();

  // 오른쪽 클릭 → 그 칸이 골라지고 옆에 뜬다(판 안). 숫자를 누르면 넣고 닫힌다
  await cell(page, a).click({ button: "right" });
  assert.equal(await isOpen(), true);
  assert.equal(await cell(page, a).getAttribute("aria-selected"), "true");
  const box = await picker.boundingBox();
  assert.ok(box && boardBox && box.x >= boardBox.x - 1 && box.x + box.width <= boardBox.x + boardBox.width + 1);
  await picker.locator('[data-value="4"]').click();
  assert.equal(await cell(page, a).textContent(), "4");
  assert.equal(await isOpen(), false);

  // 더블클릭 → 메모: 숫자를 눌러도 열린 채, 켜진 후보는 눌린 모양(지금 판에서 b에 들어갈 수 있는 숫자 둘)
  const board = puzzle.slice();
  board[a] = 4;
  const [x, y] = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => canPlace(board, b, d));
  assert.ok(y, "b에는 후보가 둘 이상 있다");
  await cell(page, b).dblclick();
  assert.equal(await isOpen(), true);
  await picker.locator(".picker-note").click();
  await picker.locator(`[data-value="${x}"]`).click();
  await picker.locator(`[data-value="${y}"]`).click();
  assert.equal(await isOpen(), true);
  assert.equal(await picker.locator(`[data-value="${x}"]`).getAttribute("aria-pressed"), "true");
  assert.equal(
    await cell(page, b)
      .locator(".note")
      .evaluateAll(n => n.map(x => x.textContent).join("")),
    `${x}${y}`
  );
  // Esc는 숫자판만 닫는다(게임 화면 그대로)
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(), false);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "play");
  await page.keyboard.press("n");

  await cell(page, a).click({ button: "right" });
  await picker.locator(".picker-note").click();
  await picker.getByRole("button", { name: "후보 메모 지우기" }).click();
  assert.equal(await cell(page, a).textContent(), "4", "칸 옆 지우기도 숫자를 보존한다");
  await page.keyboard.press("n");

  // 주어진 칸에는 뜨지 않는다. 바깥을 누르면 닫힌다
  await cell(page, given).click({ button: "right" });
  assert.equal(await isOpen(), false);
  await cell(page, c).click({ button: "right" });
  await page.locator("#hud-time").click();
  assert.equal(await isOpen(), false);

  // 색칠 모드: 색 견본이 뜨고 고르면 칠한다(주어진 칸도)
  await page.keyboard.press("k");
  await cell(page, given).click({ button: "right" });
  assert.equal(await isOpen(), true);
  await picker.locator('[data-color="3"]').click();
  assert.equal(await cell(page, given).evaluate(n => n.style.getPropertyValue("--mark")), "var(--mark-3)");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("칸 색칠: 색칠 모드에서 1–6은 고른 칸에 색, 0은 지우기. 숫자 현황 자리에 색 견본, 저장된다", async () => {
  const { ctx, page, errors } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const [a, b] = puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
  const given = puzzle.findIndex(d => d);
  const color = i =>
    cell(page, i).evaluate(c => (c.classList.contains("has-mark") ? c.style.getPropertyValue("--mark") : ""));
  const strip = () =>
    page.evaluate(() => [
      document.getElementById("digit-strip").classList.contains("is-invisible"),
      document.getElementById("color-strip").classList.contains("is-invisible"),
    ]);
  assert.deepEqual(await strip(), [false, true]);

  await cell(page, a).click();
  await page.keyboard.press("k");
  assert.equal(await page.locator("#color-mode").getAttribute("aria-pressed"), "true");
  assert.deepEqual(await strip(), [true, false], "숫자 현황 자리에 색 견본");
  await page.keyboard.press("2");
  assert.equal(await color(a), "var(--mark-2)");
  assert.equal(await cell(page, a).textContent(), "", "숫자는 넣지 않는다");
  await page.keyboard.press("8");
  assert.equal(await color(a), "var(--mark-2)", "7–9는 쓰지 않는다");
  // 여러 칸(주어진 칸 포함)은 견본 버튼으로
  await cell(page, given).click({ modifiers: ["Shift"] });
  await page.locator('#color-strip [data-color="5"]').click();
  assert.equal(await color(given), "var(--mark-5)");
  assert.equal(await color(a), "var(--mark-5)");
  await page.keyboard.press("z");
  assert.equal(await color(given), "");
  assert.equal(await color(a), "var(--mark-2)");
  await page.keyboard.press("y");
  assert.equal(await color(given), "var(--mark-5)");
  assert.equal(await color(a), "var(--mark-5)");
  // 0은 지우기
  await cell(page, a).click();
  await page.keyboard.press("0");
  assert.equal(await color(a), "");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#color-mode").getAttribute("aria-pressed"), "false", "Esc는 색칠 모드부터 끈다");
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "play");
  // 숫자 모드로 돌아오면 숫자를 넣는다
  await cell(page, b).click();
  await page.keyboard.press("3");
  assert.equal(await cell(page, b).textContent(), "3");

  // 저장: 메뉴로 나갔다가 이어서 하기
  await page.keyboard.press("Escape");
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await color(given), "var(--mark-5)");
  await page.keyboard.press("z");
  assert.equal(await cell(page, b).textContent(), "", "가장 최근에 입력한 숫자를 먼저 되돌린다");
  await page.keyboard.press("z");
  assert.equal(await color(a), "var(--mark-5)", "저장된 색 지우기도 되돌린다");
  await page.keyboard.press("y");
  assert.equal(await color(a), "");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("직접 입력: 붙여넣기로 열고, 기록에는 넣지 않으며, #grid= 링크로 공유한다", async () => {
  const { ctx, page, errors } = await openOn("2026-12-06T12:00:00", {
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await page.locator("#mode-list .menu-row").first().waitFor();
  const made = generate(31, "hard");
  await openCustomTab(page);
  // 81칸이 아니면 알린다
  await page.locator("#paste-puzzle").fill("123");
  await page.locator("#paste-puzzle-go").click();
  assert.match((await page.locator("#paste-puzzle-error").textContent()) ?? "", /81칸 중 3칸을 읽었어요/);
  assert.equal(await page.locator("#paste-puzzle").getAttribute("aria-invalid"), "true");
  // 빈칸은 . 으로, 9칸마다 띄어 붙여 넣는다
  const text = made.puzzle
    .map(d => (d ? String(d) : "."))
    .join("")
    .replace(/(.{9})/g, "$1 ");
  await page.locator("#paste-puzzle").fill(text);
  await page.keyboard.press("Enter");
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "직접 입력 · 어려움", "난이도를 잰다");
  assert.deepEqual(await boardDigits(page), made.puzzle);

  // 공유: #grid=81칸
  await page.locator("#share-game").click();
  await page.locator("#hint-feedback").filter({ hasText: "링크를 복사했어요" }).waitFor();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp(`#grid=${made.puzzle.join("")}$`));

  // 풀면 결과 카드에 알리고 기록에는 넣지 않는다
  await solveAll(page, made);
  assert.match((await page.locator("#result-note").textContent()) ?? "", /직접 입력한 퍼즐/);
  assert.match((await page.locator("#result-rating").textContent()) ?? "", /\(고급\)/);
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.records") ?? "null"));
  assert.equal(records?.levels?.hard?.wins ?? 0, 0, "난이도별 기록에 넣지 않는다");

  // 링크로 열기
  await page.locator("#result-home").click();
  await page.evaluate(h => (location.hash = h), `#grid=${made.puzzle.join("")}`);
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "직접 입력 · 어려움");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("이스터 에그: 로고를 빠르게 일곱 번 누르면 Easter Monster가 열린다(여섯 번은 그대로)", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const logo = page.locator("#go-home");
    for (let i = 0; i < 6; i++) await logo.click();
    await page.waitForTimeout(800);
    assert.equal(await page.locator("body").getAttribute("data-screen"), "menu", "여섯 번은 아무 일도 없다");
    for (let i = 0; i < 7; i++) await logo.click();
    await waitBoard(page);
    assert.equal((await boardDigits(page)).join(""), EASTER_MONSTER);
    assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /이스터 에그를 찾았어요!.*Easter Monster/);
    // 이름도 "직접 입력" 대신 Easter Monster(머리글·이어서 하기 카드)
    assert.equal(await page.locator("#session-title").textContent(), "Easter Monster · 전문가+");
    await page.locator("#go-home").click();
    assert.match((await page.locator("#continue-info").textContent()) ?? "", /^Easter\sMonster · 전문가\+$/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Easter Monster: 직접 입력에서 SK 루프와 강제 네트의 근거를 표시하고 적용한다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await openCustomTab(page);
    await page.locator("#paste-puzzle").fill(EASTER_MONSTER);
    await page.locator("#paste-puzzle-go").click();
    await waitBoard(page);
    const hint = page.locator("#hint-step");
    await hint.click();
    await waitHint(page);
    assert.match(await page.locator("#hint-chip").textContent(), /SK 루프/);
    assert.match(await hintText(page), /16칸/);
    await page.keyboard.press("End");
    assert.equal(await page.locator(".hint-overlay .mark-off").count(), 13);
    await page.locator("#hint-apply").click();
    for (let move = 0; move < 3; move++) {
      await hint.click();
      await waitHint(page);
      await page.keyboard.press("End");
      await page.locator("#hint-apply").click();
    }
    await hint.click();
    await waitHint(page);
    assert.match(await page.locator("#hint-chip").textContent(), /강제 네트/);
    // 자세히: 장면 바가 첫 가정 · 분기 · 경우 1 · 경우 2 · 결론으로 나뉜다
    assert.equal(await page.locator(".hint-timeline .timeline-seg").count(), 5);
    const r5c8 = '.hint-overlay .hint-candidates[data-cell="43"]';
    // 경우 2의 시작: 경우 1의 가정(2)만 거두고, 처음 가정이 지운 1은 계속 지운 채로 둔다
    while (!/경우 2 ·/.test(await hintText(page))) await page.keyboard.press("ArrowRight");
    assert.match(await hintText(page), /경우 1에서 넣은 5행 8열의 2 후보는 거둬요/);
    assert.equal(await page.locator(`${r5c8} .mark-assumed-out[data-digit="1"]`).count(), 1);
    assert.equal(await page.locator(`${r5c8} .mark-assumed-out[data-digit="2"]`).count(), 1);
    assert.equal(await page.locator(`${r5c8} .mark-assumed-in[data-digit="6"]`).count(), 1);
    await page.locator("#hint-detail-toggle").click();
    assert.match(await hintText(page), /5행 8열에 2를 넣든 6을 넣든 2행 1열에 남는 후보가 없어요/);
    await page.keyboard.press("End");
    assert.equal(await page.locator(".hint-overlay .mark-off").count(), 1);
    await page.locator("#hint-apply").click();
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Easter Monster: 단계가 아주 많은 다음 숫자 힌트도 장면 바가 카드 안에 들어간다", async () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const { ctx, page, errors } = await openApp({ viewport });
    try {
      await openCustomTab(page);
      await page.locator("#paste-puzzle").fill(EASTER_MONSTER);
      await page.locator("#paste-puzzle-go").click();
      await waitBoard(page);
      // 첫 다음 숫자(SK 루프를 거친다)를 넣고, 다음 숫자를 다시 보면 수십 단계짜리 힌트다
      await page.keyboard.press("h");
      await waitHint(page);
      await page.keyboard.press("End");
      await page.locator("#hint-apply").click();
      await page.keyboard.press("h");
      await waitHint(page);
      const segments = await page.locator(".hint-timeline .timeline-seg").count();
      assert.ok(segments > 40, `${viewport.width}: ${segments}단계`);
      const box = await page.evaluate(() => {
        const bar = /** @type {HTMLElement} */ (document.querySelector(".hint-timeline"));
        const track = /** @type {HTMLElement} */ (document.querySelector(".timeline-track"));
        const last = /** @type {HTMLElement} */ (track.lastElementChild);
        return {
          bar: bar.getBoundingClientRect().right,
          parent: /** @type {HTMLElement} */ (bar.parentElement).getBoundingClientRect().right,
          last: last.getBoundingClientRect().right,
          overflow: track.scrollWidth - track.clientWidth,
        };
      });
      assert.ok(box.last <= box.bar + 1 && box.bar <= box.parent + 1, `${viewport.width}: ${JSON.stringify(box)}`);
      assert.equal(box.overflow, 0, `${viewport.width}`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("직접 입력: 판에 넣고 검사 — 겹침·여러 해는 이유를 알리고, 고치면 시작한다. 진행 중인 판은 그대로", async () => {
  const { ctx, page, errors } = await openApp();
  // 진행 중인 판을 하나 만들어 둔다
  const keep = await openPuzzle(page, SEED, "easy");
  await cell(page, keep.puzzle.indexOf(0)).click();
  await page.keyboard.press(String(keep.solution[keep.puzzle.indexOf(0)]));
  await page.keyboard.press("Escape");

  await openCustomTab(page);
  await page.locator("#open-editor").click();
  await page.locator("#edit-check").waitFor();
  assert.equal(await page.locator("#session-title").textContent(), "직접 입력 · 판에 힌트 넣기");
  assert.equal(await page.locator("#hint").isVisible(), false, "편집 중에는 힌트가 없다");
  assert.equal(await page.locator("#share-game").isVisible(), false);
  const made = generate(52, "medium");
  const clues = made.puzzle.flatMap((d, i) => (d ? [i] : []));
  // 겹침: 같은 줄에 같은 숫자 둘
  await cell(page, 0).click();
  await page.keyboard.press("5");
  await cell(page, 1).click();
  await page.keyboard.press("5");
  await page.locator("#edit-check").click();
  assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /같은 숫자가 있어요/);
  assert.ok((await page.locator(".cell.is-error").count()) >= 2);
  // 비우기(두 번 눌러 확정)
  await page.locator("#edit-clear").click();
  await page.locator("#edit-clear").click();
  assert.equal((await boardDigits(page)).filter(Boolean).length, 0);

  // 힌트 하나를 빼고 넣으면 여러 해
  for (const i of clues.slice(1)) {
    await cell(page, i).click();
    await page.keyboard.press(String(made.puzzle[i]));
  }
  await page.locator("#edit-check").click();
  assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /해가 여러 개예요/);
  // 마지막 힌트까지 넣으면 시작
  await cell(page, clues[0]).click();
  await page.keyboard.press(String(made.puzzle[clues[0]]));
  await page.locator("#edit-check").click();
  // 편집 판도 data-screen="play"이고 주어진 칸이 있어 waitBoard만으로는 검사·난이도 분석(Worker)이 끝났는지 알 수 없다 → 제목이 바뀔 때까지 기다린다
  await page.waitForFunction(() => document.querySelector("#session-title")?.textContent === "직접 입력 · 보통");
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), "직접 입력 · 보통");
  assert.deepEqual(await boardDigits(page), made.puzzle);
  assert.equal(await page.locator("#hint").isVisible(), true, "힌트를 쓸 수 있다");
  assert.equal(await page.locator(".cell.is-given").count(), clues.length);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("직접 입력: 편집을 그만두면 진행 중인 판은 그대로 남는다", async () => {
  const { ctx, page } = await openApp();
  const keep = await openPuzzle(page, SEED, "easy");
  const at = keep.puzzle.indexOf(0);
  await cell(page, at).click();
  await page.keyboard.press(String(keep.solution[at]));
  await page.keyboard.press("Escape");
  await openCustomTab(page);
  await page.locator("#open-editor").click();
  await cell(page, 0).click();
  await page.keyboard.press("7");
  await page.keyboard.press("Escape");
  await page.locator("#puzzle-confirm-cancel").click();
  assert.equal(await cell(page, 0).textContent(), "7");
  await page.keyboard.press("Escape");
  await confirmPuzzleChange(page);
  assert.equal(await page.evaluate(() => document.body.dataset.screen), "menu");
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.deepEqual(
    await boardDigits(page),
    keep.puzzle.map((d, i) => (i === at ? keep.solution[at] : d))
  );
  await ctx.close();
});

test("해법 퀴즈의 읽기 전용 판은 행·열과 숫자·후보를 읽고 이동할 수 있다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  await page.locator("#open-quiz").click();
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

test("일시정지는 판을 가리고 입력을 막는다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const empty = puzzle.indexOf(0);
  await cell(page, empty).click();
  const focusedCell = await page.locator("#board .cell:focus").getAttribute("data-index");
  await page.keyboard.press("p");
  assert.ok(await page.locator("#pause-card").isVisible());
  assert.equal(await page.getByRole("grid", { name: "스도쿠 판" }).count(), 0);
  assert.equal(await page.locator("#board").evaluate(board => board.inert), true);
  await page.keyboard.press("1");
  await page.locator("#resume").click();
  assert.equal(await cell(page, empty).textContent(), "");
  assert.equal(await page.locator("#pause-card").isVisible(), false);
  assert.equal(await page.locator("#board .cell:focus").getAttribute("data-index"), focusedCell);
  await ctx.close();
});

for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 320, height: 640 }, true],
]) {
  test(`${viewport.width}px${mobile ? " 터치" : ""}: 메뉴와 게임 화면이 가로로 넘치지 않고, 버튼 내용은 턱을 뺀 면의 가운데에 있다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile });
    const audit = () =>
      page.evaluate(() => {
        const problems = [];
        if (document.documentElement.scrollWidth > window.innerWidth)
          problems.push(`가로 넘침 ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
        for (const b of document.querySelectorAll(".btn")) {
          const box = b.getBoundingClientRect();
          if (!box.width || getComputedStyle(b).visibility === "hidden") continue;
          if (box.right > window.innerWidth + 0.5 || box.left < -0.5)
            problems.push(`화면 밖 버튼 ${b.id || b.textContent}`);
          // 이름이 버튼 폭을 넘치지 않는다(좁은 칸에 아이콘·이름·키캡이 다 들어가는가)
          if (b.scrollWidth > b.clientWidth + 1)
            problems.push(`내용이 넘침 ${b.id || b.textContent}: ${b.scrollWidth} > ${b.clientWidth}`);
          const kids = [...b.children].filter(k => getComputedStyle(k).display !== "none");
          if (!kids.length) continue;
          const top = Math.min(...kids.map(k => k.getBoundingClientRect().top));
          const bottom = Math.max(...kids.map(k => k.getBoundingClientRect().bottom));
          const ledge = b.classList.contains("btn-ghost") ? 0 : 3;
          const face = (box.top + box.bottom - ledge) / 2;
          // 내용은 테두리 안, 아래 턱 위에 여유(2px)를 두고 들어가야 한다(줄이 바뀌면 버튼이 그만큼 높아진다)
          const room = parseFloat(getComputedStyle(b).borderTopWidth) + 2;
          if (top < box.top + room - 0.5 || bottom > box.bottom - ledge - room + 0.5)
            problems.push(
              `내용이 면에 붙음 ${b.id || b.textContent}: 위 ${(top - box.top).toFixed(1)}px · 아래 ${(box.bottom - bottom).toFixed(1)}px`
            );
          if (Math.abs((top + bottom) / 2 - face) > 1)
            problems.push(`가운데 어긋남 ${b.id || b.textContent}: ${((top + bottom) / 2 - face).toFixed(2)}px`);
        }
        return problems;
      });
    assert.deepEqual(await audit(), []);
    const { puzzle } = await openPuzzle(page, 2241910108, "easy");
    assert.deepEqual(await audit(), []);
    assert.equal(await page.locator("#pad").isVisible(), mobile, "패드는 터치 기기에서만");
    assert.equal(await page.locator("#key-guide").isVisible(), !mobile, "키보드 안내는 패드 대신");
    const board = await page.locator("#board").boundingBox();
    assert.ok(board && board.x >= 0 && board.x + board.width <= viewport.width, "판이 화면 안에 있다");
    // 메뉴의 이어서 하기: 좁으면 정보가 다음 줄로 가고 버튼이 그만큼 높아진다(글자가 턱에 걸치지 않는다)
    await cell(page, puzzle.indexOf(0)).click();
    await page.keyboard.press("1");
    await page.keyboard.press("Escape");
    await page.locator("#continue-game").waitFor();
    assert.deepEqual(await audit(), []);
    // 결과 카드: [목록으로 | 공유 | 다음 퍼즐]이 넘치지 않는다(좁으면 다음 퍼즐이 아랫줄로)
    await page.locator("#continue-game").click();
    await waitBoard(page);
    await page.keyboard.press("z");
    await solveAll(page, generate(2241910108, "easy"));
    assert.deepEqual(await audit(), []);
    await ctx.close();
  });
}

// 작업 중 상태 변화는 판의 위치·크기를 바꾸지 않는다 — UI 기준선(docs/UI_ARCHITECTURE_HANDOFF.md)에서 7개 화면 크기 모두 0px였다
for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 844, height: 390 }, true],
]) {
  test(`${viewport.width}×${viewport.height}${mobile ? " 터치" : ""}: 숫자·메모·색칠·후보 위치·다중 선택·힌트를 바꿔도 판의 문서 좌표와 크기가 그대로다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile });
    const puzzle = await openPuzzle(page);
    const rect = () =>
      page.locator("#board").evaluate(b => {
        const r = b.getBoundingClientRect();
        return [r.x + window.scrollX, r.y + window.scrollY, r.width, r.height];
      });
    const base = await rect();
    const empty = puzzle.puzzle.indexOf(0);
    const steps = /** @type {Array<[string, () => Promise<unknown>]>} */ ([
      ["칸 선택", () => cell(page, empty).click()],
      ["숫자 입력", () => page.keyboard.press("3")],
      ["메모 모드 켜기", () => page.keyboard.press("n")],
      ["메모 입력", () => page.keyboard.press("4")],
      ["메모 모드 끄기", () => page.keyboard.press("n")],
      ["색칠 모드 켜기", () => page.keyboard.press("k")],
      ["색칠 모드 끄기", () => page.keyboard.press("k")],
      ["후보 위치 켜기", () => page.keyboard.press("v")],
      ["후보 위치 끄기", () => page.keyboard.press("v")],
      ["다중 선택 도구", () => page.locator("#play-controls button", { hasText: "다중 선택" }).click()],
      [
        "힌트 열기",
        async () => {
          await page.keyboard.press("h");
          await waitHint(page);
        },
      ],
      ["힌트 닫기", () => page.keyboard.press("Escape")],
    ]);
    for (const [name, act] of steps) {
      await act();
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const now = await rect();
      assert.ok(
        now.every((v, i) => Math.abs(v - base[i]) <= 1),
        `${name}: 판이 움직였다 ${base.map(v => v.toFixed(1))} → ${now.map(v => v.toFixed(1))}`
      );
    }
    await ctx.close();
  });
}

/** 방향키로 from → to 칸까지 옮긴다 */
const arrowTo = async (page, from, to) => {
  const dr = Math.floor(to / 9) - Math.floor(from / 9);
  const dc = (to % 9) - (from % 9);
  for (let k = 0; k < Math.abs(dr); k++) await page.keyboard.press(dr > 0 ? "ArrowDown" : "ArrowUp");
  for (let k = 0; k < Math.abs(dc); k++) await page.keyboard.press(dc > 0 ? "ArrowRight" : "ArrowLeft");
};

test("데스크톱: 숫자 패드 없이 키보드만으로 메뉴에서 시작해 완성까지 간다", async () => {
  const { ctx, page } = await openApp();
  // 메뉴도 키보드로: 번호 입력 → Enter
  await page.locator("#open-difficulty").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.locator("#open-seed").focus();
  await page.keyboard.type(String(SEED));
  await page.keyboard.press("Enter");
  await waitBoard(page);
  assert.equal(await page.locator("#pad").isVisible(), false);
  assert.ok(await page.locator("#key-guide").isVisible());

  const { puzzle, solution } = generate(SEED, "easy");
  // 시작하면 첫 빈칸이 골라져 있고 포커스도 거기 있다
  let at = puzzle.indexOf(0);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-index")), String(at));
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await arrowTo(page, at, i);
    at = i;
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator("#result-card").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "result-next", "결과 카드도 Enter로 넘어간다");
  await page.keyboard.press("Enter");
  await page.locator("#result-card").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#hud-difficulty").textContent(), "쉬움");
  await ctx.close();
});

test("메모: N으로 메모 모드, Shift+숫자는 이번만 반대 모드, 숫자를 넣으면 이웃 메모가 정리된다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page);
  const empties = puzzle.flatMap((d, i) => (d ? [] : [i]));
  const a = empties[0];
  const b = empties.find(i => i !== a && Math.floor(i / 9) === Math.floor(a / 9));
  const v = solution[a];

  await cell(page, a).click();
  await page.keyboard.press("n");
  assert.equal(await page.locator("#key-guide-mode").textContent(), "메모");
  await page.keyboard.press("1");
  await page.keyboard.press("5");
  assert.deepEqual(await cell(page, a).locator(".note").allTextContents(), ["1", "", "", "", "5", "", "", "", ""]);
  assert.match((await cell(page, a).getAttribute("aria-label")) ?? "", /메모 1 5/);
  await page.keyboard.press("Shift+Digit5"); // 메모 모드에서 Shift → 숫자로
  assert.equal(await cell(page, a).textContent(), "5");
  await page.keyboard.press("Delete");
  assert.equal(await cell(page, a).textContent(), "5", "메모 모드에서 Delete는 입력 숫자를 보존한다");

  // 숫자 모드에서는 숫자를 지울 수 있고, 그 아래 메모는 다시 보인다.
  await page.keyboard.press("n");
  await page.keyboard.press("Delete");
  assert.deepEqual(await cell(page, a).locator(".note").allTextContents(), ["1", "", "", "", "5", "", "", "", ""]);
  await page.keyboard.press("Delete");
  assert.equal(await cell(page, a).locator(".note").count(), 0, "숫자가 없으면 지우기는 메모를 지운다");

  // 숫자 모드에서 Shift+숫자는 메모 한 번
  assert.equal(await page.locator("#key-guide-mode").textContent(), "숫자");
  await cell(page, b).click();
  await page.keyboard.press(`Shift+Digit${v}`);
  assert.ok((await cell(page, b).locator(".note").allTextContents()).includes(String(v)));
  await cell(page, a).click();
  await page.keyboard.press(String(v));
  assert.equal(await cell(page, b).locator(".note").count(), 0, "같은 줄에 넣은 숫자는 메모에서 지운다");
  await page.keyboard.press("z");
  assert.ok((await cell(page, b).locator(".note").allTextContents()).includes(String(v)), "되돌리면 메모도 돌아온다");

  // 메모는 메뉴로 나갔다 와도 남는다(Esc → 메뉴)
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.ok((await cell(page, b).locator(".note").allTextContents()).includes(String(v)));
  await ctx.close();
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
  { width: 681, height: 500 },
  { width: 844, height: 390 },
]) {
  test(`${viewport.width}×${viewport.height} 터치: 보드와 숫자 입력을 첫 화면에서 함께 사용한다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile: true });
    const { puzzle, solution } = await openPuzzle(page, SEED, "intro");
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= viewport.width);
    // 머리글 버튼은 머리글 안에 들어간다(글꼴이 조금 넓은 환경에서도 화면 밖으로 밀리지 않게 여유를 둔다)
    const header = await page.locator(".app-header").boundingBox();
    const last = await page.locator(".header-actions > :last-child").boundingBox();
    assert.ok(last.x + last.width <= header.x + header.width, JSON.stringify({ header, last }));
    const first = await page.locator(".header-actions > :first-child").boundingBox();
    const title = await page.locator(".session-title").boundingBox();
    assert.ok(title.x + title.width + 8 <= first.x, JSON.stringify({ title, first }));
    for (const selector of ["#board", "#pad [data-value='1']", "#pad [data-value='0']"]) {
      const bounds = await page.locator(selector).boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height, JSON.stringify({ selector, bounds }));
      if (selector === "#board") assert.ok(Math.abs(bounds.width - bounds.height) < 1, JSON.stringify(bounds));
      else assert.ok(bounds.width >= 44 && bounds.height >= 44, JSON.stringify(bounds));
    }
    const at = puzzle.indexOf(0);
    await cell(page, at).tap();
    await page.locator(`#pad [data-value="${solution[at]}"]`).tap();
    assert.equal(await cell(page, at).textContent(), String(solution[at]));
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    if (viewport.width > viewport.height) {
      const hint = page.locator("#hint-step");
      const bounds = await hint.boundingBox();
      assert.ok(bounds.y + bounds.height <= viewport.height, JSON.stringify(bounds));
      await hint.tap();
      await waitHint(page);
      const nav = await page.locator("#hint-nav").boundingBox();
      assert.ok(nav.y >= 0 && nav.y + nav.height <= viewport.height, JSON.stringify(nav));
    }
    await ctx.close();
  });
}

test("390×844 터치: 힌트 장면을 열어도 보드가 고정되고 조작이 화면에 들어온다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  await openPuzzle(page, SEED, "intro");
  const before = await page.locator("#board").boundingBox();
  await page.locator("#hint-step").tap();
  await waitHint(page);
  const nav = await page.locator("#hint-nav").boundingBox();
  assert.ok(nav.y >= 0 && nav.y + nav.height <= 844, JSON.stringify(nav));
  assert.deepEqual(await page.locator("#board").boundingBox(), before);
  await page.getByRole("button", { name: "결과로 건너뛰기" }).tap();
  assert.deepEqual(await page.locator("#board").boundingBox(), before);
  await ctx.close();
});

test("UI 다듬기: 게임 화면은 맨 위에서 열리고, 좁은 마우스 창에서도 힌트 조작이 화면에 들어오며, 메모 빼기는 자리를 지킨다", async () => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height } });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await openPuzzle(page);
    assert.equal(await page.evaluate(() => scrollY), 0, `${width}: 홈에서 내린 스크롤을 이어받지 않는다`);
    const remove = page.locator("#note-remove");
    assert.equal(await remove.isVisible(), true);
    assert.equal(await remove.isDisabled(), true);
    await page.locator("#hint-step").click();
    await waitHint(page);
    const nav = await page.locator("#hint-nav").boundingBox();
    assert.ok(nav.y >= 0 && nav.y + nav.height <= height, `${width}: ${JSON.stringify(nav)}`);
    await ctx.close();
  }
});

test("UI 다듬기: 퀴즈 바닥 버튼은 320px에서도 한 줄로 창 안에, 기록 목록은 창 위쪽부터 놓인다", async () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile: true });
    await page.locator("#quiz-row .menu-row").first().click();
    await page.locator("#quiz[open] #quiz-next").waitFor();
    const foot = await page.evaluate(() => {
      const box = document.querySelector("#quiz").getBoundingClientRect();
      const buttons = [...document.querySelectorAll("#quiz .dialog-foot .btn")].map(b => b.getBoundingClientRect());
      return {
        inside: buttons.every(r => r.left >= box.left && r.right <= box.right),
        rows: new Set(buttons.map(r => Math.round(r.top))).size,
      };
    });
    assert.deepEqual(foot, { inside: true, rows: 1 }, `${width}`);
    assert.equal(await page.locator("#quiz-close").isVisible(), true);
    await page.locator("#quiz-close").click();
    await page.locator("#open-history").click();
    await page.locator("#history[open]").waitFor();
    const gap = await page.evaluate(() => {
      const body = document.querySelector("#history .library-body").getBoundingClientRect();
      const first = document.querySelector("#history .library-body > *").getBoundingClientRect();
      return first.top - body.top;
    });
    assert.ok(gap < 24, `${width}: 첫 줄이 위에서 ${gap}px`);
    await ctx.close();
  }
});

test("터치 휴대폰: 숫자 패드와 메모 버튼으로 플레이한다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  const { puzzle, solution } = await openPuzzle(page);
  assert.ok(await page.locator("#pad").isVisible());
  assert.equal(await page.locator("#key-guide").isVisible(), false);
  const empty = puzzle.indexOf(0);
  // 메모할 숫자: 이 칸에 들어갈 수 있는 숫자 둘(자동 정리가 켜져 있으면 불가능한 숫자는 메모하지 않는다)
  const [x, y] = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => canPlace(puzzle, empty, d));
  assert.ok(y);
  const grid = Array.from({ length: 9 }, (_, k) => (k + 1 === x || k + 1 === y ? String(k + 1) : ""));
  await cell(page, empty).tap();
  await page.locator("#note-mode").tap();
  assert.equal(await page.locator("#note-mode").getAttribute("aria-pressed"), "true");
  await page.locator(`.pad .pad-key[data-value="${x}"]`).tap();
  await page.locator(`.pad .pad-key[data-value="${y}"]`).tap();
  assert.deepEqual(await cell(page, empty).locator(".note").allTextContents(), grid);
  await page.locator("#note-mode").tap();
  await page.locator(`.pad .pad-key[data-value="${solution[empty]}"]`).tap();
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await page.locator('.pad .pad-key[data-value="0"]').tap();
  assert.deepEqual((await cell(page, empty).locator(".note").allTextContents()).filter(Boolean), [x, y].map(String));
  await page.locator("#undo").tap();
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
  await page.locator("#redo").tap();
  assert.deepEqual((await cell(page, empty).locator(".note").allTextContents()).filter(Boolean), [x, y].map(String));
  assert.ok(await page.locator("#redo").isDisabled(), "더 다시 할 것이 없으면 꺼진다");
  await ctx.close();
});

test("터치 휴대폰: 페이지를 스크롤한 뒤 칸을 골라도 칸 바탕이 칸 자리에 그려진다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true, deviceScaleFactor: 3 });
  const { puzzle } = await openPuzzle(page);
  // 화면보다 긴 페이지로 만들어 스크롤한다(판이 다시 재어지지 않은 채 칸만 바뀌는 경우)
  await page.evaluate(() => (document.body.style.paddingBottom = "2000px"));
  const empties = puzzle.flatMap((v, i) => (v ? [] : [i]));
  for (const [k, y] of [0, 121, 47.5].entries()) {
    await page.evaluate(top => scrollTo(0, top), y);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await cell(page, empties[k]).tap();
    const [dy, dx] = await page.evaluate(() => {
      const a = /** @type {Element} */ (document.querySelector(".board .cell.is-selected")).getBoundingClientRect();
      const f = /** @type {Element} */ (
        document.querySelector(".board-fills .cell-fill.is-selected")
      ).getBoundingClientRect();
      return [a.top - f.top, a.left - f.left];
    });
    assert.ok(Math.abs(dy) <= 1 && Math.abs(dx) <= 1, `스크롤 ${y}px: 바탕이 칸에서 (${dx}, ${dy}) 밀림`);
  }
  await ctx.close();
});

test("설정 '숫자 패드'로 데스크톱에서도 패드를 보이게 할 수 있다", async () => {
  const { ctx, page } = await openApp();
  await page.locator("#open-settings").click();
  await page.locator('#set-pad button[data-value="show"]').click();
  await page.keyboard.press("Escape");
  await openPuzzle(page);
  assert.ok(await page.locator("#pad").isVisible());
  assert.equal(await page.locator("#key-guide").isVisible(), false);
  await page.locator('.pad .pad-key[data-value="3"]').click();
  await ctx.close();
});

test("고른 칸 테두리: 마우스로 골라도 보이고, 칸 선·판 테두리를 덮지 않고 네 변의 간격이 같다", async () => {
  // 판의 선과 같은 SVG(.board-lines)에 같은 기기 픽셀 좌표로 그린다 — 소수 배율(125%)에서도 번지거나 한쪽으로 쏠리지 않는다
  const { ctx, page } = await openApp({ viewport: { width: 1024, height: 720 }, deviceScaleFactor: 1.25 });
  await openPuzzle(page);
  /** 고른 칸 테두리의 바깥 상자와, 그 바깥 네 방향으로 가장 가까운 구분선·판 안쪽 끝까지의 간격(기기 픽셀) */
  const measure = () =>
    page.locator(".board-lines").evaluate(svg => {
      const rects = (/** @type {Element | null} */ path) =>
        [...(path?.getAttribute("d") ?? "").matchAll(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)V(-?[\d.]+)/g)].map(m =>
          m.slice(1, 5).map(Number)
        );
      const sel = rects(svg.querySelector(".selection-line"));
      if (!sel.length) return null;
      const lines = [...svg.querySelectorAll(".board-line")].flatMap(rects);
      const [x0, y0] = [Math.min(...lines.map(r => r[0])), Math.min(...lines.map(r => r[1]))];
      const [x1, y1] = [Math.max(...lines.map(r => r[2])), Math.max(...lines.map(r => r[3]))];
      const box = [
        Math.min(...sel.map(r => r[0])),
        Math.min(...sel.map(r => r[1])),
        Math.max(...sel.map(r => r[2])),
        Math.max(...sel.map(r => r[3])),
      ];
      const xEnds = [x0, ...lines.filter(r => r[3] - r[1] > r[2] - r[0]).map(r => r[2])];
      const xStarts = [x1, ...lines.filter(r => r[3] - r[1] > r[2] - r[0]).map(r => r[0])];
      const yEnds = [y0, ...lines.filter(r => r[2] - r[0] > r[3] - r[1]).map(r => r[3])];
      const yStarts = [y1, ...lines.filter(r => r[2] - r[0] > r[3] - r[1]).map(r => r[1])];
      return [
        box[0] - Math.max(...xEnds.filter(v => v <= box[0])),
        box[1] - Math.max(...yEnds.filter(v => v <= box[1])),
        Math.min(...xStarts.filter(v => v >= box[2])) - box[2],
        Math.min(...yStarts.filter(v => v >= box[3])) - box[3],
      ];
    });
  // 0: 판 왼쪽 위 모서리, 2: 오른쪽이 굵은 상자 경계, 20: 오른쪽·아래가 굵은 경계, 80: 판 오른쪽 아래 모서리
  for (const i of [0, 2, 20, 80]) {
    await cell(page, i).click();
    assert.equal(await cell(page, i).evaluate(c => getComputedStyle(c).outlineStyle), "none", `${i}: 윤곽선 없음`);
    const gaps = await measure();
    assert.ok(gaps, `${i}: 테두리가 있다`);
    assert.ok(gaps[0] >= 1, `${i}: 선·판 테두리를 덮지 않는다 ${gaps}`);
    assert.deepEqual(gaps, [gaps[0], gaps[0], gaps[0], gaps[0]], `${i}: 네 변의 간격이 같다`);
  }
  // 키보드로 옮겨도 같은 테두리(고른 칸 하나)
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), "79");
  assert.ok(await measure());
  await ctx.close();
});

test("키 설정: 칸을 누르고 키를 누르면 바뀌고, 고정 키는 거절하며, 게임·안내·도움말이 따른다", async () => {
  const { ctx, page } = await openApp();
  const slot = (action, n) => page.locator(`.key-slot[data-action="${action}"][data-slot="${n}"]`);
  await page.locator("#open-settings").click();
  await page.locator('#dialog-tab button[data-value="keys"]').click();
  assert.equal(await slot("PAUSE", 0).textContent(), "P");

  // 고정 키(숫자)는 거절하고 계속 기다린다
  await slot("PAUSE", 0).click();
  assert.equal(await slot("PAUSE", 0).textContent(), "누르세요");
  await page.keyboard.press("5");
  assert.match((await page.locator("#settings .notice-slot").textContent()) ?? "", /고정 키/);
  assert.equal(await slot("PAUSE", 0).textContent(), "누르세요");
  // Esc는 대화상자를 닫지 않고 기다리기만 취소한다
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#settings").evaluate(d => d.open));
  assert.equal(await slot("PAUSE", 0).textContent(), "P");

  // P → K
  await slot("PAUSE", 0).click();
  await page.keyboard.press("k");
  assert.equal(await slot("PAUSE", 0).textContent(), "K");
  // 다른 동작의 키를 가져오면 그쪽에서 빠진다
  await slot("UNDO", 1).click();
  await page.keyboard.press("p");
  assert.equal(await slot("UNDO", 1).textContent(), "P");
  // 메모 모드 보조 키(Space) 비우기
  await slot("NOTE", 1).click();
  await page.keyboard.press("Backspace");
  assert.equal(await slot("NOTE", 1).textContent(), "없음");
  await page.locator("#settings-close").click();

  // 게임: K가 일시정지, P는 되돌리기
  const { puzzle, solution } = await openPuzzle(page);
  const empty = puzzle.indexOf(0);
  assert.deepEqual(
    await page
      .locator("#key-guide-rows > div")
      .evaluateAll(rows =>
        rows
          .filter(r => r.firstElementChild?.textContent === "일시정지")
          .map(r => r.querySelector(".keycap")?.textContent)
      ),
    ["K"]
  );
  await cell(page, empty).click();
  await page.keyboard.press(String(solution[empty]));
  await page.keyboard.press("p");
  assert.equal(await cell(page, empty).textContent(), "", "P가 되돌리기");
  await page.keyboard.press("k");
  assert.ok(await page.locator("#pause-card").isVisible(), "K가 일시정지");
  await page.keyboard.press("k");
  assert.equal(await page.locator("#pause-card").isVisible(), false);
  await page.keyboard.press("Space");
  assert.equal(await page.locator("#key-guide-mode").textContent(), "숫자", "비운 키는 아무 일도 하지 않는다");

  // 다시 열어도 남아 있고, 도움말도 지금 키를 보인다
  await page.reload();
  await page.locator("#open-help").click();
  const helpPause = await page
    .locator("#help .keys > div")
    .evaluateAll(rows =>
      rows
        .filter(r => r.firstElementChild?.textContent === "일시정지")
        .flatMap(r => [...r.querySelectorAll(".keycap")].map(k => k.textContent))
    );
  assert.deepEqual(helpPause, ["K"]);
  // 도움말의 "키 바꾸기" → 설정 키 탭, 두 번 눌러 초기화
  await page.locator("#help-edit-keys").click();
  assert.equal(await page.locator('#dialog-tab button[data-value="keys"]').getAttribute("aria-pressed"), "true");
  await page.locator("#keys-reset").click();
  await page.locator("#keys-reset").click();
  assert.equal(await slot("PAUSE", 0).textContent(), "P");
  assert.equal(await slot("NOTE", 1).textContent(), "Space");
  await ctx.close();
});

test("전문가 난이도: 만드는 동안 판 위에 안내가 뜨고, 다 만들면 코어와 같은 퍼즐이 열린다", async () => {
  const { ctx, page, errors } = await openApp();
  await chooseDifficulty(page, "expert");
  await page.locator("#open-seed").fill("31");
  await page.locator("#open-seed-go").click();
  await page.locator('body[data-screen="play"]').waitFor();
  assert.equal(await page.locator("#hud-difficulty").textContent(), "전문가");
  await waitBoard(page);
  assert.equal(await page.locator("#loading-card").isVisible(), false);
  assert.deepEqual(await boardDigits(page), generate(31, "expert").puzzle);
  // 이어서 하기로 돌아와도 같은 퍼즐(저장본에 퍼즐이 있다)
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.deepEqual(await boardDigits(page), generate(31, "expert").puzzle);
  assert.deepEqual(errors, []);
  await ctx.close();
});

const chip = page => page.locator("#hint-chip").textContent();
const hintText = async page => (await page.locator("#hint-text").textContent()) ?? "";
const hintFeedback = async page => (await page.locator("#hint-feedback").textContent()) ?? "";
/** 힌트 그림 요소 수 */
const overlayCount = (page, selector) => page.locator(`.hint-overlay ${selector}`).count();

/** 화면 픽셀이 아니라 실제 그리드 항목의 좌표와 셀 구분선을 직접 비교한다. */
const hintGridErrors = page =>
  page.locator("#board").evaluate(board => {
    const layer = board.querySelector(":scope > .hint-overlay");
    if (!layer || getComputedStyle(layer).display !== "contents") return ["별도의 격자"];
    const cells = [...board.querySelectorAll(":scope > .cell")];
    return [...layer.children].flatMap(mark => {
      const [row, col, rows, cols] = mark.style.gridArea.split("/").map(part => Number(part.trim().split(" ").at(-1)));
      const first = cells[(row - 1) * 9 + col - 1];
      const last = cells[(row + rows - 2) * 9 + col + cols - 2];
      const from = first.getBoundingClientRect();
      const to = last.getBoundingClientRect();
      const bounds = mark.getBoundingClientRect();
      const expected = getComputedStyle(last);
      const actual = getComputedStyle(mark);
      return from.x === bounds.x &&
        from.y === bounds.y &&
        to.right === bounds.right &&
        to.bottom === bounds.bottom &&
        expected.borderRightWidth === actual.borderRightWidth &&
        expected.borderBottomWidth === actual.borderBottomWidth &&
        actual.backgroundClip === "padding-box"
        ? []
        : [mark.className + " " + mark.style.gridArea];
    });
  });

test("힌트 적용 버튼과 장면 바는 결론을 열기 전에 답을 표시하지 않는다", async () => {
  const { ctx, page } = await openApp();
  await openPuzzle(page, SEED, "intro");
  for (const trigger of ["#hint-step", "#hint"]) {
    await page.locator(trigger).click();
    await waitHint(page);
    const apply = page.locator("#hint-apply");
    assert.equal(await apply.innerText(), "적용");
    assert.equal(await apply.isDisabled(), true);
    await page.getByRole("button", { name: "결과로 건너뛰기" }).click();
    assert.match(await apply.innerText(), /^\d 넣기$/);
    assert.equal(await apply.isEnabled(), true);
    await page.getByRole("button", { name: "힌트 닫기" }).click();
  }
  await ctx.close();
});

test("힌트 설명 설정: 요약은 핵심 규칙과 결론을, 자세히는 중간 추론을 보여 준다", async () => {
  const { ctx, page } = await openApp();
  await savePractice(page, "pointing");
  await chooseTechnique(page, "pointing");
  await waitBoard(page);
  const trigger = page.locator("#hint-step");
  const close = page.getByRole("button", { name: "힌트 닫기" });
  const dots = page.locator("#hint-dots");
  await trigger.click();
  assert.equal(await dots.textContent(), "1/4");
  await close.click();

  await page.locator("#open-settings").click();
  await page.locator('#set-hint-detail button[data-value="brief"]').click();
  await page.locator("#settings-close").click();
  await trigger.click();
  assert.equal(await dots.textContent(), "1/2");
  assert.match(await hintText(page), /상자에서.*자리는 모두 .*행 안에 있어요/);
  assert.equal(await page.locator("#hint-apply").isDisabled(), true);
  assert.equal(await page.locator("#board .mark-off").count(), 0);
  await page.keyboard.press("ArrowRight");
  assert.equal(await dots.textContent(), "2/2");
  assert.equal(await page.locator("#hint-apply").isEnabled(), true);
  assert.ok(await page.locator("#board .mark-off").count());
  await page.keyboard.press("ArrowLeft");
  assert.equal(await dots.textContent(), "1/2");
  await page.locator("#hint-detail-toggle").click();
  assert.equal(await dots.textContent(), "1/4");
  await page.keyboard.press("End");
  assert.equal(await dots.textContent(), "4/4");
  await page.keyboard.press("Home");
  assert.equal(await dots.textContent(), "1/4");
  await ctx.close();
});

test("수드콕 자세히: 좁은 화면에서 자리 부족 가정을 보이고 결론에서만 후보를 지운다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  try {
    await savePractice(page, "sue-de-coq");
    await chooseTechnique(page, "sue-de-coq");
    await waitBoard(page);
    const trigger = page.locator("#hint-step");
    const card = page.locator("#hint-card");
    const next = card.getByRole("button", { name: "다음 장면" });
    await trigger.click();
    assert.match(await hintText(page), /겹치는 .*후보를 모두 모으면/);
    await next.click();
    await next.click();
    assert.match(await hintText(page), /같은 3행.*같은 3번 상자.*서로 다른 숫자가 5개/);
    await next.click();
    assert.match(await hintText(page), /4개로 5칸을 채워야 해요\. 한 칸이 비거나/);
    assert.ok(await overlayCount(page, ".mark-assumed-out"));
    assert.equal(await overlayCount(page, ".mark-off"), 0);
    assert.ok(await page.locator("#hint-apply").isDisabled());
    assert.ok(await card.evaluate(node => node.getBoundingClientRect().right <= innerWidth));
    while (await next.isEnabled()) await next.click();
    const result = await hintText(page);
    assert.match(result, /^결론:/);
    assert.ok(await overlayCount(page, ".mark-off"));
    await card.getByRole("button", { name: "힌트 닫기" }).click();

    await page.locator("#open-settings").click();
    await page.locator('#set-hint-detail button[data-value="brief"]').click();
    await page.locator("#settings-close").click();
    await trigger.click();
    assert.equal(await page.locator("#hint-dots").textContent(), "1/2");
    await next.click();
    assert.equal(await hintText(page), result);
  } finally {
    await ctx.close();
  }
});

test("다음 숫자: H로 칸·필요한 해법 → 근거 장면(그림)을 하나씩 → 넣기, Shift+H는 이전 장면", async () => {
  const { ctx, page } = await openApp();
  const { solution } = await openPuzzle(page, SEED, "medium");
  assert.equal(await page.locator("#hint-card").isVisible(), false);
  assert.equal(await page.locator("#hint-apply").isDisabled(), true);

  // 1단계: 칸을 골라 주고 필요한 해법을 알린다(칸 테두리 그림)
  await page.keyboard.press("h");
  await waitHint(page);
  assert.equal(await chip(page), "다음 숫자");
  assert.match(await hintText(page), /근거를 차례로 살펴볼게요/);
  assert.equal(await page.locator("#hint-apply").isDisabled(), true);
  const target = Number(await page.locator(".hint-fills .area-cell-pivot").getAttribute("data-cell"));
  assert.equal(await page.locator(".board-lines .area-line-pivot").count(), 1);
  assert.equal(await overlayCount(page, ".area-cell-pivot"), 1);
  assert.equal(await overlayCount(page, ".area-cell"), 1);

  // 2단계: 장면 — 해법 칩·장면 점·한 줄 설명, 판 위에 확정할 숫자까지 그린다
  await page.keyboard.press("h");
  assert.match((await chip(page)) ?? "", / · (기초|중급|고급|전문가)$/);
  const dots = (await page.locator("#hint-dots").textContent()) ?? "";
  const total = Number(/\/(\d+)/.exec(dots)?.[1]);
  assert.ok(total >= 1);
  for (let k = 2; k < total; k++) await page.keyboard.press("h");
  assert.equal(await overlayCount(page, ".place"), 1, "마지막 장면은 확정할 숫자");
  assert.equal(await page.locator(".hint-overlay .place").textContent(), String(solution[target]));
  assert.equal(await cell(page, target).textContent(), "", "아직 넣지 않았다");

  // Shift+H로 처음(1단계)까지 돌아간다
  for (let k = 1; k < total; k++) await page.keyboard.press("Shift+KeyH");
  assert.equal(await chip(page), "다음 숫자");

  assert.equal(await page.locator("#hint-apply").isDisabled(), true);
  for (let k = 1; k < total; k++) await page.keyboard.press("h");
  // 마지막 장면에서만 적용할 수 있고, 한 번에 되돌릴 수 있다.
  await page.locator("#hint-apply").click();
  assert.equal(await cell(page, target).textContent(), String(solution[target]));
  assert.match(await hintFeedback(page), /넣었어요/);
  assert.equal(await overlayCount(page, "*"), 0, "그림을 지운다");
  assert.equal(await page.locator(".board-lines .area-line").count(), 0, "외곽선도 지운다");
  await page.keyboard.press("z");
  assert.equal(await cell(page, target).textContent(), "");
  assert.equal(await page.locator("#hint-card").isVisible(), false, "판이 바뀌면 힌트를 지운다");
  await ctx.close();
});

test("다음 한 수: G로 해법과 살펴볼 곳 → 근거 그림 → 적용(후보 제거는 메모에), 되돌리기 한 번", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page, SEED, "hard-plus");
  // 싱글로 풀리는 동안은 정답을 넣어 제거가 필요한 판까지 간다
  const { createGame, place } = await import("../../js/core/game.js");
  const { findNextStep } = await import("../../js/core/hint.js");
  const g = createGame(SEED, "hard-plus");
  assert.deepEqual(g.puzzle, puzzle);
  for (;;) {
    const h = findNextStep(g);
    if (h?.kind !== "next" || !h.scene.step.placements.length) break;
    const [c, d] = h.scene.step.placements[0];
    place(g, c, d);
    await cell(page, c).click();
    await page.keyboard.press(String(d));
  }
  const expected = findNextStep(g);
  assert.ok(expected?.kind === "next");
  if (expected?.kind !== "next") return;

  await page.keyboard.press("g");
  await waitHint(page);
  assert.match((await chip(page)) ?? "", / · (중급|고급)$/);
  assert.ok(await overlayCount(page, ".mark"));
  while (await page.locator("#hint-apply").isDisabled()) await page.keyboard.press("g");
  assert.equal(await overlayCount(page, ".mark-off"), expected.scene.step.eliminations.length);
  assert.equal(await page.locator("#hint-apply .btn-label").textContent(), "후보 지우기");
  await page.keyboard.press("g");
  assert.match(await hintFeedback(page), /후보 \d+개를 지웠어요/);
  for (const [c, d] of expected.scene.step.eliminations) {
    const notes = await cell(page, c).locator(".note").allTextContents();
    assert.ok(notes.filter(Boolean).length > 0, "메모가 생겼다");
    assert.ok(!notes.includes(String(d)), `${c}에서 ${d}를 지웠다`);
  }
  assert.equal(solution.length, 81);
  await page.keyboard.press("z");
  for (const [c] of expected.scene.step.eliminations)
    assert.equal(await cell(page, c).locator(".note").count(), 0, "되돌리면 메모도 없던 대로");
  await ctx.close();
});

test("후보 채우기(F)와 메모 확인: 정답이 빠진 메모를 먼저 알리고 고친다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page, SEED, "medium");
  await page.keyboard.press("f");
  const empties = puzzle.flatMap((d, i) => (d ? [] : [i]));
  for (const i of empties.slice(0, 5)) assert.ok((await cell(page, i).locator(".note").count()) > 0);
  assert.match(await hintFeedback(page), /후보를 채웠어요/);

  // 한 칸의 메모에서 정답을 지운다
  const c = empties[0];
  await cell(page, c).click();
  await page.keyboard.press(`Shift+Digit${solution[c]}`);
  await page.keyboard.press("g");
  await waitHint(page);
  assert.equal(await chip(page), "메모 확인");
  assert.equal(await page.locator("#hint-apply .btn-label").textContent(), "고치기");
  await page.locator("#hint-apply").click();
  assert.ok((await cell(page, c).locator(".note").allTextContents()).includes(String(solution[c])));
  await ctx.close();
});

test("틀린 숫자: 힌트가 먼저 알리고 지운다. 결과 카드에 힌트 수", async () => {
  const { ctx, page } = await openApp();
  const { puzzle, solution } = await openPuzzle(page, SEED, "easy");
  const empty = puzzle.indexOf(0);
  await cell(page, empty).click();
  await page.keyboard.press(String((solution[empty] % 9) + 1));
  await page.keyboard.press("h");
  await waitHint(page);
  assert.equal(await chip(page), "틀린 숫자");
  assert.equal(await page.locator("#hint-apply .btn-label").textContent(), "지우기");
  await page.keyboard.press("h");
  assert.equal(await cell(page, empty).textContent(), "");
  assert.match(await hintFeedback(page), /틀린 숫자를 지웠어요/);
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator("#result-card").waitFor();
  assert.match((await page.locator("#result-summary").textContent()) ?? "", / · 힌트 1$/);
  await ctx.close();
});

test("좁은 화면 대화상자: 빈 알림 줄을 비워 두지 않고, 알림이 떠도 발·버튼이 그대로다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 360, height: 740 }, mobile: true });
  await page.locator("#open-settings").click();
  const foot = page.locator("#settings .dialog-foot");
  const notice = page.locator("#settings .notice-slot");
  const before = await foot.boundingBox();
  const close = await page.locator("#settings-close").boundingBox();
  // 발은 버튼 한 줄 높이(빈 알림 두 줄 자리를 남기지 않는다)
  assert.ok(before.height < close.height * 2.2, `발 높이 ${before.height}`);
  assert.equal(await notice.evaluate(n => getComputedStyle(n).visibility), "hidden");
  await page.locator('#dialog-tab button[data-value="keys"]').click();
  await page.locator('.key-slot[data-action="PAUSE"][data-slot="0"]').click();
  await page.keyboard.press("5");
  assert.match((await notice.textContent()) ?? "", /고정 키/);
  assert.equal(await notice.evaluate(n => getComputedStyle(n).visibility), "visible");
  const after = await foot.boundingBox();
  assert.deepEqual([after.y, after.height], [before.y, before.height], "알림이 떠도 발이 움직이지 않는다");
  const shown = await notice.boundingBox();
  assert.ok(shown.y + shown.height <= after.y + 1, "알림은 발 바로 위");
  await ctx.close();
});

test("힌트 키도 설정에서 바꿀 수 있다", async () => {
  const { ctx, page } = await openApp();
  await page.locator("#open-settings").click();
  await page.locator('#dialog-tab button[data-value="keys"]').click();
  await page.locator('.key-slot[data-action="HINT"][data-slot="0"]').click();
  await page.keyboard.press("j");
  await page.locator("#settings-close").click();
  await openPuzzle(page);
  await page.keyboard.press("h");
  assert.equal(await chip(page), "");
  await page.keyboard.press("j");
  await waitHint(page);
  assert.equal(await chip(page), "다음 숫자");
  assert.equal(await page.locator("#hint kbd > .keycap").textContent(), "J", "버튼 안 단축키는 키캡");
  await ctx.close();
});

/** 기존 저장 형식으로 지정한 해법이 바로 나오는 판을 연다. */
const openHintFixture = async (page, seed, technique) => {
  const { randomPuzzle } = await import("../helpers/puzzles.mjs");
  const { createGame, serializeGame } = await import("../../js/core/game.js");
  const { createGrid, bit } = await import("../../js/core/logic/grid.js");
  const { applyStep, nextStep } = await import("../../js/core/logic/index.js");
  const fixture = randomPuzzle(seed, 26);
  const grid = createGrid(fixture.puzzle);
  let step;
  while ((step = nextStep(grid)?.step) && step.technique !== technique) applyStep(grid, step);
  assert.equal(step?.technique, technique);
  const game = createGame(seed, "expert", fixture);
  game.board = grid.values;
  game.notes = grid.cands;
  assert.ok(game.notes.every((notes, c) => game.board[c] || notes & bit(game.solution[c])));
  await page.evaluate(raw => localStorage.setItem("sudoku.current", JSON.stringify(raw)), serializeGame(game));
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  return step;
};

// 이 세 색으로 스크린숏에서 가는 선, 굵은 선, 강조 외곽선을 구별한다.
const gridThin = 0x0d25ad;
const gridThick = 0x078311;
const outlineInk = 0xee00ce;
const gridInk = ink => ink === 1 || ink === 2;

const boardPixels = async (page, style = "", boardOnly = false) => {
  const options = { animations: "disabled", style };
  const png = boardOnly
    ? await page.locator(".board-lines").screenshot(options)
    : await page.screenshot({ fullPage: true, ...options });
  const { width, height, pixels } = await page.evaluate(
    async ({ data, colors }) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(data)], { type: "image/png" }));
      const { width, height } = bitmap;
      const ctx = new OffscreenCanvas(width, height).getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const ink = new Uint8Array(width * height);
      for (let i = 0; i < ink.length; i++) {
        const j = i * 4;
        const rgb = (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2];
        ink[i] = colors.indexOf(rgb) + 1;
      }
      return { width, height, pixels: ink.toBase64() };
    },
    { data: png.toString("base64"), colors: [gridThin, gridThick, outlineInk] }
  );
  return { width, height, ink: Buffer.from(pixels, "base64") };
};

// 화면 좌표나 SVG의 배치값 없이, 강조를 끈 이미지에서 실제로 보이는 격자선 띠를 찾는다.
const gridBands = ({ width, height, ink }, vertical) => {
  const counts = new Uint32Array(vertical ? width : height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (gridInk(ink[y * width + x])) counts[vertical ? x : y]++;
  }
  const cutoff = Math.max(...counts) / 2;
  const bands = [];
  for (let at = 0; at < counts.length; at++) {
    if (counts[at] <= cutoff) continue;
    const start = at;
    while (counts[at + 1] > cutoff) at++;
    bands.push({ start, end: at + 1 });
  }
  assert.equal(bands.length, 10, "판 테두리와 여덟 구분선이 보여야 한다");
  return bands;
};

const noHighlight = ".board-lines .area-line, .hint-fills { visibility: hidden }";
const onlyOutline = ".board-lines :is(.board-frame, .board-line), .hint-fills { visibility: hidden }";

test("위치 짚기 외곽선은 일반 구분선·상자 경계·판 테두리 픽셀을 덮지 않는다", async () => {
  for (const [width, height, deviceScaleFactor] of [
    [1422, 1000, 0.9],
    [1280, 900, 1],
    [1024, 800, 1.25],
    [390, 844, 3],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height }, deviceScaleFactor, mobile: width < 600 });
    try {
      await openPuzzle(page, SEED, "hard-plus");
      await page.locator("#hint").click();
      await waitHint(page);
      const ref = page.locator("#hint-text .loc-ref").first();
      const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
      await page.addStyleTag({
        content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick} }
          .loc-peek { --peek-ink: #${outline} !important }
          .board-lines .board-selection { visibility: hidden }
          ${noHighlight}`,
      });
      for (const target of [{ cells: "0,20" }, { unit: "2" }, { cells: "0,1,2,3,9,10,11,12,18,19" }]) {
        await ref.evaluate((node, data) => {
          for (const key of ["cell", "unit", "cells", "units", "cands"]) delete node.dataset[key];
          Object.assign(node.dataset, data);
          node.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
        }, target);
        // 묶음 안쪽 바탕만 숨겨 외곽선과 주변 흐림이 격자 픽셀을 덮는지 확인한다.
        const on = await boardPixels(page, ".loc-peek-fill { visibility: hidden }", true);
        const off = await boardPixels(page, ".loc-peek { visibility: hidden }", true);
        gridBands(off, true);
        gridBands(off, false);
        const where = `${width}px DPR ${deviceScaleFactor} ${JSON.stringify(target)}`;
        assert.deepEqual([on.width, on.height], [off.width, off.height], where);
        assert.ok(on.ink.includes(3), `${where}: 외곽선이 보인다`);
        const changed = off.ink.findIndex((ink, pixel) => gridInk(ink) && on.ink[pixel] !== ink);
        assert.equal(changed, -1, `${where}: 격자선이나 판 테두리를 덮었다`);
        await ref.evaluate(node =>
          node.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }))
        );
      }
    } finally {
      await ctx.close();
    }
  }
});

test("위치 짚기: 힌트 모서리를 잇는 픽셀도 주변 외곽선과 함께 흐려진다", async () => {
  for (const mobile of [false, true]) {
    const { ctx, page } = await openApp({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      deviceScaleFactor: mobile ? 3 : 1,
      mobile,
    });
    try {
      await savePractice(page, "naked-single");
      await chooseTechnique(page, "naked-single");
      await waitBoard(page);
      await page.locator("#hint-step").click();
      const ref = page.locator("#hint-text p .loc-ref[data-cell]").first();
      const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
      await page.addStyleTag({
        content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick}; --hint-on: #${outline} }
          .board-lines :is(.board-selection, .loc-peek-fill, .loc-peek-outline) { visibility: hidden }`,
      });
      const base = await boardPixels(page, noHighlight, true);
      const before = await boardPixels(page, "", true);
      const [xs, ys] = [gridBands(base, true), gridBands(base, false)];
      const [x, y] = [xs[2], ys[3]];
      const arms = [(y.start - 1) * before.width + x.start, y.start * before.width + x.start - 1];
      for (const pixel of arms) {
        assert.ok(gridInk(base.ink[pixel]), "모서리 팔이 구분선을 건너는 자리");
        assert.equal(before.ink[pixel], 3, "짚기 전에는 두 팔 모두 강조색이다");
      }

      if (mobile) await ref.tap();
      else await ref.hover();
      assert.equal(await page.locator(".board-lines .loc-peek").count(), 1);
      const during = await boardPixels(page, "", true);
      for (const pixel of arms) {
        assert.equal(during.ink[pixel], 0, "구분선을 건너는 팔도 흐려지며 구분선 색으로 지워지지 않는다");
      }
      const changed = before.ink.findIndex((ink, pixel) => gridInk(ink) && during.ink[pixel] !== ink);
      assert.equal(changed, -1, "일반 구분선과 판 테두리의 색은 유지한다");

      if (mobile) await ref.tap();
      else await page.mouse.move(1, 1);
      const restored = await boardPixels(page, "", true);
      for (const pixel of arms) assert.equal(restored.ink[pixel], 3, "짚기를 풀면 강조색이 돌아온다");
    } finally {
      await ctx.close();
    }
  }
});

test("힌트 외곽선은 여섯 화면 배율에서 판 테두리와 구분선을 덮거나 띄우지 않는다", async () => {
  const setInks = page => {
    const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
    return page.addStyleTag({
      content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick}; --hint-on: #${outline} }`,
    });
  };
  const compare = async (page, zoom) => {
    const on = await boardPixels(page);
    const off = await boardPixels(page, noHighlight);
    assert.deepEqual([on.width, on.height], [off.width, off.height]);
    assert.ok(on.ink.includes(3), `${zoom}: 강조 외곽선이 보인다`);
    const [xs, ys] = [gridBands(off, true), gridBands(off, false)];
    // 강조가 바꿔도 되는 선 픽셀은 하나뿐: 같은 영역의 두 칸 사이 안쪽 구분선을 외곽선이 건너 이어지는 자리
    // (선 양옆이 모두 외곽선). 판 테두리(첫·마지막 띠)는 언제나 그대로
    const bandOf = (/** @type {{ start: number, end: number }[]} */ bands, /** @type {number} */ at) =>
      bands.findIndex(b => at >= b.start && at < b.end);
    const bridge = (/** @type {number} */ i) => {
      if (on.ink[i] !== 3) return false;
      const [x, y] = [i % on.width, Math.floor(i / on.width)];
      const [bx, by] = [bandOf(xs, x), bandOf(ys, y)];
      if ([0, 9].includes(bx) || [0, 9].includes(by)) return false;
      const across = (/** @type {number} */ a, /** @type {number} */ b) => on.ink[a] === 3 && on.ink[b] === 3;
      return (
        (bx > 0 && across(y * on.width + xs[bx].start - 1, y * on.width + xs[bx].end)) ||
        (by > 0 && across((ys[by].start - 1) * on.width + x, ys[by].end * on.width + x))
      );
    };
    const changed = off.ink.findIndex((value, i) => gridInk(value) && on.ink[i] !== value && !bridge(i));
    const at =
      changed < 0
        ? ""
        : ` (${changed % on.width}, ${Math.floor(changed / on.width)}: ${off.ink[changed]} → ${on.ink[changed]}, 띠 ${bandOf(xs, changed % on.width)}·${bandOf(ys, Math.floor(changed / on.width))})`;
    assert.equal(
      changed,
      -1,
      `${zoom}${at}: 강조를 켜도 판 테두리와 구분선의 색이 유지된다(외곽선이 건너 잇는 자리만 빼고)`
    );
    return { on, xs, ys };
  };
  const zooms = [0.9, 1, 1.1, 1.25, 1.5, 2];

  for (const zoom of zooms) {
    // 브라우저 배율처럼 CSS 뷰포트 크기와 기기 픽셀 비율을 함께 바꾼다.
    const { ctx, page } = await openApp({
      viewport: { width: Math.round(1280 / zoom), height: Math.round(1000 / zoom) },
      deviceScaleFactor: zoom,
    });
    try {
      await openHintFixture(page, 523658, "hidden-single");
      await setInks(page);
      await page.keyboard.press("g");
      await waitHint(page);
      assert.equal(await page.locator(".board-lines .area-line-base").count(), 1);
      const { on, xs, ys } = await compare(page, zoom);
      // 오른쪽 위 상자의 각 변이 테두리 또는 구분선과 맞닿는지 실제로 그려진 띠에서 잰다.
      for (const [bands, across, vertical] of [
        [xs, ys, true],
        [ys, xs, false],
      ]) {
        const [first, last] = vertical ? [6, 9] : [0, 3];
        const [from, to] = vertical ? [0, 3] : [6, 9];
        for (let i = from; i < to; i++) {
          for (let at = across[i].end; at < across[i + 1].start; at++) {
            for (const edge of [bands[first].end, bands[last].start - 1]) {
              const index = vertical ? at * on.width + edge : edge * on.width + at;
              if (gridInk(on.ink[index])) continue; // 둥근 판 테두리가 명목상 안쪽 면에 들어온 자리
              assert.equal(on.ink[index], 3, `${zoom}: 상자 외곽선의 ${vertical ? "세로" : "가로"} 변에 틈이 없다`);
            }
          }
        }
      }

      await page.goto(`${origin}/index.html`);
      await savePractice(page, "naked-single");
      await chooseTechnique(page, "naked-single");
      await waitBoard(page);
      await setInks(page);
      await page.keyboard.press("g");
      assert.equal(await page.locator(".board-lines .area-line-base").count(), 1);
      const corner = await compare(page, zoom);
      const { width, ink } = await boardPixels(page, onlyOutline);
      // 판 1 장면 1에서 3행과 2열을 지나 아래·오른쪽으로 갈라지는 두 팔과 교차점.
      const [x, y] = [corner.xs[2], corner.ys[3]];
      for (let col = x.start; col < x.end; col++) {
        assert.equal(ink[(y.start - 1) * width + col], 3, `${zoom}: 가로 팔이 세로 구분선까지 이어진다`);
        for (let row = y.start; row < y.end; row++)
          assert.notEqual(ink[row * width + col], 3, `${zoom}: 두 구분선의 교차점을 칠하지 않는다`);
      }
      for (let row = y.start; row < y.end; row++)
        assert.equal(ink[row * width + x.start - 1], 3, `${zoom}: 세로 팔이 가로 구분선까지 이어진다`);
    } finally {
      await ctx.close();
    }
  }
});

test("히든 싱글: 좁은 화면에서 보드 밑 설명으로 제외 근거를 보고 마지막에만 숫자를 넣는다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 740 }, mobile: true });
  const step = await openHintFixture(page, 523658, "hidden-single");
  const [[target, digit]] = step.placements;
  const selectedBefore = await page.locator(".cell.is-selected").getAttribute("data-index");
  const notesBefore = await page.locator(".cell .note").allTextContents();
  await page.locator("#hint-step").click();
  await waitHint(page);
  assert.equal(await page.locator(".cell:is(.is-selected,.is-peer,.is-same)").count(), 0);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await cell(page, target).evaluate(node => node.click());
  assert.equal(await page.locator(".cell:is(.is-selected,.is-peer,.is-same)").count(), 0);
  const card = page.locator("#hint-card");
  const board = await page.locator("#board").boundingBox();
  const bounds = await card.boundingBox();
  const floating = await card.evaluate(node => node.classList.contains("is-floating"));
  if (floating) {
    assert.ok(bounds.x >= board.x && bounds.x + bounds.width <= board.x + board.width);
    assert.ok(bounds.y >= board.y && bounds.y + bounds.height <= board.y + board.height);
  } else {
    assert.ok(bounds.y >= board.y + board.height);
  }
  assert.ok(bounds.x + bounds.width <= 320);
  const next = card.getByRole("button", { name: "다음 장면" });
  assert.match(await hintText(page), /빈칸을 살펴보면서/);
  const house = page.locator(".hint-fills .area-base");
  assert.deepEqual(
    await house.evaluateAll(nodes => nodes.map(node => Number(node.dataset.cell))),
    [6, 7, 8, 15, 16, 17, 24, 25, 26]
  );
  assert.deepEqual(await hintGridErrors(page), []);
  const outline = page.locator(".board-lines .area-line-base");
  assert.equal(await outline.count(), 1);
  assert.equal(await outline.evaluate(path => getComputedStyle(path).shapeRendering), "crispedges");
  let sawExclusion = false;
  let sawPlacedClue = false;
  const blockedSeen = new Set();
  const cluesSeen = new Set();
  const blockedCells = () =>
    page
      .locator(".hint-overlay .mark-blocked")
      .evaluateAll(marks => marks.map(mark => mark.parentElement.dataset.cell));
  const clueCells = () =>
    page.locator(".cell.is-hint-clue").evaluateAll(cells => cells.map(node => node.dataset.index));
  while (!(await next.isDisabled())) {
    await next.click();
    const text = await hintText(page);
    // 마지막 장면(근거와 결과)은 앞에서 본 단서·막힌 자리를 모두 모아 보이므로 제외 장면 검사에서 뺀다
    const last = await next.isDisabled();
    sawExclusion ||= /넣을 수 없어요|이미 지운 후보예요/.test(text);
    assert.deepEqual(await hintGridErrors(page), []);
    if (!last && (await page.locator(".cell.is-hint-clue").count()) && (await overlayCount(page, ".mark-blocked"))) {
      assert.match(text, /^\d행 \d열에 이미 \d[이가] 있어요\. 같은 (행|열|상자)에/);
      const blocked = page.locator(".hint-overlay .mark-blocked");
      assert.ok(await blocked.count());
      assert.ok((await blocked.allTextContents()).every(value => value === String(digit)));
      assert.equal(await overlayCount(page, ".mark-off"), 0);
      assert.deepEqual(await page.locator(".cell .note").allTextContents(), notesBefore);
      sawPlacedClue = true;
    }
    if (!last) {
      for (const c of await blockedCells()) blockedSeen.add(c);
      for (const c of await clueCells()) cluesSeen.add(c);
    }
  }
  assert.ok(sawExclusion);
  assert.ok(sawPlacedClue);
  assert.match(await hintText(page), /자리는 .*뿐이에요/);
  assert.equal(await page.locator(".hint-overlay .place").textContent(), String(digit));
  // 근거와 결과: 앞 장면들에서 제외한 모든 빈칸(막힌 후보)과 그 단서 칸을 마지막에 함께 보인다
  assert.deepEqual(new Set(await blockedCells()), blockedSeen);
  assert.deepEqual(new Set(await clueCells()), cluesSeen);
  assert.ok(await cell(page, target).locator(".note").count());
  await card.getByRole("radio", { name: "결과만", exact: true }).click();
  assert.equal(await page.locator(".cell.is-hint-clue").count(), 0);
  assert.equal(await overlayCount(page, ".place"), 1);
  await card.getByRole("radio", { name: "근거와 결과", exact: true }).click();
  assert.ok(await page.locator(".cell.is-hint-clue").count());
  await card.getByRole("button", { name: `${digit} 넣기` }).click();
  assert.equal(await cell(page, target).textContent(), String(digit));
  assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), selectedBefore);
  assert.ok(await page.locator(".cell.is-peer").count());
  await page.keyboard.press("Escape");
  await openHintFixture(page, 104742, "hidden-single");
  await page.locator("#hint-step").click();
  await waitHint(page);
  assert.deepEqual(await hintGridErrors(page), []);
  assert.deepEqual(
    await house.evaluateAll(nodes => nodes.map(node => Number(node.dataset.cell))),
    [3, 4, 5, 12, 13, 14, 21, 22, 23],
    "판 안쪽 단위도 아홉 칸을 강조한다"
  );
  assert.equal(await outline.count(), 1);
  const beforeClose = await page.locator(".cell[tabindex='0']").count();
  assert.equal(beforeClose, 0);
  await page.keyboard.press("h");
  await waitHint(page);
  assert.equal(await page.locator(".cell.is-selected").count(), 0, "힌트 종류를 바꿔도 선택을 복구하지 않는다");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#hint-card").isVisible(), false);
  assert.equal(await page.locator(".cell.is-selected").count(), 1);
  assert.ok(await page.locator(".cell.is-peer").count());
  await ctx.close();
});

test("긴 AIC: 연결 하나씩 확인하고, 이전으로 돌아가며, 마지막에 제거 대상을 확인한다", async () => {
  const { ctx, page } = await openApp();
  const step = await openHintFixture(page, 523658, "aic");
  assert.ok(step.visual.links.length >= 7);
  await page.keyboard.press("g");
  await waitHint(page);
  const card = page.locator("#hint-card");
  const next = card.getByRole("button", { name: "다음 장면" });
  const prev = card.getByRole("button", { name: "이전 장면" });
  // 전문가 해법 자세히 모드: 첫 장면에 원리 개요를 먼저 보이고, 다음 장면부터 사슬을 따라간다
  assert.match(await hintText(page), /강한 링크.*약한 링크.*번갈아/);
  await next.click();
  // 사슬은 링크 하나를 한 장면에: 강한 링크("빠지면 들어가요")와 약한 링크("들어가면 빠져요")를 차례로
  assert.match(await hintText(page), /빠진다고 가정하고 따라가 볼게요/);
  assert.equal(await overlayCount(page, ".mark"), 2);
  const assumedIn = () =>
    page
      .locator(".hint-overlay .mark-assumed-in")
      .evaluateAll(nodes => nodes.map(node => `${node.parentElement.dataset.cell}:${node.dataset.digit}`));
  // 앞 장면 끝에서 들어간 후보가 다음 약한 링크 장면의 출발이다
  const [carried] = await assumedIn();
  await next.click();
  assert.ok((await assumedIn()).includes(carried));
  await prev.click();
  assert.match(await hintText(page), /빠진다고 가정하고 따라가 볼게요/);
  const links = step.visual.links.length;
  for (let i = 0; i < links; i++) {
    const link = step.visual.links[i];
    if (i > 0) await next.click();
    assert.equal(await page.locator("#hint-apply").isDisabled(), true);
    assert.equal(await overlayCount(page, ".mark"), 2);
    assert.match(await hintText(page), link.strong ? /들어가요/ : /빠져요/);
    // 지금 따라가는 링크 하나만 진하게, 체인의 나머지 링크는 옅게(맥락) 깔린다
    assert.equal(await page.locator(".board-lines .hint-links .link:not(.is-faint)").count(), 1);
    assert.equal(await page.locator(".board-lines .link-strong:not(.is-faint)").count(), link.strong ? 1 : 0);
    assert.equal(await page.locator(".board-lines .link-weak:not(.is-faint)").count(), link.strong ? 0 : 1);
    assert.equal(await page.locator(".board-lines .hint-links .link.is-faint").count(), links - 1);
  }
  await next.click();
  assert.match(await hintText(page), /정리하면 .* 들어가거나, 빠진다면 연결을 따라 .* 들어가요/);
  await next.click();
  // 근거와 결과: 양 끝만이 아니라 체인의 모든 후보를 근거로 보인다
  const chainMarks = step.visual.cands.filter(mark => mark.role === "on").length;
  assert.ok(chainMarks > 2);
  assert.equal(await page.locator(".board-lines .hint-links .link").count(), step.visual.links.length);
  // 링크 선은 판 테두리·구분선보다 위(같은 SVG에서 뒤에 그린다)
  assert.equal(
    await page.locator(".board-lines").evaluate(svg => svg.lastElementChild?.classList.contains("hint-links")),
    true
  );
  assert.equal(await overlayCount(page, ".mark-off"), step.eliminations.length);
  assert.equal(await overlayCount(page, ".mark-on"), chainMarks);
  assert.equal(await card.locator(".hint-tag-link-strong").count(), 1);
  assert.equal(await card.locator(".hint-tag-link-weak").count(), 1);
  // 링크 꼬리표를 짚으면 그 종류의 선만 굵고 진하게, 다른 종류는 흐리게
  const linkStyle = selector =>
    page
      .locator(`.board-lines ${selector}`)
      .first()
      .evaluate(path => [getComputedStyle(path).strokeWidth, getComputedStyle(path).opacity]);
  await card.locator(".hint-tag-link-strong").hover();
  assert.deepEqual(await linkStyle(".link-strong"), ["3.5px", "1"]);
  assert.equal((await linkStyle(".link-weak"))[1], "0.12");
  await card.locator(".hint-tag-link-weak").hover();
  assert.deepEqual(await linkStyle(".link-weak"), ["3.5px", "1"]);
  assert.equal((await linkStyle(".link-strong"))[1], "0.12");
  await page.mouse.move(0, 0);
  const result = card.getByRole("radio", { name: "결과만", exact: true });
  const evidence = card.getByRole("radio", { name: "근거와 결과", exact: true });
  assert.equal(await evidence.getAttribute("aria-checked"), "true");
  assert.equal(await result.getAttribute("tabindex"), "-1");
  await evidence.press("ArrowLeft");
  assert.equal(await result.getAttribute("aria-checked"), "true");
  assert.equal(await result.evaluate(node => node === document.activeElement), true);
  assert.equal(await evidence.getAttribute("aria-checked"), "false");
  assert.equal(await overlayCount(page, ".mark-on"), 0);
  assert.equal(await overlayCount(page, ".mark-off"), step.eliminations.length);
  assert.equal(await overlayCount(page, "svg"), 0, "결과만: 링크 선도 뺀다");
  await result.press("ArrowRight");
  assert.equal(await evidence.getAttribute("aria-checked"), "true");
  assert.equal(await overlayCount(page, ".mark-on"), chainMarks);
  await card.getByRole("button", { name: "후보 지우기" }).click();
  for (const [c, d] of step.eliminations)
    assert.ok(!(await cell(page, c).locator(".note").allTextContents()).includes(String(d)));
  await page.keyboard.press("z");
  for (const [c, d] of step.eliminations)
    assert.ok((await cell(page, c).locator(".note").allTextContents()).includes(String(d)));
  await ctx.close();
});

test("XY-Wing: 라이트와 다크에서 세 근거 그룹의 라벨과 외곽선 색이 구분된다", async () => {
  const { ctx, page } = await openApp();
  await openHintFixture(page, 733116, "xy-wing");
  await page.keyboard.press("g");
  await waitHint(page);
  assert.match(await hintText(page), /중심 A.*날개 B.*날개 C/);
  let previous;
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    assert.deepEqual(await page.locator(".hint-overlay .group-badge").allTextContents(), ["A", "B", "C"]);
    // 그룹 글자는 그 칸의 빈 후보 자리에: 보이는 후보 숫자와 겹치지 않는다
    assert.deepEqual(
      await page.locator("#board").evaluate(board => {
        const hits = [];
        const texts = [...board.querySelectorAll(".hint-overlay .hint-candidate, .cell-notes .note")].filter(n =>
          n.textContent.trim()
        );
        for (const badge of board.querySelectorAll(".hint-overlay .group-badge")) {
          const b = badge.getBoundingClientRect();
          for (const n of texts) {
            const range = document.createRange();
            range.selectNodeContents(n);
            const t = range.getBoundingClientRect();
            if (b.left < t.right && t.left < b.right && b.top < t.bottom && t.top < b.bottom)
              hits.push(`${badge.textContent} × ${n.textContent}`);
          }
        }
        return hits;
      }),
      []
    );
    const colors = await page
      .locator(".hint-fills .area-cell")
      .evaluateAll(frames => frames.map(frame => getComputedStyle(frame).fill));
    assert.equal(new Set(colors).size, 3);
    // 그룹 칸은 그룹 색 외곽선으로도 묶인다(무늬 칸이어도)
    const lineColors = await page
      .locator(".board-lines .area-line[data-group]")
      .evaluateAll(lines => lines.map(line => getComputedStyle(line).fill));
    assert.equal(new Set(lineColors).size, 3);
    assert.deepEqual(await hintGridErrors(page), []);
    assert.notDeepEqual(colors, previous);
    previous = colors;
  }
  await ctx.close();
});

test("유니크 렉탱글: 두 가상 배치는 설명 카드에서만 보여 준다", async () => {
  const { ctx, page } = await openApp();
  await openHintFixture(page, 3246612, "unique-rectangle-1");
  const before = await boardDigits(page);
  await page.keyboard.press("g");
  await waitHint(page);
  await page.keyboard.press("g");
  const examples = await page
    .locator(".hint-example")
    .evaluateAll(nodes => nodes.map(node => Array.from(node.children, cell => cell.textContent)));
  const [[a, b, c, d]] = examples;
  assert.equal(examples.length, 2);
  assert.notEqual(a, b);
  assert.deepEqual([a, b, c, d], [a, b, b, a]);
  assert.deepEqual(examples[1], [b, a, a, b]);
  assert.deepEqual(await boardDigits(page), before);
  await ctx.close();
});

test("브라우저 배율이 바뀌어 판 테두리가 얇아져도 칸이 판 안쪽을 가득 채운다(오른쪽 빈틈 없음)", async () => {
  const { ctx, page } = await openApp();
  await openPuzzle(page);
  for (const zoom of [1, 0.9, 0.8, 0.67, 1.25]) {
    // 브라우저 배율처럼 레이아웃 전체에 배율을 건다(테두리는 기기 픽셀로 내림된다)
    await page.evaluate(z => (document.documentElement.style.zoom = String(z)), zoom);
    const gap = await page.locator("#board").evaluate(board => {
      const inner = board.getBoundingClientRect().right - parseFloat(getComputedStyle(board).borderRightWidth);
      return inner - board.querySelectorAll(".cell")[8].getBoundingClientRect().right;
    });
    assert.ok(Math.abs(gap) < 0.75, `배율 ${zoom}: 오른쪽 빈틈 ${gap}px`);
  }
  await ctx.close();
});

test("넓은 화면: 설명 카드는 오른쪽 칸에 머물러 판을 가리지 않고, 페이지에 세로 스크롤을 만들지 않는다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 1280, height: 800 } });
  await openHintFixture(page, 523658, "aic");
  const scrollable = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const before = await scrollable();
  await page.keyboard.press("g");
  await waitHint(page);
  const card = page.locator("#hint-card");
  assert.equal(await page.locator("#hint-dock > #hint-card").count(), 1);
  assert.equal(await card.evaluate(node => node.classList.contains("is-floating")), false);
  assert.equal(await page.locator("#key-guide").isVisible(), false, "키보드 안내 자리를 카드가 쓴다");
  const next = card.getByRole("button", { name: "다음 장면" });
  let first;
  while (!(await next.isDisabled())) {
    const board = await page.locator("#board").boundingBox();
    const box = await card.boundingBox();
    first ??= box;
    assert.deepEqual(box, first, "장면을 넘겨도 카드 자리·크기가 그대로");
    assert.ok(box.x >= board.x + board.width, "판을 가리지 않는다");
    assert.ok(box.y + box.height <= 800, "화면 안에서 끝난다");
    assert.equal(await scrollable(), before, "페이지가 길어지지 않는다");
    await next.click();
  }
  await page.getByRole("button", { name: "힌트 닫기" }).evaluate(button => button.click());
  assert.ok(await page.locator("#key-guide").isVisible());
  await page.keyboard.press("g");
  await waitHint(page);
  await page.setViewportSize({ width: 390, height: 800 });
  // 좁아지면 숫자 패드 자리로 옮기고, 패드는 자리만 남긴다
  await page.waitForFunction(() => document.querySelector("#hint-dock-pad > #hint-card") !== null);
  assert.equal(await page.locator("#pad").evaluate(pad => getComputedStyle(pad).visibility), "hidden");
  await ctx.close();
});

test("힌트 장면을 앞뒤로 이동하고 화면 크기를 바꿔도 보드·패드·버튼 위치를 유지한다", async t => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 600 }, mobile: true });
  t.after(() => ctx.close());
  await observeWideDockMove(page);
  await page.reload();
  await openHintFixture(page, 523658, "aic");
  const geometry = selectors =>
    page.evaluate(
      selectors =>
        selectors.map(selector => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return [rect.left + scrollX, rect.top + scrollY, rect.width, rect.height];
        }),
      selectors
    );
  const board = ["#board", "#pad", "#hint-step"];
  const controls = ["#hint-card", "#hint-nav", "#hint-apply"];
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 600 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    const dock = width <= 680 ? "#hint-dock-pad" : "#hint-dock";
    await page.locator(`${dock} > #hint-card`).waitFor({ state: "attached" });
    const before = await geometry(board);
    if (width === 1280) {
      assert.equal(await page.locator("#pad").getAttribute("data-top-before-dock-move"), String(before[1][1]));
    }
    await page.keyboard.press("g");
    await waitHint(page);
    // 앱의 resize 처리 뒤에 같은 도크의 설명 칸 크기를 잰다.
    await page.evaluate(() => {
      delete document.body.dataset.hintResizeHeight;
      const markResize = () => {
        if (innerHeight !== 601) return;
        document.body.dataset.hintResizeHeight = String(innerHeight);
        removeEventListener("resize", markResize);
      };
      addEventListener("resize", markResize);
    });
    await page.setViewportSize({ width, height: 601 });
    await page.waitForFunction(() => document.body.dataset.hintResizeHeight === "601");
    const scrollBefore = await page.evaluate(() => scrollY);
    const start = await geometry(controls);
    const stages = Number((await page.locator("#hint-dots").textContent()).split("/")[1]);
    assert.ok(stages >= 6);
    for (let i = 1; i < stages; i++) {
      await page.keyboard.press("g");
      assert.deepEqual(await geometry(board), before);
      assert.deepEqual(await geometry(controls), start);
      assert.deepEqual(await hintGridErrors(page), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.keyboard.press("Shift+KeyG");
    assert.deepEqual(await geometry(controls), start);
    assert.equal(await page.evaluate(() => scrollY), scrollBefore);
    await page.getByRole("button", { name: "힌트 닫기" }).evaluate(button => button.click());
    assert.equal(await page.locator("#hint-card").isVisible(), false);
    assert.deepEqual(await geometry(board), before);
  }
  await page.keyboard.press("g");
  await waitHint(page);
  await page.setViewportSize({ width: 390, height: 740 });
  // 좁아지면 카드는 숫자 패드 자리로 옮겨진다(화면 크기 변경 이벤트 뒤) — 옮겨진 다음에 잰다
  await page.waitForFunction(() => document.querySelector("#hint-dock-pad > #hint-card") !== null);
  const rotated = await geometry([...board, ...controls]);
  await page.keyboard.press("g");
  assert.deepEqual(await geometry([...board, ...controls]), rotated);
  // 보드만 이동하거나 선 폭·배율을 바꿔도 별도 좌표 계산 없이 따라간다.
  await page.locator(".board-wrap").evaluate(wrap => {
    wrap.style.paddingInlineStart = "3.5px";
  });
  await page.locator("#board").evaluate(board => {
    board.style.setProperty("--board-border", "3px");
    board.style.zoom = "1.25";
  });
  assert.deepEqual(await hintGridErrors(page), []);
});

test("다중 선택(데스크톱): Shift+클릭·드래그로 여러 칸을 고르고 후보 메모(혼합이면 넣기·모두 있으면 빼기·Shift+숫자는 빼기)·지우기를 일괄 적용한다", async () => {
  const { ctx, page } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const empties = puzzle.flatMap((d, i) => (d ? [] : [i]));
  // 세 빈칸 모두에 들어갈 수 있는 숫자 d(자동 정리가 켜져 있으면 불가능한 숫자는 메모하지 않는다)
  const d = /** @type {number} */ (
    [1, 2, 3, 4, 5, 6, 7, 8, 9].find(x => empties.filter(i => canPlace(puzzle, i, x)).length >= 3)
  );
  const [a, b, c] = empties.filter(i => canPlace(puzzle, i, d));
  const has = async idx => (await cell(page, idx).locator(".note").allTextContents()).includes(String(d));

  // a에 먼저 메모 d를 넣어 둔다
  await cell(page, a).click();
  await page.keyboard.press("n");
  await page.keyboard.press(String(d));
  assert.deepEqual((await cell(page, a).locator(".note").allTextContents()).filter(Boolean), [String(d)]);

  // Shift+클릭으로 b, c를 추가 → 마지막으로 조작한 c가 기준 셀(head)
  await cell(page, b).click({ modifiers: ["Shift"] });
  await cell(page, c).click({ modifiers: ["Shift"] });
  assert.equal(await page.locator(".cell.is-selected").count(), 3);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), String(c));
  assert.equal(await page.locator("#key-guide-mode").textContent(), "메모 · 3칸");

  // 메모 모드의 Shift+숫자는 명시적 빼기: a에만 있어도 넣지 않고 a에서 뺀다. 되돌리면 a에 돌아온다
  await page.keyboard.press(`Shift+Digit${d}`);
  for (const idx of [a, b, c]) assert.equal(await has(idx), false);
  await page.keyboard.press("z");
  assert.deepEqual([await has(a), await has(b), await has(c)], [true, false, false]);
  assert.equal(await page.locator(".cell.is-selected").count(), 3, "되돌려도 고른 칸은 그대로");

  // 하나라도 없으면(혼합) 기준 셀과 상관없이 세 칸 모두 d를 갖는다
  await page.keyboard.press(String(d));
  for (const idx of [a, b, c]) assert.ok(await has(idx));

  // 모두 있으면 d를 다시 누를 때 세 칸 모두에서 빠진다
  await page.keyboard.press(String(d));
  for (const idx of [a, b, c]) assert.equal(await cell(page, idx).locator(".note").count(), 0);

  // 되돌리기 한 번으로 세 칸 모두 복원
  await page.keyboard.press("z");
  for (const idx of [a, b, c]) assert.ok(await has(idx));

  // 지우기 일괄 적용
  await page.keyboard.press("Delete");
  for (const idx of [a, b, c]) assert.equal(await cell(page, idx).locator(".note").count(), 0);

  // 마우스 드래그로 인접 칸 선택
  const from = await cell(page, 0).boundingBox();
  const to = await cell(page, 2).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.locator(".cell.is-selected").count(), 3);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), "2");

  // 행(R)·열(C)·상자(B) 선택: 기준 셀을 유지하며 9칸 선택, Shift 조합은 추가 선택
  await cell(page, 10).click();
  await page.keyboard.press("r");
  assert.equal(await page.locator(".cell.is-selected").count(), 9);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), "10");
  await page.keyboard.press("Shift+KeyC");
  assert.equal(await page.locator(".cell.is-selected").count(), 17, "행 9칸 + 열 9칸 - 교차 1칸");
  await page.keyboard.press("b");
  assert.equal(await page.locator(".cell.is-selected").count(), 9);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), "10");

  // Ctrl+A로 전체 81칸 선택(기준 셀 유지)
  await page.keyboard.press("Control+a");
  assert.equal(await page.locator(".cell.is-selected").count(), 81);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), "10");

  // 키 안내에 마우스 좌클릭 아이콘이 표시된다
  assert.ok(await page.locator('#key-guide-rows svg[aria-label="마우스 왼쪽 클릭"]').count());

  // Esc로 다중 선택만 먼저 해제(메뉴로 나가지 않는다)
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  assert.equal(await page.locator(".cell.is-selected").count(), 1);
  await ctx.close();
});

test("후보 메모: 불가능한 숫자는 메모하지 않고 알리며, 자동 후보·비운 칸을 구분하고 메모 해제로 되돌린다", async () => {
  const { ctx, page, errors } = await openApp();
  const { puzzle } = await openPuzzle(page);
  const a = puzzle.indexOf(0);
  const z = /** @type {number} */ ([1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => !canPlace(puzzle, a, d)));
  const label = () => cell(page, a).getAttribute("aria-label");
  await cell(page, a).click();
  await page.keyboard.press("n");
  // 자동 정리(기본 켬)에서는 들어갈 수 없는 숫자를 메모하지 않고 이유를 알린다. 되돌리기 기록도 늘지 않는다
  await page.keyboard.press(String(z));
  assert.equal(await cell(page, a).locator(".note").count(), 0);
  assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /들어갈 수 없어요/);
  assert.equal(await page.locator("#undo").isDisabled(), true);

  // 자동 후보 보기를 켜면 메모하지 않은 칸에 가능한 후보가 보이고, 접근성 이름이 "자동 후보"
  const tools = async () => {
    await page.keyboard.press("t");
    await page.locator("#play-tools[open]").waitFor();
  };
  await tools();
  await page.locator("#auto-candidates").click();
  await page.locator("#play-tools-close").click();
  const legal = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => canPlace(puzzle, a, d)).map(String);
  assert.deepEqual((await cell(page, a).locator(".note").allTextContents()).filter(Boolean), legal);
  assert.ok(await cell(page, a).evaluate(n => n.classList.contains("has-auto-notes")));
  assert.match((await label()) ?? "", /자동 후보/);

  // 메모 모드 지우기는 일부러 비운 칸: 자동 후보가 다시 나타나지 않고 "메모 비움"
  await page.keyboard.press("Delete");
  assert.equal(await cell(page, a).locator(".note").count(), 0);
  assert.match((await label()) ?? "", /메모 비움/);
  assert.equal(await cell(page, a).evaluate(n => n.classList.contains("has-auto-notes")), false);

  // 풀이 도구의 메모 해제: 메모하지 않은 칸으로 돌아가 자동 후보가 다시 보인다. 되돌리기로 비운 칸으로
  await tools();
  assert.equal(await page.locator("#unset-notes").isDisabled(), false);
  await page.locator("#unset-notes").click();
  assert.deepEqual((await cell(page, a).locator(".note").allTextContents()).filter(Boolean), legal);
  assert.match((await label()) ?? "", /자동 후보/);
  await page.keyboard.press("z");
  assert.match((await label()) ?? "", /메모 비움/);
  await tools();
  assert.equal(await page.locator("#unset-notes").isDisabled(), false);
  await page.locator("#play-tools-close").click();
  // 저장본은 v4: 비운 칸은 작성 1 · 메모 0
  await page.waitForFunction(i => {
    const g = JSON.parse(localStorage.getItem("sudoku.current"));
    return g?.noteDefined[i] === "1" && g.notes[i] === 0;
  }, a);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  assert.equal(saved.v, 4);
  assert.deepEqual([saved.noteDefined[a], saved.notes[a]], ["1", 0]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("저장 v4 전환: v3 판은 원본을 한 번 따로 남기고 이어서 풀며, 읽지 못한 판은 보관함에 그대로 남긴다", async () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("../fixtures/storage-v3.json", import.meta.url), "utf8"));
  const { normal } = fixture.profiles;
  const future = { v: 5, seed: 99, note: "더 새로운 버전의 판" };
  const { ctx, page, errors } = await openApp();
  await page.evaluate(
    ([current, library]) => {
      localStorage.setItem("sudoku.current", current);
      localStorage.setItem("sudoku.library", library);
    },
    [normal["sudoku.current"], JSON.stringify([...JSON.parse(normal["sudoku.library"]), future])]
  );
  await page.reload();
  await page.locator("#continue-game").waitFor();
  await page.waitForFunction(() => Boolean(localStorage.getItem("sudoku.legacy.v3")));
  const read = key => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
  const legacy = await read("sudoku.legacy.v3");
  assert.ok(legacy?.savedAt, "v3 판 저장본을 따로 남긴다");
  assert.deepEqual(legacy.data["sudoku.current"], JSON.parse(normal["sudoku.current"]));
  assert.equal(legacy.data["sudoku.library"].length, 4);
  assert.equal(Object.hasOwn(legacy.data, "sudoku.settings"), false, "판 저장본만");

  // v3 판을 이어서 풀면 v4로 저장된다(메모 0인 칸은 아직 메모하지 않은 칸)
  await page.locator("#continue-game").click();
  await waitBoard(page);
  const raw = JSON.parse(normal["sudoku.current"]);
  const blank = [...raw.board].findIndex((d, i) => d === "0" && raw.notes[i] === 0);
  await cell(page, blank).click();
  await page.keyboard.press("n");
  const d = /** @type {number} */ (
    [1, 2, 3, 4, 5, 6, 7, 8, 9].find(x => canPlace([...raw.board].map(Number), blank, x))
  );
  await page.keyboard.press(String(d));
  await page.waitForFunction(i => JSON.parse(localStorage.getItem("sudoku.current"))?.noteDefined[i] === "1", blank);
  const current = await read("sudoku.current");
  assert.equal(current.v, 4);
  assert.equal(current.noteDefined[blank], "1");
  assert.equal(current.noteDefined.length, 81);

  // 다른 퍼즐로 옮기면 풀던 판은 보관함으로 — 읽지 못한 원소는 버리지 않는다. 따로 남긴 v3 원본은 그대로
  await page.keyboard.press("Escape");
  await page.locator("body[data-screen='menu']").waitFor();
  await openPuzzle(page, 777, "easy");
  const library = await read("sudoku.library");
  assert.ok(
    library.some(entry => JSON.stringify(entry) === JSON.stringify(future)),
    "읽지 못한 원소를 남긴다"
  );
  assert.ok(
    library.some(entry => entry.seed === raw.seed && entry.v === 4),
    "풀던 판은 v4로 보관"
  );
  assert.deepEqual((await read("sudoku.legacy.v3")).data, legacy.data, "한 번만 남긴다");

  assert.deepEqual(errors, []);
  await ctx.close();

  // 읽지 못한 현재 판(새 프로필): 새 판이 현재 슬롯을 덮기 전에 보관함 원소로 옮겨 둔다
  const other = await openApp();
  const stranded = { ...future, seed: 100 };
  await other.page.evaluate(raw => localStorage.setItem("sudoku.current", JSON.stringify(raw)), stranded);
  await other.page.reload();
  await other.page.locator("#mode-list .menu-row").first().waitFor();
  await other.page.waitForFunction(() => Boolean(localStorage.getItem("sudoku.library")));
  const library2 = () => other.page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.library") ?? "[]"));
  assert.deepEqual(await library2(), [stranded]);
  assert.equal(await other.page.locator("#continue-game").isVisible(), false, "읽지 못한 판은 이어서 하지 않는다");
  await openPuzzle(other.page, 778, "easy");
  assert.equal(
    (await other.page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"))).seed,
    778
  );
  assert.deepEqual(await library2(), [stranded]);
  await other.page.reload();
  await other.page.locator("#mode-list .menu-row").first().waitFor();
  assert.deepEqual(await library2(), [stranded], "다시 열어도 한 번만 남긴다");
  assert.deepEqual(other.errors, []);
  await other.ctx.close();
});

test("다중 선택(터치): 다중 선택 모드로 여러 칸을 고르고 메모·지우기를 일괄 적용한다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  const { puzzle } = await openPuzzle(page);
  const [a, b, filled] = puzzle.flatMap((d, i) => (d ? [] : [i]));

  await cell(page, filled).tap();
  await page.locator('.pad .pad-key[data-value="2"]').tap();
  await cell(page, a).tap();
  await page.locator("#multi-select").tap();
  assert.equal(await page.locator("#multi-select").getAttribute("aria-pressed"), "true");
  await cell(page, b).tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  assert.equal(await page.locator(".cell.is-head").getAttribute("data-index"), String(b));
  assert.equal(
    await page.locator('.pad .pad-key[data-value="3"]').isDisabled(),
    true,
    "숫자 모드에서는 다중 입력을 막는다"
  );

  await page.locator("#note-mode").tap();
  assert.equal(await page.locator('.pad .pad-key[data-value="3"]').isDisabled(), false);
  await page.locator('.pad .pad-key[data-value="3"]').tap();
  for (const idx of [a, b]) assert.ok((await cell(page, idx).locator(".note").allTextContents()).includes("3"));

  await cell(page, filled).tap();
  await page.getByRole("button", { name: "후보 메모 지우기" }).tap();
  for (const idx of [a, b]) assert.equal(await cell(page, idx).locator(".note").count(), 0);
  assert.equal(await cell(page, filled).textContent(), "2");

  // 터치 패드의 행·열·상자·전체 버튼
  await page.locator("#select-row").tap();
  assert.ok((await page.locator(".cell.is-selected").count()) >= 9);
  await page.locator("#select-all").tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 81);

  // 다중 선택 모드를 끄면 기준 셀만 남는다
  await page.locator("#multi-select").tap();
  assert.equal(await page.locator("#multi-select").getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(".cell.is-selected").count(), 1);
  assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), String(filled));
  await ctx.close();
});

test("실수 제한: 정한 만큼 틀리면 판이 끝나고, 다시 풀기는 같은 판을 처음부터", async () => {
  const { ctx, page, errors } = await openApp();
  await page.locator("#open-settings").click();
  await page.locator('#set-mistake-limit button[data-value="3"]').click();
  await page.locator("#settings-close").click();
  const made = await openPuzzle(page, SEED, "medium");
  assert.equal(await page.locator("#hud-mistakes").textContent(), "0/3");
  const empties = made.puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 3);
  // 앞의 두 칸은 정답을 넣고 지운다(실수가 아니다) → 실수는 정답과 다른 숫자만 센다
  await cell(page, empties[0]).click();
  await page.keyboard.press(String(made.solution[empties[0]]));
  for (const [k, i] of empties.entries()) {
    await cell(page, i).click();
    await page.keyboard.press(String((made.solution[i] % 9) + 1));
    if (k < 2) assert.equal(await page.locator("#hud-mistakes").textContent(), `${k + 1}/3`);
  }
  await page.locator("#result-card").waitFor();
  assert.equal(await page.locator("#result-title").textContent(), "실수 3번");
  assert.equal(await page.locator("#result-next .btn-label").textContent(), "다시 풀기");
  assert.equal(await page.locator("#result-share").isDisabled(), true);
  await page.waitForFunction(
    puzzle => JSON.parse(localStorage.getItem("sudoku.current"))?.board === puzzle,
    made.puzzle.join("")
  );
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  assert.equal(stored?.board, made.puzzle.join(""), "저장된 판은 처음으로 돌아가 있다");
  assert.equal(stored?.mistakes, 0);

  await page.locator("#result-next").click();
  assert.equal(await page.locator("#result-card").isVisible(), false);
  assert.deepEqual(await boardDigits(page), made.puzzle);
  assert.equal(await page.locator("#hud-mistakes").textContent(), "0/3");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("오늘의 퍼즐 달력: 푼 날 표시, 앞으로 올 날은 막고, 지난 날짜를 누르면 그날 판", async () => {
  // 2026-12-06(일)에 연다. 12-03을 푼 기록이 있다
  const { ctx, page, errors } = await openOn("2026-12-06T12:00:00");
  await page.evaluate(() =>
    localStorage.setItem(
      "sudoku.records",
      JSON.stringify({ daily: { done: { "2026-12-03": 65_000 }, current: 1, best: 1, last: "2026-12-03" } })
    )
  );
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  assert.equal(await page.locator("#calendar-meta").textContent(), "이번 달 1일");
  await page.locator("#open-calendar").click();
  const dialog = page.locator("#calendar");
  await dialog.waitFor();
  assert.equal(await dialog.locator(".calendar-month").textContent(), "2026년 12월");
  assert.equal(await dialog.locator(".cal-day").count(), 31);
  assert.equal(await dialog.locator(".calendar-blank").count(), 2, "12월 1일은 화요일");
  assert.equal(await dialog.locator('.cal-day[data-date="2026-12-03"]').getAttribute("data-done"), "1");
  assert.match(
    (await dialog.locator('.cal-day[data-date="2026-12-03"]').getAttribute("aria-label")) ?? "",
    /완료 01:05/
  );
  assert.equal(await dialog.locator('.cal-day[data-date="2026-12-07"]').isDisabled(), true, "내일은 아직");
  assert.equal(await dialog.locator("#calendar-next").isDisabled(), true, "다음 달은 아직");
  await dialog.locator("#calendar-prev").click();
  assert.equal(await dialog.locator(".calendar-month").textContent(), "2026년 11월");
  await dialog.locator("#calendar-next").click();

  await dialog.locator('.cal-day[data-date="2026-12-01"]').click();
  await waitBoard(page);
  assert.match((await page.locator("#session-title").textContent()) ?? "", /^오늘의 퍼즐 12월 1일 · /);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("업적: 첫 판을 끝내면 결과 카드에 새 업적, 기록 창에 진행이 보인다", async () => {
  const { ctx, page } = await openApp();
  await solveAll(page, await openPuzzle(page, SEED, "easy"));
  assert.match(
    (await page.locator("#result-achievements").textContent()) ?? "",
    /^새 업적: 첫 완성 · 혼자 힘으로 · 완벽한 판/
  );
  await page.locator("#result-home").click();
  await page.locator("#open-records").click();
  const records = page.locator("#records");
  await records.waitFor();
  assert.equal(await records.locator('[data-achievement="first-win"]').getAttribute("class"), "achievement is-done");
  assert.equal(await records.locator('[data-achievement="wins-10"] .achievement-progress').textContent(), "1/10");
  assert.equal(await records.locator('[data-stat="perfect"] dd').textContent(), "1회");
  await ctx.close();
});

test("Easter Monster: 긴 힌트를 찾는 동안에도 화면이 멈추지 않고 다른 버튼을 누를 수 있다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const logo = page.locator("#go-home");
    for (let i = 0; i < 7; i++) await logo.click();
    await waitBoard(page);
    await page.keyboard.press("h");
    await waitHint(page);
    await page.keyboard.press("End");
    await page.locator("#hint-apply").click();

    await page.keyboard.press("h");
    await page.waitForFunction(() => (document.querySelector("#hint-feedback")?.textContent ?? "").includes("찾는 중"));
    await page.locator("#color-mode").click();
    assert.equal(await page.locator("#color-mode").getAttribute("aria-pressed"), "true");
    await waitHint(page);
    assert.equal(await chip(page), "다음 숫자");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("힌트를 찾는 중에 숫자를 넣으면 진행 중인 요청이 취소되어 지난 결과가 뜨지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      const held = [];
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.task === "hint") held.push(() => post.call(this, message, ...args));
        else post.call(this, message, ...args);
      };
      addEventListener("release-hint", () => held.splice(0).forEach(send => send()));
    });
    await page.reload();
    const { puzzle, solution } = await openPuzzle(page, SEED, "medium");
    const empty = puzzle.indexOf(0);

    await page.keyboard.press("h");
    await page.waitForFunction(() => (document.querySelector("#hint-feedback")?.textContent ?? "").includes("찾는 중"));
    await cell(page, empty).click();
    await page.keyboard.press(String(solution[empty]));
    assert.equal(await hintFeedback(page), "");

    await page.evaluate(() => dispatchEvent(new Event("release-hint")));
    await page.waitForTimeout(200);
    assert.equal(await page.locator("#hint-card").isVisible(), false);
    assert.equal(await chip(page), "");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("힌트(S03·S05): 찾는 동안 숫자나 메모를 바꾸면 요청을 취소해(Worker 종료) 늦은 응답이 오지 않고 힌트 횟수에도 넣지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  // 힌트 요청은 테스트가 놓아줄 때까지 Worker에 보내지 않는다 → 판을 바꾼 뒤에야 보낼 수 있다.
  // S05(4-6): 판을 바꾸면 그 요청을 취소하고 계산 중인 Worker를 끝낸다 — 끝낸 Worker에 보낸 요청은 답이 오지 않는다
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    const terminate = Worker.prototype.terminate;
    Worker.prototype.terminate = function () {
      window.__terminated = (window.__terminated ?? 0) + 1;
      return terminate.call(this);
    };
    Worker.prototype.postMessage = function (message, ...args) {
      if (message?.task !== "hint" && message?.task !== "nextStep") return post.call(this, message, ...args);
      this.addEventListener("message", e => {
        if (e.data?.id === message.id) window.__hintAnswers = (window.__hintAnswers ?? 0) + 1;
      });
      window.addEventListener("test-hint-answer", () => post.call(this, message, ...args), { once: true });
    };
  });
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  const { puzzle, solution } = await openPuzzle(page);
  const [a, b] = puzzle.flatMap((d, i) => (d ? [] : [i]));
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  const feedback = page.locator("#hint-feedback");
  const counts = () => page.evaluate(() => [window.__terminated ?? 0, window.__hintAnswers ?? 0]);
  /** 붙잡아 둔 요청을 놓아준다. 취소된 요청은 끝낸 Worker로 가므로 답이 오지 않는다 */
  const releaseCancelled = async (/** @type {number} */ terminated, /** @type {number} */ answers) => {
    await page.waitForFunction(n => (window.__terminated ?? 0) >= n, terminated);
    await page.evaluate(() => window.dispatchEvent(new Event("test-hint-answer")));
    await page.waitForTimeout(400);
    assert.deepEqual(await counts(), [terminated, answers], "취소한 요청의 답은 오지 않는다");
  };

  // 다음 숫자를 찾는 중에 숫자를 넣었다
  await cell(page, a).click();
  await page.keyboard.press("h");
  await feedback.filter({ hasText: "찾는 중" }).waitFor();
  await page.keyboard.press(String(solution[a]));
  await releaseCancelled(1, 0);
  assert.equal(await page.locator("#hint-card").isHidden(), true, "늦은 힌트를 띄우지 않는다");
  assert.doesNotMatch((await feedback.textContent()) ?? "", /찾는 중/);
  assert.deepEqual([(await saved()).hints, (await saved()).board[a]], [0, String(solution[a])]);

  // 다음 한 수를 찾는 중에 메모를 바꿨다
  await cell(page, b).click();
  await page.keyboard.press("g");
  await feedback.filter({ hasText: "찾는 중" }).waitFor();
  const board = puzzle.map((d, i) => (i === a ? solution[a] : d));
  await page.keyboard.press("n");
  await page.keyboard.press(String([1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => canPlace(board, b, d))));
  await page.keyboard.press("n");
  await releaseCancelled(2, 0);
  assert.equal(await page.locator("#hint-card").isHidden(), true);
  assert.equal((await saved()).hints, 0);
  assert.equal((await saved()).noteDefined[b], "1", "메모는 그대로 남는다");

  // 판을 바꾸지 않으면 같은 경로로 온 응답이 힌트가 된다(새로 띄운 Worker — 위 확인이 헛돌지 않는다)
  await page.keyboard.press("h");
  await feedback.filter({ hasText: "찾는 중" }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("test-hint-answer")));
  await page.waitForFunction(() => (window.__hintAnswers ?? 0) >= 1);
  await waitHint(page);
  assert.deepEqual(await counts(), [2, 1]);
  assert.equal((await saved()).hints, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("힌트(S03, 5-5): 틀린 숫자 여러 개를 힌트로 지우면 되돌리기·다시 하기 한 번에 함께 움직이고 실수·힌트 횟수는 줄지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  const { puzzle, solution } = await openPuzzle(page);
  const wrong = puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
  const digitOf = (/** @type {number} */ i) => (solution[i] % 9) + 1;
  for (const i of wrong) {
    await cell(page, i).click();
    await page.keyboard.press(String(digitOf(i)));
  }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  await page.keyboard.press("h");
  await waitHint(page);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  while (!(await next.isDisabled())) await next.click();
  await page.locator("#hint-apply").click();
  assert.match((await page.locator("#hint-feedback").textContent()) ?? "", /틀린 숫자를 지웠어요/);
  await page.waitForFunction(
    cells => cells.every(i => JSON.parse(localStorage.getItem("sudoku.current")).board[i] === "0"),
    wrong
  );
  const cleared = await saved();
  assert.deepEqual(
    wrong.map(i => cleared.board[i]),
    ["0", "0"]
  );
  assert.equal(cleared.history.at(-1).length, 2, "두 칸이 한 조작");

  await page.keyboard.press("z");
  const digits = await boardDigits(page);
  assert.deepEqual(
    wrong.map(i => digits[i]),
    wrong.map(digitOf),
    "되돌리기 한 번에 둘 다 돌아온다"
  );
  assert.deepEqual([(await saved()).mistakes, (await saved()).hints], [2, 1], "실수·힌트 횟수는 그대로");
  await page.keyboard.press("y");
  const redone = await boardDigits(page);
  assert.deepEqual(
    wrong.map(i => redone[i]),
    [0, 0],
    "다시 하기 한 번에 둘 다 지운다"
  );
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("S07 숫자 우선: 세 번 탭으로 메모하고 재탭·다중 선택·정지와 재개에서 안전하게 동작한다", async t => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  const { puzzle } = await openPuzzle(page);
  const targets = puzzle.flatMap((d, i) => (!d && canPlace(puzzle, i, 1) ? [i] : []));
  const [a, b, c, d] = targets;
  const key = page.locator('#pad [data-value="1"]');
  await page.locator("#open-settings").tap();
  await page.locator("#set-digit-first").tap();
  await page.locator("#settings-close").tap();
  await page.locator("#note-mode").tap();
  await key.tap();
  assert.equal(await key.getAttribute("aria-pressed"), "true");
  for (const at of [a, b, c]) {
    await cell(page, at).tap();
    assert.equal((await cell(page, at).locator(".note").allTextContents()).join(""), "1");
  }
  await key.tap();
  await cell(page, d).tap();
  assert.equal(await cell(page, d).textContent(), "");
  await key.tap();
  await page.locator("#multi-select").tap();
  await cell(page, a).tap();
  assert.equal((await cell(page, a).locator(".note").allTextContents()).join(""), "1");
  await page.locator("#multi-select").tap();
  await page.locator("#pause").tap();
  assert.equal(await page.locator("#board").getAttribute("aria-hidden"), "true");
  await page.locator("#resume").tap();
  assert.equal(await key.getAttribute("aria-pressed"), "true");
  await page.reload();
  await page.locator("#continue-game").tap();
  await waitBoard(page);
  assert.equal(await key.getAttribute("aria-pressed"), "false");
});

test("S07 후보 합집합과 혼합 메모: 힌트에서 돌아와도 강조와 선택을 보존하고 1 Undo로 복구한다", async t => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  const { puzzle } = await openPuzzle(page);
  const [a, b] = puzzle.flatMap((d, i) => (!d && canPlace(puzzle, i, 1) && canPlace(puzzle, i, 3) ? [i] : []));
  const chip = n => page.locator(`#digit-strip [data-digit="${n}"]`);
  const key = page.locator('#pad [data-value="1"]');
  await page.locator("#note-mode").tap();
  await cell(page, a).tap();
  await key.tap();
  await cell(page, b).tap();
  await page.locator('#pad [data-value="3"]').tap();
  await page.locator("#strip-mode").tap();
  await page.locator("#candidate-multi").tap();
  for (const n of [1, 3]) if ((await chip(n).getAttribute("aria-pressed")) !== "true") await chip(n).tap();
  assert.deepEqual((await page.locator(".note.is-inspected").allTextContents()).sort(), ["1", "3"]);
  await page.locator("#candidate-select").tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  assert.equal(await key.getAttribute("aria-pressed"), "mixed");
  await page.locator("#hint-step").tap();
  await waitHint(page);
  await page.getByRole("button", { name: "힌트 닫기" }).tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  assert.equal(await chip(1).getAttribute("aria-pressed"), "true");
  assert.equal(await chip(3).getAttribute("aria-pressed"), "true");
  assert.equal(await key.getAttribute("aria-pressed"), "mixed");
  await key.tap();
  assert.equal(await key.getAttribute("aria-pressed"), "true");
  await page.locator("#note-remove").tap();
  await key.tap();
  assert.equal(await key.getAttribute("aria-pressed"), "false");
  await page.locator("#undo").tap();
  assert.equal(await key.getAttribute("aria-pressed"), "true");
});

test("S07 키 반복: 이동만 반복하고 버튼 Space·Ctrl+Z·대화상자 포커스를 지킨다", async t => {
  const { ctx, page } = await openApp();
  t.after(() => ctx.close());
  const { puzzle, solution } = await openPuzzle(page);
  const at = puzzle.indexOf(0);
  const held = async key => {
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  assert.equal(await page.locator("#pad").isVisible(), false);
  assert.equal(await page.locator("#note-mode").isVisible(), true);
  await held("n");
  assert.equal(await page.locator("#note-mode").getAttribute("aria-pressed"), "true");
  await page.locator("#note-mode").focus();
  await held("Space");
  assert.equal(await page.locator("#note-mode").getAttribute("aria-pressed"), "false");
  await cell(page, at).click();
  await held("ArrowRight");
  assert.equal(await cell(page, at + 2).getAttribute("aria-selected"), "true");
  await cell(page, at).click();
  await page.keyboard.press(String(solution[at]));
  await page.keyboard.press("k");
  await page.keyboard.press("1");
  await page.keyboard.down("Control");
  await held("z");
  await page.keyboard.up("Control");
  assert.equal(await cell(page, at).textContent(), String(solution[at]));
  assert.equal(await cell(page, at).evaluate(c => c.classList.contains("has-mark")), false);
  await page.locator("#open-settings").click();
  await held("k");
  await page.locator("#settings-close").click();
  assert.equal(await page.locator("#color-mode").getAttribute("aria-pressed"), "true");
});

test("S07 숫자 우선 마우스: 드래그·취소·오른쪽 클릭에는 쓰지 않고 채운 칸은 명시적으로 고친다", async t => {
  const { ctx, page } = await openApp();
  t.after(() => ctx.close());
  const { puzzle } = await openPuzzle(page);
  const [a, b, c] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
  const given = puzzle.findIndex(digit => digit);
  await page.locator("#open-settings").click();
  await page.locator("#set-digit-first").click();
  await page.locator("#settings-close").click();
  await page.keyboard.press("Digit1");
  const start = await cell(page, a).boundingBox();
  const end = await cell(page, b).boundingBox();
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.equal(await cell(page, a).textContent(), "");
  assert.equal(await cell(page, b).textContent(), "");
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  await page.keyboard.press("Escape"); // 활성 숫자만 취소
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  assert.equal(await page.locator('#pad [data-value="1"]').getAttribute("aria-pressed"), null);
  await page.keyboard.press("Escape"); // 다중 선택 해제
  await page.keyboard.press("Digit1");
  await page.mouse.down();
  await cell(page, b).dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse" });
  await page.mouse.up();
  assert.equal(await cell(page, b).textContent(), "");
  await cell(page, given).click();
  assert.equal(await cell(page, given).textContent(), String(puzzle[given]));
  await cell(page, c).click({ button: "right" });
  assert.equal(await cell(page, c).textContent(), "");
  await page.keyboard.press("Escape");
  await cell(page, a).click();
  assert.equal(await cell(page, a).textContent(), "1");
  await page.keyboard.press("Digit2");
  await cell(page, a).click();
  assert.equal(await cell(page, a).textContent(), "1");
  await page.keyboard.press("Enter");
  assert.equal(await cell(page, a).textContent(), "2");
  await page.locator("#undo").click();
  assert.equal(await cell(page, a).textContent(), "1");
});

test("S07 숫자 현황: 실수 표시가 꺼졌을 때 중복 9개와 초과 10개도 배치 수만 보인다", async t => {
  const { ctx, page } = await openApp();
  t.after(() => ctx.close());
  const { puzzle } = await openPuzzle(page);
  const chip = page.locator('#digit-strip [data-digit="1"]');
  await page.locator("#open-settings").click();
  await page.locator("#set-mistakes").click();
  await page.locator('#set-mistakes-list [data-value="off"]').click();
  await page.locator("#settings-close").click();
  let count = puzzle.filter(digit => digit === 1).length;
  for (const at of puzzle.flatMap((digit, i) => (digit ? [] : [i])).slice(0, 10 - count)) {
    await cell(page, at).click();
    await page.keyboard.press("Digit1");
    count += 1;
    assert.equal(await chip.locator(".btn-meta").textContent(), `${count}/9`);
    assert.equal(await chip.getAttribute("aria-label"), `1, ${count}개 배치, 위치 강조`);
  }
  assert.equal(await chip.locator(".btn-meta svg").count(), 0);
  await chip.click();
  assert.equal(await page.locator(".cell.is-digit-focus").count(), 10);
});
