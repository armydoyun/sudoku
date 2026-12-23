// 저장 방식 전환 안내(SAVE-01D3-R4): 기록 → 백업의 "저장 방식 전환 안내"에서 여는 창.
// 안내 → 기존 작업 정산 확인 → 정확한 원본 파일 받기와 보관 확인 → 두 번 눌러 확정 → 결과의 흐름을 그린다.
// 순서·분류·저장 접근은 js/app/save-switch.js(호출자가 주입)가 하고, 여기서는 문구와 버튼만 다룬다.
// 공개 제품에는 연결하지 않는다(시험 전용 조립에서만 mount) — docs/SAVE_01D3_DESIGN.md §12.
import { byId as $, el, fieldRow } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { button, confirmButton, fileButton, toggle } from "./components.js";

/** @typedef {import("../app/save-switch.js").SwitchResult} SwitchResult */

/** 전환을 시작하기 전에 읽어 두어야 하는 안내(상시 표시가 아니라 이 창을 열었을 때만) */
export const SWITCH_NOTES = Object.freeze([
  "이 브라우저에 있는 진행과 기록을 새 저장 방식으로 옮겨요. 취소하면 지금 그대로예요.",
  "다른 창의 진행을 먼저 보관하고 모두 닫은 뒤 온라인에서 새 버전을 다시 열어 주세요.",
  "다른 Sudoku 탭과 창, 설치한 앱, 예전에 내려받은 HTML 파일을 모두 닫고 이 창 하나만 남겨 주세요. 이 앱은 다른 창이 정말 닫혔는지 알 수 없어요.",
  "브라우저 데이터를 지우면 이 브라우저의 저장 자료를 잃을 수 있어요. 바꾼 뒤에도 아래 원본 파일을 따로 보관해 두세요.",
  "바꾼 뒤 예전 방식의 문서나 파일을 다시 열면 다른 진행이 보이거나 저장되지 않을 수 있어요. 서로 호환되지 않아요.",
]);

const READY_TEXT = {
  ok: "저장이 모두 끝나 있어요.",
  saving: "저장하는 중이에요. 끝나면 이 창이 알려 드려요.",
  unsaved:
    "저장하지 못한 진행이 있어요. 저장 상태 창에서 먼저 저장하거나 복구 파일을 받아 주세요. 그동안은 바꾸지 않아요.",
  unconfirmed: "저장됐는지 확인되지 않은 작업이 있어요. 저장 상태 창에서 결과를 확인해 주세요. 그동안은 바꾸지 않아요.",
  conflict: "다른 탭과 저장이 엇갈려 있어요. 저장 상태 창에서 먼저 정리해 주세요. 그동안은 바꾸지 않아요.",
};

/** @param {string} reason */
export const describeReady = reason =>
  READY_TEXT[/** @type {keyof typeof READY_TEXT} */ (reason)] ?? READY_TEXT.unsaved;

/** 닫기 전에 멈춘 이유(세션은 그대로다) @param {string} reason */
export function describeBlocked(reason) {
  if (reason === "release") return "새 버전을 확인할 수 없어 바꾸지 않았어요. 온라인에서 다시 열어 주세요.";
  if (reason === "source-changed")
    return "원본 파일을 받은 뒤 저장 자료가 바뀌었어요. 이전 확인은 사라졌어요. 새 원본 파일을 받아 주세요. 아직 아무것도 바꾸지 않았어요.";
  return `${describeReady(reason)} 아직 아무것도 바꾸지 않았어요.`;
}

/** 초기화 이후 멈춘 지점을 사용자 말로(어느 쪽이든 새 저장 방식이 만들어졌는지는 단정하지 않는다) @param {string} reason */
function afterInitReason(reason) {
  if (reason === "initialize") return "새 저장 방식을 만드는 도중에 멈췄어요. 만들어졌는지 확인하지 못했어요.";
  if (reason === "verify") return "새 저장 방식을 만든 뒤 내용을 확인하지 못했어요.";
  if (reason === "marker" || reason === "marker-mismatch")
    return "새 저장 방식은 만들었지만 시작 표시를 확인하지 못했어요.";
  if (reason === "epoch-mismatch") return "다시 시작해 보니 이번에 만든 저장 방식과 다른 것이 골라졌어요.";
  return "바꾸는 도중에 결과를 확인하지 못했어요.";
}

