// 명시적 저장 방식 전환(SAVE-01D3-R4): 옛 방식(localStorage)에서 새 방식(IndexedDB)으로 옮기는 순서와 결과 분류.
// 화면이 없는 호출 순서다 — 확인 문구·버튼은 js/ui/save-switch.js, 실제 이동은 save-migration.js의 migrateSave,
// 결과의 최종 판정은 save-entry.js의 startSave가 한다. 여기서는 새 저장 권위·marker·원문 대조 규칙을 만들지 않는다.
// 정책 근거: docs/SAVE_01_ACTIVATION_BLUEPRINT.md §5.3·§6, docs/SAVE_01D3_DESIGN.md §12.
import { captureLegacySource, exportMigrationSource, migrateSave, sameRaw } from "./save-migration.js";
import { startSave } from "./save-entry.js";

/**
 * 전환 원본 파일 이름. 일반 백업(sudoku-backup-…)·복구 파일과 이름부터 구분한다
 * @param {string} savedAt ISO 시각
 */
export const migrationFileName = savedAt => `sudoku-migration-source-${savedAt.slice(0, 10)}.json`;

/** 전환 원본 파일의 글자 모양: { format: 1, raw } — 일반 백업(app·version)·복구 파일(sudoku-recovery)과 다르다 */
export const MIGRATION_FILE = Object.freeze({ format: 1 });

/**
 * 지금 전체 원본(exact raw)을 읽어 파일 글을 만든다. 읽지 못하면(저장소 거부·읽는 도중 변화) 파일을 만들지 않는다
 * @param {Storage | null} area
 * @returns {{ ok: true, text: string, raw: Readonly<Record<string, string>> } | { ok: false }}
 */
export function captureSwitchSource(area) {
  try {
    const text = exportMigrationSource(area);
    return { ok: true, text, raw: Object.freeze(JSON.parse(text).raw) };
  } catch {
    return { ok: false };
  }
}

/**
 * 받아 둔 원본이 지금 저장 자료와 같은가(값과 키 목록 모두). 읽지 못하면 같다고 보지 않는다
 * @param {Storage | null} area @param {Readonly<Record<string, string>>} raw
 */
export function sourceUnchanged(area, raw) {
  try {
    return sameRaw(raw, captureLegacySource(area));
  } catch {
    return false;
  }
}

/**
 * 전환을 시작해도 되는 정산 상태인가(동기). 미저장·미확정 작업이 하나라도 있으면 보류한다 — 성공으로 합성하거나 버리지 않는다
 * @param {{
 *   store: { status: string, waitingIds: readonly string[] },
 *   session: { reopenRisk: () => { unsaved: boolean, unconfirmed: boolean } },
 * }} input
 * @returns {{ ok: true } | { ok: false, reason: "unconfirmed" | "unsaved" | "saving" | "conflict" }}
 */
export function switchReadiness({ store, session }) {
  const risk = session.reopenRisk();
  if (risk.unconfirmed) return { ok: false, reason: "unconfirmed" };
  if (store.status === "conflict") return { ok: false, reason: "conflict" };
  if (risk.unsaved || store.status === "failed") return { ok: false, reason: "unsaved" };
  if (store.status === "dirty" || store.waitingIds.length) return { ok: false, reason: "saving" };
  return { ok: true };
}

// 초기화(새 DB 만들기)를 시작하지 않았다고 migrateSave의 반환만으로 확인되는 경우. 그 밖(initialize·verify·marker 단계, 처음 보는
// 이유)은 시작했을 수 있다고 본다 — 이쪽은 되살리지 않고 읽기 전용 보류로 보낸다
const BEFORE_INIT = new Set([
  "confirmation-required",
  "lock-unavailable",
  "source-format",
  "legacy-active",
  "existing-evidence",
  "source-changed",
  "lock",
  "inspect",
  "source",
  // R2: G may have been written, but no database. The new start observation holds unless all three are absent.
  "guard",
]);

/**
 * @typedef {{
 *   area: Storage | null, locks: LockManager | null, tab: string, signal?: AbortSignal,
 *   source: { text: string, raw: Readonly<Record<string, string>> },
 *   seal: () => { ok: true } | { ok: false, reason: string },
 *   releaseLease: () => Promise<unknown> | void,
 *   release?: () => Promise<boolean>,
 *   migrate?: typeof migrateSave, start?: typeof startSave,
 * }} SwitchInput
 *
 * @typedef {{ kind: "blocked", reason: string }
 *   | { kind: "switched", epoch: string }
 *   | { kind: "resume", reason: string, close: () => unknown }
 *   | { kind: "other-switched", reason: string }
 *   | { kind: "hold", stage: "before-init" | "after-init", reason: string, cause?: string, step?: string }} SwitchResult
 *   blocked: 닫기 전에 멈췄다(세션 그대로) · switched: 이동했고 시작 판정도 새 방식 · resume: 초기화 전에 멈췄고 새 관측이 옛 방식
 *   후보라 새 문서로 다시 열 수 있다 · other-switched: 다른 문서가 이미 바꿔 놓았다 · hold: 읽기 전용 보류(되살리지 않는다)
 */

