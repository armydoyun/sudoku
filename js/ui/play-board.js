// 풀이 화면의 판 표현(AICO-04E E1): 읽기 값 → 칸마다의 모양(순수) → 칸 DOM.
// 상태를 바꾸지 않는다. 어떤 메모를 보이는가(displayedNotes)는 부르는 쪽이 넘기고, 이 모듈은 그 값을 칸의 글·클래스·ARIA로 풀어 쓴다.
// render의 실행 순서(picker → 상태 정리 → 배치 → 판·HUD → 컨트롤 → 힌트 nav → 저장 예약)와 상태 정리·저장 예약은 js/ui/game.js가 쥔다.
import { noteDigits } from "../core/game-candidates.js";
import { activeMistakeLimit } from "../core/game.js";
import { PEERS } from "../core/sudoku.js";
import { levelName } from "./puzzle-names.js";
import { el } from "./dom.js";

/**
 * 후보 개수 필터: 보이는 후보가 정확히 count개인 칸만 남긴다(0은 필터 없음). 안 보이는 칸(0개)은 대상이 아니다
 * @param {number[]} shown @param {number} count
 */
export const countFiltered = (shown, count) =>
  count ? shown.map(mask => (noteDigits(mask).length === count ? mask : 0)) : shown;

/** 실제로 강조할 숫자 비트: 개수 필터만 켜고 숫자를 고르지 않았으면 대상 칸의 후보 전부 @param {number} mask @param {number} count */
export const litBits = (mask, count) => (count && !mask ? 511 : mask);

/**
 * 판 강조에 쓰는 읽기 값. 힌트·색칠·일시정지·결과 중에는 숫자 보기·후보 위치 보기 강조를 쉬었다가 돌아오면 다시 보인다
 * @param {{ quiet: boolean, candidateMask: number | null, candidateCount?: number, digitFocus: number }} o quiet: 색칠·힌트·결과·일시정지 중이 아니다
 * @returns {{ inspected: number, focused: number, viewingCandidates: boolean }}
 */
export const boardHighlights = ({ quiet, candidateMask, candidateCount = 0, digitFocus }) => ({
  inspected: quiet && candidateMask !== null ? litBits(candidateMask, candidateCount) : 0,
  focused: quiet && candidateMask === null ? digitFocus : 0,
  viewingCandidates: quiet && candidateMask !== null,
});

/** 강조 후보 중 하나 이상이 보이는 빈칸 @param {number[]} shown @param {number} bits */
export const candidateCells = (shown, bits) => shown.flatMap((mask, i) => (mask & bits ? [i] : []));

/**
 * 한 번 그릴 때의 읽기 값(판 밖의 상태를 칸 모양으로 풀 때 필요한 만큼만)
 * @typedef {{
 *   selection: ReadonlySet<number>,
 *   head: number,
 *   errors: ReadonlySet<number>,
 *   hypothesis?: ReadonlySet<number>,
 *   shown: number[],
 *   carried: ReadonlyMap<number, number>,
 *   inspected: number,
 *   inspectedCount?: number,
 *   focused: number,
 *   highlightSame: boolean,
 *   editing: boolean,
 *   hinting: boolean,
 *   isGhosted: (cell: number) => boolean,
 * }} BoardFrame
 * shown: 지금 화면에 보이는 메모(칸마다 비트, core displayedNotes) · carried: 힌트 앞 단계가 지운 후보(칸 → 비트)
 * · hypothesis: 가설 기준점과 달라진 칸(core hypothesisCells)
 * · inspected: 후보 위치 보기로 강조한 숫자 비트 · inspectedCount: 후보 개수 필터(보이는 후보가 그 수인 칸만 강조) · focused: 숫자 보기로 강조한 숫자 · hinting: 힌트를 보는 중(판의 tabindex를 거둔다)
 */

/**
 * 한 칸의 모양
 * @typedef {{
 *   digit: number,
 *   mark: number,
 *   gridMask: number,
 *   gone: number,
 *   sameDigit: number,
 *   inspected: number,
 *   notes: number[],
 *   automatic: boolean,
 *   manual: boolean,
 *   label: string,
 *   selected: boolean,
 *   tabIndex: 0 | -1,
 *   classes: Record<"is-given" | "has-mark" | "has-notes" | "has-auto-notes" | "is-selected" | "is-head" | "is-peer" | "is-same" | "is-digit-focus" | "is-error" | "is-hypothesis" | "is-ghosted", boolean>,
 * }} CellView
 */

