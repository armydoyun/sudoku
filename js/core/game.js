// 한 판의 상태: 퍼즐·정답·지금 판·후보 메모·되돌리기 기록·흐른 시간. DOM 없는 순수 JS(저장·복원·테스트가 쉽도록).
//
// 후보 메모(docs/UX_IMPLEMENTATION_BLUEPRINT.md §1): notes는 화면에 보이는 메모가 아니라 사용자가 남긴 메모의 "의도"다.
//   noteDefined가 0인 칸은 아직 메모를 정하지 않은 칸(notes도 0), 1인 칸은 직접 적거나 지운 칸(notes가 0이면 일부러 비운 칸).
//   숫자를 넣고 지우는 조작은 notes·noteDefined를 바꾸지 않는다. 이웃 숫자의 영향은 legal(지금 판에서 가능한 후보)로만 계산한다.
//   legalCandidates → displayedNotes(화면: 설정에 따라 가림·자동 후보) · logicalCandidates(힌트: 정답 대신 판과 메모 의도)
import { CELLS, conflicts, isSolved, solve } from "./sudoku.js";
import { generatePuzzle } from "./generator.js";
import { isDailyKey } from "./daily.js";
import { ALL_TECHNIQUE_BY_ID } from "./logic/extended.js";
import { createGrid } from "./logic/grid.js";
import { displayedNotes, legalCandidates, logicalCandidates } from "./game-candidates.js";
export { displayedNotes, legalCandidates, logicalCandidates, noteDigits, noteRevision } from "./game-candidates.js";

/** @typedef {import("./generator.js").Level} Difficulty */
/**
 * @typedef {{ tier: number, score: number, hardest: string | null, hardCount?: number | null, counts?: Record<string, number> | null }} Rating
 *   hardCount: 가장 어려운 등급의 해법이 필요한 횟수 · counts: 해법 id마다 쓴 횟수(결과 카드의 풀이 요약). 예전 저장본에는 없다
 */
/** @typedef {"conflicts" | "wrong" | "off"} MistakeMode 실수 표시: 겹치는 숫자 · 정답과 다른 숫자 · 표시 안 함 */
/** @typedef {[number, number, number, number] | [number, number]} Change [칸, 이전 숫자, 이전 메모, 이전 메모 작성 여부] 또는 [칸, 이전 색] */
/**
 * @typedef {{ autoClear?: boolean, autoCandidates?: boolean }} NoteView 메모를 보이는 설정(판 기록과 무관하다)
 *   autoClear: 메모 자동 정리 — 지금 판에서 불가능한 메모를 가린다(지우지 않는다). 기본 켬
 *   autoCandidates: 자동 후보 보기 — 아직 메모하지 않은 빈칸에 가능한 후보를 보인다. 기본 끔
 */
/** @typedef {{ board: number[], notes: number[], noteDefined: number[], colors: number[] }} Checkpoint 판 한 벌(체크포인트·가설 기준점이 같은 모양) */
/** @typedef {"value" | "note" | "color"} ViewMode 입력 모드: 숫자 · 메모 · 색칠 */
/**
 * 판을 다시 열 때 되돌릴 탐색 맥락(설계 §4-1 PlayViewState). 판 기록이 아니다 — 바꿔도 되돌리기 기록·저장 형식(v4)은 그대로다.
 * 드래그·힌트 장면·열린 대화상자·일시정지 같은 순간 상태는 담지 않는다.
 * @typedef {{
 *   head: number,
 *   selection: number[],
 *   mode: ViewMode,
 *   multi: boolean,
 *   digitFocus: number,
 *   strip: boolean,
 *   candidateMask: number,
 *   candidateMap?: true,
 *   activeColor: number,
 *   activeDigit: number,
 * }} PlayView
 *   head: 기준 셀(-1 없음, 있으면 selection 안) · selection: 고른 칸(겹치지 않게, 고른 순서) · multi: 터치 다중 선택 모드
 *   digitFocus: 숫자 보기로 강조한 숫자(0 없음) · strip: 숫자 현황 자리의 다른 보기(숫자·메모 모드는 후보 위치 보기, 색칠 모드는 같은 색 선택)
 *   candidateMask: 강조 후보 비트(d-1) · candidateMap: 색칠 중에도 후보 위치 보기 맥락이 있으면 true
 *   activeColor: 예약 필드 · activeDigit: 숫자 우선 입력에서 고른 숫자(0 없음)
 */

/**
 * @typedef {{
 *   seed: number,
 *   difficulty: Difficulty,
 *   rating: Rating | null,
 *   puzzle: number[],
 *   solution: number[],
 *   board: number[],
 *   notes: number[],
 *   noteDefined: number[],
 *   history: Change[][],
 *   future: Change[][],
 *   elapsed: number,
 *   mistakes: number,
 *   hints: number,
 *   daily: string | null,
 *   colors: number[],
 *   checkpoint?: Checkpoint,
 *   hypothesis?: Checkpoint,
 *   custom: boolean,
 *   practice: string | null,
 *   practiceCandidates: number[] | null,
 *   attemptId?: string,
 *   view?: PlayView,
 *   lastPlayedAt?: number,
 *   pinned?: boolean,
 *   kept?: boolean,
 * }} Game
 *   rating: 생성기가 잰 난이도(가장 어려운 해법의 등급·점수)
 *   notes: 칸마다 남겨 둔 후보 메모 의도(비트 d-1이 켜져 있으면 숫자 d). 숫자가 있는 칸의 메모는 보이지 않을 뿐 남아 있다
 *   noteDefined: 칸마다 메모를 정했는가(0 아직 · 1 직접 적거나 비움). 0이면 notes도 0, 주어진 칸은 늘 0
 *   history: 한 번의 조작이 바꾼 칸들 — 되돌리기는 한 조작을 통째로 되돌린다
 *   future: 되돌린 조작들(다시 하기용, 마지막에 되돌린 것이 끝). 새 조작을 하면 비운다
 *   elapsed: 흐른 시간(ms). 화면이 멈춘 동안은 늘지 않는다
 *   mistakes: 정답과 다른 숫자를 넣은 횟수 · hints: 힌트를 본 횟수
 *   daily: 오늘의 퍼즐이면 그 날짜("YYYY-MM-DD"), 아니면 null
 *   custom: 직접 입력한 퍼즐인가(번호로 만든 판이 아니다 — 기록에 넣지 않는다)
 *   practice: 해법 연습이면 해법 id, 아니면 null
 *   practiceCandidates: 이전 풀이로 정리된 연습 시작 후보. 일반 후보로 시작하면 null
 *   attemptId: 한 번의 풀이 시도 ID(발급은 저장 계층 — 여기서는 저장·복원 때 그대로 둔다)
 *   view: 마지막 탐색 맥락(화면이 저장할 때 적는다). 처음 만든 판에는 없다
 *   lastPlayedAt: 마지막으로 플레이·편집·보관한 때(ms, 앱이 시계를 준다 — 보관함 정렬용). 없던 예전 판에는 없다(미상)
 *   pinned: 보관함 맨 위에 고정했는가(S08 4-4). 완료 즐겨찾기와는 별개
 *   kept: 사용자가 "보관하고 메뉴로"로 직접 보관했는가(4-3). 진행 흔적이 없어도 다른 판을 열 때 버리지 않는다
 *   colors: 칸마다 색칠(0 없음, 1~COLORS)
 *   hypothesis: 가설을 시작한 때의 판(기준점). 있으면 가설 중이다. 체크포인트와 따로 둔다
 */

