// SAVE-02: 한 번에 한 탭만 저장한다. docs/SAVE_02_SINGLE_TAB_BLUEPRINT.md의 수용 기준 A1~A9와 2절의 조정 셋을
// 배포본 + 실제 Chromium의 실제 Web Locks로 본다. A7의 pagehide/pageshow는 합성 이벤트다(Playwright는 BFCache를 쓰지 않는다).
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { startSourceServer } from "../helpers/source-server.mjs";
import { LAB_PATH, singleFileSuite } from "./helpers/single-file.mjs";
import { openSettings } from "./helpers/app.mjs";

const env = singleFileSuite("single-tab", { lab: true });

/** 이 탭이 저장 키를 쓴 기록(__writes)과 다른 탭이 쓴 알림(__foreign). __faults가 있으면 쓰기를 거절한다 */
const spy = () => {
  const w = /** @type {any} */ (window);
  w.__writes = [];
  w.__foreign = [];
  for (const name of ["setItem", "removeItem"]) {
    const real = Storage.prototype[name];
    Storage.prototype[name] = function (key, ...rest) {
      if (w.__faults) throw new DOMException("injected", "QuotaExceededError");
      w.__writes.push(key);
      return real.call(this, key, ...rest);
    };
  }
  window.addEventListener("storage", e => w.__foreign.push(e.key));
};

/** 빼앗긴 것을 늦게 아는 탭: sudoku.writer 요청의 거절을 __notify()를 부를 때까지 미룬다 */
const lateSteal = () => {
  const request = LockManager.prototype.request;
  LockManager.prototype.request = function (name, ...rest) {
    const out = request.call(this, name, ...rest);
    if (name !== "sudoku.writer") return out;
    return out.catch(error => new Promise((_, reject) => /** @type {any} */ (window.__notify = () => reject(error))));
  };
};

/** 시작 저장을 붙잡는다: 첫 sudoku.storage 요청(장벽)은 지나가고, 그 뒤는 __openWrites()까지 미룬다 */
const holdStartupWrites = () => {
  const request = LockManager.prototype.request;
  let count = 0;
  let open;
  const gate = new Promise(resolve => (open = resolve));
  /** @type {any} */ (window).__openWrites = open;
  LockManager.prototype.request = function (name, ...rest) {
    if (name !== "sudoku.storage" || ++count === 1) return request.call(this, name, ...rest);
    return gate.then(() => request.call(this, name, ...rest));
  };
};

const ready = page => page.locator("#mode-list .menu-row").first().waitFor();
const guide = page => page.locator("#writer-panel").waitFor();
const title = page => page.locator("#writer-title").textContent();

/** 새 브라우저 프로필. 같은 프로필의 탭들은 localStorage와 잠금을 함께 쓴다 */
const profile = async (options = {}) => {
  const ctx = await env.browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "ko-KR",
    acceptDownloads: true,
    ...options,
  });
  await ctx.addInitScript(spy);
  const errors = [];
  /** @param {{ hash?: string, init?: () => void }} [o] */
  const raw = async ({ hash = "", init } = {}) => {
    const page = await ctx.newPage();
    if (init) await page.addInitScript(init);
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => m.type() === "error" && errors.push(m.text()));
    await page.goto(`${env.origin}/index.html${hash}`);
    return page;
  };
  /** 저장 탭으로 열린 탭 */
  const tab = async o => {
    const page = await raw(o);
    await ready(page);
    return page;
  };
  /** 안내만 보이는 둘째 탭 */
  const waiting = async o => {
    const page = await raw(o);
    await guide(page);
    return page;
  };
  /** 제품 코드가 없는 같은 origin 문서(저장소 읽기 · 잠금 쥐기) */
  const lab = async () => {
    const page = await ctx.newPage();
    await page.goto(env.origin + LAB_PATH);
    return page;
  };
  return { ctx, raw, tab, waiting, lab, errors };
};

const takeOver = async page => {
  await page.locator("#writer-continue").click();
  await ready(page);
  await page.locator("#writer-panel").waitFor({ state: "detached" });
};

