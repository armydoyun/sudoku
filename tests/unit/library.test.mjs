// 보관함 목록(S08, 설계 §4-4): 검색·필터·정렬·고정은 순수 함수 — 판을 복원하거나 저장하지 않는다
import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, place } from "../../js/core/game.js";
import { DEFAULT_VIEW, isFiltered, kindOf, progressOf, viewLibrary } from "../../js/core/library.js";

const names = g =>
  g.daily ? `오늘의 퍼즐 ${g.daily}(${g.difficulty})` : g.custom ? "직접 입력한 퍼즐" : `${g.difficulty} No. ${g.seed}`;
/** @param {number} seed @param {string} difficulty @param {Record<string, unknown>} [extra] */
const game = (seed, difficulty, extra = {}) => Object.assign(createGame(seed, difficulty), extra);

const g1 = game(101, "easy", { lastPlayedAt: 3000 });
const g2 = game(102, "medium", { lastPlayedAt: 5000 });
const g3 = game(101, "medium"); // 같은 번호 다른 난이도, 날짜 미상(예전 저장본)
const g4 = game(7, "easy", { daily: "2026-12-03", lastPlayedAt: 4000 });
const g5 = game(8, "hard", { custom: true, lastPlayedAt: 1000 });
const all = [g1, g2, g3, g4, g5];
const ids = list => list.map(g => `${g.difficulty}-${g.seed}${g.daily ? "d" : ""}${g.custom ? "c" : ""}`);

test("기본 정렬: 최근 플레이순, 날짜를 모르는 예전 판은 맨 뒤에서 들어온 순서를 지킨다", () => {
  assert.deepEqual(ids(viewLibrary(all, DEFAULT_VIEW, names)), [
    "medium-102",
    "easy-7d",
    "easy-101",
    "hard-8c",
    "medium-101",
  ]);
});

test("고정한 판이 늘 맨 앞, 고정끼리는 고른 정렬, 해제하면 제자리", () => {
  g3.pinned = true;
  g5.pinned = true;
  assert.deepEqual(ids(viewLibrary(all, DEFAULT_VIEW, names)).slice(0, 2), ["hard-8c", "medium-101"]);
  delete g3.pinned;
  delete g5.pinned;
  assert.deepEqual(ids(viewLibrary(all, DEFAULT_VIEW, names))[0], "medium-102");
});

test("검색: 번호·난이도·날짜·이름(공백으로 나눈 낱말은 모두 맞아야 한다), 같은 번호의 다른 난이도 구분", () => {
  const find = query => ids(viewLibrary(all, { ...DEFAULT_VIEW, query }, names));
  assert.deepEqual(find("101").sort(), ["easy-101", "medium-101"]);
  assert.deepEqual(find("101 medium"), ["medium-101"]);
  assert.deepEqual(find("2026-12-03"), ["easy-7d"]);
  assert.deepEqual(find("직접"), ["hard-8c"]);
  assert.deepEqual(find("  "), ids(viewLibrary(all, DEFAULT_VIEW, names)));
  assert.deepEqual(find("없는이름"), []);
});

test("필터: 종류(일반·일일·직접 입력)와 난이도", () => {
  const view = patch => ids(viewLibrary(all, { ...DEFAULT_VIEW, ...patch }, names));
  assert.deepEqual(view({ kind: "daily" }), ["easy-7d"]);
  assert.deepEqual(view({ kind: "custom" }), ["hard-8c"]);
  assert.deepEqual(view({ kind: "puzzle" }).length, 3);
  assert.deepEqual(view({ level: "medium" }).sort(), ["medium-101", "medium-102"]);
  assert.deepEqual(view({ level: "medium", kind: "daily" }), []);
  assert.equal(kindOf(g4), "daily");
});

test("정렬: 진행률(채운 칸 비율, 정답과 무관)·난이도 · 동률은 들어온 순서", () => {
  const a = game(201, "easy");
  const b = game(202, "easy");
  const i = a.board.findIndex(d => d === 0);
  place(a, i, a.solution[i]);
  // 틀린 숫자도 채운 칸으로 센다(정답을 참조하지 않는다)
  const j = b.board.findIndex(d => d === 0);
  place(b, j, a.solution[j] === 1 ? 2 : 1);
  place(
    b,
    b.board.findIndex((d, k) => d === 0 && k !== j),
    1
  );
  assert.ok(progressOf(b) > progressOf(a));
  assert.deepEqual(ids(viewLibrary([a, b], { ...DEFAULT_VIEW, sort: "progress" }, names)), ["easy-202", "easy-201"]);
  assert.deepEqual(ids(viewLibrary([b, a], { ...DEFAULT_VIEW, sort: "progress" }, names)), ["easy-202", "easy-201"]);
  assert.deepEqual(ids(viewLibrary([g2, g5, g1], { ...DEFAULT_VIEW, sort: "level" }, names)), [
    "easy-101",
    "medium-102",
    "hard-8c",
  ]);
  const same = [game(301, "easy"), game(302, "easy"), game(303, "easy")];
  assert.deepEqual(ids(viewLibrary(same, { ...DEFAULT_VIEW, sort: "progress" }, names)), [
    "easy-301",
    "easy-302",
    "easy-303",
  ]);
  assert.equal(progressOf(game(401, "easy")), 0);
});

test("필터 여부: 검색 초기화가 필요한 빈 결과와 실제 빈 보관함을 가린다", () => {
  assert.equal(isFiltered(DEFAULT_VIEW), false);
  assert.equal(isFiltered({ ...DEFAULT_VIEW, query: " x " }), true);
  assert.equal(isFiltered({ ...DEFAULT_VIEW, kind: "daily" }), true);
  assert.equal(isFiltered({ ...DEFAULT_VIEW, level: "easy" }), true);
  assert.deepEqual(viewLibrary([], DEFAULT_VIEW, names), []);
});
