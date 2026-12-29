// 보기 모드의 보조 줄(넓은 화면 두 줄 · 좁은 화면 한 줄과 후보 개수 순환 버튼)과, 포인터로 누른 버튼에 남은 포커스에서의 Space.
// 모드별 보조 줄 내용은 play-controls, 후보 개수 필터의 강조·칸 수는 play가 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  cell,
  chooseTechnique,
  closeByEscape,
  createOpenApp,
  openCustomTab,
  openPuzzle,
  openSettings,
  viewCandidates,
  waitBoard,
  waitHint,
} from "./helpers/app.mjs";

const env = singleFileSuite("view-row-space");
const openApp = createOpenApp(env);
const pressed = (page, selector) => page.locator(selector).getAttribute("aria-pressed");

/** 보조 줄에 보이는 버튼의 자리(문서 좌표)와 글이 칸 밖으로 나가는지. 누르는 동안 내려앉은(:active 1px) 버튼이 올라온 뒤에 잰다 */
const row = async page => {
  await page.waitForFunction(() => !document.querySelector("#mode-tools :active"));
  return page.evaluate(() => {
    const round = n => Math.round(n * 10) / 10;
    return [...document.querySelectorAll("#mode-tools button")]
      .filter(b => b.checkVisibility({ visibilityProperty: true }))
      .map(b => {
        const box = b.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(b.querySelector(".btn-label") ?? b);
        const text = range.getBoundingClientRect();
        return {
          name: b.querySelector(".btn-label")?.textContent ?? b.textContent,
          x: round(box.x),
          y: round(box.y + scrollY),
          w: round(box.width),
          h: round(box.height),
          right: round(box.right),
          cut: text.left < box.left + 1 || text.right > box.right - 1,
        };
      });
  });
};
/** 판·보조 줄의 문서 좌표와 세로·가로 넘침 */
const frame = page =>
  page.evaluate(() => {
    const root = document.documentElement;
    const at = s => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [r.x + scrollX, r.y + scrollY, r.width, r.height];
    };
    return {
      board: at("#board"),
      aux: at("#mode-tools"),
      over: [root.scrollWidth > root.clientWidth, root.scrollHeight - root.clientHeight],
    };
  });
const same = (values, what) => assert.ok(Math.max(...values) - Math.min(...values) <= 0.2, `${what}: ${values}`);

