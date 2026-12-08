// 힌트 설명 출력 동등성(AICO-05A A2): 기준 SHA(fee5c03)의 코드로 만든 지문과 지금 출력이 사례·모드마다 같아야 한다.
// 코퍼스·직렬화 정책·차이 진단 절차는 docs/AICO_05_CORPUS.md. 기대값(tests/fixtures/hint-explanation.baseline.json)은 실패를 고치려고 다시 쓰지 않는다.
// 어긋나면: node tools/hint-explanation-baseline.mjs diff --base <기준 워크트리>/js/core/hint-explanation.js --only <사례 id>
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as api from "../../js/core/hint-explanation.js";
import { ALL_TECHNIQUES } from "../../js/core/logic/extended.js";
import { computePrints, explainMismatch } from "../helpers/hint-explanation-snapshot.mjs";
import { VARIANTS, computeVariantPrints } from "../helpers/hint-explanation-variants.mjs";

const baseline = JSON.parse(
  fs.readFileSync(new URL("../fixtures/hint-explanation.baseline.json", import.meta.url), "utf8")
);
const now = computePrints(api);
// 민감도 사례(AICO-05F): 기대값은 기준 SHA(fee5c03) 워크트리 코드로 만든 별도 파일. 기준 지문(baseline.json)은 바꾸지 않는다
const variantBaseline = JSON.parse(
  fs.readFileSync(new URL("../fixtures/hint-explanation.variants.json", import.meta.url), "utf8")
);

test("힌트 설명 기준: 코퍼스의 사례 목록·해법·종류가 기준과 같다(사라지거나 새로 생긴 사례 없음)", () => {
  assert.deepEqual(Object.keys(now.cases), Object.keys(baseline.cases));
  assert.equal(Object.keys(now.cases).length, baseline.meta.cases);
  for (const [id, print] of Object.entries(now.cases))
    assert.equal(print.split(" ").slice(0, 2).join(" "), baseline.cases[id].split(" ").slice(0, 2).join(" "), id);
});

test("힌트 설명 기준: 모든 사례의 explainStep·자세히·요약·기본값·그룹·참조 해석·참조 관계가 기준 출력과 같다", () => {
  const mismatches = Object.entries(now.cases)
    .filter(([id, print]) => baseline.cases[id] !== undefined && baseline.cases[id] !== print)
    .map(([id, print]) => explainMismatch(id, baseline.cases[id], print));
  assert.deepEqual(mismatches.slice(0, 30), [], `기준과 다른 사례 ${mismatches.length}개`);
});

test("힌트 설명 기준: 참조 해석 전용 사례(collectGroups·parseHintRefs)와 isExpertTechnique가 기준과 같다", () => {
  assert.deepEqual(now.refs, baseline.refs);
  assert.deepEqual(now.expert, baseline.isExpertTechnique);
});

test("힌트 설명 기준: 설명을 만들어도 입력(장면의 단계·후보, 판)은 바뀌지 않는다", () => {
  assert.deepEqual(now.changed, []);
});

test("힌트 설명 코퍼스: 등록된 모든 해법에 실제 판 사례가 있고, 합성 사례는 실제 사례로 세지 않는다", () => {
  const real = new Set(now.corpus.filter(item => item.kind === "real").map(item => item.technique));
  assert.deepEqual(
    ALL_TECHNIQUES.map(t => t.id).filter(id => !real.has(id)),
    []
  );
  for (const item of now.corpus.filter(c => c.kind !== "real"))
    assert.ok(item.id.startsWith(`${item.kind}/`), `${item.id}: 합성·시험 격자 사례는 id로 구분한다`);
});

test("힌트 설명 민감도 사례: 실제 사례를 한 가지씩 바꾼 합성 입력(방어 문장·guard 실패·fallback·분기 선택)의 출력이 기준 SHA 코드의 출력과 같다", () => {
  const variants = computeVariantPrints(api, now.corpus);
  assert.equal(Object.keys(variants.cases).length, VARIANTS.length);
  assert.deepEqual(Object.keys(variants.cases), Object.keys(variantBaseline.cases));
  assert.equal(variantBaseline.meta.baseline, baseline.meta.baseline);
  const mismatches = Object.entries(variants.cases)
    .filter(([id, print]) => variantBaseline.cases[id] !== print)
    .map(([id, print]) => explainMismatch(id, variantBaseline.cases[id], print));
  assert.deepEqual(mismatches, [], `기준과 다른 민감도 사례 ${mismatches.length}개`);
  assert.deepEqual(variants.changed, []);
  for (const id of Object.keys(variants.cases)) assert.ok(id.startsWith("synthetic/variant/"), id);
});

test("힌트 설명 내부 모듈 경계: js/core/explanation/은 공개 파일(hint-explanation.js)만 import하고, 내부 모듈은 공개 파일을 import하지 않는다", () => {
  const root = new URL("../../js/", import.meta.url);
  const walk = (/** @type {URL} */ dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
      return entry.isDirectory() ? walk(url) : entry.name.endsWith(".js") ? [url] : [];
    });
  const rel = (/** @type {URL} */ url) => url.pathname.slice(root.pathname.length);
  const importers = [];
  const back = [];
  for (const file of walk(root)) {
    const source = fs.readFileSync(file, "utf8");
    const specs = [...source.matchAll(/^\s*(?:import|export)\b[^;]*?from\s+"([^"]+)"/gm)].map(m => m[1]);
    const inside = rel(file).startsWith("core/explanation/");
    if (!inside && rel(file) !== "core/hint-explanation.js" && specs.some(spec => spec.includes("explanation/")))
      importers.push(rel(file));
    if (inside && specs.some(spec => spec.includes("hint-explanation"))) back.push(rel(file));
  }
  assert.deepEqual(importers, []);
  assert.deepEqual(back, []);
});
