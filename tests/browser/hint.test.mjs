// 힌트 흐름: 탐색·취소(Worker)·적용·Undo·키 설정, Easter Monster 근거.
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canPlace } from "../../js/core/sudoku.js";
import { EASTER_MONSTER } from "../helpers/puzzles.mjs";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  openPuzzle,
  waitBoard,
  openCustomTab,
  boardDigits,
  cell,
  waitHint,
  chip,
  hintText,
  hintFeedback,
  overlayCount,
  waitSaved,
  savesDone,
} from "./helpers/app.mjs";

const env = singleFileSuite("hint");
const openApp = createOpenApp(env);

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
  await waitSaved(page, "sudoku.current", (game, [at, digit]) => game.board[at] === digit, [a, String(solution[a])]);
  await savesDone(page);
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
  await waitSaved(page, "sudoku.current", (game, at) => game.noteDefined[at] === "1", b);
  await savesDone(page);
  assert.equal((await saved()).hints, 0);
  assert.equal((await saved()).noteDefined[b], "1", "메모는 그대로 남는다");

  // 판을 바꾸지 않으면 같은 경로로 온 응답이 힌트가 된다(새로 띄운 Worker — 위 확인이 헛돌지 않는다)
  await page.keyboard.press("h");
  await feedback.filter({ hasText: "찾는 중" }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("test-hint-answer")));
  await page.waitForFunction(() => (window.__hintAnswers ?? 0) >= 1);
  await waitHint(page);
  assert.deepEqual(await counts(), [2, 1]);
  await waitSaved(page, "sudoku.current", game => game.hints > 0);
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
  // 숫자 둘과 힌트 적용까지 세 조작이 적힐 때까지(칸은 처음에도 비어 있다)
  await waitSaved(page, "sudoku.current", game => game.history.length === 3);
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
  await waitSaved(page, "sudoku.current", game => game.future.length === 1);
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

