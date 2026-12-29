// 풀이 화면 컨트롤의 표현(AICO-04E E2): 읽기 값 → 버튼·숫자 현황·후보 위치·색 견본의 상태(순수) → DOM, 키 안내.
// 컨트롤을 만드는 것과 누르면 무엇을 하는가(명령 연결)는 js/ui/game.js에 그대로 있다 — 여기는 지금 상태에서 어떻게 보이는가(눌림·꺼짐·이름·글)만 다룬다.
// 입력 정책(어느 키가 무엇을 바꾸는가)은 js/ui/play-input.js·core, 상태 정리·저장 예약은 game.js render가 쥔다. 상태·콜백을 갖지 않는다.
import { COLORS, digitCells } from "../core/game.js";
import { keyGuideRows, keycap } from "./keycap.js";
import { keyLabel } from "../input/keymap.js";
import { candidateCells, countFiltered } from "./play-board.js";
import { setSegmented } from "./components.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";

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
 *   viewing: boolean,
 *   removeNotes: boolean,
 *   activeDigit: number,
 *   digitFocus: number,
 *   digitFirst: boolean,
 *   locked: boolean,
 *   finished: boolean,
 *   hinting: boolean,
 *   editing: boolean,
 *   eliminates: boolean,
 *   hypothesis: boolean,
 *   finding: import("./play-hint.js").HintType | null,
 *   noteKey: (digit: number) => { pressed: string, label: string },
 * }} ControlInput
 * shown: 지금 화면에 보이는 메모 · viewingCandidates: 후보 위치 보기를 지금 보이는가(boardHighlights) · viewing: 보기 모드(버튼 "보기")
 * · locked: 일시정지 또는 결과
 * · hinting: 힌트를 보는 중 · eliminates: 후보 제거 연습 판 · hypothesis: 가설 중 · finding: 힌트를 찾는 중인 종류
 * · noteKey: 메모 모드 숫자 키의 눌림·이름(메모를 어느 칸에 어떻게 넣는가는 core noteTargets가 정한다 — 메모 모드일 때만 부른다)
 */

/**
 * @typedef {{ disabled: boolean, label: string, pressed: string | null, title: string | null, meta: string, done: boolean }} PadKeyView
 * @typedef {{ meta: string, label: string, pressed: string, disabled: boolean }} DigitChipView
 */

/** @typedef {"view" | "multi" | "color" | "hypothesis" | null} AuxMode 보조 줄에 보일 내용(없으면 자리만) */

/**
 * 보조 줄(#mode-tools)의 내용: 자리는 늘 같고(넓은 화면 두 줄, 좁은 화면 한 줄), 모드가 겹치면 위에서부터 먼저 맞는 하나만 보인다.
 * 1) 힌트·일시정지·결과: 비운다  2) 보기(색칠 중에는 보기가 쉰다)  3) 다중 선택 모드(색칠 중 범위 칠하기에도 쓴다)
 * 4) 색칠  5) 가설(위 모드에 가리면 "가설" 버튼의 눌림이 상태를 보이고, 다시 누르면 그 모드를 끄고 이 줄을 연다)
 * 6) 모드 없이 여러 칸을 고른 상태(Shift·드래그·R·C·B)  7) 그 밖에는 비운다(넓은 화면은 안내 글)
 * @param {Pick<ControlInput, "locked" | "hinting" | "viewing" | "colorMode" | "multiMode" | "hypothesis" | "selection">} i
 * @returns {AuxMode}
 */