/**
 * 판 81칸의 모양. 직접 정한 메모는 그 의도(자동 정리가 켜져 있으면 불가능한 것은 core가 이미 가렸다), 아직 정하지 않은 칸은 자동 후보,
 * 힌트 앞 단계가 지운 후보는 보이던 메모에서만 옅은 취소선으로 미리 보여 준다(noteDefined가 직접 정한 칸을 가른다)
 * @param {import("../core/game.js").Game} g
 * @param {BoardFrame} f
 * @returns {CellView[]}
 */
export const projectBoard = (g, f) => {
  const { selection, head, errors, shown, carried, inspected, focused } = f;
  const multi = selection.size > 1;
  const selValue = !multi && head >= 0 ? g.board[head] : 0;
  const peers = new Set(!multi && head >= 0 ? PEERS[head] : []);
  return g.board.map((d, i) => {
    const given = g.puzzle[i] !== 0;
    const selected = selection.has(i);
    const isHead = i === head;
    const defined = !d && g.noteDefined[i] === 1;
    const gone = defined ? (carried.get(i) ?? 0) & shown[i] : 0;
    const manual = defined ? shown[i] & ~gone : 0;
    const automatic = defined ? 0 : shown[i];
    const notes = noteDigits(manual || automatic);
    const mark = g.colors[i];
    const sameDigit = f.highlightSame ? selValue : 0;
    const lit = f.inspectedCount && noteDigits(shown[i]).length !== f.inspectedCount ? 0 : inspected;
    return {
      digit: d,
      mark,
      gridMask: manual || automatic,
      gone,
      sameDigit,
      inspected: lit,
      notes,
      automatic: Boolean(automatic),
      manual: Boolean(manual),
      label:
        `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열, ${d ? d : "빈칸"}${given ? ", 주어진 숫자" : ""}` +
        `${notes.length ? `, ${automatic ? "자동 후보" : "메모"} ${notes.join(" ")}` : defined && !g.notes[i] ? ", 메모 비움" : ""}` +
        `${f.hypothesis?.has(i) ? ", 가설" : ""}` +
        `${lit & shown[i] ? `, 강조 후보 ${noteDigits(lit & shown[i]).join(" ")}` : ""}` +
        `${errors.has(i) ? ", 실수" : ""}` +
        `${mark ? `, 색 ${mark}` : ""}${focused && d === focused ? ", 강조" : ""}${multi && isHead ? ", 기준 셀" : ""}`,
      selected,
      tabIndex: !f.hinting && i === (head < 0 ? 0 : head) ? 0 : -1,
      classes: {
        // 편집 중 넣은 숫자는 힌트(주어진 숫자) 모양으로
        "is-given": given || (f.editing && d > 0),
        "has-mark": mark > 0,
        "has-notes": Boolean(manual),
        "has-auto-notes": Boolean(automatic),
        "is-selected": selected,
        "is-head": isHead,
        "is-peer": peers.has(i),
        "is-same": f.highlightSame && selValue !== 0 && d === selValue && !selected,
        "is-digit-focus": focused !== 0 && d === focused,
        "is-error": errors.has(i),
        "is-hypothesis": Boolean(f.hypothesis?.has(i)),
        "is-ghosted": f.isGhosted(i),
      },
    };
  });
};

/**
 * 칸 안 3×3 메모 격자. 자리는 늘 같고(1은 왼쪽 위, 9는 오른쪽 아래) 꺼진 숫자는 빈 칸이다.
 * @param {number} mask 보일 메모 @param {number} same 강조할 숫자(고른 칸의 값) @param {number} gone 앞 단계에서 지워진 후보 @param {number} inspected
 */
const notesGrid = (mask, same, gone, inspected) =>
  el(
    "span",
    { class: "cell-notes", "aria-hidden": "true" },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => {
      const b = 1 << (d - 1);
      let cls = "";
      if (gone & b) cls = " is-gone";
      else if (mask & b) {
        if (inspected & b) cls = " is-inspected";
        else if (d === same) cls = " is-same";
      }
      return el("span", { class: `note${cls}`, text: (mask | gone) & b ? String(d) : "" });
    })
  );

