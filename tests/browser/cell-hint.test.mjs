// 고른 칸 힌트(UX 5-3): 풀이 도구의 버튼 켜짐·근거 열람과 적용·"아직" 안내·좌표 불변·늦은 결과.
// 판·칸 고르기의 기대값은 core(findCellHint)로 같은 번호의 판에서 정한다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame } from "../../js/core/game.js";
import { findCellHint } from "../../js/core/hint.js";
import { cellName } from "../../js/core/logic/grid.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  openPuzzle,
  chooseTechnique,
  waitBoard,
  waitHint,
  waitSaved,
  savesDone,
  cell,
  chip,
  hintText,
  hintFeedback,
} from "./helpers/app.mjs";

const env = singleFileSuite("cell-hint");
const openApp = createOpenApp(env);

const reference = createGame(4242, "easy");
const blanks = reference.puzzle.flatMap((d, i) => (d ? [] : [i]));
const find = (/** @type {string} */ technique) =>
  blanks.find(c => {
    const hint = findCellHint(reference, c);
    return hint?.kind === "step" && hint.techniques[0] === technique;
  });
const NAKED = find("naked-single");
const HIDDEN = find("hidden-single");
const WAIT = blanks.find(c => findCellHint(reference, c)?.kind === "wait");
const GIVEN = reference.puzzle.findIndex(d => d);

const start = async options => {
  const app = await openApp(options);
  await openPuzzle(app.page, 4242, "easy");
  return app;
};
const openTools = async page => {
  await page.locator("#open-play-tools").click();
  await page.locator("#play-tools[open]").waitFor();
};
const closeTools = async page => {
  await page.locator("#play-tools-close").click();
  await page.locator("#play-tools:not([open])").waitFor({ state: "attached" });
};
const askCell = async (page, i) => {
  await cell(page, i).click();
  await openTools(page);
  await page.locator("#cell-hint").click();
  await waitHint(page);
};
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("sudoku.current") ?? "null"));
const announced = page => page.locator("#sr-status").textContent();
const selected = page =>
  page
    .locator('.cell[aria-selected="true"]')
    .evaluateAll(list => list.map(e => Number(/** @type {HTMLElement} */ (e).dataset.index)));
/** 그림 요소의 가운데가 그 칸 안에 있는가 */
const inside = async (page, selector, i) => {
  const [a, b] = await Promise.all([page.locator(selector).boundingBox(), cell(page, i).boundingBox()]);
  const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
  return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;
};
const enabledWith = async page => {
  await openTools(page);
  const on = await page.locator("#cell-hint").isEnabled();
  await closeTools(page);
  return on;
};

test("기준 판에 네이키드·히든 싱글 칸과 아직 정해지지 않는 칸이 있다", () => {
  for (const c of [NAKED, HIDDEN, WAIT]) assert.notEqual(c, undefined);
});

