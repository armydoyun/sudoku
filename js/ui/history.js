// 완료한 퍼즐(설계 §6-1·8-08): [완료 이력 | 즐겨찾기]. 이력은 최근 시도의 요약, 즐겨찾기는 원본 퍼즐 보존.
// 줄을 누르면 바로 다시 풀고, 원본 미리보기·즐겨찾기·이력 삭제는 상세에서 한다.
// 이력에서 지워도 완료 횟수·연속·업적은 되돌리지 않는다. 다시 풀기는 원본 격자로 새 시도를 연다(생성기를 부르지 않는다).
import { button, confirmButton, menuRow, tabBar } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { createEntryDetail, detailStats } from "./list-detail.js";
import { staticBoard } from "./static-board.js";
import { formatTime } from "../core/time.js";
import { HISTORY_KEEP } from "../core/ledger.js";
import { dayOf } from "../app/daily-date.js";
import { puzzleName as nameOf } from "./puzzle-names.js";

/** 원본 격자(81칸, 0 = 빈칸) @param {Original} o */
const gridOf = o => [...o.puzzle].map(Number);

/** 원본의 이름("보통 No. 123"): 이름 규칙은 격자를 배열로 받는다 @param {Original} o */
const puzzleName = o => nameOf({ ...o, puzzle: gridOf(o) });

/** @typedef {import("../core/ledger.js").AttemptSummary} AttemptSummary */
/** @typedef {import("../core/ledger.js").Favorite} Favorite */
/** @typedef {import("../core/ledger.js").Original} Original */

const TABS = /** @type {const} */ ([
  ["history", "완료 이력"],
  ["favorites", "즐겨찾기"],
]);

const NOTES = {
  history: `줄을 누르면 바로 다시 풀어요. 미리보기·즐겨찾기·이력 삭제는 ‘상세’에 있어요. 최근 ${HISTORY_KEEP}판의 요약만 남고 오래된 것은 정리돼요. 이력을 지우거나 정리해도 완료 횟수·연속 기록·업적은 그대로예요. 같은 판을 다시 풀어 끝내면 기록에 한 번 더 들어가요.`,
  favorites:
    "줄을 누르면 바로 풀어요. 미리보기와 해제는 ‘상세’에 있어요. 즐겨찾기는 이력과 따로 원본 퍼즐을 보존해요. 이력이 정리되어도 남고, 풀던 판이 있으면 이어서 풀어요.",
};
const EMPTY = {
  history: "아직 끝낸 퍼즐의 이력이 없어요. 이 기능을 쓴 뒤에 끝낸 판부터 쌓여요.",
  favorites: "즐겨찾기한 퍼즐이 없어요. 이력의 상세나 결과 화면에서 별을 눌러 넣어요.",
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   history: () => AttemptSummary[],
 *   favorites: () => Favorite[],
 *   showMistakes: boolean,
 *   onPlay: (original: Original) => Promise<boolean>,
 *   onFavorite: (original: Original, on: boolean) => Promise<"ok" | "full" | "failed">,
 *   onRemoveHistory: (attemptId: string) => Promise<boolean>,
 *   start?: "history" | "favorites",
 * }} o showMistakes: 설정의 오답 횟수 표시(클래식에서는 이력에도 실수를 적지 않는다)
 */
