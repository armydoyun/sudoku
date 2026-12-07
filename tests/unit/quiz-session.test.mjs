// 해법 퀴즈 세션(S10, 설계 §7-5): 저장·재개·재채점 금지·점수 분모·생성 실패·저장 크기
import assert from "node:assert/strict";
import test from "node:test";
import { isBackupKey } from "../../js/core/backup.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { QUIZ_LENGTH, quizQuestion } from "../../js/core/quiz.js";
import {
  advance,
  answerItem,
  hasProgress,
  markUnavailable,
  missedTechniques,
  newSession,
  normalizeSession,
  restoreQuestion,
  retryItem,
  scoreLine,
  scoreOf,
  setReady,
  storeQuestion,
} from "../../js/core/quiz-session.js";

const ids = ALL_TECHNIQUES.map(t => t.id);
/** 문제 모양만 갖춘 가짜 문제(판 계산 없이 세션 규칙만 확인할 때) */
const fake = (s, i) => {
  const technique = s.picks[i].technique;
  const options = [technique, ...ids.filter(id => id !== technique).slice(0, 3)];
  return { technique, board: Array(81).fill(0), cands: Array(81).fill(511), scene: null, options };
};
const ready = (s, i) => setReady(s, i, fake(s, i));
const fresh = () => newSession("round1", "basic", 12345);

test("새 라운드: 문제 10개를 정해 두고 모두 아직 만들기 전이다", () => {
  const s = fresh();
  assert.equal(s.picks.length, QUIZ_LENGTH);
  assert.deepEqual(new Set(s.items.map(i => i.status)), new Set(["pending"]));
  assert.equal(s.index, 0);
  assert.equal(s.finished, false);
  assert.equal(hasProgress(s), false);
  assert.deepEqual(scoreOf(s), { total: 10, answered: 0, correct: 0, wrong: 0, unavailable: 0, skipped: 10 });
});

test("답하면 한 번만 채점하고, 다시 답해도 정오답이 바뀌지 않는다(재집계 금지)", () => {
  let s = ready(fresh(), 0);
  const right = s.picks[0].technique;
  const wrong = s.items[0].question.options.find(id => id !== right);
  s = answerItem(s, 0, wrong);
  assert.equal(s.items[0].verdict, "wrong");
  const again = answerItem(s, 0, right);
  assert.equal(again, s, "이미 답한 문제는 그대로");
  assert.deepEqual([scoreOf(s).answered, scoreOf(s).correct], [1, 0]);
  // 보기에 없는 해법·만들기 전 문제는 답이 되지 않는다
  const waiting = ready(fresh(), 1);
  assert.equal(answerItem(waiting, 1, "no-such"), waiting);
  assert.equal(answerItem(fresh(), 2, right).items[2].status, "pending");
});

test("점수는 답한 문제 수가 분모다: 생성 실패 2개는 오답이 아니라 '10개 중 8개 답변 · 6/8 정답 · 2개 생성 불가'", () => {
  let s = fresh();
  for (let i = 0; i < 10; i++) {
    if (i === 3 || i === 7) {
      s = markUnavailable(s, i);
      continue;
    }
    s = ready(s, i);
    const q = s.items[i].question;
    const pick = i < 4 ? q.technique : q.options.find(id => id !== q.technique);
    // 앞 6문제(생성 실패 제외 6개)는 맞히고 뒤 2개는 틀린다
    s = answerItem(s, i, i === 8 || i === 9 ? pick : q.technique);
  }
  const score = scoreOf(s);
  assert.deepEqual(score, { total: 10, answered: 8, correct: 6, wrong: 2, unavailable: 2, skipped: 0 });
  assert.equal(scoreLine(score), "10개 중 8개 답변 · 6/8 정답 · 2개 생성 불가");
  assert.equal(missedTechniques(s).length, 2);
});