/**
 * 전환을 시도한 결과를 사용자 문구로. 성공은 새 방식으로 다시 시작해 이번에 만든 것임이 확인된 경우에만 말하고, 초기화 이후의 이상은 읽기 전용으로 멈췄다고 말한다
 * @param {Exclude<SwitchResult, { kind: "blocked" }>} result
 * @returns {{ lines: string[], recovery: boolean, reopen: boolean }}
 *   recovery: 복구 자료 받기를 낸다 · reopen: "다시 열기"를 낸다. 초기화 이후의 멈춤에서는 내지 않는다 —
 *   새 문서의 시작 판정이 옛 방식 후보로 나올 수 있는데(저장 증거가 남지 않았다면) 그 길을 이 화면이 열어 주지 않는다
 */
export function describeSwitchResult(result) {
  switch (result.kind) {
    case "switched":
      return {
        lines: [
          "저장 방식을 바꿨어요. 이전 저장 자료와 원본 파일을 보관해 두세요.",
          "새 저장 방식으로 다시 열어 확인해요. 아래 버튼을 눌러 주세요.",
        ],
        recovery: false,
        reopen: true,
      };
    case "resume":
      return {
        lines: [
          resumeReason(result.reason),
          "저장 자료는 바뀌지 않았어요. 이전 방식 그대로 쓸 수 있어요. 아래 버튼으로 다시 열면 새로 시작해요. 처음부터 다시 해 주세요.",
        ],
        recovery: false,
        reopen: true,
      };
    case "other-switched":
      return {
        lines: ["다른 창에서 이미 저장 방식을 바꿨어요. 이 창은 바꾸지 않았어요.", "아래 버튼으로 다시 열어 주세요."],
        recovery: false,
        reopen: true,
      };
    default:
      // R2: 이 창이 DB를 만들기 전에 남긴 전환 기록(G)만 남았을 수 있다. 다른 자료라고 말하지 않고, 지우거나 다시 시도하지 않는다
      if (result.stage === "before-init" && result.step === "guard")
        return {
          lines: [
            "바꾸기 전 기록을 남기는 중에 멈췄어요. 새 저장 방식은 만들지 않았지만, 남은 기록 때문에 읽기 전용으로 멈췄어요. 이 창은 더 저장하지 않아요.",
            "복구 파일로 읽을 수 있는 자료를 받아 두세요. 남은 기록은 자동으로 지우거나 다시 시도하지 않아요.",
          ],
          recovery: true,
          reopen: true,
        };
      return result.stage === "before-init"
        ? {
            lines: [
              "다른 저장 자료가 이미 있어서 바꾸지 않고 읽기 전용으로 멈췄어요. 이 창은 더 저장하지 않아요.",
              "복구 파일로 읽을 수 있는 자료를 받아 두고, 다시 열어 주세요. 자동으로 되돌리거나 지우지 않아요.",
            ],
            recovery: true,
            reopen: true,
          }
        : {
            lines: [
              afterInitReason(result.reason),
              "읽기 전용으로 멈췄고 이 창은 더 저장하지 않아요. 저장 자료를 지우거나 되돌리거나 다시 시도하지 않았어요.",
              "먼저 복구 파일로 읽을 수 있는 자료를 받아 두세요. 이 창을 닫고 새로 여는 것은 앱이 막을 수 없어요. 새로 열었을 때 어떻게 시작될지는 남아 있는 저장 자료에 따라 달라서, 예전 방식으로 열릴 수도 있고 읽기 전용으로 멈출 수도 있어요. 이 창이 그 결과를 정해 주지 않아요.",
            ],
            recovery: true,
            reopen: false,
          };
  }
}

/** @param {string} reason */
function resumeReason(reason) {
  if (reason === "legacy-active") return "다른 Sudoku 창이 아직 열려 있어서 바꾸지 못했어요. 다른 창을 닫아 주세요.";
  if (reason === "source-changed") return "원본 파일을 받은 뒤 저장 자료가 바뀌어서 바꾸지 못했어요.";
  if (reason === "lock-unavailable") return "이 브라우저에서는 다른 창과의 충돌을 막을 수 없어서 바꾸지 못했어요.";
  return "바꾸는 일을 시작하지 못했어요.";
}

