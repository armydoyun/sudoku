// 비공개 검증 build의 저장 시작(SAVE-01D4 D4-1·D4-2). js/bundle-d4.js의 페이지 가지에서만 불린다 — 공개 번들(js/bundle.js)에는 들어가지 않는다.
// 순서: 인계 대기 표시 → 시작 대기 화면 → pagehide(capture) 관측 → startSave() 판정(시간 제한) →
//   legacy·idb: 확인된 store를 인계 모듈에 맡기고 main.js를 지연 import(앱 조립은 main.js 한 벌뿐)
//   hold·시간 초과·취소·오류: main.js를 평가하지 않고 읽기 전용 보류 화면만 조립한다(Game·설정 쓰기·저널·링크·pagehide 저장 0).
//   main.js 조립이 중간에 실패: 이미 생긴 세션·저장 권위가 새 쓰기를 받지 않게 닫고(이미 받은 쓰기는 끊지 않는다), main.js가 단
//   저장 상태 창을 물린 뒤 같은 보류 화면으로 멈춘다(원인 "assembly" — 정상 시작 보류와 구분). 자동 reload·LS fallback·권위 재획득 없음.
// 런타임 분기(query·localStorage flag·window 전역)는 없다: 이 경로를 고르는 것은 어느 entry를 번들했는가(build-time)뿐이다.
// 정책: docs/SAVE_01D4_DESIGN.md §11(Q1·Q2·Q4·Q5) · 조사: docs/SAVE_01D4_D0_INVENTORY.md §7·§13.
import { cancelStartup, expectStartup, handStartup } from "./app/startup-handoff.js";
import { createReview, verifyReviewStart } from "./app/save-review.js";
import { MAX_INTENTS } from "./app/save-authority.js";
import { openReview } from "./ui/save-review.js";
import { startSave } from "./app/save-entry.js";
import { downloadRecoveryReport } from "./app/save-recovery.js";
import {
  captureSwitchSource,
  migrationFileName,
  runSwitch,
  sourceUnchanged,
  switchReadiness,
} from "./app/save-switch.js";
import { requestJsonDownload } from "./app/json-download.js";
import { storageArea } from "./app/storage.js";
import { newAttemptId } from "./app/attempt.js";
import { hydrateIcons } from "./ui/icons.js";
import { byId as $, el } from "./ui/dom.js";
import { button } from "./ui/components.js";
import { mountSaveStatus } from "./ui/save-status.js";
import { mountSaveSwitch } from "./ui/save-switch.js";
import { describeSave } from "./ui/save-view.js";

/**
 * 시작 판정(특히 옛 방식 lease 대기)의 상한. 넘으면 읽기 전용 보류로 들어가고 자동 fallback·자동 재획득은 하지 않는다(Q4).
 * 문서 수명 signal과 따로 두고, 판정이 끝나면 타이머를 지운다 — 정상 시작한 문서의 lease·IDB 연결은 이 제한과 무관하다
 */
export const START_LIMIT_MS = 10_000;

/** @typedef {Awaited<ReturnType<typeof startSave>>} Started */
/** @typedef {import("./app/startup-handoff.js").Session} Session */
/** @typedef {import("./app/startup-handoff.js").CaptureScreen} CaptureScreen */
/** @typedef {Extract<Started, { kind: "hold" }>} Held */
/**
 * 보류 화면이 쓰는 것: 상태 창의 원인(cause), 기록용 이유(reason), 읽기 전용 복구 파일 받기.
 * 조립이 멈춘 보류만 더 준다: progress(다시 열면 잃을 수 있는 것 — 다시 열기 확인이 읽는다), watch(새 방식일 때만: 그 위험이 바뀌는 때)
 * @typedef {{ cause: "mismatch" | "inaccessible" | "stalled" | "assembly", reason: string,
 *   downloadRecoveryReport: (signal: AbortSignal) => ReturnType<typeof downloadRecoveryReport>,
 *   progress?: () => import("./ui/recovery-report.js").ReopenRisk,
 *   watch?: (sync: () => void) => void }} HoldView
 */

/**
 * 비공개 검증 문서를 시작한다. launch는 main.js를 지연 import하는 함수(bundle-d4.js가 넘긴다 — 동적 import는 진입점에만 둔다)
 * @param {() => Promise<unknown>} launch
 * @param {() => Promise<boolean>} [release] Temporary Pages build only
 */
