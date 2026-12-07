// 퍼즐 보관함 목록(설계 §4-4): 검색·필터·정렬·고정을 순수 함수로. 판을 복원하거나 저장하지 않고 이미 읽은 판만 본다.
// 이름(번호·날짜 검색용)은 화면 쪽 이름 규칙(js/ui/puzzle-names.js)을 받아 쓴다 — 코어는 화면을 모른다.
import { LEVELS } from "./difficulty.js";
import { blankCount, emptyCount } from "./game.js";

/** @typedef {import("./game.js").Game} Game */
/** @typedef {"recent" | "progress" | "level"} LibrarySort */
/** @typedef {"all" | "puzzle" | "daily" | "custom"} LibraryKind */
/** @typedef {{ query: string, kind: LibraryKind, level: string, sort: LibrarySort }} LibraryView level: "all" 또는 난이도 */

export const LIBRARY_SORTS = /** @type {const} */ (["recent", "progress", "level"]);
export const LIBRARY_KINDS = /** @type {const} */ (["all", "puzzle", "daily", "custom"]);

/** @type {Readonly<LibraryView>} */
export const DEFAULT_VIEW = Object.freeze({ query: "", kind: "all", level: "all", sort: "recent" });

/**
 * 진행률: 채운 칸 비율(0~1). 정답과 비교하지 않으므로 실수 표시를 꺼도 같다(설계 §4-4)
 * @param {Game} g
 */
export const progressOf = g => {
  const blanks = blankCount(g);
  return blanks ? (blanks - emptyCount(g)) / blanks : 1;
};

/** @param {Game} g @returns {Exclude<LibraryKind, "all">} */
export const kindOf = g => (g.daily ? "daily" : g.custom ? "custom" : "puzzle");

/**
 * 보이는 목록: 필터 → 정렬(고정한 판이 늘 앞, 같으면 고른 정렬, 그래도 같으면 들어온 순서 — 안정 정렬)
 * 정렬 "recent"는 마지막 플레이가 최근인 순(날짜를 모르는 예전 판은 맨 뒤, 그들끼리는 들어온 순서)
 * @param {ReadonlyArray<Game>} games 보여 주는 순서(이어서 하기 판이 앞, 나머지는 최근 보관 순)
 * @param {LibraryView} view
 * @param {(g: Game) => string} nameOf 검색할 이름(예: "보통 No. 12345", "오늘의 퍼즐 12월 3일(보통)")
 * @returns {Game[]}
 */
export const viewLibrary = (games, view, nameOf) => {
  const words = view.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = (/** @type {Game} */ g) =>
    `${nameOf(g)} ${g.custom ? "" : g.seed} ${g.daily ?? ""} ${g.difficulty}`.toLowerCase();
  const rank = (/** @type {Game} */ g) => LEVELS.indexOf(g.difficulty);
  return games
    .map((g, order) => ({ g, order }))
    .filter(
      ({ g }) =>
        (view.kind === "all" || kindOf(g) === view.kind) &&
        (view.level === "all" || g.difficulty === view.level) &&
        words.every(w => text(g).includes(w))
    )
    .sort((a, b) => {
      if (Boolean(b.g.pinned) !== Boolean(a.g.pinned)) return b.g.pinned ? 1 : -1;
      const by =
        view.sort === "progress"
          ? progressOf(b.g) - progressOf(a.g)
          : view.sort === "level"
            ? rank(a.g) - rank(b.g)
            : (b.g.lastPlayedAt ?? 0) - (a.g.lastPlayedAt ?? 0);
      return by || a.order - b.order;
    })
    .map(({ g }) => g);
};

/** 필터가 하나라도 걸려 있는가(결과가 없을 때 "검색 초기화"와 "보관함이 비었어요"를 가린다) @param {LibraryView} view */
export const isFiltered = view => view.query.trim() !== "" || view.kind !== "all" || view.level !== "all";
