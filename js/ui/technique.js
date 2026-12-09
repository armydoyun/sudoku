// 해법 상세(설계 §7-1): 도감·퀴즈·결과·코스가 함께 쓰는 한 화면. 요약·이름의 뜻·익히기 안내·고정 예제(읽기 전용)를
// 데이터에 따라 그린다 — 50개 해법마다 새 화면을 만들지 않는다. 여기서는 저장소에 아무것도 쓰지 않고, 연습은 명시적으로 눌러야 시작한다.
import { button } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { staticBoard } from "./static-board.js";
import { bindLocationPeek } from "./hint-peek.js";
import { renderExplanation } from "./hint-scene.js";
import { COURSE_INTRO } from "../core/course.js";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { explainStep } from "../core/hint-explanation.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";
import { createPractice, practiceScene } from "../core/practice.js";
import { SKILL_LABEL, skillLevel, skillSummary } from "../core/skills.js";

/** 익히기 안내의 줄마다 이름(js/core/course.js: ① 모양과 성립 조건 ② 결론이 나오는 이유 ③ 헷갈리기 쉬운 점) */
const INTRO_LABELS = ["성립 조건", "결론의 이유", "헷갈리기 쉬운 점"];

/** 도감의 묶음 이름(기초·중급·고급·전문가·확장) @param {string} id */
const groupLabel = id => {
  const group = GLOSSARY_GROUPS.find(g => g.ids.includes(id));
  return group ? (group.key === "extra" ? "확장" : group.name) : "";
};

/** @param {string} id */
export const techniqueTitle = id => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  return en && en !== name ? `${name} · ${en}` : name;
};

/**
 * 고정 예제 하나: 정해 둔 예제 판(createPractice(id, 0))과 그 해법의 설명 장면들. 만들 수 없으면 null
 * @param {string} id
 */
const exampleOf = id => {
  try {
    const game = createPractice(id, 0);
    const scene = game && practiceScene(game);
    if (!game || !scene) return null;
    const frames = explainStep(scene, game.board);
    return frames.length ? { game, scene, frames } : null;
  } catch {
    return null;
  }
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   id: string,
 *   practiced: boolean,
 *   progress: import("../core/skills.js").TechniqueProgress,
 *   onPractice: (id: string) => void,
 *   returnLabel?: string,
 * }} o
 *   practiced: 기존 "한 번 이상 끝냄" · progress: 해법 학습 요약 · onPractice: 연습하기(명시적으로 눌렀을 때만) ·
 *   returnLabel: 닫기 버튼 이름(어디로 돌아가는지, 없으면 "닫기")
 */
export const openTechnique = (dialog, { id, practiced, progress, onPractice, returnLabel }) => {
  const technique = ALL_TECHNIQUE_BY_ID[id];
  if (!technique) return false;
  const level = skillLevel(practiced, progress);
  const summary = skillSummary(progress);
  const intro = (COURSE_INTRO[id] ?? "").split("\n").filter(Boolean);

  const status = el("p", {
    class: "field-help technique-status",
    text: [groupLabel(id), SKILL_LABEL[level], summary].filter(Boolean).join(" · "),
  });
  const example = el("section", { class: "technique-example", "aria-label": "고정 예제" });
  const notice = el("p", { class: "notice-slot", role: "status" });

  const practice = button({
    id: "technique-practice",
    label: "연습하기",
    icon: "play",
    variant: "primary",
    onClick: () => {
      dialog.close();
      onPractice(id);
    },
  });
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section technique-detail", "data-technique": id },
      status,
      el("p", { class: "technique-summary", text: SUMMARY[id] ?? "" }),
      el("p", { class: "field-help", text: NAME_NOTE[id] ? `이름 · ${NAME_NOTE[id]}` : "" }),
      ...(intro.length
        ? [
            el("h3", { class: "records-subtitle", text: "익히기 안내" }),
            el(
              "ul",
              { class: "technique-intro" },
              ...intro.map((line, i) => el("li", {}, el("strong", { text: `${INTRO_LABELS[i] ?? "참고"} ` }), line))
            ),
          ]
        : []),
      el("h3", { class: "records-subtitle", text: "예제" }),
      el("p", {
        class: "field-help",
        text: "정해 둔 예제를 보기만 해요. 연습 기록과 진행에는 영향이 없고, 연습은 아래 ‘연습하기’를 눌러야 시작해요.",
      }),
      example
    )
  );
  fillDialog(dialog, {
    title: techniqueTitle(id),
    body,
    notice,
    actions: [practice],
    closeId: "technique-close",
    closeLabel: returnLabel,
  });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener(
    "close",
    () => {
      // 예제 판(.cell)을 남기지 않는다: 같은 화면의 다른 판과 칸 선택자가 겹치지 않게
      dialog.replaceChildren();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
    { once: true }
  );
  const heading = /** @type {HTMLElement} */ (dialog.querySelector(".dialog-title"));
  heading.tabIndex = -1;
  heading.setAttribute("autofocus", "");
  example.replaceChildren(el("p", { class: "field-help", text: "예제를 불러오는 중…", "aria-busy": "true" }));
  dialog.showModal();
  // 예제 판은 열린 뒤에 만든다(해법에 따라 수백 ms 걸린다)
  setTimeout(() => {
    if (!dialog.open || !dialog.querySelector(`[data-technique="${id}"].technique-detail`)) return;
    const made = exampleOf(id);
    if (!made) {
      example.replaceChildren(
        el("p", {
          class: "field-help technique-example-failed",
          text: "예제를 만들지 못했어요. 연습하기로 직접 해 볼 수 있어요.",
        })
      );
      return;
    }
    const { game, scene, frames } = made;
    const view = staticBoard(game.board, scene.cands, { label: "해법 예제 판" });
    const text = el("div", { class: "hint-text technique-explain" });
    const peek = bindLocationPeek(view.board, text, view.lines);
    const count = el("p", { class: "quiz-progress num", role: "status" });
    let at = 0;
    const show = (/** @type {number} */ index) => {
      at = Math.min(Math.max(index, 0), frames.length - 1);
      const frame = frames[at];
      peek.reset();
      view.draw(frame.visual, scene.cands);
      renderExplanation(text, frame.text, frame.visual);
      count.textContent = `장면 ${at + 1}/${frames.length}`;
      prev.disabled = at === 0;
      next.disabled = at === frames.length - 1;
    };
    const prev = button({ id: "technique-prev", label: "이전 장면", icon: "arrow-left", onClick: () => show(at - 1) });
    const next = button({ id: "technique-next", label: "다음 장면", icon: "arrow-right", onClick: () => show(at + 1) });
    example.replaceChildren(view.wrap, el("div", { class: "technique-frames" }, prev, count, next), text);
    show(0);
  }, 0);
  return true;
};
