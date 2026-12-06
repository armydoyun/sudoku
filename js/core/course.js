// 단계별 코스: 입문에서 마스터까지 정해진 50단계. 순수 JS.
// 장(난이도)마다 그 난이도에서 새로 쓰는 해법 연습 한두 개 → 그 난이도의 정해진 번호 퍼즐 몇 판. 앞 단계를 끝내야 다음 단계가 열린다.
// 퍼즐 단계는 번호(시드)와 난이도로 정해져 누구나 같은 판이다. 진행: 퍼즐 단계는 끝낸 단계 번호를 저장하고(sudoku.course),
// 해법 연습 단계는 그 해법 연습을 한 번 이상 끝냈는지로 센다(따라 하며 배우기와 같다).

/** @typedef {import("./generator.js").Level} Level */
/**
 * @typedef {{ kind: "practice", chapter: number, technique: string }
 *   | { kind: "puzzle", chapter: number, difficulty: Level, seed: number }} CourseStage
 */

/** 장: [난이도, 먼저 익힐 해법 연습, 퍼즐 수] */
const CHAPTERS = /** @type {const} */ ([
  ["intro", [], 4],
  ["easy", ["hidden-single"], 4],
  ["medium", ["naked-single", "pointing"], 4],
  ["medium-plus", ["claiming", "naked-pair"], 4],
  ["hard", ["hidden-pair", "x-wing"], 4],
  ["hard-plus", ["skyscraper", "xy-wing"], 4],
  ["expert", ["x-chain", "xy-chain"], 4],
  ["expert-plus", ["w-wing", "aic"], 4],
  ["master", ["finned-x-wing", "als-xz"], 3],
]);

/** 코스 퍼즐 번호: 단계마다 정해진 번호(다른 판과 겹치지 않게 띄운다) */
const courseSeed = (/** @type {number} */ index) => 900_001 + index * 7_919;

/** @type {ReadonlyArray<CourseStage>} */
export const COURSE = Object.freeze(
  CHAPTERS.flatMap(([difficulty, techniques, puzzles], chapter) => [
    ...techniques.map(technique => /** @type {CourseStage} */ ({ kind: "practice", chapter, technique })),
    ...Array.from(
      { length: puzzles },
      () => /** @type {CourseStage} */ ({ kind: "puzzle", chapter, difficulty, seed: 0 })
    ),
  ]).map((stage, index) => (stage.kind === "puzzle" ? { ...stage, seed: courseSeed(index) } : stage))
);

/** 장마다의 난이도(장 이름은 그 난이도 이름) */
export const COURSE_CHAPTERS = Object.freeze(CHAPTERS.map(([difficulty]) => /** @type {Level} */ (difficulty)));

/**
 * 이 판이 코스의 어느 퍼즐 단계인가(번호와 난이도로). 아니면 null
 * @param {{ difficulty: string, seed: number }} game
 */
export const coursePuzzleIndex = game => {
  const index = COURSE.findIndex(
    stage => stage.kind === "puzzle" && stage.difficulty === game.difficulty && stage.seed === game.seed
  );
  return index < 0 ? null : index;
};

/**
 * 이 판이 그 코스 단계인가: 해법 연습 단계는 그 해법의 연습 판, 퍼즐 단계는 같은 번호·난이도의 일반 판
 * @param {number} index
 * @param {{ practice?: string | null, daily?: string | null, custom?: boolean, difficulty: Level, seed: number }} game
 */
export const isCourseGame = (index, game) => {
  const stage = COURSE[index];
  if (!stage) return false;
  return stage.kind === "practice"
    ? game.practice === stage.technique
    : !game.practice && !game.daily && !game.custom && game.difficulty === stage.difficulty && game.seed === stage.seed;
};

/**
 * 저장된 코스 진행을 바로잡는다: 끝낸 퍼즐 단계 번호 목록
 * @param {unknown} raw
 * @returns {{ done: number[] }}
 */
export const normalizeCourse = raw => {
  const list =
    raw && typeof raw === "object" && Array.isArray(/** @type {any} */ (raw).done) ? /** @type {any} */ (raw).done : [];
  const done = [
    ...new Set(
      list.filter(
        (/** @type {unknown} */ n) => Number.isInteger(n) && COURSE[/** @type {number} */ (n)]?.kind === "puzzle"
      )
    ),
  ];
  return { done: /** @type {number[]} */ (done).sort((a, b) => a - b) };
};

/**
 * 퍼즐 단계를 끝냈다고 적는다(이미 있으면 그대로)
 * @param {{ done: number[] }} course @param {number} index
 */
export const markCourse = (course, index) =>
  course.done.includes(index) ? course : { done: [...course.done, index].sort((a, b) => a - b) };

/**
 * 단계마다 끝냈는가, 끝낸 수, 지금 열린 마지막 단계(앞 단계를 다 끝내야 열린다)
 * @param {{ done: number[] }} course
 * @param {(technique: string) => boolean} practiced 그 해법 연습을 한 번 이상 끝냈는가
 * @returns {{ done: boolean[], count: number, open: number }} open: 처음으로 안 끝낸 단계(다 끝냈으면 마지막 단계)
 */
export const courseProgress = (course, practiced) => {
  const done = COURSE.map((stage, index) =>
    stage.kind === "practice" ? practiced(stage.technique) : course.done.includes(index)
  );
  const first = done.indexOf(false);
  return { done, count: done.filter(Boolean).length, open: first < 0 ? COURSE.length - 1 : first };
};
