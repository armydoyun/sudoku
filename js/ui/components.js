// UI 컴포넌트 — 누르고 고르고 적는 것은 모두 여기서 만든다(docs/DESIGN_SYSTEM.md "컴포넌트").
// 화면 코드는 <button>·<input>을 직접 조립하지 않는다: 구조와 class가 하나로 정해져 있어야
// 아래 턱을 뺀 버튼 면의 가운데 맞춤, 상태가 바뀌어도 크기가 그대로인 약속을 CSS 한 곳에서 지킬 수 있다.
// 정적 HTML(index.html)의 버튼도 같은 구조를 따른다: [아이콘][.btn-label][.btn-meta][kbd].
import { el } from "./dom.js";
import { icon as iconSvg } from "./icons.js";

export { dropdown } from "./select.js";

/** @typedef {import("./icons.js").IconName} IconName */
/** @typedef {"default" | "primary" | "ghost"} ButtonVariant */
/** @typedef {"m" | "s"} ButtonSize */

/**
 * 버튼 class 이름. 정적 HTML과 같은 이름을 쓰도록 한 곳에서 만든다.
 * @param {{ variant?: ButtonVariant, size?: ButtonSize, wrap?: boolean, iconOnly?: boolean, extra?: string }} o
 */
const buttonClass = ({ variant = "default", size = "m", wrap = false, iconOnly = false, extra = "" } = {}) =>
  [
    "btn",
    variant === "primary" ? "btn-primary" : variant === "ghost" ? "btn-ghost" : "",
    size === "s" ? "btn-small" : "",
    wrap ? "btn-wrap" : "",
    iconOnly ? "btn-icon-only" : "",
    extra,
  ]
    .filter(Boolean)
    .join(" ");

/**
 * 버튼: [아이콘] [이름] [단축키]. 이름이 길 수 있는 곳(좁은 칸·영어)은 wrap으로 줄을 바꾸게 한다.
 * stack: 이름 아래에 부가 정보(meta)를 작게 쌓는 좁은 버튼(숫자 현황처럼 칸이 좁은 곳). 없으면 meta는 오른쪽(.btn-split).
 * 나머지 속성(id, disabled, title, data-*, aria-*)은 그대로 붙는다.
 * @param {{
 *   label: string,
 *   icon?: IconName,
 *   variant?: ButtonVariant,
 *   size?: ButtonSize,
 *   wrap?: boolean,
 *   kbd?: string,
 *   meta?: string,
 *   stack?: boolean,
 *   onClick?: (e: MouseEvent) => void,
 *   class?: string,
 *   [attr: string]: any,
 * }} o
 * @returns {HTMLButtonElement}
 */
export const button = ({ label, icon, variant, size, wrap, kbd, meta, stack, onClick, class: extra, ...attrs }) => {
  const b = el(
    "button",
    {
      type: "button",
      ...attrs,
      // 부가 정보(meta)가 있으면 줄 전체 폭 버튼: 이름은 왼쪽, 정보는 오른쪽(.btn-split). stack이면 이름 아래(.btn-stack)
      class: buttonClass({
        variant,
        size,
        wrap,
        extra: [stack ? "btn-stack" : meta !== undefined ? "btn-split" : "", extra].filter(Boolean).join(" "),
      }),
    },
    ...(icon ? [iconSvg(icon)] : []),
    el("span", { class: "btn-label", text: label }),
    ...(meta !== undefined ? [el("small", { class: "btn-meta num", text: meta })] : []),
    ...(kbd ? [el("kbd", { text: kbd })] : [])
  );
  if (onClick) b.addEventListener("click", onClick);
  return b;
};

/**
 * 파일 고르기 버튼: 누르면 파일 선택 창을 열고, 고른 파일 하나를 onFile로 넘긴다.
 * 파일 입력은 보이지 않게 잠깐 두고(.file-pick.sr-only) 버튼만 보인다 — 버튼 구조·크기는 button()과 같다.
 * @param {Parameters<typeof button>[0] & { accept?: string, onFile: (file: File) => void }} o
 * @returns {HTMLButtonElement}
 */
