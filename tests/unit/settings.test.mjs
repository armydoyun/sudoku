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
      mistakes: "wrong",
      mistakeLimit: 0,
      highlightSame: false,
      showTimer: true,
      pad: "hide",
      inputOrder: "cell",
      autoClearNotes: false,
      autoCandidates: false,
      hintDetail: "full",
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
  assert.equal(normalizeSettings({ mistakeLimit: 3 }).mistakeLimit, 3);
  assert.equal(normalizeSettings({ mistakeLimit: 4 }).mistakeLimit, 0, "정해진 횟수만");
  assert.equal(normalizeSettings({ mistakeLimit: "3" }).mistakeLimit, 0);
});