/** 칸 색칠에 쓸 수 있는 색 수(1~COLORS) */
export const COLORS = 6;

/** 판 번호의 범위(32비트 시드). 화면에서는 1~MAX_SEED로 보인다 */
export const MAX_SEED = 2 ** 32 - 1;

/** 쓸 수 있는 퍼즐 번호인가(1 ~ MAX_SEED 정수). 번호로 열기·공유 링크가 같은 기준을 쓴다 */
export const isSeed = (/** @type {number} */ n) => Number.isInteger(n) && n >= 1 && n <= MAX_SEED;
const ALL_NOTES = 0b111111111;

/** @param {number} d 1~9 */
const bit = d => 1 << (d - 1);

/**
 * 새 판. puzzle을 주면(Worker가 미리 만든 퍼즐) 그대로 쓰고, 없으면 여기서 만든다.
 * @param {number} seed
 * @param {Difficulty} difficulty
 * @param {{ puzzle?: number[], solution?: number[], rating?: Rating | null, daily?: string | null, custom?: boolean, practice?: string | null, practiceCandidates?: number[] | null }} [made]
 * @returns {Game}
 */
export const createGame = (seed, difficulty, made = {}) => {
  let {
    puzzle,
    solution,
    rating = null,
    daily = null,
    custom = false,
    practice = null,
    practiceCandidates = null,
  } = made;
  if (!puzzle || !solution) {
    const r = generatePuzzle(seed >>> 0, difficulty);
    ({ puzzle, solution } = r);
    rating = {
      tier: r.rating.tier,
      score: r.rating.score,
      hardest: r.rating.hardest,
      hardCount: r.rating.hardCount,
      counts: r.rating.counts,
    };
  }
  return {
    seed: seed >>> 0,
    difficulty,
    rating,
    puzzle,
    solution,
    board: puzzle.slice(),
    notes: Array(CELLS).fill(0),
    noteDefined: Array(CELLS).fill(0),
    history: [],
    future: [],
    elapsed: 0,
    mistakes: 0,
    hints: 0,
    daily: isDailyKey(daily) ? daily : null,
    colors: Array(CELLS).fill(0),
    custom: Boolean(custom) && !isDailyKey(daily),
    practice,
    practiceCandidates,
  };
};

/**
 * 칸들에 색을 칠한다(0은 지우기). 주어진 칸도 칠할 수 있고 한 조작으로 기록한다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} color 0~COLORS
 * @param {number} [head]
 * @returns {boolean} 바뀌었는가
 */
