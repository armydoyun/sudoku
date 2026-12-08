// 풀이 화면의 탐색 상태(js/ui/play-view.js): 조작 단위 명령만으로 바뀌는 기준 셀·순서 있는 선택·입력 모드·강조와
// 저장 맥락(capture·apply)의 계약. 조건 검사·render·저장 예약은 js/ui/game.js가 쥐므로 여기서는 상태 변화만 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayView } from "../../js/ui/play-view.js";

/** 읽기 조회 둘을 바꿀 수 있게 만든다 */
const setup = (/** @type {{ eliminates?: boolean, digitFirst?: boolean }} */ o = {}) => {
  const env = { eliminates: false, digitFirst: false, ...o };
  const nav = createPlayView({ eliminates: () => env.eliminates, digitFirst: () => env.digitFirst });
  return { env, nav };
};
const order = (/** @type {ReturnType<typeof setup>["nav"]} */ nav) => [...nav.selection];

test("탐색 상태는 읽기 속성만 보인다: 대입·Set 직접 변경 대신 명령을 쓴다", () => {
  const { nav } = setup();
  assert.ok(Object.isFrozen(nav));
  for (const key of [
    "head",
    "selection",
    "mode",
    "multi",
    "activeDigit",
    "removeNotes",
    "digitFocus",
    "candidateMask",
  ]) {
    const desc = Object.getOwnPropertyDescriptor(nav, key);
    assert.ok(desc?.get && !desc.set, `${key}: 읽기 속성`);
  }
  assert.throws(() => {
    /** @type {any} */ (nav).head = 3;
  }, TypeError);
  assert.equal(nav.head, -1);
});

test("선택 집합은 조작 순서를 지킨다: 다시 더하면 맨 끝, 빼면 남은 마지막 칸이 기준 셀, 마지막 한 칸은 남는다", () => {
  const { nav } = setup();
  nav.selectOnly(10);
  nav.add(20);
  nav.add(30);
  nav.add(10);
  assert.deepEqual(order(nav), [20, 30, 10]);
  assert.equal(nav.head, 10);
  assert.equal(nav.drop(10), true);
  assert.deepEqual(order(nav), [20, 30]);
  assert.equal(nav.head, 30, "기준 셀을 빼면 가장 최근 칸");
  assert.equal(nav.drop(20), true);
  assert.equal(nav.head, 30, "기준 셀이 아닌 칸을 빼면 기준 셀 그대로");
  assert.equal(nav.drop(30), false, "마지막 한 칸은 빼지 않는다");
  assert.deepEqual(order(nav), [30]);
  nav.toggle(30);
  assert.deepEqual(order(nav), [30], "토글도 마지막 한 칸은 남긴다");
  nav.toggle(5);
  nav.toggle(30);
  assert.deepEqual(order(nav), [5]);
  assert.equal(nav.head, 5);
  nav.selectOnly(-1);
  assert.equal(nav.head, -1);
  assert.equal(nav.selection.size, 0);
});

test("기준 셀 옮기기·넓히기·묶음 선택: 고른 칸 안에서는 순서를 바꾸지 않고, 묶음은 기준 셀을 맨 끝에 둔다", () => {
  const { nav } = setup();
  nav.selectGroup([1, 2, 3], 2);
  assert.deepEqual(order(nav), [1, 3, 2]);
  nav.headTo(1);
  assert.deepEqual(order(nav), [1, 3, 2], "headTo는 순서를 그대로 둔다");
  assert.equal(nav.head, 1);
  nav.headTo(40);
  assert.deepEqual(order(nav), [40], "고른 칸 밖이면 그 칸만");
  nav.selectGroup([7, 8], 40, true);
  assert.deepEqual(order(nav), [7, 8, 40], "더하기: 기존 칸을 지키고 기준 셀을 맨 끝으로");
  nav.restoreSelection({ head: 9, selection: [3, 4] });
  nav.extendTo(5);
  assert.deepEqual(order(nav), [3, 4, 9, 5], "넓히기: 빠져 있던 기준 셀을 먼저 넣는다");
  assert.equal(nav.head, 5);
});

