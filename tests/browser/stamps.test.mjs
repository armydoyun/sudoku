// 오늘의 퍼즐 월 도장(GROWTH-03): 달력의 도장과 진행, 첫 화면 한 조각, 20일째 결과 한 줄, 예전 저장본·다른 탭·기록 지우기.
// 빌드한 한 파일 배포본을 로컬 HTTP로 연다(환경은 helpers/single-file.mjs). 오늘은 2026-12-25(서울)로 고정한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyPuzzle, monthDays } from "../../js/core/daily.js";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, openHomeRow, openSettings, waitBoard } from "./helpers/app.mjs";

const env = singleFileSuite("stamps");

const PHONE = { width: 320, height: 568, mobile: true };
const SIZES = [PHONE, { width: 390, height: 844, mobile: true }, { width: 1280, height: 800, mobile: false }];

/** 그 달 앞에서부터 n일을 푼 것 */
const done = (month, n) =>
  Object.fromEntries(
    monthDays(month)
      .slice(0, n)
      .map(key => [key, 200_000])
  );
/** 배지를 모르는 버전이 저장한 모양(months 없음) */
const records = map => ({ daily: { done: map, current: 1, best: 1, last: Object.keys(map).sort().at(-1) ?? null } });

/** 마지막 한 칸만 남긴 그 날짜의 오늘의 퍼즐과 그 답 */
const almostSolved = date => {
  const { seed, difficulty } = dailyPuzzle(date);
  const g = createGame(seed, difficulty, { daily: date });
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const at = /** @type {number} */ (blanks.pop());
  for (const i of blanks) g.board[i] = g.solution[i];
  Object.assign(g, { attemptId: `stamp-${date}`, elapsed: 300_000 });
  return { saved: serializeGame(g), at, digit: g.solution[at] };
};

