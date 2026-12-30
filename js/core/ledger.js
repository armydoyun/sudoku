// 기록 장부(설계 §6-1·§6-3·8-08): 완료 이력(최근 시도 요약)·즐겨찾기(원본 퍼즐)와 완료·포기·실패가 기록에 미치는 정책. 순수 JS.
// 시계·저장소·화면은 쓰지 않는다 — 시각·시도 ID·오늘 날짜는 앱이 준다. 저장은 js/app/storage.js의 KEYS.history·KEYS.favorites.
//
// 이력은 "기존 집계(records)를 대신하지 않는다": 집계는 그대로 두고 개별 완료만 따로 적는다. 과거 집계에서 이력을 만들어 내지 않는다.
// 이력을 지우거나 500개를 넘겨 잘라 내도 완료 횟수·연속·업적·끝낸 시도 ID(sudoku.attempts)는 그대로다 → 중복 집계 방지는 이력과 무관하다.
import { isDailyKey } from "./daily.js";
import { markCourse } from "./course.js";
import { breakStreak, recordDaily, recordWin } from "./records.js";
import { createGame, hasMoves, normalizeRating } from "./game.js";
import { solve } from "./sudoku.js";
import { LEVELS } from "./difficulty.js";

/** @typedef {import("./game.js").Game} Game */
/** @typedef {import("./game.js").Rating} Rating */
/** @typedef {import("./records.js").Records} Records */
/**
 * 퍼즐 하나의 원본(재도전·즐겨찾기가 생성기를 부르지 않고 같은 판을 다시 만드는 데 필요한 것)
 * @typedef {{
 *   puzzleKey: string,
 *   puzzle: string,
 *   difficulty: import("./generator.js").Level,
 *   seed: number,
 *   daily: string | null,
 *   custom: boolean,
 *   rating: Rating | null,
 * }} Original
 *   puzzleKey: 판 식별자(linkHash — 일반 난이도+번호·일일 날짜·직접 입력 격자) · puzzle: 원본 격자 81자리(0은 빈칸)
 */
/**
 * @typedef {Original & {
 *   attemptId: string,
 *   elapsed: number,
 *   mistakes: number,
 *   hints: number,
 *   completedAt: number,
 * }} AttemptSummary
 *   정답 배열·작업 이력·최종 보드는 담지 않는다(원본에서 유일해를 다시 구한다)
 */
/** @typedef {Original & { savedAt: number }} Favorite */

/** 최근 완료 이력은 이만큼만 남긴다(오래된 것은 개별 이력만 정리되고 집계는 그대로) — 실측: tests/unit/ledger.test.mjs */
export const HISTORY_KEEP = 500;
/** 즐겨찾기 상한. 이력과 따로 보존하므로 가득 차면 더 넣지 않는다(조용히 버리지 않는다) */
export const FAVORITES_KEEP = 200;

const PUZZLE = /^[0-9]{81}$/;
const ATTEMPT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** @param {unknown} n */
const posInt = n => (Number.isFinite(n) && /** @type {number} */ (n) > 0 ? Math.round(/** @type {number} */ (n)) : 0);
/** @param {unknown} n */
const count = n => (Number.isInteger(n) && /** @type {number} */ (n) > 0 ? /** @type {number} */ (n) : 0);

/**
 * 저장된 원본 한 건을 읽는다. 모양이 틀리면 null(이력에서 빠질 뿐 다른 건은 그대로)
 * @param {unknown} raw
 * @returns {Original | null}
 */
const readOriginal = raw => {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (typeof r.puzzle !== "string" || !PUZZLE.test(r.puzzle)) return null;
  if (typeof r.puzzleKey !== "string" || r.puzzleKey.length === 0 || r.puzzleKey.length > 120) return null;
  if (!LEVELS.includes(r.difficulty) || !Number.isInteger(r.seed) || r.seed < 0) return null;
  const daily = isDailyKey(r.daily) ? r.daily : null;
  return {
    puzzleKey: r.puzzleKey,
    puzzle: r.puzzle,
    difficulty: r.difficulty,
    seed: r.seed,
    daily,
    custom: r.custom === true && daily === null,
    rating: normalizeRating(r.rating),
  };
};

/**
 * 판에서 원본을 뽑는다
 * @param {Game} g @param {string} puzzleKey linkHash(g)
 * @returns {Original}
 */
export const originalOf = (g, puzzleKey) => ({
  puzzleKey,
  puzzle: g.puzzle.join(""),
  difficulty: g.difficulty,
  seed: g.seed,
  daily: g.daily,
  custom: g.custom,
  rating: g.rating
    ? {
        tier: g.rating.tier,
        score: g.rating.score,
        hardest: g.rating.hardest,
        hardCount: g.rating.hardCount ?? null,
        counts: g.rating.counts ?? null,
      }
    : null,
});

