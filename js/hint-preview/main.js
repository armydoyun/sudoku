// 힌트 견본(개발용 hint-preview.html): 해법을 하나 골라 그 해법의 설명 장면을 모두 펼쳐 게임과 같은 그림으로 보인다.
// 판은 해법 연습 판(원본 4판 × 숫자 바꾸기 9가지 = 36가지)에서 고른다. "다른 판"은 무작위로 다시 고른다.
// 장면마다 번호(해법 id · 판 번호 · 장면 n/m)를 붙여 검수할 때 그 번호로 짚을 수 있게 한다.
// 해법마다 "확인 완료"를 표시한다(이 브라우저에만 저장). 고른 해법은 주소 #해법id에 남는다.
import { TIER_NAMES } from "../core/logic/index.js";
import { ALL_TECHNIQUES } from "../core/logic/extended.js";
import { createPractice, practiceScene } from "../core/practice.js";
import { PRACTICE_BOARDS } from "../core/practice-boards.js";
import { explainStep } from "../core/hint-explanation.js";
import { button, dropdown, iconButton, segmented, setSegmented, toggle } from "../ui/components.js";
import { el } from "../ui/dom.js";
import { createOverlay } from "../ui/hint-overlay.js";
import { createBoardLines } from "../ui/board-lines.js";
import { bindLocationPeek } from "../ui/hint-peek.js";
import { renderExplanation, resultOnly } from "../ui/hint-scene.js";

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const CHECKED_KEY = "sudoku.hint-preview.checked";
const variants = (/** @type {string} */ id) => (PRACTICE_BOARDS[id]?.length ?? 1) * 9;
const titleOf = (/** @type {(typeof ALL_TECHNIQUES)[number]} */ t) => `${t.name} · ${TIER_NAMES[t.tier]}`;

/** 확인 완료한 해법(이 브라우저에만 남는다 — 저장이 막혀 있으면 이번에 연 동안만) */
const checked = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECKED_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
})();
const saveChecked = () => {
  try {
    localStorage.setItem(CHECKED_KEY, JSON.stringify([...checked]));
  } catch {
    // 저장할 수 없는 환경: 화면에는 그대로 보인다
  }
};

/** 보기 상태: 고른 해법, 판 번호, 판 그림(근거와 결과 / 결과만) */
const view = {
  id: ALL_TECHNIQUES[0].id,
  sequence: 0,
  evidence: true,
};

/**
 * 판 하나: 실제 게임과 같은 칸 구조(.cell, 메모는 .cell-notes)에 힌트 그림을 올린다
 * @param {number[]} values @param {number[]} notes
 */
const makeBoard = (values, notes) => {
  const cells = values.map((v, i) =>
    el(
      "div",
      { class: `cell${v ? " is-given" : ""}`, "data-index": String(i) },
      v
        ? String(v)
        : el(
            "span",
            { class: "cell-notes", "aria-hidden": "true" },
            ...DIGITS.map(d => el("span", { class: "note", text: notes[i] & (1 << (d - 1)) ? String(d) : "" }))
          )
    )
  );
  const board = el("div", { class: "board", "aria-hidden": "true" }, ...cells);
  return { board, cells };
};

const scenesEl = /** @type {HTMLElement} */ (document.getElementById("preview"));
const titleEl = /** @type {HTMLElement} */ (document.getElementById("preview-title"));
const boardNo = /** @type {HTMLElement} */ (document.getElementById("preview-board-no"));
const progress = /** @type {HTMLElement} */ (document.getElementById("preview-progress"));
const pickerSlot = /** @type {HTMLElement} */ (document.getElementById("preview-picker"));

