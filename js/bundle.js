// 한 파일 배포본(tools/build.mjs)의 진입점. 같은 스크립트가 페이지에서는 게임(main.js)을, Worker 안에서는 퍼즐 생성기를 돈다.
// 생성기 소스를 따로 한 벌 더 담지 않고, 이 스크립트 글을 그대로 Blob Worker로 다시 띄운다(js/app/generate-client.js) —
// 배포본에 생성기·풀이기가 두 번 들어가지 않는다. 개발용(ES 모듈)도 이 파일을 열고 Worker는 js/workers/generate.js다.
import { WORKER_SOURCE_GLOBAL } from "./app/generate-client.js";

if (typeof document === "undefined") {
  // Worker: 메시지를 받는 생성기만 켠다(화면 코드는 불러오지 않는다)
  import("./workers/generate.js");
} else {
  // 페이지: 지금 실행 중인 인라인 스크립트의 글을 Worker 소스로 남겨 두고 게임을 시작한다
  /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[WORKER_SOURCE_GLOBAL] =
    document.currentScript?.textContent ?? "";
  // 저장 잠금을 얻은 뒤에 게임을 조립한다(js/start.js — SAVE-02). 개발용 index.html도 이 파일을 연다.
  // 조립은 load 뒤라서, 리스너가 없는 버튼이 눌리지 않게 여기서 곧바로 첫 화면을 가린다
  document.body.dataset.writer = "starting";
  import("./start.js").then(({ start }) => start(() => import("./main.js")));
}
