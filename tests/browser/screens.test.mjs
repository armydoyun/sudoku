// 복합 화면과 결과(UI-05): 목록에서 고르기와 바로 열기를 나누고(보관함·이력), 가장 안쪽부터 한 단계씩 돌아오고(도감·퀴즈),
// 학습은 연 곳으로 복귀하며, 결과 카드는 안쪽 스크롤·겹침 없이 읽힌다(F1). 빌드한 한 파일 배포본을 로컬 HTTP로 연다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, serializeGame } from "../../js/core/game.js";
import { generatePuzzle } from "../../js/core/generator.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { newSession } from "../../js/core/quiz-session.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, openHomeRow, waitBoard, waitSaved, savesDone } from "./helpers/app.mjs";

const env = singleFileSuite("screens");

/** @param {{ storage?: Record<string, unknown>, viewport?: { width: number, height: number }, mobile?: boolean }} [o] */
const openApp = async ({ storage = {}, viewport = { width: 1280, height: 800 }, mobile = false } = {}) => {
  const ctx = await env.browser.newContext({
    viewport,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  await ctx.addInitScript(data => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${env.origin}/index.html`);
  await page.locator("#mode-list .menu-row").first().waitFor();
  return { ctx, page, errors };
};

const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const openDialogs = page => page.locator("dialog[open]").evaluateAll(list => list.map(d => d.id));
const focused = (page, selector) =>
  page.locator(selector).evaluate(node => node === document.activeElement || node.contains(document.activeElement));

/** 앞에서부터 n칸을 넣은 판 */
const started = (seed, difficulty, id, n) => {
  const g = createGame(seed, difficulty);
  g.attemptId = id;
  g.elapsed = 65_000;
  g.lastPlayedAt = 1_000_000 - seed;
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  for (const i of blanks.slice(0, n)) g.board[i] = g.solution[i];
  return g;
};
/** 마지막 한 칸만 남긴 판 */
const almostDone = (seed, difficulty) => {
  const g = createGame(seed, difficulty);
  g.attemptId = `almost-${seed}`;
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const last = /** @type {number} */ (blanks.pop());
  for (const i of blanks) g.board[i] = g.solution[i];
  g.mistakes = 2;
  g.hints = 1;
  g.elapsed = 522_000;
  return { g, last };
};
const finishLast = async (page, g, last) => {
  await cell(page, last).click();
  await page.keyboard.press(String(g.solution[last]));
  await page.locator("#result-card:not([hidden])").waitFor();
};
const finishPractice = async (page, technique) => {
  const [at, digit] = practiceScene(createPractice(technique, 0)).step.placements[0];
  await cell(page, at).click();
  await page.keyboard.press(String(digit));
  await page.locator("#result-card:not([hidden])").waitFor();
};

test("보관함(좁은 화면): 상세는 고르기만 하고, Esc·뒤로가기는 상세 → 목록 → 첫 화면 순서로 돌아온다", async () => {
  const library = Array.from({ length: 14 }, (_, i) => serializeGame(started(100 + i, "easy", `l-${i}`, 3)));
  const { ctx, page, errors } = await openApp({ ...PHONE, storage: { "sudoku.library": library } });
  await page.locator("#open-library").click();
  const list = page.locator("#library .list-pane");
  const detail = page.locator("#library-detail");
  await list.waitFor();
  assert.equal(await detail.isVisible(), false, "좁은 화면은 목록부터");
  const pick = page.locator('#library [data-detail="l-10"]');
  await pick.scrollIntoViewIfNeeded();
  const scrolled = await list.evaluate(n => n.scrollTop);
  assert.ok(scrolled > 0);
  const saved = await read(page, "sudoku.library");
  for (const leave of [() => page.keyboard.press("Escape"), () => page.goBack()]) {
    await pick.click();
    await detail.waitFor();
    assert.equal(await list.isVisible(), false, "한 번에 한 칸");
    assert.ok(await focused(page, "#library .detail-title"), "상세의 제목으로 초점이 간다");
    assert.equal(await page.locator('body[data-screen="menu"]').count(), 1, "고르기만으로 판이 열리지 않는다");
    await leave();
    await list.waitFor();
    assert.deepEqual(await openDialogs(page), ["library"], "상세만 닫힌다");
    assert.ok(await focused(page, '#library [data-detail="l-10"]'), "눌렀던 자리로");
    assert.equal(await list.evaluate(n => n.scrollTop), scrolled, "목록의 스크롤이 그대로다");
  }
  assert.deepEqual(await read(page, "sudoku.library"), saved, "보기만으로는 저장하지 않는다");
  await page.goBack();
  await page.locator("#library").waitFor({ state: "hidden" });
  assert.ok(await focused(page, "#open-library"));
  // 상세의 "이어서 하기"도 그 판을 연다
  await page.locator("#open-library").click();
  await pick.click();
  await detail.getByRole("button", { name: "이어서 하기" }).click();
  await waitBoard(page);
  assert.equal((await read(page, "sudoku.current")).attemptId, "l-10");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("보관함(넓은 화면): 미리보기는 저장된 판 그대로(정답 없음), 고른 판이 사라지면 빈 상태이고 다른 판을 대신 고르지 않는다", async () => {
  const a = started(201, "easy", "a", 5);
  const b = started(202, "medium", "b", 2);
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.library": [serializeGame(b), serializeGame(a)] } });
  await page.locator("#open-library").click();
  const detail = page.locator("#library-detail");
  const shown = () =>
    detail.locator(".cell").evaluateAll(cells => ({
      board: cells.map(c => (c.querySelector(".cell-notes") ? 0 : Number(c.textContent))),
      given: cells.map(c => c.classList.contains("is-given")),
    }));
  assert.equal(await detail.locator(".detail-title").textContent(), "쉬움 No. 201", "첫 판을 미리 보인다");
  assert.deepEqual(await shown(), { board: a.board, given: a.puzzle.map(Boolean) });
  await page.locator('[data-detail="b"]').click();
  assert.equal(await page.locator('[data-detail="b"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('[data-detail="a"]').getAttribute("aria-pressed"), "false");
  assert.deepEqual(await shown(), { board: b.board, given: b.puzzle.map(Boolean) });
  // 걸러 내면 빈 상태
  await page.locator("#library-search").fill("201");
  assert.equal(await detail.locator(".cell").count(), 0);
  assert.equal(await detail.locator("button:visible").count(), 0, "빈 상태에는 실행할 것이 없다");
  await page.locator("#library-search").fill("");
  // 지우면 빈 상태
  await page.locator('[data-detail="a"]').click();
  await detail.locator("[data-delete]").click();
  await detail.locator("[data-delete]").click();
  await page.locator("#library .notice-slot", { hasText: "판을 삭제했어요" }).waitFor();
  assert.equal(await detail.locator(".detail-title").count(), 0);
  assert.equal(await page.locator('#library [data-detail][aria-pressed="true"]').count(), 0);
  assert.deepEqual(
    (await read(page, "sudoku.library")).map(g => g.attemptId),
    ["b"]
  );
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("완료 이력: 미리보기는 원본 격자이고, 상세에서 넣은 즐겨찾기가 목록과 즐겨찾기 탭에 보인다", async () => {
  const { g, last } = almostDone(4242, "easy");
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.current": serializeGame(g) } });
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await finishLast(page, g, last);
  await page.locator("#result-home").click();
  await openHomeRow(page, "#open-history");
  const detail = page.locator("#history-detail");
  assert.deepEqual(
    await detail
      .locator(".cell")
      .evaluateAll(cells => cells.map(c => (c.querySelector(".cell-notes") ? 0 : Number(c.textContent)))),
    g.puzzle,
    "푼 값이 아니라 원본"
  );
  await detail.locator("[data-star]").click();
  await page.locator("#history .notice-slot", { hasText: "즐겨찾기에 넣었어요" }).waitFor();
  assert.equal(await detail.locator("[data-star]").getAttribute("aria-pressed"), "true");
  assert.ok(await focused(page, "#history-detail [data-star]"), "다시 그려도 초점이 그대로다");
  assert.match((await page.locator("#history-list .library-entry").first().textContent()) ?? "", /즐겨찾기/);
  await page.locator('.dialog-tabs [data-value="favorites"]').click();
  assert.equal(await page.locator("#history-list .library-entry").count(), 1);
  // 해제하면 목록에서 사라지고 상세도 빈다
  await detail.locator("[data-star]").click();
  await page.locator("#history .notice-slot", { hasText: "해제했어요" }).waitFor();
  assert.equal(await page.locator("#history-list .library-entry").count(), 0);
  assert.equal(await detail.locator(".cell").count(), 0);
  assert.equal((await read(page, "sudoku.history")).items.length, 1, "이력은 그대로");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("도감(넓은 화면): 목록 옆에서 해법을 바꿔 보고, Esc·뒤로가기는 상세만 닫고, 도감을 닫으면 상세도 정리된다", async () => {
  const { ctx, page, errors } = await openApp();
  await openHomeRow(page, "#open-glossary");
  const row = id => page.locator(`#glossary [data-technique="${id}"]`).first();
  const shown = () => page.locator("#technique .technique-detail").getAttribute("data-technique");
  /** 버튼으로 닫고, 다른 일이 끼기 전의 상태(닫힌 상세가 도감에 남지 않는다) */
  const closeBy = selector => async () =>
    assert.deepEqual(
      await page.evaluate(async s => {
        /** @type {HTMLElement} */ (document.querySelector(s)).click();
        await Promise.resolve();
        return [document.querySelectorAll("#glossary .technique-detail").length, document.activeElement?.className];
      }, selector),
      [0, "menu-row menu-row-stacked"]
    );
  for (const leave of [
    () => page.keyboard.press("Escape"),
    () => page.goBack(),
    closeBy("#technique-close"),
    closeBy("#technique .dialog-head button"),
  ]) {
    await page.locator('#glossary .menu-row[data-technique="full-house"]').click();
    await page.locator("#glossary #technique .technique-example .board").waitFor();
    // 상세를 연 채 목록에서 다른 해법으로
    await page.locator('#glossary .menu-row[data-technique="hidden-single"]').click();
    assert.equal(await shown(), "hidden-single");
    assert.equal(await row("hidden-single").getAttribute("aria-current"), "true");
    assert.equal(await page.locator("#glossary .menu-row[aria-current]").count(), 1);
    await leave();
    await page.locator("#technique").waitFor({ state: "hidden" });
    assert.deepEqual(await openDialogs(page), ["glossary"]);
    assert.ok(await focused(page, '#glossary .menu-row[data-technique="hidden-single"]'));
    assert.equal(await page.locator("#glossary .menu-row[aria-current]").count(), 0);
  }
  await page.locator('#glossary .menu-row[data-technique="full-house"]').click();
  await page.locator("#glossary-close").click();
  await page.locator("#technique").waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.querySelector("#technique")?.parentElement === document.body);
  assert.deepEqual(await openDialogs(page), []);
  // 정리된 뒤에도 다시 열린다
  await openHomeRow(page, "#open-glossary");
  await page.locator('#glossary .menu-row[data-technique="naked-single"]').click();
  assert.equal(await shown(), "naked-single");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("목록·상세의 두 칸은 경계 폭(760px)부터 가로로 넘치지 않는다 — 보관함·완료한 퍼즐·도감", async () => {
  const { g, last } = almostDone(4242, "easy");
  const { ctx, page, errors } = await openApp({
    storage: { "sudoku.current": serializeGame(g), "sudoku.library": [serializeGame(started(201, "medium", "a", 5))] },
  });
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await finishLast(page, g, last);
  await page.locator("#result-home").click();
  const overflow = root =>
    page
      .locator(root)
      .evaluate(dialog =>
        [dialog, ...dialog.querySelectorAll("*")]
          .filter(e => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollWidth > e.clientWidth + 1)
          .map(e => `${e.id || e.className} ${e.scrollWidth}>${e.clientWidth}`)
      );
  for (const [root, open, example] of [
    ["#library", "#open-library", "#library-detail .board"],
    ["#history", "#open-history", "#history-detail .board"],
    ["#glossary", "#open-glossary", "#technique .technique-example .board"],
  ]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openHomeRow(page, open);
    if (root === "#glossary") await page.locator('#glossary .menu-row[data-technique="naked-single"]').click();
    await page.locator(example).waitFor();
    for (const width of [760, 800, 860, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.deepEqual(await overflow(root), [], `${root} ${width}px`);
    }
    await page.keyboard.press("Escape");
    if (root === "#glossary") await page.keyboard.press("Escape");
    await page.locator(root).waitFor({ state: "hidden" });
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const [name, options] of /** @type {const} */ ([
  ["넓은 화면", {}],
  ["좁은 화면", PHONE],
]))
  test(`도감 연습 복귀(${name}): 찾던 검색어와 그 해법의 상세로 돌아오고, 닫으면 그 줄에 초점이 있다`, async () => {
    const technique = "hidden-single";
    const { ctx, page, errors } = await openApp({
      ...options,
      storage: { [`sudoku.practice.${technique}`]: serializeGame(createPractice(technique, 0)) },
    });
    await openHomeRow(page, "#open-glossary");
    await page.locator("#technique-search").fill("히든");
    await page.locator(`#glossary .menu-row[data-technique="${technique}"]`).click();
    await page.locator("#technique-practice").click();
    await waitBoard(page);
    await finishPractice(page, technique);
    assert.equal(await page.locator("#result-back .btn-label").textContent(), "해법 상세로");
    await page.locator("#result-back").click();
    await page.locator("#technique .technique-example .board").waitFor();
    assert.equal(await page.locator("#technique .technique-detail").getAttribute("data-technique"), technique);
    await page.keyboard.press("Escape");
    await page.locator("#technique").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#technique-search").inputValue(), "히든");
    assert.ok(await focused(page, `#glossary .menu-row[data-technique="${technique}"]`));
    assert.deepEqual(errors, []);
    await ctx.close();
  });

test("퀴즈 위에 연 해법 상세: 브라우저 뒤로가기는 상세부터 닫고 퀴즈를 남긴다", async () => {
  const { ctx, page, errors } = await openApp({ storage: { "sudoku.quiz": newSession("back1", "basic", 7) } });
  await openHomeRow(page, "#open-quiz");
  await page.locator("#quiz .quiz-option[data-technique]").first().click();
  await page.locator("#quiz-detail").click();
  await page.locator("#technique .technique-detail").waitFor();
  await page.goBack();
  await page.locator("#technique").waitFor({ state: "hidden" });
  assert.deepEqual(await openDialogs(page), ["quiz"]);
  assert.ok(await page.locator("#quiz .quiz-verdict").isVisible());
  await page.goBack();
  await page.locator("#quiz").waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const [width, height, mobile] of /** @type {const} */ ([
  [1280, 800, false],
  [1280, 720, false],
  [820, 1180, true],
  [680, 900, false],
  [390, 844, true],
  [320, 568, true],
  [844, 390, true],
]))
  test(`결과 카드 ${width}×${height}: 안쪽 스크롤·겹침·가로 넘침이 없고, 다음 행동이 바로 보이며, 분석을 펼쳐도 위 버튼은 제자리`, async () => {
    // 풀이기가 쓴 해법이 여럿인 판(F1을 만들던 조건)
    let seed = 8;
    while (Object.keys(generatePuzzle(seed, "expert-plus").rating?.counts ?? {}).length < 4) seed++;
    const { g, last } = almostDone(seed, "expert-plus");
    const { ctx, page, errors } = await openApp({
      viewport: { width, height },
      mobile,
      storage: { "sudoku.current": serializeGame(g) },
    });
    await page.locator("#continue-game").click();
    await waitBoard(page);
    const board = () =>
      page.locator("#board").evaluate(n => {
        const { x, y, width: w, height: h } = n.getBoundingClientRect();
        return [x + scrollX, y + scrollY, w, h];
      });
    const before = await board();
    await finishLast(page, g, last);
    assert.deepEqual(await board(), before, "판은 제자리");
    const audit = () =>
      page.locator("#result-card").evaluate(card => {
        const leaves = [
          ...card.querySelectorAll("h2, p:not(:empty), button, .result-techniques > :not(.sr-only)"),
        ].filter(n => n.getClientRects().length);
        const boxes = leaves.map(n => /** @type {const} */ ([n.id || n.textContent, n.getBoundingClientRect()]));
        const overlaps = boxes.flatMap(([a, p], i) =>
          boxes
            .slice(i + 1)
            .filter(
              ([, q]) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1
            )
            .map(([b]) => `${a} × ${b}`)
        );
        const box = card.getBoundingClientRect();
        return {
          overlaps,
          inner: card.scrollHeight - card.clientHeight,
          outside: boxes
            .filter(([, r]) => r.left < box.left || r.right > box.right || r.bottom > box.bottom || r.top < box.top)
            .map(([a]) => a),
          overflowX: document.documentElement.scrollWidth - innerWidth,
          opaque: !/rgba|\/ 0/.test(getComputedStyle(card).backgroundColor),
        };
      });
    const clean = { overlaps: [], inner: 0, outside: [], overflowX: 0, opaque: true };
    assert.deepEqual({ ...(await audit()), overflowX: 0 }, clean);
    assert.ok((await audit()).overflowX <= 0);
    const next = await page.locator("#result-next").boundingBox();
    assert.ok(next && next.y >= 0 && next.y + next.height <= height, `다음 버튼이 화면 안: ${JSON.stringify(next)}`);
    // 분석은 접혀 있고 초점도 받지 않는다. 펼치면 해법 이름이 보인다
    const more = page.locator("#result-more");
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator("#result-rating").isVisible(), false);
    const tops = () =>
      page.locator("#result-card").evaluate(card =>
        ["#result-title", "#result-next", "#result-home"].map(s => {
          const top = card.getBoundingClientRect().top;
          return Math.round(/** @type {Element} */ (card.querySelector(s)).getBoundingClientRect().top - top);
        })
      );
    const closed = await tops();
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    assert.ok(await page.locator("#result-techniques button").first().isVisible());
    assert.deepEqual({ ...(await audit()), overflowX: 0 }, clean, "펼친 뒤");
    assert.deepEqual(await board(), before, "펼쳐도 판은 제자리");
    const opened = await tops();
    assert.deepEqual(opened, closed, "펼쳐도 위 버튼은 제자리");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

test("학습 결과의 복귀: 코스와 배우기는 연 목록으로 돌아가고 완료를 다시 세지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  await openHomeRow(page, "#open-course");
  await page.locator('#course [data-stage="1"]').click();
  await waitBoard(page);
  const saved = await read(page, "sudoku.current");
  const { puzzle, solution } = generatePuzzle(saved.seed, saved.difficulty);
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator("#result-card:not([hidden])").waitFor();
  await waitSaved(page, "sudoku.attempts", attempts => attempts.done.length > 0);
  const { done } = await read(page, "sudoku.attempts");
  assert.equal(done.length, 1, "완료를 한 번 적었다");
  assert.equal(await page.locator("#result-back .btn-label").textContent(), "코스 목록으로");
  await page.locator("#result-back").click();
  await page.locator("#course[open]").waitFor();
  assert.match((await page.locator('#course [data-stage="1"]').textContent()) ?? "", /완료/);
  assert.equal(await page.locator('#course [data-stage="2"]').getAttribute("aria-current"), "step");
  await savesDone(page);
  assert.deepEqual((await read(page, "sudoku.attempts")).done, done, "완료를 다시 세지 않는다");
  await page.keyboard.press("Escape");
  assert.deepEqual(await openDialogs(page), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});