export const fileButton = ({ accept = "", onFile, ...rest }) =>
  button({
    ...rest,
    onClick: () => {
      for (const old of document.querySelectorAll(".file-pick")) old.remove();
      const input = /** @type {HTMLInputElement} */ (
        el("input", { type: "file", accept, class: "file-pick sr-only", tabIndex: -1, "aria-hidden": "true" })
      );
      input.addEventListener(
        "change",
        () => {
          const file = input.files?.[0];
          input.remove();
          if (file) onFile(file);
        },
        { once: true }
      );
      document.body.append(input);
      input.click();
    },
  });

/**
 * 두 번 눌러 확정하는 버튼(지우기·초기화처럼 되돌릴 수 없는 일). 브라우저 기본 확인창(window.confirm) 대신 쓴다.
 * 처음 누르면 이름이 confirmLabel("정말 지우기"처럼 짧게)로 바뀌고(4초 또는 포커스를 잃으면 돌아온다), 그때 한 번 더 누르면 onConfirm.
 * 버튼 폭은 두 이름 중 긴 쪽이므로 confirmLabel은 label과 비슷한 길이로 쓴다.
 * 두 이름을 한 칸에 겹쳐 두고 하나만 보이므로 버튼 폭이 바뀌지 않는다(원칙 2).
 * @param {{ label: string, confirmLabel: string, onConfirm: () => void, icon?: IconName, variant?: ButtonVariant, size?: ButtonSize, class?: string, [attr: string]: any }} o
 * @returns {HTMLButtonElement}
 */
export const confirmButton = ({ label, confirmLabel, onConfirm, icon, variant, size, class: extra, ...attrs }) => {
  const b = el(
    "button",
    {
      type: "button",
      ...attrs,
      class: buttonClass({ variant, size, extra: ["btn-confirm", extra].filter(Boolean).join(" ") }),
    },
    ...(icon ? [iconSvg(icon)] : []),
    el(
      "span",
      { class: "btn-label btn-swap" },
      el("span", { text: label }),
      el("span", { text: confirmLabel }),
      // 화면 읽기 프로그램에 "한 번 더 누르면 실행"을 알린다(겹친 이름이 바뀌는 것만으로는 읽어 주지 않는다)
      el("span", { class: "sr-only", "aria-live": "polite" })
    )
  );
  const live = /** @type {HTMLElement} */ (b.querySelector(".sr-only"));
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const disarm = () => {
    clearTimeout(timer);
    delete b.dataset.armed;
    b.removeAttribute("aria-label");
    live.textContent = "";
  };
  b.addEventListener("click", () => {
    if (b.dataset.armed) {
      disarm();
      onConfirm();
      return;
    }
    b.dataset.armed = "1";
    b.setAttribute("aria-label", confirmLabel);
    live.textContent = `${confirmLabel} — 한 번 더 누르면 실행해요`;
    timer = setTimeout(disarm, 4000);
  });
  b.addEventListener("blur", disarm);
  return /** @type {HTMLButtonElement} */ (b);
};

/**
 * 아이콘만 있는 정사각형 버튼(닫기 등). 이름은 화면 읽기 프로그램과 툴팁으로만 보인다.
 * @param {{ icon: IconName, label: string, variant?: ButtonVariant, size?: ButtonSize, onClick?: (e: MouseEvent) => void, class?: string, [attr: string]: any }} o
 * @returns {HTMLButtonElement}
 */
export const iconButton = ({ icon, label, variant = "ghost", size = "s", onClick, class: extra, ...attrs }) => {
  const b = el(
    "button",
    {
      type: "button",
      "aria-label": label,
      title: label,
      ...attrs,
      class: buttonClass({ variant, size, iconOnly: true, extra }),
    },
    iconSvg(icon)
  );
  if (onClick) b.addEventListener("click", onClick);
  return b;
};

