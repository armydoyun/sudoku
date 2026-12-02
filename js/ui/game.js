// 게임 화면: 판 그리기, 칸 고르기, 숫자·후보 메모 넣기(키보드·숫자 패드), 되돌리기, 시간, 일시정지, 결과 카드.
// 키보드만으로 끝까지 할 수 있다. 고정 키: 1–9 넣기 · 0 지우기 · Shift+숫자(이번만 반대 모드) · Esc 메뉴 · Ctrl+Z 되돌리기.
// 칸 옮기기·메모 모드·지우기·되돌리기·힌트·일시정지는 설정의 키 배치(js/input/keymap.js)를 따른다.
// 힌트 두 가지(설명은 판 위 그림 — js/ui/hint-overlay.js):
//   다음 숫자(H): 1) 확정할 수 있는 칸과 필요한 해법 2) 근거를 장면으로 하나씩(H 다음, Shift+H 이전) 3) 넣기
//   다음 한 수(G): 1) 지금 쓸 수 있는 해법과 살펴볼 곳 2) 근거 그림 3) 적용(후보 제거는 메모에, 확정은 판에)
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";
import { CELLS, PEERS } from "../core/sudoku.js";
import {
  applyHintStep,
  emptyCount,
  errorCells,
  fillNotes,
  isComplete,
  noteDigits,
  place,
  resetNotes,
  toggleNote,
  undo,
} from "../core/game.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_INFO } from "./home.js";
import { compileKeymap } from "../input/keymap.js";
import { keyGuideRows, keycap } from "./keycap.js";
import { TECHNIQUE_BY_ID, TIER_NAMES } from "../core/logic/index.js";
import { cellName, createGrid } from "../core/logic/grid.js";
import { findHint, findNextStep, techniqueName, techniqueTier } from "../core/hint.js";
import { createOverlay } from "./hint-overlay.js";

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
  /**
   * 지금 보고 있는 힌트. 판이 바뀌면 지운다.
   * type: 어느 버튼으로 시작했나 · stage: 1 어디 / 2 근거 · scene: 다음 숫자의 장면 번호
   * @type {null | { type: "digit" | "step", hint: import("../core/hint.js").Hint, stage: 1 | 2, scene: number }}
   */
  let hs = null;
  /** 흐린 후보를 그린 칸(내 메모를 잠시 가린다) */
  let ghosted = new Set();
  const hintBtn = /** @type {HTMLButtonElement} */ ($("hint"));
  const stepBtn = /** @type {HTMLButtonElement} */ ($("hint-step"));
  const fillBtn = /** @type {HTMLButtonElement} */ ($("fill-notes"));
  const hintText = $("hint-text");
  const hintChip = $("hint-chip");
  const hintDots = $("hint-dots");
  const HINT_IDLE = "다음 숫자: 확정할 수 있는 칸과 근거. 다음 한 수: 지금 쓸 수 있는 해법 하나.";
  const overlay = createOverlay(/** @type {HTMLElement} */ (boardEl.parentElement));
  const prevBtn = iconButton({ icon: "arrow-left", label: "이전 장면", variant: "default", onClick: () => hintBack() });
  const nextBtn = iconButton({
    icon: "arrow-right",
    label: "다음 장면",
    variant: "default",
    onClick: () => hintForward(),
  });
  const applyBtn = button({
    id: "hint-apply",
    label: "넣기",
    variant: "primary",
    size: "s",
    onClick: () => hintApply(),
  });
  $("hint-nav").append(prevBtn, nextBtn, applyBtn);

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
    kbd: " ",
    class: "btn-toggle",
    "aria-pressed": "false",
    onClick: () => setNoteMode(!noteMode),
  });
  // 단축키 자리(kbd)는 키 배치가 키캡으로 채운다(renderKeys)
  const undoBtn = button({ id: "undo", label: "되돌리기", icon: "undo", kbd: " ", onClick: () => doUndo() });
  const pauseBtn = button({ id: "pause", label: "일시정지", icon: "pause", kbd: " ", onClick: () => pause() });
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
   */
  const notesGrid = (/** @type {number} */ mask, /** @type {number} */ same) =>
    el(
      "span",
      { class: "cell-notes", "aria-hidden": "true" },
      ...DIGITS.map(d => {
        const on = Boolean(mask & (1 << (d - 1)));
        return el("span", { class: `note${on && d === same ? " is-same" : ""}`, text: on ? String(d) : "" });
      })
    );

  /** 힌트가 옅게 칠할 칸(틀린 숫자·메모·답 보기·다음 숫자 1단계의 칸) */
  const hintCells = () => {
    if (!hs) return new Set();
    const h = hs.hint;
    if (h.kind === "mistake" || h.kind === "notes") return new Set(h.cells);
    if (h.kind === "reveal" || (h.kind === "step" && hs.stage === 1)) return new Set([h.cell]);
    return new Set();
  };

  const render = () => {
    if (!game) return;
    const g = game;
    const settings = getSettings();
    const errors = errorCells(g, settings.mistakes);
    const selValue = selected >= 0 ? g.board[selected] : 0;
    const peers = new Set(selected >= 0 ? PEERS[selected] : []);
    const marked = hintCells();
    cells.forEach((cell, i) => {
      const d = g.board[i];
      const given = g.puzzle[i] !== 0;
      const notes = d ? [] : noteDigits(g.notes[i]);
      if (d) cell.textContent = String(d);
      else if (notes.length) cell.replaceChildren(notesGrid(g.notes[i], settings.highlightSame ? selValue : 0));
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
      cell.classList.toggle("is-hint", marked.has(i));
      cell.classList.toggle("is-ghosted", ghosted.has(i));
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
    for (const b of [...padKeys, eraseKey, noteBtn, pauseBtn, hintBtn, stepBtn, fillBtn]) b.disabled = locked;
    renderHintNav(locked);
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
      [stepBtn, "NEXT_STEP"],
      [fillBtn, "FILL"],
    ];
    // 버튼 안 단축키는 첫 번째 키를 키캡으로(tetri-sharp와 같은 모양 — 화살표 키는 아이콘)
    for (const [btn, id] of withKeys) {
      const code = keymap[id][0];
      btn.querySelector("kbd")?.replaceChildren(...(code ? [keycap(code)] : []));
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
    hs = null;
    ghosted = new Set();
    overlay.clear();
    hintChip.textContent = "";
    hintDots.replaceChildren();
    hintText.textContent = text ?? HINT_IDLE;
  };

  /** 힌트 칸의 이전·다음·넣기 버튼 상태(자리는 늘 그대로) */
  const renderHintNav = (/** @type {boolean} */ locked) => {
    const h = hs?.hint;
    prevBtn.disabled = locked || !hs || !(hs.stage === 2 && h && (h.kind === "step" || h.kind === "next"));
    nextBtn.disabled =
      locked ||
      !hs ||
      !h ||
      !(
        (h.kind === "step" && !(hs.stage === 2 && hs.scene === h.scenes.length - 1)) ||
        (h.kind === "next" && hs.stage === 1)
      );
    applyBtn.disabled = locked || !hs;
    const label = !h
      ? "넣기"
      : h.kind === "mistake"
        ? "지우기"
        : h.kind === "notes"
          ? "고치기"
          : h.kind === "next" && !h.scene.step.placements.length
            ? "적용"
            : "넣기";
    /** @type {HTMLElement} */ (applyBtn.querySelector(".btn-label")).textContent = label;
  };

  /** 지금 힌트를 판·그림·글로 보인다 */
  const showHint = () => {
    if (!hs || !game) return;
    const h = hs.hint;
    const names = (/** @type {number[]} */ cells) => cells.map(cellName).join(", ");
    const chipOf = (/** @type {string} */ id) => `${techniqueName(id)} · ${TIER_NAMES[techniqueTier(id)]}`;
    hintDots.replaceChildren();
    ghosted = new Set();
    overlay.clear();
    let text = "";
    if (h.kind === "mistake") {
      hintChip.textContent = "틀린 숫자";
      text = `${names(h.cells)}의 숫자가 정답과 달라요. 지우기를 누르면 지워요.`;
      selected = h.cells[0];
    } else if (h.kind === "notes") {
      hintChip.textContent = "메모 확인";
      text = `${names(h.cells)}의 메모에 정답이 빠져 있어요. 고치기를 누르면 그 칸의 후보를 다시 채워요.`;
      selected = h.cells[0];
    } else if (h.kind === "reveal") {
      hintChip.textContent = "답 보기";
      text = `이 칸부터 풀어 보세요(${cellName(h.cell)}). 넣기를 누르면 답을 넣어요.`;
      selected = h.cell;
    } else if (h.kind === "step") {
      selected = h.cell;
      if (hs.stage === 1) {
        hintChip.textContent = "다음 숫자";
        text = `강조한 칸의 숫자를 찾을 수 있어요. 필요한 해법: ${h.techniques.map(techniqueName).join(", ")}`;
        overlay.draw({
          visual: { units: [], cells: [], cands: [], links: [] },
          cands: [],
          level: "region",
          target: h.cell,
        });
      } else {
        const scene = h.scenes[hs.scene];
        hintChip.textContent = chipOf(scene.step.technique);
        hintDots.append(
          ...h.scenes.map((_, k) => el("i", { class: k === hs?.scene ? "is-on" : "" })),
          el("span", { class: "num", text: ` ${hs.scene + 1}/${h.scenes.length}` })
        );
        text = scene.step.detail;
        ghosted = overlay.draw({ visual: scene.step.visual, cands: scene.cands, level: "full" });
      }
    } else {
      const { step, cands } = h.scene;
      hintChip.textContent = chipOf(step.technique);
      if (hs.stage === 1) {
        text = `${techniqueName(step.technique)} 해법을 쓸 수 있어요. 강조한 곳을 살펴보세요.`;
        overlay.draw({ visual: step.visual, cands, level: "region" });
      } else {
        text = step.detail;
        ghosted = overlay.draw({ visual: step.visual, cands, level: "full" });
      }
    }
    hintText.textContent = text;
    announce(`${hintChip.textContent}. ${text}`);
    render();
    if (selected >= 0) cells[selected].focus({ preventScroll: true });
  };

  /**
   * 힌트 버튼·키: 같은 종류면 한 단계 더, 다른 종류거나 처음이면 새로 찾는다
   * @param {"digit" | "step"} [type] 없으면 지금 힌트를 앞으로(다음 장면 버튼)
   */
  const hintForward = type => {
    if (!game || paused || finished) return;
    if (type && (!hs || hs.type !== type)) {
      const hint = type === "digit" ? findHint(game) : findNextStep(game);
      if (!hint) return;
      hs = { type, hint, stage: 1, scene: 0 };
      game.hints += 1;
      onChange(game);
      showHint();
      return;
    }
    if (!hs) return;
    const h = hs.hint;
    if (h.kind === "step") {
      if (hs.stage === 1) hs.stage = 2;
      else if (hs.scene < h.scenes.length - 1) hs.scene += 1;
      else return hintApply();
    } else if (h.kind === "next" && hs.stage === 1) hs.stage = 2;
    else return hintApply();
    showHint();
  };

  /** 이전 장면(Shift+힌트 키) */
  const hintBack = () => {
    if (!hs || paused || finished) return;
    if (hs.stage !== 2) return;
    if (hs.hint.kind === "step" && hs.scene > 0) hs.scene -= 1;
    else hs.stage = 1;
    showHint();
  };

  /** 넣기·적용·지우기·고치기 */
  const hintApply = () => {
    if (!hs || !game || paused || finished) return;
    const g = game;
    const h = hs.hint;
    let done = "";
    if (h.kind === "mistake") {
      for (const c of h.cells) place(g, c, 0);
      done = `틀린 숫자를 지웠어요: ${h.cells.map(cellName).join(", ")}`;
    } else if (h.kind === "notes") {
      resetNotes(g, h.cells, createGrid(g.board).cands);
      done = `메모를 다시 채웠어요: ${h.cells.map(cellName).join(", ")}`;
    } else if (h.kind === "step" || h.kind === "reveal") {
      place(g, h.cell, h.digit, { autoClear: getSettings().autoClearNotes });
      done = `넣었어요: ${cellName(h.cell)} = ${h.digit}`;
    } else {
      const { step, cands } = h.scene;
      const filled = step.eliminations.some(([c]) => !g.notes[c]);
      applyHintStep(g, step, cands);
      done = step.placements.length
        ? `넣었어요: ${step.placements.map(([c, d]) => `${cellName(c)} = ${d}`).join(", ")}`
        : `후보 ${step.eliminations.length}개를 지웠어요${filled ? "(메모가 없던 칸은 후보를 채운 뒤 지웠어요)" : ""}.`;
    }
    selected = h.kind === "mistake" || h.kind === "notes" ? h.cells[0] : h.kind === "next" ? selected : h.cell;
    clearHint(done);
    announce(done);
    if (isComplete(g)) {
      finish();
      return;
    }
    onChange(g);
    render();
    if (selected >= 0) cells[selected].focus({ preventScroll: true });
  };

  /** 후보 채우기(F): 빈칸마다 가능한 후보를 메모로 */
  const doFill = () => {
    if (!game || paused || finished) return;
    if (!fillNotes(game, createGrid(game.board).cands)) {
      clearHint("채울 후보가 없어요.");
      return;
    }
    clearHint("빈칸마다 후보를 채웠어요. 되돌리기로 되돌릴 수 있어요.");
    onChange(game);
    render();
  };

  hintBtn.addEventListener("click", () => hintForward("digit"));
  stepBtn.addEventListener("click", () => hintForward("step"));
  fillBtn.addEventListener("click", doFill);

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
    else if (action === "HINT") e.shiftKey ? hintBack() : hintForward("digit");
    else if (action === "NEXT_STEP") e.shiftKey ? hintBack() : hintForward("step");
    else if (action === "FILL") doFill();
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
      clearHint();
      for (const b of [...padKeys, eraseKey, noteBtn, undoBtn, pauseBtn, hintBtn, stepBtn, fillBtn]) b.disabled = true;
      renderHintNav(true);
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