test("답한 문제가 없으면 0%가 아니라 '채점할 문제 없음', 전 문제 생성 실패도 끝낼 수 있다", () => {
  assert.equal(scoreLine(scoreOf(fresh())), "채점할 문제 없음 · 10개 풀지 않음");
  let s = fresh();
  for (let i = 0; i < 10; i++) s = markUnavailable(s, i);
  assert.equal(scoreLine(scoreOf(s)), "채점할 문제 없음 · 10개 생성 불가");
  assert.equal(hasProgress(s), true);
  for (let i = 0; i < 10; i++) s = advance(s);
  assert.equal(s.finished, true);
  // 만들지 못한 문제를 사용자가 다시 시도하면 다시 만들 대상이 된다
  assert.equal(retryItem(s, 3).items[3].status, "pending");
  assert.equal(retryItem(ready(fresh(), 3), 3).items[3].status, "ready", "만들어 둔 문제는 건드리지 않는다");
});

test("진행 판단: 만들어 두기만 한 것은 진행이 아니고, 답했거나 다음으로 넘어가면 진행이다", () => {
  assert.equal(hasProgress(ready(fresh(), 0)), false);
  const answered = answerItem(ready(fresh(), 0), 0, fresh().picks[0].technique);
  assert.equal(hasProgress(answered), true);
  assert.equal(hasProgress({ ...fresh(), index: 1 }), true);
});

test("저장 값 왕복: 4번째 문제까지 푼 라운드를 그대로 읽고, 늦은 저장 모양이 틀리면 빈 세션(null)", () => {
  let s = fresh();
  for (let i = 0; i < 4; i++) {
    s = ready(s, i);
    s = answerItem(s, i, s.items[i].question.technique);
    if (i < 3) s = advance(s);
  }
  s = advance(s);
  s = ready(s, 4);
  const back = normalizeSession(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back, s);
  assert.equal(back.index, 4);
  assert.equal(back.items[4].status, "ready");
  for (const bad of [
    null,
    1,
    "x",
    {},
    { ...s, v: 2 },
    { ...s, roundId: "A B" },
    { ...s, level: "nope" },
    { ...s, picks: [] },
  ]) {
    assert.equal(normalizeSession(JSON.parse(JSON.stringify(bad ?? null))), null);
  }
  // 문제가 깨졌으면 그 문제만 다시 만들 대상(pending)으로 읽는다. 답한 문제의 판정은 보기·정답에서 다시 읽어 위조되지 않는다
  const broken = JSON.parse(JSON.stringify(s));
  broken.items[4].question.board = "x";
  broken.items[0].verdict = "wrong";
  const read = normalizeSession(broken);
  assert.equal(read.items[4].status, "pending");
  assert.equal(read.items[0].verdict, "right");
  // 답을 한 문제에서 보기에 없는 선택은 답으로 인정하지 않는다
  broken.items[1].chosen = "x-wing-not";
  assert.equal(normalizeSession(broken).items[1].status, "pending");
});

test("저장한 문제를 다시 그리면 같은 판·후보에서 같은 한 수가 나온다(실제 생성 문제)", () => {
  const q = quizQuestion({ technique: "hidden-single", seed: 7 }, 99, "basic");
  assert.ok(q);
  const back = restoreQuestion(JSON.parse(JSON.stringify(storeQuestion(q))));
  assert.ok(back);
  assert.deepEqual(back.board, q.board);
  assert.deepEqual(back.options, q.options);
  assert.equal(back.scene.step.technique, q.scene.step.technique);
  assert.deepEqual(back.scene.step.placements, q.scene.step.placements);
  assert.deepEqual(back.scene.step.eliminations, q.scene.step.eliminations);
});

test("라운드 저장 크기는 가볍고 백업 키에 들어 있다", () => {
  let s = fresh();
  for (let i = 0; i < 10; i++) s = answerItem(ready(s, i), i, s.picks[i].technique);
  assert.ok(JSON.stringify(s).length < 12_000, `${JSON.stringify(s).length}바이트`);
  assert.equal(isBackupKey("sudoku.quiz"), true);
});
