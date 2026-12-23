// 저장 상태(S04): 저장하지 못했거나(failed) 다른 탭과 엇갈리는 등 사용자가 알아야 할 때만 머리글 가운데에 표시를 띄우고,
// 대화상자에서 다시 저장 · 백업/복구 파일 받기 · 어느 쪽을 남길지 고르기를 한다. 상태와 저장은 js/app/store.js·idb-store.js.
// 무엇을 보여 주고 어떤 동작을 낼지는 js/ui/save-view.js의 순수 함수가 정하고, 여기서는 그 결과만 그린다 —
// 저장 권위·쓰기 허가는 저장소(facade)와 시작 경계의 몫이다(docs/SAVE_01D3_DESIGN.md).
import { byId as $, el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { button, confirmButton } from "./components.js";
import { describeRecovery, describeReopen, isRisky } from "./recovery-report.js";
import { allows, describeConfirmation, describeSave } from "./save-view.js";

/** @typedef {import("../app/store.js").SaveStatus} SaveStatus */
/** @typedef {import("./save-view.js").SaveAction} SaveAction */
/** @typedef {import("./recovery-report.js").RecoveryOutcome} RecoveryOutcome */
/** @typedef {import("./recovery-report.js").ReopenRisk} ReopenRisk */

const STALE = "저장 상태가 바뀌어서 이 동작은 하지 않았어요. 지금 상태를 다시 보여 드려요.";

/**
 * @param {{
 *   store: import("../app/idb-store.js").SessionStore | null,
 *   hold?: { cause: "mismatch" | "inaccessible" | "stalled" | "assembly" } | null,
 *   announce: (text: string) => void,
 *   onBackup: () => Promise<import("../app/backup.js").BackupDownload>,
 *   onTakeOver: () => Promise<boolean>,
 *   onReload: () => void,
 *   onRecovery?: (signal: AbortSignal) => Promise<RecoveryOutcome>,
 *   onReview?: () => void,
 *   onProgress?: () => ReopenRisk,
 *   leaveGuard?: (sync: () => void) => void,
 * }} o
 *   store: 저장 상태의 출처. 시작에서 보류된 문서(hold)는 저장소 없이 시작 경계의 판단(cause)만 쓴다 ·
 *   onBackup: 메모리의 진행까지 담아 백업 파일을 내려받는다 · onTakeOver: 이 탭의 판으로 칸을 다시 쓴다(LS 전용) ·
 *   onReload: 저장된 것으로 다시 연다(실제 재열기 직전에 세션을 닫는 일은 호출자가 한다) · onRecovery: 쓰지 않고 읽기만 하는 복구 파일을
 *   내려받는다 · onProgress: 다시 열면 잃을 진행의 읽기 전용 요약(session.reopenRisk). 조립이 멈춘 보류(assembly)는 이것으로
 *   다시 열기 확인을 거친다 · leaveGuard: 저장소 없이 보류된 문서가 이탈 경고를 쓸 때(새 방식으로 시작한 조립 실패만) 위험이 바뀔 수
 *   있는 때를 알려 줄 구독. 받은 sync는 경고 리스너를 위험에 맞춰 붙이거나 뗀다(상시 리스너가 아니다)
 */
export const mountSaveStatus = ({
  store,
  hold = null,
  announce,
  onBackup,
  onTakeOver,
  onReload,
  onRecovery,
  onReview,
  onProgress,
  leaveGuard,
}) => {
  const alert = /** @type {HTMLButtonElement} */ ($("save-alert"));
  const label = /** @type {HTMLElement} */ (alert.querySelector(".btn-label"));
  const dialog = /** @type {HTMLDialogElement} */ ($("save-status"));
  const info = el("p", { class: "notice-slot", role: "status" });

  /** 이 문서의 저장 권한이 끝났다(revoke): 저장소 상태와 상관없이 다시 열기만 낸다 */
  let revoked = false;
  /** 보류 원인: 시작 경계가 준 것 또는 이 문서가 권한을 내려놓은 것(revoke) */
  const holdCause = () => (revoked ? /** @type {const} */ ("revoked") : (hold?.cause ?? null));
  const current = () =>
    describeSave({
      kind: store?.kind,
      status: store?.status,
      detail: store && "detail" in store ? store.detail : null,
      hold: holdCause(),
    });

  /** 진행 중인 동작(같은 동작을 두 번 시작하지 않는다)과 복구 수집의 취소 손잡이. 버튼은 끄지 않고 여기서 막아 초점을 지킨다 */
  const running = new Set();
  /** @type {AbortController | null} */
  let collecting = null;
  /** 마지막 복구 파일 결과(같은 상태에서만 보인다: 상태 키가 바뀌면 지운다) */
  /** @type {{ key: string, lines: string[], kind: "requested" | "partial" | "failed" | "cancelled", stamp: string } | null} */
  let report = null;
  let drawnKey = "";
  /** 다시 열기 확인 단계(안내를 보여 주는 중)인가, 그때 보여 준 진행의 표지, 이미 다시 열기를 확정했는가 */
  let reopening = false;
  let panelStamp = "";
  let reopened = false;

  /**
   * 동작 하나를 안전하게 실행한다: 이 화면을 그릴 때의 상태에서 지금도 허용되는지 다시 묻고(늦게 눌린 낡은 버튼이
   * 현재 권한을 우회하지 못하게), 끝난 뒤에도 상태가 그대로일 때만 결과 문구를 쓴다.
   * @param {string} drawn 버튼을 그린 때의 상태 키 @param {SaveAction} action
   * @param {() => Promise<string | void | { final: true, text: string }>} run 결과 문구를 돌려준다(final: 상태가 바뀌어도 참인 사실)
   */
  const perform = async (drawn, action, run) => {
    if (action === "reload" && reopened) return;
    const now = current();
    if (now.key !== drawn || !allows(now, action)) {
      info.textContent = STALE;
      draw();
      return;
    }
    if (running.has(action)) return;
    running.add(action);
    /** @type {string | void | { final: true, text: string }} */
    let text;
    try {
      text = await run();
    } catch {
      text = "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
    } finally {
      running.delete(action);
    }
    // 상태가 그대로이거나 모두 저장된 정상으로 바뀐 경우에만 결과를 알린다 — 늦게 도착한 결과가 새 보류를 덮지 않는다
    const after = current().key;
    if (typeof text === "object") {
      info.textContent = text.final ? text.text : "";
      draw();
    } else if (after === drawn || after === "clean") {
      if (text) info.textContent = text;
      draw();
    }
  };

  /** 받는 동안만 누를 수 있는 "받기 취소" — 다시 그리지 않고 켜고 꺼서 눌러 둔 버튼의 초점을 지킨다 */
  const setCancelEnabled = (/** @type {boolean} */ on) => {
    const cancel = /** @type {HTMLButtonElement | null} */ (dialog.querySelector("#save-status-recovery-cancel"));
    if (cancel) cancel.disabled = !on;
  };

  const draw = () => {
    const view = current();
    if (drawnKey && drawnKey !== view.key) {
      info.textContent = "";
      report = null;
      reopening = false;
    }
    drawnKey = view.key;
    const key = view.key;
    /** @param {SaveAction} action */
    const offered = action => allows(view, action);
    const actions = [];

    if (key === "evidence-full" && onReview)
      actions.push(
        button({
          id: "review-open",
          label: "이전 저장 확인",
          onClick: () => {
            if (current().key === key && !retired && dialog.open && !running.size) onReview();
          },
        })
      );
    if (offered("retry"))
      actions.push(
        button({
          id: "save-status-retry",
          label: "다시 저장",
          icon: "restart",
          variant: "primary",
          onClick: () =>
            perform(key, "retry", async () =>
              (await /** @type {NonNullable<typeof store>} */ (store).retry())
                ? "모두 저장했어요."
                : store?.kind === "idb" && current().key !== "quota"
                  ? current().title
                  : "아직 저장하지 못했어요. 저장 공간을 비운 뒤 다시 눌러 주세요."
            ),
        })
      );
    if (offered("confirm"))
      actions.push(
        button({
          id: "save-status-confirm",
          label: "저장 결과 확인",
          icon: "restart",
          variant: "primary",
          onClick: () =>
            perform(key, "confirm", async () => {
              const target = /** @type {NonNullable<typeof store>} */ (store);
              // 같은 작업의 결과 확인이 먼저고, 그 뒤에야 기다리던 다른 저장을 이어서 시도한다(저장소의 기존 계약). 새 작업은 만들지 않는다
              const done = await target.retry();
              // 결과 불명이 풀렸다는 사실만으로 성공을 말하지 않는다 — 저장소가 알려 준 확인 결과와 지금의 상위 상태로 안내한다
              const out = describeConfirmation({
                confirmation: "confirmation" in target ? target.confirmation : null,
                detail: "detail" in target ? target.detail : null,
                done,
              });
              return out.final ? { final: true, text: out.text } : out.text;
            }),
        })
      );
    if (offered("recheck"))
      actions.push(
        button({
          id: "save-status-recheck",
          label: "다시 확인",
          icon: "restart",
          variant: "primary",
          onClick: () =>
            perform(key, "recheck", async () => {
              const target = /** @type {{ refresh?: () => Promise<unknown> } | null} */ (store);
              if (!target?.refresh) return "";
              try {
                await target.refresh();
                return "저장 자료를 다시 읽었어요.";
              } catch {
                return "아직 저장 자료를 열 수 없어요.";
              }
            }),
        })
      );
    if (offered("recovery") && onRecovery)
      actions.push(
        button({
          id: "save-status-recovery",
          label: "복구 자료 받기",
          icon: "download",
          onClick: () =>
            perform(key, "recovery", async () => {
              collecting = new AbortController();
              setCancelEnabled(true);
              // 받은 뒤 이 탭의 진행이 바뀌었는지 알아볼 수 있게, 수집을 시작하는 때의 표지를 적어 둔다
              const stamp = onProgress?.().stamp ?? "";
              try {
                const outcome = await onRecovery(collecting.signal);
                const { status, lines } = describeRecovery(outcome);
                const whole = outcome.summary?.outcome === "complete" && outcome.summary.progress !== "uncertain";
                const kind = outcome.requested
                  ? whole
                    ? "requested"
                    : "partial"
                  : outcome.problem === "cancelled"
                    ? "cancelled"
                    : "failed";
                report = { key, lines, kind, stamp };
                return status;
              } finally {
                collecting = null;
                setCancelEnabled(false);
              }
            }),
        })
      );
    if (offered("recovery") && onRecovery)
      actions.push(
        button({
          id: "save-status-recovery-cancel",
          label: "받기 취소",
          disabled: !collecting,
          onClick: () => collecting?.abort(),
        })
      );
    if (offered("backup"))
      actions.push(
        button({
          id: "save-status-backup",
          label: "백업 파일 받기",
          icon: "download",
          onClick: () =>
            perform(key, "backup", async () => {
              const { downloaded, complete } = await onBackup();
              return !downloaded
                ? "백업 파일을 만들지 못했어요."
                : complete
                  ? "백업 파일을 내려받았어요. 안전한 곳에 보관해 주세요."
                  : "백업 파일을 내려받았어요. 전체 내용은 확인되지 않았어요.";
            }),
        })
      );
    if (offered("takeover"))
      actions.push(
        confirmButton({
          id: "save-status-takeover",
          label: "이 탭으로 계속",
          confirmLabel: "정말 덮어쓰기",
          variant: "primary",
          onConfirm: () =>
            perform(key, "takeover", async () =>
              (await onTakeOver()) ? "이 탭의 판을 저장했어요." : "저장하지 못했어요. 저장 공간을 확인해 주세요."
            ),
        })
      );
    /** @type {ReturnType<typeof describeReopen> | null} */
    let guide = null;
    if (offered("reload")) {
      const legacy = key === "conflict" && store?.kind === "legacy";
      const reopen = () =>
        perform(key, "reload", async () => {
          reopened = true;
          syncGuard();
          onReload();
        });
      // 시작 판정의 보류는 이 문서에 둔 진행이 없어 바로 연다. 조립이 멈춘 보류와 권한을 내려놓은 문서(revoked)는 세션의 진행이 남아 있을 수
      // 있어 아래 확인을 거친다
      const cause = holdCause();
      if (cause && cause !== "assembly" && cause !== "revoked")
        actions.push(button({ id: "save-status-reload", label: "다시 열기", icon: "restart", onClick: reopen }));
      else if (legacy)
        actions.push(
          confirmButton({
            id: "save-status-reload",
            label: "다른 탭 저장 불러오기",
            confirmLabel: "정말 불러오기",
            onConfirm: reopen,
          })
        );
      else if (!reopening)
        actions.push(
          button({
            id: "save-status-reload",
            label: "다시 열기",
            icon: "restart",
            onClick: () =>
              perform(key, "reload", async () => {
                reopening = true;
                panelStamp = onProgress?.().stamp ?? "";
              }),
          })
        );
      else {
        // 다시 열기 확인 단계: 잃을 것과 복구 파일의 실제 상태를 보여 주고, 돌아가거나 두 번 눌러 확정한다
        // 진행을 알려 줄 곳이 없는 조립 실패 보류는 "알 수 없음"으로 본다(잃을 것이 없다고 하지 않는다)
        const risk = onProgress?.() ?? {
          unsaved: false,
          unconfirmed: false,
          stamp: "",
          unknown: hold?.cause === "assembly",
        };
        guide = describeReopen(risk, report?.key === key ? report : null);
        actions.push(
          button({
            id: "save-status-reopen-back",
            label: "돌아가기",
            onClick: () => {
              reopening = false;
              info.textContent = "";
              draw();
            },
          }),
          confirmButton({
            id: "save-status-reopen",
            label: guide.risky ? "진행을 두고 다시 열기" : "다시 열기",
            confirmLabel: "정말 다시 열기",
            onConfirm: () =>
              perform(key, "reload", async () => {
                const now = onProgress?.();
                // 안내를 본 뒤 진행이 바뀌었으면 바뀐 안내를 다시 확인하게 하고 열지 않는다
                if (now && now.stamp !== panelStamp) {
                  panelStamp = now.stamp;
                  return { final: true, text: "그 사이 이 탭의 진행이 바뀌었어요. 안내를 다시 확인해 주세요." };
                }
                reopened = true;
                syncGuard();
                onReload();
              }),
          })
        );
      }
    }

    // 열린 창에서 눌러 둔 같은 동작에 초점을 유지하고, 사라졌으면 안전한 닫기로 옮긴다
    const active = document.activeElement;
    const focusedId = dialog.contains(active) && active instanceof HTMLElement && active.id ? active.id : "";
    const hadFocus = dialog.contains(active);
    fillDialog(dialog, {
      title: view.title,
      body: el(
        "div",
        {},
        el("p", { id: "save-status-details", class: "field-help", text: view.detail }),
        ...(guide
          ? [
              el(
                "ul",
                { id: "save-status-reopen-guard", class: "field-help" },
                ...guide.lines.map(line => el("li", { text: line }))
              ),
            ]
          : []),
        ...(actions.length ? [el("div", { class: "save-actions" }, ...actions)] : []),
        ...(report?.key === view.key && report.lines.length
          ? [
              el(
                "ul",
                { id: "save-status-recovery-report", class: "field-help" },
                ...report.lines.map(line => el("li", { text: line }))
              ),
            ]
          : []),
        ...(offered("recovery") && onRecovery
          ? [
              el("p", {
                id: "save-status-recovery-help",
                class: "field-help",
                text: "복구 파일은 장애를 살피기 위한 자료예요. 일반 백업과 달리 가져오기에는 쓸 수 없어요.",
              }),
            ]
          : [])
      ),
      notice: info,
      actions: [],
      closeId: "save-status-close",
    });
    dialog.setAttribute("aria-describedby", "save-status-details");
    if (hadFocus) {
      // 취소 버튼이 꺼지면 초점은 받기 버튼으로, 사라진 동작이면 닫기로 옮긴다
      const find = (/** @type {string} */ id) =>
        id ? /** @type {HTMLButtonElement | null} */ (dialog.querySelector(`#${id}`)) : null;
      const same = find(focusedId);
      // 취소 버튼이 꺼지면 받기 버튼으로, 확인 단계로 들어가면 돌아가기로, 나오면 다시 열기로
      const next = /** @type {Record<string, string>} */ ({
        "save-status-recovery-cancel": "save-status-recovery",
        "save-status-reload": "save-status-reopen-back",
        "save-status-reopen-back": "save-status-reload",
        "save-status-reopen": "save-status-reload",
      });
      const target = same && !same.disabled ? same : find(next[focusedId] ?? "");
      (target ?? $("save-status-close")).focus();
    }
  };

  const open = () => {
    // 물린 창은 자동 표시뿐 아니라 늦게 온 직접 호출(옛 화면 처리·옛 표시 버튼)로도 열리지 않는다
    if (retired || dialog.open) return;
    info.textContent = "";
    draw();
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), {
      once: true,
    });
    dialog.showModal();
    $("save-status-close").focus();
  };

  // 미저장·미확정 진행이 걸린 경고 상태에서만 창을 닫거나 새로고침할 때 브라우저가 한 번 묻게 한다. 정상 상태에는 리스너가 없고,
  // 사용자가 다시 열기를 확정하면 먼저 뗀다. 새 저장 방식(IDB)에만 건다 — 기존 localStorage 제품의 종료 동작은 바꾸지 않는다
  /** @param {BeforeUnloadEvent} event */
  const askBeforeLeaving = event => {
    const risk = onProgress?.();
    if (!risk || !isRisky(risk)) return;
    event.preventDefault();
    event.returnValue = "";
  };
  // 등록 조건 = 보호 정책: 이 탭에만 남은 저장 못 한 진행이나 결과 불명 작업이 실제로 있고(IDB 제품), 다시 열기를 확정하지 않았을 때만
  // 리스너를 둔다. 저장 작업이 시작되면(저장 중 포함) 위험이 있는 동안 붙고, 성공하면 떼며, 실패·결과 불명에서는 유지한다. 정상·잃을 것이 없는 경고에는 없다. 리스너 안의 재확인은 늦은 이벤트용 방어일 뿐이다
  let guarding = false;
  // 저장소 없는 보류는 leaveGuard를 받은 경우(새 방식으로 시작한 조립 실패)만 같은 정책을 따른다. 진행을 읽지 못하면 위험으로 본다
  function syncGuard() {
    const idb = store ? store.kind === "idb" : Boolean(leaveGuard);
    const risk = idb && !reopened ? onProgress?.() : null;
    const want = Boolean(risk && isRisky(risk));
    if (want === guarding) return;
    guarding = want;
    if (want) addEventListener("beforeunload", askBeforeLeaving);
    else removeEventListener("beforeunload", askBeforeLeaving);
  }

  /** 마지막으로 알린 상태 키(정상이면 "clean") */
  let shown = "clean";
  /** 이 창을 물렸다(저장 방식 전환으로 문서를 닫았거나, 조립이 멈췄거나, 이 창을 다 만들지 못했다): 알리거나 열지 않고, 이탈 경고도 걸지 않는다 */
  let retired = false;
  /** @param {boolean} [first] 시작할 때(대화상자를 띄우지 않고 표시만) */
  const show = (first = false) => {
    if (retired) return;
    // 이탈 경고는 표시와 별개로 실제 위험(저장 중인 작업 포함)을 따라간다 — 저장 작업이 시작되는 순간부터 붙는다
    syncGuard();
    // 차례를 기다리는 중(dirty)은 잠깐이라 표시를 바꾸지 않는다
    if (store?.status === "dirty") return;
    const view = current();
    alert.classList.toggle("is-invisible", !view.alert);
    if (view.alert) {
      label.textContent = view.label;
      alert.setAttribute("aria-label", `${view.label}: 저장 상태 보기`);
    }
    if (dialog.open) draw();
    if (view.alert && view.key !== shown) {
      announce(view.announce);
      if (!first) open();
    } else if (!view.alert && shown !== "clean") announce("모두 저장했어요.");
    shown = view.alert ? view.key : "clean";
  };

  /** 되돌리지 않는다 */
  const retire = () => {
    retired = true;
    reopened = true;
    syncGuard();
    alert.classList.add("is-invisible");
  };

  // 다 만들지 못한 창은 스스로 물린다: 먼저 건 표시 버튼·저장소 구독이 남아 다음에 같은 자리에 단 창과 겹쳐 열리거나 옛 동작을 내지 않게 한다
  try {
    // 창을 닫으면(Esc·닫기) 다시 열기 확인 단계에서 나온다: 취소이며 문서·메모리·저장 권위는 그대로다
    dialog.addEventListener("close", () => {
      reopening = false;
    });
    alert.addEventListener("click", open);
    store?.onStatus(() => show());
    leaveGuard?.(() => {
      if (!retired) syncGuard();
    });
    show(true);
  } catch (error) {
    retire();
    throw error;
  }
  /**
   * 이 문서의 저장 권한이 끝났다(비공개 검증 entry: 옛 방식 lease를 pagehide에서 반납하기 직전에 부른다 — SAVE-01D4 D4-3, Q5).
   * 저장소는 그 뒤 모든 쓰기를 거절하고 일반 "저장 실패"로 알리지만, 이 창은 다시 저장(효과 없음)·인수 대신 복구 파일과 확인을 거친 다시 열기만 낸다.
   * 권한은 새 문서의 시작 판정으로만 다시 얻는다(focus·pageshow 등으로 되돌리지 않는다). 되돌리지 않는다
   */
  const revoke = () => {
    if (revoked) return;
    revoked = true;
    show();
  };
  return {
    open,
    /** 이 문서의 저장 세션을 닫은 뒤(전환·조립 실패) 호출한다 */
    retire,
    revoke,
  };
};
