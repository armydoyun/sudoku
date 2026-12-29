// 실수 제한의 적용 범위와 실패 화면의 계기판: 제한은 이번 입력으로 새로 닿았을 때만 판을 끝낸다 — 이미 그만큼 틀린 판에 제한을 켜도
// 진행과 되돌리기 기록이 남는다. 실패 화면의 계기판은 끝난 순간의 횟수·시간을 보인다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  boardDigits,
  cell,
  createOpenApp,
  openPuzzle,
  openSettings,
  waitBoard,
  waitHint,
  waitSaved,
} from "./helpers/app.mjs";

const env = singleFileSuite("mistake-limit");
const openApp = createOpenApp(env);

const blanksOf = g => g.puzzle.flatMap((d, i) => (d ? [] : [i]));
const wrongOf = (g, i) => (g.solution[i] % 9) + 1;
/** 앞쪽 빈칸 count개에 틀린 숫자를 넣은 판(1분 5초째) */
const mistaken = count => {
  const g = createGame(4242, "medium");
  for (const i of blanksOf(g).slice(0, count)) place(g, i, wrongOf(g, i));
  Object.assign(g, { attemptId: "limit-attempt", elapsed: 65_000 });
  return g;
};
/** 저장한 판과 설정을 놓고 이어서 하기로 연다 */
const continueWith = async (g, settings, options) => {
  const app = await openApp(options);
  await app.page.evaluate(
    ([game, set]) => {
      localStorage.setItem("sudoku.current", JSON.stringify(game));
      localStorage.setItem("sudoku.settings", JSON.stringify(set));
    },
    [serializeGame(g), settings]
  );
  await reopen(app.page);
  return app;
};
const reopen = async page => {
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
};
const put = async (page, i, key) => {
  await cell(page, i).click();
  await page.keyboard.press(String(key));
};
const setLimit = async (page, limit) => {
  await openSettings(page, "play");
  await page.locator(`#set-mistake-limit button[data-value="${limit}"]`).click();
  await page.locator("#settings-close").click();
  await page.locator("#settings").waitFor({ state: "hidden" });
};
const hud = page => page.locator("#hud-mistakes").textContent();
const time = page => page.locator("#hud-time").textContent();
const failed = page => page.locator("#result-card").isVisible();

