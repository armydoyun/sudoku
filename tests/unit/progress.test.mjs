// S05 진행 복원: 탐색 맥락(PlayView, 4-1), 보관 기준(4-2), 풀이 시계(4-7), 학습 출처·튜토리얼 단계(7-4)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP_ELAPSED_MS,
  createGame,
  hasMoves,
  hasProgress,
  normalizeView,
  paintCells,
  place,
  restartGame,
  restoreDropped,
  restoreGame,
  serializeGame,
  toggleNote,
  undo,
} from "../../js/core/game.js";
import { createClock } from "../../js/app/clock.js";
import { lessonIndex, normalizeOrigin } from "../../js/core/learning.js";
import { TUTORIAL, lessonExample } from "../../js/core/tutorial.js";
import { createPractice, practiceScene } from "../../js/core/practice.js";
import { COURSE } from "../../js/core/course.js";
import { isBackupKey, readBackup } from "../../js/core/backup.js";

const DIFFS = ["easy", "medium", "hard", "expert"];
const fresh = () => createGame(42, "easy");
const empties = g => g.puzzle.flatMap((d, i) => (d ? [] : [i]));

test("탐색 맥락: 저장·복원하면 그대로이고 되돌리기 기록·판은 바뀌지 않는다", () => {
  const g = fresh();
  const [a, b, c] = empties(g);
  g.view = normalizeView({
    head: b,
    selection: [a, b, c],
    mode: "note",
    multi: true,
    digitFocus: 4,
    strip: true,
    candidateMask: 0b100,
    activeColor: 0,
    activeDigit: 0,
  });
  const saved = serializeGame(g);
  const back = restoreGame(JSON.parse(JSON.stringify(saved)), DIFFS);
  assert.deepEqual(back.view, g.view);
  assert.deepEqual([back.history, back.future, back.board], [[], [], g.board]);
  assert.deepEqual(restoreDropped(saved, back), []);
  // view가 없던 저장본(예전 v4·v3)은 view 없이 열린다
  const { view, ...old } = saved;
  assert.ok(view);
  assert.equal(restoreGame(old, DIFFS).view, undefined);
});

test("탐색 맥락: 틀린 부분은 기본값으로 바꾸고 판은 막지 않는다(손상·미래 필드)", () => {
  const g = fresh();
  const [a, b] = empties(g);
  // 기준 셀이 선택 밖이면 선택에 넣는다 · 중복·범위 밖 칸은 버린다
  assert.deepEqual(normalizeView({ head: b, selection: [a, a, 99, -1, "3"] }), {
    head: b,
    selection: [a, b],
    mode: "value",
    multi: false,
    digitFocus: 0,
    strip: false,
    candidateMask: 0,
    activeColor: 0,
    activeDigit: 0,
  });
  // 기준 셀이 없으면 마지막으로 고른 칸 · 모르는 모드·필드는 기본값·버림
  const v = normalizeView({ selection: [a, b], mode: "pencil", digitFocus: 12, candidateMask: 4096, future: 1 });
  assert.equal(v.head, b);
  assert.equal(v.mode, "value");
  assert.equal(v.digitFocus, 0);
  assert.equal(v.candidateMask, 0);
  assert.equal("future" in v, false);
  // 고른 칸이 없거나 모양이 아니면 null(처음처럼 첫 빈칸)
  for (const raw of [null, 3, "x", [], { selection: [] }, { head: 81 }]) assert.equal(normalizeView(raw), null);
  // 판 저장본 안의 손상된 view: 판은 열리고 view만 없다. 원문 보존(DC-08) 대상도 아니다
  const raw = { ...serializeGame(g), view: { head: "x", selection: "y" } };
  const back = restoreGame(raw, DIFFS);
  assert.ok(back);
  assert.equal(back.view, undefined);
  assert.deepEqual(restoreDropped(raw, back), []);
});

test("탐색 맥락: 같은 판을 처음부터 다시 풀면 지운다", () => {
  const g = fresh();
  g.view = normalizeView({ head: empties(g)[3], selection: [empties(g)[3]], mode: "color" });
  restartGame(g);
  assert.equal(g.view, undefined);
  assert.equal("view" in serializeGame(g), false);
});

