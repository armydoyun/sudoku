// 후보 투영 다섯 함수(noteDigits·legalCandidates·displayedNotes·logicalCandidates·noteRevision)의 동작 지문을 계산한다(AICO-08A).
// 읽기 전용 개발 도구: 런타임·빌드에 쓰이지 않고 아무것도 쓰지 않는다. 같은 입력이면 같은 출력이다(난수·시계 없음).
//
//   node tools/candidate-compare.mjs [루트]      # 루트(기본: 이 저장소)의 js/core/game.js를 읽어 지문을 출력
//
// 기준 워크트리와 후보 투영을 옮긴 복사본에서 각각 돌려 출력이 한 글자도 다르지 않아야 한다(재현 절차: docs/AICO_08_BASELINE.md §6).
// 입력은 고정이다: 대표 난이도 5단계의 번호 판(seed 4242) + 해법 연습 후보 마스크 판 + 직접 만든 명시 legal 인자. 모든 seed 조합을 더하지 않는다.
// 확인하는 것: 반환 값(칸마다 비트)의 해시 · 입력 Game 불변 · 반환 배열이 매번 새 배열이고 Game의 배열과 별칭이 아님 ·
// 옮겨진 모듈(js/core/game-candidates.js)이 있으면 game.js가 같은 함수 객체를 다시 내보내는가 · 힌트(logicalCandidates 소비처) 결과.
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import fs from "node:fs";

const root = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".."));
const load = async (/** @type {string} */ rel) => import(pathToFileURL(path.join(root, rel)).href);
const game = await load("js/core/game.js");
const { findHint } = await load("js/core/hint.js");
const { createPractice } = await load("js/core/practice.js");
const { LEVELS } = await load("js/core/difficulty.js");
const { noteDigits, legalCandidates, displayedNotes, logicalCandidates, noteRevision } = game;

const VIEWS = [{}, { autoClear: false }, { autoCandidates: true }, { autoClear: false, autoCandidates: true }];
const hash = (/** @type {unknown} */ v) =>
  crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
const out = [];
let failures = 0;
const line = (/** @type {string} */ s) => out.push(s);
const check = (/** @type {boolean} */ ok, /** @type {string} */ what) => {
  if (!ok) {
    failures++;
    line(`FAIL ${what}`);
  }
};

/** 결정적 조작열(난수 없이 칸·숫자 순회). 대상 칸은 실행 시점의 빈칸에서 고른다. 판을 바꾸는 쪽은 game.js의 기존 함수다 */
const script = (/** @type {import("../js/core/game.js").Game} */ g) => {
  /** @param {number} k 지금 숫자가 없는 편집 가능한 칸 중 k번째(순환) */
  const pick = k => {
    const open = [...g.board.keys()].filter(i => g.puzzle[i] === 0 && g.board[i] === 0);
    return open[(k * 7) % open.length];
  };
  /** @type {[string, () => unknown][]} */
  const steps = [["start", () => {}]];
  steps.push(["fillNotes", () => game.fillNotes(g)]);
  for (let k = 0; k < 6; k++) steps.push([`place#${k}`, () => game.place(g, pick(k), g.solution[pick(k)])]);
  for (let k = 6; k < 14; k++) steps.push([`toggleNote#${k}`, () => game.toggleNote(g, pick(k), 1 + (k % 9))]);
  for (let k = 14; k < 18; k++)
    steps.push([`clearNotes#${k}`, () => game.clearCells(g, [pick(k)], pick(k), { notesOnly: true })]);
  steps.push(["resetNotes", () => game.resetNotes(g, [pick(20), pick(21)])]);
  steps.push(["unsetNotes", () => game.unsetNotes(g, [pick(22)])]);
  steps.push(["toggleNote(unset)", () => game.toggleNote(g, pick(23), 5)]);
  steps.push(["undo", () => game.undo(g)]);
  steps.push(["undo", () => game.undo(g)]);
  steps.push(["redo", () => game.redo(g)]);
  return steps;
};

const snapshot = (/** @type {import("../js/core/game.js").Game} */ g) => JSON.stringify(g);

