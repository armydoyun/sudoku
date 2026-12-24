// 해법 퀴즈: 문제마다 새로 만든 연습 판(후보까지 적힌 판)을 보이고 "지금 쓸 수 있는 해법"을 네 개 중에서 고른다. 순수 JS.
// 보기는 정답 하나와, 그 판에서 실제로 성립하지 않는 해법 셋(stepOn) — 그래서 맞는 보기는 늘 하나다. 오답은 고른 범위 안,
// 같은 등급, 정답과 닮은 해법부터 고른다(pickDistractors).
// 난수는 밖에서 시드로 받는다(같은 시드면 같은 문제).
import { ALL_TECHNIQUES, ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "./logic/extended.js";
import { simpleColors } from "./logic/coloring.js";
import { sueDeCoq } from "./logic/extended-sets.js";
import { frankenSwordfish, twoStringKite } from "./logic/fish.js";
import { forcingChain } from "./logic/forcing.js";
import { medusa } from "./logic/grouped-chains.js";
import { uniqueExtended } from "./logic/unique-extended.js";
import { generatePractice, practiceScene } from "./practice.js";
import { createRng, shuffle } from "./rng.js";
import { CELLS } from "./sudoku.js";

/** 한 판의 문제 수 */
export const QUIZ_LENGTH = 10;
/** 보기 수 */
export const QUIZ_OPTIONS = 4;

/** @typedef {"basic" | "advanced" | "expert" | "all"} QuizLevel */

/** 문제 범위: 이름과 그 범위의 해법 */
export const QUIZ_LEVELS = Object.freeze(
  /** @type {Array<{ value: QuizLevel, label: string, ids: string[] }>} */ ([
    { value: "basic", label: "기초·중급", ids: ALL_TECHNIQUES.filter(t => t.tier <= 2).map(t => t.id) },
    {
      value: "advanced",
      label: "고급",
      ids: ALL_TECHNIQUES.filter(t => t.tier === 3 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id),
    },
    {
      value: "expert",
      label: "전문가·확장",
      ids: ALL_TECHNIQUES.filter(t => t.tier === 4 || HINT_ONLY_IDS.has(t.id)).map(t => t.id),
    },
    { value: "all", label: "모두", ids: ALL_TECHNIQUES.map(t => t.id) },
  ])
);

/** @param {string} value @returns {QuizLevel} */
export const quizLevel = value =>
  /** @type {QuizLevel} */ (QUIZ_LEVELS.some(level => level.value === value) ? value : "basic");

/**
 * 한 판의 문제 목록: 범위의 해법을 섞어 차례로(범위가 문제 수보다 작으면 한 바퀴 더). 판은 문제마다 새로 만든다(번호)
 * @param {number} seed @param {QuizLevel} level
 * @returns {Array<{ technique: string, seed: number }>}
 */
export const quizRound = (seed, level) => {
  const rng = createRng(seed);
  const ids = QUIZ_LEVELS.find(l => l.value === level)?.ids ?? QUIZ_LEVELS[0].ids;
  /** @type {string[]} */
  const order = [];
  while (order.length < QUIZ_LENGTH) order.push(...shuffle(ids, rng));
  return order.slice(0, QUIZ_LENGTH).map(technique => ({ technique, seed: Math.floor(rng() * 0x7fffffff) + 1 }));
};

/**
 * 헷갈리기 쉬운 해법 묶음: 같은 묶음의 해법은 찾는 모양이나 성립 조건이 닮아 실제로 혼동한다.
 * 등급·점수·확장 여부는 해법 자체(tier·score·HINT_ONLY_IDS)에서 읽고, 여기에는 그 메타데이터에 없는 "닮음"만 둔다.
 * 한 해법이 여러 묶음에 들 수 있다(네이키드 페어는 네이키드 묶음이자 페어 묶음).
 */
export const QUIZ_LOOKALIKES = Object.freeze(
  /** @type {ReadonlyArray<readonly string[]>} */ ([
    // 한 칸·한 숫자만 남은 경우
    ["full-house", "naked-single", "hidden-single"],
    // 상자와 줄이 겹친 자리(교차)
    ["pointing", "claiming"],
    ["pointing", "claiming", "empty-rectangle", "sue-de-coq"],
    // 네이키드 대 히든, 같은 크기끼리와 같은 쪽끼리
    ["naked-pair", "naked-triple", "naked-quad"],
    ["hidden-pair", "hidden-triple", "hidden-quad"],
    ["naked-pair", "hidden-pair"],
    ["naked-triple", "hidden-triple"],
    ["naked-quad", "hidden-quad"],
    // 피시: 크기와 지느러미
    ["x-wing", "swordfish", "jellyfish", "franken-swordfish"],
    [
      "finned-x-wing",
      "sashimi-x-wing",
      "finned-swordfish",
      "sashimi-swordfish",
      "finned-jellyfish",
      "sashimi-jellyfish",
    ],
    ["x-wing", "finned-x-wing", "sashimi-x-wing", "skyscraper"],
    ["swordfish", "finned-swordfish", "sashimi-swordfish", "franken-swordfish"],
    ["jellyfish", "finned-jellyfish", "sashimi-jellyfish"],
    // 한 숫자의 강한 링크로 만드는 모양
    ["skyscraper", "two-string-kite", "empty-rectangle", "x-chain", "simple-colors"],
    ["simple-colors", "3d-medusa", "x-chain"],
    // 두 후보 칸을 잇는 날개·체인
    ["xy-wing", "xyz-wing", "w-wing", "remote-pairs", "xy-chain"],
    // 유일해 가정
    [
      "unique-rectangle-1",
      "unique-rectangle-2",
      "unique-rectangle-3",
      "unique-rectangle-4",
      "unique-rectangle-5",
      "unique-rectangle-6",
      "hidden-rectangle",
      "bug-plus-one",
    ],
    // 체인·루프
    ["x-chain", "xy-chain", "aic", "grouped-aic", "continuous-loop"],
    ["continuous-loop", "sk-loop", "aic"],
    // 거의 잠긴 집합(ALS)
    ["als-xz", "als-chain", "death-blossom", "sue-de-coq", "xyz-wing"],
    // 가정해 보고 모순을 찾는 강제 추론
    ["forcing-chain", "forcing-net", "3d-medusa"],
  ])
);

/** 해법 → (닮은 해법 → 함께 든 묶음 수). 여러 묶음에 함께 들수록 더 닮았다 */
const LOOKALIKE = new Map(ALL_TECHNIQUES.map(t => [t.id, /** @type {Map<string, number>} */ (new Map())]));
for (const group of QUIZ_LOOKALIKES)
  for (const a of group)
    for (const b of group) {
      const near = LOOKALIKE.get(a);
      if (a !== b && near) near.set(b, (near.get(b) ?? 0) + 1);
    }

/**
 * 오답 보기의 순서 열쇠(작을수록 먼저). 앞 자리가 뒤 자리보다 늘 앞선다:
 * 1. 고른 범위 안인가 — 범위 밖은 범위 안 후보가 모자랄 때만
 * 2. 등급 차이 — 같은 등급부터, 모자랄 때만 한 등급씩 넓힌다(기초 판에 전문가 해법이 끼지 않게)
 * 3. 정답과 얼마나 닮았는가(QUIZ_LOOKALIKES에 함께 든 묶음 수) — 같은 등급 안에서는 헷갈릴 만한 해법부터
 * 4. 확장 해법 여부가 정답과 같은가 — 기본 해법 문제에 힌트 전용 해법을 덜 섞는다
 * 5. 점수가 가까운가(두 배 단위) — 같은 등급 안에서도 너무 쉽거나 어려운 보기를 뒤로
 * 마지막 순서는 시드로 섞은 차례(같은 열쇠끼리는 고르게 돌아간다).
 * @param {(typeof ALL_TECHNIQUES)[number]} answer
 * @param {Set<string> | null} scope 고른 범위(없으면 모두)
 */
const distractorKey = (answer, scope) => {
  const related = LOOKALIKE.get(answer.id) ?? new Map();
  const answerExtra = HINT_ONLY_IDS.has(answer.id);
  return (/** @type {(typeof ALL_TECHNIQUES)[number]} */ t) => [
    scope && !scope.has(t.id) ? 1 : 0,
    Math.abs(t.tier - answer.tier),
    -(related.get(t.id) ?? 0),
    HINT_ONLY_IDS.has(t.id) === answerExtra ? 0 : 1,
    Math.round(Math.abs(Math.log2(t.score / answer.score))),
  ];
};

/** @param {number[]} a @param {number[]} b */
const compareKeys = (a, b) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
};

