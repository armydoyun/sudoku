// 풀이 화면 조작 배치: 1~9 줄은 하나 · 모든 동작 버튼의 아이콘 · 보이는 버튼 수와 세로 스크롤 · 모드마다 바뀌는 보조 줄 · 옮긴 기능의 새 길.
// 크기·가운데 맞춤·가로 넘침의 일반 규칙은 layout.test.mjs, 버튼 상태의 순수 계산은 unit/play-controls가 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  cell,
  createOpenApp,
  fillFromTools,
  openCustomTab,
  openPuzzle,
  viewCandidates,
  waitHint,
} from "./helpers/app.mjs";

const env = singleFileSuite("play-controls");
const openApp = createOpenApp(env);
const PHONE = { viewport: { width: 390, height: 844 }, mobile: true };

/** 지금 보이는 버튼(판 칸 제외): 이름 있는 요소만, 가린 것·흐름에서 뺀 것은 세지 않는다 */
const visibleButtons = page =>
  page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter(b => !b.classList.contains("cell") && b.checkVisibility({ visibilityProperty: true }))
      .map(b => ({
        name: b.id || b.getAttribute("aria-label") || b.textContent,
        label: (b.getAttribute("aria-label") ?? b.textContent ?? "").trim(),
        icon: [...b.querySelectorAll("svg")].some(i => i.getBoundingClientRect().width >= 12),
        choice: Boolean(b.closest(".segmented")),
        digit: /^[1-9]$/.test(b.dataset.value ?? b.dataset.digit ?? ""),
      }))
  );
const scrolls = page =>
  page.evaluate(() => {
    const root = document.documentElement;
    return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight];
  });
const pressed = (page, selector) => page.locator(selector).getAttribute("aria-pressed");
const digits = page => page.locator(".cell").allTextContents();
/** 보조 줄에 지금 보이는 버튼 이름 */
const aux = page =>
  page.evaluate(() =>
    [...document.querySelectorAll("#mode-tools button")]
      .filter(b => b.checkVisibility({ visibilityProperty: true }))
      .map(b => b.querySelector(".btn-label")?.textContent ?? b.textContent)
  );
const VIEW_PLACED = ["놓인 숫자", "후보"];
/** 좁은 한 줄에서는 2개·3개가 순환 버튼 하나(처음은 전체)다 */
const VIEW_CANDIDATE = ["놓인 숫자", "후보", "다중", "전체", "칸 선택"];
const MULTI = ["행", "열", "상자", "전체", "메모 빼기"];

test("화면 크기마다 1~9 줄은 하나이고, 동작 버튼은 모두 아이콘과 이름이 있으며, 버튼 수·스크롤이 기준 안에 든다", async () => {
  /** [폭, 높이, 터치, 버튼 상한, 세로 스크롤 상한] */
  for (const [width, height, mobile, most, scroll] of /** @type {Array<[number, number, boolean, number, number]>} */ ([
    [390, 844, true, 26, 0],
    [844, 390, true, 26, 0],
    [320, 568, true, 26, 60],
    [820, 1180, true, 26, 0],
    [1280, 800, false, 26, 0],
  ])) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      const at = `${width}×${height}`;
      const buttons = await visibleButtons(page);
      assert.ok(buttons.length <= most, `${at}: 버튼 ${buttons.length}개`);
      assert.equal(buttons.filter(b => b.digit).length, 9, `${at}: 1~9는 한 번씩`);
      assert.deepEqual(
        buttons.filter(b => !b.icon && !b.digit && !b.choice).map(b => b.name),
        [],
        `${at}: 아이콘 없는 버튼`
      );
      assert.deepEqual(
        buttons.filter(b => !b.label),
        [],
        `${at}: 이름 없는 버튼`
      );
      const [x, y] = await scrolls(page);
      assert.ok(x <= 0, `${at}: 가로 넘침 ${x}px`);
      assert.ok(y <= scroll, `${at}: 세로 스크롤 ${y}px`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("한글 글꼴이 넓은 기기: 글자 폭이 5% 넓어도 도구·보조 줄의 이름이 칸 안에 든다", async () => {
  // 시스템 산세리프라 기기마다 한글 폭이 다르다. 여유가 가장 적은 크기에서 글자 사이를 벌려 흉내 낸다
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [320, 568, false],
    [320, 640, true],
    [390, 844, true],
    [667, 375, true],
    [681, 900, false],
  ])) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      await page.addStyleTag({ content: "#stage .btn, #stage .segmented > button { letter-spacing: 0.05em }" });
      const cut = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("#play-controls .btn, #hint-panel .btn, #mode-tools button")].flatMap(b => {
            if (!b.checkVisibility({ visibilityProperty: true })) return [];
            const box = b.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(b.querySelector(".btn-label") ?? b);
            const text = range.getBoundingClientRect();
            return text.left < box.left + 1 || text.right > box.right - 1 ? [b.textContent] : [];
          })
        );
      await page.locator("#multi-select").click();
      assert.deepEqual(await cut(), [], `${width}×${height}: 다중 선택`);
      await viewCandidates(page);
      assert.deepEqual(await cut(), [], `${width}×${height}: 후보 보기`);
    } finally {
      await ctx.close();
    }
  }
});

