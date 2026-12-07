# AICO-01 — AI 문맥·인수인계 체계 개선

상태: PROPOSED (설계만 제출, 실행 전). 기준 main: `96bd57fc40284526fa0538c40062762a02b34c50` (PR #100). UI-01/02 완료, UI-03 대기. 작업 착수 시 최신 main과 미병합 PR을 확인한다. UI 개편 설계·진행 기록을 보존한다.

## 1. 목적과 범위

같은 제품 품질과 검증 수준에서 AI가 기능 하나를 이해·수정·검증하는 데 필요한 문맥을 줄인다. Claude Code와 Codex를 동일 브랜치에서 교체할 수 있게 한다. 모델별 세부 설정은 실행 시 결정하며 저장소 공통 규칙은 하나만 유지한다.

이번 단계는 문서와 작업 운영 규칙만 수정한다. JS/CSS/HTML, 데이터 포맷, 빌드, 의존성, 기존 테스트, UI 디자인/동작은 수정하지 않는다. 자동화 스크립트, 테스트 분리, 모듈 분리, RAG, 대규모 문서 재작성은 후속 단계다. 토큰 절감은 가설이며 측정 없이 절감률을 주장하지 않는다.

현재 위험: UX 설계·세션 이력과 현행 계약이 혼재하며 AGENTS의 검사 후 PR 규칙과 UI 설계 §13.2의 사용자 예외(커밋·Push·Draft PR 후 정식 검증)가 따로 존재한다. UI-02는 DESIGN_SYSTEM.md 및 AGENTS.md에 대한 정합성 테스트를 추가했다. 파일 이동만으로도 링크·테스트·후속 UI 작업이 깨질 수 있다.

## 2. 작업 순서와 체크포인트

각 체크포인트는 별도 커밋으로 만들고 같은 실행 브랜치에 Push한다. 이미 완료한 체크포인트는 재수행하지 않는다. 초기 설계 PR을 병합하고 최신 main에서 실행 브랜치를 만든다. 설계 PR과 구현 PR을 구분한다. 동일 파일을 수정하는 UI 작업과 동시 실행하지 않는다.

### CP0 — 기준선 확보 및 목록화

- 최신 main SHA, 열린 PR, 적용 규칙, 문서 목록/용량, 문서 링크·스크립트·테스트가 참조하는 경로를 확인한다. 관련 부분부터 읽고 필요할 때만 확장한다.
- 아래 세 과제를 읽기 전용 탐색으로 수행하는 기준선을 확보한다. A: 자동 후보 표시 동작과 검증 위치 찾기. B: 힌트 설명 장면/적용 계약과 검증 위치 찾기. C: 저장 실패·다중 탭 충돌의 계약과 검증 위치 찾기. 답변은 소유 파일, 핵심 함수/계약, 최소 관련 검사, 근거 위치로 제한한다.
- 가능한 경우 서로 독립적인 새 세션에서 동일 모델·추론 강도·프롬프트·권한·도구로 수행하고 파일 조회 횟수/읽은 바이트, 입력(캐시/비캐시 구분 가능 시), 출력/추론 토큰, 시간, 정확성을 기록한다. 도구별 토큰 정의 차이와 중복 조회를 표시한다. 실제 토큰 수치를 얻을 수 없다면 UNKNOWN으로 기록하고 파일 수·바이트를 대리 지표로 사용한다. 계측 불가를 이유로 구현을 막지 않되, 효과 검증은 미완료로 표시한다.
- 제품 변경 없음. 기준선 기록은 짧은 표로 남기고 원본 대형 로그를 커밋하지 않는다.

### CP1 — 탐색 지도와 현행 계약

권장 산출물(경로는 현행 참조를 보존하는 범위에서 조정 가능):
- `docs/architecture/OVERVIEW.md`: 계층·상태 소유권·진입점과 탐색 규칙, 의존성의 방향 및 예외. 100줄 내외.
- `docs/architecture/FEATURE_MAP.md`: 기능별 주 소유 파일·심볼·보조 파일(필요 시)·계약 위치·국소 테스트·통합 테스트. 현재 실제 경로만 기록하고 미래 파일 구조를 현행으로 표시하지 않는다.
- `docs/contracts/`: 기존 소스/문서에서 확인한 핵심 계약만 짧게 정리하거나 정확한 위치를 연결한다. 계약 중복이나 불확실한 규칙 창작 금지. 소스와 문서가 다르면 원인 및 불확실성을 표시한다. 작은 계약은 지도에 포함해도 된다.
- 기존 디자인·해법 문서는 단일 권위 문서로 유지한다. 특히 DESIGN_SYSTEM.md, SOLVING_TECHNIQUES.md, AGENTS.md의 검증 대상 경로·절 제목·import 예제를 보존한다. 현재 UI 설계서와 인수인계 파일 및 ui-baseline 상대 경로를 유지한다.
- 완료된 UX 기록은 색인에서 HISTORY/ARCHIVE로 분류한다. 실제 이동은 모든 참조 및 작업 흐름이 검증되는 경우에만 한다. 이동이 위험하거나 비용 대비 이득이 작으면 그대로 두고 읽기 정책으로 분리한다. 역사 기록을 덮어쓰거나 삭제하지 않는다.
- 아래 표의 시작점을 실제 코드 및 테스트 이름으로 확인·보완한다. 기능 지도는 모듈 전수 목록이 아니라 사용자가 요청하는 기능 단위의 진입점이다.

| 기능 | 우선 탐색 후보 | 우선 테스트 후보 (tests/unit 또는 tests/browser) |
| --- | --- | --- |
| 게임 세션·완료 | js/main.js, js/core/game.js, js/ui/game.js, js/core/ledger.js | unit/game, unit/ledger, browser/cycle |
| 선택·키보드·메모·후보 | js/ui/game.js, js/input/keymap.js, js/core/game.js, js/app/settings.js | unit/candidates, unit/game, unit/keymap, browser/convenience |
| 탐색 상태·Undo·체크포인트 | js/core/game.js, js/ui/game.js, js/main.js | unit/progress, unit/game, browser/progress |
| 힌트 및 설명 | js/core/hint.js, js/core/hint-explanation.js, js/core/logic/, js/ui/game.js | unit/hint, unit/logic, browser/build |
| 저장·다중 탭·복원 | js/app/store.js, js/app/storage.js, js/main.js, js/core/game.js | unit/store, unit/compat-v3, browser/storage |
| 퍼즐 생성·직접 입력·일일 | js/core/generator.js, js/core/custom.js, js/core/daily.js, js/app/generate-client.js | unit/generator, unit/custom, unit/daily, unit/generate-client, browser/build |
| 학습·코스·퀴즈·연습 | js/core/learning.js, js/core/course.js, js/core/quiz-session.js, js/core/practice.js | unit/course, unit/quiz-session, unit/practice, browser/learning |
| 기록·보관·백업 | js/core/records.js, js/core/library.js, js/core/backup.js, js/app/backup.js | unit/library, unit/backup, unit/ledger, browser/storage |
| UI·디자인·화면 전환 | index.html, css/, js/ui/components.js, js/main.js, docs/DESIGN_SYSTEM.md | unit/design-rules, browser/build, browser/pages |
| 배포 | tools/build.mjs, package.json | unit/build, browser/pages |

테스트候補는 실행 보장 목록이 아니다. 실제 테스트 내용과 파일 경로를 확인해 정확한 명령 및 필요하면 `--test-name-pattern`을 기록한다. 전체 검증은 그대로 유지한다. 검사 도구를 새로 만들거나 테스트 파일을 분리하는 일은 AICO-02 이후로 미룬다.

### CP2 — 공통 에이전트 규칙

- AGENTS.md가 공통 규칙의 단일 권위 문서다. 기존 오프라인·코어 순수성·디자인·테스트·PR 규칙을 보존하고 문맥 탐색 규칙을 간결하게 추가한다.
- CLAUDE.md는 Claude Code가 읽는 얇은 진입점으로 구성한다. 지원되는 `@AGENTS.md` import 사용 또는 명시적인 참조를 검증한다. 전체 규칙을 복제하지 않는다. 이미 자동 로드된 AGENTS를 반복해 읽지 않는다.
- 기본 탐색: AGENTS → 작업 설계/현재 상태(해당 작업만) → 기능 지도 해당 행 → 관련 함수·테스트 → 근거가 있을 때 호출자/계약/과거 이력. 저장소 전체 읽기·대형 로그 출력·불필요한 병렬 에이전트 탐색을 기본값으로 삼지 않는다. 생성 파일/잠금 파일은 변경에 필요할 때만 읽는다. 이 규칙은 필요한 검증을 생략하라는 뜻이 아니다.
- UI 설계 §13.2에 기록된 사용자 예외를 훼손하지 않는다. 일반 작업 규칙과 UI 전용 순서를 명확히 구분하고, AICO 실행은 커밋·Push·Draft PR 후 정식 검증 순서를 적용한다(본 설계의 운영 규칙). 상충하는 지시를 임의로 일반화하지 말고 차이를 명시한다. 최종 HEAD의 필수 검사 통과 후에만 Draft를 해제하며 자동 머지 금지. 기본 AGENTS의 다른 절차는 유지한다.
- AGENTS의 기존 디자인 검사와 예시를 보존한다. 파일 길이 목표는 기존 규칙을 제거할 이유가 아니다.

### CP3 — 재개 가능한 인수인계

- `docs/work/ROADMAP.md`: AICO-01~09 범위, 의존성, 상태를 간단히 기록한다. UI-03~06은 별도의 작업 트랙이며 현행 UI 설계/기준선이 우선한다.
- `docs/work/CURRENT.md`: 활성 AICO 작업 하나의 스냅숏(권장 100줄 이하). Task, Status, branch, base SHA, 최근 검증 대상 SHA, PR, 완료 CP, 다음 CP, 결정, 미완료, 검증 상태/실행 환경, blockers, 다음 행동. 이전 기록을 끝없이 누적하지 않는다. UI 인수인계는 기존 UI 문서에 유지한다.
- 체크포인트 커밋에 CURRENT를 같이 갱신하고 Push한다. 자기 커밋의 SHA를 같은 커밋에 기록할 수 없으므로 검증 대상 SHA 또는 직전 SHA를 표시하고 원격 HEAD는 git으로 확인한다. 변경·기록의 차이는 숨기지 않는다.
- 에이전트 교체 시 동일 브랜치의 원격 HEAD, git status/diff/log, CURRENT를 먼저 확인한다. 로컬 미푸시 변경이 있으면 보존 및 별도 전달이 필요함을 보고한다. reset/force push/임의 삭제 금지. 이미 완료된 CP의 구현·전체 검증을 반복하지 않는다. 불완전한 상태는 PARTIAL/BLOCKED로 표시한다.
- 완료 시 활성 상태를 DONE(또는 PARTIAL/BLOCKED)으로 갱신하고 검증 근거, 후속 작업을 남긴다. PR 이력은 GitHub로 충분하면 별도 장문 인수인계는 만들지 않는다.

### CP4 — 검증 및 효과 비교

- `git diff --name-status <base>...HEAD`로 문서만 변경됐는지 확인한다. 기존 파일 참조·링크·계약·기존 테스트 경로를 검증한다. 특히 DESIGN_SYSTEM.md와 AGENTS.md의 정합성 테스트를 실행한다.
- CP0과 같은 읽기 전용 과제를 동일 조건에서 재실행할 수 있다면 비교한다. 정확성 저하 없이 탐색 파일/바이트가 줄었는지 평가한다. 이전 세션에서 학습된 정보로 기준선과 비교 결과를 오염시키지 않는다. 실제 독립 세션을 생성할 수 없는 환경에서는 수동 탐색 결과로 명시하고 추후 독립 계측을 남긴다.
- 필수 검사: `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run test:unit`, `npm run test:browser`, `npm run build`. 최종 HEAD의 동일 검사는 CI 결과를 근거로 삼을 수 있다. 동일 HEAD가 아니면 통과로 표시하지 않는다. 성공한 전체 로그를 반복 출력하지 않는다. 검사를 약화·삭제하지 않는다.
- 구현 PR의 본문은 기존 템플릿을 따른다. 결과는 PASS/FAIL/NOT RUN을 구분하고, 미실행 사유·최종 HEAD·CI 결과·기준선 비교·남은 문제를 기록한다. 필수 검사 통과 후 Draft 해제, 자동 머지 금지.

## 3. 완료 조건

1. 제품 소스/테스트/빌드/의존성 변경 0개.
2. 기존 UI-01~02 결과 및 UI-03 진입 조건, UX 역사, 설계/연구 기록 보존.
3. 기능 지도에 존재하지 않는 경로 및 잘못된 테스트 명령 0개(검증 범위 명시).
4. AGENTS/CLAUDE 공통 규칙 중복 최소화 및 절차 충돌 명료화, 기존 설계/정합성 가드레일 유지.
5. CURRENT와 원격 브랜치로 재개 가능한 체크포인트 확보.
6. 최종 HEAD의 필수 검사 결과 기록 및 통과. 계측 불가 또는 절감 효과 미입증은 별도 표시한다. 품질을 낮춰 비용을 줄이는 것은 실패로 판단한다.
7. 다음 작업 AICO-02의 진입 여부를 조율자가 검토하기 전에는 제품 리팩토링을 시작하지 않는다.

## 4. 후속 계획 (별도 설계·PR)

| ID | 범위 | 선행/주의 |
| --- | --- | --- |
| AICO-02 | 기능별 테스트 실행·거대 browser/build 분리 | AICO-01 지도, 테스트 의미 보존 |
| AICO-03 | main.js 책임/상태 소유권 분리 | 저장·완료·탭 충돌 회귀 검증, 작은 CP |
| AICO-04 | ui/game.js 책임/상태 소유권 분리 | UI-03~06와 충돌 방지, 작은 CP |
| AICO-05 | 힌트 설명 해법별 분리 | 공개 API 및 설명 의미·연구 보존 |
| AICO-06 | HTML/CSS 책임 정리 | UI 작업 트랙과 중복 제거 |
| AICO-07 | 모듈 계약·순환 의존성 | 공용 디자인 시스템 보존 |
| AICO-08 | 선택적 코어 분리·테스트 헬퍼 | 효과가 입증되는 범위만 |
| AICO-09 | 지도/계층 자동 검사·비용 재측정 | 과도한 관리 도구 금지 |

순서는 기본 계획이며 UI 일정 및 실제 측정 결과에 따라 조율자가 조정한다. 파일 수·줄 수 자체를 성공 지표로 삼지 않는다.

## 5. 보고 양식

작업 ID/CP/상태 · 브랜치/PR/최종 HEAD · 완료/남음 · 변경 파일 · 검증 명령/결과/HEAD · 문맥 측정 전후 또는 UNKNOWN · 위험/차단 사항 · 다음 행동. 간결하게 작성하고 코드/문서 원문을 보고서에 복제하지 않는다.
