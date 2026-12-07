// 시작점: 저장된 설정·기록·진행 중인 판을 읽고, 첫 화면과 게임 화면을 오간다.
import { EASTER_MESSAGE, EASTER_MONSTER, watchTaps } from "./ui/easter-egg.js";
import { hydrateIcons } from "./ui/icons.js";
import { byId as $, el, fillDialog } from "./ui/dom.js";
import { confirmButton, menuRow } from "./ui/components.js";
import { mountHome } from "./ui/home.js";
import { DIFFICULTY_ORDER, levelName, practiceTitle, puzzleName, titleParts } from "./ui/puzzle-names.js";
import { mountGame } from "./ui/game.js";
import { mountSettings, openHelp, openRecords } from "./ui/dialogs.js";
import { openCalendar } from "./ui/calendar.js";
import { openTutorial, tutorialRow } from "./ui/tutorial.js";
import { glossaryRow, openGlossary } from "./ui/glossary.js";
import { openQuiz, quizRow } from "./ui/quiz.js";
import { openPrint } from "./ui/print.js";
import { courseRow, openCourse, stageTitle } from "./ui/course.js";
import {
  COURSE,
  COURSE_INTRO,
  courseProgress,
  coursePuzzleIndex,
  isCourseGame,
  markCourse,
  normalizeCourse,
} from "./core/course.js";
import { TUTORIAL, tutorialProgress } from "./core/tutorial.js";
import { KEYS, load, save } from "./app/storage.js";
import { requestPractice, requestPuzzle } from "./app/generate-client.js";
import { applyPad, applyScheme, normalizeSettings } from "./app/settings.js";
import { breakStreak, dailyStreakOn, normalizeRecords, recordDaily, recordWin } from "./core/records.js";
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
  hasMoves,
  hasProgress,
  restoreGame,
  serializeGame,
} from "./core/game.js";
import { createPractice, practiceScene } from "./core/practice.js";
import { techniqueName, techniqueTier } from "./core/hint.js";
import { ALL_TECHNIQUES } from "./core/logic/extended.js";
import { newAchievements } from "./core/achievements.js";
import { readBackup } from "./core/backup.js";
import { downloadBackup, preserveLegacySaves, restoreBackup } from "./app/backup.js";

/** @typedef {import("./core/generator.js").Level} Difficulty */
/** @typedef {import("./core/game.js").Game} Game */

let settings = normalizeSettings(load(KEYS.settings));
let records = normalizeRecords(load(KEYS.records), DIFFICULTY_ORDER);
preserveLegacySaves();
const storedCurrent = load(KEYS.current);
/** @type {Game | null} */
let saved = restoreGame(storedCurrent, DIFFICULTY_ORDER);
const storedLibrary = load(KEYS.library);
/** @type {Map<string, Game>} */
const library = new Map();
/**
 * 읽지 못한 보관함 원소(손상됐거나 더 새로운 버전의 판): 보관함을 다시 쓸 때도 버리지 않고 그대로 앞에 남긴다.
 * 읽지 못한 진행 중인 판도 여기로 옮겨 두어, 새 판이 현재 슬롯을 덮어써도 사라지지 않게 한다
 * @type {unknown[]}
 */
const unreadable = [];
if (Array.isArray(storedLibrary)) {
  for (const raw of storedLibrary) {
    const g = restoreGame(raw, DIFFICULTY_ORDER);
    if (g && !g.practice) library.set(linkHash(g), g);
    else if (!g) unreadable.push(raw);
  }
}
/** @param {Map<string, Game>} next */
const writeLibrary = next =>
  save(KEYS.library, next.size || unreadable.length ? [...unreadable, ...[...next.values()].map(serializeGame)] : null);
if (storedCurrent !== null && !saved) {
  const text = JSON.stringify(storedCurrent);
  if (!unreadable.some(raw => JSON.stringify(raw) === text)) {
    unreadable.push(storedCurrent);
    if (!writeLibrary(library)) unreadable.pop();
  }
}

/** @param {string} key */
const removeFromLibrary = key => {
  if (!library.has(key)) return true;
  const next = new Map(library);
  next.delete(key);
  if (!writeLibrary(next)) return false;
  library.delete(key);
  return true;
};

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

