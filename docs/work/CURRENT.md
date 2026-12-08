# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05F 기록은 PR #124와 `a97e9c8`의 이 파일, 05E는 PR #123과 `96bee63`, 05D는 PR #122와 `96fed8a`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-06A — 기준선·스타일시트 로딩/빌드 계약 ([설계서](../AICO_06_BLUEPRINT.md) §4 06A) |
| Status | IN REVIEW(Draft) — A1~A3 완료, 로컬 정식 검증 통과, 최종 HEAD CI 확인 전 |
| Branch | `claude/awesome-heisenberg-w3dudg` → `main` |
| Base SHA | `3c0f116`(PR #125 설계 병합, 2026-12-08). AICO-06 기준 `a97e9c8`과 CSS·HTML·JS·tools·tests 동일 |
| PR | [#126](https://github.com/armydoyun/sudoku/pull/126) Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | 정식 검증(lint·typecheck·format·unit·browser·build) → 최종 HEAD CI → Draft 해제. 06B·UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #124(AICO-05F)·#125(AICO-06 설계) 모두 `merged`, `origin/main` = `3c0f116`, 열린 PR 0개(착수 시 `git fetch`·GitHub API). 05F의 CURRENT를 이 파일이 대체한다.
- 범위 밖: 제품 HTML·CSS·JS, `tools/build.mjs` 실행 로직, golden·기존 시험, 06B 이후.

## A1 — 기준선

- 상세 수치·재현: [AICO_06_BASELINE.md](../AICO_06_BASELINE.md). 새 도구 `tools/css-baseline.mjs`(링크 순서·파일별 sha·이은 원문·esbuild minify·단일 HTML/Pages 크기·sha·소스 서버 computed style/rect 지문 26개) + `tests/helpers/source-server.mjs`.
- 기준 `a97e9c8` 실제 워크트리 vs 측정 시점 main: **링크·CSS 파일·이은 원문(`75dd059b…`)·minify(`50c7767f…`, 68,960 B)·두 HTML·단일 HTML(469,304 B `ff495428…`)·Pages(469,360 B, sw `4fdd98125571`)·소스 서버 26개 상태 지문 모두 같다.** 같은 도구를 두 번 돌려 지문도 같다(결정성). `components`·`game` 링크 순서만 바꾸면 minify·배포본·지문이 모두 달라진다(민감도).
- 환경: Node v22.23.5, esbuild 0.24.2, Chromium 158.0.8127.88, Linux 6.18 4코어, DPR 1, viewport 5개×다크/라이트(+인쇄).
- 발견(고치지 않음): `hint-preview.html`은 탭 아이콘 링크가 없어 브라우저가 `/favicon.ico`를 요청해 404가 난다 — 제품 HTML 변경 금지라 도구·시험이 그것만 제외하고 기록한다.
- 도구 작성 중 알게 된 것: 브라우저가 돌려주는 사용자 정의 속성의 열거 순서는 실행마다 다르다 → 지문은 속성 이름을 정렬해 만든다.

## A2 — 시험(기존 시험 변경 0)

- `unit/stylesheet-links`(8개): index 링크 순서 명시, preview = print 뺀 같은 순서 + inline style이 뒤, `cssHrefs`가 놓치는 stylesheet 링크 0, 중복·존재·flat·모든 `css/*.css` 링크됨, `cssHrefs` 표기 계약, `@import`·외부 `url()` 금지, 빌드 `<style>` = 링크 순서로 이은 minify·한 개·첫 링크 자리, 파일별 첫 규칙 위치가 링크 순서. 변이(링크 순서 교체·`/>` 표기)로 4~5개가 실패함을 확인하고 되돌렸다.
- `browser/source-pages`(3개): 소스 서버에서 `index.html`(1280×800 마우스·390×844 터치)·`hint-preview.html`을 열어 문서의 시트 순서·각 시트 규칙 수(파일을 따로 파싱한 수와 같음)·`text/css` 200·토큰 적용·바깥 요청 0·콘솔 오류 0. 링크를 없는 파일로 바꾸면 실패함을 확인하고 되돌렸다.
- 제품 HTML/CSS/JS·`tools/build.mjs`·기존 시험·golden 변경 0.

## A3 — 지도·로드맵

- [architecture/CSS_MAP.md](../architecture/CSS_MAP.md): 적용 순서, 기능별(토큰·컨트롤·components·첫 화면·판·입력·결과·힌트·후행 반응형·인쇄) 구간·selector·소비 JS·시험, 같은 요소를 여러 곳이 만지는 곳. 구간 시작 줄 전부가 괄호 깊이 0(규칙 경계)임을 스캔으로 확인.
- ROADMAP: 05F 병합(PR #124)·06 설계 병합(PR #125)·06A 진행 반영. 05F 신규 CLI 시험의 코퍼스 반복 생성 비용은 AICO-09로 유지(구조 변경 필요 — [AICO_05_RESULT](../AICO_05_RESULT.md)). PR #124 본문의 "531"과 최종 "535"는 최종 보고(535)가 권위.

## 검증 기록

- HEAD = CP1 커밋(이후 문서만): lint(`--max-warnings=0`)·typecheck·format:check 통과. unit **543/543**(기존 535 + 신규 8, 3분 24초), browser **192/192**(기존 189 + 신규 3, 5분 15초 — `hint-scene`·`play-render`·`layout`·`pages`·`hint` 포함), `not ok` 0, skip 0. 두 시험을 동시에 돌려 벽시계는 비교하지 않는다. 각 1회 — 간헐 실패는 보지 못했다(해결됐다는 뜻은 아니다).
- build 469,304 B(450 KiB대, 한도 819,200 B 안)·build:pages 469,360 B, sw `4fdd98125571` — 기준과 같다. `git diff 3c0f116 -- css index.html hint-preview.html js tools/build.mjs`와 기존 `tests/` 변경 0, timeout·retry·skip·허용 목록 변경 0.
- 미검증: DPR 2·브라우저 배율·reduced motion·실제 PDF·호버/포커스/힌트 장면 상태의 computed style은 지문에 없다(기존 browser 시험이 맡음). 최종 HEAD CI는 PR #126.