export const paintCells = (game, cells, color, head = -1) => {
  if (!isColor(color)) return false;
  /** @type {Change[]} */
  const changes = [];
  for (const c of orderedSelection(cells, head)) {
    if (!validCell(c) || game.colors[c] === color) continue;
    changes.push([c, game.colors[c]]);
    game.colors[c] = color;
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/** @param {number} index */
const validCell = index => Number.isInteger(index) && index >= 0 && index < CELLS;
/** @param {Game} game @param {number} index */
const editable = (game, index) => validCell(index) && game.puzzle[index] === 0;
/** @param {Game} game @param {number} index 숫자가 없는 편집 가능한 칸(메모를 다룰 수 있는 칸) */
const blankCell = (game, index) => editable(game, index) && game.board[index] === 0;

/** 바꾸기 전 상태를 담는다(같은 칸은 한 번만) */
const recorder = (/** @type {Game} */ game) => {
  /** @type {Change[]} */
  const changes = [];
  const touch = (/** @type {number} */ i) => {
    if (!changes.some(c => c[0] === i)) changes.push([i, game.board[i], game.notes[i], game.noteDefined[i]]);
  };
  /** 칸의 메모를 직접 정한 것으로 바꾼다 @param {number} i @param {number} mask */
  const write = (i, mask) => {
    if (game.noteDefined[i] && game.notes[i] === mask) return;
    touch(i);
    game.notes[i] = mask;
    game.noteDefined[i] = 1;
  };
  return { changes, touch, write };
};

/**
 * 한 조작을 기록한다. 새 조작이 생기면 되돌린 조작들은 다시 할 수 없다
 * @param {Game} game
 * @param {Change[]} changes
 */
const commit = (game, changes) => {
  game.history.push(changes);
  game.future.length = 0;
};

/**
 * 칸에 숫자를 넣는다(0은 지우기). 주어진 칸이거나 바뀌는 것이 없으면 아무것도 하지 않는다.
 * 숫자를 넣고 바꾸고 지워도 메모 의도는 그대로다 — 이웃 칸에서 그 숫자가 가려지는 것은 화면 쪽 계산(displayedNotes)이다.
 * 지우기는 숫자가 있으면 숫자를, 없으면 그 칸의 메모를 지운다(clearCells와 같다).
 * @param {Game} game
 * @param {number} index
 * @param {number} value
 * @param {NoteView} [view] 지우기에서만 쓴다(보이는 것이 없으면 기록하지 않는다)
 * @returns {boolean} 바뀌었는가
 */
export const place = (game, index, value, view = {}) => {
  if (!editable(game, index) || !Number.isInteger(value) || value < 0 || value > 9) return false;
  if (value === 0) return clearCells(game, [index], index, view);
  if (game.board[index] === value) return false;
  commit(game, [[index, game.board[index], game.notes[index], game.noteDefined[index]]]);
  game.board[index] = value;
  if (value !== game.solution[index]) game.mistakes += 1;
  return true;
};

/**
 * 선택한 여러 칸을 기준 셀(head) 기준으로 순서대로 정리한다(중복 제거, 기준 셀이 맨 앞).
 * @param {Iterable<number>} cells
 * @param {number} head
 * @returns {number[]}
 */
const orderedSelection = (cells, head) => {
  const unique = [...new Set(cells)];
  if (unique.includes(head)) return [head, ...unique.filter(c => c !== head)];
  return unique;
};

/**
 * 여러 빈칸의 메모에 숫자 하나를 넣거나(on) 뺀다(명시적 추가·제거, 되돌리기 한 번).
 * 보이는 메모를 기준으로 한다: 아직 메모하지 않은 칸은 지금 보이는 후보(자동 후보)를 메모로 먼저 적는다.
 * 넣기: 이미 보이는 칸은 그대로, 자동 정리가 켜져 있으면 그 칸에서 불가능한 숫자는 넣지 않는다.
 * 빼기: 보이는 칸에서만 — 불가능해서 가려진 메모 의도는 몰래 지우지 않는다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} digit 1~9
 * @param {boolean} on
 * @param {number} [head]
 * @param {NoteView} [view]
 * @returns {boolean} 바뀌었는가
 */
export const setNotes = (game, cells, digit, on, head = -1, view = {}) => {
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return false;
  const targets = orderedSelection(cells, head).filter(c => blankCell(game, c));
  if (!targets.length) return false;
  const legal = legalCandidates(game);
  const shown = displayedNotes(game, view, legal);
  const mask = bit(digit);
  const { autoClear = true } = view;
  const { changes, write } = recorder(game);
  for (const c of targets) {
    const has = Boolean(shown[c] & mask);
    if (on ? has || (autoClear && !(legal[c] & mask)) : !has) continue;
    const base = game.noteDefined[c] ? game.notes[c] : shown[c];
    write(c, on ? base | mask : base & ~mask);
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 메모에 넣을 수 있는 칸: 그 숫자가 아직 보이지 않고, 자동 정리가 켜져 있으면 지금 판에서 가능한 칸
 * @param {Game} game @param {Iterable<number>} cells @param {number} digit @param {NoteView} [view]
 * @returns {{ targets: number[], addable: number[], blocked: number[] }} blocked: 불가능해서 넣지 못하는 칸
 */
export const noteTargets = (game, cells, digit, view = {}) => {
  const targets = [...new Set(cells)].filter(c => blankCell(game, c));
  const legal = legalCandidates(game);
  const shown = displayedNotes(game, view, legal);
  const mask = bit(digit);
  const absent = targets.filter(c => !(shown[c] & mask));
  const { autoClear = true } = view;
  return {
    targets,
    addable: absent.filter(c => !autoClear || legal[c] & mask),
    blocked: autoClear ? absent.filter(c => !(legal[c] & mask)) : [],
  };
};

/**
 * 여러 빈칸의 메모에서 숫자 하나를 켜고 끈다(되돌리기 한 번). 선택 순서·기준 셀과 무관하다:
 * 넣을 수 있는 칸이 하나라도 있으면 그 칸들에 넣고, 없으면(모두 보이거나 불가능) 보이는 칸에서 뺀다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} digit 1~9
 * @param {number} [head] 되돌리기가 돌려줄 중심 칸
 * @param {NoteView} [view]
 * @returns {boolean} 바뀌었는가
 */
export const toggleNotes = (game, cells, digit, head = -1, view = {}) => {
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return false;
  const { addable } = noteTargets(game, cells, digit, view);
  return setNotes(game, cells, digit, addable.length > 0, head, view);
};

/**
 * 빈칸 하나의 메모에서 숫자 하나를 켜고 끈다. 숫자가 들어 있는 칸에는 메모하지 않는다.
 * @param {Game} game
 * @param {number} index
 * @param {number} digit 1~9
 * @param {NoteView} [view]
 * @returns {boolean} 바뀌었는가
 */
export const toggleNote = (game, index, digit, view = {}) => toggleNotes(game, [index], digit, index, view);

/**
 * 여러 칸을 한 번에 지운다(되돌리기 한 번으로 통째로 되돌린다).
 * 숫자가 있으면 숫자만 지운다(메모 의도는 남아 다시 보인다). 메모 모드(notesOnly)에서는 숫자를 건드리지 않는다.
 * 빈칸은 메모를 일부러 비운 칸이 된다 — 자동 후보도 다시 나타나지 않는다(되살리려면 unsetNotes).
 * 이미 비어 보이는 칸(비운 칸, 자동 후보가 꺼진 정하지 않은 칸)은 기록하지 않는다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} [head]
 * @param {{ notesOnly?: boolean } & NoteView} [options]
 * @returns {boolean} 바뀌었는가
 */
export const clearCells = (game, cells, head = -1, { notesOnly = false, ...view } = {}) => {
  const { changes, touch, write } = recorder(game);
  /** @type {number[] | null} */
  let shown = null;
  for (const c of orderedSelection(cells, head)) {
    if (!editable(game, c)) continue;
    if (game.board[c] !== 0) {
      if (notesOnly) continue;
      touch(c);
      game.board[c] = 0;
    } else if (game.noteDefined[c] ? game.notes[c] : (shown ??= displayedNotes(game, view))[c]) write(c, 0);
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 힌트의 한 단계(또는 다음 숫자의 앞 단계 제거 + 확정)를 판에 적용한다(되돌리기 한 번으로 통째로 되돌린다).
 * 후보 제거는 메모 의도에서 뺀다. 아직 메모하지 않은 칸은 힌트가 본 논리 후보(logicalCandidates)를 먼저 메모로 적는다 —
 * 자동 정리로 가려졌을 뿐인 메모를 지운 것으로 보지 않는다. 같은 칸의 여러 제거는 차례로 합친다.
 * 확정은 숫자만 넣는다(이웃 메모는 화면에서 가려질 뿐 그대로다).
 * @param {Game} game
 * @param {{ placements: Array<[number, number]>, eliminations: Array<[number, number]> }} step
 * @returns {boolean} 바뀌었는가
 */
export const applyHintStep = (game, step) => {
  const logical = logicalCandidates(game);
  const { changes, touch, write } = recorder(game);
  for (const [c, d] of step.eliminations) {
    if (!blankCell(game, c)) continue;
    const base = game.noteDefined[c] ? game.notes[c] : logical[c];
    if (base & bit(d)) write(c, base & ~bit(d));
  }
  for (const [c, d] of step.placements) {
    if (!editable(game, c) || game.board[c] === d) continue;
    touch(c);
    game.board[c] = d;
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 후보 채우기: 아직 메모하지 않은 빈칸에 지금 판에서 가능한 후보를 메모로 적는다(되돌리기 한 번).
 * 직접 정한 칸(비운 칸 포함)은 그대로 둔다 — 내가 지운 후보가 되살아나지 않는다.
 * @param {Game} game
 * @param {Iterable<number>} [cells] 채울 칸. 생략하면 판 전체
 * @returns {boolean} 바뀌었는가
 */
export const fillNotes = (game, cells = game.board.keys()) => {
  const legal = legalCandidates(game);
  const { changes, write } = recorder(game);
  for (const c of new Set(cells)) if (blankCell(game, c) && !game.noteDefined[c] && legal[c]) write(c, legal[c]);
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 후보 다시 계산: 고른 빈칸의 메모를 지금 판에서 가능한 후보로 바꾼다(내가 지운 후보도 돌아온다, 되돌리기 한 번).
 * 힌트의 "메모 고치기"도 같은 조작이다
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number[]} [keep] 칸마다 지운 채로 둘 후보(연습의 메모 고치기 — js/core/practice.js `repairPracticeNotes`)
 * @returns {boolean} 바뀌었는가
 */
export const resetNotes = (game, cells, keep) => {
  const legal = legalCandidates(game);
  const { changes, write } = recorder(game);
  for (const c of new Set(cells)) if (blankCell(game, c)) write(c, legal[c] & ~(keep?.[c] ?? 0));
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 메모 해제: 고른 빈칸을 아직 메모하지 않은 칸으로 되돌린다(자동 후보 보기가 켜져 있으면 가능한 후보가 다시 보인다).
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @returns {boolean} 바뀌었는가
 */
export const unsetNotes = (game, cells) => {
  const { changes, touch } = recorder(game);
  for (const c of new Set(cells)) {
    if (!blankCell(game, c) || !game.noteDefined[c]) continue;
    touch(c);
    game.notes[c] = 0;
    game.noteDefined[c] = 0;
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 색칠 전부 지우기(설계 8-05): 모든 칸의 색만 지운다(주어진 칸 포함). 숫자·메모는 그대로, 되돌리기 한 번.
 * @param {Game} game
 * @returns {boolean} 바뀌었는가
 */
export const clearAllColors = game => paintCells(game, game.colors.keys(), 0);

/**
 * 메모 전부 지우기(설계 8-06): 편집 가능한 모든 칸(숫자를 채운 칸의 숨은 메모 포함)의 메모를 "일부러 비운" 상태로 만든다.
 * 숫자·색은 그대로이고 자동 후보도 다시 나타나지 않는다(되살리려면 unsetNotes). 연습 판은 시작 후보를 지키려 하지 않는다.
 * @param {Game} game
 * @returns {boolean} 바뀌었는가
 */
export const clearAllNotes = game => {
  if (game.practiceCandidates) return false;
  const { changes, write } = recorder(game);
  for (let c = 0; c < CELLS; c++) if (editable(game, c)) write(c, 0);
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 바로 앞 조작을 되돌린다
 * @param {Game} game
 * @returns {number} 되돌린 조작의 중심 칸(없으면 -1)
 */
export const undo = game => swap(game, game.history, game.future);

/**
 * 바로 앞에 되돌린 조작을 다시 한다
 * @param {Game} game
 * @returns {number} 다시 한 조작의 중심 칸(없으면 -1)
 */
export const redo = game => swap(game, game.future, game.history);

/**
 * from의 마지막 조작을 판에 적용하고, 적용하기 전 상태를 to에 쌓는다(되돌리기·다시 하기가 같은 모양).
 * 같은 칸의 숫자·메모와 색은 서로 독립적으로 맞바꾼다.
 * @param {Game} game
 * @param {Change[][]} from
 * @param {Change[][]} to
 */
const swap = (game, from, to) => {
  const last = from.pop();
  if (!last) return -1;
  to.push(
    last.map(change => {
      if (change.length === 2) {
        const [i, previous] = change;
        const color = game.colors[i];
        game.colors[i] = previous;
        return [i, color];
      }
      const [i, digit, notes, defined] = change;
      /** @type {Change} */
      const current = [i, game.board[i], game.notes[i], game.noteDefined[i]];
      game.board[i] = digit;
      game.notes[i] = notes;
      game.noteDefined[i] = defined;
      return current;
    })
  );
  return last[0][0];
};

/** 판 한 벌의 복사본(Game도 그대로 받는다) @param {Checkpoint} from @returns {Checkpoint} */
const snapshotOf = from => ({
  board: [...from.board],
  notes: [...from.notes],
  noteDefined: [...from.noteDefined],
  colors: [...from.colors],
});

/** 담아 둔 판과 지금 판의 차이(되돌리기 기록의 모양) @param {Game} game @param {Checkpoint} from @returns {Change[]} */
const changesFrom = (game, from) => {
  /** @type {Change[]} */
  const changes = [];
  for (let i = 0; i < CELLS; i++) {
    if (
      game.board[i] !== from.board[i] ||
      game.notes[i] !== from.notes[i] ||
      game.noteDefined[i] !== from.noteDefined[i]
    )
      changes.push([i, game.board[i], game.notes[i], game.noteDefined[i]]);
    if (game.colors[i] !== from.colors[i]) changes.push([i, game.colors[i]]);
  }
  return changes;
};

/** 담아 둔 판으로 돌아간다(한 조작) @param {Game} game @param {Checkpoint} to @returns {boolean} 바뀌었는가 */
const returnTo = (game, to) => {
  const changes = changesFrom(game, to);
  if (!changes.length) return false;
  Object.assign(game, snapshotOf(to));
  commit(game, changes);
  return true;
};

/** @param {Game} game */
export const saveCheckpoint = game => {
  game.checkpoint = snapshotOf(game);
};

/** 체크포인트 복원은 한 조작이다. 시간·실수·힌트 횟수는 계속 누적한다. @param {Game} game */
export const restoreCheckpoint = game => (game.checkpoint ? returnTo(game, game.checkpoint) : false);

// ---- 가설(설계 8-04의 단일 분기) ----
// 시작할 때의 판만 기준점으로 담아 두고, 무엇이 가설인가는 늘 지금 판과 견주어 구한다 → 되돌리기·다시 하기·체크포인트는 그대로다.

/**
 * 가설을 시작한다: 지금 숫자·메모·색이 기준점이다. 해법 연습 판이거나 이미 가설 중이면 아무것도 하지 않는다
 * @param {Game} game @returns {boolean} 시작했는가
 */
export const startHypothesis = game => {
  if (game.practice || game.hypothesis) return false;
  game.hypothesis = snapshotOf(game);
  return true;
};

/** 가설을 끝내고 판은 그대로 둔다(확정·완료) @param {Game} game */
export const endHypothesis = game => {
  delete game.hypothesis;
};

/**
 * 가설을 버린다: 기준점으로 되돌리고(한 조작 — 되돌리기 한 번이면 가설에서 넣은 것이 돌아온다) 끝낸다. 시간·실수·힌트 횟수는 그대로
 * @param {Game} game @returns {boolean} 판이 바뀌었는가
 */
export const discardHypothesis = game => {
  const base = game.hypothesis;
  if (!base) return false;
  endHypothesis(game);
  return returnTo(game, base);
};

/** 가설 중에 기준점과 달라진 것이 있는가(숫자·메모·색) @param {Game} game */
export const hypothesisChanged = game => Boolean(game.hypothesis && changesFrom(game, game.hypothesis).length);

/**
 * 가설로 보일 칸: 숫자가 기준점과 다르거나, 빈칸의 메모가 기준점과 다른 칸. 숫자 밑에 숨은 메모와 색칠만 다른 칸은 세지 않는다
 * @param {Game} game @returns {Set<number>} 가설 중이 아니면 빈 집합
 */
export const hypothesisCells = game => {
  const base = game.hypothesis;
  if (!base) return new Set();
  return new Set(
    game.board.flatMap((d, i) =>
      d !== base.board[i] || (!d && (game.notes[i] !== base.notes[i] || game.noteDefined[i] !== base.noteDefined[i]))
        ? [i]
        : []
    )
  );
};

/** @param {Game} game */
export const isComplete = game => isSolved(game.board);

/** @param {Game} game */
export const emptyCount = game => game.board.filter(d => d === 0).length;

/** 처음 빈칸 수(주어진 숫자를 뺀 칸). 진행률의 분모 @param {Game} game */
export const blankCount = game => game.puzzle.filter(d => d === 0).length;

/**
 * 숫자·메모를 손댄 판인가. 색칠만 한 판은 아니다 — 판을 지울 때 연속 완료가 끊기는지 정한다
 * (색칠 조작의 칸 변화는 [칸, 색] 두 칸, 그 밖은 숫자·메모 변화)
 * @param {Game} game
 */
export const hasMoves = game =>
  [game.history, game.future].some(stack => stack.some(action => action.some(change => change.length !== 2)));

/** 손대지 않았어도 이만큼(ms) 들여다본 판은 보관한다(설계 §4-2의 임시 기본값) */
export const KEEP_ELAPSED_MS = 30_000;

/**
 * 진행 흔적이 있는 판인가: 받은 링크를 바로 열지, 처음부터 다시 하기 전에 확인할지 정한다(설계 §4-2). 보관 여부는 worthKeeping.
 * 되돌리기 기록·색칠·체크포인트·가설, 힌트를 본 판, 30초 이상 들여다본 판, 기록이 없어도 판·메모가 처음과 다른 판(손상·정리된 기록 보호).
 * 연속 완료를 끊을지는 hasMoves가 따로 정한다(시간·힌트·색칠만으로는 끊지 않는다)
 * @param {Game} game
 */
export const hasProgress = game =>
  game.history.length > 0 ||
  game.future.length > 0 ||
  game.colors.some(Boolean) ||
  Boolean(game.checkpoint) ||
  Boolean(game.hypothesis) ||
  game.hints > 0 ||
  game.elapsed >= KEEP_ELAPSED_MS ||
  game.board.some((d, i) => d !== game.puzzle[i]) ||
  // 해법 연습은 시작 후보를 메모로 적고 시작한다 — 일반 판만 메모 작성 여부를 본다
  (!game.practice && game.noteDefined.some(Boolean));

/**
 * 다른 판을 열 때 보관함에 남길 판인가: 진행 흔적이 있거나, 흔적이 없어도 사용자가 고정했거나 직접 보관했거나(4-3)
 * 직접 입력한 판(번호가 없어 버리면 다시 만들 수 없다). 그 밖의 손대지 않은 번호·일일 판은 쌓지 않는다
 * @param {Game} game
 */
export const worthKeeping = game => hasProgress(game) || game.custom || Boolean(game.pinned) || Boolean(game.kept);

/**
 * 숫자마다 판에 놓인 칸(주어진 칸 포함, 맞고 틀림은 따지지 않는다). 숫자 현황 줄이 쓴다.
 * @param {Game} game
 * @returns {number[][]} [d] = 숫자 d가 놓인 칸 번호들(0번은 비어 있다)
 */
export const digitCells = game => {
  /** @type {number[][]} */
  const out = Array.from({ length: 10 }, () => []);
  game.board.forEach((d, i) => {
    if (d) out[d].push(i);
  });
  return out;
};

/**
 * 실수로 표시할 칸
 * @param {Game} game
 * @param {MistakeMode} mode
 * @returns {Set<number>}
 */
export const errorCells = (game, mode) => {
  if (mode === "off") return new Set();
  if (mode === "wrong") {
    const out = new Set();
    game.board.forEach((d, i) => {
      if (d && game.puzzle[i] === 0 && d !== game.solution[i]) out.add(i);
    });
    return out;
  }
  // 겹치는 숫자: 주어진 칸은 틀릴 수 없으므로 내가 넣은 칸만 표시한다
  return new Set([...conflicts(game.board)].filter(i => game.puzzle[i] === 0));
};

/** 판 한 벌의 저장 모양(체크포인트·가설 기준점) @param {Checkpoint} snapshot */
const serializeSnapshot = snapshot => ({ ...snapshot, noteDefined: snapshot.noteDefined.join("") });

/**
 * 저장용 객체. 퍼즐을 함께 저장한다 → 복원할 때 다시 만들지 않는다(정답은 백트래킹으로 바로 구한다)
 * @param {Game} game
 */
export const serializeGame = game => ({
  v: 4,
  seed: game.seed,
  difficulty: game.difficulty,
  puzzle: game.puzzle.join(""),
  rating: game.rating,
  board: game.board.join(""),
  notes: game.notes.slice(),
  noteDefined: game.noteDefined.join(""),
  history: game.history,
  future: game.future,
  elapsed: Math.round(game.elapsed),
  mistakes: game.mistakes,
  hints: game.hints,
  daily: game.daily,
  colors: game.colors.join(""),
  custom: game.custom,
  ...(game.checkpoint ? { checkpoint: serializeSnapshot(game.checkpoint) } : {}),
  ...(game.hypothesis ? { hypothesis: serializeSnapshot(game.hypothesis) } : {}),
  ...(game.practice ? { practice: game.practice } : {}),
  ...(game.practiceCandidates ? { practiceCandidates: game.practiceCandidates.slice() } : {}),
  ...(game.attemptId ? { attemptId: game.attemptId } : {}),
  ...(game.view ? { view: { ...game.view, selection: game.view.selection.slice() } } : {}),
  ...(game.lastPlayedAt ? { lastPlayedAt: game.lastPlayedAt } : {}),
  ...(game.pinned ? { pinned: true } : {}),
  ...(game.kept ? { kept: true } : {}),
});

const VIEW_MODES = /** @type {const} */ (["value", "note", "color"]);
/** @param {unknown} n @param {number} max */
const intIn = (n, max) =>
  Number.isInteger(n) && /** @type {number} */ (n) >= 0 && /** @type {number} */ (n) <= max
    ? /** @type {number} */ (n)
    : 0;

/**
 * 저장된 탐색 맥락을 읽는다. 모양이 틀린 부분은 기본값으로 바꾸고(판을 막지 않는다), 모르는 필드는 버린다.
 * 기준 셀은 선택 안에 넣고, 기준 셀이 없으면 마지막으로 고른 칸으로 한다. 고른 칸이 없으면 null(처음처럼 첫 빈칸)
 * @param {unknown} raw
 * @returns {PlayView | null}
 */
export const normalizeView = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  /** @type {number[]} */
  const cells = Array.isArray(r.selection) ? r.selection.filter(validCell) : [];
  const selection = [...new Set(cells)];
  let head = typeof r.head === "number" && validCell(r.head) ? r.head : -1;
  if (head >= 0 && !selection.includes(head)) selection.push(head);
  if (head < 0) head = selection.at(-1) ?? -1;
  if (head < 0) return null;
  return {
    head,
    selection,
    mode: VIEW_MODES.find(m => m === r.mode) ?? "value",
    multi: r.multi === true,
    digitFocus: intIn(r.digitFocus, 9),
    strip: r.strip === true,
    candidateMask: intIn(r.candidateMask, ALL_NOTES),
    ...(r.candidateMap === true ? { candidateMap: /** @type {const} */ (true) } : {}),
    activeColor: intIn(r.activeColor, COLORS),
    activeDigit: intIn(r.activeDigit, 9),
  };
};

/** @param {unknown} n */
const isDigit = n => Number.isInteger(n) && /** @type {number} */ (n) >= 0 && /** @type {number} */ (n) <= 9;
/** @param {unknown} n */
const isMask = n => Number.isInteger(n) && /** @type {number} */ (n) >= 0 && /** @type {number} */ (n) <= ALL_NOTES;
/** @param {number} n */
const isColor = n => Number.isInteger(n) && n >= 0 && n <= COLORS;

/**
 * 저장된 해법 횟수: { id: 양의 정수 }만 남긴다. 없거나 모양이 틀리면 null
 * @param {unknown} raw
 * @returns {Record<string, number> | null}
 */
const techniqueCounts = raw => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw).filter(
    ([id, n]) => /^[a-z0-9-]{1,40}$/.test(id) && Number.isInteger(n) && n > 0 && n < 1000
  );
  return entries.length ? Object.fromEntries(entries) : null;
};

/**
 * 저장된 난이도 평가(기록·이력·즐겨찾기·판 저장본이 같은 모양으로 읽는다). 점수가 없으면 null
 * @param {unknown} raw
 * @returns {Rating | null}
 */
export const normalizeRating = raw => {
  const r = /** @type {Record<string, any> | null} */ (raw && typeof raw === "object" ? raw : null);
  if (!r || !Number.isFinite(r.score)) return null;
  return {
    tier: Number(r.tier) || 0,
    score: r.score,
    hardest: typeof r.hardest === "string" ? r.hardest : null,
    hardCount: Number.isInteger(r.hardCount) && r.hardCount > 0 ? r.hardCount : null,
    counts: techniqueCounts(r.counts),
  };
};

/**
 * 연습 시작 시점에 보이는 후보에서 목표 해법을 찾는다(해법 연습이 아니거나 찾지 못하면 null).
 * 시작 후보는 practiceCandidates, 없으면 퍼즐에서 계산한 후보다
 * @param {Game} game
 */
export const practiceScene = game => {
  if (!game.practice || !Object.hasOwn(ALL_TECHNIQUE_BY_ID, game.practice)) return null;
  const grid = createGrid(game.puzzle);
  if (game.practiceCandidates) grid.cands = game.practiceCandidates;
  const step = ALL_TECHNIQUE_BY_ID[game.practice].find(grid);
  return step ? { step, cands: grid.cands } : null;
};

/**
 * 해법 연습이 시작할 때 메모로 적어 두는 후보: 후보 제거 연습이거나 정리된 시작 후보가 있는 연습. 아니면 null
 * @param {Game} game
 * @param {ReturnType<typeof practiceScene>} [scene]
 */
export const practiceStartNotes = (game, scene = practiceScene(game)) =>
  scene && (scene.step.eliminations.length || game.practiceCandidates) ? scene.cands : null;

/**
 * 같은 판을 처음부터 다시 푼다: 판·메모·색·되돌리기 기록·체크포인트·가설·탐색 맥락·시간·실수·힌트 수를 처음으로.
 * 일반 판은 모든 칸을 아직 메모하지 않은 칸으로, 해법 연습은 시작 후보 메모로 돌린다
 * @param {Game} game
 */
export const restartGame = game => {
  const start = practiceStartNotes(game);
  game.board = game.puzzle.slice();
  game.notes = start ? start.slice() : Array(CELLS).fill(0);
  game.noteDefined = game.puzzle.map(d => (start && !d ? 1 : 0));
  game.colors = Array(CELLS).fill(0);
  game.history = [];
  game.future = [];
  delete game.checkpoint;
  delete game.hypothesis;
  delete game.view;
  game.elapsed = 0;
  game.mistakes = 0;
  game.hints = 0;
};

/**
 * 실수 제한에 걸렸는가(limit 0은 제한 없음)
 * @param {Game} game
 * @param {number} limit
 */
export const outOfMistakes = (game, limit) => limit > 0 && game.mistakes >= limit;

/**
 * 지금 이 판에 걸리는 실수 제한. 이미 그만큼 틀린 판(풀이 도중에 제한을 켰거나 낮췄다)에는 걸리지 않는다(0).
 * 조작 전에 읽어 두고 조작 뒤 outOfMistakes와 견주면 이번 조작으로 새로 닿았을 때만 끝난다
 * @param {Game} game
 * @param {number} limit 설정의 실수 제한
 */
export const activeMistakeLimit = (game, limit) => (outOfMistakes(game, limit) ? 0 : limit);

/** @param {unknown} s @returns {number[] | null} 81자 0/1 문자열 → 배열 */
const definedFlags = s => (typeof s === "string" && /^[01]{81}$/.test(s) ? [...s].map(Number) : null);

/**
 * 저장한 판을 복원한다. 모양이 맞지 않거나, 퍼즐의 해가 하나가 아니거나, 판이 퍼즐과 어긋나면 null.
 * v4와 예전 v3을 읽는다. v3은 메모가 0이 아닌 칸만 직접 정한 칸으로 본다(0은 아직 메모하지 않은 칸 — 자동 정리로
 * 사라진 후보를 추측해 되살리지 않는다). 시작 후보를 메모로 적는 해법 연습은 빈칸을 모두 직접 정한 칸으로 본다.
 * 되돌리기 기록·체크포인트도 같은 기준으로 옮긴다. 모르는 버전(미래 저장본)은 열지 않는다.
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Game | null}
 */
export const restoreGame = (raw, difficulties) => {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if ((r.v !== 3 && r.v !== 4) || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > MAX_SEED) return null;
  if (!difficulties.includes(r.difficulty) || typeof r.board !== "string" || !/^[0-9]{81}$/.test(r.board)) return null;
  // 저장된 퍼즐: 해가 하나뿐인지 확인하고 정답을 구한다
  if (typeof r.puzzle !== "string" || !/^[0-9]{81}$/.test(r.puzzle)) return null;
  const puzzle = [...r.puzzle].map(Number);
  const solved = solve(puzzle, { limit: 2 });
  if (solved.count !== 1 || !solved.solution) return null;
  const practice = typeof r.practice === "string" ? r.practice : null;
  let practiceCandidates = null;
  if (practice && r.practiceCandidates !== undefined) {
    const masks = r.practiceCandidates;
    if (
      !Array.isArray(masks) ||
      masks.length !== CELLS ||
      !masks.every((mask, cell) => isMask(mask) && (puzzle[cell] ? mask === 0 : mask & bit(solved.solution[cell])))
    )
      return null;
    practiceCandidates = masks.slice();
  }
  const rating = normalizeRating(r.rating);
  const game = createGame(r.seed, r.difficulty, {
    puzzle,
    solution: solved.solution,
    rating,
    daily: r.daily,
    custom: r.custom === true,
    practice,
    practiceCandidates,
  });
  const board = [...r.board].map(Number);
  // 주어진 칸은 그대로여야 한다
  if (game.puzzle.some((d, i) => d !== 0 && board[i] !== d)) return null;
  game.board = board;
  const legacy = r.v === 3;
  // v3의 해법 연습: 시작 후보를 메모로 적는 연습이면 빈칸이 늘 직접 정한 칸이었다(지운 칸 = 일부러 비운 칸)
  const practiceStart = legacy && practice !== null && practiceStartNotes(game) !== null;
  /** v3 메모 하나의 작성 여부 @param {number} mask @param {number} cell */
  const legacyDefined = (mask, cell) => (puzzle[cell] ? 0 : practiceStart || mask ? 1 : 0);
  /**
   * 메모·작성 여부 한 벌: 주어진 칸은 둘 다 0, 작성하지 않은 칸의 메모는 0(어긋나면 작성한 칸으로 — 메모를 버리지 않는다)
   * @param {unknown} masks @param {unknown} flags @returns {{ notes: number[], noteDefined: number[] } | null}
   */
  const noteSet = (masks, flags) => {
    if (!Array.isArray(masks) || masks.length !== CELLS || !masks.every(isMask)) return null;
    const notes = masks.map((mask, i) => (puzzle[i] ? 0 : mask));
    const defined = (legacy ? null : definedFlags(flags)) ?? notes.map(legacyDefined);
    return { notes, noteDefined: defined.map((d, i) => (puzzle[i] ? 0 : d || notes[i] ? 1 : 0)) };
  };
  const current = noteSet(r.notes, r.noteDefined);
  if (current) Object.assign(game, current);
  /** @typedef {Change | [number, number, number]} StoredChange v3 저장본의 숫자·메모 원소는 작성 여부가 없는 3칸 */
  /** @param {unknown} c @returns {c is StoredChange} */
  const validChange = c =>
    Array.isArray(c) &&
    (c.length === 2
      ? validCell(c[0]) && isColor(c[1])
      : c.length === (legacy ? 3 : 4) &&
        editable(game, c[0]) &&
        isDigit(c[1]) &&
        isMask(c[2]) &&
        (legacy || ((c[3] === 1 || c[3] === 0) && (c[3] === 1 || c[2] === 0))));
  /** @param {StoredChange} c @returns {Change} */
  const upgrade = c => (c.length === 3 ? [c[0], c[1], c[2], legacyDefined(c[2], c[0])] : [...c]);
  const steps = (/** @type {unknown} */ list) =>
    (Array.isArray(list) ? list : [])
      .filter(h => Array.isArray(h) && h.length > 0 && h.every(validChange))
      .map(h => h.map(upgrade));
  game.history = steps(r.history);
  game.future = steps(r.future);
  game.elapsed = Number.isFinite(r.elapsed) && r.elapsed > 0 ? r.elapsed : 0;
  game.mistakes = Number.isInteger(r.mistakes) && r.mistakes > 0 ? r.mistakes : 0;
  game.hints = Number.isInteger(r.hints) && r.hints > 0 ? r.hints : 0;
  if (typeof r.colors === "string" && new RegExp(`^[0-${COLORS}]{81}$`).test(r.colors))
    game.colors = [...r.colors].map(Number);
  /** 체크포인트·가설 기준점: 모양이 틀리면 그것만 버린다(판은 그대로 연다) @param {any} raw @returns {Checkpoint | null} */
  const snapshot = raw => {
    const marks = raw && noteSet(raw.notes, raw.noteDefined);
    const valid =
      marks &&
      Array.isArray(raw.board) &&
      raw.board.length === CELLS &&
      raw.board.every(
        (/** @type {unknown} */ d, /** @type {number} */ i) => isDigit(d) && (!puzzle[i] || d === puzzle[i])
      ) &&
      raw.notes.every((/** @type {number} */ mask, /** @type {number} */ i) => !puzzle[i] || mask === 0) &&
      Array.isArray(raw.colors) &&
      raw.colors.length === CELLS &&
      raw.colors.every(isColor);
    return valid ? { board: [...raw.board], ...marks, colors: [...raw.colors] } : null;
  };
  const checkpoint = snapshot(r.checkpoint);
  if (checkpoint) game.checkpoint = checkpoint;
  const hypothesis = practice ? null : snapshot(r.hypothesis);
  if (hypothesis) game.hypothesis = hypothesis;
  if (typeof r.attemptId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(r.attemptId)) game.attemptId = r.attemptId;
  const view = normalizeView(r.view);
  if (view) game.view = view;
  if (Number.isFinite(r.lastPlayedAt) && r.lastPlayedAt > 0) game.lastPlayedAt = Math.round(r.lastPlayedAt);
  if (r.pinned === true) game.pinned = true;
  if (r.kept === true) game.kept = true;
  return game;
};

/**
 * restoreGame이 모양이 틀려 버린 부분(메모·작성 여부·되돌리기 기록·체크포인트·가설·색·시도 ID). 다 읽었으면 빈 목록.
 * 판은 읽을 수 있는 부분으로 이어지지만, 저장 계층은 원문을 덮어쓰기 전에 따로 남긴다(DC-08).
 * 탐색 맥락(view)은 세지 않는다 — 진행이 아니라 화면 상태라, 틀린 부분은 기본값으로 이어 간다(S05)
 * @param {unknown} raw restoreGame에 준 값
 * @param {Game} game restoreGame이 돌려준 판
 * @returns {string[]}
 */
export const restoreDropped = (raw, game) => {
  const r = /** @type {Record<string, any>} */ (raw);
  const masks = (/** @type {unknown} */ m) => Array.isArray(m) && m.length === CELLS && m.every(isMask);
  /** @type {string[]} */
  const out = [];
  if (!masks(r.notes)) out.push("notes");
  if (r.v === 4 && !definedFlags(r.noteDefined)) out.push("noteDefined");
  for (const key of /** @type {const} */ (["history", "future"]))
    if (r[key] !== undefined && (!Array.isArray(r[key]) || r[key].length !== game[key].length)) out.push(key);
  if (r.checkpoint != null && !game.checkpoint) out.push("checkpoint");
  if (r.hypothesis != null && !game.hypothesis) out.push("hypothesis");
  if (r.colors !== undefined && !(typeof r.colors === "string" && game.colors.join("") === r.colors))
    out.push("colors");
  if (r.attemptId !== undefined && r.attemptId !== game.attemptId) out.push("attemptId");
  return out;
};
