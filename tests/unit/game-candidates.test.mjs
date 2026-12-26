// 후보 투영(js/core/game-candidates.js)의 경계 회귀(AICO-08B): 해법 연습의 후보 마스크, 반환 배열의 별칭, 입력 불변,
// game.js 재노출의 함수 동일성. 투영 결과의 뜻(메모 의도·작성 여부·보이는 설정)은 candidates.test.mjs(N01~N25)가 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as gameModule from "../../js/core/game.js";
import * as candidatesModule from "../../js/core/game-candidates.js";
import { createPractice } from "../../js/core/practice.js";

const { createGame } = gameModule;
const { displayedNotes, legalCandidates, logicalCandidates, noteDigits, noteRevision } = candidatesModule;

const VIEWS = [{}, { autoClear: false }, { autoCandidates: true }, { autoClear: false, autoCandidates: true }];

/** 행·열·상자에 없는 숫자의 비트(제품의 격자 계산과 따로 센다) @param {number[]} board @param {number} cell */
const freeByBoard = (board, cell) => {
  if (board[cell]) return 0;
  const [row, col] = [Math.floor(cell / 9), cell % 9];
  let mask = 0b111111111;
  board.forEach((d, i) => {
    const [r, c] = [Math.floor(i / 9), i % 9];
    const peer =
      r === row ||
      c === col ||
      (Math.floor(r / 3) === Math.floor(row / 3) && Math.floor(c / 3) === Math.floor(col / 3));
    if (d && peer) mask &= ~(1 << (d - 1));
  });
  return mask;
};

test("해법 연습의 가능한 후보는 시작 후보 마스크보다 넓어지지 않는다(마스크가 판보다 좁은 연습)", () => {
  for (const id of ["naked-pair", "xy-wing", "forcing-net"]) {
    const game = createPractice(id, 0);
    assert.ok(game?.practiceCandidates, id);
    const start = game.practiceCandidates;
    const free = game.board.map((_, c) => freeByBoard(game.board, c));
    assert.ok(
      free.some((mask, c) => mask & ~start[c]),
      `${id}: 마스크가 판의 후보보다 좁은 칸이 있어야 이 시험이 마스크를 가린다`
    );
    assert.deepEqual(
      legalCandidates(game),
      free.map((mask, c) => mask & start[c]),
      id
    );
  }
});

/** 직접 적은 메모에 불가능한 숫자를 남기고 비운 칸도 둔다 — 입력을 제자리에서 고치는 변이가 드러나게 */
const boards = () => {
  const plain = createGame(4242, "intro");
  const [full, emptied] = plain.puzzle.flatMap((d, i) => (d ? [] : [i]));
  plain.notes[full] = 0b111111111;
  plain.noteDefined[full] = plain.noteDefined[emptied] = 1;
  const practice = createPractice("xy-wing", 0);
  assert.ok(practice);
  return /** @type {const} */ ([
    ["번호 판", plain],
    ["연습 판", practice],
  ]);
};

test("후보 투영은 Game과 넘긴 legal을 바꾸지 않고, 매번 입력과 겹치지 않는 새 배열을 준다", () => {
  for (const [name, game] of boards()) {
    const before = structuredClone(game);
    const legal = legalCandidates(game);
    const legalBefore = [...legal];
    const owned = [
      game.board,
      game.puzzle,
      game.solution,
      game.notes,
      game.noteDefined,
      game.practiceCandidates,
      legal,
    ];
    /** @type {[string, () => number[]][]} */
    const calls = [
      ["legalCandidates", () => legalCandidates(game)],
      ["logicalCandidates", () => logicalCandidates(game)],
      ["logicalCandidates(legal)", () => logicalCandidates(game, legal)],
      ...VIEWS.flatMap(view => [
        /** @type {[string, () => number[]]} */ ([
          `displayedNotes ${JSON.stringify(view)}`,
          () => displayedNotes(game, view),
        ]),
        /** @type {[string, () => number[]]} */ ([
          `displayedNotes ${JSON.stringify(view)} (legal)`,
          () => displayedNotes(game, view, legal),
        ]),
      ]),
      ["noteDigits", () => noteDigits(0b101)],
    ];
    for (const [call, run] of calls) {
      const first = run();
      const expected = [...first];
      assert.ok(!owned.includes(first), `${name} ${call}: 입력 배열의 별칭`);
      assert.notEqual(run(), first, `${name} ${call}: 앞 호출과 같은 배열`);
      first.fill(-1);
      assert.deepEqual(run(), expected, `${name} ${call}: 받은 배열을 고치면 다음 결과가 달라진다`);
    }
    noteRevision(game);
    assert.deepEqual(game, before, `${name}: Game이 바뀌었다`);
    assert.deepEqual(legal, legalBefore, `${name}: 넘긴 legal이 바뀌었다`);
  }
});

test("game.js는 후보 투영을 같은 함수 객체로 다시 내보낸다", () => {
  const names = ["displayedNotes", "legalCandidates", "logicalCandidates", "noteDigits", "noteRevision"];
  assert.deepEqual(Object.keys(candidatesModule).sort(), names);
  for (const name of names) assert.equal(Reflect.get(gameModule, name), Reflect.get(candidatesModule, name), name);
});
