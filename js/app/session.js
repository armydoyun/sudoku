// 저장 세션: 이 탭이 저장소(js/app/store.js)와 맞춰 두는 상태의 단일 소유자.
// 현재 칸의 판(saved)·보관함(library)·저장을 기다리는 연습 판(pendingPractice)·저장된 시도(storedAttempts)·지운 판(discarded)·
// 다시 열기 직전(leaving)·끝내지 못한 완료(pendingFinishes)·끝낸 판 수(winEpoch)·연습을 끝낸 방식(outcome)과,
// 저장소 값의 최신 projection(설정·기록·코스·skills·퀴즈)을 여기서만 바꾼다. 밖에는 이름 있는 읽기와 작업 단위 메서드만 낸다 —
// 내부 Map/WeakSet·변수를 넘기지 않고, 범용 setter를 두지 않는다.
// 읽기·보관함 codec(persistence)·학습 칸(practice-slots)·완료 계획(completion)은 앞 단계의 모듈을 그대로 쓴다.
// 화면(DOM)을 모른다: 화면 상태(game.current)·만드는 판의 표시(generation)·알림·다시 그리기는 호출자(main)가 인자·콜백으로 넘긴다
import { LEVELS } from "../core/difficulty.js";
import { hasProgress, practiceScene, restartGame, restoreGame, serializeGame, worthKeeping } from "../core/game.js";
import { abandonRecords, scoreWin } from "../core/ledger.js";
import { normalizeCourse } from "../core/course.js";
import { normalizeRecords } from "../core/records.js";
import { normalizeSkills } from "../core/skills.js";
import { normalizeSession } from "../core/quiz-session.js";
import { TUTORIAL, lessonExample } from "../core/tutorial.js";
import { newAttemptId, normalizeAttempts } from "./attempt.js";
import { preserveLegacySaves } from "./backup.js";
import { todayKey } from "./daily-date.js";
import { linkHash } from "./links.js";
import { isFinished, libraryValue } from "./persistence.js";
import { normalizeSettings } from "./settings.js";
import { KEYS, parseStored } from "./storage.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("./idb-store.js").SessionStore} Store */
/** @typedef {import("./storage.js").ReadResult} ReadResult */
/** @typedef {ReturnType<typeof import("./persistence.js").createPersistence>} Persistence */
/** @typedef {ReturnType<typeof import("./practice-slots.js").createPracticeSlots>} PracticeSlots */
/** @typedef {ReturnType<typeof import("./completion.js").createCompletion>} Completion */
/** @typedef {ReturnType<typeof normalizeSettings>} Settings */
/** @typedef {ReturnType<typeof normalizeSession>} QuizSession */
/** @typedef {ReturnType<typeof scoreWin>} FinishScore */
/** 판을 여는 전환이 아직 쓸모 있는가(만들던 판·메뉴로 바뀌면 false). 전환 안과 끝난 뒤에 한 번씩 묻는다 @typedef {() => boolean} Live */

/**
 * 다른 탭의 변경을 읽은 뒤 화면이 할 일(main이 연결한다)
 * @typedef {object} TabView
 * @property {() => Game | null} playing 지금 화면의 판(game.current — 현재 칸의 판과 같다고 가정하지 않는다)
 * @property {() => void} settingsChanged 설정을 새로 읽은 직후(색·키패드·판 다시 그리기)
 * @property {() => void} refreshed 모두 읽은 뒤(홈·달력 다시 그리기)
 */

/** 플레이·편집·보관한 때를 판에 적는다(보관함 정렬용, 해법 연습은 보관함이 없다). 목록을 보는 것은 적지 않는다 @param {Game} g */
export const stampPlayed = g => {
  if (!g.practice) g.lastPlayedAt = Date.now();
};

/**
 * 저장 세션을 연다. 저널 복구(store.previewRecovery·남은 저널 쓰기)는 호출자가 먼저 한다.
 * 시작 시 읽는 순서(설정 → 기록 → 예전 판 보존 → 현재 칸 → 보관함 → 읽지 못한 현재 판 보관 → 코스 → skills → 퀴즈)는 그대로다
 * @param {{ store: Store, persistence: Persistence, slots: PracticeSlots, completion: Completion }} deps
 */
