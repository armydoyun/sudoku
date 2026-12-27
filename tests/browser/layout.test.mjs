// 화면·출력 계약: 반응형 가로 넘침, 버튼 정렬, 보드 문서 좌표 안정성, 인쇄, 브라우저 배율.
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePuzzle as generate } from "../../js/core/generator.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  openPuzzle,
  waitBoard,
  cell,
  solveAll,
  waitHint,
  openHomeRow,
  homeTab,
  openSettings,
} from "./helpers/app.mjs";

const env = singleFileSuite("layout");
const openApp = createOpenApp(env);

test("퍼즐 인쇄: 320px에서 원본과 풀던 판을 구분하고 정답을 A4 별도 페이지에 담는다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 740 }, mobile: true });
  try {
    const { puzzle, solution } = await openPuzzle(page, SEED, "intro");
    const [first, second] = puzzle.flatMap((digit, i) => (digit ? [] : [i]));
    await cell(page, first).click();
    await page.keyboard.press(String(solution[first]));
    await cell(page, second).click();
    await page.keyboard.press("N");
    await page.keyboard.press(String(solution[second]));
    await page.keyboard.press("K");
    await page.keyboard.press("3");
    await page.locator("#open-game-menu").click();
    const opener = page.locator("#print-game");
    assert.ok(await opener.isEnabled());
    assert.ok(
      await page.evaluate(() => document.querySelector(".header-actions").getBoundingClientRect().right <= innerWidth)
    );
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "퍼즐 인쇄" });
    const grid = dialog.locator(".print-grid").first();
    assert.deepEqual(await grid.locator("text").allTextContents(), puzzle.filter(Boolean).map(String));
    await dialog.getByRole("button", { name: "풀던 상태" }).click();
    assert.deepEqual(await grid.locator(".print-digit").allTextContents(), [String(solution[first])]);
    assert.deepEqual(await grid.locator(".print-note").allTextContents(), [String(solution[second])]);
    assert.deepEqual(await grid.locator(".print-mark").allTextContents(), ["C"]);
    await dialog.getByRole("switch", { name: "정답지 포함" }).check();
    assert.deepEqual(
      await dialog.locator(".print-grid").last().locator("text").allTextContents(),
      solution.map(String)
    );

    await page.evaluate(() => {
      window.print = () => document.body.setAttribute("data-print-called", "true");
    });
    await dialog.locator("#print-submit").click();
    assert.equal(await page.locator("body").getAttribute("data-print-called"), "true");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#app").isVisible(), false);
    assert.equal(await dialog.isVisible(), false);
    assert.ok(await page.locator("#print-output").isVisible());
    for (const scale of [1, 1.2]) {
      const pdf = await page.pdf({ preferCSSPageSize: true, scale });
      assert.equal(pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length, 2);
    }
    // 한 판짜리 장: 판이 장 폭을 거의 다 쓰고, 남는 아래 자리는 메모 칸
    const sheet = await page.locator("#print-output .print-page").first().boundingBox();
    const board = await page.locator("#print-output .print-grid").first().boundingBox();
    assert.ok(board.width > sheet.width * 0.95, JSON.stringify({ sheet, board }));
    assert.ok(Math.abs(board.width - board.height) < 1);
    const memo = await page.locator("#print-output .print-memo").boundingBox();
    assert.ok(memo.y >= board.y + board.height && memo.y + memo.height <= sheet.y + sheet.height, JSON.stringify(memo));
    await page.emulateMedia({ media: "screen" });
    await dialog.getByRole("switch", { name: "정답지 포함" }).uncheck();
    await dialog.locator("#print-submit").click();
    await page.emulateMedia({ media: "print" });
    const puzzleOnly = await page.pdf({ preferCSSPageSize: true, scale: 1.2 });
    assert.equal(puzzleOnly.toString("latin1").match(/\/Type \/Page\b/g)?.length, 1);
    await page.emulateMedia({ media: "screen" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await cell(page, first).textContent(), String(solution[first]));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("학습지 인쇄: 난이도와 문제 수로 다른 퍼즐을 만들고 문제 번호에 맞는 정답지를 출력한다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await page.locator("#open-worksheet").click();
    const dialog = page.getByRole("dialog", { name: "학습지 인쇄" });
    const print = dialog.locator("#print-submit");
    assert.ok(await print.isDisabled());
    await dialog.locator("#print-difficulty").click();
    await dialog.locator('#print-difficulty-list [data-value="intro"]').click();
    await dialog.locator("#print-quantity").click();
    await dialog.locator('#print-quantity-list [data-value="6"]').click();
    await dialog.locator("#print-generate").click();
    await dialog.getByText("6문제를 만들었어요.").waitFor();
    const problems = dialog.locator(".print-worksheet .print-puzzle");
    assert.equal(await problems.count(), 6);
    assert.equal(await dialog.locator(".print-worksheet").count(), 3);
    assert.equal(await dialog.locator(".print-answer-sheet").count(), 0);
    const captions = await problems.locator("figcaption").allTextContents();
    const seeds = captions.map(caption => Number(/No\. (\d+)$/.exec(caption)?.[1]));
    assert.equal(new Set(seeds).size, 6);

    await dialog.getByRole("switch", { name: "정답지 포함" }).check();
    const answers = dialog.locator(".print-answer-sheet .print-puzzle");
    assert.deepEqual(await answers.locator("figcaption").allTextContents(), captions);
    const boards = await problems.evaluateAll(nodes =>
      nodes.map(node => [...node.querySelectorAll(".print-given")].map(digit => Number(digit.textContent)))
    );
    const solutions = await answers.evaluateAll(nodes =>
      nodes.map(node => [...node.querySelectorAll(".print-grid text")].map(digit => Number(digit.textContent)))
    );
    for (const [i, seed] of seeds.entries()) {
      const expected = generate(seed, "intro");
      assert.deepEqual(boards[i], expected.puzzle.filter(Boolean));
      assert.deepEqual(solutions[i], expected.solution);
    }

    await page.evaluate(() => {
      window.print = () => {};
    });
    await print.click();
    const pageCount = async (/** @type {import("playwright").PDFOptions} */ options) =>
      (await page.pdf(options)).toString("latin1").match(/\/Type \/Page\b/g)?.length;
    assert.equal(
      await pageCount({ preferCSSPageSize: true, scale: 1.2 }),
      4,
      "120%에서도 한 장에 두 문제, 정답지는 장당 9개"
    );
    // 장당 2문제: 두 판이 위아래로 겹치지 않고, 각각 장 높이의 30%보다 크게(한 줄에 하나씩 장을 채운다)
    await page.emulateMedia({ media: "print" });
    const [a, b] = await page.locator("#print-output .print-worksheet").first().locator(".print-grid").all();
    const [boxA, boxB] = [await a.boundingBox(), await b.boundingBox()];
    const sheetBox = await page.locator("#print-output .print-page").first().boundingBox();
    assert.ok(boxA.y + boxA.height <= boxB.y, JSON.stringify({ boxA, boxB }));
    assert.ok(boxA.height > sheetBox.height * 0.3, JSON.stringify({ boxA, sheetBox }));
    assert.ok(boxB.y + boxB.height <= sheetBox.y + sheetBox.height);
    // null: 기본으로 되돌린다("screen"으로 두면 page.pdf도 화면 매체로 그린다)
    await page.emulateMedia({ media: null });

    const compact = dialog.getByRole("button", { name: "장당 4문제" });
    await compact.click();
    assert.equal(await compact.getAttribute("aria-pressed"), "true");
    assert.equal(await dialog.locator(".print-worksheet").count(), 2);
    assert.equal(await dialog.locator(".print-worksheet").first().locator(".print-grid").count(), 4);
    assert.deepEqual(await problems.locator("figcaption").allTextContents(), captions);
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true }), 3);
    assert.equal(await pageCount({ format: "Letter", scale: 1.2 }), 3);

    // 장당 6문제(2열 × 3줄): 여섯 문제가 한 장에
    const dense = dialog.getByRole("button", { name: "장당 6문제" });
    await dense.click();
    assert.equal(await dialog.locator(".print-worksheet").count(), 1);
    assert.equal(await dialog.locator(".print-worksheet .print-grid").count(), 6);
    assert.deepEqual(await problems.locator("figcaption").allTextContents(), captions);
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true, scale: 1.2 }), 2);
    assert.equal(await pageCount({ format: "Letter", scale: 1.2 }), 2);
    await compact.click();
    await dialog.getByRole("switch", { name: "정답지 포함" }).uncheck();
    await print.click();
    assert.equal(await pageCount({ preferCSSPageSize: true, scale: 1.2 }), 2);
    await dialog.locator("#print-quantity").click();
    await dialog.locator('#print-quantity-list [data-value="2"]').click();
    assert.ok(await print.isDisabled());
    assert.equal(await problems.count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), null);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