/**
 * 풀이기는 해법마다 탐색 한도를 두거나, 더 쉬운 해법으로 풀리는 모양을 건너뛴다(니시오는 싱글 16수까지, 단순 색칠은 네 칸부터 …).
 * 그래서 풀이기가 못 찾아도 해법의 정의대로는 성립하는 판이 있다. 오답 보기를 고를 때만 이 넓은 판정도 함께 본다 —
 * 풀이기·생성기·힌트가 쓰는 find는 그대로다
 * @type {Readonly<Record<string, (g: import("./logic/grid.js").Grid) => import("./logic/step.js").Step | null>>}
 */
const LOOSE_FIND = Object.freeze({
  "simple-colors": g => simpleColors(g, undefined, 2),
  "two-string-kite": g => twoStringKite(g, undefined, true),
  "franken-swordfish": g => frankenSwordfish(g, undefined, true),
  "unique-rectangle-3": g => uniqueExtended(3)(g, undefined, true),
  "hidden-rectangle": g => uniqueExtended("hidden")(g, undefined, true),
  "3d-medusa": g => medusa(g, undefined, true),
  "sue-de-coq": g => sueDeCoq(g, undefined, true),
  "forcing-chain": g => forcingChain(g, undefined, CELLS),
});

/**
 * 이 판(보이는 후보 그대로)에서 해법이 성립하는 한 수: 풀이기가 찾은 것, 없으면 풀이기의 한도 밖에서 정의대로 성립하는 것
 * @param {string} id @param {import("./logic/grid.js").Grid} grid
 */
