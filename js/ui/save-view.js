// 저장 상태 표시 모델(SAVE-01D3): 저장소 facade와 시작 경계가 이미 내린 판단을 사용자 문구와 허용 동작으로 옮긴다.
// 순수 함수다 — DOM·저장소를 만지지 않고, 저장 권위나 쓰기 허가를 스스로 정하지 않는다. 같은 입력이면 같은 화면이다.
// 우선순위와 허용·금지 동작의 근거는 docs/SAVE_01D3_DESIGN.md §2.

/**
 * @typedef {"retry" | "confirm" | "recheck" | "recovery" | "backup" | "takeover" | "reload"} SaveAction
 * retry: 같은 대기 작업 다시 저장 · confirm: 결과 불명 작업을 같은 작업으로 확인 · recheck: 읽기만 다시 확인 ·
 * recovery: 읽기 전용 복구 자료 · backup: 일반 백업(진행 판을 저장해 본다) · takeover: LS 전용 강제 인수 · reload: 확인 뒤 다시 열기
 * @typedef {{
 *   kind?: string,
 *   status?: "clean" | "dirty" | "failed" | "conflict",
 *   detail?: { unconfirmed: boolean, reload: "authority" | "evidence" | null, revalidating: boolean, cause: string | null } | null,
 *   hold?: "mismatch" | "inaccessible" | "stalled" | "assembly" | "revoked" | null,
 * }} SaveInput
 * @typedef {{
 *   key: string, title: string, label: string, detail: string, alert: boolean,
 *   actions: readonly SaveAction[], announce: string,
 * }} SaveView
 */

// 기존 localStorage 제품의 문구와 동작은 그대로 둔다(화면 시험이 이 글을 본다).
const LEGACY = {
  failed: {
    title: "저장하지 못했어요",
    label: "저장 안 됨",
    detail:
      "브라우저가 저장을 거절했어요(저장 공간이 가득 찼거나 사생활 보호 설정으로 막혔어요). 지금까지의 진행은 이 탭에 그대로 있어요. 공간을 비운 뒤 다시 저장하거나, 탭을 닫기 전에 백업 파일로 받아 두세요.",
    actions: ["retry", "backup"],
  },
  conflict: {
    title: "다른 탭과 저장이 엇갈렸어요",
    label: "저장 충돌",
    detail:
      "다른 탭(창)에서 이 판의 저장을 바꿨어요. 이 탭은 덮어쓰지 않고 멈춰 있어요. 이 탭의 판으로 계속하면 다른 탭의 다른 판은 보관함으로 옮기고, 다른 탭의 저장을 불러오면 이 탭에서 저장하지 못한 수는 사라져요. 고르기 전에 백업 파일로 받아 둘 수 있어요.",
    actions: ["backup", "takeover", "reload"],
  },
};

const PROGRESS_NOTE =
  "복구 파일은 일부만 담길 수 있고, 내려받기를 요청했다고 해서 파일이 보관됐다는 뜻은 아니에요. 지금은 복구 파일을 불러와 이어서 하는 기능이 없어요.";