/**
 * 화면(열린 창이 있으면 그 창)에서 넘치거나 가운데가 어긋난 것. 버튼·세그먼트 칸·목록 줄·도구 줄·드롭다운·키 칸을 모두 본다:
 * 페이지·창 안의 가로 넘침, 화면 밖 컨트롤, 테두리 안쪽을 넘는 글, 턱을 뺀 면의 가운데(버튼·세그먼트 칸)
 */
const audit = page =>
  page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > window.innerWidth)
      problems.push(`가로 넘침 ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    const root = document.querySelector("dialog[open]") ?? document.body;
    const shown = e => {
      const box = e.getBoundingClientRect();
      return box.width > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    for (const e of [root, ...root.querySelectorAll("*")])
      if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth)
        problems.push(`안쪽 가로 넘침 ${e.id || e.className}: ${e.scrollWidth} > ${e.clientWidth}`);
    for (const b of root.querySelectorAll(
      ".btn, .segmented > button, .choice > button, .menu-row, .tool-row, .select, .key-slot"
    )) {
      if (!shown(b)) continue;
      const box = b.getBoundingClientRect();
      const style = getComputedStyle(b);
      const name = b.id || b.textContent;
      if (box.right > window.innerWidth + 0.5 || box.left < -0.5) problems.push(`화면 밖 버튼 ${name}`);
      // 이름이 버튼 폭을 넘치지 않는다(좁은 칸에 아이콘·이름·키캡이 다 들어가는가)
      if (b.scrollWidth > b.clientWidth + 1) problems.push(`내용이 넘침 ${name}: ${b.scrollWidth} > ${b.clientWidth}`);
      // 가운데 맞춘 글은 양쪽으로 넘쳐 scrollWidth에 반만 잡힌다 → 글의 자리를 테두리 안쪽과 직접 견준다
      const left = box.left + parseFloat(style.borderLeftWidth);
      const right = box.right - parseFloat(style.borderRightWidth);
      const texts = [];
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim() || !shown(walker.currentNode.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        texts.push(range.getBoundingClientRect());
      }
      for (const text of texts)
        if (text.left < left - 0.5 || text.right > right + 0.5)
          problems.push(`글이 칸을 넘음 ${name}: ${Math.max(left - text.left, text.right - right).toFixed(1)}px`);
      const segment = !b.classList.length && b.parentElement.matches(".segmented, .choice");
      if (!segment && !b.classList.contains("btn")) continue;
      const kids = segment
        ? texts
        : [...b.children].filter(k => getComputedStyle(k).display !== "none").map(k => k.getBoundingClientRect());
      if (!kids.length) continue;
      const top = Math.min(...kids.map(k => k.top));
      const bottom = Math.max(...kids.map(k => k.bottom));
      const ledge = b.classList.contains("btn-ghost") ? 0 : 3;
      const face = (box.top + box.bottom - ledge) / 2;
      // 내용은 테두리 안, 아래 턱 위에 여유(2px)를 두고 들어가야 한다(줄이 바뀌면 버튼이 그만큼 높아진다)
      const room = parseFloat(style.borderTopWidth) + 2;
      if (top < box.top + room - 0.5 || bottom > box.bottom - ledge - room + 0.5)
        problems.push(
          `내용이 면에 붙음 ${name}: 위 ${(top - box.top).toFixed(1)}px · 아래 ${(box.bottom - bottom).toFixed(1)}px`
        );
      if (Math.abs((top + bottom) / 2 - face) > 1)
        problems.push(`가운데 어긋남 ${name}: ${((top + bottom) / 2 - face).toFixed(2)}px`);
    }
    return problems;
  });

for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 320, height: 640 }, true],
  [{ width: 320, height: 568 }, true],
  [{ width: 320, height: 568 }, false],
]) {
  test(`${viewport.width}×${viewport.height}${mobile ? " 터치" : ""}: 메뉴와 게임 화면이 가로로 넘치지 않고, 버튼 내용은 턱을 뺀 면의 가운데에 있다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile });
    assert.deepEqual(await audit(page), []);
    const { puzzle } = await openPuzzle(page, 2241910108, "easy");
    assert.deepEqual(await audit(page), []);
    assert.equal(await page.locator("#pad").isVisible(), mobile, "패드는 터치 기기에서만");
    assert.equal(await page.locator("#key-guide").isVisible(), !mobile, "키보드 안내는 패드 대신");
    const board = await page.locator("#board").boundingBox();
    assert.ok(board && board.x >= 0 && board.x + board.width <= viewport.width, "판이 화면 안에 있다");
    // 메뉴의 이어서 하기: 좁으면 정보가 다음 줄로 가고 버튼이 그만큼 높아진다(글자가 턱에 걸치지 않는다)
    await cell(page, puzzle.indexOf(0)).click();
    await page.keyboard.press("1");
    await page.keyboard.press("Escape");
    await page.locator("#continue-game").waitFor();
    assert.deepEqual(await audit(page), []);
    // 결과 카드: [목록으로 | 공유 | 다음 퍼즐]이 넘치지 않는다(좁으면 다음 퍼즐이 아랫줄로)
    await page.locator("#continue-game").click();
    await waitBoard(page);
    await page.keyboard.press("z");
    await solveAll(page, generate(2241910108, "easy"));
    assert.deepEqual(await audit(page), []);
    await ctx.close();
  });
}

