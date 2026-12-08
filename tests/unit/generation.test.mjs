// 생성 취소 상태(js/app/generation.js): 표시(token)와 요청 취소(AbortController)의 소유 계약.
// 늦게 온 결과를 버리는 규칙(wanted)과 취소 신호가 같은 순간에 바뀐다는 것, 취소가 이어진 다음 판의 신호를 건드리지 않는다는 것을 고정한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGeneration } from "../../js/app/generation.js";
import { isAbort, requestPuzzle } from "../../js/app/generate-client.js";

test("begin은 새 표시와 취소할 수 있는 신호를 만들고, 만들고 있지 않으면 신호가 없다", () => {
  const gen = createGeneration();
  assert.equal(gen.signal(), undefined);
  assert.equal(gen.token(), 0);
  const token = gen.begin();
  assert.equal(token, 1);
  assert.equal(gen.wanted(token), true);
  assert.equal(gen.signal()?.aborted, false);
});

test("next(다른 판·메뉴): 만들던 요청을 취소하고 표시를 늘려 늦은 결과를 버리게 한다", () => {
  const gen = createGeneration();
  const token = gen.begin();
  const signal = gen.signal();
  const after = gen.next();
  assert.equal(signal?.aborted, true);
  assert.equal(gen.wanted(token), false, "잡아 둔 표시는 더 쓸모 없다");
  assert.equal(gen.wanted(after), true);
  assert.equal(gen.signal(), undefined, "취소한 뒤에는 만들고 있는 요청이 없다");
});

test("begin 두 번(새 판 위에 새 판): 앞 신호만 취소되고 뒤 신호는 살아 있다", () => {
  const gen = createGeneration();
  const first = gen.begin();
  const firstSignal = gen.signal();
  const second = gen.begin();
  assert.equal(firstSignal?.aborted, true);
  assert.equal(gen.signal()?.aborted, false);
  assert.equal(gen.wanted(first), false);
  assert.equal(gen.wanted(second), true);
});

test("token은 읽기만이다: 잡은 뒤 next 없이는 계속 쓸모 있고, 신호는 건드리지 않는다", () => {
  const gen = createGeneration();
  gen.begin();
  const signal = gen.signal();
  const held = gen.token();
  assert.equal(gen.wanted(held), true);
  assert.equal(signal?.aborted, false);
  gen.next();
  assert.equal(gen.wanted(held), false);
});

test("취소된 생성 요청은 AbortError(isAbort)로 끝난다 — 실패 알림으로 넘기지 않는 분기의 근거", async () => {
  const gen = createGeneration();
  gen.begin();
  const pending = requestPuzzle(11, "easy", gen.signal());
  gen.next();
  await assert.rejects(pending, err => isAbort(err));
});