/** 한 판의 한 상태에서 다섯 함수를 모두 부르고 지문 한 줄을 만든다 */
const probe = (/** @type {import("../js/core/game.js").Game} */ g, /** @type {string} */ label) => {
  const before = snapshot(g);
  const legal = legalCandidates(g);
  const legal2 = legalCandidates(g);
  check(legal !== legal2, `${label}: legalCandidates가 같은 배열을 다시 돌려줌`);
  for (const arr of [g.board, g.notes, g.noteDefined, g.puzzle, g.solution, g.practiceCandidates ?? []])
    check(legal !== arr, `${label}: legalCandidates가 Game 배열과 별칭`);
  const shown = VIEWS.map(v => displayedNotes(g, v));
  const shownLegal = VIEWS.map(v => displayedNotes(g, v, legal));
  const shownDefault = displayedNotes(g);
  check(
    JSON.stringify(shown) === JSON.stringify(shownLegal),
    `${label}: 명시 legal(=legalCandidates)과 기본 인자 결과가 다름`
  );
  check(JSON.stringify(shownDefault) === JSON.stringify(shown[0]), `${label}: displayedNotes 기본 view가 {}와 다름`);
  const logical = logicalCandidates(g);
  check(
    JSON.stringify(logical) === JSON.stringify(logicalCandidates(g, legal)),
    `${label}: 명시 legal 인자 결과가 다름`
  );
  // 명시 legal 인자가 실제로 쓰이는가: 판과 무관한 마스크를 직접 주고 결과·인자 불변·별칭 없음을 본다
  const custom = Array.from({ length: 81 }, (_, i) => (i * 37 + 11) & 511);
  const customBefore = custom.slice();
  const shownCustom = displayedNotes(g, { autoCandidates: true }, custom);
  const logicalCustom = logicalCandidates(g, custom);
  check(JSON.stringify(custom) === JSON.stringify(customBefore), `${label}: 명시 legal 인자를 바꿈`);
  for (const arr of [...shown, shownCustom, logical, logicalCustom]) {
    check(arr !== custom, `${label}: 투영 결과가 명시 legal 인자와 별칭`);
    for (const own of [g.board, g.notes, g.noteDefined, g.puzzle, g.solution, g.practiceCandidates ?? []])
      check(arr !== own, `${label}: 투영 결과가 Game 배열과 별칭`);
  }
  const digits = g.notes.map(m => noteDigits(m));
  const rev = noteRevision(g);
  check(snapshot(g) === before, `${label}: 투영 호출이 Game을 바꿈`);
  check(typeof rev === "string", `${label}: noteRevision이 문자열이 아님`);
  line(
    `${label}\trev=${hash(rev)}\tlegal=${hash(legal)}\tshown=${hash(shown)}\tcustom=${hash([shownCustom, logicalCustom])}\tlogical=${hash(logical)}\tdigits=${hash(digits)}`
  );
  return rev;
};

/** noteDigits: 모든 마스크 0..511의 반환(순서·내용)과 입력 불변 */
{
  const all = [];
  for (let m = 0; m < 512; m++) all.push(noteDigits(m));
  line(`noteDigits(0..511)\t${hash(all)}`);
  check(JSON.stringify(noteDigits(0b101)) === "[1,3]", "noteDigits 순서");
  const first = noteDigits(0);
  check(first !== noteDigits(0), "noteDigits가 같은 배열 객체를 돌려줌");
}

// 대표 난이도(기존 generator·practice-gen 시험이 쓰는 seed 4242). 판 생성 결과 지문도 함께 남긴다
for (const level of ["intro", "medium", "hard", "expert", "master"]) {
  const g = game.createGame(4242, level);
  line(`createGame(4242,${level})\tpuzzle=${hash(g.puzzle)}\tsolution=${hash(g.solution)}\trating=${hash(g.rating)}`);
  const revs = new Set();
  for (const [name, step] of script(g)) {
    step();
    revs.add(probe(g, `${level} ${name}`));
  }
  check(revs.size > 1, `${level}: 조작열이 revision을 바꾸지 못함`);
  const hint = findHint(g);
  line(`${level} findHint\t${hash(hint)}`);
  const restored = game.restoreGame(JSON.parse(JSON.stringify(game.serializeGame(g))), LEVELS);
  line(
    `${level} serialize\t${hash(game.serializeGame(g))}\t${restored ? hash(game.serializeGame(restored)) : "restore-null"}`
  );
}

// 해법 연습 후보 마스크(practiceCandidates)가 있는 판: 시작 후보와 겹치는 것만 legal이다
for (const id of ["naked-single", "hidden-single", "naked-pair", "x-wing", "xy-wing", "forcing-net"]) {
  const g = createPractice(id, 0);
  if (!g) {
    check(false, `practice ${id}: createPractice가 null`);
    continue;
  }
  line(`practice ${id}\tmask=${hash(g.practiceCandidates)}`);
  probe(g, `practice ${id} start`);
  for (const [name, step] of script(g)) {
    step();
    probe(g, `practice ${id} ${name}`);
  }
  line(`practice ${id} findHint\t${hash(findHint(g))}`);
}

// 옮겨진 모듈이 있으면: 같은 함수 객체를 game.js가 다시 내보내는가(08B에서만 존재)
const moved = path.join(root, "js/core/game-candidates.js");
if (fs.existsSync(moved)) {
  const m = await load("js/core/game-candidates.js");
  for (const name of ["noteDigits", "legalCandidates", "displayedNotes", "logicalCandidates", "noteRevision"])
    check(m[name] === game[name], `game.js의 ${name}이 game-candidates.js와 같은 함수 객체가 아님`);
  line("game-candidates.js 존재: 다섯 함수 동일성 확인");
} else line("game-candidates.js 없음: 동일성 확인 생략");

line(failures ? `불일치 ${failures}건` : "내부 확인 모두 통과");
console.log(out.join("\n"));
if (failures) process.exitCode = 1;