for (const [viewport, mobile] of [
  [{ width: 390, height: 844 }, true],
  [{ width: 320, height: 568 }, true],
  [{ width: 320, height: 568 }, false],
])
  test(`${viewport.width}×${viewport.height}${mobile ? " 터치" : ""}: 창과 작업 상태마다 글이 칸을 넘지 않고, 창 안이 가로로 넘치지 않는다(U6-3)`, async t => {
    const { ctx, page, errors } = await openApp({ viewport, mobile });
    t.after(() => ctx.close());
    const problems = [];
    const look = async name => problems.push(...(await audit(page)).map(p => `${name}: ${p}`));
    const close = async () => {
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").waitFor({ state: "detached" });
    };
    for (const row of [
      ...["#open-library", "#open-worksheet", "#learn-tutorial", "#open-course", "#open-glossary", "#open-quiz"],
      ...["#open-history", "#open-records", "#open-calendar"],
    ]) {
      await openHomeRow(page, row);
      await page.locator("dialog[open]").waitFor();
      if (row === "#open-quiz") await page.locator(".quiz-option:enabled").first().waitFor();
      await look(row);
      if (row === "#open-glossary") {
        await page.locator("#glossary [data-technique]").first().click();
        await page.locator("#technique-practice").waitFor();
        await look("해법 상세");
        await page.keyboard.press("Escape");
        await page.locator("#technique-practice").waitFor({ state: "hidden" });
      }
      await close();
    }
    for (const section of ["play", "screen", "keys", "hint", "data"]) {
      await openSettings(page, section);
      await look(`설정 ${section}`);
      await close();
    }
    await page.locator("#open-help").click();
    await look("조작법");
    await close();
    await homeTab(page, "play");
    await openPuzzle(page);
    await look("게임");
    for (const [key, name] of [
      ["n", "메모"],
      ["k", "색칠"],
      ["v", "후보 위치"],
      ["p", "일시정지"],
    ]) {
      await page.keyboard.press(key);
      await look(name);
      await page.keyboard.press(key);
    }
    for (const key of ["h", "g"]) {
      await page.keyboard.press(key);
      await waitHint(page);
      await look(`힌트 ${key}`);
      await page.keyboard.press("End");
      await look(`힌트 ${key} 끝`);
      await page.keyboard.press("Escape");
    }
    await page.keyboard.press("t");
    await page.locator("dialog[open]").waitFor();
    await look("풀이 도구");
    await close();
    await page.locator("#open-game-menu").click();
    await look("이 판");
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
  });