/**
 * 그 해법 연습을 한 번 이상 끝냈는가: 끝내면 practiced: true를 적고, 푸는 중인 판을 저장할 때도 그 표시를 이어 적는다.
 * (예전 저장: 판 번호가 차례였을 때는 끝내면 next가, 다음 예제를 푸는 중이면 seed가 1 이상이었다)
 */
const practiced = (/** @type {string} */ id) => {
  const raw = load(practiceKey(id));
  if (!raw || typeof raw !== "object") return false;
  const r = /** @type {Record<string, unknown>} */ (raw);
  if ("practiced" in r) return r.practiced === true;
  const n = "next" in r ? r.next : r.seed;
  return typeof n === "number" && n >= 1;
};
/** 한 번 이상 끝낸 해법 연습 수 */
const practiceDone = () => ALL_TECHNIQUES.filter(({ id }) => practiced(id)).length;

/** 따라 하며 배우기에서 지금 푸는 단계(없으면 null). 그 단계의 해법 연습 판을 푸는 동안만 */
/** @type {number | null} */
let lesson = null;

/** 단계별 코스: 끝낸 퍼즐 단계(해법 연습 단계는 연습 진행으로 센다) */
let course = normalizeCourse(load(KEYS.course));
/** 지금 푸는 코스 단계(없으면 null). 퍼즐 단계는 번호·난이도로 알아보고, 해법 연습 단계는 코스에서 열었을 때만 */
/** @type {number | null} */
let courseStep = null;
const courseNow = () => courseProgress(course, practiced);

/** 업적 계산에 쓰는 지금 상태 */
const achievementContext = () => ({ records, practiceDone: practiceDone(), practiceTotal: ALL_TECHNIQUES.length });