// 새 저장 방식의 상태. 내부 용어(epoch·receipt·intent·authority)는 쓰지 않는다.
/** @type {Record<string, Omit<SaveView, "key" | "alert" | "announce"> & { announce?: string }>} */
const IDB = {
  mismatch: {
    title: "저장 자료가 서로 달라서 저장을 멈췄어요",
    label: "저장 멈춤",
    detail: `이 브라우저에 서로 다른 저장 자료가 있어 저장을 멈췄어요. 어느 쪽이 맞는지 앱이 고르지 않아요. 읽어 볼 수 있는 이전 저장 자료와 이 탭에 남은 진행을 복구 파일로 받아 두세요. ${PROGRESS_NOTE}`,
    actions: ["recovery"],
  },
  "mismatch-live": {
    title: "저장 자료가 서로 달라서 저장을 멈췄어요",
    label: "저장 멈춤",
    detail: `이 브라우저에 서로 다른 저장 자료가 있어 저장을 멈췄어요. 어느 쪽이 맞는지 앱이 고르지 않아요. 먼저 복구 파일로 이 탭의 진행과 읽을 수 있는 저장 자료를 받아 두세요. ${PROGRESS_NOTE}`,
    actions: ["recovery", "reload"],
  },
  reload: {
    title: "저장을 계속하려면 다시 열어야 해요",
    label: "다시 열기",
    detail: `저장을 계속하려면 다시 열어야 해요. 먼저 이 탭의 진행을 복구 파일로 받아 두세요. 다시 열면 이 탭에만 남은 진행은 사라질 수 있어요. ${PROGRESS_NOTE}`,
    actions: ["recovery", "reload"],
  },
  unconfirmed: {
    title: "저장을 마쳤는지 확인이 필요해요",
    label: "저장 확인",
    detail:
      "브라우저가 저장 결과를 알려 주지 않았어요. 같은 저장을 새로 만들지 않고 그 결과만 확인해요. 확인되면 이어서 기다리던 다른 저장도 다시 시도해요. 확인될 때까지 이 탭을 닫지 마세요.",
    actions: ["confirm", "recovery"],
  },
  conflict: {
    title: "다른 탭에서 이 판의 저장을 바꿨어요",
    label: "저장 충돌",
    detail: `다른 탭에서 이 판의 저장을 바꿨어요. 이 탭은 덮어쓰지 않고 멈춰 있어요. 저장된 판과 이 탭의 진행을 복구 파일로 받아 둘 수 있어요. 다시 열면 저장된 판이 열려요. ${PROGRESS_NOTE}`,
    actions: ["recovery", "reload"],
  },
  "evidence-full": {
    title: "새 저장을 멈췄어요",
    label: "저장 멈춤",
    detail:
      "이전 저장을 확인할 항목이 쌓여 새 저장을 멈췄어요. 이 탭의 진행은 그대로 남아 있어요. 복구 파일이나 백업 파일로 받아 두세요.",
    actions: ["recovery", "backup"],
  },
  unavailable: {
    title: "저장 자료를 열 수 없어요",
    label: "저장 불가",
    detail:
      "이 환경에서 저장 자료를 열 수 없어요. 읽을 수 있는 자료와 이 탭의 진행은 복구 파일로 받을 수 있어요. 설정이나 연결이 회복되면 다시 확인해 주세요.",
    actions: ["recheck", "recovery"],
  },
  quota: {
    title: "저장 공간이 부족해요",
    label: "저장 안 됨",
    detail:
      "저장 공간이 부족해요. 이 탭을 열어 둔 채 공간을 확인해 주세요. 공간이 생기면 같은 저장을 다시 시도할 수 있어요. 그 전에 복구 파일이나 백업 파일로 받아 둘 수 있어요.",
    actions: ["retry", "recovery", "backup"],
  },
  failed: {
    title: "저장하지 못했어요",
    label: "저장 안 됨",
    detail:
      "저장하지 못했어요. 이 탭에 진행이 남아 있어요. 원인을 해소한 뒤 다시 저장하거나, 탭을 닫기 전에 복구 파일이나 백업 파일로 받아 두세요.",
    actions: ["retry", "recovery", "backup"],
  },
  saving: {
    title: "저장 중이에요",
    label: "저장 중",
    detail: "변경을 저장하고 있어요. 잠시 기다려 주세요. 길어지면 복구 파일로 이 탭의 진행을 받아 둘 수 있어요.",
    actions: ["recovery"],
  },
};

