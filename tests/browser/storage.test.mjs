// 저장 안정성(S04): 실제 두 탭(같은 브라우저 프로필) · 저장 실패 주입(쓰기 거절·실제 저장 공간 부족·저장소 막힘)
// · 강제 종료로 남은 저널 · 같은 시도의 중복 완료 · 백업 가져오기 실패 · 손상된 저장값 보존
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buffer } from "node:stream/consumers";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { skipWriterLock } from "./helpers/writer-lock.mjs";
import { openHomeRow, openSettings, waitSaved, savesDone } from "./helpers/app.mjs";

const env = singleFileSuite("storage");

/**
 * 쓰기 거절 주입: window.__faults = { all?: boolean, keys?: string[] }이면 그 키의 setItem이 QuotaExceededError를 던진다
 * (같은 프로필의 모든 탭에 붙는다)
 */
const injectFaults = () => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    const f = /** @type {any} */ (window).__faults ?? {};
    if (f.all || (f.keys ?? []).includes(key)) throw new DOMException("injected", "QuotaExceededError");
    return set.call(this, key, value);
  };
};

/** 새 브라우저 프로필. 같은 프로필의 탭(page)들은 localStorage를 함께 쓴다 */
const openProfile = async ({ init = injectFaults } = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "ko-KR",
    acceptDownloads: true,
  });
  await ctx.addInitScript(init);
  const errors = [];
  /** @param {() => void} [own] 이 탭에만 더하는 초기화 */
  const tab = async own => {
    const page = await ctx.newPage();
    if (own) await page.addInitScript(own);
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => m.type() === "error" && errors.push(m.text()));
    await page.goto(`${env.origin}/index.html`);
    await page.locator("#mode-list .menu-row").first().waitFor();
    return page;
  };
  return { ctx, tab, errors };
};

const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const openPuzzle = async (page, seed, difficulty) => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(seed, difficulty);
};
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
/** 빈칸 k번째(0부터)에 정답을 넣는다 @returns {Promise<number>} 넣은 칸 */
const placeAnswer = async (page, made, k = 0) => {
  const at = made.puzzle.flatMap((d, i) => (d ? [] : [i]))[k];
  await cell(page, at).click();
  await page.keyboard.press(String(made.solution[at]));
  return at;
};
const solveAll = async (page, made) => {
  for (let i = 0; i < 81; i++) {
    if (made.puzzle[i] || (await cell(page, i).textContent()) === String(made.solution[i])) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(made.solution[i]));
  }
  await page.locator("#result-card:not([hidden])").waitFor();
};
const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const faults = (page, f) => page.evaluate(v => /** @type {any} */ (window.__faults = v), f);
const press = async locator => {
  await locator.click();
  await locator.click();
};
/** 저장 상태 표시가 보이고 그 이름이 맞는가 */
const alertShows = async (page, label) => {
  await page.locator("#save-alert:not(.is-invisible)").waitFor();
  assert.equal(await page.locator("#save-alert .btn-label").textContent(), label);
};

