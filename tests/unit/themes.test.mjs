// 보상 테마(GROWTH-04): 여는 조건, 설정 정규화, 첫 그림 스크립트의 대조, 그리고 색 — 대비와 판 색의 구분을 tokens.css 값으로 계산한다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { normalizeSettings } from "../../js/app/settings.js";
import { monthDays } from "../../js/core/daily.js";
import { LEVELS } from "../../js/core/difficulty.js";
import { normalizeRecords } from "../../js/core/records.js";
import { THEMES, newThemes, shownTheme, themeProgress } from "../../js/core/themes.js";
import { achievementLine } from "../../js/ui/play-result.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");

/** 그 달 앞에서부터 n일 */
const month = (key, n) =>
  Object.fromEntries(
    monthDays(key)
      .slice(0, n)
      .map(day => [day, 200_000])
  );
/** 저장된 모양 그대로의 기록 */
const raw = (done, months) => ({
  daily: { done, current: 0, best: 0, last: null, ...(months ? { months } : {}) },
});
const records = (done, months) => normalizeRecords(raw(done, months), LEVELS);

const EMPTY = records({});
const SIX = records(month("2026-12", 6));
const SEVEN = records(month("2026-12", 7));
const ONE_BADGE = records(month("2026-12", 20));
const TWO_BADGES = records({}, ["2026-10", "2026-11"]);
const THREE_BADGES = records({}, ["2026-09", "2026-10", "2026-11"]);
const open = r =>
  themeProgress(r)
    .filter(t => t.open)
    .map(t => t.id);

test("테마: 누적 7일이면 한지, 월 배지 1개면 안개, 3개면 먹이 열린다", () => {
  assert.deepEqual(open(EMPTY), ["default"]);
  assert.deepEqual(open(SIX), ["default"]);
  assert.deepEqual(open(SEVEN), ["default", "hanji"]);
  assert.deepEqual(open(ONE_BADGE), ["default", "hanji", "mist"]);
  // 배지는 done에서 날짜가 빠진 뒤에도 남는다 — 누적 일수 조건(한지)과는 따로 센다
  assert.deepEqual(open(TWO_BADGES), ["default", "mist"]);
  assert.deepEqual(open(THREE_BADGES), ["default", "mist", "meok"]);
  assert.deepEqual(
    themeProgress(SIX).map(t => `${t.value}/${t.goal}`),
    ["0/0", "6/7", "0/1", "0/3"]
  );
  assert.equal(themeProgress(records(month("2026-12", 25)))[1].value, 7, "목표를 넘는 진행은 목표로");
});

test("테마: 잠긴 것을 골랐으면 기본으로 보이고, 새로 열린 이름만 알린다", () => {
  assert.equal(shownTheme(EMPTY, "hanji"), "default");
  assert.equal(shownTheme(SEVEN, "hanji"), "hanji");
  assert.equal(shownTheme(SEVEN, "mist"), "default");
  assert.equal(shownTheme(THREE_BADGES, "meok"), "meok");
  assert.equal(shownTheme(THREE_BADGES, "default"), "default");
  assert.deepEqual(newThemes(SIX, SEVEN), ["한지"]);
  assert.deepEqual(newThemes(records(month("2026-12", 19)), ONE_BADGE), ["안개"]);
  assert.deepEqual(newThemes(TWO_BADGES, THREE_BADGES), ["먹"]);
  assert.deepEqual(newThemes(SEVEN, SEVEN), []);
});

test("테마: 새로 열린 바탕은 결과의 업적 줄에 함께 — 그때 업적은 개수만", () => {
  assert.equal(achievementLine([], "", ["한지"]), "새 바탕: 한지");
  assert.equal(achievementLine(["일주일"], "", ["한지"]), "새 바탕: 한지 · 업적 1개");
  assert.equal(achievementLine([], "12월 완주", ["안개"]), "12월 완주 · 새 바탕: 안개");
  assert.equal(achievementLine(["일주일", "열 판"], "12월 완주", ["먹"]), "12월 완주 · 새 바탕: 먹 · 업적 2개");
});

test("테마: 설정 정규화 — 모르는 값과 예전 저장본은 기본", () => {
  for (const theme of THEMES.map(t => t.id)) assert.equal(normalizeSettings({ theme }).theme, theme);
  for (const theme of [undefined, null, 3, "neon", "Hanji", ["hanji"]])
    assert.equal(normalizeSettings({ theme }).theme, "default");
  assert.equal(normalizeSettings({ scheme: "dark" }).theme, "default");
  assert.equal(normalizeSettings({ scheme: "dark", theme: "mist" }).scheme, "dark", "화면 색과 따로");
});

