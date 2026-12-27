// 풀이 화면 컨트롤의 표현(AICO-04E E2): 읽기 값 → 버튼·숫자 현황·후보 위치·색 견본의 상태(순수) → DOM, 키 안내.
// 컨트롤을 만드는 것과 누르면 무엇을 하는가(명령 연결)는 js/ui/game.js에 그대로 있다 — 여기는 지금 상태에서 어떻게 보이는가(눌림·꺼짐·이름·글)만 다룬다.
// 입력 정책(어느 키가 무엇을 바꾸는가)은 js/ui/play-input.js·core, 상태 정리·저장 예약은 game.js render가 쥔다. 상태·콜백을 갖지 않는다.
import { COLORS, digitCells } from "../core/game.js";
import { keyGuideRows, keycap, textcap } from "./keycap.js";
import { candidateCells, countFiltered } from "./play-board.js";
import { el } from "./dom.js";

/**
 * 한 번 그릴 때의 읽기 값(컨트롤 상태를 정하는 데 필요한 만큼만 — 상태·getter·명령이 아니다)
 * @typedef {{
 *   g: import("../core/game.js").Game,
 *   shown: number[],
 *   selection: ReadonlySet<number>,
 *   head: number,
 *   colorMode: boolean,
 *   noteMode: boolean,
 *   multiMode: boolean,
 *   pickingColor: boolean,
 *   candidateMask: number | null,
 *   multiCandidate: boolean,
 *   candidateCount?: number,
 *   viewingCandidates: boolean,
 *   removeNotes: boolean,
 *   activeDigit: number,
 *   digitFocus: number,
 *   digitFirst: boolean,
 *   locked: boolean,
 *   finished: boolean,
 *   hinting: boolean,
 *   editing: boolean,
 *   eliminates: boolean,
 *   finding: import("./play-hint.js").HintType | null,
 *   noteKey: (digit: number) => { pressed: string, label: string },
 * }} ControlInput
 * shown: 지금 화면에 보이는 메모 · viewingCandidates: 후보 위치 보기를 지금 보이는가(boardHighlights) · locked: 일시정지 또는 결과
 * · hinting: 힌트를 보는 중 · eliminates: 후보 제거 연습 판 · finding: 힌트를 찾는 중인 종류
 * · noteKey: 메모 모드 숫자 키의 눌림·이름(메모를 어느 칸에 어떻게 넣는가는 core noteTargets가 정한다 — 메모 모드일 때만 부른다)
 */

/**
 * @typedef {{ disabled: boolean, label: string, pressed: string | null, title: string | null }} PadKeyView
 * @typedef {{ meta: string, label: string, pressed: string, disabled: boolean }} DigitChipView
 */

/**
 * 컨트롤 전체의 상태. 같은 판단(잠금·힌트·색칠·고르기 중)을 여러 컨트롤이 따르므로 한 곳에서 한 번 정한다
 * @param {ControlInput} i
 */
