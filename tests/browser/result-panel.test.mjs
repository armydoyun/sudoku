// 결과 패널: 판을 덮지 않고 입력 영역 자리(판 아래, 넓으면 오른쪽 열)에 온다 — 판은 0px, 패드·도구는 탭 순서·읽기에서 빠지고,
// 한 화면에 들어가며, 모든 행동은 패널이나 "더 보기" 창에서 닿고, 다음 퍼즐을 열면 원래 배치로 돌아온다.
// 빌드한 한 파일 배포본을 로컬 HTTP로 연다(환경은 helpers/single-file.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, closeByEscape, openResultMore, waitBoard } from "./helpers/app.mjs";

const env = singleFileSuite("result-panel");

const openApp = async ({ storage, width = 1280, height = 800, mobile = false, init = undefined }) => {
  const ctx = await env.browser.newContext({
    viewport: { width, height },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  await ctx.addInitScript(data => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${env.origin}/index.html`);
  await page.locator("#continue-game").click();
  await waitBoard(page);
  return { ctx, page, errors };
};

/** 마지막 한 칸만 남긴 판과 그 답 */
const lastMove = (seed, difficulty, patch = {}, settings = undefined) => {
  const g = createGame(seed, difficulty);
  const blanks = g.puzzle.flatMap((d, i) => (d ? [] : [i]));
  const at = /** @type {number} */ (blanks.pop());
  for (const i of blanks) g.board[i] = g.solution[i];
  Object.assign(g, { attemptId: `panel-${seed}`, elapsed: 522_000 }, patch);
  return {
    storage: { "sudoku.current": serializeGame(g), ...(settings ? { "sudoku.settings": settings } : {}) },
    moves: [[at, g.solution[at]]],
  };
};
const CLASSIC = { mistakes: "off", showMistakes: false, mistakeLimit: 0 };
/** 실수 세 번으로 끝나는 판 */
const failing = () => {
  const g = createGame(4242, "medium");
  g.attemptId = "panel-fail";
  const wrong = g.puzzle
    .flatMap((d, i) => (d ? [] : [i]))
    .slice(0, 3)
    .map(i => [i, (g.solution[i] % 9) + 1]);
  return { storage: { "sudoku.current": serializeGame(g), "sudoku.settings": { mistakeLimit: 3 } }, moves: wrong };
};
const CASES = {
  "완료(업적 다섯)": lastMove(8, "expert-plus"),
  클래식: lastMove(8, "hard-plus", { mistakes: 2 }, CLASSIC),
  "실수 제한": failing(),
};

const end = async (page, moves) => {
  for (const [at, digit] of moves) {
    await cell(page, at).click();
    await page.keyboard.press(String(digit));
  }
  await page.locator("#result-card:not([hidden])").waitFor();
};

/** 문서 좌표의 자리(보이지 않으면 null) */
const boxes = (page, selectors) =>
  page.evaluate(
    list =>
      list.map(selector => {
        const node = document.querySelector(selector);
        if (!node?.getClientRects().length) return null;
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x + scrollX, y + scrollY, width, height];
      }),
    selectors
  );
const INPUTS = ["#input-controls", "#pad", "#play-controls", "#hint-panel", "#mode-tools", ".strip-slot", "#key-guide"];

const audit = page =>
  page.evaluate(() => {
    const card = document.querySelector("#result-card");
    const panel = card.getBoundingClientRect();
    const board = document.querySelector("#board").getBoundingClientRect();
    const spills = [...card.querySelectorAll("h2, p, button")]
      .filter(e => e.getClientRects().length)
      .filter(e => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const text = range.getBoundingClientRect();
        return text.left < panel.left || text.right > panel.right || e.scrollWidth > e.clientWidth + 1;
      })
      .map(e => e.id);
    return {
      overlap:
        panel.left < board.right - 0.5 &&
        board.left < panel.right - 0.5 &&
        panel.top < board.bottom - 0.5 &&
        board.top < panel.bottom - 0.5,
      onScreen: panel.top >= 0 && panel.bottom <= innerHeight,
      scrollY: Math.max(0, document.documentElement.scrollHeight - innerHeight),
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      spills,
    };
  });

/** 정렬(1px 안): 좌우 끝(한 열은 계기판과, 버튼 줄끼리)·버튼 열 폭·두 열이면 위 끝(계기판 위나 바로 아래)·빈 면 없음(내용 높이) */
const alignment = page =>
  page.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    const near = (...v) => Math.max(...v) - Math.min(...v) <= 1;
    const [card, hud, board, next, title] = ["#result-card", ".hud", "#board", "#result-next", ".result-head"].map(box);
    const row = [...document.querySelectorAll("#result-home, #result-share, #result-more")].map(e =>
      e.getBoundingClientRect()
    );
    const beside = card.left >= board.right;
    return {
      sides:
        (beside || (near(card.left, hud.left) && near(card.right, hud.right))) &&
        near(next.left, row[0].left) &&
        near(next.right, row.at(-1).right),
      columns:
        near(...row.map(r => r.width)) && near(...row.map(r => r.top)) && near(next.height, ...row.map(r => r.height)),
      top: !beside || near(card.top, hud.top) || (card.top >= hud.bottom && card.top - hud.bottom <= 16),
      // 패널 안 위아래 빈 면: 첫 줄 위와 마지막 버튼 아래에 묶음 간격(16px)과 테두리까지만
      snug: title.top - card.top <= 21 && card.bottom - row[0].bottom <= 21,
    };
  });

for (const [width, height, mobile] of /** @type {const} */ ([
  [412, 760, true],
  [390, 844, true],
  [360, 660, true],
  [320, 568, true],
  [844, 390, true],
  [1280, 800, false],
]))
  test(`${width}×${height}: 결과 패널은 판을 가리지 않고 한 화면에 들어가며, 패드·도구가 빠졌다가 다시 풀면 돌아온다`, async () => {
    for (const [name, { storage, moves }] of Object.entries(CASES)) {
      const { ctx, page, errors } = await openApp({ storage, width, height, mobile });
      const before = await boxes(page, ["#board", ".hud", ...INPUTS]);
      await end(page, moves);
      const after = await boxes(page, ["#board", ".hud", ...INPUTS]);
      assert.deepEqual(after.slice(0, 2), before.slice(0, 2), `${name}: 판과 계기판은 0px`);
      assert.deepEqual(
        after.slice(2),
        INPUTS.map(() => null),
        `${name}: 입력 영역은 자리도 없다`
      );
      assert.deepEqual(
        await audit(page),
        { overlap: false, onScreen: true, scrollY: 0, overflowX: 0, spills: [] },
        name
      );
      assert.deepEqual(
        await alignment(page),
        { sides: true, columns: true, top: true, snug: true },
        `${name}: 끝과 열 맞춤`
      );
      assert.equal(await page.evaluate(() => document.activeElement?.id), "result-next", name);
      assert.match((await page.locator("#sr-status").textContent()) ?? "", /^(완성|실수)/, name);
      // 접근성 트리에도 패드·도구가 없다
      assert.doesNotMatch(await page.locator("#stage").ariaSnapshot(), /숫자 입력|기본 조작|힌트와 도구|키보드 조작/);
      // 목록으로 나가지 않고 이어서: 실패는 같은 판을, 완료는 새 판을 연다 → 원래 배치
      await page.locator("#result-next").click();
      await page.locator("#result-card").waitFor({ state: "hidden" });
      await waitBoard(page);
      assert.deepEqual(await boxes(page, ["#board", ".hud", ...INPUTS]), before, `${name}: 원래 배치로 돌아온다`);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  });

test("모든 행동에 닿는다: 패널의 넷과 더 보기 창(난이도·같은 판·즐겨찾기·실수 횟수·새 업적·분석)을 Tab으로, Esc·뒤로가기는 창부터 닫는다", async () => {
  const { storage, moves } = CASES["클래식"];
  const { ctx, page, errors } = await openApp({ storage, width: 390, height: 844, mobile: true });
  await end(page, moves);
  const walk = async count => {
    const ids = [await page.evaluate(() => document.activeElement?.id)];
    for (let i = 1; i < count; i++) {
      await page.keyboard.press("Tab");
      ids.push(await page.evaluate(() => document.activeElement?.id));
    }
    return ids;
  };
  assert.deepEqual(await walk(4), ["result-next", "result-home", "result-share", "result-more"]);
  await page.keyboard.press("Enter");
  await page.locator("#result-tools[open]").waitFor();
  for (const id of ["result-level", "result-again", "result-favorite", "result-reveal", "result-rating"])
    assert.ok(await page.locator(`#result-tools #${id}`).isVisible(), id);
  // 패널에서 줄인 업적은 창에 모두 있다
  const short = (await page.locator("#result-achievements").textContent()) ?? "";
  const all = (await page.locator("#result-achievements-all").innerText()).split(" · ");
  assert.equal(short, `새 업적 ${all.length}개 · ${all[0]} 외 ${all.length - 1}개`);
  await page.locator("#result-level").focus();
  assert.deepEqual(await walk(4), ["result-level", "result-again", "result-favorite", "result-reveal"]);
  await closeByEscape(page, "#result-tools");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "result-more");
  await openResultMore(page);
  await page.goBack();
  await page.locator("#result-tools").waitFor({ state: "hidden" });
  assert.ok(await page.locator("#result-card").isVisible(), "뒤로가기 한 번은 창만 닫는다");
  // 난이도를 고르면 창이 닫히고 그 난이도의 새 판이 열린다
  await openResultMore(page);
  await page.locator("#result-level").click();
  await page.locator('#result-level-list [data-value="easy"]').click();
  await page.locator("#result-card").waitFor({ state: "hidden" });
  await waitBoard(page);
  assert.equal(await page.locator("#hud-difficulty").textContent(), "쉬움");
  assert.equal(await page.locator("#result-tools").isVisible(), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("상태 줄: 난이도 바꾸기가 실패하면 패널에 알리고 더 보기로 초점이 돌아오며, 공유 결과도 패널에 보인다", async () => {
  const { storage, moves } = CASES["완료(업적 다섯)"];
  const { ctx, page } = await openApp({
    storage,
    width: 360,
    height: 660,
    mobile: true,
    init: () => {
      // 새 퍼즐 만들기가 늘 실패하는 Worker
      window.Worker = /** @type {any} */ (
        class {
          onmessage = /** @type {null | ((e: object) => void)} */ (null);
          postMessage(m) {
            setTimeout(() => this.onmessage?.({ data: { id: m.id, error: "boom" } }));
          }
          terminate() {}
        }
      );
      Object.defineProperty(navigator, "share", { value: undefined });
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} } });
    },
  });
  await end(page, moves);
  const layout = () => boxes(page, ["#board", "#result-title", "#result-next", "#result-more"]);
  const before = await layout();
  await openResultMore(page);
  await page.locator("#result-level").click();
  await page.locator('#result-level-list [data-value="easy"]').click();
  await page.locator("#result-status", { hasText: "새 퍼즐을 만들지 못했어요" }).waitFor();
  assert.equal(await page.locator("#result-tools").isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "result-more");
  assert.ok(await page.locator("#result-next").isEnabled());
  assert.deepEqual(await layout(), before, "글이 생겨도 판과 버튼은 제자리");
  await page.locator("#result-share").click();
  await page.locator("#result-status", { hasText: "링크를 복사했어요" }).waitFor();
  const line = await page.locator("#result-status").boundingBox();
  assert.ok(line && line.y >= 0 && line.y + line.height <= 660, `상태 줄이 화면 안: ${JSON.stringify(line)}`);
  await ctx.close();
});

