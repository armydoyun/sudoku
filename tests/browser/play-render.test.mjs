// 풀이 화면 표현 동일성(AICO-04E): 같은 판·설정·조작이면 판 칸·숫자 현황·색 견본·후보 위치·키 안내·버튼 상태·힌트·풀이 도구 창의
// DOM(클래스·ARIA·tabindex·disabled·inert·title·글)이 늘 같다. 표현 코드를 나눠도 화면이 그대로임을 고정하는 시험이다.
// 기대값(tests/fixtures/play-render.golden.json)은 시나리오마다 DOM 스냅숏의 SHA-256 앞 16자리다.
// 화면 표현을 일부러 바꿀 때만 다시 만든다: `UPDATE_GOLDEN=1 node --test tests/browser/play-render.test.mjs`
// (어긋나면 그 시나리오의 스냅숏 원문을 임시 폴더에 적는다. 전후 전체 비교는 `PLAY_RENDER_DUMP=<폴더>`로 모든 원문을 적어 diff한다 —
// 절차·UPDATE_GOLDEN 조건은 docs/AICO_04_RESULT.md "화면 스냅숏 비교")
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createGame, serializeGame } from "../../js/core/game.js";
import { singleFileSuite } from "./helpers/single-file.mjs";
import { cell, waitBoard, waitHint } from "./helpers/app.mjs";

const env = singleFileSuite("play-render");
const GOLDEN = new URL("../fixtures/play-render.golden.json", import.meta.url);
const update = process.env.UPDATE_GOLDEN === "1";
/** 비교용: 이 폴더가 있으면 시나리오마다 스냅숏 원문을 적는다(판정은 그대로) */
const dump = process.env.PLAY_RENDER_DUMP;
/** 시나리오 이름 → 원문 파일 이름(한글을 살린다 — 이름마다 다른 파일) @param {string} name */
const fileName = name => `play-render-${name.replace(/[^\p{L}\p{N}]+/gu, "-")}.txt`;
const golden = /** @type {Record<string, string>} */ (update ? {} : JSON.parse(fs.readFileSync(GOLDEN, "utf8")));
/** @type {Record<string, string>} */
const recorded = {};

/** 시계·실행마다 달라지는 값만 뺀 화면 스냅숏(글) */
const snapshot = page =>
  page.evaluate(() => {
    const clone = /** @type {HTMLElement} */ (document.querySelector("#stage").cloneNode(true));
    clone.querySelector("#hud-time").textContent = "";
    const active = document.activeElement;
    const focus = active
      ? `${active.tagName}#${active.id}.${active.className}[${active.getAttribute("data-index") ?? active.getAttribute("data-value") ?? ""}]`
      : "none";
    const tools = document.querySelector("#play-tools[open], #game-menu[open]");
    return [
      `focus ${focus}`,
      `status ${document.querySelector("#sr-status")?.textContent ?? ""}`,
      `tools ${tools ? tools.outerHTML : "closed"}`,
      ...clone.outerHTML.replace(/></g, ">\n<").split("\n"),
    ].join("\n");
  });

const check = async (name, page) => {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const text = await snapshot(page);
  const hash = crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
  recorded[name] = hash;
  if (dump) {
    fs.mkdirSync(dump, { recursive: true });
    fs.writeFileSync(path.join(dump, fileName(name)), text);
  }
  if (update) return;
  if (golden[name] !== hash) {
    const file = path.join(os.tmpdir(), fileName(name));
    fs.writeFileSync(file, text);
    assert.equal(hash, golden[name], `${name}: 화면 스냅숏이 기준과 다르다(원문 ${file})`);
  }
};

