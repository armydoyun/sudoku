// 공개 문서의 시작(SAVE-02): 저장 잠금을 얻은 탭만 앱(main.js)을 조립한다. 다른 탭이 쥐고 있으면 안내만 보이고
// main.js를 평가하지 않는다 — store·session·판이 없고, 주소의 공유 링크도 건드리지 않는다. js/bundle.js가 부른다.
import { acquireWriter, settleWrites, writerLease } from "./app/writer.js";
import { showWriterScreen } from "./ui/writer-screen.js";

/** @param {() => Promise<unknown>} launch main.js를 지연 import한다(동적 import는 진입점에만 둔다) */
export async function start(launch) {
  // 첫 화면은 잠금을 얻고(길어야 1초), 게임을 조립하며 접수한 저장(읽지 못한 원문 보관)까지 끝난 뒤에 보인다.
  // 저장 탭은 쓰기마다 소유를 묻기 때문에, 먼저 보이면 그 저장보다 사용자의 조작이 앞설 수 있다
  const open = async () => {
    document.body.dataset.writer = "starting";
    try {
      await launch();
    } catch (error) {
      // 조립이 중간에 멈췄다: 빈 화면 대신 안내를 보인다. 저장된 값은 건드리지 않고, 오류는 지금처럼 콘솔에 남긴다
      showWriterScreen("failed", async () => location.reload());
      throw error;
    }
    await settleWrites();
    if (document.body.dataset.writer === "starting") delete document.body.dataset.writer; // 그새 넘겨줬으면 안내를 둔다
  };
  if ((await acquireWriter()) !== "busy" && !writerLease()?.aborted) return open();
  const screen = showWriterScreen("waiting", async () => {
    if ((await acquireWriter({ steal: true })) === "busy") return;
    // 앞서 얻었던 권한이 이미 끝난 문서는 새 문서로 다시 시작한다
    if (writerLease()?.aborted) return location.reload();
    screen.remove();
    await open();
  });
}
