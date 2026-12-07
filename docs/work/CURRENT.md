# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-01 — AI 문맥·인수인계 체계 개선 ([설계서](../AICO_01_BLUEPRINT.md)) |
| Status | IMPLEMENTED, 독립 검토 후속 수정 반영 중 — 효과 검증은 미완료(UNKNOWN) |
| Branch | `refactor/aico-01` → `main` |
| Base SHA | `ccba8da` (main, PR #101 병합 = 설계서) |
| 검증 대상 SHA | `583f4f8` — CI 전부 성공(lint·unit·browser·build·all checks pass), 이후 Draft 해제 |
| 현재 HEAD | `git rev-parse origin/refactor/aico-01`로 확인. `583f4f8` 이후 커밋은 문서만 바꾸며 그 커밋의 CI는 여기서 PASS로 쓰지 않는다 |
| PR | [#102](https://github.com/armydoyun/sudoku/pull/102) — Draft 여부·CI·머지 상태의 권위는 GitHub이고 이 파일은 스냅숏이다 |
| 완료 CP | CP0~CP4 |
| 다음 | 조율자 검토·머지 결정(자동 머지 금지). AICO-02는 그 뒤 별도 설계 |

## CP0 기준선 (측정 방식과 한계 포함)

범위: 열린 PR 0개(Base 시점 확인). 적용 규칙 = `AGENTS.md`(45줄). CLAUDE.md 없음. 문서를 직접 가리키는 검사는 `tests/unit/design-rules.test.mjs`(DESIGN_SYSTEM.md 절 제목·P01–P08 표, AGENTS.md import 예), `tests/browser/build.test.mjs`·`tests/unit/candidates.test.mjs`·`tools/ui-baseline.mjs`(주석 속 경로뿐, 읽지 않음).

문서 용량(줄): UX_SESSION_HANDOFF 1131 · UX_IMPLEMENTATION_BLUEPRINT 859 · UI_ARCHITECTURE_BLUEPRINT 590 · UX_SESSION_PLAN 407 · DESIGN_SYSTEM 348 · SOLVING_TECHNIQUES 254 · UI_ARCHITECTURE_HANDOFF 230 · UX_ROADMAP 93. 큰 소스(바이트): `js/core/hint-explanation.js` 124152 · `js/ui/game.js` 125463 · `js/main.js` 79068 · `js/core/game.js` 41321 · `js/app/store.js` 16866.

읽기 전용 과제 3개를 **수동으로, 같은 세션에서** 수행했다(독립 새 세션 아님 → 설계서의 후보 표를 이미 알고 있어 오염됨). 토큰·시간은 측정하지 못했다.

| 과제 | 소유 파일 · 핵심 | 최소 관련 검사 | 도구 호출 | 통째로 읽은 파일 | 토큰 |
| --- | --- | --- | --- | --- | --- |
| A 자동 후보 표시 | `js/core/game.js` `displayedNotes`(autoCandidates면 메모 없는 칸에 `legalCandidates`) · 보기 조립 `js/ui/game.js:206`(편집·일시정지·완료·힌트 장면에선 끔) · 설정 `js/app/settings.js` · 토글 `js/main.js:382` | `node --test --test-name-pattern="N06\|N09\|N12" tests/unit/candidates.test.mjs` (3/3 통과 확인) | 2 (grep·sed) | 0 | UNKNOWN |
| B 힌트 설명 장면 | `js/core/hint.js` `findHint`·`buildScenes` · `js/core/hint-explanation.js` `explainStep`·`explainStepForDetail` · 장면 UI `js/ui/hint-scene.js` · 적용 `js/core/game.js` `applyHintStep` | `node --test --test-name-pattern="Worker 힌트\|설명 레퍼런스" tests/unit/hint.test.mjs` (2/2 통과 확인) · 브라우저 `build.test.mjs` "힌트 장면 바"·"힌트 설명 설정" | 2 | 0 | UNKNOWN |
| C 저장 실패·다중 탭 | `js/app/store.js` `createStore`(clean·dirty·failed·conflict, guard, 저널, Web Locks) · `js/app/storage.js` · `js/main.js` "저장 상태(S04)" 구간(~1637)·`storage` 이벤트(~1739) | `node --test tests/unit/store.test.mjs` (12/12 통과 확인) · 브라우저 `storage.test.mjs` | 2 | 0 | UNKNOWN |

판단: 소스 전체를 읽지 않고도 grep으로 답할 수 있었지만, 그것은 심볼 이름을 이미 알아서다. 지도 없이 처음 오는 AI는 위 큰 파일 쪽으로 가기 쉽다 — 효과는 CP4에서 같은 과제로 다시 비교한다(독립 세션 가능 여부 포함).

## 검증 (CP4, 로컬 HEAD `f5b3eb5`; CI는 `583f4f8`)

| 검사 | 결과 |
| --- | --- |
| 변경 범위 `ccba8da...f5b3eb5` | PASS — `AGENTS.md`(M) + 신규 `CLAUDE.md`·`docs/**` 7개. 제품 JS/CSS/HTML·테스트·빌드·의존성 0 |
| 문서 링크·지도 경로/시험 파일/심볼 대조 | PASS — 깨짐·누락 0 (임시 스크립트, 미커밋) |
| eslint·tsc·prettier·build / unit 369 / browser 171 | PASS (로컬) |
| CI `583f4f8` | PASS — lint·unit·browser·build·all checks pass |

## 효과 비교 — UNKNOWN

기준선과 재측정 모두 같은 세션의 수동 탐색이라 지도 내용에 오염되어 비교할 수 없다. 토큰·시간 절감은 측정하지 못했고 주장하지 않는다. 독립 새 세션 계측은 **AICO-09**로 넘긴다. 대리 지표(사실만): 진입 문서 `AGENTS.md` 6.5KB + `FEATURE_MAP.md` 6.0KB로 큰 소스(`js/ui/game.js` 125KB 등)를 통째로 열지 않고 심볼로 좁힐 수 있다.

## 결정·미완료·차단

- 결정: 서브에이전트를 쓰지 않는다. 파일 이동 없음(HISTORY는 `docs/README.md` 색인·읽기 정책으로만). 계약은 복제하지 않고 원문 절로 연결. 지도에 줄 번호 없음.
- 결정: `AGENTS.md`는 추가만(+19줄). 일반 순서(검사→푸시→PR)와 UI·AICO의 푸시·Draft 먼저 순서를 구분해 적었다. `CLAUDE.md`는 `@AGENTS.md` 한 줄.
- 재개: 에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존·전달, reset·force push·임의 삭제 금지, 완료한 CP는 반복하지 않는다.
- 미완료: 효과 독립 계측(AICO-09). 차단: 없음.
