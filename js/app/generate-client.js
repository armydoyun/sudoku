// 퍼즐 생성 요청: Worker에서 만들고(화면이 멈추지 않게), Worker를 쓸 수 없으면 이 자리에서 만든다.
// 한 파일 배포본은 압축된 Worker 소스를 포함한다(tools/build.mjs).
// 개발용(ES 모듈)은 js/workers/generate.js를 모듈 Worker로 띄운다.
import { generatePuzzle } from "../core/generator.js";

/** @typedef {import("../core/generator.js").Level} Level */
/** @typedef {ReturnType<typeof generatePuzzle>} Generated */

export const WORKER_SOURCE_GLOBAL = "__SUDOKU_GENERATOR__";

/** @type {Worker | null} */
let worker = null;
/** @type {Promise<void> | undefined} */
let workerStartup;
let nextId = 1;
/** @type {Map<number, { resolve: (r: Generated) => void, reject: (e: Error) => void, seed: number, level: Level }>} */
const pending = new Map();

/** 이 자리에서 만든다(Worker가 없을 때). 화면이 한 번 그려진 뒤에 시작한다 */
const generateHere = (/** @type {number} */ seed, /** @type {Level} */ level) =>
  new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(generatePuzzle(seed, level));
      } catch (err) {
        reject(err);
      }
    }, 30)
  );

/** Worker가 죽으면 기다리던 요청은 이 자리에서 만든다 */
const failAll = () => {
  worker?.terminate();
  worker = null;
  for (const [id, p] of pending) {
    pending.delete(id);
    generateHere(p.seed, p.level).then(p.resolve, p.reject);
  }
};

const startWorker = async () => {
  try {
    // 빌드가 globalThis.__SUDOKU_BUNDLED__를 true로 바꿔 넣는다 → 아래 개발용 분기는 배포본에서 빠진다
    if (/** @type {any} */ (globalThis).__SUDOKU_BUNDLED__ === true) {
      const source = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[WORKER_SOURCE_GLOBAL];
      const compressed = Uint8Array.from(atob(String(source)), c => c.charCodeAt(0));
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
      const script = await new Response(stream).blob();
      worker = new Worker(URL.createObjectURL(new Blob([script], { type: "text/javascript" })));
    } else worker = new Worker(new URL("./js/workers/generate.js", document.baseURI), { type: "module" });
    worker.onmessage = (/** @type {MessageEvent} */ e) => {
      const p = pending.get(e.data?.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result);
    };
    worker.onerror = e => {
      e.preventDefault();
      failAll();
    };
  } catch {
    worker = null;
  }
};

/**
 * @param {number} seed
 * @param {Level} level
 * @returns {Promise<Generated>}
 */
export const requestPuzzle = async (seed, level) => {
  await (workerStartup ??= startWorker());
  const w = worker;
  if (!w) return generateHere(seed, level);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, seed, level });
    w.postMessage({ id, seed, level });
  });
};
