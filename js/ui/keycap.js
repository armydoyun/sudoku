// 키캡: 키 하나를 작은 키 모양으로 보여 준다. 화살표·마우스는 SVG 아이콘, 나머지는 짧은 이름(tetri-sharp와 같다).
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
 * 아이콘 키캡(마우스 좌클릭 등)
 * @param {import("./icons.js").IconName} name
 * @param {string} label
 */
export const iconcap = (name, label) => el("kbd", { class: "keycap" }, icon(name, { label }));

/**
 * 조작 안내 줄들: [동작 이름, 키캡들]. 바꿀 수 있는 동작은 지금 키 배치를, 고정 키는 그대로 보인다.
 * @param {import("../input/keymap.js").Keymap} keymap
 * @param {{ all?: boolean }} [options]  all: 동작마다 모든 키(도움말). 아니면 게임 화면용 간결한 요약
 * @returns {Array<[string, Node[]]>}
 */
export const keyGuideRows = (keymap, { all = false } = {}) => {
  /** @param {import("../input/keymap.js").ActionId} id @param {boolean} [every] */
  const caps = (id, every = all) => {
    const codes = every ? keymap[id] : keymap[id].slice(0, 1);
    return codes.length ? codes.map(keycap) : [el("span", { class: "key-none", text: "없음" })];
  };
  const plus = () => el("span", { text: "+" });
  const unitCaps = () =>
    ["SELECT_ROW", "SELECT_COL", "SELECT_BOX"].flatMap(id =>
      keymap[/** @type {import("../input/keymap.js").ActionId} */ (id)].slice(0, 1).map(keycap)
    );
  const moveCaps = () =>
    ["UP", "DOWN", "LEFT", "RIGHT"].flatMap(id => {
      const list = keymap[/** @type {import("../input/keymap.js").ActionId} */ (id)];
      return (all ? list : list.slice(0, 1)).map(keycap);
    });

  if (!all) {
    // 게임 화면 안내: 위 힌트 버튼과 겹치는 키는 빼고 핵심 조작만 짧게
    return [
      ["숫자 · 메모", [textcap("1–9"), ...caps("NOTE", true)]],
      ["지우기", caps("ERASE")],
      ["숫자판", [iconcap("mouse-right", "마우스 오른쪽 클릭"), textcap("두 번 클릭")]],
      ["다중 선택", [textcap("Shift"), plus(), iconcap("mouse-left", "마우스 왼쪽 클릭")]],
      ["범위 선택", [...unitCaps(), textcap("Ctrl+A")]],
      ["이동", moveCaps()],
      ["되돌리기 · 다시", [...caps("UNDO"), ...caps("REDO")]],
      ["후보 채우기", caps("FILL")],
      ["일시정지", caps("PAUSE")],
    ];
  }

  return [
    ["숫자 넣기", [textcap("1–9")]],
    ["메모 모드", caps("NOTE")],
    ["반대 모드", [textcap("Shift"), plus(), textcap("1–9")]],
    ["지우기", [...caps("ERASE"), textcap("0")]],
    ["칸 옆 숫자판", [iconcap("mouse-right", "마우스 오른쪽 클릭"), textcap("더블클릭")]],
    ["다중 선택", [textcap("Shift"), plus(), iconcap("mouse-left", "마우스 왼쪽 클릭")]],
    ["행 선택", caps("SELECT_ROW")],
    ["열 선택", caps("SELECT_COL")],
    ["상자 선택", caps("SELECT_BOX")],
    ["전체 선택", [textcap("Ctrl"), plus(), textcap("A")]],
    ["칸 옮기기", moveCaps()],
    ["되돌리기", [...caps("UNDO"), textcap("Ctrl"), plus(), textcap("Z")]],
    ["다시 하기", [...caps("REDO"), textcap("Ctrl"), plus(), textcap("Y")]],
    ["다음 숫자", caps("HINT")],
    ["다음 한 수", caps("NEXT_STEP")],
    ["전체 후보 채우기", caps("FILL")],
    ["선택한 칸 후보 채우기", [textcap("Shift"), plus(), ...caps("FILL")]],
    ["색칠 모드", caps("COLOR")],
    ["후보 위치 보기", caps("CANDIDATE_MAP")],
    ["가설 시작 · 끝내기", caps("HYPOTHESIS")],
    ["풀이 도구", caps("TOOLS")],
    ["색칠 모드에서 칠하기 · 지우기", [textcap("1–6"), textcap("0")]],
    ["이전 장면", [textcap("Shift"), plus(), ...caps("HINT")]],
    ["일시정지", caps("PAUSE")],
    ["메뉴로", [textcap("Esc")]],
  ];
};