export const auxMode = i => {
  if (i.locked || i.hinting) return null;
  if (i.viewing && !i.colorMode) return "view";
  if (i.multiMode) return "multi";
  if (i.colorMode) return "color";
  if (i.hypothesis) return "hypothesis";
  return i.selection.size > 1 ? "multi" : null;
};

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
  /** 보기 모드: 숫자 패드의 숫자가 입력이 아니라 강조가 된다(색칠 중에는 색이 먼저) */
  const viewing = i.viewing && !colorMode;
  /**
   * 숫자 현황 칸과 보기 모드의 패드 키가 같은 말을 쓴다: 배치 수와 위치 강조, 후보 위치 보기는 실제 보이는 칸 수
   * @type {DigitChipView[]}
   */
  const digits = placed.slice(1).map((cells, k) => {
    const d = k + 1;
    const bit = 1 << k;
    const count = viewingNotes ? candidateCells(pool, bit).length : cells.length;
    return {
      meta: viewingNotes ? `${count}칸` : `${count}/9`,
      label: viewingNotes ? `후보 ${d}, ${count}칸` : `${d}, ${count}개 배치, 위치 강조`,
      pressed: String(viewingNotes ? Boolean((candidateMask ?? 0) & bit) : i.digitFocus === d),
      disabled: idle,
    };
  });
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
    hypothesisPressed: String(i.hypothesis),
    aux: auxMode(i),
    /** 켜진 모드가 없을 때의 안내 글(넓은 화면에서만 보인다 — css/play.css) */
    auxEmptyInvisible: idle || editing || auxMode(i) !== null,
    pickPressed: String(pickingColor),
    viewPressed: String(viewing),
    viewKind: viewingNotes ? "candidate" : "placed",
    /** 보기·풀이 도구 */
    toolsDisabled: locked || hinting || editing,
    candidateToolsInvisible: !i.viewingCandidates,
    candidateToolsDisabled: !i.viewingCandidates,
    multiCandidatePressed: String(i.multiCandidate),
    candidateCountPressed: [2, 3].map(n => String(candidateCount === n)),
    /** 좁은 화면의 순환 버튼: 전체 → 2개 → 3개 → 전체 */
    candidateCycle: {
      count: String(candidateCount),
      text: candidateCount ? `${candidateCount}개` : "전체",
      icon: candidateCount === 2 ? "notes-2" : candidateCount === 3 ? "notes-3" : "notes-all",
      label: `후보 개수: ${candidateCount ? `${candidateCount}개인 칸만` : "전체"}`,
      pressed: String(candidateCount > 0),
    },
    digitStripCandidateMode: i.viewingCandidates,
    digitStripInvisible: colorMode,
    colorStripInvisible: !colorMode,
    removeDisabled: !canRemove || locked || hinting,
    removePressed: String(i.removeNotes),
    padDigitFirst: i.digitFirst,
    padColor: colorMode,
    padCandidate: viewing && viewingNotes,
    activeDigitText: i.activeDigit && arming && !hinting && !locked ? `입력 숫자 ${i.activeDigit}` : "입력 숫자 고르기",
    applyDisabled: !arming || hinting || locked || !i.activeDigit || i.head < 0,
    digits,
    undoDisabled: i.finished || g.history.length === 0,
    redoDisabled: i.finished || g.future.length === 0,
    eraseLabel: colorMode ? "색 지우기" : noteMode ? "후보 메모 지우기" : "지우기",
    eraseDisabled: idle || pickingColor,
    /** @type {PadKeyView[]} */
    pad: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n, k) => {
      // 키 아래 줄: 남은 개수(다 놓았으면 체크). 후보 보기는 칸 수, 색칠은 숫자 개수와 무관하므로 비운다
      const left = Math.max(0, 9 - placed[n].length);
      // 직접 입력(문제를 옮겨 적는 중)에는 남은 개수가 뜻이 없다: 개수·체크 없이 숫자만
      const done = !editing && !colorMode && !(viewing && viewingNotes) && left === 0;
      const meta = editing || colorMode || done ? "" : viewing && viewingNotes ? digits[k].meta : `${left}개`;
      if (viewing) {
        const { label, pressed } = digits[k];
        return { disabled: idle, label, pressed, title: null, meta, done };
      }
      const disabled = idle || (colorMode ? n > COLORS || (pickingColor && !g.colors.includes(n)) : multi && !noteMode);
      const noteState = noteMode && !arming ? i.noteKey(n) : null;
      if (noteState)
        return { disabled, label: noteState.label, pressed: noteState.pressed, title: noteState.label, meta, done };
      const count = left ? `${left}개 남음` : "다 놓음";
      return {
        disabled,
        label: editing
          ? `${n} 넣기`
          : colorMode
            ? `색 ${n} ${pickingColor ? "칸 선택" : "칠하기"}`
            : arming
              ? `입력 숫자 ${n} 선택, ${count}`
              : `${n} ${noteMode ? "메모" : "넣기"}, ${count}`,
        pressed: arming ? String(n === i.activeDigit) : null,
        title: null,
        meta,
        done,
      };
    }),
    pauseDisabled: locked || editing,
    hintDisabled: locked || editing || i.eliminates || i.finding === "digit",
    stepDisabled: locked || editing || i.finding === "step",
    colorDisabled: idle || editing,
    /** 해법 연습·따라 하며 배우기·직접 입력에서는 쓰지 않는다 */
    hypothesisDisabled: idle || editing || g.practice !== null,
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
 *   viewBtn: HTMLButtonElement, hypothesisBtn: HTMLButtonElement, viewKind: HTMLElement, pickBtn: HTMLButtonElement, toolsBtn: HTMLButtonElement,
 *   auxRows: Record<Exclude<AuxMode, null>, HTMLElement>,
 *   guideMode: HTMLElement, candidateTools: HTMLElement, candidateMultiBtn: HTMLButtonElement, candidateSelectBtn: HTMLButtonElement,
 *   candidateCountBtns: HTMLButtonElement[], candidateCycleBtn: HTMLButtonElement, auxEmpty: HTMLElement,
 *   digitStrip: HTMLElement, colorStrip: HTMLElement, digitChips: HTMLButtonElement[],
 *   colorChips: HTMLButtonElement[], colorErase: HTMLButtonElement,
 *   padEl: HTMLElement, activeDigitEl: HTMLElement, applyDigitBtn: HTMLButtonElement, removeBtn: HTMLButtonElement,
 *   padKeys: HTMLButtonElement[], eraseKey: HTMLButtonElement,
 *   undoBtn: HTMLButtonElement, redoBtn: HTMLButtonElement, pauseBtn: HTMLButtonElement, hintBtn: HTMLButtonElement,
 *   stepBtn: HTMLButtonElement,
 *   unitBtns: HTMLButtonElement[],
 * }} ControlRefs
 * unitBtns: 행·열·상자·전체 · auxRows: 보조 줄의 모드별 내용(한 칸에 겹쳐 둔다)
 */

