// 설정: 화면 색, 바탕(보상 테마), 실수 표시, 실수 제한, 같은 숫자 강조, 시간 표시, 숫자 패드, 메모 자동 정리, 힌트 설명, 키 배치
import { DEFAULT_KEYMAP, sanitizeKeymap } from "../input/keymap.js";
import { THEMES } from "../core/themes.js";

/** @typedef {"system" | "light" | "dark"} Scheme */
/** @typedef {import("../core/game.js").MistakeMode} MistakeMode */
/** @typedef {import("../core/themes.js").ThemeId} ThemeId 바탕: 고른 값. 잠겨 있으면 화면은 기본이다(core/themes.js shownTheme) */
/** @typedef {"auto" | "show" | "hide"} PadMode 숫자 패드: 자동(마우스·키보드 기기에서 숨김) · 보이기 · 숨기기 */
/** @typedef {0 | 3 | 5} MistakeLimit 실수 제한: 0은 없음, 아니면 그 횟수가 되면 판이 끝나고 처음부터 다시 푼다 */
/** @typedef {"full" | "brief"} HintDetail 힌트 설명: 자세히(단계별 근거) · 요약(핵심 규칙과 결론) */
/**
 * @typedef {{
 *   scheme: Scheme,
 *   theme: ThemeId,
 *   mistakes: MistakeMode,
 *   mistakeLimit: MistakeLimit,
 *   showMistakes: boolean,
 *   highlightSame: boolean,
 *   showTimer: boolean,
 *   pad: PadMode,
 *   inputOrder: "cell" | "digit",
 *   autoClearNotes: boolean,
 *   autoCandidates: boolean,
 *   hintDetail: HintDetail,
 *   hintStaged: boolean,
  editAdvance: boolean,
 *   keymap: import("../input/keymap.js").Keymap,
 * }} Settings
 */

/** @type {Readonly<Settings>} */
export const DEFAULT_SETTINGS = Object.freeze({
  scheme: "system",
  theme: "default",
  mistakes: "conflicts",
  mistakeLimit: 0,
  showMistakes: true,
  highlightSame: true,
  showTimer: true,
  pad: "auto",
  inputOrder: "cell",
  autoClearNotes: true,
  autoCandidates: false,
  hintDetail: "full",
  hintStaged: false,
  editAdvance: true,
  keymap: DEFAULT_KEYMAP,
});

export const SCHEMES = /** @type {const} */ (["system", "light", "dark"]);
export const MISTAKE_MODES = /** @type {const} */ (["conflicts", "wrong", "off"]);
export const MISTAKE_LIMITS = /** @type {const} */ ([0, 3, 5]);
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
    theme: THEMES.find(t => t.id === r.theme)?.id ?? DEFAULT_SETTINGS.theme,
    mistakes: MISTAKE_MODES.includes(r.mistakes) ? r.mistakes : DEFAULT_SETTINGS.mistakes,
    mistakeLimit: MISTAKE_LIMITS.includes(r.mistakeLimit) ? r.mistakeLimit : DEFAULT_SETTINGS.mistakeLimit,
    showMistakes: typeof r.showMistakes === "boolean" ? r.showMistakes : DEFAULT_SETTINGS.showMistakes,
    highlightSame: typeof r.highlightSame === "boolean" ? r.highlightSame : DEFAULT_SETTINGS.highlightSame,
    showTimer: typeof r.showTimer === "boolean" ? r.showTimer : DEFAULT_SETTINGS.showTimer,
    pad: PAD_MODES.includes(r.pad) ? r.pad : DEFAULT_SETTINGS.pad,
    inputOrder: r.inputOrder === "digit" ? "digit" : "cell",
    autoClearNotes: typeof r.autoClearNotes === "boolean" ? r.autoClearNotes : DEFAULT_SETTINGS.autoClearNotes,
    autoCandidates: r.autoCandidates === true,
    hintDetail: HINT_DETAILS.includes(r.hintDetail) ? r.hintDetail : DEFAULT_SETTINGS.hintDetail,
    hintStaged: r.hintStaged === true,
    editAdvance: typeof r.editAdvance === "boolean" ? r.editAdvance : DEFAULT_SETTINGS.editAdvance,
    keymap: sanitizeKeymap(r.keymap),
  };
};