const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};
const openPuzzle = async (page, seed = 4242, difficulty = "easy") => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(seed, difficulty);
};
const continueGame = async page => {
  await page.locator("#continue-game").click();
  await waitBoard(page);
};
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const blanks = made => made.puzzle.flatMap((d, i) => (d ? [] : [i]));
/** 빈칸 k번째에 정답을 넣는다 @returns {Promise<number>} 넣은 칸 */
const placeAnswer = async (page, made, k = 0) => {
  const at = blanks(made)[k];
  await cell(page, at).click();
  await page.keyboard.press(String(made.solution[at]));
  return at;
};
const fillAllButLast = async (page, made) => {
  const all = blanks(made);
  for (let k = 0; k < all.length - 1; k++) await placeAnswer(page, made, k);
  return all.length - 1;
};

const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
const storageOf = page => page.evaluate(() => ({ ...localStorage }));
const writes = page => page.evaluate(() => /** @type {any} */ (window).__writes.length);
const foreign = page => page.evaluate(() => /** @type {any} */ (window).__foreign);
const held = async page => page.evaluate(async () => (await navigator.locks.query()).held.map(l => l.name));
/**
 * 조건이 참이 될 때까지 evaluate로 묻는다. waitForFunction은 async 조건을 기다리지 않는다(Promise가 참으로 읽힌다)
 */
const until = async (page, check, arg) => {
  for (let i = 0; i < 400; i++) {
    if (await page.evaluate(check, arg)) return;
    await page.waitForTimeout(25);
  }
  assert.fail(`조건을 기다리다 시간 초과: ${check}`);
};
const waitForHeld = (page, name, expected) =>
  until(
    page,
    async ([name, expected]) => (await navigator.locks.query()).held.some(l => l.name === name) === expected,
    [name, expected]
  );
const waitForPending = (page, count) =>
  until(page, async count => (await navigator.locks.query()).pending.length >= count, count);
const writerHolder = page =>
  page.evaluate(async () => (await navigator.locks.query()).held.find(l => l.name === "sudoku.writer")?.clientId);
/** 다른 탭이 저장 탭 잠금을 가져가고, 그 탭의 장벽이 저장 잠금에 줄을 설 때까지 */
const waitForStealBarrier = (page, previous) =>
  until(
    page,
    async previous => {
      const { held, pending } = await navigator.locks.query();
      const next = held.find(l => l.name === "sudoku.writer")?.clientId;
      return !!next && next !== previous && pending.some(l => l.name === "sudoku.storage" && l.clientId === next);
    },
    previous
  );
/** 저장 잠금에 앞서 줄 선 쓰기가 모두 끝날 때까지 */
const settled = page => page.evaluate(() => navigator.locks.request("sudoku.storage", () => {}));
const blockStorage = async lab => {
  await lab.evaluate(() => {
    void navigator.locks.request("sudoku.storage", () => new Promise(resolve => Object.assign(window, { resolve })));
  });
  await lab.waitForFunction(() => typeof window.resolve === "function");
  return () => lab.evaluate(() => window.resolve());
};
const pagehide = page => page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
const pageshow = page => page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