test("다중 선택 모드: 끄면 기준 셀 하나만, 해제(collapse)는 기준 셀이 없으면 비운다, 완료·실패는 비우고 모드·강조는 둔다", () => {
  const { nav } = setup();
  nav.selectGroup([1, 2, 3], 3);
  nav.setMulti(true);
  assert.equal(nav.multi, true);
  assert.deepEqual(order(nav), [1, 2, 3], "켜도 선택 그대로");
  nav.setMulti(false);
  assert.deepEqual(order(nav), [3]);
  nav.selectGroup([4, 5], 5);
  nav.setMulti(true);
  nav.collapse();
  assert.equal(nav.multi, false);
  assert.deepEqual(order(nav), [5]);
  nav.setNoteMode(true);
  nav.toggleDigitFocus(4);
  nav.setMulti(true);
  nav.clearSelection();
  assert.equal(nav.multi, false);
  assert.equal(nav.head, -1);
  assert.equal(nav.selection.size, 0);
  assert.equal(nav.mode, "note", "완료·실패는 모드를 바꾸지 않는다");
  assert.equal(nav.digitFocus, 4);
});

test("입력·선택·강조는 서로 독립이다: 모드 전환은 선택·숫자 보기·입력 숫자를 바꾸지 않는다", () => {
  const { env, nav } = setup({ digitFirst: true });
  nav.selectGroup([10, 11], 11);
  nav.toggleActiveDigit(7);
  nav.toggleDigitFocus(3);
  nav.setNoteMode(true);
  nav.toggleRemoveNotes();
  assert.equal(nav.removeNotes, true);
  nav.setColorMode(true);
  assert.equal(nav.mode, "color");
  assert.equal(nav.removeNotes, false, "모드를 바꾸면 메모 빼기는 끈다");
  nav.togglePicking();
  assert.equal(nav.pickingColor, true);
  nav.setColorMode(false);
  assert.equal(nav.mode, "value");
  assert.equal(nav.pickingColor, false);
  assert.deepEqual(order(nav), [10, 11]);
  assert.equal(nav.activeDigit, 7);
  assert.equal(nav.digitFocus, 3);
  env.eliminates = true;
  nav.setColorMode(true);
  nav.setColorMode(false);
  assert.equal(nav.mode, "note", "후보 제거 연습은 색칠을 끄면 메모로 돌아간다");
  assert.equal(nav.toggleActiveDigit(7), 0, "같은 숫자를 다시 고르면 해제");
  assert.equal(nav.clearDigitFocus(), 3);
  assert.equal(nav.digitFocus, 0);
});

test("후보 위치 보기: 켤 때만 처음 숫자를 묻고, 0(고른 숫자 없음)과 null(꺼짐)을 구별한다", () => {
  const { nav } = setup();
  let asked = 0;
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, null, "꺼져 있으면 누름을 무시한다");
  nav.toggleCandidateView(() => (asked++, 0));
  assert.equal(nav.candidateMask, 0, "강조할 메모가 없으면 0으로 켜진다");
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, 0b100);
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, 0, "같은 숫자를 다시 누르면 아무것도");
  nav.inspect(3, true);
  nav.inspect(5, true);
  assert.equal(nav.candidateMask, 0b10100, "Shift는 더한다");
  nav.toggleMultiCandidate();
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, 0b10000, "다중 강조는 Shift 없이도 더하고 뺀다");
  nav.toggleCandidateView(() => (asked++, 9));
  assert.equal(nav.candidateMask, null);
  assert.equal(nav.multiCandidate, false, "켜고 끌 때 다중 강조는 꺼진다");
  assert.equal(asked, 1, "끌 때는 처음 숫자를 묻지 않는다");
  nav.toggleCandidateView(() => 9);
  assert.equal(nav.candidateMask, 1 << 8);
});
