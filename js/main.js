// 시작점: 저장된 설정·기록·진행 중인 판을 읽고, 첫 화면과 게임 화면을 오간다.
import { hydrateIcons } from "./ui/icons.js";
import { el } from "./ui/dom.js";
import { DIFFICULTY_INFO, DIFFICULTY_ORDER, mountHome } from "./ui/home.js";
import { mountGame } from "./ui/game.js";
import { mountSettings, openHelp, openRecords } from "./ui/dialogs.js";
import { KEYS, load, save } from "./app/storage.js";
import { requestPuzzle } from "./app/generate-client.js";
import { applyPad, applyScheme, normalizeSettings } from "./app/settings.js";
import { breakStreak, dailyStreakOn, normalizeRecords, recordDaily, recordWin } from "./core/records.js";
import { dailyLabel, dailyPuzzle } from "./core/daily.js";
import { todayKey } from "./app/daily-date.js";
import { linkHash, linkUrl, shareLink, takeLink } from "./app/links.js";
import { formatTime } from "./core/time.js";
import { MAX_SEED, createGame, emptyCount, restoreGame, serializeGame } from "./core/game.js";

/** @typedef {import("./core/generator.js").Level} Difficulty */
/** @typedef {import("./core/game.js").Game} Game */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

let settings = normalizeSettings(load(KEYS.settings));
let records = normalizeRecords(load(KEYS.records), DIFFICULTY_ORDER);
/** @type {Game | null} */
let saved = restoreGame(load(KEYS.current), DIFFICULTY_ORDER);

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

const home = mountHome({
  onStart: difficulty => startNew(randomSeed(), difficulty),
  onOpen: (seed, difficulty) => startNew(seed, difficulty),
  onContinue: () => saved && play(saved),
  onDaily: () => startDaily(),
  notice,
});

const game = mountGame({
  getSettings: () => settings,
  onChange: g => {
    saved = g;
    save(KEYS.current, serializeGame(g));
  },
  onWin: g => {
    lastWin = g;
    const result = recordWin(records, g.difficulty, g.elapsed, g.hints);
    records = result.records;
    /** @type {null | { key: string, first: boolean, isBest: boolean, previous: number | null, streak: number }} */
    let daily = null;
    if (g.daily) {
      const d = recordDaily(records, g.daily, g.elapsed);
      records = d.records;
      daily = { key: g.daily, first: d.first, isBest: d.isBest, previous: d.previous, streak: d.streak };
    }
    save(KEYS.records, records);
    saved = null;
    save(KEYS.current, null);
    return { ...result, daily };
  },
  onHome: () => showMenu(),
  onNext: g => startNew(randomSeed(), g.difficulty),
  announce,
});

const refreshHome = () => {
  const key = todayKey();
  const today = dailyPuzzle(key);
  home.update({
    records,
    saved: saved && {
      difficulty: saved.difficulty,
      seed: saved.seed,
      left: emptyCount(saved),
      elapsed: saved.elapsed,
      daily: saved.daily,
    },
    daily: {
      key,
      difficulty: today.difficulty,
      done: records.daily.done[key] ?? null,
      streak: dailyStreakOn(records, key),
    },
  });
};

/** 머리글 가운데: 난이도 · 번호(오늘의 퍼즐이면 날짜도) */
const setTitle = (
  /** @type {Difficulty} */ difficulty,
  /** @type {number} */ seed,
  /** @type {string | null} */ daily = null
) =>
  $("session-title").replaceChildren(
    ...(daily ? [el("span", { text: `오늘의 퍼즐 ${dailyLabel(daily)} · ` })] : []),
    el("span", { text: `${DIFFICULTY_INFO[difficulty].name} · ` }),
    el("span", { class: "num", text: `No. ${seed}` })
  );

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
const startNew = async (seed, difficulty, daily = null) => {
  const token = ++generation;
  // 손댄 판을 끝내지 않고 다른 판을 시작하면 그 판은 사라진다 → 연속 완료가 끊긴다(같은 판을 다시 여는 것은 아니다)
  if (
    saved &&
    saved.history.length + saved.future.length > 0 &&
    !(saved.seed === seed && saved.difficulty === difficulty)
  ) {
    records = breakStreak(records);
    save(KEYS.records, records);
  }
  notice("");
  if (document.body.dataset.screen === "play") game.leave();
  document.body.dataset.screen = "play";
  setTitle(difficulty, seed, daily);
  game.prepare(difficulty);
  announce(`${DIFFICULTY_INFO[difficulty].name} 퍼즐 ${seed}번을 만드는 중`);
  try {
    const made = await requestPuzzle(seed, difficulty);
    if (token !== generation) return;
    play(
      createGame(seed, difficulty, {
        puzzle: made.puzzle,
        solution: made.solution,
        rating: {
          tier: made.rating.tier,
          score: made.rating.score,
          hardest: made.rating.hardest,
          hardCount: made.rating.hardCount,
        },
        daily,
      })
    );
  } catch {
    if (token !== generation) return;
    showMenu();
    notice("퍼즐을 만들지 못했어요. 다른 번호로 다시 시도해 주세요.");
  }
};

