// 시작·홈·퍼즐 열기(번호·직접 입력·공유 링크·일일·이스터 에그·생성 실패).
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { dailySeed } from "../../js/core/daily.js";
import { EASTER_MONSTER } from "../helpers/puzzles.mjs";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  chooseDifficulty,
  openPuzzle,
  waitBoard,
  openCustomTab,
  boardDigits,
  cell,
  solveAll,
  openHomeRow,
  waitSaved,
} from "./helpers/app.mjs";

const env = singleFileSuite("home");
const openApp = createOpenApp(env);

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
    requests.filter(u => !u.startsWith(`${env.origin}/index.html`) && !u.startsWith("data:")),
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

test("첫 화면: 좁은 세로 화면에서도 난이도 카드는 두 열이고, 글자 폭이 5% 넓어도 칸 밖으로 나가지 않는다", async () => {
  for (const width of [320, 390]) {
    const { ctx, page } = await openApp({ viewport: { width, height: 844 }, mobile: true });
    try {
      await page.addStyleTag({ content: "#mode-list .menu-row { letter-spacing: 0.05em }" });
      const result = await page.evaluate(() => {
        const rows = [...document.querySelectorAll("#mode-list .menu-row")];
        const cut = rows.flatMap(row => {
          const box = row.getBoundingClientRect();
          return [...row.querySelectorAll("strong, small")]
            .filter(n => {
              const range = document.createRange();
              range.selectNodeContents(n);
              return [...range.getClientRects()].some(r => r.left < box.left + 1 || r.right > box.right - 1);
            })
            .map(n => n.textContent);
        });
        return {
          cut,
          tops: new Set(rows.map(r => Math.round(r.getBoundingClientRect().top))).size,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      // 9칸이 [2 · 2 · 2 · 2 + 1] 다섯 줄
      assert.equal(result.tops, 5, `${width}px: 줄 수`);
      assert.deepEqual(result.cut, [], `${width}px: 잘린 글`);
      assert.ok(result.sideways <= 0, `${width}px: 가로 넘침`);
    } finally {
      await ctx.close();
    }
  }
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
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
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

/** 시계를 고정한 새 프로필로 연다(오늘의 퍼즐은 날짜로 정해진다) */
const openOn = async (when, { hash = "", permissions = [] } = {}) => {
  const ctx = await env.browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ko-KR" });
  if (permissions.length) await ctx.grantPermissions(permissions, { origin: env.origin });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.clock.setFixedTime(new Date(when));
  await page.goto(`${env.origin}/index.html${hash}`);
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
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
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
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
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
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.deepEqual(await boardDigits(page), generate(31, "expert").puzzle);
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
  await openHomeRow(page, "#open-calendar");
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

test("좁은 화면의 긴 머리글 제목은 로고·오른쪽 버튼을 덮지 않고, 로고를 누르면 메뉴로 나간다", async () => {
  const titles = {
    daily: page => page.locator("#daily-puzzle").click(),
    normal: page => openPuzzle(page, 999999999, "medium-plus"),
    editor: async page => {
      await openCustomTab(page);
      await page.locator("#open-editor").click();
    },
  };
  for (const width of [320, 360, 390]) {
    for (const mobile of [true, false]) {
      for (const [name, enter] of Object.entries(titles)) {
        const at = `${width}px ${mobile ? "터치" : "마우스"} ${name}`;
        const { ctx, page, errors } = await openApp({ viewport: { width, height: 800 }, mobile });
        await enter(page);
        await page.locator('body[data-screen="play"] .board-wrap:not(.is-loading)').waitFor();
        const logo = await page.locator("#go-home").boundingBox();
        const title = await page.locator("#session-title").boundingBox();
        const first = await page.locator(".header-actions > :first-child").boundingBox();
        const header = await page.locator(".app-header").boundingBox();
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        // 요소를 지정한 click은 가려지면 오래 기다린다 → 실제 사용자처럼 로고 자리를 누른다
        const point = [logo.x + logo.width / 2, logo.y + logo.height / 2];
        if (mobile) await page.touchscreen.tap(...point);
        else await page.mouse.click(...point);
        await page.waitForTimeout(100);
        assert.equal(await page.locator("body").getAttribute("data-screen"), "menu", `${at}: 메뉴로 나가지 않았다`);
        assert.ok(logo.x + logo.width <= title.x, `${at}: 로고와 제목이 겹친다`);
        assert.ok(title.x + title.width <= first.x, `${at}: 제목과 버튼이 겹친다`);
        assert.ok(title.y >= header.y && title.y + title.height <= header.y + header.height, `${at}: 머리글 밖`);
        assert.ok(fits, `${at}: 가로 넘침`);
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    }
  }
});

test("681px보다 좁은 화면의 긴 머리글 제목은 화면을 가로로 넓히지 않는다", async () => {
  const titles = {
    daily: page => page.locator("#daily-puzzle").click(),
    tutorial: async page => {
      await openHomeRow(page, "#open-tutorial");
      await page.locator("#tutorial [data-lesson]").first().click();
    },
  };
  for (const width of [481, 540, 600, 620]) {
    for (const mobile of [true, false]) {
      for (const [name, enter] of Object.entries(titles)) {
        const at = `${width}px ${mobile ? "터치" : "마우스"} ${name}`;
        const { ctx, page, errors } = await openApp({ viewport: { width, height: 800 }, mobile });
        await enter(page);
        await page.locator('body[data-screen="play"] .board-wrap:not(.is-loading)').waitFor();
        // 터치(isMobile)는 넘친 만큼 innerWidth도 늘어난다 → 정한 화면 폭과 견준다
        const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(scroll <= width, `${at}: 가로 넘침 ${scroll}px`);
        const title = await page.locator("#session-title").boundingBox();
        const first = await page.locator(".header-actions > :first-child").boundingBox();
        const last = await page.locator(".header-actions > :last-child").boundingBox();
        const header = await page.locator(".app-header").boundingBox();
        assert.ok(title.x + title.width <= first.x, `${at}: 제목과 버튼이 겹친다`);
        assert.ok(last.x + last.width <= width, `${at}: 버튼이 화면 밖`);
        assert.ok(title.y >= header.y && title.y + title.height <= header.y + header.height, `${at}: 머리글 밖`);
        assert.deepEqual(errors, []);
        await ctx.close();
      }
    }
  }
});

test("이어서 하기 카드(U6-2): 100시간까지도 수치가 버튼에 가리지 않고, 넓은 화면의 카드 높이는 그대로다", async t => {
  const wide = [1280, 800];
  for (const [width, height, mobile] of [
    [844, 390, true],
    [320, 568, true],
    [320, 568, false],
    [390, 844, true],
    wide,
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    t.after(() => ctx.close());
    const { puzzle, solution } = generate(SEED, "medium");
    const game = serializeGame(createGame(SEED, "medium", { puzzle, solution }));
    const heights = [];
    for (const [ms, text] of [
      [59 * 60_000, "59:00"],
      [3600_000, "1:00:00"],
      [12 * 3600_000, "12:00:00"],
      [100 * 3600_000, "100:00:00"],
    ]) {
      await page.evaluate(saved => localStorage.setItem("sudoku.current", JSON.stringify(saved)), {
        ...game,
        elapsed: ms,
      });
      await page.reload();
      await page.locator("#continue-card").waitFor();
      assert.equal(await page.locator("#continue-time").textContent(), text);
      const card = await page.locator("#continue-card").evaluate(card => {
        const text = e => {
          const range = document.createRange();
          range.selectNodeContents(e);
          return range.getBoundingClientRect();
        };
        const box = card.getBoundingClientRect();
        const button = card.querySelector("#continue-game").getBoundingClientRect();
        const values = [...card.querySelectorAll("dt, dd")].map(text);
        return {
          height: box.height,
          covered: values.some(
            v => v.right > button.left && v.left < button.right && v.bottom > button.top && v.top < button.bottom
          ),
          outside: [...values, button].some(v => v.right > box.right || v.left < box.left || v.bottom > box.bottom),
          clash: values.some((v, i) =>
            values.some(
              (o, j) => i < j && v.right > o.left && v.left < o.right && v.bottom > o.top + 1 && v.top + 1 < o.bottom
            )
          ),
        };
      });
      assert.deepEqual(
        { covered: card.covered, outside: card.outside, clash: card.clash },
        { covered: false, outside: false, clash: false },
        `${width}×${height} ${text}`
      );
      heights.push(card.height);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${width} ${text} 가로 넘침`
      );
    }
    if (width === wide[0])
      assert.equal(new Set(heights).size, 1, "넓은 화면에서는 시간 길이가 카드 높이를 바꾸지 않는다");
    assert.deepEqual(errors, []);
  }
});

test("공유 링크(U6-7): 나가며 부른 history.back()이 늦게 와도 받은 퍼즐로 연 판에 남고, 뒤로가기는 그대로 한 단계씩이다", async () => {
  for (const delay of [20, 60, 150]) {
    const { ctx, page, errors } = await openApp();
    await page.evaluate(ms => {
      const native = History.prototype.back;
      History.prototype.back = function () {
        setTimeout(() => native.call(this), ms);
      };
      // 앱이 칸을 치우려고 부른 back()이 실제로 도착했는지(해시를 바꿀 때의 popstate는 기록이 늘어난 뒤에 온다)
      window.addEventListener("popstate", () => {
        document.body.dataset.pops = String(Number(document.body.dataset.pops ?? 0) + 1);
      });
    }, delay);
    await openPuzzle(page, SEED, "easy");
    await page.keyboard.press("5");
    await waitSaved(page, "sudoku.current", game => game.board !== game.puzzle);
    // 나가기 → 링크 → "받은 퍼즐"을 늦은 back()보다 먼저 끝낸다
    await page.evaluate(async () => {
      const until = async ready => {
        while (!ready()) await new Promise(done => setTimeout(done, 1));
      };
      document.querySelector("#go-home").click();
      await new Promise(done => setTimeout(done, 1));
      location.hash = "#puzzle=hard-777";
      await until(() => document.querySelector("#incoming-puzzle"));
      document.querySelector("#incoming-puzzle").click();
    });
    await page.waitForFunction(() => Number(document.body.dataset.pops) >= 2);
    await waitBoard(page);
    assert.equal(await page.locator("body").getAttribute("data-screen"), "play", `${delay}ms`);
    assert.match(await page.locator("#session-title").textContent(), /No\. 777$/);
    assert.equal(await page.locator("#pause-card").isVisible(), false, `${delay}ms: 뒤로가기로 세지 않는다`);
    // 그 뒤의 뒤로가기: 일시정지 → 메뉴, 첫 화면에서는 칸이 남지 않는다
    await page.waitForFunction(() => history.state?.sudokuBack === true);
    await page.goBack();
    await page.locator("#pause-card").waitFor({ state: "visible" });
    await page.waitForFunction(() => history.state?.sudokuBack === true);
    await page.goBack();
    await page.locator('body[data-screen="menu"]').waitFor();
    await page.waitForFunction(() => history.state?.sudokuBack !== true);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("공유 링크: 푸는 중에 받은 링크는 한 번만 받는다 — history.back()이 늦어도 받은 퍼즐로 연 판에 남는다", async t => {
  for (const delay of [0, 60, 300, 700]) {
    await t.test(`${delay}ms`, async t => {
      const { ctx, page, errors } = await openApp();
      t.after(() => ctx.close());
      const { puzzle } = await openPuzzle(page, SEED, "easy");
      await cell(page, puzzle.indexOf(0)).click();
      await page.keyboard.press("5");
      await waitSaved(page, "sudoku.current", game => game.board !== game.puzzle);
      await page.waitForFunction(() => history.state?.sudokuBack === true);
      // 앱이 칸을 치우려고 부른 back()을 늦추고, 부른 수와 도착한 수를 센다. 링크를 받은 수는 해시가 바뀐 수로 센다
      await page.evaluate(ms => {
        const seen = { asked: 0, sent: 0, links: 0 };
        Object.assign(window, { seen });
        const native = History.prototype.back;
        History.prototype.back = function () {
          seen.asked++;
          const send = () => {
            window.addEventListener("popstate", () => seen.sent++, { once: true });
            native.call(this);
          };
          if (ms) setTimeout(send, ms);
          else send();
        };
        window.addEventListener("hashchange", () => seen.links++);
      }, delay);
      await page.evaluate(async () => {
        location.hash = "#puzzle=hard-777";
        while (!document.querySelector("#incoming-puzzle")) await new Promise(done => setTimeout(done, 1));
        document.querySelector("#incoming-puzzle").click();
      });
      await waitBoard(page);
      // 늦은 back()이 있으면 모두 도착하고, 그 뒤에 잇따라 부르는 것도 없을 때까지
      await page.waitForTimeout(delay + 100);
      await page.waitForFunction(() => window.seen.asked === window.seen.sent);
      assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
      assert.match(await page.locator("#session-title").textContent(), /No\. 777$/);
      assert.equal(await page.locator("#pause-card").isVisible(), false, "뒤로가기로 세지 않는다");
      assert.equal(await page.evaluate(() => window.seen.links), 1, "같은 링크를 다시 받지 않는다");

      // 그 뒤의 뒤로가기: 일시정지 → 메뉴. 지나온 기록 칸에도 링크가 남지 않아 다시 받지 않는다
      await page.waitForFunction(() => history.state?.sudokuBack === true);
      await page.goBack();
      await page.locator("#pause-card").waitFor({ state: "visible" });
      await page.waitForFunction(() => history.state?.sudokuBack === true);
      await page.goBack();
      await page.locator('body[data-screen="menu"]').waitFor();
      await page.waitForFunction(() => history.state?.sudokuBack !== true);
      await page.waitForFunction(() => window.seen.asked === window.seen.sent);
      assert.equal(await page.evaluate(() => window.seen.links), 1, "메뉴로 돌아와도 다시 받지 않는다");
      assert.equal(new URL(page.url()).hash, "");
      assert.deepEqual(errors, []);
    });
  }
});

test("공유 링크: 모양이 틀린 링크를 지운 뒤에도 뒤로가기 칸을 다시 맞추고, 받은 퍼즐은 새로 고침 뒤에도 남는다", async () => {
  const { ctx, page, errors } = await openApp();
  const { puzzle } = await openPuzzle(page, SEED, "easy");
  await cell(page, puzzle.indexOf(0)).click();
  await page.keyboard.press("5");
  await waitSaved(page, "sudoku.current", game => game.board !== game.puzzle);
  // 모양이 틀린 링크: 판에 남고, 주소에서 지우고, 뒤로가기는 여전히 앱 안에서 물러난다
  await page.evaluate(() => (location.hash = "#puzzle=nope-1"));
  await page.waitForFunction(() => location.hash === "" && history.state?.sudokuBack === true);
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  await page.evaluate(() => (location.hash = "#puzzle=hard-777"));
  await page.locator("#incoming-puzzle").waitFor();
  await page.waitForFunction(() => location.hash === "" && history.state?.sudokuBack !== true);
  await page.reload();
  await page.locator("#incoming-puzzle").click();
  await waitBoard(page);
  assert.match(await page.locator("#session-title").textContent(), /No\. 777$/);
  await page.waitForFunction(() => history.state?.sudokuBack === true);
  assert.deepEqual(errors, []);
  await ctx.close();
});
