// 시작점: 저장된 설정·기록·진행 중인 판을 읽고, 첫 화면과 게임 화면을 오간다.
import { EASTER_MESSAGE, EASTER_MONSTER, watchTaps } from "./ui/easter-egg.js";
import { hydrateIcons } from "./ui/icons.js";
import { byId as $, el } from "./ui/dom.js";
import { fillDialog } from "./ui/dialog-layout.js";
import { confirmButton } from "./ui/components.js";
import { mountHome } from "./ui/home.js";
import {
  DIFFICULTY_ORDER,
  challengeName,
  levelName,
  practiceTitle,
  puzzleName,
  titleParts,
} from "./ui/puzzle-names.js";
import { mountGame } from "./ui/game.js";
import { mountSettings, openHelp, openRecords } from "./ui/dialogs.js";
import { openLibrary } from "./ui/library.js";
import { openHistory } from "./ui/history.js";
import { openCalendar } from "./ui/calendar.js";
import { openTutorial, tutorialRow } from "./ui/tutorial.js";
import { glossaryRow, openGlossary } from "./ui/glossary.js";
import { openTechnique } from "./ui/technique.js";
import { openQuiz, quizRow } from "./ui/quiz.js";
import { openPrint } from "./ui/print.js";
import { courseRow, openCourse, stageTitle } from "./ui/course.js";
import { COURSE, COURSE_INTRO, courseProgress, coursePuzzleIndex, isCourseGame } from "./core/course.js";
import { TUTORIAL, lessonExample, tutorialProgress } from "./core/tutorial.js";
import { normalizeOrigin } from "./core/learning.js";
import { skillLevel, skillOf } from "./core/skills.js";
import { KEYS, storageArea } from "./app/storage.js";
import { createStore } from "./app/store.js";
import { takeStartup } from "./app/startup-handoff.js";
import { ensureAttempt, newAttemptId } from "./app/attempt.js";
import { createPersistence, isFinished } from "./app/persistence.js";
import { createPracticeSlots, practiceKey, tutorialKey } from "./app/practice-slots.js";
import { createCompletion } from "./app/completion.js";
import { createSession, stampPlayed } from "./app/session.js";
import { createCollections } from "./app/collections.js";
import { createGeneration } from "./app/generation.js";
import { describeSave } from "./ui/save-view.js";
import { mountSaveStatus } from "./ui/save-status.js";
import { isAbort, requestPractice, requestPuzzle } from "./app/generate-client.js";
import { applyPad, applyScheme, applyTheme, paintThemeColor } from "./app/settings.js";
import { dailyStreakOn, monthStamps, secondsFaster } from "./core/records.js";
import { dailyLabel, dailyPuzzle } from "./core/daily.js";
import { todayKey } from "./app/daily-date.js";
import {
  challengeOf,
  challengeSuffix,
  linkHash,
  linkUrl,
  readIncoming,
  shareLink,
  sharedHash,
  takeLink,
  writeIncoming,
} from "./app/links.js";
import { createChallenges } from "./app/challenges.js";
import { checkCustom, customProblem, parsePuzzleText } from "./core/custom.js";
import { formatTime } from "./core/time.js";
import { MAX_SEED, blankCount, createGame, emptyCount, hasProgress } from "./core/game.js";
import { completionSource, gameFromOriginal, isFavorite, originalOf, recentTimes } from "./core/ledger.js";
import { createPractice, practiceScene } from "./core/practice.js";
import { techniqueName, techniqueTier } from "./core/hint.js";
import { ALL_TECHNIQUES } from "./core/logic/extended.js";
import { newAchievements, nextAchievement } from "./core/achievements.js";
import { newThemes, shownTheme } from "./core/themes.js";
import { readBackup } from "./core/backup.js";
import { downloadBackup, restoreBackup } from "./app/backup.js";
import { installBrowserLifecycle } from "./ui/browser-lifecycle.js";
import { acquireWriter, loseWriter, reacquireWriter, releaseWriter, writerLease, writerStore } from "./app/writer.js";
import { showWriterScreen } from "./ui/writer-screen.js";

/** @typedef {import("./core/generator.js").Level} Difficulty */
/** @typedef {import("./core/game.js").Game} Game */
/** @typedef {import("./core/learning.js").LearningOrigin} LearningOrigin */

/**
 * 복구 파일 받기(읽기 전용): 신규 저장 권위에서만 연결한다. 공개 localStorage 제품에는 없다 — 비공개 검증 entry(js/startup-d4.js)가
 * 시작 인계로 넘긴 생성 함수로만 정한다(SAVE-01D4).
 * 아래 저장소 조립 구간을 통째로 바꾸는 시험 조립이 있어, 선언은 그 구간 밖에 둔다
 * @type {((signal: AbortSignal) => Promise<import("./ui/recovery-report.js").RecoveryOutcome>) | undefined}
 */
let requestRecovery;

