// 풀이 도구 명령(js/ui/play-tools.js, AICO-04E E3): 창을 연 판에 대한 "닫기 → Game 변경 → 저장 → 안내 → render"의 순서와 실패 보존.
// 창을 짜는 일(버튼·글·구역)과 confirmButton의 두 번 확인은 browser/play-render·play·convenience·learning이 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place, toggleNote, undo, paintCells, serializeGame } from "../../js/core/game.js";
import { createToolCommands } from "../../js/ui/play-tools.js";

/** @typedef {Parameters<typeof createToolCommands>[0]} Options */

/** 호출 기록이 남는 가짜 연결 @param {Partial<Options>} [over] */
const setup = (over = {}) => {
  const g = createGame(4242, "medium");
  /** @type {string[]} */
  const log = [];
  /** @type {Partial<Record<"restart" | "other" | "archive" | "discard", boolean>>} */
  const ok = { restart: true, other: true, archive: true, discard: true };
  /** @type {{ favorite: "ok" | "full" | "failed", copy: boolean, auto: boolean, practice: boolean }} */
  const world = { favorite: "ok", copy: true, auto: false, practice: false };
  const manage = Object.fromEntries(
    ["restart", "other", "archive", "discard"].map(name => [
      name,
      async (/** @type {import("../../js/core/game.js").Game} */ game) => {
        log.push(`manage.${name}${game === g ? "" : "(다른 판)"}`);
        await null;
        return ok[/** @type {keyof typeof ok} */ (name)];
      },
    ])
  );
  const tools = createToolCommands({
    g,
    close: () => log.push("close"),
    save: game => log.push(`save${game === g ? "" : "(다른 판)"}`),
    say: text => log.push(`say:${text}`),
    render: () => log.push("render"),
    announce: text => log.push(`announce:${text}`),
    fill: only => log.push(`fill:${only}`),
    hintCell: (_game, cell) => log.push(`hintCell:${cell}`),
    autoCandidates: () => world.auto,
    setAutoCandidates: on => log.push(`auto:${on}`),
    copy: async text => {
      log.push(`copy:${text.length}`);
      return world.copy;
    },
    practicing: () => world.practice,
    begin: () => log.push("begin"),
    manage: /** @type {Options["manage"]} */ (manage),
    setFavorite: async (_game, on) => {
      log.push(`favorite:${on}`);
      await null;
      return world.favorite;
    },
    ...over,
  });
  return { g, log, ok, world, tools };
};
const empties = (/** @type {import("../../js/core/game.js").Game} */ g) => g.puzzle.flatMap((d, i) => (d ? [] : [i]));

test("후보 다시 계산·메모 해제: 닫기 → 변경 → 저장 → 안내 → render, 바뀐 것이 없으면 닫기만", () => {
  const { g, log, world, tools } = setup();
  const [a] = empties(g);
  toggleNote(g, a, g.solution[a]);
  tools.recalculate([a]);
  assert.deepEqual(log, ["close", "save", "say:선택한 칸의 후보를 다시 계산했어요.", "render"]);
  log.length = 0;
  tools.recalculate([]);
  assert.deepEqual(log, ["close"], "바꿀 칸이 없으면 저장도 안내도 없다");
  log.length = 0;
  toggleNote(g, a, g.solution[a]);
  tools.release([a]);
  assert.deepEqual(log, [
    "close",
    "save",
    "say:선택한 칸의 메모를 해제했어요. 자동 후보 보기를 켜면 가능한 후보가 보여요.",
    "render",
  ]);
  assert.equal(g.noteDefined[a], 0);
  // 자동 후보가 켜져 있으면 안내가 다르다
  log.length = 0;
  world.auto = true;
  toggleNote(g, a, g.solution[a]);
  tools.release([a]);
  assert.equal(log[2], "say:선택한 칸의 메모를 해제했어요. 자동 후보가 다시 보여요.");
  log.length = 0;
  tools.release([a]);
  assert.deepEqual(log, ["close"]);
});

test("체크포인트: 저장은 판에 쓴 뒤 저장 → 닫기 → 안내, 돌아가기는 되돌리기 한 번으로 복원 전 상태", () => {
  const { g, log, tools } = setup();
  const [a, b] = empties(g);
  tools.checkpoint();
  assert.deepEqual(log, ["save", "close", "announce:체크포인트를 저장했어요"], "저장 뒤에 닫는다");
  assert.ok(g.checkpoint);
  place(g, a, g.solution[a]);
  const marked = serializeGame(g);
  log.length = 0;
  tools.restore();
  assert.deepEqual(log, [
    "close",
    "save",
    "say:체크포인트로 돌아왔어요. 되돌리기로 복원 전 상태로 돌아갈 수 있어요.",
    "render",
  ]);
  assert.equal(g.board[a], 0);
  assert.notEqual(JSON.stringify(serializeGame(g)), JSON.stringify(marked));
  undo(g);
  assert.equal(g.board[a], g.solution[a], "되돌리기 한 번으로 복원 전");
  // 교체
  place(g, b, g.solution[b]);
  tools.checkpoint();
  assert.equal(g.checkpoint?.board[b], g.solution[b]);
  // 체크포인트가 없으면 돌아갈 것이 없다
  const none = setup();
  none.tools.restore();
  assert.deepEqual(none.log, ["close"]);
});

