// 대화상자 틀(fillDialog)과 드롭다운의 계약을 작은 합성 화면에서 본다(AICO-07B). 제품 화면 15개의 열기·닫기·포커스는 기존 시험이 덮고,
// 여기서는 제품에 쓰는 곳이 없는 슬라이더 값 칸 폭과, 대화상자 안에서 Esc가 목록만 닫는 드롭다운 동작을 실제 Chromium으로 확인한다.
// 소스 서버(빌드 없이 저장소 그대로)를 쓰므로 모듈 import 경로 자체도 실제로 불러진다.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { cssHrefs } from "../../tools/build.mjs";
import { launchOptions } from "../helpers/browser.mjs";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SHEETS = cssHrefs(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"));

/** 합성 화면: 실제 스타일시트와 실제 모듈을 불러오고, 시험이 window.t로 대화상자를 만든다 */
const FIXTURE = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
${SHEETS.map(href => `<link rel="stylesheet" href="/${href}">`).join("\n")}
</head><body>
<dialog id="d" class="dialog"></dialog><dialog id="e" class="dialog"></dialog><button id="outside" class="btn">바깥</button>
<script type="module">
import { el } from "/js/ui/dom.js";
import { fillDialog } from "/js/ui/dialog-layout.js";
import { button, dropdown, tabBar } from "/js/ui/components.js";
window.t = { el, fillDialog, button, dropdown, tabBar, changes: [] };
</script></body></html>`;

/** @type {Awaited<ReturnType<typeof startSourceServer>>} */ let server;
/** @type {import("playwright").Browser} */ let browser;
before(async () => {
  server = await startSourceServer(ROOT);
  try {
    browser = await chromium.launch(launchOptions(chromium));
  } catch (error) {
    await closeAll([server]);
    throw error;
  }
});
after(async () => {
  const failures = await closeAll([browser, server]);
  if (failures.length) throw failures[0];
});

/** 시험이 실패해도 context가 남지 않게 시험 끝(after)에 닫는다(다른 브라우저 시험과 같은 방식) @param {import("node:test").TestContext} t */
const openFixture = async t => {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 700 }, locale: "ko-KR" });
  t.after(() => ctx.close());
  const page = await ctx.newPage();
  /** @type {string[]} */ const problems = [];
  page.on("pageerror", e => problems.push(`pageerror: ${e.message}`));
  page.on("console", m => m.type() === "error" && problems.push(`console.error: ${m.text()}`));
  await page.route(`${server.origin}/__fixture.html`, route =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: FIXTURE })
  );
  await page.goto(`${server.origin}/__fixture.html`);
  await page.waitForFunction(() => /** @type {any} */ (window).t);
  return { page, problems };
};

test("fillDialog: 머리·몸통·발 순서, aria-labelledby, 닫기 버튼 id, 탭 자리, 알림 칸이 발 맨 앞", async t => {
  const { page, problems } = await openFixture(t);
  const layout = await page.evaluate(() => {
    const { el, fillDialog, button } = /** @type {any} */ (window).t;
    const d = /** @type {HTMLDialogElement} */ (document.getElementById("d"));
    const notice = el("p", { class: "notice-slot", role: "status" });
    fillDialog(d, {
      title: "제목",
      body: el("div", {}, "몸통"),
      notice,
      actions: [button({ label: "동작", id: "act" })],
      closeId: "d-close",
      tabs: el("div", { class: "my-tabs" }),
    });
    const sig = /** @param {Element} e */ e => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}`;
    return {
      children: [...d.children].map(c => `${c.tagName.toLowerCase()}.${c.className}`),
      labelledby: d.getAttribute("aria-labelledby"),
      heading: d.querySelector("h2")?.id,
      title: d.querySelector("h2")?.textContent,
      head: [...(d.querySelector(".dialog-head")?.children ?? [])].map(sig),
      headCloseLabel: d.querySelector(".dialog-head button")?.getAttribute("aria-label"),
      foot: [...(d.querySelector(".dialog-foot")?.children ?? [])].map(
        c => sig(c) + (c.textContent ? `:${c.textContent}` : "")
      ),
      tabbed: d.classList.contains("dialog-tabbed"),
      bodyClass: d.querySelector(".dialog-body")?.textContent,
      tabsInside: d.querySelector(".dialog-tabs > .my-tabs") !== null,
    };
  });
  assert.deepEqual(layout.children, ["header.dialog-head", "div.dialog-tabs", "div.dialog-body", "footer.dialog-foot"]);
  assert.equal(layout.labelledby, "d-heading");
  assert.equal(layout.heading, "d-heading");
  assert.equal(layout.title, "제목");
  assert.deepEqual(layout.head, ["h2#d-heading", "button"]);
  assert.equal(layout.headCloseLabel, "닫기");
  assert.deepEqual(layout.foot, ["p", "button#act:동작", "button#d-close:닫기"], "알림 칸 → 동작 → 아래 닫기");
  assert.equal(layout.tabbed, true);
  assert.equal(layout.bodyClass, "몸통");
  assert.equal(layout.tabsInside, true);

  // 탭 없이 다시 채우면 탭 칸과 dialog-tabbed가 사라진다. footClose=false: × 가 closeId를 받고 아래 닫기 버튼이 없다. closeLabel은 아래 버튼 이름
  const second = await page.evaluate(() => {
    const { el, fillDialog } = /** @type {any} */ (window).t;
    const d = /** @type {HTMLDialogElement} */ (document.getElementById("d"));
    const parts = { title: "묻기", body: el("div"), notice: el("p", { class: "notice-slot" }), actions: [] };
    fillDialog(d, { ...parts, closeId: "ask-cancel", closeLabel: "취소" });
    const a = {
      tabbed: d.classList.contains("dialog-tabbed"),
      tabs: d.querySelectorAll(".dialog-tabs").length,
      foot: [...d.querySelectorAll(".dialog-foot > *")].map(c => `${c.id}:${c.textContent}`),
      headBtnId: d.querySelector(".dialog-head button")?.id,
    };
    fillDialog(d, { ...parts, closeId: "ask-cancel", footClose: false });
    const b = {
      foot: [...d.querySelectorAll(".dialog-foot > *")].map(c => c.tagName.toLowerCase()),
      headBtnId: d.querySelector(".dialog-head button")?.id,
    };
    return { a, b };
  });
  assert.deepEqual(second.a, { tabbed: false, tabs: 0, foot: [":", "ask-cancel:취소"], headBtnId: "" });
  assert.deepEqual(second.b, { foot: ["p"], headBtnId: "ask-cancel" });

  // 닫기 버튼(× · 아래)은 대화상자를 닫는다
  for (const selector of [".dialog-head button", "#ask-cancel"]) {
    await page.evaluate(() => /** @type {HTMLDialogElement} */ (document.getElementById("d")).showModal());
    await page.locator(`#d ${selector}`).click();
    assert.equal(
      await page.evaluate(() => /** @type {HTMLDialogElement} */ (document.getElementById("d")).open),
      false
    );
    await page.evaluate(() => {
      const { el, fillDialog } = /** @type {any} */ (window).t;
      fillDialog(document.getElementById("d"), {
        title: "t",
        body: el("div"),
        notice: el("p"),
        actions: [],
        closeId: "ask-cancel",
      });
    });
  }
  assert.deepEqual(problems, []);
});

