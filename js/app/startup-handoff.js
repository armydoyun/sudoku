// 저장 시작 인계(SAVE-01D4 CP-a): 비공개 검증 entry가 확인한 시작 결과를 main.js에 한 번만 넘기는 상태 칸.
// 공개 entry(js/bundle.js)는 아무것도 맡기지 않는다 → takeStartup()이 null을 돌려주고 main.js는 지금처럼 localStorage store를 만든다.
// 비공개 entry(js/bundle-d4.js → js/startup-d4.js)는 가장 먼저 expectStartup()으로 "인계를 기다린다"고 표시한다. 그 뒤로는 인계가
// 없거나(실패·취소·늦은 import) 두 번째로 꺼내면 takeStartup()이 예외를 던진다 — 공개 localStorage 경로로 조용히 떨어지지 않는다.
// adapter·registry가 아니다: store를 감싸지 않고, 저장 모듈(IDB·migration)을 import하지 않는다. 정책: docs/SAVE_01D4_DESIGN.md §11 Q1.

/** 타입만 빌려 온다(실행 import 없음) @typedef {ReturnType<typeof import("./session.js").createSession>} Session */
/**
 * 복구 파일에 담을 지금 판 화면(main.js가 만든다)
 * @typedef {() => {
 *   game: ReturnType<ReturnType<typeof import("../ui/game.js").mountGame>["recoveryView"]>,
 *   courseStep: number | null, courseFree: boolean,
 * } | null} CaptureScreen
 */

/**
 * main.js가 쓰는 시작 결과. store는 startSave()가 돌려준 것 그대로다(legacy: lease가 걸린 store, idb: 확인된 IDB store).
 * 두 콜백은 비공개 entry가 만든 최소 손잡이다 — main.js는 복구·전환 모듈을 직접 가져오지 않는다. main.js는 조립 순서대로 부른다:
 * - recovery: 세션을 만든 바로 뒤. 복구 파일 받기 함수를 돌려받는다. entry는 이때 받은 세션으로, 이 뒤 조립이 실패하면
 *   세션을 닫고(leave) 메모리를 복구 자료에 담는다(SAVE-01D4 P1-8).
 * - mounted: 저장 상태 창을 단 바로 뒤. entry는 조립이 실패하면 이 창을 물린다(retire). 옛 방식 lease를 pagehide에서 반납할 때는
 *   이 창이 다시 열기만 내게 한다(revoke, D4-3). 옛 방식이면 전환 안내 여는 함수를 돌려받는다.
 * @typedef {{
 *   kind: "legacy" | "idb",
 *   store: Parameters<typeof import("./session.js").createSession>[0]["store"],
 *   review?: (allowed:()=>boolean) => HTMLButtonElement,
 *   recovery: (screen: { session: Session, captureScreen: CaptureScreen }) => (signal: AbortSignal) => Promise<import("../ui/recovery-report.js").RecoveryOutcome>,
 *   mounted: (app: {
 *     announce: (text: string) => void,
 *     saveStatus: { open: () => void, retire: () => void, revoke: () => void },
 *   }) => (() => void) | undefined,
 * }} Startup
 */

/** public: 맡긴 사람이 없다(공개) · waiting: 비공개 entry가 결과를 기다린다 · ready: 넘길 결과가 있다 · closed: 꺼냈거나 취소됐다 */
/** @type {"public" | "waiting" | "ready" | "closed"} */
let state = "public";
/** @type {Startup | null} */
let handed = null;

/** 비공개 entry가 시작하자마자 부른다. 이 뒤로 인계 없는 main.js 평가는 실패한다 */
export function expectStartup() {
  if (state !== "public") throw new Error("startup-handoff: already expected");
  state = "waiting";
}

/** 확인된 시작 결과를 맡긴다(한 번). 기다리는 중이 아니면(취소됨·이미 맡김) 거절한다 @param {Startup} startup */
export function handStartup(startup) {
  if (state !== "waiting") throw new Error(`startup-handoff: cannot hand over (${state})`);
  state = "ready";
  handed = startup;
}

/**
 * 아직 꺼내지 않은 인계를 없앤다(pagehide 등으로 시작을 취소, 조립 실패). 늦게 평가되는 main.js는 아무것도 받지 못하고 실패한다
 * @returns {boolean} 맡긴 결과가 꺼내지지 않은 채 남아 있었는가(main.js가 인계를 받기 전에 멈췄다)
 */
export function cancelStartup() {
  if (state === "public") return false;
  const untaken = state === "ready";
  state = "closed";
  handed = null;
  return untaken;
}

/**
 * main.js가 모듈 평가 맨 앞에서 한 번 부른다. 공개 문서는 null(기존 localStorage 경로), 비공개 문서는 맡긴 결과.
 * 비공개 문서에서 결과가 없거나 이미 꺼냈으면 예외를 던진다(저장소를 만들기 전에 멈춘다)
 * @returns {Startup | null}
 */
export function takeStartup() {
  if (state === "public") {
    state = "closed";
    return null;
  }
  if (state !== "ready" || !handed) {
    const was = state;
    state = "closed";
    handed = null;
    throw new Error(`startup-handoff: nothing to take (${was})`);
  }
  const startup = handed;
  state = "closed";
  handed = null;
  return startup;
}
