import { segmented, setSegmented } from "./components.js";
import { el } from "./dom.js";
import { parseLocations } from "../core/logic/grid.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/** @param {Visual} visual */
export const resultOnly = visual => {
  const cands = visual.cands.filter(mark => mark.role === "off" || mark.role === "place");
  if (!cands.length || (cands.length === visual.cands.length && !visual.cells.some(mark => mark.role === "clue")))
    return null;
  return { ...visual, cands, units: [], cells: visual.cells.filter(mark => mark.role === "pivot") };
};

/**
 * 설명 글. 위치 이름(칸·행·열·상자)은 짚을 수 있는 조각(.loc-ref)으로: 마우스를 올리거나 누르면 판에서 그 자리를 보인다
 * (js/ui/game.js가 이 조각들의 이벤트를 한곳에서 받는다).
 * @param {string} text
 */
export const locationText = text =>
  parseLocations(text).map(({ text, cell, unit }) =>
    cell === undefined && unit === undefined
      ? text
      : el("span", {
          class: "loc-ref",
          role: "button",
          tabIndex: 0,
          title: "판에서 위치 보기",
          "aria-pressed": "false",
          "data-cell": cell === undefined ? undefined : String(cell),
          "data-unit": unit === undefined ? undefined : String(unit),
          text,
        })
  );

/**
 * @param {HTMLElement} container @param {string} text @param {Visual} visual @param {number[][]} [examples]
 * @param {boolean} [carried] 앞 단계에서 지운 후보를 판에 취소선으로 보이는 중
 */
export const renderExplanation = (container, text, visual, examples, carried = false) => {
  container.replaceChildren(el("p", {}, ...locationText(text)));
  const roles = new Set(visual.cands.map(mark => mark.role));
  const tags = el("div", { class: "hint-tags" });
  const label = (/** @type {string} */ text, /** @type {string} */ style) =>
    tags.append(el("span", { class: `hint-tag ${style}`, text }));
  if (roles.has("blocked")) label("이미 불가능", "hint-tag-out");
  if (roles.has("assumed-in")) label("가정에서 들어감", "hint-tag-in");
  if (roles.has("assumed-out")) label("가정에서 빠짐", "hint-tag-assumed-out");
  if (roles.has("off")) label("이번에 지울 후보", "hint-tag-remove");
  if (carried) label("앞 단계에서 지워진 후보", "hint-tag-carried");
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
  const element = segmented({
    class: "hint-compare is-invisible",
    label: "힌트 결과 보기",
    options: [
      ["result", "결과만"],
      ["evidence", "근거와 결과"],
    ],
    value: "evidence",
    radio: true,
    onChange: value => onChange(value === "evidence"),
  });
  const render = (/** @type {boolean} */ visible, /** @type {boolean} */ show) => {
    element.classList.toggle("is-invisible", !visible);
    element.inert = !visible;
    setSegmented(element, show ? "evidence" : "result");
  };
  return { element, render };
};