test("힌트 요청 경쟁(AICO-04C): 찾는 중에 다른 종류를 누르면 앞 응답은 버리고 새 힌트만 보인다. 같은 판 상태는 한 번만 세고, 다른 판으로 옮기면 늦은 응답이 새 판을 바꾸지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  // 힌트 요청은 종류별로 붙잡아 두었다가 테스트가 놓아줄 때 Worker에 보낸다. 실제로 답이 온 수를 종류별로 센다
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    /** @type {Record<string, Array<() => void>>} */
    const held = { hint: [], nextStep: [] };
    window.__answers = { hint: 0, nextStep: 0 };
    Worker.prototype.postMessage = function (message, ...args) {
      const task = message?.task;
      if (task !== "hint" && task !== "nextStep") return post.call(this, message, ...args);
      this.addEventListener("message", e => {
        if (e.data?.id === message.id) window.__answers[task] += 1;
      });
      held[task].push(() => post.call(this, message, ...args));
    };
    addEventListener("test-release", e => held[e.detail].splice(0).forEach(send => send()));
  });
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  const { puzzle } = await openPuzzle(page);
  await cell(page, puzzle.indexOf(0)).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  const release = (/** @type {string} */ task) =>
    page.evaluate(t => dispatchEvent(new CustomEvent("test-release", { detail: t })), task);
  const answered = (/** @type {string} */ task, /** @type {number} */ n) =>
    page.waitForFunction(([t, k]) => window.__answers[t] >= k, /** @type {[string, number]} */ ([task, n]));
  const card = page.locator("#hint-card");

  // 다음 숫자를 찾는 중에 다음 한 수를 눌렀다 → 찾는 중은 다음 한 수
  await page.keyboard.press("h");
  await page.locator("#hint-feedback").filter({ hasText: "찾는 중" }).waitFor();
  assert.deepEqual(
    [await page.locator("#hint").isDisabled(), await page.locator("#hint-step").isDisabled()],
    [true, false]
  );
  await page.keyboard.press("g");
  assert.deepEqual(
    [await page.locator("#hint").isDisabled(), await page.locator("#hint-step").isDisabled()],
    [false, true]
  );
  // 앞(다음 숫자) 응답이 먼저 와도 버린다: 카드도, 찾는 중 해제도 없다
  await release("hint");
  await answered("hint", 1);
  await page.waitForTimeout(200);
  assert.equal(await card.isHidden(), true, "버린 응답은 힌트를 띄우지 않는다");
  assert.match(await hintFeedback(page), /찾는 중/);
  assert.equal(await page.locator("#hint-step").isDisabled(), true);
  await savesDone(page);
  assert.equal((await saved()).hints, 0);
  await release("nextStep");
  await waitHint(page);
  assert.equal(await page.locator("#hint-step").isDisabled(), false);
  await waitSaved(page, "sudoku.current", game => game.hints > 0);
  assert.equal((await saved()).hints, 1);

  // 같은 판 상태에서 닫고 다른 종류를 다시 열어도 힌트 횟수는 한 번
  await page.keyboard.press("Escape");
  assert.equal(await card.isHidden(), true);
  await page.keyboard.press("h");
  await release("hint");
  await waitHint(page);
  await savesDone(page);
  assert.equal((await saved()).hints, 1, "같은 판 상태는 한 번만 센다");

  // 찾는 중에 다른 판으로 옮겼다: 늦은 응답이 새 판에 힌트를 띄우거나 횟수를 바꾸지 않는다
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.locator("#hint-feedback").filter({ hasText: "찾는 중" }).waitFor();
  await page.keyboard.press("Escape");
  assert.doesNotMatch(await hintFeedback(page), /찾는 중/, "닫으면 찾는 중 표시를 지운다");
  await page.keyboard.press("Escape");
  await page.locator("body[data-screen='menu']").waitFor();
  const next = await openPuzzle(page, SEED + 1);
  await release("nextStep");
  await page.waitForTimeout(400);
  assert.equal(await card.isHidden(), true, "새 판에 늦은 힌트가 뜨지 않는다");
  assert.deepEqual(await boardDigits(page), next.puzzle, "새 판은 그대로");
  await savesDone(page);
  assert.equal((await saved())?.hints ?? 0, 0, "새 판의 힌트 횟수는 0");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("힌트 응답 직후 끼어든 닫기(AICO-04C 검토 P1): Worker 응답을 받은 같은 작업에서 마이크로태스크 몇 번 뒤에 Esc를 눌러도 닫은 힌트가 다시 뜨지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  // 앱의 Worker onmessage를 감싸, 응답을 넘긴 직후 같은 작업 안에서 depth번 마이크로태스크 뒤에 Esc를 보낸다(사용자 입력으로는 만들 수 없는
  // 순서를 결정적으로 만든다). 기준 main처럼 검사와 반영이 한 동기 구간이면 어느 depth든 힌트를 보인 뒤에 닫는다
  await page.addInitScript(() => {
    const desc = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(Worker.prototype, "onmessage"));
    window.__escapeAfter = -1;
    window.__replies = 0;
    Object.defineProperty(Worker.prototype, "onmessage", {
      configurable: true,
      get() {
        return desc.get?.call(this);
      },
      set(handler) {
        desc.set?.call(
          this,
          handler &&
            ((/** @type {MessageEvent} */ e) => {
              handler.call(this, e);
              const depth = window.__escapeAfter;
              if (depth < 0) return;
              window.__escapeAfter = -1;
              window.__replies += 1;
              let p = Promise.resolve();
              for (let i = 0; i < depth; i++) p = p.then(() => {});
              p.then(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
            })
        );
      },
    });
  });
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  const { puzzle } = await openPuzzle(page);
  await cell(page, puzzle.indexOf(0)).click();
  const card = page.locator("#hint-card");
  for (let depth = 0; depth <= 6; depth++) {
    await page.evaluate(d => {
      window.__escapeAfter = d;
    }, depth);
    await page.keyboard.press("h");
    await page.waitForFunction(n => window.__replies >= n, depth + 1);
    await page.waitForTimeout(150);
    const where = `microtask ${depth}`;
    assert.equal(await page.locator("body[data-screen='play']").count(), 1, `${where}: 판에 머문다`);
    assert.equal(await card.isHidden(), true, `${where}: 닫은 힌트가 다시 뜨지 않는다`);
    assert.doesNotMatch(await hintFeedback(page), /찾는 중/, where);
    assert.equal(await page.locator("#hint").isDisabled(), false, `${where}: 찾는 중이 남지 않는다`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
