// 화면에 보이는 모든 버튼(판 칸 포함)이 면 어디를 눌러도 그 버튼에 닿는지: 여러 지점의 elementFromPoint가 버튼 자신(또는 자식)이어야 한다.
// 보조 줄의 모드마다, 힌트를 열기 전·연 동안·닫은 뒤를 여러 화면 크기에서 본다. 빈 요소가 위에 겹치는 결함(#hint-dock)을 막는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, createOpenApp, openCustomTab, openPuzzle, waitHint } from "./helpers/app.mjs";

const env = singleFileSuite("pointer-reach");
const openApp = createOpenApp(env);

/**
 * 보이는 버튼마다 5×5 지점(둥근 모서리 네 점은 제외)을 누를 때 닿는 요소를 본다. 스크롤해 화면 안으로 들인 뒤 재고 되돌린다.
 * 설명 카드는 보조 줄 위에 겹쳐 두는 설계라, 카드가 열려 있을 때 카드 밖 버튼의 지점이 카드에 닿는 것만 셈에서 뺀다
 * @returns {Promise<{ count: number, blocked: string[] }>}
 */
const probe = page =>
  page.evaluate(() => {
    const [startX, startY] = [scrollX, scrollY];
    const name = el =>
      el
        ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${[...el.classList].join(".")}` +
          (el.dataset.index ? `[${el.dataset.index}]` : el.dataset.value ? `[${el.dataset.value}]` : "")
        : "없음";
    let count = 0;
    const blocked = [];
    for (const button of document.querySelectorAll("button, [role=button], .cell")) {
      if (!button.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      if (button.closest("[inert]")) continue;
      button.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const box = button.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      count++;
      const along = size => [2, size * 0.25, size * 0.5, size * 0.75, size - 2];
      const xs = along(box.width);
      const ys = along(box.height);
      let points = 0;
      let missed = 0;
      let by = "";
      for (const [i, x] of xs.entries())
        for (const [j, y] of ys.entries()) {
          if ((i === 0 || i === 4) && (j === 0 || j === 4)) continue;
          const hit = document.elementFromPoint(box.x + x, box.y + y);
          points++;
          if (hit && button.contains(hit)) continue;
          missed++;
          by = name(hit);
        }
      if (missed) blocked.push(`${name(button)} ${missed}/${points} ← ${by}`);
    }
    scrollTo(startX, startY);
    return { count, blocked };
  });

/** 지금 화면을 재고, 막힌 버튼을 장면 이름과 함께 모은다 */
const collect = async (page, found, scene) => {
  const { count, blocked } = await probe(page);
  assert.ok(count > 0, `${scene}: 잰 버튼이 없다`);
  for (const line of blocked) found.push(`${scene}: ${line}`);
};

/** 보조 줄의 내용마다 켜고 재고 끈다 */
const everyRow = async (page, found, when) => {
  const click = selector => page.locator(selector).click();
  await collect(page, found, `${when} · 빈 줄`);
  await click("#note-mode");
  await collect(page, found, `${when} · 메모`);
  await click("#note-mode");
  await click("#view-mode");
  await collect(page, found, `${when} · 보기(놓인 숫자)`);
  await click('#view-kind button[data-value="candidate"]');
  await collect(page, found, `${when} · 보기(후보)`);
  await click('#view-kind button[data-value="placed"]');
  await click("#view-mode");
  for (const [mode, label] of [
    ["#multi-select", "다중 선택"],
    ["#color-mode", "색칠"],
    ["#hypothesis", "가설"],
  ]) {
    await click(mode);
    await collect(page, found, `${when} · ${label}`);
    // 가설은 끝내는 버튼으로 나간다
    await click(mode === "#hypothesis" ? "#hypothesis-discard" : mode);
  }
};

/** 가로 화면·터치를 포함한 화면 크기 */
const SCREENS = /** @type {Array<[number, number, boolean]>} */ ([
  [320, 568, false],
  [320, 568, true],
  [360, 740, true],
  [412, 915, false],
  [412, 915, true],
  [700, 900, false],
  [700, 900, true],
  [844, 390, false],
  [844, 390, true],
  [1024, 768, false],
  [1024, 768, true],
  [1280, 800, false],
  [1920, 1080, false],
]);

for (const [width, height, mobile] of SCREENS) {
  test(`보이는 모든 버튼은 면 어디서나 눌린다: ${width}×${height} ${mobile ? "터치" : "마우스"}`, async () => {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openPuzzle(page);
      await cell(page, 40).click();
      const found = [];
      await everyRow(page, found, "힌트 전");
      await page.locator("#hint").click();
      await waitHint(page);
      await collect(page, found, "힌트 중");
      await page.getByRole("button", { name: "힌트 닫기" }).click();
      await page.locator("#hint-card").waitFor({ state: "hidden" });
      await everyRow(page, found, "힌트 뒤");
      assert.deepEqual(found, []);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test(`직접 입력의 버튼도 면 어디서나 눌린다: ${width}×${height} ${mobile ? "터치" : "마우스"}`, async () => {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile });
    try {
      await openCustomTab(page);
      await page.getByRole("button", { name: "판에 입력하기" }).click();
      await page.locator(".stage.is-editing").waitFor();
      const found = [];
      await collect(page, found, "직접 입력");
      await page.locator("#multi-select").click();
      await collect(page, found, "직접 입력 · 다중 선택");
      assert.deepEqual(found, []);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}
