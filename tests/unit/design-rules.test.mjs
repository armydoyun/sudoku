// 디자인 원칙을 소스에서 직접 확인한다 — docs/DESIGN_SYSTEM.md
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ICONS } from "../../js/ui/icons.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const walk = dir =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(rel) : [rel];
  });

const SOURCES = [...walk("js"), ...walk("css"), "index.html"].filter(f => /\.(js|css|html)$/.test(f));

/** 주석을 지운 코드(주석 안의 설명용 기호는 허용) */
const stripComments = (file, text) => {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, "");
  if (file.endsWith(".html")) out = out.replace(/<!--[\s\S]*?-->/g, "");
  if (file.endsWith(".js")) out = out.replace(/(^|[^:"'])\/\/.*$/gm, "$1");
  return out;
};

// 이모지: 그림 문자 영역, 이모지 변형 선택자, 결합 문자, 국기 등
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{E0020}-\u{E007F}]|\u{FE0F}|\u{200D}/u;
// 아이콘처럼 쓰기 쉬운 글자 기호: 화살표, 도형, 체크·별, 곱셈·무한대
const SYMBOL_ICONS = /[←-⇿⌀-⏿■-◿✓-✘★☆×∞]/u;

const findAll = (text, re) =>
  text.split("\n").flatMap((line, i) => (re.test(line) ? [`${i + 1}: ${line.trim().slice(0, 80)}`] : []));

test("원칙 1: 소스 어디에도 이모지가 없다(주석 포함)", () => {
  const hits = SOURCES.flatMap(f => findAll(fs.readFileSync(path.join(ROOT, f), "utf8"), EMOJI).map(h => `${f}:${h}`));
  assert.deepEqual(hits, []);
});

test("원칙 1: 코드·문구에 글자 기호 아이콘(화살표·도형·체크·×·∞)이 없다 — 아이콘은 SVG로", () => {
  const hits = SOURCES.flatMap(f =>
    findAll(stripComments(f, fs.readFileSync(path.join(ROOT, f), "utf8")), SYMBOL_ICONS).map(h => `${f}:${h}`)
  );
  assert.deepEqual(hits, []);
});

test("HTML에서 쓰는 아이콘 이름은 모두 정의돼 있다", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const used = [...html.matchAll(/data-icon="([^"]+)"/g)].map(m => m[1]);
  assert.ok(used.length >= 5);
  for (const name of used) assert.ok(ICONS[name], name);
});

test("아이콘은 24 격자 안의 선 요소만 쓴다(채움 속성 없음)", () => {
  for (const [name, parts] of Object.entries(ICONS)) {
    assert.ok(parts.length > 0, name);
    for (const [tag, attrs] of parts) {
      assert.ok(["path", "circle", "rect", "line", "polyline"].includes(tag), `${name}: ${tag}`);
      assert.equal(attrs.fill, undefined, `${name}: fill 금지`);
      const nums =
        Object.values(attrs)
          .join(" ")
          .match(/-?\d*\.?\d+/g)
          ?.map(Number) ?? [];
      // 좌표가 격자를 벗어나지 않는다(상대 좌표 포함 대략 검사)
      for (const n of nums) assert.ok(Math.abs(n) <= 24, `${name}: ${n}`);
    }
  }
});

test("원칙 2: 흐름 안 요소를 hidden으로 끄지 않는다 — hidden은 겹쳐 뜨는 카드·결과 패널과 이어서 하기에만", () => {
  const allowed = new Set(["pauseCard", "resultCard", "cont"]);
  const hits = walk("js")
    .filter(f => f.endsWith(".js"))
    .flatMap(f =>
      [...stripComments(f, fs.readFileSync(path.join(ROOT, f), "utf8")).matchAll(/([\w$]+)\.hidden\s*=/g)]
        .map(m => m[1])
        .filter(name => !allowed.has(name))
        .map(name => `${f}: ${name}.hidden`)
    );
  assert.deepEqual(hits, []);
});

test("CSS 파일마다 중괄호 짝이 맞는다(하나라도 빠지면 그 뒤 규칙이 모두 무시된다)", () => {
  for (const file of fs.readdirSync(path.join(ROOT, "css"))) {
    const css = fs.readFileSync(path.join(ROOT, "css", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    for (const ch of css) {
      if (ch === "{") depth += 1;
      if (ch === "}") depth -= 1;
      assert.ok(depth >= 0, `${file}: 닫는 괄호가 더 많다`);
    }
    assert.equal(depth, 0, `${file}: 닫히지 않은 규칙이 있다`);
  }
});

// ---- 컴포넌트 약속(docs/DESIGN_SYSTEM.md "컴포넌트") ----

/** CSS 규칙 목록: { file, selector, props } (@media 안 규칙 포함) */
const cssRules = file => {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].replace(/@media[^{]*$/, "").trim();
    const props = m[2]
      .split(";")
      .map(d => d.split(":")[0].trim())
      .filter(Boolean);
    rules.push({ file, selector, props });
  }
  return rules;
};

/** 선택자 목록을 맨 바깥 쉼표로 나눈다(:is(a, b) 안의 쉼표는 그대로) */
const splitSelectors = selector => {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of selector) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  return [...out, cur.trim()].filter(Boolean);
};

