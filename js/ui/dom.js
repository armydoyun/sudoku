// 작은 DOM 도우미(byId·el·fieldRow·focusKey·restoreFocus). 아무것도 가져오지 않는다.
// 대화상자 틀(fillDialog)은 ./dialog-layout.js, 버튼·선택·입력 같은 컴포넌트는 ./components.js에 있다.

/** id로 요소 하나. 화면 코드가 늘 있는 요소(index.html)를 찾을 때 쓴다(main.js·game.js·home.js는 `$`로 가져온다) */
export const byId = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, any>} [attrs]  class·text는 특별 취급, data-·aria-는 속성, 나머지는 프로퍼티
 * @param {...(Node | string)} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("data-") || k.startsWith("aria-") || k === "role") node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...children);
  return node;
};

/**
 * 설정 한 줄: [이름 + 설명 줄 | 조작]. 설명 줄은 비어 있어도 자리를 차지한다.
 * @param {{ id: string, label: string, hint?: string, reserveHints?: string[], control: HTMLElement, disabled?: boolean, className?: string }} o
 */
export const fieldRow = ({ id, label, hint, reserveHints = [], control, disabled = false, className = "" }) => {
  // 줄 높이를 지키려고 빈 설명도 공백 한 칸으로 남긴다.
  const description = hint === undefined ? [] : [el("small", { text: hint || " " })];
  const alternatives = reserveHints.filter(text => text && text !== hint);
  return el(
    "div",
    { class: `field-row${disabled ? " is-disabled" : ""}${className ? ` ${className}` : ""}` },
    el(
      "label",
      { class: "field-label", htmlFor: id },
      el("strong", { text: label }),
      ...(alternatives.length
        ? [
            el(
              "span",
              { class: "field-hint-stack" },
              ...description,
              ...alternatives.map(text => el("small", { text, class: "is-invisible", "aria-hidden": "true" }))
            ),
          ]
        : description)
    ),
    control
  );
};

/**
 * 다시 그리기 전에 포커스 자리를 기억할 열쇠: id, 없으면 가장 가까운 id 있는 조상 + data-* 속성.
 * 대화상자 내용을 통째로 바꿔도 같은 조작으로 포커스를 돌려줘 키보드 사용자가 자리를 잃지 않게 한다.
 * @param {Element | null} el
 * @returns {string | null} querySelector에 쓸 선택자
 */
export const focusKey = el => {
  if (!(el instanceof HTMLElement)) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  const data = [...el.attributes]
    .filter(a => a.name.startsWith("data-") && a.name !== "data-armed")
    .map(a => `[${a.name}="${CSS.escape(a.value)}"]`)
    .join("");
  if (!data) return null;
  const scope = el.parentElement?.closest("[id]");
  return `${scope ? `#${CSS.escape(scope.id)} ` : ""}${el.tagName.toLowerCase()}${data}`;
};

/** focusKey로 기억한 조작에 포커스를 돌려준다(스크롤은 움직이지 않는다) */
export const restoreFocus = (root, key) => {
  if (!key) return;
  /** @type {HTMLElement | null} */ (root.querySelector(key))?.focus({ preventScroll: true });
};
