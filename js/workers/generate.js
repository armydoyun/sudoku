// 생성 Worker: 무거운 일(js/workers/tasks.js)을 화면 밖에서. 메시지 { id, task, args } → { id, result } | { id, error }
import { runTask } from "./tasks.js";

self.onmessage = (/** @type {MessageEvent} */ e) => {
  const { id, task, args } = e.data ?? {};
  try {
    self.postMessage({ id, result: runTask(task, args) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
