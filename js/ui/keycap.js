// 키캡: 키 하나를 작은 키 모양으로 보여 준다. 화살표 키는 SVG 아이콘, 나머지는 짧은 이름(tetri-sharp와 같다).
import { KEY_ICONS, keyLabel } from "../input/keymap.js";
import { el } from "./dom.js";
import { icon } from "./icons.js";

/** @param {string} code  KeyboardEvent.code */
export const keycap = code => {
  const kbd = el("kbd", { class: "keycap" });
  const name = /** @type {Record<string, import("./icons.js").IconName>} */ (KEY_ICONS)[code];
  if (name) kbd.append(icon(name, { label: keyLabel(code) }));
  else kbd.textContent = keyLabel(code);
  return kbd;
};

/** 고정 키처럼 코드가 아닌 글자 키캡("1–9", "Esc") */
export const textcap = (/** @type {string} */ text) => el("kbd", { class: "keycap", text });

/**
 * 조작 안내 줄들: [동작 이름, 키캡들]. 바꿀 수 있는 동작은 지금 키 배치를, 고정 키는 그대로 보인다.
 * @param {import("../input/keymap.js").Keymap} keymap
 * @param {{ all?: boolean }} [options]  all: 동작마다 모든 키(도움말). 아니면 첫 키만(좁은 게임 화면 안내)
 * @returns {Array<[string, Node[]]>}
 */
export const keyGuideRows = (keymap, { all = false } = {}) => {
  /** @param {import("../input/keymap.js").ActionId} id */
  const caps = id => {
    const codes = all ? keymap[id] : keymap[id].slice(0, 1);
    return codes.length ? codes.map(keycap) : [el("span", { class: "key-none", text: "없음" })];
  };
  const plus = () => el("span", { text: "+" });
  /** @type {Array<[string, Node[]]>} */
  const rows = [
    ["숫자 넣기", [textcap("1–9")]],
    ["메모 모드", caps("NOTE")],
    ["반대 모드", [textcap("Shift"), plus(), textcap("1–9")]],
    ["지우기", all ? [...caps("ERASE"), textcap("0")] : caps("ERASE")],
    ["다중 선택", [textcap("Shift"), plus(), textcap(all ? "클릭·드래그" : "클릭")]],
    [
      // 좁은 게임 화면 안내에는 키캡이 넷이라 이름을 짧게
      all ? "칸 옮기기" : "이동",
      all
        ? ["UP", "DOWN", "LEFT", "RIGHT"].flatMap(id =>
            keymap[/** @type {import("../input/keymap.js").ActionId} */ (id)].map(keycap)
          )
        : ["UP", "DOWN", "LEFT", "RIGHT"].flatMap(id =>
            keymap[/** @type {import("../input/keymap.js").ActionId} */ (id)].slice(0, 1).map(keycap)
          ),
    ],
    ["되돌리기", all ? [...caps("UNDO"), textcap("Ctrl"), plus(), textcap("Z")] : caps("UNDO")],
    ["다음 숫자", caps("HINT")],
    ["다음 한 수", caps("NEXT_STEP")],
    ["후보 채우기", caps("FILL")],
    ...(all
      ? /** @type {Array<[string, Node[]]>} */ ([["이전 장면", [textcap("Shift"), plus(), ...caps("HINT")]]])
      : []),
    ["일시정지", caps("PAUSE")],
    ["메뉴로", [textcap("Esc")]],
  ];
  return rows;
};
