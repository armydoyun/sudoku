// 풀이 화면의 탐색 상태(js/ui/play-view.js): 조작 단위 명령만으로 바뀌는 기준 셀·순서 있는 선택·입력 모드·강조와
// 저장 맥락(capture·apply)의 계약. 조건 검사·render·저장 예약은 js/ui/game.js가 쥐므로 여기서는 상태 변화만 본다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlayView } from "../../js/ui/play-view.js";
import { normalizeView } from "../../js/core/game.js";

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
  assert.equal(nav.cursor, 0, "기준 셀이 없으면 포커스 기준은 첫 칸");
  nav.selectOnly(40);
  assert.equal(nav.cursor, 40);
  // 읽은 선택 집합을 바꿔도(add·delete·clear) 내부 선택은 그대로
  const read = /** @type {Set<number>} */ (nav.selection);
  read.add(7);
  read.delete(40);
  assert.deepEqual([...nav.selection], [40], "읽기 속성으로 받은 Set은 내부 선택을 바꾸지 못한다");
});

test("밖에서 선택 집합을 바꿔도 내부 선택 순서·기준 셀·명령 동작은 그대로다", () => {
  const { nav } = setup();
  nav.selectGroup([5, 6, 7], 7);
  const outside = /** @type {Set<number>} */ (nav.selection);
  assert.notEqual(outside, nav.selection, "읽을 때마다 새 Set");
  outside.delete(7);
  outside.add(99);
  assert.deepEqual(order(nav), [5, 6, 7]);
  assert.equal(nav.head, 7);
  outside.clear();
  assert.deepEqual(order(nav), [5, 6, 7], "clear도 내부에 닿지 않는다");
  assert.equal(nav.drop(7), true, "기준 셀이 내부 선택 안에 그대로 있다");
  assert.equal(nav.head, 6, "남은 마지막 칸이 기준 셀");
  assert.deepEqual(order(nav), [5, 6]);
  assert.deepEqual(nav.capture().selection, [5, 6], "저장 맥락도 내부 선택 그대로");
  assert.deepEqual([...outside], [], "앞서 받은 복사본은 명령을 따라 바뀌지 않는다");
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
  assert.equal(nav.inspect(3, false), null);
  assert.equal(nav.candidateMask, null, "꺼져 있으면 누름을 무시한다");
  assert.equal(
    nav.toggleCandidateView(() => (asked++, 0)),
    true
  );
  assert.equal(nav.candidateMask, 0, "강조할 메모가 없으면 0으로 켜진다");
  assert.equal(nav.inspect(3, false), 0b100, "inspect는 지금 강조 비트를 돌려준다");
  assert.equal(nav.candidateMask, 0b100);
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, 0, "같은 숫자를 다시 누르면 아무것도");
  nav.inspect(3, true);
  nav.inspect(5, true);
  assert.equal(nav.candidateMask, 0b10100, "Shift는 더한다");
  nav.toggleMultiCandidate();
  nav.inspect(3, false);
  assert.equal(nav.candidateMask, 0b10000, "다중 강조는 Shift 없이도 더하고 뺀다");
  assert.equal(
    nav.toggleCandidateView(() => (asked++, 9)),
    false
  );
  assert.equal(nav.candidateMask, null);
  assert.equal(nav.multiCandidate, false, "켜고 끌 때 다중 강조는 꺼진다");
  assert.equal(asked, 1, "끌 때는 처음 숫자를 묻지 않는다");
  nav.toggleCandidateView(() => 9);
  assert.equal(nav.candidateMask, 1 << 8);
});

