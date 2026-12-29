// 힌트 장면·근거: 타임라인·툴팁·범례·위치 짚기·설명 수준·픽셀(외곽선) 검증.
// 한 파일짜리 배포본(index.html만 응답하는 서버)을 실제 Chromium으로 연다. 환경은 helpers/single-file.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";
import { createGame, place, serializeGame } from "../../js/core/game.js";
import { findHint } from "../../js/core/hint.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import {
  createOpenApp,
  SEED,
  openPuzzle,
  waitBoard,
  boardDigits,
  cell,
  waitHint,
  savePractice,
  chooseTechnique,
  hintText,
  overlayCount,
  openSettings,
  waitSaved,
  savesDone,
} from "./helpers/app.mjs";

const env = singleFileSuite("hint-scene");
const openApp = createOpenApp(env);

const peekCells = (page, layer = "fill") =>
  page.locator(`.board-lines .loc-peek-${layer}`).evaluate(fill => {
    const inverse = fill.getScreenCTM().inverse();
    return [...document.querySelectorAll("#board .cell")].flatMap((cell, index) => {
      const { x, y, width, height } = cell.getBoundingClientRect();
      const center = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(inverse);
      return fill.isPointInFill(center) ? [index] : [];
    });
  });

test("힌트 글의 위치 이름: 올리면 판에서 그 자리를 보이고, 누르면 다시 누를 때까지 남고, 장면이 바뀌면 지운다", async () => {
  const { ctx, page, errors } = await openApp();
  await openPuzzle(page, SEED, "hard-plus");
  await page.locator("#hint").click();
  await page.locator("#hint-card").waitFor();
  const refs = page.locator("#hint-text p .loc-ref");
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  for (let k = 0; k < 12 && (await refs.count()) < 2; k++) await next.click();
  assert.ok((await refs.count()) >= 2, "위치가 둘 이상 나오는 장면");
  const peek = page.locator(".board-lines .loc-peek");

  // 올리면 보이고, 떼면 사라진다
  const first = refs.first();
  await first.hover();
  assert.equal(await peek.count(), 1);
  const want = await first.getAttribute("data-cell");
  if (want !== null) assert.deepEqual(await peekCells(page), [Number(want)]);
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 0);

  // 누르면 남는다(다른 데로 옮겨도). 다시 누르면 사라진다
  const second = refs.nth(1);
  await second.click();
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 1);
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  await second.click();
  await page.mouse.move(1, 1);
  assert.equal(await peek.count(), 0);

  // 키보드: Tab으로 옮기면 보이고, Space는 메모 모드를 바꾸지 않고 고정한다
  await second.focus();
  await page.keyboard.press("Space");
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#key-guide-mode").textContent(), "숫자", "Space가 메모 모드로 새지 않는다");
  assert.equal(await peek.count(), 1);

  // 장면이 바뀌면 지운다
  await next.click();
  assert.equal(await peek.count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("위치 짚기는 떨어진 칸·하우스·연결된 묶음에 같은 바탕과 외곽선 규칙을 쓴다", async () => {
  const { ctx, page, errors } = await openApp();
  await openPuzzle(page, SEED, "hard-plus");
  await page.locator("#hint").click();
  await waitHint(page);
  const ref = page.locator("#hint-text .loc-ref").first();
  const show = async (target, expected) => {
    await ref.evaluate((node, data) => {
      for (const key of ["cell", "unit", "cells", "units", "cands"]) delete node.dataset[key];
      Object.assign(node.dataset, data);
      node.click();
    }, target);
    assert.deepEqual(await peekCells(page), expected);
    const surrounding = Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !expected.includes(cell));
    assert.deepEqual(await peekCells(page, "dim"), surrounding);
  };
  const point = (index, horizontal, vertical) =>
    page.locator(".board-lines .loc-peek").evaluate(
      (layer, [index, horizontal, vertical]) => {
        const cell = document.querySelector(`#board .cell[data-index="${index}"]`);
        const { x, y, width, height } = cell.getBoundingClientRect();
        const pixel = new DOMPoint(x + width * horizontal, y + height * vertical).matrixTransform(
          layer.getScreenCTM().inverse()
        );
        return [...layer.querySelectorAll(".loc-peek-fill, .loc-peek-outline")].map(path => path.isPointInFill(pixel));
      },
      [index, horizontal, vertical]
    );

  await show({ cells: "0,80" }, [0, 80]);
  assert.deepEqual(await point(0, 0.5, 0.02), [true, true], "떨어진 칸도 외곽선을 갖는다");
  assert.deepEqual(await point(0, 0.99, 0.5), [false, false], "강조 영역 바깥의 구분선은 바탕과 테두리가 덮지 않는다");
  assert.deepEqual(await point(1, 0.5, 0.5), [false, false], "두 칸 사이에는 강조가 없다");
  await ref.evaluate(node => node.click());

  await show({ unit: "0" }, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(await point(2, 0.98, 0.5), [true, false], "하우스 안의 굵은 구분선까지 바탕이 이어진다");
  await ref.evaluate(node => node.click());

  const group = [0, 1, 2, 3, 9, 10, 11, 12, 18, 19];
  await show({ cells: group.join(",") }, group);
  assert.deepEqual(await point(2, 0.98, 0.5), [true, false], "묶음 안의 굵은 구분선까지 바탕이 이어진다");
  assert.deepEqual(await point(1, 0.98, 0.98), [true, false], "내부 가로·세로 구분선 교차점도 채운다");
  assert.deepEqual(await point(10, 0.96, 0.96), [true, true], "오목한 모서리 안쪽에도 외곽선을 그린다");
  assert.deepEqual(await point(20, 0.5, 0.5), [false, false], "묶음이 꺾이는 곳의 바깥 칸은 비어 있다");
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 다음 숫자 힌트가 여러 해법 단계를 거치는 판(전문가+ 1번을 쉬운 수부터 채워 나간다) */
const multiStepGame = () => {
  const g = createGame(1, "expert-plus");
  for (let k = 0; k < 81; k++) {
    const h = findHint(g);
    if (h?.kind !== "step") break;
    if (h.scenes.length >= 3) return { saved: serializeGame(g), scenes: h.scenes.length };
    place(g, h.cell, h.digit);
  }
  throw new Error("여러 단계 힌트가 나오는 판을 찾지 못했어요");
};

const timelineTipBounds = bar =>
  bar.evaluate(node => {
    const tip = node.querySelector('[role="tooltip"]');
    const viewport = document.documentElement;
    const rect = node.getBoundingClientRect();
    const left = rect.left + node.clientLeft;
    const edges = element => {
      const { left, right, width } = element.getBoundingClientRect();
      return { left, right, width, overflow: element.scrollWidth - element.clientWidth };
    };
    return {
      viewport: viewport.clientWidth,
      scrollWidth: viewport.scrollWidth,
      left: Math.max(0, left),
      right: Math.min(viewport.clientWidth, left + node.clientWidth),
      tip: edges(tip),
      children: [...tip.children].map(edges),
    };
  });

const assertTimelineTipBounds = (box, label) => {
  const message = `${label}: ${JSON.stringify(box)}`;
  assert.ok(box.tip.width > 0, message);
  for (const { left, right, overflow } of [box.tip, ...box.children]) {
    assert.ok(left >= box.left - 0.5 && right <= box.right + 0.5, message);
    assert.equal(overflow, 0, message);
  }
};

const assertTimelineTipFits = async (bar, label) => {
  const box = await timelineTipBounds(bar);
  assertTimelineTipBounds(box, label);
  assert.ok(box.scrollWidth <= box.viewport, `${label}: ${box.scrollWidth}px > ${box.viewport}px`);
};

// 앱의 resize 콜백보다 먼저 등록해 카드가 아직 좁은 도크에 든 순간을 잰다.
const observeWideDockMove = page =>
  page.addInitScript(() => {
    addEventListener("resize", () => {
      const card = document.querySelector("#hint-dock-pad > #hint-card");
      if (!card || !matchMedia("(min-width: 1280px)").matches) return;
      const bar = card.querySelector(".hint-timeline");
      const pad = document.getElementById("pad");
      bar.dataset.visibleBeforeDockMove = String(bar.getClientRects().length > 0);
      pad.dataset.topBeforeDockMove = String(pad.getBoundingClientRect().top + scrollY);
    });
  });

test("힌트 툴팁: 모바일에서 처음 End를 눌러도 페이지 가로 폭을 늘리지 않는다", async t => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  t.after(() => ctx.close());
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await observeWideDockMove(page);
  await page.reload();
  await page.locator("#continue-game").tap();
  await waitBoard(page);
  await page.locator("#hint").tap();
  await waitHint(page);

  const bar = page.getByRole("slider", { name: "힌트 장면" });
  const tip = bar.locator("#hint-timeline-tip");
  const total = await bar.getAttribute("aria-valuemax");
  assert.equal(await bar.getAttribute("aria-valuemin"), "1");
  assert.equal(await bar.getAttribute("aria-describedby"), "hint-timeline-tip");
  await bar.focus();
  assert.equal(await tip.isVisible(), false);
  await page.keyboard.press("End");
  assert.equal(await bar.getAttribute("aria-valuenow"), total);
  assert.match(await bar.getAttribute("aria-valuetext"), new RegExp(`^장면 ${total}/${total}, `));
  const {
    viewport,
    scrollWidth,
    tip: { right },
  } = await timelineTipBounds(bar);
  t.diagnostic(`390px End: clientWidth=${viewport}, scrollWidth=${scrollWidth}, tip.right=${right.toFixed(2)}`);
  await assertTimelineTipFits(bar, "390px End");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#hint-dock .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.getAttribute("data-visible-before-dock-move"), "true", "카드가 옮겨지기 전의 타임라인");
  const pad = page.locator("#pad");
  assert.equal(
    await pad.getAttribute("data-top-before-dock-move"),
    await pad.evaluate(node => String(node.getBoundingClientRect().top + scrollY)),
    "힌트가 열린 채로 도크를 옮겨도 숫자 패드의 위치가 그대로"
  );
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("End");
  await assertTimelineTipFits(bar, "1280px End (현재 장면)");
  await page.setViewportSize({ width: 1100, height: 800 });
  await tip.waitFor({ state: "hidden" });
  await page.keyboard.press("End");
  await assertTimelineTipFits(bar, "1100px End (같은 도크)");

  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#hint-dock-pad .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("ArrowLeft");
  assert.equal(Number(await bar.getAttribute("aria-valuenow")), Number(total) - 1);
  await assertTimelineTipFits(bar, "844px 가로 화면 (좁은 도크)");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#hint-dock-pad .hint-timeline").waitFor();
  await tip.waitFor({ state: "hidden" });
  assert.equal(await bar.evaluate(node => node === document.activeElement), true);
  await page.keyboard.press("Home");
  assert.equal(await bar.getAttribute("aria-valuenow"), "1");
  await assertTimelineTipFits(bar, "390px Home (좁은 도크로 복귀)");
  await page.keyboard.press("Escape");
  await tip.waitFor({ state: "hidden" });

  const touch = await ctx.newCDPSession(page);
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await page.locator("#hint").tap();
    await waitHint(page);
    await bar.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await bar.boundingBox();
    const point = offset => [{ x: x + offset, y: y + height / 2 }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(1) });
    await tip.waitFor({ state: "visible" });
    await assertTimelineTipFits(bar, `${viewport.width}px touch start`);
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(width - 1) });
    await page.waitForFunction(
      max => document.querySelector(".hint-timeline").getAttribute("aria-valuenow") === max,
      total
    );
    await assertTimelineTipFits(bar, `${viewport.width}px touch drag`);
    await touch.send("Input.dispatchTouchEvent", {
      type: viewport.width === 320 ? "touchEnd" : "touchCancel",
      touchPoints: [],
    });
    await tip.waitFor({ state: "hidden" });
    if (viewport.width === 844) {
      await bar.evaluate(node => {
        node.addEventListener("pointerdown", e => (node.dataset.touchPointerId = String(e.pointerId)), { once: true });
      });
      const hasCapture = () => bar.evaluate(node => node.hasPointerCapture(Number(node.dataset.touchPointerId)));
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(1) });
      await tip.waitFor({ state: "visible" });
      assert.equal(await hasCapture(), true);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator("#hint-dock .hint-timeline").waitFor();
      await tip.waitFor({ state: "hidden" });
      assert.equal(await hasCapture(), false, "도크가 바뀌면 드래그 캡처를 해제한다");
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(errors, []);
});

