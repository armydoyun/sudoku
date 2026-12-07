// 시작점: 저장된 설정·기록·진행 중인 판을 읽고, 첫 화면과 게임 화면을 오간다.
import { EASTER_MESSAGE, EASTER_MONSTER, watchTaps } from "./ui/easter-egg.js";
import { hydrateIcons } from "./ui/icons.js";
import { byId as $, el, fillDialog } from "./ui/dom.js";
import { confirmButton } from "./ui/components.js";
import { mountHome } from "./ui/home.js";
import { DIFFICULTY_ORDER, levelName, practiceTitle, puzzleName, titleParts } from "./ui/puzzle-names.js";
import { mountGame } from "./ui/game.js";
import { mountSettings, openHelp, openRecords } from "./ui/dialogs.js";
import { openLibrary } from "./ui/library.js";
import { openHistory } from "./ui/history.js";
import { openCalendar } from "./ui/calendar.js";
import { openTutorial, tutorialRow } from "./ui/tutorial.js";
import { glossaryRow, openGlossary } from "./ui/glossary.js";
import { openTechnique } from "./ui/technique.js";
import { openQuiz, quizRow } from "./ui/quiz.js";
import { normalizeSession } from "./core/quiz-session.js";
import { openPrint } from "./ui/print.js";
import { courseRow, openCourse, stageTitle } from "./ui/course.js";
import {
  COURSE,
  COURSE_INTRO,
  courseProgress,
  coursePuzzleIndex,
  isCourseGame,
  normalizeCourse,
} from "./core/course.js";
import { TUTORIAL, lessonExample, tutorialProgress } from "./core/tutorial.js";
import { lessonIndex, normalizeOrigin } from "./core/learning.js";
import { exampleId, normalizeSkills, recordPractice, skillLevel, skillOf, skillsValue } from "./core/skills.js";
import { KEYS, parseStored, storageArea } from "./app/storage.js";
import { createStore } from "./app/store.js";
import { ATTEMPTS_KEEP, addAttempt, ensureAttempt, newAttemptId, normalizeAttempts } from "./app/attempt.js";
import { mountSaveStatus } from "./ui/save-status.js";
import { isAbort, requestPractice, requestPuzzle } from "./app/generate-client.js";
import { applyPad, applyScheme, normalizeSettings } from "./app/settings.js";
import { dailyStreakOn, normalizeRecords } from "./core/records.js";
import { dailyLabel, dailyPuzzle, monthDays } from "./core/daily.js";
import { todayKey } from "./app/daily-date.js";
import { linkHash, linkUrl, parseLink, shareLink, takeLink } from "./app/links.js";
import { checkCustom, customProblem, parsePuzzleText } from "./core/custom.js";
import { formatTime } from "./core/time.js";
import {
  MAX_SEED,
  blankCount,
  createGame,
  emptyCount,
  hasProgress,
  restartGame,
  restoreDropped,
  restoreGame,
  serializeGame,
} from "./core/game.js";
import {
  abandonRecords,
  addFavorite,
  addHistory,
  completionSource,
  favoritesValue,
  gameFromOriginal,
  historyValue,
  isFavorite,
  logsHistory,
  normalizeFavorites,
  normalizeHistory,
  originalOf,
  removeFavorite,
  removeHistory,
  scoreWin as scoreLedger,
  summarizeAttempt,
} from "./core/ledger.js";
import { createPractice, practiceScene } from "./core/practice.js";
import { techniqueName, techniqueTier } from "./core/hint.js";
import { ALL_TECHNIQUES } from "./core/logic/extended.js";
import { newAchievements } from "./core/achievements.js";
import { readBackup } from "./core/backup.js";
import { downloadBackup, preserveLegacySaves, restoreBackup } from "./app/backup.js";

/** @typedef {import("./core/generator.js").Level} Difficulty */
/** @typedef {import("./core/game.js").Game} Game */
/** @typedef {import("./core/learning.js").LearningOrigin} LearningOrigin */

/**
 * 이 탭의 저장 세션(js/app/store.js): 저장 상태(clean·dirty·failed·conflict), 판 칸의 덮어쓰기 막기(guard),
 * 여러 키를 한 번에 바꾸는 전환(저널 · Web Locks). 강제 종료로 남은 저널은 여기서 먼저 끝까지 쓴다
 */
const store = createStore({ area: storageArea(), locks: navigator.locks ?? null, tab: newAttemptId() });
store.previewRecovery();
if (store.text(KEYS.journal) !== null)
  void store.keepAsync(KEYS.journal, async () => (await store.transaction(() => null)).result);

/** @param {string} key @param {string} text @param {string} reason */
const protect = (key, text, reason) => {
  store.protect(key, text, reason, { defer: true });
  void store
    .transaction(() => {
      store.quarantine(key, text, reason);
      return null;
    })
    .then(() => {
      if (store.quarantined && document.body.dataset.screen === "menu")
        notice("읽지 못한 저장값이 있어 원문을 따로 남겨 두었어요. 백업 파일에도 함께 담겨요.");
    });
};

/**
 * 저장된 값을 읽고, 이 탭이 읽은 글자로 적어 둔다(다른 탭의 변경을 알아보는 기준).
 * 손상된 JSON은 기본값으로 덮어쓰기 전에 원문을 sudoku.unreadable에 따로 남긴다
 * @param {string} key
 */
const loadKept = key => {
  const r = store.read(key);
  store.note(key, r.text);
  if (r.state === "corrupt" && r.text !== null) protect(key, r.text, "json");
  return r.value;
};

/**
 * 전환 안에서 저장소의 지금 값을 읽는다. 막혔으면 전환을 멈추고, 손상된 JSON은 따로 남긴 뒤(못 남기면 멈춘다) 없는 것으로 본다
 * @param {(key: string) => import("./app/storage.js").ReadResult} read
 * @param {string} key
 */
const readIn = (read, key) => {
  const r = read(key);
  if (r.state === "denied") throw new Error("storage denied");
  if (r.state === "corrupt" && r.text !== null && !store.quarantine(key, r.text, "json")) throw new Error("unsafe");
  return r;
};

let settings = normalizeSettings(loadKept(KEYS.settings));
let records = normalizeRecords(loadKept(KEYS.records), DIFFICULTY_ORDER);
void preserveLegacySaves(store);

/**
 * 저장된 판 하나를 읽는다. 시도 ID가 없던 예전 판에는 저장본으로 정한 ID를 붙이고(js/app/attempt.js),
 * 일부만 읽힌 판(버린 메모·기록 등)은 고쳐 쓰기 전에 원문을 따로 남긴다
 * @param {unknown} raw @param {string} key 원문이 있던 키
 */
const restoreStored = (raw, key, preserve = true) => {
  const g = restoreGame(raw, DIFFICULTY_ORDER);
  if (!g) return null;
  const dropped = restoreDropped(raw, g);
  if (preserve && dropped.length) protect(key, JSON.stringify(raw), `dropped:${dropped.join(",")}`);
  return ensureAttempt(g, raw);
};

/** 끝낸 풀이 시도 ID(저장소의 지금 값) */
const finishedAttempts = () => new Set(normalizeAttempts(store.read(KEYS.attempts).value));
/** @param {Set<string>} done @param {Game} g */
const isFinished = (done, g) => done.has(g.attemptId ?? "");

/**
 * 보관함 값을 읽는다. 읽지 못한 원소(손상됐거나 더 새로운 버전의 판)는 다시 쓸 때도 버리지 않고 그대로 앞에 남긴다(keep).
 * 이미 끝낸 시도의 판은 뺀다
 * @param {unknown} value @param {Set<string>} done
 */
const parseLibrary = (value, done, preserve = true) => {
  /** @type {Map<string, Game>} */
  const games = new Map();
  /** @type {unknown[]} */
  const keep = [];
  if (preserve && value !== null && !Array.isArray(value)) protect(KEYS.library, JSON.stringify(value), "library");
  if (Array.isArray(value)) {
    for (const raw of value) {
      const g = restoreStored(raw, KEYS.library, preserve);
      if (!g) keep.push(raw);
      else if (!g.practice && !isFinished(done, g)) games.set(linkHash(g), g);
    }
  }
  return { games, keep };
};
/** @param {Map<string, Game>} games @param {unknown[]} keep */
const libraryValue = (games, keep) =>
  games.size || keep.length ? [...keep, ...[...games.values()].map(serializeGame)] : null;

const startDone = finishedAttempts();
const storedCurrent = loadKept(KEYS.current);
const restoredCurrent = restoreStored(storedCurrent, KEYS.current);
/** 현재 칸의 판(이어서 하기). 이미 끝낸 시도면 잇지 않는다 @type {Game | null} */
let saved = restoredCurrent && !isFinished(startDone, restoredCurrent) ? restoredCurrent : null;
let library = parseLibrary(loadKept(KEYS.library), startDone).games;
// 읽지 못한 진행 중인 판은 보관함 원소로 옮겨 두어, 새 판이 현재 칸을 덮어써도 사라지지 않게 한다
if (storedCurrent !== null && !restoredCurrent)
  void store
    .transaction(read => {
      const current = readIn(read, KEYS.current);
      if (current.text !== JSON.stringify(storedCurrent)) return null;
      const lib = parseLibrary(readIn(read, KEYS.library).value, finishedAttempts());
      if (lib.keep.some(raw => JSON.stringify(raw) === current.text)) return null;
      lib.keep.push(storedCurrent);
      return { writes: { [KEYS.library]: libraryValue(lib.games, lib.keep) }, value: lib };
    })
    .then(({ result, value }) => {
      if (result === "ok" && value) library = value.games;
    });

applyScheme(settings.scheme);
applyPad(settings.pad);
hydrateIcons();

const announce = (/** @type {string} */ text) => {
  $("sr-status").textContent = text;
};
const notice = (/** @type {string} */ text) => {
  $("menu-notice").textContent = text;
};