/**
 * @param {{
 *   announce: (text: string) => void,
 *   readiness: () => { ok: true } | { ok: false, reason: string },
 *   captureSource: () => { ok: true, text: string, raw: Readonly<Record<string, string>> } | { ok: false },
 *   unchanged: (raw: Readonly<Record<string, string>>) => boolean,
 *   download: (text: string) => boolean,
 *   run: (source: { text: string, raw: Readonly<Record<string, string>> }) => Promise<SwitchResult>,
 *   onReload: (result: SwitchResult | null) => void,
 *   onRecovery?: () => Promise<{ requested: boolean }>,
 *   onOpenStatus?: () => void,
 *   subscribe?: (fn: () => void) => void,
 * }} o
 *   readiness: 지금 정산 상태(동기) · captureSource/unchanged: 전체 원본 파일 글과 그것이 지금도 같은지 ·
 *   download: 파일 내려받기를 요청한다(요청만 알 수 있다) · run: 확정 뒤의 순서 전체(app/save-switch.js runSwitch) ·
 *   onReload: 새 문서로 다시 연다 · onRecovery: 읽기 전용 복구 파일 · subscribe: 저장 상태가 바뀔 때 다시 그린다
 */
export const mountSaveSwitch = ({
  announce,
  readiness,
  captureSource,
  unchanged,
  download,
  run,
  onReload,
  onRecovery,
  onOpenStatus,
  subscribe,
}) => {
  const dialog = /** @type {HTMLDialogElement} */ ($("save-switch"));
  const info = el("p", { class: "notice-slot", role: "status" });

  /** @type {{ text: string, raw: Readonly<Record<string, string>>, requested: boolean, kept: boolean, verified: boolean | null } | null} */
  let source = null;
  /** "intro" 확정 전(취소 가능) · "running" 확정 뒤 진행 중 · "done" 끝(닫은 세션: 다시 열기만) */
  let phase = /** @type {"intro" | "running" | "done"} */ ("intro");
  /** @type {SwitchResult | null} */
  let outcome = null;
  let busy = false;
  let recovering = false;

  /** 받아 둔 원본이 지금 저장 자료와 달라졌으면 확인을 모두 무효로 돌린다 */
  const refreshSource = () => {
    if (!source || phase !== "intro" || unchanged(source.raw)) return;
    source = null;
    info.textContent = describeBlocked("source-changed");
  };

  const draw = () => {
    refreshSource();
    const ready = readiness();
    const closed = phase !== "intro";
    /** @type {HTMLElement[]} */
    const body = [];
    if (phase === "done" && outcome && outcome.kind !== "blocked") {
      const { lines, recovery } = describeSwitchResult(outcome);
      body.push(
        el("ul", { id: "save-switch-result", class: "field-help" }, ...lines.map(text => el("li", { text }))),
        ...(recovery && onRecovery
          ? [
              el(
                "div",
                { class: "backup-actions" },
                button({
                  id: "save-switch-recovery",
                  label: "복구 파일 받기",
                  icon: "download",
                  onClick: async () => {
                    if (recovering) return;
                    recovering = true;
                    try {
                      const { requested } = await onRecovery();
                      info.textContent = requested
                        ? "복구 파일 내려받기를 요청했어요. 브라우저가 파일을 저장했는지는 이 앱이 알 수 없어요."
                        : "복구 파일을 받지 못했어요. 다시 눌러 주세요.";
                    } catch {
                      info.textContent = "복구 파일을 받지 못했어요. 다시 눌러 주세요.";
                    } finally {
                      recovering = false;
                    }
                  },
                })
              ),
            ]
          : [])
      );
    } else if (phase === "running") {
      body.push(
        el("p", {
          id: "save-switch-running",
          class: "field-help",
          text: "바꾸는 중이에요. 이 창을 닫지 말고 기다려 주세요.",
        })
      );
    } else {
      body.push(
        el("ul", { id: "save-switch-notes", class: "field-help" }, ...SWITCH_NOTES.map(text => el("li", { text }))),
        el("p", {
          id: "save-switch-ready",
          class: "field-help",
          text: ready.ok === false ? describeReady(ready.reason) : READY_TEXT.ok,
        }),
        ...(ready.ok === false && onOpenStatus
          ? [button({ id: "save-switch-status", label: "저장 상태 보기", onClick: () => onOpenStatus() })]
          : []),
        sourceSection(ready.ok)
      );
    }

    const confirmEnabled = phase === "intro" && ready.ok && source !== null && source.requested && source.kept;
    const confirm = confirmButton({
      id: "save-switch-confirm",
      label: "저장 방식 바꾸기",
      confirmLabel: "정말 바꾸기",
      variant: "primary",
      disabled: !confirmEnabled,
      onConfirm: start,
    });
    /** @type {HTMLElement[]} */
    const actions = phase === "intro" ? [confirm] : [];
    if (phase === "done" && outcome && outcome.kind !== "blocked" && describeSwitchResult(outcome).reopen)
      actions.push(
        button({
          id: "save-switch-reload",
          label: "다시 열기",
          icon: "restart",
          variant: "primary",
          onClick: () => onReload(outcome),
        })
      );
    const active = document.activeElement;
    const focusedId = dialog.contains(active) && active instanceof HTMLElement ? active.id : "";
    fillDialog(dialog, {
      title: "저장 방식 전환 안내",
      body: el("div", {}, ...body),
      notice: info,
      actions,
      closeId: "save-switch-close",
      closeLabel: "취소",
    });
    // 확정한 뒤에는 이 세션을 되살리지 않으므로 취소·닫기를 막는다(진행 중에는 결과를 기다려야 하고, 끝난 뒤에는 다시 열기만 남는다)
    for (const close of dialog.querySelectorAll("#save-switch-close, .dialog-head button")) {
      /** @type {HTMLButtonElement} */ (close).disabled = closed;
    }
    // 다시 그려도 누르던 자리에 초점을 둔다(없어졌으면 안전한 닫기·다시 열기로)
    if (focusedId) {
      const same = dialog.querySelector(`#${focusedId}`);
      const target = same instanceof HTMLElement && !(same instanceof HTMLButtonElement && same.disabled) ? same : null;
      (
        target ??
        /** @type {HTMLElement | null} */ (
          dialog.querySelector("#save-switch-reload, #save-switch-recovery, #save-switch-close")
        )
      )?.focus();
    }
  };

  /** @param {boolean} ready */
  const sourceSection = ready => {
    const exportButton = button({
      id: "save-switch-export",
      label: source ? "원본 파일 다시 받기" : "원본 파일 받기",
      icon: "download",
      disabled: !ready,
      onClick: exportSource,
    });
    const kept = toggle({
      id: "save-switch-kept",
      checked: Boolean(source?.kept),
      disabled: !source?.requested || !ready,
      onChange: on => {
        if (!source) return;
        source.kept = on;
        draw();
      },
    });
    const verify = fileButton({
      id: "save-switch-verify",
      label: "받은 파일 확인(선택)",
      icon: "upload",
      accept: ".json,application/json",
      disabled: !source,
      onFile: async file => {
        // 읽는 동안 창을 취소하거나 새로 열었거나 원본 파일을 다시 받았다면 이 결과는 버린다 — 지금 보이는 원본(같은 객체)에만 반영한다
        const target = source;
        if (!target || phase !== "intro") return;
        const text = await file.text().catch(() => "");
        if (source !== target || phase !== "intro" || !dialog.open) return;
        // 파일이 지금 받아 둔 원본과 글자까지 같을 때만 같다고 한다(저장 자료가 그 뒤 바뀌었으면 위에서 이미 무효가 된다)
        target.verified = text === target.text;
        info.textContent = target.verified
          ? "고른 파일이 지금 저장 자료의 원본과 같아요. 그래도 파일을 따로 보관했다는 확인은 직접 해 주세요."
          : "고른 파일이 지금 원본과 달라요. 이 파일은 쓸 수 없어요. 원본 파일을 다시 받아 주세요.";
        if (!target.verified) target.kept = false;
        draw();
      },
    });
    return el(
      "section",
      { class: "backup", "aria-label": "원본 파일" },
      el("h3", { class: "records-subtitle", text: "원본 파일" }),
      el("p", {
        class: "field-help",
        text: "지금 이 브라우저의 저장 자료 전체를 있는 그대로 담은 전환 원본 파일이에요. 일반 백업 파일이나 복구 파일과 달라서 그 파일을 가져오는 데는 쓰지 못해요. 내려받기를 요청해도 파일이 실제로 보관되는지는 이 앱이 알 수 없어요.",
      }),
      el("div", { class: "backup-actions" }, exportButton, verify),
      ...(source
        ? [
            el("p", {
              id: "save-switch-source",
              class: "field-help",
              text: source.requested
                ? `내려받기를 요청했어요(키 ${Object.keys(source.raw).length}개). 파일이 내려받아졌는지 직접 확인해 주세요. 저장 창을 취소했다면 파일이 없어요.${source.verified ? " 고른 파일은 이 원본과 같아요." : ""}`
                : "원본 파일을 받지 못했어요. 다시 눌러 주세요.",
            }),
          ]
        : []),
      fieldRow({
        id: "save-switch-kept",
        label: "새 버전을 열고 다른 창을 닫았으며 받은 파일을 따로 보관했어요",
        hint: "확인해야 바꿀 수 있어요. 저장 자료가 바뀌면 다시 받아야 해요.",
        control: kept,
        disabled: !source || !ready,
      })
    );
  };

  const exportSource = () => {
    const made = captureSource();
    if (!made.ok) {
      source = null;
      info.textContent =
        "저장 자료 전체를 읽지 못해 원본 파일을 만들지 못했어요. 저장 공간·브라우저 설정을 확인해 주세요.";
      draw();
      return;
    }
    const requested = download(made.text);
    source = { text: made.text, raw: made.raw, requested, kept: false, verified: null };
    info.textContent = requested
      ? "원본 파일 내려받기를 요청했어요. 파일을 확인하고 따로 보관한 뒤 아래를 켜 주세요."
      : "원본 파일을 만들지 못했어요. 다시 눌러 주세요.";
    draw();
  };

  const start = async () => {
    if (busy || phase !== "intro" || !source || !source.kept || !source.requested) return;
    busy = true;
    const chosen = { text: source.text, raw: source.raw };
    /** @type {SwitchResult} */
    let result;
    try {
      // 이 호출의 앞부분이 동기 구간이다: 받아 둔 원본·정산 상태를 다시 확인한 직후 세션을 닫는다. 막히면 아무것도 닫지 않고 돌아온다
      const running = run(chosen);
      // 동기 구간에서 막혔는지는 결과로만 알 수 있다 — 닫혔을 가능성이 있으면 되돌리지 않는다. 막힌 경우(blocked)에만 아래에서 되돌린다
      phase = "running";
      draw();
      result = await running;
    } catch {
      result = { kind: "hold", stage: "after-init", reason: "run-threw" };
    } finally {
      busy = false;
    }
    if (result.kind === "blocked") {
      phase = "intro";
      if (result.reason === "source-changed") source = null;
      else if (source) source.kept = false;
      info.textContent = describeBlocked(result.reason);
      draw();
      return;
    }
    outcome = result;
    phase = "done";
    info.textContent = "";
    draw();
    announce(result.kind === "switched" ? "저장 방식을 바꿨어요." : "저장 방식을 바꾸지 못했어요.");
    /** @type {HTMLElement | null} */ (dialog.querySelector("#save-switch-reload, #save-switch-recovery"))?.focus();
  };

  // Esc·뒤로가기: 확정 전에는 취소, 확정 뒤에는 닫지 않는다
  dialog.addEventListener("cancel", event => {
    if (phase !== "intro") event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (phase === "intro") {
      // 취소: 받아 둔 확인은 버린다(문서·세션·저장 권위는 그대로다)
      source = null;
      info.textContent = "";
    }
  });
  const redraw = () => {
    if (dialog.open && phase === "intro") draw();
  };
  subscribe?.(redraw);
  window.addEventListener("storage", redraw);

  return {
    open() {
      if (dialog.open) return;
      phase = "intro";
      outcome = null;
      source = null;
      info.textContent = "";
      draw();
      const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.addEventListener(
        "close",
        () => phase === "intro" && opener?.isConnected && opener.focus({ preventScroll: true }),
        {
          once: true,
        }
      );
      dialog.showModal();
      $("save-switch-close").focus();
    },
  };
};
