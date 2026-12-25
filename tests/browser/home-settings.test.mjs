// UI-04 홈·설정·데이터 관리: 첫 화면 탭(플레이·학습·기록), 설정의 다섯 분류, 데이터 관리와 읽기 전용 기록.
// 화면 크기는 UI 기준선(tools/ui-baseline.mjs)의 일곱 가지와 두 열로 바뀌는 경계(681·700px)의 마우스·터치다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  SEED,
  closeByEscape,
  cell,
  createOpenApp,
  homeTab,
  openHomeRow,
  openPuzzle,
  openSettings,
  waitBoard,
  waitHint,
} from "./helpers/app.mjs";

const env = await singleFileSuite("sudoku-home-settings-");
const openApp = createOpenApp(env);

const SIZES = [
  [1280, 800, false],
  [1280, 720, false],
  [820, 1180, false],
  [700, 900, false],
  [700, 900, true],
  [681, 900, false],
  [681, 900, true],
  [680, 900, false],
  [390, 844, true],
  [320, 568, true],
  [844, 390, true],
];
const HOME = ["play", "learn", "records"];
const SECTIONS = ["play", "screen", "keys", "hint", "data"];

const focused = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.value || "");
const pressed = (page, group) => page.locator(`#${group} [aria-pressed="true"]`).getAttribute("data-value");
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const toMenu = async page => {
  await page.locator("#go-home").click();
  await page.locator('body[data-screen="menu"]').waitFor();
};

/** root 안에서 보이는 조작·글이 화면(또는 창) 밖으로 나가거나 제 칸을 넘치는 것 */
const spills = (page, root) =>
  page.evaluate(selector => {
    const box = document.querySelector(selector).getBoundingClientRect();
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth)
      out.push(`가로 넘침 ${document.documentElement.scrollWidth}`);
    for (const e of document.querySelectorAll(`${selector} :is(button, input, h2, h3, p, strong, small, label)`)) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || getComputedStyle(e).visibility === "hidden") continue;
      const name = e.id || e.textContent.trim().slice(0, 20);
      if (r.left < box.left - 0.5 || r.right > box.right + 0.5) out.push(`밖으로 나감 ${name}`);
      // 글자가 제 칸보다 넓다(알림 칸은 두 줄로 자르는 칸이라 세로는 보지 않는다)
      if (getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1) out.push(`내용 넘침 ${name}`);
    }
    return out;
  }, root);