/** 고른 해법의 장면을 모두 그린다 */
const renderScenes = () => {
  const t = ALL_TECHNIQUES.find(x => x.id === view.id) ?? ALL_TECHNIQUES[0];
  titleEl.textContent = titleOf(t);
  boardNo.textContent = `판 ${view.sequence + 1}/${variants(t.id)}`;
  const game = createPractice(t.id, view.sequence);
  const scene = game && practiceScene(game);
  if (!game || !scene) {
    scenesEl.replaceChildren(el("p", { class: "preview-empty", text: "이 판에서는 장면을 만들지 못했어요." }));
    return;
  }
  const frames = explainStep(scene, game.board);
  scenesEl.replaceChildren(
    ...frames.map((frame, index) => {
      const { board, cells } = makeBoard(game.board, game.notes);
      // 시험 중인 선 그리기(판 테두리·칸 구분선·강조를 같은 좌표의 SVG로) — js/ui/board-lines.js
      const wrap = el("div", { class: "board-wrap" }, board);
      createBoardLines(board, wrap);
      const overlay = createOverlay(board);
      const plain = resultOnly(frame.visual);
      const shown = !view.evidence && plain ? plain : frame.visual;
      const ghosted = overlay.draw({ visual: shown, cands: scene.cands, notes: game.notes, level: "full" });
      cells.forEach((cell, i) => cell.classList.toggle("is-ghosted", ghosted.has(i)));
      const text = el("div", { class: "hint-text" });
      renderExplanation(text, frame.text, shown, frame.examples);
      // 게임처럼: 위치 이름·꼬리표를 짚으면 이 장면의 판에서 그 자리를(링크 꼬리표는 그 종류의 선을) 보인다
      bindLocationPeek(board, text);
      return el(
        "article",
        { class: "preview-scene" },
        el("p", {
          class: "preview-code num",
          text: `${t.id} · 판 ${view.sequence + 1} · 장면 ${index + 1}/${frames.length}`,
        }),
        wrap,
        el(
          "section",
          { class: "hint-card" },
          el(
            "div",
            { class: "hint-head" },
            el("h3", { class: "hint-chip", text: titleOf(t) }),
            el("span", { class: "num", text: `${index + 1}/${frames.length}` })
          ),
          text,
          plain ? el("p", { class: "preview-note", text: view.evidence ? "근거와 결과" : "결과만" }) : ""
        )
      );
    })
  );
};

const check = toggle({
  id: "preview-checked",
  onChange: on => {
    if (on) checked.add(view.id);
    else checked.delete(view.id);
    saveChecked();
    renderPicker();
  },
});

/** 드롭다운(확인한 해법은 "확인함")·진행도·확인 스위치를 지금 상태로 */
const renderPicker = () => {
  const picker = dropdown({
    id: "preview-technique",
    label: "해법",
    options: ALL_TECHNIQUES.map(t => ({
      value: t.id,
      label: t.name,
      hint: checked.has(t.id) ? `${TIER_NAMES[t.tier]} · 확인함` : TIER_NAMES[t.tier],
    })),
    value: view.id,
    onChange: value => select(String(value)),
  });
  pickerSlot.replaceChildren(picker);
  progress.textContent = `확인 ${checked.size}/${ALL_TECHNIQUES.length}`;
  check.checked = checked.has(view.id);
};

/** @param {string} id @param {number} [sequence] */
const select = (id, sequence = 0) => {
  if (!ALL_TECHNIQUES.some(t => t.id === id)) return;
  view.id = id;
  view.sequence = sequence;
  if (location.hash.slice(1) !== id) {
    try {
      history.replaceState(null, "", `#${id}`);
    } catch {
      location.hash = id;
    }
  }
  renderPicker();
  renderScenes();
};

const step = (/** @type {number} */ delta) => {
  const at = ALL_TECHNIQUES.findIndex(t => t.id === view.id);
  const next = ALL_TECHNIQUES[(at + delta + ALL_TECHNIQUES.length) % ALL_TECHNIQUES.length];
  select(next.id);
};

const scheme = segmented({
  id: "preview-scheme",
  label: "화면 색",
  options: [
    ["system", "시스템"],
    ["light", "라이트"],
    ["dark", "다크"],
  ],
  value: "system",
  onChange: value => {
    setSegmented(scheme, value);
    if (value === "system") delete document.documentElement.dataset.scheme;
    else document.documentElement.dataset.scheme = value;
  },
});
const evidence = segmented({
  id: "preview-evidence",
  label: "결과 장면",
  options: [
    ["evidence", "근거와 결과"],
    ["result", "결과만"],
  ],
  value: "evidence",
  onChange: value => {
    setSegmented(evidence, value);
    view.evidence = value === "evidence";
    renderScenes();
  },
});

/** @type {HTMLElement} */ (document.getElementById("preview-nav")).append(
  iconButton({ icon: "arrow-left", label: "이전 해법", onClick: () => step(-1) }),
  pickerSlot,
  iconButton({ icon: "arrow-right", label: "다음 해법", onClick: () => step(1) })
);
/** @type {HTMLElement} */ (document.getElementById("preview-actions")).append(
  button({
    label: "다른 판",
    size: "s",
    onClick: () => select(view.id, Math.floor(Math.random() * variants(view.id))),
  }),
  el("label", { class: "preview-check", for: "preview-checked" }, check, el("span", { text: "확인 완료" }))
);
/** @type {HTMLElement} */ (document.getElementById("preview-controls")).append(scheme, evidence);

addEventListener("hashchange", () => {
  const id = location.hash.slice(1);
  if (id && id !== view.id) select(id);
});
// 처음: 주소의 해법, 없으면 아직 확인하지 않은 첫 해법
const fromHash = location.hash.slice(1);
select(
  ALL_TECHNIQUES.some(t => t.id === fromHash)
    ? fromHash
    : (ALL_TECHNIQUES.find(t => !checked.has(t.id)) ?? ALL_TECHNIQUES[0]).id
);