test("한꺼번에 지우기: 색·메모를 지우고 되돌리기 한 번으로 돌아오며, 지울 것이 없으면 닫기만", () => {
  const { g, log, tools } = setup();
  const [a] = empties(g);
  tools.clearColors();
  assert.deepEqual(log, ["close"], "색이 없으면 닫기만");
  log.length = 0;
  tools.clearNotes();
  undo(g);
  log.length = 0;
  paintCells(g, [a], 2, a);
  tools.clearColors();
  assert.deepEqual(log, [
    "close",
    "save",
    "say:모든 색칠을 지웠어요. 숫자와 메모는 그대로예요. 되돌리기로 돌아갈 수 있어요.",
    "render",
  ]);
  assert.equal(g.colors[a], 0);
  undo(g);
  assert.equal(g.colors[a], 2);
  log.length = 0;
  toggleNote(g, a, g.solution[a]);
  tools.clearNotes();
  assert.deepEqual(log, [
    "close",
    "save",
    "say:모든 메모를 지웠어요. 자동 후보도 비워 둬요. 되돌리기로 돌아갈 수 있어요.",
    "render",
  ]);
  undo(g);
  assert.ok(g.notes[a] !== 0, "되돌리기 한 번으로 메모가 돌아온다");
  // 이미 모두 비운 판에서는 바뀐 것이 없다
  tools.clearNotes();
  log.length = 0;
  tools.clearNotes();
  assert.deepEqual(log, ["close"]);
});

test("저장 쪽이 던져도 진행 중인 판은 바뀐 채 그대로고, 그 뒤 안내·render는 하지 않는다", () => {
  const { g, log, tools } = setup({
    save: () => {
      throw new Error("저장 거절");
    },
  });
  const [a] = empties(g);
  paintCells(g, [a], 1, a);
  assert.throws(() => tools.clearColors(), /저장 거절/);
  assert.equal(g.colors[a], 0, "판은 이미 바뀌었다(메모리)");
  assert.deepEqual(log, ["close"], "창은 이미 닫혔다");
  place(g, a, g.solution[a]);
  assert.throws(() => tools.checkpoint(), /저장 거절/);
  assert.ok(g.checkpoint, "체크포인트는 판에 이미 적혔다");
  assert.deepEqual(log, ["close"], "체크포인트는 저장 뒤에 닫으므로 저장이 던지면 닫지 않는다(원래 순서)");
  assert.equal(g.board[a], g.solution[a], "진행은 그대로");
});

test("메모 해제: 자동 후보 설정은 저장한 뒤에 읽는다(04E 이전 openTools 순서, 04F)", () => {
  /** @type {string[]} */
  const reads = [];
  const { g, log, tools } = setup({
    autoCandidates: () => {
      reads.push(`read:auto 뒤 ${log.at(-1)}`);
      log.push("read:auto");
      return true;
    },
  });
  const [a] = empties(g);
  toggleNote(g, a, g.solution[a]);
  tools.release([a]);
  assert.deepEqual(log, [
    "close",
    "save",
    "read:auto",
    "say:선택한 칸의 메모를 해제했어요. 자동 후보가 다시 보여요.",
    "render",
  ]);
  assert.deepEqual(reads, ["read:auto 뒤 save"]);
  // 저장이 던지면 설정을 읽지도 안내하지도 않는다(원래와 같다)
  reads.length = 0;
  const thrown = setup({
    save: () => {
      throw new Error("저장 거절");
    },
    autoCandidates: () => {
      reads.push("read:auto");
      return false;
    },
  });
  const [b] = empties(thrown.g);
  toggleNote(thrown.g, b, thrown.g.solution[b]);
  assert.throws(() => thrown.tools.release([b]), /저장 거절/);
  assert.deepEqual(thrown.log, ["close"]);
  assert.deepEqual(reads, []);
});

test("명령은 창을 연 그 판에만 한다", () => {
  const { g, tools } = setup();
  const other = createGame(31, "easy");
  const [a] = empties(g);
  paintCells(other, [empties(other)[0]], 1);
  paintCells(g, [a], 1, a);
  tools.clearColors();
  assert.equal(g.colors[a], 0);
  assert.ok(other.colors.some(Boolean), "다른 판은 그대로");
});