export const controlsView = i => {
  const { g, shown, selection, locked, hinting, editing, colorMode, noteMode, pickingColor, candidateMask } = i;
  const multi = selection.size > 1;
  const arming = i.digitFirst && !colorMode && !multi && !i.multiMode;
  const canRemove = multi && noteMode;
  const mode = colorMode ? "색칠" : noteMode ? "메모" : "숫자";
  const placed = digitCells(g);
  const viewingNotes = candidateMask !== null;
  const candidateCount = i.candidateCount ?? 0;
  // 숫자 버튼의 칸 수는 후보 개수 필터를 따른다
  const pool = countFiltered(shown, candidateCount);
  // 색 견본·되돌리기 쪽 꺼짐의 바탕: 잠금·힌트·편집이면 모두 끈다
  const idle = locked || hinting;
  const fillAllOff = locked || editing || i.eliminates || hinting;
  return {
    /** 키 안내의 입력 모드 줄 */
    guideMode: multi
      ? `${mode} · ${selection.size}칸`
      : i.digitFirst && !colorMode && i.activeDigit
        ? `${mode} · 입력 숫자 ${i.activeDigit}`
        : mode,
    notePressed: String(noteMode),
    multiPressed: String(i.multiMode),
    colorPressed: String(colorMode),
    /** 색칠 모드: 숫자 현황 자리에 색 견본(자리는 그대로) */
    stripLabel: colorMode ? "같은 색 선택" : "후보 위치 보기",
    stripPressed: String(colorMode ? pickingColor : viewingNotes),
    stripDisabled: locked || hinting || editing,
    candidateToolsInvisible: !i.viewingCandidates,
    candidateToolsDisabled: !i.viewingCandidates,
    multiCandidatePressed: String(i.multiCandidate),
    candidateCountPressed: [2, 3].map(n => String(candidateCount === n)),
    digitStripCandidateMode: i.viewingCandidates,
    digitStripInvisible: colorMode,
    colorStripInvisible: !colorMode,
    removeDisabled: !canRemove || locked || hinting,
    removePressed: String(i.removeNotes),
    padDigitFirst: i.digitFirst,
    activeDigitText: i.activeDigit && arming && !hinting && !locked ? `입력 숫자 ${i.activeDigit}` : "입력 숫자 고르기",
    applyDisabled: !arming || hinting || locked || !i.activeDigit || i.head < 0,
    /**
     * 숫자 현황은 배치 수만, 후보 위치 보기는 실제 보이는 칸 수만 센다
     * @type {DigitChipView[]}
     */
    digits: placed.slice(1).map((cells, k) => {
      const d = k + 1;
      const bit = 1 << k;
      const count = viewingNotes ? candidateCells(pool, bit).length : cells.length;
      return {
        meta: viewingNotes ? `${count}칸` : `${count}/9`,
        label: viewingNotes ? `후보 ${d}, ${count}칸` : `${d}, ${count}개 배치, 위치 강조`,
        pressed: String(viewingNotes ? Boolean((candidateMask ?? 0) & bit) : i.digitFocus === d),
        disabled: idle,
      };
    }),
    undoDisabled: i.finished || g.history.length === 0,
    redoDisabled: i.finished || g.future.length === 0,
    eraseLabel: colorMode ? "색 지우기" : noteMode ? "후보 메모 지우기" : "지우기",
    eraseDisabled: idle || pickingColor,
    /** @type {PadKeyView[]} */
    pad: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => {
      const disabled = idle || (colorMode ? n > COLORS || (pickingColor && !g.colors.includes(n)) : multi && !noteMode);
      const noteState = noteMode && !arming ? i.noteKey(n) : null;
      if (noteState) return { disabled, label: noteState.label, pressed: noteState.pressed, title: noteState.label };
      return {
        disabled,
        label: colorMode
          ? `색 ${n} ${pickingColor ? "칸 선택" : "칠하기"}`
          : arming
            ? `입력 숫자 ${n} 선택`
            : `${n} ${noteMode ? "메모" : "넣기"}`,
        pressed: arming ? String(n === i.activeDigit) : null,
        title: null,
      };
    }),
    pauseDisabled: locked || editing,
    hintDisabled: locked || editing || i.eliminates || i.finding === "digit",
    stepDisabled: locked || editing || i.finding === "step",
    fillAllDisabled: fillAllOff,
    fillDisabled: locked || editing || fillAllOff || ![...selection].some(c => !g.board[c] && !g.noteDefined[c]),
    colorDisabled: idle || editing,
    colorChips: Array.from({ length: COLORS }, (_, k) => ({
      label: `색 ${k + 1} ${pickingColor ? "칸 선택" : "칠하기"}`,
      disabled: idle || editing || (pickingColor && !g.colors.includes(k + 1)),
    })),
    colorEraseDisabled: idle || editing || pickingColor,
    unitDisabled: idle,
    noteDisabled: idle || editing || i.eliminates,
  };
};

