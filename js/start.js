// 공개 문서의 시작(SAVE-02): 저장 잠금을 얻은 탭만 앱(main.js)을 조립한다. 다른 탭이 쥐고 있으면 안내만 보이고
// main.js를 평가하지 않는다 — store·session·판이 없고, 주소의 공유 링크도 건드리지 않는다. js/bundle.js가 부른다.
import { acquireWriter, writerLease } from "./app/writer.js";
import { showWriterScreen } from "./ui/writer-screen.js";

/** @param {() => Promise<unknown>} launch main.js를 지연 import한다(동적 import는 진입점에만 둔다) */
export async function start(launch) {
  // 잠금을 기다리는 동안(길어야 1초)에는 누를 수 없는 화면을 보이지 않는다
  document.body.dataset.writer = "starting";
  if ((await acquireWriter()) !== "busy" && !writerLease()?.aborted) {
    delete document.body.dataset.writer;
    return launch();
  }
  const screen = showWriterScreen("waiting", async () => {
    if ((await acquireWriter({ steal: true })) === "busy") return;
    // 앞서 얻었던 권한이 이미 끝난 문서는 새 문서로 다시 시작한다
    if (writerLease()?.aborted) return location.reload();
    screen.remove();
    await launch();
  });
}
