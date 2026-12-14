// 비공개 검증 build의 저장 시작(SAVE-01D4 D4-1·D4-2). js/bundle-d4.js의 페이지 가지에서만 불린다 — 공개 번들(js/bundle.js)에는 들어가지 않는다.
// 순서: 인계 대기 표시 → 시작 대기 화면 → pagehide(capture) 관측 → startSave() 판정(시간 제한) →
//   legacy·idb: 확인된 store를 인계 모듈에 맡기고 main.js를 지연 import(앱 조립은 main.js 한 벌뿐)
//   hold·시간 초과·취소·오류: main.js를 평가하지 않고 읽기 전용 보류 화면만 조립한다(Game·설정 쓰기·저널·링크·pagehide 저장 0).
// 런타임 분기(query·localStorage flag·window 전역)는 없다: 이 경로를 고르는 것은 어느 entry를 번들했는가(build-time)뿐이다.
// 정책: docs/SAVE_01D4_DESIGN.md §11(Q1·Q2·Q4·Q5) · 조사: docs/SAVE_01D4_D0_INVENTORY.md §7·§13.
import { cancelStartup, expectStartup, handStartup } from "./app/startup-handoff.js";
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
/** @typedef {Extract<Started, { kind: "hold" }>} Held */
/**
 * 보류 화면이 쓰는 것: 상태 창의 원인(cause), 기록용 이유(reason), 읽기 전용 복구 파일 받기
 * @typedef {{ cause: "mismatch" | "inaccessible" | "stalled", reason: string,
 *   downloadRecoveryReport: (signal: AbortSignal) => ReturnType<typeof downloadRecoveryReport> }} HoldView
 */

/**
 * 비공개 검증 문서를 시작한다. launch는 main.js를 지연 import하는 함수(bundle-d4.js가 넘긴다 — 동적 import는 진입점에만 둔다)
 * @param {() => Promise<unknown>} launch
 */
export function startD4(launch) {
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

  // 판정 전부터 관측한다(capture: main.js의 bubble pagehide 저장보다 먼저). C1: 옛 방식은 lease를 먼저 거두고(이 뒤 쓰기는 거절),
  // 새 방식은 BFCache로 들어갈 때 재검증 전 쓰기를 막는다. 판정 중이면 시작을 취소하고, 늦게 오는 결과는 앱을 조립하지 못한다
  addEventListener(
    "pagehide",
    event => {
      cancelStartup();
      if (phase === "starting") {
        phase = "cancelled";
        clearTimeout(timer);
        lifetime.abort();
        return;
      }
      if (!started) return;
      if (started.kind === "legacy") lifetime.abort();
      else if (event.persisted) started.store.requireRevalidation();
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
  /** 판정이 보류 객체를 주지 못한 경우(시간 초과·취소·조립 실패): 새 signal로 읽기 전용 복구만 연다 @param {string} reason */
  const stalled = reason => ({
    cause: /** @type {const} */ ("stalled"),
    reason,
    downloadRecoveryReport: (/** @type {AbortSignal} */ signal) => downloadRecoveryReport({ area, signal }),
  });
  /** 늦게 온 판정이 쥔 lease·연결은 쓰지 않고 바로 돌려준다 @param {Started} result */
  const discard = result => {
    if (result.kind !== "hold") void result.close();
  };

  startSave(options).then(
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
      handStartup({
        kind: current.kind,
        store: current.store,
        recovery:
          ({ session, captureScreen }) =>
          signal =>
            downloadRecoveryReport({
              area,
              store: current.kind === "idb" ? current.store : undefined,
              session,
              captureScreen,
              signal,
            }),
        switcher:
          current.kind === "legacy"
            ? app => switcher({ area, locks, tab, lifetime: lifetime.signal, started: current, app })
            : undefined,
      });
      panel.remove();
      logo.inert = false;
      body.dataset.screen = "menu";
      launch().catch(() => {
        // main.js를 조립하지 못했다(인계 취소 포함): 이 문서의 lease·연결을 거두고 보류로 멈춘다. localStorage 경로로 다시 만들지 않는다
        if (current.kind === "legacy") lifetime.abort();
        void current.close();
        phase = "hold";
        $("app").insertBefore(panel, $("menu"));
        logo.inert = true;
        hold(stalled("assembly"));
      });
    },
    () => {
      if (phase !== "starting" && phase !== "cancelled") return;
      clearTimeout(timer);
      phase = "hold";
      hold(stalled("startup-error"));
    }
  );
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
 *   started: Extract<Started, { kind: "legacy" }>,
 *   app: Parameters<NonNullable<import("./app/startup-handoff.js").Startup["switcher"]>>[0] }} input
 */
function switcher({ area, locks, tab, lifetime, started, app }) {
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
      run: source =>
        runSwitch({
          area,
          locks,
          tab,
          signal: lifetime,
          source,
          seal: () => {
            const ready = switchReadiness({ store, session });
            if (!ready.ok) return ready;
            session.leave();
            saveStatus().retire();
            return ready;
          },
          releaseLease: () => started.close(),
        }),
      onReload: result => {
        if (result && "close" in result) void result.close();
        location.reload();
      },
      onRecovery: () => downloadRecoveryReport({ area, session, captureScreen }),
      onOpenStatus: () => saveStatus().open(),
      subscribe: fn => store.onStatus(fn),
    });
    ui.open();
  };
}