export const openHistory = (
  dialog,
  { history, favorites, showMistakes, onPlay, onFavorite, onRemoveHistory, start }
) => {
  /** @type {"history" | "favorites"} */
  let tab = start ?? "history";
  const info = el("p", { class: "notice-slot", role: "status" });

  /** 지금 탭의 목록(최근 것부터) · 안정 ID: 이력은 시도 ID, 즐겨찾기는 원본 격자 @type {Map<string, AttemptSummary | Favorite>} */
  let entries = new Map();
  const list = el("div", { class: "menu-list", id: "history-list" });

  /** @param {Original} original */
  const play = async original => {
    info.textContent = "";
    detail.reset(); // 미리보기 판을 먼저 치운다: 열린 판과 칸 선택자가 겹치지 않게
    dialog.close();
    if (!(await onPlay(original))) {
      // 열지 못했다: 창을 다시 열어 이유를 보인다
      dialog.showModal();
      info.textContent = "퍼즐을 열지 못했어요. 같은 번호의 다른 판을 푸는 중이거나 저장 공간을 확인해 주세요.";
    }
  };

  /** @param {AttemptSummary} entry */
  const statsOf = entry =>
    /** @type {Array<[string, string]>} */ ([
      ["시간", formatTime(entry.elapsed)],
      ...(showMistakes ? [["실수", String(entry.mistakes)]] : []),
      ["힌트", String(entry.hints)],
    ]);

  /** 고른 항목의 상세: 수치 → 다시 풀기·즐겨찾기 → 원본 격자(읽기 전용) → 이력 삭제 @param {string} id */
  const detailOf = id => {
    const entry = entries.get(id);
    if (!entry) return null;
    const name = puzzleName(entry);
    const attempt = "attemptId" in entry ? entry : null;
    const day = dayOf(attempt ? attempt.completedAt : /** @type {Favorite} */ (entry).savedAt);
    const on = favorites().some(f => f.puzzle === entry.puzzle);
    const star = button({
      label: "즐겨찾기",
      icon: "star",
      class: "btn-toggle",
      "aria-pressed": String(on),
      "data-star": id,
      onClick: async () => {
        const result = await onFavorite(entry, !on);
        info.textContent =
          result === "ok"
            ? on
              ? "즐겨찾기를 해제했어요."
              : "즐겨찾기에 넣었어요. 원본 퍼즐이 보존돼요."
            : result === "full"
              ? "즐겨찾기가 가득 찼어요. 하나를 해제한 뒤 넣어 주세요."
              : "저장소에 쓰지 못했어요.";
        draw();
        if (entries.has(id)) detail.focus("star", id);
        else focusList();
      },
    });
    const grid = gridOf(entry);
    return {
      name,
      parts: [
        detailStats([
          ...(attempt ? statsOf(attempt) : []),
          ...(day ? [/** @type {const} */ ([attempt ? "완료한 날" : "넣은 날", day])] : []),
        ]),
        el(
          "div",
          { class: "detail-actions" },
          button({ label: "다시 풀기", icon: "restart", variant: "primary", onClick: () => play(entry) }),
          star
        ),
        el(
          "div",
          { class: "detail-board" },
          staticBoard(grid, Array(grid.length).fill(0), { label: `${name} 원본 퍼즐` }).wrap
        ),
        ...(attempt
          ? [
              el(
                "div",
                { class: "detail-danger" },
                confirmButton({
                  label: "이력 삭제",
                  confirmLabel: "정말 삭제",
                  "data-delete": id,
                  onConfirm: async () => {
                    const done = await onRemoveHistory(id);
                    info.textContent = done
                      ? "이력에서 지웠어요. 완료 횟수와 연속 기록은 그대로예요."
                      : "저장소에서 지우지 못했어요.";
                    draw();
                    if (done) focusList();
                  },
                })
              ),
            ]
          : []),
      ],
    };
  };

  const pane = el("div", { class: "library-body" });
  const detail = createEntryDetail(dialog, {
    list: pane,
    label: "고른 퍼즐",
    empty: "목록에서 ‘상세’를 누르면 원본 퍼즐을 미리 볼 수 있어요.",
    entry: detailOf,
  });
  const focusTab = () =>
    /** @type {HTMLElement | null} */ (dialog.querySelector(`.dialog-tabs [data-value="${tab}"]`))?.focus();
  /** 고른 항목이 사라졌다: 목록의 첫 줄로(비었으면 고른 탭으로) */
  const focusList = () => {
    const first = /** @type {HTMLElement | null} */ (list.querySelector("[data-detail]"));
    if (first) first.focus();
    else focusTab();
  };

  /** 목록만 다시 그린다. 상세는 고른 항목이 남아 있으면 새 내용으로 맞춘다 */
  const draw = () => {
    const favs = favorites();
    const starred = new Set(favs.map(f => f.puzzle));
    /** @type {Array<[string, AttemptSummary | Favorite]>} 오래된 것부터 */
    const items = tab === "history" ? history().map(h => [h.attemptId, h]) : favs.map(f => [f.puzzle, f]);
    entries = new Map(items.reverse());
    const rows = [...entries].map(([id, entry]) => {
      const name = puzzleName(entry);
      const attempt = "attemptId" in entry ? entry : null;
      const day = dayOf(attempt ? attempt.completedAt : /** @type {Favorite} */ (entry).savedAt);
      return el(
        "div",
        { class: "library-entry", "data-entry": id },
        menuRow({
          title: name,
          desc: attempt
            ? statsOf(attempt)
                .map(([label, value]) => (label === "시간" ? value : `${label} ${value}`))
                .join(" · ")
            : `원본 퍼즐 보존${day ? ` · ${day}` : ""}`,
          meta: attempt ? [day, starred.has(entry.puzzle) ? "즐겨찾기" : ""].filter(Boolean).join(" · ") : undefined,
          [attempt ? "data-attempt" : "data-favorite"]: id,
          "aria-description": "누르면 바로 다시 풀어요",
          onClick: () => play(entry),
        }),
        detail.pick(id, name)
      );
    });
    list.replaceChildren(...(rows.length ? rows : [el("p", { class: "field-help", text: EMPTY[tab] })]));
    list.dataset.count = String(rows.length);
    detail.refresh();
  };

  /** 탭 하나를 그린다: 설명·목록·상세를 새로(고른 것은 탭마다 다르다) */
  const render = () => {
    detail.reset();
    pane.replaceChildren(el("p", { class: "field-help", text: NOTES[tab] }), list);
    draw();
    fillDialog(dialog, {
      title: "완료한 퍼즐",
      body: detail.root,
      notice: info,
      actions: [],
      closeId: "history-close",
      tabs: tabBar({
        id: "history-tab",
        tabs: TABS,
        active: tab,
        onSelect: next => {
          tab = /** @type {"history" | "favorites"} */ (next);
          info.textContent = "";
          render();
          preview();
          focusTab();
        },
      }),
    });
    pane.scrollTop = 0;
  };
  const preview = () => detail.preview(entries.keys().next().value);

  render();
  dialog.showModal();
  preview();
};
