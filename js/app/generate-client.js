// 생성 요청(퍼즐 · 새 해법 연습 판 · 해법 퀴즈 문제 · 힌트 탐색): Worker에서 만들고(화면이 멈추지 않게), Worker를 쓸 수 없으면 이 자리에서 만든다.
// 한 파일 배포본은 자기 스크립트 글을 그대로 Worker 소스로 쓴다(js/bundle.js · tools/build.mjs).
// 개발용(ES 모듈)은 js/workers/generate.js를 모듈 Worker로 띄운다.
//
// 취소(설계 §4-6): 요청마다 AbortSignal을 받는다. 요청은 여기 줄에서 기다렸다가 Worker에 하나씩 보낸다.
// - 아직 보내지 않은 요청을 취소하면 줄에서 뺀다(Worker는 모른다).
// - Worker가 지금 하는 요청을 취소하면 Worker를 끝내고(terminate) 다음 요청 때 새로 띄운다 — 동기 연산은 중간에 멈출 수 없다.
//   Worker에는 늘 요청 하나만 있으므로 다른 요청을 잃지 않는다. 끝낸 Worker의 늦은 메시지는 버린다(Worker가 다르다).
// - 취소한 요청은 AbortError로 끝나고(isAbort), 이 자리 생성으로 넘기지 않는다. Worker 오류(실제 실패)만 이 자리에서 다시 만든다.
// - Worker가 없을 때(이 자리 생성): 시작 전이면 취소할 수 있지만, 계산 중인 동기 함수는 멈출 수 없다(끝난 결과만 버린다).
import { runTask } from "../workers/tasks.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/generator.js").Level} Level */
/** @typedef {import("../workers/tasks.js").HintGame} HintGame */
/** @typedef {import("../workers/tasks.js").TaskName} TaskName */
/**
 * @typedef {{ id: number, task: TaskName, args: any[], resolve: (r: any) => void, reject: (e: unknown) => void,
 *   signal?: AbortSignal, onAbort?: () => void, timer?: ReturnType<typeof setTimeout> }} Job
 */

export const WORKER_SOURCE_GLOBAL = "__SUDOKU_GENERATOR__";

/** @type {Worker | null} */
let worker = null;
/** Worker를 띄울 수 없다(만들기 실패·오류): 이 페이지에서는 이 자리에서 만든다 */
let broken = false;
/** 한 파일 배포본의 Worker 소스 Blob URL. 다시 띄울 때도 같은 것을 쓴다(페이지마다 하나, 지우지 않는다) */
let sourceUrl = "";
let nextId = 1;
/** @type {Job[]} 아직 보내지 않은 요청 */
const queue = [];
/** @type {Job | null} 지금 하는 요청(Worker 또는 이 자리) */
let running = null;

/** 취소한 요청의 오류 */
const abortError = () => new DOMException("요청을 취소했어요", "AbortError");
/** 취소로 끝난 요청인가(실패와 구분한다) @param {unknown} err */
export const isAbort = err => err instanceof Error && err.name === "AbortError";

/** @param {Job} job @param {(job: Job) => void} fn */
const settle = (job, fn) => {
  if (job.onAbort) job.signal?.removeEventListener("abort", job.onAbort);
  if (job.timer !== undefined) clearTimeout(job.timer);
  fn(job);
};

/** @returns {Worker | null} */
const ensureWorker = () => {
  if (worker || broken) return worker;
  try {
    // 빌드가 globalThis.__SUDOKU_BUNDLED__를 true로 바꿔 넣는다 → 아래 개발용 분기는 배포본에서 빠진다
    if (/** @type {any} */ (globalThis).__SUDOKU_BUNDLED__ === true) {
      if (!sourceUrl) {
        const source = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[
          WORKER_SOURCE_GLOBAL
        ];
        if (typeof source !== "string" || !source) throw new Error("Worker 소스가 없습니다");
        sourceUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      }
      worker = new Worker(sourceUrl);
    } else worker = new Worker(new URL("./js/workers/generate.js", document.baseURI), { type: "module" });
  } catch {
    worker = null;
    broken = true;
    return null;
  }
  const w = worker;
  w.onmessage = (/** @type {MessageEvent} */ e) => {
    const job = running;
    if (w !== worker || !job || e.data?.id !== job.id) return;
    running = null;
    settle(job, j => (e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data.result)));
    pump();
  };
  w.onerror = e => {
    e.preventDefault();
    if (w !== worker) return;
    // 실제 실패: 이 페이지에서는 Worker를 더 쓰지 않고, 하던 요청은 이 자리에서 다시 만든다
    w.terminate();
    worker = null;
    broken = true;
    const job = running;
    running = null;
    if (job) runHere(job);
    else pump();
  };
  return w;
};