/** legacy: Web Locks가 없는 브라우저 — 두 탭이 함께 열리고 storage 알림으로 서로를 다시 읽는다 */
const openApp = async ({ width, height, mobile }, storage, { legacy = false } = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width, height },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  // 저장소는 이 프로필에서 한 번만 심는다(두 번째 탭·새로고침이 덮지 않게)
  await ctx.addInitScript(data => {
    if (localStorage.getItem("test.seeded")) return;
    localStorage.setItem("test.seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  if (legacy) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "locks", { get: () => null }));
  const errors = [];
  const open = async (ready = "#mode-list .menu-row") => {
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-25T12:00:00+09:00"));
    await page.goto(`${env.origin}/index.html`);
    await page.locator(ready).first().waitFor({ state: "attached" });
    return page;
  };
  return { ctx, page: await open(), open, errors };
};

const openCalendar = async page => {
  await openHomeRow(page, "#open-calendar");
  await page.locator("#calendar[open]").waitFor();
};

/** 달력의 진행 줄 글(이름 값)과 막대가 찬 비율, 격자의 자리 */
const goal = page =>
  page.evaluate(() => {
    const row = document.querySelector("#calendar .calendar-goal");
    const bar = row.querySelector(".goal-bar").getBoundingClientRect();
    const fill = row.querySelector(".goal-bar-fill").getBoundingClientRect();
    const body = document.querySelector("#calendar .dialog-body");
    const grid = document.querySelector("#calendar .calendar-grid").getBoundingClientRect();
    return {
      text: [...row.children].map(c => c.textContent).filter(Boolean),
      ratio: Math.round((fill.width / bar.width) * 100),
      rowHeight: row.getBoundingClientRect().height,
      // 창 안을 굴려도 같은 값: 진행 줄에서 격자까지의 거리
      gridOffset: grid.top - row.getBoundingClientRect().top,
      overflowX: body.scrollWidth - body.clientWidth,
    };
  });

/** 날짜 칸마다 크기, 숫자 가운데(칸 가운데에서 벗어난 만큼), 도장의 자리 */
const days = page =>
  page.locator("#calendar .cal-day").evaluateAll(cells =>
    cells.map(b => {
      const box = b.getBoundingClientRect();
      const label = b.querySelector(".btn-label");
      const range = document.createRange();
      range.selectNodeContents(label.firstChild);
      const num = range.getBoundingClientRect();
      const stamp = b.querySelector(".cal-stamp")?.getBoundingClientRect();
      const mid = r => [r.left + r.width / 2, r.top + r.height / 2];
      return {
        date: b.dataset.date,
        done: b.dataset.done === "1",
        size: [Math.round(box.width), Math.round(box.height)],
        shift: [mid(num)[0] - mid(box)[0], mid(num)[1] - mid(box)[1]],
        stamp: stamp && {
          inside:
            stamp.left >= box.left && stamp.right <= box.right && stamp.top >= box.top && stamp.bottom <= box.bottom,
          off: [mid(stamp)[0] - mid(num)[0], mid(stamp)[1] - mid(num)[1]],
          // 숫자가 동그라미 안에 온전히 들어간다
          around: num.left > stamp.left && num.right < stamp.right,
        },
      };
    })
  );

test("달력: 푼 날에만 도장 — 칸 크기와 숫자 자리는 그대로이고, 진행 줄은 달을 넘겨도 같은 높이", async () => {
  for (const size of SIZES) {
    const at = `${size.width}×${size.height}`;
    const storage = { "sudoku.records": records({ ...done("2026-11", 22), ...done("2026-12", 12) }) };
    const { ctx, page, errors } = await openApp(size, storage);
    assert.equal(await page.locator("#daily-month").textContent(), "이번 달 12/20", at);
    await openCalendar(page);

    const now = await goal(page);
    assert.deepEqual(now.text, ["이번 달", "12/20"], at);
    assert.equal(now.ratio, 60, at);
    assert.equal(now.overflowX, 0, at);

    const cells = await days(page);
    assert.equal(cells.length, 31);
    assert.deepEqual(
      cells.filter(c => c.stamp).map(c => c.date),
      monthDays("2026-12").slice(0, 12),
      at
    );
    const [plain] = cells.filter(c => !c.done);
    for (const c of cells) {
      assert.deepEqual(c.size, plain.size, `${at} ${c.date}: 칸 크기`);
      for (const k of [0, 1])
        assert.ok(Math.abs(c.shift[k] - plain.shift[k]) <= 0.5, `${at} ${c.date}: 숫자 자리 ${c.shift}`);
      if (!c.stamp) continue;
      assert.ok(c.stamp.inside, `${at} ${c.date}: 도장이 칸 안`);
      assert.ok(c.stamp.around, `${at} ${c.date}: 숫자가 도장 안`);
      assert.ok(Math.abs(c.stamp.off[0]) <= 1 && Math.abs(c.stamp.off[1]) <= 1, `${at} ${c.date}: ${c.stamp.off}`);
    }
    assert.match(
      (await page.locator('.cal-day[data-date="2026-12-01"]').getAttribute("aria-label")) ?? "",
      /완료 03:20/
    );

    // 지난달: 채운 달은 배지. 줄 높이와 격자까지의 거리는 그대로
    await page.locator("#calendar-prev").click();
    const past = await goal(page);
    assert.deepEqual(past.text, ["11월", "11월 완주"], at);
    assert.equal(past.ratio, 100, at);
    assert.equal(past.rowHeight, now.rowHeight, at);
    assert.equal(past.gridOffset, now.gridOffset, at);
    assert.equal(past.overflowX, 0, at);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

/** 결과 패널의 업적 줄: 글, 줄 수, 화면 넘침 */
const resultLine = page =>
  page.evaluate(() => {
    const line = document.querySelector("#result-achievements");
    const height = line.getBoundingClientRect().height;
    return {
      text: line.textContent,
      lines: height ? Math.round(height / parseFloat(getComputedStyle(line).lineHeight)) : 0,
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      scrollY: Math.max(0, document.documentElement.scrollHeight - innerHeight),
    };
  });

const solveSaved = async (page, { at, digit }) => {
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await cell(page, at).click();
  await page.keyboard.press(String(digit));
  await page.locator("#result-card:not([hidden])").waitFor();
};

const months = page => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.records")).daily.months);

test("20일째: 지난 날짜를 몰아 풀어도 결과의 업적 자리 한 줄로 알리고, 배지가 저장돼 첫 화면·달력에 보인다", async () => {
  for (const size of [PHONE, { width: 667, height: 375, mobile: true }]) {
    const at = `${size.width}×${size.height}`;
    const last = almostSolved("2026-12-20");
    const { ctx, page, errors } = await openApp(size, {
      "sudoku.current": last.saved,
      "sudoku.records": records(done("2026-12", 19)),
    });
    assert.equal(await page.locator("#daily-month").textContent(), "이번 달 19/20", at);
    await solveSaved(page, last);

    const seen = await resultLine(page);
    // 첫 월 배지는 안개 바탕도 연다(GROWTH-04) — 같은 한 줄에 함께 적고 업적은 개수만
    assert.match(seen.text ?? "", /^12월 완주 · 새 바탕: 안개( · 업적 \d+개)?$/, at);
    assert.deepEqual([seen.lines, seen.overflowX], [1, 0], at);
    if (size === PHONE) assert.equal(seen.scrollY, 0, `${at}: 가장 작은 화면도 스크롤이 없다`);
    assert.deepEqual(await months(page), ["2026-12"], at);

    await page.locator("#result-home").click();
    assert.equal(await page.locator("#daily-month").textContent(), "12월 완주", at);
    await openCalendar(page);
    assert.deepEqual((await goal(page)).text, ["이번 달", "12월 완주"], at);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("같은 날 다시 풀기: 도장 수는 그대로이고 배지를 다시 알리지 않는다", async () => {
  const last = almostSolved("2026-12-20");
  const { ctx, page, errors } = await openApp(PHONE, {
    "sudoku.current": last.saved,
    "sudoku.records": records(done("2026-12", 20)),
  });
  assert.equal(await page.locator("#daily-month").textContent(), "12월 완주", "예전 저장본의 done에서 채운다");
  await solveSaved(page, last);
  assert.doesNotMatch((await resultLine(page)).text ?? "", /완주/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.records")));
  assert.deepEqual(saved.daily.months, ["2026-12"]);
  assert.equal(Object.keys(saved.daily.done).length, 20);
  assert.deepEqual(errors, []);
  await ctx.close();
});

const earnedStorage = { "sudoku.records": { daily: { done: done("2026-12", 5), months: ["2026-12", "2026-11"] } } };
const clearRecords = async page => {
  await openSettings(page, "data");
  await page.locator("#records-reset").click();
  await page.locator("#records-reset").click();
  await page.locator("#settings .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
};

test("탭 넘겨받기: 배지가 다음 탭에 이어지고, 거기서 기록을 지우면 돌아온 탭에도 배지가 없다", async () => {
  const { ctx, page, open, errors } = await openApp(SIZES[2], earnedStorage);
  assert.equal(await page.locator("#daily-month").textContent(), "12월 완주", "done이 모자라도 얻은 달은 남는다");

  const other = await open("#writer-continue");
  await other.locator("#writer-continue").click();
  await other.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await other.locator("#daily-month").textContent(), "12월 완주");
  await clearRecords(other);
  assert.deepEqual(await months(other), []);

  await page.locator("#writer-title").waitFor();
  await Promise.all([page.waitForEvent("load"), page.locator("#writer-continue").click()]);
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await page.locator("#daily-month").textContent(), "이번 달 0/20");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다른 탭이 기록을 지우면 열어 둔 달력과 첫 화면이 배지 없이 다시 그려진다", async () => {
  const { ctx, page, open, errors } = await openApp(SIZES[2], earnedStorage, { legacy: true });
  await openCalendar(page);
  assert.deepEqual((await goal(page)).text, ["이번 달", "12월 완주"]);

  await clearRecords(await open());
  await page.locator("#calendar .calendar-goal", { hasText: "0/20" }).waitFor();
  assert.equal(await page.locator("#calendar .cal-stamp").count(), 0);
  assert.equal(await page.locator("#daily-month").textContent(), "이번 달 0/20");
  assert.deepEqual(errors, []);
  await ctx.close();
});
