// 목록·상세 배치(docs/DESIGN_SYSTEM.md P05): 넓으면 [목록 | 상세] 두 칸, 좁거나 낮으면 한 번에 한 칸.
// 좁은 화면에서 두 칸은 같은 자리에 겹쳐 있고 하나만 보인다 — 상세를 보고 돌아와도 목록의 스크롤이 그대로다.
// 몇 칸으로 보일지는 CSS(css/components.css .list-detail)만 정한다. 여기서는 "목록으로" 줄이 보이는지로 좁은 화면을 안다.
import { button } from "./components.js";
import { el } from "./dom.js";

/** 대화상자마다 지금 배치의 리스너 하나만 남긴다(다시 열 때마다 겹치지 않게) @type {WeakMap<HTMLDialogElement, AbortController>} */
const installed = new WeakMap();

/**
 * 읽기 전용 상세의 수치 줄: [이름 | 값]. 값이 없는 항목은 부르는 쪽이 뺀다(없는 기록을 채워 넣지 않는다)
 * @param {ReadonlyArray<readonly [string, string]>} stats
 */
export const detailStats = stats =>
  el(
    "dl",
    { class: "detail-stats" },
    ...stats.map(([label, value]) => el("div", {}, el("dt", { text: label }), el("dd", { class: "num", text: value })))
  );

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ list: HTMLElement, label: string, empty: string, onLeave: () => void }} o
 *   label: 상세 칸의 이름(화면 읽기 프로그램) · empty: 아무것도 고르지 않았을 때의 글 ·
 *   onLeave: 좁은 화면에서 목록으로 돌아온 뒤(포커스를 목록의 그 줄로 돌려준다)
 */
export const createListDetail = (dialog, { list, label, empty, onLeave }) => {
  const nav = el(
    "div",
    { class: "detail-nav" },
    button({ label: "목록으로", icon: "arrow-left", size: "s", "data-detail-back": "", onClick: () => back() })
  );
  const content = el("div", { class: "detail-content" });
  const detail = el("section", { class: "detail-pane", id: `${dialog.id}-detail`, "aria-label": label }, nav, content);
  list.classList.add("list-pane");
  const root = el("div", { class: "list-detail", "data-view": "list" }, list, detail);

  /** 한 번에 한 칸만 보이는 화면인가 */
  const single = () => getComputedStyle(nav).display !== "none";
  /** 좁은 화면에서 상세를 보는 중인가 */
  const covering = () => root.dataset.view === "detail" && single();

  /** 상세를 비운다(고른 것이 없거나 사라졌을 때). 다른 항목을 대신 고르지 않는다 */
  const clear = () => {
    root.dataset.view = "list";
    content.replaceChildren(el("p", { class: "field-help", text: empty }));
  };
  /** 상세 칸에 넣어 연 해법 상세(도감, js/ui/technique.js). 창이라 스스로 닫고 정리한다 */
  const inner = () => /** @type {HTMLDialogElement | null} */ (content.querySelector(":scope > dialog[open]"));
  /** 가장 안쪽부터 한 단계: 안에 열린 창을 닫거나 목록으로 */
  const back = () => {
    const opened = inner();
    if (opened) return opened.close();
    root.dataset.view = "list";
    onLeave();
  };

  installed.get(dialog)?.abort();
  const controller = new AbortController();
  installed.set(dialog, controller);
  const { signal } = controller;
  // Esc·브라우저 뒤로가기(requestClose)는 가장 안쪽부터: 좁은 화면의 상세 → 목록 → 창 닫기
  dialog.addEventListener(
    "cancel",
    e => {
      if (e.target !== dialog || !(inner() || covering())) return;
      e.preventDefault();
      back();
    },
    { signal }
  );
  // 닫은 창에 판 미리보기를 남기지 않는다
  dialog.addEventListener(
    "close",
    e => {
      if (e.target !== dialog) return;
      const opened = inner();
      if (opened) opened.close();
      else clear();
    },
    { signal }
  );
  clear();

  return {
    root,
    content,
    single,
    clear,
    /** 상세 칸을 앞으로(좁은 화면에서 목록 대신 상세) */
    enter: () => {
      root.dataset.view = "detail";
      detail.scrollTop = 0;
    },
    /**
     * 상세를 채운다. open이면 좁은 화면에서 상세로 넘어가고 제목에 포커스를 둔다(넓은 화면은 목록에 그대로 있다)
     * @param {HTMLElement} heading @param {HTMLElement[]} parts @param {{ open?: boolean }} [o]
     */
    show: (heading, parts, { open = true } = {}) => {
      heading.tabIndex = -1;
      content.replaceChildren(heading, ...parts);
      if (!open) return;
      root.dataset.view = "detail";
      detail.scrollTop = 0;
      if (single()) heading.focus({ preventScroll: true });
    },
  };
};

