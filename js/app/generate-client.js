// 생성 요청(퍼즐 · 새 해법 연습 판 · 해법 퀴즈 문제): Worker에서 만들고(화면이 멈추지 않게), Worker를 쓸 수 없으면 이 자리에서 만든다.
// 한 파일 배포본은 자기 스크립트 글을 그대로 Worker 소스로 쓴다(js/bundle.js · tools/build.mjs).
// 개발용(ES 모듈)은 js/workers/generate.js를 모듈 Worker로 띄운다.
import { runTask } from "../workers/tasks.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/generator.js").Level} Level */
/** @typedef {import("../workers/tasks.js").HintGame} HintGame */
/** @typedef {import("../workers/tasks.js").TaskName} TaskName */

export const WORKER_SOURCE_GLOBAL = "__SUDOKU_GENERATOR__";

/** @type {Worker | null} */
let worker = null;
/** @type {Promise<void> | undefined} */
let workerStartup;
let nextId = 1;
/** @type {number | null} */
let betaRequestId = null;
/** @type {Map<number, { resolve: (r: any) => void, reject: (e: Error) => void, task: TaskName, args: any[] }>} */
const pending = new Map();

/** 이 자리에서 만든다(Worker가 없을 때). 화면이 한 번 그려진 뒤에 시작한다 @param {TaskName} task @param {any[]} args */
const generateHere = (task, args) =>
  new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(runTask(task, /** @type {any} */ (args)));
      } catch (err) {
        reject(err);
      }
    }, 30)
  );

/** @param {TaskName} task @param {any[]} args */
const fallback = (task, args) => generateHere(task, task === "nextStep" ? [args[0]] : args);

/** @param {number} id */
const takePending = id => {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  if (betaRequestId === id) betaRequestId = null;
  return entry;
};

/** Worker가 죽으면 기다리던 요청은 이 자리에서 만든다 */
const failAll = () => {
  worker?.terminate();
  worker = null;
  for (const [id, p] of pending) {
    takePending(id);
    fallback(p.task, p.args).then(p.resolve, p.reject);
  }
};

const startWorker = async () => {
  try {
    // 빌드가 globalThis.__SUDOKU_BUNDLED__를 true로 바꿔 넣는다 → 아래 개발용 분기는 배포본에서 빠진다
    if (/** @type {any} */ (globalThis).__SUDOKU_BUNDLED__ === true) {
      const source = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[WORKER_SOURCE_GLOBAL];
      if (typeof source !== "string" || !source) throw new Error("Worker 소스가 없습니다");
      worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
    } else worker = new Worker(new URL("./js/workers/generate.js", document.baseURI), { type: "module" });
    const started = worker;
    started.onmessage = (/** @type {MessageEvent} */ e) => {
      const p = takePending(e.data?.id);
      if (!p) return;
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result);
    };
    started.onerror = e => {
      e.preventDefault();
      if (worker === started) failAll();
    };
  } catch {
    worker = null;
  }
};

/**
 * @template {TaskName} K
 * @param {K} task @param {Parameters<import("../workers/tasks.js").Tasks[K]>} args
 * @returns {Promise<ReturnType<import("../workers/tasks.js").Tasks[K]>>}
 */
const request = async (task, args) => {
  await (workerStartup ??= startWorker());
  const w = worker;
  if (!w) return fallback(task, args);
  const id = nextId++;
  const nextStepArgs = /** @type {Parameters<import("../workers/tasks.js").Tasks["nextStep"]>} */ (args);
  const useBeta = task === "nextStep" && nextStepArgs[1]?.simplifyForcingHints === true && betaRequestId === null;
  const sentArgs = task === "nextStep" && !useBeta ? [args[0]] : args;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, task, args: sentArgs });
    if (useBeta) betaRequestId = id;
    try {
      w.postMessage({ id, task, args: sentArgs });
    } catch (error) {
      takePending(id);
      if (task === "nextStep") fallback(task, sentArgs).then(resolve, reject);
      else reject(error);
    }
  });
};

/** 퍼즐 @param {number} seed @param {Level} level */
export const requestPuzzle = (seed, level) => request("puzzle", [seed, level]);
/** 새 해법 연습 판(번호마다 다른 판) @param {string} technique @param {number} seed */
export const requestPractice = (technique, seed) => request("practice", [technique, seed]);
/** 해법 퀴즈 문제 하나 @param {{ technique: string, seed: number }} pick @param {number} seed @param {import("../core/quiz.js").QuizLevel} [level] */
export const requestQuiz = (pick, seed, level) => request("quiz", level ? [pick, seed, level] : [pick, seed]);

/**
 * postMessage 구조화 복제에 안전한 필드만 추린다
 * @param {Game} g
 * @returns {HintGame}
 */
const pickHintGame = g => ({
  puzzle: g.puzzle.slice(),
  solution: g.solution.slice(),
  board: g.board.slice(),
  notes: g.notes.slice(),
});

/**
 * 힌트 탐색("digit": 다음 숫자, "step": 다음 한 수)
 * @param {"digit" | "step"} kind
 * @param {Game} g
 * @param {import("../core/hint.js").NextStepOptions} [options]
 */
export const requestHint = (kind, g, { simplifyForcingHints = false } = {}) => {
  const snapshot = pickHintGame(g);
  return kind === "digit"
    ? request("hint", [snapshot])
    : request("nextStep", [snapshot, { simplifyForcingHints: simplifyForcingHints === true }]);
};