test("보기 모드: 놓인 숫자 ↔ 후보를 오가고, 끄면 강조를 모두 풀며, 저장 모양은 그대로다", () => {
  const { nav } = setup();
  const keys = Object.keys(nav.capture()).sort();
  assert.equal(nav.viewing, false);
  nav.openView();
  assert.equal(nav.viewing, true);
  assert.equal(nav.candidateMask, null, "처음은 놓인 숫자");
  nav.toggleDigitFocus(4);
  assert.deepEqual(Object.keys(nav.capture()).sort(), keys, "보기 모드 자체는 저장하지 않는다");
  nav.toggleCandidateView(() => 4);
  assert.deepEqual([nav.viewing, nav.candidateMask], [true, 1 << 3]);
  nav.viewPlaced();
  assert.deepEqual([nav.viewing, nav.candidateMask], [true, null], "놓인 숫자로 돌아와도 보기는 켜져 있다");
  nav.toggleDigitFocus(2);
  nav.closeView();
  assert.deepEqual([nav.viewing, nav.candidateMask, nav.digitFocus], [false, null, 0]);
  // V 키: 후보 보기를 바로 켜고, 다시 누르면 보기까지 끈다
  nav.toggleCandidateView(() => 0);
  assert.equal(nav.viewing, true);
  nav.toggleCandidateView(() => 0);
  assert.equal(nav.viewing, false);
  // 저장된 후보 보기를 되살리면 보기 모드로 돌아온다
  nav.apply(/** @type {any} */ (normalizeView({ head: 1, strip: true, candidateMask: 0 })));
  assert.equal(nav.viewing, true);
  nav.reset();
  assert.equal(nav.viewing, false);
});

test("capture: 입력 숫자는 숫자 우선일 때만, 후보 보기는 strip·candidateMask·candidateMap으로 적는다", () => {
  const { env, nav } = setup();
  nav.selectGroup([4, 2], 2);
  nav.toggleActiveDigit(6);
  nav.toggleCandidateView(() => 0);
  assert.deepEqual(nav.capture(), {
    head: 2,
    selection: [4, 2],
    mode: "value",
    multi: false,
    digitFocus: 0,
    strip: true,
    candidateMask: 0,
    activeColor: 0,
    activeDigit: 0,
  });
  env.digitFirst = true;
  assert.equal(nav.capture().activeDigit, 6);
  nav.setColorMode(true);
  const color = nav.capture();
  assert.equal(color.strip, false, "색칠 모드의 strip은 색 고르기");
  assert.equal(color.candidateMap, true, "색칠 모드에서 켜 둔 후보 보기는 candidateMap");
  nav.toggleCandidateView(() => 0);
  assert.equal("candidateMap" in nav.capture(), false);
});

test("apply: 재개 때 입력 숫자는 0, 후보 제거 연습은 메모 모드, 후보 보기는 null/0/candidateMap을 되살린다", () => {
  {
    const { env, nav } = setup({ digitFirst: true });
    nav.toggleActiveDigit(5);
    env.eliminates = true;
    nav.apply(/** @type {any} */ (normalizeView({ head: 3, selection: [8, 3], mode: "value", activeDigit: 4 })));
    assert.equal(nav.activeDigit, 0, "재개 후 첫 칸 누르기는 선택");
    assert.equal(nav.mode, "note", "후보 제거 연습은 숫자 모드로 돌아가지 않는다");
    assert.deepEqual(order(nav), [8, 3]);
    assert.equal(nav.head, 3);
    assert.equal(nav.candidateMask, null, "strip이 없으면 꺼짐");
  }
  {
    const { nav } = setup();
    nav.apply(/** @type {any} */ (normalizeView({ head: 1, strip: true, candidateMask: 0 })));
    assert.equal(nav.candidateMask, 0, "켜 둔 채 고른 숫자가 없던 보기는 0으로");
    nav.apply(/** @type {any} */ (normalizeView({ head: 1, mode: "color", strip: true, candidateMask: 0 })));
    assert.equal(nav.candidateMask, null, "색칠 모드의 strip은 색 고르기라 후보 보기가 아니다");
    assert.equal(nav.pickingColor, true);
    nav.apply(/** @type {any} */ (normalizeView({ head: 1, mode: "color", candidateMap: true, candidateMask: 0 })));
    assert.equal(nav.candidateMask, 0, "candidateMap이면 색칠 모드에서도 후보 보기");
    assert.equal(nav.pickingColor, false);
    nav.apply(/** @type {any} */ (normalizeView({ head: 1, mode: "note", multi: true, digitFocus: 7 })));
    assert.equal(nav.multi, true);
    assert.equal(nav.digitFocus, 7);
  }
});

