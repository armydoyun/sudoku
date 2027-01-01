import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, normalizeSettings } from "../../js/app/settings.js";

test("설정: 모르는 값은 기본값으로", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ scheme: "neon", mistakes: 3, highlightSame: "yes", showTimer: false }), {
    ...DEFAULT_SETTINGS,
    showTimer: false,
  });
  assert.deepEqual(
    normalizeSettings({
      scheme: "dark",
      mistakes: "wrong",
      highlightSame: false,
      showTimer: true,
      pad: "hide",
      autoClearNotes: false,
    }),
    {
      scheme: "dark",
      theme: "default",
      mistakes: "wrong",
      mistakeLimit: 0,
      showMistakes: true,
      highlightSame: false,
      showTimer: true,
      pad: "hide",
      inputOrder: "cell",
      autoClearNotes: false,
      autoCandidates: false,
      hintDetail: "full",
      hintStaged: false,
      editAdvance: true,
      keymap: DEFAULT_SETTINGS.keymap,
    }
  );
  assert.equal(normalizeSettings({ pad: "sometimes" }).pad, "auto");
  assert.equal(normalizeSettings({ inputOrder: "digit" }).inputOrder, "digit");
  assert.equal(normalizeSettings({ inputOrder: "unknown" }).inputOrder, "cell");
  assert.equal(normalizeSettings({ autoCandidates: true }).autoCandidates, true);
  assert.equal(normalizeSettings({ autoCandidates: "true" }).autoCandidates, false);
  assert.equal(normalizeSettings({ hintDetail: "brief" }).hintDetail, "brief");
  assert.equal(normalizeSettings({ hintDetail: "short" }).hintDetail, "full");
  assert.equal(normalizeSettings({ hintStaged: true }).hintStaged, true);
  assert.equal(normalizeSettings({ hintStaged: "true" }).hintStaged, false, "기본은 꺼짐(선택)");
  assert.equal(normalizeSettings({}).editAdvance, true, "직접 입력 자동 이동 기본은 켜짐");
  assert.equal(normalizeSettings({ editAdvance: false }).editAdvance, false);
  assert.equal(normalizeSettings({ editAdvance: "no" }).editAdvance, true);
  assert.equal(normalizeSettings({ mistakeLimit: 3 }).mistakeLimit, 3);
  assert.equal(normalizeSettings({ mistakeLimit: 4 }).mistakeLimit, 0, "정해진 횟수만");
  assert.equal(normalizeSettings({ mistakeLimit: "3" }).mistakeLimit, 0);
});

// ---- S08 6-4: 클래식/편안 프리셋과 오답 횟수 표시 ----
import {
  DEFAULT_SETTINGS as DEFAULTS,
  applyPreset,
  mistakeAdvice,
  normalizeSettings as normalize,
  presetOf,
} from "../../js/app/settings.js";

test("S08 프리셋: 클래식은 정답에 이어지는 설정 다섯 가지를 한 번에 끄고 무관한 설정은 건드리지 않는다", () => {
  const custom = {
    ...DEFAULTS,
    scheme: "dark",
    showTimer: false,
    pad: "show",
    mistakes: "wrong",
    mistakeLimit: 5,
    autoCandidates: true,
  };
  const classic = applyPreset(custom, "classic");
  assert.equal(classic.mistakes, "off");
  assert.equal(classic.showMistakes, false);
  assert.equal(classic.mistakeLimit, 0);
  assert.equal(classic.autoCandidates, false);
  assert.equal(classic.autoClearNotes, false);
  assert.equal(classic.scheme, "dark");
  assert.equal(classic.showTimer, false);
  assert.equal(classic.pad, "show");
  assert.deepEqual(classic.keymap, custom.keymap);
  assert.equal(presetOf(classic), "classic");
});

test("S08 프리셋: 편안함은 기존 기본 설정과 같은 값이고, 하나라도 바꾸면 개별 설정", () => {
  const comfort = applyPreset({ ...DEFAULTS, mistakes: "off", autoClearNotes: false }, "comfort");
  assert.equal(presetOf(DEFAULTS), "comfort");
  assert.equal(presetOf(comfort), "comfort");
  assert.equal(comfort.mistakes, DEFAULTS.mistakes);
  assert.equal(comfort.autoClearNotes, DEFAULTS.autoClearNotes);
  assert.equal(presetOf({ ...comfort, mistakeLimit: 3 }), "custom");
  assert.equal(presetOf({ ...applyPreset(comfort, "classic"), showMistakes: true }), "custom");
});

test("S08 showMistakes: 기본 true, 예전 저장본(필드 없음)과 잘못된 값은 기본값, 켜고 끈 값은 보존", () => {
  assert.equal(DEFAULTS.showMistakes, true);
  assert.equal(normalize({}).showMistakes, true);
  assert.equal(normalize({ mistakes: "wrong", mistakeLimit: 3 }).showMistakes, true);
  assert.equal(normalize({ showMistakes: "no" }).showMistakes, true);
  assert.equal(normalize({ showMistakes: false }).showMistakes, false);
  // 기존 설정은 값이 바뀌지 않는다
  const old = normalize({ mistakes: "wrong", mistakeLimit: 3, autoClearNotes: false });
  assert.equal(old.mistakes, "wrong");
  assert.equal(old.mistakeLimit, 3);
  assert.equal(old.autoClearNotes, false);
});

test("S08 조합 안내: 실수 표시를 끄고 실수 제한을 두면 정답이 드러난다고 알린다", () => {
  assert.equal(mistakeAdvice(DEFAULTS), "");
  assert.equal(mistakeAdvice(applyPreset(DEFAULTS, "classic")), "");
  assert.match(mistakeAdvice({ ...DEFAULTS, mistakes: "off", mistakeLimit: 3 }), /정답과 다른 숫자/);
  assert.match(mistakeAdvice({ ...DEFAULTS, showMistakes: false, mistakeLimit: 5 }), /제한/);
});

test("조합 안내: 제한을 켜면 겹치는 숫자·표시 안 함에서도 횟수가 보여 정답 여부가 드러난다고 알린다", () => {
  for (const mistakes of /** @type {const} */ (["conflicts", "off"])) {
    const advice = mistakeAdvice({ ...DEFAULTS, mistakes, mistakeLimit: 3 });
    assert.match(advice, /횟수가 보여/);
    assert.match(advice, /정답과 다른 숫자/);
    assert.equal(mistakeAdvice({ ...DEFAULTS, mistakes, mistakeLimit: 0 }), "", "제한이 없으면 안내가 없다");
  }
  assert.equal(mistakeAdvice({ ...DEFAULTS, mistakes: "wrong", mistakeLimit: 3 }), "", "이미 정답 기준 표시다");
});