/**
 * 저장 방식 전환 안내를 여는 함수. 공개 제품에는 없다(undefined → 설정의 데이터 분류에 명령이 나오지 않는다) —
 * 비공개 검증 entry가 옛 방식(localStorage)으로 시작했을 때만 정한다(docs/SAVE_01D3_DESIGN.md §12, SAVE_01D4_DESIGN.md §11 Q2).
 * 저장소 조립 구간 안에 두면 그 구간을 바꾸는 시험 조립이 선언을 잃으므로 구간 밖에 둔다
 * @type {(() => void) | undefined}
 */
let requestSwitch;

/**
 * 저장 시작 인계(js/app/startup-handoff.js): 공개 entry는 null → 아래에서 지금처럼 localStorage store를 만든다.
 * 비공개 검증 entry는 startSave()가 확인한 결과를 넘긴다 — 그 store 하나를 그대로 모든 소비자에게 쓴다(두 번째 store를 만들지 않는다).
 * 비공개 문서에서 인계가 없으면 여기서 예외로 멈춘다(저장소를 만들기 전). 아래 저장소 조립 구간을 통째로 바꾸는 시험 조립이 있어 구간 밖에 둔다
 */
const startup = takeStartup();

/**
 * 저장 탭 잠금의 권한(js/app/writer.js — SAVE-02). null이면 잠금을 얻지 않은 문서(Web Locks 없음 · 비공개 검증 build)라 지금처럼 저장한다.
 * 빼앗기면 넘겨준다. store가 저장 상태를 알리기 전에 받아야 하므로 저장소를 만들기 전에 등록한다
 */
const lease = writerLease();
lease?.addEventListener("abort", () => handOver(), { once: true });
const lock = writerStore();

/**
 * 이 탭의 저장 세션(js/app/store.js): 저장 상태(clean·dirty·failed·conflict), 판 칸의 덮어쓰기 막기(guard),
 * 여러 키를 한 번에 바꾸는 전환(저널 · Web Locks). 강제 종료로 남은 저널은 여기서 먼저 끝까지 쓴다(옛 방식에서만 —
 * IDB store에는 저널이 없다)
 */
const store =
  startup?.store ?? createStore({ area: storageArea(), locks: navigator.locks ?? null, tab: newAttemptId(), ...lock });
if (store.kind === "legacy") {
  store.previewRecovery();
  if (store.text(KEYS.journal) !== null)
    void store.keepAsync(KEYS.journal, async () => (await store.transaction(() => null)).result);
}

/** 저장 읽기 정책(js/app/persistence.js): 원문을 따로 남긴 뒤 메뉴 화면이면 알린다 */
const persistence = createPersistence({
  store,
  onQuarantined: () => {
    if (document.body.dataset.screen === "menu")
      notice("읽지 못한 저장값이 있어 원문을 따로 남겨 두었어요. 백업 파일에도 함께 담겨요.");
  },
});
const { readIn, restoreStored, finishedAttempts } = persistence;

/** 학습 슬롯 정책(js/app/practice-slots.js): 연습·튜토리얼 칸, 칸의 값, 판을 연 곳(출처), "끝냈다" 표시 */
const slots = createPracticeSlots({ store });
const { originOf, setOrigin, practiced, lessonOf } = slots;

/**
 * 저장 세션(js/app/session.js): 현재 칸·보관함·대기 판·완료 대기와 설정·기록·코스·skills·퀴즈 projection의 단일 소유자.
 * 시작 시 저장값을 기존 순서대로 읽는다(설정 → 기록 → 예전 판 보존 → 현재 칸 → 보관함 → 코스 → skills → 퀴즈)
 */
const session = createSession({
  store,
  persistence,
  slots,
  completion: createCompletion({ slots, parseLibrary: persistence.parseLibrary }),
});

// 비공개 검증 entry(공개 문서에는 없다): 세션이 생기자마자 알린다 — 이 뒤 조립이 실패하면 entry가 이 세션을 닫고(leave) 메모리를
// 복구 자료에 담는다(SAVE-01D4 P1-8). 판 화면의 값(game·courseStep)은 부를 때 읽는다(아직 없으면 복구 자료가 화면을 "읽지 못함"으로 남긴다)
if (startup)
  requestRecovery = startup.recovery({
    session,
    captureScreen: () => {
      const captured = game.recoveryView();
      return captured ? { game: captured, courseStep, courseFree } : null;
    },
  });

/** 즐겨찾기·완료 이력(js/app/collections.js): 세션 상태와 독립인 저장 전환 */
const collections = createCollections({ store, readIn });

/** 받은 도전 기록(js/app/challenges.js): 판 식별자 → 목표. 저장 세션과 독립이다 */
const challenges = createChallenges();
/** 이 판에 받은 도전 기록(없으면 null) */
const challengeFor = (/** @type {Game} */ g) => (g.practice ? null : challenges.get(linkHash(g)));

/** 화면 색·바탕·주소창 색을 지금 설정과 기록에 맞춘다. 첫 그림은 index.html의 스크립트가 같은 규칙으로 먼저 칠한다 */
const applyLook = () => {
  const { scheme, theme } = session.settings();
  applyScheme(scheme);
  applyTheme(shownTheme(session.records(), theme));
  paintThemeColor();
};
applyLook();
applyPad(session.settings().pad);
// 화면 색이 "시스템"이면 기기 설정이 바뀔 때 주소창 색도 따라간다
matchMedia("(prefers-color-scheme: light)").addEventListener("change", paintThemeColor);
hydrateIcons();

