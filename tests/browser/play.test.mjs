// 게임 입력·보드 상태: 숫자 현황·메모·후보·색칠·Undo·키 설정·터치·일시정지·다중 선택·숫자 우선(S07).
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { canPlace } from "../../js/core/sudoku.js";
import { ACTIONS, DEFAULT_KEYMAP } from "../../js/input/keymap.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  openPuzzle,
  waitBoard,
  boardDigits,
  cell,
  waitHint,
  chip,
  hintFeedback,
  openSettings,
  waitSaved,
  savesDone,
  viewCandidates,
  fillFromTools,
} from "./helpers/app.mjs";

const env = singleFileSuite("play");
const openApp = createOpenApp(env);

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
  await waitSaved(page, "sudoku.current", (game, board) => game.board === board, (await boardDigits(page)).join(""));
  await savesDone(page);
  const saved = await page.evaluate(() => localStorage.getItem("sudoku.current"));
  const undoable = await page.locator("#undo").isDisabled();
  await chip(e).click();
  assert.deepEqual(await indices(".cell.is-digit-focus"), placed);
  assert.deepEqual(await indices(".cell.is-selected"), head, "숫자 보기는 선택을 바꾸지 않는다");
  assert.equal(await chip(e).getAttribute("aria-pressed"), "true");
  assert.equal(await chip(d).getAttribute("aria-pressed"), "false");
  await savesDone(page);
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
    await fillFromTools(page, "선택 채우기");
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
    await fillFromTools(page, "선택 채우기");
    for (const i of [a, b]) assert.ok(await cell(page, i).locator(".note").count());
    assert.equal(await cell(page, c).locator(".note").count(), 0);
    await page.locator("#undo").tap();
    for (const i of [a, b]) assert.equal(await cell(page, i).locator(".note").count(), 0);

    await page.locator("#multi-select").tap();
    await page.locator("#color-mode").tap();
    // 패드가 보이는 화면에서는 패드의 1–6 키가 색 견본이다(견본 줄은 숫자 현황 자리와 함께 없다)
    assert.equal(await page.locator("#color-strip").isVisible(), false);
    const color = d => page.locator(`#pad [data-value="${d}"]`);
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
    await page.waitForFunction(() => history.state?.sudokuBack !== true);
    // 자동 후보 설정과, 체크포인트 저장 뒤에 넣은 숫자까지. 판 저장은 차례가 왔을 때의 최신 판을 써서 설정보다 먼저 끝날 수 있다
    await waitSaved(page, "sudoku.settings", settings => settings.autoCandidates);
    await waitSaved(page, "sudoku.current", (game, [at, digit]) => game.checkpoint && game.board[at] === digit, [
      a,
      String(solution[a]),
    ]);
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

