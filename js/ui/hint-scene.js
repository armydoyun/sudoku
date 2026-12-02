import { button } from "./components.js";
import { el } from "./dom.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/** @param {Visual} visual */
export const resultOnly = visual => {
  const cands = visual.cands.filter(mark => mark.role === "off" || mark.role === "place");
  if (!cands.length || (cands.length === visual.cands.length && !visual.cells.some(mark => mark.role === "clue")))
    return null;
  return { ...visual, cands, units: [], cells: visual.cells.filter(mark => mark.role === "pivot") };
};

/** @param {HTMLElement} container @param {string} text @param {Visual} visual @param {number[][]} [examples] */
export const renderExplanation = (container, text, visual, examples) => {
  container.replaceChildren(el("p", { text }));
  const roles = new Set(visual.cands.map(mark => mark.role));
  const tags = el("div", { class: "hint-tags" });
  const label = (/** @type {string} */ text, /** @type {string} */ style) =>
    tags.append(el("span", { class: `hint-tag ${style}`, text }));
  if (roles.has("blocked")) label("이미 불가능", "hint-tag-out");
  if (roles.has("assumed-in")) label("가정에서 들어감", "hint-tag-in");
  if (roles.has("assumed-out")) label("가정에서 빠짐", "hint-tag-assumed-out");
  if (roles.has("off")) label("이번에 지울 후보", "hint-tag-remove");
  if (roles.has("place")) label("확정할 숫자", "hint-tag-in");
  const groups = new Map();
  for (const { group, role } of visual.cells)
    if (group) groups.set(group, role === "pivot" ? `중심 ${group}` : `그룹 ${group}`);
  for (const { group, role } of visual.cands) {
    const name = group ?? (role === "a" || role === "b" ? role.toUpperCase() : undefined);
    if (name && !groups.has(name)) groups.set(name, `그룹 ${name}`);
  }
  for (const [group, text] of [...groups].sort())
    tags.append(el("span", { class: "hint-tag", "data-group": group, text }));
  if (tags.children.length) container.append(tags);
  if (examples) {
    container.append(
      el(
        "div",
        { class: "hint-examples" },
        ...examples.map((digits, index) =>
          el(
            "figure",
            {},
            el("figcaption", { text: `배치 ${index + 1}` }),
            el(
              "div",
              { class: "hint-example", "aria-label": digits.join(", ") },
              ...digits.map(digit => el("span", { text: String(digit) }))
            )
          )
        )
      )
    );
  }
};

/** @param {(show: boolean) => void} onChange */
export const createResultSwitch = onChange => {
  const options = [
    button({ label: "결과만", size: "s", onClick: () => onChange(false) }),
    button({ label: "근거와 결과", size: "s", onClick: () => onChange(true) }),
  ];
  const element = el(
    "div",
    { class: "hint-compare is-invisible", role: "group", "aria-label": "힌트 결과 보기" },
    ...options
  );
  const render = (/** @type {boolean} */ visible, /** @type {boolean} */ show) => {
    element.classList.toggle("is-invisible", !visible);
    element.inert = !visible;
    options.forEach((option, index) => {
      option.classList.toggle("btn-primary", Boolean(index) === show);
      option.setAttribute("aria-pressed", String(Boolean(index) === show));
    });
  };
  return { element, render };
};
