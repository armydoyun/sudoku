// 지도 문서(AICO-09 §6)가 가리키는 파일 경로와 시험 이름이 실제로 있는지 본다. 심볼과 설명의 내용은 보지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const MAPS = [
  "AGENTS.md",
  "docs/architecture/FEATURE_MAP.md",
  "docs/architecture/OVERVIEW.md",
  "docs/architecture/HTML_MAP.md",
  "docs/contracts/README.md",
];

test("지도 문서의 파일 경로와 `unit/`·`browser/` 시험 이름은 실제로 있다", () => {
  let checked = 0;
  for (const map of MAPS) {
    const text = readFileSync(new URL(map, root), "utf8");
    const paths = [...text.matchAll(/`((?:js|css|tests|tools|docs)\/[\w./-]+\.(?:js|mjs|css|md|json|html))`/g)].map(
      m => m[1]
    );
    const tests = [...text.matchAll(/`((?:unit|browser)\/[a-z0-9-]+)`/g)].map(m => `tests/${m[1]}.test.mjs`);
    for (const file of [...paths, ...tests]) {
      assert.ok(existsSync(new URL(file, root)), `${map}: ${file} 없음`);
      checked++;
    }
  }
  assert.ok(checked > 100, `확인한 경로가 ${checked}개뿐이다 — 문서 형식이 바뀌었는지 본다`);
});
