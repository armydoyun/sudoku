# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04E — 판 렌더링·컨트롤·풀이 도구 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04E) |
| Status | IN PROGRESS — E1(판 렌더링)·E2(컨트롤 표현) 완료 · E3 대기 |
| Branch | `ccr-05fe2b5b-f0tn9x` → `main` |
| Base SHA | `7e7403e` (main; 04D PR #115 병합 확인, 2026-12-08 11:38Z) |
| PR | Draft [#116](https://github.com/armydoyun/sudoku/pull/116) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | E3 풀이 도구. 04F·AICO-05·UI 개편은 시작하지 않는다 |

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

## E2 — 컨트롤 표현 (완료)

### 실제 결합(조사)

컨트롤 구간(render 후반 약 110줄 + `renderDigits`·`renderKeys`)은 같은 판단 — 잠금(`locked`)·힌트 중·편집·색칠 모드·색 고르기 중·숫자 우선 "고르는 중"(`arming`)·여러 칸·후보 제거 연습·힌트 찾는 중 — 을 컨트롤마다 되풀이해 `disabled`·`aria-pressed`·`aria-label`·`title`에 쓰고 있었다. 컨트롤을 만들고 `onClick`으로 명령(`enterDigit`·`input`·`paint`·`selectUnit`·`doFill`·`hintForward`…)을 잇는 일은 이미 한 줄씩 기존 경로이고 입력 정책을 다시 구현한 곳은 없었다(04D의 `enterValue`·`armedEntry`). 단축키 키캡 채우기(`renderKeys`)는 키 배치가 바뀔 때만 도는 독립 DOM 작업이다.

### 변경

- 새 모듈 `js/ui/play-controls.js`(상태·콜백·명령 없음; import: core/game `COLORS`·`digitCells`, `keycap`, `play-board.candidateCells`, `dom.el`):
  - 순수 `controlsView(input)`: 읽기 값 22개(`ControlInput`) → 한 번에 정한 상태 — 숫자 현황 9칸(칸 수·이름·눌림·꺼짐; 후보 위치 보기면 보이는 칸 수), 후보 위치 도구(보임·꺼짐·다중 강조), 색 견본(이름·꺼짐, 고르는 중에는 칠한 색만), 패드 9키(이름·눌림·title·꺼짐; 메모 모드 키의 눌림·이름은 `noteKey(n)` — core `noteTargets` 결과를 부르는 쪽이 넘기고 메모 모드일 때만 호출), 되돌리기·다시 하기·지우기·힌트·다음 한 수·채우기·전체 채우기·일시정지·메모·행/열/상자/전체의 꺼짐, 모드 줄 글, 입력 숫자 안내. 같은 판단은 한 곳에서 한 번 정한다.
  - DOM `drawControls`(위쪽 절반: 모드·후보 도구·색/숫자 줄 자리·패드 머리)·`drawActions`(숫자 현황·패드·행동 버튼·색 견본): 요소마다 속성을 쓰는 순서를 원래 render와 같게 했다(속성이 생기는 순서까지 같아야 화면 스냅숏이 같다).
  - `createKeyGuide`(`renderKeys`를 옮김): 같은 keymap 객체면 아무것도 안 하는 cache·키 안내 줄·버튼 키캡. `render`는 원래 자리(색 견본 줄 다음, 지우기 줄 앞)에서 `drawControls`의 콜백으로 불린다.
- `game.js`: 컨트롤 생성·`onClick` 연결은 그대로. 요소 묶음 `controlRefs`(DOM 핸들 32개, 새 요소 없음)와 `keyGuide`를 컨트롤 생성 뒤에 만든다. `render`는 ≈230줄 → ≈95줄(읽기 → 판 → HUD → 컨트롤 상태 → DOM). `renderDigits`·`renderKeys` 삭제. `prepare`의 로딩 화면 초기화(`chip.disabled = true` 등)는 04F(수명) 범위라 그대로 두고 `keyGuide.render`만 부른다.

### 보존 근거

- 값 동치: 원래 `x.disabled = a; x.disabled ||= b` 사슬을 `a || b`로 풀었다(`hintBtn`·`stepBtn`·`fillAllBtn`·`fillBtn`·색 견본·`eraseKey`·`noteBtn`). `fillBtn`은 원래 `fillAllBtn.disabled`의 최종 값을 읽었으므로 같은 식(`fillAllOff`)을 쓴다.
- 읽기 시점: `nav.removeNotes`·`nav.multiCandidate`는 상태 정리(2단계) 뒤에 읽는다(원래도 뒤). `noteKeyState`는 DOM을 읽지 않고 메모 모드 `&&` 고르는 중 아님일 때만 부른다(원래 조건과 같음 — 단위 시험이 호출 횟수를 고정).
- 쓰기 순서: 위 요소별 순서 유지. 판을 가리는 `inert`·`aria-hidden`·`is-covered`(판 표현)는 원래 자리(키 안내 뒤·숫자 현황 앞)에서 `game.js`가 쓴다. 판 안 가림 상태는 `playClock.covered()`(시계)를 읽으므로 컨트롤 모듈이 알 필요가 없다.
- 새 동기 재진입 없음: 새 모듈은 render·명령·세션을 부르지 않는다(`noteKey`는 읽기 함수).
- 디자인 규칙: 컨트롤 생성은 `components.js` 그대로(`unit/design-rules` 통과, 허용 목록 불변).

### 추출하지 않은 것(이유)

- 컨트롤 **생성**과 명령 연결: 칸·세션·힌트 명령(`enterDigit`·`input`·`paint`·`selectUnit`·`setNoteMode`·`doUndo`·`pause`·…)을 모두 불러야 해, 옮기면 콜백 20개 이상(거대한 context)이 된다. UI-03 Workbench가 컨트롤 묶음의 배치·조합을 바꿀 자리라 지금 만들면 중복 작업이 된다 — 그래서 UI-03이 바꿀 DOM 구조는 건드리지 않고, 바뀌어도 그대로 쓸 "상태에서 눌림·꺼짐·이름이 어떻게 정해지는가"만 순수 함수로 모았다.
- `prepare`의 로딩 컨트롤 초기화: 04F.
- 판 가림(`inert`)·`is-covered`: 시계 `covered()`를 읽는 판 표현이라 render에 남겼다.

### 시험(새)

- `unit/play-controls` 7개: 숫자 모드(넣기 이름·눌림 없음·되돌리기/다시 하기) · 숫자 우선(고른 숫자 눌림·입력 숫자 안내·적용 버튼 조건·여러 칸/다중 선택 모드/힌트·잠금) · 메모 모드(`noteKey`는 메모 모드에서만 호출·눌림·title·메모 빼기는 여러 칸일 때만) · 색칠 모드(숫자 줄 감춤·색 6가지·같은 색 선택 중 칠한 색만 켬·편집 중 꺼짐) · 후보 위치 보기(칸 수·눌림·도구 보임·힌트 중 가림) · 잠금/힌트/편집/후보 제거 연습/찾는 중별 꺼진 컨트롤 목록 · 읽기 값 무변경. 변이 확인(각각 실패, 되돌림): 힌트 중 꺼짐 제거·색 고르기 조건·`fillAllOff` 제외·다중 선택 모드 조건·후보 칸 수·메모 모드 조건·`finding` 종류. 스냅숏 변이(`undo` 항상 켜짐) → 6개 실패.
- `browser/play-render` 7개(기준 `7e7403e`에서 만든 62 스냅숏)가 컨트롤 DOM 전체를 같게 고정한다.

### E2 검증

- lint·typecheck·format:check 통과. unit 전체 500 통과(493 + 7).
- browser layout·play·convenience·progress·hint-scene·hint·play-render·cycle·lifecycle 123 통과(1회).