for (const [name, act] of /** @type {Array<[string, (page: any, g: any, at: number) => Promise<void>]>} */ ([
  ["정답", (page, g, at) => put(page, at, g.solution[at])],
  ["오답", (page, g, at) => put(page, at, wrongOf(g, at))],
  ["메모", (page, g, at) => put(page, at, "Shift+1")],
  ["지우기", (page, g) => put(page, blanksOf(g)[0], "Delete")],
]))
  test(`이미 세 번 틀린 판에 제한 3번을 켜도 다음 조작(${name})에 진행과 되돌리기 기록이 남는다`, async () => {
    const g = mistaken(3);
    const { ctx, page, errors } = await continueWith(g, {});
    try {
      await setLimit(page, 3);
      const before = await boardDigits(page);
      await act(page, g, blanksOf(g)[5]);
      assert.equal(await failed(page), false, "판이 끝나지 않는다");
      assert.equal(await hud(page), "완료 후", "제한이 없는 판처럼 보인다");
      // 이번 조작과 그 앞의 오답 셋을 차례로 되돌릴 수 있다
      await page.locator("#undo").click();
      assert.deepEqual(await boardDigits(page), before);
      for (let n = 0; n < 3; n++) await page.locator("#undo").click();
      assert.equal(await page.locator("#undo").isDisabled(), true);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

test("제한을 넘은 판: 가설·색칠·힌트 적용·다시 하기와 새로고침 뒤에도 끝나지 않고, 더 큰 제한과 다음 판에는 걸린다", async () => {
  const g = mistaken(3);
  const { ctx, page, errors } = await continueWith(g, { mistakes: "wrong", mistakeLimit: 3 });
  try {
    const [first, , , a, b] = blanksOf(g);
    assert.equal(await hud(page), "3", "실수 표시가 정답 기준이면 제한 없이 횟수만");
    await page.locator("#hypothesis").click();
    assert.doesNotMatch((await page.locator("#hint-feedback").textContent()) ?? "", /실수로 셉니다/);
    await put(page, a, wrongOf(g, a));
    assert.equal(await hud(page), "4");
    await page.locator("#hypothesis-discard").click();
    await page.locator("#undo").click();
    await page.locator("#redo").click();
    assert.equal(await failed(page), false);
    await waitSaved(page, "sudoku.current", s => s.mistakes === 4 && !("hypothesis" in s));

    await reopen(page);
    assert.equal(await hud(page), "4");
    await put(page, b, g.solution[b]);
    assert.equal(await failed(page), false, "이어서 하기 뒤에도 걸리지 않는다");
    // 색칠
    await page.locator("#color-mode").click();
    await page.keyboard.press("1");
    await page.locator("#color-mode").click();
    assert.equal(await failed(page), false);
    // 힌트로 채우기: 틀린 숫자를 모두 지우고 다음 수를 적용한다
    for (const i of blanksOf(g).slice(0, 3)) await put(page, i, "Delete");
    const filled = async () => (await boardDigits(page)).filter(Boolean).length;
    const count = await filled();
    await page.locator("#hint").click();
    await waitHint(page);
    await page.keyboard.press("End");
    await page.locator("#hint-apply").click();
    assert.equal(await filled(), count + 1, "힌트를 적용했다");
    assert.equal(await failed(page), false);
    assert.equal(await hud(page), "4");

    // 아직 넘지 않은 제한은 이 판에도 걸리고, 새로 닿으면 끝난다
    await setLimit(page, 5);
    assert.equal(await hud(page), "4/5");
    const free = (await boardDigits(page))[first] ? a : first;
    await put(page, free, wrongOf(g, free));
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.equal(await hud(page), "5/5");
    assert.deepEqual(errors, []);

    await setLimit(page, 3);
    await page.locator("#result-home").click();
    await openPuzzle(page, 4243);
    assert.equal(await hud(page), "0/3", "다음 판부터 걸린다");
  } finally {
    await ctx.close();
  }
});

test("실패 화면의 계기판은 끝난 순간의 횟수·시간이고, 저장은 새 시도이며, 다시 풀기를 누르면 처음 값이다", async () => {
  for (const options of [{}, { viewport: { width: 390, height: 844 }, mobile: true }]) {
    const g = mistaken(2);
    const { ctx, page, errors } = await continueWith(g, { mistakeLimit: 3 }, options);
    try {
      const fail = async () => {
        await put(page, blanksOf(g)[2], wrongOf(g, blanksOf(g)[2]));
        await page.locator("#result-card:not([hidden])").waitFor();
      };
      assert.equal(await hud(page), "2/3");
      await fail();
      const summary = (await page.locator("#result-summary").textContent()) ?? "";
      const [, spent, count] = /(\d+:\d\d) · 실수 (\d+)/.exec(summary) ?? [];
      assert.equal(count, "3", summary);
      assert.match(spent, /^0?1:\d\d$/);
      assert.equal(await hud(page), "3/3");
      assert.equal(await time(page), spent);
      // 설정을 바꿔도 끝난 순간의 값은 그대로다
      await setLimit(page, 5);
      assert.equal(await hud(page), "3/3");
      assert.equal(await time(page), spent);
      await setLimit(page, 3);
      await waitSaved(page, "sudoku.current", s => s.mistakes === 0 && s.elapsed === 0 && s.board === s.puzzle);

      await page.locator("#result-next").click();
      await page.locator("#result-card").waitFor({ state: "hidden" });
      assert.equal(await hud(page), "0/3");
      assert.match((await time(page)) ?? "", /^0?0:0\d$/);
      assert.equal(await page.locator("#undo").isDisabled(), true);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("실패 화면에서도 오답 횟수 표시를 끄면 계기판의 칸은 가려진다", async () => {
  const g = mistaken(2);
  const { ctx, page } = await continueWith(g, { mistakeLimit: 3, showMistakes: false });
  try {
    await put(page, blanksOf(g)[2], wrongOf(g, blanksOf(g)[2]));
    await page.locator("#result-card:not([hidden])").waitFor();
    assert.equal(
      await page.locator(".hud .hud-mistakes").evaluate(e => getComputedStyle(e).visibility),
      "hidden",
      "가린 채다"
    );
    assert.doesNotMatch(await page.locator(".hud").ariaSnapshot(), /오답 횟수|3\/3/);
    assert.doesNotMatch((await page.locator("#result-summary").textContent()) ?? "", /실수 3/);
    assert.match((await time(page)) ?? "", /^0?1:\d\d$/);
  } finally {
    await ctx.close();
  }
});
