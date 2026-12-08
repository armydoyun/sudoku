// 풀이 화면 표현 동일성(AICO-04E): 같은 판·설정·조작이면 판 칸·숫자 현황·색 견본·후보 위치·키 안내·버튼 상태·힌트·풀이 도구 창의
// DOM(클래스·ARIA·tabindex·disabled·inert·title·글)이 늘 같다. 표현 코드를 나눠도 화면이 그대로임을 고정하는 시험이다.
// 기대값(tests/fixtures/play-render.golden.json)은 시나리오마다 DOM 스냅숏의 SHA-256 앞 16자리다.
// 화면 표현을 일부러 바꿀 때만 다시 만든다: `UPDATE_GOLDEN=1 node --test tests/browser/play-render.test.mjs`
// (어긋나면 스냅숏 원문을 임시 폴더에 적어 두므로 이전 것과 diff로 비교한다)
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
    const tools = document.querySelector("#play-tools");
    return [
      `focus ${focus}`,
      `status ${document.querySelector("#sr-status")?.textContent ?? ""}`,
      `tools ${tools?.hasAttribute("open") ? tools.outerHTML : "closed"}`,
      ...clone.outerHTML.replace(/></g, ">\n<").split("\n"),
    ].join("\n");
  });

const check = async (name, page) => {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const text = await snapshot(page);
  const hash = crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
  recorded[name] = hash;
  if (update) return;
  if (golden[name] !== hash) {
    const file = path.join(os.tmpdir(), `play-render-${name.replace(/\W+/g, "-")}.txt`);
    fs.writeFileSync(file, text);
    assert.equal(hash, golden[name], `${name}: 화면 스냅숏이 기준과 다르다(원문 ${file})`);
  }
};

/** 실제 판 상태로 열기: 번호 4242·보통, 설정을 저장소에 미리 넣는다 */
const openGame = async ({ settings = {}, viewport = { width: 1280, height: 800 }, mobile = false, mutate } = {}) => {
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
  await cell(page, a)
    .click({ modifiers: ["Shift"] })
    .catch(() => {});
  await check("다중 선택 모드", page);
  await page.locator("#multi-select").click();
  await key(page, "k");
  await check("색칠 모드", page);
  await cell(page, c).click();
  await key(page, "2");
  await check("색 칠하기", page);
  await page.locator("#strip-mode").click();
  await check("같은 색 선택 모드", page);
  await page.locator("#strip-mode").click();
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
    await page.locator("#digit-strip .digit-chip").nth(2).click();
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

test("기대값 기록(UPDATE_GOLDEN=1)", () => {
  if (!update) return;
  fs.writeFileSync(GOLDEN, `${JSON.stringify(recorded, null, 2)}\n`);
});
