// 키 배치 모델(tetri-sharp js/input/keymap.js와 같은 방식). e.code(물리 키 위치) 기준이라
// 한글 입력 상태나 자판 배열과 상관없이 같은 키로 동작한다.
// 저장 형식: { 동작 id: [키 코드, 키 코드] } — 동작마다 최대 SLOTS개, 한 키는 한 동작에만.
//
// 고정 키(바꿀 수 없다): 숫자 1–9 넣기(숫자 줄·숫자 키패드), 0 지우기, Shift+숫자(이번만 반대 모드), Shift+힌트 키(이전 장면),
// Esc 메뉴로, Ctrl+Z 되돌리기, Ctrl+Y·Ctrl+Shift+Z 다시 하기. Tab·Enter(포커스 이동·누르기)와 Shift·Ctrl·Alt·Meta도 배정하지 않는다.

export const SLOTS = 2;

/** @typedef {"UP" | "DOWN" | "LEFT" | "RIGHT" | "NOTE" | "ERASE" | "SELECT_ROW" | "SELECT_COL" | "SELECT_BOX" | "UNDO" | "REDO" | "HINT" | "NEXT_STEP" | "FILL" | "COLOR" | "CANDIDATE_MAP" | "HYPOTHESIS" | "TOOLS" | "PAUSE"} ActionId */
/** @typedef {Record<ActionId, string[]>} Keymap */

/** @type {ReadonlyArray<{ id: ActionId, label: string }>} */
export const ACTIONS = Object.freeze([
  { id: "UP", label: "위 칸으로" },
  { id: "DOWN", label: "아래 칸으로" },
  { id: "LEFT", label: "왼쪽 칸으로" },
  { id: "RIGHT", label: "오른쪽 칸으로" },
  { id: "NOTE", label: "메모 모드" },
  { id: "ERASE", label: "지우기" },
  { id: "SELECT_ROW", label: "행 선택" },
  { id: "SELECT_COL", label: "열 선택" },
  { id: "SELECT_BOX", label: "상자 선택" },
  { id: "UNDO", label: "되돌리기" },
  { id: "REDO", label: "다시 하기" },
  { id: "HINT", label: "힌트: 다음 숫자" },
  { id: "NEXT_STEP", label: "힌트: 다음 한 수" },
  { id: "FILL", label: "후보 채우기" },
  { id: "COLOR", label: "색칠 모드" },
  { id: "CANDIDATE_MAP", label: "후보 위치 보기" },
  { id: "HYPOTHESIS", label: "가설" },
  { id: "TOOLS", label: "풀이 도구" },
  { id: "PAUSE", label: "일시정지" },
]);

/** @type {Readonly<Keymap>} */
export const DEFAULT_KEYMAP = Object.freeze({
  UP: ["ArrowUp", "KeyW"],
  DOWN: ["ArrowDown", "KeyS"],
  LEFT: ["ArrowLeft", "KeyA"],
  RIGHT: ["ArrowRight", "KeyD"],
  NOTE: ["KeyN", "Space"],
  ERASE: ["Delete", "Backspace"],
  SELECT_ROW: ["KeyR"],
  SELECT_COL: ["KeyC"],
  SELECT_BOX: ["KeyB"],
  UNDO: ["KeyZ"],
  REDO: ["KeyY"],
  HINT: ["KeyH"],
  NEXT_STEP: ["KeyG"],
  FILL: ["KeyF"],
  COLOR: ["KeyK"],
  CANDIDATE_MAP: ["KeyV"],
  HYPOTHESIS: ["KeyI"],
  TOOLS: ["KeyT"],
  PAUSE: ["KeyP"],
});

/**
 * 배정할 수 없는 키인가: 고정 키(숫자·Esc)와 포커스 이동·조합 키
 * @param {string} code
 */
export const isReserved = code =>
  /^(Digit|Numpad)[0-9]$/.test(code) ||
  /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(code) ||
  ["Escape", "Tab", "Enter", "NumpadEnter", "CapsLock", "OSLeft", "OSRight", "ContextMenu"].includes(code);

/** @param {unknown} c */
const isCode = c => typeof c === "string" && /^[A-Za-z][A-Za-z0-9]{0,30}$/.test(c) && !isReserved(c);