export const stepOn = (id, grid) =>
  ALL_TECHNIQUE_BY_ID[id].find(grid) ?? (Object.hasOwn(LOOSE_FIND, id) ? LOOSE_FIND[id](grid) : null);

/**
 * 오답 보기 셋: 이 판에서 아무것도 찾지 못하는 해법 중 distractorKey 순서로 앞에서부터.
 * @param {string} technique 정답
 * @param {(id: string) => boolean} applies 이 판에서 찾는 것이 있는가
 * @param {() => number} rng
 * @param {QuizLevel} [level]
 */
export const pickDistractors = (technique, applies, rng, level) => {
  const answer = ALL_TECHNIQUE_BY_ID[technique];
  const scope = level ? new Set(QUIZ_LEVELS.find(l => l.value === level)?.ids ?? []) : null;
  const key = distractorKey(answer, scope);
  const ranked = shuffle(
    ALL_TECHNIQUES.filter(t => t.id !== technique),
    rng
  )
    .map(t => ({ id: t.id, key: key(t) }))
    .sort((a, b) => compareKeys(a.key, b.key));
  /** @type {string[]} */
  const wrong = [];
  for (const { id } of ranked) {
    if (wrong.length === QUIZ_OPTIONS - 1) break;
    if (!applies(id)) wrong.push(id);
  }
  return wrong;
};

/**
 * 문제 하나: 새로 만든 판(숫자·후보), 정답 해법의 한 수, 보기 네 개(섞음)
 * 정답이 하나뿐이어야 한다: 오답 보기는 이 판(보이는 후보 그대로)에서 성립하지 않는 해법만 쓴다(stepOn).
 * 고르는 순서는 pickDistractors — 범위 안, 같은 등급, 닮은 해법부터.
 * 끝으로 보기 넷을 모두 이 판에 다시 대어 보아, 찾는 것이 정답 하나뿐일 때만 문제로 낸다.
 * @param {{ technique: string, seed: number }} pick
 * @param {number} seed 보기 고르기·섞기에 쓰는 시드
 * @param {QuizLevel} [level] 선택한 문제 범위(오답 보기도 같은 범위에서 먼저 고른다)
 */
export const quizQuestion = ({ technique, seed: boardSeed }, seed, level) => {
  const game = generatePractice(technique, boardSeed);
  const scene = game && practiceScene(game);
  if (!game || !scene) return null;
  const rng = createRng(seed);
  const applies = (/** @type {string} */ id) =>
    Boolean(stepOn(id, { values: game.puzzle.slice(), cands: scene.cands.slice() }));
  const wrong = pickDistractors(technique, applies, rng, level);
  if (wrong.length < QUIZ_OPTIONS - 1) return null;
  const options = shuffle([technique, ...wrong], rng);
  if (options.filter(applies).join() !== technique) return null;
  return { technique, board: game.puzzle, cands: scene.cands, scene, options };
};

/** @typedef {NonNullable<ReturnType<typeof quizQuestion>>} QuizQuestion */

/** 점수 한 줄: "10문제 중 7개" + 말 한마디 @param {number} correct @param {number} total */
export const quizVerdict = (correct, total) => {
  const rate = total ? correct / total : 0;
  const word =
    rate === 1
      ? "모두 맞혔어요!"
      : rate >= 0.7
        ? "잘했어요. 틀린 해법만 연습해 봐요."
        : rate >= 0.4
          ? "반쯤 맞혔어요. 도감에서 틀린 해법을 다시 읽어 봐요."
          : "도감과 해법 연습으로 하나씩 익혀 봐요.";
  return `${total}문제 중 ${correct}개 맞혔어요. ${word}`;
};