test("fillDialog: 같은 구역의 슬라이더 값 칸은 가장 긴 data-ch에 맞춰 minWidth(ch)가 같다", async t => {
  const { page, problems } = await openFixture(t);
  const widths = await page.evaluate(() => {
    const { el, fillDialog } = /** @type {any} */ (window).t;
    const out = (/** @type {string | undefined} */ ch) => el("output", ch === undefined ? {} : { "data-ch": ch });
    const row = (/** @type {HTMLElement} */ o) => el("div", { class: "range" }, el("input", { type: "range" }), o);
    const a1 = out("3"),
      a2 = out("7"),
      a3 = out("5");
    const b1 = out("4");
    const plain = out(); // data-ch 없는 값 칸은 건드리지 않는다
    const outside = el("output", { "data-ch": "9" }); // .range 밖
    const body = el(
      "div",
      {},
      el("section", { class: "field-section" }, row(a1), row(a2), row(a3), el("div", {}, plain)),
      el("section", { class: "field-section" }, row(b1), outside),
      el("section", { class: "field-section" }) // 슬라이더 없는 구역
    );
    fillDialog(document.getElementById("d"), {
      title: "슬라이더",
      body,
      notice: el("p"),
      actions: [],
      closeId: "s-close",
    });
    return {
      a: [a1, a2, a3].map(o => o.style.minWidth),
      b: [b1.style.minWidth],
      plain: plain.style.minWidth,
      outside: outside.style.minWidth,
    };
  });
  assert.deepEqual(widths.a, ["7ch", "7ch", "7ch"], "한 구역의 값 칸은 가장 긴 7ch에 맞춘다");
  assert.deepEqual(widths.b, ["4ch"], "다른 구역은 자기 최댓값");
  assert.equal(widths.plain, "", "data-ch가 없는 칸은 그대로");
  assert.equal(widths.outside, "", ".range 밖의 칸은 그대로");
  assert.deepEqual(problems, []);
});