/**
 * 저장된 값을 믿지 않고 다시 만든다: 모르는 동작·잘못된 코드·중복 키는 버리고, 빠진 동작은 기본값(겹치지 않는 키만).
 * @param {unknown} raw
 * @returns {Keymap}
 */
export const sanitizeKeymap = raw => {
  const src = raw && typeof raw === "object" ? /** @type {Record<string, unknown>} */ (raw) : DEFAULT_KEYMAP;
  const used = new Set();
  const out = /** @type {Keymap} */ ({});
  for (const { id } of ACTIONS) {
    out[id] = [];
    const list = src[id];
    for (const c of Array.isArray(list) ? list : []) {
      if (out[id].length >= SLOTS) break;
      if (isCode(c) && !used.has(c)) {
        used.add(c);
        out[id].push(c);
      }
    }
  }
  for (const { id } of ACTIONS) {
    if (Array.isArray(src[id])) continue;
    out[id] = DEFAULT_KEYMAP[id].filter(c => !used.has(c));
    for (const c of out[id]) used.add(c);
  }
  return out;
};

/**
 * action의 slot에 code를 넣는다. 다른 동작에 있던 같은 키는 빼낸다.
 * @param {Keymap} keymap
 * @param {ActionId} actionId
 * @param {number} slot
 * @param {string} code
 * @returns {{ keymap: Keymap, movedFrom: ActionId | null, rejected: boolean }}
 */
export const assignKey = (keymap, actionId, slot, code) => {
  if (!isCode(code)) return { keymap, movedFrom: null, rejected: true };
  /** @type {ActionId | null} */
  let movedFrom = null;
  const next = /** @type {Keymap} */ ({});
  for (const { id } of ACTIONS) {
    const codes = keymap[id] ?? [];
    if (id !== actionId && codes.includes(code)) movedFrom = id;
    next[id] = codes.filter(c => c !== code);
  }
  const list = [...next[actionId]];
  const at = Math.min(slot, list.length);
  // 같은 동작 안에서 자리만 바꾼 경우 이미 빠졌으므로 그 자리에 넣는다.
  if (at < list.length) list[at] = code;
  else list.push(code);
  next[actionId] = list.slice(0, SLOTS);
  return { keymap: next, movedFrom, rejected: false };
};

/**
 * @param {Keymap} keymap
 * @param {ActionId} actionId
 * @param {number} slot
 * @returns {Keymap}
 */
export const clearKey = (keymap, actionId, slot) => ({
  ...keymap,
  [actionId]: (keymap[actionId] ?? []).filter((_, i) => i !== slot),
});

/**
 * 키 이벤트 처리용: 키 코드 → 동작
 * @param {Keymap} keymap
 * @returns {Map<string, ActionId>}
 */
export const compileKeymap = keymap => {
  const map = new Map();
  for (const { id } of ACTIONS) for (const code of keymap[id] ?? []) map.set(code, id);
  return map;
};

/** 화살표 키는 글자 기호 대신 SVG 아이콘으로 보여 준다(js/ui/keycap.js). 이름은 글로 쓸 때(알림 문구·화면 읽기)용. */
export const KEY_ICONS = Object.freeze({
  ArrowLeft: "arrow-left",
  ArrowRight: "arrow-right",
  ArrowUp: "arrow-up",
  ArrowDown: "arrow-down",
});

/** @type {Record<string, string>} */
const NAMED = {
  ArrowLeft: "왼쪽 화살표",
  ArrowRight: "오른쪽 화살표",
  ArrowUp: "위쪽 화살표",
  ArrowDown: "아래쪽 화살표",
  Space: "Space",
  Backspace: "Backspace",
  Delete: "Del",
  Insert: "Ins",
  Home: "Home",
  End: "End",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Slash: "/",
  Period: ".",
  Comma: ",",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  NumpadAdd: "Num +",
  NumpadSubtract: "Num -",
  NumpadMultiply: "Num *",
  NumpadDivide: "Num /",
  NumpadDecimal: "Num .",
};

/**
 * 화면 표시용 키 이름
 * @param {string} code
 */
export const keyLabel = code => {
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `Num ${code.slice(6)}`;
  return code;
};