/**
 * 전환 확정 뒤의 순서. 앞의 두 단계는 한 번의 동기 구간이라 그 사이 새 쓰기가 접수되지 않는다:
 * (1) 받아 둔 원본이 지금과 같은가 (2) 정산 상태 재확인 + 세션 닫기(seal). 그 뒤 협력 lease 반납 → migrateSave →
 * startSave의 실제 판정. 닫은 세션은 어떤 경우에도 되살리지 않고, 자동 fallback·DB/marker 삭제·새 ID 재실행은 하지 않는다.
 * @param {SwitchInput} input
 * @returns {Promise<SwitchResult>}
 */
export async function runSwitch({
  area,
  locks,
  tab,
  signal,
  source,
  seal,
  releaseLease,
  release,
  migrate = migrateSave,
  start = startSave,
}) {
  // --- 동기 구간: 여기서는 await하지 않는다 ---
  if (!sourceUnchanged(area, source.raw)) return { kind: "blocked", reason: "source-changed" };
  const sealed = seal();
  if (sealed.ok === false) return { kind: "blocked", reason: sealed.reason };
  // --- 이 아래부터 이 세션은 닫혔다 ---

  try {
    await releaseLease();
  } catch {
    // 반납하지 못했으면 배타 lease를 얻지 못해 초기화 전 보류(legacy-active)로 끝난다
  }

  /** @type {Awaited<ReturnType<typeof migrateSave>>} */
  let moved;
  try {
    moved = await migrate({ area, locks, tab, confirmed: true, backup: source.text, signal, release });
  } catch {
    return { kind: "hold", stage: "after-init", reason: "migrate-threw" };
  }

  if (moved.kind === "migrated") {
    // 반환 성공만으로는 성공으로 치지 않는다: 새 시작 관측이 새 방식(IDB)을 골라야 한다
    return observe({ area, locks, tab, signal, start, epoch: moved.epoch });
  }

  if (BEFORE_INIT.has(moved.reason)) return observe({ area, locks, tab, signal, start, before: moved });
  return { kind: "hold", stage: "after-init", reason: moved.reason, cause: "cause" in moved ? moved.cause : undefined };
}

/**
 * 새 시작 관측(startSave). 얻은 연결은 이 문서가 쓰지 않으므로 바로 닫는다 — 이어서 쓰는 쪽은 새 문서다.
 * @param {{ area: Storage | null, locks: LockManager | null, tab: string, signal?: AbortSignal,
 *   start: typeof startSave, epoch?: string, before?: { reason: string, cause?: string } }} input
 * @returns {Promise<SwitchResult>}
 */
async function observe({ area, locks, tab, signal, start, epoch, before }) {
  /** @type {Awaited<ReturnType<typeof startSave>>} */
  let seen;
  try {
    seen = await start({ area, locks, tab, signal });
  } catch {
    return { kind: "hold", stage: epoch ? "after-init" : "before-init", reason: "observe-threw" };
  }
  if (epoch) {
    // 이동 뒤: idb이면서 이번 migrateSave가 만든 epoch를 실제로 골랐을 때만 성공이다. 다른 epoch의 새 방식(다른 문서가 먼저 바꿨거나
    // 이전 시도의 흔적)은 이번 전환의 성공이 아니다. 그 밖은 초기화 이후의 이상이라 읽기 전용 보류다(옛 방식으로 되돌리지 않는다)
    if (seen.kind === "idb") {
      let chosen = null;
      try {
        chosen = seen.store.display.epoch;
      } catch {
        // 읽지 못하면 같다고 보지 않는다
      }
      await seen.close();
      if (chosen === epoch) return { kind: "switched", epoch };
      return { kind: "hold", stage: "after-init", reason: "epoch-mismatch" };
    }
    if (seen.kind === "legacy") await seen.close();
    return {
      kind: "hold",
      stage: "after-init",
      reason: seen.kind === "hold" ? seen.reason : "unexpected-legacy",
      cause: seen.kind === "hold" ? seen.cause : undefined,
    };
  }
  const reason = before?.reason ?? "unknown";
  if (seen.kind === "legacy") return { kind: "resume", reason, close: seen.close };
  if (seen.kind === "idb") {
    await seen.close();
    return { kind: "other-switched", reason };
  }
  // step "guard": this migration stopped while writing its own G (R2). What remains is not another document's data
  const step = reason === "guard" ? { step: reason } : {};
  return { kind: "hold", stage: "before-init", reason: seen.reason, cause: seen.cause, ...step };
}
