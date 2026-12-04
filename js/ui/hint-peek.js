// 힌트 글의 위치 짚기: 위치 이름·범례 꼬리표(.loc-ref)에 마우스를 올리거나 키보드로 옮기면 그동안,
// 누르면(터치 포함) 다시 누를 때까지 판의 그 자리를 보인다. 링크 꼬리표는 그 종류의 선만 굵고 진하게.
// 게임 화면(js/ui/game.js)과 힌트 견본(js/hint-preview/main.js)이 같이 쓴다.
import { createPeek } from "./hint-overlay.js";

/**
 * @param {HTMLElement} board 판(.board — 힌트 그림 .hint-overlay를 품는다)
 * @param {HTMLElement} text 설명 글(위치 이름·꼬리표를 품는다)
 * @param {ReturnType<typeof import("./board-lines.js").createBoardLines>} lines
 * @returns {{ reset: () => void }} reset: 장면이 바뀌거나 힌트를 닫을 때
 */
export const bindLocationPeek = (board, text, lines) => {
  const peek = createPeek(board, lines);
  /** @type {HTMLElement | null} 누른 조각 */
  let pinnedRef = null;
  /** @type {HTMLElement | null} 마우스·포커스가 있는 조각 */
  let hoverRef = null;
  const refOf = (/** @type {EventTarget | null} */ t) =>
    t instanceof Element ? /** @type {HTMLElement | null} */ (t.closest(".loc-ref")) : null;
  const render = () => {
    const ref = hoverRef ?? pinnedRef;
    // 링크 꼬리표: 그 종류의 선만 굵고 진하게(css: .board[data-link-focus] ~ .board-lines .hint-links)
    board.setAttribute("data-link-focus", ref?.dataset.links ?? "");
    for (const r of text.querySelectorAll(".loc-ref")) r.setAttribute("aria-pressed", String(r === pinnedRef));
    if (!ref) {
      peek.hide();
      return;
    }
    // 위치 이름은 data-cell·data-unit 하나, 범례 꼬리표는 data-cells·data-units 여럿
    const list = (/** @type {string | undefined} */ v) => (v ? v.split(",").map(Number) : []);
    const { cell, unit, cells: many, units: manyUnits, cands } = ref.dataset;
    return peek.show({
      cells: cell !== undefined ? [Number(cell)] : list(many),
      units: unit !== undefined ? [Number(unit)] : list(manyUnits),
      cands: (cands ? cands.split(",") : []).map(
        p => /** @type {[number, number]} */ (/** @type {unknown} */ (p.split(":").map(Number)))
      ),
      // 꼬리표와 본문 그룹 이름은 제 색(그룹 색·지울 후보 색)으로 짚는다. 위치 이름은 강조색
      ink:
        ref.classList.contains("hint-tag") || ref.dataset.group
          ? getComputedStyle(ref).getPropertyValue("--hint-ink").trim()
          : "",
    });
  };
  const reset = () => {
    pinnedRef = null;
    hoverRef = null;
    render();
  };
  const togglePin = (/** @type {HTMLElement} */ ref) => {
    pinnedRef = pinnedRef === ref ? null : ref;
    const node = render();
    // 누른 자리가 화면 밖이면(휴대폰에서 판이 위로 밀려났을 때) 그 자리만 보이게 조금 굴린다
    if (!pinnedRef || !node) return;
    const r = node.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight)
      node.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
  };
  text.addEventListener("pointerover", e => {
    const ref = refOf(e.target);
    if (e.pointerType !== "mouse" || !ref || ref === hoverRef) return;
    hoverRef = ref;
    render();
  });
  text.addEventListener("pointerout", e => {
    const ref = refOf(e.target);
    if (e.pointerType !== "mouse" || !ref || ref !== hoverRef || ref.contains(/** @type {Node} */ (e.relatedTarget)))
      return;
    hoverRef = ref.matches(":focus-visible") ? ref : null;
    render();
  });
  text.addEventListener("focusin", e => {
    const ref = refOf(e.target);
    if (!ref || !ref.matches(":focus-visible")) return;
    hoverRef = ref;
    render();
  });
  text.addEventListener("focusout", e => {
    if (refOf(e.target) !== hoverRef) return;
    hoverRef = null;
    render();
  });
  text.addEventListener("click", e => {
    const ref = refOf(e.target);
    if (ref) togglePin(ref);
  });
  text.addEventListener("keydown", e => {
    const ref = refOf(e.target);
    if (!ref || (e.key !== "Enter" && e.key !== " ")) return;
    // Space는 게임 키(메모 모드)이기도 하다 → 여기서 끝낸다
    e.preventDefault();
    e.stopPropagation();
    togglePin(ref);
  });
  return { reset };
};