export function startD4(launch, release) {
  expectStartup();
  const body = document.body;
  const logo = /** @type {HTMLButtonElement} */ ($("go-home"));
  // 시작 대기: 첫 화면·게임 화면은 CSS로 빠지고(display: none), 머리글 명령은 자리만 남긴다. 로고는 보이되 누르거나 Tab으로 닿지 않는다
  body.dataset.screen = "starting";
  logo.inert = true;
  const panel = startPanel();

  const lifetime = new AbortController();
  const limit = new AbortController();
  const area = storageArea();
  const tab = newAttemptId();
  /** @type {LockManager | null} */
  let locks = null;
  try {
    locks = navigator.locks ?? null;
  } catch {
    locks = null;
  }
  // startSave에만 시간 제한을 합친다. lease는 이 signal의 abort에 묶이므로 판정이 끝나면 타이머를 지워 다시는 abort되지 않게 한다
  const options = { area, locks, tab, signal: AbortSignal.any([lifetime.signal, limit.signal]) };

  /** starting: 판정 대기 · running: main.js에 넘겼다 · hold: 보류 화면 · cancelled: 판정 전에 문서가 숨었다 */
  /** @type {"starting" | "running" | "hold" | "cancelled"} */
  let phase = "starting";
  /** @type {Exclude<Started, Held> | null} */
  let started = null;
  /** main.js가 단 저장 상태 창(mounted로 받는다). 조립이 멈추면 물리고(retire), 옛 방식 lease를 반납하면 다시 열기만 내게 한다(revoke) */
  /** @type {{ open: () => void, retire: () => void, revoke: () => void } | null} */
  let status = null;
  /** main.js 조립이 중간에 멈췄다: 옛 앱으로 들어가는 길(공유 링크·뒤로 가기)을 이 문서가 끝날 때까지 막는다 */
  let halted = false;
  let generation = 0;

  // 판정 전부터 관측한다(capture: main.js의 bubble pagehide 저장보다 먼저). C1: 옛 방식은 lease를 먼저 거두고(이 뒤 쓰기는 거절),
  // 새 방식은 BFCache로 들어갈 때 재검증 전 쓰기를 막는다. 판정 중이면 시작을 취소하고, 늦게 오는 결과는 앱을 조립하지 못한다
  addEventListener(
    "pagehide",
    event => {
      generation++;
      cancelStartup();
      if (phase === "starting") {
        phase = "cancelled";
        clearTimeout(timer);
        lifetime.abort();
        return;
      }
      if (!started) return;
      if (started.kind === "legacy") {
        // Q5: 반납한 lease는 이 문서에서 다시 얻지 않는다. 반납이 store를 "failed"로 알리기 전에 저장 상태 창이 다시 열기만 내게 한다
        // (일반 저장 실패의 다시 저장·인수 대신). 권한은 새 문서의 시작 판정으로만 돌아온다. 표시가 실패해도(예외) 반납은 반드시 한다
        try {
          status?.revoke();
        } finally {
          lifetime.abort();
        }
      } else if (event.persisted) started.store.requireRevalidation();
    },
    { capture: true }
  );

  // 조립이 멈춘 뒤에는 이미 걸린 main.js의 링크·뒤로 가기 처리가 판·첫 화면을 다시 열지 못하게 한다(capture: main.js보다 먼저 받는다)
  for (const type of ["hashchange", "popstate"])
    addEventListener(
      type,
      event => {
        if (halted) event.stopImmediatePropagation();
      },
      { capture: true }
    );

  const timer = setTimeout(() => {
    if (phase !== "starting") return;
    phase = "hold";
    cancelStartup();
    limit.abort(new DOMException("start limit", "TimeoutError"));
    hold(stalled("timeout"));
  }, START_LIMIT_MS);

  /** @param {HoldView} view */
  const hold = view => {
    started = null;
    enterHold(view, panel);
  };
  /** 판정이 보류 객체를 주지 못한 경우(시간 초과·취소·판정 오류): 새 signal로 읽기 전용 복구만 연다 @param {string} reason */
  const stalled = reason => ({
    cause: /** @type {const} */ ("stalled"),
    reason,
    downloadRecoveryReport: (/** @type {AbortSignal} */ signal) => downloadRecoveryReport({ area, signal }),
  });
  /** 늦게 온 판정이 쥔 lease·연결은 쓰지 않고 바로 돌려준다 @param {Started} result */
  const discard = result => {
    if (result.kind !== "hold") void result.close();
  };

  let exposed = isSecureContext && location.protocol !== "file:";
  const checkedStart = startSave(options)
    .then(result => verifyReviewStart(result, area, options.signal))
    .then(async result => {
      if (release && exposed && result.kind === "legacy") exposed = await release();
      return result;
    });
  checkedStart.then(
    result => {
      if (phase !== "starting") {
        discard(result);
        if (phase === "cancelled") {
          phase = "hold";
          hold(stalled("cancelled"));
        }
        return;
      }
      clearTimeout(timer);
      if (result.kind === "hold") {
        phase = "hold";
        hold(fromHeld(result));
        return;
      }
      phase = "running";
      started = result;
      const current = result;
      /** main.js가 세션을 만든 뒤 알린 것(recovery). 저장 상태 창(mounted)은 바깥의 status. 조립이 멈추면 이것으로 닫고 물린다 */
      /** @type {{ session: Session, captureScreen: CaptureScreen } | null} */
      let app = null;
      /** @param {AbortSignal} signal */
      const recover = signal =>
        downloadRecoveryReport({
          area,
          store: current.kind === "idb" ? current.store : undefined,
          session: app?.session,
          captureScreen: app?.captureScreen,
          signal,
        });
      /**
       * 조립이 멈춘 문서에서 다시 열면 잃을 수 있는 것(읽기 전용). 세션이 있으면 그 요약(session.reopenRisk)과 진행 중인 작업, 세션 전에 멈췄으면 저장소가
       * 받은 작업만 본다(세션이 없으면 판 진행을 받은 적이 없다). 읽다가 실패하면 "알 수 없음" — 잃을 것이 없다고 하지 않는다
       * @returns {import("./ui/recovery-report.js").ReopenRisk}
       */
      const progress = () => {
        try {
          if (app) {
            const risk = app.session.reopenRisk();
            // 엔진이 받아 아직 진행 중인 작업도 결과를 모른다(reopenRisk는 결과 불명이 된 뒤에만 센다): 지금 다시 열면 이 탭에서 확인할 수 없다
            return app.session.memoryRecovery().operations.length > 0 ? { ...risk, unconfirmed: true } : risk;
          }
          const waiting = current.store.waitingIds;
          // 받았지만 끝을 모르는 작업은 결과 불명으로 말한다(이 탭의 판 진행이 아니다)
          return {
            unsaved: false,
            unconfirmed: waiting.length > 0,
            stamp: `store:${waiting.join(",")}`,
            sessionless: true,
          };
        } catch {
          return { unsaved: false, unconfirmed: false, stamp: "unreadable", unknown: true };
        }
      };
      handStartup({
        kind: current.kind,
        store: current.store,
        review:
          current.kind === "idb"
            ? allowed =>
                button({
                  id: "review-open",
                  label: "이전 저장 확인",
                  onClick: () => {
                    if (!allowed() || !app || halted || !current.store.canReview || $("save-review")) return;
                    const captured = generation;
                    const screen = app;
                    openReview(
                      active =>
                        createReview({
                          area,
                          ...screen,
                          store: current.store,
                          intents: current.intents,
                          active: () => active() && !halted && phase === "running" && captured === generation,
                        }),
                      MAX_INTENTS
                    );
                  },
                })
            : undefined,
        recovery: screen => {
          app = screen;
          return recover;
        },
        mounted: ({ announce, saveStatus }) => {
          status = saveStatus;
          return current.kind === "legacy" && app && exposed
            ? switcher({
                area,
                locks,
                tab,
                lifetime: lifetime.signal,
                started: current,
                release,
                app: { ...app, announce, saveStatus },
              })
            : undefined;
        },
      });
      panel.remove();
      logo.inert = false;
      body.dataset.screen = "menu";
      launch().catch(() => {
        // main.js를 끝까지 조립하지 못했다. 어디서 멈췄는지(진단용): 인계를 받기 전 · 세션 전 · 세션 뒤 · 저장 상태 창 뒤
        const where = cancelStartup()
          ? "before-main"
          : !app
            ? "before-session"
            : !status
              ? "after-session"
              : "after-status";
        halted = true;
        // 1) main.js가 단 저장 상태 창을 먼저 물린다(알림·이탈 경고 끔) — 아래 lease 반납이 store 상태를 바꿔도 옛 창이 알리거나 열리지 않는다.
        //    그 창의 요소는 새로 바꿔 옛 클릭·닫기 처리를 끊는다(창이 두 벌 붙지 않게)
        if (status) {
          status.retire();
          detachStatus();
        }
        // 2) 새 쓰기를 받지 않는다. 이미 받은 쓰기는 끊지 않는다(성공으로 꾸미거나 기록을 지우지 않는다)
        //    세션: 다시 열기와 같은 leave — 이 뒤 세션의 저장 요청은 접수 자체가 거절된다(IDB는 "failed", 옛 방식은 쓰기 생략)
        //    옛 방식: pagehide(C1)와 같은 lease 반납 → 이 뒤 localStorage 쓰기 거절(차례를 기다리던 전환도 "failed", 저널은 남는다)
        //    새 방식: 연결을 닫지 않는다 — close()는 진행 중인 IDB 작업을 멈춘다. 이미 받은 작업은 제 결과로 끝나고, 연결은 문서가 끝날 때
        //    브라우저가 닫는다. 세션 밖에서 쓰는 곳(즐겨찾기·완료 이력)은 화면 명령뿐인데 그 화면은 빠진다(docs/SAVE_01D4_DESIGN.md §12.6)
        app?.session.leave();
        if (current.kind === "legacy") lifetime.abort();
        // 3) 같은 보류 화면. 첫 화면·게임 화면은 data-screen과 상관없이 빠지고(CSS data-halted), 이미 걸린 main.js 처리(만들던 판의 결과 등)가
        //    화면을 바꾸면 곧바로 보류로 되돌린다 — 판 키 입력·뒤로 가기 처리는 data-screen을 보고 움직이므로 함께 멈춘다
        body.dataset.halted = where;
        phase = "hold";
        $("app").insertBefore(panel, $("menu"));
        logo.inert = true;
        hold({
          cause: "assembly",
          reason: `assembly-${where}`,
          downloadRecoveryReport: recover,
          progress,
          // 이탈 경고는 D3 정책 그대로 새 방식(IDB)만: 저장소의 상태 알림(작업 시작·끝)마다 위험을 다시 읽는다. 옛 방식은 경고를 쓰지 않는다
          watch: current.kind === "idb" ? sync => current.store.onStatus(sync) : undefined,
        });
        new MutationObserver(() => {
          if (body.dataset.screen !== "hold") body.dataset.screen = "hold";
        }).observe(body, { attributes: true, attributeFilter: ["data-screen"] });
      });
    },
    () => {
      if (phase !== "starting" && phase !== "cancelled") return;
      clearTimeout(timer);
      // 판정 전 pagehide는 늦게 온 결과가 성공이든 거절이든 같은 취소다(시작 대조의 재관측이 취소된 signal로 거절돼도)
      const reason = phase === "cancelled" ? "cancelled" : "startup-error";
      phase = "hold";
      hold(stalled(reason));
    }
  );
}

