# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 06D는 PR #129와 `31d888b`의 이 파일, 06C는 PR #128과 `c94efca`, 06B는 PR #127과 `3f760db`, 06A는 PR #126과 `b127138`, 05F는 PR #124와 `a97e9c8`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-07A — 실제 의존 그래프·계약 기준선 ([설계서](../AICO_07_BLUEPRINT.md) §4 07A). **제품 JS·CSS·HTML·빌드 로직은 바꾸지 않는다** |
| Status | IN PROGRESS — A1 분석기(`tools/module-graph.mjs`)·합성 fixture 시험 작성, A2·A3 조사·문서 전 |
| Branch | `ccr-d4894d75-jwxt6y` → `main` |
| Base SHA | `0e9c8aa`(PR #130 AICO-07 설계 병합). AICO-07 기준 SHA `0614e12`(PR #129 06D 병합) — 둘의 차이는 설계서 한 파일뿐 |
| PR | Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | A1 실측 → A2 대조 → A3 `docs/AICO_07_BASELINE.md`·ROADMAP → 정식 검증·최종 HEAD CI → Draft 해제. 07B·07C, AICO-08/09, UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #130(AICO-07 설계, `0e9c8aa`)과 PR #129(06D, `0614e12`)가 모두 `origin/main`에 병합돼 있다. 작업 브랜치는 `origin/main` 끝에서 시작했다.

## 체크포인트

| CP | 내용 | 상태 |
| --- | --- | --- |
| A1 | 분석기 `tools/module-graph.mjs`(AST·간선 종류 구분·SCC·계층·도달 범위·esbuild 교차 확인), `tests/unit/module-graph.test.mjs`(합성 fixture 11개) | 작성 — 실제 그래프 정리는 BASELINE에 |
| A2 | components/dom/select·`fillDialog` 소비처 전수·K1~K11 대조·계층 예외 | 대기 |
| A3 | `docs/AICO_07_BASELINE.md`, ROADMAP(06D 병합 반영), 07B 검증 범위 | 대기 |