test("capture → normalizeView → apply 왕복은 저장 맥락을 그대로 되살린다(입력 숫자 제외)", () => {
  const { nav } = setup({ digitFirst: true });
  nav.selectGroup([30, 31, 32], 31);
  nav.setNoteMode(true);
  nav.setMulti(true);
  nav.toggleDigitFocus(2);
  nav.toggleCandidateView(() => 4);
  nav.toggleActiveDigit(9);
  const saved = normalizeView(nav.capture());
  const { nav: back } = setup({ digitFirst: true });
  back.apply(/** @type {any} */ (saved));
  assert.deepEqual(back.capture(), { ...saved, activeDigit: 0 });
});

test("reset은 모드·강조를 처음으로 돌리고 선택은 건드리지 않는다(기본 모드는 후보 제거 연습이면 메모)", () => {
  const { env, nav } = setup({ digitFirst: true });
  nav.selectGroup([1, 2], 2);
  nav.setColorMode(true);
  nav.togglePicking();
  nav.toggleActiveDigit(3);
  nav.toggleDigitFocus(3);
  nav.setMulti(true);
  nav.toggleRemoveNotes();
  nav.toggleCandidateView(() => 1);
  nav.toggleMultiCandidate();
  nav.reset();
  assert.deepEqual(
    {
      mode: nav.mode,
      activeDigit: nav.activeDigit,
      removeNotes: nav.removeNotes,
      pickingColor: nav.pickingColor,
      candidateMask: nav.candidateMask,
      multiCandidate: nav.multiCandidate,
      digitFocus: nav.digitFocus,
      multi: nav.multi,
    },
    {
      mode: "value",
      activeDigit: 0,
      removeNotes: false,
      pickingColor: false,
      candidateMask: null,
      multiCandidate: false,
      digitFocus: 0,
      multi: false,
    }
  );
  assert.deepEqual(order(nav), [1, 2]);
  env.eliminates = true;
  nav.reset();
  assert.equal(nav.mode, "note");
});

test("후보 개수 필터: 보기 중에만 켜고, 배타적이며 다시 누르면 끄고, 켤 때 강조 숫자를 푼다", () => {
  const { nav } = setup();
  assert.equal(nav.toggleCandidateCount(2), 0, "보기가 꺼져 있으면 그대로");
  nav.toggleCandidateView(() => 4);
  assert.equal(nav.toggleCandidateCount(2), 2);
  assert.equal(nav.candidateMask, 0, "켜는 순간 고른 숫자를 푼다");
  nav.inspect(7, false);
  assert.equal(nav.toggleCandidateCount(3), 3, "2개와 3개는 배타적");
  assert.equal(nav.candidateMask, 0, "바꿔 켤 때도 고른 숫자를 푼다");
  nav.inspect(7, false);
  assert.equal(nav.toggleCandidateCount(3), 0, "다시 누르면 꺼진다");
  assert.equal(nav.candidateMask, 1 << 6, "끌 때는 고른 숫자를 남긴다");
});

test("후보 개수 필터: 보기 끄기·reset에서 풀리고, capture·apply에는 담기지 않는다", () => {
  const { nav } = setup();
  nav.toggleCandidateView(() => 0);
  const plain = nav.capture();
  nav.toggleCandidateCount(2);
  assert.deepEqual(nav.capture(), plain);
  nav.setColorMode(true);
  nav.setColorMode(false);
  assert.equal(nav.candidateCount, 2, "색칠을 다녀와도 남는다");
  nav.toggleCandidateView(() => 0);
  assert.equal(nav.candidateCount, 0);
  nav.toggleCandidateView(() => 0);
  nav.toggleCandidateCount(3);
  nav.reset();
  assert.equal(nav.candidateCount, 0);
});