test("힌트 툴팁: 긴 제목과 설명도 타임라인과 화면이 겹치는 범위 안에서 줄바꿈된다", async t => {
  const { outputFiles } = await bundle({
    entryPoints: [fileURLToPath(new URL("../../js/ui/hint-timeline.js", import.meta.url))],
    bundle: true,
    format: "iife",
    globalName: "timelineFixture",
    write: false,
  });
  const { ctx, page, errors } = await openApp();
  t.after(() => ctx.close());
  await page.addScriptTag({ content: outputFiles[0].text });
  const bar = page.locator("#timeline-fixture .hint-timeline");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [left, text] of [
      [32, "힌트 장면"],
      [32, "W".repeat(160)],
      [-120, "힌트 장면"],
      [width - 120, "힌트 장면"],
    ]) {
      await page.evaluate(
        ({ left, text }) => {
          document.querySelector("#timeline-fixture")?.remove();
          const host = document.createElement("div");
          host.id = "timeline-fixture";
          host.style.cssText = `position: fixed; top: 200px; left: ${left}px; width: 240px`;
          const groups = [{ title: text, detail: text, start: 0, count: 6 }];
          const timeline = window.timelineFixture.createTimeline({ onJump: frame => timeline.render(groups, frame) });
          host.addEventListener("replace-groups", () => timeline.render([...groups], 5));
          host.append(timeline.element);
          document.body.append(host);
          timeline.render(groups, 0);
          timeline.element.focus({ preventScroll: true });
        },
        { left, text }
      );
      await page.keyboard.press("End");
      assert.equal(await bar.getAttribute("aria-valuenow"), "6");
      assert.equal(await bar.locator(".timeline-tip strong").textContent(), text);
      // 가려진 타임라인 자체가 문서 경계 밖에 있으므로 이 구성에서는 툴팁과 자식만 잰다.
      assertTimelineTipBounds(await timelineTipBounds(bar), `${width}px, left=${left}, text=${text.length}`);
    }
  }
  const tip = bar.locator(".timeline-tip");
  await bar.evaluate(node => node.parentElement.dispatchEvent(new Event("replace-groups")));
  assert.equal(await tip.isVisible(), false);
  await page.keyboard.press("End");
  assert.equal(await tip.isVisible(), true);
  await bar.evaluate(node => Object.assign(node.parentElement.style, { left: "32px", width: "31px" }));
  await page.keyboard.press("End");
  assert.equal(await tip.isVisible(), false);
  assert.deepEqual(errors, []);
});