/**
 * 원본에서 새 판을 만든다(생성기를 부르지 않는다). 원본의 해가 하나가 아니면 null
 * 새 시도 ID는 앱이 붙인다 — 이 판은 늘 진행 0인 새 시도다
 * @param {Original} original
 * @returns {Game | null}
 */
export const gameFromOriginal = original => {
  const read = readOriginal(original);
  if (!read) return null;
  const puzzle = [...read.puzzle].map(Number);
  const solved = solve(puzzle, { limit: 2 });
  if (solved.count !== 1 || !solved.solution) return null;
  return createGame(read.seed, read.difficulty, {
    puzzle,
    solution: solved.solution,
    rating: read.rating,
    daily: read.daily,
    custom: read.custom,
  });
};

// ---- 완료 이력 ----

/**
 * 완료한 시도의 요약(정답 배열 없음)
 * @param {Game} g @param {string} puzzleKey @param {number} completedAt 앱이 준 시각(ms)
 * @returns {AttemptSummary}
 */
export const summarizeAttempt = (g, puzzleKey, completedAt) => ({
  ...originalOf(g, puzzleKey),
  attemptId: g.attemptId ?? "",
  elapsed: Math.round(g.elapsed),
  mistakes: g.mistakes,
  hints: g.hints,
  completedAt: Math.round(completedAt),
});

/**
 * @param {unknown} raw
 * @returns {AttemptSummary | null}
 */
const readAttempt = raw => {
  const base = readOriginal(raw);
  if (!base) return null;
  const r = /** @type {Record<string, any>} */ (raw);
  if (typeof r.attemptId !== "string" || !ATTEMPT_ID.test(r.attemptId)) return null;
  return {
    ...base,
    attemptId: r.attemptId,
    elapsed: posInt(r.elapsed),
    mistakes: count(r.mistakes),
    hints: count(r.hints),
    completedAt: posInt(r.completedAt),
  };
};

/** @typedef {{ items: AttemptSummary[] }} History 오래된 것부터 */

/**
 * 저장된 이력을 읽는다(모르는 건·읽지 못한 건은 버린다). 모양은 { v: 1, items }
 * @param {unknown} raw
 * @returns {History}
 */
export const normalizeHistory = raw => {
  const list =
    raw && typeof raw === "object" && Array.isArray(/** @type {any} */ (raw).items)
      ? /** @type {any} */ (raw).items
      : [];
  /** @type {Map<string, AttemptSummary>} */
  const byId = new Map();
  for (const item of list) {
    const entry = readAttempt(item);
    if (entry) byId.set(entry.attemptId, entry);
  }
  return { items: [...byId.values()].slice(-HISTORY_KEEP) };
};

/** 저장 모양 @param {History} history */
export const historyValue = history => (history.items.length ? { v: 1, items: history.items } : null);

/**
 * 완료 한 건을 더한다. 같은 시도 ID가 이미 있으면 그대로(이중 기록 없음). 넘치면 오래된 것부터 잘라 낸다
 * @param {History} history @param {AttemptSummary} entry
 * @returns {History}
 */
export const addHistory = (history, entry) =>
  history.items.some(e => e.attemptId === entry.attemptId)
    ? history
    : { items: [...history.items, entry].slice(-HISTORY_KEEP) };

/** 최근 흐름에 보이는 판 수와, 흐름이라고 부를 최소 판 수 */
export const TREND_SIZE = 10;
export const TREND_MIN = 3;

/**
 * 최근 흐름(결과 "더 보기"): 같은 난이도의 최근 TREND_SIZE판, 오래된 것부터. 직접 입력(기록에 넣지 않는 판)과
 * 시간을 모르는 건은 뺀다. TREND_MIN판 미만이면 빈 배열 — 이력을 지웠으면 집계에서 만들어 내지 않는다
 * @param {History} history @param {Game["difficulty"]} difficulty
 * @returns {Array<{ attemptId: string, elapsed: number }>}
 */
export const recentTimes = (history, difficulty) => {
  const items = history.items
    .filter(e => e.difficulty === difficulty && !e.custom && e.elapsed > 0)
    .slice(-TREND_SIZE)
    .map(({ attemptId, elapsed }) => ({ attemptId, elapsed }));
  return items.length >= TREND_MIN ? items : [];
};

/** 이력에서 한 건을 지운다. 집계·연속·업적·끝낸 시도 ID는 되돌리지 않는다 @param {History} history @param {string} attemptId */
export const removeHistory = (history, attemptId) => ({ items: history.items.filter(e => e.attemptId !== attemptId) });

