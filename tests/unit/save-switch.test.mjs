// SAVE-01D3-R4: 전환 순서·결과 분류. 실제 IDB 없이 호출 순서와 각 경계의 판단을 고정한다(실제 전환은 browser/save-switch).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  captureSwitchSource,
  migrationFileName,
  runSwitch,
  sourceUnchanged,
  switchReadiness,
} from "../../js/app/save-switch.js";
import { describeBlocked, describeSwitchResult, SWITCH_NOTES } from "../../js/ui/save-switch.js";

/** Storage 대용: 키 목록과 값을 그대로 돌려준다 */
const fakeArea = initial => {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, text) => map.set(key, text),
    removeItem: key => map.delete(key),
  };
};
const RAW = { "sudoku.current": '{"a":1}', "sudoku.records": '{"b":2}' };

const ready = { ok: true };
const input = (area, over = {}) => {
  const calls = [];
  const captured = captureSwitchSource(area);
  assert.ok(captured.ok);
  return {
    calls,
    args: {
      area,
      locks: {},
      tab: "t",
      signal: undefined,
      source: captured,
      seal: () => (calls.push("seal"), ready),
      releaseLease: async () => void calls.push("release"),
      migrate: async options => (calls.push("migrate"), { kind: "migrated", epoch: "e1", options }),
      start: async () => (
        calls.push("start"),
        { kind: "idb", store: { display: { epoch: "e1" } }, close: async () => void calls.push("close-idb") }
      ),
      ...over,
    },
  };
};

test("the migration source is the exact raw copy and has its own format and file name", () => {
  const area = fakeArea(RAW);
  const made = captureSwitchSource(area);
  assert.ok(made.ok);
  assert.deepEqual(JSON.parse(made.text), { format: 1, raw: RAW });
  assert.equal(sourceUnchanged(area, made.raw), true);
  assert.match(migrationFileName("2026-12-14T01:02:03.000Z"), /^sudoku-migration-source-2026-12-14\.json$/);
  assert.doesNotMatch(migrationFileName("2026-12-14T01:02:03.000Z"), /backup|recovery/);
  // 값이 바뀌거나 키가 늘거나 줄면 같지 않다
  area.setItem("sudoku.current", '{"a":2}');
  assert.equal(sourceUnchanged(area, made.raw), false);
  area.setItem("sudoku.current", RAW["sudoku.current"]);
  area.setItem("sudoku.library", "[]");
  assert.equal(sourceUnchanged(area, made.raw), false);
  area.removeItem("sudoku.library");
  area.removeItem("sudoku.records");
  assert.equal(sourceUnchanged(area, made.raw), false);
  // 읽지 못하면 같다고 하지 않는다
  assert.equal(
    sourceUnchanged(
      {
        get length() {
          throw new Error("denied");
        },
      },
      made.raw
    ),
    false
  );
  assert.deepEqual(
    captureSwitchSource({
      get length() {
        throw new Error("denied");
      },
    }),
    { ok: false }
  );
});

test("readiness blocks on anything unsaved, unconfirmed, saving or in conflict and never synthesizes success", () => {
  const session = risk => ({ reopenRisk: () => ({ unsaved: false, unconfirmed: false, ...risk }) });
  const store = (status = "clean", waitingIds = []) => ({ status, waitingIds });
  assert.deepEqual(switchReadiness({ store: store(), session: session({}) }), ready);
  assert.equal(switchReadiness({ store: store(), session: session({ unsaved: true }) }).reason, "unsaved");
  assert.equal(switchReadiness({ store: store("failed"), session: session({}) }).reason, "unsaved");
  assert.equal(
    switchReadiness({ store: store(), session: session({ unsaved: true, unconfirmed: true }) }).reason,
    "unconfirmed"
  );
  assert.equal(switchReadiness({ store: store("conflict"), session: session({}) }).reason, "conflict");
  assert.equal(switchReadiness({ store: store("dirty"), session: session({}) }).reason, "saving");
  assert.equal(switchReadiness({ store: store("clean", ["sudoku.current"]), session: session({}) }).reason, "saving");
});

test("a changed source or an unsettled session stops before anything is closed", async () => {
  const area = fakeArea(RAW);
  const a = input(area);
  area.setItem("sudoku.records", '{"b":3}');
  assert.deepEqual(await runSwitch(a.args), { kind: "blocked", reason: "source-changed" });
  assert.deepEqual(a.calls, [], "원본이 달라지면 세션도 닫지 않는다");

  const b = input(fakeArea(RAW), { seal: () => ({ ok: false, reason: "unsaved" }) });
  assert.deepEqual(await runSwitch(b.args), { kind: "blocked", reason: "unsaved" });
  assert.deepEqual(b.calls, [], "정산되지 않았으면 lease도 반납하지 않는다");
});