test("힌트 장면 바: 단계마다 칸, 올리면 툴팁, 누르면 그 장면으로, 키보드로도 옮긴다", async () => {
  const { saved, scenes } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.locator("#hint").click();
  const bar = page.locator(".hint-timeline");
  const segs = bar.locator(".timeline-seg");
  const dots = () => page.locator("#hint-dots").textContent();
  await page.locator("#hint-card").waitFor();
  assert.equal(await bar.evaluate(b => b.classList.contains("is-invisible")), false);
  assert.equal(await segs.count(), scenes + 1, "시작 + 해법 단계마다 한 칸");
  const total = Number(await bar.getAttribute("aria-valuemax"));
  assert.equal(await dots(), `1/${total}`);

  // 셋째 칸 왼쪽 끝에 올리면 툴팁, 누르면 그 단계의 첫 장면
  const third = await segs.nth(2).boundingBox();
  await page.mouse.move(third.x + 1, third.y + third.height / 2);
  const tip = bar.locator(".timeline-tip");
  await tip.waitFor({ state: "visible" });
  await assertTimelineTipFits(bar, "1280px mouse hover");
  assert.match(await tip.innerText(), new RegExp(`^3/${scenes + 1}단계 · `));
  await page.mouse.down();
  await page.mouse.up();
  const at = Number(((await dots()) ?? "").split("/")[0]);
  assert.match(await tip.innerText(), new RegExp(`장면 ${at}/${total}`));
  assert.equal(await bar.getAttribute("aria-valuenow"), String(at));
  assert.ok(await segs.nth(2).evaluate(s => s.classList.contains("is-current")));
  assert.ok(await segs.nth(0).evaluate(s => s.classList.contains("is-done")));

  // 누르는 도중 캡처가 풀리면 툴팁을 닫고 이후 마우스 이동으로 장면을 옮기지 않는다.
  await bar.evaluate(node => {
    node.addEventListener("gotpointercapture", e => node.releasePointerCapture(e.pointerId), { once: true });
    node.addEventListener(
      "lostpointercapture",
      () => (node.dataset.tipAtCaptureLoss = String(node.classList.contains("is-tip"))),
      { once: true }
    );
  });
  await page.mouse.down();
  await page.mouse.move(third.x + 2, third.y + third.height / 2);
  const last = await segs.last().boundingBox();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
  await page.mouse.up();
  assert.equal(await bar.getAttribute("data-tip-at-capture-loss"), "false");
  assert.equal(await bar.getAttribute("aria-valuenow"), String(at));
  await page.mouse.move(1, 1);
  assert.equal(await tip.isVisible(), false, "떠나면 툴팁을 닫는다");

  // 키보드: End 끝, ← 하나 앞, Home 처음, ↓ 다음 단계 첫 장면. 방향키는 판으로 새지 않는다
  await bar.focus();
  await page.keyboard.press("End");
  assert.equal(await dots(), `${total}/${total}`);
  assert.equal(await page.locator("#hint-apply").isDisabled(), false, "마지막 장면이면 넣을 수 있다");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await dots(), `${total - 1}/${total}`);
  await page.keyboard.press("Home");
  assert.equal(await dots(), `1/${total}`);
  await page.keyboard.press("ArrowDown");
  assert.equal(await dots(), `2/${total}`, "시작 다음 단계의 첫 장면");
  assert.equal(await page.locator(".cell.is-selected").count(), 0, "힌트 중에는 판 선택이 없다");

  // 해법 한 단계짜리 힌트(다음 한 수)는 바 자리만 남긴다
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.locator("#hint-card").waitFor();
  assert.equal(await bar.evaluate(b => b.classList.contains("is-invisible")), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("다음 숫자의 중간 단계: 취소선으로 미리 보고 마지막에 적용하며 한 번에 되돌린다", async () => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.keyboard.press("f"); // 후보 채우기: 지울 후보가 메모에 있게
  await page.locator("#hint").click();
  await waitHint(page);
  const bar = page.locator(".hint-timeline");
  const apply = page.locator("#hint-apply");
  const gone = page.locator(".cell .note.is-gone");
  const goneList = () =>
    gone.evaluateAll(ns =>
      ns.map(n => [Number(n.closest(".cell").dataset.index), [...n.parentElement.children].indexOf(n) + 1])
    );
  const savedNote = ([c, d]) =>
    page.evaluate(
      ([c, d]) => Boolean(JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1))),
      [c, d]
    );

  // 시작 → 첫 해법 단계: 아직 지운 것이 없다
  await bar.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  assert.equal(await gone.count(), 0);
  const label = await apply.innerText();
  assert.equal(label, "적용");

  // 둘째 단계로 넘어가면 첫 단계가 지운 후보를 그 자리에 옅은 취소선으로 표시한다
  await page.keyboard.press("ArrowDown");
  const left = await goneList();
  assert.ok(left.length > 0);
  // 채운 후보가 저장된 뒤에, 미리 보기가 그것을 지우지 않는지 본다
  await waitSaved(
    page,
    "sudoku.current",
    (game, pairs) => pairs.every(([c, d]) => game.notes[c] & (1 << (d - 1))),
    left
  );
  await savesDone(page);
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 저장된 메모는 그대로`);
  assert.equal(await page.locator("#hint-text .hint-tag-carried").textContent(), "앞 단계에서 지워진 후보");
  assert.equal(await apply.innerText(), label, "따로 누를 버튼은 없다");
  assert.equal(await apply.isDisabled(), true);

  await page.keyboard.press("Home");
  assert.equal(await gone.count(), 0, "앞 장면으로 돌아가면 취소선이 사라진다");
  await page.keyboard.press("End");
  await savesDone(page);
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 결론까지 건너뛰어도 저장된 메모는 그대로`);
  await page.keyboard.press("Escape");
  await savesDone(page);
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 닫은 뒤 메모는 그대로`);
  const before = await boardDigits(page);

  // 다음 장면 버튼으로 끝까지 가도 같다. 마지막 넣기 뒤에는 지운 후보가 메모에 없다
  await page.locator("#hint").click();
  await waitHint(page);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  while (!(await next.isDisabled())) await next.click();
  await apply.click();
  await page.waitForFunction(
    pairs => pairs.every(([c, d]) => !(JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1)))),
    left
  );
  for (const at of left) assert.equal(await savedNote(at), false);
  assert.equal(await gone.count(), 0, "힌트를 닫으면 취소선도 없다");
  await page.keyboard.press("z");
  await page.waitForFunction(
    pairs => pairs.every(([c, d]) => JSON.parse(localStorage.getItem("sudoku.current")).notes[c] & (1 << (d - 1))),
    left
  );
  for (const at of left) assert.equal(await savedNote(at), true, `${at} 숫자와 함께 되돌림`);
  assert.deepEqual(await boardDigits(page), before);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("힌트 범례: 그룹·역할 꼬리표에 올리거나 누르면 그 칸들을 판에서 짚는다", async () => {
  const { saved } = multiStepGame();
  const { ctx, page, errors } = await openApp();
  await page.evaluate(s => localStorage.setItem("sudoku.current", JSON.stringify(s)), saved);
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  await page.locator("#hint").click();
  await waitHint(page);
  const next = page.locator('#hint-nav [aria-label="다음 장면"]');
  const groupTags = page.locator("#hint-text .hint-tag[data-group]");
  for (let k = 0; k < 20 && (await groupTags.count()) < 2; k++) await next.click();
  assert.ok((await groupTags.count()) >= 2, "그룹이 둘 이상인 장면");
  // 그룹 꼬리표는 [글자 견본 | 이름], 판의 그룹 칸에도 같은 글자 꼬리표
  const tag = groupTags.nth(1);
  const group = await tag.getAttribute("data-group");
  assert.equal(await tag.locator(".tag-key").textContent(), group);
  assert.ok((await page.locator(`#board .group-badge`).filter({ hasText: group }).count()) > 0);

  const peeks = page.locator(".board-lines .loc-peek, #board .loc-peek-cands");
  const expected = async t =>
    ((await t.getAttribute("data-cells")) ?? "")
      .split(",")
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
  const rings = () =>
    page
      .locator("#board .loc-peek-cands > span")
      .evaluateAll(ns => ns.map(n => `${n.parentElement.style.gridArea}|${n.style.gridArea}`).sort());
  const expectedRings = async t =>
    ((await t.getAttribute("data-cands")) ?? "")
      .split(",")
      .filter(Boolean)
      .map(p => p.split(":").map(Number))
      .map(
        ([c, d]) =>
          `${Math.floor(c / 9) + 1} / ${(c % 9) + 1} / span 1 / span 1|${Math.floor((d - 1) / 3) + 1} / ${((d - 1) % 3) + 1}`
      )
      .sort();
  await tag.hover();
  assert.deepEqual(await peekCells(page), await expected(tag), "그룹의 칸을 모두 짚는다");
  await page.mouse.move(1, 1);
  assert.equal(await peeks.count(), 0);
  // 누르면 남는다(다시 누르면 사라진다)
  await tag.click();
  await page.mouse.move(1, 1);
  assert.equal(await tag.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await peekCells(page), await expected(tag));
  await tag.click();
  await page.mouse.move(1, 1);
  assert.equal(await peeks.count(), 0);
  // 후보를 가리키는 꼬리표(지울 후보·후보 그룹)는 칸이 아니라 그 후보 자리에 고리
  for (let k = 0; k < 20 && !(await page.locator("#hint-text .hint-tag-remove").count()); k++) await next.click();
  const remove = page.locator("#hint-text .hint-tag-remove");
  assert.ok(await remove.count(), "지울 후보가 있는 장면");
  await remove.hover();
  assert.equal(await page.locator(".board-lines .loc-peek-outline").count(), 0);
  assert.deepEqual(await rings(), await expectedRings(remove));
  assert.ok((await rings()).length > 0);
  const candidateCells = (await remove.getAttribute("data-cands")).split(",").map(pair => Number(pair.split(":")[0]));
  const surrounding = Array.from({ length: 81 }, (_, cell) => cell).filter(cell => !candidateCells.includes(cell));
  assert.deepEqual(await peekCells(page, "dim"), surrounding, "후보가 있는 칸 전체를 선명하게 남긴다");
  // 지울 후보는 그 꼬리표 색(빨강 계열)으로 짚는다
  const ink = await page
    .locator("#board .loc-peek-cands")
    .first()
    .evaluate(n => n.style.getPropertyValue("--peek-ink"));
  assert.notEqual(ink, "");
  const ring = page.locator("#board .loc-peek-cands > span").first();
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { shadow, opacity, animations } = await ring.evaluate(node => ({
      shadow: getComputedStyle(node).boxShadow,
      opacity: getComputedStyle(node.parentElement).opacity,
      animations: node.parentElement.getAnimations().length,
    }));
    assert.equal(shadow.match(/rgba?\([^)]*\)/g)?.length, 1, "후보 고리는 한 겹만 그린다");
    assert.equal(opacity, "1");
    assert.equal(animations, 0);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