/** 합성 대화상자 두 개(드롭다운 둘 + 하나는 사용 불가)를 만든다. 값 변경은 window.t.changes에 쌓는다 */
const mountDropdowns = page =>
  page.evaluate(() => {
    const { el, fillDialog, dropdown } = /** @type {any} */ (window).t;
    const options = [
      { value: "a", label: "가" },
      { value: "b", label: "나" },
      { value: "c", label: "다" },
    ];
    const make = (/** @type {string} */ id, /** @type {boolean} */ disabled = false) =>
      dropdown({
        id,
        label: id,
        options,
        value: "a",
        disabled,
        onChange: (/** @type {string} */ v) => /** @type {any} */ (window).t.changes.push(`${id}=${v}`),
      });
    const first = make("first"),
      second = make("second"),
      off = make("off", true);
    /** @type {any} */ (window).t.first = first;
    fillDialog(document.getElementById("d"), {
      title: "목록",
      body: el("div", {}, first, second, off),
      notice: el("p"),
      actions: [],
      closeId: "d-close",
    });
    /** @type {HTMLDialogElement} */ (document.getElementById("d")).showModal();
  });
const state = page =>
  page.evaluate(() => ({
    lists: [...document.querySelectorAll(".select-list")].map(l => l.id),
    expanded: ["first", "second"].map(id => document.getElementById(id)?.getAttribute("aria-expanded")),
    dialogOpen: /** @type {HTMLDialogElement} */ (document.getElementById("d")).open,
    focus: document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName,
  }));

test("드롭다운: 대화상자 안에서 Esc는 목록만 닫고 포커스는 열기 버튼으로, 두 번째 Esc가 대화상자를 닫는다", async t => {
  const { page, problems } = await openFixture(t);
  await mountDropdowns(page);
  await page.locator("#first").click();
  assert.deepEqual(await state(page), {
    lists: ["first-list"],
    expanded: ["true", "false"],
    dialogOpen: true,
    focus: "first-list",
  });
  await page.keyboard.press("Escape");
  assert.deepEqual(
    await state(page),
    { lists: [], expanded: ["false", "false"], dialogOpen: true, focus: "first" },
    "목록만 닫히고 대화상자는 그대로"
  );
  // 열린 목록이 없으면 Esc는 대화상자를 닫는다(cancel 캡처 리스너가 가로채지 않는다)
  await page.keyboard.press("Escape");
  assert.equal((await state(page)).dialogOpen, false);
  assert.deepEqual(problems, []);
});

test("드롭다운: 두 번째 목록을 열면 첫 목록이 닫힌다(목록은 하나만 열림)", async t => {
  const { page, problems } = await openFixture(t);
  await mountDropdowns(page);
  await page.locator("#first").click();
  // 첫 목록이 둘째 열기 버튼을 덮을 수 있으므로 버튼의 click()으로 둘째를 연다(마우스 좌표를 쓰지 않는다)
  await page.evaluate(() => document.getElementById("second")?.click());
  const s = await state(page);
  assert.deepEqual(s.lists, ["second-list"]);
  assert.deepEqual(s.expanded, ["false", "true"]);
  // 열린 둘째 목록에서 Esc → 둘째만 닫히고 대화상자는 열려 있다
  await page.keyboard.press("Escape");
  assert.deepEqual((await state(page)).lists, []);
  assert.equal((await state(page)).dialogOpen, true);
  // 바깥(대화상자 안의 다른 곳)을 누르면 열린 목록이 닫힌다
  await page.locator("#first").click();
  await page.locator("#d .dialog-title").click();
  assert.deepEqual((await state(page)).lists, []);
  assert.deepEqual(problems, []);
});