test("success needs the real start decision: seal, release, migrate, then start in that order", async () => {
  const { args, calls } = input(fakeArea(RAW));
  const result = await runSwitch(args);
  assert.deepEqual(result, { kind: "switched", epoch: "e1" });
  assert.deepEqual(calls, ["seal", "release", "migrate", "start", "close-idb"]);
});

test("success needs the same epoch that this migrate call created, never merely any IDB decision", async () => {
  for (const epoch of ["other-epoch", undefined, null]) {
    const calls = [];
    const { args } = input(fakeArea(RAW), {
      start: async () => ({
        kind: "idb",
        store: { display: { epoch } },
        close: async () => void calls.push("close"),
      }),
    });
    const result = await runSwitch(args);
    assert.deepEqual(result, { kind: "hold", stage: "after-init", reason: "epoch-mismatch" }, String(epoch));
    assert.deepEqual(calls, ["close"], "연결은 닫고 아무것도 되살리지 않는다");
  }
  // 증거를 읽지 못하면 같다고 보지 않는다
  const unreadable = input(fakeArea(RAW), {
    start: async () => ({
      kind: "idb",
      store: {
        get display() {
          throw new Error("unreadable");
        },
      },
      close: async () => {},
    }),
  });
  assert.equal((await runSwitch(unreadable.args)).reason, "epoch-mismatch");
  // 같은 epoch만 성공이다
  const same = input(fakeArea(RAW), { migrate: async () => ({ kind: "migrated", epoch: "same" }) });
  same.args.start = async () => ({ kind: "idb", store: { display: { epoch: "same" } }, close: async () => {} });
  assert.deepEqual(await runSwitch(same.args), { kind: "switched", epoch: "same" });
});

test("the migrate call receives the confirmed exact copy and no other confirmation", async () => {
  let seen;
  const { args } = input(fakeArea(RAW), {
    migrate: async options => ((seen = options), { kind: "migrated", epoch: "e2" }),
  });
  await runSwitch(args);
  assert.equal(seen.confirmed, true);
  assert.equal(seen.backup, args.source.text);
  assert.equal(seen.area, args.area);
});

test("a migrated return that the start decision does not confirm is a read-only hold, never success or a fallback", async () => {
  for (const seen of [
    { kind: "hold", reason: "marker-changed", cause: "mismatch" },
    { kind: "legacy", close: async () => {} },
  ]) {
    const { args, calls } = input(fakeArea(RAW), { start: async () => (calls.push("start"), seen) });
    const result = await runSwitch(args);
    assert.equal(result.kind, "hold");
    assert.equal(result.stage, "after-init");
    assert.ok(!calls.includes("resume"));
  }
});

test("failures before initialization re-observe, and only a legacy observation may resume", async () => {
  for (const reason of [
    "legacy-active",
    "source-changed",
    "existing-evidence",
    "lock-unavailable",
    "lock",
    "inspect",
    "source",
  ]) {
    let closed = 0;
    const { args } = input(fakeArea(RAW), {
      migrate: async () => ({ kind: "hold", reason }),
      start: async () => ({ kind: "legacy", close: () => void closed++ }),
    });
    const result = await runSwitch(args);
    assert.equal(result.kind, "resume", reason);
    assert.equal(result.reason, reason);
    result.close();
    assert.equal(closed, 1);
  }
  // 새 관측이 옛 방식 후보가 아니면 되살리지 않는다
  const other = input(fakeArea(RAW), {
    migrate: async () => ({ kind: "hold", reason: "existing-evidence" }),
    start: async () => ({ kind: "idb", close: async () => {} }),
  });
  assert.equal((await runSwitch(other.args)).kind, "other-switched");
  const held = input(fakeArea(RAW), {
    migrate: async () => ({ kind: "hold", reason: "existing-evidence" }),
    start: async () => ({ kind: "hold", reason: "startup-evidence", cause: "mismatch" }),
  });
  assert.deepEqual(await runSwitch(held.args), {
    kind: "hold",
    stage: "before-init",
    reason: "startup-evidence",
    cause: "mismatch",
  });
});

test("failures at or after initialization never resume and never start a new observation", async () => {
  for (const reason of ["initialize", "verify", "marker", "something-new"]) {
    const { args, calls } = input(fakeArea(RAW), {
      migrate: async () => ({ kind: "hold", reason, cause: "marker-mismatch" }),
    });
    const result = await runSwitch(args);
    assert.deepEqual(result, { kind: "hold", stage: "after-init", reason, cause: "marker-mismatch" }, reason);
    assert.ok(!calls.includes("start"), "초기화 이후에는 새 시작 관측으로 옛 방식을 되살릴 길을 열지 않는다");
  }
  // migrate가 던져도 같다
  const { args } = input(fakeArea(RAW), {
    migrate: async () => {
      throw new Error("boom");
    },
  });
  assert.deepEqual(await runSwitch(args), { kind: "hold", stage: "after-init", reason: "migrate-threw" });
});