/** 화면 픽셀이 아니라 실제 그리드 항목의 좌표와 셀 구분선을 직접 비교한다. */
const hintGridErrors = page =>
  page.locator("#board").evaluate(board => {
    const layer = board.querySelector(":scope > .hint-overlay");
    if (!layer || getComputedStyle(layer).display !== "contents") return ["별도의 격자"];
    const cells = [...board.querySelectorAll(":scope > .cell")];
    return [...layer.children].flatMap(mark => {
      const [row, col, rows, cols] = mark.style.gridArea.split("/").map(part => Number(part.trim().split(" ").at(-1)));
      const first = cells[(row - 1) * 9 + col - 1];
      const last = cells[(row + rows - 2) * 9 + col + cols - 2];
      const from = first.getBoundingClientRect();
      const to = last.getBoundingClientRect();
      const bounds = mark.getBoundingClientRect();
      const expected = getComputedStyle(last);
      const actual = getComputedStyle(mark);
      return from.x === bounds.x &&
        from.y === bounds.y &&
        to.right === bounds.right &&
        to.bottom === bounds.bottom &&
        expected.borderRightWidth === actual.borderRightWidth &&
        expected.borderBottomWidth === actual.borderBottomWidth &&
        actual.backgroundClip === "padding-box"
        ? []
        : [mark.className + " " + mark.style.gridArea];
    });
  });

test("힌트 설명 설정: 요약은 핵심 규칙과 결론을, 자세히는 중간 추론을 보여 준다", async () => {
  const { ctx, page } = await openApp();
  await savePractice(page, "pointing");
  await chooseTechnique(page, "pointing");
  await waitBoard(page);
  const trigger = page.locator("#hint-step");
  const close = page.getByRole("button", { name: "힌트 닫기" });
  const dots = page.locator("#hint-dots");
  await trigger.click();
  assert.equal(await dots.textContent(), "1/4");
  await close.click();

  await openSettings(page, "hint");
  await page.locator('#set-hint-detail button[data-value="brief"]').click();
  await page.locator("#settings-close").click();
  await trigger.click();
  assert.equal(await dots.textContent(), "1/2");
  assert.match(await hintText(page), /상자에서.*자리는 모두 .*행 안에 있어요/);
  assert.equal(await page.locator("#hint-apply").isDisabled(), true);
  assert.equal(await page.locator("#board .mark-off").count(), 0);
  await page.keyboard.press("ArrowRight");
  assert.equal(await dots.textContent(), "2/2");
  assert.equal(await page.locator("#hint-apply").isEnabled(), true);
  assert.ok(await page.locator("#board .mark-off").count());
  await page.keyboard.press("ArrowLeft");
  assert.equal(await dots.textContent(), "1/2");
  await page.locator("#hint-detail-toggle").click();
  assert.equal(await dots.textContent(), "1/4");
  await page.keyboard.press("End");
  assert.equal(await dots.textContent(), "4/4");
  await page.keyboard.press("Home");
  assert.equal(await dots.textContent(), "1/4");
  await ctx.close();
});

test("수드콕 자세히: 좁은 화면에서 자리 부족 가정을 보이고 결론에서만 후보를 지운다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 390, height: 844 }, mobile: true });
  try {
    await savePractice(page, "sue-de-coq");
    await chooseTechnique(page, "sue-de-coq");
    await waitBoard(page);
    const trigger = page.locator("#hint-step");
    const card = page.locator("#hint-card");
    const next = card.getByRole("button", { name: "다음 장면" });
    await trigger.click();
    assert.match(await hintText(page), /겹치는 .*후보를 모두 모으면/);
    await next.click();
    await next.click();
    assert.match(await hintText(page), /같은 3행.*같은 3번 상자.*서로 다른 숫자가 5개/);
    await next.click();
    assert.match(await hintText(page), /4개로 5칸을 채워야 해요\. 한 칸이 비거나/);
    assert.ok(await overlayCount(page, ".mark-assumed-out"));
    assert.equal(await overlayCount(page, ".mark-off"), 0);
    assert.ok(await page.locator("#hint-apply").isDisabled());
    assert.ok(await card.evaluate(node => node.getBoundingClientRect().right <= innerWidth));
    while (await next.isEnabled()) await next.click();
    const result = await hintText(page);
    assert.match(result, /^결론:/);
    assert.ok(await overlayCount(page, ".mark-off"));
    await card.getByRole("button", { name: "힌트 닫기" }).click();

    await openSettings(page, "hint");
    await page.locator('#set-hint-detail button[data-value="brief"]').click();
    await page.locator("#settings-close").click();
    await trigger.click();
    assert.equal(await page.locator("#hint-dots").textContent(), "1/2");
    await next.click();
    assert.equal(await hintText(page), result);
  } finally {
    await ctx.close();
  }
});

/** 기존 저장 형식으로 지정한 해법이 바로 나오는 판을 연다. */
const openHintFixture = async (page, seed, technique) => {
  const { randomPuzzle } = await import("../helpers/puzzles.mjs");
  const { createGame, serializeGame } = await import("../../js/core/game.js");
  const { createGrid, bit } = await import("../../js/core/logic/grid.js");
  const { applyStep, nextStep } = await import("../../js/core/logic/index.js");
  const fixture = randomPuzzle(seed, 26);
  const grid = createGrid(fixture.puzzle);
  let step;
  while ((step = nextStep(grid)?.step) && step.technique !== technique) applyStep(grid, step);
  assert.equal(step?.technique, technique);
  const game = createGame(seed, "expert", fixture);
  game.board = grid.values;
  game.notes = grid.cands;
  assert.ok(game.notes.every((notes, c) => game.board[c] || notes & bit(game.solution[c])));
  // 앞 판을 떠나며 줄 선 저장이 끝난 뒤에 바꾼다. 먼저 바꾸면 그 저장이 다른 탭의 변경으로 보고 충돌 창을 열고,
  // 창이 얹는 뒤로가기 칸이 새로고침과 겹쳐 앱 밖(about:blank)으로 나간다
  await savesDone(page);
  await page.evaluate(raw => localStorage.setItem("sudoku.current", JSON.stringify(raw)), serializeGame(game));
  await page.reload();
  await page.locator("#continue-game").click();
  await waitBoard(page);
  return step;
};

// 이 세 색으로 스크린숏에서 가는 선, 굵은 선, 강조 외곽선을 구별한다.
const gridThin = 0x0d25ad;

