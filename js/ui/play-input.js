// 풀이 화면의 입력 명령(AICO-04D D1): 숫자 하나(0은 지우기)를 지금 탐색 상태에 맞는 Core 변경 하나로 옮기는 규칙.
// 숫자 패드·숫자 키·칸 옆 숫자판·지우기 키·Enter/탭 적용은 모두 js/ui/game.js의 input(또는 숫자 우선을 거치는 enterDigit)
// 한 경로로 들어오고, 그 경로가 여기 enterValue를 부른다. DOM·설정·render·안내·저장은 없다 — 조건 검사(판·일시정지·완료·힌트)와
// 그 뒤의 clearHint → 완료/실패 → saveGame → render 순서는 부르는 쪽(game.js)이 쥔다. 판 변경은 core/game.js 함수로만 한다.
import { COLORS, clearCells, noteTargets, place, setNotes, toggleNote, toggleNotes } from "../core/game.js";
import { CELLS } from "../core/sudoku.js";
import { techniqueName } from "../core/hint.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/game.js").NoteView} NoteView */
/** @typedef {"value" | "note" | "color"} InputMode */

/**
 * enterValue가 읽는 지금 상태(읽기 값). 탐색 상태(js/ui/play-view.js)의 값과 화면의 편집·연습 여부·메모 보기 설정
 * @typedef {{
 *   head: number,
 *   selection: ReadonlySet<number>,
 *   mode: InputMode,
 *   picking: boolean,
 *   removeNotes: boolean,
 *   editing: boolean,
 *   eliminates: boolean,
 *   view: NoteView,
 *   advance: boolean,
 * }} EntryState
 * head: 기준 셀(0 이상) · selection: 고른 칸(넣은 순서) · picking: 색칠 모드에서 색으로 칸 고르기 ·
 * removeNotes: 여러 칸 메모 빼기 · eliminates: 후보 제거 연습(늘 메모) · view: 보이는 메모 설정 · advance: 직접 입력 자동 이동 설정
 */

/**
 * 입력 하나의 결과. 판을 바꾼 것은 "changed"뿐이다
 * - pick: 색으로 칸 고르기(색칠 모드) · paint: 고른 칸 칠하기(0은 지우기) — 부르는 쪽의 같은 명령(selectColor·paint)으로 보낸다
 * - multi: 여러 칸에 숫자를 넣으려 했다(안내만) · blocked: 자동 정리 때문에 메모할 수 없다(multi: 여러 칸이었다)
 * - none: 바뀐 것이 없다 · changed: 판이 바뀌었다(next: 직접 입력 자동 이동으로 고를 칸, 없으면 -1)
 * @typedef {{ kind: "pick" | "paint", color: number } | { kind: "multi" | "none" } | { kind: "blocked", multi: boolean } | { kind: "changed", next: number }} Entry
 */

/** @type {Entry} */
const NONE = Object.freeze({ kind: "none" });

/**
 * 숫자 하나를 넣거나(숫자 모드) 메모를 켜고 끈다(메모 모드). 0은 지우기.
 * 여러 칸 메모는 고른 칸 전체에 같은 동작을 한다: 넣을 수 있는 칸이 있으면 넣고, 모두 보이면 뺀다(혼합 상태는 넣기).
 * 메모 모드에서 invert(Shift+숫자)나 메모 빼기는 여러 칸에서 그 숫자를 뺀다(일부 칸에만 보여도 넣지 않는 명시적 제거).
 * 색칠 모드(invert 아님): 1–6은 색, 0은 색 지우기, 7–9는 쓰지 않는다. 주어진 칸은 core가 지킨다(place·clearCells가 건너뛴다).
 * @param {Game} g
 * @param {number} value 0~9
 * @param {boolean} invert 이번 한 번만 반대 모드로(Shift+숫자)
 * @param {EntryState} s
 * @returns {Entry}
 */
export const enterValue = (g, value, invert, s) => {
  const { head, selection, mode, editing, eliminates, view } = s;
  if (mode === "color" && !invert) {
    if (s.picking) return value >= 1 && value <= COLORS ? { kind: "pick", color: value } : NONE;
    return value <= COLORS ? { kind: "paint", color: value } : NONE;
  }
  const note = mode === "note";
  const multi = selection.size > 1;
  const asNote = !editing && (eliminates || (mode !== "color" && note !== (value !== 0 && invert)));
  let changed = false;
  if (value === 0) changed = clearCells(g, selection, head, { notesOnly: asNote, ...view });
  else if (multi && !editing && (note || eliminates) && (invert || s.removeNotes))
    changed = setNotes(g, selection, value, false, head, view);
  else if (multi && !asNote) return { kind: "multi" };
  else if (asNote) {
    const { addable, blocked } = noteTargets(g, multi ? selection : [head], value, view);
    changed = multi ? toggleNotes(g, selection, value, head, view) : toggleNote(g, head, value, view);
    // 자동 정리가 켜져 있으면 지금 판에서 불가능한 숫자는 메모에 넣지 않는다(화면에 변화 없는 숨은 메모를 만들지 않게)
    if (!changed && !addable.length && blocked.length) return { kind: "blocked", multi };
  } else changed = place(g, head, value);
  if (!changed) return NONE;
  // 직접 입력 자동 이동(8-10): 숫자를 넣었을 때만 다음 칸으로. 마지막 칸에서는 멈춘다(처음으로 돌아가 덮어쓰지 않는다)
  return { kind: "changed", next: editing && value && !multi && s.advance && head < CELLS - 1 ? head + 1 : -1 };
};

/**
 * 고른 칸 읽기(탐색 상태의 읽기 속성 그대로)
 * @typedef {{ activeDigit: number, selection: ReadonlySet<number>, multi: boolean, mode: InputMode }} NavRead
 */

/**
 * 숫자 우선: 이 숫자 패드·숫자 키가 판에 넣지 않고 "입력할 숫자"를 고르는가(아니면 바로 enterValue로 넣는다).
 * 지우기·Shift·색칠·여러 칸·다중 선택에서는 고르지 않는다
 * @param {number} digit @param {boolean} invert @param {NavRead} nav @param {boolean} digitFirst
 */
export const armsDigit = (digit, invert, nav, digitFirst) =>
  Boolean(digit) && !invert && digitFirst && nav.mode !== "color" && nav.selection.size <= 1 && !nav.multi;

/**
 * 숫자 우선: 고른 숫자를 지금 고른 한 칸에 넣을 수 있는 상태인가(칸에서 Enter, 빈칸 두 번째 탭이 같은 조건을 쓴다)
 * @param {NavRead} nav @param {boolean} digitFirst @param {boolean} hint 힌트를 보는 중
 */
export const armedEntry = (nav, digitFirst, hint) =>
  digitFirst && Boolean(nav.activeDigit) && nav.mode !== "color" && nav.selection.size === 1 && !nav.multi && !hint;

/**
 * 해법 연습에서 판을 바꾼 뒤 힌트 칸에 남길 말(연습이 아니거나 할 말이 없으면 빈 글)
 * @param {ReturnType<typeof import("../core/practice.js").practiceProgress> | null} progress
 * @param {string} technique 이번 연습의 해법
 */
export const practiceFeedback = (progress, technique) => {
  if (progress?.otherTechnique)
    return `맞는 숫자지만 ${techniqueName(progress.otherTechnique)}로 찾은 수예요. 이번 연습은 ${techniqueName(technique)}로 찾아봐요.`;
  if (progress?.correction)
    return "이 해법으로 바꿀 칸과 후보를 다시 살펴봐요. 되돌리거나 ‘다음 한 수’로 확인할 수 있어요.";
  return "";
};