// 작업 중 상태 변화는 판의 위치·크기를 바꾸지 않는다 — UI 기준선(docs/UI_ARCHITECTURE_HANDOFF.md)에서 7개 화면 크기 모두 0px였다
for (const [viewport, mobile] of [
  [{ width: 1280, height: 800 }, false],
  [{ width: 390, height: 844 }, true],
  [{ width: 844, height: 390 }, true],
]) {
  test(`${viewport.width}×${viewport.height}${mobile ? " 터치" : ""}: 숫자·메모·색칠·후보 위치·다중 선택·힌트를 바꿔도 판의 문서 좌표와 크기가 그대로다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile });
    const puzzle = await openPuzzle(page);
    const rect = () =>
      page.locator("#board").evaluate(b => {
        const r = b.getBoundingClientRect();
        return [r.x + window.scrollX, r.y + window.scrollY, r.width, r.height];
      });
    const base = await rect();
    const empty = puzzle.puzzle.indexOf(0);
    const steps = /** @type {Array<[string, () => Promise<unknown>]>} */ ([
      ["칸 선택", () => cell(page, empty).click()],
      ["숫자 입력", () => page.keyboard.press("3")],
      ["메모 모드 켜기", () => page.keyboard.press("n")],
      ["메모 입력", () => page.keyboard.press("4")],
      ["메모 모드 끄기", () => page.keyboard.press("n")],
      ["색칠 모드 켜기", () => page.keyboard.press("k")],
      ["색칠 모드 끄기", () => page.keyboard.press("k")],
      ["후보 위치 켜기", () => page.keyboard.press("v")],
      ["후보 위치 끄기", () => page.keyboard.press("v")],
      ["다중 선택 도구", () => page.locator("#play-controls button", { hasText: "다중 선택" }).click()],
      [
        "힌트 열기",
        async () => {
          await page.keyboard.press("h");
          await waitHint(page);
        },
      ],
      ["힌트 닫기", () => page.keyboard.press("Escape")],
    ]);
    for (const [name, act] of steps) {
      await act();
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const now = await rect();
      assert.ok(
        now.every((v, i) => Math.abs(v - base[i]) <= 1),
        `${name}: 판이 움직였다 ${base.map(v => v.toFixed(1))} → ${now.map(v => v.toFixed(1))}`
      );
    }
    await ctx.close();
  });
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 568, height: 320 },
  { width: 681, height: 500 },
  { width: 844, height: 390 },
]) {
  test(`${viewport.width}×${viewport.height} 터치: 보드와 숫자 입력을 첫 화면에서 함께 사용한다`, async () => {
    const { ctx, page } = await openApp({ viewport, mobile: true });
    const { puzzle, solution } = await openPuzzle(page, SEED, "intro");
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= viewport.width);
    // 머리글 버튼은 머리글 안에 들어간다(글꼴이 조금 넓은 환경에서도 화면 밖으로 밀리지 않게 여유를 둔다)
    const header = await page.locator(".app-header").boundingBox();
    const last = await page.locator(".header-actions > :last-child").boundingBox();
    assert.ok(last.x + last.width <= header.x + header.width, JSON.stringify({ header, last }));
    const first = await page.locator(".header-actions > :first-child").boundingBox();
    const title = await page.locator(".session-title").boundingBox();
    assert.ok(title.x + title.width + 8 <= first.x, JSON.stringify({ title, first }));
    for (const selector of ["#board", "#pad [data-value='1']", "#pad [data-value='0']"]) {
      const bounds = await page.locator(selector).boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height, JSON.stringify({ selector, bounds }));
      if (selector === "#board") assert.ok(Math.abs(bounds.width - bounds.height) < 1, JSON.stringify(bounds));
      else assert.ok(bounds.width >= 44 && bounds.height >= 44, JSON.stringify(bounds));
    }
    const at = puzzle.indexOf(0);
    await cell(page, at).tap();
    await page.locator(`#pad [data-value="${solution[at]}"]`).tap();
    assert.equal(await cell(page, at).textContent(), String(solution[at]));
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    if (viewport.width > viewport.height) {
      const hint = page.locator("#hint-step");
      const bounds = await hint.boundingBox();
      assert.ok(bounds.y + bounds.height <= viewport.height, JSON.stringify(bounds));
      await hint.tap();
      await waitHint(page);
      const nav = await page.locator("#hint-nav").boundingBox();
      assert.ok(nav.y >= 0 && nav.y + nav.height <= viewport.height, JSON.stringify(nav));
    }
    await ctx.close();
  });
}

