// 해법 도감에서 등급별로 둘러보거나 이름으로 검색하고, 원하는 해법 연습을 연다.
import { menuRow, segmented, setSegmented, textInput } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { KEYS, load, save } from "../app/storage.js";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";
import { SKILL_LABEL } from "../core/skills.js";

/** 이름(영어 이름이 다르면 함께): "히든 싱글 · Hidden Single" */
const nameOf = (/** @type {string} */ id) => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  return en && en !== name ? `${name} · ${en}` : name;
};

const TOTAL = GLOSSARY_GROUPS.reduce((n, group) => n + group.ids.length, 0);
const groupName = (/** @type {(typeof GLOSSARY_GROUPS)[number]} */ group) =>
  group.key === "extra" ? "확장" : group.name;
const normalize = (/** @type {string} */ text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
const nameMatches = (/** @type {string} */ id, /** @type {string} */ query) => {
  const { name, en } = ALL_TECHNIQUE_BY_ID[id];
  return [name, en, id].some(label => {
    const term = normalize(label ?? "");
    return term.includes(query) || term.replaceAll("wing", "윙").includes(query);
  });
};
let lastTier = GLOSSARY_GROUPS.find(group => group.key === load(KEYS.techniqueTier)) ?? GLOSSARY_GROUPS[0];

/**
 * 첫 화면의 한 줄: "해법 도감 · 12/44"(연습을 한 번 이상 끝낸 해법 수)
 * @param {number} done @param {() => void} onOpen
 */
export const glossaryRow = (done, onOpen) =>
  menuRow({
    id: "open-glossary",
    title: "해법 도감",
    desc: `해법 ${TOTAL}가지의 설명과 예제 · 눌러서 읽고 연습해요`,
    meta: `${done}/${TOTAL}`,
    onClick: onOpen,
  });

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ practiced: (id: string) => boolean, level: (id: string) => import("../core/skills.js").SkillLevel,
 *   onOpen: (id: string) => void }} o
 *   level: 학습 단계(미학습·연습함·독립 성공·익숙함) · onOpen: 해법 상세를 연다(연습은 상세에서 명시적으로 시작한다)
 */
export const openGlossary = (dialog, { practiced, level, onOpen }) => {
  const search = textInput({
    id: "technique-search",
    type: "search",
    autocomplete: "off",
    placeholder: "예: 히든 싱글, X-Wing, 윙",
  });
  const count = el("p", { class: "technique-count field-help num", role: "status" });
  const list = el("div", { class: "menu-list technique-results" });
  const body = el("div", {}, count, list);
  const tabs = segmented({
    label: "해법 등급",
    options: GLOSSARY_GROUPS.map(group => [group.key, groupName(group)]),
    value: lastTier.key,
    onChange: key => {
      lastTier = GLOSSARY_GROUPS.find(group => group.key === key) ?? lastTier;
      save(KEYS.techniqueTier, lastTier.key);
      search.value = "";
      render();
    },
  });
  const render = () => {
    const query = normalize(search.value);
    const rows = (query ? GLOSSARY_GROUPS : [lastTier]).flatMap(group =>
      group.ids
        .filter(id => !query || nameMatches(id, query))
        .map(id =>
          menuRow({
            title: nameOf(id),
            desc: SUMMARY[id],
            note: `이름 · ${NAME_NOTE[id]}`,
            meta: [query ? groupName(group) : "", level(id) === "none" ? "" : SKILL_LABEL[level(id)]]
              .filter(Boolean)
              .join(" · "),
            "data-technique": id,
            onClick: () => onOpen(id),
          })
        )
    );
    count.textContent = `${query ? "전체 등급에서" : groupName(lastTier) + " ·"} ${rows.length}개`;
    list.replaceChildren(...(rows.length ? rows : [el("p", { class: "field-help", text: "해당하는 해법이 없어요." })]));
    setSegmented(tabs, query ? "" : lastTier.key);
    body.scrollTop = 0;
  };
  search.addEventListener("input", render);
  search.addEventListener("keydown", event => {
    if (event.isComposing) return;
    const first = list.querySelector("button");
    if (!first) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      first.focus();
    }
    if (event.key === "Enter" && list.childElementCount === 1) {
      event.preventDefault();
      first.click();
    }
  });
  const filters = el(
    "div",
    { class: "technique-filters" },
    el("label", { class: "field-help", htmlFor: search.id, text: "전체 등급 검색" }),
    search,
    tabs
  );
  const notice = el("p", { class: "notice-slot", role: "status" });
  const done = GLOSSARY_GROUPS.flatMap(group => group.ids).filter(practiced).length;
  notice.textContent = `${done}/${TOTAL}가지 연습함`;
  fillDialog(dialog, {
    title: "해법 도감",
    body,
    tabs: filters,
    notice,
    actions: [],
    closeId: "glossary-close",
  });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener(
    "close",
    () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
    { once: true }
  );
  const heading = /** @type {HTMLElement} */ (dialog.querySelector(".dialog-title"));
  heading.tabIndex = -1;
  heading.setAttribute("autofocus", "");
  render();
  dialog.showModal();
};
