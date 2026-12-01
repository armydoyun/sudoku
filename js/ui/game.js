// 게임 화면: 판 그리기, 칸 고르기, 숫자 넣기(패드·키보드), 되돌리기, 시간, 일시정지, 결과 카드
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";
import { CELLS, PEERS } from "../core/sudoku.js";
import { emptyCount, errorCells, isComplete, place, undo } from "../core/game.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_INFO } from "./home.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../app/settings.js").Settings} Settings */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {{
 *   getSettings: () => Settings,
 *   onChange: (game: Game) => void,
 *   onWin: (game: Game) => { isBest: boolean, previous: number | null },
 *   onHome: () => void,
 *   onNext: (game: Game) => void,
 *   announce: (text: string) => void,
 * }} o
 */
export const mountGame = ({ getSettings, onChange, onWin, onHome, onNext, announce }) => {
  const boardEl = $("board");
  const padEl = $("pad");
  const pauseCard = $("pause-card");
  const resultCard = $("result-card");

  /** @type {Game | null} */
  let game = null;
  let selected = -1;
  let paused = false;
  let finished = false;
  /** 시간이 흐르기 시작한 시각(performance.now). 멈춰 있으면 null */
  let runningSince = /** @type {number | null} */ (null);
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let ticker;

  // 판 칸: 특수 버튼(.cell) — docs/DESIGN_SYSTEM.md "특수 버튼"
  const cells = Array.from({ length: CELLS }, (_, i) => {
    const cell = el("button", { type: "button", class: "cell", role: "gridcell", "data-index": String(i) });
    cell.addEventListener("click", () => select(i));
    boardEl.append(cell);
    return cell;
  });

  const padKeys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n =>
    button({
      label: String(n),
      class: "pad-key",
      "data-value": String(n),
      "aria-label": `${n} 넣기`,
      onClick: () => input(n),
    })
  );
  const eraseKey = iconButton({
    icon: "erase",
    label: "지우기",
    variant: "default",
    size: "m",
    class: "pad-key",
    "data-value": "0",
    onClick: () => input(0),
  });
  const undoBtn = button({ id: "undo", label: "되돌리기", icon: "undo", kbd: "Z", onClick: () => doUndo() });
  const pauseBtn = button({ id: "pause", label: "일시정지", icon: "pause", kbd: "P", onClick: () => pause() });
  padEl.append(...padKeys, eraseKey, el("div", { class: "pad-tools" }, undoBtn, pauseBtn));

  const elapsed = () => (game ? game.elapsed + (runningSince === null ? 0 : performance.now() - runningSince) : 0);

  const renderTime = () => {
    $("hud-time").textContent = formatTime(elapsed());
  };

  /** 시간을 game.elapsed에 모으고 멈춘다 */
  const stopClock = () => {
    if (game && runningSince !== null) game.elapsed += performance.now() - runningSince;
    runningSince = null;
    clearInterval(ticker);
    ticker = undefined;
  };

  const startClock = () => {
    if (runningSince !== null || !game || paused || finished) return;
    runningSince = performance.now();
    ticker = setInterval(renderTime, 250);
  };

  const render = () => {
    if (!game) return;
    const settings = getSettings();
    const errors = errorCells(game, settings.mistakes);
    const selValue = selected >= 0 ? game.board[selected] : 0;
    const peers = new Set(selected >= 0 ? PEERS[selected] : []);
    cells.forEach((cell, i) => {
      const d = /** @type {Game} */ (game).board[i];
      cell.textContent = d ? String(d) : "";
      const given = /** @type {Game} */ (game).puzzle[i] !== 0;
      cell.setAttribute(
        "aria-label",
        `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열, ${d ? d : "빈칸"}${given ? ", 주어진 숫자" : ""}${errors.has(i) ? ", 실수" : ""}`
      );
      cell.tabIndex = i === (selected < 0 ? 0 : selected) ? 0 : -1;
      cell.classList.toggle("is-given", given);
      cell.classList.toggle("is-selected", i === selected);
      cell.classList.toggle("is-peer", peers.has(i));
      cell.classList.toggle("is-same", settings.highlightSame && selValue !== 0 && d === selValue && i !== selected);
      cell.classList.toggle("is-error", errors.has(i));
    });
    $("hud-difficulty").textContent = DIFFICULTY_INFO[game.difficulty].name;
    $("hud-left").textContent = String(emptyCount(game));
    $("hud-time").closest("div")?.classList.toggle("is-invisible", !settings.showTimer);
    renderTime();
    undoBtn.disabled = finished || game.history.length === 0;
    const locked = finished || paused;
    for (const b of [...padKeys, eraseKey, pauseBtn]) b.disabled = locked;
  };

  /** @param {number} i */
  const select = i => {
    if (!game || paused || finished) return;
    selected = i;
    render();
  };

  const finish = () => {
    if (!game) return;
    stopClock();
    finished = true;
    selected = -1;
    const { isBest, previous } = onWin(game);
    $("result-summary").textContent = `${formatTime(game.elapsed)} · 실수 ${game.mistakes}`;
    $("result-note").textContent = isBest
      ? previous === null
        ? "첫 기록"
        : `최고 기록 · ${formatTime(previous - game.elapsed)} 단축`
      : "";
    resultCard.hidden = false;
    render();
    announce(`완성. ${formatTime(game.elapsed)}`);
    /** @type {HTMLElement} */ ($("result-next")).focus();
  };

  /** @param {number} value 1~9, 0은 지우기 */
  const input = value => {
    if (!game || paused || finished || selected < 0) return;
    if (!place(game, selected, value)) return;
    if (isComplete(game)) {
      finish();
      return;
    }
    onChange(game);
    render();
  };

  const doUndo = () => {
    if (!game || paused || finished) return;
    const at = undo(game);
    if (at < 0) return;
    selected = at;
    onChange(game);
    render();
    cells[at].focus({ preventScroll: true });
  };

  const pause = () => {
    if (!game || paused || finished) return;
    stopClock();
    paused = true;
    pauseCard.hidden = false;
    onChange(game);
    render();
    $("resume").focus();
  };

  const resume = () => {
    if (!game || !paused) return;
    paused = false;
    pauseCard.hidden = true;
    startClock();
    render();
    cells[selected < 0 ? 0 : selected].focus({ preventScroll: true });
  };

  $("resume").addEventListener("click", resume);
  $("result-home").addEventListener("click", () => onHome());
  $("result-next").addEventListener("click", () => game && onNext(game));

  // 다른 탭·앱으로 가면 시간을 멈춘다(돌아오면 일시정지 카드)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && runningSince !== null) pause();
  });

  /** @param {KeyboardEvent} e */
  const onKey = e => {
    if (document.body.dataset.screen !== "play" || document.querySelector("dialog[open]")) return;
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        doUndo();
      }
      return;
    }
    if (paused) {
      if (e.key === "p" || e.key === "P" || e.key === "Escape") resume();
      return;
    }
    if (/^[1-9]$/.test(e.key)) input(Number(e.key));
    else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") input(0);
    else if (e.key === "z" || e.key === "Z") doUndo();
    else if (e.key === "p" || e.key === "P") pause();
    else if (e.key.startsWith("Arrow") && !finished) {
      const cur = selected < 0 ? 0 : selected;
      let r = Math.floor(cur / 9);
      let c = cur % 9;
      if (selected >= 0) {
        if (e.key === "ArrowUp") r = (r + 8) % 9;
        if (e.key === "ArrowDown") r = (r + 1) % 9;
        if (e.key === "ArrowLeft") c = (c + 8) % 9;
        if (e.key === "ArrowRight") c = (c + 1) % 9;
      }
      select(r * 9 + c);
      cells[r * 9 + c].focus({ preventScroll: true });
    } else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", onKey);

  return {
    /** @param {Game} next */
    start(next) {
      stopClock();
      game = next;
      selected = -1;
      paused = false;
      finished = false;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      startClock();
      render();
      cells[0].focus({ preventScroll: true });
    },
    /** 화면을 떠날 때: 시간을 모으고 멈춘다 */
    leave() {
      stopClock();
      if (game && !finished) onChange(game);
    },
    /** 지금까지 흐른 시간을 모아 저장하고, 흐르던 중이면 계속 흐르게 한다(창을 닫을 때) */
    persist() {
      if (!game || finished) return;
      const running = runningSince !== null;
      stopClock();
      onChange(game);
      if (running) startClock();
    },
    refresh: render,
    get current() {
      return finished ? null : game;
    },
    elapsed,
  };
};
