# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04D — 입력 명령·포인터·키보드 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04D) |
| Status | IN REVIEW — D1(입력 명령)·D2(포인터·키보드 제스처) 완료, 로컬 최종 검증 통과. 최종 HEAD CI는 GitHub |
| Branch | `claude/aico-04d-session-t4zh3v` → `main` |
| Base SHA | `f238b17` (main; 04C PR #114 병합 확인) |
| PR | Draft [#115](https://github.com/armydoyun/sudoku/pull/115) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD 전체 검증·CI → Draft 해제(자동 머지 금지). 04E·UI 개편은 시작하지 않는다 |

기준선(변경 전 `f238b17`, 별도 워크트리): unit 466 통과, browser 175 통과(전부 1회).

## D1 — 입력 명령 (완료)

### 실제 의존 관계(조사)

입구(모두 `js/ui/game.js`): 숫자 패드 `enterDigit(n, Shift)` · 숫자 키 `enterDigit(d, Shift)` · 지우기 키/패드 지우기/`ERASE` `input(0)` · 칸 옆 숫자판 숫자·지우기 `input(n)`·`input(0)` 뒤 `refocus` · 고른 칸에 적용 버튼 `input(activeDigit)` · 칸에서 Enter와 숫자 우선 두 번째 탭 `input(activeDigit)` · 색 견본 `pickingColor ? selectColor : paint`, 색 지우기 `paint(0)`. 즉 같은 조작은 이미 한 함수(`input`, 숫자 우선은 `enterDigit`을 거쳐)를 지났다 — 다시 구현된 경로는 없었다. 중복은 "숫자 우선 적용 조건"(Enter와 두 번째 탭이 같은 다섯 조건을 따로 적음)과 "숫자를 고르는가"(enterDigit) 판정뿐이었다.

분기별 호출 순서(전후 같음):

| 분기 | 순서 |
| --- | --- |
| `enterDigit` 고르기 | 조건 검사 → `nav.toggleActiveDigit` → render → announce |
| `input` 색(고르기·칠하기) | 조건 검사 → `selectColor`(stopPicking → selectGroup → render → focus → announce) / `paint`(`paintCells` → 바뀌면 saveGame → render → announce) |
| `input` 여러 칸 숫자 | announce만 |
| `input` 자동 정리로 막힘 | `clearHint(이유)` → announce (render 없음, 원래대로) |
| `input` 바뀜 | Core 변경 → (직접 입력 자동 이동 `nav.selectOnly`) → `checkPractice` → `clearHint(연습 안내)` → announce → 완료면 `finish()`(시계 멈춤 → finished → 선택 비움 → drag 끊기 → render → `await onWin` …) / 실수 제한이면 `fail()`(restartGame → onFail → saveGame → render → announce → focus) / 아니면 saveGame → render |
| `travel`(Undo/Redo) | 조건 검사 → Core `undo`/`redo` → 중심 칸 없으면 끝 → clearHint → (힌트 중이 아니었으면 `nav.headTo`) → 연습 목표면 finish / saveGame → render → `focusCursor` |
| `doFill` | 조건 검사 → `fillNotes` → 없으면 clearHint(안내) → announce → render / 있으면 clearHint(안내) → saveGame → render |

### 변경

- 새 모듈 `js/ui/play-input.js`(DOM·설정·render 없음, import: core/game·core/sudoku·core/hint):
  - `enterValue(g, value, invert, state)` → `Entry`(`pick`·`paint`·`multi`·`blocked`·`none`·`changed{next}`). 원래 `input` 본문의 "어떤 Core 변경인가" 부분을 그대로 옮겼다: 색칠 분기 → 메모 여부(`asNote`) → 지우기 `clearCells`(메모 모드면 메모만) / 여러 칸 명시적 제거 `setNotes(…false)` / 여러 칸 숫자 거절 / 메모 `noteTargets` → `toggleNotes`·`toggleNote` → 막힘 판정 / 숫자 `place`. 직접 입력 자동 이동 칸(`next`, 마지막 칸·설정 끔·지우기·여러 칸이면 -1). 읽는 값은 부르는 쪽이 넘긴다(`head`·`selection`·`mode`·`picking`·`removeNotes`·`editing`·`eliminates`·`view`·`advance`).
  - `armsDigit`(숫자 우선에서 숫자를 고르는가)·`armedEntry`(고른 숫자를 지금 한 칸에 넣을 수 있는가 — Enter와 두 번째 탭이 같은 함수)·`practiceFeedback`(연습 안내 글).
- `game.js` `input`: 조건 검사·읽기 → `enterValue` → 결과별로 원래 자리의 `selectColor`·`paint`·announce·`clearHint` → 바뀌었으면 원래 순서(위 표). `enterDigit`은 `armsDigit`, `onKey`의 Enter와 칸 click의 탭 조건은 `armedEntry`를 쓴다(탭은 그 밖의 칸·판·시계 조건을 그대로 함께 본다).
- 동치 근거: 옮긴 판정은 모두 부작용 없는 읽기(`getSettings`·`nav` 읽기·`eliminates`·`noteView`)라 먼저 읽어도 결과가 같다. `colorMode() && invert`이면 원래 `asNote = !editing && eliminates()`였다 — `mode !== "color"` 조건으로 그대로 둔다(시험이 고정). 탭 조건의 `activeDigit` 참은 원래도 `tap.digit === activeDigit`(탭은 숫자가 있을 때만 생긴다)로 보장됐다.

### 추출하지 않은 것(이유)

- `travel`·`paint`·`doFill`·`finish`·`fail`·`checkPractice`·`goalReached`·`practiceOutcome`은 `game.js`에 남겼다. 본문이 Core 함수 하나 + 화면 소유 부작용(`clearHint`·힌트 세션·`saveGame`·render·announce·포커스·`nav`)의 순서이고, 읽는 상태(`game`·`paused`·`finished`·`editing`·`exercise`·`guide`·보이는 힌트)의 수명은 `prepare`·`edit`·`start`가 쥔다. 옮기면 콜백 8개 이상과 상태 읽기 6개를 넘겨야 해(거대한 context) 국소 이해에 실익이 없다. 입력 정책(어느 Core 변경인가)은 `enterValue`에 모였고, 그 뒤 순서는 위 표로 고정했다.
- 색 견본의 `colorErase`는 원래처럼 늘 `paint(0)`이다(색으로 고르기 중 0 키는 아무것도 안 함과 다르다 — 기존 차이, 바꾸지 않음).

### 시험(새)

- `unit/play-input` 11개: 고정 자료 · 숫자 모드(실수·같은 숫자·주어진 칸 보호) · 메모 모드/Shift 반대 모드/메모 모드 지우기 · 자동 정리 막힘 · 여러 칸(숫자 거절·혼합 합집합·되돌리기 한 번) · 명시적 제거(Shift·메모 빼기) · 후보 제거 연습 · 색칠(paint·pick·Shift는 숫자 경로) · 직접 입력 자동 이동(마지막 칸·설정 끔·지우기·여러 칸) · `armsDigit`/`armedEntry` 조건표 · 연습 안내. 변이 확인(각각 1개 실패, 되돌림): 마지막 칸 조건 제거, Shift 명시적 제거 제거, `armedEntry`의 힌트 조건 제거, 막힘 판정 제거, 색 고르기 0 허용.
- `browser/play` "입력 경로(AICO-04D)" 1개: 숫자 키·숫자 패드·칸 옆 숫자판으로 같은 숫자·메모·지우기를 하고 되돌리기 한 번씩 — 세 경로의 결과가 같다. 기준 `f238b17`에서도 통과(동작 보존 확인).

### D1 검증

- lint(`--max-warnings=0`)·typecheck·format:check 통과.
- unit keymap·settings·game·candidates·progress·practice·play-view·play-hint·play-input·design-rules 196 통과.
- browser play·convenience·progress·learning-flows 56 통과(1회, 새 시험 전), 새 시험 단독 통과.

## D2 — 포인터·키보드 제스처 (완료)

### 실제 쓰기·읽기 지점(조사, 기준 `f238b17`)

| 상태 | 쓰기 | 읽기 |
| --- | --- | --- |
| `drag` | 칸 pointerdown(시작), 판 pointermove(moved·toggleOff, 막히면 끊기), 창 pointerup·pointercancel(`finishDrag`), `setMultiSelectMode`·`clearMultiSelect`·`finish`·`fail`·`applyFoundHint`·`prepare`·`edit`·`start`(끊기) | 판 pointermove·`finishDrag` |
| `suppressClick` | 칸 pointerdown(true, 못 끌면 다음 틱 false), `finishDrag`(다음 틱 false), 칸 click(모든 분기 끝에서 false) | 칸 click |
| `digitTap` | 칸 pointerdown(비우고 조건이면 기억), 창 pointermove(8px 넘으면)·pointerup(500ms·같은 칸이면 released)·pointercancel·blur, 칸 click·contextmenu, `pause`·`applyFoundHint`(비우기) | 칸 click |
| `lastPointer` | 칸 pointerdown | 칸 click(터치면 `e.detail` 무시)·contextmenu(터치면 숫자판 안 엶)·dblclick(마우스만) |
| `compiled`(키 배치 cache) | `actionFor`(설정의 keymap 객체가 바뀌면) | `onKey` |

`cellIndexAt`은 판 pointermove(끌기)와 창 pointerup(탭)만 쓴다. `move`는 기준 셀에서 방향 칸을 계산해 `moveTo`(힌트 중이면 무시 → `extendTo`/`select` → 포커스)로 보낸다.

### 변경

- 새 모듈 `js/ui/play-gesture.js`(import: core/sudoku·input/keymap). 제스처 상태 네 개의 단일 소유자 `createGestures({ board, view, cellAt, blocked, extend, release })` → `pointer`(읽기)·`down(e)`·`press(e, cell, { drag, toggleOff, tap })`·`click()`(탭과 click 막기를 꺼내고 비움)·`stopDrag()`·`forgetTap()`. 판·창 리스너 일곱 개를 원래 자리·순서(판 pointermove → 창 pointerup·pointercancel → 창 pointermove·pointerup·pointercancel·blur)로 만들 때 단다. `cellIndexAt(board, x, y)`, 키 배치 cache `keyActions(keymap)`, 방향 이동 `stepCell(head, action)`도 옮겼다. 탐색·힌트 상태는 갖지 않는다(콜백 `blocked`·`extend`·`release`로만 묻고 시킨다).
- `game.js`에 남긴 얇은 연결: 칸 생성(`el("button", … "cell")`, 설계서 §1 단일 예외 — 경로 그대로)과 칸마다의 pointerdown·click·contextmenu·dblclick 리스너. 칸 리스너는 조건 검사·탐색 명령·render를 그대로 하고 제스처 상태만 `gesture`에 맡긴다. `onKey`는 그대로(우선순위·반복·예외 순서 불변), `actionFor`만 `keyActions`, `move`는 `stepCell`.
- 보존 근거:
  - 리스너 수·대상·등록 순서 같음(모듈 생성 자리 = 원래 등록 자리, unit 시험이 순서를 고정). 칸 리스너는 그 뒤 칸 생성 때 달린다(원래대로).
  - pointerdown: 원래는 `suppressClick = true`·`drag` 대입을 선택 변경과 render 사이에 했다. 이제 선택 변경·render 다음 `press`에서 한다 — 그사이(탐색 명령·render)는 두 값을 읽지 않으므로 관찰 결과가 같다. 못 끌 때의 다음 틱 해제(setTimeout 0)는 원래처럼 render 뒤에 예약된다. `toggleOff = additive && selection.has(i)`는 원래 세 분기의 drag 값과 같다.
  - click: 원래 세 분기 모두 끝에서 `suppressClick = false`였다 → `click()`이 처음에 꺼내며 비운다(조건은 그 값을 읽지 않는다). 탭 조건은 `armedEntry`(D1)와 나머지 칸·판·시계 조건 그대로.
  - 판 pointermove: 원래 `moved·toggleOff` 대입 → `nav.add` → render였다. 이제 `extend`(기준 셀이면 false, 아니면 add·render) 뒤에 대입 — render는 drag를 읽지 않는다. `drag.moved`는 늘 `toggleOff = false`와 함께 바뀌어 사실상 중복이다(원래 그대로 둠).
  - preventDefault는 contextmenu(마우스·펜)와 `onKey`에만 있고 자리 그대로. 키 repeat·Shift/Ctrl·Esc·방향키 우선순위·힌트 중 차단·대화상자/입력 요소 예외는 `onKey` 본문을 바꾸지 않았다(Enter 조건만 D1의 `armedEntry`).
- 기준 대비 비교(일회성 스크립트, 커밋 안 함): 같은 조작 83단계(데스크톱 마우스 끌기·Shift 클릭 빼기·여러 칸 메모/Shift 제거/숫자 거절·오른쪽 클릭·더블클릭 숫자판·키 반복·Shift 방향키·Ctrl+A/Z/Y/Shift+Z·색칠·주어진 칸·힌트 중 입력·일시정지·완료, 숫자 우선 첫 클릭 선택/두 번째 클릭 적용/더블클릭 미적용/Enter, 390×844·844×390 터치 탭·패드·메모·다중 선택·두 번 탭·Undo/Redo, 숫자 우선 터치, 실수 제한 실패)을 기준과 HEAD에 3회씩: 포커스·선택·기준 셀·판·안내·카드·눌림·preventDefault 기록이 같다. 다른 것은 (1) 맥락 지연 저장 횟수 — 기준 실행끼리도 달라지는 600ms 타이머 타이밍(최종 횟수 6 동일), (2) 숫자 우선에서 고른 숫자를 끈 뒤 비활성화된 "고른 칸에 적용" 버튼의 포커스가 BODY로 풀리는 시점 — 그 장면만 10회씩: 기준 2/10, HEAD 2/10(브라우저의 비동기 포커스 해제, 기존 동작).

### 추출하지 않은 것(이유)

- `onKey`: 분기마다 `game.js`의 명령 25개 이상(`input`·`enterDigit`·`selectUnit`·`setNoteMode`·`doUndo`·`hintForward`·`hintBack`·`goToFrame`·`closeHint`·`clearMultiSelect`·`toggleStripMode`·`openTools`·`pause`·`resume`·`selectAll`·`onHome` …)와 상태(`paused`·`finished`·힌트·picker·탐색)를 부른다. 옮기면 그만큼의 콜백 묶음(거대한 context 또는 범용 dispatch)이 필요해 금지 조건에 걸린다. 순서가 곧 우선순위라 한 함수로 읽는 편이 낫다. 순수한 두 조각(키 배치 cache·방향 계산)만 옮겼다.
- 칸 리스너: 칸 생성과 같은 루프에 있고 디자인 규칙 예외가 `js/ui/game.js:cell`에 묶여 있어 그대로 둔다(예외 경로·수 불변). 리스너 본문의 조건 검사·탐색 명령은 화면 상태를 읽어야 하므로 연결부로 남긴다.
- `moveTo`·`select`·`selectUnit`·`selectAll`: 조건 검사 + 탐색 명령 + render + 포커스의 연결부(04B의 결정과 같음).

### 시험(새)

- `unit/play-gesture` 8개: 리스너 순서·수 · 마우스 끌기(다른 칸만 더함·기준 셀·다른 포인터 무시·끝난 끌기·새로 고른 칸은 빼지 않음·click 한 번 막기·다음 틱 해제) · toggleOff(끌지 않고 떼면 빼기, 끌었거나 pointercancel이면 아님) · 끌던 중 막힘·`stopDrag` · 터치(끌기 없음, 같은 틱 click만 막기, 포인터 종류) · 숫자 우선 탭(500ms·8px·같은 칸·다른 포인터·pointercancel·blur·새 누름·`forgetTap`) · 키 배치 cache(모든 동작·같은 객체 cache·새 객체 다시 만듦) · 방향 이동(끝에서 돌기·기준 셀 없음). 변이 확인(각각 실패, 되돌림): toggleOff 조건 제거, 8px 경계 `>=`, 막힘 시 끊기 제거, `down`의 탭 비우기 제거, 못 끌 때 해제 예약 제거, `click`의 막기 비우기 제거, cache 무시, pointercancel도 빼기, 500ms 경계 `>`, blur 리스너 제거.
- `browser/play` "키 동작(AICO-04D)" 1개: 키 설정·안내의 동작 목록(`ACTIONS` 18개) 전부를 기본 키로 눌러 `onKey`가 처리(기본 동작 막음)하고, 되돌리는 키(N·Esc·K·V·P, 힌트 Esc, 도구 창 닫기)도 처리된다. 기준 `f238b17`에서도 통과.

### D2 검증

- lint·typecheck·format:check 통과.
- unit keymap·settings·game·candidates·progress·practice·play-view·play-hint·play-input·play-gesture·design-rules 204 통과.
- browser play·convenience·progress·learning-flows·layout·home·cycle·hint 119 통과(1회).
- 배포본(`npm run build`): 463,911 bytes(기준 462,820, +1,091). 한도 800 KiB(819,200) 안.

## 최종 검증 (코드 HEAD `62e5ad2` — 이후는 이 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과. build·build:pages 성공: 463,911 bytes(기준 462,820, +1,091 / 한도 819,200).
- unit 485 통과(기준 466 + play-input 11 + play-gesture 8). browser 177 통과 1회(기준 175 + play "입력 경로(AICO-04D)" + "키 동작(AICO-04D)"). 기존 시험의 이름·수·단언·timeout·retry는 바꾸지 않았다. 간헐 실패는 이번 실행에서 보지 못했다.
- 디자인 규칙: 칸 생성 예외는 `js/ui/game.js:cell` 그대로(허용 목록·hidden 목록 불변, `unit/design-rules` 통과).
- 남은 위험: (1) 칸 리스너와 `onKey`는 여전히 `game.js`의 화면 상태를 직접 읽는다(의도적으로 남김, 위 이유). (2) 브라우저 비교는 일회성 스크립트라 커밋하지 않았다 — 계약은 unit/play-gesture·play-input과 브라우저 시험 두 개가 고정한다. (3) 맥락 지연 저장 횟수와 비활성 버튼 포커스 해제는 타이밍에 따라 달라지는 기존 동작이다(기준에서도 같은 분포).