/** 새 판 번호: 화면 쪽에서만 난수를 쓴다(코어는 시드만 받는다) */
const randomSeed = () => 1 + Math.floor(Math.random() * MAX_SEED);
const practiceKey = (/** @type {string} */ id) => `${KEYS.practice}.${id}`;
const tutorialKey = (/** @type {string} */ id) => `${KEYS.tutorial}.${id}`;
/**
 * 해법 연습 판을 연 곳(설계 §7-4 LearningOrigin). 판 객체마다 앱이 기억하고, 저장할 때 칸 값에 함께 적는다.
 * 따라 하며 배우기 단계의 판은 일반 해법 연습 칸이 아니라 그 단계의 칸(sudoku.tutorial.<단계 ID>)에 저장한다
 * @type {WeakMap<Game, LearningOrigin>}
 */
const originOf = new WeakMap();

/**
 * 그 해법 연습을 한 번 이상 끝냈는가: 끝내면 practiced: true를 적고, 푸는 중인 판을 저장할 때도 그 표시를 이어 적는다.
 * (예전 저장: 판 번호가 차례였을 때는 끝내면 next가, 다음 예제를 푸는 중이면 seed가 1 이상이었다)
 */
const practiced = (/** @type {string} */ id) => {
  const raw = store.read(practiceKey(id)).value;
  if (!raw || typeof raw !== "object") return false;
  const r = /** @type {Record<string, unknown>} */ (raw);
  if ("practiced" in r) return r.practiced === true;
  const n = "next" in r ? r.next : r.seed;
  return typeof n === "number" && n >= 1;
};
/** 한 번 이상 끝낸 해법 연습 수 */
const practiceDone = () => ALL_TECHNIQUES.filter(({ id }) => practiced(id)).length;

/** 단계별 코스: 끝낸 퍼즐 단계(해법 연습 단계는 연습 진행으로 센다) */
let course = normalizeCourse(loadKept(KEYS.course));
/** 지금 푸는 코스 단계(없으면 null). 퍼즐 단계는 번호·난이도로 알아보고, 해법 연습 단계는 코스에서 열었을 때만 */
/** @type {number | null} */
let courseStep = null;
/** 지금 푸는 코스 단계가 아직 열리지 않은 단계의 "자유 연습"인가(설계 §7-3): 끝내면 정규 다음 단계가 아니라 코스 목록으로 돌아간다 */
let courseFree = false;
const courseNow = () => courseProgress(course, practiced);

/** 해법별 학습 요약(독립 성공 등, 설계 §7-2). "연습함"(practiced)과 따로 쌓는다 */
let skills = normalizeSkills(loadKept(KEYS.skills));
/** 풀던 해법 퀴즈 한 라운드(설계 §7-5). 없으면 null */
let quiz = normalizeSession(loadKept(KEYS.quiz));
/** 연습을 끝낸 방식(화면이 알려 준다): direct = 목표 해법으로 끝냈다. 완료 전환이 한 번만 읽는다 @type {WeakMap<Game, { direct: boolean }>} */
const outcomeOf = new WeakMap();

/** 업적 계산에 쓰는 지금 상태 */
const achievementContext = () => ({ records, practiceDone: practiceDone(), practiceTotal: ALL_TECHNIQUES.length });

/** 따라 하며 배우기 단계의 판이면 그 단계(TUTORIAL 안 번호), 아니면 -1 @param {Game} g */
const lessonOf = g => lessonIndex(originOf.get(g));
/** 판이 저장되는 칸: 따라 하며 배우기 단계는 그 단계의 칸, 해법 연습은 그 해법의 칸, 나머지는 현재 칸 @param {Game} g */
const slotKey = g => {
  const at = lessonOf(g);
  if (at >= 0) return tutorialKey(TUTORIAL[at].id);
  return g.practice ? practiceKey(g.practice) : KEYS.current;
};
/**
 * 그 칸에 쓸 값. 해법 연습은 "한 번 이상 끝냈다" 표시와 연 곳을, 단계 판은 예제 식별자를 이어 적는다
 * @param {Game} g
 */
const slotValue = g => {
  const origin = originOf.get(g);
  const at = lessonOf(g);
  if (at >= 0) return { ...serializeGame(g), example: lessonExample(TUTORIAL[at]), origin };
  if (!g.practice) return serializeGame(g);
  return { ...serializeGame(g), practiced: practiced(g.practice), ...(origin ? { origin } : {}) };
};
/** 해법 연습 칸의 "끝냈다" 표시(판이 아닌 값): { next, practiced } 또는 예전의 { seed } @param {unknown} v */
const isPracticeMark = v =>
  Boolean(v) &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(/** @type {object} */ (v)).every(k => k === "next" || k === "practiced" || k === "seed");
/**
 * 해법 연습 칸에 읽지 못한 판이 있으면 덮어쓰기 전에 원문을 따로 남긴다(S03-F2). 못 남기면 전환을 멈춘다
 * @param {string} key @param {import("./app/storage.js").ReadResult} slot
 */
const keepSlotText = (key, slot) => {
  if (slot.text === null || isPracticeMark(slot.value) || restoreGame(slot.value, DIFFICULTY_ORDER)) return;
  if (!store.quarantine(key, slot.text, "practice")) throw new Error("unsafe");
};

/**
 * 해법 연습 칸에 "한 번 이상 끝냈다"를 적는다(이미 적혀 있으면 그대로). 칸의 푸는 중인 판·다음 예제 번호는 그대로 둔다
 * @param {(key: string) => import("./app/storage.js").ReadResult} read @param {Record<string, unknown>} writes @param {string} id
 */
const markPracticed = (read, writes, id, preserve = true) => {
  const key = practiceKey(id);
  const slot = read(key);
  const r = /** @type {Record<string, unknown> | null} */ (
    slot.value && typeof slot.value === "object" ? slot.value : null
  );
  if (r?.practiced === true) return;
  if (restoreGame(r, DIFFICULTY_ORDER)) {
    writes[key] = { ...r, practiced: true };
    return;
  }
  if (preserve) keepSlotText(key, slot);
  const next = isPracticeMark(r) ? (r?.next ?? r?.seed) : 0;
  writes[key] = { next: typeof next === "number" ? next : 0, practiced: true };
};

/** 저장을 기다리는 연습·단계 판. 다른 칸을 열어도 실패한 판은 백업과 다시 저장에 남긴다. @type {Map<string, Game>} */
const pendingPractice = new Map();
/** 저장소에 들어간 시도는 완료 시 현재 칸이나 보관함에서 같은 ID를 확인할 수 있다. @type {WeakSet<Game>} */
const storedAttempts = new WeakSet();
/** 지운 판: 화면을 떠나며 저장하는 길이 되살리지 않게 한다(삭제 후 메뉴) @type {WeakSet<Game>} */
const discarded = new WeakSet();
/** 이 탭이 끝낸 판 수: 저장 거절로 미뤄진 연속 끊기가 그 뒤에 기록한 완료를 지우지 않게 한다 */
let winEpoch = 0;
/** 플레이·편집·보관한 때를 판에 적는다(보관함 정렬용, 해법 연습은 보관함이 없다). 목록을 보는 것은 적지 않는다 @param {Game} g */
const stampPlayed = g => {
  if (!g.practice) g.lastPlayedAt = Date.now();
};
/** 다시 열기 직전: 더 쓰지 않는다(창을 닫을 때의 저장이 방금 바꾼 저장을 덮지 않게) */
let leaving = false;

/**
 * 판이 바뀔 때마다 그 판의 칸에 쓴다. 다른 탭이 그 칸을 바꿨으면 덮어쓰지 않고 충돌로 멈춘다(guard).
 * 저장소가 거절하면 메모리의 판은 그대로이고, 다음 수나 "다시 저장"에서 다시 쓴다
 * @param {Game} g
 */
const persistGame = g => {
  if (leaving || discarded.has(g)) return;
  const key = slotKey(g);
  if (g.practice) pendingPractice.set(key, g);
  else saved = g;
  void store
    .keepAsync(key, () => saveSlot(g))
    .then(result => {
      if (result === "ok" && !store.pending(key) && pendingPractice.get(key) === g) pendingPractice.delete(key);
    });
};

/** @param {Game} g */
const saveSlot = async g => {
  const key = slotKey(g);
  const { result, value } = await store.transaction(() => {
    if (leaving || (g.practice ? pendingPractice.get(key) !== g : saved !== g)) return null;
    return { writes: { [key]: slotValue(g) }, guard: [key], value: true };
  });
  if (result === "ok" && value) storedAttempts.add(g);
  return result;
};

/** 설정 저장(마지막에 바꾼 것이 남는다) */
const saveSettings = () =>
  void store.keepAsync(KEYS.settings, async () => {
    const out = await store.transaction(() =>
      leaving ? null : { writes: { [KEYS.settings]: settings }, value: null }
    );
    return out.result;
  });

const home = mountHome({
  onStart: difficulty => startNew(randomSeed(), difficulty),
  onOpen: (seed, difficulty) => startNew(seed, difficulty),
  onContinue: () => saved && resumeSaved(saved),
  onDaily: () => startDaily(),
  onPaste: (text, accepted) => {
    const read = parsePuzzleText(text);
    if (!("board" in read)) {
      return `81칸 중 ${read.count}칸을 읽었어요. 숫자 1–9와 빈칸(0 또는 .)으로 81칸을 넣어 주세요.`;
    }
    openCustomBoard(read.board, accepted);
    return "";
  },
  onEditor: () => startEditor(),
});