const announce = (/** @type {string} */ text) => {
  $("sr-status").textContent = text;
};
const notice = (/** @type {string} */ text) => {
  $("menu-notice").textContent = text;
};

/** 새 판 번호: 화면 쪽에서만 난수를 쓴다(코어는 시드만 받는다) */
const randomSeed = () => 1 + Math.floor(Math.random() * MAX_SEED);

/** 한 번 이상 끝낸 해법 연습 수 */
const practiceDone = () => ALL_TECHNIQUES.filter(({ id }) => practiced(id)).length;

/** 지금 푸는 코스 단계(없으면 null). 퍼즐 단계는 번호·난이도로 알아보고, 해법 연습 단계는 코스에서 열었을 때만 */
/** @type {number | null} */
let courseStep = null;
/** 지금 푸는 코스 단계가 아직 열리지 않은 단계의 "자유 연습"인가(설계 §7-3): 끝내면 정규 다음 단계가 아니라 코스 목록으로 돌아간다 */
let courseFree = false;
const courseNow = () => courseProgress(session.course(), practiced);

/** 업적 계산에 쓰는 지금 상태 */
const achievementContext = () => ({
  records: session.records(),
  practiceDone: practiceDone(),
  practiceTotal: ALL_TECHNIQUES.length,
});

const home = mountHome({
  onStart: difficulty => startNew(randomSeed(), difficulty),
  onOpen: (seed, difficulty) => startNew(seed, difficulty),
  onContinue: () => {
    const g = session.saved();
    if (g) resumeSaved(g);
  },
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
  getSettings: () => session.settings(),
  onChange: g => {
    stampPlayed(g);
    session.persistGame(g);
  },
  onAutoCandidates: on => session.saveSettings({ ...session.settings(), autoCandidates: on }),
  onHintDetail: detail => session.saveSettings({ ...session.settings(), hintDetail: detail }),
  challengeFor,
  onWin: async (g, outcome) => {
    const before = achievementContext();
    // 코스 퍼즐 단계를 끝냈으면 적는다(번호·난이도로 알아본다 — 이어서 하기로 끝내도 된다)
    const stage = g.daily || g.custom || g.practice ? null : coursePuzzleIndex(g);
    // 연습을 끝낸 방식(outcome)은 완료 계획이 읽도록 세션이 받아 둔다
    const score = await session.finishGame(g, stage, outcome);
    if (!score) return null;
    // 고른 바탕이 이번 판으로 다시 열렸을 수 있다(기록을 지운 뒤)
    applyLook();
    // 도전을 이겼을 때만(화면의 초로 더 빠름) 목표를 지운다 — 같거나 느리면 남겨 다시 도전하게 한다. 결과의 비교는 판 화면이 든 목표로 한다
    const goal = challengeFor(g);
    if (goal && secondsFaster(g.elapsed, goal.t * 1000) > 0) challenges.remove(linkHash(g));
    // 직접 입력과 해법 연습은 난이도별 기록·연속 완료에 넣지 않는다
    const result = score.win ?? {
      isBest: false,
      previous: null,
      clean: g.hints === 0,
      perfect: g.hints === 0 && g.mistakes === 0,
      isCleanBest: false,
      cleanPrevious: null,
      streak: 0,
      averageBefore: null,
    };
    const after = achievementContext();
    // 성장 피드백(최근 흐름·다음 업적)은 기록에 새로 센 판에만(직접 입력·연습·배우기·이미 센 판은 없음)
    return {
      ...result,
      daily: score.daily,
      duplicate: score.duplicate,
      achievements: newAchievements(before, after),
      themes: newThemes(before.records, after.records),
      recent: score.win ? recentTimes(collections.history(), g.difficulty) : [],
      next: score.win ? nextAchievement(after) : null,
    };
  },
  onHome: () => showMenu(),
  onPrint: () => printCurrent(),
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
    if (g.practice) return startPractice(g.practice, { fresh: true, origin: originOf(g) ?? null });
    // 일반·일일·직접 입력: 새 판을 먼저 만들고 바꾼다 — 만들지 못해도 결과 화면이 그대로 남는다(설계 §6-2)
    return switchToNew(randomSeed(), g.difficulty);
  },
  source: g =>
    completionSource(g, {
      course: courseStep !== null && isCourseGame(courseStep, g),
      free: courseFree,
      lesson: lessonOf(g) >= 0,
      origin: originOf(g) ?? null,
    }),
  onFail: g => session.failedAttempt(g),
  result: {
    level: difficulty => switchToNew(randomSeed(), difficulty),
    again: g => playOriginal(originalOf(g, linkHash(g))),
    isFavorite: g => isFavorite(collections.favorites(), g.puzzle.join("")),
    favorite: (g, on) => collections.setFavorite(originalOf(g, linkHash(g)), on),
    calendar: () => showCalendar(),
    // 학습 화면에서 연 판을 끝낸 뒤 그곳으로(완료 기록은 이미 셌고 다시 세지 않는다)
    back: (from, technique) => {
      showMenu();
      if (from === "quiz") showQuiz();
      else if (from === "course") showCourse();
      else if (from === "tutorial") showTutorial();
      else if (technique) showGlossary(technique);
    },
    technique: id => showTechnique(id, { kind: "glossary" }, "결과로"),
  },
  manage: {
    restart: g => session.restart(g),
    other: g => switchToNew(randomSeed(), g.difficulty),
    archive: g => archiveToMenu(g),
    discard: g => discardToMenu(g),
  },
  onCustom: check => startCustom(check),
  announce,
});