/** main.js가 단 저장 상태 창의 요소를 같은 빈 요소로 바꾼다: 그 창이 건 클릭·닫기 처리가 따라오지 않는다(물린 창은 떨어진 요소만 쥔다) */
function detachStatus() {
  const dialog = /** @type {HTMLDialogElement} */ ($("save-status"));
  if (dialog.open) dialog.close();
  dialog.replaceWith(dialog.cloneNode(false));
  const alert = $("save-alert");
  alert.replaceWith(alert.cloneNode(true));
}

/** startSave의 보류 결과를 화면용으로. 복구 파일은 상태 창이 준 새 signal로 받는다(시간 제한·문서 signal과 무관) @param {Held} held */
function fromHeld(held) {
  return {
    cause: held.cause,
    reason: held.reason,
    downloadRecoveryReport: (/** @type {AbortSignal} */ signal) => held.downloadRecoveryReport(signal),
  };
}

/** 시작 대기 패널: 상태 알림 한 줄. 보류가 되면 같은 자리에 보류 안내를 그린다 */
function startPanel() {
  const panel = el(
    "section",
    { id: "start-panel", class: "start-panel", "aria-labelledby": "start-title" },
    el("h2", { id: "start-title", class: "section-title" }, "저장 자료를 확인하는 중"),
    el(
      "p",
      { class: "start-detail", role: "status" },
      "잠시만 기다려 주세요. 확인이 끝나기 전에는 판을 열거나 저장하지 않아요."
    )
  );
  $("app").insertBefore(panel, $("menu"));
  return panel;
}

