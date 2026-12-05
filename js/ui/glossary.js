// 해법 연습과 도감이 등급·검색 목록을 공유한다. 도감에서는 이름의 뜻과 연습 진행도도 보여 준다.
import { menuRow, segmented, setSegmented, textInput } from "./components.js";
import { el, fillDialog } from "./dom.js";
import { KEYS, load, save } from "../app/storage.js";
import { GLOSSARY_GROUPS, NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";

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
    desc: `해법 ${TOTAL}가지를 한 줄 요약으로 · 누르면 바로 연습`,
    meta: `${done}/${TOTAL}`,
    onClick: onOpen,
  });

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ practiced: (id: string) => boolean, onPractice: (id: string) => void }} o
 */
export const openGlossary = (dialog, { practiced, onPractice }) =>
  openTechniquePicker(dialog, { practiced, onPick: onPractice });

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ selected?: string, practiced?: (id: string) => boolean, onPick: (id: string) => void }} options
 */
export const openTechniquePicker = (dialog, { selected, practiced, onPick }) => {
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
            note: practiced ? `이름 · ${NAME_NOTE[id]}` : undefined,
            meta: [query ? groupName(group) : "", id === selected ? "선택됨" : "", practiced?.(id) ? "연습함" : ""]
              .filter(Boolean)
              .join(" · "),
            "aria-current": id === selected ? "true" : undefined,
            "data-technique": id,
            onClick: () => {
              dialog.close();
              onPick(id);
            },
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
  if (practiced) {
    const done = GLOSSARY_GROUPS.flatMap(group => group.ids).filter(practiced).length;
    notice.textContent = `${done}/${TOTAL}가지 연습함`;
  }
  fillDialog(dialog, {
    title: practiced ? "해법 도감" : "연습할 해법",
    body,
    tabs: filters,
    notice,
    actions: [],
    closeId: "glossary-close",
  });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const trigger = opener?.getAttribute("aria-controls") === dialog.id ? opener : null;
  trigger?.setAttribute("aria-expanded", "true");
  dialog.addEventListener(
    "close",
    () => {
      trigger?.setAttribute("aria-expanded", "false");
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