// ---- 즐겨찾기 ----

/** @typedef {{ items: Favorite[], keep?: unknown[] }} Favorites items: 오래된 것부터 · keep: 읽지 못한 항목의 원문(다시 쓸 때 그대로 남긴다) */

/**
 * 저장된 즐겨찾기를 읽는다. 읽지 못한 항목(손상·더 새로운 버전)은 목록에 보이지 않지만 버리지 않는다(보관함의 keep과 같다).
 * 모양이 통째로 다르면 그 값 하나를 읽지 못한 항목으로 남긴다
 * @param {unknown} raw
 * @returns {Favorites}
 */
export const normalizeFavorites = raw => {
  const list =
    raw && typeof raw === "object" && Array.isArray(/** @type {any} */ (raw).items)
      ? /** @type {any} */ (raw).items
      : [raw];
  /** @type {Map<string, Favorite>} */
  const byPuzzle = new Map();
  /** @type {unknown[]} */
  const keep = [];
  for (const item of list) {
    const base = readOriginal(item);
    if (base) {
      if (!byPuzzle.has(base.puzzle))
        byPuzzle.set(base.puzzle, { ...base, savedAt: posInt(/** @type {any} */ (item).savedAt) });
    } else if (item !== null && item !== undefined) keep.push(item);
  }
  return { items: [...byPuzzle.values()].slice(0, FAVORITES_KEEP), ...(keep.length ? { keep } : {}) };
};

/** @param {Favorites} favorites */
export const favoritesValue = ({ items, keep = [] }) =>
  items.length || keep.length ? { v: 1, items: [...keep, ...items] } : null;

/** 같은 원본(격자)이 즐겨찾기에 있는가. 같은 번호의 다른 원본은 다른 퍼즐이다 @param {Favorites} favorites @param {string} puzzle */
export const isFavorite = (favorites, puzzle) => favorites.items.some(f => f.puzzle === puzzle);

/**
 * 즐겨찾기에 더한다(같은 원본은 한 번). 가득 차면 null — 호출한 쪽이 알린다
 * @param {Favorites} favorites @param {Original} original @param {number} savedAt
 * @returns {Favorites | null}
 */
export const addFavorite = (favorites, original, savedAt) => {
  if (isFavorite(favorites, original.puzzle)) return favorites;
  if (favorites.items.length >= FAVORITES_KEEP) return null;
  const base = readOriginal(original);
  return base ? { ...favorites, items: [...favorites.items, { ...base, savedAt: Math.round(savedAt) }] } : favorites;
};

/** @param {Favorites} favorites @param {string} puzzle */
export const removeFavorite = (favorites, puzzle) => ({
  ...favorites,
  items: favorites.items.filter(f => f.puzzle !== puzzle),
});

// ---- 완료·포기·실패 정책(설계 §6-3 이벤트 표) ----

/**
 * 끝낸 판의 기록을 계산한다(저장소에 쓰지 않는다). 같은 시도를 이미 기록했으면(duplicate) 아무것도 더하지 않는다.
 * 직접 입력·해법 연습은 난이도별 집계·연속·일일에 넣지 않는다. 일일은 날짜 기준이며 미래 날짜는 세지 않는다.
 * @param {Game} g
 * @param {number | null} stage 코스 퍼즐 단계
 * @param {{ records: Records, course: { done: number[] }, done: string[] }} now 저장소의 지금 값
 * @param {{ expired?: boolean, today: string }} o expired: 최근 ID에서 밀려난 낡은 탭의 시도 · today: 오늘 날짜(앱이 준다)
 */
export const scoreWin = (g, stage, now, { expired = false, today }) => {
  const duplicate = expired || now.done.includes(g.attemptId ?? "");
  let next = now.records;
  let nextCourse = now.course;
  /** @type {ReturnType<typeof recordWin> | null} */
  let win = null;
  /** @type {null | { key: string, first: boolean, isBest: boolean, previous: number | null, streak: number, month: string | null }} */
  let daily = null;
  if (!duplicate && !g.custom && !g.practice) {
    if (stage !== null) nextCourse = markCourse(nextCourse, stage);
    win = recordWin(next, g.difficulty, g.elapsed, g.hints, g.mistakes);
    next = win.records;
    if (g.daily && g.daily <= today) {
      const d = recordDaily(next, g.daily, g.elapsed);
      next = d.records;
      daily = {
        key: g.daily,
        first: d.first,
        isBest: d.isBest,
        previous: d.previous,
        streak: d.streak,
        month: d.month,
      };
    }
  }
  return { duplicate, win, daily, records: next, course: nextCourse };
};