test("UI-03B: 풀이 도구·이 판 창은 1280×800·1280×720·390×844에서 안쪽 스크롤 없이 모두 보인다", async () => {
  for (const [width, height, mobile] of [
    [1280, 800, false],
    [1280, 720, false],
    [390, 844, true],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    await openPuzzle(page);
    for (const [opener, id] of [
      ["#open-play-tools", "play-tools"],
      ["#open-game-menu", "game-menu"],
    ]) {
      await page.locator(opener).click();
      await page.locator(`#${id}[open]`).waitFor();
      const size = await page.evaluate(id => {
        const body = document.querySelector(`#${id} .dialog-body`);
        return { x: body.scrollWidth - body.clientWidth, y: body.scrollHeight - body.clientHeight };
      }, id);
      assert.deepEqual(size, { x: 0, y: 0 }, `${width}×${height} ${id}`);
      await page.keyboard.press("Escape");
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("681~760px 두 열: 판·오른쪽 열이 화면 밖으로 잘리지 않고, 753px부터는 판 크기가 그대로다", async () => {
  for (const [width, mobile] of [
    [681, false],
    [700, false],
    [720, false],
    [752, false],
    [681, true],
    [700, true],
    [753, false],
    [820, false],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height: 900 }, mobile });
    await openPuzzle(page);
    const layout = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      return {
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        left: box("#board").left,
        right: box(".stage-side").right,
        client: document.documentElement.clientWidth,
        board: box("#board").width,
      };
    });
    const at = `${width}px${mobile ? " 터치" : ""} ${JSON.stringify(layout)}`;
    assert.ok(layout.over <= 0 && layout.left >= 0 && layout.right <= layout.client, at);
    if (width >= 753) assert.equal(layout.board, 472, at);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("UI-03B: 320px에서 저장이 실패해도 '저장 안 됨'과 '이 판'을 모두 누를 수 있고 머리글이 넘치지 않는다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 568 }, mobile: true });
  const { puzzle, solution } = await openPuzzle(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("injected", "QuotaExceededError");
    };
  });
  const at = puzzle.indexOf(0);
  await cell(page, at).tap();
  await page.locator(`#pad [data-value="${solution[at]}"]`).tap();
  await page.locator("#save-status[open]").waitFor();
  await page.locator("#save-status-close").tap();
  assert.equal(await page.locator("#save-alert.is-invisible").count(), 0);
  assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 320);
  // 눌리는 자리(가운데)에 다른 것이 겹치지 않는다
  for (const id of ["save-alert", "open-game-menu"])
    assert.equal(
      await page.locator(`#${id}`).evaluate(e => {
        const r = e.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button")?.id;
      }),
      id
    );
  await page.locator("#save-alert").tap();
  await page.locator("#save-status[open]").waitFor();
  await page.locator("#save-status-close").tap();
  await page.locator("#open-game-menu").tap();
  await page.locator("#game-menu[open]").waitFor();
  await ctx.close();
});

test("390×844 터치: 힌트 장면을 열어도 보드가 고정되고 조작이 화면에 들어온다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  await openPuzzle(page, SEED, "intro");
  const before = await page.locator("#board").boundingBox();
  await page.locator("#hint-step").tap();
  await waitHint(page);
  const nav = await page.locator("#hint-nav").boundingBox();
  assert.ok(nav.y >= 0 && nav.y + nav.height <= 844, JSON.stringify(nav));
  assert.deepEqual(await page.locator("#board").boundingBox(), before);
  await page.getByRole("button", { name: "결과로 건너뛰기" }).tap();
  assert.deepEqual(await page.locator("#board").boundingBox(), before);
  await ctx.close();
});

