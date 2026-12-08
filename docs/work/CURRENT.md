# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 04F 기록은 PR #117과 `fee5c03`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05A — 기준선·참조 해석·공통 기반 ([설계서](../AICO_05_BLUEPRINT.md) §4 05A) |
| Status | IN REVIEW 준비 — CP0~CP4 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `claude/adoring-meitner-vl1ie9` → `main` |
| Base SHA | 코드 기준 `fee5c03` (PR #117 병합 = AICO-04 완료). 착수 시 main `04a8a38`(PR #118 설계 병합, 문서만 — 코드는 `fee5c03`과 같다, `git diff fee5c03 04a8a38 --stat` = 설계서 1개) |
| PR | Draft [#119](https://github.com/armydoyun/sudoku/pull/119) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 05B 이후·UI 개편은 시작하지 않는다 |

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

## CP3 — A3 참조 해석·공용 헬퍼 이동

- `js/core/explanation/refs.js`: `collectGroups`·`INLINE_REF`·`parseHintRefs`(+`HintTextPart` 타입). 공개 파일은 `export { collectGroups, parseHintRefs } from "./explanation/refs.js"` — 공개 경로·이름 그대로.
- `js/core/explanation/shared.js`: 여러 계열이 실제로 함께 쓰는 21개 — `frame` `house` `focus` `clue` `pattern` `commonHouse` `houseOf` `name` `join` `cellList` `unitList` `count`(+비공개 `COUNT`) `lineKind` `holders` `ro` `sortNum` `markList` `targetCells` `strongHouse` `strongReason`, 타입 `Explanation`·`Mark`(공개 파일은 typedef import).
- 옮기지 않음: `pastClues`(싱글 계열만 — 05B), `keyOf`·`uniqueBy`(결과 조립 `resultFrame`·`lessonBasis`만), `resultFrame`·`resultText`·`lessonOf`·`briefRule`·`explainStepForDetail`·해법 본문 전부.
- 옮긴 코드는 `fee5c03`과 글자 그대로(`export ` 접두어만, 스크립트로 확인). 순환 없음: 내부 두 파일은 `logic/grid.js`만 실행 import. 새 시험 1개(내부 경로를 공개 파일 밖에서 import 금지·내부가 공개 파일을 import 금지, 두 방향 변이로 실패 확인).
- 비교: `check` 1,418+7 같음, `diff --base fee5c03` 다른 사례 0. `hint-explanation.js` 2,368줄·124,152 B → 2,188줄·115,165 B, 새 파일 refs 134줄·shared 76줄. 배포본 468,281 → 468,333 B.
- 지도·계약: FEATURE_MAP 힌트 행, 계약 K4 행, OVERVIEW(의존 그림·큰 파일), docs/README(AICO_05 설계·코퍼스).

## CP4 — 최종 검증 (코드 HEAD `fddbde0` — 이후는 문서만)

- 같은 지정 시험을 기준 `fee5c03` 워크트리와 HEAD에서(같은 컨테이너, 4코어, 1회씩):
  unit `logic`·`hint`·`play-hint-frames`·`play-hint` 기준 56/56(15초) · HEAD 62/62(16초, 새 동등성 시험 6 포함) / browser `hint`·`hint-scene`·`play-render`·`learning`·`learning-flows` 기준 73/73(80초) · HEAD 73/73(78초).
- HEAD 전체: lint(`--max-warnings=0`)·typecheck·format:check 통과. unit **516/516**(89초, 기준 510 + 6). browser **189/189**(4분 15초). 간헐 실패 없음(해결됐다는 뜻은 아니다).
- build·build:pages: 배포본 **468,333 B**(pages 468,389 B), 기준 468,281 B(+52), 한도 819,200 B 안.
- 설명 출력: `check` 1,418사례+참조 7 기준과 같음, `diff --base fee5c03` 다른 사례 0.
- 미검증·남은 위험: V8 미실행 34범위(대부분 fallback)와 요약 guard 실패 갈래는 실제 사례가 없어 출력 비교로 지켜지지 않는다(코퍼스 문서 §1). CI 시간 +약 13초(새 시험 파일 하나, 병렬).