/**
 * 항목을 골라 상세를 보는 목록(보관함·완료 이력·즐겨찾기). 고른 항목은 배열 자리가 아니라 안정 ID로 기억한다 —
 * 지우거나 걸러 내 사라지면 상세는 빈 상태가 되고 다른 항목을 대신 고르지 않는다
 * @param {HTMLDialogElement} dialog
 * @param {{ list: HTMLElement, label: string, empty: string, entry: (id: string) => null | { name: string, parts: HTMLElement[] } }} o
 *   entry: 지금 목록에 있는 항목의 이름과 상세 내용(없으면 null)
 */
export const createEntryDetail = (dialog, { list, label, empty, entry }) => {
  /** @type {string | null} */
  let selected = null;
  const buttons = () => /** @type {HTMLElement[]} */ ([...list.querySelectorAll("[data-detail]")]);
  const view = createListDetail(dialog, {
    list,
    label,
    empty,
    onLeave: () =>
      buttons()
        .find(b => b.dataset.detail === selected)
        ?.focus(),
  });
  const paint = (/** @type {boolean} */ open) => {
    const found = selected === null ? null : entry(selected);
    if (found) view.show(el("h3", { class: "detail-title", text: found.name }), found.parts, { open });
    else {
      selected = null;
      view.clear();
    }
    for (const b of buttons()) b.setAttribute("aria-pressed", String(b.dataset.detail === selected));
  };
  return {
    root: view.root,
    /** 목록 줄 옆의 "상세" 버튼: 줄을 누르면 판을 열고, 이 버튼은 고르기만 한다 @param {string} id @param {string} name */
    pick: (id, name) =>
      button({
        label: "상세",
        size: "s",
        class: "btn-toggle",
        "data-detail": id,
        "aria-label": `${name} 상세`,
        "aria-controls": `${dialog.id}-detail`,
        "aria-pressed": String(id === selected),
        onClick: () => {
          selected = id;
          paint(true);
        },
      }),
    /** 넓은 화면은 첫 항목을 미리 보인다(좁은 화면은 목록부터) @param {string | undefined} id */
    preview: id => {
      if (id === undefined || view.single()) return;
      selected = id;
      paint(false);
    },
    /** 목록을 다시 그린 뒤 상세를 맞춘다: 고른 항목이 남아 있으면 새 내용으로, 사라졌으면 빈 상태로 */
    refresh: () => paint(false),
    /** 다시 그린 상세에서 같은 조작에 포커스를 돌려준다(그 사이 다른 항목을 골랐으면 그대로 둔다) @param {string} part @param {string} id */
    focus: (part, id) =>
      /** @type {HTMLElement[]} */ ([...view.root.querySelectorAll(`.detail-pane [data-${part}]`)])
        .find(n => n.getAttribute(`data-${part}`) === id)
        ?.focus(),
    /** 고른 것을 잊고 상세를 비운다(탭을 바꿀 때 · 판을 열기 직전) */
    reset: () => {
      selected = null;
      paint(false);
    },
  };
};
