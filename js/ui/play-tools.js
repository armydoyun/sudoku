// "풀이 도구"·"이 판" 창의 명령 실행(AICO-04E E3, UI-03B): 창을 연 그 판(g)에 대해 "창 닫기 → Game 변경 → 저장 → 안내 → render" 같은 순서를 한 곳에 둔다.
// 창을 짜는 일(구역·제목·글·버튼 배치)은 js/ui/game.js `openTools`·`openGameMenu`가 하고, 버튼은 아래 명령 하나만 부른다(창마다 닫기만 다르다).
// 이 모듈은 화면 상태를 갖지 않는다. 판 변경은 core 함수, 저장·안내·render·새 판 명령은 부르는 쪽이 넘긴 좁은 콜백이다.
// 시계는 여기서 건드리지 않는다: 풀이 도구는 흐르고 "이 판"은 관리 창이라 멈춘다(js/ui/browser-lifecycle.js SOLVING_DIALOGS).
import {
  clearAllColors,
  clearAllNotes,
  resetNotes,
  restoreCheckpoint,
  saveCheckpoint,
  unsetNotes,
} from "../core/game.js";

/** @typedef {import("../core/game.js").Game} Game */

/**
 * @param {{
 *   g: Game,
 *   close: () => void,
 *   save: (g: Game) => void,
 *   say: (text: string) => void,
 *   render: () => void,
 *   announce: (text: string) => void,
 *   fill: (selectedOnly: boolean) => void,
 *   hintCell: (g: Game, cell: number) => void,
 *   autoCandidates: () => boolean,
 *   setAutoCandidates: (on: boolean) => void,
 *   copy: (text: string) => Promise<boolean>,
 *   practicing: () => boolean,
 *   begin: (g: Game) => void,
 *   manage: {
 *     restart: (game: Game) => Promise<boolean>,
 *     other: (game: Game) => Promise<boolean>,
 *     archive: (game: Game) => Promise<boolean>,
 *     discard: (game: Game) => Promise<boolean>,
 *   },
 *   setFavorite: (game: Game, on: boolean) => Promise<"ok" | "full" | "failed">,
 * }} o
 * g: 창을 연 판(명령은 늘 이 판에 한다) · close: 창 닫기 · save: 바뀐 판 저장(game.js `saveGame`) · say: 판 아래 안내 글(`clearHint`)
 * · fill: 후보 채우기(조건 검사는 그쪽) · hintCell: 고른 칸 힌트 찾기(창을 연 판과 칸) · practicing·begin: 해법 연습인가·같은 판을 새 시도로 다시 시작
 */
export const createToolCommands = ({
  g,
  close,
  save,
  say,
  render,
  announce,
  fill,
  hintCell,
  autoCandidates,
  setAutoCandidates,
  copy,
  practicing,
  begin,
  manage,
  setFavorite,
}) => {
  /** 판을 바꾸고 나면 늘 같은 뒤처리: 저장 → 안내 → 그리기 @param {string} text */
  const changed = text => {
    save(g);
    say(text);
    render();
  };
  /** 관리 명령이 실패했다: 창을 닫고 판은 그대로 두며 안내한다 @param {string} text */
  const failed = text => {
    close();
    say(text);
    announce(text);
  };

  return {
    /** @param {boolean} selectedOnly */
    fill(selectedOnly) {
      close();
      fill(selectedOnly);
    },
    /** 창을 닫고 버튼을 누른 순간의 칸을 본다 @param {number} cell */
    hintCell(cell) {
      close();
      hintCell(g, cell);
    },
    /** @param {boolean} on */
    automatic(on) {
      setAutoCandidates(on);
      render();
    },
    /** @param {number[]} targets */
    recalculate(targets) {
      close();
      if (!resetNotes(g, targets)) return;
      changed("선택한 칸의 후보를 다시 계산했어요.");
    },
    /** @param {number[]} targets */
    release(targets) {
      close();
      if (!unsetNotes(g, targets)) return;
      // 원래 순서 그대로: 저장한 뒤에 자동 후보 설정을 읽어 안내한다(changed(글)로 쓰면 글을 정하는 읽기가 저장보다 앞선다)
      save(g);
      say(
        autoCandidates()
          ? "선택한 칸의 메모를 해제했어요. 자동 후보가 다시 보여요."
          : "선택한 칸의 메모를 해제했어요. 자동 후보 보기를 켜면 가능한 후보가 보여요."
      );
      render();
    },
    /** 저장한 뒤에 닫는다(저장이 실패해도 창과 판 상태는 session이 알린다) */
    checkpoint() {
      saveCheckpoint(g);
      save(g);
      close();
      announce("체크포인트를 저장했어요");
    },
    restore() {
      close();
      if (!restoreCheckpoint(g)) return;
      changed("체크포인트로 돌아왔어요. 되돌리기로 복원 전 상태로 돌아갈 수 있어요.");
    },
    clearColors() {
      close();
      if (!clearAllColors(g)) return;
      changed("모든 색칠을 지웠어요. 숫자와 메모는 그대로예요. 되돌리기로 돌아갈 수 있어요.");
    },
    clearNotes() {
      close();
      if (!clearAllNotes(g)) return;
      changed("모든 메모를 지웠어요. 자동 후보도 비워 둬요. 되돌리기로 돌아갈 수 있어요.");
    },
    /**
     * 퍼즐 문자열 복사: 클립보드가 막히면 부르는 쪽이 글 칸을 보인다
     * @param {number[]} cells
     * @returns {Promise<{ text: string, ok: boolean, notice: string }>}
     */
    async copy(cells) {
      const text = cells.join("");
      const ok = await copy(text);
      return {
        text,
        ok,
        notice: ok ? "복사했어요. 0은 빈칸이에요." : "복사하지 못했어요. 글 칸의 81자리를 직접 복사해 주세요.",
      };
    },
    async restart() {
      close();
      if (await manage.restart(g)) {
        begin(g);
        announce(practicing() ? "이 연습을 처음부터 다시 해요" : "같은 판을 처음부터 다시 풀어요");
      } else failed("처음부터 다시 풀지 못했어요. 지금 판은 그대로예요.");
    },
    async other() {
      close();
      say("새 퍼즐을 만드는 중…");
      if (!(await manage.other(g))) failed("새 퍼즐을 만들지 못했어요. 지금 판은 그대로예요.");
    },
    async archive() {
      close();
      if (!(await manage.archive(g))) failed("보관하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
    },
    async discard() {
      close();
      if (!(await manage.discard(g))) failed("판을 지우지 못했어요. 지금 판은 그대로예요.");
    },
    /** @param {boolean} liked 지금 즐겨찾기인가(누르면 반대로) */
    async favorite(liked) {
      const done = await setFavorite(g, !liked);
      close();
      const text =
        done === "ok"
          ? liked
            ? "즐겨찾기를 해제했어요."
            : "원본 퍼즐을 즐겨찾기에 넣었어요."
          : done === "full"
            ? "즐겨찾기가 가득 찼어요."
            : "즐겨찾기를 저장하지 못했어요.";
      say(text);
      announce(text);
    },
  };
};
