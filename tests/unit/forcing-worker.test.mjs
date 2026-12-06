import assert from "node:assert/strict";
import { test } from "node:test";
import { findNextStep } from "../../js/core/hint.js";
import { fixtureGame, forcingFixtures } from "../helpers/forcing-hints.mjs";

const ON = { simplifyForcingHints: true };
let clientId = 0;

async function clientWithWorker(t, WorkerType) {
  const originalWorker = globalThis.Worker;
  const originalDocument = globalThis.document;
  globalThis.Worker = WorkerType;
  globalThis.document = { baseURI: "http://localhost/index.html" };
  t.after(() => {
    globalThis.Worker = originalWorker;
    globalThis.document = originalDocument;
  });
  return import(`../../js/app/generate-client.js?test=${++clientId}`);
}

class MockWorker {
  static current;
  messages = [];
  failPost = false;
  terminated = false;
  constructor() {
    MockWorker.current = this;
  }
  postMessage(message) {
    this.messages.push(structuredClone(message));
    if (this.failPost) throw new Error("postMessage");
  }
  reply(id, result, error) {
    this.onmessage({ data: { id, result, error } });
  }
  terminate() {
    this.terminated = true;
  }
}

test("the Worker owns one Beta slot until its matching response, and snapshots request data synchronously", async t => {
  const { requestHint, requestQuiz } = await clientWithWorker(t, MockWorker);
  const game = fixtureGame(forcingFixtures[0]);
  const snapshot = structuredClone(game);
  const options = { ...ON };
  const first = requestHint("step", game, options);
  const concurrent = requestHint("step", game, ON);
  const digit = requestHint("digit", game, ON);
  game.puzzle.fill(0);
  game.solution.fill(0);
  game.board.fill(0);
  game.notes.fill(0);
  options.simplifyForcingHints = false;
  await Promise.resolve();
  const worker = MockWorker.current;
  const [a, b, h] = worker.messages;
  assert.deepEqual(a.args, [
    { puzzle: snapshot.puzzle, solution: snapshot.solution, board: snapshot.board, notes: snapshot.notes },
    ON,
  ]);
  assert.equal(b.task, "nextStep");
  assert.equal(b.args.length, 1);
  assert.equal(h.task, "hint");
  assert.equal(h.args.length, 1);
  worker.reply(b.id, "off");
  worker.reply(h.id, "H");
  assert.equal(await concurrent, "off");
  assert.equal(await digit, "H");
  worker.reply(-1, "unknown");
  worker.reply(b.id, "duplicate");
  const queued = requestHint("step", snapshot, ON);
  await Promise.resolve();
  const c = worker.messages.at(-1);
  assert.equal(c.args.length, 1);
  worker.reply(c.id, "queued off");
  assert.equal(await queued, "queued off");
  worker.reply(a.id, "simplified");
  assert.equal(await first, "simplified");

  const failed = requestHint("step", snapshot, ON);
  await Promise.resolve();
  const d = worker.messages.at(-1);
  assert.deepEqual(d.args[1], ON);
  worker.reply(d.id, null, "Invalid original forcing proof");
  await assert.rejects(failed, /Invalid original forcing proof/);

  const next = requestHint("step", snapshot, ON);
  const quiz = requestQuiz({ technique: "naked-single", seed: 2 }, 1);
  await Promise.resolve();
  const [e, q] = worker.messages.slice(-2);
  assert.deepEqual(e.args[1], ON);
  assert.equal(q.task, "quiz");
  worker.reply(d.id, null, "duplicate");
  const stillBusy = requestHint("step", snapshot, ON);
  await Promise.resolve();
  const busy = worker.messages.at(-1);
  assert.equal(busy.args.length, 1);
  worker.reply(e.id, "new");
  worker.reply(q.id, "quiz");
  worker.reply(busy.id, "busy");
  assert.deepEqual(await Promise.all([next, quiz, stillBusy]), ["new", "quiz", "busy"]);
});

test("constructor, postMessage and runtime failures fall back once with simplification disabled", async t => {
  const fixture = forcingFixtures.find(f => f.step.forcing && f.fullFrames === 11);
  const game = fixtureGame(fixture);
  const original = findNextStep(game);
  assert.notDeepEqual(original, findNextStep(game, ON));

  await t.test("Worker unsupported", async t => {
    const { requestHint } = await clientWithWorker(t, undefined);
    assert.deepEqual(await requestHint("step", game, ON), original);
  });
  await t.test("Worker constructor failure", async t => {
    const { requestHint } = await clientWithWorker(
      t,
      class {
        constructor() {
          throw new Error("startup");
        }
      }
    );
    assert.deepEqual(await requestHint("step", game, ON), original);
  });
  await t.test("failed post releases its slot, stale replies cannot release the next slot", async t => {
    const { requestHint } = await clientWithWorker(t, MockWorker);
    const first = requestHint("step", game, ON);
    const w = MockWorker.current;
    w.failPost = true;
    await Promise.resolve();
    const failed = w.messages[0];
    w.failPost = false;
    const second = requestHint("step", game, ON);
    await Promise.resolve();
    const sent = w.messages[1];
    assert.deepEqual(sent.args[1], ON);
    w.reply(failed.id, "late");
    const queued = requestHint("step", game, ON);
    await Promise.resolve();
    const busy = w.messages[2];
    assert.equal(busy.args.length, 1);
    w.reply(sent.id, "second");
    w.reply(busy.id, "queued");
    assert.deepEqual(await Promise.all([first, second, queued]), [original, "second", "queued"]);
  });
  await t.test("onerror cleans up all requests, stale replies are ignored", async t => {
    const { requestHint } = await clientWithWorker(t, MockWorker);
    const first = requestHint("step", game, ON);
    const second = requestHint("step", game, ON);
    await Promise.resolve();
    const w = MockWorker.current;
    const [a, b] = w.messages;
    assert.deepEqual(a.args[1], ON);
    assert.equal(b.args.length, 1);
    const event = new Event("error", { cancelable: true });
    w.onerror(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(w.terminated, true);
    w.reply(a.id, "late");
    w.reply(b.id, "late");
    assert.deepEqual(await Promise.all([first, second, requestHint("step", game, ON)]), [original, original, original]);
    assert.equal(w.messages.length, 2, "existing no-restart policy");
  });
});