const gridThick = 0x078311;

const outlineInk = 0xee00ce;

const gridInk = ink => ink === 1 || ink === 2;

const boardPixels = async (page, style = "", boardOnly = false) => {
  const options = { animations: "disabled", style };
  const png = boardOnly
    ? await page.locator(".board-lines").screenshot(options)
    : await page.screenshot({ fullPage: true, ...options });
  const { width, height, pixels } = await page.evaluate(
    async ({ data, colors }) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(data)], { type: "image/png" }));
      const { width, height } = bitmap;
      const ctx = new OffscreenCanvas(width, height).getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const ink = new Uint8Array(width * height);
      for (let i = 0; i < ink.length; i++) {
        const j = i * 4;
        const rgb = (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2];
        ink[i] = colors.indexOf(rgb) + 1;
      }
      return { width, height, pixels: ink.toBase64() };
    },
    { data: png.toString("base64"), colors: [gridThin, gridThick, outlineInk] }
  );
  return { width, height, ink: Buffer.from(pixels, "base64") };
};

// 화면 좌표나 SVG의 배치값 없이, 강조를 끈 이미지에서 실제로 보이는 격자선 띠를 찾는다.
const gridBands = ({ width, height, ink }, vertical) => {
  const counts = new Uint32Array(vertical ? width : height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (gridInk(ink[y * width + x])) counts[vertical ? x : y]++;
  }
  const cutoff = Math.max(...counts) / 2;
  const bands = [];
  for (let at = 0; at < counts.length; at++) {
    if (counts[at] <= cutoff) continue;
    const start = at;
    while (counts[at + 1] > cutoff) at++;
    bands.push({ start, end: at + 1 });
  }
  assert.equal(bands.length, 10, "판 테두리와 여덟 구분선이 보여야 한다");
  return bands;
};

const noHighlight = ".board-lines .area-line, .hint-fills { visibility: hidden }";

const onlyOutline = ".board-lines :is(.board-frame, .board-line), .hint-fills { visibility: hidden }";

test("위치 짚기 외곽선은 일반 구분선·상자 경계·판 테두리 픽셀을 덮지 않는다", async () => {
  for (const [width, height, deviceScaleFactor] of [
    [1422, 1000, 0.9],
    [1280, 900, 1],
    [1024, 800, 1.25],
    [390, 844, 3],
  ]) {
    const { ctx, page } = await openApp({ viewport: { width, height }, deviceScaleFactor, mobile: width < 600 });
    try {
      await openPuzzle(page, SEED, "hard-plus");
      await page.locator("#hint").click();
      await waitHint(page);
      const ref = page.locator("#hint-text .loc-ref").first();
      const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
      await page.addStyleTag({
        content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick} }
          .loc-peek { --peek-ink: #${outline} !important }
          .board-lines .board-selection { visibility: hidden }
          ${noHighlight}`,
      });
      for (const target of [{ cells: "0,20" }, { unit: "2" }, { cells: "0,1,2,3,9,10,11,12,18,19" }]) {
        await ref.evaluate((node, data) => {
          for (const key of ["cell", "unit", "cells", "units", "cands"]) delete node.dataset[key];
          Object.assign(node.dataset, data);
          node.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }));
        }, target);
        // 묶음 안쪽 바탕만 숨겨 외곽선과 주변 흐림이 격자 픽셀을 덮는지 확인한다.
        const on = await boardPixels(page, ".loc-peek-fill { visibility: hidden }", true);
        const off = await boardPixels(page, ".loc-peek { visibility: hidden }", true);
        gridBands(off, true);
        gridBands(off, false);
        const where = `${width}px DPR ${deviceScaleFactor} ${JSON.stringify(target)}`;
        assert.deepEqual([on.width, on.height], [off.width, off.height], where);
        assert.ok(on.ink.includes(3), `${where}: 외곽선이 보인다`);
        const changed = off.ink.findIndex((ink, pixel) => gridInk(ink) && on.ink[pixel] !== ink);
        assert.equal(changed, -1, `${where}: 격자선이나 판 테두리를 덮었다`);
        await ref.evaluate(node =>
          node.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }))
        );
      }
    } finally {
      await ctx.close();
    }
  }
});

test("위치 짚기: 힌트 모서리를 잇는 픽셀도 주변 외곽선과 함께 흐려진다", async () => {
  for (const mobile of [false, true]) {
    const { ctx, page } = await openApp({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      deviceScaleFactor: mobile ? 3 : 1,
      mobile,
    });
    try {
      await savePractice(page, "naked-single");
      await chooseTechnique(page, "naked-single");
      await waitBoard(page);
      await page.locator("#hint-step").click();
      const ref = page.locator("#hint-text p .loc-ref[data-cell]").first();
      const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
      await page.addStyleTag({
        content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick}; --hint-on: #${outline} }
          .board-lines :is(.board-selection, .loc-peek-fill, .loc-peek-outline) { visibility: hidden }`,
      });
      const base = await boardPixels(page, noHighlight, true);
      const before = await boardPixels(page, "", true);
      const [xs, ys] = [gridBands(base, true), gridBands(base, false)];
      const [x, y] = [xs[2], ys[3]];
      const arms = [(y.start - 1) * before.width + x.start, y.start * before.width + x.start - 1];
      for (const pixel of arms) {
        assert.ok(gridInk(base.ink[pixel]), "모서리 팔이 구분선을 건너는 자리");
        assert.equal(before.ink[pixel], 3, "짚기 전에는 두 팔 모두 강조색이다");
      }

      if (mobile) await ref.tap();
      else await ref.hover();
      assert.equal(await page.locator(".board-lines .loc-peek").count(), 1);
      const during = await boardPixels(page, "", true);
      for (const pixel of arms) {
        assert.equal(during.ink[pixel], 0, "구분선을 건너는 팔도 흐려지며 구분선 색으로 지워지지 않는다");
      }
      const changed = before.ink.findIndex((ink, pixel) => gridInk(ink) && during.ink[pixel] !== ink);
      assert.equal(changed, -1, "일반 구분선과 판 테두리의 색은 유지한다");

      if (mobile) await ref.tap();
      else await page.mouse.move(1, 1);
      const restored = await boardPixels(page, "", true);
      for (const pixel of arms) assert.equal(restored.ink[pixel], 3, "짚기를 풀면 강조색이 돌아온다");
    } finally {
      await ctx.close();
    }
  }
});

