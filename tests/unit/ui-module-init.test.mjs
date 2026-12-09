// UI 기초 모듈(dom·components·select·dialog-layout)의 초기화 계약(AICO-07B). 모듈마다 **새 프로세스(새 realm)**에서 가능한 첫 import 순서로 불러
// 순환이 없어도 평가 순서에 기대는 곳이 없는지, select.js의 모듈 상태(current)와 `cancel` 캡처 리스너가 한 번만 만들어지는지,
// `document`가 없는 환경에서도 불러와지는지 본다. 동작(Esc·포커스·목록 하나만 열림)은 browser/dialog-layout이 실제 Chromium으로 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

const UI = pathToFileURL(path.resolve(import.meta.dirname, "../../js/ui")).href;
const MODULES = ["dom", "components", "select", "dialog-layout"];

const permutations = a =>
  a.length <= 1 ? [a] : a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));

/**
 * @param {string[]} order 불러올 순서
 * @param {boolean} withDocument 가짜 document(addEventListener 기록)를 둘지
 * @returns {{ errors: string[], listeners: { type: string, capture: boolean }[], exports: Record<string, string[]>, identity: boolean | null }}
 */
const load = (order, withDocument) => {
  const code = `
    const listeners = [];
    if (${withDocument}) globalThis.document = { addEventListener: (type, fn, opts) => listeners.push({ type, capture: opts === true || opts?.capture === true }), removeEventListener() {} };
    const mods = {}, errors = [];
    for (const n of ${JSON.stringify(order)}) {
      try { mods[n] = await import(${JSON.stringify(UI)} + "/" + n + ".js"); } catch (e) { errors.push(n + ": " + e.message); }
    }
    const exports = Object.fromEntries(Object.entries(mods).map(([n, m]) => [n, Object.entries(m).map(([k, v]) => k + ":" + typeof v).sort()]));
    const identity = mods.components && mods.select ? mods.components.dropdown === mods.select.dropdown : null;
    console.log(JSON.stringify({ errors, listeners, exports, identity }));`;
  return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }));
};

test("dom.js는 컴포넌트를 가져오지 않고 fillDialog는 dialog-layout.js에만 있다", () => {
  const r = load(["dom"], true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.exports.dom, [
    "byId:function",
    "el:function",
    "fieldRow:function",
    "focusKey:function",
    "restoreFocus:function",
  ]);
  assert.equal(r.listeners.length, 0, "dom.js만 불러오면 select.js도 평가되지 않는다");
  assert.deepEqual(load(["dialog-layout"], true).exports["dialog-layout"], ["fillDialog:function"]);
});

test("네 모듈을 가능한 24가지 순서로 불러도 오류 없이 같은 공개 API가 나오고 cancel 리스너는 캡처 하나뿐이다", () => {
  const first = load(MODULES, true).exports;
  for (const order of permutations(MODULES)) {
    const r = load(order, true);
    assert.deepEqual(r.errors, [], order.join(" > "));
    assert.deepEqual(r.exports, first, order.join(" > "));
    assert.equal(r.identity, true, "components.dropdown === select.dropdown");
    assert.deepEqual(
      r.listeners,
      [{ type: "cancel", capture: true }],
      `${order.join(" > ")}: select.js는 한 번만 평가된다`
    );
  }
  assert.ok(
    first.components.includes("button:function") &&
      first.components.includes("iconButton:function") &&
      first.components.includes("dropdown:function")
  );
  assert.ok(first.select.includes("splitOption:function") && first.select.includes("dropdown:function"));
});

test("select.js를 거치는 첫 import마다(컴포넌트·대화상자 틀) 리스너가 목록이 열리기 전에 한 번 등록된다", () => {
  for (const first of ["components", "select", "dialog-layout"])
    assert.deepEqual(load([first], true).listeners, [{ type: "cancel", capture: true }], first);
});

test("document가 없는 환경(Node)에서도 네 모듈을 불러올 수 있다", () => {
  for (const order of [MODULES, [...MODULES].reverse()]) {
    const r = load(order, false);
    assert.deepEqual(r.errors, [], order.join(" > "));
    assert.equal(r.identity, true);
    assert.deepEqual(r.listeners, []);
  }
});
