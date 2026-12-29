// 판 위 포인터 제스처와 키 해석(AICO-04D D2). 한 번 누르고 떼는 동안만 사는 상태의 단일 소유자:
// 끌어서 여러 칸 고르기(drag), 누른 뒤 따라오는 click 한 번 막기(pressed·suppressClick), 숫자 우선 빈칸 두 번째 탭(tap),
// 마지막으로 판을 누른 포인터 종류(pointer). 선택 변경·render·포커스·입력은 부르는 쪽(js/ui/game.js)이 쥐고,
// 여기서는 제스처가 언제 시작·이어짐·끝·취소되는지만 정한다. 탐색 상태(js/ui/play-view.js)·힌트 상태는 갖지 않는다.
// 판 칸(.cell)을 만들고 칸마다 pointerdown·click·contextmenu·dblclick을 다는 일은 game.js에 남는다(설계서 §1의 단일 예외).
import { CELLS } from "../core/sudoku.js";
import { compileKeymap } from "../input/keymap.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../input/keymap.js").Keymap} Keymap */

/** 숫자 우선 두 번째 탭으로 인정하는 시간(ms)과 움직임(px) */
export const TAP_MS = 500;
export const TAP_SLOP = 8;

/**
 * 화면 좌표의 판 칸 번호(판 밖·칸이 아니면 -1)
 * @param {Element} board @param {number} x @param {number} y
 */
export const cellIndexAt = (board, x, y) => {
  const hit = document.elementFromPoint(x, y)?.closest(".cell");
  if (!hit || !board.contains(hit)) return -1;
  const idx = Number(hit.getAttribute("data-index"));
  return Number.isInteger(idx) && idx >= 0 && idx < CELLS ? idx : -1;
};

/**
 * 숫자 우선 탭: 빈칸을 숫자가 골라진 채 누른 포인터. 같은 칸에서 시간·움직임 안에 떼면 released
 * @typedef {{ game: Game, pointer: number, cell: number, digit: number, x: number, y: number, time: number, released: boolean }} Tap
 */

/**
 * 제스처 수명. 리스너는 만들 때 이 순서로 한 번 단다: 판 pointermove(끌기) → 창 pointerup·pointercancel(끌기 끝) →
 * 창 pointermove·pointerup·pointercancel·blur(탭). 칸의 리스너는 부르는 쪽이 칸을 만들며 단다(그 뒤에 등록된다)
 * @param {{
 *   board: EventTarget,
 *   view: EventTarget,
 *   cellAt: (x: number, y: number) => number,
 *   blocked: () => boolean,
 *   extend: (cell: number) => boolean,
 *   release: (toggle: number) => void,
 * }} o board: 끌기를 듣는 판 · view: 손을 뗀 곳·창 떠남을 듣는 창(window) · cellAt: 좌표의 칸 ·
 *   blocked: 판 조작이 막혔다(판 없음·일시정지·완료·힌트 — 끌던 중이면 끊는다) ·
 *   extend: 끌어서 다른 칸에 닿았다 — 고른 칸에 더했으면 true(기준 셀이라 그대로면 false) ·
 *   release: 끌기가 끝났다 — toggle은 끌지 않고 뗀 "이미 고른 칸"(빼기), 아니면 -1. 포커스 정리도 여기서
 */
