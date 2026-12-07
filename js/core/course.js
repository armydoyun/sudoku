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

/**
 * 해법 익히기 단계의 도입 설명: 코스에서 연습 판을 여는 동안 판 아래(힌트 칸)에 늘 보인다.
 * 줄마다 한 가지씩 — ① 판에서 찾을 모양과 성립 조건 ② 결론이 나오는 이유와 할 일 ③ 헷갈리기 쉬운 점.
 * 코스 순서대로 앞에서 배운 말(후보·단위·본다·강한/약한 링크)을 쓰고, 처음 쓰는 말은 그 자리에서 풀어 쓴다.
 * 판마다 다른 연습 판에 두루 맞게 원리만 말하고, 이번 판의 칸·숫자는 말하지 않는다. 판정 조건은 js/core/logic/과 docs/SOLVING_TECHNIQUES.md
 * @type {Readonly<Record<string, string>>}
 */
export const COURSE_INTRO = Object.freeze({
  "hidden-single": [
    "빈칸에 들어갈 수 있는 숫자를 후보라고 해요(메모에 작게 적혀요). 숫자 하나를 정하고, 행(가로줄)·열(세로줄)·굵은 선 상자 중 한 곳에서 그 숫자가 들어갈 수 있는 칸을 세어 보세요.",
    "남은 칸이 하나뿐이면 그 숫자는 거기 들어가요. 행·열·상자마다 1–9가 한 번씩 꼭 들어가야 하니까요.",
    "그 칸에 다른 후보가 함께 있어도 괜찮아요. 칸이 아니라 숫자가 갈 자리를 세는 연습이에요.",
  ].join("\n"),
  "naked-single": [
    "이번엔 칸 하나를 봐요. 그 칸이 속한 행·열·상자에 이미 놓인 숫자는 이 칸에 다시 올 수 없어 후보에서 빠져요.",
    "1–9에서 이렇게 빼고 남는 숫자가 하나뿐이면 그 숫자가 들어가요. 메모로 보면 후보가 하나만 적힌 칸이에요.",
    "히든 싱글은 숫자 하나가 갈 자리를 세고, 네이키드 싱글은 칸 하나에 남은 후보를 세요.",
  ].join("\n"),
  pointing: [
    "숫자를 넣지 않고 후보를 지우는 첫 해법이에요. 상자 하나와 숫자 하나를 골라, 상자 안 그 숫자의 후보가 모두 한 줄(행이나 열) 위에 있는지 봐요.",
    "그렇다면 이 상자의 그 숫자는 그 줄과 겹치는 칸에 들어가요. 한 줄에 같은 숫자는 한 번뿐이므로, 그 줄의 상자 밖 칸에서 그 숫자를 지워요.",
    "상자 안 후보가 두 줄 이상에 흩어져 있으면 쓸 수 없어요. 상자 안 후보는 지우지 않아요.",
  ].join("\n"),
  claiming: [
    "포인팅을 거꾸로 봐요. 행이나 열 하나와 숫자 하나를 골라, 그 줄에서 그 숫자의 후보가 모두 한 상자 안에 몰려 있는지 찾아요.",
    "그렇다면 그 줄의 그 숫자는 이 상자 안, 줄과 겹치는 칸에 들어가요. 상자에도 같은 숫자는 한 번뿐이므로, 상자에서 그 줄 밖 칸의 그 숫자를 지워요.",
    "포인팅은 상자를 보고 줄에서, 클레이밍은 줄을 보고 상자에서 지워요.",
  ].join("\n"),
  "naked-pair": [
    "행·열·상자를 묶어 단위라고 해요. 한 단위 안에서 후보가 똑같은 두 숫자뿐인 칸 두 개를 찾아요.",
    "두 칸에는 각각 그 두 숫자 중 하나가 들어가므로, 두 숫자는 이 두 칸이 나눠 가져요. 그래서 같은 단위의 다른 칸에서 그 두 숫자를 지워요.",
    "지우는 곳은 두 칸이 함께 속한 단위 안이에요. 후보가 셋인 칸이 섞이면 페어가 아니에요.",
  ].join("\n"),
  "hidden-pair": [
    "이번엔 숫자 쪽에서 봐요. 한 단위에서 두 숫자의 후보 자리를 세어, 두 숫자가 모두 똑같은 두 칸에만 있는 경우를 찾아요. 그 두 칸엔 다른 후보가 섞여 있어 잘 안 보여요.",
    "두 숫자는 이 단위에 꼭 들어가야 하는데 자리가 두 칸뿐이라, 두 칸은 그 두 숫자로 채워져요. 그래서 두 칸의 다른 후보를 지워요.",
    "네이키드 페어는 단위의 다른 칸에서, 히든 페어는 두 칸 안에서 지워요.",
  ].join("\n"),
  "x-wing": [
    "숫자 하나만 봐요. 그 숫자의 후보가 딱 두 칸뿐인 행 두 개를 찾고, 두 행의 후보가 같은 두 열에 있어 네 칸이 직사각형 꼭짓점을 이루는지 확인해요.",
    "두 행에 그 숫자가 하나씩 들어가는데 같은 열에 두 번은 못 들어가니, 네 칸 중 대각선 두 칸에 들어가요. 어느 대각선이든 두 열에 하나씩 쓰이므로 두 열의 나머지 칸에서 그 숫자를 지워요.",
    "행 대신 열 두 개로 찾아도 같아요. 후보가 세 칸 이상인 줄은 쓸 수 없어요.",
  ].join("\n"),
  skyscraper: [
    "X-Wing처럼 한 숫자의 자리가 두 칸뿐인 행 두 개를 써요. 다만 한쪽 끝(바닥)끼리만 같은 열에 있고, 다른 쪽 끝(꼭대기)은 서로 다른 열에 있어요. 열 두 개로 찾아도 같아요.",
    "두 바닥은 같은 열이라 함께 그 숫자일 수 없어요. 바닥이 그 숫자가 아닌 행은 꼭대기가 그 숫자이므로, 두 꼭대기 중 적어도 하나에 그 숫자가 들어가요.",
    "두 칸이 같은 행·열·상자에 있으면 서로 '본다'고 해요. 두 꼭대기를 모두 보는 칸에서 그 숫자를 지워요.",
  ].join("\n"),
  "xy-wing": [
    "후보가 둘뿐인 칸 세 개로 찾아요. 중심 칸의 후보를 x·y라 하면, 중심을 보는 두 날개 칸의 후보가 각각 x·z와 y·z예요.",
    "중심이 x면 x·z 날개가 z가 되고, 중심이 y면 y·z 날개가 z가 돼요. 어느 쪽이든 두 날개 중 하나는 z이므로, 두 날개를 모두 보는 칸에서 z를 지워요.",
    "세 칸 모두 후보가 정확히 둘이어야 해요. 날개 하나만 보는 칸에서는 지울 수 없어요.",
  ].join("\n"),
  "x-chain": [
    "스카이스크래퍼를 길게 늘인 사슬이에요. 숫자 하나만 봐요. 한 단위에 그 숫자의 자리가 두 칸뿐이면 둘은 강한 링크(한쪽이 아니면 다른 쪽), 서로 보는 두 칸의 그 숫자는 약한 링크(둘 다일 수는 없음)예요.",
    "강한 링크로 시작해 강–약을 번갈아 강한 링크로 끝내요. 첫 끝이 그 숫자가 아니라면 강한 링크를 건널 때 그 숫자가 되고 약한 링크를 건널 때 아니게 되어, 마지막 끝이 그 숫자예요.",
    "그래서 양 끝 중 하나에는 그 숫자가 들어가요. 두 끝을 모두 보는 칸에서 그 숫자를 지워요.",
  ].join("\n"),
  "xy-chain": [
    "XY-Wing을 길게 늘인 사슬이에요. 후보가 둘뿐인 칸만 써요. 칸마다 한 후보로 앞 칸과, 다른 후보로 다음 칸과 이어지고, 이어진 두 칸은 서로 보며 그 숫자를 함께 가져요.",
    "첫 칸에서 사슬에 쓰지 않은 후보를 z라 해요. 첫 칸이 z가 아니면 다른 후보가 들어가고, 그 숫자가 다음 칸에서 빠져 다음 칸도 다른 후보가 되는 식으로 끝까지 이어져요.",
    "마지막 칸에 남는 후보도 z라면 두 끝 칸 중 하나는 z예요. 두 끝 칸을 모두 보는 칸에서 z를 지워요.",
  ].join("\n"),
  "w-wing": [
    "후보가 똑같이 x·y 둘뿐이고 서로 보지 않는 칸 두 개를 찾아요(서로 보면 네이키드 페어예요). 그리고 x의 강한 링크(x 자리가 두 칸뿐인 단위)를 찾아, 한쪽 끝은 첫 칸을, 다른 끝은 둘째 칸을 보는지 확인해요.",
    "두 칸이 모두 x라면 강한 링크의 양 끝에서 x가 다 빠져 그 단위에 x가 들어갈 곳이 없어요. 그러니 두 칸 중 적어도 하나는 y예요.",
    "두 칸을 모두 보는 칸에서 y를 지워요. x의 자리가 셋 이상인 단위는 쓸 수 없어요.",
  ].join("\n"),
  aic: [
    "X-Chain과 XY-Chain을 합쳐 숫자와 칸을 섞어 이어요. 강한 링크(적어도 하나는 참)는 단위에 숫자 자리가 둘뿐이거나 칸에 후보가 둘뿐일 때, 약한 링크(함께 참일 수 없음)는 같은 칸의 두 후보나 서로 보는 칸의 같은 숫자예요.",
    "강한 링크로 시작해 강–약을 번갈아 강한 링크로 끝내면 양 끝 중 하나는 참이므로, 양 끝 모두와 약한 링크로 이어지는 후보를 지워요.",
    "예: 양 끝이 같은 숫자면 둘을 모두 보는 칸의 그 숫자, 한 칸 안이면 그 칸의 나머지 후보, 서로 보는 두 칸의 다른 숫자면 각 끝 칸에서 상대 끝의 숫자예요.",
  ].join("\n"),
  "finned-x-wing": [
    "X-Wing 모양인데, 두 행에 X-Wing의 두 열(덮개) 밖 후보가 더 있어요. 이 덧붙은 후보를 지느러미라고 하고, 모두 한 상자 안에 있어야 해요. 네 꼭짓점의 후보는 모두 남아 있어요.",
    "지느러미가 모두 그 숫자가 아니면 X-Wing이 되어 두 열의 나머지 칸에서 빠지고, 지느러미 중 하나가 그 숫자면 지느러미를 보는 칸에서 빠져요.",
    "두 경우 모두 빠지는 칸, 곧 지느러미와 같은 상자 안에서 덮개 열에 있는 다른 행의 칸에서만 지워요. 행과 열을 바꿔도 같아요.",
  ].join("\n"),
  "als-xz": [
    "ALS(거의 잠긴 묶음)는 한 단위 안 N칸에 후보가 모두 N+1종류인 묶음이에요. 후보가 둘인 칸 하나도 ALS예요. 숫자 하나만 빠지면 남은 N개 숫자가 N칸을 꼭 채워요.",
    "칸이 겹치지 않는 두 ALS A·B에 공통 숫자 X가 있고 A의 X 자리와 B의 X 자리가 모두 서로 보면, X는 A·B 중 한쪽에만 들어가요. X가 빠진 쪽은 잠겨 다른 공통 숫자 Z를 꼭 써요.",
    "그래서 A·B의 Z 자리를 모두 보는 칸에서 Z를 지워요. X 자리 중 서로 보지 않는 쌍이 하나라도 있으면 성립하지 않아요.",
  ].join("\n"),
});