test("복사: 글자 수·결과 안내, 막히면 직접 복사하라고 알린다", async () => {
  const { g, log, world, tools } = setup();
  const done = await tools.copy(g.puzzle);
  assert.deepEqual(done, { text: g.puzzle.join(""), ok: true, notice: "복사했어요. 0은 빈칸이에요." });
  assert.equal(done.text.length, 81);
  world.copy = false;
  const blocked = await tools.copy(g.board);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.notice, "복사하지 못했어요. 글 칸의 81자리를 직접 복사해 주세요.");
  assert.deepEqual(log, ["copy:81", "copy:81"], "창은 닫지 않는다");
});

test("후보 채우기·자동 후보: 채우기는 닫고 부르며, 자동 후보는 설정을 바꾸고 다시 그린다", () => {
  const { log, tools } = setup();
  tools.fill(true);
  tools.fill(false);
  tools.automatic(true);
  assert.deepEqual(log, ["close", "fill:true", "close", "fill:false", "auto:true", "render"]);
});

test("이 판 관리: 닫고 실행하며, 성공하면 조용히(처음부터는 시작·안내), 실패하면 창을 닫고 판은 그대로", async () => {
  const { log, ok, world, tools } = setup();
  const sync = tools.restart();
  assert.deepEqual(log, ["close", "manage.restart"], "창은 기다리기 전에 닫는다");
  await sync;
  assert.deepEqual(log, ["close", "manage.restart", "begin", "announce:같은 판을 처음부터 다시 풀어요"]);
  log.length = 0;
  world.practice = true;
  await tools.restart();
  assert.equal(log.at(-1), "announce:이 연습을 처음부터 다시 해요");
  // 실패: 새 시도를 시작하지 않는다
  log.length = 0;
  ok.restart = false;
  await tools.restart();
  assert.deepEqual(log, [
    "close",
    "manage.restart",
    "close",
    "say:처음부터 다시 풀지 못했어요. 지금 판은 그대로예요.",
    "announce:처음부터 다시 풀지 못했어요. 지금 판은 그대로예요.",
  ]);
  // 다른 판: 만드는 중 안내를 먼저 쓴다
  log.length = 0;
  await tools.other();
  assert.deepEqual(log, ["close", "say:새 퍼즐을 만드는 중…", "manage.other"]);
  log.length = 0;
  ok.other = false;
  await tools.other();
  assert.deepEqual(log.slice(3), [
    "close",
    "say:새 퍼즐을 만들지 못했어요. 지금 판은 그대로예요.",
    "announce:새 퍼즐을 만들지 못했어요. 지금 판은 그대로예요.",
  ]);
  // 보관·삭제
  log.length = 0;
  await tools.archive();
  await tools.discard();
  assert.deepEqual(log, ["close", "manage.archive", "close", "manage.discard"]);
  log.length = 0;
  ok.archive = false;
  ok.discard = false;
  await tools.archive();
  await tools.discard();
  assert.deepEqual(
    log.filter(x => x.startsWith("announce:")),
    [
      "announce:보관하지 못했어요. 브라우저 저장 공간을 확인해 주세요.",
      "announce:판을 지우지 못했어요. 지금 판은 그대로예요.",
    ]
  );
});

test("즐겨찾기: 결과를 기다린 뒤 닫고 결과에 맞는 안내를 쓴다", async () => {
  const { log, world, tools } = setup();
  const pending = tools.favorite(false);
  assert.deepEqual(log, ["favorite:true"], "기다리는 동안은 창을 닫지 않는다");
  await pending;
  assert.deepEqual(log, [
    "favorite:true",
    "close",
    "say:원본 퍼즐을 즐겨찾기에 넣었어요.",
    "announce:원본 퍼즐을 즐겨찾기에 넣었어요.",
  ]);
  for (const [liked, done, text] of /** @type {Array<[boolean, "ok" | "full" | "failed", string]>} */ ([
    [true, "ok", "즐겨찾기를 해제했어요."],
    [false, "full", "즐겨찾기가 가득 찼어요."],
    [false, "failed", "즐겨찾기를 저장하지 못했어요."],
  ])) {
    log.length = 0;
    world.favorite = done;
    await tools.favorite(liked);
    assert.deepEqual(log, [`favorite:${!liked}`, "close", `say:${text}`, `announce:${text}`]);
  }
});

test("고른 칸 힌트: 창을 먼저 닫고, 창을 연 판과 그 칸을 넘긴다(판·저장·안내는 건드리지 않는다)", () => {
  /** @type {unknown[][]} */
  const asked = [];
  const { g, log, tools } = setup({
    hintCell: (game, cell) => {
      log.push("hint");
      asked.push([game === g, cell]);
    },
  });
  tools.hintCell(7);
  assert.deepEqual(log, ["close", "hint"]);
  assert.deepEqual(asked, [[true, 7]]);
});
