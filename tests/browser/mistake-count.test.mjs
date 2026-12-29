// 풀이 중 오답 횟수: 정답과 견주어 센 값이라 "정답과 다른 숫자" 표시나 실수 제한일 때만 숫자를 적고, 그 밖에는 "완료 후"를 적는다.
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PEERS } from "../../js/core/sudoku.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { createOpenApp, openPuzzle, waitBoard, cell, openSettings, solveAll, chooseTechnique } from "./helpers/app.mjs";

const env = singleFileSuite("mistake-count");
const openApp = createOpenApp(env);

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
/** 겹치지 않는(붉게 표시되지 않는) 틀린 숫자를 넣을 수 있는 빈칸 */
const quietMistake = ({ puzzle, solution }) => {
  for (let at = 0; at < 81; at++) {
    if (puzzle[at]) continue;
    const taken = new Set(PEERS[at].map(p => puzzle[p]));
    const wrong = DIGITS.find(d => d !== solution[at] && !taken.has(d));
    if (wrong) return { at, wrong };
  }
  throw new Error("겹치지 않는 틀린 숫자가 없는 판");
};

const type = async (page, at, digit) => {
  await cell(page, at).click();
  await page.keyboard.press(String(digit));
};

const hudMistakes = page => page.locator("#hud-mistakes").textContent();

/** 계기판·알림·판 아래 글: 화면에 보이는 글과 접근성 트리(시간은 뺀다) */
const spoken = async page => ({
  hud: (await page.locator(".hud").ariaSnapshot()).replace(/\d+:\d\d/g, "#"),
  visible: (await page.locator(".hud").innerText()).replace(/\d+:\d\d/g, "#"),
  status: await page.locator("#sr-status").textContent(),
  feedback: await page.locator("#hint-feedback").textContent(),
  header: await page.locator("header").first().innerText(),
});

/** 계기판·판의 자리 */
const layout = page =>
  page.evaluate(() => {
    const box = selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return [r.x + scrollX, r.y + scrollY, r.width, r.height];
    };
    return { hud: box(".hud"), board: box("#board") };
  });

/** 계기판의 이름·값이 칸 밖으로 나가거나 잘리지 않고, 화면이 가로로 넘치지 않는다 */
const assertNotClipped = async (page, label) => {
  const clipped = await page.evaluate(() => {
    const out = [];
    for (const node of document.querySelectorAll(".hud :is(dt, dd.num)")) {
      const cellBox = node.parentElement.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      if (text.left < cellBox.left - 0.5 || text.right > cellBox.right + 0.5) out.push(node.textContent);
    }
    if (document.documentElement.scrollWidth > innerWidth) out.push("문서 가로 넘침");
    return out;
  });
  assert.deepEqual(clipped, [], label);
};

/** 설정 플레이 분류에서 값을 바꾸고 닫는다. 바꾸기 전후로 설정 줄 높이를 재어 돌려준다 */
const setPlay = async (page, { mistakes, limit, show }) => {
  await openSettings(page, "play");
  const rows = () =>
    page
      .locator("#settings .field-row")
      .evaluateAll(list => list.map(row => Math.round(row.getBoundingClientRect().height * 100) / 100));
  const before = await rows();
  if (mistakes) {
    await page.locator("#set-mistakes").click();
    await page.locator(`#set-mistakes-list [data-value="${mistakes}"]`).click();
  }
  if (limit !== undefined) await page.locator(`#set-mistake-limit button[data-value="${limit}"]`).click();
  const toggle = page.locator("#set-show-mistakes");
  if (show !== undefined && (await toggle.isChecked()) !== show) await toggle.click();
  const after = await rows();
  await page.locator("#settings-close").click();
  await page.locator("#settings").waitFor({ state: "hidden" });
  return { before, after };
};

