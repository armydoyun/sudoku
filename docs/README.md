# 문서 색인

**아래 문서를 모두 읽지 않는다.** 읽는 순서와 범위는 [AGENTS.md](../AGENTS.md) "문맥 탐색"이 정한다: AGENTS → 맡은 작업의 현재 상태 → [기능 지도](architecture/FEATURE_MAP.md)의 해당 행 → 관련 코드·시험, 근거가 있을 때만 계약·이력으로 넓힌다. 이 색인은 필요한 문서를 찾는 용도다. HISTORY 문서는 이유·결정의 근거가 필요할 때만, 해당 절만 읽는다(파일을 옮기지 않았다 — 기존 링크·시험이 가리킨다).

## 현행 (필요한 것만 찾아 읽는다)

| 문서 | 용도 |
| --- | --- |
| [../AGENTS.md](../AGENTS.md) | 공통 작업 규칙(단일 권위) |
| [architecture/OVERVIEW.md](architecture/OVERVIEW.md) · [architecture/FEATURE_MAP.md](architecture/FEATURE_MAP.md) | 구조·기능별 시작점·시험 |
| [contracts/README.md](contracts/README.md) | 핵심 계약의 위치 |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | UI 컴포넌트·조합 패턴(시험이 절 제목을 검사한다) |
| [SOLVING_TECHNIQUES.md](SOLVING_TECHNIQUES.md) | 해법·난이도·힌트 |
| [work/CURRENT.md](work/CURRENT.md) · [work/ROADMAP.md](work/ROADMAP.md) | 지금 하는 AICO 작업과 계획 |
| [GROWTH_BLUEPRINT.md](GROWTH_BLUEPRINT.md) | 성장 피드백·도전장·월간 도장·보상 테마 설계(구현 전) |

## 마무리한 별도 트랙: UI 개편 (UI-01~06)

[UI_ARCHITECTURE_BLUEPRINT.md](UI_ARCHITECTURE_BLUEPRINT.md)(설계) · [UI_ARCHITECTURE_HANDOFF.md](UI_ARCHITECTURE_HANDOFF.md)(진행·기준선, UI-06 PASS · 제한 수용) · [ui-baseline/](ui-baseline/). UI 작업은 이 문서들이 우선한다.

## 저장 안정화 (별도 트랙)

[SAVE_02_SINGLE_TAB_BLUEPRINT.md](SAVE_02_SINGLE_TAB_BLUEPRINT.md) — **현행(구현 병합)**: IndexedDB 전환 경로는 동결하고, 공개 localStorage 저장에서 한 번에 한 탭만 쓰게 한다. 아래 SAVE-01 문서는 이력이다.

[SAVE_01_BLUEPRINT.md](SAVE_01_BLUEPRINT.md) — 08A에서 확인한 다중 탭 저장 경쟁의 재현·프로토콜 선택·구현·검증 gate. AICO-08B 이전에 수행.

[SAVE_01_BASELINE.md](SAVE_01_BASELINE.md) — SAVE-01A 재현 기준선·후보 비교·장애표. C+D 조건부 선택.

[SAVE_01B1_RESULT.md](SAVE_01B1_RESULT.md) — B1 독립 IndexedDB 권위 엔진(제품 미연결)의 프로토콜·시험·비용과 B2 통합 계획·승인 질문.

[SAVE_01B2_BLUEPRINT.md](SAVE_01B2_BLUEPRINT.md) — B2A 제품 소비자 계약, B2B 전환·복구 경계, C 최종 검증 및 별도 활성화 승인. 개발 중 실제 사용자 권위 전환 금지.

[SAVE_01B2A_RESULT.md](SAVE_01B2A_RESULT.md) — 테스트 전용 IDB store와 제품 session·원문 보호·백업 연결, 회귀 시험 및 B2B 인수인계.

[SAVE_01_RESULT.md](SAVE_01_RESULT.md) — C0~C8 독립 검증, 원자료, 재현된 복귀 경합, 검증 PR·제품 활성화 판정.