test("버튼은 편집할 수 있는 빈칸 하나를 골랐을 때만 켜진다(주어진 칸·채운 칸·여러 칸은 꺼짐)", async () => {
  const { ctx, page, errors } = await start();
  try {
    await cell(page, WAIT).click();
    assert.equal(await enabledWith(page), true, "빈칸 하나");
    await cell(page, GIVEN).click();
    assert.equal(await enabledWith(page), false, "주어진 칸");
    await cell(page, NAKED).click();
    await page.keyboard.press(String(reference.solution[NAKED]));
    assert.equal(await enabledWith(page), false, "채운 칸");
    await cell(page, WAIT).click();
    await cell(page, HIDDEN).click({ modifiers: ["Shift"] });
    assert.equal((await selected(page)).length, 2);
    assert.equal(await enabledWith(page), false, "여러 칸");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("해법 연습(후보 제거 연습 포함)에서는 빈칸 하나를 골라도 꺼져 있다", async () => {
  for (const technique of ["naked-single", "pointing"]) {
    const { ctx, page, errors } = await openApp();
    try {
      await chooseTechnique(page, technique);
      await waitBoard(page);
      await page.locator(".cell:not(.is-given)").first().click();
      assert.equal((await selected(page)).length, 1, technique);
      assert.equal(await enabledWith(page), false, technique);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

for (const [name, target, technique] of /** @type {Array<[string, number, string]>} */ ([
  ["네이키드", NAKED, "네이키드 싱글"],
  ["히든", HIDDEN, "히든 싱글"],
])) {
  test(`${name} 싱글: 고른 칸의 근거를 장면으로 보이고, 넣으면 되돌리기 한 번으로 돌아온다(힌트 1회)`, async () => {
    const { ctx, page, errors } = await start();
    try {
      await askCell(page, target);
      assert.equal(await chip(page), "고른 칸");
      assert.ok((await hintText(page)).startsWith(`${cellName(target)}의 숫자를 찾을 수 있어요. ${technique}의 근거`));
      assert.equal(await announced(page), `고른 칸. ${await hintText(page)}`);
      await waitSaved(page, "sudoku.current", game => game.hints === 1);
      // 마지막 장면까지: 넣을 칸은 늘 고른 칸이다
      await page.keyboard.press("End");
      assert.match(await chip(page), new RegExp(technique));
      const digit = reference.solution[target];
      assert.equal((await page.locator("#hint-apply").textContent()).trim(), `${digit} 넣기`);
      assert.equal(await page.locator(".hint-overlay .place").count(), 1);
      assert.ok(await inside(page, ".hint-overlay .place", target), "확정 표시는 고른 칸에");
      await page.locator("#hint-apply").click();
      assert.equal(await announced(page), `넣었어요: ${cellName(target)} = ${digit}`);
      assert.equal(await cell(page, target).textContent(), String(digit));
      assert.deepEqual(await selected(page), [target], "힌트 전에 고른 칸으로 돌아온다");
      await page.keyboard.press("Control+z");
      assert.equal(await cell(page, target).textContent(), "");
      await savesDone(page);
      assert.equal((await saved(page)).hints, 1);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("아직: 숫자·후보·다른 칸을 드러내지 않고 힌트 횟수도 늘지 않으며, '다음 숫자'로 이어 간다", async () => {
  const { ctx, page, errors } = await start();
  try {
    await askCell(page, WAIT);
    assert.equal(await chip(page), "고른 칸");
    const text = await hintText(page);
    assert.match(text, /^이 칸은 아직 바로 정해지지 않아요\./);
    assert.equal(await announced(page), `고른 칸. ${text}`);
    // 카드와 힌트 칸 글 어디에도 숫자가 없다
    const shownText = await page.evaluate(() =>
      [document.querySelector("#hint-card"), document.querySelector("#hint-feedback")]
        .flatMap(root => [
          /** @type {HTMLElement} */ (root).innerText,
          ...[...root.querySelectorAll("[title], [aria-label], [aria-description]")].flatMap(e => [
            e.getAttribute("title"),
            e.getAttribute("aria-label"),
            e.getAttribute("aria-description"),
          ]),
        ])
        .join(" ")
    );
    assert.doesNotMatch(shownText, /[0-9]/);
    assert.equal((await page.locator("#hint-apply").textContent()).trim(), "다음 숫자");
    assert.equal(await page.locator("#hint-apply").isEnabled(), true);
    // 판 위 그림은 고른 칸 테두리 하나뿐(후보·확정·단위·링크·다른 칸 없음)
    assert.equal(await page.locator(".board-lines .area-line").count(), 1);
    assert.equal(await page.locator(".board-lines .area-line-pivot").count(), 1);
    assert.ok(await inside(page, ".board-lines .area-line-shape", WAIT), "테두리는 고른 칸에");
    assert.equal(await page.locator(".hint-overlay .hint-candidates, .hint-overlay .place, .hint-links").count(), 0);
    assert.equal(await page.locator(".cell.has-notes, .cell.has-auto-notes").count(), 0);
    await savesDone(page);
    assert.equal((await saved(page)).hints, 0);
    assert.equal((await saved(page)).board.replace(/0/g, "").length, reference.puzzle.filter(Boolean).length);

    await page.locator("#hint-apply").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#hint-chip")?.textContent === "다음 숫자");
    await waitSaved(page, "sudoku.current", game => game.hints === 1);
    assert.equal(
      await page.evaluate(() => Boolean(document.activeElement?.closest("#hint-card"))),
      true,
      "포커스는 카드에 남는다"
    );
    await page.keyboard.press("Escape");
    assert.deepEqual(await selected(page), [WAIT], "닫으면 처음 고른 칸으로");
    assert.equal(await hintFeedback(page), "");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("틀린 숫자가 있으면 고른 칸보다 먼저 알린다", async () => {
  const { ctx, page, errors } = await start();
  try {
    await cell(page, HIDDEN).click();
    await page.keyboard.press(String((reference.solution[HIDDEN] % 9) + 1));
    await askCell(page, NAKED);
    assert.equal(await chip(page), "틀린 숫자");
    await waitSaved(page, "sudoku.current", game => game.hints === 1);
    await page.locator("#hint-apply").click();
    assert.equal(await cell(page, HIDDEN).textContent(), "");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
  [320, 568, true],
  [390, 844, true],
  [1280, 800, false],
])) {
  test(`${width}px: 도구 창·근거·"아직" 안내에서 판과 컨트롤 좌표가 그대로이고 가로로 넘치지 않는다`, async () => {
    const { ctx, page, errors } = await start({ viewport: { width, height }, mobile });
    try {
      const boxes = () =>
        page.evaluate(() =>
          [
            "#board",
            ".hud",
            "#digit-strip",
            "#pad",
            "#play-controls",
            "#input-controls",
            "#hint",
            "#hint-step",
            "#open-play-tools",
          ].map(s => {
            const r = document.querySelector(s).getBoundingClientRect();
            return [s, r.x + scrollX, r.y + scrollY, r.width, r.height];
          })
        );
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await cell(page, WAIT).click();
      const before = await boxes();
      const same = async label => {
        assert.deepEqual(await boxes(), before, label);
        assert.ok((await overflow()) <= 0, `${label}: 가로 넘침`);
      };
      await openTools(page);
      const fits = await page.evaluate(() => {
        const dialog = document.querySelector("#play-tools");
        return ["#play-tools .dialog-body", "#play-tools .dialog-foot"].map(s => {
          const e = document.querySelector(s);
          const b = document.querySelector("#cell-hint").getBoundingClientRect();
          const d = dialog.getBoundingClientRect();
          return [e.scrollWidth - e.clientWidth, b.left >= d.left && b.right <= d.right && b.bottom <= innerHeight];
        });
      });
      assert.deepEqual(fits, [
        [0, true],
        [0, true],
      ]);
      await closeTools(page);
      await same("도구 창을 닫음");
      for (const target of [WAIT, NAKED]) {
        await askCell(page, target);
        await same(`${target === WAIT ? "아직" : "근거"} 첫 장면`);
        if (target === NAKED) {
          await page.keyboard.press("End");
          await same("근거 마지막 장면");
        }
        await page.keyboard.press("Escape");
        await cell(page, WAIT).click();
        await same("힌트를 닫음");
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("늦은 결과: 찾는 동안 판을 바꾸거나 멈추거나 다른 힌트를 누르면 버리고, 선택만 옮기면 누른 순간의 칸을 본다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    // 고른 칸 요청은 시험이 놓아줄 때까지 Worker에 보내지 않는다
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      const held = [];
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.task === "cellHint") held.push(() => post.call(this, message, ...args));
        else post.call(this, message, ...args);
      };
      addEventListener("release-cell-hint", () => held.splice(0).forEach(send => send()));
    });
    await page.reload();
    await openPuzzle(page, 4242, "easy");
    const press = async target => {
      await cell(page, target).click();
      await openTools(page);
      await page.locator("#cell-hint").click();
      await page.waitForFunction(() => document.querySelector("#hint-feedback")?.textContent?.includes("찾는 중"));
    };
    const release = async () => {
      await page.evaluate(() => dispatchEvent(new Event("release-cell-hint")));
      await page.waitForTimeout(300);
    };
    const hidden = () => page.locator("#hint-card").isHidden();

    // 숫자를 넣었다
    await press(NAKED);
    await cell(page, HIDDEN).click();
    await page.keyboard.press(String(reference.solution[HIDDEN]));
    await release();
    assert.equal(await hidden(), true, "판이 바뀌면 버린다");
    await savesDone(page);
    assert.equal((await saved(page)).hints, 0);
    await page.keyboard.press("Control+z");

    // 일시정지
    await press(NAKED);
    await page.locator("#pause").click();
    await release();
    await page.locator("#resume").click();
    assert.equal(await hidden(), true, "멈추면 버린다");

    // 다음 숫자를 눌렀다(Worker는 요청을 하나씩 하므로 앞 요청을 놓아준 뒤에야 다음 숫자가 계산된다)
    await press(WAIT);
    await page.keyboard.press("h");
    await release();
    await waitHint(page);
    assert.equal(await chip(page), "다음 숫자");
    await page.keyboard.press("Escape");

    // 선택만 옮겼다: 누른 순간의 칸
    await press(HIDDEN);
    await cell(page, NAKED).click();
    await release();
    await waitHint(page);
    assert.ok((await hintText(page)).startsWith(`${cellName(HIDDEN)}의 숫자`));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