test("보기 줄(넓은 화면): 세그먼트 한 줄, 후보 도구 네 개가 같은 폭으로 한 줄이고 어느 모드든 자리가 같다", async () => {
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [1280, 800, false],
    [1280, 800, true],
    [720, 800, false],
  ])) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      const at = `${width}×${height}${mobile ? " 터치" : ""}`;
      const start = await frame(page);
      const [left, , wide] = start.aux;
      const quiet = await page
        .locator("#mode-tools")
        .evaluate(e => [
          /** @type {HTMLElement} */ (e).innerText.trim(),
          [...e.children].filter(row => row.checkVisibility({ visibilityProperty: true })).length,
        ]);
      assert.deepEqual(quiet, ["", 0], `${at}: 켜진 모드가 없으면 상자나 글 없이 자리만`);
      await viewCandidates(page);
      const [placed, candidate, ...tools] = await row(page);
      assert.deepEqual(
        tools.map(b => b.name),
        ["다중", "2개", "3개", "칸 선택"],
        at
      );
      same([placed.w, candidate.w], `${at}: 세그먼트 두 칸의 폭`);
      const well = await page.locator("#view-kind").boundingBox();
      same([well.width, wide], `${at}: 세그먼트가 열 폭을 다 쓴다`);
      same([well.height, ...tools.map(b => b.h)], `${at}: 두 줄의 높이`);
      same(
        tools.map(b => b.w),
        `${at}: 버튼 폭`
      );
      same(
        tools.map(b => b.y),
        `${at}: 버튼 줄`
      );
      same([tools[0].x, left], `${at}: 왼쪽 끝`);
      same([tools[3].right, left + wide], `${at}: 오른쪽 끝`);
      assert.ok(tools[0].y > placed.y + placed.h, `${at}: 버튼은 세그먼트 아랫줄`);
      assert.deepEqual(await frame(page), start, `${at}: 후보`);
      for (const mode of ["#view-mode", "#multi-select", "#color-mode"]) {
        await page.locator(mode).click();
        assert.deepEqual(await frame(page), start, `${at}: ${mode}`);
        const cut = (await row(page)).filter(b => b.cut);
        assert.deepEqual(cut, [], `${at}: ${mode} 글 잘림`);
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("직접 입력: 보조 줄은 범위 선택 한 줄 높이뿐이고 버튼 아래에 빈 자리가 남지 않는다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    await openCustomTab(page);
    await page.getByRole("button", { name: "판에 입력하기" }).click();
    await page.locator(".stage.is-editing").waitFor();
    const start = await frame(page);
    await page.locator("#multi-select").click();
    const buttons = await row(page);
    assert.deepEqual(
      buttons.map(b => b.name),
      ["행", "열", "상자", "전체"]
    );
    same([start.aux[3], ...buttons.map(b => b.h)], "줄 높이");
    assert.deepEqual(await frame(page), start);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("직접 입력: 600~900px 어느 폭에서도 [비우기 | 검사하고 시작]의 아이콘·이름이 버튼 안에 들고 페이지가 가로로 넘치지 않는다", async () => {
  for (const mobile of [false, true]) {
    const { ctx, page, errors } = await openApp({ viewport: { width: 768, height: 1024 }, mobile });
    try {
      await openCustomTab(page);
      await page.getByRole("button", { name: "판에 입력하기" }).click();
      await page.locator(".stage.is-editing").waitFor();
      const check = async at => {
        const bad = await page.evaluate(
          () =>
            new Promise(done =>
              requestAnimationFrame(() => {
                const out = [];
                const root = document.documentElement;
                if (root.scrollWidth > innerWidth) out.push(`페이지 ${root.scrollWidth} > ${innerWidth}`);
                const bar = document.querySelector("#edit-bar").getBoundingClientRect();
                for (const button of document.querySelectorAll("#edit-bar > .btn")) {
                  const box = button.getBoundingClientRect();
                  if (box.right > bar.right + 0.5) out.push(`${button.id} 줄 밖`);
                  for (const part of button.querySelectorAll(":scope > .icon, .btn-label")) {
                    const r = part.getBoundingClientRect();
                    const range = document.createRange();
                    range.selectNodeContents(part);
                    const text = part.matches(".btn-label") ? range.getBoundingClientRect() : r;
                    if (Math.min(r.left, text.left) < box.left + 3 || Math.max(r.right, text.right) > box.right - 3)
                      out.push(`${button.id} ${box.width}: ${text.left - box.left}~${text.right - box.left}`);
                  }
                }
                done(out);
              })
            )
        );
        assert.deepEqual(bad, [], `${mobile ? "터치 " : ""}${at}`);
      };
      for (const wide of [false, true]) {
        // 글자 폭이 5% 넓은 기기(play-controls 시험과 같은 방법)
        if (wide) await page.addStyleTag({ content: "#stage .btn { letter-spacing: 0.05em }" });
        for (let width = 600; width <= 900; width += 6) {
          await page.setViewportSize({ width, height: 1024 });
          await check(`${width}${wide ? " 넓은 글꼴" : ""}`);
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("보조 줄 설명: 글꼴이 넓은 기기에서도 줄 높이 안에 들어 세로 스크롤을 늘리지 않는다", async () => {
  for (const [width, height, mobile] of /** @type {Array<[number, number, boolean]>} */ ([
    [568, 320, true],
    [320, 568, true],
    [720, 800, false],
  ])) {
    const { ctx, page } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      await page.addStyleTag({ content: ".mode-note { letter-spacing: 0.15em }" });
      const over = await page.evaluate(() => {
        const slot = document.querySelector("#mode-tools").getBoundingClientRect();
        return [...document.querySelectorAll(".mode-note")]
          .filter(n => n.checkVisibility())
          .filter(n => n.getBoundingClientRect().bottom > slot.bottom || n.getBoundingClientRect().top < slot.top)
          .map(n => n.textContent);
      });
      assert.deepEqual(over, [], `${width}×${height}`);
    } finally {
      await ctx.close();
    }
  }
});

test("보기 줄(좁은 화면): 한 줄에서 후보 개수 버튼 하나가 전체 → 2개 → 3개 → 전체로 돌고 폭이 그대로다", async () => {
  for (const [width, height] of [
    [412, 760],
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile: true });
    try {
      await openPuzzle(page);
      const at = `${width}×${height}`;
      const start = await frame(page);
      // 두 줄로 나누기 전의 자리는 내용이 넘치지 않는 52px 한 줄이었다. 같은 글꼴에서 그 배치와 스크롤이 똑같아야 한다
      // (절대값은 기기 글꼴에 따라 달라 상한으로 쓰지 않는다)
      const blank = await page.addStyleTag({
        content: "#mode-tools { min-height: 52px } #mode-tools > * { display: none }",
      });
      assert.deepEqual(await frame(page), start, `${at}: 보조 줄이 스크롤·자리를 늘리지 않는다`);
      await blank.evaluate(style => style.remove());
      await page.locator("#view-mode").tap();
      assert.deepEqual(await frame(page), start, `${at}: 놓인 숫자`);
      await page.locator('#view-kind button[data-value="candidate"]').tap();
      const cycle = page.locator("#candidate-count-cycle");
      const seen = [];
      const spots = [];
      for (let i = 0; i < 4; i++) {
        const buttons = await row(page);
        assert.deepEqual(
          buttons.filter(b => b.cut),
          [],
          `${at}: 글 잘림`
        );
        same(
          [buttons[2], buttons[3], buttons[4]].map(b => b.y),
          `${at}: 한 줄`
        );
        same([buttons[4].right, start.aux[0] + start.aux[2]], `${at}: 오른쪽 끝`);
        spots.push(JSON.stringify(buttons.map(({ x, y, w, h }) => [x, y, w, h])));
        seen.push([
          buttons.map(b => b.name).join(" "),
          await cycle.getAttribute("aria-label"),
          await cycle.getAttribute("aria-pressed"),
          await cycle.locator("svg path").getAttribute("d"),
        ]);
        assert.deepEqual(await frame(page), start, `${at}: ${i}번 누름`);
        await cycle.tap();
      }
      assert.equal(new Set(spots).size, 1, `${at}: 버튼 자리·폭`);
      assert.deepEqual(
        seen.map(s => s.slice(0, 3)),
        [
          ["놓인 숫자 후보 다중 전체 칸 선택", "후보 개수: 전체", "false"],
          ["놓인 숫자 후보 다중 2개 칸 선택", "후보 개수: 2개인 칸만", "true"],
          ["놓인 숫자 후보 다중 3개 칸 선택", "후보 개수: 3개인 칸만", "true"],
          ["놓인 숫자 후보 다중 전체 칸 선택", "후보 개수: 전체", "false"],
        ],
        at
      );
      assert.equal(new Set(seen.map(s => s[3])).size, 3, `${at}: 상태마다 다른 아이콘`);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("Space: 마우스로 누른 버튼에 남은 포커스에서는 메모 모드를 바꾸고, 키보드로 옮겨 간 버튼에서는 그 버튼을 누른다", async () => {
  const { ctx, page, errors } = await openApp();
  try {
    const { puzzle } = await openPuzzle(page);
    const focused = () => page.evaluate(() => document.activeElement?.id);
    await page.locator("#multi-select").click();
    assert.equal(await focused(), "multi-select");
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#multi-select"), "true", "누른 버튼을 다시 누르지 않는다(뗄 때의 click도)");
    assert.equal(await pressed(page, "#note-mode"), "true");
    // 키를 눌러 :focus-visible이 켜진 뒤에도, 길게 눌러도 같다
    await page.keyboard.down("Space");
    await page.keyboard.down("Space");
    await page.keyboard.up("Space");
    assert.equal(await pressed(page, "#multi-select"), "true");
    assert.equal(await pressed(page, "#note-mode"), "false", "길게 눌러도 한 번");
    // Enter는 그대로 버튼을 누른다
    await page.keyboard.press("Enter");
    assert.equal(await pressed(page, "#multi-select"), "false");
    assert.equal(await pressed(page, "#note-mode"), "false");

    // Tab으로 옮겨 간 버튼
    await page.keyboard.press("Tab");
    assert.equal(await focused(), "color-mode");
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#color-mode"), "true");
    assert.equal(await pressed(page, "#note-mode"), "false");
    // 같은 버튼을 마우스로 누르면 그때부터 포인터 포커스
    await page.locator("#color-mode").click();
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#color-mode"), "false");
    assert.equal(await pressed(page, "#note-mode"), "true");

    // 창을 Esc로 닫아 연 버튼으로 돌아온 포커스도 누른 방식(마우스)을 따른다
    await page.locator("#open-play-tools").click();
    await closeByEscape(page, "#play-tools");
    assert.equal(await focused(), "open-play-tools");
    await page.keyboard.press("Space");
    assert.equal(await page.locator("#play-tools").evaluate(d => d.open), false);
    assert.equal(await pressed(page, "#note-mode"), "false");
    // 창 안에서는 마우스로 누른 스위치도 Space로 누른다
    await page.locator("#open-play-tools").click();
    const auto = page.locator("#auto-candidates");
    await auto.click();
    const on = await auto.isChecked();
    await auto.focus();
    await page.keyboard.press("Space");
    assert.notEqual(await auto.isChecked(), on, "창 안의 Space");
    await closeByEscape(page, "#play-tools");
    assert.equal(await pressed(page, "#note-mode"), "false");

    // 판 칸에서는 지금처럼 메모 전환
    await cell(page, puzzle.indexOf(0)).click();
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#note-mode"), "true");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Space: 터치로 누른 버튼도 같고, 배정하지 않은 키 배치·일시정지에서는 버튼을 누른다", async () => {
  const phone = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  try {
    await openPuzzle(phone.page);
    await phone.page.locator("#view-mode").tap();
    await phone.page.keyboard.press("Space");
    assert.equal(await pressed(phone.page, "#view-mode"), "true");
    assert.equal(await pressed(phone.page, "#note-mode"), "true");
  } finally {
    await phone.ctx.close();
  }

  const { ctx, page, errors } = await openApp();
  try {
    await openPuzzle(page);
    // 일시정지: 멈춘 동안 게임 키를 듣지 않으므로 계속하기 버튼이 눌린다
    await page.locator("#pause").click();
    await page.locator("#resume").waitFor();
    await page.keyboard.press("Space");
    await page.locator("#pause-card").waitFor({ state: "hidden" });
    assert.equal(await pressed(page, "#note-mode"), "false");

    await openSettings(page, "keys");
    await page.locator('.key-slot[data-action="NOTE"][data-slot="1"]').click();
    await page.keyboard.press("Backspace");
    await page.locator("#settings-close").click();
    await page.locator("#multi-select").click();
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#multi-select"), "false", "배정이 없으면 그대로 버튼을 누른다");
    assert.equal(await pressed(page, "#note-mode"), "false");
    assert.equal(await page.locator("#note-mode").getAttribute("title"), "메모 모드 (N)");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Space: 메모 전환이 막힌 상태(힌트를 보는 중 · 직접 입력 · 메모로 고정된 연습)에서는 마우스로 누른 버튼을 다시 누른다", async () => {
  const { ctx, page, errors } = await openApp();
  const scene = () => page.locator("#hint-dots").textContent();
  try {
    await openPuzzle(page);
    // 다음 숫자·다음 한 수: 연 버튼에서 Space로 다음 장면, 카드의 "다음 장면"에서도
    for (const id of ["#hint", "#hint-step"]) {
      await page.locator(id).click();
      await waitHint(page);
      const first = await scene();
      await page.keyboard.press("Space");
      assert.notEqual(await scene(), first, `${id}: 장면이 넘어간다`);
      assert.equal(await pressed(page, "#note-mode"), "false");
      await page.keyboard.press("Escape");
    }
    await page.locator("#hint-step").click();
    await waitHint(page);
    await page.locator('#hint-nav [aria-label="다음 장면"]').click();
    const second = await scene();
    await page.keyboard.press("Space");
    assert.notEqual(await scene(), second, "다음 장면");
    await page.keyboard.press("Escape");
    // 힌트를 닫으면 다시 메모 전환
    await page.locator("#multi-select").click();
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#multi-select"), "true");
    assert.equal(await pressed(page, "#note-mode"), "true");
    await page.locator("#go-home").click();

    // 직접 입력: 비우기를 누르고 Space로 확정
    await openCustomTab(page);
    await page.getByRole("button", { name: "판에 입력하기" }).click();
    await page.locator(".stage.is-editing").waitFor();
    await cell(page, 0).click();
    await page.keyboard.press("5");
    assert.equal(await cell(page, 0).textContent(), "5");
    await page.locator("#edit-clear").click();
    await page.keyboard.press("Space");
    assert.equal(await cell(page, 0).textContent(), "", "Space로 확정");
    await page.locator("#go-home").click();

    // 후보를 지우는 연습: 입력이 메모로 고정돼 바꿀 모드가 없다
    await chooseTechnique(page, "pointing");
    await waitBoard(page);
    assert.equal(await page.locator("#note-mode").isDisabled(), true);
    await page.locator("#multi-select").click();
    await page.keyboard.press("Space");
    assert.equal(await pressed(page, "#multi-select"), "false", "누른 버튼을 다시 누른다");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("메모 키 안내: 키 안내·메모 버튼이 N과 Space를 함께 보이고, 긴 키로 바꿔도 줄 밖으로 나가지 않는다", async () => {
  for (const width of [1280, 681]) {
    const { ctx, page } = await openApp({ viewport: { width, height: 900 } });
    try {
      await openPuzzle(page);
      const guide = page.locator("#key-guide-rows > div").first();
      const inside = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("#key-guide-rows > div, #note-mode")].every(box => {
            const b = box.getBoundingClientRect();
            return [...box.querySelectorAll(".keycap, .btn-label, .keys-label")].every(k => {
              const r = k.getBoundingClientRect();
              return !r.width || (r.left >= b.left - 0.5 && r.right <= b.right + 0.5);
            });
          })
        );
      const caps = page.locator("#note-mode .keycap");
      assert.deepEqual(await guide.locator(".keycap").allTextContents(), ["1–9", "N", "Space"]);
      assert.deepEqual(await caps.allTextContents(), ["N", "Space"]);
      assert.equal(await caps.last().isVisible(), width > 799, `${width}: 좁은 열의 버튼에는 첫 키만`);
      assert.equal(await page.locator("#note-mode").getAttribute("title"), "메모 모드 (N · Space)");
      assert.ok(await inside(), `${width}: 기본 키`);
      await openSettings(page, "keys");
      for (const [slot, key] of /** @type {Array<[number, string]>} */ ([
        [0, "PageDown"],
        [1, "NumpadSubtract"],
      ])) {
        await page.locator(`.key-slot[data-action="NOTE"][data-slot="${slot}"]`).click();
        await page.keyboard.press(key);
      }
      await page.locator("#settings-close").click();
      assert.deepEqual(await caps.allTextContents(), ["PgDn"]);
      assert.equal(await page.locator("#note-mode").getAttribute("title"), "메모 모드 (PgDn · Num -)");
      assert.ok(await inside(), `${width}: 긴 키`);
    } finally {
      await ctx.close();
    }
  }
});