## SAVE-01D4

[SAVE_01D4_DESIGN.md](SAVE_01D4_DESIGN.md) — 실제 제품 시작 조립·읽기 전용 보류·BFCache/다중 탭 경쟁·비공개 검증 산출물의 D4 설계. D3 병합 후, 실제 권위 활성화(E) 이전 단계.

[SAVE_01D4_RESIDUAL_RISK_PLAN.md](SAVE_01D4_RESIDUAL_RISK_PLAN.md) — R0 잔여 위험 결정안과 D4-5 독립 검증 기준(승인 대기).

[SAVE_01D4_D0_INVENTORY.md](SAVE_01D4_D0_INVENTORY.md) — D4-0 조사: main.js 시작 호출 그래프·저장 쓰기 inventory·Store 계약 비교·hold 차단·비공개 build entry 제안·초기화 원자성 시험 현황.

## AICO

[AICO_01_BLUEPRINT.md](AICO_01_BLUEPRINT.md) — AI 문맥·인수인계 개선 설계.
[AICO_02_BLUEPRINT.md](AICO_02_BLUEPRINT.md) — 기능별 browser 시험 구조·실행 효율 설계(`tests/browser/<기능>.test.mjs`, 지도: [FEATURE_MAP](architecture/FEATURE_MAP.md)).
[AICO_03_BLUEPRINT.md](AICO_03_BLUEPRINT.md) — `main.js` 책임·상태 소유권 분리 설계(03A~E 세션, 진행: [work/CURRENT.md](work/CURRENT.md)).
[AICO_03_RESULT.md](AICO_03_RESULT.md) — 03A~E 최종 결과: 이전·최종 파일 크기·상태 소유권·import 방향·탐색 경로 비교, 분리하지 않은 것, 알려진 위험.
[AICO_04_BLUEPRINT.md](AICO_04_BLUEPRINT.md) — `js/ui/game.js` 풀이 화면의 책임·상태 소유권 개선 설계(04A~F 세션, 진행: [work/CURRENT.md](work/CURRENT.md)).
[AICO_04_RESULT.md](AICO_04_RESULT.md) — 04A~F 최종 결과: `game.js`·새 `play-*.js` 12개의 크기·책임, 공개 API·상태 소유자, import graph, 생명주기 검토, 화면 스냅숏 비교 절차, 알려진 위험, UI-03~06 경계.
[AICO_05_BLUEPRINT.md](AICO_05_BLUEPRINT.md) — 힌트 설명 시스템의 해법별 응집과 출력 동등성 설계(05A~F 세션).
[AICO_05_CORPUS.md](AICO_05_CORPUS.md) — 힌트 설명 동등성 코퍼스·coverage·기준 출력(`fee5c03`) 고정·원문 비교 절차·변이 검출(05A).
[AICO_05_RESULT.md](AICO_05_RESULT.md) — 05A~F 최종 결과: 크기·공개 계약·import graph·기능별 탐색 파일, 동등성·민감도 사례와 검출/미검출 변이, 닿지 않는 갈래, 도구 안전장치·비용, 남은 위험.
[AICO_06_BLUEPRINT.md](AICO_06_BLUEPRINT.md) — HTML·CSS 책임 정리와 캐스케이드 동등성 설계(06A~D 세션).
[AICO_06_BASELINE.md](AICO_06_BASELINE.md) — 06A 기준선: 기준·측정 시점 CSS/HTML/배포본 크기·sha, 소스 서버 computed style 지문, 재현 명령(`tools/css-baseline.mjs`).
[AICO_06_RESULT.md](AICO_06_RESULT.md) — 06A~D 최종 결과: 기준/최종 CSS·HTML 크기·링크 순서, 원문·minify·배포본 동등성, 제품 JS·정적 DOM 불변, 브라우저 상태 비교, 기능별 탐색 범위, 시험·미검증 범위, UI-03~06 경계.
[AICO_07_BLUEPRINT.md](AICO_07_BLUEPRINT.md) — 모듈 계약·의존 방향 설계(07A 기준선 → 07B `fillDialog` 이동으로 순환 해소 → 07C 회귀 방지·최종 결과).
[AICO_07_BASELINE.md](AICO_07_BASELINE.md) — 07A 기준선: 실제 import 그래프(노드·종류별 간선·SCC·계층·진입점 도달)와 재현 명령(`tools/module-graph.mjs`), 순환·`fillDialog` 소비처·계층 예외·K1~K11 대조, 07B 검증 범위·실측(§12).
[AICO_07_RESULT.md](AICO_07_RESULT.md) — 07A~C 최종 결과: 기준/최종 그래프·계층·공개 API·전이 탐색 범위, 제품 코드량·배포본, 의존 계약 시험(`unit/module-contracts`)과 검출력, 시험 수·시간, 미검증·남은 위험, AICO-08 인계.
[AICO_08_BLUEPRINT.md](AICO_08_BLUEPRINT.md) — 선택적 코어 분리·시험 문맥 개선 설계(08A~C).
[AICO_08_BASELINE.md](AICO_08_BASELINE.md) — 08A 기준선: `core/game.js` 직접·전이 의존과 후보 투영 소비처 실측, 임시 이동판 실험(순수 소비처 3곳 전이 감소·진입점 +1파일·배포본 +31 B), 동작 보존 기준(K1~K8·K11 시험 지도·`tools/candidate-compare.mjs`·검출력), 저장 codec 분리 대안, 테스트 helper 조사, 08B/C 권장 범위·미검증.
[AICO_08_RESULT.md](AICO_08_RESULT.md) — 08A~C 최종 결과: `d7c0f99`↔`a7b6982` 그래프·전이 의존·배포본·동작 비교, 선택·기각, 시험 검출력, 문맥 추정의 한계, AICO-09 인계.
[AICO_09_BLUEPRINT.md](AICO_09_BLUEPRINT.md) — 실제 AI 토큰 측정 설계(지도 문서 유무 비교, 단계·비용 상한·판정 규칙).
[AICO_09_RESULT.md](AICO_09_RESULT.md) — 결과: 토큰 사용처, 지도 유무 30회 비교(지도의 비용 절감 증거 없음), 지도 경로 검사, 지도 축소 제안.
[architecture/CSS_MAP.md](architecture/CSS_MAP.md) — 기능별 CSS 탐색 지도(기능→구간→selector→소비 JS→시험, 후행 규칙).
[architecture/HTML_MAP.md](architecture/HTML_MAP.md) — 정적 `index.html` 탐색 지도(영역→id·class→소유 JS→CSS 구간→시험, dialog 15개·두 hint dock).

## HISTORY (완료된 UX 검수·구현 기록 — 필요할 때만 해당 절)

| 문서 | 성격 | 읽는 법 |
| --- | --- | --- |
| [UX_ROADMAP.md](UX_ROADMAP.md) | 개발 철학·UX 후속 순서(93줄) | 개발 철학 절만 현행 판단에 유용 |
| [UX_IMPLEMENTATION_BLUEPRINT.md](UX_IMPLEMENTATION_BLUEPRINT.md) | UX 구현 설계(859줄). 계약 본문의 원문 | 계약 색인이 가리키는 절만 |
| [UX_SESSION_PLAN.md](UX_SESSION_PLAN.md) | S01~S13 세션 계획·시작 프롬프트(407줄) | 새 UX 세션이 아니면 읽지 않는다 |
| [UX_SESSION_HANDOFF.md](UX_SESSION_HANDOFF.md) | 세션별 인수인계(1131줄, 최신이 위) | 계약 결정의 이유가 필요할 때 S번호 절만 |

이 파일들은 삭제·덮어쓰기 하지 않는다. 이동은 모든 참조(문서 링크·시험·도구 주석)를 검증한 뒤 별도 작업으로만 한다.
