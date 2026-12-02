// 시작점: 저장된 설정·기록·진행 중인 판을 읽고, 첫 화면과 게임 화면을 오간다.
import { hydrateIcons } from "./ui/icons.js";
import { el } from "./ui/dom.js";
import { DIFFICULTY_INFO, DIFFICULTY_ORDER, mountHome } from "./ui/home.js";
import { mountGame } from "./ui/game.js";
import { mountSettings, openHelp, openRecords } from "./ui/dialogs.js";
import { KEYS, load, save } from "./app/storage.js";
import { applyPad, applyScheme, normalizeSettings } from "./app/settings.js";
import { normalizeRecords, recordWin } from "./core/records.js";
import { MAX_SEED, createGame, emptyCount, restoreGame, serializeGame } from "./core/game.js";

/** @typedef {import("./core/sudoku.js").Difficulty} Difficulty */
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
  onStart: difficulty => play(createGame(randomSeed(), difficulty)),
  onOpen: (seed, difficulty) => play(createGame(seed, difficulty)),
  onContinue: () => saved && play(saved),
  notice,
});

const game = mountGame({
  getSettings: () => settings,
  onChange: g => {
    saved = g;
    save(KEYS.current, serializeGame(g));
  },
  onWin: g => {
    const result = recordWin(records, g.difficulty, g.elapsed);
    records = result.records;
    save(KEYS.records, records);
    saved = null;
    save(KEYS.current, null);
    return result;
  },
  onHome: () => showMenu(),
  onNext: g => play(createGame(randomSeed(), g.difficulty)),
  announce,
});

const refreshHome = () =>
  home.update({
    records,
    saved: saved && {
      difficulty: saved.difficulty,
      seed: saved.seed,
      left: emptyCount(saved),
      elapsed: saved.elapsed,
    },
  });

/** @param {Game} g */
const play = g => {
  notice("");
  saved = g;
  save(KEYS.current, serializeGame(g));
  document.body.dataset.screen = "play";
  $("session-title").replaceChildren(
    el("span", { text: `${DIFFICULTY_INFO[g.difficulty].name} · ` }),
    el("span", { class: "num", text: `No. ${g.seed}` })
  );
  game.start(g);
  announce(`${DIFFICULTY_INFO[g.difficulty].name} 퍼즐 ${g.seed}번을 시작합니다`);
};

const showMenu = () => {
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

refreshHome();