/**
 * 보조 줄에서 지금 모드의 내용만 보인다. 나머지는 자리에 겹친 채 감추고 탭 순서·읽기에서 뺀다
 * (그 안에 있던 포커스는 줄을 연 버튼으로 돌려준다)
 * @param {Pick<ControlRefs, "auxRows" | "viewBtn" | "multiBtn" | "colorBtn" | "hypothesisBtn">} r @param {AuxMode} mode
 */
export const showAux = (r, mode) => {
  const owners = { view: r.viewBtn, multi: r.multiBtn, color: r.colorBtn, hypothesis: r.hypothesisBtn };
  for (const name of /** @type {const} */ (["view", "multi", "color", "hypothesis"])) {
    const row = r.auxRows[name];
    const off = name !== mode;
    if (off && row.contains(document.activeElement)) owners[name].focus({ preventScroll: true });
    row.classList.toggle("is-invisible", off);
    row.inert = off;
  }
};

/**
 * 후보 개수 순환 버튼: 지금 상태를 아이콘·글·눌림·이름에 함께 적는다
 * @param {HTMLButtonElement} b @param {ReturnType<typeof controlsView>["candidateCycle"]} v
 */
const drawCycle = (b, v) => {
  if (b.dataset.count === v.count) return;
  b.dataset.count = v.count;
  b.querySelector(".icon")?.replaceWith(icon(/** @type {import("./icons.js").IconName} */ (v.icon)));
  /** @type {HTMLElement} */ (b.querySelector(".btn-label")).textContent = v.text;
  b.setAttribute("aria-label", v.label);
  b.setAttribute("aria-pressed", v.pressed);
};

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
  r.viewBtn.setAttribute("aria-pressed", v.viewPressed);
  r.hypothesisBtn.setAttribute("aria-pressed", v.hypothesisPressed);
  r.pickBtn.setAttribute("aria-pressed", v.pickPressed);
  showAux(r, v.aux);
  r.auxEmpty.classList.toggle("is-invisible", v.auxEmptyInvisible);
  setSegmented(r.viewKind, v.viewKind);
  r.candidateTools.classList.toggle("is-invisible", v.candidateToolsInvisible);
  r.candidateMultiBtn.disabled = r.candidateSelectBtn.disabled = v.candidateToolsDisabled;
  r.candidateMultiBtn.setAttribute("aria-pressed", v.multiCandidatePressed);
  r.candidateCountBtns.forEach((b, k) => {
    b.disabled = v.candidateToolsDisabled;
    b.setAttribute("aria-pressed", v.candidateCountPressed[k]);
  });
  drawCycle(r.candidateCycleBtn, v.candidateCycle);
  r.candidateCycleBtn.disabled = v.candidateToolsDisabled;
  r.digitStrip.classList.toggle("is-candidate-mode", v.digitStripCandidateMode);
  r.digitStrip.classList.toggle("is-invisible", v.digitStripInvisible);
  r.digitStrip.inert = v.digitStripInvisible;
  r.colorStrip.classList.toggle("is-invisible", v.colorStripInvisible);
  r.colorStrip.inert = v.colorStripInvisible;
  keys();
  r.removeBtn.disabled = v.removeDisabled;
  r.removeBtn.setAttribute("aria-pressed", v.removePressed);
  r.padEl.classList.toggle("is-digit-first", v.padDigitFirst);
  r.padEl.classList.toggle("is-color", v.padColor);
  r.padEl.classList.toggle("is-candidate-mode", v.padCandidate);
  r.activeDigitEl.textContent = v.activeDigitText;
  r.applyDigitBtn.disabled = v.applyDisabled;
  r.toolsBtn.disabled = r.viewBtn.disabled = v.toolsDisabled;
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
    const meta = /** @type {HTMLElement} */ (b.querySelector(".btn-meta"));
    b.classList.toggle("is-done", p.done);
    if (!p.done) meta.textContent = p.meta;
    else if (!meta.querySelector(".icon")) meta.replaceChildren(icon("check"));
    if (p.pressed === null) b.removeAttribute("aria-pressed");
    else b.setAttribute("aria-pressed", p.pressed);
    if (p.title === null) b.removeAttribute("title");
    else b.setAttribute("title", p.title);
  });
  r.pauseBtn.disabled = v.pauseDisabled;
  r.hintBtn.disabled = v.hintDisabled;
  r.stepBtn.disabled = v.stepDisabled;
  r.colorBtn.disabled = r.pickBtn.disabled = v.colorDisabled;
  r.hypothesisBtn.disabled = v.hypothesisDisabled;
  r.colorChips.forEach((chip, k) => {
    chip.disabled = v.colorChips[k].disabled;
    chip.setAttribute("aria-label", v.colorChips[k].label);
  });
  r.colorErase.disabled = v.colorEraseDisabled;
  r.eraseKey.disabled = v.eraseDisabled;
  for (const b of [r.noteBtn, r.multiBtn, ...r.unitBtns]) b.disabled = v.unitDisabled;
  r.noteBtn.disabled = v.noteDisabled;
};

