// 한 판의 상태: 퍼즐·정답·지금 판·후보 메모·되돌리기 기록·흐른 시간. DOM 없는 순수 JS(저장·복원·테스트가 쉽도록).
import { CELLS, PEERS, conflicts, isSolved, solve } from "./sudoku.js";
import { generatePuzzle } from "./generator.js";
import { isDailyKey } from "./daily.js";

/** @typedef {import("./generator.js").Level} Difficulty */
/**
 * @typedef {{ tier: number, score: number, hardest: string | null, hardCount?: number | null, counts?: Record<string, number> | null }} Rating
 *   hardCount: 가장 어려운 등급의 해법이 필요한 횟수 · counts: 해법 id마다 쓴 횟수(결과 카드의 풀이 요약). 예전 저장본에는 없다
 */
/** @typedef {"conflicts" | "wrong" | "off"} MistakeMode 실수 표시: 겹치는 숫자 · 정답과 다른 숫자 · 표시 안 함 */
/** @typedef {[number, number, number] | [number, number]} Change [칸, 이전 숫자, 이전 메모] 또는 [칸, 이전 색] */

/**
 * @typedef {{
 *   seed: number,
 *   difficulty: Difficulty,
 *   rating: Rating | null,
 *   puzzle: number[],
 *   solution: number[],
 *   board: number[],
 *   notes: number[],
 *   history: Change[][],
 *   future: Change[][],
 *   elapsed: number,
 *   mistakes: number,
 *   hints: number,
 *   daily: string | null,
 *   colors: number[],
 *   checkpoint?: { board: number[], notes: number[], colors: number[] },
 *   custom: boolean,
 *   practice: string | null,
 *   practiceCandidates: number[] | null,
 * }} Game
 *   rating: 생성기가 잰 난이도(가장 어려운 해법의 등급·점수)
 *   notes: 칸마다 후보 메모(비트 d-1이 켜져 있으면 숫자 d). 숫자가 있는 칸의 메모는 보이지 않을 뿐 남아 있다
 *   history: 한 번의 조작이 바꾼 칸들 — 되돌리기는 한 조작을 통째로 되돌린다
 *   future: 되돌린 조작들(다시 하기용, 마지막에 되돌린 것이 끝). 새 조작을 하면 비운다
 *   elapsed: 흐른 시간(ms). 화면이 멈춘 동안은 늘지 않는다
 *   mistakes: 정답과 다른 숫자를 넣은 횟수 · hints: 힌트를 본 횟수
 *   daily: 오늘의 퍼즐이면 그 날짜("YYYY-MM-DD"), 아니면 null
 *   custom: 직접 입력한 퍼즐인가(번호로 만든 판이 아니다 — 기록에 넣지 않는다)
 *   practice: 해법 연습이면 해법 id, 아니면 null
 *   practiceCandidates: 이전 풀이로 정리된 연습 시작 후보. 일반 후보로 시작하면 null
 *   colors: 칸마다 색칠(0 없음, 1~COLORS)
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
 * 메모 비트를 숫자 목록으로
 * @param {number} mask
 * @returns {number[]}
 */
export const noteDigits = mask => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => mask & bit(d));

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

