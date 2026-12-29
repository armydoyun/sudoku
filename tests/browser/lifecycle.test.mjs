// 생명주기·저장·결과: 결과 카드·기록·백업·이어서 하기·설정·저장 v4 전환·업적.
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createGame, serializeGame } from "../../js/core/game.js";
import { canPlace } from "../../js/core/sudoku.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  openPuzzle,
  waitBoard,
  cell,
  boardDigits,
  solveAll,
  openHomeRow,
  openSettings,
  openResultMore,
  closeByEscape,
  waitSaved,
} from "./helpers/app.mjs";

const env = singleFileSuite("lifecycle");
const openApp = createOpenApp(env);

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
  await page
    .locator(".library-entry")
    .filter({ hasText: `No. ${SEED + 2}` })
    .getByRole("button", { name: "상세" })
    .click();
  await page.locator("#library-detail").getByRole("button", { name: "삭제" }).click();
  await page.getByRole("button", { name: "정말 삭제" }).click();
  await page.locator("#library .notice-slot", { hasText: "판을 삭제했어요" }).waitFor();
  await page.locator("#library-close").click();

  // 기록 대화상자: 요약과 난이도별 [최고 | 힌트 없이 | 평균 | 완료]
  await openHomeRow(page, "#open-records");
  const level = (d, key) => page.locator(`#records [data-difficulty="${d}"] [data-stat="${key}"]`);
  const stat = key => page.locator(`#records .record-summary [data-stat="${key}"] dd`).textContent();
  assert.equal(await stat("streak"), "0판");
  assert.equal(await stat("streak-best"), "2판");
  assert.equal(await stat("clean"), "2회");
  for (const k of ["best", "clean-best", "average"])
    assert.match((await level("easy", k).locator("dd").textContent()) ?? "", /^\d\d:\d\d$/);
  assert.equal(await level("easy", "wins").textContent(), "완료 2회");
  // 완료한 적 없는 난이도는 이름 · 완료 0회 한 줄만: 빈 통계 칸을 늘어놓지 않는다
  assert.equal(await level("hard", "wins").textContent(), "완료 0회");
  assert.equal(await page.locator('#records [data-difficulty="hard"] .record-stats').count(), 0);
  // 기록 창은 읽기만 한다. 지우기는 설정의 데이터 분류에 있고, "데이터 관리"가 그리로 데려간다
  assert.equal(await page.locator("#records #records-reset, #records #backup-export").count(), 0);
  await page.locator("#records-data").click();
  await page.locator("#settings[open]").waitFor();
  assert.equal(await page.locator("#records[open]").count(), 0);
  // 두 번 눌러 지운다
  await page.locator("#records-reset").click();
  assert.equal(await page.locator("#records-reset").getAttribute("data-armed"), "1");
  await page.locator("#records-reset").click();
  await page.locator("#settings .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
  await page.locator("#settings-close").click();
  await openHomeRow(page, "#open-records");
  assert.equal(await level("easy", "wins").textContent(), "완료 0회");
  assert.equal(await stat("streak-best"), "0판");
  await page.locator("#records-close").click();
  assert.equal(await page.locator('#mode-list .menu-row[data-difficulty="easy"] .mode-best').textContent(), "");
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
  await openSettings(page, "data");
  // 가져올 백업을 고르기 전에는 바꾸기를 누를 수 없다(자리는 그대로)
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-export").click()]);
  assert.match(download.suggestedFilename(), /^sudoku-backup-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(file.app, "sudoku");
  assert.deepEqual(Object.keys(file.data).sort(), ["sudoku.library", "sudoku.practice.x-wing", "sudoku.records"]);
  assert.match((await page.locator("#settings .notice-slot").textContent()) ?? "", /내려받았어요/);
  // 가로 넘침 없음
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  // 기록을 지운 뒤, 다른 게임의 백업이면 이유를 알리고 바꾸기는 그대로 막힌다
  await page.locator("#records-reset").click();
  await page.locator("#records-reset").click();
  await page.locator("#settings .notice-slot", { hasText: "기록을 지웠어요" }).waitFor();
  await page.evaluate(() => localStorage.removeItem("sudoku.library"));
  const pick = async (name, text) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
    await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  };
  await pick("other.json", JSON.stringify({ app: "tetri-sharp", version: 1, data: {} }));
  await page.locator("#settings .notice-slot", { hasText: "이 게임의 백업 파일이 아니에요" }).waitFor();
  assert.equal(await page.locator("#backup-restore").isDisabled(), true);
  // 이 게임의 백업: 무엇이 들었는지 보이고, 두 번 눌러 바꾼다
  await pick("sudoku-backup.json", JSON.stringify(file));
  await page.locator("#settings .notice-slot", { hasText: "완료 3판 · 해법 연습 1개" }).waitFor();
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
  await openHomeRow(page, "#open-records");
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

  await waitSaved(page, "sudoku.current", (game, [at, digit]) => game.board[at] === digit, [
    empty,
    String(solution[empty]),
  ]);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.equal(await page.locator("#session-title").textContent(), `보통 · No. ${SEED}`);
  assert.equal(await cell(page, empty).textContent(), String(solution[empty]));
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

test("업적: 첫 판을 끝내면 결과 카드에 새 업적, 기록 창에 진행이 보인다", async () => {
  const { ctx, page } = await openApp();
  await solveAll(page, await openPuzzle(page, SEED, "easy"));
  assert.match((await page.locator("#result-achievements").textContent()) ?? "", /^새 업적 \d개 · 첫 완성 외 \d개$/);
  // 셋부터는 줄여 적고 전체 이름은 "더 보기" 창에
  await openResultMore(page);
  assert.match(await page.locator("#result-achievements-all").innerText(), /^첫 완성 · 혼자 힘으로 · 완벽한 판/);
  await closeByEscape(page, "#result-tools");
  await page.locator("#result-home").click();
  await openHomeRow(page, "#open-records");
  const records = page.locator("#records");
  await records.waitFor();
  assert.equal(await records.locator('[data-achievement="first-win"]').getAttribute("class"), "achievement is-done");
  assert.equal(await records.locator('[data-achievement="wins-10"] .achievement-progress').textContent(), "1/10");
  assert.equal(await records.locator('[data-stat="perfect"] dd').textContent(), "1회");
  await ctx.close();
});

// 창이 열리는 순간의 pushState가 새로고침과 겹치면, 칸은 더해지지 않은 채 원래 칸에 표시만 남아 새 문서가 시작한다(실제 경쟁에서 본
// 모양: state는 sudokuBack, 기록에서 이 앱의 첫 칸). 그 모양을 그대로 만들어 놓고 새로 고친다 — 시간에 기대지 않는다.
// 기록이 어긋난 문서: 이 문서는 아래에 앱의 칸이 있다고 보지만 브라우저에는 없다(실제 경쟁에서 traverseTo가 InvalidStateError로 거절되고,
// back()은 앱 밖으로 나갔다). 어긋난 기록은 만들 수 없으므로 그 거절을 넣고, 앱이 거리로 가는 back()을 부르지 않는지 본다
for (const { name, before, api } of [
  { name: "다른 사이트에서 온 탭", before: "http://before.test/", api: true },
  { name: "같은 origin의 다른 페이지에서 온 탭", before: "same-origin", api: true },
  { name: "기록이 어긋난 문서", before: "http://before.test/", api: true },
  { name: "표시가 멀쩡한 새로고침", before: "http://before.test/", api: true },
  { name: "표시가 멀쩡한 새로고침(Navigation API 없음)", before: "http://before.test/", api: false },
])
  test(`뒤로가기 칸: 새로고침해도 앱 밖으로 나가지 않고, 뒤로가기는 한 단계씩이다 — ${name}`, async t => {
    const ctx = await env.browser.newContext({ locale: "ko-KR" });
    t.after(() => ctx.close());
    const previous = before === "same-origin" ? `${env.origin}/before.html` : before;
    await ctx.route(previous, route => route.fulfill({ contentType: "text/html", body: "<title>before</title>" }));
    if (!api) await ctx.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
    const stale = name === "기록이 어긋난 문서";
    if (stale)
      await ctx.addInitScript(() => {
        Object.assign(window, { backs: 0 });
        const back = History.prototype.back;
        History.prototype.back = function () {
          window.backs++;
          back.call(this);
        };
        /** @type {any} */ (window).navigation.traverseTo = () => {
          const gone = Promise.reject(new DOMException("gone", "InvalidStateError"));
          return { committed: gone, finished: gone };
        };
      });
    const page = await ctx.newPage();
    const app = `${env.origin}/index.html`;
    const guarded = on => page.waitForFunction(on => (history.state?.sudokuBack === true) === on, on);
    await page.goto(previous);
    await page.goto(app);
    await page.locator("#mode-list .menu-row").first().waitFor();
    if (stale || name.startsWith("표시가 멀쩡한")) {
      await page.locator("#open-settings").click();
      await guarded(true);
    } else await page.evaluate(() => history.replaceState({ sudokuBack: true }, ""));
    await page.reload();
    await guarded(false);
    assert.equal(page.url(), app, "새로고침한 뒤에도 앱에 있다");
    if (stale) assert.equal(await page.evaluate(() => window.backs), 0);

    // 표시를 치운 뒤에도 보호는 그대로다: 창을 열고 뒤로가면 창만 닫히고, 한 번 더 가면 원래 페이지로 떠난다
    await page.locator("#open-settings").click();
    await guarded(true);
    await page.goBack();
    await page.locator("#settings:not([open])").waitFor({ state: "attached" });
    await guarded(false);
    assert.equal(page.url(), app);
    if (stale) return; // 이 시험의 기록은 실제로는 멀쩡해 아래 칸이 하나 더 있다
    await page.goBack();
    assert.equal(page.url(), previous);
  });

/** 다른 탭·앱에 다녀온다: 문서가 가려졌다가 다시 보인다 */
const visitOtherTab = page =>
  page.evaluate(() => {
    let state = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });

test("일시정지: 판을 바꾸는 창을 닫고 되돌리기까지 모두 끈다 — 풀이 도구를 연 채 다른 탭에 다녀와도 판은 그대로다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [first, second] = puzzle.flatMap((d, i) => (d ? [] : [i]));
    await cell(page, first).click();
    await page.keyboard.press(String(solution[first]));
    await cell(page, second).click();
    await page.keyboard.press(String(solution[second]));
    await page.locator("#undo").click();
    const before = await boardDigits(page);

    await page.locator("#open-play-tools").click();
    await page.locator("#play-tools[open]").waitFor();
    await visitOtherTab(page);
    await page.locator("#pause-card").waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0, "일시정지 위에 풀이 도구가 남지 않는다");
    // 닫힌 창이 돌려놓는 초점까지 지난 뒤에도 "계속하기"에 있다
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
    assert.equal(await page.evaluate(() => document.activeElement?.id), "resume");
    // 되돌릴 것과 다시 할 것이 모두 있어도 판을 바꾸는 조작은 하나도 켜져 있지 않다
    const enabled = await page
      .locator("#stage button:enabled")
      .evaluateAll(list =>
        list.filter(b => !b.closest("[inert]") && b.checkVisibility({ visibilityProperty: true })).map(b => b.id)
      );
    assert.deepEqual(enabled, ["resume"]);

    // 일시정지 중의 "이 판" 창은 인쇄만 되고, 다른 탭에 다녀와도 그대로다
    await page.locator("#open-game-menu").click();
    await visitOtherTab(page);
    assert.equal(await page.locator("#game-menu").isVisible(), true);
    assert.deepEqual(
      await page.locator("#game-menu .dialog-tools button:enabled").evaluateAll(list => list.map(b => b.id)),
      ["print-game"]
    );
    await closeByEscape(page, "#game-menu");
    await page.locator("#resume").click();
    assert.deepEqual(await boardDigits(page), before);
    assert.equal(await page.locator("#undo").isDisabled(), false);
    assert.equal(await page.locator("#redo").isDisabled(), false);

    // 풀던 중에 연 "이 판" 창: 시계가 이미 멈춰 있어 일시정지로 바뀌지 않고, 창도 그대로 이어 쓴다
    await page.locator("#open-game-menu").click();
    await page.locator("#game-menu[open]").waitFor();
    await visitOtherTab(page);
    assert.equal(await page.locator("#game-menu").isVisible(), true);
    assert.equal(await page.locator("#pause-card").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