/** 메모 버튼에 두 키를 함께 넣을 수 있는 글자 수("N" + "Space") */
const NOTE_CAPS = 6;

/**
 * 키 안내와 단축키 키캡. 키 배치(keymap)가 바뀌었을 때만 다시 그린다(같은 keymap 객체면 아무것도 안 한다)
 * @param {{
 *   rows: HTMLElement,
 *   keyed: Array<[HTMLButtonElement, import("../input/keymap.js").ActionId]>,
 *   note: HTMLButtonElement,
 * }} o rows: 안내 줄 칸 · keyed: 버튼과 그 버튼의 동작(첫 번째 키를 키캡으로) · note: 메모 버튼(두 키를 모두, 설명에도)
 */
export const createKeyGuide = ({ rows, keyed, note }) => {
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
      // 메모는 두 키(N · Space)를 다 보인다. 바꾼 키 이름이 길어 칸에 안 들어가면 첫 키만 남기고 설명에 모두 적는다
      const names = keymap.NOTE.map(keyLabel);
      const caps = names.join("").length <= NOTE_CAPS ? keymap.NOTE : keymap.NOTE.slice(0, 1);
      note.querySelector("kbd")?.replaceChildren(...caps.map(keycap));
      if (names.length) note.title = `메모 모드 (${names.join(" · ")})`;
      else note.removeAttribute("title");
    },
  };
};
