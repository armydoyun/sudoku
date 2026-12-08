// 완료 전환의 writes 계획(설계 2.6 완료 → 진행 삭제): 전환 안에서 읽은 저장소의 지금 값으로 이 판의 완료를 계산하고,
// 한 번에 쓸 값(writes)과 화면에 줄 결과(value)를 돌려준다. 저장을 실행하지 않는다 — 쓰기·재시도·메모리 fallback,
// 대기 중인 완료(pendingFinishes)·winEpoch는 호출자(js/app/session.js의 finishGame·overlayBackup)가 정한다. 화면(DOM)을 모른다.
// preserve=true면 덮어쓸 칸의 읽지 못한 원문을 따로 남긴다(저장소에 쓰는 유일한 부수 효과, 못 남기면 전환을 멈춘다).
// preserve=false(백업 재생)는 원문을 남기지 않으므로 read가 돌려준 값 밖에서는 아무것도 바꾸지 않는다
import { LEVELS } from "../core/difficulty.js";
import { restoreGame } from "../core/game.js";
import { addHistory, historyValue, logsHistory, normalizeHistory, scoreWin, summarizeAttempt } from "../core/ledger.js";
import { normalizeCourse } from "../core/course.js";
import { normalizeRecords } from "../core/records.js";
import { exampleId, normalizeSkills, recordPractice, skillsValue } from "../core/skills.js";
import { ATTEMPTS_KEEP, addAttempt, ensureAttempt, normalizeAttempts } from "./attempt.js";
import { linkHash } from "./links.js";
import { libraryValue } from "./persistence.js";
import { KEYS } from "./storage.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("./storage.js").ReadResult} ReadResult */
/** @typedef {ReturnType<typeof import("./practice-slots.js").createPracticeSlots>} PracticeSlots */
/** @typedef {ReturnType<typeof import("./persistence.js").createPersistence>} Persistence */
/** @typedef {ReturnType<typeof scoreWin>} FinishScore */

/**
 * 이 계획을 세우는 그 순간의 값. 호출자가 계획을 세울 때마다(전환을 다시 시도할 때도) 새로 평가해 넘긴다.
 * 오늘 날짜만은 함수로 받아, 03C 이전의 main이 scoreWin을 부르던 그 자리(기록을 계산하는 순간)에서 한 번 평가한다
 * @typedef {object} FinishFacts
 * @property {boolean} preserve false면 읽지 못한 원문을 남기지 않는다(백업 재생)
 * @property {number} completedAt 처음 끝낸 시각(다시 저장·백업 재생에서도 처음 시각)
 * @property {() => string} today 오늘 날짜(js/app/daily-date.js todayKey). 계획마다 기록을 계산할 때 한 번 부른다. 미래 일일은 세지 않는다
 * @property {boolean} stored 이 판 객체의 시도가 저장소에 들어간 적이 있는가(최근 ID에서 밀려난 낡은 탭을 알아본다)
 * @property {boolean | undefined} direct 연습을 목표 해법으로 끝냈는가(화면이 알려 준 값, 모르면 undefined)
 */

/**
 * 한 저장 세션의 슬롯·보관함 정책 위에서 완료 계획을 세운다
 * @param {{
 *   slots: Pick<PracticeSlots, "slotKey" | "lessonOf" | "keepSlotText" | "markPracticed">,
 *   parseLibrary: Persistence["parseLibrary"],
 * }} policy
 */