const game = mountGame({
  getSettings: () => settings,
  onChange: g => {
    stampPlayed(g);
    persistGame(g);
  },
  onAutoCandidates: on => {
    settings = { ...settings, autoCandidates: on };
    saveSettings();
  },
  onHintDetail: detail => {
    settings = { ...settings, hintDetail: detail };
    saveSettings();
  },
  onWin: async (g, outcome) => {
    lastWin = g;
    if (outcome) outcomeOf.set(g, outcome);
    const before = achievementContext();
    // 코스 퍼즐 단계를 끝냈으면 적는다(번호·난이도로 알아본다 — 이어서 하기로 끝내도 된다)
    const stage = g.daily || g.custom || g.practice ? null : coursePuzzleIndex(g);
    const score = await finishGame(g, stage);
    // 직접 입력과 해법 연습은 난이도별 기록·연속 완료에 넣지 않는다
    const result = score.win ?? {
      isBest: false,
      previous: null,
      clean: g.hints === 0,
      perfect: g.hints === 0 && g.mistakes === 0,
      isCleanBest: false,
      cleanPrevious: null,
      streak: 0,
    };
    return {
      ...result,
      daily: score.daily,
      duplicate: score.duplicate,
      achievements: newAchievements(before, achievementContext()),
    };
  },
  onHome: () => showMenu(),
  onNext: g => {
    // 단계별 코스: 다음 단계로, 마지막 단계 다음은 메뉴
    if (courseStep !== null && isCourseGame(courseStep, g)) {
      // 자유 연습은 정규 순서를 건너뛰었으므로 다음 단계로 이어 가지 않고 코스 목록으로 돌아간다
      if (courseFree) {
        courseStep = null;
        courseFree = false;
        showMenu();
        return showCourse();
      }
      if (courseStep + 1 < COURSE.length) return startCourse(courseStep + 1);
      courseStep = null;
      return showMenu();
    }
    // 따라 하며 배우기: 다음 단계로, 마지막 단계 다음은 입문 퍼즐
    const at = lessonOf(g);
    if (at >= 0) return at + 1 < TUTORIAL.length ? startLesson(at + 1) : startNew(randomSeed(), "intro");
    if (g.practice) return startPractice(g.practice, { fresh: true, origin: originOf.get(g) ?? null });
    // 일반·일일·직접 입력: 새 판을 먼저 만들고 바꾼다 — 만들지 못해도 결과 화면이 그대로 남는다(설계 §6-2)
    return switchToNew(randomSeed(), g.difficulty);
  },
  source: g =>
    completionSource(g, {
      course: courseStep !== null && isCourseGame(courseStep, g),
      free: courseFree,
      lesson: lessonOf(g) >= 0,
      origin: originOf.get(g) ?? null,
    }),
  onFail: g => failedAttempt(g),
  result: {
    level: difficulty => switchToNew(randomSeed(), difficulty),
    again: g => playOriginal(originalOf(g, linkHash(g))),
    isFavorite: g => isFavorite(favoritesNow(), g.puzzle.join("")),
    favorite: (g, on) => setFavorite(originalOf(g, linkHash(g)), on),
    calendar: () => showCalendar(),
    // 퀴즈·도감에서 연 연습을 끝낸 뒤 그곳으로(완료 기록은 이미 셌고 다시 세지 않는다)
    back: (from, technique) => {
      showMenu();
      if (from.kind === "quiz") showQuiz();
      else if (technique) {
        showGlossary();
        showTechnique(technique, { kind: "glossary" }, "도감으로");
      }
    },
    technique: id => showTechnique(id, { kind: "glossary" }, "결과로"),
  },
  manage: {
    restart: g => (g.practice ? restartPractice(g) : restartPuzzle(g)),
    other: g => switchToNew(randomSeed(), g.difficulty),
    archive: g => archiveToMenu(g),
    discard: g => discardToMenu(g),
  },
  onCustom: check => startCustom(check),
  announce,
});

const compactHome = matchMedia("(max-width: 680px)");
const placeTutorial = () => {
  const row = $("tutorial-row");
  if (compactHome.matches) $("tutorial-quick").append(row);
  else $("course-row").before(row);
};
compactHome.addEventListener("change", placeTutorial);
placeTutorial();

/**
 * 푸는 중인 오늘의 퍼즐 날짜들(설계 §4-5): 현재 칸과 보관함의 판을 함께 본다(다른 판을 열어 보관함으로 간 일일 판도 "푸는 중").
 * 끝낸 날짜(records.daily.done)와는 따로 센다 — 다 푼 날을 다시 푸는 중이면 둘 다다
 */
const dailyPlaying = () => new Set([saved, ...library.values()].flatMap(g => (g?.daily ? [g.daily] : [])));

/** 홈·달력이 마지막으로 그린 오늘 날짜(자정·시계 변경을 알아보려고) */
let shownDay = todayKey();

const refreshHome = () => {
  const key = todayKey();
  shownDay = key;
  const today = dailyPuzzle(key);
  const doneThisMonth = monthDays(key.slice(0, 7)).filter(k => records.daily.done[k]).length;
  const savedCount = library.size + Number(Boolean(saved && !library.has(linkHash(saved))));
  $("library-meta").textContent = savedCount ? `${savedCount}판` : "";
  const finishedCount = historyNow().items.length;
  $("history-meta").textContent = finishedCount ? `${finishedCount}판` : "";
  $("calendar-meta").textContent = doneThisMonth ? `이번 달 ${doneThisMonth}일` : "";
  $("tutorial-row").replaceChildren(tutorialRow(tutorialProgress(practiced), showTutorial));
  $("course-row").replaceChildren(courseRow(courseNow(), showCourse));
  $("glossary-row").replaceChildren(glossaryRow(practiceDone(), showGlossary));
  $("quiz-row").replaceChildren(quizRow(showQuiz));
  home.update({
    records,
    saved: saved && {
      difficulty: saved.difficulty,
      seed: saved.seed,
      left: emptyCount(saved),
      total: blankCount(saved),
      elapsed: saved.elapsed,
      daily: saved.daily,
      custom: saved.custom,
      puzzle: saved.puzzle,
    },
    daily: {
      key,
      difficulty: today.difficulty,
      done: records.daily.done[key] ?? null,
      streak: dailyStreakOn(records, key),
      playing: dailyPlaying().has(key),
    },
  });
};

/**
 * 머리글 가운데: [오늘의 퍼즐 날짜] [직접 입력] 난이도 [No. 번호]. 조각마다 span이라 좁은 화면에서도 조각 단위로만 꺾인다
 * @param {import("./ui/puzzle-names.js").PuzzleId} p
 */
const setTitle = p => {
  const parts = titleParts(p);
  $("session-title").replaceChildren(
    ...parts.map((text, i) =>
      i < parts.length - 1
        ? el("span", { text: `${text} · ` })
        : el("span", { class: p.custom ? undefined : "num", text })
    )
  );
};

/** 방금 끝낸 판(결과 카드의 공유용) @type {Game | null} */
let lastWin = null;

/** 만들고 있는 퍼즐 표시: 메뉴로 나가거나 다른 판을 고르면 늘어나 늦게 온 결과를 버린다 */
let generation = 0;
/** 만들고 있는 판의 Worker 요청 취소(설계 §4-6): 다른 판을 고르거나 메뉴로 가면 계산도 멈춘다 @type {AbortController | null} */
let making = null;
/** 화면이 다른 판으로 넘어간다: 만들던 판의 요청을 취소하고 늦게 온 결과를 버린다 */
const nextGeneration = () => {
  making?.abort();
  making = null;
  return ++generation;
};

/**
 * 새 판: 게임 화면으로 바꾸고 Worker에서 퍼즐을 만든 뒤 시작한다
 * @param {number} seed
 * @param {Difficulty} difficulty
 * @param {string | null} [daily] 오늘의 퍼즐이면 그 날짜
 */
const startNew = (seed, difficulty, daily = null) => {
  const previous = findSaved(linkHash({ seed, difficulty, daily }));
  if (previous) return resumeSaved(previous);
  generateNew(seed, difficulty, daily);
};

/**
 * 화면(메뉴·게임)을 바꾼다. 다른 화면으로 넘어가면 맨 위부터 보인다 — 앞 화면의 스크롤 위치를 물려받으면
 * 첫 화면 아래쪽(번호로 열기)에서 연 판의 머리글·계기판이 화면 밖에서 시작한다
 * @param {"menu" | "play"} name
 */
const showScreen = name => {
  if (document.body.dataset.screen !== name) window.scrollTo(0, 0);
  document.body.dataset.screen = name;
};

/**
 * 게임 화면으로 들어간다: 만들던 판의 결과를 버리고(generation), 알림을 비우고, 보던 판을 떠나 화면을 바꾼다.
 * 제목은 부른 쪽이 정한다. 돌려준 토큰은 Worker 결과가 아직 쓸모 있는지 generateAndPlay가 확인할 때 쓴다
 */
const enterPlay = () => {
  const token = nextGeneration();
  making = new AbortController();
  notice("");
  if (document.body.dataset.screen === "play") game.leave();
  showScreen("play");
  return token;
};

/**
 * Worker에서 판을 만들어 연다. 기다리는 동안 다른 판을 고르거나 메뉴로 가면(토큰이 바뀌면) 결과를 버린다.
 * 만들지 못하면 메뉴로 돌아가 알린다
 * @param {number} token enterPlay가 돌려준 값
 * @param {(signal: AbortSignal | undefined) => Promise<Game | null>} make
 * @param {string} failText
 */
const generateAndPlay = async (token, make, failText) => {
  try {
    const made = await make(making?.signal);
    if (token !== generation) return;
    if (!made) throw new Error("not made");
    await play(made);
  } catch (err) {
    // 취소는 실패가 아니다(다른 판·메뉴로 간 쪽이 화면을 이미 바꿨다)
    if (token !== generation || isAbort(err)) return;
    showMenu();
    notice(failText);
  }
};

/** @param {number} seed @param {Difficulty} difficulty @param {string | null} daily */
const generateNew = (seed, difficulty, daily) => {
  const token = enterPlay();
  setTitle({ difficulty, seed, daily });
  game.prepare(difficulty);
  announce(`${levelName(difficulty)} 퍼즐 ${seed}번을 만드는 중`);
  return generateAndPlay(
    token,
    signal => makePuzzle(seed, difficulty, daily, signal),
    "퍼즐을 만들지 못했어요. 다른 번호로 다시 시도해 주세요."
  );
};