test("더 보기 → 해법 상세 → 연습하기: 상세를 닫으면 창으로 돌아오고, 연습 판(새 판·저장해 둔 판)에는 창이 남지 않는다", async () => {
  const { storage, moves } = CASES["클래식"];
  const { ctx, page, errors } = await openApp({ storage, width: 412, height: 760, mobile: true });
  await end(page, moves);
  const openPointing = async () => {
    await openResultMore(page);
    await page.locator('#result-techniques [data-technique="pointing"]').click();
    await page.locator("#technique[open]").waitFor();
  };
  const onPracticeBoard = async () => {
    await page.locator("#technique").waitFor({ state: "hidden" });
    await page.locator("#session-title", { hasText: "연습" }).waitFor();
    await waitBoard(page);
    assert.equal(await page.locator("#result-tools").isVisible(), false, "더 보기 창이 남지 않는다");
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.waitForFunction(() => document.activeElement?.classList.contains("cell"));
  };

  // 상세만 닫으면(버튼·Esc·뒤로가기) "더 보기" 창으로 돌아온다
  await openPointing();
  for (const close of [
    () => page.locator("#technique-close").click(),
    () => page.keyboard.press("Escape"),
    () => page.goBack(),
  ]) {
    if (!(await page.locator("#technique").isVisible()))
      await page.locator('#result-techniques [data-technique="pointing"]').click();
    await close();
    await page.locator("#technique").waitFor({ state: "hidden" });
    assert.ok(await page.locator("#result-tools").isVisible());
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-technique") === "pointing");
  }

  // 새 연습 판
  await page.locator('#result-techniques [data-technique="pointing"]').click();
  await page.locator("#technique-practice").click();
  await onPracticeBoard();
  // 뒤로가기 한 번은 창 없이 연습 판에서 물러난다(일시정지)
  await page.goBack();
  await page.locator("#pause-card").waitFor();

  // 저장해 둔 연습 판을 이어 여는 경로: 메뉴를 거쳐 새 판을 완성하고 같은 해법을 다시 연습한다
  await page.evaluate(
    current => localStorage.setItem("sudoku.current", current),
    JSON.stringify({ ...storage["sudoku.current"], attemptId: "panel-again" })
  );
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await end(page, moves);
  await openPointing();
  await page.locator("#technique-practice").click();
  await onPracticeBoard();
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 공유 창이 없는 기기: 복사한 글을 window.copied에 모은다 */
const captureCopies = () => {
  const list = /** @type {string[]} */ ([]);
  Object.assign(window, { copied: list });
  Object.defineProperty(navigator, "share", { value: undefined });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => void list.push(text) } });
};
const copies = page => page.evaluate(() => /** @type {any} */ (window).copied);

