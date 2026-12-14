// SAVE-01D4 CP-a: 시작 인계 모듈은 한 문서에서 한 번만 소비된다. 공개 문서(맡긴 사람 없음)는 null → 기존 localStorage 경로,
// 비공개 문서(expectStartup 뒤)는 맡긴 결과만 받고, 인계 없음·취소·중복 소비·늦은 맡기기는 예외로 멈춘다(공개 경로로 떨어지지 않는다).
// 모듈 상태가 문서 하나를 뜻하므로 경우마다 새 모듈 인스턴스(query로 다른 URL)를 쓴다.
import { test } from "node:test";
import assert from "node:assert/strict";

let n = 0;
/** @returns {Promise<typeof import("../../js/app/startup-handoff.js")>} */
const fresh = () => import(`../../js/app/startup-handoff.js?doc=${++n}`);
const startup = /** @type {any} */ ({ kind: "legacy", store: { kind: "legacy" }, recovery: () => async () => ({}) });

test("공개 문서: 아무도 맡기지 않으면 null(기존 경로). 두 번째 소비는 예외", async () => {
  const h = await fresh();
  assert.equal(h.takeStartup(), null);
  assert.throws(() => h.takeStartup(), /nothing to take/);
});

test("비공개 문서: 맡긴 결과를 그대로(같은 객체) 한 번만 넘긴다", async () => {
  const h = await fresh();
  h.expectStartup();
  h.handStartup(startup);
  assert.equal(h.takeStartup(), startup);
  assert.throws(() => h.takeStartup(), /nothing to take \(closed\)/);
});

test("비공개 문서: 맡기기 전에 꺼내면(인계 실패·조립 순서 오류) 공개 null로 바뀌지 않고 예외", async () => {
  const h = await fresh();
  h.expectStartup();
  assert.throws(() => h.takeStartup(), /nothing to take \(waiting\)/);
  // 그 뒤의 늦은 맡기기도 받지 않는다
  assert.throws(() => h.handStartup(startup), /cannot hand over \(closed\)/);
});

test("취소(pagehide) 뒤에는 맡겼던 결과도 넘기지 않고, 늦은 맡기기도 거절한다", async () => {
  const ready = await fresh();
  ready.expectStartup();
  ready.handStartup(startup);
  ready.cancelStartup();
  assert.throws(() => ready.takeStartup(), /nothing to take \(closed\)/);

  const waiting = await fresh();
  waiting.expectStartup();
  waiting.cancelStartup();
  assert.throws(() => waiting.handStartup(startup), /cannot hand over \(closed\)/);
  assert.throws(() => waiting.takeStartup(), /nothing to take/);
});

test("중복 시작·중복 맡기기는 거절한다. 공개 문서의 취소는 아무것도 바꾸지 않는다", async () => {
  const h = await fresh();
  h.expectStartup();
  assert.throws(() => h.expectStartup(), /already expected/);
  h.handStartup(startup);
  assert.throws(() => h.handStartup(startup), /cannot hand over \(ready\)/);

  const pub = await fresh();
  pub.cancelStartup();
  assert.equal(pub.takeStartup(), null);
});
