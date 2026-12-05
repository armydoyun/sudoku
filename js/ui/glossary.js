// 해법 도감: 해법 44가지를 등급별로 한 줄 요약·이름의 뜻과 함께. 누르면 그 해법 연습을 연다. 요약 글은 js/core/glossary.js.
import { menuRow } from "./components.js";
import { el, fillDialog } from "./dom.js";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";

/** 이름(영어 이름이 다르면 함께): "히든 싱글 · Hidden Single" */
const nameOf = (/** @type {string} */ id) => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  return en && en !== name ? `${name} · ${en}` : name;
};

const TOTAL = GLOSSARY_GROUPS.reduce((n, group) => n + group.ids.length, 0);

/**
 * 첫 화면의 한 줄: "해법 도감 · 12/44"(연습을 한 번 이상 끝낸 해법 수)
 * @param {number} done @param {() => void} onOpen
 */
export const glossaryRow = (done, onOpen) =>
  menuRow({
    id: "open-glossary",
    title: "해법 도감",
    desc: `해법 ${TOTAL}가지를 한 줄 요약으로 · 누르면 바로 연습`,
    meta: `${done}/${TOTAL}`,
    onClick: onOpen,
  });

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ practiced: (id: string) => boolean, onPractice: (id: string) => void }} o
 */
export const openGlossary = (dialog, { practiced, onPractice }) => {
  let done = 0;
  const sections = GLOSSARY_GROUPS.map(group => {
    const finished = group.ids.filter(practiced).length;
    done += finished;
    return el(
      "section",
      { class: "glossary-group", "data-group": group.key },
      el(
        "h3",
        { class: "records-subtitle" },
        group.name,
        el("small", { class: "course-chapter-meta num", text: ` ${finished}/${group.ids.length}` })
      ),
      el(
        "div",
        { class: "menu-list" },
        ...group.ids.map(id =>
          menuRow({
            title: nameOf(id),
            desc: SUMMARY[id] ?? "",
            note: NAME_NOTE[id] ? `이름 · ${NAME_NOTE[id]}` : "",
            meta: practiced(id) ? "연습함" : "",
            "data-technique": id,
            onClick: () => {
              dialog.close();
              onPractice(id);
            },
          })
        )
      )
    );
  });
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section glossary" },
      el("p", {
        class: "field-help",
        text: "해법마다 무엇을 보고 무엇을 하는지 한 줄로, 그 아래에 이름의 뜻을 적었어요. 누르면 그 해법만 쓰는 연습 판이 열리고, 연습 판의 ‘다음 한 수’로 장면별 설명을 볼 수 있어요. ‘확장’은 힌트와 마스터 판에서 쓰는 해법이에요.",
      }),
      ...sections
    )
  );
  const status = el("p", { class: "notice-slot", role: "status" });
  status.textContent = `${done}/${TOTAL}가지 연습함`;
  fillDialog(dialog, { title: "해법 도감", body, notice: status, actions: [], closeId: "glossary-close" });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
    once: true,
  });
  dialog.showModal();
};