// ---- 첫 그림 스크립트(index.html #first-paint) ----

const FIRST_PAINT = /<script id="first-paint">([\s\S]*?)<\/script>/.exec(read("index.html"))?.[1] ?? "";

/** 가짜 문서에서 스크립트를 돌린다 → html의 data-*와 theme-color */
const firstPaint = storage => {
  const root = { dataset: /** @type {Record<string, string>} */ ({}) };
  const metas = [{ content: "" }, { content: "" }];
  vm.runInNewContext(FIRST_PAINT, {
    localStorage: { getItem: key => storage[key] ?? null },
    document: {
      documentElement: root,
      querySelectorAll: () => metas.map(m => ({ setAttribute: (_, value) => (m.content = value) })),
    },
    getComputedStyle: () => ({ getPropertyValue: () => ` bg-of-${root.dataset.theme ?? "default"}` }),
  });
  return { dataset: { ...root.dataset }, colors: metas.map(m => m.content) };
};

test("첫 그림: 모든 테마 × 기록 조합에서 앱의 판정(shownTheme)과 같다", () => {
  assert.ok(FIRST_PAINT.length > 0, "index.html에 first-paint 스크립트가 있다");
  const cases = [
    raw({}),
    raw(month("2026-12", 6)),
    raw(month("2026-12", 7)),
    raw(month("2026-12", 19)),
    raw(month("2026-12", 20)), // 배지를 모르는 버전이 저장한 모양(months 없음)
    raw({ ...month("2026-10", 20), ...month("2026-11", 20), ...month("2026-12", 20) }),
    raw({}, ["2026-10", "2026-11"]),
    raw(month("2026-12", 20), ["2026-12", "2026-09", "2026-10"]),
    null,
  ];
  for (const theme of THEMES.map(t => t.id))
    for (const value of cases) {
      const storage = {
        "sudoku.settings": JSON.stringify({ theme }),
        ...(value ? { "sudoku.records": JSON.stringify(value) } : {}),
      };
      const expected = shownTheme(normalizeRecords(value, LEVELS), theme);
      const { dataset, colors } = firstPaint(storage);
      assert.equal(dataset.theme ?? "default", expected, `${theme} ${JSON.stringify(value)?.slice(0, 80)}`);
      assert.deepEqual(colors, [`bg-of-${expected}`, `bg-of-${expected}`]);
    }
});

test("첫 그림: 화면 색을 걸고, 저장값이 없거나 깨졌거나 저장소를 못 읽어도 멈추지 않는다", () => {
  assert.equal(firstPaint({ "sudoku.settings": '{"scheme":"light"}' }).dataset.scheme, "light");
  assert.equal(firstPaint({ "sudoku.settings": '{"scheme":"dark"}' }).dataset.scheme, "dark");
  assert.deepEqual(firstPaint({ "sudoku.settings": '{"scheme":"system"}' }).dataset, {});
  assert.deepEqual(firstPaint({}).dataset, {});
  assert.deepEqual(firstPaint({ "sudoku.settings": "{broken", "sudoku.records": "{broken" }).dataset, {});
  assert.deepEqual(firstPaint({ "sudoku.settings": '{"theme":"hanji"}', "sudoku.records": "{broken" }).dataset, {});
  assert.doesNotMatch(FIRST_PAINT, /setItem|removeItem/, "읽기만 한다");
});

// ---- 색 ----

const TOKENS = read("css/tokens.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** `selector { … }` 안의 선언 */
const declarations = body =>
  Object.fromEntries(
    body
      .split(";")
      .map(d => d.trim())
      .filter(Boolean)
      .map(d => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])
  );