test("힌트 외곽선은 여섯 화면 배율에서 판 테두리와 구분선을 덮거나 띄우지 않는다", async () => {
  const setInks = page => {
    const [thin, thick, outline] = [gridThin, gridThick, outlineInk].map(rgb => rgb.toString(16).padStart(6, "0"));
    return page.addStyleTag({
      content: `.board-wrap { --grid-line: #${thin}; --grid-box: #${thick}; --hint-on: #${outline} }`,
    });
  };
  const compare = async (page, zoom) => {
    const on = await boardPixels(page);
    const off = await boardPixels(page, noHighlight);
    assert.deepEqual([on.width, on.height], [off.width, off.height]);
    assert.ok(on.ink.includes(3), `${zoom}: 강조 외곽선이 보인다`);
    const [xs, ys] = [gridBands(off, true), gridBands(off, false)];
    // 강조가 바꿔도 되는 선 픽셀은 하나뿐: 같은 영역의 두 칸 사이 안쪽 구분선을 외곽선이 건너 이어지는 자리
    // (선 양옆이 모두 외곽선). 판 테두리(첫·마지막 띠)는 언제나 그대로
    const bandOf = (/** @type {{ start: number, end: number }[]} */ bands, /** @type {number} */ at) =>
      bands.findIndex(b => at >= b.start && at < b.end);
    const bridge = (/** @type {number} */ i) => {
      if (on.ink[i] !== 3) return false;
      const [x, y] = [i % on.width, Math.floor(i / on.width)];
      const [bx, by] = [bandOf(xs, x), bandOf(ys, y)];
      if ([0, 9].includes(bx) || [0, 9].includes(by)) return false;
      const across = (/** @type {number} */ a, /** @type {number} */ b) => on.ink[a] === 3 && on.ink[b] === 3;
      return (
        (bx > 0 && across(y * on.width + xs[bx].start - 1, y * on.width + xs[bx].end)) ||
        (by > 0 && across((ys[by].start - 1) * on.width + x, ys[by].end * on.width + x))
      );
    };
    const changed = off.ink.findIndex((value, i) => gridInk(value) && on.ink[i] !== value && !bridge(i));
    const at =
      changed < 0
        ? ""
        : ` (${changed % on.width}, ${Math.floor(changed / on.width)}: ${off.ink[changed]} → ${on.ink[changed]}, 띠 ${bandOf(xs, changed % on.width)}·${bandOf(ys, Math.floor(changed / on.width))})`;
    assert.equal(
      changed,
      -1,
      `${zoom}${at}: 강조를 켜도 판 테두리와 구분선의 색이 유지된다(외곽선이 건너 잇는 자리만 빼고)`
    );
    return { on, xs, ys };
  };
  const zooms = [0.9, 1, 1.1, 1.25, 1.5, 2];

  for (const zoom of zooms) {
    // 브라우저 배율처럼 CSS 뷰포트 크기와 기기 픽셀 비율을 함께 바꾼다.
    const { ctx, page } = await openApp({
      viewport: { width: Math.round(1280 / zoom), height: Math.round(1000 / zoom) },
      deviceScaleFactor: zoom,
    });
    try {
      await openHintFixture(page, 523658, "hidden-single");
      await setInks(page);
      await page.keyboard.press("g");
      await waitHint(page);
      assert.equal(await page.locator(".board-lines .area-line-base").count(), 1);
      const { on, xs, ys } = await compare(page, zoom);
      // 오른쪽 위 상자의 각 변이 테두리 또는 구분선과 맞닿는지 실제로 그려진 띠에서 잰다.
      for (const [bands, across, vertical] of [
        [xs, ys, true],
        [ys, xs, false],
      ]) {
        const [first, last] = vertical ? [6, 9] : [0, 3];
        const [from, to] = vertical ? [0, 3] : [6, 9];
        for (let i = from; i < to; i++) {
          for (let at = across[i].end; at < across[i + 1].start; at++) {
            for (const edge of [bands[first].end, bands[last].start - 1]) {
              const index = vertical ? at * on.width + edge : edge * on.width + at;
              if (gridInk(on.ink[index])) continue; // 둥근 판 테두리가 명목상 안쪽 면에 들어온 자리
              assert.equal(on.ink[index], 3, `${zoom}: 상자 외곽선의 ${vertical ? "세로" : "가로"} 변에 틈이 없다`);
            }
          }
        }
      }

      await page.goto(`${env.origin}/index.html`);
      await savePractice(page, "naked-single");
      await chooseTechnique(page, "naked-single");
      await waitBoard(page);
      await setInks(page);
      await page.keyboard.press("g");
      assert.equal(await page.locator(".board-lines .area-line-base").count(), 1);
      const corner = await compare(page, zoom);
      const { width, ink } = await boardPixels(page, onlyOutline);
      // 판 1 장면 1에서 3행과 2열을 지나 아래·오른쪽으로 갈라지는 두 팔과 교차점.
      const [x, y] = [corner.xs[2], corner.ys[3]];
      for (let col = x.start; col < x.end; col++) {
        assert.equal(ink[(y.start - 1) * width + col], 3, `${zoom}: 가로 팔이 세로 구분선까지 이어진다`);
        for (let row = y.start; row < y.end; row++)
          assert.notEqual(ink[row * width + col], 3, `${zoom}: 두 구분선의 교차점을 칠하지 않는다`);
      }
      for (let row = y.start; row < y.end; row++)
        assert.equal(ink[row * width + x.start - 1], 3, `${zoom}: 세로 팔이 가로 구분선까지 이어진다`);
    } finally {
      await ctx.close();
    }
  }
});

test("히든 싱글: 좁은 화면에서 보드 밑 설명으로 제외 근거를 보고 마지막에만 숫자를 넣는다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 740 }, mobile: true });
  const step = await openHintFixture(page, 523658, "hidden-single");
  const [[target, digit]] = step.placements;
  const selectedBefore = await page.locator(".cell.is-selected").getAttribute("data-index");
  const notesBefore = await page.locator(".cell .note").allTextContents();
  await page.locator("#hint-step").click();
  await waitHint(page);
  assert.equal(await page.locator(".cell:is(.is-selected,.is-peer,.is-same)").count(), 0);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await cell(page, target).evaluate(node => node.click());
  assert.equal(await page.locator(".cell:is(.is-selected,.is-peer,.is-same)").count(), 0);
  const card = page.locator("#hint-card");
  const board = await page.locator("#board").boundingBox();
  const bounds = await card.boundingBox();
  const floating = await card.evaluate(node => node.classList.contains("is-floating"));
  if (floating) {
    assert.ok(bounds.x >= board.x && bounds.x + bounds.width <= board.x + board.width);
    assert.ok(bounds.y >= board.y && bounds.y + bounds.height <= board.y + board.height);
  } else {
    assert.ok(bounds.y >= board.y + board.height);
  }
  assert.ok(bounds.x + bounds.width <= 320);
  const next = card.getByRole("button", { name: "다음 장면" });
  assert.match(await hintText(page), /빈칸을 살펴보면서/);
  const house = page.locator(".hint-fills .area-base");
  assert.deepEqual(
    await house.evaluateAll(nodes => nodes.map(node => Number(node.dataset.cell))),
    [6, 7, 8, 15, 16, 17, 24, 25, 26]
  );
  assert.deepEqual(await hintGridErrors(page), []);
  const outline = page.locator(".board-lines .area-line-base");
  assert.equal(await outline.count(), 1);
  assert.equal(await outline.evaluate(path => getComputedStyle(path).shapeRendering), "crispedges");
  let sawExclusion = false;
  let sawPlacedClue = false;
  const blockedSeen = new Set();
  const cluesSeen = new Set();
  const blockedCells = () =>
    page
      .locator(".hint-overlay .mark-blocked")
      .evaluateAll(marks => marks.map(mark => mark.parentElement.dataset.cell));
  const clueCells = () =>
    page.locator(".cell.is-hint-clue").evaluateAll(cells => cells.map(node => node.dataset.index));
  while (!(await next.isDisabled())) {
    await next.click();
    const text = await hintText(page);
    // 마지막 장면(근거와 결과)은 앞에서 본 단서·막힌 자리를 모두 모아 보이므로 제외 장면 검사에서 뺀다
    const last = await next.isDisabled();
    sawExclusion ||= /넣을 수 없어요|이미 지운 후보예요/.test(text);
    assert.deepEqual(await hintGridErrors(page), []);
    if (!last && (await page.locator(".cell.is-hint-clue").count()) && (await overlayCount(page, ".mark-blocked"))) {
      assert.match(text, /^\d행 \d열에 이미 \d[이가] 있어요\. 같은 (행|열|상자)에/);
      const blocked = page.locator(".hint-overlay .mark-blocked");
      assert.ok(await blocked.count());
      assert.ok((await blocked.allTextContents()).every(value => value === String(digit)));
      assert.equal(await overlayCount(page, ".mark-off"), 0);
      assert.deepEqual(await page.locator(".cell .note").allTextContents(), notesBefore);
      sawPlacedClue = true;
    }
    if (!last) {
      for (const c of await blockedCells()) blockedSeen.add(c);
      for (const c of await clueCells()) cluesSeen.add(c);
    }
  }
  assert.ok(sawExclusion);
  assert.ok(sawPlacedClue);
  assert.match(await hintText(page), /자리는 .*뿐이에요/);
  assert.equal(await page.locator(".hint-overlay .place").textContent(), String(digit));
  // 근거와 결과: 앞 장면들에서 제외한 모든 빈칸(막힌 후보)과 그 단서 칸을 마지막에 함께 보인다
  assert.deepEqual(new Set(await blockedCells()), blockedSeen);
  assert.deepEqual(new Set(await clueCells()), cluesSeen);
  assert.ok(await cell(page, target).locator(".note").count());
  await card.getByRole("radio", { name: "결과만", exact: true }).click();
  assert.equal(await page.locator(".cell.is-hint-clue").count(), 0);
  assert.equal(await overlayCount(page, ".place"), 1);
  await card.getByRole("radio", { name: "근거와 결과", exact: true }).click();
  assert.ok(await page.locator(".cell.is-hint-clue").count());
  await card.getByRole("button", { name: `${digit} 넣기` }).click();
  assert.equal(await cell(page, target).textContent(), String(digit));
  assert.equal(await page.locator(".cell.is-selected").getAttribute("data-index"), selectedBefore);
  assert.ok(await page.locator(".cell.is-peer").count());
  await page.keyboard.press("Escape");
  // 메뉴로 나가며 부른 history.back()이 끝난 뒤에 새로고침한다(겹치면 새로고침이 끊긴다)
  await page.waitForFunction(() => history.state?.sudokuBack !== true);
  await openHintFixture(page, 104742, "hidden-single");
  await page.locator("#hint-step").click();
  await waitHint(page);
  assert.deepEqual(await hintGridErrors(page), []);
  assert.deepEqual(
    await house.evaluateAll(nodes => nodes.map(node => Number(node.dataset.cell))),
    [3, 4, 5, 12, 13, 14, 21, 22, 23],
    "판 안쪽 단위도 아홉 칸을 강조한다"
  );
  assert.equal(await outline.count(), 1);
  const beforeClose = await page.locator(".cell[tabindex='0']").count();
  assert.equal(beforeClose, 0);
  await page.keyboard.press("h");
  await waitHint(page);
  assert.equal(await page.locator(".cell.is-selected").count(), 0, "힌트 종류를 바꿔도 선택을 복구하지 않는다");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#hint-card").isVisible(), false);
  assert.equal(await page.locator(".cell.is-selected").count(), 1);
  assert.ok(await page.locator(".cell.is-peer").count());
  await ctx.close();
});

