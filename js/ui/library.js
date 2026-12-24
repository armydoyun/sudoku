// 퍼즐 보관함(설계 §4-4): 검색·종류·난이도·정렬로 거르고, 줄을 누르면 바로 이어서 한다. 판 미리보기·고정·삭제는 상세에서.
// 거르기는 이미 읽은 판만 본다(순수 함수 js/core/library.js) — 검색·정렬이 판을 다시 복원하거나 저장소에 쓰지 않는다.
import { button, confirmButton, dropdown, menuRow, textInput } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { createEntryDetail, detailStats } from "./list-detail.js";
import { staticBoard } from "./static-board.js";
import { DEFAULT_VIEW, isFiltered, progressOf, viewLibrary } from "../core/library.js";
import { emptyCount } from "../core/game.js";
import { dayOf } from "../app/daily-date.js";
import { linkHash } from "../app/links.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_ORDER, levelName, puzzleName } from "./puzzle-names.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/library.js").LibraryView} LibraryView */

const KIND_OPTIONS = [
  { value: "all", label: "모든 종류" },
  { value: "puzzle", label: "일반" },
  { value: "daily", label: "오늘의 퍼즐" },
  { value: "custom", label: "직접 입력" },
];
const SORT_OPTIONS = [
  { value: "recent", label: "최근 플레이순", hint: "고정한 판이 맨 위" },
  { value: "progress", label: "진행률순", hint: "채운 칸이 많은 순(정답과 무관)" },
  { value: "level", label: "난이도순", hint: "쉬운 판부터" },
];

/** 판의 안정 ID: 시도 ID(없는 예전 판은 이름) @param {Game} g */
const idOf = g => g.attemptId ?? puzzleName(g);

/**
 * 보관함을 연다.
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   games: () => Game[],
 *   isLast: (g: Game) => boolean,
 *   onOpen: (g: Game) => void,
 *   onDelete: (g: Game) => Promise<boolean>,
 *   onPin: (g: Game, on: boolean) => Promise<boolean>,
 * }} o games: 보여 줄 순서(이어서 하기 판이 앞) · onDelete·onPin: 저장소에 쓰고 성공 여부
 */
