// 복구 파일을 받은 결과를 사용자 문구로 옮긴다(SAVE-01D3-R2). 순수 함수 — 저장소를 읽거나 쓰지 않는다.
// 지키는 말하기 원칙: ① 내려받기 "요청"을 파일이 디스크에 저장됐다는 뜻으로 쓰지 않는다 ② 브라우저·OS 저장 창의 취소는
// 앱이 알 수 없다 ③ 앱이 취소 신호를 직접 본 경우만 "취소했어요" ④ 일부만 읽었으면 이 탭의 진행이 안전하다고 말하지 않는다.

/** @typedef {import("../app/save-recovery-summary.js").RecoverySummary} RecoverySummary */
/** @typedef {{ requested: boolean, problem?: string, stage?: string, summary?: RecoverySummary }} RecoveryOutcome */

const LABEL = {
  lastConfirmedHead: "마지막으로 확인한 저장",
  observedHead: "지금 읽은 저장된 판과 기록",
  migrationSource: "저장 방식을 바꾸기 전 원본",
  legacy: "이전 저장 방식의 자료",
  marker: "저장 방식 표시",
  intents: "저장 확인 기록",
  memory: "이 탭에만 남은 진행",
  transition: "저장 방식 전환 기록",
};
const STATE = {
  read: "담았어요",
  none: "없어요(처음부터 없는 것은 정상이에요)",
  inapplicable: "이번에는 해당 없어요",
  missing: "있어야 하는데 찾지 못했어요",
  damaged: "손상됐지만 읽을 수 있는 부분은 담았어요",
  partial: "일부만 담았어요",
  unreadable: "읽지 못했어요",
};
const HEADLINE = {
  complete: "읽을 수 있는 자료를 모두 담았어요.",
  partial: "일부만 담았어요.",
  damaged: "손상된 자료가 있어 읽을 수 있는 부분만 담았어요.",
  unreadable: "읽을 수 있는 자료가 없었어요.",
};

/**
 * @param {RecoveryOutcome} outcome
 * @returns {{ status: string, lines: string[], warn: boolean }}
 *   status: 알림 칸(role=status)에 쓸 짧은 한 줄 · lines: 출처별 결과와 안내 · warn: 닫지 말라는 주의가 필요한가
 */
export function describeRecovery(outcome) {
  const { requested, problem, summary } = outcome;
  /** @type {string[]} */
  const lines = [];
  let warn = false;
  let status;
  if (requested)
    status =
      "복구 파일 내려받기를 요청했어요. 브라우저가 파일을 저장했는지는 이 앱이 알 수 없어요. 저장 창을 취소했다면 파일이 없을 수 있어요.";
  else if (problem === "cancelled") status = "복구 파일 받기를 취소했어요. 파일을 만들지 않았어요.";
  else if (summary) status = "자료는 읽었지만 파일로 내려받지 못했어요. 다시 눌러 주세요.";
  else status = "복구 자료를 읽지 못했어요. 다시 눌러 주세요.";
  if (!summary) return { status, lines, warn: true };

  lines.push(HEADLINE[summary.outcome]);
  for (const { key, state, mismatch } of summary.sources)
    lines.push(`${LABEL[key]}: ${STATE[state]}${mismatch ? " · 다른 자료와 서로 달라요" : ""}`);
  if (summary.progress === "captured") {
    lines.push(
      summary.outcome === "complete"
        ? "이 탭의 진행을 파일에 담았어요. 파일은 받은 때의 사본이에요."
        : "이 탭의 진행은 담았지만, 일부 자료를 읽지 못해 파일이 완전하다고 할 수 없어요."
    );
    warn = summary.outcome !== "complete";
  } else if (summary.progress === "uncertain") {
    lines.push("이 탭의 진행이 모두 담겼는지 확인할 수 없어요. 이 탭을 닫지 마세요.");
    warn = true;
  } else lines.push("이전에 열려 있던 문서의 이 탭 진행은 읽을 수 없어요.");
  if (summary.changed) {
    lines.push("읽는 동안 저장 자료가 바뀌었어요. 같은 시점의 사본이 아닐 수 있으니 다시 받아 보세요.");
    warn = true;
  }
  if (summary.outcome !== "complete" && requested)
    lines.push("일부 자료를 읽지 못했어요. 원인을 확인한 뒤 다시 받아 비교해 보세요.");
  return { status, lines, warn };
}

