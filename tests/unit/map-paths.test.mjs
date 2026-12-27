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

// `·`로 이어 쓴 파일 이름(`js/app/writer.js`·`store.js`)은 두 지도 머리말의 규칙대로 같은 줄의 바로 앞 경로 폴더에서 찾는다.
const SHORT_NAME_MAPS = ["docs/architecture/FEATURE_MAP.md", "docs/contracts/README.md"];

test("지도에서 `·`로 이어 쓴 파일 이름은 바로 앞 경로의 폴더에 있다", () => {
  let checked = 0;
  for (const map of SHORT_NAME_MAPS) {
    for (const line of readFileSync(new URL(map, root), "utf8").split("\n")) {
      let folder = "";
      for (const [, joined, name] of line.matchAll(/(·?)`([^`]+)`/g)) {
        if (/^(?:js|css|tests|tools|docs)\//.test(name)) folder = name.slice(0, name.lastIndexOf("/") + 1);
        else if (joined && /^[\w.-]+\.(?:js|mjs|css|md|json|html)$/.test(name)) {
          assert.ok(folder, `${map}: ${name} 앞에 경로가 없음`);
          assert.ok(existsSync(new URL(folder + name, root)), `${map}: ${folder}${name} 없음`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 60, `확인한 줄인 이름이 ${checked}개뿐이다 — 문서 형식이 바뀌었는지 본다`);
});
