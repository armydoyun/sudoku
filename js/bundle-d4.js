// 비공개 검증 build(npm run build:d4 → deploy-d4/index.html)의 진입점(SAVE-01D4). 공개 배포본은 js/bundle.js다 — 이 파일은 Pages에 올리지 않는다.
// 공개 진입점과 같은 갈래: Worker에서는 생성기만 켜고(저장 시작·화면 조립·전환 없음), 페이지에서는 지금 스크립트 글을 Worker 소스로 남긴 뒤
// 저장 시작(js/startup-d4.js)을 부른다. main.js는 시작 판정이 legacy·idb로 끝나 인계를 맡긴 뒤에만 지연 import한다(top-level await 없음).
import { WORKER_SOURCE_GLOBAL } from "./app/generate-client.js";

if (typeof document === "undefined") {
  import("./workers/generate.js");
} else {
  // document.currentScript는 이 동기 구간에서만 이 스크립트다 — 비동기 시작 전에 확보한다
  /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[WORKER_SOURCE_GLOBAL] =
    document.currentScript?.textContent ?? "";
  import("./startup-d4.js").then(({ startD4 }) => startD4(() => import("./main.js")));
}
