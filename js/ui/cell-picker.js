// 칸 옆 숫자판: 마우스로 칸을 오른쪽 클릭(또는 더블클릭)하면 그 칸 옆에 잠깐 뜨는 작은 판.
// 숫자 패드를 숨긴 데스크톱에서도 마우스만으로 풀 수 있게 한다. 평소에는 보이지 않아 판에 집중하는 화면은 그대로다.
//   숫자 모드: [1–9 | 메모 · 지우기] — 숫자를 누르면 넣고 닫힌다
//   메모 모드: 같은 판, 숫자를 누르면 그 후보를 켜고 끄며 열린 채로 있다(켜진 후보는 눌린 모양)
//   색칠 모드: [색 1–6 | 지우기] — 고르면 칠하고 닫힌다
// 판 위에 겹쳐 뜨므로 판·버튼의 자리는 바뀌지 않는다. 바깥을 누르거나 Esc를 누르면 닫힌다.
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";

/** @typedef {"digit" | "note" | "color"} PickerMode */

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * @param {HTMLElement} host 판을 품은 자리(.board-wrap, position: relative)
 * @param {{ colors: number, onDigit: (n: number) => void, onErase: () => void, onNoteMode: () => void,
 *   onColor: (c: number) => void, state: () => { mode: PickerMode, noteKeys: { pressed: string, label: string }[], noteLocked: boolean } }} o
 *   onDigit: 숫자 넣기(메모 모드면 메모 켜고 끄기) · onErase: 지우기(색칠 모드는 색 지우기) · onNoteMode: 메모 모드 바꾸기
 *   state: 지금 모드와 선택한 칸의 메모 상태, 메모 모드를 바꿀 수 없는가
 */
export const createCellPicker = (host, { colors, onDigit, onErase, onNoteMode, onColor, state }) => {
  const digitKeys = DIGITS.map(n =>
    button({
      label: String(n),
      class: "picker-key btn-toggle",
      "data-value": String(n),
      "aria-pressed": "false",
      onClick: () => {
        onDigit(n);
        if (state().mode === "digit") close();
        else refresh();
      },
    })
  );
  const noteKey = button({
    label: "메모",
    icon: "edit",
    class: "picker-note btn-toggle",
    "aria-pressed": "false",
    onClick: () => {
      onNoteMode();
      refresh();
    },
  });
  const eraseKey = iconButton({
    icon: "erase",
    label: "지우기",
    variant: "default",
    size: "m",
    class: "picker-erase",
    onClick: () => {
      onErase();
      close();
    },
  });
  const colorKeys = Array.from({ length: colors }, (_, k) =>
    button({
      label: String(k + 1),
      class: "picker-key color-chip",
      "data-color": String(k + 1),
      "aria-label": `색 ${k + 1} 칠하기`,
      onClick: () => {
        onColor(k + 1);
        close();
      },
    })
  );
  const colorErase = iconButton({
    icon: "erase",
    label: "색 지우기",
    variant: "default",
    size: "m",
    class: "picker-erase",
    onClick: () => {
      onErase();
      close();
    },
  });
  const root = el(
    "div",
    { class: "cell-picker", role: "group", "aria-label": "칸 옆 숫자판" },
    el("div", { class: "picker-digits" }, ...digitKeys, el("div", { class: "picker-foot" }, noteKey, eraseKey)),
    el("div", { class: "picker-colors" }, ...colorKeys, colorErase)
  );
  host.append(root);

  let open = false;

  const refresh = () => {
    const { mode, noteKeys, noteLocked } = state();
    root.dataset.mode = mode;
    const eraseLabel = mode === "note" ? "후보 메모 지우기" : "지우기";
    eraseKey.setAttribute("aria-label", eraseLabel);
    eraseKey.title = eraseLabel;
    noteKey.setAttribute("aria-pressed", String(mode === "note"));
    noteKey.disabled = noteLocked;
    digitKeys.forEach((key, k) => {
      const note = noteKeys[k];
      key.setAttribute("aria-pressed", note?.pressed ?? "false");
      key.setAttribute("aria-label", note?.label ?? String(k + 1));
      key.title = note?.label ?? "";
    });
  };

  const close = () => {
    if (!open) return;
    open = false;
    root.classList.remove("is-open");
  };

  /**
   * 칸 옆에 연다: 오른쪽에 자리가 있으면 오른쪽, 없으면 왼쪽. 세로는 칸 가운데에 맞추되 판 밖으로 나가지 않게
   * @param {HTMLElement} cell
   */
  const show = cell => {
    refresh();
    open = true;
    root.classList.add("is-open");
    const box = host.getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    const w = root.offsetWidth;
    const h = root.offsetHeight;
    const gap = 6;
    let left = r.right - box.left + gap;
    if (left + w > box.width) left = r.left - box.left - gap - w;
    left = Math.max(0, Math.min(left, box.width - w));
    const top = Math.max(0, Math.min(r.top - box.top + r.height / 2 - h / 2, box.height - h));
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
  };

  // 바깥을 누르면 닫는다(판의 다른 칸을 누르면 닫히고 그 칸이 골라진다)
  document.addEventListener(
    "pointerdown",
    e => {
      if (open && !(e.target instanceof Node && root.contains(e.target))) close();
    },
    true
  );

  return {
    show,
    close,
    refresh,
    isOpen: () => open,
    contains: (/** @type {EventTarget | null} */ node) => node instanceof Node && root.contains(node),
  };
};
