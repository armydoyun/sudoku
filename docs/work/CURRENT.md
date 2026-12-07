# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-01 — AI 문맥·인수인계 체계 개선 ([설계서](../AICO_01_BLUEPRINT.md)) |
| Status | PARTIAL — CP0~CP4 기록 완료, 최종 HEAD의 CI 확인 대기(효과 검증 미완료) |
| Branch | `refactor/aico-01` → `main` |
| Base SHA | `ccba8da` (main, PR #101 병합 = 설계서) |
| 최근 검증 대상 SHA | 없음 — 정식 검사 NOT RUN. 지도의 경로·심볼·테스트 파일 존재는 스크립트로 대조(PASS), 3개 단위 시험 명령 실행(PASS) |
| PR | [#102](https://github.com/armydoyun/sudoku/pull/102) (Draft) |
| 완료 CP | CP0~CP4 |
| 다음 CP | 없음. 최종 HEAD CI 성공 확인 → Draft 해제(자동 머지 금지) → 조율자가 AICO-02 진입 검토 |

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

## 결정·미완료·차단

- 결정: 서브에이전트를 쓰지 않는다(AGENTS 지시). 토큰 수치는 얻을 수 없으면 UNKNOWN으로 둔다.
- 결정(CP1): 파일 이동 없음 — HISTORY 분류는 `docs/README.md` 색인과 읽기 정책으로만 한다. 계약은 본문을 복제하지 않고 `docs/contracts/README.md`에서 원문 절로 연결한다. 지도에 줄 번호를 적지 않는다.
- 결정(CP2): `AGENTS.md`는 추가만(+19줄, 삭제 0). 일반 순서(검사→푸시→PR)와 UI·AICO의 Push·Draft 먼저 순서를 마지막 절에 구분해 적었다. `CLAUDE.md`는 `@AGENTS.md` import 한 줄 + 안내(Claude Code가 import를 지원한다는 것은 이 세션의 규칙 로드로 확인됨, 별도 실행 검증은 NOT RUN).
- 검증(CP2): `tests/unit/design-rules.test.mjs` 13/13 통과, prettier 통과 — 워킹트리 기준, 최종 HEAD 아님.
- 결정(CP3): 재개 절차 — 에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 로컬 미푸시 변경은 보존하고 따로 전달한다(reset·force push·임의 삭제 금지). 완료한 CP는 다시 하지 않는다. 막히면 PARTIAL/BLOCKED로 적는다.
## CP4 검증 (로컬, 푸시된 HEAD `f5b3eb5`에서 실행)

| 검사 | 결과 |
| --- | --- |
| `git diff --name-status ccba8da...f5b3eb5` | PASS — 변경은 `AGENTS.md`(M)와 신규 `CLAUDE.md`·`docs/**` 7개(A)뿐. 제품 JS/CSS/HTML·테스트·빌드·의존성 0 |
| 문서 상대 링크(`AGENTS.md`·`CLAUDE.md`·`docs/**/*.md`) | PASS — 깨진 링크 0 (임시 스크립트, 커밋 안 함) |
| 지도·개요·계약의 경로·`unit/`·`browser/` 파일·심볼 | PASS — 누락 0 (`replaceOnce` 한 건은 `.mjs`를 스크립트가 못 읽은 오탐, `tools/build.mjs`에서 직접 확인) |
| `eslint` · `tsc` · `prettier --check` · `npm run build` | PASS (종료 코드 0) |
| `npm run test:unit` | PASS 369/369 (`design-rules` 정합성 포함) |
| `npm run test:browser` | PASS 171/171 |
| CI (최종 HEAD) | 이 커밋 뒤 PR에서 확인 — 아래 "다음 행동" 참조. 확인 전에는 PASS로 쓰지 않는다 |

이 파일 갱신 커밋은 위 검증 이후의 문서 변경이므로, 최종 HEAD의 통과 근거는 CI다.

## 효과 비교 (미입증)

같은 세션에서 지도를 만든 뒤 A·B·C를 다시 풀 수는 있으나 지도 내용을 이미 알아 기준선이 오염되어 비교로 쓸 수 없다. 독립 새 세션(동일 모델·프롬프트·권한)은 이 환경에서 만들지 않았다(불필요한 서브에이전트 금지). 따라서 **토큰·시간 절감은 UNKNOWN, 효과 검증은 미완료**다.
측정 가능한 사실만: 새 탐색 진입 문서는 `AGENTS.md` 6.5KB + `FEATURE_MAP.md` 6.0KB(필요 시 `OVERVIEW.md` 3.8KB·`contracts/README.md` 3.7KB)이고, 과제별로 큰 소스(`js/ui/game.js` 125KB·`js/core/hint-explanation.js` 124KB·`js/main.js` 79KB)를 통째로 열지 않고 심볼로 좁힐 수 있다. 이것이 실제 절감인지는 후속 독립 계측이 필요하다.

## 결정·미완료·차단

- 결정(CP0): 서브에이전트를 쓰지 않는다. 토큰 수치는 얻을 수 없어 UNKNOWN.
- 결정(CP1): 파일 이동 없음 — HISTORY 분류는 `docs/README.md` 색인과 읽기 정책으로만. 계약은 복제하지 않고 원문 절로 연결. 지도에 줄 번호를 적지 않는다.
- 결정(CP2): `AGENTS.md`는 추가만(+19줄, 삭제 0). 일반 순서(검사→푸시→PR)와 UI·AICO의 Push·Draft 먼저 순서를 마지막 절에 구분했다. `CLAUDE.md`는 `@AGENTS.md` 한 줄 + 안내.
- 결정(CP3): 재개 — 에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 로컬 미푸시 변경은 보존·별도 전달, reset·force push·임의 삭제 금지, 완료한 CP는 반복하지 않는다.
- 미완료: 효과 비교(독립 계측), 최종 HEAD CI 확인.
- 차단: 없음.
- 다음 행동: 푸시 → 최종 HEAD CI 성공 확인 → PR 본문 갱신 → Draft 해제. 자동 머지하지 않는다. AICO-02는 시작하지 않는다.
