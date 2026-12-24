// 단계별 코스: 첫 화면의 한 줄과 단계 지도(장마다 단계 목록). 단계 구성은 js/core/course.js.
import { menuRow } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { COURSE, COURSE_CHAPTERS } from "../core/course.js";
import { techniqueName } from "../core/hint.js";
import { DIFFICULTY_INFO, levelName } from "./puzzle-names.js";

/** @typedef {ReturnType<typeof import("../core/course.js").courseProgress>} CourseProgress */
/** @typedef {import("../core/course.js").CourseStage} CourseStage */

/** 단계 이름: "보통 퍼즐 · No. 12345" / "해법 익히기 · 포인팅" */
export const stageTitle = (/** @type {CourseStage} */ stage) =>
  stage.kind === "practice" ? `해법 익히기 · ${techniqueName(stage.technique)}` : `${levelName(stage.difficulty)} 퍼즐`;

/**
 * 첫 화면의 한 줄: "단계별 코스 · 12/50"
 * @param {CourseProgress} progress @param {() => void} onOpen
 */
export const courseRow = (progress, onOpen) =>
  menuRow({
    id: "open-course",
    title: "단계별 코스",
    desc:
      progress.count === COURSE.length
        ? "50단계를 모두 마쳤어요"
        : `입문에서 마스터까지 차례로 · 다음: ${stageTitle(COURSE[progress.open])}`,
    meta: `${progress.count}/${COURSE.length}`,
    onClick: onOpen,
  });

/**
 * 단계 지도: 장(난이도)마다 단계 목록. 끝낸 단계는 "완료", 아직 열리지 않은 단계는 "자유 연습"(설계 §7-3):
 * 순서와 추천은 그대로이고, 잠긴 단계도 미리 해 볼 수 있다(끝내도 앞 단계는 완료로 바뀌지 않는다)
 * @param {HTMLDialogElement} dialog
 * @param {{ progress: CourseProgress, onPick: (index: number, free: boolean) => void }} o
 *   onPick의 free: 아직 열리지 않은 단계를 골랐다(해법 익히기는 상세를 이 목록 위에 열 수 있게 창을 닫지 않는다)
 */
export const openCourse = (dialog, { progress, onPick }) => {
  /** @type {HTMLButtonElement[]} */
  const rows = [];
  const chapters = COURSE_CHAPTERS.map((difficulty, chapter) => {
    const stages = COURSE.flatMap((stage, index) => (stage.chapter === chapter ? [[stage, index]] : []));
    const finished = stages.filter(([, index]) => progress.done[/** @type {number} */ (index)]).length;
    return el(
      "section",
      { class: "course-chapter", "data-chapter": String(chapter + 1) },
      el(
        "h3",
        { class: "records-subtitle" },
        `${chapter + 1}장 · ${levelName(difficulty)}`,
        el("small", { class: "course-chapter-meta num", text: ` ${finished}/${stages.length}` })
      ),
      el(
        "div",
        { class: "menu-list" },
        ...stages.map(([stage, index]) => {
          const i = /** @type {number} */ (index);
          const s = /** @type {CourseStage} */ (stage);
          const row = menuRow({
            index: i + 1,
            title: stageTitle(s),
            desc:
              s.kind === "practice"
                ? "이 장부터 쓰는 해법을 연습 판에서 익혀요"
                : `No. ${s.seed} · ${DIFFICULTY_INFO[s.difficulty].desc}`,
            meta: progress.done[i] ? "완료" : i === progress.open ? "다음" : i > progress.open ? "자유 연습" : "",
            "data-stage": String(i + 1),
            ...(i > progress.open && !progress.done[i] ? { "data-locked": "true" } : {}),
            ...(i === progress.open && !progress.done[i] ? { "aria-current": "step" } : {}),
            onClick: () => {
              const free = i > progress.open && !progress.done[i];
              if (!free || s.kind !== "practice") dialog.close();
              onPick(i, free);
            },
          });
          rows.push(row);
          return row;
        })
      )
    );
  });
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section course" },
      el("p", {
        class: "field-help",
        text: "장마다 그 난이도에서 새로 쓰는 해법을 연습 판에서 익힌 뒤, 정해진 번호의 퍼즐을 풀어요. 앞 단계를 끝내야 다음 단계가 열리고, 한 단계를 마치면 결과 카드의 ‘다음 퍼즐’로 다음 단계가 열려요. 코스 퍼즐도 기록에 들어가요. 아직 열리지 않은 단계는 ‘자유 연습’으로 미리 해 볼 수 있어요. 끝내면 그 단계는 완료로 적히지만 앞 단계는 그대로예요.",
      }),
      el("div", { class: "course-chapters" }, ...chapters)
    )
  );
  const status = el("p", { class: "notice-slot", role: "status" });
  status.textContent = `${progress.count}/${COURSE.length}단계 완료`;
  fillDialog(dialog, { title: "단계별 코스", body, notice: status, actions: [], closeId: "course-close" });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
    once: true,
  });
  dialog.showModal();
  const current = rows[progress.open];
  current?.focus();
  current?.scrollIntoView({ block: "center" });
};