/**
 * Worker에서 퍼즐을 만들어 판으로 돌려준다(화면은 건드리지 않는다)
 * @param {number} seed @param {Difficulty} difficulty @param {string | null} daily @param {AbortSignal | undefined} signal
 */
const makePuzzle = async (seed, difficulty, daily, signal) => {
  const made = await requestPuzzle(seed, difficulty, signal);
  const { tier, score, hardest, hardCount, counts } = made.rating;
  return createGame(seed, difficulty, {
    puzzle: made.puzzle,
    solution: made.solution,
    rating: { tier, score, hardest, hardCount, counts },
    daily,
  });
};

/**
 * 결과 화면·풀이 도구에서 새 판으로: 새 판을 먼저 만들고, 만든 뒤에만 화면을 바꾼다(설계 §4-3·§6-2).
 * 만들지 못하면 지금 화면(결과·진행 중인 판)이 그대로이고 false. 다른 판·메뉴로 가서 취소됐으면 이미 화면이 바뀌었으니 true
 * @param {number} seed @param {Difficulty} difficulty
 * @returns {Promise<boolean>}
 */
const switchToNew = async (seed, difficulty) => {
  const token = nextGeneration();
  making = new AbortController();
  try {
    const next = await makePuzzle(seed, difficulty, null, making.signal);
    if (token !== generation) return true;
    enterPlay();
    return (await play(next)) || token !== generation;
  } catch (err) {
    return token !== generation || isAbort(err);
  }
};

/**
 * 완료 이력·즐겨찾기·결과의 "같은 판 다시": 원본 격자로 새 시도를 연다(생성기를 부르지 않는다).
 * 같은 판의 진행이 있으면 새로 만들지 않고 이어서 푼다(진행을 먼저 보호). 같은 번호의 다른 원본이 진행 중이면 열지 않는다
 * @param {import("./core/ledger.js").Original} original
 * @returns {Promise<boolean>} 열었는가
 */
const playOriginal = async original => {
  const next = gameFromOriginal(original);
  if (!next) return false;
  if (next.daily && isFutureDaily(next.daily)) return false;
  const there = findSaved(linkHash(next));
  if (there) {
    if (there.puzzle.join("") !== original.puzzle) return false;
    resumeSaved(there);
    return true;
  }
  nextGeneration();
  return play(next);
};

/**
 * 판을 연다: 저장 전환(현재 칸·보관함 또는 해법 연습 칸)을 마친 뒤 게임 화면에 놓는다.
 * 다른 탭과 엇갈린 저장을 고르기 전에는 열지 않는다. 전환을 기다리는 동안 다른 판을 고르면(generation) 그만둔다
 * @param {Game} next
 * @returns {Promise<boolean>} 열었는가
 */
const play = async next => {
  notice("");
  const token = generation;
  if (store.status === "conflict") {
    exitToMenu();
    notice("다른 탭과 저장이 엇갈렸어요. 저장 상태에서 남길 쪽을 고른 뒤 다시 열어 주세요.");
    saveStatus.open();
    return false;
  }
  if (document.body.dataset.screen === "play" && game.current && game.current !== next) game.leave();
  ensureAttempt(next);
  const g = next.practice ? await activatePractice(next, token) : await activatePuzzle(next, { token });
  if (token !== generation) return false;
  if (!g) {
    exitToMenu();
    if (store.conflictId !== null) saveStatus.open();
    else notice("진행 중인 판을 보관할 수 없어요. 브라우저 저장 공간을 확인해 주세요.");
    return false;
  }
  if (!g.practice && incoming && sharedHash(incoming) === linkHash(g)) setIncoming(null);
  showScreen("play");
  // 따라 하며 배우기는 그 단계의 판을 푸는 동안만(단계 판은 단계 칸에서 연다 — 같은 해법의 일반 연습과 섞이지 않는다)
  const lessonAt = lessonOf(g);
  const step = lessonAt < 0 ? null : TUTORIAL[lessonAt];
  // 코스: 퍼즐 단계는 번호·난이도로 알아보고, 해법 연습 단계는 코스에서 연 그 해법일 때만
  if (g.practice) {
    if (courseStep !== null && !isCourseGame(courseStep, g)) courseStep = null;
  } else courseStep = g.daily || g.custom ? null : coursePuzzleIndex(g);
  courseFree = courseStep !== null && courseStep > courseNow().open;
  if (courseStep !== null)
    $("session-title").textContent =
      `단계별 코스 ${courseStep + 1}/${COURSE.length} · ${stageTitle(COURSE[courseStep])}`;
  else if (step) $("session-title").textContent = `따라 하며 배우기 ${lessonAt + 1}/${TUTORIAL.length} · ${step.title}`;
  else if (g.practice) $("session-title").textContent = practiceTitle(g.practice);
  else setTitle(g);
  announce(
    g.practice
      ? `${techniqueName(g.practice)} 연습을 시작합니다`
      : `${levelName(g.difficulty)} 퍼즐 ${g.seed}번을 시작합니다`
  );
  // 코스의 해법 익히기 단계: 그 해법의 도입 설명을 판 아래에 보인다
  const stage = courseStep === null ? null : COURSE[courseStep];
  game.start(g, { guide: step?.guide, intro: stage?.kind === "practice" ? COURSE_INTRO[stage.technique] : "" });
  return true;
};

/** 해법 연습 판의 난이도 이름(계기판): 해법 등급 1~4 → 쉬움·보통·어려움·전문가 */
const PRACTICE_LEVEL = /** @type {const} */ (["easy", "medium", "hard", "expert"]);

/**
 * 해법 연습을 연다: 그 해법을 푸는 중이면 이어서, 아니면 새 판(번호마다 다른 판 — Worker에서 만든다).
 * 따라 하며 배우기 단계는 여기가 아니라 startLesson(단계마다 따로 저장한 정해 둔 예제)이다
 * @param {string} id
 * @param {{ fresh?: boolean, origin?: LearningOrigin | null }} [o] fresh: 이어 하지 않고 새 판(결과 카드의 다음 판) ·
 *   origin: 연 곳(코스·도감·퀴즈). 없으면 저장된 판에 적힌 곳
 */
const startPractice = (id, { fresh = false, origin = null } = {}) => {
  const key = practiceKey(id);
  const pending = store.pending(key) ? pendingPractice.get(key) : null;
  if (pending) {
    nextGeneration();
    return play(pending);
  }
  if (!fresh) {
    const raw = store.read(key).value;
    const previous = restoreStored(raw, key);
    if (previous?.practice === id && practiceScene(previous) && !isFinished(finishedAttempts(), previous)) {
      const stored = normalizeOrigin(/** @type {{ origin?: unknown }} */ (raw).origin);
      const from = origin ?? (stored?.kind === "tutorial" ? null : stored);
      if (from) originOf.set(previous, from);
      nextGeneration();
      play(previous);
      return;
    }
  }
  const token = enterPlay();
  $("session-title").textContent = practiceTitle(id);
  game.prepare(PRACTICE_LEVEL[techniqueTier(id) - 1]);
  announce(`${techniqueName(id)} 연습 판을 만드는 중`);
  return generateAndPlay(
    token,
    async signal => {
      const made = await requestPractice(id, randomSeed(), signal);
      if (made && origin) originOf.set(made, origin);
      return made;
    },
    "연습 판을 만들지 못했어요. 다시 시도해 주세요."
  );
};

/**
 * 따라 하며 배우기 한 단계: 그 단계의 칸(sudoku.tutorial.<단계 ID>)에 푸는 중인 판이 있고 지금 단계의 예제와 같으면 이어서,
 * 아니면 정해 둔 예제를 처음부터 연다(설계 §7-4). 같은 해법의 일반 연습 칸은 읽지도 쓰지도 않는다 — 예전(v3) 연습 진행은
 * 튜토리얼 것인지 알 수 없으므로 일반 연습으로 그대로 둔다
 * @param {number} index
 */
const startLesson = index => {
  const lesson = TUTORIAL[index];
  const key = tutorialKey(lesson.id);
  const pending = store.pending(key) ? pendingPractice.get(key) : null;
  if (pending) {
    nextGeneration();
    return play(pending);
  }
  const raw = store.read(key).value;
  const previous = restoreStored(raw, key);
  const same =
    previous?.practice === lesson.technique &&
    /** @type {{ example?: unknown }} */ (raw).example === lessonExample(lesson) &&
    practiceScene(previous) &&
    !isFinished(finishedAttempts(), previous);
  const g = same ? previous : createPractice(lesson.technique, lesson.example);
  if (!g) return;
  courseStep = null;
  originOf.set(g, { kind: "tutorial", step: lesson.id });
  nextGeneration();
  play(g);
};

/**
 * 오늘의 퍼즐: 푸는 중이면 이어서, 아니면 그날 판을 새로(이미 풀었어도 다시 풀 수 있다 — 기록은 더 빠를 때만 바뀐다)
 * @param {string} [key] 날짜(공유 링크로 연 지난 날짜). 없으면 오늘
 */
const startDaily = (key = todayKey()) => {
  if (isFutureDaily(key)) return reportFutureDaily();
  const p = dailyPuzzle(key);
  startNew(p.seed, p.difficulty, key);
};

const showMenu = () => {
  if (game.editorChanged) {
    confirmChange("입력한 판 버리기", "메뉴로 가면 편집 중인 숫자가 사라져요.", "판 버리기", "정말 버리기", exitToMenu);
    return;
  }
  exitToMenu();
};

const exitToMenu = () => {
  nextGeneration();
  if (document.body.dataset.screen === "play") game.leave();
  showScreen("menu");
  $("session-title").textContent = "";
  refreshHome();
  /** @type {HTMLElement | null} */ (
    document.querySelector("#continue-card:not([hidden]) #continue-game, #mode-list .menu-row")
  )?.focus({
    preventScroll: true,
  });
};

// ---- 공유 링크 ----