export const createCompletion = ({ slots, parseLibrary }) => {
  const { slotKey, lessonOf, keepSlotText, markPracticed } = slots;

  /**
   * 끝낸 판의 완료 전환을 계획한다: 같은 풀이 시도를 이미 기록했으면(duplicate) 다시 세지 않고, 이 시도의 판만 지운다
   * @param {Game} g @param {number | null} stage 코스 퍼즐 단계
   * @param {(key: string) => ReadResult} read 전환 안의 읽기(session은 readIn으로 감싼다) 또는 백업 데이터의 읽기
   * @param {FinishFacts} facts
   * @returns {{ writes: Record<string, unknown>, value: { score: FinishScore, lib: import("./persistence.js").ParsedLibrary | null, skills: ReturnType<typeof normalizeSkills> | null } }}
   */
  const planFinish = (g, stage, read, { preserve, completedAt, today, stored, direct }) => {
    const id = g.attemptId ?? "";
    const key = linkHash(g);
    const done = normalizeAttempts(read(KEYS.attempts).value);
    const slot = read(slotKey(g));
    const there = restoreGame(slot.value, LEVELS);
    const ownsSlot = Boolean(there && ensureAttempt(there, slot.value).attemptId === id);
    const lib = g.practice ? null : parseLibrary(read(KEYS.library).value, new Set(done), preserve);
    const ownsArchive = lib?.games.get(key)?.attemptId === id;
    // 최근 ID에서 빠진 뒤 남아 있던 탭도 다시 집계하지 않는다. 저장이 한 번도 안 된 판은 완료를 시도할 수 있다.
    const expired = stored && done.length >= ATTEMPTS_KEEP && !ownsSlot && !ownsArchive;
    const now = {
      records: normalizeRecords(read(KEYS.records).value, LEVELS),
      course: normalizeCourse(read(KEYS.course).value),
      done,
    };
    const score = scoreWin(g, stage, now, { expired, today: today() });
    /** @type {Record<string, unknown>} */
    const writes = {};
    if (!score.duplicate) writes[KEYS.attempts] = addAttempt(done, id);
    if (score.win) writes[KEYS.records] = score.records;
    if (score.course !== now.course) writes[KEYS.course] = score.course;
    // 완료 이력(설계 §6-1): 새로 센 완료만, 기록·끝낸 시도 ID·진행 삭제와 같은 전환에 적는다. 해법 연습은 학습 기록이라 제외
    if (logsHistory(g, score))
      writes[KEYS.history] = historyValue(
        addHistory(normalizeHistory(read(KEYS.history).value), summarizeAttempt(g, key, completedAt))
      );
    // 이 시도의 판만 지운다(그 칸에 다른 탭이 다른 판을 넣었으면 그대로 둔다)
    if (lessonOf(g) >= 0) {
      // 따라 하며 배우기 단계: 그 단계의 판만 지우고(이 시도의 판이면), 일반 연습 칸에는 "끝냈다" 표시만 더한다(그 칸의 판은 그대로)
      if (ownsSlot || (!score.duplicate && !there)) {
        if (preserve) keepSlotText(slotKey(g), slot);
        if (slot.text !== null) writes[slotKey(g)] = null;
      }
      if (!score.duplicate) markPracticed(read, writes, /** @type {string} */ (g.practice), preserve);
    } else if (g.practice) {
      if (there && !ownsSlot && !score.duplicate)
        writes[slotKey(g)] = { .../** @type {object} */ (slot.value), practiced: true };
      else if (ownsSlot || !score.duplicate) {
        if (preserve) keepSlotText(slotKey(g), slot);
        writes[slotKey(g)] = { next: (g.seed + 1) >>> 0, practiced: true };
      }
    } else {
      if (ownsSlot) writes[KEYS.current] = null;
      if (lib && ownsArchive) {
        lib.games.delete(key);
        writes[KEYS.library] = libraryValue(lib.games, lib.keep);
      }
    }
    // 해법 학습 요약(§7-2): 같은 시도는 한 번만 센다(duplicate). 힌트 없이 목표 해법으로 끝냈으면 독립 성공
    let nextSkills = null;
    if (g.practice && !score.duplicate) {
      nextSkills = recordPractice(normalizeSkills(read(KEYS.skills).value), {
        technique: g.practice,
        example: exampleId(g.practice, g.puzzle, g.practiceCandidates),
        independent: g.hints === 0 && direct !== false,
        at: completedAt,
      });
      writes[KEYS.skills] = skillsValue(nextSkills);
    }
    return { writes, value: { score, lib, skills: nextSkills } };
  };

  return { planFinish };
};
