# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04E — 판 렌더링·컨트롤·풀이 도구 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04E) |
| Status | IN PROGRESS — E1(판 렌더링) 완료 · E2·E3 대기 |
| Branch | `ccr-05fe2b5b-f0tn9x` → `main` |
| Base SHA | `7e7403e` (main; 04D PR #115 병합 확인, 2026-12-08 11:38Z) |
| PR | Draft 하나를 계속 쓴다(번호는 GitHub가 권위). 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | E2 컨트롤 표현 → E3 풀이 도구. 04F·AICO-05·UI 개편은 시작하지 않는다 |

기준선(변경 전 `7e7403e`): unit 485 통과, browser 177 통과(전부 1회, browser 전체 3분 51초). 배포본 크기는 아래 검증에서 기록.

## 새 검증: 화면 동일성 (`browser/play-render`)

- 같은 판(번호 4242 보통)·설정·viewport에서 화면 DOM(`#stage` 전체 outerHTML + 포커스·알림·풀이 도구 창)의 SHA-256 앞 16자리를 시나리오마다 `tests/fixtures/play-render.golden.json`과 비교한다. 기대값은 **기준 `7e7403e`의 코드에서** 만들었다(리팩터링 전). 두 번 반복해 같은 값이 나옴을 확인했다.
- 시나리오(62개): 선택·정답/틀린 숫자·메모(명시 빈 메모 포함)·후보 채우기·다중 선택·색칠·같은 색 선택·후보 위치 보기(다중 강조·후보 칸 선택)·일시정지, 설정(자동 후보·숫자 우선·오답 표시·실수 제한·타이머 숨김·같은 숫자 강조 끔)과 터치 390×844, 직접 정한 메모·비운 메모·거짓 후보 저장 판, 풀이 도구 창(자동 후보 끄기·메모 모두 지우기), 힌트(다음 숫자 장면·다음 한 수 적용), 390×844·844×390 터치 입력·힌트.
- 표현을 일부러 바꿀 때만 다시 만든다: `UPDATE_GOLDEN=1 node --test tests/browser/play-render.test.mjs`. 어긋나면 스냅숏 원문을 임시 폴더에 적는다.

## E1 — 판 렌더링 (완료)

### 실제 결합(조사)

`render`(약 230줄)는 한 함수에서 (1) picker 닫기·갱신 (2) 상태 거두기(`nav.dropActiveDigit`·`nav.dropRemoveNotes`) (3) `card.place()`(도크 이동·측정) (4) 칸 81개의 메모·색·ARIA·클래스 (5) HUD (6) 판 클래스 (7) 컨트롤 상태(E2 대상) (8) `card.renderNav` (9) `viewSave.queue()`를 이었다. 상태를 바꾸는 것은 (1) (2) (9)뿐이고 (4)~(8)은 읽기와 DOM 쓰기다. 칸 모양의 계산(`notes`·`automatic`·`manual`·`gone`·라벨·클래스)은 `g`와 탐색 읽기 값에서만 정해지고 DOM을 읽지 않는다.

### 변경

- 새 모듈 `js/ui/play-board.js`(DOM 읽기 없음, 상태 없음; import: core/game `noteDigits`·core/sudoku `PEERS`·`puzzle-names`·`dom.el`):
  - 순수: `projectBoard(g, frame)` → 칸 81개의 `CellView`(숫자·색·메모 격자 마스크·취소선·라벨·`tabIndex`·클래스 11개), `boardHighlights`(숫자 보기·후보 위치 보기 강조 — 쉬는 조건은 부르는 쪽이 `quiet`로 넘김), `projectHud`, `boardClasses`, `candidateCells`(game.js 안에 있던 것).
  - DOM: `drawCell(cell, view)`(색 → 글 → 속성 → 클래스의 기존 순서), `notesGrid`(칸 안 3×3 메모 격자).
  - 표시 메모(`displayedNotes`)·앞 단계 취소선(`carriedEliminations`)·오류 칸(`errorCells`)·`noteView` 게이팅은 기존 함수가 계산해 `frame`으로 넘긴다 — 새 계산 규칙 없음. `frame`은 이 함수 하나가 읽는 값 11개의 타입(`BoardFrame`)이고 상태·getter·콜백 묶음이 아니다(흐린 칸 조회 `isGhosted`만 함수).
- `game.js` `render`: `syncPicker`(1) → `dropStaleView`(2) → `card.place()` → 판(`projectBoard`→`drawCell`)·HUD·판 클래스 → 컨트롤(E2 전까지 그대로) → `card.renderNav` → `viewSave.queue()`. 상태를 바꾸는 구간은 (1)(2)(9) 셋뿐으로 이름이 붙었다.

### 실행 순서 보존 근거

- 순서: picker 갱신/닫기 → 상태 정리 → layout(`card.place`) → 판/HUD → 컨트롤 → 힌트 nav → `queueViewSave` 그대로.
- `dropRemoveNotes`는 원래 컨트롤 구간 한가운데(`removeBtn` 직전)에 있었다. 지금은 2단계(상태 정리)로 올렸다. 근거: 그 사이에서 `nav.removeNotes`를 읽는 곳이 없다(읽는 곳: `removeBtn`의 `aria-pressed`와 `noteKeyState`(패드 키) — 모두 원래 위치보다 뒤, picker 갱신은 앞(둘 다 그대로)). 조건 `선택 2칸 이상 && 메모 모드`·`힌트 아님`은 render 중 바뀌지 않는다.
- 판 클래스(`is-note-mode`…`is-finished`) 토글이 컨트롤 구간 곳곳에서 HUD 바로 뒤 한 곳으로 모였다. 같은 요소의 클래스 토글끼리의 상대 순서는 같고(note → multi-selected → multi-mode → digit-focus → color → candidate-view → finished), render 안에서 레이아웃을 읽는 코드가 없어 결과가 같다.
- 투영을 칸마다 읽고 쓰던 것에서 81칸을 먼저 모두 계산한 뒤 쓰는 순서로 바꿨다. 계산이 읽는 `g`·nav·설정은 DOM 쓰기로 바뀌지 않는다.
- 동기 재진입 경로를 새로 만들지 않았다: `render`는 여전히 같은 호출자(입력·제스처·힌트·picker)에서 동기로 불리고, 새 모듈은 render·nav·세션을 부르지 않는다.

### 추출하지 않은 것(이유)

- `render` 자체와 컨트롤 구간 — E2에서 다룬다.
- `errorCells`·`shownNotes`·`carriedEliminations` 호출은 `game.js`에 남겼다: 설정·편집·힌트 세션 읽기가 섞여 있어 옮기면 그만큼을 넘겨야 한다.
- 칸 생성(`cell`, 디자인 규칙 단일 예외)·칸 리스너는 04D 결정 그대로.

### 시험(새)

- `unit/play-board` 8개 — 메모 종류 구분(직접 정한 메모·자동 후보·명시 빈 메모·자동 후보 끔), 거짓 후보·숫자 칸의 메모, 앞 단계 취소선(직접 정한 칸·보이던 메모만), peer·같은 숫자·기준 칸·다중 선택, 색·오류·숫자 보기·후보 위치 보기·흐린 칸·편집 중 숫자, roving tabindex(기준 칸·첫 칸·힌트 중), 읽기 값 무변경, 강조·HUD·판 클래스·`candidateCells`. 변이 확인(각각 실패, 되돌림): 힌트 중 tabindex 조건·peer·취소선의 직접 정한 칸 조건·"메모 비움"·다중 선택 기준 셀 조건.
- `browser/play-render` 7개(62 스냅숏). 변이 확인: `is-ghosted` 제거 → 1개 실패, `aria-selected` 제거 → 6개 실패(되돌림).

### E1 검증

- lint·typecheck·format:check 통과. unit 전체 493 통과(485 + 8).
- browser layout·play·convenience·progress·hint-scene·hint·play-render 100 통과(1회) — 3 viewport 판 좌표(≤1px)·버튼 가운데·가로 넘침(`layout`), 후보·메모·색·다중 선택·힌트 장면(`play`·`convenience`·`hint-scene`·`hint`), 맥락 저장(`progress`), 화면 동일성 62 스냅숏(`play-render`).
- 전체 browser·build·배포본 크기는 E3 끝(최종 HEAD)에서 한 번 기록한다.
