# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03D — 저장 세션 소유권 및 전환 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — D1(소유권)·D2(전환·완료 계약) 완료. D3 진행 전 |
| Branch | `claude/amazing-newton-55oa2h` → `main` |
| Base SHA | `f206b0e` (main; AICO-03C PR #108 병합 확인) |
| PR | Draft [PR #109](https://github.com/armydoyun/sudoku/pull/109) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | D2(전환·완료 계약과 03C 후속) → D3(다른 탭·백업 계약) → 문서 → 최종 HEAD CI → Draft 해제(자동 머지 금지). 03E는 시작하지 않는다 |

기준선(변경 전 `f206b0e`): unit 395 통과, browser 171 통과.

## D1 — 저장 세션 소유권

- `js/app/session.js` 신설: `createSession({ store, persistence, slots, completion })`. 저장 상태의 단일 소유자.
- 이전 → 이후 소유자(모두 main의 `let`·`Map`·`WeakSet` → session 클로저 안):
  - `saved`·`library`·`pendingPractice`·`storedAttempts`·`discarded`·`leaving` — 현재 칸·보관함·대기 판 projection
  - `settings`·`records`·`course`·`skills`·`quiz` — 저장소 값의 최신 projection(시작 시 읽기 포함)
  - `winEpoch`·`pendingFinishes`·`outcomeOf` — 완료 전환의 재시도·백업 재생에 쓰는 이 탭의 상태
  - main에 남은 것: `store`(createStore 한 인스턴스, 저널 복구 순서 그대로), `generation`·`making`(03E 대상), `courseStep`·`courseFree`·`lastWin`·`incoming` 등 화면 상태.
- 함께 옮긴 함수와 이유: 위 상태를 쓰는(대입·Map 변경) 함수가 main 곳곳(완료·삭제·다시 시작·실패·고정·다른 탭 읽기)에 흩어져 있어, setter 없이 소유권을 옮기려면 **쓰는 함수가 상태와 같은 커밋에 가야 한다**(중간 상태에 임시 setter를 두지 않으려고). 그래서 D1이 `persistGame`·`saveSlot`·`saveSettings`·`saveQuiz`와 함께 `activatePuzzle/Practice`·`finishGame`·`deleteSaved`·`restartPuzzle/Practice`·`failedAttempt`·`pinGame`·기록 초기화·`readOtherTabs`·`takeOver`·백업 overlay 본문도 옮겼다. 본문은 그대로(원본과 줄 단위 비교: 차이는 아래 연결 변경뿐).
- 연결 변경(동작 동일):
  - token: `token !== generation` → 호출자가 넘기는 `wanted()`(main이 `() => token === generation`로 만든다). 검사 위치·횟수(전환 안 1번, 끝난 뒤 1번) 그대로. takeOver는 부를 때의 generation을 잡는다(원래 기본 인자와 같다).
  - `DIFFICULTY_ORDER` → 같은 값인 `core/difficulty.js` `LEVELS`(`ui/puzzle-names.js`가 `DIFFICULTY_ORDER = LEVELS`).
  - `outcomeOf.set`(onWin) → `finishGame(g, stage, outcome)`의 첫 줄. 원래도 완료 계획보다 먼저였다.
  - readOtherTabs의 화면 부수 효과(applyScheme·applyPad·game.refresh, refreshHome·refreshCalendar)와 `game.current` → main이 만드는 `TabView` 콜백(같은 자리에서 부른다).
  - 시작 순서: 설정 → 기록 → `preserveLegacySaves` → 현재 칸 → 보관함 → 읽지 못한 현재 판 보관 전환 → 코스 → skills → 퀴즈(원래 순서). `createPracticeSlots`·`createCompletion`은 저장소에 손대지 않으므로 앞당겨 만든다. `applyScheme/applyPad/hydrateIcons`는 세션 생성 뒤(화면만).
- 공개 API(읽기): `settings()`·`records()`·`course()`·`skills()`·`quiz()`·`saved()`·`archived()`(복사 배열, 같은 Game 객체)·`isArchived(key)`·`findSaved(key)`·`waitingPractice(key)`. 쓰기는 작업 단위 메서드뿐(D2·D3 표).
- 시험 추가 `unit/session`(+4): 시작 projection(끝낸 시도·읽지 못한 현재 판 보관·복사 배열), 같은 Game 객체 소유와 quota 거절 뒤 다시 저장, 대기 연습 판(같은 객체·저장 뒤 빠짐), 설정의 마지막 값.
- 검증(D1 작업 트리): lint·typecheck·format 통과, unit 395(기존) 통과 + session 4 통과, browser 171 통과.

## D2 — 전환·생명주기 API와 03C 후속

작업 중심 공개 API(main은 이것만 부르고 상태를 직접 바꾸지 않는다):

| 메서드 | 원래(main) | 보존한 것 |
| --- | --- | --- |
| `activate(g, { wanted, force })` | `activatePuzzle(g, {force, token})`·`activatePractice(g, token, force)`(play·takeOver가 골라 불렀다) | `g.practice`로 같은 둘 중 하나를 부른다. 전환 안 최신 값 읽기, guard·충돌(markConflict), mustKeep·denied 분기, 메모리 fallback(`persistGame` 뒤 `saved` 반환), `store.drop` 시점 |
| `finishGame(g, stage, outcome)` | `finishGame(g, stage)` + onWin의 `outcomeOf.set` | `completedAt` 한 번, `pendingFinishes` 등록 → drop·대기 판·현재 칸 정리 → `keepAsync(finish:id)` → 성공 시 winEpoch·projection 갱신, 실패 시 fallback |
| `deleteSaved(g)` / `discard(g)` | `deleteSaved` / `discardToMenu`의 `discarded.add` | discard = 지운 뒤에만 표시. 메뉴 이동은 main |
| `keepCurrent(g)` | `archiveToMenu`의 `saved === g && saveSlot(g)` | `stampPlayed`·`game.persist()`·메뉴 이동은 main(같은 순서) |
| `restart(g)` | manage.restart의 `restartPractice/restartPuzzle` 분기 | 같은 Game 객체에 새 시도 ID, 기록 끊기와 새 판을 한 전환으로 |
| `failedAttempt(g)`·`pinGame(g, on)`·`resetRecords()` | 같은 이름·기록 창 초기화 콜백 | winEpoch 비교, 고정 되돌리기, 초기화 실패 시 projection 유지 |

- 03C 후속 1 — todayKey 평가 시점: `FinishFacts.today`를 `() => string`으로 바꾸고 `completion.planFinish`가 **scoreWin을 부르는 그 자리**에서 한 번 부른다(03C 이전 main의 `scoreWin` 안 `todayKey()`와 같은 위치: 시도·칸·보관함·기록·코스를 읽은 뒤, 이력 전). session은 `() => todayKey()`를 넘기므로 재시도(`keepAsync` 재실행)·백업 재생마다 새로 평가하고, `completedAt`은 `finishGame`이 처음 정한 값. fallback의 `todayKey()`는 그대로 fallback 시점.
- 03C 후속 2 — 같은 퍼즐 식별자(linkHash)·다른 attemptId의 현재 칸·보관함 판을 완료 계획이 지우지 않는다는 계약 시험.
- 시험 추가: `unit/completion`(+2) "같은 퍼즐이라도 시도 ID가 다른…", "오늘 날짜는 계획마다 한 번…"(읽기 순서와 재계획). 기존 completion 시험은 입력의 `today`만 함수로(단언 그대로). `unit/session`(+7): 막힌 저장소(denied)의 메모리 열기·quota에서 보관할 진행이 있으면 열지 않음, 생성 취소와 전환의 경합(전환 안·뒤 각 한 번 묻기), 완료 거절 → fallback·백업 재생(처음 완료 시각)·다시 저장 한 번, 두 탭 같은 시도 완료, 미뤄진 연속 끊기(winEpoch), 지우기·다시 시작(같은 객체·되살리지 않음), 자정을 넘긴 완료 재시도(가짜 시계: 날짜는 새로, 완료 시각은 처음).
- ROADMAP: 03C 병합(PR #108)·03D 진행(PR #109).
- 검증(D2 작업 트리): lint·typecheck·format 통과, unit 408 통과(395 + completion 2 + session 11), browser storage·cycle·lifecycle·progress·learning·learning-flows 76 통과.