/**
 * 세그먼트(짧은 선택지 2~5개). 칸 폭이 같고 고른 칸은 색만 바뀐다(크기·글자 위치 그대로).
 * wrap: 이름이 길면 두 줄로 꺾는 설정 선택지(.choice). 아니면 한 줄 고정(.segmented).
 * 일반 선택은 aria-pressed, radio 옵션은 aria-checked와 한 개의 Tab 정지점을 쓴다.
 * 값을 밖에서 바꿀 때는 setSegmented()를 쓴다.
 * @param {{
 *   id?: string,
 *   label: string,
 *   options: ReadonlyArray<readonly [string, string]>,
 *   value: string,
 *   onChange: (v: string) => void,
 *   wrap?: boolean,
 *   class?: string,
 *   arrows?: boolean,
 *   radio?: boolean,
 * }} o
 * @returns {HTMLDivElement}
 */
export const segmented = ({
  id,
  label,
  options,
  value,
  onChange,
  wrap = false,
  class: extra,
  arrows = false,
  radio = false,
}) => {
  const group = el("div", {
    class: [wrap ? "choice" : "segmented", extra].filter(Boolean).join(" "),
    role: radio ? "radiogroup" : "group",
    id,
    "aria-label": label,
  });
  group.append(...segmentButtons(options, value, onChange));
  if (radio) {
    for (const choice of group.children) {
      choice.setAttribute("role", "radio");
      choice.removeAttribute("aria-pressed");
    }
    setSegmented(group, value);
  }
  // 탭처럼 쓰는 세그먼트는 좌우 화살표·Home·End로 옮겨 간다
  if (arrows || radio)
    group.addEventListener("keydown", e => {
      const buttons = [...group.querySelectorAll("button")];
      const current = buttons.findIndex(b => b === e.target);
      if (current < 0) return;
      // 세로로 늘어설 때(휴대폰 가로의 대화상자 탭)도 쓰도록 위아래 화살표도 받는다
      const offset =
        e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? buttons.length - 1
            : offset
              ? (current + offset + buttons.length) % buttons.length
              : -1;
      if (next < 0) return;
      e.preventDefault();
      buttons[next].click();
      if (radio) buttons[next].focus({ preventScroll: true });
    });
  return /** @type {HTMLDivElement} */ (group);
};

/**
 * 세그먼트 칸들만 만든다: HTML에 이미 있는 .segmented 틀(#rule-tabs 등)을 채울 때
 * @param {ReadonlyArray<readonly [string, string]>} options
 * @param {string} value
 * @param {(v: string) => void} onChange
 */
export const segmentButtons = (options, value, onChange) =>
  options.map(([v, text]) => {
    const b = el("button", { type: "button", text, "data-value": v, "aria-pressed": String(v === value) });
    b.addEventListener("click", () => onChange(v));
    return b;
  });

/**
 * 목록 줄. 번호가 있으면 [번호 | 이름·설명 | 정보 | >](연습·CPU 난이도),
 * 없으면 [이름·설명 / 정보 | >](첫 화면 모드 목록, .menu-row-stacked). 정보 칸은 비어 있어도 자리를 차지한다.
 * note: 설명 아래 덧붙이는 옅은 한 줄(해법 도감의 "이름의 뜻")
 * @param {{ index?: number, title: string, desc: string, note?: string, meta?: string, onClick: () => void, [attr: string]: any }} o
 * @returns {HTMLButtonElement}
 */
export const menuRow = ({ index, title, desc, note, meta, onClick, ...attrs }) => {
  const b = el(
    "button",
    { type: "button", ...attrs, class: index === undefined ? "menu-row menu-row-stacked" : "menu-row" },
    ...(index === undefined ? [] : [el("span", { class: "menu-index num", text: String(index).padStart(2, "0") })]),
    el(
      "span",
      { class: "menu-text" },
      el("strong", { text: title }),
      el("small", { text: desc }),
      ...(note ? [el("small", { class: "menu-note", text: note })] : [])
    ),
    ...(meta === undefined ? [] : [el("span", { class: "mode-best num", text: meta })]),
    iconSvg(attrs.disabled ? "lock" : "chevron-right")
  );
  b.addEventListener("click", onClick);
  return b;
};

/**
 * 세그먼트의 고른 칸을 바꾼다(다시 그리지 않고 표시만)
 * @param {HTMLElement} group
 * @param {string} value
 */