/** @param {Game} g @param {string} text */
const shareGame = async (g, text) => {
  const result = await shareLink({ title: "Sudoku", text, url: linkUrl(linkHash(g)) });
  const notes = {
    shared: "공유했어요.",
    copied: "링크를 복사했어요. 붙여 넣어 보내 보세요.",
    cancelled: "",
    failed: `복사하지 못했어요. 이 주소를 보내 주세요: ${linkUrl(linkHash(g))}`,
  };
  if (notes[result]) game.notify(notes[result]);
};

// 머리글 공유: 지금 푸는 판의 링크
$("share-game").addEventListener("click", () => {
  const g = game.current ?? lastWin;
  if (g) shareGame(g, `Sudoku ${puzzleName(g)} — 같은 판을 풀어 보세요.`);
});
const printDialog = /** @type {HTMLDialogElement} */ ($("print-dialog"));
$("print-game").addEventListener("click", () => {
  const g = game.printable;
  if (!g) return;
  openPrint(printDialog, {
    nextSeed: randomSeed,
    source: {
      game: g,
      name: g.practice ? practiceTitle(g.practice) : puzzleName(g),
      view: { autoClear: settings.autoClearNotes, autoCandidates: settings.autoCandidates },
    },
  });
});
$("open-worksheet").addEventListener("click", () => openPrint(printDialog, { nextSeed: randomSeed }));
// 결과 카드 공유: 기록과 링크
game.onShareResult(() => {
  if (!lastWin) return;
  const g = lastWin;
  const parts = [formatTime(g.elapsed), g.hints ? `힌트 ${g.hints}` : "힌트 없이", `실수 ${g.mistakes}`];
  shareGame(g, `Sudoku ${puzzleName(g)} 완성 · ${parts.join(" · ")}`);
});

/** @typedef {import("./app/links.js").SharedPuzzle} SharedPuzzle */
const INCOMING_KEY = "sudoku.incoming";

/** @param {SharedPuzzle} link */
const sharedHash = link =>
  link.kind === "daily" ? `#daily=${link.key}` : link.kind === "grid" ? `#grid=${link.board.join("")}` : linkHash(link);

const storedIncoming = () => {
  try {
    return parseLink(sessionStorage.getItem(INCOMING_KEY) ?? "");
  } catch {
    return null;
  }
};

/** @type {SharedPuzzle | null} */
let incoming = null;

/** @param {SharedPuzzle} link */
const playLink = link => {
  if (link.kind === "daily") startDaily(link.key);
  else if (link.kind === "grid") openCustomBoard(link.board);
  else startNew(link.seed, link.difficulty);
};

/** @param {SharedPuzzle | null} link */
const setIncoming = link => {
  incoming = link;
  try {
    if (link) sessionStorage.setItem(INCOMING_KEY, sharedHash(link));
    else sessionStorage.removeItem(INCOMING_KEY);
  } catch {
    // 저장을 막은 브라우저에서도 현재 페이지에서는 받을 수 있다.
  }
  home.setIncoming(
    link && {
      title:
        link.kind === "daily"
          ? `오늘의 퍼즐 ${dailyLabel(link.key)}`
          : link.kind === "grid"
            ? "직접 입력한 퍼즐"
            : puzzleName(link),
      desc: "받은 판을 열 수 있어요.",
      onOpen: () => playLink(link),
    }
  );
};

const isFutureDaily = (/** @type {string} */ key) => key > todayKey();
const reportFutureDaily = () => {
  const text = "아직 열 수 없는 날짜예요.";
  if (document.body.dataset.screen === "play") game.notify(text);
  else notice(text);
};

/** @param {Game} g */
const resumeSaved = g => {
  if (g.daily && isFutureDaily(g.daily)) return reportFutureDaily();
  if (document.body.dataset.screen === "play" && game.current === g) return;
  nextGeneration();
  play(g);
};

/** @param {SharedPuzzle | null} link */
const openLink = link => {
  if (!link) return;
  if (link.kind === "daily" && isFutureDaily(link.key)) return reportFutureDaily();
  if (game.editing || document.querySelector("dialog[open]")) {
    setIncoming(link);
    if (game.editing) game.notify("받은 퍼즐이 있어요. 목록에서 열 수 있어요.");
    return;
  }
  const previous = findSaved(sharedHash(link));
  if (previous) return resumeSaved(previous);
  if (!saved || !hasProgress(saved)) return playLink(link);
  if (document.body.dataset.screen !== "menu") exitToMenu();
  setIncoming(link);
  notice("공유 링크로 받은 퍼즐이 있어요.");
};

/** @param {string} title @param {string} text @param {string} label @param {string} confirmLabel @param {() => void} onConfirm */
const confirmChange = (title, text, label, confirmLabel, onConfirm) => {
  const dialog = /** @type {HTMLDialogElement} */ ($("puzzle-confirm"));
  if (dialog.open) return;
  const confirm = confirmButton({
    id: "puzzle-confirm-action",
    label,
    confirmLabel,
    variant: "primary",
    onConfirm: () => {
      dialog.close();
      onConfirm();
    },
  });
  fillDialog(dialog, {
    title,
    body: el("div", {}, el("p", { id: "puzzle-confirm-details", class: "field-help", text })),
    notice: el("p", { class: "notice-slot", role: "status" }),
    actions: [confirm],
    closeId: "puzzle-confirm-cancel",
    closeLabel: "취소",
  });
  dialog.setAttribute("aria-describedby", "puzzle-confirm-details");
  dialog.showModal();
  $("puzzle-confirm-cancel").focus();
};

/** @param {string} key */
const findSaved = key => (saved && linkHash(saved) === key ? saved : library.get(key));

/**
 * 판을 현재 칸에 넣는 전환(설계 2.6 현재 → 보관함 → 새 판): 저장소의 지금 값을 읽어, 현재 칸의 다른 판(다른 탭이 넣은 판 포함)과
 * 이 탭이 저장하지 못한 판을 보관함에 넣고, 보관함의 이 판은 빼고, 이 판을 현재 칸에 쓴다 — 한 번에(저널) 쓴다.
 * 저장소에 같은 판이 있으면 그것(더 최근)을 연다. 이 탭이 저장하지 못한 그 판이거나 force(이 탭으로 계속)면 이 탭의 판.
 * 쓰지 못했을 때: 보관할 진행이 있었으면 열지 않는다(저장소는 그대로). 지킬 것이 없으면(막힌 저장소 · 진행 없는 판) S04 이전처럼
 * 메모리로 열고, 저장은 실패로 남아 다시 저장을 기다린다
 * @param {Game} g
 * @param {{ force?: boolean, token?: number }} [options]
 * @returns {Promise<Game | null>} 연 판(열지 않으면 null)
 */
const activatePuzzle = async (g, { force = false, token = generation } = {}) => {
  const key = linkHash(g);
  const { result, value } = await store.transaction(read => {
    if (leaving || token !== generation || (!force && store.status === "conflict")) return null;
    const unsaved = store.pending(KEYS.current) && saved ? saved : null;
    const done = new Set(normalizeAttempts(readIn(read, KEYS.attempts).value));
    const lib = parseLibrary(readIn(read, KEYS.library).value, done);
    const current = readIn(read, KEYS.current);
    const raw = current.value;
    if (!force && unsaved && current.text !== store.seen(KEYS.current)) {
      store.markConflict(KEYS.current, () => saveSlot(unsaved));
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
      if (!out || isFinished(done, out) || linkHash(out) === key || !hasProgress(out)) continue;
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
  });
  if (leaving || token !== generation || (result === "ok" && !value)) return null;
  if (result !== "ok" || !value) {
    const denied = store.read(KEYS.current).state === "denied";
    if (force || (value ? value.mustKeep : !denied)) return null;
    store.note(KEYS.current, value?.basis ?? null);
    persistGame(value?.next ?? g);
    return saved;
  }
  library = value.lib.games;
  saved = value.next;
  storedAttempts.add(saved);
  store.drop(KEYS.current);
  return value.next;
};

/**
 * 해법 연습 판을 그 칸에 넣는다(새 판이면 칸의 앞 판을 바꾼다). 칸에 읽지 못한 판이 있으면 원문을 먼저 따로 남긴다
 * @param {Game} g @param {number} [token] @param {boolean} [force]
 * @returns {Promise<Game | null>}
 */
const activatePractice = async (g, token = generation, force = false) => {
  const key = slotKey(g);
  const { result, value } = await store.transaction(read => {
    if (leaving || token !== generation || (!force && store.status === "conflict")) return null;
    const pending = pendingPractice.get(key);
    const slot = readIn(read, key);
    if (!force && pending && store.pending(key) && slot.text !== store.seen(key)) {
      store.markConflict(key, () => saveSlot(pending));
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
    const origin = originOf.get(g);
    if (origin) originOf.set(next, origin);
    keepSlotText(key, slot);
    return { writes: { [key]: slotValue(next) }, value: { next, basis: slot.text } };
  });
  if (leaving || token !== generation || (result === "ok" && !value)) return null;
  if (result !== "ok") {
    // 칸의 원문을 지키지 못했으면 열지 않는다. 쓰기만 거절됐거나 저장소가 막혔으면 메모리로 연다(저장은 다시 저장을 기다린다)
    if (force || (!value && store.read(key).state !== "denied")) return null;
    store.note(key, value?.basis ?? null);
    const next = value?.next ?? g;
    persistGame(next);
    return next;
  }
  pendingPractice.delete(key);
  store.drop(key);
  if (value) storedAttempts.add(value.next);
  return value?.next ?? null;
};

/**
 * 끝낸 판의 기록을 계산한다(저장소에 쓰지 않는다): 같은 풀이 시도를 이미 기록했으면(duplicate) 다시 세지 않는다
 * @param {Game} g @param {number | null} stage 코스 퍼즐 단계
 * @param {{ records: import("./core/records.js").Records, course: ReturnType<typeof normalizeCourse>, done: string[] }} now
 * @param {boolean} [expired]
 */
const scoreWin = (g, stage, now, expired = false) => scoreLedger(g, stage, now, { expired, today: todayKey() });

/**
 * @param {Game} g @param {number | null} stage
 * @param {(key: string) => import("./app/storage.js").ReadResult} read
 */
const planFinish = (g, stage, read, preserve = true, completedAt = Date.now()) => {
  const id = g.attemptId ?? "";
  const key = linkHash(g);
  const done = normalizeAttempts(read(KEYS.attempts).value);
  const slot = read(slotKey(g));
  const there = restoreGame(slot.value, DIFFICULTY_ORDER);
  const ownsSlot = Boolean(there && ensureAttempt(there, slot.value).attemptId === id);
  const lib = g.practice ? null : parseLibrary(read(KEYS.library).value, new Set(done), preserve);
  const ownsArchive = lib?.games.get(key)?.attemptId === id;
  // 최근 ID에서 빠진 뒤 남아 있던 탭도 다시 집계하지 않는다. 저장이 한 번도 안 된 판은 완료를 시도할 수 있다.
  const expired = storedAttempts.has(g) && done.length >= ATTEMPTS_KEEP && !ownsSlot && !ownsArchive;
  const now = {
    records: normalizeRecords(read(KEYS.records).value, DIFFICULTY_ORDER),
    course: normalizeCourse(read(KEYS.course).value),
    done,
  };
  const score = scoreWin(g, stage, now, expired);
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
      independent: g.hints === 0 && outcomeOf.get(g)?.direct !== false,
      at: completedAt,
    });
    writes[KEYS.skills] = skillsValue(nextSkills);
  }
  return { writes, value: { score, lib, skills: nextSkills } };
};

