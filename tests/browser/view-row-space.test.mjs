// 보기 모드의 보조 줄(넓은 화면 두 줄 · 좁은 화면 한 줄과 후보 개수 순환 버튼).
// 모드별 보조 줄 내용은 play-controls, 후보 개수 필터의 강조·칸 수는 play가 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { createOpenApp, openPuzzle, viewCandidates } from "./helpers/app.mjs";

const env = singleFileSuite("view-row-space");
const openApp = createOpenApp(env);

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

test("보기 줄(좁은 화면): 한 줄에서 후보 개수 버튼 하나가 전체 → 2개 → 3개 → 전체로 돌고 폭이 그대로다", async () => {
  /** [폭, 높이, 세로 스크롤 상한(두 줄로 바꾸기 전 값)] */
  for (const [width, height, scroll] of [
    [412, 760, 30],
    [390, 844, 0],
    [320, 568, 29],
    [844, 390, 0],
    [568, 320, 42],
  ]) {
    const { ctx, page, errors } = await openApp({ viewport: { width, height }, mobile: true });
    try {
      await openPuzzle(page);
      const at = `${width}×${height}`;
      const start = await frame(page);
      assert.ok(start.over[1] <= scroll, `${at}: 세로 스크롤 ${start.over[1]}px`);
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