/**
 * 컨트롤 DOM 묶음(game.js가 만든 요소를 그대로 넘긴다 — 새 요소를 만들지 않는다)
 * @typedef {{
 *   noteBtn: HTMLButtonElement, multiBtn: HTMLButtonElement, colorBtn: HTMLButtonElement,
 *   stripMode: HTMLButtonElement, stripModeLabel: HTMLElement, toolsBtn: HTMLButtonElement,
 *   guideMode: HTMLElement, candidateTools: HTMLElement, candidateMultiBtn: HTMLButtonElement, candidateSelectBtn: HTMLButtonElement,
 *   candidateCountBtns: HTMLButtonElement[],
 *   digitStrip: HTMLElement, colorStrip: HTMLElement, digitChips: HTMLButtonElement[],
 *   colorChips: HTMLButtonElement[], colorErase: HTMLButtonElement,
 *   padEl: HTMLElement, activeDigitEl: HTMLElement, applyDigitBtn: HTMLButtonElement, removeBtn: HTMLButtonElement,
 *   padKeys: HTMLButtonElement[], eraseKey: HTMLButtonElement,
 *   undoBtn: HTMLButtonElement, redoBtn: HTMLButtonElement, pauseBtn: HTMLButtonElement, hintBtn: HTMLButtonElement,
 *   stepBtn: HTMLButtonElement, fillBtn: HTMLButtonElement, fillAllBtn: HTMLButtonElement,
 *   unitBtns: HTMLButtonElement[],
 * }} ControlRefs
 * unitBtns: 행·열·상자·전체
 */

/**
 * 컨트롤 DOM 위쪽 절반(모드·후보 위치·색 견본 자리·패드 머리)을 상태대로 갱신한다. 요소마다 쓰는 순서(속성이 생기는 순서)는 이전 render와 같다.
 * 키 안내({@link createKeyGuide})는 원래 그리던 자리(색 견본 다음, 지우기 줄 앞)에서 `keys`로 부른다
 * @param {ControlRefs} r @param {ReturnType<typeof controlsView>} v @param {() => void} keys 키 안내를 그리는 자리
 */
export const drawControls = (r, v, keys) => {
  r.noteBtn.setAttribute("aria-pressed", v.notePressed);
  r.multiBtn.setAttribute("aria-pressed", v.multiPressed);
  r.guideMode.textContent = v.guideMode;
  r.colorBtn.setAttribute("aria-pressed", v.colorPressed);
  r.stripModeLabel.textContent = v.stripLabel;
  r.stripMode.setAttribute("aria-pressed", v.stripPressed);
  r.candidateTools.classList.toggle("is-invisible", v.candidateToolsInvisible);
  r.candidateMultiBtn.disabled = r.candidateSelectBtn.disabled = v.candidateToolsDisabled;
  r.candidateMultiBtn.setAttribute("aria-pressed", v.multiCandidatePressed);
  r.candidateCountBtns.forEach((b, k) => {
    b.disabled = v.candidateToolsDisabled;
    b.setAttribute("aria-pressed", v.candidateCountPressed[k]);
  });
  r.digitStrip.classList.toggle("is-candidate-mode", v.digitStripCandidateMode);
  r.digitStrip.classList.toggle("is-invisible", v.digitStripInvisible);
  r.digitStrip.inert = v.digitStripInvisible;
  r.colorStrip.classList.toggle("is-invisible", v.colorStripInvisible);
  r.colorStrip.inert = v.colorStripInvisible;
  keys();
  // 자리를 늘 보인다(꺼진 채) — 감추면 [되돌리기 · 다시 하기 · 전체 채우기] 줄의 오른쪽이 비어 줄이 기울어 보인다
  r.removeBtn.disabled = v.removeDisabled;
  r.removeBtn.setAttribute("aria-pressed", v.removePressed);
  r.padEl.classList.toggle("is-digit-first", v.padDigitFirst);
  r.activeDigitEl.textContent = v.activeDigitText;
  r.applyDigitBtn.disabled = v.applyDisabled;
  r.toolsBtn.disabled = r.stripMode.disabled = v.stripDisabled;
};

