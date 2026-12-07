# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03B — 저장 읽기와 학습 슬롯 정책 분리 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — B1·B2 구현 완료, 문서 후속 반영. 최종 HEAD CI는 GitHub 확인 전까지 미검증 |
| Branch | `claude/sleepy-fermi-9rdish` → `main` |
| Base SHA | `36d758d` (main; AICO-03A PR #106 병합 확인) |
| PR | Draft [PR #107](https://github.com/armydoyun/sudoku/pull/107) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). 03C는 그 뒤 |

## B1 변경 요약 (저장 읽기)

- `js/app/persistence.js` 신설: `createPersistence({ store, onQuarantined })` → `{ protect, loadKept, readIn, restoreStored, finishedAttempts, parseLibrary }`, 순수 함수 `isFinished`·`libraryValue` 별도 export. store 한 인스턴스를 인자로 받고, DOM·UI를 import하지 않는다. 난이도 목록은 `core/difficulty.js` `LEVELS`(`ui/puzzle-names.js` `DIFFICULTY_ORDER`와 같은 값).
- 보호 알림: 이전 `protect`가 직접 부르던 `notice(...)`(메뉴 화면일 때만)는 main이 넘기는 `onQuarantined` 콜백이 맡는다. 알림 시점(전환이 끝난 뒤, `store.quarantined`일 때)은 그대로.
- 소유권: 저장값 읽기·원문 보존·보관함 codec의 정책 → persistence.js. `saved`/`library`/`pendingPractice` 같은 상태와 activate/finish 전환은 그대로 main(이번 세션에서 바꾸지 않음). main의 호출 순서(저널 복구 → settings/records → legacy → current/library → 읽지 못한 현재 판 보관 전환)는 그대로.
- 시험: `unit/persistence`(+9) 신설 — 손상 원문 보호·알림, `readIn` 막힘/unsafe, `preserve=false` 무부작용, keep 보존·끝낸 시도 제외, `libraryValue`.

## B2 변경 요약 (학습 슬롯)

- `js/app/practice-slots.js` 신설: `createPracticeSlots({ store })` → `{ originOf, setOrigin, practiced, lessonOf, slotKey, slotValue, keepSlotText, markPracticed }`, 순수 `practiceKey`·`tutorialKey`·`isPracticeMark` 별도 export. 본문은 main에서 그대로 옮겼다.
- `originOf` 소유권: main의 `WeakMap`(`originOf.get/set`) → 슬롯 모듈 클로저 안 `WeakMap`. 밖으로는 `originOf(g)`·`setOrigin(g, origin)`만 낸다(Map 자체는 노출하지 않는다). 판 객체가 키라 Game 동일성·복제 규칙은 그대로(`activatePractice`가 새 판에 출처를 옮겨 적는 코드는 main에 남음).
- 일반 연습 칸(`sudoku.practice.<해법>`)과 튜토리얼 단계 칸(`sudoku.tutorial.<단계>`)의 분리, `preserve=false`가 원문 보존 부수 효과를 내지 않는 조건(`markPracticed`·`keepSlotText` 호출 쪽 가드)은 그대로. activate/finish 전환 경계와 saved/library 소유권은 건드리지 않았다.
- 시험: `unit/practice-slots`(+8) 신설.

## 문서 후속 (03A)

ROADMAP(AICO-02 병합 PR #104·03A 병합 PR #106 반영), docs/README(AICO-03 설계서 링크), FEATURE_MAP(browser-lifecycle 뒤로가기 `browser/play`·시계 hold `browser/progress` 시험 연결, 저장·학습 행 갱신).

## 재개

에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존, reset·force push 금지, 끝낸 CP는 반복하지 않는다. AICO-03C 이후는 조율자 검토 전 시작하지 않는다.
