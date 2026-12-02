// 퍼즐 생성 Worker: 무거운 생성(논리 풀이기로 난이도 재기)을 화면 밖에서. 메시지 { id, seed, level } → { id, result } | { id, error }
import { generatePuzzle } from "../core/generator.js";

self.onmessage = (/** @type {MessageEvent} */ e) => {
  const { id, seed, level } = e.data ?? {};
  try {
    self.postMessage({ id, result: generatePuzzle(seed, level) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