/**
 * 판 아래쪽 컨트롤(숫자 현황·되돌리기·패드·행동·색 견본). drawControls 뒤, 판 가림(inert) 뒤에 그린다
 * @param {ControlRefs} r @param {ReturnType<typeof controlsView>} v
 */
export const drawActions = (r, v) => {
  r.digitChips.forEach((chip, k) => {
    const d = v.digits[k];
    /** @type {HTMLElement} */ (chip.querySelector(".btn-meta")).textContent = d.meta;
    chip.setAttribute("aria-label", d.label);
    chip.title = d.label;
    chip.setAttribute("aria-pressed", d.pressed);
    chip.disabled = d.disabled;
  });
  r.undoBtn.disabled = v.undoDisabled;
  r.redoBtn.disabled = v.redoDisabled;
  r.eraseKey.setAttribute("aria-label", v.eraseLabel);
  r.eraseKey.title = v.eraseLabel;
  r.padKeys.forEach((b, k) => {
    const p = v.pad[k];
    b.setAttribute("aria-label", p.label);
    b.disabled = p.disabled;
    if (p.pressed === null) b.removeAttribute("aria-pressed");
    else b.setAttribute("aria-pressed", p.pressed);
    if (p.title === null) b.removeAttribute("title");
    else b.setAttribute("title", p.title);
  });
  r.pauseBtn.disabled = v.pauseDisabled;
  r.hintBtn.disabled = v.hintDisabled;
  r.stepBtn.disabled = v.stepDisabled;
  r.fillBtn.disabled = v.fillDisabled;
  r.fillAllBtn.disabled = v.fillAllDisabled;
  r.colorBtn.disabled = v.colorDisabled;
  r.colorChips.forEach((chip, k) => {
    chip.disabled = v.colorChips[k].disabled;
    chip.setAttribute("aria-label", v.colorChips[k].label);
  });
  r.colorErase.disabled = v.colorEraseDisabled;
  r.eraseKey.disabled = v.eraseDisabled;
  for (const b of [r.noteBtn, r.multiBtn, ...r.unitBtns]) b.disabled = v.unitDisabled;
  r.noteBtn.disabled = v.noteDisabled;
};

/**
 * 키 안내와 단축키 키캡. 키 배치(keymap)가 바뀌었을 때만 다시 그린다(같은 keymap 객체면 아무것도 안 한다)
 * @param {{
 *   rows: HTMLElement,
 *   keyed: Array<[HTMLButtonElement, import("../input/keymap.js").ActionId]>,
 *   fillAll: HTMLButtonElement,
 *   fillSelected: HTMLButtonElement,
 * }} o rows: 안내 줄 칸 · keyed: 버튼과 그 버튼의 동작(첫 번째 키를 키캡으로) · fillAll·fillSelected: 후보 채우기(F) 버튼 둘
 */
export const createKeyGuide = ({ rows, keyed, fillAll, fillSelected }) => {
  let keysFor = /** @type {unknown} */ (null);
  return {
    /** @param {import("../input/keymap.js").Keymap} keymap */
    render(keymap) {
      if (keysFor === keymap) return;
      keysFor = keymap;
      rows.replaceChildren(
        ...keyGuideRows(keymap).map(([label, caps]) =>
          el("div", {}, el("span", { class: "keys-label", text: label }), ...caps)
        )
      );
      // 버튼 안 단축키는 첫 번째 키를 키캡으로(tetri-sharp와 같은 모양 — 화살표 키는 아이콘)
      for (const [btn, id] of keyed) {
        const code = keymap[id][0];
        btn.querySelector("kbd")?.replaceChildren(...(code ? [keycap(code)] : []));
      }
      const fillCode = keymap.FILL[0];
      fillAll.querySelector("kbd")?.replaceChildren(...(fillCode ? [keycap(fillCode)] : []));
      fillSelected
        .querySelector("kbd")
        ?.replaceChildren(...(fillCode ? [textcap("Shift"), el("span", { text: "+" }), keycap(fillCode)] : []));
    },
  };
};