test("A1: 두 번째 탭은 안내만 보이고 저장 키를 하나도 바꾸지 않는다", async () => {
  const { ctx, tab, waiting, errors } = await profile();
  const one = await tab();
  const made = await openPuzzle(one);
  await placeAnswer(one, made);
  await settled(one);
  const before = await storageOf(one);
  const two = await waiting();
  assert.equal(await title(two), "다른 탭에서 열려 있어요");
  assert.equal(await two.locator("#writer-continue").isVisible(), true);
  assert.equal(await two.locator("#menu").isVisible(), false);
  assert.equal(await two.locator("#stage").isVisible(), false);
  assert.equal(await two.locator("#open-settings").isVisible(), false);
  assert.equal(await two.locator("#mode-list .menu-row").count(), 0, "main.js를 평가하지 않는다");
  await two.evaluate(() => {
    dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    dispatchEvent(new PageTransitionEvent("pagehide"));
  });
  assert.equal(await writes(two), 0);
  await two.close({ runBeforeUnload: true });
  assert.deepEqual(await storageOf(one), before);
  assert.deepEqual(await foreign(one), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A2: 넘겨받으면 직전 입력까지 있고, 옛 탭의 입력·시계·pagehide로 저장 키가 바뀌지 않는다", async () => {
  const { ctx, tab, waiting, errors } = await profile();
  const one = await tab();
  const made = await openPuzzle(one);
  const at = await placeAnswer(one, made);
  const next = blanks(made)[1];
  const box = await cell(one, next).boundingBox();
  await settled(one);
  const two = await waiting();
  const before = await writes(one);
  await takeOver(two);

  await guide(one);
  assert.equal(await title(one), "다른 탭으로 넘겨줬어요");
  assert.equal(await one.locator("#stage").isVisible(), false);
  assert.equal(await one.locator("#menu").isVisible(), false);
  assert.equal(await one.locator("#writer-backup").count(), 0, "저장 못 한 진행이 없으면 백업 버튼이 없다");
  await continueGame(two);
  assert.equal(await cell(two, at).textContent(), String(made.solution[at]), "직전 입력까지");

  // 키보드·포인터가 판과 컨트롤에 닿지 않는다
  await one.bringToFront();
  for (const key of [String(made.solution[next]), "ArrowRight", "z", "n", "Delete", "Escape"])
    await one.keyboard.press(key);
  await one.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await one.keyboard.press(String(made.solution[next]));
  assert.equal(await cell(one, next).textContent(), "");
  for (let i = 0; i < 6; i++) {
    await one.keyboard.press("Tab");
    assert.equal(
      await one.evaluate(
        () => !document.activeElement?.closest("#menu, #stage, .header-actions, #go-home, #save-alert")
      ),
      true,
      "초점이 안내 밖의 컨트롤로 가지 않는다"
    );
  }
  await one.waitForTimeout(1500); // 시계
  await pagehide(one);
  await one.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    dispatchEvent(new Event("focus"));
  });
  await settled(one);
  assert.equal(await writes(one), before, "옛 탭의 쓰기 0");

  // 넘겨준 탭에서 다시 가져오면 저장된 것으로 새로 열고, 이번에는 새 탭이 넘겨준다
  await Promise.all([one.waitForEvent("load"), one.locator("#writer-continue").click()]);
  await ready(one);
  await guide(two);
  await continueGame(one);
  assert.equal(await cell(one, at).textContent(), String(made.solution[at]));
  assert.equal(await cell(one, next).textContent(), "");
  const handed = await writes(two);
  await one.evaluate(() => /** @type {any} */ (window.__foreign = []));
  await two.close({ runBeforeUnload: true });
  await one.waitForTimeout(300);
  assert.deepEqual(await foreign(one), [], `넘겨준 탭을 닫아도 쓰지 않는다(그때까지 ${handed}번)`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A3: 옛 탭의 쓰기가 저장 잠금을 기다리는 동안 넘겨받으면, 새 탭이 읽은 뒤 옛 탭은 쓰지 않는다", async () => {
  const { ctx, tab, waiting, lab, errors } = await profile();
  const one = await tab({ init: lateSteal });
  const made = await openPuzzle(one);
  await settled(one);
  const observer = await lab();
  const release = await blockStorage(observer);
  const before = await writes(one);
  const first = await placeAnswer(one, made, 0); // 저장 잠금을 기다린다
  await waitForPending(observer, 1);
  const two = await waiting();
  const holder = await writerHolder(observer);
  await two.locator("#writer-continue").click();
  await waitForStealBarrier(observer, holder); // 옛 탭의 쓰기 뒤에 새 탭의 장벽
  await release();
  await ready(two);
  assert.equal((await read(observer, "sudoku.current")).board[first], "0", "빼앗긴 뒤의 쓰기는 거절한다");

  // 옛 탭은 아직 모른다: 새 탭이 읽은 뒤에 입력해도 쓰지 않는다
  assert.equal(await one.locator("#writer-panel").count(), 0);
  if (await one.locator("#save-status[open]").count()) await one.locator("#save-status-close").click();
  const second = await placeAnswer(one, made, 1);
  await settled(observer);
  await one.waitForTimeout(200);
  assert.equal(await writes(one), before, "옛 탭의 쓰기 0");
  assert.equal((await read(observer, "sudoku.current")).board[second], "0");
  assert.deepEqual(await foreign(two), []);

  // 알게 되면 넘겨주고, 이 탭에만 남은 진행을 백업으로 받을 수 있다
  await one.evaluate(() => /** @type {any} */ (window).__notify());
  await guide(one);
  const [download] = await Promise.all([one.waitForEvent("download"), one.locator("#writer-backup").click()]);
  const { data } = JSON.parse((await buffer(await download.createReadStream())).toString());
  for (const i of [first, second]) assert.equal(data["sudoku.current"].board[i], String(made.solution[i]));
  assert.equal(await writes(one), before);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A4: 마지막 수만 남은 판은 한 탭에서만 끝낼 수 있고 기록은 하나다", async () => {
  for (const init of [undefined, lateSteal]) {
    const { ctx, tab, waiting, lab, errors } = await profile();
    const one = await tab({ init });
    const made = await openPuzzle(one);
    const last = await fillAllButLast(one, made);
    await settled(one);
    const two = await waiting();
    await takeOver(two);
    const before = await writes(one);
    if (init) {
      // 아직 모르는 옛 탭이 먼저 끝내 본다 — 화면은 끝나도 기록하지 못한다
      await placeAnswer(one, made, last);
      await settled(one);
    } else {
      await guide(one);
      await one.keyboard.press(String(made.solution[blanks(made)[last]]));
    }
    const observer = await lab();
    assert.equal(await read(observer, "sudoku.records"), null);
    await continueGame(two);
    await placeAnswer(two, made, last);
    await two.locator("#result-card:not([hidden])").waitFor();
    await settled(two);
    assert.equal((await read(two, "sudoku.records")).levels.easy.wins, 1);
    if (init) {
      await one.evaluate(() => /** @type {any} */ (window).__notify());
      await guide(one);
    }
    assert.equal(await writes(one), before);
    await Promise.all([one.waitForEvent("load"), one.locator("#writer-continue").click()]);
    await ready(one);
    assert.equal(await one.locator("#continue-card").isVisible(), false);
    assert.equal((await read(one, "sudoku.records")).levels.easy.wins, 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("A5: 새로고침 50회와 탭 닫고 새로 열기 50회에 안내가 잘못 뜨지 않는다", async () => {
  const { ctx, tab, errors } = await profile();
  let page = await tab();
  await openPuzzle(page);
  for (let i = 0; i < 50; i++) {
    await page.reload();
    await ready(page); // 안내가 뜨면 main.js가 없어 여기서 실패한다
    assert.equal(await page.locator("#writer-panel").count(), 0, `새로고침 ${i + 1}`);
    await continueGame(page); // 판을 연 채 떠나야 pagehide 저장과 반납이 겹친다
  }
  for (let i = 0; i < 50; i++) {
    await page.close({ runBeforeUnload: true });
    page = await tab();
    assert.equal(await page.locator("#writer-panel").count(), 0, `닫고 열기 ${i + 1}`);
    await continueGame(page);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A6: 저장에 실패하는 중에 넘겨주면 백업 파일에 저장 못 한 진행이 있다", async () => {
  const { ctx, tab, waiting, errors } = await profile();
  const one = await tab();
  const made = await openPuzzle(one);
  await settled(one);
  await one.evaluate(() => /** @type {any} */ (window.__faults = true));
  const at = await placeAnswer(one, made);
  await one.locator("#save-status[open]").waitFor();
  const two = await waiting();
  await takeOver(two);
  await guide(one);
  assert.equal(await one.locator("#save-status[open]").count(), 0);
  assert.equal((await read(two, "sudoku.current")).board[at], "0");
  const [download] = await Promise.all([one.waitForEvent("download"), one.locator("#writer-backup").click()]);
  const { data } = JSON.parse((await buffer(await download.createReadStream())).toString());
  assert.equal(data["sudoku.current"].board[at], String(made.solution[at]));
  await one.locator("#writer-panel", { hasText: "내려받았어요" }).waitFor();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A7·반납 순서(합성 이벤트): 대기 중인 저장은 반납에 버려지지 않고, 돌아오면 계속한다", async () => {
  const { ctx, tab, lab, errors } = await profile();
  const one = await tab();
  const made = await openPuzzle(one);
  await settled(one);
  const observer = await lab();
  const release = await blockStorage(observer);
  const at = await placeAnswer(one, made, 0); // 저장 잠금을 기다린다
  await waitForPending(observer, 1);
  await pagehide(one); // 떠날 때의 revision은 이 저장이 끝나기 전의 것이다
  assert.ok((await held(observer)).includes("sudoku.writer"), "저장이 끝나기 전에는 놓지 않는다");
  await release();
  await waitForHeld(observer, "sudoku.writer", false);
  assert.equal((await read(observer, "sudoku.current")).board[at], String(made.solution[at]));

  await pageshow(one);
  await waitForHeld(observer, "sudoku.writer", true);
  const second = await placeAnswer(one, made, 1);
  await settled(observer);
  assert.equal(await one.locator("#writer-panel").count(), 0);
  assert.equal((await read(observer, "sudoku.current")).board[second], String(made.solution[second]));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A7(합성 이벤트): 떠난 뒤 다른 탭이 썼으면 넘겨주고 옛 값으로 덮지 않는다", async () => {
  const { ctx, tab, lab, errors } = await profile();
  const one = await tab();
  const made = await openPuzzle(one);
  await settled(one);
  const observer = await lab();
  await pagehide(one);
  await waitForHeld(observer, "sudoku.writer", false);
  const two = await tab();
  await continueGame(two);
  const theirs = await placeAnswer(two, made, 1);
  await settled(two);
  await two.close({ runBeforeUnload: true });
  await waitForHeld(observer, "sudoku.writer", false); // close는 언로드를 기다리지 않는다
  await settled(observer);
  const before = await storageOf(observer);
  const count = await writes(one);

  await pageshow(one);
  await guide(one);
  assert.equal(await title(one), "다른 탭으로 넘겨줬어요");
  await pagehide(one);
  await settled(observer);
  assert.equal(await writes(one), count);
  assert.deepEqual(await storageOf(observer), before);
  assert.equal(before["sudoku.current"] && JSON.parse(before["sudoku.current"]).board[theirs] !== "0", true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("A7(합성 이벤트): 돌아왔을 때 다른 탭이 저장 중이면 가로채지 않고 넘겨준다", async () => {
  const { ctx, tab, lab, errors } = await profile();
  const one = await tab();
  await openPuzzle(one);
  await settled(one);
  const observer = await lab();
  await pagehide(one);
  await waitForHeld(observer, "sudoku.writer", false);
  const two = await tab();
  const count = await writes(one);
  await pageshow(one);
  await guide(one);
  assert.equal(await writes(one), count);
  assert.equal(await two.locator("#writer-panel").count(), 0, "저장 중인 탭은 그대로다");
  await openPuzzle(two, 777);
  assert.equal((await read(two, "sudoku.current")).seed, 777);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("첫 화면: 시작 저장이 끝나기 전에는 조작할 수 없다", async () => {
  const { ctx, raw, lab, errors } = await profile();
  const observer = await lab();
  await observer.evaluate(() => localStorage.setItem("sudoku.settings", "{broken"));
  const page = await raw({ init: holdStartupWrites });
  await page.locator("#mode-list .menu-row").first().waitFor({ state: "attached" });
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#mode-list .menu-row").first().isVisible(), false);
  assert.equal(await page.locator("#open-records").isVisible(), false);
  assert.equal(await page.locator("#daily-puzzle").isVisible(), false);
  assert.equal(await page.locator("#open-settings").isVisible(), false);
  assert.equal(await read(observer, "sudoku.unreadable"), null, "시작 저장은 아직이다");
  await page.evaluate(() => /** @type {any} */ (window).__openWrites());
  await ready(page);
  assert.equal(await page.locator("#open-settings").isVisible(), true);
  assert.equal(await page.locator("#daily-puzzle").isVisible(), true);
  assert.equal((await read(observer, "sudoku.unreadable"))[0].key, "sudoku.settings", "보일 때는 이미 저장했다");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("첫 화면: 게임을 읽는 동안(load 뒤)에도 머리글과 첫 화면을 누를 수 없다(개발용 index.html)", async () => {
  const server = await startSourceServer(path.join(import.meta.dirname, "..", ".."));
  const ctx = await env.browser.newContext();
  try {
    const page = await ctx.newPage();
    let send;
    const held = new Promise(resolve => (send = resolve));
    await page.route("**/js/start.js", async route => {
      await held;
      await route.continue();
    });
    await page.goto(server.origin); // load까지
    for (const id of ["#open-records", "#daily-puzzle", "#open-settings"])
      assert.equal(await page.locator(id).isVisible(), false, `리스너가 붙기 전의 ${id}`);
    send();
    await ready(page);
    await openSettings(page, "data");
    await page.locator("#backup-export").waitFor();
  } finally {
    await ctx.close();
    await server.close();
  }
});

test("A8: 공유 링크로 연 두 번째 탭은 주소를 남기고, 넘겨받으면 그 링크의 판이 열린다", async () => {
  const { ctx, tab, waiting, errors } = await profile();
  const one = await tab();
  const two = await waiting({ hash: "#puzzle=easy-777" });
  assert.equal(new URL(two.url()).hash, "#puzzle=easy-777");
  await two.locator("#writer-continue").click();
  await waitBoard(two);
  assert.match(await two.locator("#session-title").textContent(), /777/);
  await guide(one);

  // 진행 중인 판이 있으면 한 탭일 때와 같이 목록에 받은 퍼즐로 보인다
  const made = generate(777, "easy");
  await placeAnswer(two, made);
  await settled(two);
  const three = await waiting({ hash: "#puzzle=easy-4242" });
  await takeOver(three);
  await three.locator("#incoming-puzzle").click();
  await waitBoard(three);
  assert.match(await three.locator("#session-title").textContent(), /4242/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 미리 렌더링한 문서의 합성: 화면에 나올 때(__activate)까지 잠금 요청이 미뤄지고 document.prerendering이 참이다 */
const prerendered = () => {
  let active = false;
  let open;
  const gate = new Promise(resolve => (open = resolve));
  Object.defineProperty(Document.prototype, "prerendering", { configurable: true, get: () => !active });
  const request = LockManager.prototype.request;
  LockManager.prototype.request = function (name, ...rest) {
    if (active) return request.call(this, name, ...rest);
    const signal = rest.length > 1 ? rest[0].signal : undefined;
    return new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason));
      void gate.then(() => signal?.aborted || request.call(this, name, ...rest).then(resolve, reject));
    });
  };
  /** @type {any} */ (window).__activate = () => {
    active = true;
    open();
    document.dispatchEvent(new Event("prerenderingchange"));
  };
};

test("미리 렌더링(합성): 화면에 나온 뒤에 잠금을 얻어, 다른 탭이 없으면 안내가 뜨지 않고 있으면 뜬다", async () => {
  const { ctx, tab, raw, errors } = await profile();
  const one = await raw({ init: prerendered });
  await one.waitForTimeout(1500); // 잠금을 기다리는 시간(1초)보다 길게
  assert.equal(await one.locator("#writer-panel").count(), 0);
  assert.equal(await writes(one), 0, "화면에 나오기 전에는 쓰지 않는다");
  await one.evaluate(() => /** @type {any} */ (window).__activate());
  await ready(one);
  assert.equal(await one.locator("#writer-panel").count(), 0);
  await one.close();

  await tab();
  const two = await raw({ init: prerendered });
  await two.evaluate(() => /** @type {any} */ (window).__activate());
  await guide(two);
  assert.equal(await title(two), "다른 탭에서 열려 있어요");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("조립 중 예외: 빈 화면 대신 안내와 다시 열기가 보이고, 저장된 값은 그대로다", async () => {
  const { ctx, tab, raw, errors } = await profile({ viewport: { width: 320, height: 640 } });
  const first = await tab();
  const made = await openPuzzle(first);
  const at = await placeAnswer(first, made);
  await settled(first);
  await first.locator("#go-home").click();
  await settled(first);
  const before = await storageOf(first);
  await first.close();
  const page = await raw({
    init: () => {
      const real = window.matchMedia;
      window.matchMedia = query => {
        // main.js가 최상위에서 읽는 폭. 한 번 다시 열면 정상으로 돌아온다
        if (query === "(max-width: 680px)" && !sessionStorage.getItem("fixed")) throw new Error("assembly");
        return real.call(window, query);
      };
    },
  });
  await guide(page);
  assert.equal(await title(page), "게임을 여는 중에 멈췄어요");
  assert.equal(await page.locator("#writer-continue").innerText(), "다시 열기");
  assert.equal(await page.locator("#menu").isVisible(), false);
  assert.deepEqual(await audit(page), []);
  assert.deepEqual(await storageOf(page), before);
  assert.deepEqual(errors, ["assembly"], "오류는 숨기지 않는다");
  await page.evaluate(() => sessionStorage.setItem("fixed", "1"));
  await Promise.all([page.waitForEvent("load"), page.locator("#writer-continue").click()]);
  await ready(page);
  await continueGame(page);
  assert.equal(await cell(page, at).textContent(), String(made.solution[at]));
  await ctx.close();
});

/** 보이는 버튼의 내용이 아래 턱(3px)을 뺀 면의 가운데에 있고, 가로로 넘치지 않는다 */
const audit = page =>
  page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > window.innerWidth) problems.push("가로 넘침");
    for (const b of document.querySelectorAll(".btn")) {
      const box = b.getBoundingClientRect();
      if (!box.width || getComputedStyle(b).visibility === "hidden") continue;
      if (box.right > window.innerWidth + 0.5 || box.left < -0.5) problems.push(`화면 밖 ${b.id}`);
      if (b.scrollWidth > b.clientWidth + 1) problems.push(`내용 넘침 ${b.id}`);
      const kids = [...b.children].filter(k => getComputedStyle(k).display !== "none");
      const top = Math.min(...kids.map(k => k.getBoundingClientRect().top));
      const bottom = Math.max(...kids.map(k => k.getBoundingClientRect().bottom));
      const off = (top + bottom) / 2 - (box.top + box.bottom - 3) / 2;
      if (Math.abs(off) > 1) problems.push(`가운데 어긋남 ${b.id} ${off.toFixed(2)}px`);
    }
    return problems;
  });

for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 320, height: 640 }, true],
]) {
  test(`A9 ${viewport.width}px: 안내 화면은 넘치지 않고 버튼이 가운데 맞으며, 넘겨받은 판의 좌표가 같다`, async () => {
    const { ctx, tab, waiting, errors } = await profile({ viewport, hasTouch: mobile, isMobile: mobile });
    const one = await tab();
    const made = await openPuzzle(one);
    const rect = page => page.locator("#board").boundingBox();
    await one.locator("#go-home").click();
    await continueGame(one);
    const board = await rect(one);
    await settled(one);
    const two = await waiting();
    assert.deepEqual(await audit(two), []);
    await takeOver(two);
    await guide(one);
    assert.deepEqual(await audit(one), []);
    await continueGame(two);
    assert.deepEqual(await rect(two), board, "판 좌표 계약");
    // 저장 못 한 진행이 있어 버튼이 둘인 안내
    await two.evaluate(() => /** @type {any} */ (window.__faults = true));
    await cell(two, blanks(made)[0]).click();
    if (mobile) await two.locator(`#pad [data-value="${made.solution[blanks(made)[0]]}"]`).click();
    else await two.keyboard.press(String(made.solution[blanks(made)[0]]));
    await two.locator("#save-status[open]").waitFor();
    await Promise.all([one.waitForEvent("load"), one.locator("#writer-continue").click()]);
    await ready(one);
    await guide(two);
    await two.locator("#writer-backup").waitFor();
    assert.deepEqual(await audit(two), []);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
