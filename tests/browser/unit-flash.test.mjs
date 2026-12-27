// 줄·상자 완성 강조: 새로 완성한 순간에만, 그 칸만, 판을 밀지 않고.
import { test } from "node:test";
import assert from "node:assert/strict";
import { UNITS } from "../../js/core/logic/grid.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { completedUnits } from "../../js/core/units.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { SEED, cell, createOpenApp, openPuzzle, waitBoard, waitHint } from "./helpers/app.mjs";

const env = singleFileSuite("unit-flash");
const openApp = createOpenApp(env);

const lit = page =>
  page.locator(".cell.is-unit-done").evaluateAll(cells => cells.map(c => Number(c.getAttribute("data-index"))));
const boxes = page =>
  page.locator("#board, .cell, #pad, #play-controls, .hud").evaluateAll(list =>
    list.map(e => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    })
  );
const status = page => page.locator("#sr-status").textContent();

/** 설정을 적고 판을 열어, 빈칸이 가장 적은 행을 마지막 한 칸만 남기고 채운다 */
const setup = async (mistakes, options) => {
  const app = await openApp(options);
  const { page } = app;
  if (mistakes) {
    await page.evaluate(m => localStorage.setItem("sudoku.settings", JSON.stringify({ mistakes: m })), mistakes);
    await page.reload();
    await page.locator("#mode-list .menu-row").first().waitFor();
  }
  const { puzzle, solution } = await openPuzzle(page);
  const blanksOf = unit => unit.filter(c => !puzzle[c]);
  const row = UNITS.slice(0, 9).reduce((a, b) => (blanksOf(b).length < blanksOf(a).length ? b : a));
  const blanks = blanksOf(row);
  const last = blanks[blanks.length - 1];
  const board = puzzle.slice();
  for (const c of blanks.slice(0, -1)) {
    await cell(page, c).click();
    await page.keyboard.press(String(solution[c]));
    board[c] = solution[c];
  }
  await cell(page, last).click();
  const after = board.slice();
  after[last] = solution[last];
  const units = completedUnits(board, after, { mode: "conflicts", solution });
  const expected = [...new Set(units.flatMap(u => UNITS[u]))].sort((a, b) => a - b);
  const enter = () => page.keyboard.press(String(solution[last]));
  return { ...app, expected, enter, last };
};

test("완성하는 입력에서 그 칸만 잠깐 강조하고, 배치는 그대로이며, 다시 하기·되돌리기에는 없다", async () => {
  const { ctx, page, errors, expected, enter, last } = await setup();
  try {
    assert.ok(expected.length >= 9);
    assert.deepEqual(await lit(page), []);
    const before = await boxes(page);
    await enter();
    assert.deepEqual(await lit(page), expected);
    assert.deepEqual(await boxes(page), before, "강조 중 좌표 0px");
    assert.match((await status(page)) ?? "", /완성/);
    await page.waitForFunction(() => !document.querySelector(".cell.is-unit-done"));
    assert.deepEqual(await boxes(page), before, "강조 뒤 좌표 0px");

    await page.keyboard.press("z");
    assert.deepEqual(await lit(page), []);
    await page.keyboard.press("y");
    assert.deepEqual(await lit(page), [], "다시 하기에는 없다");

    // 강조 중에 되돌리기·지우기·일시정지를 하면 바로 걷는다
    for (const key of ["z", "Delete", "p"]) {
      if (await cell(page, last).textContent()) await page.keyboard.press("Delete");
      await enter();
      assert.deepEqual(await lit(page), expected, key);
      await page.keyboard.press(key);
      assert.deepEqual(await lit(page), [], `${key}로 바로 걷는다`);
      if (key === "p") await page.keyboard.press("p");
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("실수 표시를 끄면 강조도 알림도 없다", async () => {
  const { ctx, page, errors, enter, last } = await setup("off");
  try {
    await enter();
    assert.notEqual(await cell(page, last).textContent(), "");
    assert.deepEqual(await lit(page), []);
    assert.doesNotMatch((await status(page)) ?? "", /완성/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("움직임 줄이기에서는 애니메이션 없는 정적 강조다", async () => {
  const { ctx, page, errors, enter, last } = await setup("wrong");
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enter();
    const style = await cell(page, last).evaluate(e => {
      const s = getComputedStyle(e, "::after");
      return [s.animationName, s.opacity];
    });
    assert.deepEqual(style, ["none", "1"]);
    await page.waitForFunction(() => !document.querySelector(".cell.is-unit-done"));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("이어서 열 때는 내지 않고, 힌트를 적용해 완성하면 강조하며, 힌트를 열면 걷는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    // 서로 다른 행·열·상자의 두 칸만 남긴 진행 중인 판 → 힌트 하나를 적용해도 판은 끝나지 않는다
    const made = createGame(SEED, "medium");
    const open = [0, 40, 80];
    const game = createGame(SEED, "medium", {
      puzzle: made.solution.map((d, i) => (open.includes(i) ? 0 : d)),
      solution: made.solution,
    });
    // 이어서 하기 카드는 손댄 판에만 뜬다
    place(game, 40, game.solution[40]);
    await page.evaluate(raw => localStorage.setItem("sudoku.current", raw), JSON.stringify(serializeGame(game)));
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.deepEqual(await lit(page), []);
    // H: 첫 번은 힌트 열기, 다음 장면들, 마지막은 넣기
    await page.keyboard.press("h");
    await waitHint(page);
    for (let step = 0; step < 8 && (await page.locator("#hint-card").isVisible()); step++)
      await page.keyboard.press("h");
    assert.ok((await lit(page)).length >= 9, "힌트 적용에서 강조");
    assert.match((await status(page)) ?? "", /완성/);
    await page.keyboard.press("h");
    assert.deepEqual(await lit(page), []);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
