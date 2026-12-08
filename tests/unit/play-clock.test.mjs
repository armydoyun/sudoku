// 풀이 시계 화면 연결(js/ui/play-clock.js): app/clock 위에서 "지금 판에 시간을 모으는 일"과 250ms HUD 갱신의 소유 계약.
// 멈춘 이유 자체(겹침·중복 재개)는 unit/progress의 "풀이 시계" 시험이 고정하고, 여기는 판·편집·ticker와 이어지는 부분만 본다
import { test as nodeTest, mock } from "node:test";
import assert from "node:assert/strict";
import { createPlayClock } from "../../js/ui/play-clock.js";

/** 모든 시험을 가짜 타이머 안에서 돌린다(실제 ticker가 남아 프로세스가 끝나지 않는 것을 막는다) */
const test = (/** @type {string} */ name, /** @type {() => void} */ fn) =>
  nodeTest(name, () => {
    mock.timers.enable({ apis: ["setInterval"] });
    try {
      fn();
    } finally {
      mock.timers.reset();
    }
  });

/** 가짜 시각·판·HUD로 시계를 만든다 */
const setup = () => {
  const state = { t: 0, game: /** @type {{ elapsed: number } | null} */ ({ elapsed: 0 }), editing: false };
  const timeEl = { textContent: "" };
  const clock = createPlayClock({ game: () => state.game, editing: () => state.editing, timeEl, now: () => state.t });
  return { state, timeEl, clock };
};

test("hold는 흐르던 시간을 지금 판의 elapsed에 모으고, release는 모으지 않는다(persist의 bank만 따로 모은다)", () => {
  const { state, clock } = setup();
  clock.release("idle");
  state.t += 10_000;
  assert.equal(clock.elapsed(), 10_000, "모으기 전에도 보이는 시간은 누적+흐른 몫");
  clock.hold("dialog");
  assert.equal(state.game?.elapsed, 10_000);
  state.t += 20_000;
  clock.release("dialog");
  assert.equal(state.game?.elapsed, 10_000, "멈춘 동안은 세지 않고, 푸는 것은 모으지 않는다");
  state.t += 5_000;
  clock.bank();
  assert.equal(state.game?.elapsed, 15_000);
  assert.equal(clock.running, true, "bank는 흐름을 멈추지 않는다");
  clock.bank();
  assert.equal(state.game?.elapsed, 15_000, "꺼낸 시간은 다시 더하지 않는다");
});

test("편집 판과 판이 없을 때의 시간은 판에 더하지 않고 버린다", () => {
  const { state, clock } = setup();
  clock.release("idle");
  state.editing = true;
  state.t += 7_000;
  clock.stop();
  assert.equal(state.game?.elapsed, 0, "편집 판은 시간을 세지 않는다");
  state.editing = false;
  clock.release("idle");
  state.game = null;
  state.t += 3_000;
  assert.equal(clock.elapsed(), 0, "판이 없으면 0");
  clock.stop();
  state.game = { elapsed: 100 };
  clock.release("idle");
  state.t += 1_000;
  assert.equal(clock.elapsed(), 1_100, "판이 없던 동안의 시간이 새 판에 섞이지 않는다");
});

test("ticker는 흐를 때만 250ms마다 HUD를 갱신하고, 하나만 돌며, 멈추면 끝난다", () => {
  {
    const { state, timeEl, clock } = setup();
    clock.release("idle");
    clock.release("idle");
    state.t += 61_000;
    mock.timers.tick(249);
    assert.equal(timeEl.textContent, "", "250ms 전에는 갱신하지 않는다");
    mock.timers.tick(1);
    assert.equal(timeEl.textContent, "01:01");
    clock.release("pause");
    state.t += 1_000;
    mock.timers.tick(250);
    assert.equal(timeEl.textContent, "01:02", "이미 도는 ticker가 있으면 새로 만들지 않는다(250ms에 한 번)");
    clock.hold("pause");
    timeEl.textContent = "";
    state.t += 5_000;
    mock.timers.tick(1_000);
    assert.equal(timeEl.textContent, "", "멈추면 갱신하지 않는다");
    clock.release("pause");
    state.t += 1_000;
    mock.timers.tick(250);
    assert.equal(timeEl.textContent, "01:03", "다시 흐르면 다시 갱신한다");
  }
});

test("covered는 관리 창·인쇄만 본다: 일시정지·숨김·idle은 가리지 않고, 이유는 따로 풀린다", () => {
  const { clock } = setup();
  clock.release("idle");
  assert.equal(clock.covered(), false);
  clock.hold("pause");
  clock.hold("hidden");
  assert.equal(clock.covered(), false);
  clock.hold("dialog");
  assert.equal(clock.covered(), true);
  clock.hold("print");
  clock.release("dialog");
  assert.equal(clock.covered(), true, "인쇄가 남아 있으면 가린 채");
  clock.release("print");
  assert.equal(clock.covered(), false);
  assert.equal(clock.holds("pause"), true);
  assert.equal(clock.running, false, "일시정지·숨김은 창을 닫아도 풀리지 않는다");
});

test("ticker 중복 검출(04A 후속): HUD 갱신 횟수를 세어 흐르는 동안 250ms에 정확히 한 번, 멈추면 0번", () => {
  const state = { t: 0, game: { elapsed: 0 }, editing: false };
  let writes = 0;
  let text = "";
  /** HUD 칸에 쓴 횟수를 세는 가짜 칸 */
  const timeEl = {
    get textContent() {
      return text;
    },
    set textContent(v) {
      writes += 1;
      text = v ?? "";
    },
  };
  const clock = createPlayClock({ game: () => state.game, editing: () => state.editing, timeEl, now: () => state.t });
  // 흐르는 중에 다시 풀기(중복 release)·다른 이유를 넣고 빼기를 섞어도 ticker는 하나여야 한다
  clock.release("idle");
  clock.release("idle");
  clock.release("pause");
  clock.hold("dialog");
  clock.release("dialog");
  clock.release("dialog");
  writes = 0;
  mock.timers.tick(1_000);
  assert.equal(writes, 4, "1초에 네 번(250ms마다 한 번) — ticker가 둘이면 여덟 번");
  clock.hold("pause");
  clock.hold("hidden");
  writes = 0;
  mock.timers.tick(2_000);
  assert.equal(writes, 0, "멈춘 동안 남은 ticker가 없다");
  clock.release("pause");
  mock.timers.tick(1_000);
  assert.equal(writes, 0, "다른 이유(hidden)가 남아 있으면 그대로 멈춰 있다");
  clock.release("hidden");
  mock.timers.tick(1_000);
  assert.equal(writes, 4, "다시 흐르면 하나만 다시 돈다");
  clock.stop();
  clock.stop();
  writes = 0;
  mock.timers.tick(1_000);
  assert.equal(writes, 0);
});
