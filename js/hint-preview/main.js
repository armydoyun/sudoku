// 힌트 견본(개발용 hint-preview.html): 해법 44가지의 설명 장면을 한 페이지에 모두 펼쳐 게임과 같은 그림으로 보인다.
// 판은 해법 연습 판(원본 4판 × 숫자 바꾸기 9가지 = 36가지)에서 고른다. "다른 판"은 무작위로 다시 고른다.
// 장면마다 번호(해법 id · 판 번호 · 장면 n/m)를 붙여 검수할 때 그 번호로 짚을 수 있게 한다.
import { TIER_NAMES } from "../core/logic/index.js";
import { ALL_TECHNIQUES } from "../core/logic/extended.js";
import { createPractice, practiceScene } from "../core/practice.js";
import { PRACTICE_BOARDS } from "../core/practice-boards.js";
import { explainStep } from "../core/hint-explanation.js";
import { button, segmented, setSegmented } from "../ui/components.js";
import { el } from "../ui/dom.js";
import { createOverlay } from "../ui/hint-overlay.js";
import { bindLocationPeek } from "../ui/hint-peek.js";
import { renderExplanation, resultOnly } from "../ui/hint-scene.js";

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const variants = (/** @type {string} */ id) => (PRACTICE_BOARDS[id]?.length ?? 1) * 9;

/** 보기 설정: 화면 색, 판 그림(근거와 결과 / 결과만) */
const view = { scheme: "system", evidence: true };

/** @type {Map<string, { sequence: number, section: HTMLElement, body: HTMLElement }>} */
const sections = new Map();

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

/** @param {string} id @param {number} sequence */
const renderTechnique = (id, sequence) => {
  const entry = /** @type {NonNullable<ReturnType<typeof sections.get>>} */ (sections.get(id));
  entry.sequence = sequence;
  const game = createPractice(id, sequence);
  const scene = game && practiceScene(game);
  if (!game || !scene) {
    entry.body.replaceChildren(el("p", { class: "preview-empty", text: "이 판에서는 장면을 만들지 못했어요." }));
    return;
  }
  const frames = explainStep(scene, game.board);
  const label = el("span", { class: "num", text: `판 ${sequence + 1}/${variants(id)}` });
  /** @type {HTMLElement} */ (entry.section.querySelector(".preview-board-no")).replaceChildren(label);
  entry.body.replaceChildren(
    ...frames.map((frame, index) => {
      const { board, cells } = makeBoard(game.board, game.notes);
      const overlay = createOverlay(board);
      const plain = resultOnly(frame.visual);
      const shown = !view.evidence && plain ? plain : frame.visual;
      const ghosted = overlay.draw({ visual: shown, cands: scene.cands, notes: game.notes, level: "full" });
      cells.forEach((cell, i) => cell.classList.toggle("is-ghosted", ghosted.has(i)));
      const text = el("div", { class: "hint-text" });
      renderExplanation(text, frame.text, shown, frame.examples);
      // 게임처럼: 위치 이름·꼬리표를 짚으면 이 장면의 판에서 그 자리를(링크 꼬리표는 그 종류의 선을) 보인다
      bindLocationPeek(board, text);
      const code = `${id} · 판 ${sequence + 1} · 장면 ${index + 1}/${frames.length}`;
      return el(
        "article",
        { class: "preview-scene", id: `${id}-${sequence + 1}-${index + 1}` },
        el("p", { class: "preview-code num", text: code }),
        el("div", { class: "board-wrap" }, board),
        el(
          "section",
          { class: "hint-card" },
          el(
            "div",
            { class: "hint-head" },
            el("h3", { class: "hint-chip", text: entry.section.dataset.title }),
            el("span", { class: "num", text: `${index + 1}/${frames.length}` })
          ),
          text,
          plain ? el("p", { class: "preview-note", text: view.evidence ? "근거와 결과" : "결과만" }) : ""
        )
      );
    })
  );
};

const root = /** @type {HTMLElement} */ (document.getElementById("preview"));
const index = /** @type {HTMLElement} */ (document.getElementById("preview-index"));
const random = (/** @type {string} */ id) => Math.floor(Math.random() * variants(id));

for (const t of ALL_TECHNIQUES) {
  const title = `${t.name} · ${TIER_NAMES[t.tier]}`;
  const body = el("div", { class: "preview-scenes" });
  const section = el(
    "section",
    { class: "preview-technique", id: t.id, "data-title": title },
    el(
      "header",
      { class: "preview-technique-head" },
      el("h2", { text: title }),
      el("span", { class: "preview-board-no" }),
      button({ label: "다른 판", size: "s", onClick: () => renderTechnique(t.id, random(t.id)) })
    ),
    body
  );
  sections.set(t.id, { sequence: 0, section, body });
  root.append(section);
  index.append(el("a", { href: `#${t.id}`, text: t.name }));
  renderTechnique(t.id, 0);
}

const redrawAll = () => {
  for (const [id, { sequence }] of sections) renderTechnique(id, sequence);
};

const controls = /** @type {HTMLElement} */ (document.getElementById("preview-controls"));
const scheme = segmented({
  id: "preview-scheme",
  label: "화면 색",
  options: [
    ["system", "시스템"],
    ["light", "라이트"],
    ["dark", "다크"],
  ],
  value: view.scheme,
  onChange: value => {
    setSegmented(scheme, value);
    view.scheme = value;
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
    redrawAll();
  },
});
controls.append(
  scheme,
  evidence,
  button({
    label: "모든 해법 새 판",
    size: "s",
    onClick: () => {
      for (const id of sections.keys()) renderTechnique(id, random(id));
    },
  })
);