test("첫 화면 탭: 모든 크기에서 스크롤 없이 보이고 한 번에 바뀌며, 넘치거나 잘리지 않는다", async () => {
  for (const [width, height, mobile] of SIZES) {
    const at = `${width}×${height}${mobile ? " 터치" : ""}`;
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    assert.equal(await pressed(page, "home-tabs"), "play", `${at}: 처음은 플레이`);
    for (const tab of HOME) {
      const button = page.locator(`#home-tabs [data-value="${tab}"]`);
      const box = await button.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height, `${at} ${tab}: 스크롤 없이 보인다 ${JSON.stringify(box)}`);
      if (mobile) assert.ok(box.width >= 44 && box.height >= 44, `${at} ${tab}: 손끝 크기 ${JSON.stringify(box)}`);
      await button.click();
      assert.equal(await pressed(page, "home-tabs"), tab);
      // 고른 탭의 블록만 보이고, 나머지는 포커스도 받지 않는다
      const shown = await page
        .locator("#menu > [data-tab]")
        .evaluateAll(blocks => blocks.filter(b => b.getBoundingClientRect().height).map(b => [b.dataset.tab, b.inert]));
      assert.ok(
        shown.length > 0 && shown.every(([t, inert]) => t === tab && !inert),
        `${at}: ${JSON.stringify(shown)}`
      );
      assert.deepEqual(await spills(page, "#menu"), [], `${at} ${tab}`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("설정 분류: 모든 크기에서 다섯 탭이 한 줄로 잘리지 않고, 분류마다 넘치지 않으며 맨 위부터 보인다", async () => {
  for (const [width, height, mobile] of SIZES) {
    const at = `${width}×${height}${mobile ? " 터치" : ""}`;
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile });
    await page.locator("#open-settings").click();
    assert.equal(await pressed(page, "dialog-tab"), "play");
    const tabs = await page.locator("#dialog-tab button").evaluateAll(bs =>
      bs.map(b => ({
        name: b.textContent,
        top: Math.round(b.getBoundingClientRect().top),
        cut: b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight,
        lines: Math.round(b.scrollHeight / b.clientHeight),
      }))
    );
    assert.deepEqual(
      tabs.map(t => t.name),
      ["플레이", "화면", "조작", "힌트", "데이터"]
    );
    assert.equal(new Set(tabs.map(t => t.top)).size, 1, `${at}: 한 줄`);
    assert.ok(
      tabs.every(t => !t.cut),
      `${at}: ${JSON.stringify(tabs)}`
    );
    for (const section of SECTIONS) {
      await page.locator("#settings .dialog-body").evaluate(b => (b.scrollTop = b.scrollHeight));
      await page.locator(`#dialog-tab [data-value="${section}"]`).click();
      assert.equal(await page.locator("#settings .dialog-body").evaluate(b => b.scrollTop), 0, `${at} ${section}`);
      assert.deepEqual(await spills(page, "#settings"), [], `${at} ${section}`);
    }
    // 기록 지우기는 데이터 분류의 맨 끝이다
    const order = await page.locator("#settings .dialog-body button").evaluateAll(bs => bs.map(b => b.id));
    assert.deepEqual(order, ["backup-export", "backup-import", "backup-restore", "records-reset"]);
    await ctx.close();
  }
});

test("키보드만으로 탭과 분류를 오간다: 화살표·Home·End, 이름 있는 묶음, 고른 탭에 포커스", async () => {
  const { ctx, page } = await openApp();
  const tabs = page.getByRole("group", { name: "첫 화면 구역" });
  await tabs.getByRole("button", { name: "플레이" }).focus();
  for (const [key, tab] of [
    ["ArrowRight", "learn"],
    ["ArrowRight", "records"],
    ["ArrowRight", "play"],
    ["End", "records"],
    ["ArrowLeft", "learn"],
  ]) {
    await page.keyboard.press(key);
    assert.equal(await pressed(page, "home-tabs"), tab, key);
    assert.equal(await focused(page), tab, `${key}: 포커스가 고른 탭에 있다`);
  }
  // 탭 줄 다음 Tab은 고른 탭의 첫 조작이다(감춘 탭의 조작에는 멈추지 않는다)
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await focused(page), "learn-tutorial");
  await page.keyboard.press("Enter");
  await page.locator("#tutorial[open]").waitFor();
  await closeByEscape(page, "#tutorial");

  await page.locator("#open-settings").focus();
  await page.keyboard.press("Enter");
  const sections = page.locator("#settings").getByRole("group", { name: "구역" });
  await sections.getByRole("button", { name: "플레이" }).focus();
  for (const section of [...SECTIONS.slice(1), "play"]) {
    await page.keyboard.press("ArrowRight");
    assert.equal(await pressed(page, "dialog-tab"), section);
    assert.equal(await focused(page), section);
  }
  await page.keyboard.press("Escape");
  await page.locator("#settings").waitFor({ state: "hidden" });
  assert.equal(await focused(page), "open-settings", "닫으면 연 버튼으로");
  await ctx.close();
});

test("첫 화면의 모든 줄은 제 창을 열고, 닫으면 같은 탭의 그 줄로 포커스가 돌아온다", async () => {
  for (const [width, height, mobile] of [
    [1280, 800, false],
    [390, 844, true],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    const rows = {
      play: { "open-library": "library", "open-worksheet": "print-dialog", "open-tutorial": "tutorial" },
      learn: {
        "learn-tutorial": "tutorial",
        "open-course": "course",
        "open-glossary": "glossary",
        "open-quiz": "quiz",
      },
      records: { "open-history": "history", "open-records": "records", "open-calendar": "calendar" },
    };
    for (const [tab, opens] of Object.entries(rows))
      for (const [row, dialog] of Object.entries(opens)) {
        await homeTab(page, tab);
        await page.locator(`#${row}`).click();
        await page.locator(`#${dialog}[open]`).waitFor();
        await page.keyboard.press("Escape");
        await page.locator(`#${dialog}`).waitFor({ state: "hidden" });
        assert.equal(await pressed(page, "home-tabs"), tab, row);
        assert.equal(await focused(page), row, `${width}px`);
      }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("학습 창을 연 채 다른 앱에 다녀와도, 닫으면 연 줄로 포커스가 돌아온다(U6-4)", async () => {
  const { ctx, page, errors } = await openApp();
  for (const [tab, row, dialog] of [
    ["learn", "open-glossary", "glossary"],
    ["learn", "open-course", "course"],
    ["learn", "learn-tutorial", "tutorial"],
    ["learn", "open-quiz", "quiz"],
    ["play", "open-tutorial", "tutorial"],
  ]) {
    await homeTab(page, tab);
    // 다녀온 뒤 첫 화면이 실제로 다시 그려질 때까지 기다린다(그때 연 줄이 사라졌다)
    const away = () =>
      page.evaluate(
        () =>
          new Promise(done => {
            const seen = new MutationObserver(() => {
              seen.disconnect();
              setTimeout(done, 0);
            });
            seen.observe(document.querySelector("#home-learn"), { childList: true, subtree: true });
            window.dispatchEvent(new Event("blur"));
            window.dispatchEvent(new Event("focus"));
          })
      );
    await page.locator(`#${row}`).focus();
    await page.keyboard.press("Enter");
    await page.locator(`#${dialog}[open]`).waitFor();
    await away();
    await page.keyboard.press("Escape");
    await page.locator(`#${dialog}`).waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement !== null && !document.querySelector("dialog[open]"));
    assert.equal(await focused(page), row, `${dialog}: 연 줄로`);
    // 창을 닫은 뒤 그 줄에 있을 때 다녀와도 자리를 지키고, 다시 열린다
    await away();
    assert.equal(await focused(page), row, `${row}: 줄에 있을 때 다녀옴`);
    await page.keyboard.press("Enter");
    await page.locator(`#${dialog}[open]`).waitFor();
    await page.keyboard.press("Escape");
    await page.locator(`#${dialog}`).waitFor({ state: "hidden" });
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("게임에서 돌아오면 나갈 때의 탭과 조작으로 돌아오고, 탭은 저장하지 않는다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  // 학습 → 해법 연습 → 첫 화면
  await openHomeRow(page, "#open-glossary");
  await page.locator('#glossary [data-technique="hidden-single"]').click();
  await page.locator("#technique-practice").click();
  await waitBoard(page);
  await toMenu(page);
  assert.equal(await pressed(page, "home-tabs"), "learn");
  assert.equal(await focused(page), "open-glossary");
  // 기록 → 달력의 지난 날 → 첫 화면
  await openHomeRow(page, "#open-calendar");
  await page.locator("#calendar-prev").click();
  await page.locator("#calendar .cal-day").first().click();
  await waitBoard(page);
  // 390px에서는 긴 오늘의 퍼즐 제목이 로고를 덮는다(UI-04 전부터 — docs/UI_ARCHITECTURE_HANDOFF.md) → Esc로 나간다
  await page.keyboard.press("Escape");
  await page.locator('body[data-screen="menu"]').waitFor();
  assert.equal(await pressed(page, "home-tabs"), "records");
  assert.equal(await focused(page), "open-calendar");
  // 이미 첫 화면이면 로고는 플레이로
  await page.locator("#go-home").click();
  assert.equal(await pressed(page, "home-tabs"), "play");
  // 플레이 → 게임 → 첫 화면: 이어서 하기로
  await openPuzzle(page);
  await cell(page, 0).click();
  await toMenu(page);
  assert.equal(await pressed(page, "home-tabs"), "play");
  assert.equal(await focused(page), "continue-game");
  // 다시 열면 플레이. 저장 키도 늘지 않는다
  await homeTab(page, "records");
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await pressed(page, "home-tabs"), "play");
  const keys = await page.evaluate(() => Object.keys(localStorage));
  assert.deepEqual(
    keys.filter(k => /tab|home|menu/i.test(k)),
    []
  );
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("받은 퍼즐은 학습·기록 탭을 보던 중에도 바로 보이고 한 번에 열린다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  const { puzzle } = await openPuzzle(page);
  await cell(page, puzzle.indexOf(0)).click();
  await page.locator('#pad [data-value="1"]').click();
  await toMenu(page);
  await homeTab(page, "learn");
  await page.evaluate(() => (location.hash = "#puzzle=easy-17"));
  const row = page.locator("#incoming-puzzle");
  await row.waitFor();
  assert.equal(await pressed(page, "home-tabs"), "learn");
  const box = await row.boundingBox();
  assert.ok(box.y + box.height <= 844, "스크롤 없이 보인다");
  await row.click();
  await waitBoard(page);
  assert.match((await page.locator("#session-title").textContent()) ?? "", /No\. 17/);
  await ctx.close();
});

test("자동 후보 보기는 설정과 풀이 도구에서 같은 값이고, 프리셋 표시도 함께 바뀐다", async () => {
  const { ctx, page } = await openApp();
  await openPuzzle(page);
  const notes = () => page.locator(".cell.has-auto-notes").count();
  assert.equal(await notes(), 0);
  await openSettings(page, "play");
  assert.equal(await page.locator("#set-preset [aria-pressed='true']").count(), 1);
  const field = page.locator("#set-auto-candidates");
  assert.equal(await field.isChecked(), false);
  await field.click();
  assert.equal(await field.isChecked(), true);
  assert.equal(await focused(page), "set-auto-candidates", "다시 그려도 포커스는 그 스위치에");
  assert.equal(await page.locator("#set-preset [aria-pressed='true']").count(), 0, "이제 개별 설정이다");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.settings") ?? "{}").autoCandidates === true);
  assert.ok((await notes()) > 0, "판에 자동 후보가 보인다");
  await page.locator("#open-play-tools").click();
  assert.equal(await page.locator("#auto-candidates").isChecked(), true);
  await page.locator("#auto-candidates").click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("sudoku.settings")).autoCandidates === false);
  if (await page.locator("#play-tools[open]").count()) await page.keyboard.press("Escape");
  await openSettings(page, "play");
  assert.equal(await field.isChecked(), false);
  assert.equal(await page.locator("#set-preset [aria-pressed='true']").getAttribute("data-value"), "comfort");
  await ctx.close();
});

test("기록 창은 읽기만 하고 데이터 관리로 데려가며, 조작법의 키 바꾸기는 키 배치 표를 보인다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  await openHomeRow(page, "#open-records");
  assert.deepEqual(await page.locator("#records button").allTextContents(), ["", "데이터 관리", "닫기"]);
  await page.locator("#records-data").click();
  await page.locator("#settings[open]").waitFor();
  assert.equal(await page.locator("#records[open]").count(), 0);
  assert.equal(await pressed(page, "dialog-tab"), "data");
  assert.match(
    (await page.locator("#settings .backup .field-help").textContent()) ?? "",
    /설정·진행 중인 판·보관함·해법 연습/
  );
  await page.keyboard.press("Escape");
  await page.locator("#settings").waitFor({ state: "hidden" });
  assert.equal(await focused(page), "open-records");
  await page.locator("#open-help").click();
  await page.locator("#help-edit-keys").click();
  assert.equal(await pressed(page, "dialog-tab"), "keys");
  const seen = await page.evaluate(() => {
    const body = document.querySelector("#settings .dialog-body").getBoundingClientRect();
    const slot = document.querySelector("#settings .key-slot").getBoundingClientRect();
    return slot.top >= body.top && slot.bottom <= body.bottom;
  });
  assert.equal(seen, true, "첫 키 칸이 바로 보인다");
  await ctx.close();
});

test("게임 중 데이터 관리: 판을 가리고, 기록 지우기는 판을 두며, 백업으로 바꾸면 풀던 판이 백업을 덮지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  await page.evaluate(() =>
    localStorage.setItem("sudoku.records", JSON.stringify({ streak: { current: 4, best: 4 } }))
  );
  await page.reload();
  const { puzzle } = await openPuzzle(page);
  const at = puzzle.indexOf(0);
  await cell(page, at).click();
  await page.keyboard.press("1");
  await openSettings(page, "data");
  assert.equal(await page.locator("#board").evaluate(b => getComputedStyle(b).visibility), "hidden");
  await page.locator("#records-reset").click();
  await page.locator("#records-reset").click();
  await page.locator("#settings .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
  assert.equal((await read(page, "sudoku.records")).streak.best, 0);
  assert.equal((await read(page, "sudoku.current")).seed, SEED);
  await page.keyboard.press("Escape");
  await page.locator("#settings").waitFor({ state: "hidden" });
  assert.equal(await cell(page, at).textContent(), "1", "판은 그대로 이어진다");

  const backup = {
    app: "sudoku",
    version: 2,
    savedAt: "2026-12-01T00:00:00.000Z",
    data: { "sudoku.current": serializeGame(createGame(777, "easy")), "sudoku.settings": { showTimer: false } },
  };
  await openSettings(page, "data");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
  await chooser.setFiles({
    name: "b.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.locator("#settings .notice-slot", { hasText: "에 만든 백업이에요" }).waitFor();
  await page.locator("#backup-restore").click();
  await Promise.all([page.waitForEvent("load"), page.locator("#backup-restore").click()]);
  await page.locator("#continue-game").waitFor();
  assert.equal((await read(page, "sudoku.current")).seed, 777, "백업의 판이다");
  assert.equal((await read(page, "sudoku.settings")).showTimer, false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("늦게 끝난 백업 파일 확인은 다른 분류로 옮긴 뒤에는 반영되지 않는다", async () => {
  const { ctx, page } = await openApp();
  await page.evaluate(() => {
    const text = File.prototype.text;
    File.prototype.text = function () {
      return new Promise(resolve => (window.releaseFile = resolve)).then(() => text.call(this));
    };
  });
  await openSettings(page, "data");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
  await chooser.setFiles({
    name: "b.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ app: "sudoku", version: 2, savedAt: "2026-12-01T00:00:00.000Z", data: {} })),
  });
  await page.waitForFunction(() => typeof window.releaseFile === "function");
  await page.locator('#dialog-tab [data-value="screen"]').click();
  await page.evaluate(() => window.releaseFile());
  await page.waitForTimeout(150);
  assert.equal(await page.locator("#settings .notice-slot").textContent(), "");
  await page.locator('#dialog-tab [data-value="data"]').click();
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  await ctx.close();
});

test("창을 차례로 모두 열어도 문서에 같은 id가 둘이 되지 않는다(U6-8)", async () => {
  const { ctx, page, errors } = await openApp();
  const repeated = () =>
    page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map(e => e.id);
      return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    });
  assert.deepEqual(await repeated(), []);
  for (const [row, dialog] of [
    ...[
      ["#open-library", "#library"],
      ["#open-worksheet", "#print-dialog"],
      ["#learn-tutorial", "#tutorial"],
      ["#open-course", "#course"],
      ["#open-glossary", "#glossary"],
      ["#open-quiz", "#quiz"],
    ],
    ...[
      ["#open-history", "#history"],
      ["#open-records", "#records"],
      ["#open-calendar", "#calendar"],
    ],
  ]) {
    await openHomeRow(page, row);
    await page.locator(`${dialog}[open]`).waitFor();
    assert.deepEqual(await repeated(), [], row);
    await closeByEscape(page, dialog);
  }
  for (const section of SECTIONS) {
    await openSettings(page, section);
    assert.deepEqual(await repeated(), [], `설정 ${section}`);
    await closeByEscape(page, "#settings");
  }
  await page.locator("#open-help").click();
  assert.deepEqual(await repeated(), [], "조작법");
  await closeByEscape(page, "#help");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("동작 줄이기(U6-8): 색 전환까지 어떤 전환·애니메이션도 돌지 않고, 화면 색을 바꾸면 바탕이 바로 바뀐다", async () => {
  const { ctx, page } = await openApp();
  const moving = () =>
    page.evaluate(() => {
      const slow = value => value.split(",").some(v => parseFloat(v) > 0);
      return [...document.querySelectorAll("*")]
        .filter(e => {
          const style = getComputedStyle(e);
          return slow(style.transitionDuration) || (style.animationName !== "none" && slow(style.animationDuration));
        })
        .map(e => `${e.tagName}#${e.id}.${e.className}`);
    });
  assert.ok((await moving()).length > 0, "평소에는 전환이 있다");
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  assert.deepEqual(await moving(), []);
  const ground = scheme =>
    page.evaluate(value => {
      document.documentElement.dataset.scheme = value;
      return getComputedStyle(document.body).backgroundColor;
    }, scheme);
  assert.equal(await ground("dark"), "rgb(20, 22, 20)");
  assert.equal(await ground("light"), "rgb(236, 238, 230)");
  await openPuzzle(page);
  await page.keyboard.press("g");
  await waitHint(page);
  assert.deepEqual(await moving(), [], "힌트");
  await ctx.close();
});