/** @param {Game} g */
const persistGame = g => {
  if (g.practice) {
    save(practiceKey(g.practice), { ...serializeGame(g), practiced: practiced(g.practice) });
  } else {
    saved = g;
    save(KEYS.current, serializeGame(g));
  }
};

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
  onChange: persistGame,
  onAutoCandidates: on => {
    settings = { ...settings, autoCandidates: on };
    save(KEYS.settings, settings);
  },
  onHintDetail: detail => {
    settings = { ...settings, hintDetail: detail };
    save(KEYS.settings, settings);
  },
  onWin: g => {
    lastWin = g;
    const before = achievementContext();
    // 직접 입력과 해법 연습은 난이도별 기록·연속 완료에 넣지 않는다
    if (g.custom || g.practice) {
      if (g.practice) save(practiceKey(g.practice), { next: (g.seed + 1) >>> 0, practiced: true });
      else finishSaved(g);
      return {
        isBest: false,
        previous: null,
        clean: g.hints === 0,
        perfect: g.hints === 0 && g.mistakes === 0,
        isCleanBest: false,
        cleanPrevious: null,
        streak: 0,
        daily: null,
        achievements: newAchievements(before, achievementContext()),
      };
    }
    // 코스 퍼즐 단계를 끝냈으면 적는다(번호·난이도로 알아본다 — 이어서 하기로 끝내도 된다)
    const stage = g.daily ? null : coursePuzzleIndex(g);
    if (stage !== null) {
      course = markCourse(course, stage);
      save(KEYS.course, course);
    }
    const result = recordWin(records, g.difficulty, g.elapsed, g.hints, g.mistakes);
    records = result.records;
    /** @type {null | { key: string, first: boolean, isBest: boolean, previous: number | null, streak: number }} */
    let daily = null;
    if (g.daily && g.daily <= todayKey()) {
      const d = recordDaily(records, g.daily, g.elapsed);
      records = d.records;
      daily = { key: g.daily, first: d.first, isBest: d.isBest, previous: d.previous, streak: d.streak };
    }
    save(KEYS.records, records);
    finishSaved(g);
    return { ...result, daily, achievements: newAchievements(before, achievementContext()) };
  },
  onHome: () => showMenu(),
  onNext: g => {
    // 단계별 코스: 다음 단계로, 마지막 단계 다음은 메뉴
    if (courseStep !== null && isCourseGame(courseStep, g)) {
      if (courseStep + 1 < COURSE.length) return startCourse(courseStep + 1);
      courseStep = null;
      return showMenu();
    }
    // 따라 하며 배우기: 다음 단계로, 마지막 단계 다음은 입문 퍼즐
    if (lesson !== null && g.practice === TUTORIAL[lesson].technique) {
      if (lesson + 1 < TUTORIAL.length) return startLesson(lesson + 1);
      lesson = null;
      return startNew(randomSeed(), "intro");
    }
    return g.practice ? startPractice(g.practice, { fresh: true }) : startNew(randomSeed(), g.difficulty);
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

const refreshHome = () => {
  const key = todayKey();
  const today = dailyPuzzle(key);
  const doneThisMonth = monthDays(key.slice(0, 7)).filter(k => records.daily.done[k]).length;
  const savedCount = library.size + Number(Boolean(saved && !library.has(linkHash(saved))));
  $("library-meta").textContent = savedCount ? `${savedCount}판` : "";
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
 * 게임 화면으로 들어간다: 만들던 판의 결과를 버리고(generation), 알림을 비우고, 보던 판을 떠나 화면을 바꾼다.
 * 제목은 부른 쪽이 정한다. 돌려준 토큰은 Worker 결과가 아직 쓸모 있는지 generateAndPlay가 확인할 때 쓴다
 */
const enterPlay = () => {
  const token = ++generation;
  notice("");
  if (document.body.dataset.screen === "play") game.leave();
  document.body.dataset.screen = "play";
  return token;
};

/**
 * Worker에서 판을 만들어 연다. 기다리는 동안 다른 판을 고르거나 메뉴로 가면(토큰이 바뀌면) 결과를 버린다.
 * 만들지 못하면 메뉴로 돌아가 알린다
 * @param {number} token enterPlay가 돌려준 값
 * @param {() => Promise<Game | null>} make
 * @param {string} failText
 */
const generateAndPlay = async (token, make, failText) => {
  try {
    const made = await make();
    if (token !== generation) return;
    if (!made) throw new Error("not made");
    play(made);
  } catch {
    if (token !== generation) return;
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
    async () => {
      const made = await requestPuzzle(seed, difficulty);
      const { tier, score, hardest, hardCount, counts } = made.rating;
      return createGame(seed, difficulty, {
        puzzle: made.puzzle,
        solution: made.solution,
        rating: { tier, score, hardest, hardCount, counts },
        daily,
      });
    },
    "퍼즐을 만들지 못했어요. 다른 번호로 다시 시도해 주세요."
  );
};

/** @param {Game} g */
const play = g => {
  notice("");
  if (document.body.dataset.screen === "play" && game.current && game.current !== g) game.leave();
  if (!g.practice && !activatePuzzle(g)) {
    exitToMenu();
    notice("진행 중인 판을 보관할 수 없어요. 브라우저 저장 공간을 확인해 주세요.");
    return false;
  }
  if (!g.practice && incoming && sharedHash(incoming) === linkHash(g)) setIncoming(null);
  if (g.practice) persistGame(g);
  document.body.dataset.screen = "play";
  // 따라 하며 배우기는 그 단계의 해법 연습 판을 푸는 동안만(다른 판을 열면 끝난다)
  if (lesson !== null && g.practice !== TUTORIAL[lesson].technique) lesson = null;
  const step = lesson === null ? null : TUTORIAL[lesson];
  // 코스: 퍼즐 단계는 번호·난이도로 알아보고, 해법 연습 단계는 코스에서 연 그 해법일 때만
  if (g.practice) {
    if (courseStep !== null && !isCourseGame(courseStep, g)) courseStep = null;
  } else courseStep = g.daily || g.custom ? null : coursePuzzleIndex(g);
  if (courseStep !== null)
    $("session-title").textContent =
      `단계별 코스 ${courseStep + 1}/${COURSE.length} · ${stageTitle(COURSE[courseStep])}`;
  else if (step)
    $("session-title").textContent = `따라 하며 배우기 ${(lesson ?? 0) + 1}/${TUTORIAL.length} · ${step.title}`;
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
 * 따라 하며 배우기는 정해 둔 예제 판을 차례로 쓴다(fixed — 안내 글과 맞춘 판)
 * @param {string} id
 * @param {{ fresh?: boolean, fixed?: boolean }} [o] fresh: 이어 하지 않고 새 판(결과 카드의 다음 판)
 */
const startPractice = (id, { fresh = false, fixed = false } = {}) => {
  const raw = load(practiceKey(id));
  if (!fresh) {
    const previous = restoreGame(raw, DIFFICULTY_ORDER);
    if (previous?.practice === id && practiceScene(previous)) {
      generation++;
      play(previous);
      return;
    }
  }
  if (fixed) {
    const next = raw && typeof raw === "object" && "next" in raw ? raw.next : 0;
    const sequence = typeof next === "number" && Number.isInteger(next) && next >= 0 && next <= MAX_SEED ? next : 0;
    const exercise = createPractice(id, sequence);
    if (!exercise) return;
    generation++;
    play(exercise);
    return;
  }
  const token = enterPlay();
  $("session-title").textContent = practiceTitle(id);
  game.prepare(PRACTICE_LEVEL[techniqueTier(id) - 1]);
  announce(`${techniqueName(id)} 연습 판을 만드는 중`);
  return generateAndPlay(
    token,
    () => requestPractice(id, randomSeed()),
    "연습 판을 만들지 못했어요. 다시 시도해 주세요."
  );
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
  generation++;
  if (document.body.dataset.screen === "play") game.leave();
  document.body.dataset.screen = "menu";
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
  generation++;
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

/** 기존 판을 먼저 보관한 뒤 새 판을 현재 슬롯으로 넣는다. @param {Game} g */
const activatePuzzle = g => {
  const key = linkHash(g);
  const mustKeep = saved && linkHash(saved) !== key && hasProgress(saved);
  if (mustKeep) {
    const previousKey = linkHash(saved);
    const next = new Map(library);
    next.set(previousKey, saved);
    if (writeLibrary(next)) library.set(previousKey, saved);
    else return false;
  }
  // 보관한 진행 중인 판을 지키려면 새 현재 슬롯이 기록되기 전에는 보관함에서 빼지 않는다.
  const stored = save(KEYS.current, serializeGame(g));
  if (!stored && mustKeep) return false;
  if (stored) removeFromLibrary(key);
  saved = g;
  return true;
};

/** @param {Game} g */
const finishSaved = g => {
  removeFromLibrary(linkHash(g));
  saved = null;
  save(KEYS.current, null);
};

const showLibrary = () => {
  const dialog = /** @type {HTMLDialogElement} */ ($("library"));
  const info = el("p", { class: "notice-slot", role: "status" });
  const draw = () => {
    const entries = [...library.values()].reverse().filter(g => g.daily === null || !isFutureDaily(g.daily));
    if (saved && (!saved.daily || !isFutureDaily(saved.daily))) entries.unshift(saved);
    const seen = new Set();
    const rows = entries.flatMap(g => {
      const key = linkHash(g);
      if (seen.has(key)) return [];
      seen.add(key);
      const open = menuRow({
        title: puzzleName(g),
        desc: `남은 ${emptyCount(g)}칸 · ${formatTime(g.elapsed)}`,
        meta: saved === g ? "마지막 판" : undefined,
        "data-puzzle": key,
        onClick: () => {
          dialog.close();
          resumeSaved(g);
        },
      });
      const discard = confirmButton({
        label: "삭제",
        confirmLabel: "정말 삭제",
        onConfirm: () => {
          if (!removeFromLibrary(key) || (saved === g && !save(KEYS.current, null))) {
            info.textContent = "저장소에서 판을 지우지 못했어요.";
            return;
          }
          if (saved === g) saved = null;
          if (hasMoves(g)) {
            records = breakStreak(records);
            save(KEYS.records, records);
          }
          refreshHome();
          info.textContent = "판을 삭제했어요.";
          draw();
          $("library-close").focus();
        },
      });
      return [el("div", { class: "library-entry" }, open, discard)];
    });
    fillDialog(dialog, {
      title: "퍼즐 보관함",
      body: el(
        "div",
        { class: "menu-list" },
        ...(rows.length ? rows : [el("p", { class: "field-help", text: "보관한 판이 없어요." })])
      ),
      notice: info,
      actions: [],
      closeId: "library-close",
    });
  };
  draw();
  dialog.showModal();
};

// ---- 직접 입력 ----
/** @param {Extract<import("./core/custom.js").CustomCheck, { ok: true }>} check @param {() => void} [accepted] */
const startCustom = (check, accepted) => {
  const previous = findSaved(`#grid=${check.puzzle.join("")}`);
  if (previous) {
    accepted?.();
    return resumeSaved(previous);
  }
  generation++;
  const opened = play(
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
const openCustomBoard = (board, accepted) => {
  const check = checkCustom(board);
  if (check.ok) startCustom(check, accepted);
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
    save(KEYS.settings, settings);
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
    () => {
      records = normalizeRecords(null, DIFFICULTY_ORDER);
      save(KEYS.records, records);
      refreshHome();
      return achievementContext();
    },
    {
      onExport: downloadBackup,
      onCheck: text => readBackup(text, DIFFICULTY_ORDER),
      // 백업으로 바꾼 뒤에는 처음부터 다시 읽는다(설정·기록·진행 중인 판·연습 진행이 모두 바뀐다)
      onRestore: data => {
        if (!restoreBackup(data)) return false;
        location.reload();
        return true;
      },
    }
  );
/** 따라 하며 배우기 한 단계: 그 해법 연습 판을 안내와 함께 연다 */
const startLesson = (/** @type {number} */ index) => {
  lesson = index;
  courseStep = null;
  startPractice(TUTORIAL[index].technique, { fixed: true });
};
/** 코스 한 단계: 해법 연습 판 또는 정해진 번호의 퍼즐(손댄 그 판이 있으면 이어서) */
const startCourse = (/** @type {number} */ index) => {
  const stage = COURSE[index];
  lesson = null;
  courseStep = index;
  if (stage.kind === "practice") return startPractice(stage.technique);
  return startNew(stage.seed, stage.difficulty);
};
const showCourse = () =>
  openCourse(/** @type {HTMLDialogElement} */ ($("course")), { progress: courseNow(), onPick: startCourse });
/** 해법 연습을 따로 연다(배우기·코스 밖에서) */
const openPractice = (/** @type {string} */ id) => {
  lesson = null;
  courseStep = null;
  startPractice(id);
};
const showGlossary = () =>
  openGlossary(/** @type {HTMLDialogElement} */ ($("glossary")), { practiced, onPractice: openPractice });
const showQuiz = () => openQuiz(/** @type {HTMLDialogElement} */ ($("quiz")), { onPractice: openPractice });
const showTutorial = () =>
  openTutorial(/** @type {HTMLDialogElement} */ ($("tutorial")), {
    progress: tutorialProgress(practiced),
    onPick: startLesson,
  });
// 오늘의 퍼즐 달력: 지난 날짜를 골라 그날 판을 푼다(기록은 그날 것으로 남는다)
const showCalendar = () =>
  openCalendar(/** @type {HTMLDialogElement} */ ($("calendar")), {
    today: todayKey(),
    records,
    playing: saved?.daily ?? null,
    onPick: key => startDaily(key),
  });

$("go-home").addEventListener("click", showMenu);
// 이스터 에그: 로고를 빠르게 일곱 번 누르면 Easter Monster(직접 입력 판으로 열고, 풀던 판이 있으면 이어서)
watchTaps($("go-home"), () => {
  openCustomBoard([...EASTER_MONSTER].map(Number));
  game.notify(EASTER_MESSAGE);
});
$("open-settings").addEventListener("click", showSettings);
$("open-help").addEventListener("click", showHelp);
$("open-records").addEventListener("click", showRecords);
$("open-library").addEventListener("click", showLibrary);
$("open-calendar").addEventListener("click", showCalendar);

// 창을 닫거나 다른 곳으로 가기 전에 진행 중인 판(흐른 시간 포함)을 저장한다
window.addEventListener("pagehide", () => {
  if (document.body.dataset.screen === "play") game.persist();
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

// 화면(body[data-screen])이 바뀌거나 대화상자가 열리고 닫힐 때마다 칸을 맞춘다
new MutationObserver(syncBackGuard).observe(document.body, {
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