// 따라 하며 배우기 바로가기(플레이 탭): 좁으면 난이도 목록 위, 넓으면 오른쪽 칸. 학습 탭에는 제 줄이 따로 있다
const compactHome = matchMedia("(max-width: 680px)");
const placeTutorial = () => {
  const row = $("tutorial-row");
  if (compactHome.matches) $("tutorial-quick").append(row);
  else $("home-more").prepend(row);
};
compactHome.addEventListener("change", placeTutorial);
placeTutorial();

/**
 * 푸는 중인 오늘의 퍼즐 날짜들(설계 §4-5): 현재 칸과 보관함의 판을 함께 본다(다른 판을 열어 보관함으로 간 일일 판도 "푸는 중").
 * 끝낸 날짜(records.daily.done)와는 따로 센다 — 다 푼 날을 다시 푸는 중이면 둘 다다
 */
const dailyPlaying = () => new Set([session.saved(), ...session.archived()].flatMap(g => (g?.daily ? [g.daily] : [])));

/** 홈·달력이 마지막으로 그린 오늘 날짜(자정·시계 변경을 알아보려고) */
let shownDay = todayKey();

/**
 * 학습 줄 하나를 다시 그린다. 줄(버튼) 자체는 그대로 두고 글만 바꾼다 — 창을 연 채 다른 앱에 다녀와 홈이 다시 그려져도
 * 창을 닫을 때 포커스가 돌아갈 버튼이 남아 있게(U6-4)
 * @param {string} slot @param {HTMLButtonElement} row 같은 자리의 줄은 늘 id와 동작이 같다
 */
const putRow = (slot, row) => {
  const old = $(slot).firstElementChild;
  if (old) old.replaceChildren(...row.childNodes);
  else $(slot).append(row);
};

