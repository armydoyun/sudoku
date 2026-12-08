# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03D — 저장 세션 소유권 및 전환 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — D1(소유권)·D2(전환·완료 계약)·D3(다른 탭·백업·문서) 완료. 최종 HEAD CI는 GitHub 확인 전까지 미검증 |
| Branch | `claude/amazing-newton-55oa2h` → `main` |
| Base SHA | `f206b0e` (main; AICO-03C PR #108 병합 확인) |
| PR | Draft [PR #109](https://github.com/armydoyun/sudoku/pull/109) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). 03E는 그 뒤에만 |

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

## D3 — 다른 탭·백업·다시 열기

| 메서드 | 원래(main) | 화면 연결(main에 남김) |
| --- | --- | --- |
| `syncOtherTabs(view)` | `syncOtherTabs`·`readOtherTabs` | `tabView`: `playing: () => game.current`, `settingsChanged`(applyScheme·applyPad·game.refresh), `refreshed`(메뉴면 refreshHome, refreshCalendar). storage 이벤트 병합(`syncQueued`·setTimeout 0)과 focus·visibilitychange → `checkDay` 순서는 main 그대로 |
| `takeOver(wanted)` | `takeOver` | main `takeOver`가 부를 때의 generation을 잡아 넘기고, `mountSaveStatus`의 `onTakeOver`에 연결 |
| `overlayBackup(data)` | `exportBackup`의 overlay 콜백 | `exportBackup`: 게임 화면이면 `game.persist()` 뒤 `downloadBackup(store, session.overlayBackup)` |
| `leave()` | `reloadApp`의 `leaving = true` | `reloadApp`: `session.leave()` 뒤 `location.reload()` |

- 보존: 저널이 남아 있으면 전환 잠금 안에서(복구한 뒤) 읽는다, pending 키는 다시 읽지 않는다(이 탭의 값 우선), 화면의 판(`game.current`) 칸이 바뀌면 덮어쓰지 않고 충돌, 화면이 다른 판이면 현재 칸을 새로 읽는다(`game.current`와 `saved`를 같다고 가정하지 않는다), 같은 시도 중복 완료·백업 재생(처음 완료 시각), leaving 뒤 읽기·쓰기 없음.
- 시험 추가 `unit/session`(+5): 다른 탭 읽기(충돌·강제 인수·game.current≠현재 칸), 저널 잠금 안 읽기(가짜 Web Locks), 미저장 백업(현재·연습·설정·읽지 못한 현재 판), leave, pending 우선·손상 원문 보존.
- 문서: 기능 지도("게임 세션·완료"·"저장·다중 탭·복원"·"기록·보관·백업" 행), 계약 색인 K1·K5·K8에 `js/app/session.js`·`unit/session`.

## 최종 검증(로컬, D3 작업 트리)

- lint·typecheck·format 통과, unit 413 통과(기준 395 + completion 2 + session 16), build·build:pages 성공(447.1 KB).
- browser 전체 171 중 170 통과, 1 실패: `browser/learning` "퀴즈 재개(7-5)"의 414행 — 답한 직후 `page.reload()`가 비동기 퀴즈 저장(전환·Web Locks)보다 먼저 일어나 4번째 답이 남지 않았다(`.is-correct` 대기 시간 초과).
  - 원인 판단: 이 변경과 무관한 기존 시험 경합. 퀴즈 저장 경로(`saveQuiz` 본문·keepAsync·전환 수)는 그대로이고, **변경 없는 `origin/main`에서도 같은 행·같은 증상으로 재현**했다.
  - 재실행 결과(원인 해결이 아니다): `learning.test.mjs` 전체 HEAD 3회 중 1회·main 3회 중 0회 실패, 같은 시험 단독을 HEAD·main 동시에 10회씩(같은 부하) HEAD 0회·main 1회 실패. 합계 HEAD 1/13, main 1/13.
  - 같은 모양(저장 직후 읽기)의 시험은 [UI 인수인계](../UI_ARCHITECTURE_HANDOFF.md) "검사 결과"에서 UI-06 간헐 실패 점검 대상으로 남아 있다. 시험·타임아웃은 바꾸지 않았다.
- 판정은 최종 HEAD의 CI(all checks pass)로 한다.

## main에 남은 저장 접근(조사 결과와 근거)

main에는 세션 상태의 대입·Map/Set 변경이 없다(`saved`·`library`·`pendingPractice`·`records` 등 식별자 자체가 없다). 남은 `store` 사용과 이유:

- `createStore` 한 인스턴스·`previewRecovery`·남은 저널 쓰기: 초기화 순서의 권위(세션 생성보다 먼저여야 한다).
- `play`의 `store.status === "conflict"`·`store.conflictId`: 화면 결정(메뉴로·저장 상태 창 열기). store 자체 상태를 읽기만.
- `startPractice`·`startLesson`의 `store.read(key)`: 이어 할 판을 찾는 읽기 전용 조회(학습 흐름 — 03E 검토 대상).
- `favoritesNow`·`historyNow`·`setFavorite`·`removeFromHistory`: 세션 상태와 무관한 독립 전환(설계서 D2가 허용).
- `store.quarantined` 시작 알림, `mountSaveStatus({ store })`: 화면.

## 결과 요약

- 크기: `js/main.js` 1596 → 1126줄, `js/app/session.js` 656줄(머리·타입 56, 시작 읽기·상태 선언 49, 판 저장 56, 판을 여는 전환 120, 완료 65, 지우기·다시 시작·실패·고정 168, 다른 탭·백업·다시 열기 101, 읽기·반환 41 — 주석 포함). 한 책임(저장 세션)만 담고 화면·generation을 모른다.
- 의존 방향: main → app/session → app/{persistence, practice-slots(타입), completion(타입), backup, settings, attempt, links, daily-date, storage} · core. session을 import하는 것은 main뿐. 새 순환 없음(기존 `ui/components ↔ ui/dom`만, AICO-07 대상).
- 공개 API: 읽기 10개(`settings`·`records`·`course`·`skills`·`quiz`·`saved`·`archived`·`isArchived`·`findSaved`·`waitingPractice`), 작업 메서드 16개(D1~D3 표). 범용 setter·내부 Map 노출 없음.

## 남은 위험·미검증

- 전환 본문은 그대로 옮겼으므로 기존 동작(예: 전환이 쓴 뒤 `wanted()`가 false면 저장소에는 쓰였지만 projection은 갱신하지 않음)도 그대로다 — `unit/session` "생성 취소와 저장 전환의 경합"이 이 현행 동작을 고정한다. 바꿀지는 별도 결정.
- `normalizeRecords`는 0ms 일일 기록을 버린다(기존 정규화). 실제 플레이에서는 생기지 않는 값이라 시험은 저장된 원문으로 확인했다.
- 실제 브라우저 quota·Web Locks 경합은 `browser/storage`의 기존 시험 범위만큼만 확인했다(새 브라우저 시험은 추가하지 않음).

