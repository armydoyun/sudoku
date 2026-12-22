// SAVE-01D3-R2: 복구 파일 출처별 수집 요약과 사용자 문구. absent/not-available의 뜻이 맥락에 따라 달라지는지,
// 내려받기 "요청"을 저장 완료로 말하지 않는지, 부분 수집에서 이 탭의 진행이 안전하다고 말하지 않는지를 고정한다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeRecovery } from "../../js/app/save-recovery-summary.js";
import { describeRecovery, describeReopen, isRisky } from "../../js/ui/recovery-report.js";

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

// P1-2: DB 자체의 부재와, 있는 DB 안의 레코드 누락은 같은 `absent`라도 뜻이 다르다
const nothing = (problem, status = "absent") => src(status, { problem });
const gone = {
  observedHead: nothing("database-absent"),
  migrationSource: nothing("database-absent"),
  intents: nothing("database-absent"),
  marker: nothing("marker-absent"),
};
const dbExists = (over = {}) =>
  held({
    observedHead: src("read"),
    migrationSource: src("read"),
    intents: src("read", { data: [] }),
    marker: src("read"),
    ...over,
  });

test("a database that never existed is a normal absence, not damage", () => {
  const summary = summarizeRecovery(held(gone));
  assert.equal(summary.outcome, "complete");
  assert.equal(states(summary).observedHead, "none");
  assert.equal(states(summary).intents, "none");
});

test("a missing head in an existing database is a loss, even with no marker and no source trace", () => {
  const summary = summarizeRecovery(
    dbExists({ observedHead: nothing("missing-head"), migrationSource: nothing("source-missing"), marker: gone.marker })
  );
  assert.equal(summary.outcome, "partial");
  assert.equal(states(summary).observedHead, "missing");
  assert.equal(states(summary).migrationSource, "missing");
  assert.equal(states(summary).marker, "missing", "DB가 있는데 marker가 없는 것도 흔적 불일치");
});

test("a missing migration source alone is a loss", () => {
  const summary = summarizeRecovery(dbExists({ migrationSource: nothing("source-missing") }));
  assert.equal(summary.outcome, "partial");
  assert.equal(states(summary).migrationSource, "missing");
  assert.equal(states(summary).observedHead, "read");
});

test("an existing database with no marker and no head or source at all is not reported as absent", () => {
  const summary = summarizeRecovery(
    held({
      observedHead: nothing("missing-head"),
      migrationSource: nothing("source-missing"),
      intents: src("read", { data: [] }),
      marker: gone.marker,
    })
  );
  assert.notEqual(summary.outcome, "complete");
  assert.deepEqual(
    summary.sources.filter(({ state }) => state === "none").map(({ key }) => key),
    []
  );
});

test("work evidence alone proves the database existed", () => {
  const summary = summarizeRecovery(
    held({
      observedHead: nothing("missing-head"),
      migrationSource: nothing("source-missing"),
      intents: src("read", { data: [{ key: "intent:a" }] }),
      marker: gone.marker,
    })
  );
  assert.equal(summary.outcome, "partial");
  assert.equal(states(summary).intents, "read");
  assert.equal(states(summary).observedHead, "missing");
});

test("a legitimately empty evidence list is read, not absent, and a healthy database is complete", () => {
  const summary = summarizeRecovery(dbExists());
  assert.equal(states(summary).intents, "read");
  assert.equal(summary.outcome, "complete");
});

test("an unreadable evidence list does not prove a database, so it cannot turn a pristine start into a loss", () => {
  const summary = summarizeRecovery(
    held({ ...gone, intents: nothing("denied", "unreadable"), observedHead: nothing("denied", "unreadable") })
  );
  assert.equal(states(summary).marker, "none");
  assert.equal(states(summary).intents, "unreadable");
});

// ---- SAVE-01D4-1/2B: 조립이 멈춘 보류의 다시 열기 안내 ----

const SAFE = /안전|보존|문제없|모두 담겼어요\./;

test("reopen guide: progress that could not be read is a risk, never 'nothing to lose'", () => {
  const risk = { unsaved: false, unconfirmed: false, stamp: "unreadable", unknown: true };
  assert.equal(isRisky(risk), true);
  const { lines, risky } = describeReopen(risk, null);
  assert.equal(risky, true);
  assert.ok(lines[0].startsWith("이 탭의 진행을 읽지 못했어요."));
  assert.ok(lines.includes("복구 파일을 아직 받지 않았어요."));
  assert.ok(!lines.some(line => /진행이 없다|진행은 없어요/.test(line)));
  for (const kind of ["requested", "partial", "failed", "cancelled"])
    assert.doesNotMatch(describeReopen(risk, { kind, stamp: "unreadable" }).lines.join("\n"), SAFE, kind);
});

test("reopen guide: a document that stopped before its session says only what it knows", () => {
  const none = describeReopen({ unsaved: false, unconfirmed: false, stamp: "store:", sessionless: true }, null);
  assert.equal(none.risky, false);
  assert.ok(none.lines.includes("앱이 판을 불러오기 전에 멈춰서, 이 탭에서 새로 둔 진행은 없어요."));
  assert.ok(!none.lines.includes("이 탭에는 저장하지 못한 진행이 없다고 알고 있어요."));
  // 세션 전이라도 저장소가 받은 작업이 남아 있으면 결과 불명으로 말하고 "진행 없음"을 말하지 않는다
  const waiting = describeReopen({ unsaved: false, unconfirmed: true, stamp: "store:a", sessionless: true }, null);
  assert.equal(waiting.risky, true);
  assert.ok(waiting.lines.includes("저장됐는지 알 수 없는 작업이 있어요. 다시 열면 그 결과를 확인할 방법이 없어요."));
  assert.ok(!waiting.lines.some(line => /진행은 없어요|진행이 없다/.test(line)));
});

test("reopen guide: the D3 wording is unchanged when no assembly evidence is given", () => {
  assert.deepEqual(describeReopen({ unsaved: false, unconfirmed: false, stamp: "s" }, null), {
    risky: false,
    lines: [
      "이 탭에는 저장하지 못한 진행이 없다고 알고 있어요.",
      "다시 열면 저장된 판이 열려요. 복구 파일을 불러와 이어서 하는 기능은 아직 없어요.",
    ],
  });
  const changed = describeReopen({ unsaved: true, unconfirmed: false, stamp: "b" }, { kind: "requested", stamp: "a" });
  assert.ok(changed.lines.includes("파일을 받은 뒤 이 탭의 진행이 바뀌었어요. 다시 받아 두세요."));
});