test("긴 AIC: 연결 하나씩 확인하고, 이전으로 돌아가며, 마지막에 제거 대상을 확인한다", async () => {
  const { ctx, page } = await openApp();
  const step = await openHintFixture(page, 523658, "aic");
  assert.ok(step.visual.links.length >= 7);
  await page.keyboard.press("g");
  await waitHint(page);
  const card = page.locator("#hint-card");
  const next = card.getByRole("button", { name: "다음 장면" });
  const prev = card.getByRole("button", { name: "이전 장면" });
  // 전문가 해법 자세히 모드: 첫 장면에 원리 개요를 먼저 보이고, 다음 장면부터 사슬을 따라간다
  assert.match(await hintText(page), /강한 링크.*약한 링크.*번갈아/);
  await next.click();
  // 사슬은 링크 하나를 한 장면에: 강한 링크("빠지면 들어가요")와 약한 링크("들어가면 빠져요")를 차례로
  assert.match(await hintText(page), /빠진다고 가정하고 따라가 볼게요/);
  assert.equal(await overlayCount(page, ".mark"), 2);
  const assumedIn = () =>
    page
      .locator(".hint-overlay .mark-assumed-in")
      .evaluateAll(nodes => nodes.map(node => `${node.parentElement.dataset.cell}:${node.dataset.digit}`));
  // 앞 장면 끝에서 들어간 후보가 다음 약한 링크 장면의 출발이다
  const [carried] = await assumedIn();
  await next.click();
  assert.ok((await assumedIn()).includes(carried));
  await prev.click();
  assert.match(await hintText(page), /빠진다고 가정하고 따라가 볼게요/);
  const links = step.visual.links.length;
  for (let i = 0; i < links; i++) {
    const link = step.visual.links[i];
    if (i > 0) await next.click();
    assert.equal(await page.locator("#hint-apply").isDisabled(), true);
    assert.equal(await overlayCount(page, ".mark"), 2);
    assert.match(await hintText(page), link.strong ? /들어가요/ : /빠져요/);
    // 지금 따라가는 링크 하나만 진하게, 체인의 나머지 링크는 옅게(맥락) 깔린다
    assert.equal(await page.locator(".board-lines .hint-links .link:not(.is-faint)").count(), 1);
    assert.equal(await page.locator(".board-lines .link-strong:not(.is-faint)").count(), link.strong ? 1 : 0);
    assert.equal(await page.locator(".board-lines .link-weak:not(.is-faint)").count(), link.strong ? 0 : 1);
    assert.equal(await page.locator(".board-lines .hint-links .link.is-faint").count(), links - 1);
  }
  await next.click();
  assert.match(await hintText(page), /정리하면 .* 들어가거나, 빠진다면 연결을 따라 .* 들어가요/);
  await next.click();
  // 근거와 결과: 양 끝만이 아니라 체인의 모든 후보를 근거로 보인다
  const chainMarks = step.visual.cands.filter(mark => mark.role === "on").length;
  assert.ok(chainMarks > 2);
  assert.equal(await page.locator(".board-lines .hint-links .link").count(), step.visual.links.length);
  // 링크 선은 판 테두리·구분선보다 위(같은 SVG에서 뒤에 그린다)
  assert.equal(
    await page.locator(".board-lines").evaluate(svg => svg.lastElementChild?.classList.contains("hint-links")),
    true
  );
  assert.equal(await overlayCount(page, ".mark-off"), step.eliminations.length);
  assert.equal(await overlayCount(page, ".mark-on"), chainMarks);
  assert.equal(await card.locator(".hint-tag-link-strong").count(), 1);
  assert.equal(await card.locator(".hint-tag-link-weak").count(), 1);
  // 링크 꼬리표를 짚으면 그 종류의 선만 굵고 진하게, 다른 종류는 흐리게
  const linkStyle = selector =>
    page
      .locator(`.board-lines ${selector}`)
      .first()
      .evaluate(path => [getComputedStyle(path).strokeWidth, getComputedStyle(path).opacity]);
  await card.locator(".hint-tag-link-strong").hover();
  assert.deepEqual(await linkStyle(".link-strong"), ["3.5px", "1"]);
  assert.equal((await linkStyle(".link-weak"))[1], "0.12");
  await card.locator(".hint-tag-link-weak").hover();
  assert.deepEqual(await linkStyle(".link-weak"), ["3.5px", "1"]);
  assert.equal((await linkStyle(".link-strong"))[1], "0.12");
  await page.mouse.move(0, 0);
  const result = card.getByRole("radio", { name: "결과만", exact: true });
  const evidence = card.getByRole("radio", { name: "근거와 결과", exact: true });
  assert.equal(await evidence.getAttribute("aria-checked"), "true");
  assert.equal(await result.getAttribute("tabindex"), "-1");
  await evidence.press("ArrowLeft");
  assert.equal(await result.getAttribute("aria-checked"), "true");
  assert.equal(await result.evaluate(node => node === document.activeElement), true);
  assert.equal(await evidence.getAttribute("aria-checked"), "false");
  assert.equal(await overlayCount(page, ".mark-on"), 0);
  assert.equal(await overlayCount(page, ".mark-off"), step.eliminations.length);
  assert.equal(await overlayCount(page, "svg"), 0, "결과만: 링크 선도 뺀다");
  await result.press("ArrowRight");
  assert.equal(await evidence.getAttribute("aria-checked"), "true");
  assert.equal(await overlayCount(page, ".mark-on"), chainMarks);
  await card.getByRole("button", { name: "후보 지우기" }).click();
  for (const [c, d] of step.eliminations)
    assert.ok(!(await cell(page, c).locator(".note").allTextContents()).includes(String(d)));
  await page.keyboard.press("z");
  for (const [c, d] of step.eliminations)
    assert.ok((await cell(page, c).locator(".note").allTextContents()).includes(String(d)));
  await ctx.close();
});