test("머리글 공유: 완료·실수 제한 화면에서는 화면에 있는 판을 복사하고, 새 판을 만드는 동안에는 누를 수 없다", async () => {
  const won = lastMove(11, "intro", {}, { mistakeLimit: 3 });
  const { ctx, page, errors } = await openApp({
    storage: won.storage,
    init: `(${captureCopies})();
      // 이 뒤의 새 퍼즐 요청은 시험이 놓아줄 때까지 Worker에 보내지 않는다
      window.held = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (...args) {
        if (window.holding) window.held.push(() => post.apply(this, args));
        else post.apply(this, args);
      };`,
  });
  const share = page.locator("#share-game");
  await end(page, won.moves);
  await share.click();
  await page.locator("#result-status", { hasText: "링크를 복사했어요" }).waitFor();
  assert.match((await copies(page)).at(-1), /#puzzle=intro-11$/, "완료 화면");

  // 만드는 중: 화면에 판이 없다
  await page.locator("#result-home").click();
  await page.evaluate(() => Object.assign(window, { holding: true }));
  await page.locator("#open-seed").fill("4242");
  await page.locator("#open-difficulty").click();
  await page.locator('#open-difficulty-list [data-value="medium"]').click();
  await page.locator("#open-seed-go").click();
  await page.locator(".board-wrap.is-loading").waitFor();
  assert.equal(await share.isDisabled(), true, "만드는 중");
  await page.waitForFunction(() => /** @type {any} */ (window).held.length > 0);
  await page.evaluate(() => {
    Object.assign(window, { holding: false });
    for (const send of /** @type {any} */ (window).held.splice(0)) send();
  });
  await waitBoard(page);
  assert.equal(await share.isDisabled(), false);

  await end(page, failing().moves);
  await share.click();
  await page.locator("#result-status", { hasText: "링크를 복사했어요" }).waitFor();
  const all = await copies(page);
  assert.equal(all.length, 2);
  assert.match(all[1], /보통 No\. 4242[^]*#puzzle=medium-4242$/, "실수 제한 화면은 앞서 완성한 판이 아니라 이 판");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("머리글 공유: 앞서 완성한 판이 없어도 실수 제한 화면의 판을 복사한다", async () => {
  const { storage, moves } = CASES["실수 제한"];
  const { ctx, page, errors } = await openApp({ storage, init: captureCopies });
  await end(page, moves);
  await page.locator("#share-game").click();
  await page.locator("#result-status", { hasText: "링크를 복사했어요" }).waitFor();
  assert.match((await copies(page))[0], /#puzzle=medium-4242$/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("결과 공유: 오답 횟수 표시를 끄면 공유 글에도 실수를 적지 않는다", async () => {
  for (const [settings, shown] of /** @type {Array<[object, boolean]>} */ ([
    [CLASSIC, false],
    [{ showMistakes: true }, true],
  ])) {
    const { storage, moves } = lastMove(8, "hard-plus", { mistakes: 2 }, settings);
    const { ctx, page, errors } = await openApp({ storage, init: captureCopies });
    await end(page, moves);
    await page.locator("#result-share").click();
    await page.locator("#result-status", { hasText: "링크를 복사했어요" }).waitFor();
    const [text] = await copies(page);
    assert.match(text, /완성 · 08:4\d · 힌트 없이/);
    assert.equal(/실수/.test(text), shown, text);
    if (shown) assert.match(text, / · 실수 2\n/);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

// ---- 성장 피드백(GROWTH-01): 평균 비교 한 줄 · 최근 흐름 · 다음 업적 ----

/** 같은 난이도의 앞선 완료 이력(오래된 것부터) */
const pastAttempts = times => ({
  v: 1,
  items: times.map((elapsed, k) => {
    const g = createGame(100 + k, "medium");
    return {
      puzzleKey: `puzzle=medium-${100 + k}`,
      puzzle: g.puzzle.join(""),
      difficulty: "medium",
      seed: 100 + k,
      daily: null,
      custom: false,
      rating: null,
      attemptId: `past-${k}`,
      elapsed,
      mistakes: 0,
      hints: 0,
      completedAt: 1_700_000_000_000 + k,
    };
  }),
});
const PAST = [610, 480, 720, 555, 505, 655, 430, 590, 700, 530, 615].map(s => s * 1000);

/** 앞선 평균이 10:00인 판. timed만 바꿔 평균 줄이 있는 화면과 없는 화면을 나머지가 같게 만든다 */
const grown = ({ elapsed = 522_000, timed = 20, best = 400_000, history = PAST, extra = {}, patch = {} } = {}) => {
  const move = lastMove(4242, "medium", { elapsed, ...patch });
  const entry = { best, cleanBest: best, wins: 20, cleanWins: 20, perfectWins: 20, totalMs: timed * 600_000, timed };
  Object.assign(move.storage, {
    "sudoku.records": { levels: { medium: entry }, streak: { current: 0, best: 0 }, ...extra },
    ...(history.length ? { "sudoku.history": pastAttempts(history) } : {}),
  });
  return move;
};

const panel = page =>
  page.evaluate(() => {
    const card = document.querySelector("#result-card");
    const note = card.querySelector("#result-note");
    const compare = note.querySelector(".result-compare");
    const lines = note.getClientRects().length ? parseFloat(getComputedStyle(note).lineHeight) : 0;
    return {
      height: card.getBoundingClientRect().height,
      note: note.textContent,
      line: lines || parseFloat(getComputedStyle(card.querySelector("#result-achievements")).lineHeight) || 20,
      color: compare && getComputedStyle(compare).color,
      text: getComputedStyle(card.querySelector("#result-title")).color,
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      scrollY: Math.max(0, document.documentElement.scrollHeight - innerHeight),
    };
  });

const finishGrown = async (options, size) => {
  const { storage, moves } = grown(options);
  const opened = await openApp({ storage, mobile: size.width < 700, ...size });
  await end(opened.page, moves);
  return opened;
};

test("평균 비교: 빠름·느림·같음을 보통 글자색 한 줄로 더하고, 최고 기록이 있으면 그 줄에 잇는다", async () => {
  for (const [elapsed, expected] of /** @type {const} */ ([
    [522_000, "평균보다 01:18 빠름"],
    [700_000, "평균보다 01:40 느림"],
    [600_000, "평균과 같음"],
    [300_000, "첫 기록"],
  ])) {
    const first = expected === "첫 기록";
    const { ctx, page, errors } = await finishGrown(
      { elapsed, ...(first ? { best: null } : {}) },
      { width: 390, height: 844 }
    );
    const seen = await panel(page);
    assert.equal(seen.note, first ? "첫 기록 · 힌트 없이 · 평균보다 05:00 빠름" : expected);
    assert.equal(seen.color, seen.text, "느려도 강조색·빨강이 아니라 보통 글자색");
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("평균 비교: 패널은 많아야 한 줄만큼 길어지고, 320px에서 넘치지 않으며 가장 많은 글도 스크롤이 없다", async () => {
  const most = {
    elapsed: 300_000,
    patch: { daily: "2026-01-02" },
    extra: {
      streak: { current: 9, best: 9 },
      daily: { done: { "2026-01-01": 700_000 }, current: 6, best: 6, last: "2026-01-01" },
    },
  };
  for (const size of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
    { width: 1280, height: 800 },
  ])
    for (const [name, options] of Object.entries({ "평균 줄만": {}, "가장 많은 글": most })) {
      const measured = [];
      for (const timed of [2, 20]) {
        const { ctx, page, errors } = await finishGrown({ ...options, timed }, size);
        measured.push(await panel(page));
        assert.deepEqual(errors, []);
        await ctx.close();
      }
      const [without, withAverage] = measured;
      const label = `${size.width}×${size.height} ${name}`;
      assert.doesNotMatch(without.note ?? "", /평균/, `${label}: 3판 미만이면 줄이 없다`);
      assert.match(withAverage.note ?? "", /평균보다 \d\d:\d\d 빠름$/, label);
      // 한 줄 + 묶음 안 간격
      const grew = withAverage.height - without.height;
      assert.ok(grew <= withAverage.line + 5, `${label}: ${grew}px 늘었다`);
      assert.deepEqual([withAverage.overflowX, withAverage.scrollY], [0, 0], label);
    }
});

test("더 보기: 최근 10판 막대(이번 판만 강조)·평균선·글과, 비율이 가장 높은 다음 업적 하나", async () => {
  for (const size of [
    { width: 320, height: 568 },
    { width: 1280, height: 800 },
  ]) {
    const { ctx, page, errors } = await finishGrown({}, size);
    await openResultMore(page);
    const trend = page.locator("#result-trend");
    assert.equal(await trend.locator(".trend-bar").count(), 10);
    assert.equal(await trend.locator(".trend-bar.is-now").count(), 1);
    assert.equal(await trend.locator(".trend-bar").last().getAttribute("class"), "trend-bar is-now");
    assert.equal(await trend.locator(".trend-summary").textContent(), "최근 10판: 가장 빠름 07:10, 가장 느림 12:00");
    assert.equal(await trend.locator(".trend-keys").textContent(), "이전 평균 10:00이번 판 08:42");
    const goal = page.locator("#result-next-goal .achievement");
    assert.equal(await goal.count(), 1);
    assert.equal(await goal.locator(".achievement-progress").textContent(), "21/100");
    const layout = await page.evaluate(() => {
      const body = document.querySelector("#result-tools .dialog-body");
      const plot = document.querySelector(".trend-plot").getBoundingClientRect();
      const bars = [...document.querySelectorAll(".trend-bar")].map(e => e.getBoundingClientRect());
      return {
        overflowX: body.scrollWidth - body.clientWidth,
        inside: bars.every(b => b.left >= plot.left - 0.5 && b.right <= plot.right + 0.5 && b.height >= 2),
      };
    });
    assert.deepEqual(layout, { overflowX: 0, inside: true });
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("성장 피드백: 이력을 지웠으면 흐름만 없고, 이미 센 판·직접 입력에는 아무것도 없다", async () => {
  const size = { width: 390, height: 844 };
  const see = async options => {
    const { storage, moves } = grown(options.grown);
    const { ctx, page, errors } = await openApp({ storage, mobile: true, ...size });
    // 다른 탭이 먼저 끝낸 상황: 판을 연 뒤에 이 시도 ID가 끝낸 목록에 들어온다
    if (options.done)
      await page.evaluate(done => localStorage.setItem("sudoku.attempts", JSON.stringify({ done })), options.done);
    await end(page, moves);
    const note = (await page.locator("#result-note").textContent()) ?? "";
    await openResultMore(page);
    const found = {
      compare: /평균/.test(note),
      trend: await page.locator("#result-trend").count(),
      goal: await page.locator("#result-next-goal").count(),
    };
    assert.deepEqual(errors, []);
    await ctx.close();
    return found;
  };
  // 평균은 기록(집계)에서, 흐름은 이력에서 온다: 집계에서 과거를 만들어 내지 않는다
  assert.deepEqual(await see({ grown: { history: [] } }), { compare: true, trend: 0, goal: 1 });
  assert.deepEqual(await see({ grown: { history: PAST.slice(0, 1) } }), { compare: true, trend: 0, goal: 1 });
  const none = { compare: false, trend: 0, goal: 0 };
  assert.deepEqual(await see({ grown: {}, done: ["panel-4242"] }), none, "이미 센 판");
  assert.deepEqual(await see({ grown: { patch: { custom: true } } }), none, "직접 입력");
});