export const openLibrary = (dialog, { games, isLast, onOpen, onDelete, onPin }) => {
  /** @type {LibraryView} */
  let view = { ...DEFAULT_VIEW };
  const info = el("p", { class: "notice-slot", role: "status" });
  const list = el("div", { class: "menu-list", id: "library-list" });

  const search = textInput({
    id: "library-search",
    type: "search",
    autocomplete: "off",
    placeholder: "번호·날짜·이름 검색",
    "aria-label": "보관한 판 검색",
    "aria-controls": "library-list",
  });
  search.addEventListener("input", () => {
    view = { ...view, query: search.value };
    draw();
  });
  const kind = dropdown({
    id: "library-kind",
    label: "종류",
    options: KIND_OPTIONS,
    value: view.kind,
    onChange: v => {
      view = { ...view, kind: v };
      draw();
    },
  });
  const level = dropdown({
    id: "library-level",
    label: "난이도",
    options: [
      { value: "all", label: "모든 난이도" },
      ...DIFFICULTY_ORDER.map(d => ({ value: d, label: levelName(d) })),
    ],
    value: view.level,
    onChange: v => {
      view = { ...view, level: v };
      draw();
    },
  });
  const sort = dropdown({
    id: "library-sort",
    label: "정렬",
    options: SORT_OPTIONS,
    value: view.sort,
    onChange: v => {
      view = { ...view, sort: v };
      draw();
    },
  });

  /** 지금 보이는 판(안정 ID → 판) @type {Map<string, Game>} */
  let shownById = new Map();
  const openGame = (/** @type {Game} */ g) => {
    detail.reset(); // 미리보기 판을 먼저 치운다: 열린 판과 칸 선택자가 겹치지 않게
    dialog.close();
    onOpen(g);
  };
  /** 고른 판의 상세: 수치 → 이어서 하기·고정 → 저장된 판(읽기 전용) → 삭제 @param {string} id */
  const detailOf = id => {
    const g = shownById.get(id);
    if (!g) return null;
    const name = puzzleName(g);
    const played = dayOf(g.lastPlayedAt);
    const pin = button({
      label: "맨 위에 고정",
      icon: "pin",
      class: "btn-toggle",
      "aria-pressed": String(Boolean(g.pinned)),
      "data-pin": id,
      onClick: async () => {
        info.textContent = "";
        if (!(await onPin(g, !g.pinned))) {
          info.textContent = "저장소에 고정을 적지 못했어요.";
          return;
        }
        info.textContent = g.pinned ? "맨 위에 고정했어요." : "고정을 풀었어요.";
        draw();
        detail.focus("pin", id);
      },
    });
    const discard = confirmButton({
      label: "판 삭제",
      confirmLabel: "정말 삭제",
      "data-delete": id,
      onConfirm: async () => {
        info.textContent = "";
        if (!(await onDelete(g))) {
          info.textContent = "저장소에서 판을 지우지 못했어요.";
          return;
        }
        info.textContent = "판을 삭제했어요.";
        draw();
        search.focus();
      },
    });
    return {
      name,
      parts: [
        detailStats([
          ["진행", `${Math.round(progressOf(g) * 100)}%`],
          ["남은 칸", `${emptyCount(g)}칸`],
          ["시간", formatTime(g.elapsed)],
          ...(played ? [/** @type {const} */ (["마지막 플레이", played])] : []),
        ]),
        el(
          "div",
          { class: "detail-actions" },
          button({ label: "이어서 하기", icon: "play", variant: "primary", onClick: () => openGame(g) }),
          pin
        ),
        el(
          "div",
          { class: "detail-board" },
          staticBoard(g.board, g.notes, { given: g.puzzle, label: `${name} 저장된 판` }).wrap
        ),
        el("div", { class: "detail-danger" }, discard),
      ],
    };
  };
  const pane = el("div", { class: "library-body" });
  const detail = createEntryDetail(dialog, {
    list: pane,
    label: "고른 판",
    empty: "목록에서 ‘상세’를 누르면 저장된 판을 미리 보고 고정하거나 삭제할 수 있어요.",
    entry: detailOf,
  });

  /** 목록만 다시 그린다(검색·필터·정렬·고정·삭제). 상세는 고른 판이 남아 있으면 그대로 둔다 */
  const draw = () => {
    const all = games();
    const seen = new Set();
    const unique = all.filter(g => {
      const key = `${g.attemptId ?? ""}|${puzzleName(g)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const shown = viewLibrary(unique, view, puzzleName);
    shownById = new Map(shown.map(g => [idOf(g), g]));
    const rows = shown.map(g => {
      const id = idOf(g);
      const open = menuRow({
        title: puzzleName(g),
        desc: `남은 ${emptyCount(g)}칸 · ${formatTime(g.elapsed)} · 진행 ${Math.round(progressOf(g) * 100)}%`,
        meta: [g.pinned ? "고정" : "", isLast(g) ? "마지막 판" : ""].filter(Boolean).join(" · ") || undefined,
        "data-puzzle": linkHash(g),
        "aria-description": "누르면 바로 이어서 해요",
        onClick: () => openGame(g),
      });
      return el("div", { class: "library-entry", "data-entry": id }, open, detail.pick(id, puzzleName(g)));
    });
    const empty = all.length
      ? [
          el("p", { class: "field-help", text: "조건에 맞는 판이 없어요." }),
          button({
            id: "library-reset",
            label: "검색 초기화",
            onClick: () => {
              view = { ...DEFAULT_VIEW };
              search.value = "";
              kind.setValue("all");
              level.setValue("all");
              sort.setValue("recent");
              draw();
              search.focus();
            },
          }),
        ]
      : [el("p", { class: "field-help", text: "보관한 판이 없어요." })];
    list.replaceChildren(...(rows.length ? rows : empty));
    list.dataset.filtered = isFiltered(view) ? "1" : "";
    list.dataset.count = String(shown.length);
    detail.refresh();
  };

  pane.append(
    search,
    el("div", { class: "library-filters" }, kind, level, sort),
    el("p", { class: "field-help", text: "줄을 누르면 바로 이어서 해요. 미리보기·고정·삭제는 ‘상세’에 있어요." }),
    list
  );
  fillDialog(dialog, {
    title: "퍼즐 보관함",
    body: detail.root,
    notice: info,
    actions: [],
    closeId: "library-close",
  });
  draw();
  dialog.showModal();
  detail.preview(shownById.keys().next().value);
};
