// S05(4-6) 생성 요청 취소: 가짜 Worker로 줄·취소·Worker 끝내기·늦은 메시지·실패 시 이 자리 생성을 본다.
// 이 파일의 테스트는 차례로 돈다(모듈의 Worker 상태를 이어 쓴다). 마지막 테스트가 Worker를 "고장"으로 만든다
import { test } from "node:test";
import assert from "node:assert/strict";

class FakeWorker {
  /** @type {FakeWorker[]} */
  static all = [];
  constructor(url) {
    this.url = String(url);
    /** @type {any[]} */
    this.sent = [];
    this.terminated = false;
    this.onmessage = null;
    this.onerror = null;
    FakeWorker.all.push(this);
  }
  postMessage(message) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  reply(id, result) {
    this.onmessage?.({ data: { id, result } });
  }
  crash() {
    this.onerror?.({ preventDefault() {} });
  }
}
globalThis.Worker = FakeWorker;
globalThis.__SUDOKU_BUNDLED__ = true;
globalThis.__SUDOKU_GENERATOR__ = "/* worker source */";

const { isAbort, requestPuzzle, requestPractice, requestHint } = await import("../../js/app/generate-client.js");
const last = () => FakeWorker.all.at(-1);
const settled = async promise => {
  try {
    return { value: await promise };
  } catch (error) {
    return { error };
  }
};
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test("요청은 Worker에 하나씩 보내고, 답이 오면 다음 것을 보낸다(한 파일 배포본은 같은 Blob URL을 다시 쓴다)", async () => {
  const a = requestPuzzle(1, "easy");
  const b = requestPuzzle(2, "easy");
  const w = last();
  assert.equal(FakeWorker.all.length, 1);
  assert.match(w.url, /^blob:/);
  assert.deepEqual(
    w.sent.map(m => m.args),
    [[1, "easy"]]
  );
  w.reply(w.sent[0].id, "A");
  assert.equal(await a, "A");
  assert.deepEqual(
    w.sent.map(m => m.args),
    [
      [1, "easy"],
      [2, "easy"],
    ]
  );
  w.reply(w.sent[1].id, "B");
  assert.equal(await b, "B");
});

test("기다리는 요청을 취소하면 줄에서 빠지고 Worker는 그대로다(AbortError, 실패가 아니다)", async () => {
  const w = last();
  const running = requestPuzzle(3, "easy");
  const stop = new AbortController();
  const queued = requestPractice("pointing", 9, stop.signal);
  stop.abort();
  const out = await settled(queued);
  assert.equal(isAbort(out.error), true);
  assert.equal(w.terminated, false);
  w.reply(w.sent.at(-1).id, "C");
  assert.equal(await running, "C");
  await tick();
  assert.equal(
    w.sent.some(m => m.task === "practice"),
    false,
    "취소한 요청은 보내지 않았다"
  );
  // 이미 취소된 신호로 부르면 바로 끝난다
  assert.equal(isAbort((await settled(requestPuzzle(4, "easy", AbortSignal.abort()))).error), true);
  assert.equal(isAbort(new Error("x")), false);
});

test("계산 중인 요청을 취소하면 Worker를 끝내고, 다음 요청은 새 Worker가 바로 받는다 — 끝낸 Worker의 늦은 답은 버린다", async () => {
  const old = last();
  const stop = new AbortController();
  const slow = requestPuzzle(5, "master", stop.signal);
  const next = requestPuzzle(6, "easy");
  assert.equal(old.sent.at(-1).args[0], 5);
  stop.abort();
  assert.equal(isAbort((await settled(slow)).error), true);
  assert.equal(old.terminated, true);
  const fresh = last();
  assert.notEqual(fresh, old);
  assert.equal(fresh.url, old.url, "같은 Blob URL");
  assert.deepEqual(fresh.sent[0].args, [6, "easy"], "앞 계산을 기다리지 않는다");
  // 끝낸 Worker가 늦게 보낸 답(같은 번호여도)은 새 요청을 끝내지 않는다
  old.reply(fresh.sent[0].id, "stale");
  old.reply(old.sent.at(-1).id, "stale");
  fresh.reply(fresh.sent[0].id, "D");
  assert.equal(await next, "D");
  // 끝난 요청을 다시 취소해도(중복 취소) 아무 일 없다
  stop.abort();
});

test("대기 중인 힌트도 요청 당시 숫자와 후보를 Worker에 넘긴다", async () => {
  const first = requestPuzzle(7, "easy");
  const w = last();
  const game = { board: [0], notes: [4], noteDefined: [1] };
  const hint = requestHint("step", game);
  game.board[0] = 3;
  game.notes[0] = 0;
  game.noteDefined[0] = 0;
  w.reply(w.sent.at(-1).id, "ready");
  await first;
  const message = w.sent.at(-1);
  assert.deepEqual(
    message.args.map(({ board, notes, noteDefined }) => [board, notes, noteDefined]),
    [[[0], [4], [1]]]
  );
  w.reply(message.id, null);
  await hint;
});

test("고른 칸 힌트는 cellHint 작업에 판과 칸을 넘긴다", async () => {
  const hint = requestHint("cell", { board: [0], notes: [4], noteDefined: [1] }, undefined, 40);
  const w = last();
  const message = w.sent.at(-1);
  assert.equal(message.task, "cellHint");
  assert.equal(message.args[1], 40);
  assert.deepEqual(message.args[0].board, [0]);
  w.reply(message.id, null);
  await hint;
});

test("Worker 오류(실제 실패)는 하던 요청을 이 자리에서 만들고, 그 뒤에도 이 자리에서 — 취소한 요청은 넘기지 않는다", async () => {
  const w = last();
  const failing = requestPuzzle(7, "easy");
  const stop = new AbortController();
  const queued = settled(requestPuzzle(8, "easy", stop.signal));
  w.crash();
  stop.abort();
  const made = await failing;
  assert.equal(made.puzzle.length, 81, "이 자리에서 만든 퍼즐");
  assert.equal(isAbort((await queued).error), true);
  const before = FakeWorker.all.length;
  const here = await requestPuzzle(9, "easy");
  assert.equal(here.puzzle.length, 81);
  assert.equal(FakeWorker.all.length, before, "고장 뒤에는 Worker를 다시 띄우지 않는다");
  // 이 자리 생성도 시작 전이면 취소된다
  const stopHere = new AbortController();
  const pending = requestPuzzle(10, "easy", stopHere.signal);
  stopHere.abort();
  assert.equal(isAbort((await settled(pending)).error), true);
});

test("Worker에 메시지를 보낼 수 없을 때 다음 요청도 멈추지 않는다", async () => {
  const isolated = await import("../../js/app/generate-client.js?post-fault");
  const original = FakeWorker.prototype.postMessage;
  FakeWorker.prototype.postMessage = () => {
    throw new Error("post failed");
  };
  try {
    const results = await Promise.all([isolated.requestPuzzle(17, "easy"), isolated.requestPuzzle(18, "easy")]);
    assert.deepEqual(
      results.map(g => g.puzzle.length),
      [81, 81]
    );
    assert.equal(last().terminated, true);
  } finally {
    FakeWorker.prototype.postMessage = original;
  }
});