const refreshHome = () => {
  const key = todayKey();
  shownDay = key;
  const today = dailyPuzzle(key);
  const records = session.records();
  const saved = session.saved();
  const doneThisMonth = monthStamps(records, key.slice(0, 7)).days;
  const savedCount = session.archived().length + Number(Boolean(saved && !session.isArchived(linkHash(saved))));
  $("library-meta").textContent = savedCount ? `${savedCount}판` : "";
  const finishedCount = collections.history().items.length;
  $("history-meta").textContent = finishedCount ? `${finishedCount}판` : "";
  $("calendar-meta").textContent = doneThisMonth ? `이번 달 ${doneThisMonth}일` : "";
  const lessons = tutorialProgress(practiced);
  putRow("tutorial-row", tutorialRow(lessons, showTutorial));
  putRow("learn-tutorial-row", tutorialRow(lessons, showTutorial, "learn-tutorial"));
  putRow("course-row", courseRow(courseNow(), showCourse));
  putRow(
    "glossary-row",
    glossaryRow(practiceDone(), () => showGlossary())
  );
  putRow("quiz-row", quizRow(showQuiz));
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

/** 생성 취소 상태(token·AbortController): js/app/generation.js. 어느 때 취소하고 무엇을 버릴지는 아래 흐름이 정한다 */
const gen = createGeneration();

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
 * 게임 화면으로 들어간다: 만들던 판의 결과를 버리고(gen), 알림을 비우고, 보던 판을 떠나 화면을 바꾼다.
 * 제목은 부른 쪽이 정한다. 돌려준 토큰은 Worker 결과가 아직 쓸모 있는지 generateAndPlay가 확인할 때 쓴다
 */
const enterPlay = () => {
  const token = gen.begin();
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
    const made = await make(gen.signal());
    if (!gen.wanted(token)) return;
    if (!made) throw new Error("not made");
    await play(made);
  } catch (err) {
    // 취소는 실패가 아니다(다른 판·메뉴로 간 쪽이 화면을 이미 바꿨다)
    if (!gen.wanted(token) || isAbort(err)) return;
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
  const token = gen.begin();
  try {
    const next = await makePuzzle(seed, difficulty, null, gen.signal());
    if (!gen.wanted(token)) return true;
    enterPlay();
    return (await play(next)) || !gen.wanted(token);
  } catch (err) {
    return !gen.wanted(token) || isAbort(err);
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
  gen.next();
  return play(next);
};

/**
 * 판을 연다: 저장 전환(현재 칸·보관함 또는 해법 연습 칸)을 마친 뒤 게임 화면에 놓는다.
 * 다른 탭과 엇갈린 저장을 고르기 전에는 열지 않는다. 전환을 기다리는 동안 다른 판을 고르면(gen.wanted) 그만둔다
 * @param {Game} next
 * @returns {Promise<boolean>} 열었는가
 */
const play = async next => {
  notice("");
  const token = gen.token();
  if (store.status === "conflict") {
    exitToMenu();
    notice("다른 탭과 저장이 엇갈렸어요. 저장 상태에서 남길 쪽을 고른 뒤 다시 열어 주세요.");
    saveStatus.open();
    return false;
  }
  // 끝난 판(current 없음)도 여기서 떠난다: 결과의 "더 보기" 창을 새 판을 놓기 전에 닫아야 시계 hold가 먼저 풀린다
  if (document.body.dataset.screen === "play" && game.current !== next) game.leave();
  ensureAttempt(next);
  const g = await session.activate(next, { wanted: () => gen.wanted(token) });
  if (!gen.wanted(token)) return false;
  if (!g) {
    exitToMenu();
    if (store.conflictId !== null) saveStatus.open();
    else if (store.kind === "idb") {
      const view = describeSave({ kind: store.kind, status: store.status, detail: store.detail });
      notice(
        view.key === "evidence-full"
          ? "이전 저장 확인 항목이 가득 차 저장을 멈췄어요. 이 탭을 닫기 전에 복구 자료를 받아 주세요."
          : view.alert
            ? view.title
            : "진행 중인 판을 보관할 수 없어요. 저장 상태를 확인해 주세요."
      );
    } else notice("진행 중인 판을 보관할 수 없어요. 브라우저 저장 공간을 확인해 주세요.");
    return false;
  }
  if (!g.practice && incoming && sharedHash(incoming) === linkHash(g)) {
    acceptChallenge(incoming);
    setIncoming(null);
  }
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
  const opening = g.practice
    ? `${techniqueName(g.practice)} 연습을 시작합니다`
    : `${levelName(g.difficulty)} 퍼즐 ${g.seed}번을 시작합니다`;
  announce(opening);
  // 코스의 해법 익히기 단계: 그 해법의 도입 설명을 판 아래에 보인다
  const stage = courseStep === null ? null : COURSE[courseStep];
  game.start(g, { guide: step?.guide, intro: stage?.kind === "practice" ? COURSE_INTRO[stage.technique] : "" });
  tellChallenge(g, opening);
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
  const pending = session.waitingPractice(key);
  if (pending) {
    gen.next();
    return play(pending);
  }
  if (!fresh) {
    const raw = store.read(key).value;
    const previous = restoreStored(raw, key);
    if (previous?.practice === id && practiceScene(previous) && !isFinished(finishedAttempts(), previous)) {
      const stored = normalizeOrigin(/** @type {{ origin?: unknown }} */ (raw).origin);
      const from = origin ?? (stored?.kind === "tutorial" ? null : stored);
      if (from) setOrigin(previous, from);
      gen.next();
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
      if (made && origin) setOrigin(made, origin);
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
  const pending = session.waitingPractice(key);
  if (pending) {
    gen.next();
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
  setOrigin(g, { kind: "tutorial", step: lesson.id });
  gen.next();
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
  gen.next();
  if (document.body.dataset.screen === "play") game.leave();
  showScreen("menu");
  $("session-title").textContent = "";
  refreshHome();
  home.focusReturn();
};

// ---- 공유 링크 ----

/** @param {Game} g @param {string} text @param {import("./app/links.js").Challenge | null} [challenge] 링크에 담을 내 기록(다 푼 판) */
const shareGame = async (g, text, challenge = null) => {
  const url = linkUrl(linkHash(g) + challengeSuffix(challenge));
  const result = await shareLink({ title: "Sudoku", text, url });
  const notes = {
    shared: "공유했어요.",
    copied: challenge
      ? `내 시간(${formatTime(challenge.t * 1000)})을 담은 링크를 복사했어요.`
      : "링크를 복사했어요. 붙여 넣어 보내 보세요.",
    cancelled: "",
    failed: `복사하지 못했어요. 이 주소를 보내 주세요: ${url}`,
  };
  if (notes[result]) game.notify(notes[result]);
};

// 머리글 공유: 화면에 있는 판의 링크(완료·실수 제한 화면이면 그 판. 만드는 중에는 버튼이 꺼져 있다)
$("share-game").addEventListener("click", () => {
  const g = game.onScreen;
  if (g) shareGame(g, `Sudoku ${puzzleName(g)} — 같은 판을 풀어 보세요.`);
});
const printDialog = /** @type {HTMLDialogElement} */ ($("print-dialog"));
/** "이 판" 창의 인쇄: 지금 판(직접 입력 중이면 없음) */
const printCurrent = () => {
  const g = game.onScreen;
  if (!g) return;
  openPrint(printDialog, {
    nextSeed: randomSeed,
    source: {
      game: g,
      name: g.practice ? practiceTitle(g.practice) : puzzleName(g),
      view: { autoClear: session.settings().autoClearNotes, autoCandidates: session.settings().autoCandidates },
    },
  });
};
$("open-worksheet").addEventListener("click", () => openPrint(printDialog, { nextSeed: randomSeed }));
// 결과 카드 공유: 기록과, 그 기록에 도전하는 링크(GROWTH-02)
game.onShareResult(() => {
  const g = game.onScreen;
  if (!g) return;
  // 오답 횟수 표시를 끄면 결과처럼 공유 글에도 실수를 적지 않는다
  const parts = [
    formatTime(g.elapsed),
    g.hints ? `힌트 ${g.hints}` : "힌트 없이",
    ...(session.settings().showMistakes ? [`실수 ${g.mistakes}`] : []),
  ];
  const challenge = challengeOf(g);
  const dare = challenge ? "\n이 시간에 도전해 보세요." : "";
  shareGame(g, `Sudoku ${puzzleName(g)} 완성 · ${parts.join(" · ")}${dare}`, challenge);
});

/** @typedef {import("./app/links.js").SharedPuzzle} SharedPuzzle */

/** @type {SharedPuzzle | null} */
let incoming = null;

/** 도전장의 목표를 그 판에 적어 둔다(도전 기록이 없는 링크는 앞선 목표를 그대로 둔다) @param {SharedPuzzle} link */
const acceptChallenge = link => {
  if (link.challenge) challenges.put(sharedHash(link), link.challenge);
};

/** 연 판에 도전 기록이 있으면 무엇에 도전하는지 알림 줄에 적는다(보낸 사람의 힌트 수는 여기와 "받은 퍼즐" 줄에만 있다) @param {Game} g @param {string} [opening] 화면 읽기에 먼저 말할 글 */
const tellChallenge = (g, opening) => {
  const challenge = challengeFor(g);
  if (!challenge) return;
  const text = `${challengeName(challenge)} — 더 빨리 풀어 보세요.`;
  game.notify(text);
  if (opening) announce(`${opening}. ${text}`);
};

/** @param {SharedPuzzle} link */
const playLink = link => {
  if (link.kind === "daily") startDaily(link.key);
  else if (link.kind === "grid") openCustomBoard(link.board);
  else startNew(link.seed, link.difficulty);
};

/** @param {SharedPuzzle | null} link */
const setIncoming = link => {
  incoming = link;
  writeIncoming(link);
  home.setIncoming(
    link && {
      title:
        link.kind === "daily"
          ? `오늘의 퍼즐 ${dailyLabel(link.key)}`
          : link.kind === "grid"
            ? "직접 입력한 퍼즐"
            : puzzleName(link),
      desc: link.challenge ? challengeName(link.challenge) : "받은 판을 열 수 있어요.",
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
  gen.next();
  play(g);
};

/** @param {SharedPuzzle | null} received */
const openLink = received => {
  if (!received) return;
  // 이미 "받은 퍼즐"에 있는 판의 도전 기록 없는 링크가 다시 오면 받아 둔 목표를 지우지 않는다
  const again = incoming && sharedHash(incoming) === sharedHash(received) ? incoming : null;
  const link = again && !received.challenge ? again : received;
  if (link.kind === "daily" && isFutureDaily(link.key)) return reportFutureDaily();
  if (game.editing || document.querySelector("dialog[open]")) {
    setIncoming(link);
    if (game.editing) game.notify("받은 퍼즐이 있어요. 목록에서 열 수 있어요.");
    return;
  }
  const previous = findSaved(sharedHash(link));
  const saved = session.saved();
  if (previous || !saved || !hasProgress(saved)) {
    acceptChallenge(link);
    if (again) setIncoming(link); // 판을 열 때 옛 목표가 새 목표를 덮지 않게
    if (!previous) return playLink(link);
    if (document.body.dataset.screen !== "play" || game.current !== previous) return resumeSaved(previous);
    // 지금 푸는 판의 도전장: 판은 그대로 두고 목표만 바꾼다
    if (again) setIncoming(null);
    game.renewChallenge();
    if (link.challenge) tellChallenge(previous);
    return;
  }
  if (document.body.dataset.screen !== "menu") exitToMenu();
  setIncoming(link);
  notice(link.challenge ? "공유 링크로 받은 도전장이 있어요." : "공유 링크로 받은 퍼즐이 있어요.");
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

const findSaved = (/** @type {string} */ key) => session.findSaved(key);

// ---- 보관·삭제 (설계 §4-3·§4-4). 판의 저장·전환은 js/app/session.js ----

/**
 * 보관하고 메뉴로: 지금 판을 저장하고(마지막 플레이 시각 갱신) 메뉴로 간다. 확인은 없다. 저장하지 못하면 판 화면에 남는다
 * @param {Game} g
 * @returns {Promise<boolean>}
 */
const archiveToMenu = async g => {
  stampPlayed(g);
  game.persist();
  if (!(await session.keepCurrent(g))) return false;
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
  if (!(await session.discard(g))) return false;
  exitToMenu();
  return true;
};

const showLibrary = () => {
  const dialog = /** @type {HTMLDialogElement} */ ($("library"));
  openLibrary(dialog, {
    games: () => {
      const entries = session
        .archived()
        .reverse()
        .filter(g => g.daily === null || !isFutureDaily(g.daily));
      const saved = session.saved();
      if (saved && (!saved.daily || !isFutureDaily(saved.daily))) entries.unshift(saved);
      return entries;
    },
    isLast: g => session.saved() === g,
    onOpen: g => resumeSaved(g),
    onDelete: async g => {
      if (!(await session.deleteSaved(g))) return false;
      refreshHome();
      return true;
    },
    onPin: async (g, on) => {
      const ok = await session.pinGame(g, on);
      if (ok) refreshHome();
      return ok;
    },
  });
};

const showHistory = (start = "history") =>
  openHistory(/** @type {HTMLDialogElement} */ ($("history")), {
    start: /** @type {"history" | "favorites"} */ (start),
    history: () => collections.history().items,
    favorites: () => collections.favorites().items,
    showMistakes: session.settings().showMistakes,
    onPlay: original => playOriginal(original),
    onFavorite: collections.setFavorite,
    onRemoveHistory: collections.removeFromHistory,
  });

// ---- 직접 입력 ----
/** @param {Extract<import("./core/custom.js").CustomCheck, { ok: true }>} check @param {() => void} [accepted] */
const startCustom = async (check, accepted) => {
  const previous = findSaved(`#grid=${check.puzzle.join("")}`);
  if (previous) {
    accepted?.();
    return resumeSaved(previous);
  }
  gen.next();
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
  getSettings: () => session.settings(),
  getRecords: () => session.records(),
  onChange: next => {
    session.saveSettings(next);
    applyLook();
    applyPad(next.pad);
    game.refresh();
  },
  data: () => ({
    onExport: exportBackup,
    onCheck: text => readBackup(text, DIFFICULTY_ORDER),
    // 백업으로 바꾼 뒤에는 처음부터 다시 읽는다(설정·기록·진행 중인 판·연습 진행이 모두 바뀐다)
    onRestore: backup => restoreBackup(store, backup, reloadApp),
    onReset: async () => {
      const done = await session.resetRecords();
      if (done) {
        applyLook();
        refreshHome();
      }
      return done;
    },
    onSwitch: requestSwitch,
  }),
});
const showSettings = () => settingsDialog.open();
const showHelp = () =>
  openHelp(/** @type {HTMLDialogElement} */ ($("help")), session.settings().keymap, () => settingsDialog.open("keys"));
const showRecords = () =>
  openRecords(/** @type {HTMLDialogElement} */ ($("records")), achievementContext(), () => settingsDialog.open("data"));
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
 * @param {Parameters<typeof openTechnique>[1]["pane"]} [pane] 도감의 상세 칸(넓은 화면)
 */
const showTechnique = (id, origin, returnLabel, pane) =>
  openTechnique(/** @type {HTMLDialogElement} */ ($("technique")), {
    id,
    practiced: practiced(id),
    progress: skillOf(session.skills(), id),
    returnLabel,
    pane,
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
/** @param {string | null} [back] 연습하고 돌아온 해법(보던 목록과 그 상세를 되살린다) */
const showGlossary = (back = null) =>
  openGlossary(/** @type {HTMLDialogElement} */ ($("glossary")), {
    practiced,
    level: id => skillLevel(practiced(id), skillOf(session.skills(), id)),
    onOpen: (id, pane) => showTechnique(id, { kind: "glossary" }, "도감으로", pane),
    back,
  });
const showQuiz = () =>
  openQuiz(/** @type {HTMLDialogElement} */ ($("quiz")), {
    session: session.quiz(),
    save: session.saveQuiz,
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
    state: () => ({ today: todayKey(), records: session.records(), playing: dailyPlaying() }),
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

$("go-home").addEventListener("click", () => {
  if (document.body.dataset.screen === "menu") home.selectTab("play"); // 이미 첫 화면이면 첫 탭으로
  showMenu();
});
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
const persistPlaying = () => {
  if (document.body.dataset.screen === "play") game.persist();
};
/** 이 문서가 떠날 때의 revision 원문(뒤로 가기로 돌아왔을 때 비교한다) @type {string | null} */
let leftRevision = null;
window.addEventListener("pagehide", () => {
  persistPlaying();
  if (!lease) return;
  leftRevision = store.text(KEYS.rev);
  releaseWriter(); // 위에서 접수한 저장 뒤에 잠금만 놓는다
});

/** 뒤로 가기로 돌아온 저장 탭: 잠금을 다시 얻고, 떠난 뒤 남이 쓰지 않았을 때만 계속한다(마지막 쓰기가 이 탭이면 떠날 때 접수한 저장이다) */
const resumeWriter = async () => {
  const free = await reacquireWriter();
  if (!free || (store.text(KEYS.rev) !== leftRevision && store.revision().tab !== store.tab)) loseWriter();
};

// ---- 저장 상태(S04): 저장 실패 · 다른 탭과의 충돌 ----

/** 저장하지 못하고 메모리에만 있는 값을 저장소의 값 대신 담은 백업 파일(탭을 닫기 전에 받아 둘 수 있게). 담을 값은 세션이 정한다 */
const exportBackup = async () => {
  if (document.body.dataset.screen === "play") game.persist();
  return downloadBackup(store, session.overlayBackup);
};

/** 저장 잠금을 빼앗겼다(SAVE-02): 이 탭은 더 쓰지 않고 시계를 멈춘 뒤 안내만 남긴다. 되돌리지 않는다 */
const handOver = () => {
  saveStatus.retire();
  session.leave();
  gen.next(); // 만들던 판의 결과를 버린다
  game.hold("writer");
  for (const dialog of document.querySelectorAll("dialog[open]")) /** @type {HTMLDialogElement} */ (dialog).close();
  showScreen("menu"); // 판의 키 입력·뒤로 가기·pagehide 저장은 게임 화면에서만 움직인다
  const screen = showWriterScreen("handed", async () => {
    await acquireWriter({ steal: true });
    reloadApp();
  });
  // 취소된 저장 요청이 실패로 정리된 뒤에, 이 탭에만 남은 진행이 있는지 본다
  setTimeout(() => {
    if (session.reopenRisk().unsaved) screen.offerBackup(exportBackup);
  }, 0);
};

/** 저장된 것으로 다시 연다(이 탭은 더 쓰지 않는다 — 창을 닫을 때의 저장이 저장된 것을 덮지 않게) */
const reloadApp = () => {
  session.leave();
  location.reload();
};

/** 다른 탭과 엇갈린 칸을 이 탭의 판으로 다시 쓴다(현재 칸의 다른 판은 보관함으로) @returns {Promise<boolean>} */
const takeOver = () => {
  const token = gen.token();
  return session.takeOver(() => gen.wanted(token));
};

const saveStatus = mountSaveStatus({
  store,
  announce,
  onBackup: exportBackup,
  onTakeOver: takeOver,
  onReload: reloadApp,
  onRecovery: requestRecovery,
  onReview: startup?.review,
  onProgress: session.reopenRisk,
});
// 비공개 검증 entry: 저장 상태 창을 알린다(이 뒤 조립이 실패하면 entry가 이 창을 물린다). 옛 방식이면 전환 안내 여는 함수를 돌려받는다
if (startup) requestSwitch = startup.mounted({ announce, saveStatus });

/**
 * 다른 탭이 바꾼 것을 읽은 뒤 화면이 할 일. 읽기·충돌 판단·현재 칸 갱신은 세션이(js/app/session.js syncOtherTabs),
 * 설정 적용과 다시 그리기는 여기서 — 지금 화면의 판(game.current)은 현재 칸의 판과 다를 수 있다
 * @type {import("./app/session.js").TabView}
 */
const tabView = {
  playing: () => (document.body.dataset.screen === "play" || store.kind === "legacy" ? game.current : null),
  settingsChanged: () => {
    applyLook();
    applyPad(session.settings().pad);
    game.refresh();
  },
  refreshed: () => {
    applyLook();
    if (document.body.dataset.screen === "menu") refreshHome();
    refreshCalendar();
  },
};
const syncOtherTabs = (restored = false) => {
  if (!lease?.aborted) void session.refreshOtherTabs(tabView, restored);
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
  if (document.visibilityState !== "visible") {
    // 저장 탭은 가려질 때 저장한다: 다른 탭으로 옮겨 가기 전에 흐른 시간까지 남긴다(SAVE-02)
    if (lease && !lease.aborted) persistPlaying();
    return;
  }
  syncOtherTabs();
  checkDay();
});
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  if (lease && !lease.aborted) void resumeWriter();
  syncOtherTabs(true);
});

// 브라우저 뒤로가기·관리 창 시계 hold·인쇄: 상태와 이벤트는 js/ui/browser-lifecycle.js가 소유한다(설치 순서는 그대로)
const { syncBackGuard } = installBrowserLifecycle({
  back: () => game.back(),
  showMenu,
  hold: reason => game.hold(reason),
  release: reason => game.release(reason),
});

refreshHome();
checkDay();
// DC-08: 읽지 못한 저장값은 덮어쓰기 전에 원문을 따로 남겼다 — 조용히 넘어가지 않고 알린다
if (store.quarantined) notice("읽지 못한 저장값이 있어 원문을 따로 남겨 두었어요. 백업 파일에도 함께 담겨요.");
syncBackGuard();
const initialLink = takeLink();
const previousLink = readIncoming();
if (previousLink && (previousLink.kind !== "daily" || !isFutureDaily(previousLink.key))) setIncoming(previousLink);
// 앱을 읽어 오는 사이에 이미 빼앗겼으면 abort 이벤트는 다시 오지 않는다
if (lease?.aborted) handOver();
else openLink(initialLink);
// 이미 열려 있는 앱에서 공유 링크를 열면 해시만 바뀐다
window.addEventListener("hashchange", () => {
  if (lease?.aborted) return; // 넘겨준 탭은 링크를 남겨 둔다(다시 열면 연다)
  openLink(takeLink());
  syncBackGuard(); // 링크가 주소에 있는 동안 미룬 뒤로가기 칸을 맞춘다
});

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
