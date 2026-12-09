# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 07A는 PR #131과 `99f6b40`, 06D는 PR #129와 `31d888b`, 06C는 PR #128, 06B는 PR #127, 06A는 PR #126, 05F는 PR #124). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-07B — DOM 기초와 대화상자 조립의 순환 해소 ([설계서](../AICO_07_BLUEPRINT.md) §4 07B, [기준선](../AICO_07_BASELINE.md) §5~§10). 제품 JS는 `fillDialog` 이동과 import 수정만, CSS·HTML·게임 규칙은 바꾸지 않는다 |
| Status | IN PROGRESS — B1~B4 완료, 정식 검증 통과(아래), 최종 HEAD CI 확인 전 |
| Branch | `ccr-570d6f9e-dou0sn` → `main` |
| Base SHA | `99f6b40`(PR #131 07A 병합 확인). AICO-07 기준 SHA `0614e12` — 제품 파일은 글자까지 같다 |
| PR | Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | 전체 unit·browser·build 확인 → 최종 HEAD CI → Draft 해제(자동 머지 안 함). 07C·AICO-08/09·UI-03~06은 시작하지 않는다 |

## 조율자 결정(이번 세션)

- BASELINE D5(tetri-sharp `dom.js` 공유)는 해제됐다. 사용자가 Sudoku 디자인 시스템을 tetri-sharp에서 **독립**시키기로 했고 `fillDialog`의 내부 구조 이동을 승인했다. tetri-sharp 저장소는 바꾸지 않고, 파일 구조를 그쪽과 같게 둘 필요도 없다. 시각 표현·공용 컴포넌트·접근성·레이아웃 계약은 그대로다.
- **후속 예정**: 공식 디자인 독립 선언과 `AGENTS`·`DESIGN_SYSTEM`·`README`·UI 설계서의 호환 제약 문구 개정은 **AICO-08 설계 PR**에서 한다. 이번 PR은 그 정책 문구를 전면 개정하지 않는다.

## 체크포인트

| CP | 내용 | 상태 |
| --- | --- | --- |
| B1 | `fillDialog`+JSDoc(2,130 B 바이트 동일)을 `ui/dialog-layout.js`로 이동, `dom.js`의 `components` import 제거, 소비처 13파일·15호출 import만 수정(`dom.js` 재노출 없음) | 완료 |
| B2 | 기준/HEAD 그래프(순환 SCC 1→0, `dom.js` 전이 3→0, 116 노드·445 간선, components 전이 28→20, 계층 위반 0, esbuild 차이 0)·초기화(24순서×문서 유무, 리스너 1)·과소 보고 정정, `tests/unit/ui-module-init.test.mjs`(4개) | 완료 — [BASELINE §12](../AICO_07_BASELINE.md) |
| B3 | 43개 지문·원문 86개 차이 0, 15개 대화상자 덤프 36개 차이 0, 슬라이더 폭·드롭다운 `tests/browser/dialog-layout.test.mjs`(5개, 기준·HEAD 통과), 빌드 +86 B 원인 | 완료 — 같은 곳 §12.3·§12.4 |
| B4 | FEATURE_MAP·CSS_MAP·HTML_MAP·DESIGN_SYSTEM의 구현 경로(공유 정책 문구는 개정하지 않음), ROADMAP, BASELINE §12 | 완료 |

## 미검증·남은 것

- 최종 HEAD CI는 GitHub가 권위다. 이 기록 커밋은 문서만 바꾼다.
- 이월(07C): OVERVIEW `ui→app` 9건·`generate-client→workers/tasks` fallback 설명 정정, 분석기의 루트 상대 경로 해석·잘못된 HTML 진입점 누락·반복 AST 파싱, `--init-refs` 과소 보고.

## 검증 기록

코드 HEAD `cfed5aa`(이후는 문서만): `eslint --max-warnings=0`·`tsc`·`prettier --check` 통과, unit **562/562**(기존 558 + `ui-module-init` 4, 2분 20초), browser **197/197**(기존 192 + `dialog-layout` 5, 4분 45초), `^not ok`·skip 0. `build` 469,390 B `3929dda2…`(기준 469,304 B, +86 B), `build:pages` 469,446 B·sw `f0cdc3d1e3eb`(기준 `4fdd98125571`) — 모듈이 하나 늘어난 결과이고 CSS 68,960 B·정적 HTML은 불변, 819,200 B 미만. 각 1회. 그래프·초기화·동등성 실측은 [BASELINE §12](../AICO_07_BASELINE.md). 최종 HEAD CI는 GitHub가 권위.
