// 설정: 화면 색, 실수 표시, 같은 숫자 강조, 시간 표시, 숫자 패드, 메모 자동 정리, 힌트 설명, 키 배치
import { DEFAULT_KEYMAP, sanitizeKeymap } from "../input/keymap.js";

/** @typedef {"system" | "light" | "dark"} Scheme */
/** @typedef {import("../core/game.js").MistakeMode} MistakeMode */
/** @typedef {"auto" | "show" | "hide"} PadMode 숫자 패드: 자동(마우스·키보드 기기에서 숨김) · 보이기 · 숨기기 */
/** @typedef {"full" | "brief"} HintDetail 힌트 설명: 자세히(장면 전부) · 요약(해법마다 마지막 설명과 결론만) */
/**
 * @typedef {{
 *   scheme: Scheme,
 *   mistakes: MistakeMode,
 *   highlightSame: boolean,
 *   showTimer: boolean,
 *   pad: PadMode,
 *   autoClearNotes: boolean,
 *   hintDetail: HintDetail,
 *   keymap: import("../input/keymap.js").Keymap,
 * }} Settings
 */

/** @type {Readonly<Settings>} */
export const DEFAULT_SETTINGS = Object.freeze({
  scheme: "system",
  mistakes: "conflicts",
  highlightSame: true,
  showTimer: true,
  pad: "auto",
  autoClearNotes: true,
  hintDetail: "full",
  keymap: DEFAULT_KEYMAP,
});

export const SCHEMES = /** @type {const} */ (["system", "light", "dark"]);
export const MISTAKE_MODES = /** @type {const} */ (["conflicts", "wrong", "off"]);
export const PAD_MODES = /** @type {const} */ (["auto", "show", "hide"]);
export const HINT_DETAILS = /** @type {const} */ (["full", "brief"]);

/**
 * @param {unknown} raw
 * @returns {Settings}
 */
export const normalizeSettings = raw => {
  const r = raw && typeof raw === "object" ? /** @type {Record<string, any>} */ (raw) : {};
  return {
    scheme: SCHEMES.includes(r.scheme) ? r.scheme : DEFAULT_SETTINGS.scheme,
    mistakes: MISTAKE_MODES.includes(r.mistakes) ? r.mistakes : DEFAULT_SETTINGS.mistakes,
    highlightSame: typeof r.highlightSame === "boolean" ? r.highlightSame : DEFAULT_SETTINGS.highlightSame,
    showTimer: typeof r.showTimer === "boolean" ? r.showTimer : DEFAULT_SETTINGS.showTimer,
    pad: PAD_MODES.includes(r.pad) ? r.pad : DEFAULT_SETTINGS.pad,
    autoClearNotes: typeof r.autoClearNotes === "boolean" ? r.autoClearNotes : DEFAULT_SETTINGS.autoClearNotes,
    hintDetail: HINT_DETAILS.includes(r.hintDetail) ? r.hintDetail : DEFAULT_SETTINGS.hintDetail,
    keymap: sanitizeKeymap(r.keymap),
  };
};

/**
 * 숫자 패드 표시를 body[data-pad]로 건다(css/game.css가 "auto"일 때 기기 종류를 본다)
 * @param {PadMode} pad
 */
export const applyPad = pad => {
  document.body.dataset.pad = pad;
};

/**
 * 화면 색을 html[data-scheme]으로 건다(시스템이면 지운다 → css/tokens.css가 기기 설정을 따른다)
 * @param {Scheme} scheme
 */
export const applyScheme = scheme => {
  if (scheme === "system") delete document.documentElement.dataset.scheme;
  else document.documentElement.dataset.scheme = scheme;
};
