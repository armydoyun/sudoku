// 게임 화면: 판 그리기, 칸 고르기, 숫자·후보 메모 넣기(키보드·숫자 패드), 되돌리기·다시 하기, 시간, 일시정지, 결과 카드.
// 키보드만으로 끝까지 할 수 있다. 고정 키: 1–9 넣기 · 0 지우기 · Shift+숫자(이번만 반대 모드) · Esc 메뉴 · Ctrl+Z 되돌리기 · Ctrl+Y(Ctrl+Shift+Z) 다시 하기.
// 칸 옮기기·메모 모드·지우기·되돌리기·다시 하기·힌트·일시정지는 설정의 키 배치(js/input/keymap.js)를 따른다.
// 힌트 두 가지(설명은 판 위 그림 — js/ui/hint-overlay.js):
//   다음 숫자(H): 1) 확정할 수 있는 칸과 필요한 해법 2) 근거를 장면으로 하나씩(H 다음, Shift+H 이전) 3) 넣기
//   다음 한 수(G): 1) 지금 쓸 수 있는 해법과 살펴볼 곳 2) 근거 그림 3) 적용(후보 제거는 메모에, 확정은 판에)
import { button, confirmButton, dropdown, iconButton, textInput, toggle } from "./components.js";
import { RESULT_EXTRAS, nextLabelOf } from "../core/ledger.js";
import { checkCustom, customProblem } from "../core/custom.js";
import { byId as $, el, fieldRow, fillDialog } from "./dom.js";
import { CELLS, PEERS } from "../core/sudoku.js";
import {
  COLORS,
  applyHintStep,
  clearCells,
  digitCells,
  displayedNotes,
  emptyCount,
  errorCells,
  fillNotes,
  createGame,
  hasProgress,
  isComplete,
  logicalCandidates,
  noteDigits,
  normalizeView,
  noteRevision,
  outOfMistakes,
  paintCells,
  place,
  restartGame,
  resetNotes,
  restoreCheckpoint,
  saveCheckpoint,
  noteTargets,
  setNotes,
  toggleNote,
  redo,
  toggleNotes,
  undo,
  unsetNotes,
  clearAllColors,
  clearAllNotes,
} from "../core/game.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_ORDER, levelName } from "./puzzle-names.js";
import { compileKeymap } from "../input/keymap.js";
import { keyGuideRows, keycap, textcap } from "./keycap.js";
import { TIER_NAMES } from "../core/logic/index.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";
import { cellName, josa, unitName } from "../core/logic/grid.js";
import { isAbort, requestHint } from "../app/generate-client.js";
import { copyText } from "../app/links.js";
import { createClock } from "../app/clock.js";
import { techniqueName, techniqueTier } from "../core/hint.js";
import { NAME_NOTE } from "../core/glossary.js";
import { practiceProgress, practiceScene } from "../core/practice.js";
import { explainStepForDetail } from "../core/hint-explanation.js";
import { createOverlay } from "./hint-overlay.js";
import { createBoardLines } from "./board-lines.js";
import { bindLocationPeek } from "./hint-peek.js";
import { createResultSwitch, renderExplanation, resultOnly } from "./hint-scene.js";
import { createTimeline } from "./hint-timeline.js";
import { createCellPicker } from "./cell-picker.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/game.js").PlayView} PlayView */
/** 선택·모드만 바꿨을 때 판을 저장하기까지 기다리는 시간(ms): 드래그·연속 이동마다 쓰지 않고 멈춘 뒤 한 번 */
const VIEW_SAVE_DELAY = 600;
/** @typedef {import("../app/settings.js").Settings} Settings */

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * 결과 카드의 풀이 요약(설계 §7-6): 이 판에 쓴 중급 이상 해법과 횟수(어려운 것부터 다섯 가지까지). 기초 해법만 썼으면 그렇게 말한다.
 * 집계 주체는 풀이기다(사용자가 쓴 해법이 아니다). 해법 이름은 공용 해법 상세로 이어지는 버튼이고, 열어 봐도 완료 기록은 그대로다.
 * 카운트가 없는 예전 판이나 모르는 해법 ID는 요약 없이 비운다
 * @param {HTMLElement} container
 * @param {Record<string, number> | null | undefined} counts
 * @param {(id: string) => void} onOpen
 */
const renderTechniques = (container, counts, onOpen) => {
  container.replaceChildren();
  if (!counts) return;
  const used = Object.entries(counts)
    .map(([id, n]) => ({ id, t: ALL_TECHNIQUE_BY_ID[id], n }))
    .filter(({ t }) => t);
  if (!used.length) return;
  const hard = used.filter(({ t }) => t.tier >= 2).sort((a, b) => b.t.tier - a.t.tier || b.t.score - a.t.score);
  if (!hard.length) {
    container.append("풀이기가 사용한 해법: 기초 해법만");
    return;
  }
  container.append("풀이기가 사용한 해법: ");
  hard.slice(0, 5).forEach(({ id, t, n }, k) => {
    if (k) container.append(" · ");
    container.append(
      button({
        label: `${t.name} ${n}번`,
        size: "s",
        class: "result-technique",
        "data-technique": id,
        "aria-description": "해법 설명과 예제를 열어요",
        onClick: () => onOpen(id),
      })
    );
  });
  if (hard.length > 5) container.append(` 외 ${hard.length - 5}가지`);
};

/**
 * @param {{
 *   getSettings: () => Settings,
 *   onChange: (game: Game) => void,
 *   onAutoCandidates: (on: boolean) => void,
 *   onHintDetail?: (detail: "full" | "brief") => void,
 *   onWin: (game: Game, outcome: { direct: boolean } | null) => Promise<Omit<ReturnType<typeof import("../core/records.js").recordWin>, "records"> & {
 *     daily: null | { key: string, first: boolean, isBest: boolean, previous: number | null, streak: number },
 *     achievements: string[],
 *     duplicate?: boolean,
 *   }>,
 *   onHome: () => void,
 *   onNext: (game: Game) => void | boolean | Promise<boolean | void>,
 *   source: (game: Game) => import("../core/ledger.js").CompletionSource,
 *   onFail: (game: Game) => void,
 *   result: {
 *     level: (difficulty: import("../core/generator.js").Level) => Promise<boolean>,
 *     again: (game: Game) => Promise<boolean>,
 *     isFavorite: (game: Game) => boolean,
 *     favorite: (game: Game, on: boolean) => Promise<"ok" | "full" | "failed">,
 *     calendar: () => void,
 *     back: (origin: import("../core/learning.js").LearningOrigin, technique: string | null) => void,
 *     technique: (id: string) => void,
 *   },
 *   manage: {
 *     restart: (game: Game) => Promise<boolean>,
 *     other: (game: Game) => Promise<boolean>,
 *     archive: (game: Game) => Promise<boolean>,
 *     discard: (game: Game) => Promise<boolean>,
 *   },
 *   onCustom: (check: Extract<import("../core/custom.js").CustomCheck, { ok: true }>) => void,
 *   announce: (text: string) => void,
 * }} o
 */
