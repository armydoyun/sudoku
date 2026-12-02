// 게임 화면: 판 그리기, 칸 고르기, 숫자·후보 메모 넣기(키보드·숫자 패드), 되돌리기, 시간, 일시정지, 결과 카드.
// 키보드만으로 끝까지 할 수 있다. 고정 키: 1–9 넣기 · 0 지우기 · Shift+숫자(이번만 반대 모드) · Esc 메뉴 · Ctrl+Z 되돌리기.
// 칸 옮기기·메모 모드·지우기·되돌리기·힌트·일시정지는 설정의 키 배치(js/input/keymap.js)를 따른다.
// 힌트는 누를 때마다 더 자세히: 1) 어느 칸인지와 필요한 해법 2) 근거(단계별 설명, 근거 칸·지워지는 메모) 3) 숫자를 넣는다.
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";
import { CELLS, PEERS } from "../core/sudoku.js";
import { emptyCount, errorCells, isComplete, noteDigits, place, toggleNote, undo } from "../core/game.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_INFO } from "./home.js";
import { compileKeymap, keyLabel } from "../input/keymap.js";
import { keyGuideRows } from "./keycap.js";
import { TECHNIQUE_BY_ID, TIER_NAMES } from "../core/logic/index.js";
import { cellName } from "../core/logic/grid.js";
import { eliminationsByCell, findHint, techniqueName } from "../core/hint.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../app/settings.js").Settings} Settings */

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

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
  /** 메모 모드: 숫자를 넣는 대신 후보 메모를 켜고 끈다 */
  let noteMode = false;
  /** 시간이 흐르기 시작한 시각(performance.now). 멈춰 있으면 null */
  let runningSince = /** @type {number | null} */ (null);
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let ticker;
  /** 지금 보고 있는 힌트와 단계(0: 없음). 판이 바뀌면 지운다 */
  let hint = /** @type {import("../core/hint.js").Hint | null} */ (null);
  let hintStage = 0;
  const hintBtn = /** @type {HTMLButtonElement} */ ($("hint"));
  const hintText = $("hint-text");
  const hintStageEl = $("hint-stage");
  const HINT_IDLE = "막히면 힌트를 눌러 보세요. 누를 때마다 더 자세히 알려 줘요.";

  // 판 칸: 특수 버튼(.cell) — docs/DESIGN_SYSTEM.md "특수 버튼"
  const cells = Array.from({ length: CELLS }, (_, i) => {
    const cell = el("button", { type: "button", class: "cell", role: "gridcell", "data-index": String(i) });
    cell.addEventListener("click", () => select(i));
    boardEl.append(cell);
    return cell;
  });

  const padKeys = DIGITS.map(n =>
    button({ label: String(n), class: "pad-key", "data-value": String(n), onClick: () => input(n) })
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
  const noteBtn = button({
    id: "note-mode",
    label: "메모",
    icon: "edit",
    kbd: "N",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => setNoteMode(!noteMode),
  });
  const undoBtn = button({ id: "undo", label: "되돌리기", icon: "undo", kbd: "Z", onClick: () => doUndo() });
  const pauseBtn = button({ id: "pause", label: "일시정지", icon: "pause", kbd: "P", onClick: () => pause() });
  padEl.append(...padKeys, eraseKey, el("div", { class: "pad-tools" }, noteBtn, undoBtn, pauseBtn));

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

  /**
   * 칸 안 3×3 메모 격자. 자리는 늘 같고(1은 왼쪽 위, 9는 오른쪽 아래) 꺼진 숫자는 빈 칸이다.
   * @param {number} mask
   * @param {number} same 강조할 숫자(고른 칸의 값)
   * @param {Set<number> | undefined} struck 힌트가 지우는 후보(줄을 긋는다)
   */
  const notesGrid = (mask, same, struck) =>
    el(
      "span",
      { class: "cell-notes", "aria-hidden": "true" },
      ...DIGITS.map(d => {
        const on = Boolean(mask & (1 << (d - 1)));
        const cls = ["note", on && d === same ? "is-same" : "", on && struck?.has(d) ? "is-hint-elim" : ""];
        return el("span", { class: cls.filter(Boolean).join(" "), text: on ? String(d) : "" });
      })
    );

  /** 힌트가 강조할 칸과 지우는 후보 */
  const hintMarks = () => {
    /** @type {Set<number>} */
    const cellsOn = new Set();
    /** @type {Map<number, Set<number>>} */
    let struck = new Map();
    if (!hint || !hintStage) return { cellsOn, struck };
    if (hint.kind === "mistake") hint.cells.forEach(c => cellsOn.add(c));
    else {
      cellsOn.add(hint.cell);
      if (hint.kind === "step" && hintStage >= 2) {
        for (const st of hint.steps) st.cells.forEach(c => cellsOn.add(c));
        struck = eliminationsByCell(hint.steps);
      }
    }
    return { cellsOn, struck };
  };

  const render = () => {
    if (!game) return;
    const g = game;
    const settings = getSettings();
    const errors = errorCells(g, settings.mistakes);
    const selValue = selected >= 0 ? g.board[selected] : 0;
    const peers = new Set(selected >= 0 ? PEERS[selected] : []);
    const marks = hintMarks();
    cells.forEach((cell, i) => {
      const d = g.board[i];
      const given = g.puzzle[i] !== 0;
      const notes = d ? [] : noteDigits(g.notes[i]);
      if (d) cell.textContent = String(d);
      else if (notes.length)
        cell.replaceChildren(notesGrid(g.notes[i], settings.highlightSame ? selValue : 0, marks.struck.get(i)));
      else cell.textContent = "";
      cell.setAttribute(
        "aria-label",
        `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열, ${d ? d : "빈칸"}${given ? ", 주어진 숫자" : ""}` +
          `${notes.length ? `, 메모 ${notes.join(" ")}` : ""}${errors.has(i) ? ", 실수" : ""}`
      );
      cell.tabIndex = i === (selected < 0 ? 0 : selected) ? 0 : -1;
      cell.classList.toggle("is-given", given);
      cell.classList.toggle("has-notes", notes.length > 0);
      cell.classList.toggle("is-selected", i === selected);
      cell.classList.toggle("is-peer", peers.has(i));
      cell.classList.toggle("is-same", settings.highlightSame && selValue !== 0 && d === selValue && i !== selected);
      cell.classList.toggle("is-error", errors.has(i));
      cell.classList.toggle("is-hint", marks.cellsOn.has(i));
    });
    $("hud-difficulty").textContent = DIFFICULTY_INFO[g.difficulty].name;
    $("hud-left").textContent = String(emptyCount(g));
    $("hud-time").closest("div")?.classList.toggle("is-invisible", !settings.showTimer);
    renderTime();
    noteBtn.setAttribute("aria-pressed", String(noteMode));
    boardEl.classList.toggle("is-note-mode", noteMode);
    $("key-guide-mode").textContent = noteMode ? "메모" : "숫자";
    renderKeys(settings.keymap);
    for (const b of padKeys) b.setAttribute("aria-label", `${b.dataset.value} ${noteMode ? "메모" : "넣기"}`);
    undoBtn.disabled = finished || g.history.length === 0;
    const locked = finished || paused;
    for (const b of [...padKeys, eraseKey, noteBtn, pauseBtn, hintBtn]) b.disabled = locked;
    hintStageEl.textContent = hint && hintStage ? `${hintStage}/${hint.kind === "step" ? 3 : 2}` : "";
  };

  /** 키 배치가 바뀌었을 때만: 게임 화면 키보드 안내와 패드 버튼의 단축키 표시 */
  let keysFor = /** @type {unknown} */ (null);
  /** @param {import("../input/keymap.js").Keymap} keymap */
  const renderKeys = keymap => {
    if (keysFor === keymap) return;
    keysFor = keymap;
    $("key-guide-rows").replaceChildren(
      ...keyGuideRows(keymap).map(([label, caps]) =>
        el("div", {}, el("span", { class: "keys-label", text: label }), ...caps)
      )
    );
    /** @type {Array<[HTMLButtonElement, import("../input/keymap.js").ActionId]>} */
    const withKeys = [
      [noteBtn, "NOTE"],
      [undoBtn, "UNDO"],
      [pauseBtn, "PAUSE"],
      [hintBtn, "HINT"],
    ];
    for (const [btn, id] of withKeys) {
      const kbd = btn.querySelector("kbd");
      const code = keymap[id][0];
      // 화살표처럼 이름이 긴 키는 버튼에 적지 않는다(안내에는 아이콘으로 보인다)
      if (kbd) kbd.textContent = code && !code.startsWith("Arrow") ? keyLabel(code) : "";
    }
  };

  /** @param {number} i */
  const select = i => {
    if (!game || paused || finished) return;
    selected = i;
    render();
  };

  /** @param {boolean} on */
  const setNoteMode = on => {
    if (!game || paused || finished) return;
    noteMode = on;
    render();
    announce(on ? "메모 모드" : "숫자 모드");
  };

  const finish = () => {
    if (!game) return;
    stopClock();
    finished = true;
    selected = -1;
    const { isBest, previous } = onWin(game);
    $("result-summary").textContent =
      `${formatTime(game.elapsed)} · 실수 ${game.mistakes}` + (game.hints ? ` · 힌트 ${game.hints}` : "");
    const hardest = game.rating?.hardest ? TECHNIQUE_BY_ID[game.rating.hardest] : null;
    $("result-rating").textContent =
      hardest && game.rating
        ? `가장 어려운 해법: ${hardest.name}(${TIER_NAMES[hardest.tier]}) · 난이도 점수 ${game.rating.score}`
        : "";
    $("result-note").textContent = isBest
      ? previous === null
        ? "첫 기록"
        : `최고 기록 · ${formatTime(previous - game.elapsed)} 단축`
      : "";
    resultCard.hidden = false;
    render();
    announce(`완성. ${formatTime(game.elapsed)}`);
    $("result-next").focus();
  };

  /**
   * 숫자 하나를 넣거나(숫자 모드) 메모를 켜고 끈다(메모 모드). 0은 지우기.
   * @param {number} value
   * @param {boolean} [invert] 이번 한 번만 반대 모드로(Shift+숫자)
   */
  const input = (value, invert = false) => {
    if (!game || paused || finished || selected < 0) return;
    const asNote = value !== 0 && noteMode !== invert;
    const changed = asNote
      ? toggleNote(game, selected, value)
      : place(game, selected, value, { autoClear: getSettings().autoClearNotes });
    if (!changed) return;
    clearHint();
    if (isComplete(game)) {
      finish();
      return;
    }
    onChange(game);
    render();
  };

  /** @param {string} [text] 힌트 칸에 남길 글(없으면 안내 문구) */
  const clearHint = text => {
    hint = null;
    hintStage = 0;
    hintText.textContent = text ?? HINT_IDLE;
  };

  /**
   * 힌트 칸의 글: 굵은 머리말 + 본문(+ 단계 목록)
   * @param {string} head @param {string} body @param {string[]} [items]
   */
  const showHintText = (head, body, items = []) => {
    hintText.replaceChildren(
      el("strong", { text: head }),
      ` ${body}`,
      ...(items.length ? [el("ol", {}, ...items.map(t => el("li", { text: t })))] : [])
    );
    announce(`${head} ${body} ${items.join(" ")}`);
  };

  /** 힌트의 숫자를 넣는다(실수로 세지 않는 정답) */
  const applyHint = (/** @type {number} */ cell, /** @type {number} */ digit) => {
    if (!game) return;
    place(game, cell, digit, { autoClear: getSettings().autoClearNotes });
    selected = cell;
    if (isComplete(game)) {
      clearHint();
      finish();
      return;
    }
    onChange(game);
  };

  /** 힌트 버튼·키: 같은 힌트를 누를수록 자세히 */
  const requestHint = () => {
    if (!game || paused || finished) return;
    if (!hint) {
      hint = findHint(game);
      hintStage = 0;
      if (!hint) return;
      game.hints += 1;
      onChange(game);
    }
    hintStage += 1;
    const h = hint;
    if (h.kind === "mistake") {
      const names = h.cells.map(cellName).join(", ");
      if (hintStage === 1) {
        selected = h.cells[0];
        showHintText("틀린 숫자가 있어요.", `${names}. 한 번 더 누르면 지워요.`);
      } else {
        for (const c of h.cells) place(game, c, 0);
        selected = h.cells[0];
        onChange(game);
        clearHint();
        showHintText("틀린 숫자를 지웠어요.", names);
      }
    } else if (h.kind === "reveal") {
      if (hintStage === 1) {
        selected = h.cell;
        showHintText("이 칸부터 풀어 보세요.", `${cellName(h.cell)}. 한 번 더 누르면 답을 넣어요.`);
      } else {
        applyHint(h.cell, h.digit);
        if (!finished) {
          clearHint();
          showHintText("넣었어요.", `${cellName(h.cell)} = ${h.digit}`);
        }
      }
    } else if (hintStage === 1) {
      selected = h.cell;
      showHintText(
        "강조한 칸의 숫자를 찾을 수 있어요.",
        `필요한 해법: ${h.techniques.map(techniqueName).join(", ")}. 한 번 더 누르면 근거를 보여 줘요.`
      );
    } else if (hintStage === 2) {
      showHintText(
        `${cellName(h.cell)} = ${h.digit}`,
        "근거(차례대로). 한 번 더 누르면 넣어요.",
        h.steps.map(st => `${techniqueName(st.technique)}: ${st.detail}`)
      );
    } else {
      applyHint(h.cell, h.digit);
      if (!finished) {
        clearHint();
        showHintText("넣었어요.", `${cellName(h.cell)} = ${h.digit}`);
      }
    }
    if (!finished) {
      render();
      if (selected >= 0) cells[selected].focus({ preventScroll: true });
    }
  };
  hintBtn.addEventListener("click", requestHint);

  const doUndo = () => {
    if (!game || paused || finished) return;
    const at = undo(game);
    if (at < 0) return;
    clearHint();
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

  /** @param {number} i */
  const moveTo = i => {
    select(i);
    cells[i].focus({ preventScroll: true });
  };

  $("resume").addEventListener("click", resume);
  $("result-home").addEventListener("click", () => onHome());
  $("result-next").addEventListener("click", () => game && onNext(game));

  // 다른 탭·앱으로 가면 시간을 멈춘다(돌아오면 일시정지 카드)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && runningSince !== null) pause();
  });

  /** 키 배치는 설정이 바뀔 때만 다시 만든다 */
  let compiled = { from: /** @type {unknown} */ (null), map: /** @type {Map<string, string>} */ (new Map()) };
  const actionFor = (/** @type {string} */ code) => {
    const keymap = getSettings().keymap;
    if (compiled.from !== keymap) compiled = { from: keymap, map: compileKeymap(keymap) };
    return compiled.map.get(code);
  };

  /** @param {string} action */
  const move = action => {
    const cur = selected < 0 ? 0 : selected;
    let r = Math.floor(cur / 9);
    let c = cur % 9;
    if (selected >= 0) {
      if (action === "UP") r = (r + 8) % 9;
      if (action === "DOWN") r = (r + 1) % 9;
      if (action === "LEFT") c = (c + 8) % 9;
      if (action === "RIGHT") c = (c + 1) % 9;
    }
    moveTo(r * 9 + c);
  };

  // 키는 e.code(물리 위치)로 본다: 한글 입력 상태에서도 같은 자리에서 동작하도록
  /** @param {KeyboardEvent} e */
  const onKey = e => {
    if (document.body.dataset.screen !== "play" || document.querySelector("dialog[open]")) return;
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      if (e.code === "KeyZ") {
        e.preventDefault();
        doUndo();
      }
      return;
    }
    if (finished) return; // 결과 카드의 버튼은 Tab·Enter로
    const action = actionFor(e.code);
    if (paused) {
      if (action === "PAUSE" || e.key === "Escape") {
        e.preventDefault();
        resume();
      }
      return;
    }
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    if (digit) input(Number(digit[1]), e.shiftKey);
    else if (e.key === "Escape") onHome();
    else if (action === "ERASE") input(0);
    else if (action === "NOTE") setNoteMode(!noteMode);
    else if (action === "UNDO") doUndo();
    else if (action === "PAUSE") pause();
    else if (action === "HINT") requestHint();
    else if (action === "UP" || action === "DOWN" || action === "LEFT" || action === "RIGHT") move(action);
    else return;
    e.preventDefault();
  };
  document.addEventListener("keydown", onKey);

  const boardWrap = /** @type {HTMLElement} */ (boardEl.parentElement);

  return {
    /**
     * 퍼즐을 만드는 동안: 판을 비우고 "만드는 중" 카드. 입력은 막힌다(game이 없다)
     * @param {import("../core/generator.js").Level} difficulty
     */
    prepare(difficulty) {
      stopClock();
      game = null;
      selected = -1;
      paused = false;
      finished = false;
      noteMode = false;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      boardWrap.classList.add("is-loading");
      for (const cell of cells) {
        cell.textContent = "";
        cell.className = "cell";
        cell.removeAttribute("aria-label");
      }
      $("hud-difficulty").textContent = DIFFICULTY_INFO[difficulty].name;
      $("hud-left").textContent = "–";
      $("hud-time").textContent = formatTime(0);
      $("key-guide-mode").textContent = "숫자";
      renderKeys(getSettings().keymap);
      for (const b of [...padKeys, eraseKey, noteBtn, undoBtn, pauseBtn, hintBtn]) b.disabled = true;
      clearHint();
      hintStageEl.textContent = "";
    },
    /** @param {Game} next */
    start(next) {
      boardWrap.classList.remove("is-loading");
      stopClock();
      game = next;
      paused = false;
      finished = false;
      noteMode = false;
      pauseCard.hidden = true;
      resultCard.hidden = true;
      clearHint();
      startClock();
      // 첫 빈칸을 골라 둔다 → 키보드로 바로 숫자를 넣을 수 있다
      const first = game.board.indexOf(0);
      selected = first < 0 ? 0 : first;
      render();
      cells[selected].focus({ preventScroll: true });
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
