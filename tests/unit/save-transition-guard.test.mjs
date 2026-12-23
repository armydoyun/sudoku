// SAVE-01D4-R2: 전환 증거 G의 키 경계와 판독. 실제 시작·전환 경계는 브라우저 시험(save-d4-faults, save-migration)이 맡는다.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isBackupKey } from "../../js/core/backup.js";
import { gameKey, INTENT } from "../../js/app/save-head.js";
import { KEYS } from "../../js/app/storage.js";
import {
  judgeTransition,
  observeTransition,
  readTransition,
  SAVE_MARKER,
  SAVE_TRANSITION,
} from "../../js/app/save-startup.js";

test("G는 게임·백업·rev·journal·marker·intent 키와 겹치지 않는 예약 키다", () => {
  assert.notEqual(SAVE_TRANSITION, SAVE_MARKER);
  assert.equal(isBackupKey(SAVE_TRANSITION), false, "백업 내보내기·가져오기·복원이 쓰거나 지우지 않는다");
  assert.equal(gameKey(SAVE_TRANSITION), false, "저장 세션·전환 원본·격리(quarantine) 대상이 아니다");
  assert.equal(Object.values(KEYS).includes(SAVE_TRANSITION), false);
  assert.equal(SAVE_TRANSITION.startsWith(INTENT), false);
});

test("G 판독: 정확히 format 1과 epoch 두 필드만 present, 그 밖은 invalid, 거부는 부재가 아니다", () => {
  assert.deepEqual(judgeTransition(null), { state: "absent" });
  assert.deepEqual(judgeTransition('{"format":1,"epoch":"e1"}'), { state: "present", epoch: "e1" });
  for (const text of [
    "",
    "null",
    "{}",
    '{"format":2,"epoch":"e1"}',
    '{"format":1,"epoch":""}',
    '{"format":1,"epoch":"e","x":1}',
    "broken",
  ])
    assert.deepEqual(judgeTransition(text), { state: "invalid" }, JSON.stringify(text));
  const denied = {
    getItem() {
      throw new DOMException("injected", "SecurityError");
    },
  };
  assert.deepEqual(observeTransition(denied), { text: null, reading: { state: "denied" } });
  assert.deepEqual(readTransition(null), { state: "denied" });
  // marker 읽기와 독립: 같은 저장소에서 G만 거부될 수 있다
  const onlyG = {
    getItem(key) {
      if (key === SAVE_TRANSITION) throw new DOMException("injected", "SecurityError");
      return null;
    },
  };
  assert.deepEqual(readTransition(onlyG), { state: "denied" });
  const text = '{"format":1,"epoch":"keep"}';
  assert.deepEqual(observeTransition({ getItem: key => (key === SAVE_TRANSITION ? text : null) }), {
    text,
    reading: { state: "present", epoch: "keep" },
  });
});