export const createGestures = ({ board, view, cellAt, blocked, extend, release }) => {
  /** @type {null | { pointerId: number, start: number, moved: boolean, toggleOff: boolean }} */
  let drag = null;
  let suppressClick = false;
  /**
   * 이미 선택을 바꾼 누름(pointerId → 칸) 가운데 click이 아직 오지 않은 것. 터치의 click은 손을 뗀 뒤 다른 작업(task)으로
   * 오므로 틱으로는 짝을 맞출 수 없다 — 얼마나 늦든, 그사이 다른 칸을 눌렀든 누른 포인터로 가린다
   * @type {Map<number, number>}
   */
  const pressed = new Map();
  /**
   * 이미 처리한 누름의 click인가(찾으면 그 누름을 잊는다). 포인터 없이 온 click(보조 기술·키보드·코드: detail 0이거나
   * pointerId -1)은 아니다. click에 pointerId가 없는 브라우저(MouseEvent)에서는 누른 칸으로 가린다
   * @param {MouseEvent} e @param {number} cell
   */
  const takePressed = (e, cell) => {
    if (e.detail === 0) return false;
    const id = /** @type {Partial<PointerEvent>} */ (e).pointerId ?? [...pressed].find(([, at]) => at === cell)?.[0];
    return id !== undefined && pressed.delete(id);
  };
  /** @type {Tap | null} */
  let tap = null;
  /** 마지막으로 판을 누른 포인터 종류(mouse·pen·touch): 칸 옆 숫자판은 마우스에서만 */
  let pointer = "";
  /** 포인터를 알 수 없는 click은 누름과 같은 틱 안까지만 막는다(포인터의 click은 pressed로 가린다) */
  const unsuppressSoon = () => {
    setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  /** @param {PointerEvent} e */
  const finishDrag = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const ended = drag;
    drag = null;
    release(e.type === "pointerup" && ended.toggleOff && !ended.moved ? ended.start : -1);
    unsuppressSoon();
  };

  board.addEventListener("pointermove", ev => {
    const e = /** @type {PointerEvent} */ (ev);
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (blocked()) {
      drag = null;
      return;
    }
    const idx = cellAt(e.clientX, e.clientY);
    if (idx < 0 || !extend(idx)) return;
    drag.moved = true;
    drag.toggleOff = false;
  });
  view.addEventListener("pointerup", ev => finishDrag(/** @type {PointerEvent} */ (ev)));
  view.addEventListener("pointercancel", ev => finishDrag(/** @type {PointerEvent} */ (ev)));

  view.addEventListener("pointermove", ev => {
    const e = /** @type {PointerEvent} */ (ev);
    if (tap?.pointer === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP) tap = null;
  });
  view.addEventListener("pointerup", ev => {
    const e = /** @type {PointerEvent} */ (ev);
    if (tap?.pointer !== e.pointerId) return;
    if (e.timeStamp - tap.time >= TAP_MS || cellAt(e.clientX, e.clientY) !== tap.cell) tap = null;
    else tap.released = true;
  });
  view.addEventListener("pointercancel", ev => {
    tap = null;
    pressed.delete(/** @type {PointerEvent} */ (ev).pointerId); // 취소된 누름에는 click이 오지 않는다
  });
  view.addEventListener("blur", () => (tap = null));

  return {
    /** 마지막으로 판을 누른 포인터 종류 */
    get pointer() {
      return pointer;
    },
    /**
     * 칸 pointerdown의 맨 처음(조작이 막혀 있어도): 포인터 종류를 기억하고 지난 탭을 잊는다
     * @param {PointerEvent} e
     */
    down(e) {
      pointer = e.pointerType;
      tap = null;
      pressed.delete(e.pointerId);
    },
    /**
     * 칸을 눌러 선택을 바꾼 뒤: 따라올 click 한 번을 막고, 끌 수 있으면 끌기를 시작하고(못 끌면 다음 틱에 막기를 푼다),
     * 숫자 우선 탭이면 기억한다
     * @param {PointerEvent} e @param {number} cell
     * @param {{ drag: boolean, toggleOff: boolean, tap: { game: Game, digit: number } | null }} o
     *   toggleOff: 이미 고른 칸을 더하기로 눌렀다(끌지 않고 떼면 뺀다)
     */
    press(e, cell, o) {
      if (o.tap)
        tap = {
          game: o.tap.game,
          pointer: e.pointerId,
          cell,
          digit: o.tap.digit,
          x: e.clientX,
          y: e.clientY,
          time: e.timeStamp,
          released: false,
        };
      suppressClick = true;
      pressed.set(e.pointerId, cell);
      drag = o.drag ? { pointerId: e.pointerId, start: cell, moved: false, toggleOff: o.toggleOff } : null;
      if (!o.drag) unsuppressSoon();
    },
    /**
     * 칸 click: 기억한 탭과 click 막기를 꺼내고 둘 다 비운다(click 뒤에는 늘 비어 있다)
     * @param {MouseEvent} [e] @param {number} [cell] 누름과 짝을 맞출 click과 그 칸
     * @returns {{ tap: Tap | null, suppressed: boolean }}
     */
    click(e, cell = -1) {
      const handled = e ? takePressed(e, cell) : false;
      const out = { tap, suppressed: handled || suppressClick };
      tap = null;
      suppressClick = false;
      return out;
    },
    /** 끌기를 끊는다(다중 선택 전환·완료·실패·힌트·새 판). click 막기는 그대로 둔다 */
    stopDrag() {
      drag = null;
    },
    /** 숫자 우선 탭을 잊는다(오른쪽 클릭·일시정지·힌트) */
    forgetTap() {
      tap = null;
    },
  };
};