/**
 * 이 시도의 완료를 이력에 적을 것인가: 새로 센 일반·일일·직접 입력 완료만(해법 연습은 학습 기록이라 제외, 중복은 제외)
 * @param {Game} g @param {{ duplicate: boolean }} score
 */
export const logsHistory = (g, score) => !score.duplicate && !g.practice;

/**
 * 진행하던 판을 버리거나 처음부터 다시 풀 때·실수 제한에 걸렸을 때의 기록(원본은 그대로).
 * 연속 완료는 이 판이 일반·일일이고 값·메모를 손댔을 때만 0이 된다(보관·메뉴·생성 취소·분석/색칠만 한 판·직접 입력·연습은 변화 없음).
 * 실수 제한 실패는 판이 아직 손댄 기록을 비우기 전의 판을 넘겨 한 번만 부른다 — 이미 0이면 같은 기록이 그대로다.
 * 일일 완료 날짜·난이도별 집계·업적은 건드리지 않는다.
 * @param {Records} records @param {Game} g 비우기 전의 판 @param {"discard" | "restart" | "fail"} kind
 * @returns {Records}
 */
export const abandonRecords = (records, g, kind) => {
  if (g.custom || g.practice) return records;
  return kind === "fail" || hasMoves(g) ? breakStreak(records) : records;
};

// ---- 결과 화면의 다음 행동(설계 §6-2) · 학습 완료 출처 계약(§7-6 준비) ----

/**
 * 어떤 흐름에서 끝났는가: 결과 화면의 주 버튼과 보조 행동이 여기서 갈린다.
 * practice·tutorial·course는 학습 흐름이라 일반 결과 화면(난이도 바꾸기·같은 판 다시·즐겨찾기)을 강요하지 않는다.
 * @typedef {"puzzle" | "daily" | "custom" | "course" | "tutorial" | "practice"} ResultSource
 */
/**
 * 학습 완료 출처 계약: 학습 흐름의 결과는 origin(어디서 열었나 — js/core/learning.js)을 들고 간다.
 * 해법 도감 상세·퀴즈 복귀가 이 값으로 돌아갈 곳을 찾는다(S09·S10). 결과 화면은 origin을 읽기만 하고, 돌아가도 기록을 다시 세지 않는다
 * (기록은 시도 ID로 한 번만 센다)
 * @typedef {{ kind: ResultSource, origin: import("./learning.js").LearningOrigin | null, technique: string | null, free: boolean }} CompletionSource
 */

/**
 * @param {Game} g
 * @param {{ course?: boolean, free?: boolean, lesson?: boolean, origin?: import("./learning.js").LearningOrigin | null }} [o]
 *   course: 단계별 코스의 한 단계를 푸는 중 · free: 그 단계가 아직 열리지 않은 자유 연습 · lesson: 따라 하며 배우기 단계 · origin: 해법 연습을 연 곳
 * @returns {CompletionSource}
 */
export const completionSource = (g, { course = false, free = false, lesson = false, origin = null } = {}) => ({
  kind: lesson
    ? "tutorial"
    : g.practice
      ? "practice"
      : course
        ? "course"
        : g.daily
          ? "daily"
          : g.custom
            ? "custom"
            : "puzzle",
  origin: g.practice ? origin : null,
  technique: g.practice,
  free: course && free,
});

/**
 * 결과 화면의 보조 행동(주 버튼은 늘 각 흐름의 기존 다음 행동). level: 난이도 바꿔 풀기 · again: 같은 판 다시 ·
 * favorite: 원본 즐겨찾기 · calendar: 오늘의 퍼즐 달력 · back: 이 판을 연 학습 화면으로
 * @type {Readonly<Record<ResultSource, ReadonlyArray<"level" | "again" | "favorite" | "calendar" | "back">>>}
 */
export const RESULT_EXTRAS = Object.freeze({
  puzzle: ["level", "again", "favorite"],
  daily: ["calendar", "again", "favorite"],
  custom: ["level", "again", "favorite"],
  // 학습 흐름은 끝난 뒤 연 곳(코스·배우기 목록, 퀴즈, 도감)으로 돌아가는 버튼을 더한다(연습은 출처가 있을 때만)
  course: ["back"],
  tutorial: ["back"],
  practice: ["back"],
});

/**
 * 주 버튼 이름. 일일의 "다음"은 다른 날이 아니라 같은 난이도의 일반 퍼즐이므로 이름으로 구분한다
 * @param {ResultSource} kind
 */
export const nextLabelOf = (kind, free = false) =>
  free
    ? "코스 목록으로"
    : kind === "practice"
      ? "다음 연습"
      : kind === "daily"
        ? "일반 퍼즐 풀기"
        : kind === "custom"
          ? "새 퍼즐"
          : "다음 퍼즐";