/** 선택자 목록이 정확히 이것인 규칙들(@media 안 포함) */
const rules = selector =>
  [...TOKENS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(m => m[1].replace(/\s+/g, " ").trim() === selector)
    .map(m => declarations(m[2]));
/** 여러 규칙을 나온 순서대로 겹친다 */
const merged = list => Object.assign({}, ...list);

const DEFAULT_ROOT = ':root, .theme-swatch[data-theme="default"]';
const DEFAULT_LIGHT = ':root[data-scheme="light"], :root[data-scheme="light"] .theme-swatch[data-theme="default"]';
const SURFACES = ["bg", "surface", "surface-2", "surface-3"];
const PALETTE_KEYS = [...SURFACES, "border", "border-strong", "text", "text-dim", "text-faint"];
const themed = THEMES.filter(t => t.id !== "default").map(t => t.id);

const paletteRule = id => rules(`:root[data-theme="${id}"], .theme-swatch[data-theme="${id}"]`)[0];

/** 그 테마·화면에서 실제로 보이는 색들(역할 이름 → #hex) */
const colorsOf = (theme, mode) => {
  // 판 색 블록(:root { … })도 기본 규칙 뒤에 겹친다
  const base = merged([...rules(DEFAULT_ROOT), ...rules(":root")]);
  const light =
    mode === "light"
      ? merged([...rules(DEFAULT_LIGHT), ...rules(':root[data-scheme="light"]')])
      : /** @type {Record<string, string>} */ ({});
  const all = { ...base, ...light };
  if (theme !== "default") {
    const p = paletteRule(theme);
    for (const key of PALETTE_KEYS) all[`--${key}`] = p[`--${mode[0]}-${key}`];
  }
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k.slice(2), v]));
};