/**
 * 키 코드 → 동작. 키 배치는 설정이 바뀔 때(다른 객체일 때)만 다시 만든다
 * @param {() => Keymap} keymap 지금 키 배치(설정)
 * @returns {(code: string) => string | undefined}
 */
export const keyActions = keymap => {
  let compiled = { from: /** @type {unknown} */ (null), map: /** @type {Map<string, string>} */ (new Map()) };
  return code => {
    const current = keymap();
    if (compiled.from !== current) compiled = { from: current, map: compileKeymap(current) };
    return compiled.map.get(code);
  };
};

/** 힌트를 보는 동안에도 듣는 동작 */
const HINT_ACTIONS = new Set(["UNDO", "REDO", "HINT", "NEXT_STEP", "PAUSE"]);
/** 직접 입력(편집)에서 듣는 동작 */
const EDIT_ACTIONS = new Set("UP DOWN LEFT RIGHT SELECT_ROW SELECT_COL SELECT_BOX ERASE UNDO REDO".split(" "));
/** 후보를 지우는 연습(입력이 메모로 고정)에서 쉬는 동작 */
const ELIMINATE_BLOCKED = new Set(["NOTE", "HINT", "FILL"]);

/**
 * 지금 상태에서 키 배치의 동작이 통째로 막혀 있는가. 막힌 동작의 키는 게임이 가로채지 않는다(포커스가 있는 버튼의 Space).
 * 되돌릴 것이 없는 것처럼 그때그때 할 일이 없는 경우는 막힌 것이 아니다
 * @param {string} action
 * @param {{ hinting: boolean, editing: boolean, eliminates: boolean, practice: boolean }} state
 *   hinting: 힌트를 보는 중 · editing: 직접 입력 · eliminates: 후보를 지우는 연습 · practice: 해법 연습
 */
export const actionBlocked = (action, { hinting, editing, eliminates, practice }) =>
  (hinting && !HINT_ACTIONS.has(action)) ||
  (editing && !EDIT_ACTIONS.has(action)) ||
  (eliminates && ELIMINATE_BLOCKED.has(action)) ||
  (practice && action === "HYPOTHESIS");

/**
 * 방향 동작으로 옮겨 갈 칸: 판 끝에서는 반대쪽으로 돌아간다. 기준 셀이 없으면(-1) 움직이지 않고 첫 칸
 * @param {number} head @param {string} action UP·DOWN·LEFT·RIGHT
 */
export const stepCell = (head, action) => {
  const cur = head < 0 ? 0 : head;
  let r = Math.floor(cur / 9);
  let c = cur % 9;
  if (head >= 0) {
    if (action === "UP") r = (r + 8) % 9;
    if (action === "DOWN") r = (r + 1) % 9;
    if (action === "LEFT") c = (c + 8) % 9;
    if (action === "RIGHT") c = (c + 1) % 9;
  }
  return r * 9 + c;
};

/** 키보드로 포커스를 옮기는 키(이 키로 옮겨 간 버튼에서는 Space가 그 버튼을 누른다) */
const FOCUS_KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

/**
 * 지금 포커스가 포인터(마우스·터치·펜)로 왔는가. `:focus-visible`은 포인터로 누른 뒤에도 아무 키나 누르면 켜질 수 있어 쓰지 않는다.
 * 코드가 옮긴 포커스(창을 닫고 돌아옴 등)는 직전 출처를 이어받는다. 단, 판 칸에서 키를 눌러 버튼으로 보낸 포커스는 키보드로 친다
 * @param {Window} view
 */
export const createFocusOrigin = view => {
  let byPointer = false; // 지금 포커스의 출처
  let next = false; // 다음 focusin의 출처
  view.addEventListener(
    "pointerdown",
    e => {
      next = true;
      // 이미 포커스가 있는 버튼을 누르면 focusin이 오지 않는다
      if (e.target instanceof Node && view.document.activeElement?.contains(e.target)) byPointer = true;
    },
    true
  );
  view.addEventListener(
    "keydown",
    e => (next = byPointer && !FOCUS_KEYS.has(e.code) && !view.document.activeElement?.closest(".cell")),
    true
  );
  view.addEventListener("focusin", () => (byPointer = next), true);
  return { byPointer: () => byPointer };
};