test("UI 다듬기: 게임 화면은 맨 위에서 열리고, 좁은 마우스 창에서도 힌트 조작이 화면에 들어오며, 메모 빼기는 자리를 지킨다", async () => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height } });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await openPuzzle(page);
    assert.equal(await page.evaluate(() => scrollY), 0, `${width}: 홈에서 내린 스크롤을 이어받지 않는다`);
    // 메모 빼기는 여러 칸을 다룰 때 보조 줄에 나온다: 줄 높이는 늘 있어 나와도 판·힌트 도구가 움직이지 않는다
    const remove = page.locator("#note-remove");
    const spots = () =>
      page.evaluate(() =>
        ["#board", "#hint-step", "#mode-tools"].map(s => {
          const r = document.querySelector(s).getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        })
      );
    const before = await spots();
    assert.equal(await remove.isVisible(), false);
    await page.locator("#multi-select").click();
    assert.equal(await remove.isVisible(), true);
    assert.equal(await remove.isDisabled(), true);
    assert.deepEqual(await spots(), before, `${width}: 보조 줄이 바뀌어도 그대로`);
    await page.locator("#multi-select").click();
    await page.locator("#hint-step").click();
    await waitHint(page);
    const nav = await page.locator("#hint-nav").boundingBox();
    assert.ok(nav.y >= 0 && nav.y + nav.height <= height, `${width}: ${JSON.stringify(nav)}`);
    await ctx.close();
  }
});

test("UI 다듬기: 퀴즈 바닥 버튼은 320px에서도 한 줄로 창 안에, 기록 목록은 창 위쪽부터 놓인다", async () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile: true });
    await openHomeRow(page, "#open-quiz");
    await page.locator("#quiz[open] #quiz-next").waitFor();
    const foot = await page.evaluate(() => {
      const box = document.querySelector("#quiz").getBoundingClientRect();
      const buttons = [...document.querySelectorAll("#quiz .dialog-foot .btn")].map(b => b.getBoundingClientRect());
      return {
        inside: buttons.every(r => r.left >= box.left && r.right <= box.right),
        rows: new Set(buttons.map(r => Math.round(r.top))).size,
      };
    });
    assert.deepEqual(foot, { inside: true, rows: 1 }, `${width}`);
    assert.equal(await page.locator("#quiz-close").isVisible(), true);
    await page.locator("#quiz-close").click();
    await openHomeRow(page, "#open-history");
    await page.locator("#history[open]").waitFor();
    const gap = await page.evaluate(() => {
      const body = document.querySelector("#history .library-body").getBoundingClientRect();
      const first = document.querySelector("#history .library-body > *").getBoundingClientRect();
      return first.top - body.top;
    });
    assert.ok(gap < 24, `${width}: 첫 줄이 위에서 ${gap}px`);
    await ctx.close();
  }
});

test("좁은 화면 대화상자: 빈 알림 줄을 비워 두지 않고, 알림이 떠도 발·버튼이 그대로다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 360, height: 740 }, mobile: true });
  await page.locator("#open-settings").click();
  const foot = page.locator("#settings .dialog-foot");
  const notice = page.locator("#settings .notice-slot");
  const before = await foot.boundingBox();
  const close = await page.locator("#settings-close").boundingBox();
  // 발은 버튼 한 줄 높이(빈 알림 두 줄 자리를 남기지 않는다)
  assert.ok(before.height < close.height * 2.2, `발 높이 ${before.height}`);
  assert.equal(await notice.evaluate(n => getComputedStyle(n).visibility), "hidden");
  await page.locator('#dialog-tab button[data-value="keys"]').click();
  await page.locator('.key-slot[data-action="PAUSE"][data-slot="0"]').click();
  await page.keyboard.press("5");
  assert.match((await notice.textContent()) ?? "", /고정 키/);
  assert.equal(await notice.evaluate(n => getComputedStyle(n).visibility), "visible");
  const after = await foot.boundingBox();
  assert.deepEqual([after.y, after.height], [before.y, before.height], "알림이 떠도 발이 움직이지 않는다");
  const shown = await notice.boundingBox();
  assert.ok(shown.y + shown.height <= after.y + 1, "알림은 발 바로 위");
  await ctx.close();
});

test("브라우저 배율이 바뀌어 판 테두리가 얇아져도 칸이 판 안쪽을 가득 채운다(오른쪽 빈틈 없음)", async () => {
  const { ctx, page } = await openApp();
  await openPuzzle(page);
  for (const zoom of [1, 0.9, 0.8, 0.67, 1.25]) {
    // 브라우저 배율처럼 레이아웃 전체에 배율을 건다(테두리는 기기 픽셀로 내림된다)
    await page.evaluate(z => (document.documentElement.style.zoom = String(z)), zoom);
    const gap = await page.locator("#board").evaluate(board => {
      const inner = board.getBoundingClientRect().right - parseFloat(getComputedStyle(board).borderRightWidth);
      return inner - board.querySelectorAll(".cell")[8].getBoundingClientRect().right;
    });
    assert.ok(Math.abs(gap) < 0.75, `배율 ${zoom}: 오른쪽 빈틈 ${gap}px`);
  }
  await ctx.close();
});