test("드롭다운: 키보드 선택·onChange·같은 값 무시·disabled·setValue", async t => {
  const { page, problems } = await openFixture(t);
  await mountDropdowns(page);
  const changes = () => page.evaluate(() => /** @type {any} */ (window).t.changes);
  const label = id => page.locator(`#${id} .select-value`).textContent();
  // 열기 버튼에서 ArrowDown → 목록이 열리고 현재 값이 활성, 다시 ArrowDown·Enter → 다음 값을 고른다
  await page.locator("#first").focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("#first-list").count(), 1);
  assert.equal(await page.locator("#first-list").getAttribute("aria-activedescendant"), "first-opt-0");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.deepEqual(await changes(), ["first=b"]);
  assert.equal(await label("first"), "나");
  assert.equal(await page.locator("#first").getAttribute("data-value"), "b");
  assert.deepEqual(
    { ...(await state(page)), lists: await page.locator(".select-list").count() },
    { lists: 0, expanded: ["false", "false"], dialogOpen: true, focus: "first" }
  );
  // 같은 값을 다시 고르면 onChange가 불리지 않는다
  await page.locator("#first").click();
  await page.keyboard.press("Enter");
  assert.deepEqual(await changes(), ["first=b"]);
  // End → Enter로 마지막, Home으로 처음, 클릭으로도 고른다
  await page.locator("#second").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  assert.deepEqual(await changes(), ["first=b", "second=c"]);
  await page.locator("#second").click();
  await page.locator('#second-list [data-value="a"]').click();
  assert.deepEqual(await changes(), ["first=b", "second=c", "second=a"]);
  // disabled는 열리지 않는다
  await page.locator("#off").click({ force: true });
  assert.equal(await page.locator(".select-list").count(), 0);
  assert.equal(await page.locator("#off").isDisabled(), true);
  // setValue: 값·표시를 바꾸고 onChange를 부른다(없는 값은 무시)
  await page.evaluate(() => /** @type {any} */ (document.getElementById("first")).setValue("c"));
  assert.deepEqual(await changes(), ["first=b", "second=c", "second=a", "first=c"]);
  assert.equal(await label("first"), "다");
  await page.evaluate(() => /** @type {any} */ (document.getElementById("first")).setValue("zzz"));
  assert.equal((await changes()).length, 4);
  assert.deepEqual(problems, []);
});

test("드롭다운: select.js의 cancel 캡처 리스너 — 열린 목록이 있으면 기본 동작을 막고 목록만 닫고, 없으면 가로채지 않는다", async t => {
  const { page, problems } = await openFixture(t);
  await mountDropdowns(page);
  // 키보드 없이 대화상자에 실제와 같은 cancel 이벤트(취소 가능, 버블 없음)를 보낸다. 대상의 리스너가 받을 때 이미 막혔는지도 본다
  const fireCancel = () =>
    page.evaluate(() => {
      const d = /** @type {HTMLDialogElement} */ (document.getElementById("d"));
      /** @type {boolean[]} */ const atTarget = [];
      const onTarget = (/** @type {Event} */ e) => atTarget.push(e.defaultPrevented);
      d.addEventListener("cancel", onTarget);
      const ev = new Event("cancel", { cancelable: true });
      const dispatched = d.dispatchEvent(ev);
      d.removeEventListener("cancel", onTarget);
      return { prevented: ev.defaultPrevented, dispatched, atTarget };
    });
  await page.locator("#first").click();
  assert.deepEqual((await state(page)).lists, ["first-list"]);
  // 열린 목록: 캡처 단계에서 기본 동작(대화상자 닫기)을 막고, 이벤트는 대상까지 그대로 간다(전파를 끊지 않는다)
  assert.deepEqual(await fireCancel(), { prevented: true, dispatched: false, atTarget: [true] });
  assert.deepEqual(
    await state(page),
    { lists: [], expanded: ["false", "false"], dialogOpen: true, focus: "first" },
    "목록만 닫히고 포커스는 열기 버튼으로"
  );
  // 열린 목록 없음: 가로채지 않는다(기본 동작이 남아 있다)
  assert.deepEqual(await fireCancel(), { prevented: false, dispatched: true, atTarget: [false] });
  assert.deepEqual(await state(page), { lists: [], expanded: ["false", "false"], dialogOpen: true, focus: "first" });
  assert.deepEqual(problems, []);
});
