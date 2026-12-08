# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04E — 판 렌더링·컨트롤·풀이 도구 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04E) |
| Status | IN REVIEW 준비 — E1·E2·E3 구현 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `ccr-05fe2b5b-f0tn9x` → `main` |
| Base SHA | `7e7403e` (main; 04D PR #115 병합 확인, 2026-12-08 11:38Z) |
| PR | Draft [#116](https://github.com/armydoyun/sudoku/pull/116) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 04F·AICO-05·UI 개편은 시작하지 않는다 |

기준선(변경 전 `7e7403e`): unit 485 통과, browser 177 통과(전부 1회, browser 전체 3분 51초). 배포본 크기는 아래 검증에서 기록.

## 새 검증: 화면 동일성 (`browser/play-render`)

- 같은 판(번호 4242 보통)·설정·viewport에서 화면 DOM(`#stage` 전체 outerHTML + 포커스·알림·풀이 도구 창)의 SHA-256 앞 16자리를 시나리오마다 `tests/fixtures/play-render.golden.json`과 비교한다. 기대값은 **기준 `7e7403e`의 코드에서** 만들었다(리팩터링 전). 두 번 반복해 같은 값이 나옴을 확인했다.
- 시나리오(86개 = 판·설정·힌트 62 + 풀이 도구 24): 선택·정답/틀린 숫자·메모(명시 빈 메모 포함)·후보 채우기·다중 선택·색칠·같은 색 선택·후보 위치 보기(다중 강조·후보 칸 선택)·일시정지, 설정(자동 후보·숫자 우선·오답 표시·실수 제한·타이머 숨김·같은 숫자 강조 끔)과 터치 390×844, 직접 정한 메모·비운 메모·거짓 후보 저장 판, 풀이 도구 창(자동 후보 끄기·메모 모두 지우기), 힌트(다음 숫자 장면·다음 한 수 적용), 390×844·844×390 터치 입력·힌트. E3 전에 풀이 도구 명령(후보 다시 계산·메모 해제·선택/전체 채우기·체크포인트 저장/교체 확인/돌아가기·색칠/메모 모두 지우기·복사 성공/막힘·처음부터 확인·즐겨찾기·보관 실패·연습의 도구 창)을 추가해 같은 방식으로 기대값을 만들었다.
- **기준 코드에서 같은 값**: 이 시험 파일과 기대값(86개)을 기준 `7e7403e` 워크트리에 그대로 복사해 돌리면 12개 시험 모두 통과한다(리팩터링 전 화면과 E1·E2·E3 후 화면이 같다는 직접 증거).
- 표현을 일부러 바꿀 때만 다시 만든다: `UPDATE_GOLDEN=1 node --test tests/browser/play-render.test.mjs`. 어긋나면 스냅숏 원문을 임시 폴더에 적는다.

## E1 — 판 렌더링 (완료)

### 실제 결합(조사)

`render`(171줄 + `renderDigits`·`renderKeys` 약 60줄)는 한 함수에서 (1) picker 닫기·갱신 (2) 상태 거두기(`nav.dropActiveDigit`·`nav.dropRemoveNotes`) (3) `card.place()`(도크 이동·측정) (4) 칸 81개의 메모·색·ARIA·클래스 (5) HUD (6) 판 클래스 (7) 컨트롤 상태(E2 대상) (8) `card.renderNav` (9) `viewSave.queue()`를 이었다. 상태를 바꾸는 것은 (1) (2) (9)뿐이고 (4)~(8)은 읽기와 DOM 쓰기다. 칸 모양의 계산(`notes`·`automatic`·`manual`·`gone`·라벨·클래스)은 `g`와 탐색 읽기 값에서만 정해지고 DOM을 읽지 않는다.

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
- `game.js`: 컨트롤 생성·`onClick` 연결은 그대로. 요소 묶음 `controlRefs`(DOM 핸들 32개, 새 요소 없음)와 `keyGuide`를 컨트롤 생성 뒤에 만든다. `render`는 171줄 → 95줄(읽기 → 판 → HUD → 컨트롤 상태 → DOM), `renderDigits`·`renderKeys` 삭제(약 60줄이 새 모듈로). `prepare`의 로딩 화면 초기화(`chip.disabled = true` 등)는 04F(수명) 범위라 그대로 두고 `keyGuide.render`만 부른다.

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

## E3 — 풀이 도구 (완료)

### 실제 결합(조사)

`openTools`(277줄)는 (a) 조건 검사(판 있음·편집·일시정지·결과·힌트 중이면 열지 않음) (b) 열 때의 읽기 값(선택 칸 `targets`·`g.checkpoint`·메모/색 유무·연습 여부·즐겨찾기) (c) 창 조립(구역·제목·설명 글·버튼 배치·confirmButton·복사 글 칸) (d) 버튼마다의 **명령 실행**(`dialog.close()` → core 변경 → `saveGame` → `clearHint(글)` → `render`, 관리 명령은 `await manage.*` 뒤 `api.start`/`fail`)이 한 클로저에 섞여 있었다. 명령 실행은 열 때 잡은 판 `g`에 대해서만 한다. 시계: `play-tools` 창은 `SOLVING_DIALOGS`라 hold되지 않는다(`browser-lifecycle`, 이번에 건드리지 않음).

### 변경

- 새 모듈 `js/ui/play-tools.js` `createToolCommands({ g, close, save, say, render, announce, fill, autoCandidates, setAutoCandidates, copy, practicing, begin, manage, setFavorite })`(상태·화면 읽기 없음; import: core/game의 변경 함수만): 명령 14개 — `fill`·`automatic`·`recalculate`·`release`·`checkpoint`·`restore`·`clearColors`·`clearNotes`·`copy`·`restart`·`other`·`archive`·`discard`·`favorite`. 콜백은 모두 한 가지 일(저장 `saveGame`·안내 `clearHint`·`render`·`announce`·후보 채우기 `doFill`·설정 바꾸기·클립보드·새 시도 시작·`manage.*`·즐겨찾기 저장)이다. 모든 main/game 상태를 받는 controller가 아니다.
- `game.js` `openTools`: 조건 검사·읽기 값·창 조립(버튼 라벨·disabled·구역·글·confirmButton·복사 글 칸 토글)은 그대로 두고, 버튼은 명령 하나만 부른다(277줄 → 210줄). 창 조립은 UI-03(풀이 도구 재분류)이 다시 짤 자리라 일부러 옮기지 않았다.
- 같은 문구·같은 순서: 명령마다 원래 순서(`dialog.close()`가 가장 먼저, 체크포인트만 저장 뒤 닫기, 즐겨찾기는 결과를 기다린 뒤 닫기, 관리 실패는 닫기 → 안내 → announce)를 그대로 옮겼다. 열 때 판 `g`를 한 번 잡아 쓰는 것도 같다(`begin`·`practicing`은 원래처럼 `await manage.restart` 뒤 현재 `exercise`·`guide`·`intro`를 읽는다).

### 계약 보존 근거

- 2회 확인: `confirmButton`은 창 조립 그대로(`onConfirm: tools.checkpoint`·`tools.discard`). 첫 누름은 창을 닫지 않고 아무 명령도 부르지 않는다 — 스냅숏(체크포인트 교체 확인 단계, 처음부터 확인 단계, 삭제 첫 누름 후 판 화면)이 고정.
- 저장 실패: `save`는 바뀐 판을 넘기고 판은 core 변경으로 이미 메모리에서 바뀐 상태다. 저장 쪽이 던져도 판·체크포인트는 남는다(단위 시험). 실제 앱의 쓰기 거절은 `session`이 상태를 쥐고 `#save-status`로 알리며 판은 그대로다 — 브라우저 시험으로 보관 실패(판에 머묾·"보관하지 못했어요" 안내·재시도로 저장)와 체크포인트·메모 지우기 저장 실패(판 화면 유지·메모는 지워진 채)를 확인했다.
- 시계: 이 모듈은 시계를 읽거나 멈추지 않는다. `browser/progress` "풀이 시계(4-7)"가 풀이 도구는 흐른다는 계약을 계속 고정한다.
- 새 동기 재진입 경로 없음: 명령은 버튼 click(또는 confirm) 한 번에 한 번 실행되고, `render`·`doFill`을 부르는 순서는 원래 그대로다.
- 04D 후속 주의: pointerdown·pointermove·click 제스처 상태와 `render` 순서를 건드리지 않았다. `render`는 같은 호출자에서 동기로 불리며 새 모듈은 render·nav·제스처·힌트 세션을 부르지 않는다. 포커스·지연 저장 타이밍은 수정하지 않았다(`viewSave.queue()`는 render 끝 그대로). `play-view` 캡슐화와 `hintSession`의 동기 settle은 그대로.

### 추출하지 않은 것(이유)

- 창 조립(구역·제목·설명·버튼 배치): UI-03이 풀이 도구를 재분류하며 다시 짠다. 옮기면 UI-03이 같은 코드를 두 번 바꾼다.
- `doFill`·`openTools`의 조건 검사: 화면 상태(`paused`·`finished`·`editing`·힌트 세션)를 읽어야 한다.
- `manage.*`·`result.*`·`api.start`는 main/session 경로 그대로 쓴다(재시작·다른 판·보관·삭제의 기존 session 경로).

### 시험(새)

- `unit/play-tools` 9개: 후보 다시 계산·메모 해제(닫기→변경→저장→안내→render, 바뀐 것 없으면 닫기만, 자동 후보 켬/끔 안내) · 체크포인트(저장 후 닫기·돌아가기 되돌리기 한 번·교체·없으면 닫기만) · 한꺼번에 지우기(되돌리기 한 번) · 저장이 던져도 판 보존 · 열 때의 판에만 · 복사 안내 · 채우기·자동 후보 · 이 판 관리(닫기→기다리기→시작/실패, 만드는 중 안내) · 즐겨찾기(기다린 뒤 닫기·결과별 안내). 변이 확인(각각 실패, 되돌림): 체크포인트 닫기 순서·안내/저장 순서·실패 시 닫기 제거·즐겨찾기 닫기 순서·실패해도 시작·다시 계산 닫기 제거·만드는 중 안내 제거.
- `browser/play-render`에 풀이 도구 시나리오 24 스냅숏·행동 단언 추가(위 "새 검증").

### E3 검증

- lint·typecheck·format:check 통과. unit 전체 509 통과(485 + play-board 8 + play-controls 7 + play-tools 9).
- browser 전체·build·배포본·CI는 아래 "최종 검증"에 기록.

## 최종 검증 (코드 HEAD `9646a89` — 이후는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과. build·build:pages 성공: 배포본 **468,270 bytes**(기준 `7e7403e` 463,911, +4,359) — 한도 800 KiB(819,200) 안.
- unit 509 통과(기준 485 + play-board 8 + play-controls 7 + play-tools 9). 기존 단언·시험 이름·timeout·retry·skip은 바꾸지 않았다(새 시험만 추가). `unit/design-rules` 통과, 허용 목록·hidden 목록 불변.
- browser 전체 189(기준 177 + play-render 12): 같은 코드 HEAD에서 **2회 중 모두 1~2개 실패**했고, 기준 `7e7403e`는 같은 189개로 1회 189/189 통과했다.
  - 실행 A(E3 변경 작업 트리): 187 통과 — 실패 `home` "같은 번호로 이어서 풀고 색칠만 한 판도 보관했다가 다시 연다"(`page.reload: net::ERR_ABORTED`)·`storage` "같은 마지막 수를 동시에 완료하거나 오래된 탭에서 완료해도 한 번만 기록한다"(`이미 기록한 판` 안내 0 ≠ 1).
  - 실행 B(`9646a89`): 188 통과 — 실패는 `storage` 같은 시험 하나.
  - 원인 조사: `storage` 시험은 두 탭이 같은 저장 잠금을 두고 경쟁하는 시험이다. 기준 `7e7403e`에서도 같은 시험을 8개 병렬로 돌리면 **8회 중 1회 실패**했고 HEAD도 8회 중 1회 실패했다(변경과 무관한 부하 민감 경쟁). 단독 실행은 HEAD 9회·기준 6회 모두 통과(HEAD에서 `storage` S03-F3 "실제 저장 공간 부족" 1회 실패가 한 번 있었고 재현되지 않았다). `home` 실패는 같은 시험을 8개 병렬로 돌려도 HEAD·기준 모두 8/8 통과해 재현하지 못했고 원인은 확정하지 못했다(`reload` 중 내비게이션 중단). 이 둘을 "기존 문제"로 단정하지 않는다 — 최종 HEAD의 CI 결과가 권위이고, 다시 실패하면 그 로그로 판단한다.
- 판 좌표(≤1px)·크기·버튼 가운데 맞춤·가로 넘침·인쇄: `browser/layout`(1280×800·390×844·844×390 판 좌표 시험 3개, 3 viewport 버튼 정렬·가로 넘침, 인쇄) 통과. ARIA·포커스·`inert`·`is-invisible`·tabindex·`disabled`·`title`: `browser/play-render` 86 스냅숏이 기준과 같다.
- 후보 표시·힌트 시각 표현·포커스·체크포인트·복사·저장 실패: `play-render`(후보·힌트 장면·체크포인트 저장/교체/복원·복사 성공/막힘·보관 실패·저장 실패), `hint-scene`(외곽선 픽셀), `play`·`convenience`·`hint`·`progress`·`cycle`·`storage`·`lifecycle` 통과.

## 상태 소유권·표현 경계 (설계서 §6)

| 책임 | 이전 | 이후 | 소유 상태 |
| --- | --- | --- | --- |
| 칸 모양 계산 | `render` 안 칸 루프 | `play-board.js` `projectBoard`(순수) | 없음 — 읽기 값만 받음 |
| 칸 DOM 쓰기 | `render` 안 | `play-board.js` `drawCell` | 없음 |
| HUD·판 클래스·강조 | `render` 안 | `play-board.js` `projectHud`·`boardClasses`·`boardHighlights` | 없음 |
| 컨트롤 상태(눌림·꺼짐·이름) | `render` 후반 + `renderDigits` | `play-controls.js` `controlsView`(순수)·`drawControls`·`drawActions` | 없음 |
| 키 안내·키캡 | `renderKeys` + `keysFor` | `play-controls.js` `createKeyGuide` | keymap cache 하나(안 소유) |
| 도구 명령 실행 | `openTools` 클로저 | `play-tools.js` `createToolCommands` | 없음 — 열 때의 판 `g`만 잡음 |
| render 순서·상태 정리·저장 예약 | `game.js` | `game.js`(`syncPicker`·`dropStaleView`·`render`) | 탐색은 `play-view`, 힌트는 `hintSession`, 게임은 `game` 그대로 |

규모: `game.js` 2,088 → 1,927줄, `render` 171 → 95줄(+`renderDigits`·`renderKeys` 약 60줄 이동), `openTools` 277 → 210줄. 새 모듈 play-board 199·play-controls 258·play-tools 169줄. 새 시험 unit 24개 + browser 1파일(12시험). import 방향: `play-controls → play-board → (core, dom, puzzle-names)`, `play-tools → core/game`; `game.js`만이 셋을 부른다. 순환 없음, 새 의존성 없음, core→ui 없음.

## 남은 위험

1. `play-render` 기대값은 해시라 표현을 일부러 바꾸는 작업(UI-03)이 오면 `UPDATE_GOLDEN=1`로 다시 만들어야 한다. 의미 있는 변화를 걸러 보려면 어긋날 때 임시 폴더에 쓰는 스냅숏 원문을 이전 것과 diff한다.
2. `controlsView`의 입력(22개)·`BoardFrame`(11개)은 읽기 값 묶음이다. UI-03이 컨트롤 구성을 바꾸면 이 입력과 `controlRefs`(DOM 핸들 묶음)가 같이 바뀐다 — 순수 규칙(꺼짐·눌림·이름)은 그대로 쓸 수 있게 DOM 구조와 분리해 두었다.
3. 창 조립(`openTools`의 구역·글·버튼)은 UI-03 몫으로 `game.js`에 남았다. `prepare`의 로딩 컨트롤 초기화도 04F 몫.
4. 위 browser 간헐 실패 2건(최종 HEAD CI로 판단).