/**
 * 칸 DOM을 모양대로 갱신한다(칸 생성은 js/ui/game.js — 설계서 §1의 단일 예외). 쓰는 순서: 색 → 글 → 속성 → 클래스
 * @param {HTMLElement} cell @param {CellView} v
 */
export const drawCell = (cell, v) => {
  if (v.mark) cell.style.setProperty("--mark", `var(--mark-${v.mark})`);
  else cell.style.removeProperty("--mark");
  cell.classList.toggle("has-mark", v.classes["has-mark"]);
  if (v.digit) cell.textContent = String(v.digit);
  else if (v.notes.length || v.gone) cell.replaceChildren(notesGrid(v.gridMask, v.sameDigit, v.gone, v.inspected));
  else cell.textContent = "";
  cell.classList.toggle("has-auto-notes", v.classes["has-auto-notes"]);
  cell.setAttribute("aria-label", v.label);
  cell.setAttribute("aria-selected", String(v.selected));
  cell.tabIndex = v.tabIndex;
  for (const name of /** @type {const} */ ([
    "is-given",
    "has-notes",
    "is-selected",
    "is-head",
    "is-peer",
    "is-same",
    "is-digit-focus",
    "is-error",
    "is-hypothesis",
    "is-ghosted",
  ]))
    cell.classList.toggle(name, v.classes[name]);
};

/** 풀이 중 횟수를 알려 주지 않을 때 값 자리에 적는 글 */
export const MISTAKES_LATER = "완료 후";

/**
 * 판 제목줄(HUD)의 글과 보임.
 * 오답 횟수는 정답과 견주어 센 값이라 그대로 보이면 숫자를 넣어 보는 것만으로 정답을 알 수 있다. 그래서 풀이 중에는
 * 실수 표시가 "정답과 다른 숫자"이거나 실수 제한이 있을 때만(해법 연습은 제한이 없다) 숫자를 적고, 그 밖에는 "완료 후"를 적는다.
 * 이미 제한만큼 틀린 판(풀이 도중에 제한을 켰다)은 제한이 없는 판과 같다. 실수 제한으로 끝난 화면(failure)은 판이 이미
 * 처음으로 돌아가 있으므로 끝난 순간의 횟수와 제한을 적는다.
 * 끝난 판(finished)은 숫자를 적는다. 오답 횟수 표시를 끄면(클래식) 칸을 남겨 두고 가린다 — 내부 집계와 기록은 그대로다(설계 §6-4)
 * @param {import("../core/game.js").Game} g
 * @param {{ exercise: boolean, empty: number, mistakeMode: import("../core/game.js").MistakeMode, mistakeLimit: number,
 *   showMistakes: boolean, showTimer: boolean, finished: boolean, failure?: { mistakes: number, limit: number } | null }} o
 */
export const projectHud = (
  g,
  { exercise, empty, mistakeMode, mistakeLimit, showMistakes, showTimer, finished, failure = null }
) => {
  const limit = failure ? failure.limit : exercise ? 0 : activeMistakeLimit(g, mistakeLimit);
  const mistakes = failure ? failure.mistakes : g.mistakes;
  const revealed = finished || limit > 0 || mistakeMode === "wrong";
  const count = limit ? `${mistakes}/${limit}` : String(mistakes);
  return {
    difficulty: levelName(g.difficulty),
    leftLabel: exercise ? "목표" : "남은 칸",
    left: exercise ? "한 수" : String(empty),
    mistakes: revealed ? count : MISTAKES_LATER,
    mistakesInvisible: !showMistakes,
    timeInvisible: !showTimer,
  };
};

/**
 * 판 칸을 감싼 요소의 상태 클래스·접근성(판 전체)
 * @param {{ noteMode: boolean, multi: boolean, multiMode: boolean, focused: number, colorMode: boolean, viewingCandidates: boolean, finished: boolean }} o
 * multi: 두 칸 이상 골랐다 · multiMode: 다중 선택 모드 · finished: 다 푼 판(결과 카드 뒤에 색칠이 남아 보이지 않게, css `.board.is-finished .cell-mark`)
 */
export const boardClasses = o => ({
  "is-note-mode": o.noteMode,
  "is-multi-selected": o.multi,
  "is-multi-mode": o.multiMode,
  "has-digit-focus": o.focused !== 0,
  "is-color-mode": o.colorMode,
  "is-candidate-view": o.viewingCandidates,
  "is-finished": o.finished,
});
