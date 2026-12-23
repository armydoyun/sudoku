// ESLint 설정 (flat config, ESLint 9)
// 실제 버그로 이어지는 규칙은 error, 정리 성격은 warn. `npm run lint`는 경고도 실패로 친다(--max-warnings=0).
import js from "@eslint/js";
import globals from "globals";

const rules = {
  "no-unused-vars": ["warn", { args: "after-used", argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
  "no-undef": "error",
  "no-self-compare": "error",
  "no-template-curly-in-string": "warn",
  eqeqeq: ["error", "smart"],
};

export default [
  { ignores: ["deploy/**", "deploy-pages/**", "node_modules/**", "test-results/**"] },
  { linterOptions: { reportUnusedDisableDirectives: "warn" } },
  js.configs.recommended,

  // 게임: 브라우저 ES 모듈
  {
    files: ["js/**/*.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: { ...globals.browser } },
    rules,
  },
  // 코어(퍼즐 생성·풀이·판정)는 DOM 없는 순수 JS: Node 테스트에서 그대로 돌고, 같은 시드면 같은 퍼즐이 나오도록.
  {
    files: ["js/core/**/*.js"],
    languageOptions: { globals: {} },
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "시드 PRNG(js/core/rng.js)를 쓴다." },
        { object: "Date", property: "now", message: "코어는 시간에 의존하지 않는다." },
      ],
    },
  },
  // 서비스 워커 원본: 빌드가 자리 표시를 채워 deploy-pages/sw.js로 낸다
  {
    files: ["tools/sw-template.js", "tools/sw-r3.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: { ...globals.serviceworker } },
    rules,
  },
  // 빌드 도구·테스트: Node ES 모듈
  {
    files: ["tools/**/*.mjs", "tests/**/*.mjs", "*.mjs"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: { ...globals.node } },
    rules,
  },
  // 브라우저 테스트·호환 시험(tests/compat, D4-4B)과 UI 기준선 측정(tools/ui-baseline.mjs)은 page.evaluate(() => …) 안에서 document 등 브라우저 전역을 쓴다.
  {
    files: ["tests/browser/**/*.mjs", "tests/compat/**/*.mjs", "tools/ui-baseline.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
