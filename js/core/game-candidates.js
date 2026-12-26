// 후보 투영: 지금 판·메모 의도에서 화면에 보일 메모와 힌트가 쓰는 후보를 계산한다(DOM 없는 순수 JS, Game을 바꾸지 않는다).
// 공개 경로는 game.js도 그대로다(같은 함수를 다시 내보낸다). 후보 메모의 뜻은 game.js 머리 주석을 본다.
import { bit, createGrid } from "./logic/grid.js";

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./game.js").NoteView} NoteView */

/**
 * 메모 비트를 숫자 목록으로
 * @param {number} mask
 * @returns {number[]}
 */
export const noteDigits = mask => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => mask & bit(d));

/**
 * 지금 판에서 칸마다 가능한 후보: 같은 행·열·상자에 놓인 숫자를 뺀다(채운 칸은 0).
 * 해법 연습은 시작 후보와도 겹치는 것만 — 연습 기준보다 넓어지지 않는다. 정답은 보지 않는다.
 * @param {Game} game
 * @returns {number[]}
 */
export const legalCandidates = game => {
  const { cands } = createGrid(game.board);
  return game.practiceCandidates
    ? cands.map((mask, c) => mask & /** @type {number[]} */ (game.practiceCandidates)[c])
    : cands;
};

/**
 * 화면에 보일 메모: 직접 정한 칸은 메모 의도(자동 정리가 켜져 있으면 불가능한 것은 가린다),
 * 아직 정하지 않은 칸은 자동 후보 보기가 켜져 있을 때만 가능한 후보
 * @param {Game} game
 * @param {NoteView} [view]
 * @param {number[]} [legal]
 * @returns {number[]}
 */
export const displayedNotes = (
  game,
  { autoClear = true, autoCandidates = false } = {},
  legal = legalCandidates(game)
) =>
  game.board.map((value, c) =>
    value
      ? 0
      : game.noteDefined[c]
        ? autoClear
          ? game.notes[c] & legal[c]
          : game.notes[c]
        : autoCandidates
          ? legal[c]
          : 0
  );

/**
 * 힌트가 풀이 가정으로 쓰는 후보: 직접 정한 칸은 가능한 후보 ∩ 메모 의도(비운 칸은 빈 집합), 정하지 않은 칸은 가능한 후보.
 * 보이는 설정(자동 정리·자동 후보)과 무관하다
 * @param {Game} game
 * @param {number[]} [legal]
 * @returns {number[]}
 */
export const logicalCandidates = (game, legal = legalCandidates(game)) =>
  game.board.map((value, c) => (value ? 0 : game.noteDefined[c] ? legal[c] & game.notes[c] : legal[c]));

/**
 * 판의 논리 상태(숫자·메모 의도) 열쇠: 힌트를 찾은 뒤 판이 바뀌었는지, 같은 판에서 힌트를 다시 봤는지 가린다.
 * 선택·색칠·보이는 설정은 넣지 않는다
 * @param {Game} game
 */
export const noteRevision = game => `${game.board.join("")}|${game.notes.join(",")}|${game.noteDefined.join("")}`;