/** 판의 문서 좌표와 그 칸이 보이는 정도(창 안에 온전히 들어오고, 가운데와 네 귀퉁이가 다른 요소에 가리지 않는가) */
const cellView = (page, i) =>
  page.evaluate(i => {
    const board = document.querySelector("#board").getBoundingClientRect();
    const el = document.querySelector(`.cell[data-index="${i}"]`);
    const r = el.getBoundingClientRect();
    const inside = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
    const points = [0.5, 0.1, 0.9].flatMap(x => [0.5, 0.1, 0.9].map(y => [r.left + r.width * x, r.top + r.height * y]));
    return {
      visible: inside && points.every(([x, y]) => document.elementFromPoint(x, y)?.closest(".cell") === el),
      scroll: [Math.round(scrollX), Math.round(scrollY)],
      board: [board.left + scrollX, board.top + scrollY, board.width, board.height],
      active: document.activeElement === el,
    };
  }, i);

for (const [name, viewport, mobile] of [
  ["960×540(1920×1080의 200%)", { width: 960, height: 540 }, false],
  ["853×533", { width: 853, height: 533 }, false],
  ["640×400", { width: 640, height: 400 }, false],
  ["844×390 터치+키보드", { width: 844, height: 390 }, true],
  ["1280×800", { width: 1280, height: 800 }, false],
])
  test(`키보드 이동(U6-1): ${name}에서 키로 옮긴 칸은 온전히 보이고, 판의 문서 좌표와 마우스·터치 선택의 스크롤은 그대로다`, async t => {
    const { ctx, page, errors } = await openApp({ viewport, mobile });
    t.after(() => ctx.close());
    const { puzzle } = await openPuzzle(page);
    const fits = viewport.height >= 800;
    const { board } = await cellView(page, 0);
    let head = await page.evaluate(() => Number(document.activeElement.dataset.index));
    const seen = async (at, step) => {
      const view = await cellView(page, at);
      assert.ok(view.active, `${step}: 칸 ${at}에 초점`);
      assert.ok(view.visible, `${step}: 칸 ${at}이 온전히 보인다 ${JSON.stringify(view.scroll)}`);
      assert.deepEqual(view.board, board, `${step}: 판의 문서 좌표`);
      if (fits) assert.deepEqual(view.scroll, [0, 0], `${step}: 스크롤 없음`);
    };
    const turn = {
      ArrowDown: i => (i + 9) % 81,
      ArrowUp: i => (i + 72) % 81,
      ArrowLeft: i => i - (i % 9) + ((i + 8) % 9),
      ArrowRight: i => i - (i % 9) + ((i + 1) % 9),
    };
    const same = { KeyS: "ArrowDown", KeyW: "ArrowUp", KeyA: "ArrowLeft", KeyD: "ArrowRight" };
    // 첫 열 → 아래로 한 바퀴 → 위로 한 바퀴, 오른쪽 끝까지, 같은 길을 글자 키와 범위 선택(Shift)으로
    while (head % 9) {
      await page.keyboard.press("ArrowLeft");
      head = turn.ArrowLeft(head);
    }
    for (const keys of [
      [...Array(9).fill("ArrowDown"), ...Array(9).fill("ArrowUp"), ...Array(9).fill("ArrowRight")],
      [...Array(9).fill("KeyS"), "KeyD", ...Array(9).fill("KeyW"), "KeyA"],
      [...Array(8).fill("Shift+ArrowDown"), ...Array(8).fill("Shift+ArrowUp")],
    ])
      for (const key of keys) {
        await page.keyboard.press(key);
        const name = key.replace("Shift+", "");
        head = turn[same[name] ?? name](head);
        await seen(head, key);
      }
    await page.keyboard.press("Escape");

    // 고른 칸이 화면 밖인 채 키로 넣으면 그 칸이 보인다(초점은 이미 그 칸에 있다)
    const hide = () => page.evaluate(() => scrollTo(0, 0));
    const last = [...puzzle.keys()].findLast(i => !puzzle[i]);
    const focusLast = async () => {
      await page.evaluate(i => {
        const el = document.querySelector(`.cell[data-index="${i}"]`);
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", button: 0 }));
        el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse", button: 0 }));
        el.focus({ preventScroll: true });
      }, last);
      await hide();
    };
    for (const key of ["5", "Backspace", "Shift+4", "Backspace", "z", "Shift+f"]) {
      await focusLast();
      await page.keyboard.press(key);
      await seen(last, `${key} 입력`);
    }
    // 창을 닫아 초점이 돌아올 때, 힌트를 닫을 때, 일시정지를 풀 때, 행·전체 선택
    await focusLast();
    await page.keyboard.press("t");
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    await page.waitForFunction(i => document.activeElement?.dataset.index === String(i), last);
    await seen(last, "풀이 도구를 닫음");
    await focusLast();
    await page.keyboard.press("h");
    await waitHint(page);
    await hide();
    await page.keyboard.press("Escape");
    await seen(last, "힌트를 닫음");
    await focusLast();
    await page.keyboard.press("p");
    await hide();
    await page.keyboard.press("p");
    await seen(last, "일시정지를 풂");
    for (const key of ["r", "Control+a", "Control+z"]) {
      await focusLast();
      await page.keyboard.press(key);
      await seen(await page.evaluate(() => Number(document.activeElement.dataset.index)), key);
    }

    // 마우스·터치로 고르면 일부만 보이는 칸이어도 스크롤은 그대로다
    for (const top of [0, 60, 9999]) {
      await page.evaluate(top => scrollTo(0, top), top);
      const edge = await page.evaluate(() => {
        // 아래·위 가장자리에 걸친 칸(없으면 첫 칸)의 보이는 자리
        for (const el of document.querySelectorAll(".cell")) {
          const r = el.getBoundingClientRect();
          const y =
            r.top < 0 && r.bottom > 2
              ? r.bottom - 2
              : r.top < innerHeight - 2 && r.bottom > innerHeight
                ? r.top + 2
                : 0;
          if (y > 0 && document.elementFromPoint(r.left + 5, y) === el) return [r.left + 5, y];
        }
        const r = document.querySelector(".cell").getBoundingClientRect();
        return r.top >= 0 ? [r.left + 5, r.top + 5] : null;
      });
      if (!edge) continue;
      const before = await page.evaluate(() => scrollY);
      if (mobile) await page.touchscreen.tap(...edge);
      else await page.mouse.click(...edge);
      assert.equal(await page.evaluate(() => scrollY), before, `스크롤 ${top}에서 누름`);
      assert.deepEqual((await cellView(page, 0)).board, board);
    }
    assert.deepEqual(errors, []);
  });