/**
 * 다시 열면 잃을 수 있는 것(session.reopenRisk). unknown: 읽지 못했다(위험으로 본다) · sessionless: 세션을 만들기 전에 멈췄다
 * @typedef {{ unsaved: boolean, unconfirmed: boolean, stamp: string, unknown?: boolean, sessionless?: boolean }} ReopenRisk
 */

/** 다시 열면 잃을 수 있는 것이 있거나, 있는지 알 수 없다 @param {ReopenRisk} risk */
export const isRisky = risk => risk.unsaved || risk.unconfirmed || Boolean(risk.unknown);

/**
 * 다시 열기 전에 보여 줄 위험 안내(SAVE-01D3-R3). 복구 파일 요청의 성공만으로 진행이 안전하다고 하지 않는다.
 * 조립이 멈춘 보류(SAVE-01D4-1/2B)는 근거를 함께 준다: 진행을 읽지 못했으면(unknown) 위험으로 보고, 세션을 만들기 전에
 * 멈췄으면(sessionless) 이 탭에서 둔 진행이 없다는 사실만 말한다(저장소가 받은 작업이 남아 있으면 그것은 위험으로 따로 온다).
 * @param {ReopenRisk} risk 지금 이 문서가 아는 것
 * @param {{ kind: "requested" | "partial" | "failed" | "cancelled", stamp: string } | null} last 이 상태에서 마지막으로 받은 복구 파일
 * @returns {{ lines: string[], risky: boolean }}
 */
export function describeReopen(risk, last) {
  const risky = isRisky(risk);
  /** @type {string[]} */
  const lines = [];
  if (risk.unknown)
    lines.push("이 탭의 진행을 읽지 못했어요. 저장하지 못한 진행이나 결과를 모르는 작업이 있는지 확인할 수 없어요.");
  if (risk.unconfirmed) lines.push("저장됐는지 알 수 없는 작업이 있어요. 다시 열면 그 결과를 확인할 방법이 없어요.");
  if (risk.unsaved) lines.push("이 탭에만 남은, 저장하지 못한 진행이 있어요. 다시 열면 이 탭에서는 사라져요.");
  if (!risky)
    lines.push(
      risk.sessionless
        ? "앱이 판을 불러오기 전에 멈춰서, 이 탭에서 새로 둔 진행은 없어요."
        : "이 탭에는 저장하지 못한 진행이 없다고 알고 있어요."
    );
  if (risky) {
    if (!last) lines.push("복구 파일을 아직 받지 않았어요.");
    else if (last.kind === "requested")
      lines.push("복구 파일 내려받기를 요청했어요. 브라우저가 파일을 저장했는지는 이 앱이 확인할 수 없어요.");
    else if (last.kind === "partial")
      lines.push("복구 파일 내려받기를 요청했지만 일부만 담겼어요. 이 탭의 진행이 모두 담겼다고 할 수 없어요.");
    else if (last.kind === "cancelled") lines.push("복구 파일 받기를 취소했어요. 파일이 없어요.");
    else lines.push("복구 파일을 받지 못했어요.");
    if (last && last.stamp !== risk.stamp) lines.push("파일을 받은 뒤 이 탭의 진행이 바뀌었어요. 다시 받아 두세요.");
  }
  lines.push("다시 열면 저장된 판이 열려요. 복구 파일을 불러와 이어서 하는 기능은 아직 없어요.");
  return { lines, risky };
}