/** 선택자의 마지막 덩어리(실제로 꾸미는 요소) */
const subject = sel => {
  let depth = 0;
  let last = 0;
  for (let i = 0; i < sel.length; i++) {
    if (sel[i] === "(") depth++;
    if (sel[i] === ")") depth--;
    if (depth === 0 && /[\s>+~]/.test(sel[i])) last = i + 1;
  }
  return sel.slice(last);
};

// 이 속성들은 버튼 면의 가운데 맞춤·크기를 정한다 → 화면 CSS에서는 --btn-*·--seg-* 변수로만 바꾼다
const LAYOUT_PROPS = new Set([
  "padding",
  "padding-top",
  "padding-bottom",
  "padding-left",
  "padding-right",
  "padding-block",
  "padding-inline",
  "padding-block-start",
  "padding-block-end",
  "height",
  "min-height",
  "max-height",
  "line-height",
  "display",
  "align-items",
  "justify-content",
  "gap",
  "font-size",
  "box-shadow",
  "transform",
]);

// 컨트롤(누르고 고르고 적는 것). 크기·여백·정렬은 css/controls.css에서만 정한다
const CONTROL = /\.(btn|select|select-option|text-input|switch|range|menu-row|tool-row|key-slot)(?![\w-])/;
const isSegmentItem = sel => /(segmented|choice)\b[^,]*>\s*button/.test(sel) && subject(sel) === "button";
// 컨트롤 자체에서 막는 것: 가운데 맞춤·크기·안쪽 배치
const CONTROL_PROPS = new Set([
  ...LAYOUT_PROPS,
  "grid-template-columns",
  "grid-template-rows",
  "grid-template-areas",
  "align-content",
  "border-width",
  "border-bottom-width",
]);
// 컨트롤 안쪽 요소(.btn-label, .menu-text 등)에서 막는 것: 줄 높이·자리 옮기기
const INNER_PROPS = new Set([
  "line-height",
  "padding",
  "padding-block",
  "padding-top",
  "padding-bottom",
  "height",
  "min-height",
  "margin",
  "margin-top",
  "margin-bottom",
  "margin-block",
  "align-self",
  "vertical-align",
  "position",
  "top",
  "bottom",
  "transform",
  "grid-row",
  "grid-column",
]);

test("컴포넌트: controls.css 밖의 CSS는 컨트롤의 여백·높이·정렬을 직접 덮어쓰지 않는다(--btn-* 같은 변수로)", () => {
  const bad = walk("css")
    .filter(f => f.endsWith(".css") && f !== "css/controls.css")
    .flatMap(cssRules)
    .flatMap(({ file, selector, props }) =>
      splitSelectors(selector).flatMap(sel => {
        const self = CONTROL.test(subject(sel)) || isSegmentItem(sel);
        const inner = !self && (CONTROL.test(sel) || /(segmented|choice)\b[^,]*>\s*button/.test(sel));
        const banned = self ? CONTROL_PROPS : inner ? INNER_PROPS : null;
        return banned ? props.filter(p => banned.has(p)).map(p => `${file}: ${sel} { ${p} }`) : [];
      })
    );
  assert.deepEqual(bad, []);
});

test("컴포넌트: index.html의 버튼은 [아이콘][.btn-label][.btn-meta][kbd] 구조만 쓴다(맨 글자 없음)", () => {
  const html = stripComments("index.html", fs.readFileSync(path.join(ROOT, "index.html"), "utf8"));
  const bad = [];
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    const cls = /class="([^"]*)"/.exec(m[1])?.[1].split(/\s+/) ?? [];
    if (!cls.includes("btn")) continue;
    const rest = m[2]
      .replace(/<kbd\b[^>]*>(?:<kbd\b[^>]*>[^<]*<\/kbd>|[^<])*<\/kbd>/g, "")
      .replace(/<span data-icon="[\w-]+"><\/span>/g, "")
      .replace(/<span class="btn-icon[^"]*">(?:<span data-icon="[\w-]+"><\/span>)?<\/span>/g, "")
      .replace(/<span class="btn-label[^"]*">[^<]*<\/span>/g, "")
      .replace(/<small\b[^>]*class="btn-meta"[^>]*><\/small>/g, "");
    if (rest.trim()) bad.push(`${/id="([^"]*)"/.exec(m[1])?.[1] ?? m[1].trim()}: ${rest.trim().slice(0, 60)}`);
  }
  assert.deepEqual(bad, []);
});

