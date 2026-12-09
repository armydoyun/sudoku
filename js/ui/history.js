// 완료한 퍼즐 대화상자(설계 §6-1·8-08): [완료 이력 | 즐겨찾기]. 이력은 최근 시도의 요약, 즐겨찾기는 원본 퍼즐 보존.
// 이력에서 지워도 완료 횟수·연속·업적은 되돌리지 않는다. 다시 풀기는 원본 격자로 새 시도를 연다(생성기를 부르지 않는다).
import { confirmButton, iconButton, menuRow, tabBar } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { formatTime } from "../core/time.js";
import { HISTORY_KEEP } from "../core/ledger.js";
import { todayKey } from "../app/daily-date.js";
import { puzzleName as nameOf } from "./puzzle-names.js";

/** 원본의 이름("보통 No. 123"): 이름 규칙은 격자를 배열로 받는다 @param {Original} o */
const puzzleName = o => nameOf({ ...o, puzzle: [...o.puzzle].map(Number) });

/** @typedef {import("../core/ledger.js").AttemptSummary} AttemptSummary */
/** @typedef {import("../core/ledger.js").Favorite} Favorite */
/** @typedef {import("../core/ledger.js").Original} Original */

const TABS = /** @type {const} */ ([
  ["history", "완료 이력"],
  ["favorites", "즐겨찾기"],
]);

/** 기기 날짜로 "2026-12-07"(알 수 없으면 빈 글) @param {number} ms */
const dateOf = ms => (ms > 0 ? todayKey(new Date(ms)) : "");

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

  /** @param {Original} original @param {string} label */
  const play = async (original, label) => {
    info.textContent = "";
    dialog.close();
    if (!(await onPlay(original))) {
      // 열지 못했다: 대화상자를 다시 열어 이유를 보인다
      dialog.showModal();
      info.textContent = `${label}을 열지 못했어요. 같은 번호의 다른 판을 푸는 중이거나 저장 공간을 확인해 주세요.`;
    }
  };

  const render = (focus = "") => {
    const favs = favorites();
    const isFav = (/** @type {string} */ puzzle) => favs.some(f => f.puzzle === puzzle);
    /** @param {Original} original @param {string} id */
    const starButton = (original, id) => {
      const on = isFav(original.puzzle);
      return iconButton({
        icon: "star",
        label: on ? `${puzzleName(original)} 즐겨찾기 해제` : `${puzzleName(original)} 즐겨찾기`,
        class: "btn-toggle",
        "aria-pressed": String(on),
        "data-star": id,
        onClick: async () => {
          const result = await onFavorite(original, !on);
          info.textContent =
            result === "ok"
              ? on
                ? "즐겨찾기를 해제했어요."
                : "즐겨찾기에 넣었어요. 원본 퍼즐이 보존돼요."
              : result === "full"
                ? "즐겨찾기가 가득 찼어요. 하나를 해제한 뒤 넣어 주세요."
                : "저장소에 쓰지 못했어요.";
          render(`star:${id}`);
        },
      });
    };
    const rows =
      tab === "history"
        ? history()
            .slice()
            .reverse()
            .map(entry => {
              const detail = [
                formatTime(entry.elapsed),
                ...(showMistakes ? [`실수 ${entry.mistakes}`] : []),
                `힌트 ${entry.hints}`,
              ].join(" · ");
              return el(
                "div",
                { class: "library-entry", "data-entry": entry.attemptId },
                menuRow({
                  title: puzzleName(entry),
                  desc: detail,
                  meta: dateOf(entry.completedAt) || undefined,
                  "data-attempt": entry.attemptId,
                  onClick: () => play(entry, "퍼즐"),
                }),
                starButton(entry, entry.attemptId),
                confirmButton({
                  label: "이력 삭제",
                  confirmLabel: "정말 삭제",
                  "data-delete": entry.attemptId,
                  onConfirm: async () => {
                    info.textContent = (await onRemoveHistory(entry.attemptId))
                      ? "이력에서 지웠어요. 완료 횟수와 연속 기록은 그대로예요."
                      : "저장소에서 지우지 못했어요.";
                    render();
                  },
                })
              );
            })
        : favs
            .slice()
            .reverse()
            .map(fav =>
              el(
                "div",
                { class: "library-entry", "data-entry": fav.puzzle },
                menuRow({
                  title: puzzleName(fav),
                  desc: `원본 퍼즐 보존${dateOf(fav.savedAt) ? ` · ${dateOf(fav.savedAt)}` : ""}`,
                  "data-favorite": fav.puzzle,
                  onClick: () => play(fav, "퍼즐"),
                }),
                starButton(fav, fav.puzzle)
              )
            );
    const empty =
      tab === "history"
        ? "아직 끝낸 퍼즐의 이력이 없어요. 이 기능을 쓴 뒤에 끝낸 판부터 쌓여요."
        : "즐겨찾기한 퍼즐이 없어요. 이력이나 결과 화면에서 별을 눌러 넣어요.";
    const note =
      tab === "history"
        ? `최근 ${HISTORY_KEEP}판의 요약만 남고 오래된 것은 정리돼요. 이력을 지우거나 정리해도 완료 횟수·연속 기록·업적은 그대로예요. 같은 판을 다시 풀어 끝내면 기록에 한 번 더 들어가요.`
        : "즐겨찾기는 이력과 따로 원본 퍼즐을 보존해요. 이력이 정리되어도 남고, 풀던 판이 있으면 이어서 풀어요.";
    const body = el(
      "div",
      { class: "library-body" },
      el("p", { class: "field-help", text: note }),
      el(
        "div",
        { class: "menu-list", id: "history-list", "data-count": String(rows.length) },
        ...(rows.length ? rows : [el("p", { class: "field-help", text: empty })])
      )
    );
    fillDialog(dialog, {
      title: "완료한 퍼즐",
      body,
      notice: info,
      actions: [],
      closeId: "history-close",
      tabs: tabBar({
        tabs: TABS,
        active: tab,
        onSelect: next => {
          tab = /** @type {"history" | "favorites"} */ (next);
          info.textContent = "";
          render();
          /** @type {HTMLElement | null} */ (dialog.querySelector(`.dialog-tabs [data-value="${next}"]`))?.focus();
        },
      }),
    });
    if (focus) {
      const [part, id] = focus.split(/:(.*)/s);
      /** @type {HTMLElement | null} */ (
        [...dialog.querySelectorAll(`[data-${part}]`)].find(n => n.getAttribute(`data-${part}`) === id) ?? null
      )?.focus();
    }
  };

  render();
  dialog.showModal();
};
