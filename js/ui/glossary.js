// 해법 도감에서 등급별로 둘러보거나 이름으로 검색하고, 원하는 해법 연습을 연다.
import { menuRow, segmented, setSegmented, textInput } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { createListDetail } from "./list-detail.js";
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
/** 마지막으로 본 검색어: 연습을 마치고 돌아올 때만 되살린다(첫 화면에서 새로 열면 빈칸부터) */
let lastSearch = "";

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
 *   onOpen: (id: string, pane: { host: HTMLElement, onClose: () => void } | null) => void, back?: string | null }} o
 *   level: 학습 단계(미학습·연습함·독립 성공·익숙함) · onOpen: 해법 상세를 연다(연습은 상세에서 명시적으로 시작한다).
 *   pane: 넓은 화면이면 목록 옆 상세 칸, 좁으면 null(목록 위에 연다) · back: 연습하고 돌아온 해법 — 보던 목록과 그 해법의 상세로
 */
export const openGlossary = (dialog, { practiced, level, onOpen, back = null }) => {
  const search = textInput({
    id: "technique-search",
    type: "search",
    autocomplete: "off",
    placeholder: "예: 히든 싱글, X-Wing, 윙",
  });
  const count = el("p", { class: "technique-count field-help num", role: "status" });
  const list = el("div", { class: "menu-list technique-results" });
  const pane = el("div", {}, count, list);
  const view = createListDetail(dialog, {
    list: pane,
    label: "고른 해법",
    empty: "해법을 고르면 설명과 예제가 여기에 나와요. 연습은 상세에서 시작해요.",
    onLeave: () => {},
  });
  /** 상세 칸에 열어 둔 해법(목록의 그 줄에 표시한다) */
  let shown = "";
  const mark = () => {
    for (const row of list.querySelectorAll("[data-technique]"))
      if (row.getAttribute("data-technique") === shown) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
  };
  const open = (/** @type {string} */ id) => {
    if (view.single()) return onOpen(id, null);
    shown = id;
    mark();
    view.enter();
    onOpen(id, {
      host: view.content,
      onClose: () => {
        shown = "";
        mark();
        view.clear();
      },
    });
  };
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
            onClick: () => open(id),
          })
        )
    );
    count.textContent = `${query ? "전체 등급에서" : groupName(lastTier) + " ·"} ${rows.length}개`;
    list.replaceChildren(...(rows.length ? rows : [el("p", { class: "field-help", text: "해당하는 해법이 없어요." })]));
    setSegmented(tabs, query ? "" : lastTier.key);
    pane.scrollTop = 0;
    lastSearch = search.value;
    mark();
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
    body: view.root,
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
  // 연습하고 돌아왔다: 찾던 목록 그대로(그 해법이 없으면 그 해법의 등급으로), 그 줄에 포커스를 두고 상세를 다시 연다
  if (back) search.value = lastSearch;
  render();
  const rowOf = (/** @type {string | null} */ id) =>
    /** @type {HTMLElement | null} */ (id && list.querySelector(`[data-technique="${id}"]`));
  if (back && !rowOf(back)) {
    lastTier = GLOSSARY_GROUPS.find(group => group.ids.includes(back)) ?? lastTier;
    search.value = "";
    render();
  }
  dialog.showModal();
  const row = rowOf(back);
  if (!back || !row) return;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: "center" });
  open(back);
};