export const createSession = ({ store, persistence, slots, completion }) => {
  const { loadKept, readIn, restoreStored, finishedAttempts, parseLibrary } = persistence;
  const { originOf, setOrigin, lessonOf, slotKey, slotValue, keepSlotText } = slots;
  /** @param {import("./store.js").Revision | undefined} revision */
  const currentResult = revision => !revision || store.revision().n === revision.n;

  /** 다시 열기 직전: 더 쓰지 않는다(창을 닫을 때의 저장이 방금 바꾼 저장을 덮지 않게) */
  let leaving = false;
  /**
   * 닫힌(leave 뒤) IDB 세션의 쓰기 접수 경계. 새 전환은 의도 기록(prepare)부터 남기므로 계획이 비어 있어도 쓰기가 된다 —
   * 접수 자체를 거절한다("failed": 기다리던 작업은 저장됐다고 처리되지 않고 그대로 남는다). 이미 접수된 전환의 정산은 막지 않는다.
   * 옛 저장소(LS)는 빈 계획이 아무것도 쓰지 않아 기존 동작 그대로다
   * @param {import("./store.js").Transaction} transact
   * @returns {import("./store.js").Transaction}
   */
  const gated = transact =>
    store.kind === "idb"
      ? (plan, settle) => (leaving ? Promise.resolve({ result: "failed", value: null }) : transact(plan, settle))
      : transact;

  /**
   * IDB applies the local transition before the next queued write gets its guard basis.
   * Legacy keeps its existing transaction and failure fallback contract.
   * @template T
   * @param {import("./store.js").Plan<T>} plan
   * @param {(value: T | null) => boolean} apply
   */
  const transition = async (plan, apply) => {
    if (store.kind === "idb") return gated(store.transaction)(plan, apply);
    const out = await store.transaction(plan);
    return out.result === "ok" && !apply(out.value) ? { ...out, value: null } : out;
  };

  // ---- 시작 시 읽기 ----
  let settings = normalizeSettings(loadKept(KEYS.settings));
  let records = normalizeRecords(loadKept(KEYS.records), LEVELS);
  void preserveLegacySaves(store);

  const startDone = finishedAttempts();
  const storedCurrent = loadKept(KEYS.current);
  const restoredCurrent = restoreStored(storedCurrent, KEYS.current);
  /** 현재 칸의 판(이어서 하기). 이미 끝낸 시도면 잇지 않는다 @type {Game | null} */
  let saved = restoredCurrent && !isFinished(startDone, restoredCurrent) ? restoredCurrent : null;
  let library = parseLibrary(loadKept(KEYS.library), startDone).games;
  // 읽지 못한 진행 중인 판은 보관함 원소로 옮겨 두어, 새 판이 현재 칸을 덮어써도 사라지지 않게 한다
  if (storedCurrent !== null && !restoredCurrent)
    void transition(
      read => {
        const current = readIn(read, KEYS.current);
        if (current.text !== JSON.stringify(storedCurrent)) return null;
        const lib = parseLibrary(readIn(read, KEYS.library).value, finishedAttempts());
        if (lib.keep.some(raw => JSON.stringify(raw) === current.text)) return null;
        lib.keep.push(storedCurrent);
        return { writes: { [KEYS.library]: libraryValue(lib.games, lib.keep) }, value: lib };
      },
      value => {
        if (value) library = value.games;
        return true;
      }
    );

  /** 단계별 코스: 끝낸 퍼즐 단계(해법 연습 단계는 연습 진행으로 센다) */
  let course = normalizeCourse(loadKept(KEYS.course));
  /** 해법별 학습 요약(독립 성공 등, 설계 §7-2). "연습함"(practiced)과 따로 쌓는다 */
  let skills = normalizeSkills(loadKept(KEYS.skills));
  /** 풀던 해법 퀴즈 한 라운드(설계 §7-5). 없으면 null */
  let quiz = normalizeSession(loadKept(KEYS.quiz));

  // ---- 이 탭만 아는 저장 상태 ----
  /** 연습을 끝낸 방식(화면이 알려 준다): direct = 목표 해법으로 끝냈다. 완료 계획이 읽는다 @type {WeakMap<Game, { direct: boolean }>} */
  const outcomeOf = new WeakMap();
  /** 저장을 기다리는 연습·단계 판. 다른 칸을 열어도 실패한 판은 백업과 다시 저장에 남긴다. @type {Map<string, Game>} */
  const pendingPractice = new Map();
  /** IDB 연습 칸에 마지막으로 정산된 Game. 저장 대기가 끝나도 명시적 전환까지 기억한다. @type {Map<string, Game>} */
  const settledPractice = new Map();
  /** 저장소에 들어간 시도는 완료 시 현재 칸이나 보관함에서 같은 ID를 확인할 수 있다. @type {WeakSet<Game>} */
  const storedAttempts = new WeakSet();
  /** 지운 판: 화면을 떠나며 저장하는 길이 되살리지 않게 한다(삭제 후 메뉴) @type {WeakSet<Game>} */
  const discarded = new WeakSet();
  /** IDB 칸에서 교체된 Game은 명시적으로 다시 열기 전까지 저장 콜백의 대상이 아니다. @type {WeakSet<Game>} */
  const superseded = new WeakSet();
  /** 이 탭이 끝낸 판 수: 저장 거절로 미뤄진 연속 끊기가 그 뒤에 기록한 완료를 지우지 않게 한다 */
  let winEpoch = 0;
  /** 저장하지 못한 완료(시도 ID별): 다시 저장이 끝내고, 그 전에는 백업이 재생한다 @type {Map<string, {game: Game, stage: number | null, completedAt: number}>} */
  const pendingFinishes = new Map();

  // ---- 판 저장(D1) ----

  /** @param {Game} g @param {import("./store.js").Transaction} [transact] */
  const saveSlot = async (g, transact = store.transaction) => {
    const key = slotKey(g);
    const direct = transact === store.transaction;
    let skipped = false;
    const { result, value, recovered } = await gated(transact)(
      () => {
        if (leaving) skipped = true;
        if (leaving || (g.practice ? pendingPractice.get(key) !== g : saved !== g)) return null;
        return { writes: { [key]: slotValue(g) }, guard: [key], value: true };
      },
      direct
        ? value => {
            if (value) {
              storedAttempts.add(g);
              if (g.practice && store.kind === "idb") settledPractice.set(key, g);
            }
            return true;
          }
        : undefined
    );
    if (
      result === "ok" &&
      (value || (recovered && restoreGame(store.read(key).value, LEVELS)?.attemptId === g.attemptId))
    )
      storedAttempts.add(g);
    // 접수된 뒤 닫혀서 계획이 건너뛴 저장은 저장된 것이 아니다 — 기다리는 작업으로 남겨 복구 자료가 그 진행을 계속 담게 한다
    if (store.kind === "idb" && result === "ok" && skipped && !value && !recovered) return "failed";
    return result;
  };

  /**
   * 판이 바뀔 때마다 그 판의 칸에 쓴다. 다른 탭이 그 칸을 바꿨으면 덮어쓰지 않고 충돌로 멈춘다(guard).
   * 저장소가 거절하면 메모리의 판은 그대로이고, 다음 수나 "다시 저장"에서 다시 쓴다
   * @param {Game} g
   */
  const persistGame = g => {
    if (leaving || discarded.has(g) || superseded.has(g)) return;
    const key = slotKey(g);
    if (g.practice) pendingPractice.set(key, g);
    else saved = g;
    void store
      .keepAsync(key, transact => saveSlot(g, transact))
      .then(result => {
        if (result === "ok" && !store.pending(key) && pendingPractice.get(key) === g) pendingPractice.delete(key);
      });
  };

  /** 그 칸에서 저장을 기다리는 연습·단계 판(저장소가 그 칸을 기다리고 있을 때만) @param {string} key */
  const waitingPractice = key => (store.pending(key) ? (pendingPractice.get(key) ?? null) : null);

  /** 설정을 바꾸고 저장한다(마지막에 바꾼 것이 남는다 — 다시 저장은 그때의 설정을 쓴다) @param {Settings} next */
  const saveSettings = next => {
    settings = next;
    if (leaving) return; // 다시 열기 직전에 닫은 세션은 쓰기를 새로 시작하지 않는다(빈 계획도 기록을 남긴다)
    void store.keepAsync(KEYS.settings, async transact => {
      const out = await gated(transact)(() =>
        leaving ? null : { writes: { [KEYS.settings]: settings }, value: null }
      );
      return out.result;
    });
  };

  /**
   * 퀴즈 라운드를 저장한다(마지막에 바꾼 것이 남는다). 답한 문제의 판정·보기가 그대로 저장되어 새로고침해도 다시 채점하지 않는다
   * @param {QuizSession} next
   */
  const saveQuiz = next => {
    quiz = next;
    if (leaving) return;
    void store.keepAsync(KEYS.quiz, async transact => {
      const out = await gated(transact)(() => (leaving ? null : { writes: { [KEYS.quiz]: quiz }, value: null }));
      return out.result;
    });
  };

  // ---- 판을 여는 전환(D2) ----

  /**
   * 판을 현재 칸에 넣는 전환(설계 2.6 현재 → 보관함 → 새 판): 저장소의 지금 값을 읽어, 현재 칸의 다른 판(다른 탭이 넣은 판 포함)과
   * 이 탭이 저장하지 못한 판을 보관함에 넣고, 보관함의 이 판은 빼고, 이 판을 현재 칸에 쓴다 — 한 번에(저널) 쓴다.
   * 저장소에 같은 판이 있으면 그것(더 최근)을 연다. 이 탭이 저장하지 못한 그 판이거나 force(이 탭으로 계속)면 이 탭의 판.
   * 쓰지 못했을 때: 보관할 진행이 있었으면 열지 않는다(저장소는 그대로). 지킬 것이 없으면(막힌 저장소 · 진행 없는 판) S04 이전처럼
   * 메모리로 열고, 저장은 실패로 남아 다시 저장을 기다린다
   * @param {Game} g @param {Live} wanted @param {boolean} force
   * @returns {Promise<Game | null>} 연 판(열지 않으면 null)
   */
  const activatePuzzle = async (g, wanted, force) => {
    const key = linkHash(g);
    const previous = saved;
    let plannedProgress = "";
    const { result, value } = await transition(
      read => {
        if (leaving || !wanted() || (!force && store.status === "conflict")) return null;
        if (store.kind === "idb" && previous) plannedProgress = JSON.stringify(serializeGame(previous));
        const unsaved = store.pending(KEYS.current) && saved ? saved : null;
        const done = new Set(normalizeAttempts(readIn(read, KEYS.attempts).value));
        const lib = parseLibrary(readIn(read, KEYS.library).value, done);
        const current = readIn(read, KEYS.current);
        const raw = current.value;
        if (!force && unsaved && current.text !== store.seen(KEYS.current)) {
          store.markConflict(KEYS.current, transact => saveSlot(unsaved, transact));
          return null;
        }
        const stored = restoreStored(raw, KEYS.current);
        let mustKeep = false;
        if (raw !== null && !stored && !lib.keep.some(e => JSON.stringify(e) === JSON.stringify(raw))) {
          lib.keep.push(raw);
          mustKeep = true;
        }
        const live = stored && !isFinished(done, stored) ? stored : null;
        for (const out of [live, unsaved]) {
          if (!out || isFinished(done, out) || linkHash(out) === key || !worthKeeping(out)) continue;
          // 진행 흔적이 없는 판으로 보관함에 이미 있는 같은 판(진행이 있을 수 있다)을 덮지 않는다
          if (!hasProgress(out) && lib.games.has(linkHash(out))) continue;
          lib.games.set(linkHash(out), out);
          mustKeep = true;
        }
        const fresher = live && linkHash(live) === key ? live : lib.games.get(key);
        const next = force ? g : unsaved && linkHash(unsaved) === key ? unsaved : (fresher ?? g);
        if (isFinished(done, next)) return null;
        lib.games.delete(key);
        return {
          writes: { [KEYS.library]: libraryValue(lib.games, lib.keep), [KEYS.current]: serializeGame(next) },
          value: { next, lib, mustKeep, basis: current.text },
        };
      },
      value => {
        if (!value || leaving || !wanted() || (store.kind === "idb" && saved !== previous)) return false;
        if (store.kind === "idb" && previous && JSON.stringify(serializeGame(previous)) !== plannedProgress)
          return false;
        library = value.lib.games;
        if (store.kind === "idb" && previous && previous !== value.next) superseded.add(previous);
        superseded.delete(value.next);
        saved = value.next;
        storedAttempts.add(saved);
        store.drop(KEYS.current);
        return true;
      }
    );
    if (result === "ok") return value?.next ?? null;
    if (store.kind === "idb" || leaving || !wanted()) return null;
    const denied = store.read(KEYS.current).state === "denied";
    if (force || (value ? value.mustKeep : !denied)) return null;
    store.note(KEYS.current, value?.basis ?? null);
    persistGame(value?.next ?? g);
    return saved;
  };

  /**
   * 해법 연습 판을 그 칸에 넣는다(새 판이면 칸의 앞 판을 바꾼다). 칸에 읽지 못한 판이 있으면 원문을 먼저 따로 남긴다
   * @param {Game} g @param {Live} wanted @param {boolean} force
   * @returns {Promise<Game | null>}
   */
  const activatePractice = async (g, wanted, force) => {
    const key = slotKey(g);
    const previous = pendingPractice.get(key);
    let plannedProgress = "";
    const { result, value } = await transition(
      read => {
        if (leaving || !wanted() || (!force && store.status === "conflict")) return null;
        if (store.kind === "idb" && previous) plannedProgress = JSON.stringify(serializeGame(previous));
        const pending = pendingPractice.get(key);
        const slot = readIn(read, key);
        if (!force && pending && store.pending(key) && slot.text !== store.seen(key)) {
          store.markConflict(key, transact => saveSlot(pending, transact));
          return null;
        }
        const done = new Set(normalizeAttempts(readIn(read, KEYS.attempts).value));
        if (isFinished(done, g)) return null;
        const latest = restoreStored(slot.value, key);
        const lessonAt = lessonOf(g);
        const sameExample =
          lessonAt < 0 ||
          /** @type {{ example?: unknown } | null} */ (slot.value)?.example === lessonExample(TUTORIAL[lessonAt]);
        const next =
          !force &&
          pending !== g &&
          latest &&
          latest.practice === g.practice &&
          !isFinished(done, latest) &&
          sameExample &&
          practiceScene(latest)
            ? latest
            : g;
        const origin = originOf(g);
        if (origin) setOrigin(next, origin);
        keepSlotText(key, slot);
        return { writes: { [key]: slotValue(next) }, value: { next, basis: slot.text } };
      },
      value => {
        if (!value || leaving || !wanted() || (store.kind === "idb" && pendingPractice.get(key) !== previous))
          return false;
        if (store.kind === "idb" && previous && JSON.stringify(serializeGame(previous)) !== plannedProgress)
          return false;
        if (store.kind === "idb") {
          const settled = settledPractice.get(key);
          if (settled && settled !== value.next) superseded.add(settled);
          if (previous && previous !== value.next) superseded.add(previous);
          settledPractice.set(key, value.next);
          superseded.delete(value.next);
        }
        pendingPractice.delete(key);
        store.drop(key);
        storedAttempts.add(value.next);
        return true;
      }
    );
    if (result === "ok") return value?.next ?? null;
    if (store.kind === "idb" || leaving || !wanted()) return null;
    // 칸의 원문을 지키지 못했으면 열지 않는다. 쓰기만 거절됐거나 저장소가 막혔으면 메모리로 연다(저장은 다시 저장을 기다린다)
    if (force || (!value && store.read(key).state !== "denied")) return null;
    store.note(key, value?.basis ?? null);
    const next = value?.next ?? g;
    persistGame(next);
    return next;
  };

  /**
   * 판을 연다: 해법 연습·단계 판은 그 칸에, 나머지는 현재 칸에 넣는 전환
   * @param {Game} g @param {{ wanted: Live, force?: boolean }} options force: 다른 탭과 엇갈린 칸을 이 탭의 판으로 다시 쓴다
   * @returns {Promise<Game | null>} 연 판(열지 않으면 null)
   */
  const activate = (g, { wanted, force = false }) =>
    g.practice ? activatePractice(g, wanted, force) : activatePuzzle(g, wanted, force);

  // ---- 완료(D2) ----

  /**
   * 완료 계획을 세운다. 이 판이 저장된 적 있는가·연습을 끝낸 방식은 계획을 세우는 이 호출에서, 오늘 날짜는 계획이 기록을
   * 계산하는 그 자리에서 읽는다(다시 시도할 때·백업 재생에서도 새로). 완료 시각은 처음 정한 값
   * @param {Game} g @param {number | null} stage @param {(key: string) => ReadResult} read
   * @param {boolean} preserve @param {number} completedAt
   */
  const planFinish = (g, stage, read, preserve, completedAt) =>
    completion.planFinish(g, stage, read, {
      preserve,
      completedAt,
      today: () => todayKey(),
      stored: storedAttempts.has(g),
      direct: outcomeOf.get(g)?.direct,
    });

  /**
   * 완료 전환(설계 2.6 완료 → 진행 삭제): 저장소의 지금 기록에 이 판을 더하고, 끝낸 시도 ID를 남기고, 이 시도의 판을 지운다 — 한 번에.
   * 같은 시도를 다른 탭이 먼저 기록했으면 세지 않고 판만 지운다. 저장소가 거절하면 이 탭의 기록으로 결과를 보이고,
   * 다시 저장할 때 저장소의 그때 기록에 더한다(끝낸 시도 ID와 같이 쓰므로 두 번 세지 않는다)
   * @param {Game} g @param {number | null} stage 코스 퍼즐 단계
   * @param {{ direct: boolean } | null | undefined} outcome 연습을 끝낸 방식(화면이 알려 준 값, 없으면 앞서 알려 준 값 그대로)
   * @returns {Promise<FinishScore | null>}
   */
  const finishGame = async (g, stage, outcome) => {
    if (outcome) outcomeOf.set(g, outcome);
    if (leaving) return null;
    const id = g.attemptId ?? "";
    if (store.kind === "idb" && pendingFinishes.has(id)) return null;
    const completedAt = Date.now();
    const pending = { game: g, stage, completedAt };
    pendingFinishes.set(id, pending);
    /** @type {FinishScore | null} */
    let first = null;
    /** @param {import("./store.js").Transaction} transact */
    const job = async transact => {
      const out = await gated(transact)(read =>
        leaving ? null : planFinish(g, stage, key => readIn(read, key), true, completedAt)
      );
      if (out.result === "ok" && (out.value || out.recovered)) {
        winEpoch++;
        if (out.recovered || !currentResult(out.revision)) {
          // A receipt confirms the write. Refresh only projections read from the confirmed display.
          records = normalizeRecords(loadKept(KEYS.records), LEVELS);
          course = normalizeCourse(loadKept(KEYS.course));
          skills = normalizeSkills(loadKept(KEYS.skills));
          library = parseLibrary(loadKept(KEYS.library), finishedAttempts(), false).games;
        } else {
          records = out.value.score.records;
          course = out.value.score.course;
          if (out.value.lib) library = out.value.lib.games;
          if (out.value.skills) skills = out.value.skills;
        }
        if (out.value) first ??= out.value.score;
        if (pendingFinishes.get(id) === pending || store.kind !== "idb") pendingFinishes.delete(id);
      }
      return out.result;
    };
    // 끝낸 판은 더 저장하지 않는다(저장하지 못하고 기다리던 수·엇갈린 칸도 이 전환이 대신한다)
    const key = slotKey(g);
    const ownsSlot = g.practice ? pendingPractice.get(key) === g : saved?.attemptId === id;
    if (store.kind !== "idb" || ownsSlot) store.drop(key);
    if (pendingPractice.get(key) === g) pendingPractice.delete(key);
    if (saved && saved.attemptId === id) saved = null;
    await store.keepAsync(`finish:${id}`, job);
    if (first || store.kind === "idb") return first;
    // 완료 전환이 실패했을 때만: 이 탭의 기록으로 결과를 보인다(저장소에 쓰지 않는다. 오늘 날짜는 지금)
    const fallback = scoreWin(
      g,
      stage,
      { records, course, done: normalizeAttempts(store.read(KEYS.attempts).value) },
      { today: todayKey() }
    );
    records = fallback.records;
    course = fallback.course;
    return fallback;
  };

  // ---- 지우기·다시 시작·실패·고정(D2) ----

  /**
   * 보관함·현재 칸에서 그 판을 지운다(손댄 판이면 연속 완료도 끊는다) — 저장소의 지금 값으로 한 번에
   * @param {Game} g @param {boolean} [discarding] 지우고 판 화면을 떠날 때 다시 저장되지 않게 한다
   * @returns {Promise<boolean>} 지웠는가
   */
  const deleteSaved = async (g, discarding = false) => {
    const key = linkHash(g);
    const { result, value } = await transition(
      read => {
        const lib = parseLibrary(
          readIn(read, KEYS.library).value,
          new Set(normalizeAttempts(read(KEYS.attempts).value))
        );
        /** @type {Record<string, unknown>} */
        const writes = {};
        if (lib.games.get(key)?.attemptId === g.attemptId) {
          lib.games.delete(key);
          writes[KEYS.library] = libraryValue(lib.games, lib.keep);
        }
        const raw = readIn(read, KEYS.current).value;
        const stored = restoreStored(raw, KEYS.current);
        if (stored?.attemptId === g.attemptId) writes[KEYS.current] = null;
        if (!Object.keys(writes).length) return null;
        // 값·메모를 손댄 일반·일일 판을 지우면 연속 완료가 끊긴다(직접 입력·연습·분석/색칠만 한 판은 그대로 — 설계 §6-3)
        const before = normalizeRecords(readIn(read, KEYS.records).value, LEVELS);
        const after = abandonRecords(before, g, "discard");
        const next = after === before ? null : after;
        if (next) writes[KEYS.records] = next;
        return { writes, value: { lib, next } };
      },
      value => {
        if (!value) return false;
        library = value.lib.games;
        if (value.next) records = value.next;
        if (discarding) discarded.add(g);
        if (saved && saved.attemptId === g.attemptId) {
          saved = null;
          store.drop(KEYS.current);
        }
        return true;
      }
    );
    return result === "ok" && Boolean(value);
  };

  /**
   * 삭제하고 메뉴로 가기 전: 지우고, 지운 판은 화면을 떠나며 다시 저장되지 않게 한다. 지우지 못하면 판은 그대로이고 false
   * @param {Game} g
   * @returns {Promise<boolean>}
   */
  const discard = g => deleteSaved(g, true);

  /**
   * 보관하고 메뉴로 가기 전: 그 판이 현재 칸의 판이면 직접 보관했다고 적어 지금 쓴다 — 진행 흔적이 없어도 다른 판을 열 때 보관함에 남는다.
   * 저장소가 거절하면 표시를 되돌리고 false(판 화면에 남는다)
   * @param {Game} g
   * @returns {Promise<boolean>}
   */
  const keepCurrent = async g => {
    if (saved !== g) return true;
    const prior = g.kept;
    g.kept = true;
    if ((await saveSlot(g)) === "ok") return true;
    if (!prior) delete g.kept;
    return false;
  };

  /**
   * 보관함에 남은, 방금 처음부터 다시 한 시도의 옛 사본을 지운다. 보관함에서 연 판의 전환이 용량 때문에 거절되면 메모리로 열고 현재 칸만
   * 저장하므로 같은 시도가 두 곳에 남는데, 다시 시작이 새 시도 ID를 붙이면 완료·삭제가 그 사본을 알아보지 못한다.
   * 키 하나를 줄여 쓰므로(저널 없음) 가득 찬 저장소에서도 된다. 다른 원소는 저장된 값 그대로 두고, 읽을 수 없는 보관함은 건드리지 않는다
   * @param {string} key @param {string | undefined} attemptId 그만둔 시도
   */
  const dropAbandonedCopy = async (key, attemptId) => {
    const { result, value } = await store.transaction(read => {
      const stored = read(KEYS.library).value;
      if (leaving || !Array.isArray(stored)) return null;
      const rest = stored.filter(raw => {
        const copy = restoreStored(raw, KEYS.library, false);
        return !copy || copy.attemptId !== attemptId || linkHash(copy) !== key;
      });
      if (rest.length === stored.length) return null;
      return { writes: { [KEYS.library]: rest.length ? rest : null }, value: true };
    });
    if (result === "ok" && value) library = new Map([...library].filter(([, g]) => g.attemptId !== attemptId));
  };

  /**
   * 같은 판을 처음부터: 원본 격자로 새 시도를 만든다(시간·실수·힌트·메모·색·되돌리기·체크포인트·탐색 맥락을 처음으로).
   * 값·메모를 손댄 일반·일일 판은 연속 완료도 끊긴다(§6-3) — 새 판의 저장과 기록은 같은 전환 하나로 쓴다.
   * 쓰지 못하면(거절·충돌) 판은 그대로이고 false. 보관함에 이 시도의 옛 사본이 있으면 그 뒤에 지운다(못 지워도 다시 시작은 된 것이다)
   * @param {Game} g
   * @returns {Promise<boolean>}
   */
  const restartPuzzle = async g => {
    const next = restoreGame(serializeGame(g), LEVELS);
    if (!next || g.practice || saved !== g) return false;
    const key = linkHash(g);
    const abandoned = g.attemptId;
    const copied = store.kind !== "idb" && library.get(key)?.attemptId === abandoned;
    restartGame(next);
    next.attemptId = newAttemptId();
    stampPlayed(next);
    const { result, value } = await transition(
      read => {
        if (leaving || saved !== g) return null;
        const stored = normalizeRecords(readIn(read, KEYS.records).value, LEVELS);
        const after = abandonRecords(stored, g, "restart");
        /** @type {Record<string, unknown>} */
        const writes = { [KEYS.current]: serializeGame(next) };
        if (after !== stored) writes[KEYS.records] = after;
        return { writes, guard: [KEYS.current], value: after };
      },
      value => {
        if (!value || (store.kind === "idb" && (leaving || saved !== g))) return false;
        records = value;
        restartGame(g);
        g.attemptId = next.attemptId;
        g.lastPlayedAt = next.lastPlayedAt;
        storedAttempts.add(g);
        return true;
      }
    );
    if (result !== "ok" || !value) return false;
    if (copied) await dropAbandonedCopy(key, abandoned);
    return true;
  };

  /**
   * 해법 연습·따라 하며 배우기 단계를 그 판의 처음부터 다시(설계 §7-4): 판을 처음 상태로 되돌리고 새 시도 ID를 받는다.
   * 그 판의 칸만 다시 쓰고(같은 단계 칸·해법 연습 칸), 다른 칸·일반 기록·"연습함" 표시는 그대로다
   * @param {Game} g
   * @returns {Promise<boolean>}
   */
  const restartPractice = async g => {
    if (!g.practice || discarded.has(g)) return false;
    restartGame(g);
    g.attemptId = newAttemptId();
    persistGame(g);
    return true;
  };

  /** 다시 시작: 해법 연습·단계 판은 그 칸에서, 나머지는 현재 칸에서 @param {Game} g @returns {Promise<boolean>} */
  const restart = g => (g.practice ? restartPractice(g) : restartPuzzle(g));

  /**
   * 실수 제한에 걸렸다(판은 화면이 이미 처음으로 되돌렸다): 새 시도 ID를 붙이고 연속 완료를 한 번 끊는다(§6-3).
   * 같은 판을 처음부터 다시 풀 때 이 시도의 실패가 다시 세어지지 않는다 — 시도가 다르다.
   * 저장소가 거절하면 이 탭의 기록은 바로 바뀌고, 저장은 다시 저장에서 이어 간다(그 뒤에 끝낸 판이 있으면 건너뛴다)
   * @param {Game} g
   */
  const failedAttempt = g => {
    g.attemptId = newAttemptId();
    const failedRecords = abandonRecords(records, g, "fail");
    if (failedRecords === records) return;
    records = failedRecords;
    if (leaving) return;
    const epoch = winEpoch;
    void store.keepAsync(`fail:${g.attemptId}`, async transact => {
      if (store.kind !== "idb" && epoch !== winEpoch) return "ok";
      const out = await gated(transact)(read => {
        if (store.kind === "idb" && epoch !== winEpoch) return null;
        const stored = normalizeRecords(readIn(read, KEYS.records).value, LEVELS);
        const after = abandonRecords(stored, g, "fail");
        return after === stored ? null : { writes: { [KEYS.records]: after }, value: null };
      });
      return out.result;
    });
  };

  /**
   * 보관함에서 판을 고정하거나 푼다(마지막 플레이 시각은 바꾸지 않는다)
   * @param {Game} g @param {boolean} on
   * @returns {Promise<boolean>}
   */
  const pinGame = async (g, on) => {
    if (saved && saved.attemptId === g.attemptId) {
      const target = saved;
      const prior = target.pinned;
      const setPin = (/** @type {boolean | undefined} */ value) => {
        if (value) target.pinned = true;
        else delete target.pinned;
      };
      setPin(on);
      if ((await saveSlot(target)) === "ok") return true;
      setPin(prior);
      return false;
    }
    const { result, value } = await transition(
      read => {
        const lib = parseLibrary(
          readIn(read, KEYS.library).value,
          new Set(normalizeAttempts(read(KEYS.attempts).value))
        );
        const target = [...lib.games.values()].find(x => x.attemptId === g.attemptId);
        if (!target) return null;
        if (on) target.pinned = true;
        else delete target.pinned;
        return { writes: { [KEYS.library]: libraryValue(lib.games, lib.keep) }, value: lib };
      },
      value => {
        if (!value) return false;
        library = value.games;
        if (on) g.pinned = true;
        else delete g.pinned;
        return true;
      }
    );
    return result === "ok" && Boolean(value);
  };

  /** 기록을 처음으로(설정 데이터 분류의 "기록 지우기"). 쓰지 못하면 이 탭의 기록도 그대로이고 false @returns {Promise<boolean>} */
  const resetRecords = async () => {
    const empty = normalizeRecords(null, LEVELS);
    const { result } = await transition(
      () => ({ writes: { [KEYS.records]: empty }, value: true }),
      value => {
        if (!value) return false;
        records = empty;
        return true;
      }
    );
    return result === "ok";
  };

  // ---- 다른 탭·백업·다시 열기(D3) ----

  /**
   * 다른 탭이 바꾼 것을 읽는다(storage 이벤트 · 이 탭으로 돌아올 때). 이 탭이 쓰던 판의 칸이 바뀌었으면
   * 덮어쓰지 않고 충돌로 멈춘다. 이 탭이 아직 저장하지 못한 값은 그대로 둔다
   * @param {TabView} view
   */
  const readOtherTabs = view => {
    if (leaving || (store.kind === "idb" && store.recovery)) return;
    const changed = (/** @type {string} */ key) => store.text(key) !== store.seen(key) && !store.pending(key);
    if (changed(KEYS.settings)) {
      settings = normalizeSettings(loadKept(KEYS.settings));
      view.settingsChanged();
    }
    if (changed(KEYS.records)) records = normalizeRecords(loadKept(KEYS.records), LEVELS);
    if (changed(KEYS.course)) course = normalizeCourse(loadKept(KEYS.course));
    if (changed(KEYS.skills)) skills = normalizeSkills(loadKept(KEYS.skills));
    if (changed(KEYS.quiz)) quiz = normalizeSession(loadKept(KEYS.quiz));
    if (changed(KEYS.library)) library = parseLibrary(loadKept(KEYS.library), finishedAttempts()).games;
    const playing = view.playing();
    for (const key of new Set([KEYS.current, ...pendingPractice.keys(), ...(playing ? [slotKey(playing)] : [])])) {
      if (store.text(key) === store.seen(key)) continue;
      const mine =
        playing && slotKey(playing) === key
          ? playing
          : store.pending(key)
            ? key === KEYS.current
              ? saved
              : pendingPractice.get(key)
            : null;
      if (mine) {
        if (mine.practice) pendingPractice.set(key, mine);
        store.markConflict(key, transact => saveSlot(mine, transact));
      } else if (key === KEYS.current) {
        const g = restoreStored(loadKept(KEYS.current), KEYS.current);
        if (store.kind === "idb" && saved) superseded.add(saved);
        saved = g && !isFinished(finishedAttempts(), g) ? g : null;
      }
    }
    view.refreshed();
  };

  /**
   * 다른 탭의 변경을 읽는다. 다른 탭이 남긴 저널이 있으면 전환의 잠금 안에서(그 전환이 끝난 뒤) 읽는다
   * @param {TabView} view
   */
  const syncOtherTabs = view => {
    if (leaving) return;
    if (store.text(KEYS.journal) === null) readOtherTabs(view);
    else
      void store.transaction(() => {
        readOtherTabs(view);
        return null;
      });
  };

  /** @param {TabView} view @param {boolean} restored BFCache에서 돌아왔는지 */
  const refreshOtherTabs = (view, restored) => {
    if (leaving) return;
    if (store.kind === "idb")
      return store.refresh(restored).then(
        () => syncOtherTabs(view),
        () => {}
      );
    if (!restored) syncOtherTabs(view);
  };

  /**
   * 다른 탭과 엇갈린 칸을 이 탭의 판으로 다시 쓴다(현재 칸의 다른 판은 보관함으로)
   * @param {Live} wanted
   * @returns {Promise<boolean>}
   */
  const takeOver = async wanted => {
    const id = store.conflictId;
    if (id === KEYS.current && saved) return Boolean(await activatePuzzle(saved, wanted, true));
    const practice = id === null ? null : pendingPractice.get(id);
    if (practice) return Boolean(await activatePractice(practice, wanted, true));
    return false;
  };

  /**
   * 백업 파일에 저장소의 값 대신 담을 것: 읽지 못한 현재 판은 보관함 원소로, 저장하지 못하고 메모리에만 있는 값(설정·현재 칸·연습 칸)은
   * 그 값으로, 끝내지 못한 완료는 같은 계획(preserve=false)으로 이 데이터 안에서만 재생한다(탭을 닫기 전에 받아 둘 수 있게)
   * @param {Record<string, unknown>} data 저장소에서 읽은 백업 데이터(이것만 바꾼다)
   */
  const overlayBackup = data => {
    if (store.kind === "idb" && store.recovery) return;
    const current = data[KEYS.current];
    if (current != null && !restoreGame(current, LEVELS)) {
      const storedLibrary = data[KEYS.library];
      const lib = Array.isArray(storedLibrary) ? storedLibrary : [];
      if (!lib.some(raw => JSON.stringify(raw) === JSON.stringify(current))) data[KEYS.library] = [...lib, current];
      delete data[KEYS.current];
    }
    if (store.pending(KEYS.settings)) data[KEYS.settings] = settings;
    if (store.pending(KEYS.current) && saved) data[KEYS.current] = serializeGame(saved);
    if (store.kind === "idb" && store.pending(KEYS.quiz)) data[KEYS.quiz] = quiz;
    const overlayRead = (/** @type {string} */ key) => parseStored(JSON.stringify(data[key]) ?? null);
    for (const [key, g] of pendingPractice)
      if (store.pending(key)) data[key] = slotValue(g, store.kind === "idb" ? overlayRead : undefined);
    // 완료가 실패한 경우 지금 디스크 기록을 기준으로 백업 안에서만 전환을 재생한다.
    for (const [id, { game: won, stage, completedAt }] of pendingFinishes) {
      if (store.kind === "idb" && store.unconfirmed(`finish:${id}`)) continue;
      const { writes } = planFinish(won, stage, overlayRead, false, completedAt);
      Object.assign(data, writes);
    }
  };

  /**
   * 복구용 내보내기 입력(SAVE-01B2B2): 이 탭의 메모리에만 있는 저장되지 않은 값을 저장소의 값과 섞지 않고 그대로 낸다.
   * 백업 파일이 아니다 — 확인된 IDB 사본·마이그레이션 원본과 서로 다른 증거이며, 어느 쪽도 다른 쪽으로 바꾸지 않는다.
   * 끝내지 못한 완료는 성공 기록으로 합성하지 않고 판과 단계만 낸다(`unconfirmed`: 저장됐는지 모른다)
   */
  const memoryRecovery = () => {
    const none = () => parseStored(null);
    /** @type {{ settings: unknown, current: unknown, quiz: unknown, practice: Record<string, unknown>,
     * finishes: { id: string, state: "unsaved" | "unconfirmed", game: unknown, stage: unknown, completedAt: number }[],
     * pending: string[] }} */
    const unsaved = { settings: null, current: null, quiz: null, practice: {}, finishes: [], pending: [] };
    // `pending` lists the keys whose change is unsaved, so a null value means "cleared in memory" rather than "no change".
    if (store.pending(KEYS.settings)) {
      unsaved.settings = settings;
      unsaved.pending.push(KEYS.settings);
    }
    if (store.pending(KEYS.current)) {
      if (saved) {
        unsaved.current = serializeGame(saved);
        unsaved.pending.push(KEYS.current);
      }
    }
    if (store.pending(KEYS.quiz)) {
      unsaved.quiz = quiz;
      unsaved.pending.push(KEYS.quiz);
    }
    for (const [key, g] of pendingPractice)
      if (store.pending(key)) {
        const game = slotValue(g, none);
        if ("practiced" in game) delete game.practiced;
        unsaved.practice[key] = game;
        unsaved.pending.push(key);
      }
    const { protectedRaw, operations } =
      store.kind === "idb" ? store.recoveryMemory() : { protectedRaw: [], operations: [] };
    const pendingJobs = store.waitingIds;
    for (const [id, { game, stage, completedAt }] of pendingFinishes)
      unsaved.finishes.push({
        id,
        state: store.kind === "idb" && store.unconfirmed(`finish:${id}`) ? "unconfirmed" : "unsaved",
        game: serializeGame(game),
        stage,
        completedAt,
      });
    const unavailableJobs = pendingJobs.filter(
      key => !unsaved.pending.includes(key) && !unsaved.finishes.some(finish => key === `finish:${finish.id}`)
    );
    return structuredClone({
      ...unsaved,
      course,
      finishes: unsaved.finishes.map(finish => {
        const operation = operations.find(candidate => candidate.key === `finish:${finish.id}`);
        return operation ? { ...finish, operationId: operation.id } : finish;
      }),
      protectedRaw,
      operations,
      pendingJobs,
      unavailableJobs,
    });
  };

  /**
   * 다시 열면 잃을 수 있는 것의 읽기 전용 요약(SAVE-01D3-R3): 저장하지 못한 진행(unsaved)과 저장됐는지 모르는 작업(unconfirmed)을
   * 구분하고, 복구 파일을 받은 뒤 이 탭의 진행이 바뀌었는지 알아볼 표지(stamp)를 낸다. 저장·재시도·정산을 하지 않는다
   */
  const reopenRisk = () => {
    const m = memoryRecovery();
    const unconfirmed =
      m.finishes.some(finish => finish.state === "unconfirmed") ||
      m.operations.some(operation => operation.state === "unknown");
    const unsaved =
      unconfirmed ||
      m.pending.length > 0 ||
      m.pendingJobs.length > 0 ||
      m.finishes.length > 0 ||
      m.protectedRaw.length > 0;
    let hash = 5381;
    for (const ch of JSON.stringify(m)) hash = ((hash << 5) + hash + ch.codePointAt(0)) | 0;
    return { unsaved, unconfirmed, stamp: String(hash) };
  };

  /** 다시 열기 직전: 이 탭은 더 쓰지 않는다(창을 닫을 때의 저장이 저장된 것을 덮지 않게). 되돌리지 않는다 */
  const leave = () => {
    leaving = true;
  };

  // ---- 읽기(현재 값. 내부 Map·Set은 내지 않는다) ----
  // 읽기 계약: 돌려주는 값은 "지금의 값"이며 읽는 쪽이 고치지 않는다. 판(Game)은 복제·freeze하지 않는다 — 화면(game.current)·학습 출처
  // (originOf의 WeakMap)·보관함·현재 칸이 같은 객체여야 하므로, 판을 바꾸는 것은 core/game.js의 조작과 이 세션의 전환 메서드뿐이다.
  // 목록(archived)만 복사 배열이라 밖에서 늘리고 줄여도 세션의 보관함은 그대로다. settings·records·course·skills·quiz는 전환이 끝날 때마다
  // 새 값으로 바뀐다(이전에 읽은 값이 갱신되지는 않는다) — 오래 들고 있지 말고 쓸 때마다 읽는다.

  /** @param {string} key 판 식별자(linkHash) */
  const findSaved = key => (saved && linkHash(saved) === key ? saved : library.get(key));

  return {
    // 읽기
    settings: () => settings,
    records: () => records,
    course: () => course,
    skills: () => skills,
    quiz: () => quiz,
    /** 현재 칸의 판(없으면 null) */
    saved: () => saved,
    /** 보관함의 판들(넣은 순서, 같은 Game 객체 — 배열은 복사본) */
    archived: () => [...library.values()],
    /** 보관함에 있는가 @param {string} key */
    isArchived: key => library.has(key),
    findSaved,
    waitingPractice,
    // 저장
    persistGame,
    saveSettings,
    saveQuiz,
    // 전환·생명주기
    activate,
    finishGame,
    deleteSaved,
    discard,
    keepCurrent,
    restart,
    failedAttempt,
    pinGame,
    resetRecords,
    // 다른 탭·백업·다시 열기
    syncOtherTabs,
    refreshOtherTabs,
    takeOver,
    overlayBackup,
    memoryRecovery,
    reopenRisk,
    leave,
  };
};
