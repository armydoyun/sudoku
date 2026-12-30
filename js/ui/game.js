// 게임 화면: 판 그리기, 칸 고르기, 숫자·후보 메모 넣기(키보드·숫자 패드), 되돌리기·다시 하기, 시간, 일시정지, 결과 카드.
// 키보드만으로 끝까지 할 수 있다. 고정 키: 1–9 넣기 · 0 지우기 · Shift+숫자(이번만 반대 모드) · Esc 메뉴 · Ctrl+Z 되돌리기 · Ctrl+Y(Ctrl+Shift+Z) 다시 하기.
// 칸 옮기기·메모 모드·지우기·되돌리기·다시 하기·힌트·일시정지는 설정의 키 배치(js/input/keymap.js)를 따른다.
// 힌트 두 가지(설명은 판 위 그림 — js/ui/hint-overlay.js):
//   다음 숫자(H): 1) 확정할 수 있는 칸과 필요한 해법 2) 근거를 장면으로 하나씩(H 다음, Shift+H 이전) 3) 넣기
//   다음 한 수(G): 1) 지금 쓸 수 있는 해법과 살펴볼 곳 2) 근거 그림 3) 적용(후보 제거는 메모에, 확정은 판에)
import { button, confirmButton, iconButton, segmented, textInput, toggle } from "./components.js";
import { checkCustom, customProblem } from "../core/custom.js";
import { byId as $, el, fieldRow } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { CELLS } from "../core/sudoku.js";
import { UNITS, josa, unitName } from "../core/logic/grid.js";
import { completedUnits } from "../core/units.js";
import { createUnitFlash } from "./play-unit-flash.js";
import {
  COLORS,
  clearCells,
  digitCells,
  discardHypothesis,
  displayedNotes,
  emptyCount,
  endHypothesis,
  errorCells,
  fillNotes,
  createGame,
  hasProgress,
  hypothesisCells,
  hypothesisChanged,
  isComplete,
  noteDigits,
  noteRevision,
  activeMistakeLimit,
  outOfMistakes,
  paintCells,
  restartGame,
  noteTargets,
  redo,
  serializeGame,
  startHypothesis,
  undo,
} from "../core/game.js";
import { formatTime } from "../core/time.js";
import { levelName } from "./puzzle-names.js";
import { copyText } from "../app/links.js";
import { createPlayClock } from "./play-clock.js";
import { createResultCard } from "./play-result.js";
import { createPlayView } from "./play-view.js";
import { createViewSave } from "./play-view-save.js";
import { applyHint, createHintSession } from "./play-hint.js";
import { createHintCard } from "./play-hint-card.js";
import { NAME_NOTE } from "../core/glossary.js";
import { practiceProgress, practiceScene } from "../core/practice.js";
import { createOverlay } from "./hint-overlay.js";
import { createBoardLines } from "./board-lines.js";
import { bindLocationPeek } from "./hint-peek.js";
import { atLastFrame, carriedEliminations as carriedOf, planHint, sameStepScene } from "./play-hint-frames.js";
import { createCellPicker } from "./cell-picker.js";
import { armedEntry, armsDigit, enterValue, practiceFeedback } from "./play-input.js";
import { actionBlocked, cellIndexAt, createFocusOrigin, createGestures, keyActions, stepCell } from "./play-gesture.js";
import {
  MISTAKES_LATER,
  boardClasses,
  boardHighlights,
  candidateCells,
  countFiltered,
  drawCell,
  litBits,
  projectBoard,
  projectHud,
} from "./play-board.js";
import { controlsView, createKeyGuide, drawActions, drawControls, showAux } from "./play-controls.js";
import { createToolCommands } from "./play-tools.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/game.js").PlayView} PlayView */
/** @typedef {import("../app/settings.js").Settings} Settings */
/** @typedef {import("../app/links.js").Challenge} Challenge */

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * @param {{
 *   getSettings: () => Settings,
 *   onChange: (game: Game) => void,
 *   onAutoCandidates: (on: boolean) => void,
 *   onHintDetail?: (detail: "full" | "brief") => void,
 *   challengeFor: (game: Game) => Challenge | null,
 *   onWin: (game: Game, outcome: { direct: boolean } | null) => Promise<import("./play-result.js").WinResult | null>,
 *   onHome: () => void,
 *   onPrint: () => void,
 *   onNext: (game: Game) => void | boolean | Promise<boolean | void>,
 *   source: (game: Game) => import("../core/ledger.js").CompletionSource,
 *   onFail: (game: Game) => void,
 *   result: {
 *     level: (difficulty: import("../core/generator.js").Level) => Promise<boolean>,
 *     again: (game: Game) => Promise<boolean>,
 *     isFavorite: (game: Game) => boolean,
 *     favorite: (game: Game, on: boolean) => Promise<"ok" | "full" | "failed">,
 *     calendar: () => void,
 *     back: (from: import("./play-result.js").LearningScreen, technique: string | null) => void,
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
  challengeFor,
  onHome,
  onPrint,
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
  let paused = false;
  let finished = false;
  /**
   * 실수 제한에 걸려 끝났다(결과 카드의 다음 버튼이 "다시 풀기"). 판은 이미 처음으로 되돌려 저장해 두었고,
   * 끝난 순간의 횟수·제한·시간은 결과 화면 동안 계기판에 보이려고 여기 남긴다
   * @type {{ mistakes: number, limit: number, elapsed: number } | null}
   */
  let failure = null;
  const digitFirst = () => !editing && getSettings().inputOrder === "digit";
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
   * 탐색 상태(js/ui/play-view.js): 기준 셀·순서 있는 선택·입력 모드·다중 선택·강조의 단일 소유자.
   * 읽기 속성과 조작 단위 명령만 있다. 조건 검사·render·안내·포커스·저장 예약은 이 파일이 쥔다
   */
  const nav = createPlayView({ eliminates, digitFirst });
  /**
   * 지금 탐색 맥락(저장할 PlayView 모양). 힌트를 보는 중이면 힌트를 열기 직전의 맥락이다
   * @returns {PlayView}
   */
  const captureView = () => hintSession.shown?.view ?? nav.capture();
  const noteMode = () => nav.mode === "note";
  const colorMode = () => nav.mode === "color";
  /**
   * 메모를 보이는 설정(판 기록과 무관하다). 자동 후보는 편집·힌트·일시정지·결과 중에는 쉰다
   * @returns {import("../core/game.js").NoteView}
   */
  const noteView = () => {
    const { autoClearNotes, autoCandidates } = getSettings();
    return {
      autoClear: autoClearNotes,
      autoCandidates: autoCandidates && !editing && !paused && !finished && !hintSession.shown,
    };
  };
  /** 지금 화면에 보이는 메모(칸마다 비트) @param {Game} g */
  const shownNotes = g => displayedNotes(g, noteView());
  /**
   * 바뀐 판을 저장한다(편집 중에는 하지 않는다). 지금 탐색 맥락(선택·모드·강조)을 판에 적어 함께 저장한다(설계 §4-1)
   * @param {Game} g
   */
  const saveGame = g => {
    if (editing) return;
    if (g === game) viewSave.stamp(g);
    onChange(g);
  };
  /**
   * 탐색 맥락의 지연 저장(js/ui/play-view-save.js): 마지막으로 저장한 맥락과 600ms 대기 타이머 하나의 소유자.
   * 맥락만 저장해도 되는 판은 판이 있고 편집·완료 중이 아닐 때의 지금 판이다(기다리는 사이 판이 바뀌면 버린다)
   */
  const viewSave = createViewSave({
    capture: captureView,
    current: () => (game && !editing && !finished ? game : null),
    save: saveGame,
  });
  /** 선택·모드만 바뀌었으면 잠시 뒤 한 번 저장한다(판 기록은 그대로 — 되돌리기 기록이 생기지 않는다) */
  /** 풀이 시계(js/ui/play-clock.js): 멈춘 이유가 하나도 없을 때만 흐른다. 판이 없으면 idle. 지금 판·편집 여부는 읽기로만 건넨다 */
  const playClock = createPlayClock({ game: () => game, editing: () => editing, timeEl: $("hud-time") });
  /**
   * 힌트 세션(js/ui/play-hint.js): 탐색 요청(번호·취소·찾는 중인 종류)·보이는 힌트(계획·장면·근거 보기·흐린 칸)·센 판 상태의 단일 소유자.
   * 안내 글·render·저장·포커스와 Game 변경(힌트 횟수·적용)은 이 파일이 쥔다
   */
  const hintSession = createHintSession();
  const hintBtn = /** @type {HTMLButtonElement} */ ($("hint"));
  const stepBtn = /** @type {HTMLButtonElement} */ ($("hint-step"));
  const hypothesisBtn = /** @type {HTMLButtonElement} */ ($("hypothesis"));
  const hintText = $("hint-text");
  const hintFeedback = $("hint-feedback");
  /** 이 판에서 겨루는 도전 기록(GROWTH-02). 끝낸 뒤에도 결과와 함께 계기판에 남는다 @type {Challenge | null} */
  let challenge = null;
  /** 시간 칸의 이름 자리: 도전 중이면 "목표 12:34"(이름은 화면 읽기에만). 줄이 하나 그대로라 계기판 높이도 그대로다 @param {Challenge | null} next */
  const setChallenge = next => {
    challenge = next;
    $("hud-time-name").classList.toggle("sr-only", next !== null);
    $("hud-goal").textContent = next ? `목표 ${formatTime(next.t * 1000)}` : "";
  };
  const headerShare = /** @type {HTMLButtonElement} */ ($("share-game"));
  const headerMenu = /** @type {HTMLButtonElement} */ ($("open-game-menu"));
  const resultNext = $("result-next");
  /** 결과 카드의 글·보조 행동·새 판 요청 잠금(js/ui/play-result.js). 완료·실패 Game 변경과 호출 순서는 아래 finish·fail이 쥔다 */
  const resultUi = createResultCard({ announce, hasGame: () => game !== null, result });

  /**
   * 힌트 카드(js/ui/play-hint-card.js): 카드 컨트롤·도크 이동·설명 칸 높이(측정 cache)·장면 그리기·포커스 정리.
   * 보이는 힌트는 읽기로만 건네고, 컨트롤은 아래 명령을 부른다(조건 검사는 여기)
   */
  const card = createHintCard({
    shown: () => hintSession.shown,
    boardEl,
    inputControls,
    on: {
      back: () => hintBack(),
      forward: () => hintForward(),
      // 결과로 건너뛰기·장면 바
      go: frame => {
        if (hintSession.shown && !paused && !finished) goToFrame(frame);
      },
      apply: () => hintApply(),
      evidence: show => {
        if (!hintSession.shown) return;
        hintSession.showEvidence(show);
        showHint();
      },
      detail: () => toggleHintDetail(),
      close: () => closeHint(),
    },
  });

  /**
   * 판 위 포인터 제스처(js/ui/play-gesture.js): 끌어서 고르기·누른 뒤 click 막기·숫자 우선 두 번째 탭·마지막 포인터 종류의 단일 소유자.
   * 판·창 리스너(끌기 → 끌기 끝 → 탭 순서)는 여기서 한 번 달린다. 선택 변경·render·포커스는 아래 콜백이 쥔다
   */
  const gesture = createGestures({
    board: boardEl,
    view: window,
    cellAt: (x, y) => cellIndexAt(boardEl, x, y),
    blocked: () => !game || paused || finished || Boolean(hintSession.shown),
    // 끌어서 닿은 칸을 더한다(기준 셀이면 그대로)
    extend: i => {
      if (i === nav.head) return false;
      nav.add(i);
      render();
      return true;
    },
    // 끌지 않고 뗀 "이미 고른 칸"은 뺀다(마지막 한 칸은 남는다). 그다음 기준 셀에 포커스
    release: toggle => {
      if (toggle >= 0 && nav.drop(toggle)) render();
      refocus();
    },
  });

  // 판 칸: 특수 버튼(.cell) — docs/DESIGN_SYSTEM.md "특수 버튼"
  const cells = Array.from({ length: CELLS }, (_, i) => {
    const cell = el("button", { type: "button", class: "cell", role: "gridcell", "data-index": String(i) });
    cell.addEventListener("pointerdown", e => {
      gesture.down(e);
      if (e.button !== 0 || !game || paused || finished || hintSession.shown) return;
      // 누르기 전의 탐색 상태(읽기)
      const { multi, selection, activeDigit } = nav;
      const additive = e.shiftKey || multi;
      const tap =
        e.isPrimary && !additive && selection.size <= 1 && digitFirst() && activeDigit && !colorMode() && !game.board[i]
          ? { game, digit: activeDigit }
          : null;
      // 마우스·펜은 끌어서 여러 칸을 고른다. 터치는 다중 선택 모드에서만 끈다
      const canDrag = e.pointerType !== "touch" || multi;
      const toggleOff = additive && selection.has(i);
      if (toggleOff) {
        // 이미 고른 칸: 끌 수 있으면 뗄 때(끌지 않았으면) 빼고, 못 끌면 바로 뺀다
        if (!canDrag && nav.drop(i)) render();
      } else {
        if (additive) nav.add(i);
        else nav.selectOnly(i);
        render();
      }
      gesture.press(e, i, { drag: canDrag, toggleOff, tap });
    });
    cell.addEventListener("click", e => {
      // 누르기 전의 탐색 상태(읽기)
      const { activeDigit, multi, head } = nav;
      const { tap, suppressed } = gesture.click(e, i);
      // 숫자 우선: 고른 빈칸을 숫자가 골라진 채 다시 누르면 넣는다(마우스 더블클릭의 두 번째 click은 아니다)
      if (
        tap?.released &&
        tap.game === game &&
        tap.cell === i &&
        tap.digit === activeDigit &&
        (e.detail === 1 || gesture.pointer === "touch") &&
        !e.shiftKey &&
        armedEntry(nav, digitFirst(), Boolean(hintSession.shown)) &&
        head === i &&
        game &&
        !game.board[i] &&
        !paused &&
        !finished &&
        !playClock.covered()
      ) {
        input(activeDigit);
        return;
      }
      if (suppressed) return;
      select(i, e.shiftKey || multi);
    });
    // 칸 옆 숫자판: 마우스 오른쪽 클릭·더블클릭(터치의 길게 누르기·두 번 탭은 그대로 둔다)
    cell.addEventListener("contextmenu", e => {
      gesture.forgetTap();
      if (gesture.pointer === "touch") return;
      e.preventDefault();
      openPicker(i);
    });
    cell.addEventListener("dblclick", () => {
      if (gesture.pointer === "mouse") openPicker(i);
    });
    boardEl.append(cell);
    return cell;
  });
  const boardLines = createBoardLines(boardEl, boardWrap);
  const unitFlash = createUnitFlash(cells);
  /**
   * 숫자 입력·힌트 적용으로 새로 완성된 행·열·상자를 잠깐 강조한다(그 밖의 판 변경은 부르지 않는다)
   * @param {Game} g @param {number[]} before 바꾸기 전의 숫자
   * @returns {string} 알릴 말(없으면 빈 글)
   */
  const celebrate = (g, before) => {
    const done = completedUnits(before, g.board, { mode: getSettings().mistakes, solution: g.solution });
    if (!done.length) return "";
    unitFlash.show(done.flatMap(u => UNITS[u]));
    return `${done.map(unitName).join(", ")} 완성`;
  };

  // ---- 칸 옆 숫자판(js/ui/cell-picker.js) ----
  // 숫자 패드를 숨긴 데스크톱에서도 마우스만으로 넣을 수 있게. 평소에는 보이지 않는다
  // 칸으로 옮긴 포커스는 판을 굴리지 않는다. 다만 키보드로 하는 중이면 그 칸이 온전히 보일 만큼만 굴린다(U6-1:
  // 확대·낮은 창에서 화면 밖의 칸을 고르거나 그 칸에 넣지 않게). 마우스·터치로 고른 칸은 이미 손 밑에 있으므로 그대로 둔다
  let byKey = false;
  window.addEventListener("keydown", () => (byKey = true), true);
  window.addEventListener("pointerdown", () => (byKey = false), true);
  /** @param {Element | undefined} cell */
  const reveal = cell => byKey && cell?.scrollIntoView({ block: "nearest", inline: "nearest" });
  /** @param {number} i */
  const focusCell = i => {
    cells[i].focus({ preventScroll: true });
    reveal(cells[i]);
  };
  // 창을 닫아 칸으로 포커스가 돌아올 때(창마다 연 요소로 되돌린다)도 같다
  boardEl.addEventListener("focusin", e => e.target instanceof Element && reveal(e.target));
  const refocus = () => nav.head >= 0 && focusCell(nav.head);
  /** 기준 셀, 없으면 첫 칸에 포커스 */
  const focusCursor = () => focusCell(nav.cursor);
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
    if (!game || paused || finished || hintSession.shown) return;
    if (!colorMode() && !editing && game.puzzle[i]) return; // 주어진 숫자 칸에는 넣을 것이 없다
    nav.stopPicking();
    nav.headTo(i);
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
      onClick: e => viewDigit(n, e.shiftKey),
    })
  );
  $("digit-strip").append(...digitChips);

  // ---- 칸 색칠 ----
  // 색칠 모드(K, "색칠" 버튼)에서는 숫자 현황 자리에 색 견본 줄이 오고, 숫자 1–6은 고른 칸(여러 칸 가능)에 그 색을,
  // 0·지우기는 색을 지운다. 주어진 칸도 칠할 수 있고, 여러 칸의 색도 한 번에 되돌린다.
  const toolsBtn = /** @type {HTMLButtonElement} */ ($("open-play-tools"));
  const digitStrip = $("digit-strip");
  const colorStrip = $("color-strip");
  /** 후보 위치 보기를 켤 때 바로 강조할 숫자: 고른 칸의 숫자·첫 메모, 없으면 판의 첫 메모 숫자 @param {Game} g */
  const initialCandidateDigit = g => {
    const shown = shownNotes(g);
    const head = nav.head;
    if (head >= 0) {
      if (g.board[head] && candidateCells(shown, 1 << (g.board[head] - 1)).length) return g.board[head];
      const selNotes = noteDigits(shown[head]);
      if (selNotes.length) return selNotes[0];
    }
    for (const d of DIGITS) if (shown.some(mask => mask & (1 << (d - 1)))) return d;
    return 0;
  };
  /** V 키: 후보 위치 보기를 바로 켜고 끈다. 색칠 모드에서는 같은 색 선택 */
  const toggleCandidateView = () => {
    if (!game || editing || paused || finished || hintSession.shown) return;
    if (colorMode()) nav.togglePicking();
    else {
      const g = game;
      const on = nav.toggleCandidateView(() => initialCandidateDigit(g));
      announce(on ? "후보 위치 보기: 숫자로 후보를 강조해요" : "후보 위치 보기를 껐어요");
    }
    render();
  };
  /**
   * "보기" 버튼: 켜면 숫자 패드(또는 숫자 현황)의 숫자가 입력이 아니라 강조가 된다. 처음에는 놓인 숫자, 후보는 보조 줄에서 고른다.
   * 끄면 강조도 함께 푼다. 색칠 중에 누르면 색칠을 끄고 보기로 옮긴다
   */
  const toggleView = () => {
    if (!game || editing || paused || finished || hintSession.shown) return;
    const on = colorMode() || !nav.viewing;
    if (colorMode()) nav.setColorMode(false);
    if (on) nav.openView();
    else nav.closeView();
    render();
    const what = nav.candidateMask === null ? "놓인 자리를" : "후보를";
    announce(on ? `보기: 숫자를 누르면 ${what} 강조해요` : "보기를 껐어요");
  };
  /** 보조 줄의 [놓인 숫자 | 후보] @param {string} kind */
  const setViewKind = kind => {
    if (!game || !nav.viewing || colorMode() || paused || finished || hintSession.shown) return;
    if ((kind === "candidate") === (nav.candidateMask !== null)) return;
    if (kind === "candidate") toggleCandidateView();
    else {
      nav.viewPlaced();
      render();
      announce("놓인 숫자 보기");
    }
  };
  /** 숫자 현황 칸·보기 모드의 패드 키: 놓인 숫자 또는 후보를 강조한다 @param {number} d @param {boolean} extend */
  const viewDigit = (d, extend) => (nav.candidateMask === null ? focusDigit(d) : inspectCandidate(d, extend));
  const candidateMultiBtn = button({
    id: "candidate-multi",
    label: "다중",
    icon: "notes-multi",
    "aria-label": "다중 강조",
    class: "btn-toggle",
    size: "s",
    "aria-pressed": "false",
    onClick: () => {
      nav.toggleMultiCandidate();
      render();
    },
  });
  /** 지금 강조 대상 칸(후보 개수 필터와 고른 숫자를 함께 따른다) @param {Game} g @param {number} mask */
  const litCells = (g, mask) => {
    const count = nav.candidateCount;
    return candidateCells(countFiltered(shownNotes(g), count), litBits(mask, count));
  };
  /** 후보 개수 필터를 켜고 끄고 알린다(같은 수를 다시 고르면 끔) @param {2 | 3} n */
  const setCandidateCount = n => {
    const mask = nav.candidateMask;
    if (!game || mask === null || colorMode() || paused || finished || hintSession.shown) return;
    const count = nav.toggleCandidateCount(n);
    render();
    const found = litCells(game, nav.candidateMask ?? 0).length;
    announce(count ? `후보가 ${count}개인 칸 ${found}개` : `후보 개수 필터를 껐어요. 강조한 칸 ${found}개`);
  };
  const candidateCountBtns = /** @type {const} */ ([2, 3]).map(n =>
    button({
      id: `candidate-count-${n}`,
      label: `${n}개`,
      icon: n === 2 ? "notes-2" : "notes-3",
      class: "btn-toggle",
      size: "s",
      "aria-label": `후보 ${n}개인 칸만`,
      "aria-pressed": "false",
      onClick: () => setCandidateCount(n),
    })
  );
  // 좁은 화면에서는 두 토글 대신 이 버튼 하나(전체 → 2개 → 3개 → 전체). 어느 쪽을 보일지는 css/play.css가 정한다
  const candidateCycleBtn = button({
    id: "candidate-count-cycle",
    label: "전체",
    icon: "notes-all",
    class: "btn-toggle",
    size: "s",
    title: "누를 때마다 전체 · 후보 2개인 칸 · 3개인 칸으로 바꿔요",
    "aria-pressed": "false",
    onClick: () => setCandidateCount(nav.candidateCount === 0 ? 2 : 3),
  });
  const candidateSelectBtn = button({
    id: "candidate-select",
    label: "칸 선택",
    icon: "select-match",
    "aria-label": "후보 칸 선택",
    size: "s",
    onClick: () => {
      const mask = nav.candidateMask;
      if (!game || mask === null || colorMode() || paused || finished || hintSession.shown) return;
      const where = litCells(game, mask);
      if (where.length) selectMatchingCells(where);
      announce(where.length ? `후보가 보이는 ${where.length}칸을 선택했어요` : "강조한 후보가 보이는 칸이 없어요");
    },
  });
  $("candidate-tools").append(
    candidateMultiBtn,
    el("div", { class: "count-pair" }, ...candidateCountBtns),
    el("div", { class: "count-cycle" }, candidateCycleBtn),
    candidateSelectBtn
  );
  const viewKind = segmented({
    id: "view-kind",
    label: "무엇을 볼까요",
    options: [
      ["placed", "놓인 숫자"],
      ["candidate", "후보"],
    ],
    value: "placed",
    onChange: setViewKind,
  });
  $("view-tools").prepend(viewKind);
  $("view-tools").append(el("p", { class: "mode-note", text: "숫자를 누르면 놓인 칸을 강조해요" }));
  const pickBtn = button({
    id: "color-pick",
    label: "같은 색 선택",
    icon: "select-match",
    size: "s",
    class: "btn-toggle",
    title: "켜고 색을 누르면 그 색으로 칠한 칸을 모두 골라요",
    "aria-pressed": "false",
    onClick: () => {
      if (!colorMode()) return;
      toggleCandidateView();
    },
  });
  $("color-tools").append(
    pickBtn,
    el("p", { class: "mode-note", text: "켜고 색을 누르면 그 색으로 칠한 칸을 모두 골라요" })
  );
  toolsBtn.addEventListener("click", () => openTools());
  headerMenu.addEventListener("click", () => openGameMenu());
  const colorChips = Array.from({ length: COLORS }, (_, k) =>
    button({
      label: String(k + 1),
      class: "color-chip",
      "data-color": String(k + 1),
      "aria-label": `색 ${k + 1} 칠하기`,
      onClick: () => (nav.pickingColor ? selectColor(k + 1) : paint(k + 1)),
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
    const { head, selection } = nav;
    if (!game || paused || finished || hintSession.shown || head < 0) return;
    if (paintCells(game, selection, color, head)) saveGame(game);
    render();
    const n = nav.selection.size;
    announce(color ? `${n}칸에 색 ${color}` : `${n}칸의 색을 지웠어요`);
  };

  /** @param {boolean} on */
  const setColorMode = on => {
    if (!game || paused || finished || hintSession.shown || editing) return;
    nav.setColorMode(on);
    render();
    announce(on ? "색칠 모드: 숫자 1–6으로 칠하고 0으로 지워요" : "색칠 모드를 껐어요");
  };

  const padKeys = DIGITS.map(n =>
    button({
      label: String(n),
      meta: "",
      stack: true,
      class: "pad-key btn-toggle",
      "data-value": String(n),
      // 보기 모드에서는 입력이 아니라 강조(색칠 중에는 색이 먼저). 숫자 키는 늘 입력이다
      onClick: e => (nav.viewing && !colorMode() ? viewDigit(n, e.shiftKey) : enterDigit(n, e.shiftKey)),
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
    icon: "note-remove",
    size: "s",
    class: "btn-toggle",
    title: "메모 모드에서 여러 칸을 고르면 고른 숫자를 메모에서 빼요",
    "aria-pressed": "false",
    onClick: () => {
      nav.toggleRemoveNotes();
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
    onClick: () => setMultiSelectMode(!nav.multi),
  });
  const colorBtn = button({
    id: "color-mode",
    label: "색칠",
    icon: "paint",
    kbd: " ",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => setColorMode(!colorMode()),
  });
  const viewBtn = button({
    id: "view-mode",
    label: "보기",
    icon: "eye",
    kbd: " ",
    class: "btn-toggle",
    title: "켜면 숫자를 누를 때 그 숫자를 강조해요",
    "aria-pressed": "false",
    onClick: () => toggleView(),
  });
  const rowBtn = button({
    id: "select-row",
    label: "행",
    icon: "select-row",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("row", nav.multi),
  });
  const colBtn = button({
    id: "select-col",
    label: "열",
    icon: "select-col",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("col", nav.multi),
  });
  const boxBtn = button({
    id: "select-box",
    label: "상자",
    icon: "select-box",
    size: "s",
    kbd: " ",
    onClick: () => selectUnit("box", nav.multi),
  });
  const allBtn = button({
    id: "select-all",
    label: "전체",
    icon: "select-all",
    size: "s",
    onClick: () => selectAll(),
  });
  const undoBtn = button({ id: "undo", icon: "undo", label: "되돌리기", kbd: " ", onClick: () => doUndo() });
  const redoBtn = button({ id: "redo", icon: "redo", label: "다시 하기", kbd: " ", onClick: () => doRedo() });
  // 일시정지는 계기판의 시간 칸 전체다(시간을 멈추는 일이므로)
  const pauseBtn = iconButton({
    id: "pause",
    icon: "pause",
    label: "일시정지",
    class: "btn-cell",
    onClick: () => pause(),
  });
  $("hud-pause").append(pauseBtn);
  const applyDigitBtn = button({
    id: "apply-active-digit",
    label: "고른 칸에 적용",
    size: "s",
    onClick: () => input(nav.activeDigit),
  });
  padEl.append(
    el("div", { class: "active-digit" }, el("span", { id: "active-digit" }), applyDigitBtn),
    ...padKeys,
    eraseKey
  );
  playControls.append(undoBtn, redoBtn, noteBtn, multiBtn, colorBtn, viewBtn);
  $("multi-tools").append(rowBtn, colBtn, boxBtn, allBtn, removeBtn);
  const commitBtn = button({
    id: "hypothesis-commit",
    label: "확정",
    icon: "check",
    size: "s",
    title: "넣은 것을 그대로 두고 가설을 끝내요",
    onClick: () => commitHypothesis(),
  });
  const discardBtn = button({
    id: "hypothesis-discard",
    label: "버리기",
    icon: "trash",
    size: "s",
    title: "가설을 시작한 때로 돌아가요. 되돌리기 한 번이면 돌아와요",
    onClick: () => dropHypothesis(),
  });
  $("hypothesis-tools").append(commitBtn, discardBtn);

  /**
   * 컨트롤 표현(js/ui/play-controls.js): 위 컨트롤을 만들고 명령을 잇는 것은 이 파일이고, 지금 상태에서의 눌림·꺼짐·이름·글은 거기서 정한다.
   * 단축키 자리(kbd)는 키 배치가 키캡으로 채운다(keyGuide)
   */
  const controlRefs = {
    noteBtn,
    multiBtn,
    colorBtn,
    viewBtn,
    hypothesisBtn,
    viewKind,
    pickBtn,
    toolsBtn,
    auxRows: {
      view: $("view-tools"),
      multi: $("multi-tools"),
      color: $("color-tools"),
      hypothesis: $("hypothesis-tools"),
    },
    guideMode: $("key-guide-mode"),
    candidateTools: $("candidate-tools"),
    candidateMultiBtn,
    candidateSelectBtn,
    candidateCountBtns,
    candidateCycleBtn,
    digitStrip,
    colorStrip,
    digitChips,
    colorChips,
    colorErase,
    padEl,
    activeDigitEl: $("active-digit"),
    applyDigitBtn,
    removeBtn,
    padKeys,
    eraseKey,
    undoBtn,
    redoBtn,
    pauseBtn,
    hintBtn,
    stepBtn,
    unitBtns: [rowBtn, colBtn, boxBtn, allBtn],
  };
  const keyGuide = createKeyGuide({
    rows: $("key-guide-rows"),
    note: noteBtn,
    keyed: [
      [undoBtn, "UNDO"],
      [redoBtn, "REDO"],
      [rowBtn, "SELECT_ROW"],
      [colBtn, "SELECT_COL"],
      [boxBtn, "SELECT_BOX"],
      [hintBtn, "HINT"],
      [stepBtn, "NEXT_STEP"],
      [colorBtn, "COLOR"],
      [viewBtn, "CANDIDATE_MAP"],
      [hypothesisBtn, "HYPOTHESIS"],
      [toolsBtn, "TOOLS"],
    ],
  });

  /** 다음 숫자 힌트에서 지금 장면보다 앞 단계들이 지운 후보(칸 → 숫자 비트, js/ui/play-hint-frames.js) */
  const carriedEliminations = () => carriedOf(hintSession.shown);

  /** @param {Game} g @param {number} digit @param {number[]} shown */
  const noteKeyState = (g, digit, shown) => {
    const selection = nav.selection;
    const { targets, addable, blocked } = noteTargets(g, selection, digit, noteView());
    const present = targets.filter(i => shown[i] & (1 << (digit - 1))).length;
    const pressed = present === 0 ? "false" : present === targets.length ? "true" : "mixed";
    const action = selection.size > 1 && nav.removeNotes ? "빼기" : addable.length ? "추가" : "빼기";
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

  /** render 1단계: 열린 입력 선택창은 판이 막히면 닫고, 아니면 지금 상태로 다시 그린다 */
  const syncPicker = () => {
    if (!picker.isOpen()) return;
    if (!game || paused || finished || hintSession.shown) picker.close();
    else picker.refresh();
  };

  /**
   * render 2단계 — 그리기 전에 상태를 바꾸는 유일한 구간: 지금 쓸 수 없게 된 탐색 상태(입력 숫자·메모 빼기)를 거둔다.
   * 둘 다 이 구간 밖에서는 읽기만 한다(아래 판·컨트롤은 거둔 뒤의 값을 본다)
   */
  const dropStaleView = () => {
    if (!digitFirst() || finished) nav.dropActiveDigit();
    const canRemove = nav.selection.size > 1 && noteMode();
    if (!hintSession.shown && !canRemove) nav.dropRemoveNotes();
  };

  const render = () => {
    syncPicker();
    if (!game) return;
    dropStaleView();
    // 이번 그리기의 탐색 상태(읽기)
    const { head, selection, activeDigit, candidateMask, digitFocus, pickingColor, multi: multiMode } = nav;
    card.place();
    const g = game;
    const settings = getSettings();
    const multi = selection.size > 1;
    const locked = finished || paused;
    // 숫자 보기 강조는 힌트·색칠·후보 위치 보기·일시정지 동안 쉬었다가 돌아오면 다시 보인다
    const { inspected, focused, viewingCandidates } = boardHighlights({
      quiet: !colorMode() && !hintSession.shown && !finished && !paused,
      candidateMask,
      candidateCount: nav.candidateCount,
      digitFocus,
    });
    const shown = shownNotes(g);
    // 판: 보이는 메모·색·오류·peer·기준 칸·흐린 칸·ARIA·roving tabindex를 한 번에 읽어 칸마다 그린다
    const views = projectBoard(g, {
      selection,
      head,
      // 편집 중에는 늘 겹치는 숫자를 보인다(정답을 모르므로 "정답과 다른 숫자"는 없다)
      errors: errorCells(g, editing ? "conflicts" : settings.mistakes),
      hypothesis: hypothesisCells(g),
      shown,
      carried: carriedEliminations(),
      inspected,
      inspectedCount: viewingCandidates ? nav.candidateCount : 0,
      focused,
      highlightSame: settings.highlightSame,
      editing,
      hinting: Boolean(hintSession.shown),
      isGhosted: i => hintSession.isGhosted(i),
    });
    cells.forEach((cell, i) => drawCell(cell, views[i]));
    const hud = projectHud(g, {
      exercise: Boolean(exercise),
      empty: emptyCount(g),
      mistakeMode: settings.mistakes,
      mistakeLimit: settings.mistakeLimit,
      showMistakes: settings.showMistakes,
      showTimer: settings.showTimer,
      finished,
      failure,
    });
    $("hud-difficulty").textContent = hud.difficulty;
    $("hud-left-label").textContent = hud.leftLabel;
    $("hud-left").textContent = hud.left;
    $("hud-mistakes").textContent = hud.mistakes;
    $("hud-mistakes").classList.toggle("is-text", hud.mistakes === MISTAKES_LATER);
    $("hud-mistakes").closest("div")?.classList.toggle("is-invisible", hud.mistakesInvisible);
    $("hud-time").closest("div")?.classList.toggle("is-invisible", hud.timeInvisible);
    playClock.renderTime();
    if (failure) $("hud-time").textContent = formatTime(failure.elapsed);
    for (const [name, on] of Object.entries(
      boardClasses({
        noteMode: noteMode(),
        multi,
        multiMode,
        focused,
        colorMode: colorMode(),
        viewingCandidates,
        finished,
      })
    ))
      boardEl.classList.toggle(name, on);
    const controls = controlsView({
      g,
      shown,
      selection,
      head,
      colorMode: colorMode(),
      noteMode: noteMode(),
      multiMode,
      pickingColor,
      candidateMask,
      multiCandidate: nav.multiCandidate,
      candidateCount: nav.candidateCount,
      viewingCandidates,
      viewing: nav.viewing,
      removeNotes: nav.removeNotes,
      activeDigit,
      digitFocus,
      digitFirst: digitFirst(),
      locked,
      finished,
      hinting: Boolean(hintSession.shown),
      editing,
      eliminates: eliminates(),
      hypothesis: Boolean(g.hypothesis),
      finding: hintSession.finding,
      noteKey: n => noteKeyState(g, n, shown),
    });
    drawControls(controlRefs, controls, () => keyGuide.render(settings.keymap));
    // 관리 창이 열려 시계가 멈춘 동안에는 판을 가리고 접근성 트리에서도 뺀다(창을 닫으면 그대로 돌아온다)
    const hidden = locked || (playClock.covered() && !editing);
    boardWrap.classList.toggle("is-covered", playClock.covered() && !editing && !locked);
    boardEl.inert = hidden;
    if (hidden) boardEl.setAttribute("aria-hidden", "true");
    else boardEl.removeAttribute("aria-hidden");
    drawActions(controlRefs, controls);
    card.renderNav(locked, getSettings().hintDetail === "brief");
    viewSave.queue();
  };

  /** @param {number} i @param {boolean} [additive] */
  const select = (i, additive = false) => {
    if (!game || paused || finished || hintSession.shown) return;
    if (additive) nav.toggle(i);
    else nav.selectOnly(i);
    render();
  };

  /** @param {boolean} on */
  const setNoteMode = on => {
    if (!game || paused || finished || hintSession.shown || editing || eliminates()) return;
    nav.setNoteMode(on);
    render();
    announce(on ? "메모 모드" : "숫자 모드");
  };

  /** @param {boolean} on */
  const setMultiSelectMode = on => {
    if (!game || paused || finished || hintSession.shown) return;
    nav.setMulti(on);
    gesture.stopDrag();
    render();
    announce(on ? "다중 선택 모드" : "단일 선택 모드");
  };

  const clearMultiSelect = () => {
    nav.collapse();
    gesture.stopDrag();
    render();
    announce("다중 선택을 해제했어요");
  };

  /**
   * 기준 셀이 속한 행·열·상자 전체를 선택한다(기준 셀은 그대로 유지).
   * @param {"row" | "col" | "box"} kind
   * @param {boolean} [additive]
   */
  const selectUnit = (kind, additive = false) => {
    if (!game || paused || finished || hintSession.shown) return;
    const head = nav.cursor;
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
    // 기준 셀을 맨 끝으로 두어 마지막 조작 칸 순서를 유지한다
    nav.selectGroup(group, head, additive);
    render();
    focusCell(head);
    announce(kind === "row" ? `${r + 1}행 선택` : kind === "col" ? `${c + 1}열 선택` : "상자 선택");
  };

  /** @param {number} digit @param {boolean} extend */
  const inspectCandidate = (digit, extend) => {
    if (!game || paused || finished || hintSession.shown || nav.candidateMask === null) return;
    const mask = nav.inspect(digit, extend);
    render();
    announce(`강조한 후보가 보이는 칸 ${litCells(game, mask ?? 0).length}개`);
  };

  /** @param {number[]} where */
  const selectMatchingCells = where => {
    const at = nav.head;
    const head = where.includes(at) ? at : where[0];
    nav.selectGroup(where, head);
    render();
    focusCell(head);
  };

  /** @param {number} color */
  const selectColor = color => {
    if (!game || paused || finished || hintSession.shown) return;
    const marked = game.colors.flatMap((value, index) => (value === color ? [index] : []));
    if (!marked.length) {
      announce(`색 ${color}로 칠한 칸이 없어요`);
      return;
    }
    nav.stopPicking();
    selectMatchingCells(marked);
    announce(`색 ${color}로 칠한 ${marked.length}칸을 선택했어요`);
  };

  /**
   * 숫자 보기: 숫자 d가 놓인 칸을 강조한다(같은 숫자를 다시 누르면 끈다). 선택은 건드리지 않으므로
   * 강조한 채로 칸을 고르고 숫자·메모를 넣거나 지울 수 있다. 아직 판에 없는 숫자도 켜 두면 놓는 대로 강조된다
   * @param {number} d
   */
  const focusDigit = d => {
    if (!game || paused || finished || hintSession.shown) return;
    const focused = nav.toggleDigitFocus(d);
    render();
    const count = focused ? digitCells(game)[d].length : 0;
    announce(
      !focused ? `숫자 ${d} 강조를 껐어요` : count ? `숫자 ${d} ${count}칸 강조` : `숫자 ${d}: 아직 판에 없어요`
    );
  };

  const clearDigitFocus = () => {
    const d = nav.clearDigitFocus();
    render();
    announce(`숫자 ${d} 강조를 껐어요`);
  };

  /** 판의 81칸 전체를 선택한다(현재 기준 셀 유지) */
  const selectAll = () => {
    if (!game || paused || finished || hintSession.shown) return;
    const head = nav.cursor;
    nav.selectGroup(
      Array.from({ length: CELLS }, (_, i) => i),
      head
    );
    render();
    focusCell(head);
    announce("전체 칸 선택");
  };

  const finish = async () => {
    if (!game) return;
    playClock.stop();
    finished = true;
    endHypothesis(game);
    nav.clearSelection();
    gesture.stopDrag();
    render();
    // 완료 기록(저장 전환)이 끝난 뒤에 결과 카드를 보인다. 그사이 다른 판으로 옮겼으면 보이지 않는다
    const won = game;
    const win = await onWin(won, practiceOutcome(won));
    if (game !== won || !win) return;
    const origin = source(won);
    const title = resultUi.showWin({
      game: won,
      origin,
      exercise: Boolean(exercise),
      showMistakes: Boolean(exercise) || getSettings().showMistakes,
      win,
      challenge,
    });
    resultCard.hidden = false;
    render();
    announce(`${title}. ${formatTime(won.elapsed)}`);
    resultUi.focus();
  };

  /**
   * 실수 제한에 걸렸다: 판을 처음으로 되돌려 저장하고(메뉴의 이어서 하기도 처음부터) 결과 카드에 "다시 풀기"
   * @param {number} limit 이번에 닿은 제한
   */
  const fail = limit => {
    if (!game) return;
    playClock.stop();
    const spent = game.elapsed;
    const count = game.mistakes;
    finished = true;
    failure = { mistakes: count, limit, elapsed: spent };
    nav.clearSelection();
    gesture.stopDrag();
    restartGame(game);
    // 새 시도로 다시 시작한다: 연속 완료를 한 번 끊고(설계 §6-3) 이 시도의 실패가 다시 세어지지 않는다
    onFail(game);
    saveGame(game);
    const shown = getSettings().showMistakes;
    resultUi.showFail({ spent, count, shown });
    resultCard.hidden = false;
    render();
    announce(
      shown
        ? `실수 ${count}번. 같은 판을 처음부터 다시 풀 수 있어요`
        : "실수 제한. 같은 판을 처음부터 다시 풀 수 있어요"
    );
    resultUi.focus();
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

  /**
   * 숫자 패드·숫자 키(Shift는 이번만 반대 모드): 숫자 우선이면 입력할 숫자를 고르고, 아니면 input으로 넣는다
   * @param {number} digit @param {boolean} invert
   */
  const enterDigit = (digit, invert = false) => {
    if (!game || paused || finished || hintSession.shown) return;
    if (!armsDigit(digit, invert, nav, digitFirst())) return input(digit, invert);
    const armed = nav.toggleActiveDigit(digit);
    render();
    announce(armed ? `${armed} 선택. 빈칸을 눌러 적용해요` : "입력할 숫자 선택을 해제했어요");
  };

  /**
   * 숫자 하나를 넣거나 메모를 켜고 끈다. 0은 지우기(입력 규칙은 js/ui/play-input.js enterValue).
   * 패드·숫자 키(enterDigit을 거쳐)·칸 옆 숫자판·지우기 키·고른 칸에 적용·Enter·숫자 우선 탭이 모두 이 경로다.
   * 판이 바뀌면: (직접 입력 자동 이동) → 연습 안내 → clearHint → 안내 → 완료 또는 실패 또는 saveGame → render
   * @param {number} value
   * @param {boolean} [invert] 이번 한 번만 반대 모드로(Shift+숫자)
   */
  const input = (value, invert = false) => {
    // 고른 칸(읽기). 이 조작에서 선택이 바뀌는 것은 맨 끝의 직접 입력 자동 이동뿐이다
    const { head, selection } = nav;
    if (!game || paused || finished || hintSession.shown || head < 0) return;
    if (value === 0) unitFlash.clear();
    const before = game.board.slice();
    // 실수 제한(해법 연습은 빼고)은 조작 전에 읽는다: 이미 그만큼 틀린 판에는 걸리지 않는다
    const limit = editing || exercise ? 0 : activeMistakeLimit(game, getSettings().mistakeLimit);
    const entry = enterValue(game, value, invert, {
      head,
      selection,
      mode: nav.mode,
      picking: nav.pickingColor,
      removeNotes: nav.removeNotes,
      editing,
      eliminates: eliminates(),
      view: noteView(),
      advance: getSettings().editAdvance,
    });
    if (entry.kind === "pick") return selectColor(entry.color);
    if (entry.kind === "paint") return paint(entry.color);
    if (entry.kind === "multi") return announce("여러 칸을 고른 상태에서는 메모나 지우기만 할 수 있어요");
    if (entry.kind === "blocked") {
      const reason = `${entry.multi ? "고른 칸에는" : "이 칸에는"} ${josa(value, "이")} 들어갈 수 없어요`;
      clearHint(`${reason}. 자동 정리를 끄면 메모할 수 있어요.`);
      announce(reason);
      return;
    }
    if (entry.kind !== "changed") return;
    if (entry.next >= 0) nav.selectOnly(entry.next);
    const progress = checkPractice(game);
    const feedback = practiceFeedback(progress, exercise?.step.technique ?? "");
    clearHint(feedback);
    if (feedback) announce(feedback);
    if (!editing && (progress?.complete ?? isComplete(game))) {
      finish();
      return;
    }
    // 이번 입력으로 정답과 다른 숫자가 제한에 새로 닿으면 이 판은 끝
    if (outOfMistakes(game, limit)) {
      fail(limit);
      return;
    }
    saveGame(game);
    render();
    const completed = editing ? "" : celebrate(game, before);
    if (completed) announce([feedback, completed].filter(Boolean).join(" "));
  };

  /** 진행 중인 힌트 탐색 요청을 무효로 만들고 찾는 중 표시를 지운다 */
  const cancelHintRequest = () => {
    if (!hintSession.cancel()) return;
    if (hintFeedback.textContent === "힌트를 찾는 중…") hintFeedback.textContent = "";
  };

  /** @param {string} [text] 힌트 칸에 남길 글(없으면 안내 문구) */
  const clearHint = text => {
    unitFlash.clear();
    cancelHintRequest();
    resetPeek();
    // 힌트 직전 맥락의 기준 셀·선택으로 되돌린다(모드·강조는 힌트가 바꾸지 않는다). 흐린 칸도 비운다
    const view = hintSession.close();
    if (view) nav.restoreSelection(view);
    overlay.clear();
    // 장면 바를 처음으로, 카드를 감춘다
    card.clear();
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
    if (!hintSession.shown && hintSession.finding === null) return;
    const type = hintSession.shown?.type ?? hintSession.finding;
    const trigger = type === "digit" ? hintBtn : type === "cell" ? toolsBtn : stepBtn;
    clearHint();
    render();
    if (nav.head >= 0) refocus();
    else trigger.focus({ preventScroll: true });
  };

  const atLastHintFrame = () => hintSession.shown !== null && atLastFrame(hintSession.shown);

  /**
   * 찾은 힌트의 장면 계획(js/ui/play-hint-frames.js). 설정(단계적 공개·자세히/요약)은 계획할 때 읽는다
   * @param {import("../core/hint.js").Hint} hint @param {number[]} board
   */
  const planFor = (hint, board) => {
    const { hintStaged, hintDetail } = getSettings();
    return planHint(hint, board, { practice: Boolean(exercise), staged: hintStaged, detail: hintDetail });
  };

  const showHint = () => {
    const hs = hintSession.shown;
    if (!hs) return;
    const { title, text, cands } = hs.frames[hs.scene];
    resetPeek();
    const carried = carriedEliminations();
    const notes = game ? shownNotes(game) : undefined;
    // 카드: 머리·설명(앞 단계 취소선 꼬리표)·결과만/근거 보기·장면 수·장면 바(단계적 공개면 결론 전 설명을 가린다)
    const visual = card.show(hs, notes, carried);
    hintFeedback.textContent = "";
    // 판: 근거 그림과 앞 단계가 지운 후보의 취소선. 흐린 후보를 그린 칸은 render가 내 메모 대신 가린다
    hintSession.ghost(
      overlay.draw({
        visual,
        cands: cands ?? [],
        notes,
        level: cands ? "full" : "region",
        removed: carried,
      })
    );
    const focused = document.activeElement;
    render();
    card.settle(focused);
    announce(`${title}. ${text}`);
  };

  /**
   * 찾은 힌트를 힌트 세션(보이는 힌트)과 판에 반영한다(연습 판 동기 경로·Worker 비동기 경로 공용)
   * @param {import("./play-hint.js").HintType} type
   * @param {import("../core/hint.js").Hint | null} hint
   */
  const applyFoundHint = (type, hint) => {
    if (!game || !hint) return;
    unitFlash.clear();
    const plan = planFor(hint, game.board);
    const revision = noteRevision(game);
    // view: 이미 다른 종류 힌트를 보는 중이면 그 힌트를 열기 직전의 맥락이 이어진다(captureView)
    hintSession.open({
      type,
      hint,
      revision,
      ...plan,
      // 해법 단계들(장면 바의 칸은 group.scene으로 이 목록을 가리킨다. 시작 칸은 없음)
      scenes: hint.kind === "step" ? hint.scenes : hint.kind === "next" ? [hint.scene] : [],
      view: captureView(),
    });
    gesture.stopDrag();
    gesture.forgetTap();
    nav.selectOnly(-1);
    // 비워 둔 메모 안내(cleared)와 고른 칸의 "아직"(wait) 안내는 풀이 도움이 아니라 세지 않는다(S13-F1)
    const counts = hint.kind !== "wait" && !(hint.kind === "notes" && hint.cleared);
    if (counts && hintSession.tally(revision)) game.hints += 1;
    saveGame(game);
    showHint();
    card.layout();
    card.reveal();
  };

  /**
   * 새 힌트를 찾는다(다음 숫자·다음 한 수·고른 칸 공용)
   * @param {Game} targetGame 지금 판
   * @param {import("./play-hint.js").HintType} type
   * @param {number} [cell] 고른 칸 힌트가 볼 칸
   */
  const seekHint = async (targetGame, type, cell) => {
    unitFlash.clear();
    const revision = noteRevision(targetGame);
    // 번호를 새로 받고 찾는 중으로 → "찾는 중" 표시 → Worker에 맡긴다(js/ui/play-hint.js)
    const ask = hintSession.begin(type, cell);
    hintFeedback.textContent = "힌트를 찾는 중…";
    render();
    // 늦은 결과는 번호가 같고, 같은 판·같은 숫자·메모 의도이며 일시정지·완료·편집 중이 아닐 때만 쓴다(이 순서로 본다).
    // 결과 반영은 세션이 검사한 바로 그 동기 구간에서 settle로 받는다 — await 뒤에 반영하면 그 틈의 취소·새 요청·판 전환을 놓친다.
    // 취소됐거나 더 새 요청이 있으면 settle이 불리지 않는다(표시는 취소한 쪽·새 요청이 쥔다)
    await ask(
      targetGame,
      () => game === targetGame && noteRevision(game) === revision && !paused && !finished && !editing,
      outcome => {
        if (outcome.status === "found") {
          applyFoundHint(type, outcome.hint);
          return;
        }
        if (outcome.status === "failed") hintFeedback.textContent = "힌트를 찾지 못했어요. 다시 시도해 주세요.";
        else if (hintFeedback.textContent === "힌트를 찾는 중…") hintFeedback.textContent = "";
        render();
      }
    );
  };

  /**
   * 풀이 도구의 "고른 칸 힌트": 창을 연 판의 그 칸을 본다. 직접 입력 편집·해법 연습에서는 쓰지 않는다
   * @param {Game} g @param {number} cell
   */
  const hintCell = (g, cell) => {
    if (game !== g || paused || finished || editing || exercise || hintSession.shown) return;
    void seekHint(g, "cell", cell);
  };

  /**
   * 힌트 버튼·키: 같은 종류면 한 단계 더, 다른 종류거나 처음이면 새로 찾는다
   * @param {"digit" | "step"} [type] 없으면 지금 힌트를 앞으로(다음 장면 버튼)
   */
  const hintForward = async type => {
    if (!game || paused || finished || editing) return;
    if (type === "digit" && eliminates()) return;
    if (type && (!hintSession.shown || hintSession.shown.type !== type)) {
      if (hintSession.finding === type) return;
      const progress = checkPractice(game);
      if (progress) {
        /** @type {import("../core/hint.js").Hint | null} */
        const hint = progress.correction ?? { kind: "next", scene: progress.alternative ?? exercise };
        applyFoundHint(type, hint);
        return;
      }
      await seekHint(game, type);
      return;
    }
    if (hintSession.finding !== null || !hintSession.shown) return;
    if (atLastHintFrame()) {
      hintApply();
      return;
    }
    goToFrame(hintSession.shown.scene + 1);
  };

  /** @param {number} frame */
  const goToFrame = frame => {
    if (!hintSession.shown || !game) return;
    hintSession.goTo(frame);
    showHint();
  };

  /** 힌트 카드 안에서 자세히/요약 설명을 즉시 전환한다(현재 보고 있던 단계를 유지하고 힌트 횟수는 늘리지 않는다) */
  const toggleHintDetail = () => {
    if (!hintSession.shown || !game || paused || finished) return;
    if (hintSession.shown.hint.kind !== "step" && hintSession.shown.hint.kind !== "next") return;
    const nextDetail = getSettings().hintDetail === "brief" ? "full" : "brief";
    // 같은 해법 단계로 옮긴다(자세히는 긴 단계를 구간으로 나누므로 칸 번호가 아니라 단계로 맞춘다). 단계 끝에 있었으면 끝으로
    const before = hintSession.shown;
    onHintDetail?.(nextDetail);
    const plan = planFor(before.hint, game.board);
    hintSession.replan(plan, sameStepScene(before, plan.groups));
    showHint();
    card.layout();
  };

  /** 이전 장면(Shift+힌트 키) */
  const hintBack = () => {
    if (!hintSession.shown || paused || finished) return;
    if (hintSession.shown.scene === 0) return;
    hintSession.goTo(hintSession.shown.scene - 1);
    showHint();
  };

  /** 넣기·적용·지우기·고치기 */
  const hintApply = () => {
    if (!hintSession.shown || !game || paused || finished) return;
    if (!atLastHintFrame()) return;
    const g = game;
    const h = hintSession.shown.hint;
    // 고른 칸의 "아직" 안내: 카드의 버튼은 적용이 아니라 다음 숫자 찾기다
    if (h.kind === "wait") {
      void hintForward("digit");
      return;
    }
    // 힌트를 찾은 뒤 숫자나 메모가 바뀌었으면 근거가 달라졌을 수 있다 — 적용하지 않고 다시 찾게 한다
    if (noteRevision(g) !== hintSession.shown.revision) {
      clearHint("힌트를 찾은 뒤 판이 바뀌었어요. 힌트를 다시 눌러 주세요.");
      render();
      return;
    }
    // 모든 적용은 되돌리기 한 번으로 통째로 되돌린다. 안내의 개수는 실제로 바뀐 칸·후보만 센다(js/ui/play-hint.js)
    const before = g.board.slice();
    const done = applyHint(g, h, { practice: Boolean(exercise) });
    const focusWasInCard = card.contains(document.activeElement);
    clearHint(done);
    if (focusWasInCard) focusCursor();
    announce(done);
    if (goalReached(g)) {
      finish();
      return;
    }
    saveGame(g);
    render();
    refocus();
    const completed = celebrate(g, before);
    if (completed) announce(`${done} ${completed}`);
  };

  /**
   * 창 명령(js/ui/play-tools.js): 창을 연 이 판(g)에 대한 "창 닫기 → 변경 → 저장 → 안내 → render"의 실행.
   * "풀이 도구"와 "이 판"이 같은 명령을 쓰고, 닫는 창만 다르다
   * @param {Game} g @param {HTMLDialogElement} dialog
   */
  const commandsFor = (g, dialog) =>
    createToolCommands({
      g,
      close: () => dialog.close(),
      save: saveGame,
      say: clearHint,
      render,
      announce,
      fill: doFill,
      hintCell,
      autoCandidates: () => getSettings().autoCandidates,
      setAutoCandidates: onAutoCandidates,
      copy: copyText,
      practicing: () => Boolean(exercise),
      begin: next => api.start(next, exercise ? { guide, intro } : undefined),
      manage,
      setFavorite: result.favorite,
    });

  /** 풀이 도구 창(후보 메모·체크포인트·한꺼번에 지우기): 풀이의 일부라 시계가 흐른다(js/ui/browser-lifecycle.js SOLVING_DIALOGS) */
  const openTools = () => {
    if (!game || editing || paused || finished || hintSession.shown) return;
    const g = game;
    const dialog = /** @type {HTMLDialogElement} */ ($("play-tools"));
    const tools = commandsFor(g, dialog);
    const targets = [...nav.selection].filter(i => !g.board[i] && !g.puzzle[i]);
    const fillSelection = button({
      label: "선택 채우기",
      icon: "select-fill",
      wrap: true,
      disabled: !targets.some(i => !g.noteDefined[i]) || eliminates(),
      onClick: () => tools.fill(true),
    });
    const fillAll = button({
      id: "fill-all-notes",
      label: "전체 후보 채우기",
      icon: "notes-fill",
      wrap: true,
      disabled: eliminates(),
      onClick: () => tools.fill(false),
    });
    const recalculate = button({
      id: "recalculate-notes",
      label: "선택한 후보 다시 계산",
      icon: "recalculate",
      wrap: true,
      disabled: !targets.length || eliminates(),
      onClick: () => tools.recalculate(targets),
    });
    const release = button({
      id: "unset-notes",
      label: "선택한 메모 해제",
      icon: "note-unset",
      wrap: true,
      disabled: !targets.some(i => g.noteDefined[i]) || eliminates(),
      onClick: () => tools.release(targets),
    });
    // 고른 칸 힌트: 편집할 수 있는 빈칸 하나를 골랐을 때만(해법 연습에는 목표 해법이 따로 있다)
    const picked = nav.selection.size === 1 && targets.length === 1 && !exercise ? targets[0] : -1;
    const cellHint = button({
      id: "cell-hint",
      label: "고른 칸 힌트",
      icon: "bulb",
      disabled: picked < 0,
      onClick: () => tools.hintCell(picked),
    });
    const automatic = toggle({
      id: "auto-candidates",
      checked: getSettings().autoCandidates,
      onChange: on => tools.automatic(on),
    });
    const savePoint = g.checkpoint
      ? confirmButton({
          label: "체크포인트 교체",
          confirmLabel: "정말 교체",
          icon: "flag",
          class: "btn-wrap",
          onConfirm: tools.checkpoint,
        })
      : button({ label: "체크포인트 저장", icon: "flag", wrap: true, onClick: tools.checkpoint });
    const restorePoint = button({
      label: "체크포인트로 돌아가기",
      icon: "history",
      wrap: true,
      disabled: !g.checkpoint,
      onClick: tools.restore,
    });
    // 한꺼번에 지우기(8-05·8-06): 판 전체에 적용하고 되돌리기 한 번으로 돌아온다
    const autoShown = getSettings().autoCandidates;
    const hasNotes = g.puzzle.some((given, i) =>
      given ? false : g.noteDefined[i] ? g.notes[i] !== 0 : autoShown && !g.board[i]
    );
    const eraseColors = button({
      id: "clear-all-colors",
      label: "색칠 모두 지우기",
      icon: "erase",
      wrap: true,
      disabled: !g.colors.some(Boolean),
      onClick: tools.clearColors,
    });
    const eraseNotes = button({
      id: "clear-all-notes",
      label: "메모 모두 지우기",
      icon: "note-remove",
      wrap: true,
      disabled: !hasNotes || Boolean(g.practiceCandidates),
      onClick: tools.clearNotes,
    });
    /** 구역: 제목 · 명령 줄 · 설명 @param {string} title @param {...Node} nodes */
    const group = (title, ...nodes) =>
      el("section", { class: "tool-group" }, el("h3", { class: "records-subtitle", text: title }), ...nodes);
    fillDialog(dialog, {
      title: "풀이 도구",
      body: el(
        "div",
        { class: "dialog-tools" },
        // 구역마다 제목을 둔다(후보 메모 · 체크포인트 · 한꺼번에 지우기). 짧은 가로 화면에서는 두 칸이 나란하다
        el(
          "div",
          { class: "tool-column" },
          group(
            "후보 메모",
            fieldRow({
              id: "auto-candidates",
              label: "자동 후보 보기",
              hint: "메모 안 한 칸에만 옅게. 비운 칸은 그대로예요.",
              control: automatic,
            }),
            el("div", { class: "actions-row" }, fillAll, fillSelection, recalculate, release),
            el("p", {
              class: "field-help",
              text: "채우기는 메모 안 한 빈칸만(지운 후보는 그대로), 다시 계산은 선택한 칸을 새로, 해제는 메모 안 한 상태로.",
            })
          )
        ),
        el(
          "div",
          { class: "tool-column" },
          group(
            "체크포인트",
            el("div", { class: "actions-row" }, savePoint, restorePoint),
            el("p", { class: "field-help", text: "숫자·메모·색칠을 저장해요." })
          ),
          group(
            "한꺼번에 지우기",
            el("div", { class: "actions-row" }, eraseColors, eraseNotes),
            el("p", {
              class: "field-help",
              text: "색칠은 색만, 메모는 숫자 칸의 숨은 메모·자동 후보까지. 자동 후보는 칸을 골라 ‘선택한 메모 해제’로 되살려요.",
            })
          )
        )
      ),
      notice: el("p", { class: "notice-slot", role: "status" }),
      // 고른 칸 힌트는 창 바닥에 둔다: 구역을 늘리지 않아 낮은 창에서도 몸통이 스크롤 없이 다 보인다
      actions: [cellHint],
      closeId: "play-tools-close",
    });
    dialog.showModal();
  };

  /**
   * "이 판" 창(머리글 버튼): 이 판의 관리·인쇄·복사. 관리 창이라 시계가 멈추고 판을 가린다(SOLVING_DIALOGS에 없다).
   * 일시정지·완료(실수 제한 실패 포함)·힌트를 보는 중에는 인쇄만 할 수 있고, 이유를 창 위에 적는다
   */
  const openGameMenu = () => {
    if (!game || editing) return;
    const g = game;
    const dialog = /** @type {HTMLDialogElement} */ ($("game-menu"));
    const tools = commandsFor(g, dialog);
    const blocked = finished
      ? "끝난 판에서는 인쇄만 할 수 있어요."
      : paused
        ? "일시정지 중에는 인쇄만 할 수 있어요. ‘계속하기’를 누른 뒤 다시 열어 주세요."
        : hintSession.shown
          ? "힌트를 보는 동안은 인쇄만 할 수 있어요. 힌트를 닫고 다시 열어 주세요."
          : "";
    const off = Boolean(blocked);
    const print = button({
      id: "print-game",
      label: "인쇄",
      icon: "print",
      wrap: true,
      onClick: () => {
        dialog.close();
        onPrint();
      },
    });
    const restart = hasProgress(g)
      ? confirmButton({
          id: "restart-puzzle",
          label: "처음부터 다시",
          confirmLabel: "정말 처음부터",
          icon: "restart",
          class: "btn-wrap",
          disabled: off,
          onConfirm: tools.restart,
        })
      : button({
          id: "restart-puzzle",
          label: "처음부터 다시",
          icon: "restart",
          wrap: true,
          disabled: off,
          onClick: tools.restart,
        });
    const toolsNotice = el("p", { class: "notice-slot", role: "status" });
    /** 구역: (제목) · 명령 줄 · 설명 @param {string} title 없으면 제목 없이(맨 끝의 삭제) @param {...Node} nodes */
    const group = (title, ...nodes) =>
      el(
        "section",
        { class: "tool-group" },
        ...(title ? [el("h3", { class: "records-subtitle", text: title })] : []),
        ...nodes
      );
    const column = (/** @type {Node[]} */ ...groups) => el("div", { class: "tool-column" }, ...groups);
    /** 해법 연습·따라 하며 배우기 단계: 그 판(고정 예제)만 처음부터. 다른 칸의 진행·기록은 건드리지 않는다 */
    const practiceParts = () => [
      column(
        group(
          "이 연습",
          el("div", { class: "actions-row" }, restart),
          el("p", { class: "field-help", text: "이 연습 판만 처음으로. 다른 연습과 기록은 그대로예요." })
        )
      ),
      column(group("인쇄", el("div", { class: "actions-row" }, print))),
    ];
    /** 일반·일일·직접 입력 판(설계 §4-3): 관리 → 인쇄·퍼즐 문자열 → 맨 끝에 삭제 */
    const puzzleParts = () => {
      const other = button({
        id: "other-puzzle",
        label: g.daily ? "일반 퍼즐로 바꾸기" : "같은 난이도의 다른 판",
        icon: "shuffle",
        wrap: true,
        disabled: off,
        onClick: tools.other,
      });
      const archive = button({
        id: "archive-puzzle",
        label: "보관하고 메뉴로",
        icon: "archive",
        wrap: true,
        disabled: off,
        onClick: tools.archive,
      });
      const liked = result.isFavorite(g);
      const favorite = button({
        id: "favorite-puzzle",
        label: "즐겨찾기",
        icon: "star",
        wrap: true,
        class: "btn-toggle",
        "aria-pressed": String(liked),
        disabled: off,
        onClick: () => tools.favorite(liked),
      });
      // 퍼즐 문자열 복사(8-09): 81자리, 0은 빈칸. 후보·색·정답·시간은 담지 않는다.
      // 결과는 창 아래 알림 칸에. 클립보드가 막히면 설명 글 자리에 직접 복사할 글 칸을 겹쳐 보인다(빈 자리를 따로 두지 않는다)
      const copyHelp = el("p", {
        class: "field-help",
        text: "81자리(0은 빈칸). ‘지금 숫자’를 직접 입력에 붙이면 넣은 숫자도 주어진 숫자가 돼요. 진행은 백업으로 옮겨요.",
      });
      const copyField = textInput({ id: "copy-fallback", readonly: "", "aria-label": "복사할 81자리 문자열" });
      copyField.classList.add("is-invisible");
      const copyAction = (/** @type {string} */ label, /** @type {string} */ id, /** @type {number[]} */ cellsToCopy) =>
        button({
          id,
          label,
          icon: "copy",
          wrap: true,
          disabled: off,
          onClick: async () => {
            const { text, ok, notice } = await tools.copy(cellsToCopy);
            copyField.classList.toggle("is-invisible", ok);
            copyHelp.classList.toggle("is-invisible", !ok);
            if (!ok) {
              copyField.value = text;
              copyField.select();
            }
            toolsNotice.textContent = notice;
          },
        });
      const discard = confirmButton({
        id: "discard-puzzle",
        label: "삭제하고 메뉴로",
        confirmLabel: "정말 삭제",
        icon: "trash",
        class: "btn-wrap",
        disabled: off,
        onConfirm: tools.discard,
      });
      return [
        column(
          group(
            "판 관리",
            el("div", { class: "actions-row" }, restart, other, archive, favorite),
            el("p", {
              class: "field-help",
              text: "처음부터 다시는 새 시도(기록된 완료는 그대로). 값·메모를 손댄 판을 다시 시작·삭제하면 연속 완료가 끊겨요. 보관은 확인 없이 저장해요.",
            })
          )
        ),
        column(
          group(
            "인쇄와 복사",
            el(
              "div",
              { class: "actions-row" },
              print,
              copyAction("처음 퍼즐 복사", "copy-puzzle", g.puzzle),
              copyAction("지금 숫자 복사", "copy-board", g.board)
            ),
            el("div", { class: "copy-slot" }, copyHelp, copyField)
          ),
          group("", el("div", { class: "actions-row" }, discard))
        ),
      ];
    };
    fillDialog(dialog, {
      title: "이 판",
      body: el(
        "div",
        { class: "dialog-tools" },
        ...(blocked ? [el("p", { id: "game-menu-blocked", class: "field-help", text: blocked })] : []),
        ...(exercise ? practiceParts() : puzzleParts())
      ),
      notice: toolsNotice,
      actions: [],
      closeId: "game-menu-close",
    });
    dialog.showModal();
  };

  /** 후보 채우기(F): 판 전체, Shift와 함께 누르면 선택한 칸만 */
  const doFill = (selectedOnly = false) => {
    if (!game || paused || finished || editing || eliminates() || hintSession.shown) return;
    if (!fillNotes(game, selectedOnly ? nav.selection : undefined)) {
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

  /** 판 아래 알림 줄(결과 패널이 그 자리에 있으면 패널의 상태 줄)과 화면 읽기에 같은 글을 @param {string} text */
  const notify = text => {
    if (resultCard.hidden) hintFeedback.textContent = text;
    else resultUi.say(text);
    announce(text);
  };

  /** 낮은 한 열 화면(320×568 등)에서는 보조 줄과 알림 줄이 화면 아래에 걸린다 → 끝까지 보일 만큼만 굴린다 */
  const revealEnd = () => {
    if (matchMedia("(max-width: 680px)").matches) hintFeedback.scrollIntoView({ block: "nearest" });
  };

  /**
   * "가설" 버튼·키. 꺼져 있으면 지금 판을 기준점으로 시작한다. 켜져 있을 때 다시 누르면:
   * 기준점과 같으면 그대로 끝내고, 달라졌으면 끝내는 방법을 대신 정하지 않는다 — 보조 줄을 가린 모드(보기·다중 선택·색칠)를 끄고
   * "확정"에 초점을 두어 고르게 한다
   */
  const toggleHypothesis = () => {
    if (!game || game.practice || editing || paused || finished || hintSession.shown) return;
    if (startHypothesis(game)) {
      saveGame(game);
      render();
      notify(
        activeMistakeLimit(game, getSettings().mistakeLimit)
          ? "가설을 시작했어요. 가설 중 오답도 실수로 셉니다."
          : "가설을 시작했어요. 바꾼 숫자와 메모는 색이 달라요."
      );
      revealEnd();
      return;
    }
    if (!hypothesisChanged(game)) {
      endHypothesis(game);
      saveGame(game);
      render();
      notify("바뀐 것이 없어 가설을 끝냈어요.");
      return;
    }
    if (colorMode()) nav.setColorMode(false);
    if (nav.viewing) nav.closeView();
    if (nav.multi) nav.collapse();
    gesture.stopDrag();
    render();
    commitBtn.focus({ preventScroll: true });
    notify("가설 중이에요. ‘확정’이나 ‘버리기’로 끝내요.");
    revealEnd();
  };

  /** 가설 확정: 판은 그대로 두고 끝낸다(되돌리기 기록도 그대로) */
  const commitHypothesis = () => {
    if (!game?.hypothesis || paused || finished || hintSession.shown) return;
    endHypothesis(game);
    saveGame(game);
    render();
    notify("가설을 확정했어요.");
  };

  /** 가설 버리기: 시작한 때의 숫자·메모·색으로 돌아가고 끝낸다(되돌리기 한 번으로 복구) */
  const dropHypothesis = () => {
    if (!game?.hypothesis || paused || finished || hintSession.shown) return;
    const text = discardHypothesis(game)
      ? "가설을 버렸어요. 되돌리기 한 번이면 가설에서 넣은 것이 돌아와요."
      : "가설을 끝냈어요. 바뀐 것은 없어요.";
    clearHint(text);
    saveGame(game);
    render();
    announce(text);
  };

  hypothesisBtn.addEventListener("click", toggleHypothesis);
  hintBtn.addEventListener("click", () => hintForward("digit"));
  stepBtn.addEventListener("click", () => hintForward("step"));

  /** 되돌리기·다시 하기: 바뀐 조작의 중심 칸으로 옮겨 간다(힌트를 보던 중이면 선택은 그대로)
   * @param {(game: Game) => number} step */
  const travel = step => {
    if (!game || paused || finished) return;
    const wasHint = Boolean(hintSession.shown);
    const at = step(game);
    if (at < 0) return;
    clearHint();
    if (!wasHint) {
      nav.headTo(at);
    }
    if (exercise && goalReached(game)) {
      finish();
      return;
    }
    saveGame(game);
    render();
    focusCursor();
  };
  const doUndo = () => travel(undo);
  const doRedo = () => travel(redo);

  const pause = () => {
    gesture.forgetTap();
    if (!game || paused || finished || editing) return;
    unitFlash.clear();
    cancelHintRequest();
    playClock.hold("pause");
    paused = true;
    pauseCard.hidden = false;
    // 풀이 도구는 시계가 흐르는 창이라 다른 탭에 다녀오면 열린 채 일시정지된다. 남겨 두면 멈춘 판을 바꾸므로 닫는다
    // ("이 판" 같은 관리 창은 시계를 먼저 멈춰 여기 오지 않고, 일시정지 중에 연 것은 인쇄만 된다)
    /** @type {HTMLDialogElement} */ ($("play-tools")).close();
    saveGame(game);
    $("resume").focus();
    render();
  };

  const resume = () => {
    if (!game || !paused) return;
    paused = false;
    pauseCard.hidden = true;
    playClock.release("pause");
    if (hintSession.shown) showHint();
    else {
      render();
      focusCursor();
    }
  };

  /** @param {number} i @param {boolean} [extend] */
  const moveTo = (i, extend = false) => {
    if (hintSession.shown) return;
    if (extend) {
      nav.extendTo(i);
      render();
    } else {
      select(i);
    }
    focusCell(i);
  };

  $("resume").addEventListener("click", resume);
  $("result-home").addEventListener("click", () => onHome());
  $("result-next").addEventListener("click", () => {
    if (!game) return;
    if (failure) api.start(game);
    else
      void resultUi.run(
        () => onNext(/** @type {Game} */ (game)),
        "새 퍼즐을 만들지 못했어요. 다시 눌러 주세요.",
        resultNext
      );
  });

  // 다른 탭·앱으로 가면 시간을 멈춘다(흐르던 중이었으면 돌아왔을 때 일시정지 카드). 숨은 동안은 다른 이유가 풀려도 흐르지 않는다
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (playClock.running) pause();
      playClock.hold("hidden");
    } else playClock.release("hidden");
  });

  /** 키 코드 → 동작(js/ui/play-gesture.js). 키 배치는 설정이 바뀔 때만 다시 만든다 */
  const actionFor = keyActions(() => getSettings().keymap);

  /** @param {string} action @param {boolean} [extend] */
  const move = (action, extend = false) => moveTo(stepCell(nav.head, action), extend);

  const focusOrigin = createFocusOrigin(window);
  /** 버튼에서 누른 Space를 게임 키로 썼다(뗄 때까지) */
  let spaceTaken = false;

  // 키는 e.code(물리 위치)로 본다: 한글 입력 상태에서도 같은 자리에서 동작하도록
  /** @param {KeyboardEvent} e */
  const onKey = e => {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (document.body.dataset.screen !== "play" || document.querySelector("dialog[open]")) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (target?.closest("button:not(.cell)") && ["Space", "Enter", "NumpadEnter"].includes(e.code)) {
      // 마우스·터치로 누른 뒤 남은 포커스에서 Space는 버튼을 다시 누르지 않고 키 배치의 동작을 한다. 배정이 없거나,
      // 게임 키를 듣지 않는 동안(만드는 중·일시정지·결과)이거나, 그 동작이 막힌 상태(힌트를 보는 중·직접 입력의 메모 전환 등)면 버튼을 누른다
      const spaceAction = actionFor("Space");
      const gameKey =
        e.code === "Space" &&
        !(e.ctrlKey || e.altKey || e.metaKey || !game || paused || finished) &&
        focusOrigin.byPointer() &&
        spaceAction !== undefined &&
        !actionBlocked(spaceAction, {
          hinting: Boolean(hintSession.shown),
          editing,
          eliminates: eliminates(),
          practice: Boolean(game.practice),
        });
      if (!gameKey || picker.contains(target)) {
        if (e.repeat) e.preventDefault();
        return;
      }
      spaceTaken = true;
      e.preventDefault();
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
    if (hintSession.shown && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      if (e.repeat || target?.closest('[role="radiogroup"], [role="slider"]')) return;
      e.preventDefault();
      if (e.key === "ArrowLeft") hintBack();
      else if (e.key === "ArrowRight" && !atLastHintFrame()) goToFrame(hintSession.shown.scene + 1);
      else if (e.key === "Home") goToFrame(0);
      else if (e.key === "End") goToFrame(hintSession.shown.frames.length - 1);
      return;
    }
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    const moving = action === "UP" || action === "DOWN" || action === "LEFT" || action === "RIGHT";
    if (e.repeat && (hintSession.shown || !moving)) {
      if (
        (digit || action || e.key === "Escape" || (target?.closest(".cell") && e.key === "Enter")) &&
        !(hintSession.shown && moving)
      )
        e.preventDefault();
      return;
    }
    // 이 키를 처리하기 전의 탐색 상태(읽기): 아래 분기는 하나만 실행되고, 조건은 명령보다 먼저 읽힌다
    const { activeDigit, selection, multi, candidateMask, digitFocus } = nav;
    if (
      target?.closest(".cell") &&
      (e.code === "Enter" || e.code === "NumpadEnter") &&
      armedEntry(nav, digitFirst(), Boolean(hintSession.shown))
    )
      input(activeDigit);
    else if (digit) enterDigit(Number(digit[1]), e.shiftKey);
    else if (e.key === "Escape") {
      if (hintSession.shown || hintSession.finding !== null) closeHint();
      else if (colorMode()) setColorMode(false);
      else if (digitFirst() && activeDigit) {
        nav.dropActiveDigit();
        render();
        announce("입력할 숫자 선택을 해제했어요");
      } else if (candidateMask !== null) toggleCandidateView();
      else if (nav.viewing) toggleView();
      else if (selection.size > 1 || multi) clearMultiSelect();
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
    else if (action === "CANDIDATE_MAP") toggleCandidateView();
    else if (action === "HYPOTHESIS") toggleHypothesis();
    else if (action === "TOOLS") openTools();
    else if (moving && !hintSession.shown) move(action, e.shiftKey);
    else return;
    e.preventDefault();
    // 고른 칸에 넣는 키(숫자·Enter·지우기·선택 채우기)는 초점이 옮겨 가지 않으므로, 넣은 칸(자동 이동이면 다음 칸)을 여기서 보인다
    if (digit || e.key === "Enter" || action === "ERASE" || (action === "FILL" && e.shiftKey)) reveal(cells[nav.head]);
  };
  document.addEventListener("keydown", onKey);
  // 버튼의 click은 Space를 뗄 때 나간다: keydown을 막아도 click을 내는 브라우저가 있어 keyup도 막는다
  document.addEventListener("keyup", e => {
    if (e.code !== "Space" || !spaceTaken) return;
    spaceTaken = false;
    e.preventDefault();
  });

  const stageEl = $("stage");

  // ---- 직접 입력(편집) ----
  const editClear = confirmButton({
    id: "edit-clear",
    label: "비우기",
    icon: "erase",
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
        nav.selectOnly(check.cells[0]);
        render();
        refocus();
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
      playClock.stop();
      exercise = null;
      hintSession.forget();
      clearHint();
      game = null;
      viewSave.cancel();
      headerShare.disabled = true;
      headerMenu.disabled = true;
      nav.selectOnly(-1);
      paused = false;
      playClock.release("pause");
      finished = false;
      failure = null;
      // 모드·강조를 처음으로: 바로 위에서 exercise를 비웠으므로 기본 모드는 숫자
      nav.reset();
      gesture.stopDrag();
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
      $("hud-mistakes").textContent = "–";
      $("hud-time").textContent = formatTime(0);
      setChallenge(null);
      $("key-guide-mode").textContent = "숫자";
      keyGuide.render(getSettings().keymap);
      for (const chip of digitChips) {
        chip.disabled = true;
        chip.setAttribute("aria-pressed", "false");
        /** @type {HTMLElement} */ (chip.querySelector(".btn-meta")).textContent = "";
      }
      for (const key of padKeys) {
        key.classList.remove("is-done");
        /** @type {HTMLElement} */ (key.querySelector(".btn-meta")).textContent = "";
      }
      showAux(controlRefs, null);
      hypothesisBtn.setAttribute("aria-pressed", "false");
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
        removeBtn,
        candidateMultiBtn,
        ...candidateCountBtns,
        candidateSelectBtn,
        viewBtn,
        hypothesisBtn,
        pickBtn,
        toolsBtn,
        colorBtn,
        ...colorChips,
        colorErase,
      ])
        b.disabled = true;
      card.renderNav(true, getSettings().hintDetail === "brief");
    },
    /** @param {Game} next */
    /**
     * 직접 입력(편집)을 연다: 빈 판(또는 board)에 힌트를 넣고 "검사하고 시작"으로 새 판을 만든다
     * @param {number[]} [board] 처음 넣어 둘 판(붙여넣기·링크에서 고칠 것이 있을 때)
     * @param {string} [message] 판 아래 알림(무엇을 고칠지)
     */
    edit(board = Array(CELLS).fill(0), message = "") {
      playClock.stop();
      exercise = null;
      hintSession.forget();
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
      playClock.release("pause");
      finished = false;
      failure = null;
      // 모드·강조를 처음으로: 바로 위에서 exercise를 비웠으므로 기본 모드는 숫자
      nav.reset();
      gesture.stopDrag();
      pauseCard.hidden = true;
      resultCard.hidden = true;
      const first = game.board.indexOf(0);
      nav.selectOnly(first < 0 ? 0 : first);
      render();
      hintFeedback.textContent = message;
      refocus();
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
      playClock.stop();
      hintSession.forget();
      game = next;
      viewSave.cancel();
      exercise = practiceScene(next);
      setChallenge(challengeFor(next));
      headerShare.disabled = Boolean(exercise);
      headerMenu.disabled = false;
      paused = false;
      playClock.release("pause");
      finished = false;
      failure = null;
      // 모드·강조를 처음으로: 기본 모드는 바로 위에서 정한 exercise를 따른다(후보 제거 연습은 메모)
      nav.reset();
      gesture.stopDrag();
      pauseCard.hidden = true;
      resultCard.hidden = true;
      clearHint();
      if (exercise && goalReached(game)) return finish();
      playClock.release("idle");
      // 이어서 푸는 판은 마지막 탐색 맥락(선택·모드·강조)으로, 처음 여는 판은 첫 빈칸을 골라 둔다 → 키보드로 바로 숫자를 넣을 수 있다
      if (next.view) {
        nav.apply(next.view);
        // 숫자 패드가 보이는 화면에서 놓인 숫자 강조는 보기 모드에서만 켠다 → 강조가 남은 판은 보기 모드로 돌아온다(끄는 버튼이 켜져 보이게)
        if (nav.digitFocus && getComputedStyle(padEl).display !== "none") nav.openView();
      } else {
        const first = game.board.indexOf(0);
        nav.selectOnly(first < 0 ? 0 : first);
      }
      viewSave.mark();
      render();
      refocus();
    },
    /** 화면을 떠날 때: 시간을 모으고 멈춘다 */
    leave() {
      resultUi.closeMore();
      unitFlash.clear();
      cancelHintRequest();
      if (editing) {
        editing = false;
        stageEl.classList.remove("is-editing");
        document.body.classList.remove("is-editing");
        game = null;
        return;
      }
      playClock.stop();
      if (game && !finished) saveGame(game);
      viewSave.cancel();
    },
    /** 지금까지 흐른 시간을 모아 저장하고, 흐르던 중이면 계속 흐르게 한다(창을 닫을 때) */
    persist() {
      if (!game || finished || editing) return;
      playClock.bank();
      saveGame(game);
    },
    /** Read the live board and navigation without banking time or stamping the Game. */
    recoveryView() {
      if (!game || finished || editing || document.body.dataset.screen !== "play") return null;
      return structuredClone({ ...serializeGame(game), elapsed: Math.round(playClock.elapsed()), view: captureView() });
    },
    /**
     * 관리 창·인쇄가 열린 동안 시계를 멈추고 판을 가린다(설계 §4-7). 이유마다 따로 넣고 빼므로 겹쳐 열어도, 그사이 일시정지해도 맞는다
     * @param {"dialog" | "print" | "writer"} reason writer: 저장을 다른 탭에 넘겼다(SAVE-02, 되돌리지 않는다)
     */
    hold(reason) {
      if (playClock.holds(reason)) return;
      playClock.hold(reason);
      render();
    },
    /** @param {"dialog" | "print"} reason */
    release(reason) {
      if (!playClock.holds(reason)) return;
      playClock.release(reason);
      render();
    },
    /**
     * 브라우저·휴대폰 뒤로가기 한 번: Esc처럼 한 단계 물러난다. 힌트 닫기 → 다중 선택 해제 → 보기·숫자 강조 끄기 → 일시정지.
     * 더 물러날 것이 없으면(일시정지 중·완성·만드는 중) false → 메뉴로 간다(진행 중인 판은 저장돼 있다)
     * @returns {boolean} 게임 화면 안에서 처리했는가
     */
    back() {
      if (!game || finished || paused || editing) return false;
      if (hintSession.shown || hintSession.finding !== null) closeHint();
      else if (nav.selection.size > 1 || nav.multi) clearMultiSelect();
      else if (nav.viewing && !colorMode()) toggleView();
      else if (nav.digitFocus) clearDigitFocus();
      else pause();
      return true;
    },
    refresh: render,
    /** 푸는 중인 이 판의 도전장을 새로 받았다: 목표만 바꾼다 */
    renewChallenge() {
      if (game && !finished && !editing) setChallenge(challengeFor(game));
    },
    /** 판 아래 알림 줄에 짧은 글(공유했어요 등) */
    notify,
    /** 결과 카드의 공유 버튼 */
    onShareResult(/** @type {() => void} */ fn) {
      $("result-share").addEventListener("click", fn);
    },
    get current() {
      return finished ? null : game;
    },
    /** 화면에 있는 판(완료·실수 제한 화면 포함). 만드는 중·직접 입력이면 null */
    get onScreen() {
      return editing ? null : game;
    },
    elapsed: playClock.elapsed,
  };
  return api;
};