export const mountGame = ({
  getSettings,
  onChange,
  onAutoCandidates,
  onHintDetail,
  onWin,
  onHome,
  onNext,
  source,
  onFail,
  result,
  manage,
  onCustom,
  announce,
}) => {
  const boardEl = $("board");
  const boardWrap = /** @type {HTMLElement} */ (boardEl.parentElement);
  const padEl = $("pad");
  const playControls = $("play-controls");
  const inputControls = $("input-controls");
  const pauseCard = $("pause-card");
  const resultCard = $("result-card");

  /** @type {Game | null} */
  let game = null;
  /** 기준 셀(head): 단일 선택에서는 고른 칸, 다중 선택에서는 마지막으로 조작한 칸 */
  let selected = -1;
  /** @type {Set<number>} */
  let selection = new Set();
  let paused = false;
  let finished = false;
  /** 실수 제한에 걸려 끝났다(결과 카드의 다음 버튼이 "다시 풀기"). 판은 이미 처음으로 되돌려 저장해 두었다 */
  let failed = false;
  /** 메모 모드: 숫자를 넣는 대신 후보 메모를 켜고 끈다 */
  let activeDigit = 0;
  let removeNotes = false;
  /** @type {PlayView["mode"]} */
  let inputMode = "value";
  const noteMode = () => inputMode === "note";
  const colorMode = () => inputMode === "color";
  const digitFirst = () => !editing && getSettings().inputOrder === "digit";
  /** 터치 다중 선택 모드: 켜면 칸을 탭하거나 끌어 여러 칸을 고른다 */
  let multiSelectMode = false;
  /**
   * 직접 입력(편집): 빈 판에 힌트를 넣는다. 판·패드·되돌리기·겹침 표시는 그대로 쓰고, 힌트·메모·색칠·일시정지는 쓰지 않는다.
   * 편집 중인 판은 저장하지 않는다(진행 중인 판을 덮어쓰지 않게) — "검사하고 시작"으로 통과해야 새 판이 된다
   */
  let editing = false;
  let originalGrid = "";
  /** @type {ReturnType<typeof practiceScene>} */
  let exercise = null;
  /** 따라 하며 배우기: 이 판에서 힌트 칸에 늘 보일 안내(없으면 해법 연습의 기본 안내) */
  let guide = "";
  /** 단계별 코스의 해법 익히기: 해법 연습의 기본 안내 위에 보일 도입 설명(이름의 뜻 대신) */
  let intro = "";
  const eliminates = () => Boolean(exercise?.step.eliminations.length);
  /**
   * 메모를 보이는 설정(판 기록과 무관하다). 자동 후보는 편집·힌트·일시정지·결과 중에는 쉰다
   * @returns {import("../core/game.js").NoteView}
   */
  const noteView = () => {
    const { autoClearNotes, autoCandidates } = getSettings();
    return { autoClear: autoClearNotes, autoCandidates: autoCandidates && !editing && !paused && !finished && !hs };
  };
  /** 지금 화면에 보이는 메모(칸마다 비트) @param {Game} g */
  const shownNotes = g => displayedNotes(g, noteView());
  /**
   * 바뀐 판을 저장한다(편집 중에는 하지 않는다). 지금 탐색 맥락(선택·모드·강조)을 판에 적어 함께 저장한다(설계 §4-1)
   * @param {Game} g
   */
  const saveGame = g => {
    if (editing) return;
    if (g === game) {
      const view = normalizeView(captureView());
      if (view) g.view = view;
      else delete g.view;
      savedView = JSON.stringify(view);
      clearTimeout(viewTimer);
    }
    onChange(g);
  };
  /** 마지막으로 저장한 탐색 맥락(JSON) — 같으면 다시 쓰지 않는다 */
  let savedView = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let viewTimer;
  /** 선택·모드만 바뀌었으면 잠시 뒤 한 번 저장한다(판 기록은 그대로 — 되돌리기 기록이 생기지 않는다) */
  const queueViewSave = () => {
    if (!game || editing || finished) return;
    if (JSON.stringify(normalizeView(captureView())) === savedView) return;
    const g = game;
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => {
      if (game === g && !editing && !finished) saveGame(g);
    }, VIEW_SAVE_DELAY);
  };
  /** @type {null | { pointerId: number, start: number, moved: boolean, toggleOff: boolean }} */
  let drag = null;
  let suppressClick = false;
  /** 마지막으로 판을 누른 포인터 종류(mouse·pen·touch): 칸 옆 숫자판은 마우스에서만 */
  let lastPointer = "";
  /** 풀이 시계: 멈춘 이유(js/app/clock.js)가 하나도 없을 때만 흐른다. 판이 없으면 idle */
  const clock = createClock(() => performance.now());
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let ticker;
  /** 진행 중인 힌트 탐색 요청의 취소(닫거나 판이 바뀌면 Worker 계산도 멈춘다) @type {AbortController | null} */
  let hintAbort = null;
  /** @typedef {import("../core/logic/step.js").Visual} Visual */
  /** @typedef {{ title: string, text: string, visual: Visual, cands?: number[], examples?: number[][], part?: { title: string, detail: string } }} HintFrame */
  /** @typedef {import("./hint-timeline.js").TimelineGroup} TimelineGroup */
  /**
   * @type {null | { type: "digit" | "step", hint: import("../core/hint.js").Hint, revision: string, frames: HintFrame[], groups: TimelineGroup[], scenes: Array<import("../core/hint.js").Scene>, scene: number, view: PlayView, showEvidence: boolean }}
   *   revision: 힌트를 찾은 판의 숫자·메모 의도(noteRevision). 적용할 때 달라져 있으면 적용하지 않는다
   *   view: 힌트를 열기 직전의 탐색 맥락 — 힌트를 보는 중 떠나도 이것을 저장한다(5-4가 닫을 때 되돌리는 데도 쓴다)
   */
  let hs = null;
  /** 진행 중인 힌트 탐색 요청 번호(취소·상태 변경 시 증가해 늦은 결과를 버린다) */
  let hintTicket = 0;
  /** @type {"digit" | "step" | null} 현재 탐색 중인 힌트 종류 */
  let findingHintType = null;
  /** 마지막으로 힌트 횟수를 센 판 상태(같은 판에서 다시 열거나 전환할 때 중복 증가 방지) */
  let lastHintState = "";
  /** 흐린 후보를 그린 칸(내 메모를 잠시 가린다) */
  let ghosted = new Set();
  const hintBtn = /** @type {HTMLButtonElement} */ ($("hint"));
  const stepBtn = /** @type {HTMLButtonElement} */ ($("hint-step"));
  const fillBtn = /** @type {HTMLButtonElement} */ ($("fill-notes"));
  const hintCard = $("hint-card");
  const hintText = $("hint-text");
  const hintFeedback = $("hint-feedback");
  const hintChip = $("hint-chip");
  const hintDots = $("hint-dots");
  const headerShare = /** @type {HTMLButtonElement} */ ($("share-game"));
  const headerPrint = /** @type {HTMLButtonElement} */ ($("print-game"));
  const resultShare = /** @type {HTMLButtonElement} */ ($("result-share"));
  const resultNext = $("result-next");
  const resultExtra = $("result-extra");
  const resultStatus = $("result-status");
  /** 결과 카드의 새 판 요청이 진행 중이다(연타해도 한 번만 — 설계 §6-2) */
  let resultBusy = false;
  /**
   * 결과 카드의 모든 버튼을 잠그거나(on) 풀어 준다. 이미 꺼져 있던 버튼(공유 등)은 풀 때도 꺼진 채로 둔다
   * @param {boolean} on
   */
  const lockResult = on => {
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (resultCard.querySelectorAll("button"))) {
      if (on && !b.disabled) {
        b.dataset.locked = "1";
        b.disabled = true;
      } else if (!on && b.dataset.locked) {
        b.disabled = false;
        delete b.dataset.locked;
      }
    }
  };
  /**
   * 결과 카드에서 새 판·같은 판을 요청한다. 진행 중에는 버튼이 잠겨 연타해도 한 번만 가고,
   * 못 열면 결과 화면과 기록을 그대로 두고 알린 뒤 다시 누를 수 있다
   * @param {() => boolean | void | Promise<boolean | void>} fn @param {string} failText @param {HTMLElement} back 실패하면 포커스를 돌려줄 곳
   */
  const runResult = async (fn, failText, back) => {
    if (resultBusy || !game) return;
    resultBusy = true;
    lockResult(true);
    resultStatus.textContent = "";
    let ok = true;
    try {
      ok = (await fn()) !== false;
    } catch {
      ok = false;
    }
    resultBusy = false;
    lockResult(false);
    if (!ok && !resultCard.hidden) {
      resultStatus.textContent = failText;
      announce(failText);
      back.focus();
    }
  };
  /** 결과 카드 다음 버튼 이름(다음 퍼즐 · 다음 연습 · 다시 풀기) */
  const setNextLabel = (/** @type {string} */ text) => {
    /** @type {HTMLElement} */ (resultNext.querySelector(".btn-label")).textContent = text;
  };

  const prevBtn = iconButton({ icon: "arrow-left", label: "이전 장면", variant: "default", onClick: () => hintBack() });
  const nextBtn = iconButton({
    icon: "arrow-right",
    label: "다음 장면",
    variant: "default",
    onClick: () => hintForward(),
  });
  // 결과로 건너뛰기: 중간 장면을 건너 마지막(결과) 장면을 보여 준다.
  const skipBtn = iconButton({
    icon: "skip-end",
    label: "결과로 건너뛰기",
    variant: "default",
    onClick: () => {
      if (hs && !paused && !finished) goToFrame(hs.frames.length - 1);
    },
  });
  const applyBtn = button({
    id: "hint-apply",
    label: "넣기",
    variant: "primary",
    size: "s",
    onClick: () => hintApply(),
  });
  $("hint-nav").append(prevBtn, nextBtn, skipBtn, applyBtn);
  // 장면 바: 다음 숫자 하나에 해법이 여러 단계 필요하면 머리 아래에 단계별 칸. 툴팁으로 위치를, 누르면 그 장면으로
  const timeline = createTimeline({
    onJump: frame => {
      if (!hs || paused || finished) return;
      goToFrame(frame);
    },
  });
  $("hint-head").after(timeline.element);
  const comparison = createResultSwitch(show => {
    if (!hs) return;
    hs.showEvidence = show;
    showHint();
  });
  $("hint-nav").before(comparison.element);
  const detailBtn = button({
    id: "hint-detail-toggle",
    label: "요약",
    size: "s",
    variant: "ghost",
    class: "hint-detail-toggle",
    onClick: () => toggleHintDetail(),
  });
  const detailBtnLabel = /** @type {HTMLElement} */ (detailBtn.querySelector(".btn-label"));
  hintDots.before(detailBtn);
  $("hint-head").append(iconButton({ icon: "close", label: "힌트 닫기", onClick: () => closeHint() }));
  // 설명 카드 자리: 입력 영역 위에 겹쳐 둔다 — 넓은 화면은 오른쪽 칸의 키보드 안내 자리(#hint-dock),
  // 좁은 화면은 판 아래 숫자 패드 자리(#hint-dock-pad). 판을 가리지 않고, 장면이 바뀌어도 자리·크기가 그대로다.
  // 설명 칸 높이는 이 힌트의 장면 중 가장 긴 설명에 맞추고(빈 공간 없이), 화면 아래를 넘으면 설명만 스크롤한다.
  const boardColumn = /** @type {HTMLElement} */ (hintCard.parentElement);
  const hintDocks = { wide: $("hint-dock"), narrow: $("hint-dock-pad") };
  const hintPanel = $("hint-panel");
  const stageInfo = /** @type {HTMLElement} */ (hintPanel.parentElement);
  const narrow = matchMedia("(max-width: 680px)");
  const shortLandscape = matchMedia(
    "(pointer: coarse) and (min-width: 560px) and (max-height: 500px) and (orientation: landscape)"
  );
  const touch = matchMedia("(pointer: coarse)");
  const DOCK_MARGIN = 16;
  const DOCK_WIDE_EXTRA = 80;
  /** 잰 결과: 어느 힌트(장면 목록)를 어느 폭에서 */
  let measured = { frames: /** @type {unknown} */ (null), width: 0, height: 0 };
  /** 이 힌트의 장면마다 설명을 보이지 않는 복제 칸에 그려 가장 높은 것을 잰다 */
  const measureHintText = (/** @type {NonNullable<typeof hs>} */ state, /** @type {number} */ width) => {
    const probe = /** @type {HTMLElement} */ (hintText.cloneNode(false));
    probe.removeAttribute("id");
    probe.setAttribute("aria-hidden", "true");
    // overflow: hidden이어야 스크롤바 자리(scrollbar-gutter)가 실제 칸과 같게 잡힌다
    probe.style.cssText = `position:absolute;visibility:hidden;inset-inline-start:0;inline-size:${width}px;block-size:auto;overflow:hidden`;
    hintCard.append(probe);
    // 여러 단계 힌트는 "앞 단계에서 지워진 후보" 꼬리표가 붙을 수 있다
    const carried = state.hint.kind === "step" && state.hint.scenes.length > 1 ? new Map([[0, 1]]) : new Map();
    let height = 0;
    for (const { text, visual, examples } of state.frames) {
      renderExplanation(probe, text, visual, examples, carried);
      height = Math.max(height, probe.scrollHeight);
    }
    probe.remove();
    return Math.ceil(height);
  };
  const placeHintPanel = () => {
    const target = shortLandscape.matches ? inputControls : stageInfo;
    if (hintPanel.parentElement === target) return;
    const focused = hintPanel.contains(document.activeElement)
      ? /** @type {HTMLElement} */ (document.activeElement)
      : null;
    target.append(hintPanel);
    focused?.focus({ preventScroll: true });
  };
  const layoutHint = () => {
    placeHintPanel();
    const dock = narrow.matches || shortLandscape.matches ? hintDocks.narrow : hintDocks.wide;
    if (hintCard.parentElement !== dock) {
      timeline.reset();
      const focused = hintCard.contains(document.activeElement)
        ? /** @type {HTMLElement} */ (document.activeElement)
        : null;
      dock.append(hintCard);
      focused?.focus({ preventScroll: true });
    }
    if (!hs || hintCard.hidden) return;
    // 넓은 화면: 오른쪽 칸(240px) 바깥에 여유가 있으면 카드를 오른쪽으로 넓힌다(최대 320px) — 긴 설명의 스크롤을 줄인다
    if (dock === hintDocks.wide) {
      const base = dock.getBoundingClientRect();
      const spare = document.documentElement.clientWidth - base.right - DOCK_MARGIN;
      hintCard.style.inlineSize = `${Math.round(base.width + Math.max(0, Math.min(DOCK_WIDE_EXTRA, spare)))}px`;
    } else hintCard.style.removeProperty("inline-size");
    const width = hintText.offsetWidth;
    if (measured.frames !== hs.frames || measured.width !== width)
      measured = { frames: hs.frames, width, height: measureHintText(hs, width) };
    const line = parseFloat(getComputedStyle(hintText).lineHeight) || 20;
    hintText.style.blockSize = `${Math.max(line * 2, measured.height)}px`;
    // 문서 좌표: (스크롤 0일 때) 화면 아래와 판 열 아래 중 더 아래까지. 넘치면 설명 칸만 줄인다(최소 세 줄)
    const limit =
      dock === hintDocks.narrow && touch.matches
        ? innerHeight + scrollY - DOCK_MARGIN
        : Math.max(innerHeight - DOCK_MARGIN, boardColumn.getBoundingClientRect().bottom + scrollY);
    const over = hintCard.getBoundingClientRect().bottom + scrollY - limit;
    if (over > 0) hintText.style.blockSize = `${Math.max(line * 3, measured.height - over)}px`;
    timeline.checkLayout();
  };
  new ResizeObserver(layoutHint).observe(boardEl);
  new ResizeObserver(layoutHint).observe(hintCard);
  narrow.addEventListener("change", layoutHint);
  shortLandscape.addEventListener("change", layoutHint);
  addEventListener("resize", layoutHint);
  layoutHint();

  /** @param {number} i */
  const setSingleSelection = i => {
    selected = i;
    selection = i >= 0 ? new Set([i]) : new Set();
  };

  /** @param {number} i */
  const addToSelection = i => {
    selection.delete(i);
    selection.add(i);
    selected = i;
  };

  /** @param {number} i */
  const toggleInSelection = i => {
    if (selection.has(i)) {
      if (selection.size <= 1) return;
      selection.delete(i);
      if (selected === i) selected = [...selection].at(-1) ?? -1;
    } else {
      addToSelection(i);
    }
  };

  /** @param {number} x @param {number} y */
  const cellIndexAt = (x, y) => {
    const hit = document.elementFromPoint(x, y)?.closest(".cell");
    if (!hit || !boardEl.contains(hit)) return -1;
    const idx = Number(hit.getAttribute("data-index"));
    return Number.isInteger(idx) && idx >= 0 && idx < CELLS ? idx : -1;
  };

  /** @param {PointerEvent} e */
  const finishDrag = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const ended = drag;
    drag = null;
    if (e.type === "pointerup" && ended.toggleOff && !ended.moved && selection.size > 1) {
      selection.delete(ended.start);
      if (selected === ended.start) selected = [...selection].at(-1) ?? -1;
      render();
    }
    if (selected >= 0) cells[selected].focus({ preventScroll: true });
    setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  boardEl.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!game || paused || finished || hs) {
      drag = null;
      return;
    }
    const idx = cellIndexAt(e.clientX, e.clientY);
    if (idx < 0 || idx === selected) return;
    drag.moved = true;
    drag.toggleOff = false;
    addToSelection(idx);
    render();
  });
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  /** @type {{ game: Game, pointer: number, cell: number, digit: number, x: number, y: number, time: number, released: boolean } | null} */
  let digitTap = null;
  window.addEventListener("pointermove", e => {
    if (digitTap?.pointer === e.pointerId && Math.hypot(e.clientX - digitTap.x, e.clientY - digitTap.y) > 8)
      digitTap = null;
  });
  window.addEventListener("pointerup", e => {
    if (digitTap?.pointer !== e.pointerId) return;
    if (e.timeStamp - digitTap.time >= 500 || cellIndexAt(e.clientX, e.clientY) !== digitTap.cell) digitTap = null;
    else digitTap.released = true;
  });
  window.addEventListener("pointercancel", () => (digitTap = null));
  window.addEventListener("blur", () => (digitTap = null));

  // 판 칸: 특수 버튼(.cell) — docs/DESIGN_SYSTEM.md "특수 버튼"
  const cells = Array.from({ length: CELLS }, (_, i) => {
    const cell = el("button", { type: "button", class: "cell", role: "gridcell", "data-index": String(i) });
    cell.addEventListener("pointerdown", e => {
      lastPointer = e.pointerType;
      digitTap = null;
      if (e.button !== 0 || !game || paused || finished || hs) return;
      const additive = e.shiftKey || multiSelectMode;
      if (
        e.isPrimary &&
        !additive &&
        selection.size <= 1 &&
        digitFirst() &&
        activeDigit &&
        !colorMode() &&
        !game.board[i]
      )
        digitTap = {
          game,
          pointer: e.pointerId,
          cell: i,
          digit: activeDigit,
          x: e.clientX,
          y: e.clientY,
          time: e.timeStamp,
          released: false,
        };
      const canDrag = e.pointerType !== "touch" || multiSelectMode;
      suppressClick = true;
      if (additive) {
        if (selection.has(i)) {
          drag = canDrag ? { pointerId: e.pointerId, start: i, moved: false, toggleOff: true } : null;
          if (!canDrag && selection.size > 1) {
            selection.delete(i);
            if (selected === i) selected = [...selection].at(-1) ?? -1;
            render();
          }
        } else {
          addToSelection(i);
          drag = canDrag ? { pointerId: e.pointerId, start: i, moved: false, toggleOff: false } : null;
          render();
        }
      } else {
        setSingleSelection(i);
        drag = canDrag ? { pointerId: e.pointerId, start: i, moved: false, toggleOff: false } : null;
        render();
      }
      if (!canDrag) {
        setTimeout(() => {
          suppressClick = false;
        }, 0);
      }
    });
    cell.addEventListener("click", e => {
      const tap = digitTap;
      digitTap = null;
      if (
        tap?.released &&
        tap.game === game &&
        tap.cell === i &&
        tap.digit === activeDigit &&
        (e.detail === 1 || lastPointer === "touch") &&
        !e.shiftKey &&
        digitFirst() &&
        !colorMode() &&
        !multiSelectMode &&
        selection.size === 1 &&
        selected === i &&
        game &&
        !game.board[i] &&
        !paused &&
        !finished &&
        !hs &&
        !covered()
      ) {
        suppressClick = false;
        input(activeDigit);
        return;
      }
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      select(i, e.shiftKey || multiSelectMode);
    });
    // 칸 옆 숫자판: 마우스 오른쪽 클릭·더블클릭(터치의 길게 누르기·두 번 탭은 그대로 둔다)
    cell.addEventListener("contextmenu", e => {
      digitTap = null;
      if (lastPointer === "touch") return;
      e.preventDefault();
      openPicker(i);
    });
    cell.addEventListener("dblclick", () => {
      if (lastPointer === "mouse") openPicker(i);
    });
    boardEl.append(cell);
    return cell;
  });
  const boardLines = createBoardLines(boardEl, boardWrap);

  // ---- 칸 옆 숫자판(js/ui/cell-picker.js) ----
  // 숫자 패드를 숨긴 데스크톱에서도 마우스만으로 넣을 수 있게. 평소에는 보이지 않는다
  const refocus = () => selected >= 0 && cells[selected].focus({ preventScroll: true });
  const picker = createCellPicker(boardWrap, {
    colors: COLORS,
    onDigit: n => {
      input(n);
      refocus();
    },
    onErase: () => {
      input(0);
      refocus();
    },
    onNoteMode: () => setNoteMode(!noteMode()),
    onColor: c => {
      paint(c);
      refocus();
    },
    state: () => ({
      mode: colorMode() ? "color" : !editing && (noteMode() || eliminates()) ? "note" : "digit",
      noteKeys: game && noteMode() ? pickerNoteKeys(game) : [],
      noteLocked: editing || eliminates(),
    }),
  });
  /** 그 칸 옆에 연다. 고른 칸들 안이면 고른 그대로(여러 칸 메모), 아니면 그 칸만 고른다 @param {number} i */
  const openPicker = i => {
    if (!game || paused || finished || hs) return;
    if (!colorMode() && !editing && game.puzzle[i]) return; // 주어진 숫자 칸에는 넣을 것이 없다
    pickingColor = false;
    if (selection.has(i)) selected = i;
    else setSingleSelection(i);
    render();
    picker.show(cells[i]);
  };
  const overlay = createOverlay(boardEl, boardLines);
  // 힌트 글의 위치 이름·범례 꼬리표를 짚으면 판의 그 자리를 보인다(js/ui/hint-peek.js)
  const { reset: resetPeek } = bindLocationPeek(boardEl, hintText, boardLines);

  // 숫자 현황: 누르면 그 숫자가 놓인 칸을 강조(다시 누르면 해제). 강조는 보이기만 하고 선택은 그대로 둔다.
  // 숫자 아래에는 현재 판에 놓인 개수만 표시한다.
  const digitChips = DIGITS.map(n =>
    button({
      label: String(n),
      meta: "",
      stack: true,
      size: "s",
      class: "digit-chip btn-toggle",
      "data-digit": String(n),
      "aria-pressed": "false",
      onClick: e => (candidateMask === null ? focusDigit(n) : inspectCandidate(n, e.shiftKey)),
    })
  );
  $("digit-strip").append(...digitChips);

  // ---- 칸 색칠 ----
  // 색칠 모드(K, "색칠" 버튼)에서는 숫자 현황 자리에 색 견본 줄이 오고, 숫자 1–6은 고른 칸(여러 칸 가능)에 그 색을,
  // 0·지우기는 색을 지운다. 주어진 칸도 칠할 수 있고, 여러 칸의 색도 한 번에 되돌린다.
  /** @type {number | null} null이면 숫자 현황, 그 외에는 강조할 후보 비트 */
  let candidateMask = null;
  let multiCandidateFocus = false;
  /**
   * 숫자 보기로 강조한 숫자(0은 없음). 보이기만 하는 상태라 선택·입력·되돌리기 기록·저장본과 무관하고,
   * 강조할 칸은 그릴 때마다 판에서 다시 찾는다(넣거나 지우면 바로 따라간다)
   */
  let digitFocus = 0;
  let pickingColor = false;
  const colorBtn = /** @type {HTMLButtonElement} */ ($("color-mode"));
  const stripMode = /** @type {HTMLButtonElement} */ ($("strip-mode"));
  const toolsBtn = /** @type {HTMLButtonElement} */ ($("open-play-tools"));
  const digitStrip = $("digit-strip");
  const colorStrip = $("color-strip");
  /** 후보 위치 보기를 켤 때 바로 강조할 숫자: 고른 칸의 숫자·첫 메모, 없으면 판의 첫 메모 숫자 @param {Game} g */
  const initialCandidateDigit = g => {
    const shown = shownNotes(g);
    if (selected >= 0) {
      if (g.board[selected] && candidateCells(shown, 1 << (g.board[selected] - 1)).length) return g.board[selected];
      const selNotes = noteDigits(shown[selected]);
      if (selNotes.length) return selNotes[0];
    }
    for (const d of DIGITS) if (shown.some(mask => mask & (1 << (d - 1)))) return d;
    return 0;
  };
  const toggleStripMode = () => {
    if (!game || editing || paused || finished || hs) return;
    if (colorMode()) pickingColor = !pickingColor;
    else {
      candidateMask = candidateMask === null ? (1 << initialCandidateDigit(game)) >>> 1 : null;
      multiCandidateFocus = false;
      announce(candidateMask === null ? "후보 위치 보기를 껐어요" : "후보 위치 보기: 아래 숫자로 후보를 강조해요");
    }
    render();
  };
  /**
   * 지금 탐색 맥락(저장할 PlayView 모양). 힌트를 보는 중이면 힌트를 열기 직전의 맥락이다
   * @returns {PlayView}
   */
  const captureView = () =>
    hs
      ? hs.view
      : {
          head: selected,
          selection: [...selection],
          mode: inputMode,
          multi: multiSelectMode,
          digitFocus,
          strip: colorMode() ? pickingColor : candidateMask !== null,
          candidateMask: candidateMask ?? 0,
          ...(colorMode() && candidateMask !== null ? { candidateMap: true } : {}),
          activeColor: 0,
          activeDigit: digitFirst() ? activeDigit : 0,
        };
  /**
   * 저장한 탐색 맥락을 되돌린다(이어서 풀 때). 이 판에서 쓸 수 없는 모드는 빼고 되돌린다 — 후보 제거 연습은 늘 메모 모드
   * @param {PlayView} view normalizeView를 거친 값
   */
  const applyView = view => {
    selection = new Set(view.selection);
    selected = view.head;
    inputMode = eliminates() && view.mode === "value" ? "note" : view.mode;
    // 재개 후 첫 칸 누르기는 선택이다. 숫자는 그 화면에서 다시 고른다.
    activeDigit = 0;
    multiSelectMode = view.multi;
    digitFocus = view.digitFocus;
    pickingColor = colorMode() && view.strip;
    candidateMask = view.candidateMap || (!colorMode() && view.strip) || view.candidateMask ? view.candidateMask : null;
  };
  const candidateMultiBtn = button({
    id: "candidate-multi",
    label: "다중 강조",
    class: "btn-toggle",
    size: "s",
    "aria-pressed": "false",
    onClick: () => {
      multiCandidateFocus = !multiCandidateFocus;
      render();
    },
  });
  const candidateSelectBtn = button({
    id: "candidate-select",
    label: "후보 칸 선택",
    size: "s",
    onClick: () => {
      if (!game || candidateMask === null || colorMode() || paused || finished || hs) return;
      const where = candidateCells(shownNotes(game), candidateMask);
      if (where.length) selectMatchingCells(where);
      announce(where.length ? `후보가 보이는 ${where.length}칸을 선택했어요` : "강조한 후보가 보이는 칸이 없어요");
    },
  });
  $("candidate-tools").append(candidateMultiBtn, candidateSelectBtn);
  stripMode.addEventListener("click", () => toggleStripMode());
  toolsBtn.addEventListener("click", () => openTools());
  const stripModeLabel = /** @type {HTMLElement} */ (stripMode.querySelector(".btn-label"));
  const colorChips = Array.from({ length: COLORS }, (_, k) =>
    button({
      label: String(k + 1),
      class: "color-chip",
      "data-color": String(k + 1),
      "aria-label": `색 ${k + 1} 칠하기`,
      onClick: () => (pickingColor ? selectColor(k + 1) : paint(k + 1)),
    })
  );
  const colorErase = iconButton({
    icon: "erase",
    label: "색 지우기",
    variant: "default",
    size: "m",
    class: "color-chip",
    "data-color": "0",
    onClick: () => paint(0),
  });
  colorStrip.append(...colorChips, colorErase);

  /** @param {number} color 0은 지우기 */
  const paint = color => {
    if (!game || paused || finished || hs || selected < 0) return;
    if (paintCells(game, selection, color, selected)) saveGame(game);
    render();
    const n = selection.size;
    announce(color ? `${n}칸에 색 ${color}` : `${n}칸의 색을 지웠어요`);
  };

  /** @param {boolean} on */
  const setColorMode = on => {
    if (!game || paused || finished || hs || editing) return;
    inputMode = on ? "color" : eliminates() ? "note" : "value";
    removeNotes = false;
    pickingColor = false;
    render();
    announce(on ? "색칠 모드: 숫자 1–6으로 칠하고 0으로 지워요" : "색칠 모드를 껐어요");
  };
  colorBtn.addEventListener("click", () => setColorMode(!colorMode()));

  const padKeys = DIGITS.map(n =>
    button({
      label: String(n),
      class: "pad-key btn-toggle",
      "data-value": String(n),
      onClick: e => enterDigit(n, e.shiftKey),
    })
  );
  const eraseKey = iconButton({
    icon: "erase",
    label: "지우기",
    variant: "default",
    size: "m",
    class: "pad-key",
    "data-value": "0",
    onClick: () => input(0),
  });
  const removeBtn = button({
    id: "note-remove",
    label: "메모 빼기",
    class: "btn-toggle",
    title: "메모 모드에서 여러 칸을 고르면 고른 숫자를 메모에서 빼요",
    "aria-pressed": "false",
    onClick: () => {
      removeNotes = !removeNotes;
      render();
    },
  });
  const noteBtn = button({
    id: "note-mode",
    label: "메모",
    icon: "edit",
    kbd: " ",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => setNoteMode(!noteMode()),
  });
  const multiBtn = button({
    id: "multi-select",
    label: "다중 선택",
    icon: "multi-select",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => setMultiSelectMode(!multiSelectMode),
  });
  const rowBtn = button({
    id: "select-row",
    label: "행",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("row", multiSelectMode),
  });
  const colBtn = button({
    id: "select-col",
    label: "열",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("col", multiSelectMode),
  });
  const boxBtn = button({
    id: "select-box",
    label: "상자",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("box", multiSelectMode),
  });
  const allBtn = button({
    id: "select-all",
    label: "전체",
    size: "s",
    onClick: () => selectAll(),
  });
  // 단축키 자리(kbd)는 키 배치가 키캡으로 채운다(renderKeys)
  // 되돌리기·다시 하기는 나란히 아이콘 버튼(좁은 화면에서도 일시정지와 한 줄). 이름은 툴팁·화면 읽기로
  const undoBtn = iconButton({
    id: "undo",
    icon: "undo",
    label: "되돌리기",
    variant: "default",
    size: "m",
    class: "pad-history",
    onClick: () => doUndo(),
  });
  const redoBtn = iconButton({
    id: "redo",
    icon: "redo",
    label: "다시 하기",
    variant: "default",
    size: "m",
    class: "pad-history",
    onClick: () => doRedo(),
  });
  const pauseBtn = button({ id: "pause", label: "일시정지", icon: "pause", kbd: " ", onClick: () => pause() });
  const fillAllBtn = button({
    id: "fill-all",
    label: "전체 채우기",
    kbd: " ",
    onClick: () => doFill(false),
  });
  const applyDigitBtn = button({
    id: "apply-active-digit",
    label: "고른 칸에 적용",
    size: "s",
    onClick: () => input(activeDigit),
  });
  padEl.append(
    el("div", { class: "active-digit" }, el("span", { id: "active-digit" }), applyDigitBtn),
    ...padKeys,
    eraseKey
  );
  playControls.append(
    el("div", { class: "pad-tools" }, noteBtn, multiBtn, pauseBtn, undoBtn, redoBtn, fillAllBtn, removeBtn),
    el("div", { class: "pad-units" }, rowBtn, colBtn, boxBtn, allBtn)
  );

  const elapsed = () => (game ? game.elapsed + clock.peek() : 0);

  const renderTime = () => {
    $("hud-time").textContent = formatTime(elapsed());
  };

  /** 흐른 시간을 지금 판의 elapsed에 모은다(편집 판은 세지 않는다) */
  const bankTime = () => {
    const spent = clock.take();
    if (game && !editing) game.elapsed += spent;
  };
  /** 시계가 흐를 때만 HUD를 갱신한다 */
  const syncTicker = () => {
    if (clock.running && ticker === undefined) ticker = setInterval(renderTime, 250);
    else if (!clock.running && ticker !== undefined) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
  /** 멈춘 이유를 더한다(흐르던 시간은 지금 판에 모은다) @param {import("../app/clock.js").HoldReason} reason */
  const holdClock = reason => {
    clock.hold(reason);
    bankTime();
    syncTicker();
  };
  /** 멈춘 이유를 뺀다. 다른 이유가 남아 있으면 그대로 멈춰 있다 @param {import("../app/clock.js").HoldReason} reason */
  const releaseClock = reason => {
    clock.release(reason);
    syncTicker();
  };
  /** 판이 없거나 풀 수 없는 상태(만드는 중·편집·완료·떠남) */
  const stopClock = () => holdClock("idle");
  /** 관리 창(설정·도움말·기록·인쇄 등)이 열려 시계가 멈춘 동안: 판의 숫자·후보를 보이지 않는다(접근성 트리에서도 뺀다) */
  const covered = () => clock.holds("dialog") || clock.holds("print");

  /**
   * 칸 안 3×3 메모 격자. 자리는 늘 같고(1은 왼쪽 위, 9는 오른쪽 아래) 꺼진 숫자는 빈 칸이다.
   * @param {number} mask
   * @param {number} same 강조할 숫자(고른 칸의 값)
   */
  /** @param {number} mask @param {number} same @param {number} gone 앞 단계에서 지워진 후보 @param {number} inspected */
  const notesGrid = (mask, same, gone, inspected) =>
    el(
      "span",
      { class: "cell-notes", "aria-hidden": "true" },
      ...DIGITS.map(d => {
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

  /** 힌트에서 지금 장면이 속한 단계(장면 바의 칸 번호) */
  const groupIndex = () =>
    hs ? hs.groups.findIndex(g => hs && hs.scene >= g.start && hs.scene < g.start + g.count) : -1;

  /**
   * 다음 숫자 힌트에서 지금 장면보다 앞 단계들이 지운 후보: 칸 → 숫자 비트.
   * 뒤 단계는 이 후보가 없다고 보고 푼다. 판에 옅은 취소선으로 표시하고 메모는 마지막 적용 때 바꾼다.
   * @returns {Map<number, number>}
   */
  const carriedEliminations = () => {
    const out = new Map();
    if (!hs) return out;
    const at = hs.groups[groupIndex()]?.scene ?? -1;
    hs.scenes.forEach((scene, k) => {
      if (k >= at) return;
      for (const [c, d] of scene.step.eliminations) out.set(c, (out.get(c) ?? 0) | (1 << (d - 1)));
    });
    return out;
  };

  /** @param {Game} g @param {number} digit @param {number[]} shown */
  const noteKeyState = (g, digit, shown) => {
    const { targets, addable, blocked } = noteTargets(g, selection, digit, noteView());
    const present = targets.filter(i => shown[i] & (1 << (digit - 1))).length;
    const pressed = present === 0 ? "false" : present === targets.length ? "true" : "mixed";
    const action = selection.size > 1 && removeNotes ? "빼기" : addable.length ? "추가" : "빼기";
    return {
      pressed,

      label: `후보 ${digit}, ${targets.length}칸 중 ${present}칸 표시, ${action}${blocked.length && action === "추가" ? `, ${blocked.length}칸 추가 불가` : ""}`,
    };
  };

  /** @param {Game} g */
  const pickerNoteKeys = g => {
    const shown = shownNotes(g);
    return DIGITS.map(n => noteKeyState(g, n, shown));
  };

  const render = () => {
    if (picker.isOpen()) {
      if (!game || paused || finished || hs) picker.close();
      else picker.refresh();
    }
    if (!game) return;
    if (!digitFirst() || finished) activeDigit = 0;
    placeHintPanel();
    const g = game;
    const settings = getSettings();
    // 편집 중에는 늘 겹치는 숫자를 보인다(정답을 모르므로 "정답과 다른 숫자"는 없다)
    const errors = errorCells(g, editing ? "conflicts" : settings.mistakes);
    const multi = selection.size > 1;
    const selValue = !multi && selected >= 0 ? g.board[selected] : 0;
    const inspected = !colorMode() && !hs && !finished && !paused ? (candidateMask ?? 0) : 0;
    // 숫자 보기 강조는 힌트·색칠·후보 위치 보기·일시정지 동안 쉬었다가 돌아오면 다시 보인다
    const focused = !colorMode() && !hs && !finished && !paused && candidateMask === null ? digitFocus : 0;
    const peers = new Set(!multi && selected >= 0 ? PEERS[selected] : []);
    const carried = carriedEliminations();
    const shown = shownNotes(g);
    cells.forEach((cell, i) => {
      const d = g.board[i];
      const given = g.puzzle[i] !== 0;
      const isSelected = selection.has(i);
      const isHead = i === selected;
      // 직접 정한 메모는 그 의도(자동 정리가 켜져 있으면 불가능한 것은 가린다), 아직 정하지 않은 칸은 자동 후보.
      // 힌트 앞 단계가 지운 후보는 보이던 메모에서만 옅은 취소선으로 미리 보여 준다.
      const defined = !d && g.noteDefined[i] === 1;
      const gone = defined ? (carried.get(i) ?? 0) & shown[i] : 0;
      const manual = defined ? shown[i] & ~gone : 0;
      const automatic = defined ? 0 : shown[i];
      const notes = noteDigits(manual || automatic);
      const mark = g.colors[i];
      if (mark) cell.style.setProperty("--mark", `var(--mark-${mark})`);
      else cell.style.removeProperty("--mark");
      cell.classList.toggle("has-mark", mark > 0);
      if (d) cell.textContent = String(d);
      else if (notes.length || gone)
        cell.replaceChildren(notesGrid(manual || automatic, settings.highlightSame ? selValue : 0, gone, inspected));
      else cell.textContent = "";
      cell.classList.toggle("has-auto-notes", Boolean(automatic));
      cell.setAttribute(
        "aria-label",
        `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열, ${d ? d : "빈칸"}${given ? ", 주어진 숫자" : ""}` +
          `${notes.length ? `, ${automatic ? "자동 후보" : "메모"} ${notes.join(" ")}` : defined && !g.notes[i] ? ", 메모 비움" : ""}` +
          `${inspected & shown[i] ? `, 강조 후보 ${noteDigits(inspected & shown[i]).join(" ")}` : ""}` +
          `${errors.has(i) ? ", 실수" : ""}` +
          `${mark ? `, 색 ${mark}` : ""}${focused && d === focused ? ", 강조" : ""}${multi && isHead ? ", 기준 셀" : ""}`
      );
      cell.setAttribute("aria-selected", String(isSelected));
      cell.tabIndex = !hs && i === (selected < 0 ? 0 : selected) ? 0 : -1;
      // 편집 중 넣은 숫자는 힌트(주어진 숫자) 모양으로
      cell.classList.toggle("is-given", given || (editing && d > 0));
      cell.classList.toggle("has-notes", Boolean(manual));
      cell.classList.toggle("is-selected", isSelected);
      cell.classList.toggle("is-head", isHead);
      cell.classList.toggle("is-peer", peers.has(i));
      cell.classList.toggle("is-same", settings.highlightSame && selValue !== 0 && d === selValue && !isSelected);
      cell.classList.toggle("is-digit-focus", focused !== 0 && d === focused);
      cell.classList.toggle("is-error", errors.has(i));
      cell.classList.toggle("is-ghosted", ghosted.has(i));
    });
    $("hud-difficulty").textContent = levelName(g.difficulty);
    $("hud-left-label").textContent = exercise ? "목표" : "남은 칸";
    $("hud-left").textContent = exercise ? "한 수" : String(emptyCount(g));
    const limit = exercise ? 0 : settings.mistakeLimit;
    $("hud-mistakes").textContent = limit ? `${g.mistakes}/${limit}` : String(g.mistakes);
    // 오답 횟수 숨기기(클래식): 칸은 남겨 두고 숫자만 가린다. 내부 집계와 기록은 그대로다(설계 §6-4)
    $("hud-mistakes").closest("div")?.classList.toggle("is-invisible", !settings.showMistakes);
    $("hud-time").closest("div")?.classList.toggle("is-invisible", !settings.showTimer);
    renderTime();
    noteBtn.setAttribute("aria-pressed", String(noteMode()));
    multiBtn.setAttribute("aria-pressed", String(multiSelectMode));
    boardEl.classList.toggle("is-note-mode", noteMode());
    boardEl.classList.toggle("is-multi-selected", multi);
    boardEl.classList.toggle("is-multi-mode", multiSelectMode);
    boardEl.classList.toggle("has-digit-focus", focused !== 0);
    const mode = colorMode() ? "색칠" : noteMode() ? "메모" : "숫자";
    $("key-guide-mode").textContent = multi
      ? `${mode} · ${selection.size}칸`
      : digitFirst() && !colorMode() && activeDigit
        ? `${mode} · 입력 숫자 ${activeDigit}`
        : mode;
    // 색칠 모드: 숫자 현황 자리에 색 견본(자리는 그대로)
    colorBtn.setAttribute("aria-pressed", String(colorMode()));
    stripModeLabel.textContent = colorMode() ? "같은 색 선택" : "후보 위치 보기";
    stripMode.setAttribute("aria-pressed", String(colorMode() ? pickingColor : candidateMask !== null));
    const viewingCandidates = !colorMode() && !hs && !finished && !paused && candidateMask !== null;
    $("candidate-tools").classList.toggle("is-invisible", !viewingCandidates);
    candidateMultiBtn.disabled = candidateSelectBtn.disabled = !viewingCandidates;
    candidateMultiBtn.setAttribute("aria-pressed", String(multiCandidateFocus));
    boardEl.classList.toggle("is-color-mode", colorMode());
    boardEl.classList.toggle("is-candidate-view", viewingCandidates);
    digitStrip.classList.toggle("is-candidate-mode", viewingCandidates);
    digitStrip.classList.toggle("is-invisible", colorMode());
    digitStrip.inert = colorMode();
    colorStrip.classList.toggle("is-invisible", !colorMode());
    colorStrip.inert = !colorMode();
    renderKeys(settings.keymap);
    const locked = finished || paused;
    const arming = digitFirst() && !colorMode() && !multi && !multiSelectMode;
    const canRemove = multi && noteMode();
    if (!hs && !canRemove) removeNotes = false;
    // 자리를 늘 보인다(꺼진 채) — 감추면 [되돌리기 · 다시 하기 · 전체 채우기] 줄의 오른쪽이 비어 줄이 기울어 보인다
    removeBtn.disabled = !canRemove || locked || Boolean(hs);
    removeBtn.setAttribute("aria-pressed", String(removeNotes));
    padEl.classList.toggle("is-digit-first", digitFirst());
    $("active-digit").textContent =
      activeDigit && arming && !hs && !locked ? `입력 숫자 ${activeDigit}` : "입력 숫자 고르기";
    applyDigitBtn.disabled = !arming || Boolean(hs) || locked || !activeDigit || selected < 0;
    toolsBtn.disabled = stripMode.disabled = locked || Boolean(hs) || editing;
    // 관리 창이 열려 시계가 멈춘 동안에는 판을 가리고 접근성 트리에서도 뺀다(창을 닫으면 그대로 돌아온다)
    const hidden = locked || (covered() && !editing);
    boardWrap.classList.toggle("is-covered", covered() && !editing && !locked);
    boardEl.inert = hidden;
    if (hidden) boardEl.setAttribute("aria-hidden", "true");
    else boardEl.removeAttribute("aria-hidden");
    // 다 푼 판: 결과 카드 뒤에 색칠이 남아 보이지 않게(css: .board.is-finished .cell-mark)
    boardEl.classList.toggle("is-finished", finished);
    renderDigits(g, locked, shown);
    undoBtn.disabled = finished || g.history.length === 0;
    redoBtn.disabled = finished || g.future.length === 0;
    const eraseLabel = colorMode() ? "색 지우기" : noteMode() ? "후보 메모 지우기" : "지우기";
    eraseKey.setAttribute("aria-label", eraseLabel);
    eraseKey.title = eraseLabel;
    for (const b of padKeys) {
      const n = Number(b.dataset.value);
      b.setAttribute(
        "aria-label",
        colorMode()
          ? `색 ${n} ${pickingColor ? "칸 선택" : "칠하기"}`
          : arming
            ? `입력 숫자 ${n} 선택`
            : `${n} ${noteMode() ? "메모" : "넣기"}`
      );
      b.disabled =
        locked ||
        Boolean(hs) ||
        (colorMode() ? n > COLORS || (pickingColor && !g.colors.includes(n)) : multi && !noteMode());
      const noteState = noteMode() && !arming ? noteKeyState(g, n, shown) : null;
      if (noteState) {
        b.setAttribute("aria-pressed", noteState.pressed);
        b.setAttribute("aria-label", noteState.label);
        b.title = noteState.label;
      } else {
        if (arming) b.setAttribute("aria-pressed", String(n === activeDigit));
        else b.removeAttribute("aria-pressed");
        b.removeAttribute("title");
      }
    }
    for (const b of [pauseBtn, hintBtn, stepBtn, fillBtn, fillAllBtn]) b.disabled = locked || editing;
    hintBtn.disabled ||= eliminates() || findingHintType === "digit";
    stepBtn.disabled ||= findingHintType === "step";
    fillAllBtn.disabled ||= eliminates() || Boolean(hs);
    fillBtn.disabled ||= fillAllBtn.disabled || ![...selection].some(i => !g.board[i] && !g.noteDefined[i]);
    for (const b of [colorBtn, ...colorChips, colorErase]) b.disabled = locked || Boolean(hs) || editing;
    for (const [i, chip] of colorChips.entries()) {
      chip.setAttribute("aria-label", `색 ${i + 1} ${pickingColor ? "칸 선택" : "칠하기"}`);
      chip.disabled ||= pickingColor && !g.colors.includes(i + 1);
    }
    colorErase.disabled ||= pickingColor;
    for (const b of [eraseKey, noteBtn, multiBtn, rowBtn, colBtn, boxBtn, allBtn]) b.disabled = locked || Boolean(hs);
    eraseKey.disabled ||= pickingColor;
    noteBtn.disabled ||= editing || eliminates();
    renderHintNav(locked);
    queueViewSave();
  };

  /**
   * 숫자 현황은 배치 수만, 후보 위치 보기는 실제 보이는 칸 수만 센다.
   * @param {Game} g @param {boolean} locked @param {number[]} shown
   */
  const renderDigits = (g, locked, shown) => {
    const placed = digitCells(g);
    digitChips.forEach((chip, k) => {
      const d = k + 1;
      const bit = 1 << k;
      const viewingNotes = candidateMask !== null;
      const count = viewingNotes ? candidateCells(shown, bit).length : placed[d].length;
      const meta = /** @type {HTMLElement} */ (chip.querySelector(".btn-meta"));
      meta.textContent = viewingNotes ? `${count}칸` : `${count}/9`;
      const label = viewingNotes ? `후보 ${d}, ${count}칸` : `${d}, ${count}개 배치, 위치 강조`;
      chip.setAttribute("aria-label", label);
      chip.title = label;
      chip.setAttribute("aria-pressed", String(viewingNotes ? Boolean(candidateMask & bit) : digitFocus === d));
      chip.disabled = locked || Boolean(hs);
    });
  };

  /** 키 배치가 바뀌었을 때만: 게임 화면 키보드 안내와 패드 버튼의 단축키 표시 */
  let keysFor = /** @type {unknown} */ (null);
  /** @param {import("../input/keymap.js").Keymap} keymap */
  const renderKeys = keymap => {
    if (keysFor === keymap) return;
    keysFor = keymap;
    $("key-guide-rows").replaceChildren(
      ...keyGuideRows(keymap).map(([label, caps]) =>
        el("div", {}, el("span", { class: "keys-label", text: label }), ...caps)
      )
    );
    /** @type {Array<[HTMLButtonElement, import("../input/keymap.js").ActionId]>} */
    const withKeys = [
      [noteBtn, "NOTE"],
      [rowBtn, "SELECT_ROW"],
      [colBtn, "SELECT_COL"],
      [boxBtn, "SELECT_BOX"],
      [pauseBtn, "PAUSE"],
      [hintBtn, "HINT"],
      [stepBtn, "NEXT_STEP"],
      [colorBtn, "COLOR"],
      [stripMode, "CANDIDATE_MAP"],
      [toolsBtn, "TOOLS"],
    ];
    // 버튼 안 단축키는 첫 번째 키를 키캡으로(tetri-sharp와 같은 모양 — 화살표 키는 아이콘)
    for (const [btn, id] of withKeys) {
      const code = keymap[id][0];
      btn.querySelector("kbd")?.replaceChildren(...(code ? [keycap(code)] : []));
    }
    const fillCode = keymap.FILL[0];
    fillAllBtn.querySelector("kbd")?.replaceChildren(...(fillCode ? [keycap(fillCode)] : []));
    fillBtn
      .querySelector("kbd")
      ?.replaceChildren(...(fillCode ? [textcap("Shift"), el("span", { text: "+" }), keycap(fillCode)] : []));
  };

  /** @param {number} i @param {boolean} [additive] */
  const select = (i, additive = false) => {
    if (!game || paused || finished || hs) return;
    if (additive) toggleInSelection(i);
    else setSingleSelection(i);
    render();
  };

  /** @param {boolean} on */
  const setNoteMode = on => {
    if (!game || paused || finished || hs || editing || eliminates()) return;
    inputMode = on ? "note" : "value";
    pickingColor = false;
    removeNotes = false;
    render();
    announce(on ? "메모 모드" : "숫자 모드");
  };

  /** @param {boolean} on */
  const setMultiSelectMode = on => {
    if (!game || paused || finished || hs) return;
    multiSelectMode = on;
    drag = null;
    if (!on && selected >= 0) selection = new Set([selected]);
    render();
    announce(on ? "다중 선택 모드" : "단일 선택 모드");
  };

  const clearMultiSelect = () => {
    multiSelectMode = false;
    drag = null;
    if (selected >= 0) selection = new Set([selected]);
    else selection = new Set();
    render();
    announce("다중 선택을 해제했어요");
  };

  /**
   * 기준 셀이 속한 행·열·상자 전체를 선택한다(기준 셀은 그대로 유지).
   * @param {"row" | "col" | "box"} kind
   * @param {boolean} [additive]
   */
  const selectUnit = (kind, additive = false) => {
    if (!game || paused || finished || hs) return;
    const head = selected < 0 ? 0 : selected;
    const r = Math.floor(head / 9);
    const c = head % 9;
    /** @type {number[]} */
    const group = [];
    if (kind === "row") {
      for (let col = 0; col < 9; col++) group.push(r * 9 + col);
    } else if (kind === "col") {
      for (let row = 0; row < 9; row++) group.push(row * 9 + c);
    } else {
      const br = Math.floor(r / 3) * 3;
      const bc = Math.floor(c / 3) * 3;
      for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) group.push((br + dr) * 9 + bc + dc);
    }
    const next = additive ? new Set(selection) : new Set();
    for (const idx of group) next.add(idx);
    // 기준 셀을 맨 끝으로 두어 마지막 조작 칸 순서를 유지한다
    next.delete(head);
    next.add(head);
    selection = next;
    selected = head;
    render();
    cells[head].focus({ preventScroll: true });
    announce(kind === "row" ? `${r + 1}행 선택` : kind === "col" ? `${c + 1}열 선택` : "상자 선택");
  };

  /** 강조 후보 중 하나 이상이 보이는 빈칸 @param {number[]} shown @param {number} bits */
  const candidateCells = (shown, bits) => shown.flatMap((mask, i) => (mask & bits ? [i] : []));

  /** @param {number} digit @param {boolean} extend */
  const inspectCandidate = (digit, extend) => {
    if (!game || paused || finished || hs || candidateMask === null) return;
    const bit = 1 << (digit - 1);
    candidateMask = extend || multiCandidateFocus ? candidateMask ^ bit : candidateMask === bit ? 0 : bit;
    render();
    announce(`강조한 후보가 보이는 칸 ${candidateCells(shownNotes(game), candidateMask).length}개`);
  };

  /** @param {number[]} where */
  const selectMatchingCells = where => {
    const head = where.includes(selected) ? selected : where[0];
    selection = new Set(where.filter(i => i !== head));
    selection.add(head);
    selected = head;
    render();
    cells[head].focus({ preventScroll: true });
  };

  /** @param {number} color */
  const selectColor = color => {
    if (!game || paused || finished || hs) return;
    const marked = game.colors.flatMap((value, index) => (value === color ? [index] : []));
    if (!marked.length) {
      announce(`색 ${color}로 칠한 칸이 없어요`);
      return;
    }
    pickingColor = false;
    selectMatchingCells(marked);
    announce(`색 ${color}로 칠한 ${marked.length}칸을 선택했어요`);
  };

  /**
   * 숫자 보기: 숫자 d가 놓인 칸을 강조한다(같은 숫자를 다시 누르면 끈다). 선택은 건드리지 않으므로
   * 강조한 채로 칸을 고르고 숫자·메모를 넣거나 지울 수 있다. 아직 판에 없는 숫자도 켜 두면 놓는 대로 강조된다
   * @param {number} d
   */
  const focusDigit = d => {
    if (!game || paused || finished || hs) return;
    digitFocus = digitFocus === d ? 0 : d;
    render();
    const count = digitFocus ? digitCells(game)[d].length : 0;
    announce(
      !digitFocus ? `숫자 ${d} 강조를 껐어요` : count ? `숫자 ${d} ${count}칸 강조` : `숫자 ${d}: 아직 판에 없어요`
    );
  };

  const clearDigitFocus = () => {
    const d = digitFocus;
    digitFocus = 0;
    render();
    announce(`숫자 ${d} 강조를 껐어요`);
  };

  /** 판의 81칸 전체를 선택한다(현재 기준 셀 유지) */
  const selectAll = () => {
    if (!game || paused || finished || hs) return;
    const head = selected < 0 ? 0 : selected;
    const next = new Set();
    for (let i = 0; i < CELLS; i++) next.add(i);
    next.delete(head);
    next.add(head);
    selection = next;
    selected = head;
    render();
    cells[head].focus({ preventScroll: true });
    announce("전체 칸 선택");
  };

  const finish = async () => {
    if (!game) return;
    stopClock();
    finished = true;
    multiSelectMode = false;
    drag = null;
    setSingleSelection(-1);
    render();
    // 완료 기록(저장 전환)이 끝난 뒤에 결과 카드를 보인다. 그사이 다른 판으로 옮겼으면 보이지 않는다
    const won = game;
    const { isBest, previous, clean, isCleanBest, cleanPrevious, streak, daily, achievements, duplicate } = await onWin(
      won,
      practiceOutcome(won)
    );
    if (game !== won) return;
    const origin = source(won);
    const showMistakes = Boolean(exercise) || getSettings().showMistakes;
    $("result-title").textContent = exercise ? "해법 적용 완료" : "완성";
    setNextLabel(nextLabelOf(origin.kind, origin.free));
    resultShare.disabled = Boolean(exercise);
    // 클래식(오답 횟수 숨김)에서는 결과에도 실수를 적지 않고, "실수 횟수 보기"를 눌러야 보인다(설계 §6-4)
    const summary = (/** @type {boolean} */ withMistakes) =>
      `${formatTime(game?.elapsed ?? 0)}${withMistakes ? ` · 실수 ${game?.mistakes ?? 0}` : ""}` +
      (game?.hints ? ` · 힌트 ${game.hints}` : "");
    $("result-summary").textContent = summary(showMistakes);
    renderResultExtras(won, origin, showMistakes ? null : () => ($("result-summary").textContent = summary(true)));
    const hardest = game.rating?.hardest ? ALL_TECHNIQUE_BY_ID[game.rating.hardest] : null;
    // 마스터: 가장 어려운 해법은 힌트용 확장 해법이고, 횟수는 확장 해법을 쓴 횟수
    const hardGroup = game.difficulty === "master" ? "확장" : hardest ? TIER_NAMES[hardest.tier] : "";
    $("result-rating").textContent =
      hardest && game.rating
        ? [
            `가장 어려운 해법: ${hardest.name}(${TIER_NAMES[hardest.tier]})`,
            // 같은 등급 안의 체감 차이: 그 등급의 해법이 몇 번 필요했나(기초 등급은 늘 많아서 뺀다)
            ...(hardest.tier >= 2 && game.rating.hardCount
              ? [`${hardGroup} 해법 ${game.rating.hardCount}번 필요`]
              : []),
            `난이도 점수 ${game.rating.score}`,
          ].join(" · ")
        : "";
    renderTechniques($("result-techniques"), exercise ? null : game.rating?.counts, result.technique);
    $("result-achievements").textContent = achievements.length ? `새 업적: ${achievements.join(" · ")}` : "";
    const note = [];
    // 직접 입력한 퍼즐: 기록에는 넣지 않는다
    if (game.custom) note.push("직접 입력한 퍼즐 · 기록에는 넣지 않아요");
    // 오늘의 퍼즐: 그날 처음이면 완료와 연속 일수, 다시 풀어 빨라졌으면 줄인 시간
    if (daily)
      note.push(
        daily.first
          ? `오늘의 퍼즐 완료${daily.streak > 1 ? ` · 연속 ${daily.streak}일` : ""}`
          : daily.isBest && daily.previous !== null
            ? `오늘의 퍼즐 기록 · ${formatTime(daily.previous - game.elapsed)} 단축`
            : "오늘의 퍼즐 다시 풀기"
      );
    if (isBest) note.push(previous === null ? "첫 기록" : `최고 기록 · ${formatTime(previous - game.elapsed)} 단축`);
    else if (isCleanBest)
      note.push(
        cleanPrevious === null
          ? "힌트 없이 첫 완성"
          : `힌트 없이 최고 기록 · ${formatTime(cleanPrevious - game.elapsed)} 단축`
      );
    if (isBest && clean) note.push("힌트 없이");
    if (streak > 1) note.push(`연속 ${streak}판`);
    // 같은 풀이 시도를 이미 기록했다(다른 탭에서 먼저 끝냈다): 기록은 한 번만 센다
    if (duplicate) note.push("이미 기록한 판이라 기록에 다시 넣지 않아요");
    $("result-note").textContent = note.join(" · ");
    resultCard.hidden = false;
    render();
    announce(`${$("result-title").textContent}. ${formatTime(game.elapsed)}`);
    resultNext.focus();
  };

  /**
   * 결과 카드의 보조 행동(설계 §6-2): 난이도 바꿔 풀기 · 달력 · 같은 판 다시 · 즐겨찾기 · (오답 횟수를 숨긴 판의) 실수 횟수 보기.
   * 어떤 행동이 있는지는 흐름(core/ledger.js RESULT_EXTRAS)이 정한다 — 코스·배우기·연습은 기존 다음 행동만 둔다
   * @param {Game} g @param {import("../core/ledger.js").CompletionSource} origin @param {null | (() => void)} reveal
   */
  const renderResultExtras = (g, origin, reveal) => {
    resultBusy = false;
    lockResult(false);
    resultStatus.textContent = "";
    /** @type {HTMLElement[]} */
    const items = [];
    const extras = RESULT_EXTRAS[origin.kind];
    if (extras.includes("level")) {
      const pick = dropdown({
        id: "result-level",
        label: "난이도 바꿔 풀기",
        options: [
          { value: "", label: "난이도 바꾸기" },
          ...DIFFICULTY_ORDER.map(value => ({ value, label: levelName(value) })),
        ],
        value: "",
        onChange: value => {
          if (value) void runResult(() => result.level(value), "새 퍼즐을 만들지 못했어요. 다시 골라 주세요.", pick);
        },
      });
      items.push(pick);
    }
    // 퀴즈·도감에서 연 연습은 그곳으로 돌아간다(기록은 이미 한 번 셌고, 돌아가도 다시 세지 않는다)
    const from = origin.origin;
    if (extras.includes("back") && (from?.kind === "quiz" || from?.kind === "glossary"))
      items.push(
        button({
          id: "result-back",
          label: from.kind === "quiz" ? "퀴즈로 돌아가기" : "해법 상세로",
          icon: "arrow-left",
          onClick: () => result.back(from, origin.technique),
        })
      );
    if (extras.includes("calendar"))
      items.push(button({ id: "result-calendar", label: "달력", onClick: () => result.calendar() }));
    if (extras.includes("again")) {
      const again = button({
        id: "result-again",
        label: "같은 판 다시",
        icon: "restart",
        onClick: () => void runResult(() => result.again(g), "같은 판을 열지 못했어요.", again),
      });
      items.push(again);
    }
    if (extras.includes("favorite")) {
      const star = button({
        id: "result-favorite",
        label: "즐겨찾기",
        icon: "star",
        class: "btn-toggle",
        "aria-pressed": String(result.isFavorite(g)),
        onClick: async () => {
          const on = star.getAttribute("aria-pressed") !== "true";
          const done = await result.favorite(g, on);
          if (done === "ok") star.setAttribute("aria-pressed", String(on));
          resultStatus.textContent =
            done === "ok"
              ? on
                ? "즐겨찾기에 넣었어요. 원본 퍼즐이 보존돼요."
                : "즐겨찾기를 해제했어요."
              : done === "full"
                ? "즐겨찾기가 가득 찼어요."
                : "저장소에 쓰지 못했어요.";
        },
      });
      items.push(star);
    }
    if (reveal) {
      const show = button({
        id: "result-reveal",
        label: "실수 횟수 보기",
        onClick: () => {
          reveal();
          show.disabled = true;
        },
      });
      items.push(show);
    }
    resultExtra.replaceChildren(...items);
  };

  /**
   * 실수 제한에 걸렸다: 판을 처음으로 되돌려 저장하고(메뉴의 이어서 하기도 처음부터) 결과 카드에 "다시 풀기"
   */
  const fail = () => {
    if (!game) return;
    stopClock();
    const spent = game.elapsed;
    const count = game.mistakes;
    finished = true;
    failed = true;
    multiSelectMode = false;
    drag = null;
    setSingleSelection(-1);
    restartGame(game);
    // 새 시도로 다시 시작한다: 연속 완료를 한 번 끊고(설계 §6-3) 이 시도의 실패가 다시 세어지지 않는다
    onFail(game);
    saveGame(game);
    const shown = getSettings().showMistakes;
    $("result-title").textContent = shown ? `실수 ${count}번` : "실수 제한";
    setNextLabel("다시 풀기");
    resultShare.disabled = true;
    resultExtra.replaceChildren();
    resultStatus.textContent = "";
    $("result-summary").textContent = shown ? `${formatTime(spent)} · 실수 ${count}` : formatTime(spent);
    $("result-note").textContent = "실수 제한에 걸렸어요 · 같은 판을 처음부터 다시 풀어요";
    $("result-rating").textContent = "";
    $("result-techniques").replaceChildren();
    $("result-achievements").textContent = "";
    resultCard.hidden = false;
    render();
    announce(
      shown
        ? `실수 ${count}번. 같은 판을 처음부터 다시 풀 수 있어요`
        : "실수 제한. 같은 판을 처음부터 다시 풀 수 있어요"
    );
    resultNext.focus();
  };

  /** @param {Game} g */
  const checkPractice = g => (exercise ? practiceProgress(g, exercise, { allowOtherTechnique: Boolean(guide) }) : null);
  /**
   * 연습을 끝낸 방식(설계 §7-2 practiceOutcome): direct는 목표 해법으로 끝냈다(다른 유효 해법으로 찾은 수가 아니다).
   * 힌트를 썼는지는 판의 hints가 말한다. 연습이 아니면 null
   * @param {Game} g
   */
  const practiceOutcome = g => (exercise ? { direct: !checkPractice(g)?.otherTechnique } : null);
  /** @param {Game} g */
  const goalReached = g => (exercise ? Boolean(checkPractice(g)?.complete) : isComplete(g));

  /** @param {number} digit @param {boolean} invert */
  const enterDigit = (digit, invert = false) => {
    if (!game || paused || finished || hs) return;
    if (!digit || invert || !digitFirst() || colorMode() || selection.size > 1 || multiSelectMode)
      return input(digit, invert);
    activeDigit = activeDigit === digit ? 0 : digit;
    render();
    announce(activeDigit ? `${activeDigit} 선택. 빈칸을 눌러 적용해요` : "입력할 숫자 선택을 해제했어요");
  };

  /**
   * 숫자 하나를 넣거나(숫자 모드) 메모를 켜고 끈다(메모 모드). 0은 지우기.
   * 여러 칸을 고른 상태의 메모는 고른 칸 전체에 같은 동작을 한다: 넣을 수 있는 칸이 있으면 넣고, 모두 보이면 뺀다.
   * 메모 모드에서 Shift+숫자는 고른 칸 모두에서 그 숫자를 뺀다(일부 칸에만 보여도 넣지 않는 명시적 제거).
   * @param {number} value
   * @param {boolean} [invert] 이번 한 번만 반대 모드로(Shift+숫자)
   */
  const input = (value, invert = false) => {
    if (!game || paused || finished || hs || selected < 0) return;
    // 색칠 모드: 1–6은 색, 0(지우기)은 색 지우기, 7–9는 쓰지 않는다
    if (colorMode() && !invert) {
      if (pickingColor) {
        if (value >= 1 && value <= COLORS) selectColor(value);
      } else if (value <= COLORS) paint(value);
      return;
    }
    const multi = selection.size > 1;
    const asNote = !editing && (eliminates() || (!colorMode() && noteMode() !== (value !== 0 && invert)));
    const view = noteView();
    let changed = false;
    if (value === 0) changed = clearCells(game, selection, selected, { notesOnly: asNote, ...view });
    else if (multi && !editing && (noteMode() || eliminates()) && (invert || removeNotes))
      changed = setNotes(game, selection, value, false, selected, view);
    else if (multi && !asNote) {
      announce("여러 칸을 고른 상태에서는 메모나 지우기만 할 수 있어요");
      return;
    } else if (asNote) {
      const { addable, blocked } = noteTargets(game, multi ? selection : [selected], value, view);
      changed = multi ? toggleNotes(game, selection, value, selected, view) : toggleNote(game, selected, value, view);
      // 자동 정리가 켜져 있으면 지금 판에서 불가능한 숫자는 메모에 넣지 않는다(화면에 변화 없는 숨은 메모를 만들지 않게)
      if (!changed && !addable.length && blocked.length) {
        const reason = `${multi ? "고른 칸에는" : "이 칸에는"} ${josa(value, "이")} 들어갈 수 없어요`;
        clearHint(`${reason}. 자동 정리를 끄면 메모할 수 있어요.`);
        announce(reason);
        return;
      }
    } else changed = place(game, selected, value);
    if (!changed) return;
    // 직접 입력 자동 이동(8-10): 숫자를 넣었을 때만 다음 칸으로. 마지막 칸에서는 멈춘다(처음으로 돌아가 덮어쓰지 않는다)
    if (editing && value && !multi && getSettings().editAdvance && selected < CELLS - 1)
      setSingleSelection(selected + 1);
    const progress = checkPractice(game);
    let feedback = "";
    if (progress?.otherTechnique)
      feedback = `맞는 숫자지만 ${techniqueName(progress.otherTechnique)}로 찾은 수예요. 이번 연습은 ${techniqueName(exercise.step.technique)}로 찾아봐요.`;
    else if (progress?.correction)
      feedback = "이 해법으로 바꿀 칸과 후보를 다시 살펴봐요. 되돌리거나 ‘다음 한 수’로 확인할 수 있어요.";
    clearHint(feedback);
    if (feedback) announce(feedback);
    if (!editing && (progress?.complete ?? isComplete(game))) {
      finish();
      return;
    }
    // 실수 제한(해법 연습은 빼고): 정답과 다른 숫자를 정한 만큼 넣으면 이 판은 끝
    if (!editing && !exercise && outOfMistakes(game, getSettings().mistakeLimit)) {
      fail();
      return;
    }
    saveGame(game);
    render();
  };

  /** 진행 중인 힌트 탐색 요청을 무효로 만들고 찾는 중 표시를 지운다 */
  const cancelHintRequest = () => {
    if (findingHintType === null) return;
    hintAbort?.abort();
    hintAbort = null;
    hintTicket += 1;
    findingHintType = null;
    if (hintFeedback.textContent === "힌트를 찾는 중…") hintFeedback.textContent = "";
  };

  /** @param {string} [text] 힌트 칸에 남길 글(없으면 안내 문구) */
  const clearHint = text => {
    cancelHintRequest();
    timeline.reset();
    resetPeek();
    if (hs) {
      selected = hs.view.head;
      selection = new Set(hs.view.selection);
    }
    hs = null;
    ghosted = new Set();
    overlay.clear();
    hintCard.setAttribute("hidden", "");
    // 따라 하며 배우기(guide)는 안내만. 코스의 해법 익히기는 도입 설명과 안내, 그 밖의 해법 연습은 안내와 이름의 뜻
    const note = exercise && !guide && !intro && game?.practice ? NAME_NOTE[game.practice] : "";
    const task = exercise
      ? eliminates()
        ? "지울 후보를 모두 찾아요. 칸을 고르고 후보 숫자를 눌러 지워요."
        : "숫자를 확정할 칸을 찾아 그 숫자를 넣어요."
      : "";
    hintFeedback.textContent =
      text ||
      (guide
        ? [guide]
        : [
            exercise ? intro : "",
            task,
            // 해법 연습: 이름의 뜻(왜 그런 이름인지)을 안내 아래 한 줄로
            note ? `이름 · ${note}` : "",
          ]
      )
        .filter(Boolean)
        .join("\n");
  };

  const closeHint = () => {
    if (!hs && findingHintType === null) return;
    const trigger = (hs?.type ?? findingHintType) === "digit" ? hintBtn : stepBtn;
    clearHint();
    render();
    (cells[selected] ?? trigger).focus({ preventScroll: true });
  };

  const atLastHintFrame = () => hs !== null && hs.scene === hs.frames.length - 1;

  /** @param {boolean} locked */
  const renderHintNav = locked => {
    const h = hs?.hint;
    hintCard.toggleAttribute("hidden", locked || !hs);
    prevBtn.disabled = locked || !hs || hs.scene === 0;
    nextBtn.disabled = locked || !hs || atLastHintFrame();
    skipBtn.disabled = nextBtn.disabled;
    applyBtn.disabled = locked || !atLastHintFrame();
    // 꺼진 이유를 알린다(마우스를 올리면 보이고, 화면 읽기에도 읽힌다)
    const canToggleDetail = Boolean(hs && (hs.hint.kind === "step" || hs.hint.kind === "next"));
    const isBrief = getSettings().hintDetail === "brief";
    detailBtn.classList.toggle("is-invisible", !canToggleDetail);
    detailBtn.inert = !canToggleDetail;
    detailBtn.disabled = locked || !canToggleDetail;
    detailBtnLabel.textContent = isBrief ? "자세히" : "요약";
    const detailTip = isBrief ? "자세히 설명으로 전환" : "요약 설명으로 전환";
    detailBtn.setAttribute("aria-label", detailTip);
    detailBtn.title = detailTip;
    const why = !locked && hs && !atLastHintFrame() ? "마지막 장면에서 적용할 수 있어요" : "";
    applyBtn.title = why;
    if (why) applyBtn.setAttribute("aria-description", why);
    else applyBtn.removeAttribute("aria-description");
    const placement = h?.kind === "next" ? h.scene.step.placements[0] : undefined;
    const digit = h?.kind === "step" || h?.kind === "reveal" ? h.digit : placement?.[1];
    const label =
      h?.kind === "mistake"
        ? "지우기"
        : h?.kind === "notes"
          ? h.cleared
            ? "메모 해제"
            : "고치기"
          : h?.kind === "reveal"
            ? "답 넣기"
            : !atLastHintFrame()
              ? "적용"
              : digit
                ? `${digit} 넣기`
                : "후보 지우기";
    /** @type {HTMLElement} */ (applyBtn.querySelector(".btn-label")).textContent = label;
  };

  const chipOf = (/** @type {string} */ id) => `${techniqueName(id)} · ${TIER_NAMES[techniqueTier(id)]}`;
  /** @param {number[]} cells @returns {Visual} */
  const focusCells = cells => ({
    units: [],
    cells: cells.map(cell => ({ cell, role: "pivot" })),
    cands: [],
    links: [],
  });

  /**
   * 장면 바의 단계: 시작 장면과 해법 한 단계(scene)마다 하나. 툴팁의 짧은 설명은 그 단계가 하는 일
   * @param {import("../core/hint.js").Hint} hint @param {HintFrame[]} frames @returns {TimelineGroup[]}
   */
  const hintGroups = (hint, frames) => {
    if (hint.kind !== "step" && hint.kind !== "next")
      return [{ title: frames[0].title, detail: "", start: 0, count: 1 }];
    /** @type {TimelineGroup[]} */
    const groups = [];
    let start = 0;
    // 단계별 힌트: 해법 이름·살펴볼 곳 장면이 근거 앞에 온다(자세한 설명은 결론이 나오기 전까지 가린다)
    stagedFrames.forEach((frame, k) => groups.push({ title: frame.title, detail: "", start: k, count: 1 }));
    start = stagedFrames.length;
    if (hint.kind === "step") {
      groups.push({ title: "시작", detail: `${cellName(hint.cell)}에 들어갈 숫자 찾기`, start, count: 1 });
      start += 1;
    }
    const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
    scenes.forEach((scene, i) => {
      const { placements, eliminations, technique } = scene.step;
      const count = frameCounts[i];
      const detail = placements.length
        ? placements.map(([c]) => `${cellName(c)}에 넣을 숫자`).join(", ")
        : `후보 ${eliminations.length}개 지우기`;
      // 긴 풀이(강제 네트)는 구간(첫 가정 · 분기 · 경우 1 · 경우 2 · 결론)마다 칸을 나눈다. 구간이 없는 장면은 앞 구간을 잇는다
      /** @type {TimelineGroup[]} */
      const parts = [];
      let current = "";
      for (let k = 0; k < count; k++) {
        const { part } = frames[start + k];
        const last = parts.at(-1);
        if (last && (!part || part.title === current)) last.count++;
        else {
          current = part?.title ?? "";
          parts.push({
            title: part ? `${chipOf(technique)} · ${part.title}` : chipOf(technique),
            detail: part ? part.detail : detail,
            start: start + k,
            count: 1,
            scene: i,
          });
        }
      }
      groups.push(...parts);
      start += count;
    });
    return groups;
  };
  /** hintFrames가 해법 단계마다 만든 장면 수(hintGroups가 쓴다) */
  let frameCounts = /** @type {number[]} */ ([]);
  /** 단계별 힌트(설정)가 근거 앞에 둔 장면: 해법 이름 → 살펴볼 곳. 결론(숫자·지울 후보)은 들어 있지 않다 */
  let stagedFrames = /** @type {HintFrame[]} */ ([]);

  /**
   * 5-2 단계별 힌트의 앞 장면. 기존 힌트 결과를 재사용하고 새 탐색은 하지 않는다. 장면 이름·본문·그림에는 숫자·칸·지울 후보를 담지 않는다
   * @param {import("../core/hint.js").Hint} hint @returns {HintFrame[]}
   */
  const stagedIntro = hint => {
    if ((hint.kind !== "step" && hint.kind !== "next") || !getSettings().hintStaged) return [];
    const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
    const names = [...new Set(scenes.map(scene => techniqueName(scene.step.technique)))].join(", ");
    /** @type {HintFrame[]} */
    const frames = [
      {
        title: "해법",
        text: `이번 한 수는 ${names}로 찾을 수 있어요. 어디를 살펴볼지 먼저 생각해 보고, 다음 장면으로 넘어가 보세요.`,
        visual: { units: [], cells: [], cands: [], links: [] },
      },
    ];
    const units = [
      ...new Set(
        scenes[0].step.visual.units.filter(mark => mark.role === "focus" || mark.role === "base").map(mark => mark.unit)
      ),
    ];
    if (units.length)
      frames.push({
        title: "살펴볼 곳",
        text: `${units.map(unitName).join(", ")}안을 살펴보세요. 아직 숫자와 칸은 알려 주지 않아요.`,
        visual: { units: units.map(unit => ({ unit, role: "focus" })), cells: [], cands: [], links: [] },
      });
    return frames;
  };

  /** @param {import("../core/hint.js").Hint} hint @param {number[]} board @returns {HintFrame[]} */
  const hintFrames = (hint, board) => {
    stagedFrames = [];
    const names = (/** @type {number[]} */ cells) => cells.map(cellName).join(", ");
    if (hint.kind === "mistake")
      return [
        {
          title: exercise ? "입력 확인" : "틀린 숫자",
          text: exercise
            ? `${names(hint.cells)}의 입력은 이번 연습에서 찾는 한 수와 달라요. 지우기를 누르면 지워요.`
            : `${names(hint.cells)}의 숫자가 정답과 달라요. 지우기를 누르면 지워요.`,
          visual: focusCells(hint.cells),
        },
      ];
    // 빈칸을 모두 일부러 비운 판(메모 모두 지우기 직후): 메모가 틀린 것이 아니라 힌트가 쓸 후보가 없다. 힌트 횟수에 세지 않는다
    if (hint.kind === "notes" && hint.cleared)
      return [
        {
          title: "메모가 모두 비어 있어요",
          text: "모든 빈칸의 메모를 일부러 비워 둔 상태라 힌트가 쓸 후보가 없어요. 메모 해제를 누르면 빈칸을 아직 메모하지 않은 칸으로 되돌리고(자동 후보 보기가 꺼져 있으면 판은 그대로 보여요), 힌트를 다시 누르면 이어서 알려 줘요. 이 안내는 힌트 횟수에 세지 않아요.",
          visual: focusCells([]),
        },
      ];
    if (hint.kind === "notes")
      return [
        {
          title: "메모 확인",
          text: exercise
            ? `${names(hint.cells)}에서 이번 해법으로 바꿀 수 있는 후보 이외의 메모가 바뀌었어요. 고치기를 누르면 원래 후보를 채워요.`
            : `${names(hint.cells)}의 메모에 정답이 빠져 있어요. 고치기를 누르면 후보를 다시 채워요.`,
          visual: focusCells(hint.cells),
        },
      ];
    if (hint.kind === "reveal")
      return [
        {
          title: "답 보기",
          text: `${cellName(hint.cell)}에서 막혔다면 답을 넣고 이어서 풀 수 있어요.`,
          visual: focusCells([hint.cell]),
        },
      ];
    stagedFrames = stagedIntro(hint);
    const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
    const intro =
      hint.kind === "step"
        ? [
            {
              title: "다음 숫자",
              text: `${cellName(hint.cell)}의 숫자를 찾을 수 있어요. ${hint.techniques.map(techniqueName).join(", ")}의 근거를 차례로 살펴볼게요.`,
              visual: focusCells([hint.cell]),
            },
          ]
        : [];
    // 자세히는 추론을 따라가고, 요약은 핵심 규칙과 현재 판의 근거를 먼저 보여 준다.
    const detail = getSettings().hintDetail;
    const perScene = scenes.map(scene =>
      explainStepForDetail(scene, board, detail).map(frame => ({
        ...frame,
        title: chipOf(scene.step.technique),
        cands: scene.cands,
      }))
    );
    frameCounts = perScene.map(frames => frames.length);
    return [...stagedFrames, ...intro, ...perScene.flat()];
  };

  const showHint = () => {
    if (!hs) return;
    const { title, text, visual, cands, examples } = hs.frames[hs.scene];
    const plain = resultOnly(visual);
    const shown = !hs.showEvidence && plain ? plain : visual;
    hintChip.textContent = title;
    resetPeek();
    const carried = carriedEliminations();
    const notes = game ? shownNotes(game) : undefined;
    // 꼬리표는 후보가 보이는 메모에 있거나 힌트 그림에 보이는 칸을 짚는다.
    const visibleCarried = new Map(
      [...carried].filter(([c, mask]) => ((notes?.[c] ?? 0) & mask) !== 0 || visual.cands.some(m => m.cell === c))
    );
    renderExplanation(hintText, text, shown, examples, visibleCarried);
    comparison.render(Boolean(plain), hs.showEvidence);
    // 이 힌트에 결과만/근거와 결과를 고를 장면이 하나도 없으면 자리도 두지 않는다(한 힌트 안에서는 그대로라 배치가 흔들리지 않는다)
    comparison.element.classList.toggle("is-collapsed", !hs.frames.some(frame => resultOnly(frame.visual)));
    hintFeedback.textContent = "";
    hintDots.textContent = hs.frames.length > 1 ? `${hs.scene + 1}/${hs.frames.length}` : "";
    // 단계별 힌트: 결론 전에는 장면 바의 설명(툴팁·읽기)에 다음 장면의 칸·결과를 싣지 않는다
    const concealed = stagedFrames.length > 0 && !atLastHintFrame();
    timeline.render(concealed ? hs.groups.map(g => ({ ...g, detail: "" })) : hs.groups, hs.scene);
    ghosted = overlay.draw({
      visual: shown,
      cands: cands ?? [],
      notes,
      level: cands ? "full" : "region",
      removed: carried,
    });
    const focused = document.activeElement;
    render();
    hintText.scrollTop = 0;
    if ((focused === nextBtn || focused === skipBtn) && nextBtn.disabled) applyBtn.focus({ preventScroll: true });
    if (focused === prevBtn && prevBtn.disabled) nextBtn.focus({ preventScroll: true });
    if (
      boardEl.contains(focused) ||
      focused === $("resume") ||
      (inputControls.contains(focused) && hintPanel.contains(focused))
    )
      (nextBtn.disabled ? applyBtn : nextBtn).focus({ preventScroll: true });
    announce(`${title}. ${text}`);
  };

  /**
   * 찾은 힌트를 화면 상태(hs)와 판에 반영한다(연습 판 동기 경로·Worker 비동기 경로 공용)
   * @param {"digit" | "step"} type
   * @param {import("../core/hint.js").Hint | null} hint
   */
  const applyFoundHint = (type, hint) => {
    if (!game || !hint) return;
    const frames = hintFrames(hint, game.board);
    const revision = noteRevision(game);
    hs = {
      type,
      hint,
      revision,
      frames,
      groups: hintGroups(hint, frames),
      // 해법 단계들(장면 바의 칸은 group.scene으로 이 목록을 가리킨다. 시작 칸은 없음)
      scenes: hint.kind === "step" ? hint.scenes : hint.kind === "next" ? [hint.scene] : [],
      scene: 0,
      view: captureView(),
      showEvidence: true,
    };
    drag = null;
    digitTap = null;
    setSingleSelection(-1);
    // 비워 둔 메모 안내(cleared)는 풀이 도움이 아니라 세지 않는다(S13-F1)
    const counts = !(hint.kind === "notes" && hint.cleared);
    if (counts && revision !== lastHintState) {
      lastHintState = revision;
      game.hints += 1;
    }
    saveGame(game);
    showHint();
    layoutHint();
    if (hintCard.parentElement === hintDocks.narrow) {
      const nav = $("hint-nav");
      const bounds = nav.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > innerHeight) {
        (hintCard.offsetHeight <= innerHeight ? hintCard : nav).scrollIntoView({ block: "nearest" });
      }
    }
  };

  /**
   * 힌트 버튼·키: 같은 종류면 한 단계 더, 다른 종류거나 처음이면 새로 찾는다
   * @param {"digit" | "step"} [type] 없으면 지금 힌트를 앞으로(다음 장면 버튼)
   */
  const hintForward = async type => {
    if (!game || paused || finished || editing) return;
    if (type === "digit" && eliminates()) return;
    if (type && (!hs || hs.type !== type)) {
      if (findingHintType === type) return;
      const progress = checkPractice(game);
      if (progress) {
        /** @type {import("../core/hint.js").Hint | null} */
        const hint = progress.correction ?? { kind: "next", scene: progress.alternative ?? exercise };
        applyFoundHint(type, hint);
        return;
      }
      const targetGame = game;
      const revision = noteRevision(targetGame);
      const ticket = ++hintTicket;
      findingHintType = type;
      hintFeedback.textContent = "힌트를 찾는 중…";
      render();
      hintAbort = new AbortController();
      try {
        const hint = await requestHint(type, targetGame, hintAbort.signal);
        if (
          ticket !== hintTicket ||
          game !== targetGame ||
          noteRevision(game) !== revision ||
          paused ||
          finished ||
          editing
        ) {
          if (ticket === hintTicket) {
            findingHintType = null;
            if (hintFeedback.textContent === "힌트를 찾는 중…") hintFeedback.textContent = "";
            render();
          }
          return;
        }
        findingHintType = null;
        if (!hint) {
          if (hintFeedback.textContent === "힌트를 찾는 중…") hintFeedback.textContent = "";
          render();
          return;
        }
        applyFoundHint(type, hint);
      } catch (err) {
        // 취소(닫기·판 바꾸기)는 실패가 아니다 — 취소한 쪽이 이미 표시를 정리했다
        if (ticket !== hintTicket || isAbort(err)) return;
        findingHintType = null;
        hintFeedback.textContent = "힌트를 찾지 못했어요. 다시 시도해 주세요.";
        render();
      }
      return;
    }
    if (findingHintType !== null || !hs) return;
    if (atLastHintFrame()) {
      hintApply();
      return;
    }
    goToFrame(hs.scene + 1);
  };

  /** @param {number} frame */
  const goToFrame = frame => {
    if (!hs || !game) return;
    hs.scene = Math.max(0, Math.min(hs.frames.length - 1, frame));
    showHint();
  };

  /** 힌트 카드 안에서 자세히/요약 설명을 즉시 전환한다(현재 보고 있던 단계를 유지하고 힌트 횟수는 늘리지 않는다) */
  const toggleHintDetail = () => {
    if (!hs || !game || paused || finished) return;
    if (hs.hint.kind !== "step" && hs.hint.kind !== "next") return;
    const nextDetail = getSettings().hintDetail === "brief" ? "full" : "brief";
    const group = groupIndex();
    const currentGroup = group >= 0 ? hs.groups[group] : null;
    // 같은 해법 단계로 옮긴다(자세히는 긴 단계를 구간으로 나누므로 칸 번호가 아니라 단계로 맞춘다). 단계 끝에 있었으면 끝으로
    const stepGroups = (/** @type {TimelineGroup[]} */ list) => list.filter(g => g.scene === currentGroup?.scene);
    const before = stepGroups(hs.groups).at(-1);
    const wasStepEnd = Boolean(before && hs.scene === before.start + before.count - 1);
    onHintDetail?.(nextDetail);
    const frames = hintFrames(hs.hint, game.board);
    const groups = hintGroups(hs.hint, frames);
    const target = currentGroup ? stepGroups(groups) : [];
    const last = target.at(-1);
    let nextScene = 0;
    if (last) nextScene = wasStepEnd ? last.start + last.count - 1 : target[0].start;
    hs = { ...hs, frames, groups, scene: nextScene };
    showHint();
    layoutHint();
  };

  /** 이전 장면(Shift+힌트 키) */
  const hintBack = () => {
    if (!hs || paused || finished) return;
    if (hs.scene === 0) return;
    hs.scene -= 1;
    showHint();
  };

  /** 넣기·적용·지우기·고치기 */
  const hintApply = () => {
    if (!hs || !game || paused || finished) return;
    if (!atLastHintFrame()) return;
    const g = game;
    const h = hs.hint;
    // 힌트를 찾은 뒤 숫자나 메모가 바뀌었으면 근거가 달라졌을 수 있다 — 적용하지 않고 다시 찾게 한다
    if (noteRevision(g) !== hs.revision) {
      clearHint("힌트를 찾은 뒤 판이 바뀌었어요. 힌트를 다시 눌러 주세요.");
      render();
      return;
    }
    let done = "";
    // 모든 적용은 되돌리기 한 번으로 통째로 되돌린다. 안내의 개수는 실제로 바뀐 칸·후보만 센다
    if (h.kind === "mistake") {
      const wrong = h.cells.filter(c => g.board[c] && !g.puzzle[c]);
      clearCells(g, wrong);
      done = `${exercise ? "입력한" : "틀린"} 숫자를 지웠어요: ${wrong.map(cellName).join(", ")}`;
    } else if (h.kind === "notes" && h.cleared) {
      const blanks = g.board.flatMap((d, c) => (d || g.puzzle[c] ? [] : [c]));
      unsetNotes(g, blanks);
      done = "빈칸의 메모를 해제했어요. 힌트를 다시 누르면 이어서 알려 줘요.";
    } else if (h.kind === "notes") {
      resetNotes(g, h.cells);
      done = `메모를 다시 채웠어요: ${h.cells.map(cellName).join(", ")}`;
    } else {
      // 다음 숫자: 확정과 앞 단계의 후보 제거 · 다음 한 수: 그 단계 · 답 보기: 확정만
      const step =
        h.kind === "next"
          ? h.scene.step
          : {
              placements: /** @type {Array<[number, number]>} */ ([[h.cell, h.digit]]),
              eliminations: h.kind === "step" ? h.scenes.flatMap(scene => scene.step.eliminations) : [],
            };
      // 실제로 지워지는 후보(칸 × 숫자, 겹치지 않게)와 먼저 메모로 적는 칸: applyHintStep과 같은 기준
      const logical = logicalCandidates(g);
      const removed = new Set(
        step.eliminations
          .filter(([c, d]) => !g.board[c] && (g.noteDefined[c] ? g.notes[c] : logical[c]) & (1 << (d - 1)))
          .map(([c, d]) => c * 10 + d)
      );
      const written = new Set([...removed].map(key => Math.floor(key / 10)).filter(c => !g.noteDefined[c])).size;
      applyHintStep(g, step);
      const placed = step.placements.map(([c, d]) => `${cellName(c)} = ${d}`).join(", ");
      const filled = written ? `(메모하지 않았던 ${written}칸은 지금 후보를 먼저 적었어요)` : "";
      done = !placed
        ? removed.size
          ? `후보 ${removed.size}개를 지웠어요${filled}.`
          : "지울 후보가 이미 메모에 없어요."
        : `넣었어요: ${placed}` +
          (removed.size
            ? ` · ${h.kind === "step" ? "앞 단계 " : ""}후보 ${removed.size}개도 메모에서 지웠어요${filled}`
            : "");
    }
    const focusWasInCard = hintCard.contains(document.activeElement);
    clearHint(done);
    if (focusWasInCard) cells[selected < 0 ? 0 : selected].focus({ preventScroll: true });
    announce(done);
    if (goalReached(g)) {
      finish();
      return;
    }
    saveGame(g);
    render();
    if (selected >= 0) cells[selected].focus({ preventScroll: true });
  };

  const openTools = () => {
    if (!game || editing || paused || finished || hs) return;
    const g = game;
    const dialog = /** @type {HTMLDialogElement} */ ($("play-tools"));
    const targets = [...selection].filter(i => !g.board[i] && !g.puzzle[i]);
    const fillSelection = button({
      label: "선택 채우기",
      disabled: !targets.some(i => !g.noteDefined[i]) || eliminates(),
      onClick: () => {
        dialog.close();
        doFill(true);
      },
    });
    const fillAll = button({
      id: "fill-all-notes",
      label: "전체 후보 채우기",
      disabled: eliminates(),
      onClick: () => {
        dialog.close();
        doFill(false);
      },
    });
    const recalculate = button({
      id: "recalculate-notes",
      label: "선택한 후보 다시 계산",
      disabled: !targets.length || eliminates(),
      onClick: () => {
        dialog.close();
        if (!resetNotes(g, targets)) return;
        saveGame(g);
        clearHint("선택한 칸의 후보를 다시 계산했어요.");
        render();
      },
    });
    const release = button({
      id: "unset-notes",
      label: "선택한 메모 해제",
      disabled: !targets.some(i => g.noteDefined[i]) || eliminates(),
      onClick: () => {
        dialog.close();
        if (!unsetNotes(g, targets)) return;
        saveGame(g);
        clearHint(
          getSettings().autoCandidates
            ? "선택한 칸의 메모를 해제했어요. 자동 후보가 다시 보여요."
            : "선택한 칸의 메모를 해제했어요. 자동 후보 보기를 켜면 가능한 후보가 보여요."
        );
        render();
      },
    });
    const automatic = toggle({
      id: "auto-candidates",
      checked: getSettings().autoCandidates,
      onChange: on => {
        onAutoCandidates(on);
        render();
      },
    });
    const checkpoint = () => {
      saveCheckpoint(g);
      saveGame(g);
      dialog.close();
      announce("체크포인트를 저장했어요");
    };
    const savePoint = g.checkpoint
      ? confirmButton({ label: "체크포인트 교체", confirmLabel: "정말 교체", onConfirm: checkpoint })
      : button({ label: "체크포인트 저장", onClick: checkpoint });
    const restorePoint = button({
      label: "체크포인트로 돌아가기",
      disabled: !g.checkpoint,
      onClick: () => {
        dialog.close();
        if (!restoreCheckpoint(g)) return;
        saveGame(g);
        clearHint("체크포인트로 돌아왔어요. 되돌리기로 복원 전 상태로 돌아갈 수 있어요.");
        render();
      },
    });
    // 한꺼번에 지우기(8-05·8-06): 판 전체에 적용하고 되돌리기 한 번으로 돌아온다
    const autoShown = getSettings().autoCandidates;
    const hasNotes = g.puzzle.some((given, i) =>
      given ? false : g.noteDefined[i] ? g.notes[i] !== 0 : autoShown && !g.board[i]
    );
    const eraseColors = button({
      id: "clear-all-colors",
      label: "색칠 모두 지우기",
      disabled: !g.colors.some(Boolean),
      onClick: () => {
        dialog.close();
        if (!clearAllColors(g)) return;
        saveGame(g);
        clearHint("모든 색칠을 지웠어요. 숫자와 메모는 그대로예요. 되돌리기로 돌아갈 수 있어요.");
        render();
      },
    });
    const eraseNotes = button({
      id: "clear-all-notes",
      label: "메모 모두 지우기",
      disabled: !hasNotes || Boolean(g.practiceCandidates),
      onClick: () => {
        dialog.close();
        if (!clearAllNotes(g)) return;
        saveGame(g);
        clearHint("모든 메모를 지웠어요. 자동 후보도 비워 둬요. 되돌리기로 돌아갈 수 있어요.");
        render();
      },
    });
    // 퍼즐 문자열 복사(8-09): 81자리, 0은 빈칸. 후보·색·정답·시간은 담지 않는다.
    // 결과는 창 아래 알림 칸에. 클립보드가 막히면 설명 글 자리에 직접 복사할 글 칸을 겹쳐 보인다(빈 자리를 따로 두지 않는다)
    const toolsNotice = el("p", { class: "notice-slot", role: "status" });
    const copyHelp = el("p", {
      class: "field-help",
      text: "81자리 숫자예요(0은 빈칸). ‘지금 숫자’를 직접 입력으로 붙여 넣으면 내가 넣은 숫자도 주어진 숫자가 돼요. 진행을 옮기려면 백업을 쓰세요.",
    });
    const copyField = textInput({ id: "copy-fallback", readonly: "", "aria-label": "복사할 81자리 문자열" });
    copyField.classList.add("is-invisible");
    const copyAction = (/** @type {string} */ label, /** @type {string} */ id, /** @type {number[]} */ cellsToCopy) =>
      button({
        id,
        label,
        onClick: async () => {
          const text = cellsToCopy.join("");
          const ok = await copyText(text);
          copyField.classList.toggle("is-invisible", ok);
          copyHelp.classList.toggle("is-invisible", !ok);
          if (!ok) {
            copyField.value = text;
            copyField.select();
          }
          toolsNotice.textContent = ok
            ? "복사했어요. 0은 빈칸이에요."
            : "복사하지 못했어요. 글 칸의 81자리를 직접 복사해 주세요.";
        },
      });
    const copySection = exercise
      ? []
      : [
          el("h3", { class: "records-subtitle", text: "퍼즐 문자열" }),
          el(
            "div",
            { class: "actions-row" },
            copyAction("처음 퍼즐 복사", "copy-puzzle", g.puzzle),
            copyAction("지금 숫자 복사", "copy-board", g.board)
          ),
          el("div", { class: "copy-slot" }, copyHelp, copyField),
        ];
    /** 이 판 관리(설계 §4-3): 처음부터 · 다른 판 · 보관 · 삭제 · 즐겨찾기. 해법 연습은 처음부터만(다른 연습은 결과 카드의 다음 연습) */
    const manageSection = () => {
      const fail = (/** @type {string} */ text) => {
        dialog.close();
        clearHint(text);
        announce(text);
      };
      const restartAction = async () => {
        dialog.close();
        if (await manage.restart(g)) {
          api.start(g, exercise ? { guide, intro } : undefined);
          announce(exercise ? "이 연습을 처음부터 다시 해요" : "같은 판을 처음부터 다시 풀어요");
        } else fail("처음부터 다시 풀지 못했어요. 지금 판은 그대로예요.");
      };
      const restart = hasProgress(g)
        ? confirmButton({
            id: "restart-puzzle",
            label: "처음부터 다시",
            confirmLabel: "정말 처음부터",
            icon: "restart",
            onConfirm: restartAction,
          })
        : button({ id: "restart-puzzle", label: "처음부터 다시", icon: "restart", onClick: restartAction });
      // 해법 연습·따라 하며 배우기 단계: 그 판(고정 예제)만 처음부터. 다른 칸의 진행·기록은 건드리지 않는다
      if (exercise)
        return [
          el("h3", { class: "records-subtitle", text: "이 연습" }),
          el("div", { class: "actions-row" }, restart),
          el("p", {
            class: "field-help",
            text: "처음부터 다시는 이 연습 판만 처음 상태로 되돌려요. 같은 해법의 다른 연습이나 기록에는 영향이 없어요.",
          }),
        ];
      const other = button({
        id: "other-puzzle",
        label: g.daily ? "일반 퍼즐로 바꾸기" : "같은 난이도의 다른 판",
        onClick: async () => {
          dialog.close();
          clearHint("새 퍼즐을 만드는 중…");
          if (!(await manage.other(g))) fail("새 퍼즐을 만들지 못했어요. 지금 판은 그대로예요.");
        },
      });
      const archive = button({
        id: "archive-puzzle",
        label: "보관하고 메뉴로",
        onClick: async () => {
          dialog.close();
          if (!(await manage.archive(g))) fail("보관하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
        },
      });
      const discard = confirmButton({
        id: "discard-puzzle",
        label: "삭제하고 메뉴로",
        confirmLabel: "정말 삭제",
        onConfirm: async () => {
          dialog.close();
          if (!(await manage.discard(g))) fail("판을 지우지 못했어요. 지금 판은 그대로예요.");
        },
      });
      const liked = result.isFavorite(g);
      const favorite = button({
        id: "favorite-puzzle",
        label: "즐겨찾기",
        icon: "star",
        class: "btn-toggle",
        "aria-pressed": String(liked),
        onClick: async () => {
          const done = await result.favorite(g, !liked);
          dialog.close();
          const text =
            done === "ok"
              ? liked
                ? "즐겨찾기를 해제했어요."
                : "원본 퍼즐을 즐겨찾기에 넣었어요."
              : done === "full"
                ? "즐겨찾기가 가득 찼어요."
                : "즐겨찾기를 저장하지 못했어요.";
          clearHint(text);
          announce(text);
        },
      });
      return [
        el("h3", { class: "records-subtitle", text: "이 판" }),
        el("div", { class: "actions-row" }, restart, other),
        el("div", { class: "actions-row" }, archive, discard, favorite),
        el("p", {
          class: "field-help",
          text: "처음부터 다시는 같은 퍼즐을 새 시도로 시작해요(기록에 들어간 완료는 그대로). 값·메모를 손댄 판을 다시 시작하거나 삭제하면 연속 완료 기록이 끊겨요. 보관은 확인 없이 저장해요.",
        }),
      ];
    };
    fillDialog(dialog, {
      title: "풀이 도구",
      body: el(
        "div",
        { class: "dialog-tools" },
        // 구역마다 제목을 둔다(후보 메모 · 체크포인트 · 한꺼번에 지우기 · 퍼즐 문자열 · 이 판)
        el("h3", { class: "records-subtitle", text: "후보 메모" }),
        fieldRow({
          id: "auto-candidates",
          label: "자동 후보 보기",
          hint: "아직 메모하지 않은 칸에 가능한 후보를 옅게 표시해요. 메모를 지워 비운 칸은 그대로 비워 둬요.",
          control: automatic,
        }),
        el("div", { class: "actions-row" }, fillAll, fillSelection, recalculate, release),
        el("p", {
          class: "field-help",
          text:
            "전체 채우기는 아직 메모하지 않은 빈칸에 가능한 후보를 적고(지운 후보는 되살리지 않아요), " +
            "다시 계산은 선택한 빈칸의 후보를 처음부터 다시 적어요. 메모 해제는 선택한 칸을 메모하지 않은 칸으로 되돌려요.",
        }),
        el("h3", { class: "records-subtitle", text: "체크포인트" }),
        el("div", { class: "actions-row" }, savePoint, restorePoint),
        el("p", { class: "field-help", text: "체크포인트에는 현재 숫자·메모·색칠을 저장해요." }),
        el("h3", { class: "records-subtitle", text: "한꺼번에 지우기" }),
        el("div", { class: "actions-row" }, eraseColors, eraseNotes),
        el("p", {
          class: "field-help",
          text:
            "색칠 모두 지우기는 색만, 메모 모두 지우기는 숫자를 채운 칸의 숨은 메모까지 비워요(자동 후보도 비워 둬요). " +
            "자동 후보로 돌아가려면 칸을 골라 ‘선택한 메모 해제’를 쓰세요.",
        }),
        ...copySection,
        ...manageSection()
      ),
      notice: toolsNotice,
      actions: [],
      closeId: "play-tools-close",
    });
    dialog.showModal();
  };

  /** 후보 채우기(F): 판 전체, Shift와 함께 누르면 선택한 칸만 */
  const doFill = (selectedOnly = false) => {
    if (!game || paused || finished || editing || eliminates() || hs) return;
    if (!fillNotes(game, selectedOnly ? selection : undefined)) {
      clearHint("채울 후보가 없어요.");
      announce("채울 후보가 없어요");
      render();
      return;
    }
    clearHint(
      selectedOnly ? "선택한 빈칸에 후보를 채웠어요." : "빈칸마다 후보를 채웠어요. 되돌리기로 되돌릴 수 있어요."
    );
    saveGame(game);
    render();
  };

  hintBtn.addEventListener("click", () => hintForward("digit"));
  stepBtn.addEventListener("click", () => hintForward("step"));
  fillBtn.addEventListener("click", () => doFill(true));

  /** 되돌리기·다시 하기: 바뀐 조작의 중심 칸으로 옮겨 간다(힌트를 보던 중이면 선택은 그대로)
   * @param {(game: Game) => number} step */
  const travel = step => {
    if (!game || paused || finished) return;
    const wasHint = Boolean(hs);
    const at = step(game);
    if (at < 0) return;
    clearHint();
    if (!wasHint) {
      if (selection.size > 1 && selection.has(at)) selected = at;
      else setSingleSelection(at);
    }
    if (exercise && goalReached(game)) {
      finish();
      return;
    }
    saveGame(game);
    render();
    cells[selected < 0 ? 0 : selected].focus({ preventScroll: true });
  };
  const doUndo = () => travel(undo);
  const doRedo = () => travel(redo);

  const pause = () => {
    digitTap = null;
    if (!game || paused || finished || editing) return;
    cancelHintRequest();
    holdClock("pause");
    paused = true;
    pauseCard.hidden = false;
    saveGame(game);
    $("resume").focus();
    render();
  };

  const resume = () => {
    if (!game || !paused) return;
    paused = false;
    pauseCard.hidden = true;
    releaseClock("pause");
    if (hs) showHint();
    else {
      render();
      cells[selected < 0 ? 0 : selected].focus({ preventScroll: true });
    }
  };

  /** @param {number} i @param {boolean} [extend] */
  const moveTo = (i, extend = false) => {
    if (hs) return;
    if (extend) {
      if (selected >= 0 && !selection.has(selected)) selection.add(selected);
      addToSelection(i);
      render();
    } else {
      select(i);
    }
    cells[i].focus({ preventScroll: true });
  };

  $("resume").addEventListener("click", resume);
  $("result-home").addEventListener("click", () => onHome());
  $("result-next").addEventListener("click", () => {
    if (!game) return;
    if (failed) api.start(game);
    else
      void runResult(
        () => onNext(/** @type {Game} */ (game)),
        "새 퍼즐을 만들지 못했어요. 다시 눌러 주세요.",
        resultNext
      );
  });

  // 다른 탭·앱으로 가면 시간을 멈춘다(흐르던 중이었으면 돌아왔을 때 일시정지 카드). 숨은 동안은 다른 이유가 풀려도 흐르지 않는다
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (clock.running) pause();
      holdClock("hidden");
    } else releaseClock("hidden");
  });

  /** 키 배치는 설정이 바뀔 때만 다시 만든다 */
  let compiled = { from: /** @type {unknown} */ (null), map: /** @type {Map<string, string>} */ (new Map()) };
  const actionFor = (/** @type {string} */ code) => {
    const keymap = getSettings().keymap;
    if (compiled.from !== keymap) compiled = { from: keymap, map: compileKeymap(keymap) };
    return compiled.map.get(code);
  };

  /** @param {string} action @param {boolean} [extend] */
  const move = (action, extend = false) => {
    const cur = selected < 0 ? 0 : selected;
    let r = Math.floor(cur / 9);
    let c = cur % 9;
    if (selected >= 0) {
      if (action === "UP") r = (r + 8) % 9;
      if (action === "DOWN") r = (r + 1) % 9;
      if (action === "LEFT") c = (c + 8) % 9;
      if (action === "RIGHT") c = (c + 1) % 9;
    }
    moveTo(r * 9 + c, extend);
  };

  // 키는 e.code(물리 위치)로 본다: 한글 입력 상태에서도 같은 자리에서 동작하도록
  /** @param {KeyboardEvent} e */
  const onKey = e => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (document.body.dataset.screen !== "play" || document.querySelector("dialog[open]")) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (target?.closest("button:not(.cell)") && ["Space", "Enter", "NumpadEnter"].includes(e.code)) {
      if (e.repeat) e.preventDefault();
      return;
    }
    // 칸 옆 숫자판: 그 안의 키(Tab·Enter)는 판 조작이 아니다. 판에서 키를 누르면 닫고, Esc는 닫기만
    if (picker.isOpen()) {
      if (e.repeat) return;
      if (picker.contains(e.target)) {
        if (e.key !== "Escape") return;
        e.preventDefault();
        picker.close();
        refocus();
        return;
      }
      picker.close();
      if (e.key === "Escape") {
        e.preventDefault();
        return;
      }
    }
    if (e.target === hintText && ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) return;
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      if (e.code === "KeyZ" || e.code === "KeyY") {
        e.preventDefault();
        if (e.repeat) return;
        if (e.code === "KeyY" || e.shiftKey) doRedo();
        else doUndo();
      } else if (e.code === "KeyA" && !paused && !finished) {
        e.preventDefault();
        if (!e.repeat) selectAll();
      }
      return;
    }
    if (finished) return; // 결과 카드의 버튼은 Tab·Enter로
    const action = actionFor(e.code);
    if (paused) {
      if (action === "PAUSE" || e.key === "Escape") {
        e.preventDefault();
        if (!e.repeat) resume();
      }
      return;
    }
    if (hs && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      if (e.repeat || target?.closest('[role="radiogroup"], [role="slider"]')) return;
      e.preventDefault();
      if (e.key === "ArrowLeft") hintBack();
      else if (e.key === "ArrowRight" && !atLastHintFrame()) goToFrame(hs.scene + 1);
      else if (e.key === "Home") goToFrame(0);
      else if (e.key === "End") goToFrame(hs.frames.length - 1);
      return;
    }
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    const moving = action === "UP" || action === "DOWN" || action === "LEFT" || action === "RIGHT";
    if (e.repeat && (hs || !moving)) {
      if ((digit || action || e.key === "Escape" || (target?.closest(".cell") && e.key === "Enter")) && !(hs && moving))
        e.preventDefault();
      return;
    }
    if (
      target?.closest(".cell") &&
      (e.code === "Enter" || e.code === "NumpadEnter") &&
      digitFirst() &&
      activeDigit &&
      !colorMode() &&
      selection.size === 1 &&
      !multiSelectMode &&
      !hs
    )
      input(activeDigit);
    else if (digit) enterDigit(Number(digit[1]), e.shiftKey);
    else if (e.key === "Escape") {
      if (hs || findingHintType !== null) closeHint();
      else if (colorMode()) setColorMode(false);
      else if (digitFirst() && activeDigit) {
        activeDigit = 0;
        render();
        announce("입력할 숫자 선택을 해제했어요");
      } else if (candidateMask !== null) toggleStripMode();
      else if (selection.size > 1 || multiSelectMode) clearMultiSelect();
      else if (digitFocus) clearDigitFocus();
      else onHome();
    } else if (action === "ERASE") input(0);
    else if (action === "SELECT_ROW") selectUnit("row", e.shiftKey);
    else if (action === "SELECT_COL") selectUnit("col", e.shiftKey);
    else if (action === "SELECT_BOX") selectUnit("box", e.shiftKey);
    else if (action === "NOTE") setNoteMode(!noteMode());
    else if (action === "UNDO") doUndo();
    else if (action === "REDO") doRedo();
    else if (action === "PAUSE") pause();
    else if (action === "HINT") e.shiftKey ? hintBack() : hintForward("digit");
    else if (action === "NEXT_STEP") e.shiftKey ? hintBack() : hintForward("step");
    else if (action === "FILL") doFill(e.shiftKey);
    else if (action === "COLOR") setColorMode(!colorMode());
    else if (action === "CANDIDATE_MAP") toggleStripMode();
    else if (action === "TOOLS") openTools();
    else if (moving && !hs) move(action, e.shiftKey);
    else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", onKey);

  const stageEl = $("stage");

  // ---- 직접 입력(편집) ----
  const editClear = confirmButton({
    id: "edit-clear",
    label: "비우기",
    confirmLabel: "정말 비우기",
    onConfirm: () => {
      if (!game || !editing) return;
      clearCells(
        game,
        game.board.map((_, i) => i).filter(i => game?.board[i])
      );
      hintFeedback.textContent = "";
      render();
      announce("판을 비웠어요");
    },
  });
  const editCheck = button({
    id: "edit-check",
    label: "검사하고 시작",
    icon: "check",
    variant: "primary",
    onClick: () => checkEdit(),
  });
  $("edit-bar").append(editClear, editCheck);

  /** 넣은 판을 검사한다: 통과하면 새 판으로 시작(onCustom), 아니면 이유를 알리고 고치게 한다 */
  const checkEdit = () => {
    if (!game || !editing) return;
    const check = checkCustom(game.board);
    if (!check.ok) {
      const text = customProblem(check);
      hintFeedback.textContent = text;
      announce(text);
      if ("cells" in check) {
        setSingleSelection(check.cells[0]);
        render();
        cells[selected].focus({ preventScroll: true });
      }
      return;
    }
    onCustom(/** @type {Extract<typeof check, { ok: true }>} */ (check));
  };

  const api = {
    /**
     * 퍼즐을 만드는 동안: 판을 비우고 "만드는 중" 카드. 입력은 막힌다(game이 없다)
     * @param {import("../core/generator.js").Level} difficulty
     */
    prepare(difficulty) {
      stopClock();
      exercise = null;
      lastHintState = "";
      clearHint();
      game = null;
      clearTimeout(viewTimer);
      headerShare.disabled = false;
      headerPrint.disabled = true;
      setSingleSelection(-1);
      paused = false;
      releaseClock("pause");
      finished = false;
      failed = false;
      inputMode = "value";
      activeDigit = 0;
      removeNotes = false;
      pickingColor = false;
      candidateMask = null;
      multiCandidateFocus = false;
      digitFocus = 0;
      multiSelectMode = false;
      drag = null;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      boardEl.inert = true;
      boardEl.setAttribute("aria-hidden", "true");
      boardWrap.classList.add("is-loading");
      for (const cell of cells) {
        cell.textContent = "";
        cell.className = "cell";
        cell.removeAttribute("aria-label");
      }
      $("hud-difficulty").textContent = levelName(difficulty);
      $("hud-left-label").textContent = "남은 칸";
      $("hud-left").textContent = "–";
      $("hud-mistakes").textContent = "0";
      $("hud-time").textContent = formatTime(0);
      $("key-guide-mode").textContent = "숫자";
      renderKeys(getSettings().keymap);
      for (const chip of digitChips) {
        chip.disabled = true;
        chip.setAttribute("aria-pressed", "false");
        chip.classList.remove("is-done");
        /** @type {HTMLElement} */ (chip.querySelector(".btn-meta")).textContent = "";
      }
      for (const b of [
        ...padKeys,
        eraseKey,
        applyDigitBtn,
        noteBtn,
        multiBtn,
        rowBtn,
        colBtn,
        boxBtn,
        allBtn,
        undoBtn,
        redoBtn,
        pauseBtn,
        hintBtn,
        stepBtn,
        fillBtn,
        fillAllBtn,
        removeBtn,
        candidateMultiBtn,
        candidateSelectBtn,
        stripMode,
        toolsBtn,
        colorBtn,
        ...colorChips,
        colorErase,
      ])
        b.disabled = true;
      renderHintNav(true);
    },
    /** @param {Game} next */
    /**
     * 직접 입력(편집)을 연다: 빈 판(또는 board)에 힌트를 넣고 "검사하고 시작"으로 새 판을 만든다
     * @param {number[]} [board] 처음 넣어 둘 판(붙여넣기·링크에서 고칠 것이 있을 때)
     * @param {string} [message] 판 아래 알림(무엇을 고칠지)
     */
    edit(board = Array(CELLS).fill(0), message = "") {
      stopClock();
      exercise = null;
      lastHintState = "";
      clearHint();
      boardWrap.classList.remove("is-loading");
      const blank = Array(CELLS).fill(0);
      game = createGame(0, "easy", { puzzle: blank, solution: blank.slice(), custom: true });
      headerShare.disabled = false;
      game.board = board.map(d => (Number.isInteger(d) && d >= 1 && d <= 9 ? d : 0));
      originalGrid = game.board.join("");
      editing = true;
      stageEl.classList.add("is-editing");
      document.body.classList.add("is-editing");
      paused = false;
      releaseClock("pause");
      finished = false;
      failed = false;
      inputMode = "value";
      activeDigit = 0;
      removeNotes = false;
      pickingColor = false;
      candidateMask = null;
      multiCandidateFocus = false;
      digitFocus = 0;
      multiSelectMode = false;
      drag = null;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      const first = game.board.indexOf(0);
      setSingleSelection(first < 0 ? 0 : first);
      render();
      hintFeedback.textContent = message;
      cells[selected].focus({ preventScroll: true });
    },
    /** 편집 중인가 */
    get editing() {
      return editing;
    },
    get editorChanged() {
      return editing && game?.board.join("") !== originalGrid;
    },
    /**
     * @param {Game} next
     * @param {{ guide?: string, intro?: string }} [options] guide: 힌트 칸에 늘 보일 안내(따라 하며 배우기) ·
     *   intro: 해법 연습의 기본 안내 위에 늘 보일 도입 설명(단계별 코스의 해법 익히기)
     */
    start(next, { guide: text = "", intro: lesson = "" } = {}) {
      guide = text;
      intro = lesson;
      editing = false;
      stageEl.classList.remove("is-editing");
      document.body.classList.remove("is-editing");
      boardWrap.classList.remove("is-loading");
      stopClock();
      lastHintState = "";
      game = next;
      clearTimeout(viewTimer);
      exercise = practiceScene(next);
      headerShare.disabled = Boolean(exercise);
      headerPrint.disabled = false;
      paused = false;
      releaseClock("pause");
      finished = false;
      failed = false;
      inputMode = eliminates() ? "note" : "value";
      activeDigit = 0;
      removeNotes = false;
      pickingColor = false;
      candidateMask = null;
      multiCandidateFocus = false;
      digitFocus = 0;
      multiSelectMode = false;
      drag = null;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      clearHint();
      if (exercise && goalReached(game)) return finish();
      releaseClock("idle");
      // 이어서 푸는 판은 마지막 탐색 맥락(선택·모드·강조)으로, 처음 여는 판은 첫 빈칸을 골라 둔다 → 키보드로 바로 숫자를 넣을 수 있다
      if (next.view) applyView(next.view);
      else {
        const first = game.board.indexOf(0);
        setSingleSelection(first < 0 ? 0 : first);
      }
      savedView = JSON.stringify(normalizeView(captureView()));
      render();
      cells[selected].focus({ preventScroll: true });
    },
    /** 화면을 떠날 때: 시간을 모으고 멈춘다 */
    leave() {
      cancelHintRequest();
      if (editing) {
        editing = false;
        stageEl.classList.remove("is-editing");
        document.body.classList.remove("is-editing");
        game = null;
        return;
      }
      stopClock();
      if (game && !finished) saveGame(game);
      clearTimeout(viewTimer);
    },
    /** 지금까지 흐른 시간을 모아 저장하고, 흐르던 중이면 계속 흐르게 한다(창을 닫을 때) */
    persist() {
      if (!game || finished || editing) return;
      bankTime();
      saveGame(game);
    },
    /**
     * 관리 창·인쇄가 열린 동안 시계를 멈추고 판을 가린다(설계 §4-7). 이유마다 따로 넣고 빼므로 겹쳐 열어도, 그사이 일시정지해도 맞는다
     * @param {"dialog" | "print"} reason
     */
    hold(reason) {
      if (clock.holds(reason)) return;
      holdClock(reason);
      render();
    },
    /** @param {"dialog" | "print"} reason */
    release(reason) {
      if (!clock.holds(reason)) return;
      releaseClock(reason);
      render();
    },
    /**
     * 브라우저·휴대폰 뒤로가기 한 번: Esc처럼 한 단계 물러난다. 힌트 닫기 → 다중 선택 해제 → 숫자 강조 끄기 → 일시정지.
     * 더 물러날 것이 없으면(일시정지 중·완성·만드는 중) false → 메뉴로 간다(진행 중인 판은 저장돼 있다)
     * @returns {boolean} 게임 화면 안에서 처리했는가
     */
    back() {
      if (!game || finished || paused || editing) return false;
      if (hs || findingHintType !== null) closeHint();
      else if (selection.size > 1 || multiSelectMode) clearMultiSelect();
      else if (digitFocus) clearDigitFocus();
      else pause();
      return true;
    },
    refresh: render,
    /** 판 아래 알림 줄에 짧은 글(공유했어요 등) */
    notify(/** @type {string} */ text) {
      hintFeedback.textContent = text;
      announce(text);
    },
    /** 결과 카드의 공유 버튼 */
    onShareResult(/** @type {() => void} */ fn) {
      $("result-share").addEventListener("click", fn);
    },
    get current() {
      return finished ? null : game;
    },
    get printable() {
      return editing ? null : game;
    },
    elapsed,
  };
  return api;
};
