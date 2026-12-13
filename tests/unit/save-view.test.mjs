// SAVE-01D3: 저장 상태 표시 모델. 우선순위·허용 동작·내부 용어 비노출을 순수 함수로 고정한다(docs/SAVE_01D3_DESIGN.md §2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { allows, describeSave } from "../../js/ui/save-view.js";
import { holdCause } from "../../js/app/save-entry.js";

const idle = { unconfirmed: false, reload: null, revalidating: false, cause: null };
const idb = (status, detail = {}) => describeSave({ kind: "idb", status, detail: { ...idle, ...detail } });
const WRITES = ["retry", "confirm", "takeover", "backup"];
const ALL = ["retry", "confirm", "recheck", "recovery", "backup", "takeover", "reload"];

test("a healthy save shows nothing and offers nothing", () => {
  for (const view of [describeSave({ kind: "legacy", status: "clean" }), idb("clean")]) {
    assert.equal(view.key, "clean");
    assert.equal(view.alert, false);
    assert.deepEqual(view.actions, []);
  }
  assert.equal(idb("dirty").key, "saving", "waiting for a save is not an alert");
  assert.equal(idb("dirty").alert, false);
  assert.equal(idb("clean", { revalidating: true }).key, "saving");
});

test("the localStorage product keeps its wording, actions and two-step takeover", () => {
  const failed = describeSave({ kind: "legacy", status: "failed" });
  assert.equal(failed.label, "저장 안 됨");
  assert.deepEqual(failed.actions, ["retry", "backup"]);
  const conflict = describeSave({ kind: "legacy", status: "conflict" });
  assert.equal(conflict.title, "다른 탭과 저장이 엇갈렸어요");
  assert.deepEqual(conflict.actions, ["backup", "takeover", "reload"]);
  // 상세가 없는 IDB 이전 저장소도 같은 화면이다
  assert.equal(describeSave({ kind: "idb", status: "failed" }).key, "failed");
});

test("every state is distinct and priority follows the activation design", () => {
  const every = {
    mismatch: idb("failed", { reload: "authority", unconfirmed: true, cause: "quota" }),
    reload: idb("failed", { reload: "evidence", unconfirmed: true }),
    unconfirmed: idb("failed", { unconfirmed: true, cause: "quota" }),
    conflict: idb("conflict", { cause: "evidence-full" }),
    "evidence-full": idb("failed", { cause: "evidence-full" }),
    unavailable: idb("failed", { cause: "unavailable" }),
    quota: idb("failed", { cause: "quota" }),
    failed: idb("failed"),
    saving: idb("dirty"),
    clean: idb("clean"),
  };
  for (const [key, view] of Object.entries(every)) assert.equal(view.key, key);
  assert.equal(new Set(Object.values(every).map(view => view.title)).size, Object.keys(every).length, "titles");
});

test("a higher state never offers the writes of a lower one", () => {
  for (const view of [
    idb("failed", { reload: "authority", cause: "quota" }),
    idb("failed", { reload: "evidence", cause: "quota" }),
    describeSave({ hold: "mismatch" }),
    describeSave({ hold: "inaccessible" }),
  ])
    for (const action of ["retry", "confirm", "backup", "takeover"])
      assert.equal(allows(view, action), false, view.key);
  // 결과 불명: 같은 작업의 확인만. 새 저장·일반 백업(진행 판을 저장해 본다)은 없다
  const unconfirmed = idb("failed", { unconfirmed: true, cause: "quota" });
  assert.equal(allows(unconfirmed, "confirm"), true);
  for (const action of ["retry", "backup", "takeover"]) assert.equal(allows(unconfirmed, action), false);
  // 증거 한도: 읽기와 파일뿐. 재시도·정리 없음
  assert.equal(allows(idb("failed", { cause: "evidence-full" }), "retry"), false);
  // 공간 부족은 같은 확정 실패의 재시도를 허용한다
  assert.equal(allows(idb("failed", { cause: "quota" }), "retry"), true);
});

test("IDB never offers the forced takeover; only the LS conflict does", () => {
  for (const view of [
    idb("conflict"),
    idb("failed", { cause: "quota" }),
    idb("failed", { reload: "authority" }),
    describeSave({ hold: "mismatch" }),
  ])
    assert.equal(allows(view, "takeover"), false, view.key);
  assert.equal(allows(describeSave({ kind: "legacy", status: "conflict" }), "takeover"), true);
  assert.deepEqual(idb("conflict").actions, ["recovery", "reload"]);
});

test("a held start offers reading and exporting only", () => {
  for (const hold of ["mismatch", "inaccessible"]) {
    const view = describeSave({ hold });
    assert.equal(view.alert, true);
    assert.equal(allows(view, "recovery"), true);
    for (const action of WRITES) assert.equal(allows(view, action), false);
  }
  assert.equal(allows(describeSave({ hold: "mismatch" }), "reload"), false, "reopening does not settle a mismatch");
});

test("user wording avoids internal storage terms", () => {
  const views = [
    ...["mismatch", "inaccessible"].map(hold => describeSave({ hold })),
    idb("failed", { reload: "authority" }),
    idb("failed", { reload: "evidence" }),
    idb("failed", { unconfirmed: true }),
    idb("conflict"),
    idb("failed", { cause: "evidence-full" }),
    idb("failed", { cause: "unavailable" }),
    idb("failed", { cause: "quota" }),
    idb("failed"),
    idb("dirty"),
  ];
  for (const view of views) {
    const text = [view.title, view.label, view.detail, view.announce].join(" ");
    assert.doesNotMatch(text, /epoch|receipt|intent|authority|head|marker|revision|IndexedDB|IDB|lease/i, view.key);
    for (const action of view.actions) assert.ok(ALL.includes(action));
  }
});

test("the start boundary separates mismatching evidence from unreadable evidence", () => {
  const ev = (marker, database) => ({ marker: { state: marker }, database: { state: database } });
  for (const reason of ["migration-source", "late-legacy", "marker-changed"])
    assert.equal(holdCause(ev("present", "head"), reason), "mismatch");
  assert.equal(holdCause(ev("present", "head"), "startup-read"), "inaccessible");
  for (const [marker, database] of [
    ["present", "absent"],
    ["absent", "head"],
    ["invalid", "head"],
    ["present", "missing-head"],
    ["absent", "partial-head"],
    ["present", "epoch"],
    ["present", "schema"],
  ])
    assert.equal(holdCause(ev(marker, database), "startup-evidence"), "mismatch", `${marker}/${database}`);
  for (const [marker, database] of [
    ["denied", "head"],
    ["present", "denied"],
    ["absent", "blocked"],
    ["absent", "version"],
    ["present", "open-timeout"],
  ])
    assert.equal(holdCause(ev(marker, database), "startup-evidence"), "inaccessible", `${marker}/${database}`);
  for (const reason of ["lock-unavailable", "lock-error", "cancelled"])
    assert.equal(holdCause(ev("absent", "absent"), reason), "inaccessible");
});