// 시작에서 보류된 문서(판 세션이 없다): 읽기와 내보내기만 있다
/** @type {Record<string, Omit<SaveView, "key" | "alert" | "announce">>} */
const HOLD = {
  mismatch: {
    ...IDB.mismatch,
    detail: `이 브라우저에 서로 다른 저장 자료가 있어 저장을 멈췄어요. 어느 쪽이 맞는지 앱이 고르지 않고, 이 창에서는 판을 열거나 저장하지 않아요. 읽어 볼 수 있는 이전 저장 자료를 복구 파일로 받아 두세요. 이전 문서의 이 탭에만 남은 진행은 읽을 수 없어요.`,
  },
  inaccessible: {
    ...IDB.unavailable,
    detail:
      "이 환경에서 저장 자료를 열 수 없어요. 이 창에서는 판을 열거나 저장하지 않아요. 읽을 수 있는 자료는 복구 파일로 받을 수 있어요. 설정이나 다른 창을 정리한 뒤 다시 열어 주세요.",
    actions: ["recovery", "reload"],
  },
  // 시작 판정을 끝내지 못했다(SAVE-01D4: 옛 방식 lease 대기 시간 초과 · 판정 중 문서가 숨었다 · 판정 오류). 자동으로 다시 시도하거나 되돌아가지 않는다
  stalled: {
    ...IDB.unavailable,
    title: "시작을 마치지 못했어요",
    detail:
      "저장 자료를 확인하는 동안 시작을 마치지 못했어요. 다른 Sudoku 창이 저장 자료를 쓰고 있을 수 있어요. 이 창에서는 판을 열거나 저장하지 않아요. 읽을 수 있는 자료는 복구 파일로 받을 수 있어요. 다른 Sudoku 창을 닫은 뒤 다시 열어 주세요.",
    actions: ["recovery", "reload"],
  },
  // 판정은 끝났지만 앱 조립(main.js)이 중간에 멈췄다(SAVE-01D4 P1-8). 세션이 이미 생겼으면 이 창의 메모리에만 남은 진행이 있을 수 있다 —
  // 이 창은 새 저장을 받지 않고, 이미 받은 저장은 각자 결과로 끝난다. 자동으로 다시 열거나 옛 방식으로 돌아가지 않는다
  assembly: {
    ...IDB.unavailable,
    title: "앱을 여는 중에 멈췄어요",
    label: "저장 멈춤",
    detail:
      "저장 자료를 확인한 뒤 화면을 준비하다가 오류가 나서 멈췄어요. 이 창에서는 판을 열거나 새로 저장하지 않아요. 이 창에만 남은 진행이 있을 수 있으니 먼저 복구 파일을 받아 두세요. 그 뒤 다시 열어 주세요.",
    actions: ["recovery", "reload"],
  },
  // 옛 방식(legacy)으로 시작한 비공개 검증 문서가 pagehide에서 저장 권한(lease)을 내려놓았다(SAVE-01D4 D4-3, Q5). 판 세션과 메모리는 남아 있지만
  // 이 문서는 다시 저장하지 않는다 — 그 사이 다른 창이 저장했을 수 있고, 권한은 새 문서의 시작 판정으로만 다시 얻는다. 다시 저장·인수는 내지 않는다
  revoked: {
    title: "다시 열어야 저장할 수 있어요",
    label: "다시 열기",
    detail: `이 창은 다른 페이지로 넘어가면서 저장 권한을 내려놓았어요. 그 사이 다른 Sudoku 창이 저장했을 수 있어서 이 창은 다시 저장하지 않아요. 이 창에만 남은 진행은 먼저 복구 파일로 받아 두고, 그 뒤 다시 열어 주세요. ${PROGRESS_NOTE}`,
    actions: ["recovery", "reload"],
  },
};

/** 머리글 경고를 띄우는가 */
const SILENT = new Set(["clean", "saving"]);

/**
 * 지금 어떤 상태를 보여 줄지와 허용 동작을 정한다. 우선순위(위가 높다):
 * 권위 불일치·다시 열기 → 결과 불명 → 충돌 → 증거 한도 → 접근 불가 → 저장 공간 부족 → 확정 실패 → 진행 중 → 정상.
 * 앞의 상태에서는 뒤 상태의 쓰기 동작을 내지 않는다.
 * @param {SaveInput} input
 * @returns {SaveView}
 */
export function describeSave({ kind, status = "clean", detail = null, hold = null }) {
  /** @param {string} key @param {{ title: string, label: string, detail: string, actions: readonly string[], announce?: string }} text */
  const view = (key, text) => ({
    key,
    title: text.title,
    label: text.label,
    detail: text.detail,
    alert: !SILENT.has(key),
    actions: /** @type {readonly SaveAction[]} */ (text.actions),
    announce: text.announce ?? `${text.title}.`,
  });
  if (hold) return view(`hold-${hold}`, HOLD[hold]);
  if (kind !== "idb" || !detail) {
    if (status === "failed" || status === "conflict") return view(status, LEGACY[status]);
    return view("clean", {
      title: "저장했어요",
      label: "",
      detail: "모든 변경을 이 브라우저에 저장했어요.",
      actions: [],
    });
  }
  if (detail.reload === "authority") return view("mismatch", IDB["mismatch-live"]);
  if (detail.reload === "evidence") return view("reload", IDB.reload);
  if (detail.unconfirmed) return view("unconfirmed", IDB.unconfirmed);
  if (status === "conflict") return view("conflict", IDB.conflict);
  if (detail.cause === "evidence-full") return view("evidence-full", IDB["evidence-full"]);
  if (detail.cause === "unavailable") return view("unavailable", IDB.unavailable);
  if (detail.cause === "quota") return view("quota", IDB.quota);
  if (status === "failed") return view("failed", IDB.failed);
  if (status === "dirty" || detail.revalidating) return view("saving", IDB.saving);
  return view("clean", {
    title: "저장했어요",
    label: "",
    detail: "모든 변경을 이 브라우저에 저장했어요.",
    actions: [],
  });
}

