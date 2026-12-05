// 해법 도감: 해법 44가지를 등급 탭·검색·미완료 필터로 찾아 바로 연습한다. 요약 글은 js/core/glossary.js.
import { button, menuRow, setSegmented, tabBar, textInput } from "./components.js";
import { el, fillDialog } from "./dom.js";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";

/** 이름(영어 이름이 다르면 함께): "히든 싱글 · Hidden Single" */
const nameOf = (/** @type {string} */ id) => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  return en && en !== name ? `${name} · ${en}` : name;
};

const TOTAL = GLOSSARY_GROUPS.reduce((n, group) => n + group.ids.length, 0);

const TABS = GLOSSARY_GROUPS.map(group => ({
  value: group.key,
  label: group.key === "extra" ? "확장" : group.name,
}));

/** @param {string} id @param {string} query */
const matchesQuery = (id, query) => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  const text = `${name} ${en ?? ""} ${SUMMARY[id] ?? ""} ${NAME_NOTE[id] ?? ""}`.toLowerCase();
  return text.includes(query);
};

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
  const totalDone = GLOSSARY_GROUPS.reduce((n, group) => n + group.ids.filter(practiced).length, 0);
  let activeTab = GLOSSARY_GROUPS[0].key;
  let onlyTodo = false;

  const searchInput = textInput({
    id: "glossary-search",
    autocomplete: "off",
    placeholder: "해법 이름·영문·설명 검색",
    "aria-label": "해법 검색",
  });
  const todoToggle = button({
    id: "glossary-todo",
    label: "미완료만",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => {
      onlyTodo = !onlyTodo;
      todoToggle.setAttribute("aria-pressed", String(onlyTodo));
      renderList();
    },
  });
  const listWrap = el("div", { class: "glossary-list" });
  const status = el("p", { class: "notice-slot", role: "status" });

  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section glossary" },
      el("p", {
        class: "field-help",
        text: "해법마다 무엇을 보고 무엇을 하는지 한 줄로, 그 아래에 이름의 뜻을 적었어요. 누르면 그 해법만 쓰는 연습 판이 열리고, 검색하면 모든 등급에서 찾아요.",
      }),
      el("div", { class: "glossary-tools" }, searchInput, todoToggle),
      listWrap
    )
  );

  const renderList = () => {
    const query = searchInput.value.trim().toLowerCase();
    const groups = query ? GLOSSARY_GROUPS : GLOSSARY_GROUPS.filter(group => group.key === activeTab);
    let shown = 0;
    const sections = groups.flatMap(group => {
      const ids = group.ids.filter(id => (!onlyTodo || !practiced(id)) && (!query || matchesQuery(id, query)));
      if (!ids.length) return [];
      shown += ids.length;
      const finished = group.ids.filter(practiced).length;
      return [
        el(
          "section",
          { class: "glossary-group", "data-group": group.key },
          el(
            "h3",
            { class: "records-subtitle" },
            group.name,
            el("small", {
              class: "course-chapter-meta num",
              text: query || onlyTodo ? ` ${ids.length}/${group.ids.length}` : ` ${finished}/${group.ids.length}`,
            })
          ),
          el(
            "div",
            { class: "menu-list" },
            ...ids.map(id =>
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
        ),
      ];
    });
    if (sections.length) listWrap.replaceChildren(...sections);
    else {
      listWrap.replaceChildren(
        el("p", {
          class: "glossary-empty",
          text: query ? "검색과 일치하는 해법이 없어요." : "이 등급의 해법을 모두 연습했어요.",
        })
      );
    }
    status.textContent = query
      ? `검색 결과 ${shown}가지 · 전체 ${totalDone}/${TOTAL}가지 연습함`
      : onlyTodo
        ? `미완료 ${shown}가지 · 전체 ${totalDone}/${TOTAL}가지 연습함`
        : `${totalDone}/${TOTAL}가지 연습함`;
  };

  searchInput.addEventListener("input", renderList);

  const tabs = tabBar({
    tabs: TABS,
    active: activeTab,
    onSelect: next => {
      activeTab = next;
      setSegmented(tabs, next);
      if (searchInput.value) searchInput.value = "";
      renderList();
      body.scrollTop = 0;
    },
  });

  renderList();
  fillDialog(dialog, { title: "해법 도감", body, notice: status, actions: [], closeId: "glossary-close", tabs });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
    once: true,
  });
  dialog.showModal();
};
