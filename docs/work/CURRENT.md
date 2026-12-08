# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 04F 기록은 PR #117과 `fee5c03`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05A — 기준선·참조 해석·공통 기반 ([설계서](../AICO_05_BLUEPRINT.md) §4 05A) |
| Status | IN PROGRESS — CP0~CP2 완료, 다음 CP3(A3) |
| Branch | `claude/adoring-meitner-vl1ie9` → `main` |
| Base SHA | 코드 기준 `fee5c03` (PR #117 병합 = AICO-04 완료). 착수 시 main `04a8a38`(PR #118 설계 병합, 문서만 — 코드는 `fee5c03`과 같다, `git diff fee5c03 04a8a38 --stat` = 설계서 1개) |
| PR | Draft(첫 푸시 뒤 생성, 같은 PR 유지). 상태·CI·머지의 권위는 GitHub |
| 다음 | CP1 A1 코퍼스 → CP2 A2 기준 출력 고정 → CP3 A3 refs·shared 이동 → CP4 지도·계약·전체 검증. 05B 이후·UI 개편은 시작하지 않는다 |

## CP0 — 기준·영향 범위

- 선행 확인: PR #117(AICO-04F) 병합 `fee5c03`, PR #118(AICO-05 설계) 병합 `04a8a38`. 열린 PR 없음(2026-12-08).
- 대상 `js/core/hint-explanation.js` 2,368줄. 공개 export 5개: `explainStep`·`explainStepForDetail`·`isExpertTechnique`·`collectGroups`·`parseHintRefs`.
  소비처(실행 import): `ui/play-hint-frames`(ForDetail), `ui/technique`·`ui/quiz`(explainStep), `ui/hint-scene`(collectGroups·parseHintRefs), `hint-preview/main`(ForDetail). 시험: `unit/practice`·`unit/logic`·`unit/hint`.
- 04F 후속(문서만): AICO_04_RESULT §4 import 설명에 `play-board` → `ui/puzzle-names`·`ui/dom` 반영. ROADMAP 04F 병합·AICO-05 설계 병합·05A 진행.
- 연구 자료: git tree에 별도 PS 연구 아카이브 없음(설계서 §1과 같음). 별도로 받은 연구 입력 없음 — 검증 대상 아님.

## CP1 — A1 코퍼스

- `tests/helpers/hint-explanation-corpus.mjs`: 사례 1,418(실제 1,411 · 시험 격자 1 · 합성 6) · 참조 해석 7. 원천·종류·뺀 범위·coverage 표·실제 사례 없는 갈래는 [AICO_05_CORPUS.md](../AICO_05_CORPUS.md) §1.
- 등록 50해법 모두 실제 사례 ≥5. 요약 guard 실패(→ SUMMARY) 갈래는 추가 550판에서도 실제 사례 0 — 미검증 갈래로 기록. 기준 코드 V8 coverage 줄 100%·분기 96.62%, 미실행 34범위 목록.

## CP2 — A2 기준 출력 고정

- 기대값 `tests/fixtures/hint-explanation.baseline.json`(248,175 B)은 `fee5c03` 워크트리 코드로 `write`. 시험 `unit/hint-explanation-equivalence` 5개(약 12~13초).
- 변이 12종: 11종은 처음부터 실패, M6(`이 칸` 우선순위)은 못 잡아 참조 사례를 더하고 기준 코드로 다시 만든 뒤 실패 확인. 전부 되돌림(결과 §2 표).
- 진단: `tools/hint-explanation-baseline.mjs diff --base <기준 워크트리 파일>`이 경로 단위 원문 차이를 낸다(실제 변이로 확인).
- unit 기준 `fee5c03` 510/510 86초 → 515/515 93초(같은 컨테이너 1회씩).