/** 이 자리에서 만든다(Worker가 없을 때). 화면이 한 번 그려진 뒤에 시작한다 @param {Job} job */
const runHere = job => {
  running = job;
  job.timer = setTimeout(() => {
    job.timer = undefined;
    try {
      const result = runTask(job.task, /** @type {any} */ (job.args));
      if (running === job) settle(job, j => j.resolve(result));
    } catch (err) {
      if (running === job) settle(job, j => j.reject(err));
    }
    if (running === job) running = null;
    pump();
  }, 30);
};

/** 줄의 다음 요청을 보낸다(하나씩) */
const pump = () => {
  if (running) return;
  const job = queue.shift();
  if (!job) return;
  const w = ensureWorker();
  if (!w) return runHere(job);
  running = job;
  try {
    w.postMessage({ id: job.id, task: job.task, args: job.args });
  } catch {
    w.terminate();
    worker = null;
    broken = true;
    runHere(job);
  }
};

/** @param {Job} job */
const cancel = job => {
  const at = queue.indexOf(job);
  if (at >= 0) queue.splice(at, 1);
  else if (running === job) {
    running = null;
    // Worker가 계산 중이면 끝낸다(다음 요청이 새 Worker를 띄운다). 이 자리 생성은 시작 전이면 타이머를 지운다
    if (job.timer === undefined && worker) {
      worker.terminate();
      worker = null;
    }
  } else return;
  settle(job, j => j.reject(abortError()));
  pump();
};

/**
 * @template {TaskName} K
 * @param {K} task @param {Parameters<import("../workers/tasks.js").Tasks[K]>} args @param {AbortSignal} [signal]
 * @returns {Promise<ReturnType<import("../workers/tasks.js").Tasks[K]>>}
 */
const request = (task, args, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    /** @type {Job} */
    const job = { id: nextId++, task, args, resolve, reject, signal };
    if (signal) {
      job.onAbort = () => cancel(job);
      signal.addEventListener("abort", job.onAbort, { once: true });
    }
    queue.push(job);
    pump();
  });

/** 퍼즐 @param {number} seed @param {Level} level @param {AbortSignal} [signal] */
export const requestPuzzle = (seed, level, signal) => request("puzzle", [seed, level], signal);
/** 새 해법 연습 판(번호마다 다른 판) @param {string} technique @param {number} seed @param {AbortSignal} [signal] */
export const requestPractice = (technique, seed, signal) => request("practice", [technique, seed], signal);
/**
 * 해법 퀴즈 문제 하나
 * @param {{ technique: string, seed: number }} pick @param {number} seed
 * @param {import("../core/quiz.js").QuizLevel} [level] @param {AbortSignal} [signal]
 */
export const requestQuiz = (pick, seed, level, signal) =>
  request("quiz", level ? [pick, seed, level] : [pick, seed], signal);

/**
 * postMessage 구조화 복제에 안전한 필드만 추린다
 * @param {Game} g
 * @returns {HintGame}
 */
const pickHintGame = g => ({
  puzzle: g.puzzle,
  solution: g.solution,
  board: g.board.slice(),
  notes: g.notes.slice(),
  noteDefined: g.noteDefined.slice(),
  practiceCandidates: g.practiceCandidates,
});

/**
 * 힌트 탐색("digit": 다음 숫자, "step": 다음 한 수, "cell": 고른 칸)
 * @param {"digit" | "step" | "cell"} kind
 * @param {Game} g
 * @param {AbortSignal} [signal]
 * @param {number} [cell] "cell"일 때 볼 칸
 */
export const requestHint = (kind, g, signal, cell) =>
  kind === "digit"
    ? request("hint", [pickHintGame(g)], signal)
    : kind === "step"
      ? request("nextStep", [pickHintGame(g)], signal)
      : request("cellHint", [pickHintGame(g), /** @type {number} */ (cell)], signal);