/**
 * 읽기 전용 보류 화면. 허용: 저장 자료 상태 안내 · 출처별 복구 자료 확인과 복구 파일 받기(상태 창) · 다시 열기(새 문서).
 * main.js·session·store가 없으므로 Game·설정 쓰기·저널·백업 복원·링크·pagehide 저장·인수는 연결될 곳이 없다
 * @param {HoldView} view @param {HTMLElement} panel
 */
function enterHold(view, panel) {
  document.body.dataset.screen = "hold";
  hydrateIcons();
  const announce = (/** @type {string} */ text) => {
    $("sr-status").textContent = text;
  };
  const saveStatus = mountSaveStatus({
    store: null,
    hold: { cause: view.cause },
    announce,
    onBackup: async () => ({ downloaded: false, complete: false }),
    onTakeOver: async () => false,
    onReload: () => location.reload(),
    onRecovery: signal => view.downloadRecoveryReport(signal),
    onProgress: view.progress,
    leaveGuard: view.watch,
  });
  const text = describeSave({ hold: view.cause });
  panel.dataset.holdReason = view.reason;
  panel.replaceChildren(
    el("h2", { id: "start-title", class: "section-title" }, text.title),
    el("p", { class: "start-detail" }, text.detail),
    el(
      "div",
      { class: "actions-row" },
      button({
        id: "start-status",
        label: "저장 상태와 복구 파일",
        icon: "alert",
        variant: "primary",
        onClick: () => saveStatus.open(),
      })
    )
  );
}