/**
 * 프리셋(설계 §6-4): 정답과 이어지는 설정 다섯 가지를 한 번에 맞춘다. 새 난이도가 아니라 설정 묶음이다.
 * 키 배치·테마·타이머처럼 상관없는 설정은 건드리지 않는다. 어느 프리셋인지는 저장하지 않고 설정에서 읽는다.
 * - classic(클래식): 정답 기반 표시·오답 횟수·실수 제한·자동 후보·메모 자동 정리를 모두 끈다
 * - comfort(편안함): 기존 기본값(겹치는 숫자만 표시, 메모 자동 정리 켬, 제한 없음)
 */
export const PRESETS = Object.freeze({
  classic: Object.freeze({
    mistakes: "off",
    showMistakes: false,
    mistakeLimit: 0,
    autoCandidates: false,
    autoClearNotes: false,
  }),
  comfort: Object.freeze({
    mistakes: DEFAULT_SETTINGS.mistakes,
    showMistakes: DEFAULT_SETTINGS.showMistakes,
    mistakeLimit: DEFAULT_SETTINGS.mistakeLimit,
    autoCandidates: DEFAULT_SETTINGS.autoCandidates,
    autoClearNotes: DEFAULT_SETTINGS.autoClearNotes,
  }),
});

/** @typedef {keyof typeof PRESETS} PresetId */

/** @param {Settings} settings @param {PresetId} id @returns {Settings} */
export const applyPreset = (settings, id) => ({ ...settings, ...PRESETS[id] });

/**
 * 지금 설정과 같은 프리셋(없으면 개별 설정)
 * @param {Settings} settings
 * @returns {PresetId | "custom"}
 */
export const presetOf = settings => {
  for (const id of /** @type {PresetId[]} */ (Object.keys(PRESETS))) {
    const preset = /** @type {Record<string, unknown>} */ (PRESETS[id]);
    if (
      Object.entries(preset).every(([key, value]) => /** @type {Record<string, unknown>} */ (settings)[key] === value)
    )
      return id;
  }
  return "custom";
};

/**
 * 설정 조합의 의미 안내(없으면 빈 글). 실수 제한이 있으면 "정답과 다른 숫자" 표시가 아니어도 정답 여부가 드러난다:
 * 오답 횟수를 보이면 풀이 중 숫자가 오르고, 숨겨도 제한에 닿는 순간 판이 끝난다
 * @param {Settings} settings
 */
export const mistakeAdvice = ({ mistakes, mistakeLimit, showMistakes }) => {
  if (mistakeLimit <= 0) return "";
  if (!showMistakes)
    return mistakes === "off"
      ? "실수 표시를 꺼도 실수 제한에 닿으면 판이 끝나서, 그때 정답과 다른 숫자를 넣었다는 사실이 드러나요. 정답 없이 풀려면 실수 제한을 없음으로 두세요."
      : "오답 횟수를 숨겨도 실수 제한에 닿으면 판이 끝나요.";
  return mistakes === "wrong"
    ? ""
    : "실수 제한을 켜면 ‘겹치는 숫자’·‘표시 안 함’에서도 오답 횟수가 보여, 정답과 다른 숫자를 넣었는지 드러나요. 정답 없이 풀려면 제한을 없음으로 두세요.";
};

/** 실수 제한 설명 끝에 늘 붙는 글: 풀이 도중에 켠 제한은 이미 그만큼 틀린 판을 끝내지 않는다(core/game.js activeMistakeLimit) */
export const LIMIT_SCOPE = "이미 제한만큼 틀린 판에는 적용되지 않아요.";

/**
 * 숫자 패드 표시를 body[data-pad]로 건다(css/play.css가 "auto"일 때 기기 종류를 본다)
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

/**
 * 바탕을 html[data-theme]으로 건다(기본이면 지운다). 색은 css/tokens.css. 부르는 쪽이 잠금을 먼저 본다
 * @param {ThemeId} theme
 */
export const applyTheme = theme => {
  if (theme === "default") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
};

/**
 * 주소창·앱 제목 줄 색(meta theme-color)을 지금 화면의 --bg에 맞춘다. 화면 색·바탕·기기 설정이 바뀔 때마다 부른다
 */
export const paintThemeColor = () => {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  if (!bg) return;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute("content", bg);
};