test("설정: 화면 색(세그먼트)과 시간 표시(스위치)가 바로 반영되고 저장된다", async () => {
  const { ctx, page } = await openApp();
  await openSettings(page, "screen");
  await page.locator('#set-scheme button[data-value="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-scheme"), "light");
  assert.equal(await page.locator('#set-scheme button[data-value="light"]').getAttribute("aria-pressed"), "true");
  await page.locator("#set-timer").click();
  await page.keyboard.press("Escape");

  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await waitSaved(page, "sudoku.settings", settings => settings.scheme === "light" && !settings.showTimer);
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
    if (mobile) {
      await page.locator("#view-mode").click();
      await page.locator('#pad [data-value="1"]').click();
    } else await page.locator('#digit-strip .digit-chip[data-digit="1"]').click();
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
  await page.locator("#hud-difficulty").click(); // 시간 칸은 누르면 일시정지라 바깥 누르기에는 다른 칸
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
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  // 마지막 조작은 되돌리기다: 다시 할 수가 하나 남고 메모가 돌아온 판
  await waitSaved(
    page,
    "sudoku.current",
    (game, [at, bit]) => game.future.length === 1 && (game.notes[at] & bit) !== 0,
    [b, 1 << (v - 1)]
  );
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.ok((await cell(page, b).locator(".note").allTextContents()).includes(String(v)));
  await ctx.close();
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
  await openSettings(page, "screen");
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

test("다중 선택(터치): click이 손을 뗀 뒤 늦게 와도 방금 누른 칸을 다시 뒤집지 않는다", async t => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  await openPuzzle(page);
  const selected = () =>
    page.locator(".cell.is-selected").evaluateAll(cs => cs.map(c => Number(c.getAttribute("data-index"))));
  // 판에 닿기 전에 실제 click을 붙잡았다가 release()에서 같은 내용으로 보낸다: 시간이 아니라 순서로 늦춘다
  await page.evaluate(() => {
    /** @type {Array<() => void>} */
    const held = [];
    window.addEventListener(
      "click",
      e => {
        const at = /** @type {Element} */ (e.target).closest(".cell");
        if (!e.isTrusted || !at) return;
        e.stopImmediatePropagation();
        const { detail, pointerId, pointerType, isPrimary } = /** @type {PointerEvent} */ (e);
        const init = { bubbles: true, cancelable: true, detail, pointerId, pointerType, isPrimary };
        held.push(() => at.dispatchEvent(new PointerEvent("click", init)));
      },
      true
    );
    Object.assign(window, {
      heldClicks: () => held.length,
      releaseClicks: () => held.splice(0).forEach(send => send()),
    });
  });
  /** 붙잡은 click이 n개 모이고 예약된 0ms 타이머가 모두 돈 뒤에 보낸다 */
  const release = async (/** @type {number} */ n) => {
    await page.waitForFunction(count => /** @type {any} */ (window).heldClicks() === count, n);
    await page.evaluate(
      () =>
        new Promise(done =>
          setTimeout(() => {
            /** @type {any} */ (window).releaseClicks();
            done(undefined);
          }, 0)
        )
    );
  };
  await cell(page, 0).tap();
  await release(1);
  await page.locator("#multi-select").tap();
  await cell(page, 1).tap();
  assert.deepEqual(await selected(), [0, 1], "누르는 순간 고른다");
  await release(1);
  assert.deepEqual(await selected(), [0, 1], "늦은 click이 방금 고른 칸을 빼지 않는다");
  // 이미 고른 칸을 눌러 뺀 것도 늦은 click이 되살리지 않는다
  await cell(page, 0).tap();
  assert.deepEqual(await selected(), [1]);
  await release(1);
  assert.deepEqual(await selected(), [1]);
  // 빠른 연속 탭: 두 칸을 누른 뒤에 두 click이 온다
  await cell(page, 10).tap();
  await cell(page, 11).tap();
  await release(2);
  assert.deepEqual(await selected(), [1, 10, 11]);
  // 포인터 없이 온 click(보조 기술)은 그대로 넣고 뺀다 — 방금 누른 칸이라도
  await cell(page, 11).evaluate(c => /** @type {HTMLElement} */ (c).click());
  assert.deepEqual(await selected(), [1, 10]);
  await cell(page, 12).evaluate(c => /** @type {HTMLElement} */ (c).click());
  assert.deepEqual(await selected(), [1, 10, 12]);
  assert.deepEqual(errors, []);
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

test("S07 숫자 우선: 세 번 탭으로 메모하고 재탭·다중 선택·정지와 재개에서 안전하게 동작한다", async t => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  const { puzzle } = await openPuzzle(page);
  const targets = puzzle.flatMap((d, i) => (!d && canPlace(puzzle, i, 1) ? [i] : []));
  const [a, b, c, d] = targets;
  const key = page.locator('#pad [data-value="1"]');
  await page.locator("#open-settings").tap();
  await page.locator('#dialog-tab button[data-value="keys"]').tap();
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
  // 숫자 우선이 저장돼야 새로 열었을 때 숫자 키에 "고르지 않음"(false)이 보인다
  await waitSaved(page, "sudoku.settings", settings => settings.inputOrder === "digit");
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
  const chip = n => page.locator(`#pad [data-value="${n}"]`);
  const key = page.locator('#pad [data-value="1"]');
  await page.locator("#note-mode").tap();
  await cell(page, a).tap();
  await key.tap();
  await cell(page, b).tap();
  await page.locator('#pad [data-value="3"]').tap();
  await viewCandidates(page);
  await page.locator("#candidate-multi").tap();
  for (const n of [1, 3]) if ((await chip(n).getAttribute("aria-pressed")) !== "true") await chip(n).tap();
  assert.deepEqual((await page.locator(".note.is-inspected").allTextContents()).sort(), ["1", "3"]);
  await page.locator("#candidate-select").tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  await page.locator("#hint-step").tap();
  await waitHint(page);
  await page.getByRole("button", { name: "힌트 닫기" }).tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
  assert.equal(await chip(1).getAttribute("aria-pressed"), "true");
  assert.equal(await chip(3).getAttribute("aria-pressed"), "true");
  assert.deepEqual((await page.locator(".note.is-inspected").allTextContents()).sort(), ["1", "3"]);
  // 보기를 끄면 패드는 다시 메모를 넣는다(고른 두 칸은 그대로)
  await page.locator("#view-mode").tap();
  assert.equal(await page.locator(".cell.is-selected").count(), 2);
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
  await openSettings(page, "keys");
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

test("입력 경로(AICO-04D): 숫자 키·숫자 패드·칸 옆 숫자판은 같은 입력 명령 — 숫자·메모·지우기의 결과와 되돌리기 한 번이 같다", async t => {
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  await openSettings(page, "screen");
  await page.locator('#set-pad button[data-value="show"]').click();
  await page.keyboard.press("Escape");
  const { puzzle, solution } = await openPuzzle(page);
  const [a, b, c] = puzzle.flatMap((d, i) => (d ? [] : [i]));
  const picker = page.locator(".cell-picker");
  /** 경로마다 칸 i에 숫자 d(0은 지우기)를 넣는다 */
  const paths = {
    key: async (i, d) => {
      await cell(page, i).click();
      await page.keyboard.press(d ? `Digit${d}` : "Delete");
    },
    pad: async (i, d) => {
      await cell(page, i).click();
      await page.locator(`.pad .pad-key[data-value="${d}"]`).click();
    },
    picker: async (i, d) => {
      await cell(page, i).click({ button: "right" });
      await (
        d
          ? picker.locator(`.picker-key[data-value="${d}"]`)
          : picker.getByRole("button", { name: "지우기", exact: true })
      ).click();
      if (await picker.evaluate(n => n.classList.contains("is-open"))) await page.keyboard.press("Escape");
    },
  };
  const notes = i =>
    cell(page, i)
      .locator(".note")
      .evaluateAll(n => n.map(x => x.textContent).join(""));
  const undo = () => page.locator("#undo").click();
  const results = [];
  for (const [[name, enter], i] of Object.entries(paths).map((p, k) => [p, [a, b, c][k]])) {
    const legal = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(d => canPlace(puzzle, i, d));
    const seen = [];
    // 숫자: 넣고 되돌리기 한 번
    await enter(i, solution[i]);
    seen.push(await cell(page, i).textContent());
    await undo();
    seen.push(await cell(page, i).textContent());
    // 메모 모드: 켜고 되돌리기 한 번
    await page.keyboard.press("n");
    await enter(i, legal);
    seen.push(await notes(i));
    await undo();
    seen.push(await notes(i));
    await page.keyboard.press("n");
    // 지우기: 넣은 숫자를 지우고 되돌리기 한 번이면 다시 보인다
    await enter(i, solution[i]);
    await enter(i, 0);
    seen.push(await cell(page, i).textContent());
    await undo();
    seen.push(await cell(page, i).textContent());
    await undo();
    seen.push(await cell(page, i).textContent());
    assert.deepEqual(seen, [String(solution[i]), "", String(legal), "", "", String(solution[i]), ""], name);
    results.push(seen.map(s => s.replace(/\d/g, "#")));
  }
  assert.deepEqual(results[1], results[0], "패드 = 키");
  assert.deepEqual(results[2], results[0], "칸 옆 숫자판 = 키");
  assert.deepEqual(errors, []);
});

test("키 동작(AICO-04D): 기본 키 배치의 모든 동작이 판에서 처리되고, 상태를 되돌리는 키도 처리된다", async t => {
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  await openPuzzle(page);
  // onKey(document)가 처리한 키는 기본 동작을 막는다 — 그 뒤(window)에서 결과를 적는다
  await page.evaluate(() => {
    window.__keys = [];
    window.addEventListener("keydown", e => window.__keys.push([e.code, e.defaultPrevented]));
  });
  const handled = async code => {
    await page.keyboard.press(code);
    const last = await page.evaluate(() => window.__keys.at(-1));
    assert.deepEqual(last, [code, true], code);
  };
  const shown = id => page.locator(id).isVisible();
  /** @type {Record<string, () => Promise<void>>} 동작 뒤 처음 상태로 되돌리기(그 키도 처리돼야 한다) */
  const restore = {
    NOTE: () => handled("KeyN"),
    SELECT_ROW: () => handled("Escape"),
    SELECT_COL: () => handled("Escape"),
    SELECT_BOX: () => handled("Escape"),
    HINT: async () => {
      await waitHint(page);
      await handled("Escape");
    },
    NEXT_STEP: async () => {
      await waitHint(page);
      await handled("Escape");
    },
    FILL: async () => {
      await page.keyboard.press("Control+KeyZ");
    },
    COLOR: () => handled("KeyK"),
    CANDIDATE_MAP: () => handled("KeyV"),
    // 바뀐 것이 없으면 다시 눌러 끝난다
    HYPOTHESIS: () => handled("KeyI"),
    TOOLS: async () => {
      assert.equal(await page.locator("#play-tools").evaluate(d => d.open), true);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#play-tools").evaluate(d => d.open), false);
      await page.locator(".cell.is-selected").first().focus();
    },
    PAUSE: async () => {
      assert.equal(await shown("#pause-card"), true);
      await handled("KeyP");
      assert.equal(await shown("#pause-card"), false);
    },
  };
  // 키 설정 창·키 안내가 보여 주는 동작 목록 그대로(js/input/keymap.js ACTIONS)
  const ids = ACTIONS.map(a => a.id);
  assert.equal(ids.length, 19);
  for (const id of ids) {
    await handled(DEFAULT_KEYMAP[id][0]);
    await restore[id]?.();
  }
  assert.equal(await page.locator(".cell.is-selected").count(), 1);
  assert.deepEqual(errors, []);
});

/** 판에 보이는 후보(칸마다 숫자 글) */
const shownNotes = page =>
  page
    .locator(".cell")
    .evaluateAll(cs => cs.map(c => [...c.querySelectorAll(".note")].map(n => n.textContent).join("")));
/** 후보가 강조된 칸 번호 */
const litCells = page =>
  page.locator(".cell:has(.note.is-inspected)").evaluateAll(cs => cs.map(c => Number(c.getAttribute("data-index"))));
/** 보이는 후보가 n개인(digit을 주면 그 숫자도 있는) 칸 번호 */
const cellsWith = async (page, n, digit) =>
  (await shownNotes(page)).flatMap((s, i) => (s.length === n && (!digit || s.includes(digit)) ? [i] : []));
/** 그 숫자가 후보로 보이는 칸 번호 */
const cellsWithDigit = async (page, digit) =>
  (await shownNotes(page)).flatMap((s, i) => (s.includes(digit) ? [i] : []));

test("후보 개수 필터: 자동·수동 후보에서 강조·칸 수·칸 선택이 일치하고 판은 움직이지 않는다", async t => {
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [320, 568, true],
    [390, 844, true],
    [1280, 800, false],
  ])) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    t.after(() => ctx.close());
    const { puzzle, solution } = await openPuzzle(page);
    const tools = page.locator("#candidate-tools");
    // 1~9 줄은 하나뿐이다: 패드가 보이면 패드 키, 아니면 숫자 현황
    const chips = page.locator(mobile ? "#pad .pad-key:not([data-value='0'])" : "#digit-strip .digit-chip");
    /** 문서 좌표(스크롤 무관)의 판·컨트롤 */
    const layout = () =>
      page.evaluate(() =>
        ["#board", ".digit-strip:not(.is-invisible)", "#play-controls", "#pad", "#mode-tools"].map(s => {
          const r = document.querySelector(s).getBoundingClientRect();
          if (!r.width) return s;
          return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(n => Math.round(n * 100) / 100);
        })
      );
    const shown = () => shownNotes(page);
    const lit = () => litCells(page);
    const selected = () =>
      page.locator(".cell.is-selected").evaluateAll(cs => cs.map(c => Number(c.getAttribute("data-index"))));
    const agrees = async (n, digit) => {
      assert.deepEqual(await lit(), await cellsWith(page, n, digit), `${width}: 강조 ${n}개 ${digit}`);
      const meta = await chips.locator(".btn-meta").allTextContents();
      for (let d = 1; d <= 9; d++) assert.equal(meta[d - 1], `${(await cellsWith(page, n, String(d))).length}칸`);
    };

    // 수동 후보: 메모한 칸만 대상(메모하지 않은 칸은 0개)
    const legal = puzzle.map((d, i) => (d ? [] : [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => canPlace(puzzle, i, n))));
    const a = legal.findIndex(c => c.length >= 2);
    const b = legal.findIndex((c, i) => i !== a && c.length >= 3);
    await page.locator("#note-mode").click();
    await cell(page, a).click();
    for (const n of legal[a].slice(0, 2)) await page.keyboard.press(String(n));
    await cell(page, b).click();
    for (const n of legal[b].slice(0, 3)) await page.keyboard.press(String(n));
    await page.locator("#note-mode").click();
    const start = await layout();
    await viewCandidates(page);
    // 넓은 화면은 2개·3개 토글, 좁은 화면은 순환 버튼(전체 → 2개 → 3개 → 전체) 하나
    const count2 = page.locator(mobile ? "#candidate-count-cycle" : "#candidate-count-2");
    const count3 = page.locator(mobile ? "#candidate-count-cycle" : "#candidate-count-3");
    await count2.click();
    await agrees(2);
    assert.deepEqual(await lit(), [a]);
    await count3.click();
    assert.equal(await page.locator("#candidate-count-2").getAttribute("aria-pressed"), "false");
    assert.equal(await count3.getAttribute("aria-pressed"), "true");
    await agrees(3);
    assert.deepEqual(await lit(), [b]);
    assert.deepEqual(await layout(), start, `${width}: 판·컨트롤 좌표`);

    // 자동 후보
    await page.locator("#view-mode").click();
    await page.locator("#open-play-tools").click();
    await page.locator("#auto-candidates").click();
    await page.keyboard.press("Escape");
    await page.locator("#play-tools").waitFor({ state: "hidden" });
    await viewCandidates(page);
    assert.equal(await count3.getAttribute("aria-pressed"), "false", "보기를 끄면 풀린다");
    await count2.click();
    await agrees(2);
    const digit = (await shown()).find(s => s.length === 2)[0];
    await chips.nth(Number(digit) - 1).click();
    await agrees(2, digit);
    await page.locator("#candidate-select").click();
    assert.deepEqual(
      (await selected()).sort((x, y) => x - y),
      await cellsWith(page, 2, digit)
    );
    await chips.nth(Number(digit) - 1).click();
    await agrees(2);
    await page.locator("#candidate-select").click();
    assert.deepEqual(
      (await selected()).sort((x, y) => x - y),
      await cellsWith(page, 2)
    );

    // 숫자를 넣으면 대상이 바로 갱신
    const target = (await cellsWith(page, 2))[0];
    await cell(page, target).click();
    await page.keyboard.press(String(solution[target]));
    assert.equal((await lit()).includes(target), false);
    await agrees(2);

    assert.deepEqual(await layout(), start, `${width}: 판·컨트롤 좌표`);
    const tops = await tools
      .locator("button")
      .evaluateAll(bs => bs.filter(x => x.checkVisibility()).map(x => x.getBoundingClientRect().top));
    assert.equal(new Set(tops).size, 1, `${width}: 도구 줄 한 줄`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: 가로 넘침`);
    assert.deepEqual(errors, []);
  }
});

test("후보 개수 필터: 안내 개수가 필터를 따르고, 일시정지·힌트·색칠 중에는 쉬었다가 돌아온다", async t => {
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  await openPuzzle(page);
  await page.locator("#open-play-tools").click();
  await page.locator("#auto-candidates").click();
  await page.keyboard.press("Escape");
  await page.locator("#play-tools").waitFor({ state: "hidden" });
  await viewCandidates(page);
  const said = () => page.locator("#sr-status").textContent();
  const count2 = page.locator("#candidate-count-2");
  const chips = page.locator("#digit-strip .digit-chip");

  // 안내: 토글 → 숫자 → 칸 선택 → 숫자 해제 → 토글 끄기
  const two = await cellsWith(page, 2);
  const digit = (await shownNotes(page))[two[0]][0];
  const both = await cellsWith(page, 2, digit);
  const every = (await shownNotes(page)).filter(s => s.includes(digit)).length;
  assert.notEqual(both.length, every, "필터를 무시한 개수와 구별되는 판");
  await count2.click();
  assert.equal(await said(), `후보가 2개인 칸 ${two.length}개`);
  await chips.nth(Number(digit) - 1).click();
  assert.equal(await said(), `강조한 후보가 보이는 칸 ${both.length}개`);
  await page.locator("#candidate-select").click();
  assert.equal(await said(), `후보가 보이는 ${both.length}칸을 선택했어요`);
  await chips.nth(Number(digit) - 1).click();
  assert.equal(await said(), `강조한 후보가 보이는 칸 ${two.length}개`);
  await page.locator("#candidate-select").click();
  assert.equal(await said(), `후보가 보이는 ${two.length}칸을 선택했어요`);
  await chips.nth(Number(digit) - 1).click();
  await count2.click();
  assert.equal(await said(), `후보 개수 필터를 껐어요. 강조한 칸 ${every}개`);
  await count2.click();
  await chips.nth(Number(digit) - 1).click();

  const metas = () => chips.locator(".btn-meta").allTextContents();
  const before = { lit: await litCells(page), metas: await metas() };
  assert.deepEqual(before.lit, both);
  const resting = async what => {
    assert.deepEqual(await litCells(page), [], `${what}: 강조를 쉰다`);
    assert.equal(await page.locator("#candidate-tools.is-invisible").count(), 1, `${what}: 도구를 가린다`);
    assert.equal(await count2.isDisabled(), true, `${what}: 토글을 끈다`);
  };
  const back = async what => {
    assert.deepEqual(await litCells(page), before.lit, `${what}: 같은 강조`);
    assert.deepEqual(await metas(), before.metas, `${what}: 같은 칸 수`);
    assert.equal(await count2.getAttribute("aria-pressed"), "true", `${what}: 필터 유지`);
    assert.equal(await count2.isEnabled(), true);
  };

  await page.keyboard.press("p");
  await resting("일시정지");
  await page.locator("#resume").click();
  await back("일시정지 뒤");

  await page.locator("#hint-step").click();
  await waitHint(page);
  await resting("힌트");
  await page.getByRole("button", { name: "힌트 닫기" }).click();
  await back("힌트 뒤");

  await page.keyboard.press("k");
  await resting("색칠");
  await page.keyboard.press("k");
  await back("색칠 뒤");

  // 색칠 모드에서 저장된 후보 보기(candidateMap)는 다시 열면 돌아오지만 필터는 저장하지 않는다
  await page.keyboard.press("k");
  await waitSaved(page, "sudoku.current", saved => saved.view?.candidateMap === true);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await page.locator("#color-mode").getAttribute("aria-pressed"), "true");
  await resting("다시 연 색칠");
  await page.keyboard.press("k");
  assert.equal(await count2.getAttribute("aria-pressed"), "false", "필터는 저장하지 않는다");
  assert.deepEqual(await litCells(page), await cellsWithDigit(page, digit), "고른 숫자의 강조만 돌아온다");
  assert.deepEqual(errors, []);
});