test("두 탭: 다른 탭이 현재 칸을 바꾸면 덮어쓰지 않고 충돌 — 이 탭으로 계속하거나 다른 탭 저장을 불러온다(잃는 판 없음)", async () => {
  const { ctx, tab, errors } = await openProfile();
  const one = await tab();
  const medium = await openPuzzle(one, 4242, "medium");
  const first = await placeAnswer(one, medium, 0);
  await waitSaved(one, "sudoku.current", (game, at) => game.board[at] !== "0", first);
  assert.equal((await read(one, "sudoku.current")).seed, 4242);

  // 둘째 탭이 다른 판을 연다 → 첫째 탭의 판(수 하나)은 보관함으로, 현재 칸은 둘째 탭의 판
  const two = await tab(skipWriterLock);
  const easy = await openPuzzle(two, 777, "easy");
  const theirs = await placeAnswer(two, easy, 0);
  await waitSaved(two, "sudoku.current", (game, at) => game.seed === 777 && game.board[at] !== "0", theirs);
  assert.equal((await read(two, "sudoku.current")).seed, 777);
  const archived = (await read(two, "sudoku.library")).find(g => g.seed === 4242);
  assert.equal(archived.board[first], String(medium.solution[first]), "첫째 탭의 수가 보관함에 남는다");

  // 첫째 탭: 다른 탭의 변경을 알아채 충돌을 알린다(대화상자 · 머리글 표시)
  await one.locator("#save-status[open]").waitFor();
  await alertShows(one, "저장 충돌");
  assert.match(await one.locator("#save-status-heading").textContent(), /다른 탭과 저장이 엇갈렸어요/);
  assert.equal(await one.locator("#save-status").getAttribute("aria-describedby"), "save-status-details");
  assert.equal(await one.evaluate(() => document.activeElement?.id), "save-status-close", "닫기 버튼에 초점");
  // 대화상자를 닫고 수를 더 두어도 둘째 탭의 현재 칸을 덮지 않는다(S04 이전: 여기서 덮어썼다)
  await one.locator("#save-status-close").click();
  const second = await placeAnswer(one, medium, 1);
  await savesDone(one);
  const stored = await read(one, "sudoku.current");
  assert.equal(stored.seed, 777);
  assert.equal(stored.board[theirs], String(easy.solution[theirs]));
  // 다른 판은 열지 않는다(고르기 전)
  await one.locator("#go-home").click();
  await one.locator('body[data-screen="menu"]').waitFor();
  await one.locator("#continue-game").click();
  await one.locator("#save-status[open]").waitFor();
  assert.match(await one.locator("#menu-notice").textContent(), /엇갈렸어요/);

  // 이 탭으로 계속: 이 탭의 판(두 수)을 현재 칸에, 둘째 탭의 판(수 하나)은 보관함에
  await press(one.locator("#save-status-takeover"));
  await one.locator("#save-alert.is-invisible").waitFor({ state: "attached" });
  const mine = await read(one, "sudoku.current");
  assert.equal(mine.seed, 4242);
  assert.equal(mine.board[first], String(medium.solution[first]));
  assert.equal(mine.board[second], String(medium.solution[second]));
  const kept = (await read(one, "sudoku.library")).find(g => g.seed === 777);
  assert.equal(kept.board[theirs], String(easy.solution[theirs]), "둘째 탭의 판은 보관함에");
  await one.locator("#save-status-close").click();

  // 둘째 탭도 충돌을 알리고, 다른 탭 저장 불러오기 → 다시 열면 첫째 탭의 판이 이어서 하기, 자기 판은 보관함에
  await two.locator("#save-status[open]").waitFor();
  await Promise.all([two.waitForEvent("load"), press(two.locator("#save-status-reload"))]);
  await two.locator("#continue-game").waitFor();
  assert.equal((await read(two, "sudoku.current")).seed, 4242, "불러오기 전의 창 닫기 저장이 덮지 않는다");
  await two.locator("#open-library").click();
  await two.locator('#library [data-puzzle="#puzzle=easy-777"]').click();
  await waitBoard(two);
  assert.equal(await cell(two, theirs).textContent(), String(easy.solution[theirs]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("같은 판의 두 탭 저장은 Web Lock을 기다리며, 패한 탭의 진행은 메모리에 남는다", async () => {
  const { ctx, tab, errors } = await openProfile();
  try {
    const one = await tab();
    const made = await openPuzzle(one, 4242, "easy");
    const two = await tab(skipWriterLock);
    await two.locator("#continue-game").click();
    await waitBoard(two);
    const blocker = await ctx.newPage();
    await blocker.goto(`${env.origin}/index.html`);
    await blocker.evaluate(() => {
      void navigator.locks.request(
        "sudoku.storage",
        () => new Promise(resolve => Object.assign(window, { releaseStorageLock: resolve }))
      );
    });
    await blocker.waitForFunction(() => typeof window.releaseStorageLock === "function");
    const previous = await read(blocker, "sudoku.current");
    const previousRev = await read(blocker, "sudoku.rev");
    const cells = made.puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
    for (const [page, i] of [
      [one, cells[0]],
      [two, cells[1]],
    ]) {
      await cell(page, i).click();
      await page.keyboard.press(String(made.solution[i]));
      assert.equal(await cell(page, i).textContent(), String(made.solution[i]));
    }
    const { pending } = await blocker.evaluate(() => navigator.locks.query());
    assert.ok(pending.length >= 2, "두 탭 모두 저장 잠금을 기다린다");
    assert.deepEqual(await read(blocker, "sudoku.current"), previous);
    await blocker.close();
    const loser = await Promise.any(
      [one, two].map(async (page, i) => {
        await page.locator("#save-status[open]").waitFor();
        return i;
      })
    );
    const loserPage = [one, two][loser];
    const current = await read(loserPage, "sudoku.current");
    const wonCell = cells[1 - loser];
    const lostCell = cells[loser];
    assert.equal(current.board[wonCell], String(made.solution[wonCell]));
    assert.equal(current.board[lostCell], "0");
    assert.equal(await cell(loserPage, lostCell).textContent(), String(made.solution[lostCell]));
    assert.equal((await read(loserPage, "sudoku.rev")).n, previousRev.n + 1);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("같은 마지막 수를 동시에 완료하거나 오래된 탭에서 완료해도 한 번만 기록한다", async () => {
  const { ctx, tab, errors } = await openProfile();
  try {
    const one = await tab();
    const made = generate(4242, "easy");
    const blanks = made.puzzle.flatMap((d, i) => (d ? [] : [i]));
    const last = blanks.pop();
    const g = createGame(4242, "easy");
    for (const i of blanks) place(g, i, made.solution[i]);
    await one.evaluate(save => localStorage.setItem("sudoku.current", JSON.stringify(save)), serializeGame(g));
    const two = await tab(skipWriterLock);
    const old = await tab(skipWriterLock);
    await Promise.all(
      [one, two, old].map(async page => {
        await page.locator("#continue-game").click();
        await waitBoard(page);
      })
    );
    const blocker = await tab(skipWriterLock);
    await blocker.evaluate(() => {
      void navigator.locks.request(
        "sudoku.storage",
        () => new Promise(resolve => Object.assign(window, { releaseStorageLock: resolve }))
      );
    });
    await blocker.waitForFunction(() => typeof window.releaseStorageLock === "function");
    // 잠금을 받은 직후 다른 탭의 쓰기가 localStorage에 보인다는 보장은 없다(SAVE_02 설계 6절). 둘째 탭은 첫째 탭의
    // 기록이 보일 때까지(최대 5초) 기다린 뒤 저장한다. 판을 여는 저장은 기다리면 안 되므로 입력 직전에 건다.
    await two.evaluate(() => {
      const request = navigator.locks.request.bind(navigator.locks);
      navigator.locks.request = (name, ...args) => {
        if (name !== "sudoku.storage") return request(name, ...args);
        const callback = args.pop();
        return request(name, ...args, async lock => {
          for (let i = 0; i < 500 && localStorage.getItem("sudoku.records") === null; i++)
            await new Promise(resolve => setTimeout(resolve, 10));
          return callback(lock);
        });
      };
    });
    for (const page of [one, two]) {
      await cell(page, last).click();
      await page.keyboard.press(String(made.solution[last]));
      if (page !== one) continue;
      // 첫째 탭이 먼저 잠금을 기다리게 한 뒤 둘째 탭에 입력한다
      const queued = await blocker.evaluate(async () => {
        for (let i = 0; i < 500; i++) {
          if ((await navigator.locks.query()).pending.length === 1) return true;
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        return false;
      });
      assert.ok(queued, "첫째 탭이 저장 잠금을 기다린다");
    }
    assert.equal(await read(blocker, "sudoku.records"), null);
    const { pending } = await blocker.evaluate(() => navigator.locks.query());
    assert.equal(pending.length, 2);
    await blocker.close();
    await Promise.all([one, two].map(page => page.locator("#result-card:not([hidden])").waitFor()));
    assert.equal((await read(one, "sudoku.records")).levels.easy.wins, 1);
    assert.equal((await read(one, "sudoku.attempts")).done.length, 1);
    assert.equal(await read(one, "sudoku.current"), null);
    const results = await Promise.all([one, two].map(page => page.locator("#result-note").textContent()));
    assert.equal(results.filter(text => /이미 기록한 판/.test(text)).length, 1);
    await one.evaluate(() => {
      const done = Array.from({ length: 50 }, (_, i) => `new-${i}`);
      localStorage.setItem("sudoku.attempts", JSON.stringify({ done }));
    });
    await old.locator("#save-status[open]").waitFor();
    await old.locator("#save-status-close").click();
    await cell(old, last).click();
    await old.keyboard.press(String(made.solution[last]));
    await old.locator("#result-card:not([hidden])").waitFor();
    assert.match(await old.locator("#result-note").textContent(), /이미 기록한 판/);
    assert.equal((await read(one, "sudoku.records")).levels.easy.wins, 1);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("저장하지 못한 단계 판 두 개의 진행을 각각 백업하고 다시 연다", async () => {
  const { ctx, tab, errors } = await openProfile();
  try {
    const page = await tab();
    const keys = TUTORIAL.slice(0, 2).map(lesson => `sudoku.tutorial.${lesson.id}`);
    const openLesson = async index => {
      await page.locator("#open-tutorial").click();
      await page.locator("#tutorial [data-lesson]").nth(index).click();
      await waitBoard(page);
    };
    const marked = [];
    for (const index of keys.keys()) {
      await openLesson(index);
      const i = Number(await page.locator(".cell:not(.is-given)").first().getAttribute("data-index"));
      marked.push(i);
      await faults(page, { keys });
      await cell(page, i).click();
      await page.locator("#color-mode").click();
      await page.keyboard.press(String(index + 1));
      if (index === 0) await page.locator("#save-status[open]").waitFor();
      else await page.locator("#save-alert").click();
      await page.locator("#save-status-close").click();
      await page.locator("#go-home").click();
      await page.locator('body[data-screen="menu"]').waitFor();
    }
    await page.locator("#save-alert").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#save-status-backup").click()]);
    const data = JSON.parse((await buffer(await download.createReadStream())).toString()).data;
    for (const [index, key] of keys.entries()) assert.equal(data[key].colors[marked[index]], String(index + 1));
    await page.locator("#save-status-close").click();
    await openLesson(0);
    assert.equal(await cell(page, marked[0]).evaluate(el => el.classList.contains("has-mark")), true);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Web Locks 없는 브라우저에서도 다른 탭의 진행을 읽고 오래된 판 쓰기는 거절한다", async () => {
  const { ctx, tab, errors } = await openProfile({
    init: () => Object.defineProperty(navigator, "locks", { value: undefined }),
  });
  try {
    const one = await tab();
    const made = await openPuzzle(one, 4242, "easy");
    const two = await tab();
    await two.locator("#continue-game").click();
    await waitBoard(two);
    const first = await placeAnswer(one, made);
    await two.locator("#save-status[open]").waitFor();
    await two.locator("#save-status-close").click();
    const second = await placeAnswer(two, made, 1);
    const current = await read(two, "sudoku.current");
    assert.equal(current.board[first], String(made.solution[first]));
    assert.equal(current.board[second], "0");
    assert.equal(await cell(two, second).textContent(), String(made.solution[second]));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("단일 HTML file:// 오프라인에서 Web Locks 없이도 판을 생성하고 다시 연다", async t => {
  const ctx = await env.browser.newContext({ offline: true });
  try {
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, "locks", { value: undefined });
      const open = IDBFactory.prototype.open;
      window.d1Opens = 0;
      IDBFactory.prototype.open = function (...args) {
        window.d1Opens++;
        return open.apply(this, args);
      };
    });
    const page = await ctx.newPage();
    const requests = [];
    page.on("request", request => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    try {
      await page.goto(pathToFileURL(path.join(env.dir, "index.html")).href);
    } catch (err) {
      if (process.env.GITHUB_ACTIONS || !String(err).includes("ERR_BLOCKED_BY_ADMINISTRATOR")) throw err;
      t.skip("로컬 Chromium 관리자 정책이 file:// 탐색을 차단함");
      return;
    }
    const made = await openPuzzle(page, 4242, "easy");
    const i = await placeAnswer(page, made);
    assert.equal(await page.evaluate(() => window.d1Opens), 0);
    assert.equal((await read(page, "sudoku.current")).board[i], String(made.solution[i]));
    await page.reload();
    await page.locator("#continue-game").click();
    await waitBoard(page);
    assert.equal(await cell(page, i).textContent(), String(made.solution[i]));
    assert.equal(await page.evaluate(() => window.d1Opens), 0);
    assert.deepEqual(requests, []);
  } finally {
    await ctx.close();
  }
});

test("저장 실패: 거절되면 표시와 대화상자로 알리고, 판은 메모리에 그대로 — 백업 파일에 담고, 다시 저장하면 이어서 저장된다", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  const made = await openPuzzle(page, 4242, "easy");
  await faults(page, { all: true });
  const at = await placeAnswer(page, made, 0);
  await page.locator("#save-status[open]").waitFor();
  await alertShows(page, "저장 안 됨");
  assert.match(await page.locator("#save-status-heading").textContent(), /저장하지 못했어요/);
  assert.equal(await cell(page, at).textContent(), String(made.solution[at]), "판에는 그대로");
  assert.equal((await read(page, "sudoku.current")).board[at], "0", "저장소에는 아직 없다");
  // 백업 파일: 저장하지 못한 수까지 담는다
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#save-status-backup").click()]);
  const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(file.data["sudoku.current"].board[at], String(made.solution[at]));
  // 아직 거절 중이면 다시 눌러도 그대로
  await page.locator("#save-status-retry").click();
  await page.locator("#save-status .notice-slot", { hasText: "아직 저장하지 못했어요" }).waitFor();
  // 공간이 생겼다 → 다시 저장
  await faults(page, {});
  await page.locator("#save-status-retry").click();
  await page.locator("#save-status .notice-slot", { hasText: "모두 저장했어요" }).waitFor();
  await page.locator("#save-alert.is-invisible").waitFor({ state: "attached" });
  assert.equal((await read(page, "sudoku.current")).board[at], String(made.solution[at]));
  await page.locator("#save-status-close").click();

  // 다른 판으로 옮기기(보관 전환)가 거절되면 열지 않고, 저장소는 그대로(현재 칸·보관함)
  await page.locator("#go-home").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  await savesDone(page); // 메뉴로 나가며 적는 저장까지
  const before = await page.evaluate(() => ({ ...localStorage }));
  await faults(page, { keys: ["sudoku.library"] });
  await openPuzzleExpectFail(page);
  await savesDone(page);
  const afterFail = await page.evaluate(() => ({ ...localStorage }));
  for (const key of ["sudoku.current", "sudoku.library", "sudoku.journal"])
    assert.equal(afterFail[key], before[key], `${key} 그대로`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 번호로 열기가 저장 전환 실패로 메뉴로 돌아오는 것을 확인 */
const openPuzzleExpectFail = async page => {
  await page.locator("#open-difficulty").click();
  await page.locator('#open-difficulty-list [data-value="medium"]').click();
  await page.locator("#open-seed").fill("31");
  await page.locator("#open-seed-go").click();
  await page.locator("#menu-notice", { hasText: "진행 중인 판을 보관할 수 없어요" }).waitFor();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "menu");
};

test("실제 저장 공간 부족(S03-F3): v3 원본(sudoku.legacy.v3)이 있는 프로필을 가득 채워도 진행·원본을 잃지 않고, 비우면 다시 저장", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  // v3 저장본이 있는 프로필 → 시작할 때 v3 원본을 한 번 따로 남긴다
  const legacyGame = { ...serializeGame(createGame(4242, "easy")), v: 3 };
  delete legacyGame.noteDefined;
  await page.evaluate(g => localStorage.setItem("sudoku.current", JSON.stringify(g)), legacyGame);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  const legacy = await read(page, "sudoku.legacy.v3");
  assert.ok(legacy?.data["sudoku.current"], "v3 원본을 따로 남겼다");
  const made = generate(4242, "easy");
  // 남은 공간을 실제로 다 쓴다(큰 조각부터 작은 조각까지)
  const filled = await page.evaluate(() => {
    let n = 0;
    for (let size = 1 << 20; size >= 16; size >>= 1) {
      const chunk = "x".repeat(size);
      for (;;) {
        try {
          localStorage.setItem(`filler.${n}`, chunk);
          n++;
        } catch {
          break;
        }
      }
    }
    return n;
  });
  assert.ok(filled > 0);
  // 수 하나의 차이가 남은 공간보다 작을 수 있다 → 거절될 때까지 둔다(대화상자가 뜨면 멈춘다)
  /** @type {number[]} */
  const placed = [];
  for (let k = 0; k < 6 && !(await page.locator("#save-status").evaluate(d => d.hasAttribute("open"))); k++) {
    const at = await placeAnswer(page, made, k);
    placed.push(at);
    // Web Locks can settle the save after the keyboard action returns.
    await page.waitForFunction(
      ({ at, digit }) =>
        document.querySelector("#save-status[open]") !== null ||
        JSON.parse(localStorage.getItem("sudoku.current") ?? "null")?.board[at] === digit,
      { at, digit: String(made.solution[at]) }
    );
  }
  await page.locator("#save-status[open]").waitFor();
  await alertShows(page, "저장 안 됨");
  assert.deepEqual((await read(page, "sudoku.legacy.v3")).data, legacy.data, "v3 원본은 그대로");
  // 공간을 비우고 다시 저장
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("filler.")) localStorage.removeItem(key);
  });
  await page.locator("#save-status-retry").click();
  await page.locator("#save-status .notice-slot", { hasText: "모두 저장했어요" }).waitFor();
  const board = (await read(page, "sudoku.current")).board;
  for (const at of placed) assert.equal(board[at], String(made.solution[at]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("저장소가 막힌 브라우저: 처음부터 저장 안 됨을 표시하고, 판은 풀 수 있고, 백업 파일로 받을 수 있다", async () => {
  const { ctx, tab, errors } = await openProfile({
    init: () =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("denied", "SecurityError");
        },
      }),
  });
  const page = await tab();
  await alertShows(page, "저장 안 됨");
  assert.equal(
    await page.locator("#save-status").evaluate(d => d.hasAttribute("open")),
    false,
    "시작할 때는 띄우지 않는다"
  );
  const made = await openPuzzle(page, 4242, "easy");
  const at = await placeAnswer(page, made, 0);
  await page.locator("#save-alert").click();
  await page.locator("#save-status[open]").waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#save-status-backup").click()]);
  const file = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(file.data["sudoku.current"].board[at], String(made.solution[at]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("강제 종료로 남은 전환(저널): 다시 열면 끝까지 쓰고, 그 뒤로 이어 간다", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  const a = { ...serializeGame(createGame(4242, "easy")), attemptId: "attempt-a" };
  const b = { ...serializeGame(createGame(777, "easy")), attemptId: "attempt-b" };
  // a를 보관함으로 옮기고 b를 현재 칸에 넣던 중: 보관함만 쓰고 닫혔다
  await page.evaluate(
    ({ a, b }) => {
      const rev = { n: 3, tab: "crashed" };
      localStorage.setItem("sudoku.rev", JSON.stringify(rev));
      localStorage.setItem("sudoku.current", JSON.stringify(a));
      localStorage.setItem("sudoku.library", JSON.stringify([a]));
      localStorage.setItem(
        "sudoku.journal",
        JSON.stringify({
          expect: rev,
          next: { n: 4, tab: "crashed" },
          writes: { "sudoku.library": JSON.stringify([a]), "sudoku.current": JSON.stringify(b) },
        })
      );
    },
    { a, b }
  );
  await page.reload();
  await page.locator("#continue-game").waitFor();
  assert.equal(await read(page, "sudoku.journal"), null);
  assert.equal((await read(page, "sudoku.current")).seed, 777);
  assert.deepEqual(await read(page, "sudoku.rev"), { n: 4, tab: "crashed" });
  await page.locator("#continue-game").click();
  await waitBoard(page);
  assert.match(await page.locator("#session-title").textContent(), /777/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("같은 시도를 두 탭에서 끝내도 기록은 한 번만 — 늦게 끝낸 탭은 이미 기록한 판이라고 알린다", async () => {
  const { ctx, tab, errors } = await openProfile();
  const one = await tab();
  const made = await openPuzzle(one, 4242, "easy");
  const two = await tab(skipWriterLock);
  await two.locator("#continue-game").click();
  await waitBoard(two);
  const id = (await read(one, "sudoku.current")).attemptId;
  assert.match(id, /^[A-Za-z0-9_-]+$/, "새 판에 시도 ID");

  await solveAll(one, made);
  assert.equal((await read(one, "sudoku.records")).levels.easy.wins, 1);
  assert.deepEqual((await read(one, "sudoku.attempts")).done, [id]);
  assert.equal(await read(one, "sudoku.current"), null);

  // 둘째 탭: 현재 칸이 바뀐 것을 알린다 → 닫고 마저 끝내도 다시 세지 않는다. 끝낸 판을 현재 칸에 되살리지도 않는다
  await two.locator("#save-status[open]").waitFor();
  await two.locator("#save-status-close").click();
  await solveAll(two, made);
  assert.match(await two.locator("#result-note").textContent(), /이미 기록한 판/);
  assert.equal((await read(two, "sudoku.records")).levels.easy.wins, 1);
  assert.equal(await read(two, "sudoku.current"), null);
  await two.locator("#save-alert.is-invisible").waitFor({ state: "attached" });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("완료 기록이 거절되면 결과는 보이고, 다시 저장할 때 한 번만 기록하고 진행을 지운다", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  const made = await openPuzzle(page, 4242, "easy");
  const blanks = made.puzzle.flatMap((d, i) => (d ? [] : [i]));
  // 마지막 칸만 남기고 채운다
  for (const i of blanks.slice(0, -1)) {
    await cell(page, i).click();
    await page.keyboard.press(String(made.solution[i]));
  }
  await faults(page, { keys: ["sudoku.journal"] });
  await solveAll(page, made);
  await alertShows(page, "저장 안 됨");
  assert.equal(await read(page, "sudoku.records"), null, "아직 기록하지 못했다");
  assert.ok(await read(page, "sudoku.current"), "진행도 그대로(반만 바뀌지 않는다)");
  await faults(page, {});
  await page.locator("#save-status-retry").click();
  await page.locator("#save-status .notice-slot", { hasText: "모두 저장했어요" }).waitFor();
  // 저장했으면 대화상자는 저장한 상태로 바뀐다(다시 저장할 것이 없다)
  assert.equal(await page.locator("#save-status-retry").count(), 0);
  assert.match(await page.locator("#save-status-heading").textContent(), /저장했어요/);
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, 1);
  assert.equal(await read(page, "sudoku.current"), null);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await page.locator("#continue-card").isVisible(), false);
  assert.equal((await read(page, "sudoku.records")).levels.easy.wins, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("손상된 저장값(DC-08): 기본값으로 덮기 전에 원문을 따로 남기고, 해법 연습 칸의 읽지 못한 판(S03-F2)도 남긴다", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  const future = { ...serializeGame(createGame(5, "easy")), v: 5, practice: "x-wing" };
  const lossy = { ...serializeGame(createGame(4242, "easy")), notes: [1, 2, 3] };
  await page.evaluate(
    ({ future, lossy }) => {
      localStorage.setItem("sudoku.settings", "{broken");
      localStorage.setItem("sudoku.records", '{"levels":');
      localStorage.setItem("sudoku.current", JSON.stringify(lossy));
      localStorage.setItem("sudoku.practice.x-wing", JSON.stringify(future));
    },
    { future, lossy }
  );
  await page.reload();
  await page.locator("#continue-game").waitFor();
  const kept = await read(page, "sudoku.unreadable");
  const has = (key, reason, text) => kept.some(e => e.key === key && e.reason.startsWith(reason) && e.text === text);
  assert.ok(has("sudoku.settings", "json", "{broken"));
  assert.ok(has("sudoku.records", "json", '{"levels":'));
  assert.ok(has("sudoku.current", "dropped:notes", JSON.stringify(lossy)), "일부만 읽힌 판의 원문");
  assert.match(await page.locator("#menu-notice").textContent(), /원문을 따로 남겨 두었어요/, "조용히 넘어가지 않는다");
  // 설정을 바꾸면 기본값 위에 쓴다(원문은 따로 남아 있다)
  await page.locator("#open-settings").click();
  await page.locator('#set-mistake-limit button[data-value="3"]').click();
  await page.locator("#settings-close").click();
  await waitSaved(page, "sudoku.settings", settings => settings.mistakeLimit === 3);
  assert.equal((await read(page, "sudoku.settings")).mistakeLimit, 3);
  // 해법 연습 칸의 더 새로운 판: 새 연습 판이 덮기 전에 따로 남긴다
  await openHomeRow(page, "#open-glossary");
  await page.locator("#technique-search").fill("x-wing");
  await page.locator('#glossary [data-technique="x-wing"]').click();
  await page.locator("#technique-practice").click();
  await waitBoard(page);
  const after = await read(page, "sudoku.unreadable");
  assert.ok(after.some(e => e.key === "sudoku.practice.x-wing" && e.text === JSON.stringify(future)));
  assert.notEqual((await read(page, "sudoku.practice.x-wing")).v, 5);
  // 백업에도 담긴다
  assert.ok(after.length >= 4);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("백업 가져오기가 도중에 거절되면 아무것도 바뀌지 않는다(저널로 한 번에)", async () => {
  const { ctx, tab, errors } = await openProfile();
  const page = await tab();
  const level = { best: 61_000, cleanBest: 61_000, wins: 3, cleanWins: 3, perfectWins: 0, totalMs: 183_000, timed: 3 };
  await page.evaluate(l => {
    localStorage.setItem("sudoku.records", JSON.stringify({ levels: { easy: l } }));
    localStorage.setItem("sudoku.settings", JSON.stringify({ mistakeLimit: 3 }));
  }, level);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
  const before = await page.evaluate(() => ({ ...localStorage }));
  const backup = {
    app: "sudoku",
    version: 2,
    savedAt: "2026-12-01T00:00:00.000Z",
    data: {
      "sudoku.settings": { mistakeLimit: 5 },
      "sudoku.records": { levels: {} },
      "sudoku.practice.x-wing": { next: 2, practiced: true },
    },
  };
  await openSettings(page, "data");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#backup-import").click()]);
  await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
  await page.locator("#settings .notice-slot", { hasText: "해법 연습 1개" }).waitFor();
  // 셋째 키(기록)에서 거절
  await faults(page, { keys: ["sudoku.records"] });
  await press(page.locator("#backup-restore"));
  await page.locator("#settings .notice-slot", { hasText: "백업을 저장하지 못했어요" }).waitFor();
  assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), before, "설정·기록·연습 칸 모두 그대로");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다른 탭에서 백업을 가져오는 동안 열어 둔 판의 미저장 진행을 보호한다", async () => {
  const { ctx, tab, errors } = await openProfile();
  try {
    const one = await tab();
    const made = await openPuzzle(one, 4242, "easy");
    const i = await placeAnswer(one, made);
    const two = await tab(skipWriterLock);
    const replacement = serializeGame(createGame(777, "easy"));
    const backup = { app: "sudoku", version: 2, data: { "sudoku.current": replacement } };
    await openSettings(two, "data");
    const [chooser] = await Promise.all([two.waitForEvent("filechooser"), two.locator("#backup-import").click()]);
    await chooser.setFiles({
      name: "b.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await Promise.all([two.waitForEvent("load"), press(two.locator("#backup-restore"))]);
    await one.locator("#save-status[open]").waitFor();
    const [download] = await Promise.all([one.waitForEvent("download"), one.locator("#save-status-backup").click()]);
    const { data } = JSON.parse((await buffer(await download.createReadStream())).toString());
    assert.equal(data["sudoku.current"].seed, 4242);
    assert.equal(data["sudoku.current"].board[i], String(made.solution[i]));
    assert.equal((await read(two, "sudoku.current")).seed, 777);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