test("a lease that cannot be released still ends in a pre-initialization stop, not a closed session left half-way", async () => {
  const { args, calls } = input(fakeArea(RAW), {
    releaseLease: async () => {
      throw new Error("lease");
    },
    migrate: async () => (calls.push("migrate"), { kind: "hold", reason: "legacy-active" }),
    start: async () => ({ kind: "legacy", close: () => {} }),
  });
  assert.equal((await runSwitch(args)).kind, "resume");
});

test("texts never call an unverified switch a success and always name the read-only hold", () => {
  assert.match(describeSwitchResult({ kind: "switched", epoch: "e" }).lines[0], /^저장 방식을 바꿨어요\./);
  for (const stage of ["before-init", "after-init"]) {
    const { lines, recovery } = describeSwitchResult({ kind: "hold", stage, reason: "x" });
    assert.equal(recovery, true);
    assert.doesNotMatch(lines.join(" "), /저장 방식을 바꿨어요|성공|안전/);
    assert.match(lines.join(" "), /읽기 전용/);
    assert.match(lines.join(" "), /지우거나|자동으로/);
  }
  // 초기화 이후의 멈춤은 일반 다시 열기를 내지 않고, 새로 열면 어떻게 시작될지 앱이 정하지 못한다고 말한다
  for (const reason of ["initialize", "verify", "marker", "epoch-mismatch", "migrate-threw"]) {
    const after = describeSwitchResult({ kind: "hold", stage: "after-init", reason });
    assert.equal(after.reopen, false, reason);
    assert.equal(after.recovery, true);
    assert.match(after.lines.join(" "), /앱이 막을 수 없어요/);
    assert.doesNotMatch(after.lines.join(" "), /저장 방식을 바꿨어요|성공/);
  }
  assert.notEqual(
    describeSwitchResult({ kind: "hold", stage: "after-init", reason: "initialize" }).lines[0],
    describeSwitchResult({ kind: "hold", stage: "after-init", reason: "marker" }).lines[0]
  );
  for (const result of [
    { kind: "switched", epoch: "e" },
    { kind: "resume", reason: "legacy-active", close() {} },
    { kind: "other-switched", reason: "x" },
    { kind: "hold", stage: "before-init", reason: "x" },
  ])
    assert.equal(describeSwitchResult(result).reopen, true, result.kind);
  const resumed = describeSwitchResult({ kind: "resume", reason: "legacy-active", close() {} });
  assert.match(resumed.lines.join(" "), /다른 Sudoku 창/);
  assert.match(resumed.lines.join(" "), /바뀌지 않았어요/);
  assert.match(describeBlocked("source-changed"), /새 원본 파일/);
  assert.match(describeBlocked("unsaved"), /아직 아무것도 바꾸지 않았어요/);
});

test("the guidance names other windows, installed apps, old downloads, data deletion and the limit of what the app can know", () => {
  const text = SWITCH_NOTES.join("\n");
  for (const word of [
    "다른 Sudoku 탭",
    "설치한 앱",
    "HTML 파일",
    "브라우저 데이터를 지우면",
    "호환되지 않아요",
    "알 수 없어요",
    "취소하면",
  ])
    assert.ok(text.includes(word), word);
  assert.doesNotMatch(text, /epoch|marker|lease|intent|receipt/);
});

test("R2: a stop while writing G is a before-init step whose observation decides — G left behind holds, never other data", async () => {
  const area = fakeArea(RAW);
  for (const [seen, kind] of [
    [{ kind: "hold", reason: "startup-evidence", cause: "mismatch" }, "hold"],
    [{ kind: "legacy", close: () => {} }, "resume"],
  ]) {
    const { args, calls } = input(area, {
      migrate: async () => (calls.push("migrate"), { kind: "hold", reason: "guard", cause: "quota" }),
      start: async () => (calls.push("start"), seen),
    });
    const result = await runSwitch(args);
    assert.equal(result.kind, kind);
    assert.deepEqual(calls, ["seal", "release", "migrate", "start"], "새 시작 관측만 한다(자동 재시도·G 삭제 0)");
    if (result.kind !== "hold") continue;
    assert.deepEqual(result, {
      kind: "hold",
      stage: "before-init",
      reason: "startup-evidence",
      cause: "mismatch",
      step: "guard",
    });
    const { lines, recovery } = describeSwitchResult(result);
    assert.equal(recovery, true);
    assert.match(lines.join(" "), /읽기 전용/);
    assert.match(lines.join(" "), /자동으로 지우거나 다시 시도하지 않아요/);
    assert.doesNotMatch(lines.join(" "), /다른 저장 자료|저장 방식을 바꿨어요|성공/);
  }
});
