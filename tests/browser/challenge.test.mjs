// 도전장 링크(GROWTH-02): 기록이 담긴 링크를 받기 → 새로고침 → 풀기 → 비교 → 되받아치기, 진행 중인 같은 판·다른 판, 저장 실패, 다른 탭,
// 그리고 도전이 있든 없든 풀이 화면의 자리가 같은지. 빌드한 한 파일 배포본을 로컬 HTTP로 연다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, openResultMore, savesDone, waitBoard, waitSaved } from "./helpers/app.mjs";

const env = singleFileSuite("challenge");
const KEY = "sudoku.challenge";
const PLAIN = "#puzzle=medium-4242";
const LINK = `${PLAIN}&t=754&h=2`;

/** 마지막 left칸만 남긴 판의 저장본과 남은 수 */
const started = ({ seed = 4242, difficulty = "medium", left = 1, elapsed = 682_000 } = {}) => {
  const g = createGame(seed, /** @type {any} */ (difficulty));
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const rest = blanks.splice(-left);
  for (const i of blanks) g.board[i] = g.solution[i];
  Object.assign(g, { attemptId: `challenge-${seed}`, elapsed });
  return { saved: serializeGame(g), moves: rest.map(i => [i, g.solution[i]]) };
};

const captureCopies = () => {
  const list = /** @type {string[]} */ ([]);
  Object.assign(window, { copied: list });
  Object.defineProperty(navigator, "share", { value: undefined });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => void list.push(text) } });
};
const copies = page => page.evaluate(() => /** @type {any} */ (window).copied);