/** 실제 판 상태로 열기: 번호 4242·보통, 설정을 저장소에 미리 넣는다 */
const openGame = async ({
  settings = {},
  viewport = { width: 1280, height: 800 },
  mobile = false,
  mutate,
  init,
} = {}) => {
  const ctx = await env.browser.newContext({
    viewport,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    ...(mobile ? { hasTouch: true, isMobile: true } : {}),
  });
  ctx.setDefaultTimeout(15_000);
  const g = createGame(4242, "medium");
  g.attemptId = "render-1";
  mutate?.(g);
  await ctx.addInitScript(
    data => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
    },
    { "sudoku.current": serializeGame(g), "sudoku.settings": settings }
  );
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${env.origin}/index.html`);
  await page.locator("#continue-game").click();
  await waitBoard(page);
  return { ctx, page, errors, g };
};

const empties = g => g.puzzle.flatMap((d, i) => (d ? [] : [i]));
const key = (page, k) => page.keyboard.press(k);
/** 고른 칸 번호(칸 순서) */
const selectedCells = page =>
  page.evaluate(() =>
    [...document.querySelectorAll('.cell[aria-selected="true"]')].map(e =>
      Number(/** @type {HTMLElement} */ (e).dataset.index)
    )
  );

test("판·메모·후보·색·후보 위치·다중 선택: 시나리오마다 같은 화면", async () => {
  const { ctx, page, errors, g } = await openGame();
  const [a, b, c, d] = empties(g);
  await check("처음", page);
  await cell(page, a).click();
  await check("칸 선택(같은 숫자·같은 줄 강조)", page);
  await key(page, String(g.solution[a]));
  await check("정답 숫자", page);
  await cell(page, b).click();
  await key(page, String((g.solution[b] % 9) + 1));
  await check("틀린 숫자(충돌 또는 정답과 다름)", page);
  await key(page, "Control+z");
  await cell(page, c).click();
  await key(page, "n");
  await check("메모 모드", page);
  for (const n of [1, 2, 3]) await key(page, String(n));
  await check("메모 입력", page);
  await key(page, "0");
  await check("메모 지우기(명시 빈 메모)", page);
  await key(page, "n");
  await cell(page, d).click();
  await key(page, "f");
  await check("선택 칸 후보 채우기", page);
  await key(page, "Shift+f");
  await key(page, "Control+a");
  await check("전체 선택", page);
  await key(page, "Escape");
  await page.locator("#multi-select").click();
  // Esc 뒤 남은 한 칸(d)에 Shift+클릭으로 a를 더한다. 클릭 실패를 삼키지 않고, 의도한 선택이 됐는지 먼저 확인한다(04F)
  assert.equal(await page.locator("#multi-select").getAttribute("aria-pressed"), "true");
  assert.deepEqual(await selectedCells(page), [d]);
  await cell(page, a).click({ modifiers: ["Shift"] });
  assert.deepEqual(
    await selectedCells(page),
    [a, d].sort((x, y) => x - y)
  );
  await check("다중 선택 모드", page);
  await page.locator("#multi-select").click();
  await key(page, "k");
  await check("색칠 모드", page);
  await cell(page, c).click();
  await key(page, "2");
  await check("색 칠하기", page);
  await page.locator("#color-pick").click();
  await check("같은 색 선택 모드", page);
  await page.locator("#color-pick").click();
  await key(page, "k");
  await key(page, "v");
  await check("후보 위치 보기", page);
  await key(page, "1");
  await page.locator("#candidate-multi").click();
  await key(page, "2");
  await check("후보 위치 다중 강조", page);
  await page.locator("#candidate-select").click();
  await check("후보 칸 선택", page);
  await key(page, "v");
  await key(page, "p");
  await check("일시정지", page);
  await page.locator("#resume").click();
  await check("이어 하기", page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("자동 후보·숫자 우선·오답 설정: 설정마다 같은 화면", async () => {
  for (const [name, settings, mobile] of /** @type {Array<[string, object, boolean]>} */ ([
    ["자동 후보", { autoCandidates: true }, false],
    ["숫자 우선", { inputOrder: "digit" }, false],
    ["정답과 다른 숫자 표시·실수 제한 3", { mistakes: "wrong", mistakeLimit: 3 }, false],
    ["오답·타이머 숨김, 같은 숫자 강조 끔", { showMistakes: false, showTimer: false, highlightSame: false }, false],
    ["터치 숫자 우선 자동 후보", { inputOrder: "digit", autoCandidates: true }, true],
  ])) {
    const { ctx, page, errors, g } = await openGame({
      settings,
      mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    });
    const [a, b] = empties(g);
    await check(`${name}: 처음`, page);
    if (settings.inputOrder === "digit") {
      await key(page, "3");
      await check(`${name}: 숫자 고르기`, page);
      await cell(page, a).click();
      await check(`${name}: 칸 고르기`, page);
      await key(page, "n");
      await key(page, "4");
      await check(`${name}: 메모 모드 숫자 고르기`, page);
    } else {
      await cell(page, a).click();
      await key(page, "n");
      await key(page, "7");
      await check(`${name}: 메모 하나`, page);
      await key(page, "n");
      await cell(page, b).click();
      await key(page, String(((g.solution[b] + 3) % 9) + 1));
      await check(`${name}: 숫자 입력`, page);
    }
    // 패드가 보이는 화면에서는 보기 모드의 패드 키가 숫자 현황을 겸한다
    if (await page.locator("#pad").isVisible()) {
      await page.locator("#view-mode").click();
      await page.locator('#pad .pad-key[data-value="3"]').click();
    } else await page.locator("#digit-strip .digit-chip").nth(2).click();
    await check(`${name}: 숫자 현황 강조`, page);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test("직접 정한 메모와 거짓 후보·비운 메모: 저장된 판에서 같은 화면", async () => {
  const { ctx, page, errors, g } = await openGame({
    settings: { autoCandidates: true },
    mutate: game => {
      const [a, b, c] = empties(game);
      game.notes[a] = 0b000000111;
      game.noteDefined[a] = 1;
      game.notes[b] = 0;
      game.noteDefined[b] = 1;
      game.notes[c] = 1 << game.solution[c] % 9;
      game.noteDefined[c] = 1;
    },
  });
  const [a, b] = empties(g);
  await check("직접 메모·비운 메모·거짓 후보", page);
  await cell(page, a).click();
  await check("메모 칸 선택", page);
  await cell(page, b).click();
  await check("비운 메모 칸 선택", page);
  await page.locator("#open-play-tools").click();
  await page.locator("#play-tools[open]").waitFor();
  await check("풀이 도구 창", page);
  await page.locator("#auto-candidates").click();
  await check("풀이 도구: 자동 후보 끄기", page);
  await page.locator("#clear-all-notes").click();
  await check("풀이 도구: 메모 모두 지우기", page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("힌트: 다음 숫자·다음 한 수·단계적 공개의 장면마다 같은 화면", async () => {
  const { ctx, page, errors } = await openGame();
  await key(page, "h");
  await waitHint(page);
  await check("다음 숫자 힌트", page);
  for (let i = 0; i < 3; i++) {
    await key(page, "h");
    await check(`다음 숫자 장면 ${i + 1}`, page);
  }
  await key(page, "Escape");
  await key(page, "g");
  await waitHint(page);
  await check("다음 한 수 힌트", page);
  await key(page, "g");
  await check("다음 한 수 장면 2", page);
  for (let i = 0; i < 12 && (await page.locator("#hint-apply").isDisabled()); i++) await key(page, "g");
  await check("다음 한 수 마지막 장면", page);
  await page.locator("#hint-apply").click();
  await check("힌트 적용", page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const [viewport, mobile] of /** @type {Array<[{ width: number, height: number }, boolean]>} */ ([
  [{ width: 390, height: 844 }, true],
  [{ width: 844, height: 390 }, true],
])) {
  test(`${viewport.width}×${viewport.height} 터치: 입력·힌트 화면이 같다`, async () => {
    const { ctx, page, errors, g } = await openGame({ viewport, mobile });
    const [a] = empties(g);
    await check(`${viewport.width}: 처음`, page);
    await cell(page, a).tap();
    await check(`${viewport.width}: 칸 선택`, page);
    await page.locator("#note-mode").tap();
    await page.locator('#pad .pad-key[data-value="5"]').tap();
    await check(`${viewport.width}: 메모`, page);
    await page.locator("#hint").tap();
    await waitHint(page);
    await check(`${viewport.width}: 힌트`, page);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

/** 쓰기 거절 주입(browser/storage와 같은 방식): window.__faults = { all?: boolean, keys?: string[] } */
const injectFaults = () => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    const f = /** @type {any} */ (window).__faults ?? {};
    if (f.all || (f.keys ?? []).includes(key)) throw new DOMException("injected", "QuotaExceededError");
    return set.call(this, key, value);
  };
};
const faults = (page, value) => page.evaluate(v => (window.__faults = v), value);
const tools = page =>
  page
    .locator("#open-play-tools")
    .click()
    .then(() => page.locator("#play-tools[open]").waitFor());
const toolsClosed = page => page.locator("#play-tools:not([open])").waitFor({ state: "attached" });
const gameMenu = page =>
  page
    .locator("#open-game-menu")
    .click()
    .then(() => page.locator("#game-menu[open]").waitFor());
const menuClosed = page => page.locator("#game-menu:not([open])").waitFor({ state: "attached" });

test("풀이 도구: 후보·체크포인트·한꺼번에 지우기 명령마다 같은 화면", async () => {
  const { ctx, page, errors, g } = await openGame({
    settings: { autoCandidates: true },
    mutate: game => {
      const [a, b] = empties(game);
      game.noteDefined[a] = 1;
      game.notes[a] = 0b110;
      game.noteDefined[b] = 1;
      game.notes[b] = 0b11;
    },
  });
  const [a, b, c] = empties(g);
  await cell(page, a).click();
  await tools(page);
  await check("도구: 열기(메모 칸 선택)", page);
  await page.locator("#recalculate-notes").click();
  await toolsClosed(page);
  await check("도구: 선택한 후보 다시 계산", page);
  await cell(page, b).click();
  await tools(page);
  await page.locator("#unset-notes").click();
  await toolsClosed(page);
  await check("도구: 선택한 메모 해제", page);
  await key(page, "Control+z");
  await check("도구: 메모 해제 되돌리기", page);
  await cell(page, c).click();
  await tools(page);
  await page.locator("#play-tools").getByRole("button", { name: "선택 채우기" }).click();
  await toolsClosed(page);
  await check("도구: 선택 채우기", page);
  await tools(page);
  await page.locator("#fill-all-notes").click();
  await toolsClosed(page);
  await check("도구: 전체 후보 채우기", page);
  // 체크포인트: 저장 → 교체(두 번 눌러 확정) → 돌아가기
  await tools(page);
  await page.getByRole("button", { name: "체크포인트 저장" }).click();
  await toolsClosed(page);
  await check("도구: 체크포인트 저장", page);
  await key(page, String(g.solution[c]));
  await tools(page);
  await check("도구: 체크포인트가 있을 때 열기", page);
  await page.getByRole("button", { name: "체크포인트 교체" }).click();
  await check("도구: 교체 확인 단계(창은 그대로)", page);
  await page.getByRole("button", { name: "정말 교체" }).click();
  await toolsClosed(page);
  await check("도구: 체크포인트 교체", page);
  await key(page, "Control+z");
  await key(page, "n");
  await key(page, "5");
  await tools(page);
  await page.getByRole("button", { name: "체크포인트로 돌아가기" }).click();
  await toolsClosed(page);
  await check("도구: 체크포인트로 돌아가기", page);
  // 색칠 모두 지우기
  await key(page, "k");
  await cell(page, a).click();
  await key(page, "3");
  await key(page, "k");
  await tools(page);
  await page.locator("#clear-all-colors").click();
  await toolsClosed(page);
  await check("도구: 색칠 모두 지우기", page);
  assert.deepEqual(errors, []);
  await ctx.close();
});

for (const [name, clipboard] of /** @type {Array<[string, string]>} */ ([
  ["복사 성공", "navigator.clipboard.writeText = async text => { window.__copied = text; };"],
  ["복사 막힘", 'navigator.clipboard.writeText = async () => { throw new Error("denied"); };'],
])) {
  test(`풀이 도구: ${name}`, async () => {
    const { ctx, page, errors, g } = await openGame({ init: new Function(clipboard) });
    await gameMenu(page);
    await page.locator("#copy-puzzle").click();
    await check(`도구: 처음 퍼즐 ${name}`, page);
    await page.locator("#copy-board").click();
    await check(`도구: 지금 숫자 ${name}`, page);
    if (name === "복사 성공") assert.equal(await page.evaluate(() => window.__copied), g.puzzle.join(""));
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test("풀이 도구: 이 판 관리(처음부터·즐겨찾기·보관·삭제)와 실패·저장 실패", async () => {
  // 처음부터 다시: 진행이 있으면 두 번 눌러 확정, 같은 판으로 새 시도
  let { ctx, page, errors, g } = await openGame();
  const [a, b] = empties(g);
  await cell(page, a).click();
  await key(page, String(g.solution[a]));
  await gameMenu(page);
  await page.locator("#restart-puzzle").click();
  await check("관리: 처음부터 확인 단계(창은 그대로)", page);
  assert.equal(await page.locator("#game-menu").evaluate(d => d.open), true);
  await page.locator("#restart-puzzle").click();
  await menuClosed(page);
  // 창은 바로 닫히고, 판은 새 시도가 저장된 뒤에 바뀐다
  await page.locator("#sr-status", { hasText: "같은 판을 처음부터 다시 풀어요" }).waitFor({ state: "attached" });
  await check("관리: 처음부터 다시", page);
  assert.equal(await cell(page, a).textContent(), "", "숫자가 지워졌다");
  // 즐겨찾기 켜기·끄기
  await gameMenu(page);
  await page.locator("#favorite-puzzle").click();
  await menuClosed(page);
  await check("관리: 즐겨찾기 켜기", page);
  await gameMenu(page);
  await check("관리: 즐겨찾기 켠 채 열기", page);
  await page.locator("#favorite-puzzle").click();
  await menuClosed(page);
  await check("관리: 즐겨찾기 끄기", page);
  assert.deepEqual(errors, []);
  await ctx.close();

  // 보관 실패(쓰기 거절): 판은 그대로, 창은 닫히고 안내
  ({ ctx, page, errors, g } = await openGame({ init: injectFaults }));
  await faults(page, { all: true });
  await gameMenu(page);
  await page.locator("#archive-puzzle").click();
  await menuClosed(page);
  await page.locator("#hint-feedback", { hasText: "보관하지 못했어요" }).waitFor();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play", "판에 머문다");
  await page.locator("#save-status[open]").waitFor();
  await check("관리: 보관 실패", page);
  await faults(page, {});
  await page.locator("#save-status-retry").click();
  await page.locator("#save-status .notice-slot", { hasText: "모두 저장했어요" }).waitFor();
  await page.locator("#save-status-close").click();
  // 저장 실패: 판은 메모리에 그대로, 저장 상태 창이 알린다
  await cell(page, b).click();
  await tools(page);
  await faults(page, { all: true });
  await page.getByRole("button", { name: "체크포인트 저장" }).click();
  await toolsClosed(page);
  await page.locator("#save-status[open]").waitFor();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  await page.locator("#save-status-close").click();
  await cell(page, b).click();
  await key(page, "n");
  await key(page, String(g.solution[b]));
  assert.equal(await cell(page, b).locator(".note").count(), 9, "메모를 넣었다");
  await tools(page);
  await page.locator("#clear-all-notes").click();
  await toolsClosed(page);
  assert.equal(await cell(page, b).locator(".note").count(), 0, "메모는 지워진 채 메모리에 그대로");
  assert.equal(await page.locator("#save-alert.is-invisible").count(), 0, "저장 안 됨 표시가 남아 있다");
  assert.deepEqual(errors, []);
  await ctx.close();

  // 보관·삭제는 메뉴로 나가고 저장소가 따라간다
  ({ ctx, page, errors } = await openGame());
  await gameMenu(page);
  await page.locator("#archive-puzzle").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  assert.ok(await page.evaluate(() => localStorage.getItem("sudoku.current") !== null), "판은 저장돼 있다");
  assert.equal(await page.locator("#continue-game").isVisible(), true, "이어서 하기로 다시 열 수 있다");
  assert.deepEqual(errors, []);
  await ctx.close();
  ({ ctx, page, errors } = await openGame());
  await gameMenu(page);
  await page.locator("#discard-puzzle").click();
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play", "첫 번째 누름은 확인만");
  await page.locator("#discard-puzzle").click();
  await page.locator('body[data-screen="menu"]').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("sudoku.current")), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("풀이 도구: 다른 판 열기 · 해법 연습의 도구 창", async () => {
  const { ctx, page, errors, g } = await openGame();
  await gameMenu(page);
  await page.locator("#other-puzzle").click();
  await page.waitForFunction(
    puzzle => [...document.querySelectorAll(".cell.is-given")].map(c => c.textContent).join("") !== puzzle,
    g.puzzle.filter(Boolean).join("")
  );
  await menuClosed(page);
  assert.equal(await page.locator("body").getAttribute("data-screen"), "play");
  assert.deepEqual(errors, []);
  await ctx.close();

  const practice = await env.browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR" });
  const tab = await practice.newPage();
  await tab.goto(`${env.origin}/index.html`);
  await tab.locator("#open-tutorial").click();
  await tab.locator("#tutorial [data-lesson]").first().click();
  await waitBoard(tab);
  await gameMenu(tab);
  await check("연습: 도구 창(복사 없음·이 연습)", tab);
  await tab.locator("#restart-puzzle").click();
  await menuClosed(tab);
  await check("연습: 처음부터 다시", tab);
  await practice.close();
});

test("기대값 기록(UPDATE_GOLDEN=1)", () => {
  if (!update) return;
  fs.writeFileSync(GOLDEN, `${JSON.stringify(recorded, null, 2)}\n`);
});
