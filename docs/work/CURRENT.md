# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04D — 입력 명령·포인터·키보드 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04D) |
| Status | IN PROGRESS — D1(입력 명령) 완료. D2(포인터·키보드 제스처) 진행 |
| Branch | `claude/aico-04d-session-t4zh3v` → `main` |
| Base SHA | `f238b17` (main; 04C PR #114 병합 확인) |
| PR | Draft PR 하나를 계속 쓴다(첫 푸시 뒤 생성). 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | D2 → 마감(기능 지도·계약 색인·ROADMAP, 최종 검증). 04E·UI 개편은 시작하지 않는다 |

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