const rgb = hex => {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `불투명 6자리 색이어야 계산할 수 있다: ${hex}`);
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
};
const linear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = hex => {
  const [r, g, b] = rgb(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 대비 */
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** color-mix(in srgb, a p%, b) */
const mix = (a, b, p) =>
  "#" +
  rgb(a)
    .map((c, i) =>
      Math.round((c * p + rgb(b)[i] * (1 - p)) * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("");
/** CIE Lab 거리(CIE76): 두 바탕이 눈으로 갈리는가 */
const distance = (a, b) => {
  const lab = hex => {
    const [r, g, b2] = rgb(hex).map(linear);
    const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b2) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b2);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b2) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  return Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
};

/** 판 칸의 바탕들(css/tokens.css의 color-mix 비율) */
const cellsOf = c => ({
  plain: c.surface,
  peer: c["surface-2"],
  same: mix(c.accent, c.surface, 0.16),
  selected: mix(c.accent, c.surface, 0.3),
  multi: mix(c.accent, c.surface, 0.18),
});
/** 뜻이 있는 색: 숫자·힌트·가설·실수 */
const MEANING = ["accent", "accent-2", "hint-three", "hint-four", "hint-five", "cell-error", "cell-hypothesis"];

test("색: 테마는 바탕·경계·중성 글자색만 바꾼다(강조색·뜻이 있는 색은 그대로)", () => {
  for (const id of themed) {
    const keys = Object.keys(paletteRule(id)).sort();
    assert.deepEqual(keys, ["l", "d"].flatMap(m => PALETTE_KEYS.map(k => `--${m}-${k}`)).sort(), id);
  }
  const mapped = [...TOKENS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m =>
    /\[data-theme\](?!=)|:not\(\[data-theme="default"\]\)/.test(m[1])
  );
  assert.equal(mapped.length, 3, "다크 · 시스템 라이트 · 고른 라이트");
  for (const [, , body] of mapped)
    assert.deepEqual(
      Object.keys(declarations(body)).sort(),
      [...PALETTE_KEYS, "scrim", "scrim-soft"].map(k => `--${k}`).sort()
    );
  // 시스템이 라이트일 때와 "라이트"를 골랐을 때가 같다
  assert.deepEqual(declarations(mapped[1][2]), declarations(mapped[2][2]));
});

test("색: 테마 × 라이트·다크 — 본문·보조·흐린 글자는 모든 바탕에서 4.5:1 이상", () => {
  for (const theme of themed)
    for (const mode of ["light", "dark"]) {
      const c = colorsOf(theme, mode);
      for (const text of ["text", "text-dim", "text-faint"])
        for (const surface of SURFACES) {
          const value = contrast(c[text], c[surface]);
          assert.ok(value >= 4.5, `${theme} ${mode}: ${text} / ${surface} = ${value.toFixed(2)}`);
        }
    }
});

test("색: 뜻이 있는 색의 대비는 기본 바탕보다 나빠지지 않는다(4.5 이상이면 충분)", () => {
  /** 그 색이 놓이는 바탕에서의 가장 낮은 대비 */
  const worst = (c, name) => Math.min(...["bg", "surface", "surface-2"].map(s => contrast(c[name], c[s])));
  for (const mode of ["light", "dark"]) {
    const usual = colorsOf("default", mode);
    for (const theme of themed) {
      const c = colorsOf(theme, mode);
      for (const name of MEANING) {
        const floor = Math.min(4.5, worst(usual, name) - 0.15);
        assert.ok(
          worst(c, name) >= floor,
          `${theme} ${mode}: ${name} ${worst(c, name).toFixed(2)} < ${floor.toFixed(2)}`
        );
      }
      // 내 숫자는 고른 칸·같은 숫자 칸·같은 줄 칸 위에서도 읽힌다
      for (const [cell, background] of Object.entries(cellsOf(c))) {
        const value = contrast(c.accent, background);
        assert.ok(value >= 4.5, `${theme} ${mode}: accent / ${cell} = ${value.toFixed(2)}`);
        assert.ok(contrast(c.text, background) >= 4.5, `${theme} ${mode}: text / ${cell}`);
      }
    }
  }
});

test("색: 테마 × 라이트·다크 — 선택·같은 줄·같은 숫자·색칠 6색·선이 서로 갈린다", () => {
  for (const theme of THEMES.map(t => t.id))
    for (const mode of ["light", "dark"]) {
      const c = colorsOf(theme, mode);
      const cells = cellsOf(c);
      const at = `${theme} ${mode}`;
      // 기본 바탕의 라이트는 같은 줄과 같은 숫자가 색으로만(2 남짓) 갈린다. 새 테마는 더 벌린다
      assert.ok(distance(cells.peer, cells.same) >= (theme === "default" ? 2 : 4), `${at}: 같은 줄/같은 숫자`);
      assert.ok(distance(cells.plain, cells.peer) >= 4, `${at}: 빈 칸/같은 줄`);
      assert.ok(distance(cells.plain, cells.same) >= 8, `${at}: 빈 칸/같은 숫자`);
      assert.ok(distance(cells.selected, cells.same) >= 8, `${at}: 선택/같은 숫자`);
      assert.ok(distance(cells.selected, cells.peer) >= 10, `${at}: 선택/같은 줄`);
      const strength = parseFloat(c["mark-strength"]) / 100;
      const marks = [1, 2, 3, 4, 5, 6].map(n => mix(c[`mark-hue-${n}`], c.surface, strength));
      marks.forEach((mark, i) => {
        for (const [cell, background] of Object.entries({ plain: cells.plain, peer: cells.peer, sel: cells.selected }))
          assert.ok(distance(mark, background) >= 9, `${at}: 색칠 ${i + 1} / ${cell}`);
        for (let j = i + 1; j < marks.length; j++)
          assert.ok(distance(mark, marks[j]) >= 11, `${at}: 색칠 ${i + 1} / ${j + 1}`);
        assert.ok(contrast(c.text, mark) >= 4.5, `${at}: 색칠 ${i + 1} 위의 숫자`);
      });
      // 글자색으로 갈리는 것: 주어진 숫자 · 내 숫자 · 실수 · 가설, 힌트의 역할색
      const inks = ["text", "accent", "cell-error", "cell-hypothesis"];
      const roles = ["accent-2", "hint-three", "accent", "cell-error", "text-faint", "hint-five", "hint-four"];
      for (const set of [inks, roles])
        set.forEach((a, i) =>
          set.slice(i + 1).forEach(b => assert.ok(distance(c[a], c[b]) >= 20, `${at}: ${a} / ${b}`))
        );
      // 판의 선: 상자 선이 칸 선보다 또렷하고, 둘 다 기본 바탕만큼은 보인다
      const usual = colorsOf("default", mode);
      assert.ok(contrast(c.border, c.surface) >= contrast(usual.border, usual.surface) - 0.05, `${at}: 칸 선`);
      assert.ok(
        contrast(c["border-strong"], c.surface) >= contrast(usual["border-strong"], usual.surface) - 0.05,
        `${at}: 상자 선`
      );
    }
});

test("색: 테마끼리, 기본과도 바탕이 갈린다", () => {
  const ids = THEMES.map(t => t.id);
  for (const mode of ["light", "dark"])
    ids.forEach((a, i) =>
      ids.slice(i + 1).forEach(b => {
        const [x, y] = [colorsOf(a, mode), colorsOf(b, mode)];
        const gap = distance(x.bg, y.bg) + distance(x.surface, y.surface) + distance(x["surface-2"], y["surface-2"]);
        assert.ok(gap >= 8, `${mode}: ${a} / ${b} = ${gap.toFixed(1)}`);
      })
    );
});
