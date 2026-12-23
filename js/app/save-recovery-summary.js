// SAVE-01D3-R2: 복구 파일 한 부의 출처별 수집 결과 요약. 실제로 내려받는 같은 `recovery` 객체에서만 계산하는 순수 함수다 —
// 두 번째 수집·저장소 접근·쓰기가 없고, 파일 바이트에도 영향이 없다. 파일 형식(sudoku-recovery v1)은 그대로다.
// `absent`·`not-available`은 출처와 세션 상태에 따라 뜻이 달라서 무조건 손상으로 세지 않는다(docs/SAVE_01D3_DESIGN.md §7).

/** 요약에 싣는 일곱 출처, 파일의 최상위 필드 이름과 같다 */
export const SOURCES = /** @type {const} */ ([
  "lastConfirmedHead",
  "observedHead",
  "migrationSource",
  "legacy",
  "marker",
  "intents",
  "memory",
  "transition",
]);

/**
 * read: 읽음(빈 값 포함) · none: 해당 저장소·기록이 정상적으로 없음 · inapplicable: 이 시작·세션에서는 읽지 않는 출처 ·
 * missing: 다른 증거로 보아 있어야 하는데 없음(손실 의심) · damaged: 읽혔지만 검증에 실패(읽을 수 있는 원문은 보존) ·
 * partial: 일부만 읽음 · unreadable: 읽지 못함(권한·시간 초과 등)
 * @typedef {"read" | "none" | "inapplicable" | "missing" | "damaged" | "partial" | "unreadable"} SourceState
 * @typedef {"complete" | "partial" | "damaged" | "unreadable"} Collected
 * @typedef {"captured" | "uncertain" | "none-in-tab"} Progress
 * @typedef {{ outcome: Collected, sources: { key: typeof SOURCES[number], state: SourceState, mismatch: boolean }[],
 *   progress: Progress, changed: boolean, mismatch: boolean, live: boolean }} RecoverySummary
 */

const PRESENT = new Set(["read", "invalid", "partial"]);

/** @param {{ [key in Exclude<typeof SOURCES[number], "transition">]: { status: string, verification: string, problem?: string, data?: any } } &
 *   { transition?: { status: string, verification: string, problem?: string, data?: any } }} recovery
 * @returns {RecoverySummary} */
export function summarizeRecovery(recovery) {
  // 시작이 보류된 문서에는 살아 있는 세션이 없다 → 마지막 확인본과 메모리는 읽을 수 없는 것이 정상이다
  const live = recovery.memory.problem !== "no-live-session";
  // IDB 쪽 흔적이 하나라도 있으면 그 저장소는 있었던 것이다. 그때 없는 레코드는 손실 의심이고, 흔적이 없으면 정상 부재다.
  // 흔적: 마지막 확인본 · 읽힌 head/전환 원본/marker · **DB를 실제로 열어 읽었다는 증거**(작업 증거 목록을 읽었거나, head나 전환
  // 원본만 없다고 D1이 보고한 경우). `database-absent`는 DB 자체가 없다는 뜻이라 흔적이 아니다 — 같은 `absent`라도 DB 안의
  // 레코드 누락(`missing-head`·`source-missing`)과 DB 자체의 부재를 구분한다. 새 조회 없이 이미 만든 관측만 쓴다.
  const databaseRead =
    PRESENT.has(recovery.intents.status) ||
    recovery.observedHead.problem === "missing-head" ||
    recovery.migrationSource.problem === "source-missing";
  const idbTrace =
    recovery.lastConfirmedHead.status === "read" ||
    databaseRead ||
    ["observedHead", "migrationSource", "marker", "transition"].some(key => PRESENT.has(recovery[key]?.status));
  // R2: G exists only in version 2 files. An object without it (version 1) is summarized without that row.
  const summary = SOURCES.filter(key => recovery[key]).map(key => {
    const { status, verification } = recovery[key];
    /** @type {SourceState} */
    let state;
    if (status === "read") state = "read";
    else if (status === "invalid") state = "damaged";
    else if (status === "partial") state = "partial";
    else if (status === "unreadable") state = "unreadable";
    else if (status === "absent") state = idbTrace && key !== "legacy" ? "missing" : "none";
    else if (key === "lastConfirmedHead" || key === "memory") state = live ? "unreadable" : "inapplicable";
    else state = "unreadable";
    return { key, state, mismatch: verification === "mismatch" };
  });
  const states = new Set(summary.map(source => source.state));
  const captured = summary.some(({ state }) => state === "read" || state === "damaged" || state === "partial");
  /** @type {Collected} */
  const outcome = !captured
    ? "unreadable"
    : states.has("partial") || states.has("unreadable") || states.has("missing")
      ? "partial"
      : states.has("damaged")
        ? "damaged"
        : "complete";
  const memory = summary.find(({ key }) => key === "memory")?.state;
  /** @type {Progress} */
  const progress = !live ? "none-in-tab" : memory === "read" ? "captured" : "uncertain";
  // 읽는 동안 다른 곳에서 값이 바뀐 흔적: 같은 시점의 사본이라고 말할 수 없으니 다시 받기를 권한다
  const changed =
    recovery.legacy.data?.recheck?.state === "changed" ||
    recovery.legacy.problem === "source-changed" ||
    recovery.marker.problem === "marker-changed" ||
    recovery.legacy.problem === "source-partial" ||
    recovery.marker.problem === "marker-partial" ||
    recovery.transition?.problem === "transition-changed" ||
    recovery.transition?.problem === "transition-partial";
  return { outcome, sources: summary, progress, changed, mismatch: summary.some(source => source.mismatch), live };
}
