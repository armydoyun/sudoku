// 힌트 그림 견본(개발용 hint-preview.html): 해법마다 처음 나오는 장면을 찾아 게임과 같은 그림(js/ui/hint-overlay.js)으로 그린다.
// 퍼즐은 논리 풀이기 테스트와 같은 묶음(tests/helpers/puzzles.mjs의 시드)에서 고른다.
import { randomPuzzle } from "../../tests/helpers/puzzles.mjs";
import { createGrid, isFilled } from "../core/logic/grid.js";
import { TECHNIQUES, TIER_NAMES, applyStep, nextStep } from "../core/logic/index.js";
import { ALL_TECHNIQUES } from "../core/logic/extended.js";
import { createPractice, practiceScene } from "../core/practice.js";
import { explainStep } from "../core/hint-explanation.js";
import { iconButton } from "../ui/components.js";
import { el } from "../ui/dom.js";
import { createOverlay } from "../ui/hint-overlay.js";
import { createResultSwitch, renderExplanation, resultOnly } from "../ui/hint-scene.js";

const SEEDS = [
  104742, 209471, 523658, 628387, 733116, 1780406, 3246612, 3560799, 4189173, 8064146, 11729661, 27020095, 182752118,
];

/** @type {Map<string, { values: number[], scene: { step: import("../core/logic/step.js").Step, cands: number[] } }>} */
const found = new Map();
for (const seed of SEEDS) {
  const g = createGrid(randomPuzzle(seed, 26).puzzle);
  while (!isFilled(g)) {
    const f = nextStep(g);
    if (!f) break;
    if (!found.has(f.technique.id))
      found.set(f.technique.id, { values: g.values.slice(), scene: { step: f.step, cands: g.cands.slice() } });
    applyStep(g, f.step);
  }
}

// 히든 쿼드는 견본 퍼즐에서 찾기 어려워 후보가 제한된 예제를 쓴다.
if (!found.has("hidden-quad")) {
  const values = Array(81).fill(0);
  const cands = Array(81).fill(0b111111111);
  cands.fill(0b111110000, 4, 9);
  const step = TECHNIQUES.find(t => t.id === "hidden-quad")?.find({ values, cands });
  if (step) found.set(step.technique, { values, scene: { step, cands } });
}

const root = /** @type {HTMLElement} */ (document.getElementById("preview"));
for (const t of ALL_TECHNIQUES) {
  const game = found.has(t.id) ? null : createPractice(t.id);
  const scene = game && practiceScene(game);
  const hit = found.get(t.id) ?? (scene && { values: game.board, scene });
  if (!hit) continue;
  // 판은 그림 바탕일 뿐이라 누를 수 없는 칸(div)으로 그린다
  const board = el(
    "div",
    { class: "board", "aria-hidden": "true" },
    ...hit.values.map(v => el("div", { class: `cell${v ? " is-given" : ""}`, text: v ? String(v) : "" }))
  );
  const wrap = el("div", { class: "board-wrap" }, board);
  const frames = explainStep(hit.scene, hit.values);
  const text = el("div", { class: "hint-text", "aria-live": "polite" });
  const progress = el("span", { class: "num" });
  const overlay = createOverlay(board);
  let index = 0;
  let showEvidence = true;
  const comparison = createResultSwitch(show => {
    showEvidence = show;
    render(index);
  });
  const prev = iconButton({ icon: "arrow-left", label: "이전 장면", onClick: () => render(index - 1) });
  const next = iconButton({ icon: "arrow-right", label: "다음 장면", onClick: () => render(index + 1) });

  /** @param {number} frameIndex */
  const render = frameIndex => {
    index = frameIndex;
    const { visual, text: explanation, examples } = frames[index];
    const plain = resultOnly(visual);
    const shown = !showEvidence && plain ? plain : visual;
    overlay.draw({ visual: shown, cands: hit.scene.cands, level: "full" });
    renderExplanation(text, explanation, shown, examples);
    comparison.render(Boolean(plain), showEvidence);
    progress.textContent = frames.length > 1 ? `${index + 1}/${frames.length}` : "";
    prev.disabled = index === 0;
    next.disabled = index === frames.length - 1;
  };
  const head = el(
    "div",
    { class: "hint-head" },
    el("h2", { class: "hint-chip", text: `${t.name} · ${TIER_NAMES[t.tier]}` }),
    progress
  );
  const card = el("section", { class: "hint-card" }, head, text, comparison.element);
  if (frames.length > 1) card.append(el("div", { class: "hint-nav" }, prev, next));
  wrap.append(card);
  root.append(el("section", { class: "preview-card" }, wrap));
  render(0);
}