test("보관 기준(4-2): 힌트·30초 분석·판 차이도 보관하고, 연속 완료 판정(hasMoves)은 그대로다", () => {
  const [a] = empties(fresh());
  const cases = [
    ["새 판", g => g, false],
    ["29.9초 들여다봄", g => Object.assign(g, { elapsed: KEEP_ELAPSED_MS - 100 }), false],
    ["30초 들여다봄", g => Object.assign(g, { elapsed: KEEP_ELAPSED_MS }), true],
    ["힌트만 봄", g => Object.assign(g, { hints: 1 }), true],
    ["색칠만", g => (paintCells(g, [a], 2), g), true],
    [
      "넣고 모두 되돌림",
      g => {
        place(g, a, g.solution[a]);
        undo(g);
        return g;
      },
      true,
    ],
    ["기록 없이 판이 다름(손상·정리된 기록)", g => ((g.board[a] = g.solution[a]), g), true],
    ["기록 없이 메모를 정함", g => ((g.noteDefined[a] = 1), g), true],
  ];
  for (const [name, change, want] of cases) assert.equal(hasProgress(change(fresh())), want, name);
  // 시간·힌트·색칠만으로는 연속 완료를 끊지 않는다
  assert.equal(hasMoves(Object.assign(fresh(), { elapsed: 120_000, hints: 3 })), false);
  const painted = fresh();
  paintCells(painted, [a], 1);
  assert.equal(hasMoves(painted), false);
  const noted = fresh();
  toggleNote(noted, a, noted.solution[a]);
  assert.equal(hasMoves(noted), true);
  // 해법 연습은 시작 후보를 메모로 적고 시작한다 — 그것만으로 보관할 판이 되지 않는다
  const practice = createPractice("pointing", 0);
  assert.ok(practice.noteDefined.some(Boolean));
  assert.equal(hasProgress(practice), false);
});

test("명시적 보관 표시(4-3): 저장본에 kept 하나만 더하고, 표시가 없거나 모양이 틀린 저장본은 그대로 읽는다", () => {
  const plainSave = serializeGame(fresh());
  assert.equal("kept" in plainSave, false, "보관하지 않은 판의 저장본은 예전과 같다");
  const g = fresh();
  g.kept = true;
  const { kept, ...rest } = serializeGame(g);
  assert.equal(kept, true);
  assert.deepEqual(rest, plainSave, "다른 항목은 그대로, 저장본 버전도 그대로");
  assert.equal(restoreGame(JSON.parse(JSON.stringify(serializeGame(g))), DIFFS).kept, true);
  assert.equal(restoreGame(plainSave, DIFFS).kept, undefined);
  assert.equal(restoreGame({ ...plainSave, kept: "yes" }, DIFFS).kept, undefined);
});

test("풀이 시계(4-7): 풀이 10초 → 설정 20초 → 닫고 5초 = 15초, 힌트·풀이 도구는 멈추지 않는다", () => {
  let t = 0;
  const clock = createClock(() => t);
  const run = ms => (t += ms);
  assert.equal(clock.running, false, "판이 없으면 멈춰 있다");
  clock.release("idle");
  run(10_000);
  clock.hold("dialog");
  run(20_000);
  clock.release("dialog");
  run(5_000);
  assert.equal(clock.take(), 15_000);
  // 힌트를 보는 10초는 풀이다(멈출 이유가 없다)
  run(10_000);
  assert.equal(clock.peek(), 10_000);
  assert.equal(clock.take(), 10_000);
  assert.equal(clock.take(), 0, "꺼낸 시간은 다시 세지 않는다");
});

