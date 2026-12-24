// 따라 하며 배우기: 첫 화면의 한 줄과 단계 목록 대화상자. 단계와 안내 글은 js/core/tutorial.js.
import { menuRow } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { TUTORIAL } from "../core/tutorial.js";

/** @typedef {ReturnType<typeof import("../core/tutorial.js").tutorialProgress>} TutorialProgress */

/**
 * 첫 화면의 한 줄: "따라 하며 배우기 · 2/4"
 * @param {TutorialProgress} progress @param {() => void} onOpen
 * @param {string} [id] 첫 화면에 두 번 나온다: 플레이 탭의 바로가기(기본값)와 학습 탭의 줄
 */
export const tutorialRow = (progress, onOpen, id = "open-tutorial") =>
  menuRow({
    id,
    title: "따라 하며 배우기",
    desc:
      progress.count === TUTORIAL.length
        ? "네 단계를 모두 마쳤어요. 다시 볼 수 있어요"
        : "처음이라면 규칙과 조작을 네 단계로 익혀요",
    meta: `${progress.count}/${TUTORIAL.length}`,
    onClick: onOpen,
  });

/**
 * 단계 목록: 단계마다 [번호 | 이름·설명 | 완료]. 누르면 그 단계를 연다
 * @param {HTMLDialogElement} dialog
 * @param {{ progress: TutorialProgress, onPick: (index: number) => void }} o
 */
export const openTutorial = (dialog, { progress, onPick }) => {
  const rows = TUTORIAL.map((lesson, index) =>
    menuRow({
      index: index + 1,
      title: lesson.title,
      desc: lesson.desc,
      meta: progress.done[index] ? "완료" : "",
      "data-lesson": lesson.technique,
      onClick: () => {
        dialog.close();
        onPick(index);
      },
    })
  );
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section" },
      el("p", {
        class: "field-help",
        text: "단계마다 작은 판 하나를 풀어요. 푸는 동안 판 옆에 할 일이 보이고, 한 단계를 마치면 결과 카드의 ‘다음 퍼즐’로 다음 단계가 열려요. 순서대로 하지 않아도 돼요.",
      }),
      el("div", { class: "menu-list tutorial-list" }, ...rows)
    )
  );
  const status = el("p", { class: "notice-slot", role: "status" });
  status.textContent = `${progress.count}/${TUTORIAL.length}단계 완료`;
  fillDialog(dialog, { title: "따라 하며 배우기", body, notice: status, actions: [], closeId: "tutorial-close" });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
    once: true,
  });
  dialog.showModal();
  /** @type {HTMLElement | undefined} */ (rows[progress.next])?.focus();
};