test("겹치는 숫자(기본): 틀린 값을 넣어도 화면·접근성 글에 횟수가 드러나지 않고, 완료 뒤 결과에는 보인다", async () => {
  const run = async correct => {
    const { ctx, page, errors } = await openApp();
    const made = await openPuzzle(page);
    const { at, wrong } = quietMistake(made);
    const start = await layout(page);
    await type(page, at, correct ? made.solution[at] : wrong);
    assert.equal(await page.locator(".cell.is-error").count(), 0);
    assert.equal(await hudMistakes(page), "완료 후");
    assert.deepEqual(await layout(page), start, "입력해도 계기판·판 자리는 그대로");
    return { ctx, page, errors, made, at, said: await spoken(page) };
  };
  const right = await run(true);
  const bad = await run(false);
  assert.deepEqual(bad.said, right.said, "정답 여부에 따라 글이 달라지지 않는다");
  assert.match(bad.said.visible, /오답 횟수\s+완료 후/);
  assert.match(bad.said.hud, /완료 후/);
  await right.ctx.close();

  const { ctx, page, errors, made, at } = bad;
  await type(page, at, made.solution[at]);
  assert.equal(await hudMistakes(page), "완료 후", "고쳐 넣어도 풀이 중에는 그대로");
  // 이미 채운 칸은 건너뛴다
  await solveAll(page, { ...made, puzzle: made.puzzle.map((d, i) => (i === at ? made.solution[i] : d)) });
  assert.match((await page.locator("#result-summary").textContent()) ?? "", /실수 1/);
  assert.equal(await hudMistakes(page), "1", "끝난 판의 계기판에는 숫자를 적는다");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("설정 조합: 정답과 다른 숫자·실수 제한에서만 숫자를 보이고, 바꿔도 계기판·판·설정 줄 높이는 그대로다", async () => {
  for (const [name, options] of /** @type {Array<[string, object]>} */ ([
    ["데스크톱", {}],
    ["320px", { viewport: { width: 320, height: 568 }, mobile: true }],
    ["짧은 가로", { viewport: { width: 667, height: 375 }, mobile: true }],
  ])) {
    const { ctx, page, errors } = await openApp(options);
    const made = await openPuzzle(page);
    const { at, wrong } = quietMistake(made);
    await type(page, at, wrong);
    const start = await layout(page);
    for (const [settings, expected] of /** @type {Array<[object, string | null]>} */ ([
      [{ mistakes: "conflicts", limit: 0, show: true }, "완료 후"],
      [{ mistakes: "wrong" }, "1"],
      [{ limit: 3 }, "1/3"],
      [{ mistakes: "conflicts" }, "1/3"],
      [{ mistakes: "off", limit: 5 }, "1/5"],
      [{ limit: 0 }, "완료 후"],
      [{ show: false }, null],
      [{ mistakes: "wrong", show: true }, "1"],
      [{ mistakes: "off" }, "완료 후"],
    ])) {
      const label = `${name}: ${JSON.stringify(settings)}`;
      const rows = await setPlay(page, settings);
      assert.deepEqual(rows.after, rows.before, `${label} — 설정 줄 높이`);
      const hidden = await page
        .locator(".hud .hud-mistakes")
        .evaluate(e => getComputedStyle(e).visibility === "hidden");
      assert.equal(hidden, expected === null, label);
      if (expected === null) assert.doesNotMatch(await page.locator(".hud").ariaSnapshot(), /오답 횟수/, label);
      else assert.equal(await hudMistakes(page), expected, label);
      assert.deepEqual(await layout(page), start, `${label} — 계기판·판 자리`);
      await assertNotClipped(page, label);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("해법 연습에는 실수 제한이 없어, 제한을 켜 두어도 실수 표시만 따른다", async () => {
  const { ctx, page, errors } = await openApp();
  await setPlay(page, { limit: 3 });
  await chooseTechnique(page, "naked-single");
  await waitBoard(page);
  assert.equal(await hudMistakes(page), "완료 후");
  await setPlay(page, { mistakes: "wrong" });
  assert.equal(await hudMistakes(page), "0");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('"완료 후"는 본문 글꼴로 보이고, 숫자로 바뀌어도 칸 높이와 값의 기준선이 옆 칸과 맞는다', async () => {
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [1280, 800, false],
    [390, 844, true],
    [320, 568, true],
    [844, 390, true],
  ])) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      const at = `${width}×${height}`;
      /** 칸마다 높이와 값의 기준선(크기 0인 글자 상자의 아래) · 오답 칸의 글꼴 */
      const measure = () =>
        page.evaluate(() => ({
          font: getComputedStyle(document.querySelector("#hud-mistakes")).fontFamily,
          body: getComputedStyle(document.body).fontFamily,
          cells: [...document.querySelectorAll(".hud > div")].map(cell => {
            const mark = document.createElement("span");
            mark.style.display = "inline-block";
            cell.querySelector("dd").append(mark);
            const base = mark.getBoundingClientRect().bottom;
            mark.remove();
            return [cell.getBoundingClientRect().height, base];
          }),
        }));
      const near = (cells, what) => {
        for (const k of [0, 1]) {
          const values = cells.map(c => c[k]);
          assert.ok(Math.max(...values) - Math.min(...values) <= 1, `${what}: ${values}`);
        }
      };
      const text = await measure();
      assert.equal(await hudMistakes(page), "완료 후");
      assert.equal(text.font, text.body, `${at}: 글은 본문 글꼴`);
      near(text.cells, `${at}: 글`);
      await setPlay(page, { limit: 3 });
      const number = await measure();
      assert.equal(await hudMistakes(page), "0/3");
      assert.notEqual(number.font, number.body, `${at}: 숫자는 고정폭 글꼴`);
      near([...number.cells, ...text.cells], `${at}: 숫자`);
    } finally {
      await ctx.close();
    }
  }
});