export const setSegmented = (group, value) => {
  const radio = group.getAttribute("role") === "radiogroup";
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (group.querySelectorAll(":scope > button"))) {
    const selected = b.dataset.value === value;
    b.setAttribute(radio ? "aria-checked" : "aria-pressed", String(selected));
    if (radio) b.tabIndex = selected ? 0 : -1;
  }
};

/**
 * 카드형 선택(이름 + 설명이 긴 선택지). 설명은 잘리지 않고 줄바꿈한다. 모양: [견본 | 이름·설명 | 상태].
 * status: 오른쪽 칸의 진행 글("4/7"). 고른 카드는 체크, 잠긴 카드(locked)는 자물쇠가 같은 칸에 보인다.
 * locked: 고를 수 없지만 포커스는 간다(조건을 읽을 수 있게) — disabled가 아니라 aria-disabled.
 * compact: 견본 + 이름만 있는 작은 칩(설명은 다른 곳에 보일 때, 예: 테마 미리보기 아래 칩)
 * @param {{ id: string, label: string, options: ReadonlyArray<{ value: string, title: string, desc?: string, preview?: HTMLElement, status?: string, locked?: boolean }>, value: string, onChange: (v: string) => void, compact?: boolean }} o
 */
export const choiceCards = ({ id, label, options, value, onChange, compact = false }) => {
  const group = el("div", {
    class: `choice-cards${compact ? " is-compact" : ""}`,
    role: "group",
    id,
    "aria-label": label,
  });
  for (const o of options) {
    const b = el(
      "button",
      {
        type: "button",
        class: "choice-card",
        "data-value": o.value,
        "aria-pressed": String(o.value === value),
        "aria-disabled": o.locked ? "true" : undefined,
      },
      ...(o.preview ? [o.preview] : []),
      el("strong", { text: o.title }),
      ...(o.desc ? [el("small", { text: o.desc })] : []),
      el(
        "span",
        { class: "choice-status" },
        ...(o.status ? [el("span", { class: "num", text: o.status })] : []),
        iconSvg(o.locked ? "lock" : "check"),
        ...(o.locked ? [el("span", { class: "sr-only", text: "잠김" })] : [])
      )
    );
    b.addEventListener("click", () => {
      if (!o.locked) onChange(o.value);
    });
    group.append(b);
  }
  return group;
};

/**
 * 탭 줄: 한 줄 세그먼트 + 화살표 이동. 대화상자 위쪽(기본 id·이름)과 첫 화면(js/ui/home.js — id·이름을 넘긴다)이 쓴다.
 * 고른 탭으로 포커스를 옮기는 일은 부른 쪽이 onSelect에서 한다(다시 그린 뒤여야 해서)
 * @param {{ tabs: ReadonlyArray<readonly [string, string]>, active: string, onSelect: (v: string) => void, id?: string, label?: string }} o
 */
export const tabBar = ({ tabs, active, onSelect, id = "dialog-tab", label = "구역" }) =>
  segmented({ id, label, options: tabs, value: active, onChange: onSelect, arrows: true });

/**
 * 켜기/끄기 스위치(체크박스를 블록 모양으로). 이름은 fieldRow의 label이 붙인다.
 * @param {{ id?: string, checked?: boolean, disabled?: boolean, onChange?: (on: boolean) => void, [attr: string]: any }} o
 * @returns {HTMLInputElement}
 */
export const toggle = ({ onChange, ...attrs } = {}) => {
  const input = /** @type {HTMLInputElement} */ (
    el("input", { type: "checkbox", ...attrs, class: "switch", role: "switch" })
  );
  if (onChange) input.addEventListener("change", () => onChange(input.checked));
  return input;
};

/** 슬라이더: 채운 만큼을 --fill로 넘겨 칸 모양 막대를 그린다(css .range). 보통 rangeRow로 값과 함께 쓴다. */
export const slider = attrs => {
  const input = /** @type {HTMLInputElement} */ (el("input", { type: "range", ...attrs }));
  const paint = () => {
    const min = Number(input.min);
    const max = Number(input.max);
    const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--fill", `${pct}%`);
  };
  input.addEventListener("input", paint);
  paint();
  return input;
};