test("XY-Wing: 라이트와 다크에서 세 근거 그룹의 라벨과 외곽선 색이 구분된다", async () => {
  const { ctx, page } = await openApp();
  await openHintFixture(page, 733116, "xy-wing");
  await page.keyboard.press("g");
  await waitHint(page);
  assert.match(await hintText(page), /중심 A.*날개 B.*날개 C/);
  let previous;
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    assert.deepEqual(await page.locator(".hint-overlay .group-badge").allTextContents(), ["A", "B", "C"]);
    // 그룹 글자는 그 칸의 빈 후보 자리에: 보이는 후보 숫자와 겹치지 않는다
    assert.deepEqual(
      await page.locator("#board").evaluate(board => {
        const hits = [];
        const texts = [...board.querySelectorAll(".hint-overlay .hint-candidate, .cell-notes .note")].filter(n =>
          n.textContent.trim()
        );
        for (const badge of board.querySelectorAll(".hint-overlay .group-badge")) {
          const b = badge.getBoundingClientRect();
          for (const n of texts) {
            const range = document.createRange();
            range.selectNodeContents(n);
            const t = range.getBoundingClientRect();
            if (b.left < t.right && t.left < b.right && b.top < t.bottom && t.top < b.bottom)
              hits.push(`${badge.textContent} × ${n.textContent}`);
          }
        }
        return hits;
      }),
      []
    );
    const colors = await page
      .locator(".hint-fills .area-cell")
      .evaluateAll(frames => frames.map(frame => getComputedStyle(frame).fill));
    assert.equal(new Set(colors).size, 3);
    // 그룹 칸은 그룹 색 외곽선으로도 묶인다(무늬 칸이어도)
    const lineColors = await page
      .locator(".board-lines .area-line[data-group]")
      .evaluateAll(lines => lines.map(line => getComputedStyle(line).fill));
    assert.equal(new Set(lineColors).size, 3);
    assert.deepEqual(await hintGridErrors(page), []);
    assert.notDeepEqual(colors, previous);
    previous = colors;
  }
  await ctx.close();
});

test("유니크 렉탱글: 두 가상 배치는 설명 카드에서만 보여 준다", async () => {
  const { ctx, page } = await openApp();
  await openHintFixture(page, 3246612, "unique-rectangle-1");
  const before = await boardDigits(page);
  await page.keyboard.press("g");
  await waitHint(page);
  await page.keyboard.press("g");
  const examples = await page
    .locator(".hint-example")
    .evaluateAll(nodes => nodes.map(node => Array.from(node.children, cell => cell.textContent)));
  const [[a, b, c, d]] = examples;
  assert.equal(examples.length, 2);
  assert.notEqual(a, b);
  assert.deepEqual([a, b, c, d], [a, b, b, a]);
  assert.deepEqual(examples[1], [b, a, a, b]);
  assert.deepEqual(await boardDigits(page), before);
  await ctx.close();
});

test("넓은 화면: 설명 카드는 오른쪽 칸에 머물러 판을 가리지 않고, 페이지에 세로 스크롤을 만들지 않는다", async () => {
  const { ctx, page } = await openApp({ viewport: { width: 1280, height: 800 } });
  await openHintFixture(page, 523658, "aic");
  const scrollable = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const before = await scrollable();
  await page.keyboard.press("g");
  await waitHint(page);
  const card = page.locator("#hint-card");
  assert.equal(await page.locator("#hint-dock > #hint-card").count(), 1);
  assert.equal(await card.evaluate(node => node.classList.contains("is-floating")), false);
  assert.equal(await page.locator("#key-guide").isVisible(), false, "키보드 안내 자리를 카드가 쓴다");
  const next = card.getByRole("button", { name: "다음 장면" });
  let first;
  while (!(await next.isDisabled())) {
    const board = await page.locator("#board").boundingBox();
    const box = await card.boundingBox();
    first ??= box;
    assert.deepEqual(box, first, "장면을 넘겨도 카드 자리·크기가 그대로");
    assert.ok(box.x >= board.x + board.width, "판을 가리지 않는다");
    assert.ok(box.y + box.height <= 800, "화면 안에서 끝난다");
    assert.equal(await scrollable(), before, "페이지가 길어지지 않는다");
    await next.click();
  }
  await page.getByRole("button", { name: "힌트 닫기" }).evaluate(button => button.click());
  assert.ok(await page.locator("#key-guide").isVisible());
  await page.keyboard.press("g");
  await waitHint(page);
  await page.setViewportSize({ width: 390, height: 800 });
  // 좁아지면 숫자 패드 자리로 옮기고, 패드는 자리만 남긴다
  await page.waitForFunction(() => document.querySelector("#hint-dock-pad > #hint-card") !== null);
  assert.equal(await page.locator("#pad").evaluate(pad => getComputedStyle(pad).visibility), "hidden");
  await ctx.close();
});

test("힌트 장면을 앞뒤로 이동하고 화면 크기를 바꿔도 보드·패드·버튼 위치를 유지한다", async t => {
  const { ctx, page } = await openApp({ viewport: { width: 320, height: 600 }, mobile: true });
  t.after(() => ctx.close());
  await observeWideDockMove(page);
  await page.reload();
  await openHintFixture(page, 523658, "aic");
  const geometry = selectors =>
    page.evaluate(
      selectors =>
        selectors.map(selector => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return [rect.left + scrollX, rect.top + scrollY, rect.width, rect.height];
        }),
      selectors
    );
  const board = ["#board", "#pad", "#hint-step"];
  const controls = ["#hint-card", "#hint-nav", "#hint-apply"];
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 600 });
    await page.emulateMedia({ colorScheme: width === 390 ? "dark" : "light" });
    const dock = width <= 680 ? "#hint-dock-pad" : "#hint-dock";
    await page.locator(`${dock} > #hint-card`).waitFor({ state: "attached" });
    const before = await geometry(board);
    if (width === 1280) {
      assert.equal(await page.locator("#pad").getAttribute("data-top-before-dock-move"), String(before[1][1]));
    }
    await page.keyboard.press("g");
    await waitHint(page);
    // 앱의 resize 처리 뒤에 같은 도크의 설명 칸 크기를 잰다.
    await page.evaluate(() => {
      delete document.body.dataset.hintResizeHeight;
      const markResize = () => {
        if (innerHeight !== 601) return;
        document.body.dataset.hintResizeHeight = String(innerHeight);
        removeEventListener("resize", markResize);
      };
      addEventListener("resize", markResize);
    });
    await page.setViewportSize({ width, height: 601 });
    await page.waitForFunction(() => document.body.dataset.hintResizeHeight === "601");
    const scrollBefore = await page.evaluate(() => scrollY);
    const start = await geometry(controls);
    const stages = Number((await page.locator("#hint-dots").textContent()).split("/")[1]);
    assert.ok(stages >= 6);
    for (let i = 1; i < stages; i++) {
      await page.keyboard.press("g");
      assert.deepEqual(await geometry(board), before);
      assert.deepEqual(await geometry(controls), start);
      assert.deepEqual(await hintGridErrors(page), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.keyboard.press("Shift+KeyG");
    assert.deepEqual(await geometry(controls), start);
    assert.equal(await page.evaluate(() => scrollY), scrollBefore);
    await page.getByRole("button", { name: "힌트 닫기" }).evaluate(button => button.click());
    assert.equal(await page.locator("#hint-card").isVisible(), false);
    assert.deepEqual(await geometry(board), before);
  }
  await page.keyboard.press("g");
  await waitHint(page);
  await page.setViewportSize({ width: 390, height: 740 });
  // 좁아지면 카드는 숫자 패드 자리로 옮겨진다(화면 크기 변경 이벤트 뒤) — 옮겨진 다음에 잰다
  await page.waitForFunction(() => document.querySelector("#hint-dock-pad > #hint-card") !== null);
  const rotated = await geometry([...board, ...controls]);
  await page.keyboard.press("g");
  assert.deepEqual(await geometry([...board, ...controls]), rotated);
  // 보드만 이동하거나 선 폭·배율을 바꿔도 별도 좌표 계산 없이 따라간다.
  await page.locator(".board-wrap").evaluate(wrap => {
    wrap.style.paddingInlineStart = "3.5px";
  });
  await page.locator("#board").evaluate(board => {
    board.style.setProperty("--board-border", "3px");
    board.style.zoom = "1.25";
  });
  assert.deepEqual(await hintGridErrors(page), []);
});
