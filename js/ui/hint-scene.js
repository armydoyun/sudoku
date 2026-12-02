import { segmented, setSegmented } from "./components.js";
import { el } from "./dom.js";
import { parseLocations } from "../core/logic/grid.js";

/** @typedef {import("../core/logic/step.js").Visual} Visual */

/** @param {Visual} visual */
export const resultOnly = visual => {
  const cands = visual.cands.filter(mark => mark.role === "off" || mark.role === "place");
  if (!cands.length || (cands.length === visual.cands.length && !visual.cells.some(mark => mark.role === "clue")))
    return null;
  return { ...visual, cands, units: [], links: [], cells: visual.cells.filter(mark => mark.role === "pivot") };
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
 * 범례 꼬리표 하나: [색 견본(그룹이면 글자)] [이름]. 위치 이름처럼 짚을 수 있다(.loc-ref) —
 * 올리거나 누르면 그 꼬리표가 가리키는 칸(그룹 칸·지울 후보 칸…)을 판에서 짚는다.
 * 칸 테두리를 가리키면 칸을(cells·units), 칸 안 후보를 가리키면 그 후보 자리만(cands) 짚는다.
 * links: 링크 꼬리표면 "strong"·"weak" — 짚으면 그 종류의 선만 굵고 진하게, 다른 선은 흐리게(js/ui/game.js renderPeek)
 * @param {{ label: string, kind: string, cells?: Iterable<number>, units?: number[], cands?: Array<[number, number]>, group?: string, links?: string }} o
 */
const legendTag = ({ label, kind, cells = [], units = [], cands = [], group, links }) =>
  el(
    "span",
    {
      class: `hint-tag loc-ref hint-tag-${kind}`,
      role: "button",
      tabIndex: 0,
      title: "판에서 위치 보기",
      "aria-pressed": "false",
      "data-group": group,
      "data-links": links,
      "data-cells": [...new Set(cells)].join(","),
      "data-units": units.join(","),
      "data-cands": [...new Set(cands.map(([c, d]) => `${c}:${d}`))].join(","),
    },
    el("span", { class: "tag-key", "aria-hidden": "true", text: group ?? "" }),
    el("span", { class: "tag-label", text: label })
  );

/**
 * @param {HTMLElement} container @param {string} text @param {Visual} visual @param {number[][]} [examples]
 * @param {Map<number, number>} [carried] 앞 단계에서 지워진 후보(칸 → 숫자 비트)를 판에 옅게 보이는 중
 */
export const renderExplanation = (container, text, visual, examples, carried = new Map()) => {
  container.replaceChildren(el("p", {}, ...locationText(text)));
  const tags = el("div", { class: "hint-tags", role: "group", "aria-label": "표시 안내" });
  const marksOf = (/** @type {string} */ role) => visual.cands.filter(m => m.role === role);
  /** @type {Array<[string, string, string]>} [역할, 이름, 모양] */
  const ROLE_TAGS = [
    ["place", "확정할 숫자", "in"],
    ["off", "이번에 지울 후보", "remove"],
    ["blocked", "이미 불가능", "out"],
    ["assumed-in", "가정에서 들어감", "assumed-in"],
    ["assumed-out", "가정에서 빠짐", "assumed-out"],
  ];
  // 그룹: 칸 테두리·후보·단위에 붙은 같은 글자(중심이 있으면 "중심")
  /** @type {Map<string, { pivot: boolean, cells: number[], units: number[], cands: Array<[number, number]> }>} */
  const groups = new Map();
  const groupOf = (/** @type {string} */ name) => {
    const g = groups.get(name) ?? { pivot: false, cells: [], units: [], cands: [] };
    groups.set(name, g);
    return g;
  };
  for (const { cell, group, role } of visual.cells)
    if (group) {
      const g = groupOf(group);
      g.cells.push(cell);
      if (role === "pivot") g.pivot = true;
    }
  for (const { cell, digit, group, role } of visual.cands) {
    const name = group ?? (role === "a" || role === "b" ? role.toUpperCase() : undefined);
    if (name) groupOf(name).cands.push([cell, digit]);
  }
  for (const { unit, group } of visual.units) if (group) groupOf(group).units.push(unit);
  // 이름: 중심이 있으면 나머지는 날개(XY-Wing류), 칸 묶음이면 묶음(ALS·체인), 후보만 칠한 색이면 그룹(색칠)
  const hasPivot = [...groups.values()].some(g => g.pivot);
  const labelOf = (/** @type {{ pivot: boolean, cells: number[] }} */ g) =>
    g.pivot ? "중심" : hasPivot ? "날개" : g.cells.length ? "묶음" : "그룹";
  for (const [name, g] of [...groups].sort(([a], [b]) => a.localeCompare(b)))
    tags.append(legendTag({ label: labelOf(g), kind: "group", ...g, group: name }));
  // 그룹 다음에 역할(지울 후보·확정할 숫자…), 맨 끝에 앞 단계에서 지워진 후보
  for (const [role, label, kind] of ROLE_TAGS) {
    const marks = marksOf(role);
    if (!marks.length) continue;
    // 확정할 숫자는 칸 가운데 큰 숫자 → 칸을, 나머지는 칸 안 후보 → 그 후보 자리를
    tags.append(
      role === "place"
        ? legendTag({ label, kind, cells: marks.map(m => m.cell) })
        : legendTag({ label, kind, cands: marks.map(m => /** @type {[number, number]} */ ([m.cell, m.digit])) })
    );
  }
  // 링크 선: 강한(실선)·약한(점선). 짚으면 그 종류의 선만 굵고 진하게(후보 자리는 짚지 않는다 — 선이 주인공)
  for (const [strong, label, kind] of /** @type {const} */ ([
    [true, "강한 링크", "link-strong"],
    [false, "약한 링크", "link-weak"],
  ])) {
    if (visual.links.some(link => link.strong === strong && !link.faint))
      tags.append(legendTag({ label, kind, links: strong ? "strong" : "weak" }));
  }
  if (carried.size) {
    /** @type {Array<[number, number]>} */
    const cands = [];
    for (const [c, mask] of carried) for (let d = 1; d <= 9; d++) if (mask & (1 << (d - 1))) cands.push([c, d]);
    tags.append(legendTag({ label: "앞 단계에서 지워진 후보", kind: "carried", cands }));
  }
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
  element.title = "판에 결과만 보일지, 결과를 이끈 근거도 함께 보일지 고른다";
  const render = (/** @type {boolean} */ visible, /** @type {boolean} */ show) => {
    element.classList.toggle("is-invisible", !visible);
    element.inert = !visible;
    setSegmented(element, show ? "evidence" : "result");
  };
  return { element, render };
};