test("버튼의 단축키 글자(U6-5): 라이트·다크, 켜짐·꺼짐·올려놓음에서 대비가 4.5:1 이상이다", async t => {
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  /** 보이는 켤 수 있는 버튼마다 [모양, 대비]. 색은 겹친 바탕과 투명도까지 합쳐 계산한다(WCAG 2) */
  const measure = () =>
    page.evaluate(() => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgba = color => {
        const parts = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(color);
        if (parts) return [+parts[1], +parts[2], +parts[3], parts[4] === undefined ? 1 : +parts[4]];
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const over = (top, base) => base.map((v, i) => top[i] * top[3] + v * (1 - top[3]));
      const light = rgb => {
        const [r, g, b] = rgb.map(v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return [...document.querySelectorAll("#stage .btn:enabled kbd")].flatMap(kbd => {
        const button = kbd.closest(".btn");
        if (!kbd.textContent || !kbd.getBoundingClientRect().width) return [];
        if (getComputedStyle(button).visibility === "hidden") return [];
        let base = [255, 255, 255];
        const path = [];
        for (let e = button; e; e = e.parentElement) path.unshift(e);
        for (const e of path) base = over(rgba(getComputedStyle(e).backgroundColor), base);
        const text = rgba(getComputedStyle(kbd).color);
        text[3] *= Number(getComputedStyle(kbd).opacity);
        const [hi, lo] = [light(over(text, base)), light(base)].sort((a, b) => b - a);
        const state = `${button.getAttribute("aria-pressed") === "true" ? " 켜짐" : ""}${button.matches(":hover") ? " 올려놓음" : ""}`;
        return [[`${button.id || button.textContent}${state}`, Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100]];
      });
    });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await openPuzzle(page);
  const low = [];
  let on = 0;
  for (const [scheme, forced] of [
    ["light", undefined],
    ["dark", undefined],
    ["dark", "light"],
    ["light", "dark"],
  ]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(value => {
      if (value) document.documentElement.dataset.scheme = value;
      else delete document.documentElement.dataset.scheme;
    }, forced);
    const look = async () => {
      // 색이 바뀌는 중이 아니라 바뀐 뒤를 잰다
      await page.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)));
      for (const [name, ratio] of await measure()) {
        if (name.includes("켜짐")) on += 1;
        if (ratio < 4.5) low.push(`${forced ?? scheme} ${name} ${ratio}`);
      }
    };
    for (const key of ["n", "k", "v"]) {
      await page.keyboard.press(key);
      await look();
      await page.locator('#stage .btn[aria-pressed="true"]:has(kbd):visible').first().hover();
      await look();
      await page.mouse.move(0, 0);
      await page.keyboard.press(key);
    }
    await page.locator("#open-play-tools").hover();
    await look();
    await page.mouse.move(0, 0);
  }
  assert.ok(on >= 12, `켜진 버튼을 ${on}번 쟀다`);
  assert.deepEqual(low, []);
  assert.deepEqual(errors, []);
});
