# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 06D는 PR #129와 `31d888b`의 이 파일, 06C는 PR #128과 `c94efca`, 06B는 PR #127과 `3f760db`, 06A는 PR #126과 `b127138`, 05F는 PR #124와 `a97e9c8`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-07A — 실제 의존 그래프·계약 기준선 ([설계서](../AICO_07_BLUEPRINT.md) §4 07A). **제품 JS·CSS·HTML·빌드 로직은 바꾸지 않는다** |
| Status | IN PROGRESS — A1·A2·A3 완료(기준선 문서·ROADMAP), 정식 검증 통과, 최종 HEAD CI 확인 전 |
| Branch | `ccr-d4894d75-jwxt6y` → `main` |
| Base SHA | `0e9c8aa`(PR #130 AICO-07 설계 병합). AICO-07 기준 SHA `0614e12`(PR #129 06D 병합) — 둘의 차이는 설계서 한 파일뿐 |
| PR | Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | 최종 HEAD CI → Draft 해제(자동 머지 안 함). 07B·07C, AICO-08/09, UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #130(AICO-07 설계, `0e9c8aa`)과 PR #129(06D, `0614e12`)가 모두 `origin/main`에 병합돼 있다. 작업 브랜치는 `origin/main` 끝에서 시작했다.

## 체크포인트

| CP | 내용 | 상태 |
| --- | --- | --- |
| A1 | 분석기 `tools/module-graph.mjs`(AST·간선 종류 구분·SCC·계층·진입점 도달·esbuild 교차 확인·`--init-refs`), `tests/unit/module-graph.test.mjs`(12개) | 완료 — 실측: 115 노드·정적 431·SCC 113·순환 1(이전 보고와 같음, 두 과거 SHA에서도 재현) |
| A2 | components/dom/select 초기화(평가 시점 사용 0곳, 6가지 순서 통과)·`fillDialog` 15호출/13파일·이동 시뮬레이션(순환 1→0, 임시 복사본)·K1~K11·계층 예외 | 완료 — [BASELINE](../AICO_07_BASELINE.md) §5~§8 |
| A3 | `docs/AICO_07_BASELINE.md`, ROADMAP(06D 병합·07 진행), 07B 검증 범위(§10) | 완료 |

## 미해결(조율자 확인)

- **tetri-sharp `dom.js` 공유**: `DESIGN_SYSTEM.md:4`가 `dom.js`를 tetri-sharp에서 가져온 공유 파일로 적는다. `fillDialog`를 옮기면 두 저장소가 달라질 수 있는데 저장소 접근이 거부돼 확인하지 못했다(BASELINE D5·§9). 07B 착수 전에 정해야 한다.

## 검증 기록

코드 HEAD `4dbd623`(이후는 문서만): lint·typecheck·format:check 통과, unit **558/558**(기존 546 + 분석기 12, 2분 26초), browser **192/192**(4분 53초), `not ok`·skip 0. `build` 469,304 B `ff495428…`·`build:pages` 469,360 B·sw `4fdd98125571` — 기준과 같다(제품 무변경). 각 1회. 분석기 교차 확인·재현·변이 주입은 [BASELINE](../AICO_07_BASELINE.md) §4. 최종 HEAD CI는 GitHub가 권위.
