// 브라우저 탐색·생명주기: 뒤로가기 기록 칸(history guard), 관리 창과 인쇄에 맞춘 풀이 시계 hold/release.
// 상태(ignoredPops·lengthAtBack)는 이 모듈만 소유한다. 게임·메뉴는 main이 좁은 콜백으로 넘긴다(이 모듈은 main·game을 import하지 않는다).
import { hasLink } from "../app/links.js";

// ---- 브라우저·휴대폰 뒤로가기(tetri-sharp와 같은 방식) ----
// 게임 화면이거나 대화상자가 열려 있으면 기록에 칸 하나(BACK_KEY)를 넣어 둔다. 뒤로가기는 그 칸을 빼면서
// 페이지를 떠나는 대신 앱 안에서 한 단계 물러난다: 대화상자 닫기 → 힌트 닫기 → 다중 선택 해제 → 일시정지 → 메뉴.
// 첫 화면에 대화상자 없이 있을 때만 원래대로 페이지를 떠난다. 진행 중인 판은 늘 저장돼 있어 메뉴로 가도 잃지 않는다.
const BACK_KEY = "sudokuBack";

// 풀이 도구(후보 메모·체크포인트·한꺼번에 지우기)는 풀이라 시계가 흐른다. 이 판·설정·도움말·기록·인쇄·저장 상태 같은 그 밖의 창이 하나라도 열려 있으면
// 시계를 멈추고 판을 가린다. 창마다가 아니라 "관리 창이 열려 있는가"로 맞추므로 겹쳐 열거나 Esc로 닫아도 같다(설계 §4-7)
const SOLVING_DIALOGS = new Set(["play-tools"]);

/**
 * 한 번만 설치한다(이벤트 등록 순서·초기 sync 시점은 호출자가 정한다).
 * back: 게임 화면에서 한 단계 물러난다(물러날 것이 없으면 false). showMenu: 더 물러날 곳이 없으면 메뉴로.
 * hold·release: 풀이 시계를 멈추고 다시 흐르게 한다(이유 문자열별로 겹쳐 센다).
 * @param {{ back: () => boolean, showMenu: () => void, hold: (reason: "dialog" | "print") => void, release: (reason: "dialog" | "print") => void }} deps
 * @returns {{ syncBackGuard: () => void }} 설치 직후 첫 화면 상태를 맞출 때와 주소의 공유 링크를 꺼낸 뒤에만 쓴다
 */
export const installBrowserLifecycle = ({ back, showMenu, hold, release }) => {
  /** 앱이 칸을 치우려고 부른 history.back()의 popstate 수(사용자의 뒤로가기와 구분) */
  let ignoredPops = 0;
  /** 그 back()을 부를 때의 기록 수. 기다리는 동안 새 칸이 더해졌는지 본다 */
  let lengthAtBack = 0;
  const marked = () => history.state?.[BACK_KEY] === true;
  /** Navigation API(없는 브라우저는 undefined — 물려받은 표시를 가릴 수 없어 그대로 믿는다) */
  const navigation = /** @type {any} */ (window).navigation;
  /**
   * 새로고침 전 문서에서 물려받은 표시가 있는 칸. 칸을 얹는 pushState가 새로고침과 겹치면 칸은 더해지지 않고 원래 칸에 표시만 남거나,
   * 이 문서가 보는 기록과 브라우저의 기록이 어긋난다. 그 표시를 믿고 back()을 부르면 앱 밖으로 나간다
   */
  const inheritedKey = marked() ? (navigation?.currentEntry?.key ?? null) : null;
  const inherited = () => inheritedKey !== null && navigation.currentEntry?.key === inheritedKey;
  const backGuarded = () => marked() && !inherited();
  /** 치울 칸이 없다: 표시만 지우고 이 칸에 남는다 */
  const unmark = () => {
    if (!marked()) return;
    const state = { ...history.state };
    delete state[BACK_KEY];
    history.replaceState(state, "");
  };
  /** 물려받은 표시를 치운다: 아래 칸이 이 앱의 것일 때만, 몇 칸 뒤가 아니라 그 칸을 짚어 간다(없는 칸이면 거절될 뿐 떠나지 않는다) */
  const dropInherited = () => {
    const below = navigation.entries()[navigation.currentEntry.index - 1];
    if (!below?.sameDocument) return unmark();
    ignoredPops++;
    lengthAtBack = history.length;
    const { committed, finished } = navigation.traverseTo(below.key);
    finished.catch(() => {});
    committed.catch(() => {
      ignoredPops--;
      unmark();
      syncBackGuard();
    });
  };
  const needsBackGuard = () =>
    document.body.dataset.screen !== "menu" || document.querySelector("dialog[open]") !== null;
  const syncBackGuard = () => {
    if (ignoredPops) return;
    // 공유 링크의 popstate는 hashchange보다 먼저 온다. 링크를 꺼내기 전에 칸을 얹으면 아래 칸에 해시가 남아,
    // 나중에 칸을 치우는 back()이 그리로 돌아가 같은 링크를 다시 받는다. main이 링크를 꺼낸 뒤 다시 부른다
    if (hasLink()) return;
    try {
      if (needsBackGuard() && !backGuarded()) history.pushState({ ...(history.state ?? {}), [BACK_KEY]: true }, "");
      else if (!needsBackGuard() && marked()) {
        if (inherited()) return dropInherited();
        ignoredPops++;
        lengthAtBack = history.length;
        history.back();
      }
    } catch {
      /* 기록을 바꿀 수 없는 환경이면 뒤로가기는 원래대로 페이지를 떠난다 */
    }
  };

  /** 뒤로가기 한 번: 맨 위 대화상자부터 닫고, 게임 화면이면 한 단계씩, 더 없으면 메뉴로 */
  const goBackInApp = () => {
    const top = /** @type {HTMLDialogElement[]} */ ([...document.querySelectorAll("dialog[open]")]).at(-1);
    if (top) {
      // requestClose는 Esc처럼 cancel을 거쳐 닫는다(키 입력을 기다리는 중이면 대화상자가 닫기를 막는다)
      const dialog = /** @type {any} */ (top);
      if (typeof dialog.requestClose === "function") dialog.requestClose();
      else top.close();
      return;
    }
    if (document.body.dataset.screen === "play" && !back()) showMenu();
  };

  const syncClockHold = () => {
    const managing = [...document.querySelectorAll("dialog[open]")].some(d => !SOLVING_DIALOGS.has(d.id));
    if (managing) hold("dialog");
    else release("dialog");
  };
  window.addEventListener("beforeprint", () => hold("print"));
  window.addEventListener("afterprint", () => release("print"));

  // 화면(body[data-screen])이 바뀌거나 대화상자가 열리고 닫힐 때마다 칸과 시계를 맞춘다
  new MutationObserver(() => {
    syncBackGuard();
    syncClockHold();
  }).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "data-screen"],
  });

  window.addEventListener("popstate", () => {
    if (ignoredPops) {
      // 칸을 치우는 중에 공유 링크를 열면 해시가 바뀌며 기록이 늘고 popstate가 먼저 온다. 기다리던 back()이 아니므로 세지 않는다
      // (세면 뒤늦은 back()을 사용자의 뒤로가기로 여겨 방금 연 판에서 메뉴로 돌아간다 — U6-7)
      if (history.length > lengthAtBack) {
        lengthAtBack = history.length;
        return;
      }
      ignoredPops--;
      syncBackGuard();
      return;
    }
    goBackInApp();
    syncBackGuard();
  });

  return { syncBackGuard };
};