/** @param {Game} g */
const play = g => {
  notice("");
  saved = g;
  save(KEYS.current, serializeGame(g));
  document.body.dataset.screen = "play";
  setTitle(g.difficulty, g.seed, g.daily);
  game.start(g);
  announce(`${DIFFICULTY_INFO[g.difficulty].name} 퍼즐 ${g.seed}번을 시작합니다`);
};

/**
 * 오늘의 퍼즐: 푸는 중이면 이어서, 아니면 그날 판을 새로(이미 풀었어도 다시 풀 수 있다 — 기록은 더 빠를 때만 바뀐다)
 * @param {string} [key] 날짜(공유 링크로 연 지난 날짜). 없으면 오늘
 */
const startDaily = (key = todayKey()) => {
  if (saved && saved.daily === key) return play(saved);
  const p = dailyPuzzle(key);
  startNew(p.seed, p.difficulty, key);
};

const showMenu = () => {
  generation++;
  if (document.body.dataset.screen === "play") game.leave();
  document.body.dataset.screen = "menu";
  $("session-title").textContent = "";
  refreshHome();
  /** @type {HTMLElement | null} */ (
    document.querySelector("#continue-game:not([hidden]), #mode-list .menu-row")
  )?.focus({
    preventScroll: true,
  });
};

// ---- 공유 링크 ----
/** 판 이름: "오늘의 퍼즐 12월 3일(보통)" 또는 "보통 No. 12345" */
const puzzleName = (/** @type {{ seed: number, difficulty: Difficulty, daily: string | null }} */ g) =>
  g.daily
    ? `오늘의 퍼즐 ${dailyLabel(g.daily)}(${DIFFICULTY_INFO[g.difficulty].name})`
    : `${DIFFICULTY_INFO[g.difficulty].name} No. ${g.seed}`;

/** @param {{ seed: number, difficulty: Difficulty, daily: string | null }} g @param {string} text */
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
// 결과 카드 공유: 기록과 링크
game.onShareResult(() => {
  if (!lastWin) return;
  const g = lastWin;
  const parts = [formatTime(g.elapsed), g.hints ? `힌트 ${g.hints}` : "힌트 없이", `실수 ${g.mistakes}`];
  shareGame(g, `Sudoku ${puzzleName(g)} 완성 · ${parts.join(" · ")}`);
});

/**
 * 공유 링크로 받은 퍼즐을 연다. 손댄 판이 있으면 잃지 않게 바로 열지 않고 메뉴 맨 위에 "받은 퍼즐" 줄로 둔다.
 * @param {import("./app/links.js").SharedPuzzle | null} link
 */
const openLink = link => {
  if (!link) return;
  const open = () => (link.kind === "daily" ? startDaily(link.key) : startNew(link.seed, link.difficulty));
  const same =
    saved &&
    (link.kind === "daily"
      ? saved.daily === link.key
      : !saved.daily && saved.seed === link.seed && saved.difficulty === link.difficulty);
  if (same && saved) return play(saved);
  const touched = saved && saved.history.length + saved.future.length > 0;
  if (!touched) return open();
  if (document.body.dataset.screen !== "menu") showMenu();
  const p = link.kind === "daily" ? dailyPuzzle(link.key) : link;
  home.setIncoming({
    title:
      link.kind === "daily"
        ? `오늘의 퍼즐 ${dailyLabel(link.key)}`
        : `${DIFFICULTY_INFO[p.difficulty].name} No. ${p.seed}`,
    desc: "진행 중인 판이 있어 바로 열지 않았어요. 누르면 열어요.",
    onOpen: open,
  });
  notice("공유 링크로 받은 퍼즐이 있어요.");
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
  openRecords(/** @type {HTMLDialogElement} */ ($("records")), records, () => {
    records = normalizeRecords(null, DIFFICULTY_ORDER);
    save(KEYS.records, records);
    refreshHome();
    return records;
  });

$("go-home").addEventListener("click", showMenu);
$("open-settings").addEventListener("click", showSettings);
$("open-settings-row").addEventListener("click", showSettings);
$("open-help").addEventListener("click", showHelp);
$("open-help-row").addEventListener("click", showHelp);
$("open-records").addEventListener("click", showRecords);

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
openLink(takeLink());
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
