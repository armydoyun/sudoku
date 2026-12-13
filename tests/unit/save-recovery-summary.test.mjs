// SAVE-01D3-R2: 복구 파일 출처별 수집 요약과 사용자 문구. absent/not-available의 뜻이 맥락에 따라 달라지는지,
// 내려받기 "요청"을 저장 완료로 말하지 않는지, 부분 수집에서 이 탭의 진행이 안전하다고 말하지 않는지를 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeRecovery } from "../../js/app/save-recovery-summary.js";
import { describeRecovery } from "../../js/ui/recovery-report.js";

const src = (status, extra = {}) => ({ status, observedAt: "t", verification: "unconfirmed", data: {}, ...extra });
const live = (over = {}) => ({
  lastConfirmedHead: src("read", { verification: "confirmed" }),
  observedHead: src("read"),
  migrationSource: src("read"),
  legacy: src("read"),
  marker: src("read"),
  intents: src("read"),
  memory: src("read"),
  ...over,
});
const held = (over = {}) =>
  live({
    lastConfirmedHead: src("not-available", { problem: "no-confirmed-head" }),
    memory: src("not-available", { problem: "no-live-session" }),
    ...over,
  });
const states = summary => Object.fromEntries(summary.sources.map(({ key, state }) => [key, state]));

test("a complete live collection reports every source read and the tab's progress captured", () => {
  const summary = summarizeRecovery(live());
  assert.equal(summary.outcome, "complete");
  assert.equal(summary.progress, "captured");
  assert.ok(summary.sources.every(({ state }) => state === "read"));
});

test("absent and not-available mean different things by source and session state", () => {
  // 처음부터 IDB가 없던 보류 시작(마커·DB 모두 부재): 정상 부재이고 손상이 아니다
  const pristine = summarizeRecovery(
    held({
      observedHead: src("absent", { problem: "database-absent" }),
      migrationSource: src("absent", { problem: "database-absent" }),
      marker: src("absent", { problem: "marker-absent" }),
      intents: src("absent", { problem: "database-absent" }),
    })
  );
  assert.equal(pristine.outcome, "complete");
  assert.deepEqual(states(pristine), {
    lastConfirmedHead: "inapplicable",
    observedHead: "none",
    migrationSource: "none",
    legacy: "read",
    marker: "none",
    intents: "none",
    memory: "inapplicable",
  });
  assert.equal(pristine.progress, "none-in-tab");
  // 마커는 있는데 DB가 없다 → 같은 absent라도 손실 의심
  const lost = summarizeRecovery(
    held({
      observedHead: src("absent", { problem: "database-absent" }),
      migrationSource: src("absent", { problem: "database-absent" }),
      intents: src("absent", { problem: "database-absent" }),
    })
  );
  assert.equal(lost.outcome, "partial");
  assert.equal(states(lost).observedHead, "missing");
  assert.equal(states(lost).legacy, "read");
  // 실행 중 세션에서 메모리나 마지막 확인본이 없는 것은 정상이 아니다
  const odd = summarizeRecovery(live({ memory: src("not-available", { problem: "memory-capture" }) }));
  assert.equal(states(odd).memory, "unreadable");
  assert.equal(odd.progress, "uncertain");
});

test("damaged records stay readable, unreadable ones are partial, and nothing readable is its own outcome", () => {
  const damaged = summarizeRecovery(live({ observedHead: src("invalid", { problem: "head-format" }) }));
  assert.equal(damaged.outcome, "damaged");
  assert.equal(states(damaged).observedHead, "damaged");
  const partial = summarizeRecovery(live({ intents: src("unreadable", { problem: "denied" }) }));
  assert.equal(partial.outcome, "partial");
  const none = summarizeRecovery(
    held({
      observedHead: src("unreadable", { problem: "denied" }),
      migrationSource: src("unreadable", { problem: "denied" }),
      legacy: src("unreadable", { problem: "source-denied" }),
      marker: src("unreadable", { problem: "marker-denied" }),
      intents: src("unreadable", { problem: "denied" }),
    })
  );
  assert.equal(none.outcome, "unreadable");
  const changed = summarizeRecovery(live({ legacy: src("partial", { problem: "source-changed" }) }));
  assert.equal(changed.changed, true);
  assert.equal(summarizeRecovery(live({ marker: src("read", { verification: "mismatch" }) })).mismatch, true);
});

test("a download request is not a saved file and the app only reports cancellation it observed", () => {
  const ok = describeRecovery({ requested: true, summary: summarizeRecovery(live()) });
  assert.match(ok.status, /요청했어요/);
  assert.match(ok.status, /확인할 수 없|알 수 없/);
  assert.doesNotMatch(ok.status, /저장했어요|저장됐어요|보관|안전/);
  assert.match(describeRecovery({ requested: false, problem: "cancelled" }).status, /취소했어요/);
  assert.doesNotMatch(ok.status, /취소했어요/, "저장 창의 취소는 앱이 알 수 없다");
  const requestFailed = describeRecovery({ requested: false, problem: "download", summary: summarizeRecovery(live()) });
  assert.match(requestFailed.status, /내려받지 못했어요/);
  const collectFailed = describeRecovery({ requested: false, problem: "download" });
  assert.match(collectFailed.status, /읽지 못했어요/);
});

test("a partial or uncertain collection never says the tab's progress is safe", () => {
  const partial = describeRecovery({
    requested: true,
    summary: summarizeRecovery(live({ intents: src("unreadable", { problem: "denied" }) })),
  });
  const text = [partial.status, ...partial.lines].join("\n");
  assert.doesNotMatch(text, /안전|보존|문제없|모두 담겼어요/);
  assert.match(text, /완전하다고 할 수 없/);
  assert.equal(partial.warn, true);
  const uncertain = describeRecovery({
    requested: true,
    summary: summarizeRecovery(live({ memory: src("partial", { problem: "memory-input-unavailable" }) })),
  });
  assert.match(uncertain.lines.join("\n"), /모두 담겼는지 확인할 수 없어요\. 이 탭을 닫지 마세요/);
  assert.equal(uncertain.warn, true);
  const full = describeRecovery({ requested: true, summary: summarizeRecovery(live()) });
  assert.equal(full.warn, false);
  assert.match(full.lines.join("\n"), /받은 때의 사본/);
});

test("user wording avoids internal storage terms", () => {
  const every = describeRecovery({
    requested: true,
    summary: summarizeRecovery(
      live({
        observedHead: src("absent"),
        intents: src("invalid"),
        legacy: src("partial", { problem: "source-changed" }),
        marker: src("read", { verification: "mismatch" }),
      })
    ),
  });
  assert.doesNotMatch(
    [every.status, ...every.lines].join("\n"),
    /epoch|receipt|intent|authority|head|marker|revision|IndexedDB|IDB|lease/i
  );
});