/**
 * 옛 방식(legacy)으로 시작한 비공개 문서의 저장 방식 전환 안내(D3 R4 UI 그대로). 실제 migrateSave → startSave 판정을 쓴다.
 * 세션 닫기(seal)·lease 반납·결과 불명 보류·다시 열기 제한은 runSwitch와 mountSaveSwitch가 지킨다
 * @param {{ area: Storage | null, locks: LockManager | null, tab: string, lifetime: AbortSignal,
 *   release?: () => Promise<boolean>,
 *   started: Extract<Started, { kind: "legacy" }>,
 *   app: { session: Session, captureScreen: CaptureScreen, announce: (text: string) => void,
 *     saveStatus: { open: () => void, retire: () => void, revoke: () => void } } }} input
 */
function switcher({ area, locks, tab, lifetime, started, app, release }) {
  const { store } = started;
  const { session, captureScreen, announce, saveStatus } = app;
  /** @type {ReturnType<typeof mountSaveSwitch> | undefined} */
  let ui;
  return () => {
    ui ??= mountSaveSwitch({
      announce,
      readiness: () => switchReadiness({ store, session }),
      captureSource: () => captureSwitchSource(area),
      unchanged: raw => sourceUnchanged(area, raw),
      download: text => {
        try {
          return requestJsonDownload(text, migrationFileName(new Date().toISOString()));
        } catch {
          return false;
        }
      },
      run: async source => {
        if (release && !(await release())) return { kind: "blocked", reason: "release" };
        return runSwitch({
          release,
          area,
          locks,
          tab,
          signal: lifetime,
          source,
          seal: () => {
            const ready = switchReadiness({ store, session });
            if (!ready.ok) return ready;
            session.leave();
            saveStatus.retire();
            return ready;
          },
          releaseLease: () => started.close(),
        });
      },
      onReload: result => {
        if (result && "close" in result) void result.close();
        location.reload();
      },
      onRecovery: () => downloadRecoveryReport({ area, session, captureScreen }),
      onOpenStatus: () => saveStatus.open(),
      subscribe: fn => store.onStatus(fn),
    });
    ui.open();
  };
}
