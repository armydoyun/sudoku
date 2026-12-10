// 저장 상태(S04): 저장하지 못했거나(failed) 다른 탭과 엇갈리면(conflict) 머리글 가운데에 표시를 띄우고,
// 대화상자에서 다시 저장 · 백업 파일 받기 · 어느 쪽을 남길지 고르기를 한다. 상태와 저장은 js/app/store.js.
import { byId as $, el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { button, confirmButton } from "./components.js";

/** @typedef {import("../app/store.js").SaveStatus} SaveStatus */

const TEXT = {
  failed: {
    title: "저장하지 못했어요",
    label: "저장 안 됨",
    detail:
      "브라우저가 저장을 거절했어요(저장 공간이 가득 찼거나 사생활 보호 설정으로 막혔어요). 지금까지의 진행은 이 탭에 그대로 있어요. 공간을 비운 뒤 다시 저장하거나, 탭을 닫기 전에 백업 파일로 받아 두세요.",
  },
  conflict: {
    title: "다른 탭과 저장이 엇갈렸어요",
    label: "저장 충돌",
    detail:
      "다른 탭(창)에서 이 판의 저장을 바꿨어요. 이 탭은 덮어쓰지 않고 멈춰 있어요. 이 탭의 판으로 계속하면 다른 탭의 다른 판은 보관함으로 옮기고, 다른 탭의 저장을 불러오면 이 탭에서 저장하지 못한 수는 사라져요. 고르기 전에 백업 파일로 받아 둘 수 있어요.",
  },
};

/**
 * @param {{
 *   store: import("../app/idb-store.js").SessionStore,
 *   announce: (text: string) => void,
 *   onBackup: () => Promise<import("../app/backup.js").BackupDownload>,
 *   onTakeOver: () => Promise<boolean>,
 *   onReload: () => void,
 * }} o
 *   onBackup: 메모리의 진행까지 담아 백업 파일을 내려받는다 · onTakeOver: 이 탭의 판으로 칸을 다시 쓴다 ·
 *   onReload: 저장된 것으로 다시 연다
 */
export const mountSaveStatus = ({ store, announce, onBackup, onTakeOver, onReload }) => {
  const alert = /** @type {HTMLButtonElement} */ ($("save-alert"));
  const label = /** @type {HTMLElement} */ (alert.querySelector(".btn-label"));
  const dialog = /** @type {HTMLDialogElement} */ ($("save-status"));
  const info = el("p", { class: "notice-slot", role: "status" });

  const draw = () => {
    const status = store.status;
    const text =
      status === "failed" || status === "conflict"
        ? TEXT[status]
        : { title: "저장했어요", detail: "모든 변경을 이 브라우저에 저장했어요." };
    const backup = button({
      id: "save-status-backup",
      label: "백업 파일 받기",
      icon: "download",
      onClick: async () => {
        const { downloaded, complete } = await onBackup();
        info.textContent = !downloaded
          ? "백업 파일을 만들지 못했어요."
          : complete
            ? "백업 파일을 내려받았어요. 안전한 곳에 보관해 주세요."
            : "백업 파일을 내려받았어요. 전체 내용은 확인되지 않았어요.";
      },
    });
    const actions =
      status === "failed"
        ? [
            button({
              id: "save-status-retry",
              label: "다시 저장",
              icon: "restart",
              variant: "primary",
              onClick: async () => {
                const saved = await store.retry();
                info.textContent = saved
                  ? "모두 저장했어요."
                  : "아직 저장하지 못했어요. 저장 공간을 비운 뒤 다시 눌러 주세요.";
              },
            }),
            backup,
          ]
        : status === "conflict"
          ? [
              backup,
              confirmButton({
                id: "save-status-takeover",
                label: "이 탭으로 계속",
                confirmLabel: "정말 덮어쓰기",
                variant: "primary",
                onConfirm: async () => {
                  info.textContent = (await onTakeOver())
                    ? "이 탭의 판을 저장했어요."
                    : "저장하지 못했어요. 저장 공간을 확인해 주세요.";
                },
              }),
              confirmButton({
                id: "save-status-reload",
                label: "다른 탭 저장 불러오기",
                confirmLabel: "정말 불러오기",
                onConfirm: onReload,
              }),
            ]
          : [];
    const focused = dialog.contains(document.activeElement);
    fillDialog(dialog, {
      title: text.title,
      body: el(
        "div",
        {},
        el("p", { id: "save-status-details", class: "field-help", text: text.detail }),
        ...(actions.length ? [el("div", { class: "save-actions" }, ...actions)] : [])
      ),
      notice: info,
      actions: [],
      closeId: "save-status-close",
    });
    dialog.setAttribute("aria-describedby", "save-status-details");
    if (focused) $("save-status-close").focus();
  };

  const open = () => {
    if (dialog.open) return;
    info.textContent = "";
    draw();
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
      once: true,
    });
    dialog.showModal();
    $("save-status-close").focus();
  };

  /** @type {SaveStatus} */
  let shown = "clean";
  /** @param {SaveStatus} status @param {boolean} [first] 시작할 때(대화상자를 띄우지 않고 표시만) */
  const show = (status, first = false) => {
    const warn = status === "failed" || status === "conflict";
    // 차례를 기다리는 중(dirty)은 잠깐이라 표시를 바꾸지 않는다
    if (status === "dirty") return;
    alert.classList.toggle("is-invisible", !warn);
    if (warn) {
      label.textContent = TEXT[status].label;
      alert.setAttribute("aria-label", `${TEXT[status].label}: 저장 상태 보기`);
    }
    if (dialog.open) draw();
    if (warn && status !== shown) {
      announce(`${TEXT[status].title}.`);
      if (!first) open();
    } else if (!warn && shown !== "clean") announce("모두 저장했어요.");
    shown = status;
  };

  alert.addEventListener("click", open);
  store.onStatus(status => show(status));
  show(store.status, true);
  return { open };
};
