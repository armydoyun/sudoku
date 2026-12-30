// 난이도와 퍼즐의 이름: 첫 화면·게임 머리글·공유·인쇄·보관함·받은 링크가 모두 여기서 이름을 만든다.
// 화면마다 문장을 따로 조립하면 형식이 어긋나기 쉬워 한 곳에 둔다.
import { EASTER_MONSTER } from "./easter-egg.js";
import { dailyLabel } from "../core/daily.js";
import { LEVELS } from "../core/difficulty.js";
import { techniqueName } from "../core/hint.js";
import { formatTime } from "../core/time.js";

/** @typedef {import("../core/generator.js").Level} Difficulty */

/** 난이도 이름과 설명(목록 줄·세그먼트·계기판이 같이 쓴다). 난이도는 꼭 필요한 해법으로 정한다 — docs/SOLVING_TECHNIQUES.md */
export const DIFFICULTY_INFO = Object.freeze({
  intro: { name: "입문", desc: "싱글 · 숫자 42개 이상" },
  easy: { name: "쉬움", desc: "싱글 · 숫자 34~41개" },
  medium: { name: "보통", desc: "중급 해법 1~2번" },
  "medium-plus": { name: "보통+", desc: "중급 해법 3번 이상" },
  hard: { name: "어려움", desc: "고급 해법 1번" },
  "hard-plus": { name: "어려움+", desc: "고급 해법 2번 이상" },
  expert: { name: "전문가", desc: "전문가 해법 1~2번" },
  "expert-plus": { name: "전문가+", desc: "전문가 해법 3번 이상" },
  master: { name: "마스터", desc: "확장 해법(지느러미 피시·3D Medusa·ALS 체인 등) 필요" },
});

export const DIFFICULTY_ORDER = LEVELS;

/** 첫 화면 난이도 목록의 묶음(필요한 해법 등급). 목록을 훑을 때 원하는 구간을 빨리 찾게 얇은 구분선으로 나눈다 */
export const DIFFICULTY_GROUPS = Object.freeze([
  { id: "basic", name: "기초", levels: /** @type {Difficulty[]} */ (["intro", "easy"]) },
  { id: "intermediate", name: "중급", levels: /** @type {Difficulty[]} */ (["medium", "medium-plus"]) },
  { id: "advanced", name: "고급", levels: /** @type {Difficulty[]} */ (["hard", "hard-plus"]) },
  { id: "expert", name: "전문가", levels: /** @type {Difficulty[]} */ (["expert", "expert-plus", "master"]) },
]);

/** 난이도 이름("보통+") @param {Difficulty} difficulty */
export const levelName = difficulty => DIFFICULTY_INFO[difficulty].name;

/** @typedef {{ difficulty: Difficulty, seed: number, daily?: string | null, custom?: boolean, puzzle?: number[] }} PuzzleId */

/** 이스터 에그 퍼즐인가: 직접 입력한 판이 Easter Monster면 "직접 입력" 대신 그 이름으로 부른다 @param {PuzzleId} p */
const easterMonster = ({ custom = false, puzzle }) => custom && puzzle?.join("") === EASTER_MONSTER;

/**
 * 머리글·이어서 하기 카드의 제목 조각: [오늘의 퍼즐 날짜] [직접 입력] 난이도 [No. 번호].
 * 보이는 곳에서 " · "로 잇는다. 직접 입력한 퍼즐은 번호가 없다
 * @param {PuzzleId} p
 * @returns {string[]}
 */
export const titleParts = p => {
  const { difficulty, seed, daily = null, custom = false } = p;
  return [
    ...(daily ? [`오늘의 퍼즐 ${dailyLabel(daily)}`] : []),
    ...(custom ? [easterMonster(p) ? "Easter Monster" : "직접 입력"] : []),
    levelName(difficulty),
    ...(custom ? [] : [`No. ${seed}`]),
  ];
};

/** 해법 연습 판의 이름(머리글·인쇄 제목): "해법 연습 · X-Wing" @param {string} technique */
export const practiceTitle = technique => `해법 연습 · ${techniqueName(technique)}`;

/**
 * 한 줄 이름(공유 글·인쇄 제목·보관함): "오늘의 퍼즐 12월 3일(보통)", "직접 입력한 퍼즐(보통)", "보통 No. 12345"
 * @param {PuzzleId} p
 */
export const puzzleName = p => {
  const { difficulty, seed, daily = null, custom = false } = p;
  return daily
    ? `오늘의 퍼즐 ${dailyLabel(daily)}(${levelName(difficulty)})`
    : custom
      ? `${easterMonster(p) ? "Easter Monster" : "직접 입력한 퍼즐"}(${levelName(difficulty)})`
      : `${levelName(difficulty)} No. ${seed}`;
};

/**
 * 받은 도전 기록: "도전 12:34" · 보낸 사람이 힌트를 썼으면 "도전 12:34 · 힌트 2"
 * @param {import("../app/links.js").Challenge} challenge
 */
export const challengeName = ({ t, h }) => `도전 ${formatTime(t * 1000)}${h ? ` · 힌트 ${h}` : ""}`;
