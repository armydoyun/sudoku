# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04A — 결과 카드와 풀이 시계 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04A) |
| Status | IN PROGRESS — CP1(A1·A2 추출) 코드 완료. 최종 HEAD 검증·CI는 아래 "검증"과 GitHub 확인 전까지 미검증 |
| Branch | `claude/youthful-planck-5dm616` → `main` |
| Base SHA | `5cec0c7` (main; 설계 PR #111·AICO-03E PR #110 병합 확인, 열린 PR 없음) |
| PR | Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | CP2 정식 검증·문서 마감 → 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). 04B 이후·UI 개편은 시작하지 않는다 |

기준선(변경 전 `5cec0c7`, `npm ci` 뒤, 별도 워크트리): unit 425 통과, browser 171 통과(전부 1회).

## CP1 — 추출함

- **A2 풀이 시계** → `js/ui/play-clock.js` `createPlayClock({ game, editing, timeEl, now? })`. `mountGame`의 `clock`·`ticker`·`elapsed`·`renderTime`·`bankTime`·`syncTicker`·`holdClock`·`releaseClock`·`stopClock`·`covered`가 옮겨졌다. 멈춘 이유·시각 계산은 기존 `js/app/clock.js`를 그대로 쓴다(다시 구현하지 않음).
  - 소유: ticker(250ms)와 "흐른 시간을 판의 `elapsed`에 모으는 일". 지금 판(`game`)·편집 여부는 `mountGame`이 갖고 읽기 조회 함수 둘만 건넨다(쓰기는 `game.elapsed += spent` 한 가지). 편집 판은 시간을 버린다.
  - 호출 위치 유지: `pause`(`hold("pause")`→저장→포커스→render)·`resume`·`visibilitychange`(`running`이면 `pause()` 뒤 `hold("hidden")`)·`prepare`/`edit`/`start`/`leave`의 `stop`·`release("pause")`·`release("idle")`·`persist`의 `bank`만(ticker 동기화 없음)·공개 `hold`/`release`의 중복 검사(`holds`)→시계→`render` 순서는 본문 그대로.
- **A1 결과 카드** → `js/ui/play-result.js` `createResultCard({ announce, hasGame, result })` → `run`·`showWin`·`showFail`, 그리고 `renderTechniques`. `resultBusy`·`lockResult`·`runResult`·`setNextLabel`·`renderResultExtras`와 `finish`/`fail`의 카드 글 채우기가 옮겨졌다.
  - 남긴 것(`game.js`): `finish`/`fail`의 Game 변경(`stop`·`finished`·`failed`·선택 해제·`restartGame`)·`onWin` await와 `game !== won` 검사·`onFail`·`saveGame`·`resultCard.hidden=false`·`render`·`announce`·`resultNext.focus()`, 결과 버튼(`result-home`·`result-next`) 리스너(마운트 때 한 번), `practiceOutcome`·`source`. 새 `WinResult` 형식은 `play-result.js` typedef로 옮기고 `onWin` 인자 형식이 이를 가리킨다(구조 동일).
  - 동작 보존 근거: `showWin`이 쓰는 값은 `finish`가 검사한 `won`이다(원래 `game`은 검사 뒤 같은 객체). "실수 횟수 보기"의 요약 갱신이 읽던 `game`은 카드가 보이는 동안 `won`과 같다(`start`·`prepare`·`edit`이 같은 동기 구간에서 카드를 숨긴다).
- 추출하지 않은 것: `practiceOutcome`·`checkPractice`(연습 진행 판정 — 04D 입력/연습 흐름과 함께 움직임), `finish`/`fail` 자체(Game 변경·저장·render 순서가 한 덩어리).

## 검증 (이 CP의 코드 HEAD)

(CP2에서 채운다)
