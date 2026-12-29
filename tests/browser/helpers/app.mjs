// 기능별 browser 시험(home·play·hint·layout 등)이 함께 쓰는 낮은 수준 헬퍼. 같은 책임만 모았다 —
// 특수한 열기(openOn·openHintFixture 등)와 화면별 판정 도우미는 각 시험 파일에 둔다.
import { generatePuzzle as generate } from "../../../js/core/generator.js";
import { serializeGame } from "../../../js/core/game.js";
import { createPractice } from "../../../js/core/practice.js";

export const SEED = 4242;

/** 새 브라우저 프로필(저장소가 빈 상태)로 첫 화면을 여는 openApp을 만든다. env는 singleFileSuite의 반환값 */
export const createOpenApp =
  env =>
  async ({ viewport = { width: 1280, height: 800 }, mobile = false, deviceScaleFactor = 1 } = {}) => {
    const ctx = await env.browser.newContext({
      viewport,
      locale: "ko-KR",
      deviceScaleFactor,
      ...(mobile ? { hasTouch: true, isMobile: true } : {}),
    });
    const page = await ctx.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => m.type() === "error" && errors.push(m.text()));
    page.on("request", r => requests.push(r.url()));
    await page.goto(`${env.origin}/index.html`);
    await page.locator("#mode-list .menu-row").first().waitFor();
    return { ctx, page, errors, requests };
  };

/** 첫 화면 탭을 고른다(play · learn · records). 다시 열면 늘 play다 */
export const homeTab = (page, tab) => page.locator(`#home-tabs button[data-value="${tab}"]`).click();

/** 첫 화면의 줄을 연다: 그 줄이 있는 탭을 먼저 고른다 */
export const openHomeRow = async (page, selector) => {
  await homeTab(page, await page.locator(selector).evaluate(e => e.closest("[data-tab]").dataset.tab));
  await page.locator(selector).click();
};

/** 설정을 열고 분류를 고른다(play · screen · keys · hint · data) */
export const openSettings = async (page, section) => {
  await page.locator("#open-settings").click();
  await page.locator(`#dialog-tab button[data-value="${section}"]`).click();
};

/**
 * 열린 창을 Esc로 닫고, 창의 close 처리까지 끝나기를 기다린다. 창이 사라지면 브라우저가 초점을 먼저 돌려놓고, 뒤에 오는 close 이벤트에서
 * 제품이 한 번 더 돌려놓는다 — 그 사이에 다른 버튼으로 초점을 옮겨 누르면 앞 버튼이 눌린다(U6-6). 닫자마자 키보드로 이어 갈 때 쓴다
 */
export const closeByEscape = async (page, selector) => {
  // 창을 열 때 단 제품의 close 처리보다 늦게 달리므로 그다음에 불린다
  const closed = await page.locator(`${selector}[open]`).evaluateHandle(dialog => ({
    done: new Promise(done => dialog.addEventListener("close", () => done(true), { once: true })),
  }));
  await page.keyboard.press("Escape");
  await closed.evaluate(handle => handle.done);
  await page.locator(selector).waitFor({ state: "hidden" });
};

/** 번호로 열기: 난이도 선택, 번호 입력, 열기 */
export const chooseDifficulty = async (page, difficulty) => {
  await page.locator("#open-difficulty").click();
  await page.locator(`#open-difficulty-list [data-value="${difficulty}"]`).click();
};

export const openPuzzle = async (page, seed = SEED, difficulty = "medium") => {
  await chooseDifficulty(page, difficulty);
  await page.locator("#open-seed").fill(String(seed));
  await page.locator("#open-seed-go").click();
  await waitBoard(page);
  return generate(seed, difficulty);
};

/** 다른 퍼즐 열기의 "직접 입력" 탭으로 바꾼다(번호로 열기 탭이 기본) */
export const openCustomTab = page => page.locator('#open-tabs button[data-value="custom"]').click();

/** 퍼즐 생성(Worker)이 끝나 판이 그려질 때까지 */
export const waitBoard = async page => {
  await page.locator('body[data-screen="play"]').waitFor();
  await page.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
};

