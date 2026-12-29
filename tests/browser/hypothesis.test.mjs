// 가설: 시작 → 입력 → 새로고침 → 버리기·확정, 다른 모드와의 관계, 실수 제한, 쓸 수 없는 화면, 배치.
// 기준점 비교·저장 모양의 순수 계산은 unit/hypothesis, 보조 줄 우선순위는 unit/play-controls가 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  boardDigits,
  cell,
  createOpenApp,
  openCustomTab,
  openPuzzle,
  openSettings,
  savePractice,
  waitBoard,
  waitHint,
  waitSaved,
} from "./helpers/app.mjs";

const env = singleFileSuite("hypothesis");
const openApp = createOpenApp(env);
const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };

const button = page => page.locator("#hypothesis");
const pressed = async page => (await button(page).getAttribute("aria-pressed")) === "true";
const marked = page =>
  page.locator(".cell.is-hypothesis").evaluateAll(cs => cs.map(c => Number(c.getAttribute("data-index"))));
const note = page => page.locator("#hint-feedback").textContent();
/** 보조 줄에서 지금 쓸 수 있는 묶음 */
const row = page => page.locator("#mode-tools .mode-row:not([inert])").evaluateAll(rows => rows.map(r => r.id));
const blanksOf = puzzle => puzzle.flatMap((d, i) => (d ? [] : [i]));

/** 설정을 적고 첫 화면을 다시 연다 */
const configure = async (page, settings) => {
  await page.evaluate(s => localStorage.setItem("sudoku.settings", JSON.stringify(s)), settings);
  await page.reload();
  await page.locator("#mode-list .menu-row").first().waitFor();
};
const put = async (page, i, d) => {
  await cell(page, i).click();
  await page.keyboard.press(String(d));
};
/** 새로고침한 뒤 이어서 하기 */
const reopen = async page => {
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
};