const open = async ({ storage = {}, hash = LINK, width = 1280, height = 800, init = undefined } = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width, height },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(width < 1000 ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  await ctx.addInitScript(data => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  await ctx.addInitScript(captureCopies);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${env.origin}/index.html${hash}`);
  return { ctx, page, errors };
};
const put = async (page, moves) => {
  for (const [at, digit] of moves) {
    await cell(page, at).click();
    await page.keyboard.press(String(digit));
  }
};
const finish = async (page, moves) => {
  await put(page, moves);
  await page.locator("#result-card:not([hidden])").waitFor();
};
const goal = page => page.locator("#hud-goal").textContent();
const note = page => page.locator("#result-note").textContent();
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), KEY);
/** 열린 판의 표시(뒤로가기 칸)를 치운 뒤 새로고침한다 */
const reloadAtMenu = async page => {
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
};

test("받기 → 새로고침 → 풀기 → 비교 → 되받아치기: 목표가 이어지고, 이긴 뒤에는 내 시간이 담긴 링크를 보낸다", async () => {
  const { saved, moves } = started({ left: 2 });
  const { ctx, page, errors } = await open({ storage: { "sudoku.current": saved } });
  await waitBoard(page);
  // 진행 중인 같은 판: 새로 만들지 않고 이어서 푼다
  assert.equal(await goal(page), "목표 12:34");
  assert.equal(await page.locator("#hud-left").textContent(), "2", "진행이 그대로다");
  assert.equal(await page.locator("#hint-feedback").textContent(), "도전 12:34 · 힌트 2 — 더 빨리 풀어 보세요.");
  assert.match((await page.locator("#sr-status").textContent()) ?? "", /시작합니다\. 도전 12:34/);
  assert.equal(await page.evaluate(() => location.hash), "", "꺼낸 해시는 지운다");
  assert.deepEqual(await stored(page), { [PLAIN]: { t: 754, h: 2 } });
  await put(page, moves.slice(0, 1));
  await savesDone(page);

  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await goal(page), "목표 12:34", "새로고침한 뒤에도");
  assert.equal(await page.locator("#hud-left").textContent(), "1");
  const now = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
  assert.equal(now.attemptId, "challenge-4242", "같은 시도다");

  await finish(page, moves.slice(1));
  assert.match((await note(page)) ?? "", /도전 성공 · 0[01]:\d\d 빠름$/);
  assert.equal(await goal(page), "목표 12:34", "결과와 함께 계기판에 남는다");
  assert.equal(await stored(page), null, "이기면 지운다");

  // 결과의 공유에는 내 시간이, 머리글의 공유에는 판만
  assert.match((await page.locator("#result-share").getAttribute("aria-description")) ?? "", /시간.*담긴 도전 링크/);
  await page.locator("#result-share").click();
  await page.locator("#result-status", { hasText: /^내 시간\(11:\d\d\)을 담은 링크를 복사했어요/ }).waitFor();
  await page.locator("#share-game").click();
  await page.locator("#result-status", { hasText: /^링크를 복사했어요/ }).waitFor();
  const [mine, plain] = await copies(page);
  const time = /완성 · 11:(\d\d) · 힌트 없이/.exec(mine);
  assert.ok(time, mine);
  assert.match(mine, /\n이 시간에 도전해 보세요\.\n/);
  assert.ok(mine.endsWith(`${PLAIN}&t=${660 + Number(time[1])}&h=0`), mine);
  assert.ok(plain.endsWith(PLAIN), plain);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("새 판·오늘의 퍼즐·직접 입력 링크: 새로고침한 뒤 이어서 해도 목표가 있고, 뒤로가기로 다시 받지 않는다", async () => {
  const custom = createGame(4242, "medium").puzzle.join("");
  for (const hash of [PLAIN, "#daily=2026-01-02", `#grid=${custom}`]) {
    const { ctx, page, errors } = await open({ hash: `${hash}&t=5025&h=0` });
    await waitBoard(page);
    assert.equal(await goal(page), "목표 1:23:45", hash);
    assert.equal(await page.locator("#hint-feedback").textContent(), "도전 1:23:45 — 더 빨리 풀어 보세요.");
    assert.deepEqual(await stored(page), { [hash]: { t: 5025, h: 0 } }, "판의 식별자는 그대로다");
    await waitSaved(page, "sudoku.current", game => game !== null);
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await goal(page), "목표 1:23:45", hash);

    await page.waitForFunction(() => history.state?.sudokuBack === true);
    await page.goBack();
    await page.locator("#pause-card").waitFor({ state: "visible" });
    await page.waitForFunction(() => history.state?.sudokuBack === true);
    await page.goBack();
    await page.locator('body[data-screen="menu"]').waitFor();
    assert.equal(await page.locator("#incoming-puzzle").count(), 0);
    assert.equal(await page.evaluate(() => location.hash), "");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("진행 중인 다른 판: 받은 퍼즐 줄에 도전이 보이고 새로고침해도 남으며, 열면 풀던 판은 보관된다", async () => {
  const other = started({ seed: 8, difficulty: "easy", left: 5 });
  const { ctx, page, errors } = await open({ storage: { "sudoku.current": other.saved } });
  const row = page.locator("#incoming-puzzle");
  await row.waitFor();
  assert.match(await row.innerText(), /보통 No\. 4242\s+도전 12:34 · 힌트 2\s+받은 퍼즐/);
  assert.equal(await page.locator("#menu-notice").innerText(), "공유 링크로 받은 도전장이 있어요.");
  assert.equal(await stored(page), null, "열기 전에는 판에 적지 않는다");
  await reloadAtMenu(page);
  assert.match(await row.innerText(), /도전 12:34 · 힌트 2/);

  // 같은 판의 도전 없는 링크가 다시 와도 받아 둔 목표는 남고, 새 도전이면 새 값이 된다
  await page.evaluate(hash => (location.hash = hash), PLAIN);
  await page.waitForFunction(() => location.hash === "");
  assert.match(await row.innerText(), /도전 12:34 · 힌트 2/);
  await page.evaluate(hash => (location.hash = hash), `${PLAIN}&t=700&h=0`);
  await row.filter({ hasText: "도전 11:40" }).waitFor();

  await row.click();
  await waitBoard(page);
  assert.equal(await goal(page), "목표 11:40");
  await savesDone(page);
  const library = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.library") ?? "[]"));
  assert.deepEqual(
    library.map(g => g.attemptId),
    ["challenge-8"]
  );
  await page.locator("#go-home").click();
  assert.equal(await row.count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("푸는 중에 같은 판의 새 도전장: 진행은 그대로이고 목표만 바뀌며, 실수 제한과 처음부터 다시에도 남는다", async () => {
  const { saved, moves } = started({ left: 4, elapsed: 60_000 });
  const { ctx, page, errors } = await open({
    storage: { "sudoku.current": saved, "sudoku.settings": { mistakeLimit: 3 } },
    hash: PLAIN,
  });
  await waitBoard(page);
  assert.equal(await goal(page), "", "도전 없는 링크");
  assert.equal(await page.locator("#hud-time-name").evaluate(e => e.classList.contains("sr-only")), false);
  await put(page, moves.slice(0, 1));
  await page.evaluate(hash => (location.hash = hash), LINK);
  await page.locator("#hud-goal", { hasText: "목표 12:34" }).waitFor();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  assert.equal(await page.locator("#hud-left").textContent(), "3", "방금 넣은 숫자도 그대로");
  // 푸는 중에 주소가 바뀌면 뒤로가기처럼 한 단계 물러나 일시정지한다(도전과 상관없는 원래 동작)
  await page.locator("#resume").click();
  assert.equal(await page.locator("#undo").isDisabled(), false, "되돌리기도 그대로");
  await page.evaluate(hash => (location.hash = hash), `${PLAIN}&t=700&h=0`);
  await page.locator("#hud-goal", { hasText: "목표 11:40" }).waitFor();
  await page.locator("#resume").click();

  await finish(
    page,
    moves.slice(1).map(([at, digit]) => [at, (digit % 9) + 1])
  );
  assert.equal(await page.locator("#result-title").textContent(), "실수 3번");
  assert.equal(await goal(page), "목표 11:40");
  assert.doesNotMatch((await note(page)) ?? "", /도전/);
  await page.locator("#result-next").click();
  await page.locator("#result-card").waitFor({ state: "hidden" });
  assert.equal(await goal(page), "목표 11:40", "다시 풀기");
  assert.deepEqual(await stored(page), { [PLAIN]: { t: 700, h: 0 } });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("목표를 지우는 때: 이긴 뒤에만 지우고, 같거나 느리면 같은 판 다시·처음부터 다시·나중에 다시 열기에 남는다", async () => {
  const { saved, moves } = started(); // 11:22에서 시계를 세운다
  for (const [t, expected, label] of /** @type {const} */ ([
    [683, "도전 성공 · 00:01 빠름", ""],
    [682, "도전 기록과 같음", "목표 11:22"],
    [681, "도전 기록까지 00:01", "목표 11:21"],
  ])) {
    const { ctx, page, errors } = await open({
      storage: { "sudoku.current": saved },
      hash: `${PLAIN}&t=${t}&h=0`,
      init: () => void (performance.now = () => 0),
    });
    await waitBoard(page);
    await finish(page, moves);
    assert.ok((await note(page))?.endsWith(expected), `${await note(page)}`);
    const kept = label ? { [PLAIN]: { t, h: 0 } } : null;
    assert.deepEqual(await stored(page), kept, expected);

    await openResultMore(page);
    await page.locator("#result-again").click();
    await page.locator("#result-card").waitFor({ state: "hidden" });
    await waitBoard(page);
    assert.equal(await goal(page), label, `같은 판 다시: ${expected}`);

    await put(page, moves);
    await page.locator("#open-game-menu").click();
    await page.locator("#restart-puzzle").click();
    await page.locator("#restart-puzzle").click(); // 진행이 있으면 두 번 눌러 확정한다
    await page.locator("#game-menu[open]").waitFor({ state: "detached" });
    await page.waitForFunction(at => !document.querySelector(`.cell[data-index="${at}"]`)?.textContent, moves[0][0]);
    assert.equal(await goal(page), label, `처음부터 다시: ${expected}`);
    assert.deepEqual(await stored(page), kept);

    await savesDone(page);
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await goal(page), label, `나중에 다시 열기: ${expected}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("잘못된 t·h는 도전 없이 판만 열고, 도전이 없으면 결과에 평균 비교가 그대로 온다", async () => {
  const { saved, moves } = started({ elapsed: 300_000 });
  const entry = {
    best: 200_000,
    cleanBest: 200_000,
    wins: 5,
    cleanWins: 5,
    perfectWins: 5,
    totalMs: 3_000_000,
    timed: 5,
  };
  const records = { levels: { medium: entry }, streak: { current: 0, best: 0 } };
  for (const [tail, expected] of [
    ["&t=0&h=0", /평균보다 0[45]:\d\d 빠름$/],
    ["&t=200&h=0", /^도전 기록까지 01:4\d$/],
  ]) {
    const { ctx, page, errors } = await open({
      storage: { "sudoku.current": saved, "sudoku.records": records },
      hash: PLAIN + tail,
    });
    await waitBoard(page);
    await finish(page, moves);
    const text = (await note(page)) ?? "";
    assert.match(text, /** @type {RegExp} */ (expected));
    assert.equal(/평균/.test(text) && /도전/.test(text), false, "둘을 함께 보이지 않는다");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("저장이 막혀도 이 화면에서는 목표가 유지되고, 판을 다시 열어도 남으며, 저장 실패로 알리지 않는다", async () => {
  const { saved, moves } = started({ left: 2 });
  const { ctx, page, errors } = await open({
    storage: { "sudoku.current": saved },
    init: () => {
      const native = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "sudoku.challenge") throw new DOMException("full", "QuotaExceededError");
        return native.call(this, key, value);
      };
    },
  });
  await waitBoard(page);
  assert.equal(await goal(page), "목표 12:34");
  assert.equal(await stored(page), null);
  await page.locator("#go-home").click();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await goal(page), "목표 12:34");
  assert.equal(await page.locator("#save-status[open]").count(), 0);
  await finish(page, moves);
  assert.match((await note(page)) ?? "", /도전 성공/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다른 탭: 두 번째 탭이 넘겨받으면 그 탭에서 도전이 열리고, 앞 탭은 도전을 바꾸지 않는다", async () => {
  const { saved } = started({ left: 2 });
  const { ctx, page: one, errors } = await open({ storage: { "sudoku.current": saved }, hash: "" });
  await one.locator("#continue-game").waitFor();
  const two = await ctx.newPage();
  await two.goto(`${env.origin}/index.html${LINK}`);
  await two.locator("#writer-continue").click();
  await waitBoard(two);
  assert.equal(await goal(two), "목표 12:34");
  await one.locator("#writer-panel").waitFor();
  await one.evaluate(hash => (location.hash = hash), `${PLAIN}&t=1&h=0`);
  await one.waitForTimeout(100);
  assert.deepEqual(await stored(two), { [PLAIN]: { t: 754, h: 2 } });
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 문서 좌표의 자리 */
const layout = page =>
  page.evaluate(() => {
    const parts = [
      "#board",
      ".hud",
      ".hud-time",
      "#hud-time",
      "#pause",
      ".stage-side",
      "#input-controls",
      "#hint-panel",
    ];
    return parts.map(selector => {
      const { x, y, width, height } = /** @type {Element} */ (document.querySelector(selector)).getBoundingClientRect();
      return selector === ".stage-side"
        ? [selector, x + scrollX, y + scrollY, width] // 맨 아래 알림 줄만큼 길어질 수 있다
        : [selector, x + scrollX, y + scrollY, width, height];
    });
  });

test("자리: 도전이 있든 없든 판·계기판·조작이 0px로 같고, 목표가 칸을 넘지 않으며, 시간을 숨기면 목표도 숨는다", async () => {
  const { saved } = started({ elapsed: 5_025_000 });
  await Promise.all(
    [
      [320, 568],
      [320, 720],
      [390, 844],
      [768, 1024],
      [1280, 800],
      [667, 375],
    ].map(async ([width, height]) => {
      const seen = [];
      for (const tail of ["", "&t=754&h=2", "&t=5025&h=2", "&t=359999&h=999"]) {
        const { ctx, page } = await open({ storage: { "sudoku.current": saved }, hash: PLAIN + tail, width, height });
        await waitBoard(page);
        seen.push(await layout(page));
        const label = `${width}×${height} ${tail}`;
        const fit = await page.evaluate(() => {
          const box = s => /** @type {Element} */ (document.querySelector(s)).getBoundingClientRect();
          return {
            inside: box("#hud-goal").right <= box(".hud-time").right,
            clear: box("#hud-goal").right <= box("#pause svg").left,
            overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          };
        });
        assert.equal(fit.inside, true, label);
        if (tail !== "&t=359999&h=999") assert.equal(fit.clear, true, `${label}: 일시정지 아이콘과 겹치지 않는다`);
        assert.equal(fit.overflowX, 0, label);
        await ctx.close();
      }
      for (const with_ of seen.slice(1)) assert.deepEqual(with_, seen[0], `${width}×${height}`);
    })
  );

  const { ctx, page } = await open({ storage: { "sudoku.current": saved, "sudoku.settings": { showTimer: false } } });
  await waitBoard(page);
  assert.equal(await page.locator("#hud-goal").isVisible(), false);
  assert.equal(await page.locator("#pause").isVisible(), true);
  await ctx.close();
});

test("결과 패널: 가장 많은 글(일일·최고 기록·새 업적)에 도전 비교가 와도 넘침과 스크롤이 없고, 공유가 눌린다", async () => {
  const daily = "2026-01-02";
  const { saved, moves } = started({ elapsed: 300_000 });
  const entry = {
    best: 400_000,
    cleanBest: 400_000,
    wins: 20,
    cleanWins: 20,
    perfectWins: 20,
    totalMs: 12_000_000,
    timed: 20,
  };
  const storage = {
    "sudoku.current": { ...saved, daily },
    "sudoku.records": {
      levels: { medium: entry },
      streak: { current: 9, best: 9 },
      daily: { done: { "2026-01-01": 700_000 }, current: 6, best: 6, last: "2026-01-01" },
    },
  };
  await Promise.all(
    [
      [320, 568],
      [390, 844],
      [667, 375],
      [1280, 800],
    ].map(async ([width, height]) => {
      const label = `${width}×${height}`;
      const { ctx, page, errors } = await open({ storage, hash: `#daily=${daily}&t=600&h=0`, width, height });
      await waitBoard(page);
      await finish(page, moves);
      assert.match((await note(page)) ?? "", /오늘의 퍼즐 완료.*최고 기록.*도전 성공 · 0[45]:\d\d 빠름$/, label);
      const over = await page.evaluate(() => [
        Math.max(0, document.documentElement.scrollWidth - innerWidth),
        Math.max(0, document.documentElement.scrollHeight - innerHeight),
      ]);
      assert.deepEqual(over, [0, 0], label);
      await page.locator("#result-share").click();
      await page.locator("#result-status", { hasText: "담은 링크를 복사했어요" }).waitFor();
      assert.match((await copies(page))[0], /#daily=2026-01-02&t=30\d&h=0$/, label);
      assert.deepEqual(errors, []);
      await ctx.close();
    })
  );
});