/** @type {Map<string, {game: Game, stage: number | null, completedAt: number}>} */
const pendingFinishes = new Map();

/**
 * 완료 전환(설계 2.6 완료 → 진행 삭제): 저장소의 지금 기록에 이 판을 더하고, 끝낸 시도 ID를 남기고, 이 시도의 판을 지운다 — 한 번에.
 * 같은 시도를 다른 탭이 먼저 기록했으면 세지 않고 판만 지운다. 저장소가 거절하면 이 탭의 기록으로 결과를 보이고,
 * 다시 저장할 때 저장소의 그때 기록에 더한다(끝낸 시도 ID와 같이 쓰므로 두 번 세지 않는다)
 * @param {Game} g @param {number | null} stage
 */
const finishGame = async (g, stage) => {
  const id = g.attemptId ?? "";
  const completedAt = Date.now();
  pendingFinishes.set(id, { game: g, stage, completedAt });
  /** @type {ReturnType<typeof scoreWin> | null} */
  let first = null;
  const job = async () => {
    const out = await store.transaction(read =>
      leaving ? null : planFinish(g, stage, key => readIn(read, key), true, completedAt)
    );
    if (out.result === "ok" && out.value) {
      winEpoch++;
      records = out.value.score.records;
      course = out.value.score.course;
      if (out.value.lib) library = out.value.lib.games;
      if (out.value.skills) skills = out.value.skills;
      first ??= out.value.score;
      pendingFinishes.delete(id);
    }
    return out.result;
  };
  // 끝낸 판은 더 저장하지 않는다(저장하지 못하고 기다리던 수·엇갈린 칸도 이 전환이 대신한다)
  store.drop(slotKey(g));
  if (pendingPractice.get(slotKey(g)) === g) pendingPractice.delete(slotKey(g));
  if (saved && saved.attemptId === id) saved = null;
  await store.keepAsync(`finish:${id}`, job);
  if (first) return first;
  const fallback = scoreWin(g, stage, { records, course, done: normalizeAttempts(store.read(KEYS.attempts).value) });
  records = fallback.records;
  course = fallback.course;
  return fallback;
};

/**
 * 보관함·현재 칸에서 그 판을 지운다(손댄 판이면 연속 완료도 끊는다) — 저장소의 지금 값으로 한 번에
 * @param {Game} g
 * @returns {Promise<boolean>} 지웠는가
 */
const deleteSaved = async g => {
  const key = linkHash(g);
  const { result, value } = await store.transaction(read => {
    const lib = parseLibrary(readIn(read, KEYS.library).value, new Set(normalizeAttempts(read(KEYS.attempts).value)));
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
    const before = normalizeRecords(readIn(read, KEYS.records).value, DIFFICULTY_ORDER);
    const after = abandonRecords(before, g, "discard");
    const next = after === before ? null : after;
    if (next) writes[KEYS.records] = next;
    return { writes, value: { lib, next } };
  });
  if (result !== "ok" || !value) return false;
  library = value.lib.games;
  if (value.next) records = value.next;
  if (saved && saved.attemptId === g.attemptId) {
    saved = null;
    store.drop(KEYS.current);
  }
  return true;
};

// ---- 보관·삭제·다시 시작·고정 (설계 §4-3·§4-4) ----

/**
 * 같은 판을 처음부터: 원본 격자로 새 시도를 만든다(시간·실수·힌트·메모·색·되돌리기·체크포인트·탐색 맥락을 처음으로).
 * 값·메모를 손댄 일반·일일 판은 연속 완료도 끊긴다(§6-3) — 새 판의 저장과 기록은 같은 전환 하나로 쓴다.
 * 쓰지 못하면(거절·충돌) 판은 그대로이고 false
 * @param {Game} g
 * @returns {Promise<boolean>}
 */
const restartPuzzle = async g => {
  const next = restoreGame(serializeGame(g), DIFFICULTY_ORDER);
  if (!next || g.practice || saved !== g) return false;
  restartGame(next);
  next.attemptId = newAttemptId();
  stampPlayed(next);
  const { result, value } = await store.transaction(read => {
    if (leaving || saved !== g) return null;
    const stored = normalizeRecords(readIn(read, KEYS.records).value, DIFFICULTY_ORDER);
    const after = abandonRecords(stored, g, "restart");
    /** @type {Record<string, unknown>} */
    const writes = { [KEYS.current]: serializeGame(next) };
    if (after !== stored) writes[KEYS.records] = after;
    return { writes, guard: [KEYS.current], value: after };
  });
  if (result !== "ok" || !value) return false;
  records = value;
  restartGame(g);
  g.attemptId = next.attemptId;
  g.lastPlayedAt = next.lastPlayedAt;
  storedAttempts.add(g);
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
  const epoch = winEpoch;
  void store.keepAsync(`fail:${g.attemptId}`, async () => {
    if (epoch !== winEpoch) return "ok";
    const out = await store.transaction(read => {
      const stored = normalizeRecords(readIn(read, KEYS.records).value, DIFFICULTY_ORDER);
      const after = abandonRecords(stored, g, "fail");
      return after === stored ? null : { writes: { [KEYS.records]: after }, value: null };
    });
    return out.result;
  });
};

/**
 * 보관하고 메뉴로: 지금 판을 저장하고(마지막 플레이 시각 갱신) 메뉴로 간다. 확인은 없다. 저장하지 못하면 판 화면에 남는다
 * @param {Game} g
 * @returns {Promise<boolean>}
 */
const archiveToMenu = async g => {
  stampPlayed(g);
  game.persist();
  if (saved === g && (await saveSlot(g)) !== "ok") return false;
  exitToMenu();
  return true;
};

/**
 * 삭제하고 메뉴로(UI가 두 번 눌러 확정한 뒤): 이 판의 현재 칸·보관함 판을 지운다. 지운 판은 화면을 떠나며 다시 저장되지 않는다.
 * 지우지 못하면 판은 그대로이고 false
 * @param {Game} g
 * @returns {Promise<boolean>}
 */
const discardToMenu = async g => {
  if (!(await deleteSaved(g))) return false;
  discarded.add(g);
  exitToMenu();
  return true;
};

/** 저장소의 즐겨찾기(읽을 때마다 저장소의 지금 값) */
const favoritesNow = () => normalizeFavorites(store.read(KEYS.favorites).value);
const historyNow = () => normalizeHistory(store.read(KEYS.history).value);

/**
 * 원본 퍼즐을 즐겨찾기에 넣거나 뺀다(보관함 고정·집계·이력과 독립)
 * @param {import("./core/ledger.js").Original} original @param {boolean} on
 * @returns {Promise<"ok" | "full" | "failed">}
 */
const setFavorite = async (original, on) => {
  const { result, value } = await store.transaction(read => {
    const now = normalizeFavorites(readIn(read, KEYS.favorites).value);
    const next = on ? addFavorite(now, original, Date.now()) : removeFavorite(now, original.puzzle);
    return next ? { writes: { [KEYS.favorites]: favoritesValue(next) }, value: "ok" } : { writes: {}, value: "full" };
  });
  return result === "ok" ? /** @type {"ok" | "full"} */ (value ?? "ok") : "failed";
};

/** @param {string} attemptId */
const removeFromHistory = async attemptId => {
  const { result } = await store.transaction(read => ({
    writes: {
      [KEYS.history]: historyValue(removeHistory(normalizeHistory(readIn(read, KEYS.history).value), attemptId)),
    },
    value: null,
  }));
  return result === "ok";
};

/**
 * 보관함에서 판을 고정하거나 푼다(마지막 플레이 시각은 바꾸지 않는다)
 * @param {Game} g @param {boolean} on
 * @returns {Promise<boolean>}
 */
const pinGame = async (g, on) => {
  if (saved && saved.attemptId === g.attemptId) {
    const prior = saved.pinned;
    const setPin = (/** @type {boolean | undefined} */ value) => {
      if (value) saved.pinned = true;
      else delete saved.pinned;
    };
    setPin(on);
    if ((await saveSlot(saved)) === "ok") return true;
    setPin(prior);
    return false;
  }
  const { result, value } = await store.transaction(read => {
    const lib = parseLibrary(readIn(read, KEYS.library).value, new Set(normalizeAttempts(read(KEYS.attempts).value)));
    const target = [...lib.games.values()].find(x => x.attemptId === g.attemptId);
    if (!target) return null;
    if (on) target.pinned = true;
    else delete target.pinned;
    return { writes: { [KEYS.library]: libraryValue(lib.games, lib.keep) }, value: lib };
  });
  if (result !== "ok" || !value) return false;
  library = value.games;
  if (on) g.pinned = true;
  else delete g.pinned;
  return true;
};