test("직접 입력 편집: 좁고 낮은 화면에서도 버튼마다 아이콘이 있고 이름이 칸 안에 든다", async () => {
  const { ctx, page, errors } = await openApp({ viewport: { width: 320, height: 568 }, mobile: true });
  try {
    await openCustomTab(page);
    await page.getByRole("button", { name: "판에 입력하기" }).click();
    await page.locator(".stage.is-editing").waitFor();
    assert.deepEqual(
      (await visibleButtons(page)).filter(b => !b.icon && !b.digit).map(b => b.name),
      []
    );
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll("#edit-bar .btn, #play-controls .btn")].flatMap(b => {
        const box = b.getBoundingClientRect();
        const text = b.querySelector(".btn-label").getBoundingClientRect();
        return text.left < box.left || text.right > box.right ? [b.textContent] : [];
      })
    );
    assert.deepEqual(cut, [], "이름이 칸을 넘지 않는다");
    assert.ok((await scrolls(page))[0] <= 0, "가로 넘침이 없다");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("직접 입력 편집: 풀이 화면 배치로 한 화면에 들고, 쓸 수 있는 조작만 남으며, 입력해도 판이 움직이지 않는다", async () => {
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [844, 390, true],
    [390, 844, true],
    [1280, 800, false],
  ])) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openCustomTab(page);
      await page.getByRole("button", { name: "판에 입력하기" }).click();
      await page.locator(".stage.is-editing").waitFor();
      const at = `${width}×${height}`;
      const [x, y] = await scrolls(page);
      assert.ok(x <= 0 && y <= 0, `${at}: 스크롤 ${x}, ${y}`);
      const names = (await visibleButtons(page)).map(b => b.name);
      for (const id of ["edit-clear", "edit-check", "undo", "redo", "multi-select"])
        assert.ok(names.includes(id), `${at}: ${id}`);
      for (const id of ["note-mode", "color-mode", "view-mode", "note-remove", "hint", "open-play-tools", "pause"])
        assert.equal(names.includes(id), false, `${at}: ${id}는 입력 중에 보이지 않는다`);
      // 숫자 키에는 숫자만: 남은 개수("9개")·완료 표시는 없다. 0은 지우기
      assert.deepEqual(
        (await page.locator("#pad [data-value]").allTextContents()).map(t => t.trim()),
        ["1", "2", "3", "4", "5", "6", "7", "8", "9", ""],
        `${at}: 남은 개수 없음`
      );
      const board = () => page.locator("#board").boundingBox();
      const before = await board();
      // 데스크톱은 숫자 패드 대신 키보드로 넣는다
      if (mobile) await page.locator('#pad [data-value="5"]').click();
      else await page.keyboard.press("5");
      assert.equal(await cell(page, 0).textContent(), "5");
      await page.locator("#multi-select").click();
      assert.deepEqual(await board(), before, `${at}: 판 좌표`);
      await page.locator("#undo").click();
      assert.equal(await cell(page, 0).textContent(), "", `${at}: 되돌리기`);
      assert.deepEqual(await board(), before, `${at}: 판 좌표`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("풀이 도구·이 판 창: 몸통의 버튼마다 아이콘이 있고 이름이 칸 안에 든다(글자 폭 5% 넓게도)", async () => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile: true });
    try {
      await openPuzzle(page);
      await page.addStyleTag({ content: ".dialog .btn { letter-spacing: 0.05em }" });
      for (const [opener, dialog] of [
        ["#open-play-tools", "#play-tools"],
        ["#open-game-menu", "#game-menu"],
      ]) {
        await page.locator(opener).click();
        const bad = await page.evaluate(selector => {
          const body = document.querySelector(`${selector} .dialog-body`);
          const buttons = [...body.querySelectorAll(".btn")];
          return {
            count: buttons.length,
            noIcon: buttons.filter(b => !b.querySelector("svg")).map(b => b.textContent),
            cut: buttons
              .filter(b => {
                const box = b.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(b.querySelector(".btn-label"));
                const text = range.getBoundingClientRect();
                return text.left < box.left + 1 || text.right > box.right - 1;
              })
              .map(b => b.textContent),
            sideways: body.scrollWidth - body.clientWidth,
          };
        }, dialog);
        const at = `${width}×${height} ${dialog}`;
        assert.ok(bad.count >= 7, `${at}: 버튼 ${bad.count}개`);
        assert.deepEqual(bad.noIcon, [], `${at}: 아이콘 없는 버튼`);
        assert.deepEqual(bad.cut, [], `${at}: 잘린 이름`);
        assert.ok(bad.sideways <= 0, `${at}: 가로 넘침 ${bad.sideways}px`);
        await page.keyboard.press("Escape");
        await page.locator(dialog).waitFor({ state: "hidden" });
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("패드 키: 남은 개수를 보이고 다 놓으면 체크로 바뀐다", async () => {
  const { ctx, page } = await openApp(PHONE);
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const key = page.locator('#pad [data-value="1"]');
    let left = 9 - puzzle.filter(d => d === 1).length;
    assert.equal(await key.locator(".btn-meta").textContent(), `${left}개`);
    assert.equal(await key.getAttribute("aria-label"), `1 넣기, ${left}개 남음`);
    const box = await key.boundingBox();
    for (const i of solution.flatMap((d, i) => (d === 1 && !puzzle[i] ? [i] : []))) {
      await cell(page, i).tap();
      await key.tap();
      left -= 1;
    }
    assert.equal(left, 0);
    assert.equal(await key.locator(".btn-meta svg.icon").count(), 1);
    assert.equal(await key.getAttribute("aria-label"), "1 넣기, 다 놓음");
    assert.ok(await key.isEnabled(), "다 놓은 숫자도 고칠 수 있다");
    assert.deepEqual(await key.boundingBox(), box, "체크로 바뀌어도 크기·위치가 같다");
  } finally {
    await ctx.close();
  }
});

test("보기: 켜면 패드 숫자가 넣기 대신 강조가 되고, 숫자 키는 그대로 넣으며, 끄거나 Esc면 되돌아온다", async () => {
  const { ctx, page, errors } = await openApp(PHONE);
  try {
    const { puzzle, solution } = await openPuzzle(page);
    const at = puzzle.indexOf(0);
    await cell(page, at).tap();
    const before = await digits(page);
    await page.locator("#view-mode").tap();
    assert.equal(await pressed(page, "#view-mode"), "true");
    assert.deepEqual(await aux(page), VIEW_PLACED);
    await page.locator('#pad [data-value="2"]').tap();
    assert.deepEqual(await digits(page), before, "숫자를 넣지 않는다");
    assert.equal(await page.locator(".cell.is-digit-focus").count(), puzzle.filter(d => d === 2).length);
    assert.equal(await pressed(page, '#pad [data-value="2"]'), "true");
    // 키보드 숫자는 보기 중에도 넣기다
    await page.keyboard.press(String(solution[at]));
    assert.equal(await cell(page, at).textContent(), String(solution[at]));
    // 끄면 강조가 풀리고 패드가 다시 숫자를 넣는다
    await page.locator("#view-mode").tap();
    assert.equal(await page.locator(".cell.is-digit-focus").count(), 0);
    assert.deepEqual(await aux(page), []);
    const next = puzzle.indexOf(0, at + 1);
    await cell(page, next).tap();
    await page.locator(`#pad [data-value="${solution[next]}"]`).tap();
    assert.equal(await cell(page, next).textContent(), String(solution[next]));
    // 후보로 바꾸면 칸 수와 후보 도구, V는 바로 후보 보기
    await viewCandidates(page);
    assert.deepEqual(await aux(page), VIEW_CANDIDATE);
    assert.match(await page.locator('#pad [data-value="1"] .btn-meta').textContent(), /칸$/);
    await page.keyboard.press("Escape");
    assert.equal(await pressed(page, "#view-mode"), "false");
    assert.equal(await page.evaluate(() => document.body.dataset.screen), "play", "Esc는 보기부터 끈다");
    await page.keyboard.press("v");
    assert.deepEqual(await aux(page), VIEW_CANDIDATE);
    // 보조 줄이 사라질 때 그 안의 포커스는 줄을 연 버튼으로 돌아간다
    await page.locator("#candidate-multi").focus();
    await page.keyboard.press("v");
    assert.deepEqual(await aux(page), []);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "view-mode");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("보조 줄: 모드에 따라 내용만 바뀌고 자리는 그대로, 힌트·일시정지에는 비며, 감춘 도구는 탭 순서에 없다", async () => {
  for (const options of [PHONE, {}]) {
    const { ctx, page, errors } = await openApp(options);
    try {
      const { puzzle } = await openPuzzle(page);
      const [a, b] = puzzle.flatMap((d, i) => (d ? [] : [i]));
      await cell(page, a).click();
      const spots = () =>
        page.evaluate(() =>
          ["#board", ".hud", "#pad", "#play-controls", "#hint-panel", "#mode-tools"].map(s => {
            const r = document.querySelector(s).getBoundingClientRect();
            return [s, r.x + scrollX, r.y + scrollY, r.width, r.height].join(" ");
          })
        );
      const start = await spots();
      const is = async (expected, what) => {
        assert.deepEqual(await aux(page), expected, what);
        const focusable = await page.evaluate(
          () => [...document.querySelectorAll("#mode-tools .mode-row")].filter(r => !r.inert).length
        );
        assert.equal(focusable, expected.length ? 1 : 0, `${what}: 감춘 도구는 inert`);
        assert.deepEqual(await spots(), start, `${what}: 자리`);
      };
      await is([], "처음");
      await page.locator("#multi-select").click();
      await is(MULTI, "다중 선택");
      await page.locator("#color-mode").click();
      await is(MULTI, "색칠 + 다중 선택은 범위 선택");
      await page.locator("#multi-select").click();
      await is(["같은 색 선택"], "색칠");
      await page.locator("#view-mode").click();
      assert.equal(await pressed(page, "#color-mode"), "false", "보기는 색칠을 끄고 켜진다");
      await is(VIEW_PLACED, "보기");
      await page.locator("#multi-select").click();
      await is(VIEW_PLACED, "보기 + 다중 선택은 보기");
      await page.locator("#view-mode").click();
      await is(MULTI, "보기를 끄면 다중 선택");
      await page.locator("#multi-select").click();
      // 모드 없이 여러 칸을 고르면 범위 도구가 나온다. R·C·B 키는 줄이 비어 있어도 된다
      await cell(page, b).click();
      await is([], "한 칸");
      await page.keyboard.press("r");
      assert.equal(await page.locator(".cell.is-selected").count(), 9);
      await is(MULTI, "여러 칸");
      await page.keyboard.press("p");
      await is([], "일시정지");
      await page.locator("#resume").click();
      await is(MULTI, "이어 하기");
      await page.keyboard.press("h");
      await waitHint(page);
      assert.deepEqual(await aux(page), [], "힌트");
      await page.keyboard.press("Escape");
      await is(MULTI, "힌트를 닫음");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("옮긴 기능: 일시정지는 시간 칸 전체, 채우기는 풀이 도구와 F·Shift+F, 시간을 숨겨도 일시정지는 남는다", async () => {
  const { ctx, page, errors } = await openApp(PHONE);
  try {
    const { puzzle } = await openPuzzle(page);
    const [a, b] = puzzle.flatMap((d, i) => (d ? [] : [i]));
    const noted = i => cell(page, i).locator(".note").count();
    await cell(page, a).tap();
    await fillFromTools(page, "선택 채우기");
    assert.ok((await noted(a)) > 0);
    assert.equal(await noted(b), 0);
    await fillFromTools(page, "전체 후보 채우기");
    assert.ok((await noted(b)) > 0);
    await page.locator("#undo").tap();
    await page.locator("#undo").tap();
    assert.equal(await noted(a), 0);
    await page.keyboard.press("Shift+f");
    assert.ok((await noted(a)) > 0);

    const pause = page.locator(".hud-time #pause");
    assert.match((await pause.getAttribute("aria-label")) ?? "", /일시정지/);
    // 시간 칸 전체가 버튼: 칸 안쪽(구분선 1px 제외)을 꽉 채우고, 시간 글자를 눌러도 일시정지다
    const box = await pause.boundingBox();
    const slot = await page.locator(".hud-time").boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
    assert.ok(
      Math.abs(box.width - slot.width) <= 1 && Math.abs(box.height - slot.height) <= 1,
      JSON.stringify({ box, slot })
    );
    const value = await page.locator("#hud-time").boundingBox();
    await page.touchscreen.tap(value.x + value.width / 2, value.y + value.height / 2);
    await page.locator("#pause-card").waitFor({ state: "visible" });
    await page.locator("#resume").tap();

    const boardBefore = await page.locator("#board").boundingBox();
    await page.locator("#open-settings").tap();
    await page.locator('#dialog-tab button[data-value="screen"]').tap();
    await page.locator("#set-timer").tap();
    await page.locator("#settings-close").tap();
    assert.equal(await page.locator("#hud-time").isVisible(), false);
    assert.equal(await pause.isVisible(), true);
    // 시간을 숨겨도 계기판 높이와 판 자리는 그대로다
    assert.deepEqual(await page.locator(".hud-time").boundingBox(), slot);
    assert.deepEqual(await page.locator("#board").boundingBox(), boardBefore);
    await pause.tap();
    await page.locator("#pause-card").waitFor({ state: "visible" });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