/** 세로 드래그는 브라우저 스크롤에 맡기고, 탭과 의도적인 가로 드래그만 슬라이더에 전달한다. */
export const guardRangeTouch = (/** @type {HTMLInputElement} */ input) => {
  // 네이티브 막대는 터치가 시작되는 순간 값이 바뀔 수 있어 투명한 표면에서 방향을 먼저 알아낸다.
  const gesture = el("span", { class: "range-gesture", "aria-hidden": "true" });
  const wrapper = el("span", { class: "touch-range" }, gesture);
  input.before(wrapper);
  wrapper.prepend(input);
  let touch = null;
  const setValue = value => {
    const before = input.value;
    input.value = String(value);
    if (input.value !== before) input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const move = event => {
    const dx = Math.abs(event.clientX - touch.x);
    const dy = Math.abs(event.clientY - touch.y);
    if (!touch.axis && Math.max(dx, dy) >= 8) touch.axis = dx > dy ? "x" : "y";
  };
  const seek = x => {
    const box = input.getBoundingClientRect();
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const fraction = (x - box.left) / box.width;
    const rtl = getComputedStyle(input).direction === "rtl";
    setValue(min + (max - min) * (rtl ? 1 - fraction : fraction));
  };
  gesture.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary || input.disabled) return;
    event.preventDefault();
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, start: input.value, axis: null };
    if (event.pointerType !== "touch") {
      touch.axis = "x";
      gesture.setPointerCapture(event.pointerId);
      input.focus({ preventScroll: true });
      seek(event.clientX);
    }
  });
  gesture.addEventListener("pointermove", event => {
    if (touch?.id !== event.pointerId) return;
    move(event);
    if (touch.axis === "x") seek(event.clientX);
  });
  gesture.addEventListener("pointerup", event => {
    if (touch?.id !== event.pointerId) return;
    move(event);
    const { axis, start } = touch;
    touch = null;
    if (axis === "y") return;
    seek(event.clientX);
    if (input.value !== start) input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const cancel = event => {
    if (touch?.id !== event.pointerId) return;
    const { axis, start } = touch;
    touch = null;
    if (axis === "x") setValue(start);
  };
  gesture.addEventListener("pointercancel", cancel);
  gesture.addEventListener("lostpointercapture", cancel);
  return wrapper;
};

/**
 * 슬라이더 + 값 한 줄. 값 칸 폭은 이 슬라이더가 보일 수 있는 가장 긴 값(최솟값·최댓값·중간값)에 맞춘다
 * → 값이 바뀌어도 막대 길이가 흔들리지 않고, 긴 값("120F · 2000ms")도 잘리지 않는다.
 * @param {HTMLInputElement} input
 * @param {HTMLElement} output
 * @param {(v: number) => string} format
 */
export const rangeRow = (input, output, format) => {
  const min = Number(input.min);
  const max = Number(input.max);
  const step = Number(input.step) || 1;
  let longest = 0;
  // 값이 많지 않으니 전부 재 본다(가장 긴 값이 끝값이 아닐 수도 있다: "즉시" 등)
  for (let v = min; v <= max + 1e-9; v += step) longest = Math.max(longest, [...format(v)].length);
  output.dataset.ch = String(longest + 0.5);
  output.style.minWidth = `${longest + 0.5}ch`;
  return el("span", { class: "range" }, guardRangeTouch(input), output);
};

/**
 * 글자 입력 칸(움푹 들어간 칸). 숫자·코드는 num으로 고정폭 숫자를 쓴다.
 * @param {{ num?: boolean, class?: string, [attr: string]: any }} o
 * @returns {HTMLInputElement}
 */
export const textInput = ({ num = false, class: extra, ...attrs } = {}) =>
  /** @type {HTMLInputElement} */ (
    el("input", {
      type: "text",
      ...attrs,
      class: ["text-input", num ? "num" : "", extra].filter(Boolean).join(" "),
    })
  );
