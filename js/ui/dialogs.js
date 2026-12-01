// 대화상자: 설정 · 기록 · 조작법. 모양은 fillDialog(머리·몸통·발) 하나로 같다.
import { confirmButton, dropdown, segmented, setSegmented, toggle } from "./components.js";
import { el, fieldRow, fillDialog } from "./dom.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_INFO, DIFFICULTY_ORDER } from "./home.js";

/** @typedef {import("../app/settings.js").Settings} Settings */
/** @typedef {import("../core/records.js").Records} Records */

/**
 * 연 버튼으로 포커스를 돌려주는 모달 열기
 * @param {HTMLDialogElement} dialog
 */
const openModal = dialog => {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), { once: true });
  dialog.showModal();
};

const notice = () => el("p", { class: "notice-slot", role: "status" });

/**
 * @param {HTMLDialogElement} dialog
 * @param {Settings} settings
 * @param {(next: Settings) => void} onChange
 */
export const openSettings = (dialog, settings, onChange) => {
  let current = { ...settings };
  /** @param {Partial<Settings>} patch */
  const set = patch => {
    current = { ...current, ...patch };
    onChange(current);
  };
  const scheme = segmented({
    id: "set-scheme",
    label: "화면 색",
    wrap: true,
    options: [
      ["system", "시스템"],
      ["light", "라이트"],
      ["dark", "다크"],
    ],
    value: current.scheme,
    onChange: v => {
      setSegmented(scheme, v);
      set({ scheme: /** @type {Settings["scheme"]} */ (v) });
    },
  });
  const mistakes = dropdown({
    id: "set-mistakes",
    label: "실수 표시",
    options: [
      { value: "conflicts", label: "겹치는 숫자", hint: "같은 줄·칸·상자에 같은 숫자가 있으면" },
      { value: "wrong", label: "정답과 다른 숫자", hint: "정답과 다르면 바로" },
      { value: "off", label: "표시 안 함", hint: "다 채울 때까지 알려 주지 않는다" },
    ],
    value: current.mistakes,
    onChange: v => set({ mistakes: v }),
  });
  const same = toggle({
    id: "set-same",
    checked: current.highlightSame,
    onChange: on => set({ highlightSame: on }),
  });
  const pad = segmented({
    id: "set-pad",
    label: "숫자 패드",
    wrap: true,
    options: [
      ["auto", "자동"],
      ["show", "보이기"],
      ["hide", "숨기기"],
    ],
    value: current.pad,
    onChange: v => {
      setSegmented(pad, v);
      set({ pad: /** @type {Settings["pad"]} */ (v) });
    },
  });
  const autoClear = toggle({
    id: "set-autoclear",
    checked: current.autoClearNotes,
    onChange: on => set({ autoClearNotes: on }),
  });
  const timer = toggle({
    id: "set-timer",
    checked: current.showTimer,
    onChange: on => set({ showTimer: on }),
  });
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section" },
      fieldRow({ id: "set-scheme", label: "화면 색", hint: "시스템은 기기 설정을 따른다", control: scheme }),
      fieldRow({ id: "set-mistakes", label: "실수 표시", hint: "틀린 칸을 붉게 표시하는 기준", control: mistakes }),
      fieldRow({ id: "set-same", label: "같은 숫자 강조", hint: "고른 칸과 같은 숫자를 옅게 칠한다", control: same }),
      fieldRow({ id: "set-timer", label: "시간 표시", hint: "꺼도 기록은 남는다", control: timer }),
      fieldRow({
        id: "set-pad",
        label: "숫자 패드",
        hint: "자동은 마우스·키보드가 있는 기기에서 숨기고 키보드로만 한다",
        control: pad,
      }),
      fieldRow({
        id: "set-autoclear",
        label: "메모 자동 정리",
        hint: "숫자를 넣으면 같은 줄·칸·상자 메모에서 그 숫자를 지운다",
        control: autoClear,
      })
    )
  );
  fillDialog(dialog, { title: "설정", body, notice: notice(), actions: [], closeId: "settings-close" });
  openModal(dialog);
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {Records} records
 * @param {() => void} onReset
 */
export const openRecords = (dialog, records, onReset) => {
  const table = el(
    "table",
    { class: "record-table" },
    el(
      "thead",
      {},
      el("tr", {}, el("th", { text: "난이도" }), el("th", { text: "최고 기록" }), el("th", { text: "완료" }))
    ),
    el(
      "tbody",
      {},
      ...DIFFICULTY_ORDER.map(d =>
        el(
          "tr",
          { "data-difficulty": d },
          el("td", { text: DIFFICULTY_INFO[d].name }),
          el("td", { text: records[d]?.best ? formatTime(records[d].best) : "-" }),
          el("td", { text: `${records[d]?.wins ?? 0}회` })
        )
      )
    )
  );
  const status = notice();
  const reset = confirmButton({
    id: "records-reset",
    label: "기록 지우기",
    confirmLabel: "정말 지우기",
    onConfirm: () => {
      onReset();
      for (const row of table.querySelectorAll("tbody tr")) {
        row.children[1].textContent = "-";
        row.children[2].textContent = "0회";
      }
      status.textContent = "기록을 지웠어요.";
    },
  });
  fillDialog(dialog, {
    title: "기록",
    body: el("div", {}, el("section", { class: "field-section" }, table)),
    notice: status,
    actions: [reset],
    closeId: "records-close",
  });
  openModal(dialog);
};

/** @param {string} label */
const keycap = label => el("span", { class: "keycap", text: label });

/** @param {HTMLDialogElement} dialog */
export const openHelp = dialog => {
  /** @type {Array<[string, string[]]>} */
  const rows = [
    ["칸 옮기기", ["방향키"]],
    ["숫자 넣기(메모 모드에서는 메모)", ["1", "–", "9"]],
    ["메모 모드 켜기 · 끄기", ["N"]],
    ["이번만 반대 모드로", ["Shift", "+", "1–9"]],
    ["지우기(숫자가 없으면 메모)", ["Backspace", "Delete", "0"]],
    ["되돌리기", ["Z", "Ctrl+Z"]],
    ["일시정지 · 계속", ["P"]],
    ["메뉴로", ["Esc"]],
  ];
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section" },
      el("p", {
        class: "field-help",
        text: "가로줄·세로줄·굵은 선으로 나뉜 상자마다 1부터 9까지 한 번씩 들어가도록 빈칸을 채웁니다. 칸을 고르고 키보드나 숫자 패드로 넣으세요. 후보는 메모 모드로 칸 안에 작게 적어 둘 수 있습니다.",
      }),
      el(
        "div",
        { class: "keys", "aria-label": "키보드 조작" },
        ...rows.map(([label, keys]) =>
          el(
            "div",
            {},
            el("span", { class: "keys-label", text: label }),
            ...keys.map(k => (k === "–" || k === "+" ? el("span", { text: k }) : keycap(k)))
          )
        )
      )
    )
  );
  fillDialog(dialog, { title: "조작법", body, notice: notice(), actions: [], closeId: "help-close" });
  openModal(dialog);
};