test("풀이 시계: 설정 중 탭 숨김 → 돌아옴 → 닫기는 한 번만 흐르고, 일시정지·완료는 창을 닫아도 멈춰 있다", () => {
  let t = 0;
  const clock = createClock(() => t);
  clock.release("idle");
  clock.hold("dialog");
  clock.hold("hidden");
  t += 60_000;
  clock.release("hidden");
  t += 5_000;
  assert.equal(clock.running, false);
  clock.release("dialog");
  clock.release("dialog");
  t += 1_000;
  assert.equal(clock.take(), 1_000, "중복 재개 없음");
  // 일시정지 중 관리 창을 열고 닫아도 다시 흐르지 않는다
  clock.hold("pause");
  clock.hold("dialog");
  t += 3_000;
  clock.release("dialog");
  t += 3_000;
  assert.equal(clock.running, false);
  assert.equal(clock.take(), 0);
  clock.release("pause");
  // 완료(idle)도 같다
  clock.hold("idle");
  clock.hold("print");
  clock.release("print");
  t += 9_000;
  assert.equal(clock.take(), 0);
});

test("따라 하며 배우기 단계: ID·예제가 정해져 있고, 그 예제에서 목표 해법을 바로 찾는다", () => {
  assert.equal(new Set(TUTORIAL.map(lesson => lesson.id)).size, TUTORIAL.length);
  for (const lesson of TUTORIAL) {
    assert.match(lesson.id, /^[a-z0-9-]+$/, "저장 칸 이름으로 쓴다");
    const g = createPractice(lesson.technique, lesson.example);
    assert.ok(g && practiceScene(g), lesson.id);
    assert.equal(lessonExample(lesson), `${lesson.technique}#${lesson.example}`);
    assert.ok(isBackupKey(`sudoku.tutorial.${lesson.id}`), "백업에 담긴다");
  }
  assert.equal(isBackupKey("sudoku.tutorial."), false);
});

test("학습 출처(LearningOrigin): 최소 식별자만 읽고, 지금 없는 단계·모르는 값은 출처 없음", () => {
  const step = TUTORIAL[1].id;
  assert.deepEqual(normalizeOrigin({ kind: "tutorial", step, extra: 1 }), { kind: "tutorial", step });
  assert.equal(lessonIndex(normalizeOrigin({ kind: "tutorial", step })), 1);
  assert.deepEqual(normalizeOrigin({ kind: "course", stage: 0 }), { kind: "course", stage: 0 });
  assert.deepEqual(normalizeOrigin({ kind: "glossary" }), { kind: "glossary" });
  // 퀴즈는 돌아갈 라운드 ID를 함께 적는다(S10). 모르는 모양의 ID는 라운드 없이 퀴즈로만
  assert.deepEqual(normalizeOrigin({ kind: "quiz", round: "r1" }), { kind: "quiz", round: "r1" });
  assert.deepEqual(normalizeOrigin({ kind: "quiz", round: "A B" }), { kind: "quiz" });
  assert.deepEqual(normalizeOrigin({ kind: "quiz" }), { kind: "quiz" });
  for (const raw of [
    null,
    "tutorial",
    [],
    { kind: "tutorial", step: "gone" },
    { kind: "course", stage: COURSE.length },
    { kind: "course", stage: 1.5 },
    { kind: "lesson" },
  ])
    assert.equal(normalizeOrigin(raw), null, JSON.stringify(raw));
  assert.equal(lessonIndex(null), -1);
  assert.equal(lessonIndex({ kind: "glossary" }), -1);
});

test("백업: 단계 판 칸은 판이어야 가져오고, 일반 연습 칸과 따로 담긴다", () => {
  const lesson = TUTORIAL[0];
  const step = { ...serializeGame(createPractice(lesson.technique, lesson.example)), example: lessonExample(lesson) };
  const file = data => JSON.stringify({ app: "sudoku", version: 2, savedAt: "", data });
  const ok = readBackup(
    file({ [`sudoku.tutorial.${lesson.id}`]: step, "sudoku.practice.full-house": { next: 2 } }),
    DIFFS
  );
  assert.equal(ok.ok, true);
  assert.deepEqual(Object.keys(ok.data).sort(), ["sudoku.practice.full-house", `sudoku.tutorial.${lesson.id}`]);
  assert.deepEqual(readBackup(file({ [`sudoku.tutorial.${lesson.id}`]: { v: 9 } }), DIFFS), {
    ok: false,
    reason: "game",
  });
});