const showLibrary = () => {
  const dialog = /** @type {HTMLDialogElement} */ ($("library"));
  openLibrary(dialog, {
    games: () => {
      const entries = [...library.values()].reverse().filter(g => g.daily === null || !isFutureDaily(g.daily));
      if (saved && (!saved.daily || !isFutureDaily(saved.daily))) entries.unshift(saved);
      return entries;
    },
    isLast: g => saved === g,
    onOpen: g => resumeSaved(g),
    onDelete: async g => {
      if (!(await deleteSaved(g))) return false;
      refreshHome();
      return true;
    },
    onPin: async (g, on) => {
      const ok = await pinGame(g, on);
      if (ok) refreshHome();
      return ok;
    },
  });
};

const showHistory = (start = "history") =>
  openHistory(/** @type {HTMLDialogElement} */ ($("history")), {
    start: /** @type {"history" | "favorites"} */ (start),
    history: () => historyNow().items,
    favorites: () => favoritesNow().items,
    showMistakes: settings.showMistakes,
    onPlay: original => playOriginal(original),
    onFavorite: setFavorite,
    onRemoveHistory: removeFromHistory,
  });

// ---- 직접 입력 ----
/** @param {Extract<import("./core/custom.js").CustomCheck, { ok: true }>} check @param {() => void} [accepted] */
const startCustom = async (check, accepted) => {
  const previous = findSaved(`#grid=${check.puzzle.join("")}`);
  if (previous) {
    accepted?.();
    return resumeSaved(previous);
  }
  nextGeneration();
  const opened = await play(
    createGame(check.seed, check.difficulty, {
      puzzle: check.puzzle,
      solution: check.solution,
      rating: check.rating,
      custom: true,
    })
  );
  if (!opened) return;
  accepted?.();
  if (!check.logical) game.notify("논리 해법만으로 끝까지 풀리지 않아 막히면 힌트가 답을 알려 줘요.");
};

/** 편집 화면: 빈 판(또는 고칠 판)에 힌트를 넣는다. 진행 중인 판은 그대로 남는다 @param {number[]} [board] @param {string} [message] */
const startEditor = (board, message = "") => {
  enterPlay();
  $("session-title").replaceChildren(el("span", { text: "직접 입력 · 판에 힌트 넣기" }));
  game.edit(board, message || "힌트를 넣고 검사하고 시작을 누르세요. 빈칸은 비워 두면 돼요.");
};

/** 붙여 넣은 판·링크의 판: 통과하면 시작, 아니면 편집 화면에서 고친다. @param {number[]} board @param {() => void} [accepted] */
const openCustomBoard = async (board, accepted) => {
  const check = checkCustom(board);
  if (check.ok) await startCustom(check, accepted);
  else {
    if (incoming?.kind === "grid" && incoming.board.join("") === board.join("")) setIncoming(null);
    startEditor(board, customProblem(check));
    accepted?.();
  }
};

const settingsDialog = mountSettings(/** @type {HTMLDialogElement} */ ($("settings")), {
  getSettings: () => settings,
  onChange: next => {
    settings = next;
    saveSettings();
    applyScheme(settings.scheme);
    applyPad(settings.pad);
    game.refresh();
  },
});
const showSettings = () => settingsDialog.open();
const showHelp = () =>
  openHelp(/** @type {HTMLDialogElement} */ ($("help")), settings.keymap, () => settingsDialog.open("keys"));
const showRecords = () =>
  openRecords(
    /** @type {HTMLDialogElement} */ ($("records")),
    achievementContext(),
    async () => {
      const empty = normalizeRecords(null, DIFFICULTY_ORDER);
      const { result } = await store.transaction(() => ({ writes: { [KEYS.records]: empty }, value: null }));
      if (result !== "ok") return null;
      records = empty;
      refreshHome();
      return achievementContext();
    },
    {
      onExport: exportBackup,
      onCheck: text => readBackup(text, DIFFICULTY_ORDER),
      // 백업으로 바꾼 뒤에는 처음부터 다시 읽는다(설정·기록·진행 중인 판·연습 진행이 모두 바뀐다)
      onRestore: async data => {
        if (!(await restoreBackup(store, data))) return false;
        reloadApp();
        return true;
      },
    }
  );
/** 코스 한 단계: 해법 연습 판 또는 정해진 번호의 퍼즐(손댄 그 판이 있으면 이어서) */
const startCourse = (/** @type {number} */ index) => {
  const stage = COURSE[index];
  courseStep = index;
  if (stage.kind === "practice") return startPractice(stage.technique, { origin: { kind: "course", stage: index } });
  return startNew(stage.seed, stage.difficulty);
};
const showCourse = () =>
  openCourse(/** @type {HTMLDialogElement} */ ($("course")), {
    progress: courseNow(),
    // 잠긴 해법 익히기 단계는 해법 상세를 코스 목록 위에 열고(읽기 전용), "연습하기"를 눌러야 시작한다. 그 밖에는 바로 연다
    onPick: (index, free) => {
      const stage = COURSE[index];
      if (free && stage.kind === "practice")
        return showTechnique(stage.technique, { kind: "course", stage: index }, "코스로");
      startCourse(index);
    },
  });
/** 열려 있는 학습 창(도감·퀴즈·코스)을 닫는다 — 연습을 시작하기 전에 */
const closeLearningDialogs = () => {
  const ids = ["technique", "glossary", "quiz", "course", "tutorial"];
  for (const dialog of ids.map(id => /** @type {HTMLDialogElement} */ ($(id)))) dialog.close();
};
/**
 * 해법 상세(읽기 전용)를 연다. "연습하기"를 눌러야 연습이 시작되고, 닫으면 열었던 곳으로 돌아온다(설계 §7-1)
 * @param {string} id @param {LearningOrigin} origin @param {string} [returnLabel]
 */
const showTechnique = (id, origin, returnLabel) =>
  openTechnique(/** @type {HTMLDialogElement} */ ($("technique")), {
    id,
    practiced: practiced(id),
    progress: skillOf(skills, id),
    returnLabel,
    onPractice: technique => {
      closeLearningDialogs();
      if (origin.kind === "course") startCourse(origin.stage);
      else openPractice(technique, origin);
    },
  });
/** 해법 연습을 따로 연다(배우기·코스 밖에서 — 도감·퀴즈) @param {string} id @param {LearningOrigin} origin */
const openPractice = (id, origin) => {
  courseStep = null;
  startPractice(id, { origin });
};
const showGlossary = () =>
  openGlossary(/** @type {HTMLDialogElement} */ ($("glossary")), {
    practiced,
    level: id => skillLevel(practiced(id), skillOf(skills, id)),
    onOpen: id => showTechnique(id, { kind: "glossary" }, "도감으로"),
  });
/**
 * 퀴즈 라운드를 저장한다(마지막에 바꾼 것이 남는다). 답한 문제의 판정·보기가 그대로 저장되어 새로고침해도 다시 채점하지 않는다
 * @param {import("./core/quiz-session.js").QuizSession} next
 */
const saveQuiz = next => {
  quiz = next;
  void store.keepAsync(KEYS.quiz, async () => {
    const out = await store.transaction(() => (leaving ? null : { writes: { [KEYS.quiz]: quiz }, value: null }));
    return out.result;
  });
};
const showQuiz = () =>
  openQuiz(/** @type {HTMLDialogElement} */ ($("quiz")), {
    session: quiz,
    save: saveQuiz,
    onPractice: (id, round) => {
      closeLearningDialogs();
      openPractice(id, { kind: "quiz", round });
    },
    onTechnique: (id, round) => showTechnique(id, { kind: "quiz", round }, "퀴즈로"),
  });
const showTutorial = () =>
  openTutorial(/** @type {HTMLDialogElement} */ ($("tutorial")), {
    progress: tutorialProgress(practiced),
    onPick: startLesson,
  });
/** 열려 있는 달력을 지금 상태로 다시 그린다(닫혀 있으면 아무것도 하지 않는다) @type {() => void} */
let refreshCalendar = () => {};
// 오늘의 퍼즐 달력: 지난 날짜를 골라 그날 판을 푼다(기록은 그날 것으로 남는다)
const showCalendar = () => {
  ({ refresh: refreshCalendar } = openCalendar(/** @type {HTMLDialogElement} */ ($("calendar")), {
    state: () => ({ today: todayKey(), records, playing: dailyPlaying() }),
    onPick: key => startDaily(key),
  }));
};

/**
 * 날짜가 바뀌었으면(자정 · 기기 시계 변경) 홈과 열린 달력을 다시 그린다. 푸는 중인 판은 바꾸지 않는다(설계 §4-5).
 * 다음 자정까지 기다리되 한 시간보다 오래 기다리지 않고(시계가 바뀌어도 늦지 않게), 탭으로 돌아올 때도 본다
 */
const DAY_CHECK_MAX = 60 * 60 * 1000;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let dayTimer;
const checkDay = () => {
  clearTimeout(dayTimer);
  if (todayKey() !== shownDay) {
    if (document.body.dataset.screen === "menu") refreshHome();
    else shownDay = todayKey();
    refreshCalendar();
  }
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  dayTimer = setTimeout(checkDay, Math.min(midnight.getTime() - now.getTime() + 1000, DAY_CHECK_MAX));
};