/** 지금 상태에서 그 동작을 내도 되는가 — 버튼을 그릴 때와 누를 때 모두 이 한 곳으로 묻는다
 * @param {SaveView} view @param {SaveAction} action */
export const allows = (view, action) => view.actions.includes(action);

/**
 * "저장 결과 확인" 뒤의 안내(순수 함수). 결과 불명이 풀렸다는 사실만으로 성공을 만들지 않는다 — 저장소가 알려 준
 * 확인 결과(confirmation)와 지금의 상위 상태(detail)를 함께 보고, 확인한 것과 확인하지 못한 것을 나눠 말한다.
 * final: 상태가 바뀌어도 그대로 참인 사실이라 늦게 도착해도 보이는 문구
 * @param {{
 *   confirmation: { kind: "committed" | "revoked" | "evidence-lost" | "authority" | "unfinished" } | null,
 *   detail: { unconfirmed: boolean, reload: "authority" | "evidence" | null, revalidating: boolean, cause?: string | null } | null,
 *   done: boolean,
 * }} input done: 기다리던 다른 저장까지 모두 끝났는가(retry의 결과)
 * @returns {{ text: string, final: boolean }}
 */
export function describeConfirmation({ confirmation, detail, done }) {
  // 취소됨·기록 손상·권위 불일치는 "아직 모른다"가 아니라 확인한 사실이다(결과 불명 표시가 남아 있어도 그 사실이 먼저다)
  const definite = confirmation !== null && confirmation.kind !== "committed" && confirmation.kind !== "unfinished";
  if (detail?.unconfirmed && !definite)
    return { text: "아직 확인하지 못했어요. 이 탭을 닫지 말고 잠시 뒤 다시 눌러 주세요.", final: false };
  const reload = detail?.reload ?? null;
  const again = reload ? "이 탭은 저장소와 맞지 않아 다시 열어야 해요. 새로 저장하지 않았어요." : "";
  if (!confirmation) {
    return reload
      ? { text: `확인할 수 있는 저장 결과가 없어요. ${again}`, final: true }
      : { text: "확인할 저장 결과가 없어요.", final: false };
  }
  switch (confirmation.kind) {
    case "committed":
      if (reload) return { text: `그 저장은 저장된 것으로 확인했어요. 그래도 ${again}`, final: true };
      if (detail?.revalidating)
        return { text: "그 저장은 저장된 것으로 확인했어요. 이 탭의 상태는 아직 다시 확인하는 중이에요.", final: true };
      return {
        text: done
          ? "저장된 것을 확인했어요."
          : "그 저장은 저장된 것으로 확인했어요. 기다리던 다른 저장은 아직 끝나지 않았어요.",
        final: true,
      };
    case "revoked":
      return {
        text: `그 저장은 취소된 것으로 기록돼 있어요. 저장되지 않았고, 그 진행은 이 탭에만 남아 있어요. ${again}`.trim(),
        final: true,
      };
    case "evidence-lost":
      return {
        text: `그 저장의 기록이 없거나 손상돼 저장됐는지 알 수 없어요. 저장됐다고도, 안 됐다고도 말할 수 없어요. ${again}`.trim(),
        final: true,
      };
    case "authority":
      return {
        text: `저장소가 이 탭의 기록과 맞지 않아 그 저장이 됐는지 확인하지 못했어요. ${again}`.trim(),
        final: true,
      };
    default:
      return {
        text: reload
          ? `그 저장을 확인하다가 끝내지 못했어요. 저장됐는지 이 탭에서는 알 수 없어요. ${again}`
          : detail?.cause !== "quota"
            ? "확인했지만 그 저장은 아직 끝나지 않았어요. 저장 상태를 확인해 주세요."
            : "확인했지만 그 저장은 아직 끝나지 않았어요. 공간을 비운 뒤 다시 눌러 주세요.",
        final: Boolean(reload),
      };
  }
}