test("컴포넌트: 화면 코드는 버튼·입력을 직접 만들지 않는다 — js/ui/components.js를 쓴다", () => {
  // 모양이 따로 정해진 특수 버튼만 예외(스도쿠 판 칸, 키 설정 칸 — tetri-sharp와 같은 키 칸) — docs/DESIGN_SYSTEM.md "특수 버튼"
  const ALLOWED = new Set(["js/ui/game.js:cell", "js/ui/dialogs.js:key-slot"]);
  const bad = [];
  // 컴포넌트를 만드는 파일: components.js와 드롭다운(select.js)
  const SOURCES_OF_CONTROLS = new Set(["js/ui/components.js", "js/ui/select.js"]);
  for (const f of walk("js").filter(f => f.endsWith(".js") && !SOURCES_OF_CONTROLS.has(f))) {
    const text = stripComments(f, fs.readFileSync(path.join(ROOT, f), "utf8"));
    for (const m of text.matchAll(
      // 여러 줄에 걸친 el(\n "button", …)도 잡는다
      /\bel\(\s*"(button|input|select|textarea)"|createElement\(\s*"(button|input|select|textarea)"\s*\)/g
    )) {
      const near = text.slice(m.index, m.index + 400);
      const cls = /class(?:Name)?:?\s*=?\s*[`"]([\w-]+)/.exec(near)?.[1] ?? "?";
      if (!ALLOWED.has(`${f}:${cls}`)) bad.push(`${f}: ${m[0]} (${cls})`);
    }
  }
  assert.deepEqual(bad, []);
});

test("컴포넌트: 브라우저 확인창(window.confirm·alert·prompt)을 쓰지 않는다 — confirmButton·ask 대화상자로", () => {
  const uses = walk("js")
    .filter(f => f.endsWith(".js"))
    .flatMap(f =>
      findAll(stripComments(f, fs.readFileSync(path.join(ROOT, f), "utf8")), /window\.(confirm|alert|prompt)\(/).map(
        h => `${f}:${h}`
      )
    );
  assert.deepEqual(uses, []);
});

// ---- 정합성: components.js · docs/DESIGN_SYSTEM.md · AGENTS.md (UI-02) ----
const readRoot = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const COMPONENTS_SOURCE = readRoot("js/ui/components.js");
const EXPORTED_COMPONENTS = [
  ...COMPONENTS_SOURCE.matchAll(/^export const (\w+)/gm),
  ...[...COMPONENTS_SOURCE.matchAll(/^export \{([^}]*)\} from/gm)].flatMap(m =>
    m[1].split(",").map(n => [null, n.trim()])
  ),
].map(m => m[1]);

test("정합성: components.js가 내보내는 컴포넌트는 DESIGN_SYSTEM.md에 모두 적혀 있다", () => {
  assert.ok(EXPORTED_COMPONENTS.includes("button") && EXPORTED_COMPONENTS.length >= 10);
  const doc = readRoot("docs/DESIGN_SYSTEM.md");
  assert.deepEqual(
    EXPORTED_COMPONENTS.filter(name => !new RegExp(`\\b${name}\\b`).test(doc)),
    []
  );
});

test("정합성: AGENTS.md가 예로 든 import는 실제로 있고, 화면 조합 패턴 절로 이어진다", () => {
  const agents = readRoot("AGENTS.md");
  const named = /import \{([^}]*)\} from "\.\/components\.js"/
    .exec(agents)?.[1]
    .split(",")
    .map(s => s.trim());
  assert.ok(named && named.length >= 5);
  assert.deepEqual(
    named.filter(name => !EXPORTED_COMPONENTS.includes(name)),
    []
  );
  assert.match(agents, /화면 조합 패턴/);
  assert.match(readRoot("docs/DESIGN_SYSTEM.md"), /^### 화면 조합 패턴 \(P01–P08\)$/m);
});

test("정합성: 화면 조합 패턴 P01~P08은 모두 결정이 적혀 있고, 구현이라면 실제 코드가 있다", () => {
  const rows = [...readRoot("docs/DESIGN_SYSTEM.md").matchAll(/^\| (P0\d) \| ([^|]+) \| ([^|]+) \|(.*)$/gm)];
  assert.deepEqual(
    rows.map(m => m[1]),
    ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08"]
  );
  const decisions = ["조합", "로컬", "승격 예정", "보류", "기각", "구현"];
  for (const [, id, , decision, rest] of rows) {
    assert.ok(decisions.includes(decision.trim()), `${id}: ${decision.trim()}`);
    if (decision.trim() === "구현")
      assert.ok(
        EXPORTED_COMPONENTS.some(name => rest.includes(`\`${name}\``)),
        `${id}: 구현인데 components.js 코드가 없다`
      );
  }
});