test("시작 → 입력 → 새로고침 → 버리기: 기준점으로 돌아가고 되돌리기 한 번으로 복구된다", async () => {
  const { ctx, page, errors } = await openApp(PHONE);
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [before, a, b] = blanksOf(puzzle);
    await put(page, before, solution[before]);
    const base = await boardDigits(page);
    assert.equal(await pressed(page), false);
    await button(page).tap();
    assert.equal(await pressed(page), true);
    assert.deepEqual(await row(page), ["hypothesis-tools"]);
    assert.deepEqual(await marked(page), [], "시작할 때는 아무 칸도 가설이 아니다");
    assert.doesNotMatch(await note(page), /오답/, "실수 제한이 없으면 오답 안내도 없다");

    await put(page, a, solution[a]);
    await cell(page, b).tap();
    await page.locator("#note-mode").tap();
    await page.locator(`#pad [data-value="${solution[b]}"]`).tap();
    await page.locator("#note-mode").tap();
    assert.deepEqual(await marked(page), [a, b]);
    assert.match(await cell(page, a).getAttribute("aria-label"), /가설/);
    assert.match(await cell(page, b).getAttribute("aria-label"), /메모 \d, 가설/);
    assert.doesNotMatch(await cell(page, before).getAttribute("aria-label"), /가설/);
    const during = await boardDigits(page);

    await waitSaved(page, "sudoku.current", (g, i) => Boolean(g.hypothesis) && g.notes[i] !== 0, b);
    await reopen(page);
    assert.equal(await pressed(page), true, "새로고침해도 가설 중이다");
    assert.deepEqual(await marked(page), [a, b]);
    assert.deepEqual(await row(page), ["hypothesis-tools"]);

    await page.locator("#hypothesis-discard").tap();
    assert.equal(await pressed(page), false);
    assert.deepEqual(await boardDigits(page), base);
    assert.equal(await cell(page, b).locator(".note").count(), 0);
    assert.deepEqual(await row(page), []);
    assert.match(await note(page), /되돌리기 한 번/);
    await page.locator("#undo").tap();
    assert.deepEqual(await boardDigits(page), during);
    assert.equal(await cell(page, b).locator(".note").count(), 9);
    assert.deepEqual(await marked(page), [], "되돌려도 가설 모드는 끝난 채다");
    await waitSaved(page, "sudoku.current", (g, i) => !("hypothesis" in g) && g.notes[i] !== 0, b);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("확정: 판을 그대로 두고 끝내며, 새로고침해도 끝난 채이고, 되돌리기는 한 수씩이다", async () => {
  const { ctx, page, errors } = await openApp(PHONE);
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [a, b] = blanksOf(puzzle);
    await button(page).tap();
    await put(page, a, solution[a]);
    await put(page, b, solution[b]);
    const during = await boardDigits(page);
    await page.locator("#hypothesis-commit").tap();
    assert.equal(await pressed(page), false);
    assert.deepEqual(await marked(page), []);
    assert.deepEqual(await boardDigits(page), during);
    await waitSaved(page, "sudoku.current", (g, i) => !("hypothesis" in g) && g.board[i] !== "0", b);
    await reopen(page);
    assert.equal(await pressed(page), false);
    assert.deepEqual(await boardDigits(page), during);
    await page.locator("#undo").tap();
    assert.equal(await cell(page, b).textContent(), "");
    assert.equal(await cell(page, a).textContent(), String(solution[a]));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("다시 누르기: 바뀐 것이 없으면 끝나고, 있으면 끝내지 않고 확정·버리기를 보인다. 다른 모드에 가려도 눌림은 남는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const [a] = blanksOf(puzzle);
    await page.keyboard.press("i");
    assert.equal(await pressed(page), true, "단축키 I");
    await page.keyboard.press("i");
    assert.equal(await pressed(page), false);
    assert.match(await note(page), /바뀐 것이 없어/);

    await button(page).click();
    await put(page, a, solution[a]);
    for (const [mode, tools] of [
      ["#view-mode", "view-tools"],
      ["#multi-select", "multi-tools"],
      ["#color-mode", "color-tools"],
    ]) {
      await page.locator(mode).click();
      assert.deepEqual(await row(page), [tools], mode);
      assert.equal(await pressed(page), true, `${mode}: 눌림으로 상태가 보인다`);
      await button(page).click();
      assert.deepEqual(await row(page), ["hypothesis-tools"], `${mode}: 다시 누르면 확정·버리기`);
      assert.equal(await page.locator(mode).getAttribute("aria-pressed"), "false");
      assert.equal(await pressed(page), true, "끝내지는 않는다");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "hypothesis-commit");
      assert.deepEqual(await marked(page), [a]);
    }
    // 힌트를 보는 동안은 쉬고, 닫으면 이어진다
    await cell(page, a).click();
    await page.keyboard.press("h");
    await waitHint(page);
    assert.equal(await button(page).isDisabled(), true);
    assert.deepEqual(await row(page), []);
    await page.keyboard.press("Escape");
    assert.deepEqual(await row(page), ["hypothesis-tools"]);
    // 끝내면 줄이 사라지고, 그 안의 포커스는 가설 버튼으로 돌아간다
    await page.locator("#hypothesis-commit").focus();
    await page.keyboard.press("Enter");
    assert.equal(await pressed(page), false);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "hypothesis");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("실수 제한: 시작할 때 알리고, 가설 중 오답도 세며, 제한에 걸리면 가설도 지워진다", async () => {
  const { ctx, page, errors } = await openApp(PHONE);
  try {
    await configure(page, { mistakes: "wrong", mistakeLimit: 3 });
    const { puzzle, solution } = await openPuzzle(page);
    const [a, b, c] = blanksOf(puzzle);
    const wrong = i => (solution[i] % 9) + 1;
    await button(page).tap();
    assert.match(await note(page), /가설 중 오답도 실수로 셉니다/);
    await put(page, a, wrong(a));
    assert.match(await cell(page, a).getAttribute("aria-label"), /가설, 실수/);
    // 오답은 오답 색이 먼저다(글자색 전환이 끝나기를 기다린다)
    await page.waitForFunction(i => {
      const probe = document.body.appendChild(document.createElement("i"));
      probe.style.color = "var(--cell-error)";
      const error = getComputedStyle(probe).color;
      probe.remove();
      return getComputedStyle(document.querySelector(`.cell[data-index="${i}"]`)).color === error;
    }, a);
    assert.equal(await page.locator("#hud-mistakes").textContent(), "1/3");
    // 버려도 횟수는 줄지 않는다
    await page.locator("#hypothesis-discard").tap();
    assert.equal(await page.locator("#hud-mistakes").textContent(), "1/3");
    await button(page).tap();
    await put(page, b, wrong(b));
    await put(page, c, wrong(c));
    await page.locator("#result-card").waitFor({ state: "visible" });
    assert.equal(await pressed(page), false);
    await waitSaved(page, "sudoku.current", g => g.board === g.puzzle && !("hypothesis" in g));
    await page.locator("#result-next").tap();
    assert.equal(await pressed(page), false);
    assert.deepEqual(await row(page), []);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("지워지는 때: 완료·처음부터 다시. 다른 판에는 없고, 보관한 판으로 돌아오면 이어진다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const first = await openPuzzle(page);
    const [a] = blanksOf(first.puzzle);
    await button(page).click();
    await put(page, a, first.solution[a]);
    await waitSaved(page, "sudoku.current", (g, i) => Boolean(g.hypothesis) && g.board[i] !== "0", a);
    await page.locator("#go-home").click();
    // 다른 판: 가설이 없다
    const second = await openPuzzle(page, 777, "easy");
    assert.equal(await pressed(page), false);
    assert.deepEqual(await marked(page), []);
    await button(page).click();
    // 완료: 가설 중에 다 풀면 평소처럼 끝나고 가설은 없다
    for (const i of blanksOf(second.puzzle)) await put(page, i, second.solution[i]);
    await page.locator("#result-card").waitFor({ state: "visible" });
    assert.equal(await page.locator("#result-title").textContent(), "완성");
    assert.equal(await pressed(page), false);
    assert.deepEqual(await marked(page), []);
    await page.locator("#result-home").click();
    // 보관함에 있던 첫 판
    await openPuzzle(page);
    assert.equal(await pressed(page), true);
    assert.deepEqual(await marked(page), [a]);
    await page.locator("#open-game-menu").click();
    await page.locator("#restart-puzzle").click();
    await page.locator("#restart-puzzle").click();
    await page.locator("#game-menu").waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.querySelector("#hypothesis")?.getAttribute("aria-pressed") === "false");
    assert.deepEqual(await boardDigits(page), first.puzzle);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("쓸 수 없는 곳: 해법 연습에서는 꺼져 있고, 직접 입력에서는 보이지 않으며, 키도 듣지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await openCustomTab(page);
    await page.getByRole("button", { name: "판에 입력하기" }).click();
    await page.locator(".stage.is-editing").waitFor();
    assert.equal(await button(page).isVisible(), false);
    await page.keyboard.press("i");
    assert.equal(await pressed(page), false);
    await page.locator("#go-home").click();

    await savePractice(page, "naked-single");
    await page.locator('#home-tabs button[data-value="learn"]').click();
    await page.locator("#open-glossary").click();
    await page.locator("#glossary[open]").waitFor();
    await page.locator('#glossary [data-technique="naked-single"]').first().click();
    await page.locator("#technique[open] #technique-practice").click();
    await waitBoard(page);
    assert.equal(await button(page).isDisabled(), true);
    await page.keyboard.press("i");
    assert.equal(await pressed(page), false);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("배치: 힌트 줄은 한 줄이고 이름이 잘리지 않으며, 켜고 넣고 끝내도 판이 움직이지 않는다(글자 폭 5% 넓게도)", async () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile: true });
    try {
      const { puzzle, solution } = await openPuzzle(page);
      const [a] = blanksOf(puzzle);
      await page.addStyleTag({ content: "#stage .btn { letter-spacing: 0.05em }" });
      const at = `${width}×${height}`;
      const board = () =>
        page.locator("#board").evaluate(e => {
          const r = e.getBoundingClientRect();
          return [r.x + scrollX, r.y + scrollY, r.width, r.height];
        });
      const measure = () =>
        page.evaluate(() => ({
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          // 누르는 동안의 1px 내려앉음은 뺀 자리(offsetTop)
          tops: [...new Set([...document.querySelectorAll(".hint-buttons > .btn")].map(b => b.offsetTop))],
          bad: [...document.querySelectorAll("#hint-panel .btn, #hypothesis-tools .btn")].flatMap(b => {
            const box = b.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(b.querySelector(".btn-label"));
            const text = range.getBoundingClientRect();
            const parts = [b.querySelector("svg"), b.querySelector(".btn-label")].map(e => e.getBoundingClientRect());
            const middle = (Math.min(...parts.map(r => r.top)) + Math.max(...parts.map(r => r.bottom))) / 2;
            // 면: 테두리 1px와 아래 턱 3px을 뺀 자리
            const off = middle - (box.top + 1 + box.bottom - 4) / 2;
            const cut = text.left < box.left + 1 || text.right > box.right - 1;
            return cut || Math.abs(off) > 1 ? [`${b.id} cut=${cut} off=${off}`] : [];
          }),
        }));
      const start = await board();
      const check = async what => {
        const m = await measure();
        assert.ok(m.sideways <= 0, `${at} ${what}: 가로 넘침 ${m.sideways}`);
        assert.equal(m.tops.length, 1, `${at} ${what}: 힌트 줄은 한 줄`);
        assert.deepEqual(m.bad, [], `${at} ${what}`);
        assert.deepEqual(await board(), start, `${at} ${what}: 판 좌표`);
      };
      await check("처음");
      await button(page).tap();
      await check("시작");
      await page.waitForFunction(() => {
        const { top, bottom } = document.querySelector("#hypothesis-tools").getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      });
      await put(page, a, solution[a]);
      assert.deepEqual(await marked(page), [a]);
      await check("입력");
      await page.locator("#hypothesis-discard").tap();
      await check("버리기");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("색: 라이트·다크에서 바탕과 4.5:1 이상이고 주어진 숫자·내 숫자·오답·메모와 다르다", async () => {
  const { ctx, page } = await openApp();
  try {
    await openPuzzle(page);
    for (const scheme of ["dark", "light"]) {
      const { ink, others, grounds } = await page.evaluate(name => {
        document.documentElement.dataset.scheme = name;
        const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const probe = document.body.appendChild(document.createElement("i"));
        const read = value => {
          probe.style.color = `var(${value})`;
          canvas.fillStyle = getComputedStyle(probe).color;
          canvas.fillRect(0, 0, 1, 1);
          return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const out = {
          ink: read("--cell-hypothesis"),
          others: ["--cell-given", "--cell-entry", "--cell-error", "--text-dim"].map(read),
          grounds: ["--surface", "--cell-peer", "--cell-same"].map(read),
        };
        probe.remove();
        return out;
      }, scheme);
      const light = rgb => {
        const [r, g, b] = rgb.map(v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
      for (const ground of grounds) assert.ok(ratio(ink, ground) >= 4.5, `${scheme}: ${ink} / ${ground}`);
      for (const other of others)
        assert.ok(Math.hypot(...ink.map((v, k) => v - other[k])) >= 60, `${scheme}: ${ink} ↔ ${other}`);
    }
  } finally {
    await ctx.close();
  }
});

test("키 배치: 설정에서 가설 키를 바꿀 수 있고, 이미 I를 쓰던 배치는 그대로다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await configure(page, { keymap: { PAUSE: ["KeyI"] } });
    await openPuzzle(page);
    await page.keyboard.press("i");
    await page.locator("#pause-card").waitFor({ state: "visible" });
    assert.equal(await pressed(page), false);
    await page.keyboard.press("i");
    await openSettings(page, "keys");
    await page.locator("#settings").getByRole("button", { name: /^가설/ }).first().click();
    await page.keyboard.press("l");
    await page.locator("#settings-close").click();
    await page.keyboard.press("l");
    assert.equal(await pressed(page), true);
    assert.equal(await button(page).locator("kbd.keycap").textContent(), "L");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