/** 힌트 탐색(Worker)이 끝나 힌트 카드가 그려질 때까지 */
export const waitHint = page =>
  page.waitForFunction(() => {
    const card = document.querySelector("#hint-card");
    const chipText = document.querySelector("#hint-chip")?.textContent?.trim();
    const feedback = document.querySelector("#hint-feedback")?.textContent ?? "";
    return Boolean(card && !card.hasAttribute("hidden") && chipText) && !feedback.includes("찾는 중");
  });

/** 해법 연습은 열 때마다 새 판이다 → 정해진 판이 필요한 테스트는 예제 판을 "푸는 중"으로 저장해 두고 이어서 연다 */
export const savePractice = (page, id, sequence = 0) =>
  page.evaluate(
    ([key, raw]) => localStorage.setItem(key, raw),
    [`sudoku.practice.${id}`, JSON.stringify(serializeGame(createPractice(id, sequence)))]
  );

/**
 * 저장은 비동기라 조작 직후 새로고침·이탈하면 버려진다(docs/SAVE_03_UNLOAD_LOSS.md — 제품은 그대로 둔다).
 * 떠나기 전에, 마지막 조작의 결과가 저장소의 그 칸에 적힐 때까지 기다린다. 저장하지 못하면 시간 초과로 실패한다.
 * test(값, arg)는 문서 안에서 돈다(바깥 변수를 쓰지 않는다). 조작 전에는 거짓인 조건을 준다
 */
export const waitSaved = (page, key, test, arg) =>
  page.waitForFunction(
    ([key, source, arg]) => {
      let value = null;
      try {
        value = JSON.parse(localStorage.getItem(key) ?? "null");
      } catch {
        /* 손상된 예전 값은 아직 저장되지 않은 것이다 */
      }
      return value !== null && new Function(`return (${source})`)()(value, arg);
    },
    [key, test.toString(), arg]
  );

/**
 * 앞서 줄 선 저장 시도가 모두 끝날 때까지(성공이든 거절이든). "저장되지 않는다·바뀌지 않는다"를 단언하기 전에 쓴다 —
 * 저장됐는지는 보지 않으므로 저장을 기대하는 단언에는 waitSaved를 쓴다
 */
export const savesDone = page => page.evaluate(() => navigator.locks.request("sudoku.storage", () => {}));

export const boardDigits = page =>
  page.locator(".cell").evaluateAll(cells => cells.map(c => Number(c.textContent || 0)));

export const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);

/** 보기 모드를 켜고 보조 줄에서 "후보"를 고른다(끄기는 #view-mode를 한 번 더) */
export const viewCandidates = async page => {
  await page.locator("#view-mode").click();
  await page.locator('#view-kind button[data-value="candidate"]').click();
};

/** 풀이 도구 창의 "선택 채우기"·"전체 후보 채우기": 창을 열어 누르면 창은 닫힌다 */
export const fillFromTools = async (page, name) => {
  await page.locator("#open-play-tools").click();
  await page.locator("#play-tools[open]").getByRole("button", { name, exact: true }).click();
  await page.locator("#play-tools:not([open])").waitFor({ state: "attached" });
};

export const chooseTechnique = async (page, id) => {
  await openHomeRow(page, "#open-glossary");
  await page.locator("#technique-search").fill(id);
  await page.locator(`#glossary [data-technique="${id}"]`).click();
  // 도감의 해법은 상세로 열린다(설계 §7-1) — 연습은 상세에서 명시적으로 시작한다
  await page.locator("#technique-practice").click();
};

/** 정답을 모두 넣어 판을 끝낸다 */
export const solveAll = async (page, { puzzle, solution }) => {
  for (let i = 0; i < 81; i++) {
    if (puzzle[i]) continue;
    await cell(page, i).click();
    await page.keyboard.press(String(solution[i]));
  }
  await page.locator("#result-card").waitFor();
};

/** 결과 패널의 "더 보기" 창을 연다(난이도·같은 판 다시·즐겨찾기·달력·실수 횟수 · 새 업적 전체 · 퍼즐 분석) */
export const openResultMore = async page => {
  await page.locator("#result-more").click();
  await page.locator("#result-tools[open]").waitFor();
};

export const chip = page => page.locator("#hint-chip").textContent();

export const hintText = async page => (await page.locator("#hint-text").textContent()) ?? "";

export const hintFeedback = async page => (await page.locator("#hint-feedback").textContent()) ?? "";

/** 힌트 그림 요소 수 */
export const overlayCount = (page, selector) => page.locator(`.hint-overlay ${selector}`).count();