$("go-home").addEventListener("click", showMenu);
// 이스터 에그: 로고를 빠르게 일곱 번 누르면 Easter Monster(직접 입력 판으로 열고, 풀던 판이 있으면 이어서)
watchTaps($("go-home"), async () => {
  await openCustomBoard([...EASTER_MONSTER].map(Number));
  game.notify(EASTER_MESSAGE);
});
$("open-settings").addEventListener("click", showSettings);
$("open-help").addEventListener("click", showHelp);
$("open-records").addEventListener("click", showRecords);
$("open-library").addEventListener("click", showLibrary);
$("open-history").addEventListener("click", () => showHistory());
$("open-calendar").addEventListener("click", showCalendar);

// 창을 닫거나 다른 곳으로 가기 전에 진행 중인 판(흐른 시간 포함)을 저장한다
window.addEventListener("pagehide", () => {
  if (document.body.dataset.screen === "play") game.persist();
});

// ---- 저장 상태(S04): 저장 실패 · 다른 탭과의 충돌 ----

/** 저장하지 못하고 메모리에만 있는 값: 백업 파일에 저장소의 값 대신 담는다(탭을 닫기 전에 받아 둘 수 있게) */
const exportBackup = () => {
  if (document.body.dataset.screen === "play") game.persist();
  return downloadBackup(store, data => {
    const current = data[KEYS.current];
    if (current != null && !restoreGame(current, DIFFICULTY_ORDER)) {
      const storedLibrary = data[KEYS.library];
      const lib = Array.isArray(storedLibrary) ? storedLibrary : [];
      if (!lib.some(raw => JSON.stringify(raw) === JSON.stringify(current))) data[KEYS.library] = [...lib, current];
      delete data[KEYS.current];
    }
    if (store.pending(KEYS.settings)) data[KEYS.settings] = settings;
    if (store.pending(KEYS.current) && saved) data[KEYS.current] = serializeGame(saved);
    for (const [key, g] of pendingPractice) if (store.pending(key)) data[key] = slotValue(g);
    // 완료가 실패한 경우 지금 디스크 기록을 기준으로 백업 안에서만 전환을 재생한다.
    for (const { game: won, stage, completedAt } of pendingFinishes.values()) {
      const { writes } = planFinish(
        won,
        stage,
        key => parseStored(JSON.stringify(data[key]) ?? null),
        false,
        completedAt
      );
      Object.assign(data, writes);
    }
  });
};

/** 저장된 것으로 다시 연다(이 탭은 더 쓰지 않는다 — 창을 닫을 때의 저장이 저장된 것을 덮지 않게) */
const reloadApp = () => {
  leaving = true;
  location.reload();
};

/** 다른 탭과 엇갈린 칸을 이 탭의 판으로 다시 쓴다(현재 칸의 다른 판은 보관함으로) @returns {Promise<boolean>} */
const takeOver = async () => {
  const id = store.conflictId;
  if (id === KEYS.current && saved) return Boolean(await activatePuzzle(saved, { force: true }));
  const practice = id === null ? null : pendingPractice.get(id);
  if (practice) return Boolean(await activatePractice(practice, generation, true));
  return false;
};

const saveStatus = mountSaveStatus({
  store,
  announce,
  onBackup: exportBackup,
  onTakeOver: takeOver,
  onReload: reloadApp,
});

/**
 * 다른 탭이 바꾼 것을 읽는다(storage 이벤트 · 이 탭으로 돌아올 때). 이 탭이 쓰던 판의 칸이 바뀌었으면
 * 덮어쓰지 않고 충돌로 멈춘다. 이 탭이 아직 저장하지 못한 값은 그대로 둔다
 */
const readOtherTabs = () => {
  if (leaving) return;
  const changed = (/** @type {string} */ key) => store.text(key) !== store.seen(key) && !store.pending(key);
  if (changed(KEYS.settings)) {
    settings = normalizeSettings(loadKept(KEYS.settings));
    applyScheme(settings.scheme);
    applyPad(settings.pad);
    game.refresh();
  }
  if (changed(KEYS.records)) records = normalizeRecords(loadKept(KEYS.records), DIFFICULTY_ORDER);
  if (changed(KEYS.course)) course = normalizeCourse(loadKept(KEYS.course));
  if (changed(KEYS.skills)) skills = normalizeSkills(loadKept(KEYS.skills));
  if (changed(KEYS.quiz)) quiz = normalizeSession(loadKept(KEYS.quiz));
  if (changed(KEYS.library)) library = parseLibrary(loadKept(KEYS.library), finishedAttempts()).games;
  const playing = game.current;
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
      store.markConflict(key, () => saveSlot(mine));
    } else if (key === KEYS.current) {
      const g = restoreStored(loadKept(KEYS.current), KEYS.current);
      saved = g && !isFinished(finishedAttempts(), g) ? g : null;
    }
  }
  if (document.body.dataset.screen === "menu") refreshHome();
  refreshCalendar();
};
const syncOtherTabs = () => {
  if (store.text(KEYS.journal) === null) readOtherTabs();
  else
    void store.transaction(() => {
      readOtherTabs();
      return null;
    });
};
let syncQueued = false;
window.addEventListener("storage", () => {
  if (syncQueued) return;
  syncQueued = true;
  setTimeout(() => {
    syncQueued = false;
    syncOtherTabs();
  }, 0);
});
window.addEventListener("focus", () => {
  syncOtherTabs();
  checkDay();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  syncOtherTabs();
  checkDay();
});

// ---- 브라우저·휴대폰 뒤로가기(tetri-sharp와 같은 방식) ----
// 게임 화면이거나 대화상자가 열려 있으면 기록에 칸 하나(BACK_KEY)를 넣어 둔다. 뒤로가기는 그 칸을 빼면서
// 페이지를 떠나는 대신 앱 안에서 한 단계 물러난다: 대화상자 닫기 → 힌트 닫기 → 다중 선택 해제 → 일시정지 → 메뉴.
// 첫 화면에 대화상자 없이 있을 때만 원래대로 페이지를 떠난다. 진행 중인 판은 늘 저장돼 있어 메뉴로 가도 잃지 않는다.
const BACK_KEY = "sudokuBack";
/** 앱이 칸을 치우려고 부른 history.back()의 popstate 수(사용자의 뒤로가기와 구분) */
let ignoredPops = 0;
const backGuarded = () => history.state?.[BACK_KEY] === true;
const needsBackGuard = () => document.body.dataset.screen !== "menu" || document.querySelector("dialog[open]") !== null;
const syncBackGuard = () => {
  if (ignoredPops) return;
  try {
    if (needsBackGuard() && !backGuarded()) history.pushState({ ...(history.state ?? {}), [BACK_KEY]: true }, "");
    else if (!needsBackGuard() && backGuarded()) {
      ignoredPops++;
      history.back();
    }
  } catch {
    /* 기록을 바꿀 수 없는 환경이면 뒤로가기는 원래대로 페이지를 떠난다 */
  }
};

/** 뒤로가기 한 번: 맨 위 대화상자부터 닫고, 게임 화면이면 한 단계씩, 더 없으면 메뉴로 */
const goBackInApp = () => {
  const top = /** @type {HTMLDialogElement[]} */ ([...document.querySelectorAll("dialog[open]")]).at(-1);
  if (top) {
    // requestClose는 Esc처럼 cancel을 거쳐 닫는다(키 입력을 기다리는 중이면 대화상자가 닫기를 막는다)
    const dialog = /** @type {any} */ (top);
    if (typeof dialog.requestClose === "function") dialog.requestClose();
    else top.close();
    return;
  }
  if (document.body.dataset.screen === "play" && !game.back()) showMenu();
};

// ---- 풀이 시계와 관리 창(설계 §4-7) ----
// 풀이 도구(후보 도구·체크포인트)는 풀이라 시계가 흐른다. 설정·도움말·기록·인쇄·저장 상태 같은 그 밖의 창이 하나라도 열려 있으면
// 시계를 멈추고 판을 가린다. 창마다가 아니라 "관리 창이 열려 있는가"로 맞추므로 겹쳐 열거나 Esc로 닫아도 같다
const SOLVING_DIALOGS = new Set(["play-tools"]);
const syncClockHold = () => {
  const managing = [...document.querySelectorAll("dialog[open]")].some(d => !SOLVING_DIALOGS.has(d.id));
  if (managing) game.hold("dialog");
  else game.release("dialog");
};
window.addEventListener("beforeprint", () => game.hold("print"));
window.addEventListener("afterprint", () => game.release("print"));

// 화면(body[data-screen])이 바뀌거나 대화상자가 열리고 닫힐 때마다 칸과 시계를 맞춘다
new MutationObserver(() => {
  syncBackGuard();
  syncClockHold();
}).observe(document.body, {
  subtree: true,
  attributes: true,
  attributeFilter: ["open", "data-screen"],
});

window.addEventListener("popstate", () => {
  if (ignoredPops) {
    ignoredPops--;
    syncBackGuard();
    return;
  }
  goBackInApp();
  syncBackGuard();
});

refreshHome();
checkDay();
// DC-08: 읽지 못한 저장값은 덮어쓰기 전에 원문을 따로 남겼다 — 조용히 넘어가지 않고 알린다
if (store.quarantined) notice("읽지 못한 저장값이 있어 원문을 따로 남겨 두었어요. 백업 파일에도 함께 담겨요.");
syncBackGuard();
const initialLink = takeLink();
const previousLink = storedIncoming();
if (previousLink && (previousLink.kind !== "daily" || !isFutureDaily(previousLink.key))) setIncoming(previousLink);
openLink(initialLink);
// 이미 열려 있는 앱에서 공유 링크를 열면 해시만 바뀐다
window.addEventListener("hashchange", () => openLink(takeLink()));

// 설치형 앱(GitHub Pages 배포본): 매니페스트가 걸려 있을 때만 서비스 워커를 등록한다 → 한 번 열면 오프라인에서도 열린다.
// 한 파일 배포본(파일로 열기)·개발용에는 매니페스트가 없어서 등록하지 않는다.
if (
  "serviceWorker" in navigator &&
  document.querySelector('link[rel="manifest"]') &&
  location.protocol.startsWith("http")
) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    /* 등록이 안 돼도 게임은 그대로 된다 */
  });
}