/** 바꾸기 전 상태를 담는다(같은 칸은 한 번만) */
const recorder = (/** @type {Game} */ game) => {
  /** @type {Change[]} */
  const changes = [];
  const touch = (/** @type {number} */ i) => {
    if (!changes.some(c => c[0] === i)) changes.push([i, game.board[i], game.notes[i]]);
  };
  return { changes, touch };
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
 * 숫자를 넣으면 autoClear일 때 같은 줄·칸·상자의 메모에서 그 숫자를 지운다(같은 조작으로 되돌린다).
 * 지우기는 숫자가 있으면 숫자를, 없으면 그 칸의 메모를 지운다.
 * erase: 숫자를 넣으면서 함께 지울 메모 후보 [칸, 숫자](다음 숫자 힌트가 앞 단계에서 지운 후보). 메모에 있는 것만 지운다.
 * @param {Game} game
 * @param {number} index
 * @param {number} value
 * @param {{ autoClear?: boolean, erase?: Array<[number, number]> }} [options]
 * @returns {boolean} 바뀌었는가
 */
export const place = (game, index, value, { autoClear = true, erase = [] } = {}) => {
  if (!editable(game, index) || !Number.isInteger(value) || value < 0 || value > 9) return false;
  const { changes, touch } = recorder(game);
  if (value === 0) {
    if (game.board[index] !== 0) {
      touch(index);
      game.board[index] = 0;
    } else if (game.notes[index] !== 0) {
      touch(index);
      game.notes[index] = 0;
    }
  } else if (game.board[index] !== value) {
    touch(index);
    game.board[index] = value;
    if (value !== game.solution[index]) game.mistakes += 1;
    if (autoClear)
      for (const p of PEERS[index]) {
        if (game.board[p] === 0 && game.notes[p] & bit(value)) {
          touch(p);
          game.notes[p] &= ~bit(value);
        }
      }
    for (const [c, d] of erase) {
      if (!editable(game, c) || (c !== index && game.board[c] !== 0) || !(game.notes[c] & bit(d))) continue;
      touch(c);
      game.notes[c] &= ~bit(d);
    }
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 빈칸의 후보 메모에서 숫자 하나를 켜고 끈다. 숫자가 들어 있는 칸에는 메모하지 않는다.
 * @param {Game} game
 * @param {number} index
 * @param {number} digit 1~9
 * @returns {boolean} 바뀌었는가
 */
export const toggleNote = (game, index, digit) => {
  if (!editable(game, index) || game.board[index] !== 0 || !Number.isInteger(digit) || digit < 1 || digit > 9)
    return false;
  commit(game, [[index, game.board[index], game.notes[index]]]);
  game.notes[index] ^= bit(digit);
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
 * 여러 칸의 후보 메모를 한 번에 켜거나 끈다(되돌리기 한 번으로 통째로 되돌린다).
 * 기준 셀(head)에 그 후보가 있으면 선택한 빈칸 전체에서 지우고, 없으면 전체에 넣는다.
 * 기준 셀이 주어진 칸이거나 숫자가 들어 있으면, 선택한 빈칸이 모두 그 후보를 가졌을 때만 지운다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} digit 1~9
 * @param {number} [head]
 * @returns {boolean} 바뀌었는가
 */
export const toggleNotes = (game, cells, digit, head = -1) => {
  if (!Number.isInteger(digit) || digit < 1 || digit > 9) return false;
  const targets = orderedSelection(cells, head).filter(c => editable(game, c) && game.board[c] === 0);
  if (!targets.length) return false;
  const mask = bit(digit);
  const headValid = editable(game, head) && game.board[head] === 0 && targets.includes(head);
  const remove = headValid ? Boolean(game.notes[head] & mask) : targets.every(c => Boolean(game.notes[c] & mask));
  const { changes, touch } = recorder(game);
  for (const c of targets) {
    const next = remove ? game.notes[c] & ~mask : game.notes[c] | mask;
    if (next === game.notes[c]) continue;
    touch(c);
    game.notes[c] = next;
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 여러 칸을 한 번에 지운다(되돌리기 한 번으로 통째로 되돌린다).
 * 기본은 숫자가 있으면 숫자를, 없으면 메모를 지운다. 메모 모드에서는 빈칸의 메모만 지운다.
 * @param {Game} game
 * @param {Iterable<number>} cells
 * @param {number} [head]
 * @param {{ notesOnly?: boolean }} [options]
 * @returns {boolean} 바뀌었는가
 */
export const clearCells = (game, cells, head = -1, { notesOnly = false } = {}) => {
  const { changes, touch } = recorder(game);
  for (const c of orderedSelection(cells, head)) {
    if (!editable(game, c)) continue;
    if (game.board[c] !== 0) {
      if (notesOnly) continue;
      touch(c);
      game.board[c] = 0;
    } else if (game.notes[c] !== 0) {
      touch(c);
      game.notes[c] = 0;
    }
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 힌트의 한 단계를 판에 적용한다(되돌리기 한 번으로 통째로 되돌린다).
 * 후보 제거는 메모에서 지운다 — 메모가 없던 칸은 힌트가 본 후보(cands)로 메모를 채운 뒤 지운다.
 * 확정은 숫자를 넣고 자동 정리가 켜져 있을 때 이웃 메모도 정리한다.
 * @param {Game} game
 * @param {{ placements: Array<[number, number]>, eliminations: Array<[number, number]> }} step
 * @param {number[]} cands 힌트가 본 후보(칸마다 비트)
 * @param {{ autoClear?: boolean }} [options]
 * @returns {boolean} 바뀌었는가
 */
export const applyHintStep = (game, step, cands, { autoClear = true } = {}) => {
  const { changes, touch } = recorder(game);
  for (const [c, d] of step.eliminations) {
    if (!editable(game, c) || game.board[c]) continue;
    const base = game.notes[c] || cands[c];
    const next = base & ~bit(d);
    if (next === game.notes[c]) continue;
    touch(c);
    game.notes[c] = next;
  }
  for (const [c, d] of step.placements) {
    if (!editable(game, c) || game.board[c] === d) continue;
    touch(c);
    game.board[c] = d;
    if (autoClear)
      for (const p of PEERS[c]) {
        if (game.board[p] === 0 && game.notes[p] & bit(d)) {
          touch(p);
          game.notes[p] &= ~bit(d);
        }
      }
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 후보 채우기: 빈칸마다 지금 판에서 가능한 후보를 메모로 적는다(되돌리기 한 번으로 되돌린다).
 * 메모가 있던 칸은 그 메모에서 이미 불가능해진 숫자만 지운다(내가 지운 후보는 되살리지 않는다).
 * @param {Game} game
 * @param {number[]} cands 판에서 계산한 후보(칸마다 비트)
 * @param {Iterable<number>} [cells] 채울 칸. 생략하면 판 전체
 * @returns {boolean} 바뀌었는가
 */
export const fillNotes = (game, cands, cells = game.board.keys()) => {
  const { changes, touch } = recorder(game);
  for (const c of new Set(cells)) {
    if (!editable(game, c) || game.board[c]) continue;
    const next = game.notes[c] ? game.notes[c] & cands[c] : cands[c];
    if (next === game.notes[c]) continue;
    touch(c);
    game.notes[c] = next;
  }
  if (!changes.length) return false;
  commit(game, changes);
  return true;
};

/**
 * 몇 칸의 메모를 주어진 후보로 바꾼다(잘못된 메모 고치기, 되돌리기 한 번으로 되돌린다)
 * @param {Game} game
 * @param {number[]} cells
 * @param {number[]} cands 판에서 계산한 후보(칸마다 비트)
 */
export const resetNotes = (game, cells, cands) => {
  const { changes, touch } = recorder(game);
  for (const c of cells) {
    if (!editable(game, c) || game.board[c] || game.notes[c] === cands[c]) continue;
    touch(c);
    game.notes[c] = cands[c];
  }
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
      const [i, previous, notes] = change;
      if (change.length === 2) {
        const color = game.colors[i];
        game.colors[i] = previous;
        return [i, color];
      }
      /** @type {Change} */
      const current = [i, game.board[i], game.notes[i]];
      game.board[i] = previous;
      game.notes[i] = notes;
      return current;
    })
  );
  return last[0][0];
};

/** @param {Game} game */
export const saveCheckpoint = game => {
  game.checkpoint = { board: [...game.board], notes: [...game.notes], colors: [...game.colors] };
};

/** 체크포인트 복원은 한 조작이다. 시간·실수·힌트 횟수는 계속 누적한다. @param {Game} game */
export const restoreCheckpoint = game => {
  const checkpoint = game.checkpoint;
  if (!checkpoint) return false;
  /** @type {Change[]} */
  const changes = [];
  for (let i = 0; i < CELLS; i++) {
    if (game.board[i] !== checkpoint.board[i] || game.notes[i] !== checkpoint.notes[i])
      changes.push([i, game.board[i], game.notes[i]]);
    if (game.colors[i] !== checkpoint.colors[i]) changes.push([i, game.colors[i]]);
  }
  if (!changes.length) return false;
  game.board = [...checkpoint.board];
  game.notes = [...checkpoint.notes];
  game.colors = [...checkpoint.colors];
  commit(game, changes);
  return true;
};

/** @param {Game} game */
export const isComplete = game => isSolved(game.board);

/** @param {Game} game */
export const emptyCount = game => game.board.filter(d => d === 0).length;

/** 처음 빈칸 수(주어진 숫자를 뺀 칸). 진행률의 분모 @param {Game} game */
export const blankCount = game => game.puzzle.filter(d => d === 0).length;

/**
 * 숫자·메모를 손댄 판인가. 색칠만 한 판은 아니다 — 판을 지울 때 연속 완료가 끊기는지 정한다
 * (색칠 조작의 칸 변화는 [칸, 색] 두 칸, 숫자·메모는 [칸, 숫자, 메모] 세 칸)
 * @param {Game} game
 */
export const hasMoves = game =>
  [game.history, game.future].some(stack => stack.some(action => action.some(change => change.length === 3)));

/**
 * 손댄 흔적이 있는 판인가(숫자·메모·색칠·체크포인트). 다른 판으로 바꿀 때 이 판을 보관할지,
 * 받은 링크를 바로 열지 정한다
 * @param {Game} game
 */
export const hasProgress = game =>
  game.history.length > 0 || game.future.length > 0 || game.colors.some(Boolean) || Boolean(game.checkpoint);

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

/**
 * 저장용 객체. 퍼즐을 함께 저장한다 → 복원할 때 다시 만들지 않는다(정답은 백트래킹으로 바로 구한다)
 * @param {Game} game
 */
export const serializeGame = game => ({
  v: 3,
  seed: game.seed,
  difficulty: game.difficulty,
  puzzle: game.puzzle.join(""),
  rating: game.rating,
  board: game.board.join(""),
  notes: game.notes.slice(),
  history: game.history,
  future: game.future,
  elapsed: Math.round(game.elapsed),
  mistakes: game.mistakes,
  hints: game.hints,
  daily: game.daily,
  colors: game.colors.join(""),
  custom: game.custom,
  ...(game.checkpoint ? { checkpoint: game.checkpoint } : {}),
  ...(game.practice ? { practice: game.practice } : {}),
  ...(game.practiceCandidates ? { practiceCandidates: game.practiceCandidates.slice() } : {}),
});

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
 * 같은 판을 처음부터 다시 푼다(실수 제한에 걸렸을 때): 판·메모·색·되돌리기 기록·시간·실수·힌트 수를 처음으로
 * @param {Game} game
 */
export const restartGame = game => {
  game.board = game.puzzle.slice();
  game.notes = Array(CELLS).fill(0);
  game.colors = Array(CELLS).fill(0);
  game.history = [];
  game.future = [];
  delete game.checkpoint;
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
 * 저장한 판을 복원한다. 모양이 맞지 않거나, 퍼즐의 해가 하나가 아니거나, 판이 퍼즐과 어긋나면 null.
 * @param {unknown} raw
 * @param {ReadonlyArray<string>} difficulties
 * @returns {Game | null}
 */
export const restoreGame = (raw, difficulties) => {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (r.v !== 3 || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > MAX_SEED) return null;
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
  const rating =
    r.rating && typeof r.rating === "object" && Number.isFinite(r.rating.score)
      ? {
          tier: Number(r.rating.tier) || 0,
          score: r.rating.score,
          hardest: typeof r.rating.hardest === "string" ? r.rating.hardest : null,
          hardCount: Number.isInteger(r.rating.hardCount) && r.rating.hardCount > 0 ? r.rating.hardCount : null,
          counts: techniqueCounts(r.rating.counts),
        }
      : null;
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
  if (Array.isArray(r.notes) && r.notes.length === CELLS && r.notes.every(isMask))
    game.notes = r.notes.map((n, i) => (game.puzzle[i] === 0 ? n : 0));
  /** @param {unknown} c @returns {c is Change} */
  const validChange = c =>
    Array.isArray(c) &&
    (c.length === 2
      ? validCell(c[0]) && isColor(c[1])
      : c.length === 3 && editable(game, c[0]) && isDigit(c[1]) && isMask(c[2]));
  const steps = (/** @type {unknown} */ list) =>
    (Array.isArray(list) ? list : [])
      .filter(h => Array.isArray(h) && h.length > 0 && h.every(validChange))
      .map(h => h.map((/** @type {Change} */ c) => /** @type {Change} */ ([...c])));
  game.history = steps(r.history);
  game.future = steps(r.future);
  game.elapsed = Number.isFinite(r.elapsed) && r.elapsed > 0 ? r.elapsed : 0;
  game.mistakes = Number.isInteger(r.mistakes) && r.mistakes > 0 ? r.mistakes : 0;
  game.hints = Number.isInteger(r.hints) && r.hints > 0 ? r.hints : 0;
  if (typeof r.colors === "string" && new RegExp(`^[0-${COLORS}]{81}$`).test(r.colors))
    game.colors = [...r.colors].map(Number);
  const snapshot = r.checkpoint;
  if (
    snapshot &&
    Array.isArray(snapshot.board) &&
    snapshot.board.length === CELLS &&
    snapshot.board.every((d, i) => isDigit(d) && (!puzzle[i] || d === puzzle[i])) &&
    Array.isArray(snapshot.notes) &&
    snapshot.notes.length === CELLS &&
    snapshot.notes.every((mask, i) => isMask(mask) && (!puzzle[i] || mask === 0)) &&
    Array.isArray(snapshot.colors) &&
    snapshot.colors.length === CELLS &&
    snapshot.colors.every(isColor)
  ) {
    game.checkpoint = { board: [...snapshot.board], notes: [...snapshot.notes], colors: [...snapshot.colors] };
  }
  return game;
};
