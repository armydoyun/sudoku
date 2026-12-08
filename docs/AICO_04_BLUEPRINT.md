# AICO-04 — 풀이 화면의 책임과 상태 소유권 개선

상태: PROPOSED. 기준 main `f9fa2a5afd90d37a2d004e07ff0ffc7f6f853fc5` (PR #110 병합, AICO-03 완료). 기준 `js/ui/game.js` 2991줄. UI-01·02 완료, UI-03~06 대기. 실제 착수 시 최신 main/열린 PR을 확인한다.

## 1. 목적과 범위

`mountGame` 안에 결합된 탐색·입력·렌더·힌트·시계·결과·도구 책임을 국소적으로 이해하고 검증할 수 있게 한다. AICO-03에서 만든 session, generation, persistence 등의 경계를 보존한다. 줄 수/파일 수 감소 자체는 성공 조건이 아니다.

- 동작 보존 리팩토링이다. UI Workbench 재배치(UI-03), 설정/학습 화면 개편(UI-04~05), CSS 구조(AICO-06), 해법 설명 코어(AICO-05), core/game 및 저장 포맷 변경은 이번 범위 밖이다. HTML/CSS·문구·DOM id/class/ARIA·키맵·입력 이벤트 의미를 유지한다. 기존 UI 트랙과 동시 편집하지 않는다.
- 바닐라 ES 모듈, 단일 HTML/PWA, 외부 의존성 없음. 기존 components/dom, board-lines, cell-picker, hint-overlay/scene/timeline/peek, app/clock, generate-client, core/game을 재사용한다.
- main이 소비하는 mountGame의 인자/반환 계약과 Game 객체 동일성, onChange/onWin/onFail/관리 콜백의 호출 순서를 유지한다. current는 완료 판을 숨기며 printable은 편집 판을 숨긴다. session은 UI 상태를 소유하지 않는다.
- 거대한 mutable context, 범용 get/set/dispatch, 이벤트 버스, 새 상태 프레임워크, 순환 import, 강제 순수 함수화 금지. 독립적인 책임에 필요한 값·읽기 스냅숏·좁은 작업 메서드만 전달한다. 상태 변경을 담당하는 코드와 소유권은 함께 옮긴다. UI의 DOM 부수 효과와 순수 projection을 구분하되 기존 평가·반영 순서를 보존한다.
- 디자인 규칙 시험을 약화하지 않는다. 특히 `tests/unit/design-rules.test.mjs`의 cell 생성 예외는 현재 `js/ui/game.js:cell` 경로에 묶여 있다. 가능하면 생성 부분 유지. 이동이 꼭 필요하면 정확히 같은 단일 예외의 경로만 이전하고 이전 경로 제거, 예외 수/범위 불변과 위반 검출을 증명한다. hidden 허용 목록·컴포넌트 규칙 변경 금지.
- 기존 테스트의 이름·수·단언·입력·환경·fixture·timeout·retry·skip 보존. 필요한 국소 계약 시험 추가 허용. 기존 간헐 실패를 숨기거나 해결로 표시하지 않는다. 신규 회귀 의심 시 원본과 비교하고 해당 세션에서 해결/차단. UI-06 안정화는 별도.

## 2. 기준 코드와 결합 지도

아래 줄 번호는 위 기준 SHA의 근사 위치다. 이동 후 심볼로 찾는다.

| 구간 | 실제 주요 책임·심볼 | 결합/위험 |
| --- | --- | --- |
| 74~108, 276~327, 1407~1603, 2550~2565 | renderTechniques, resultBusy, lockResult, runResult, finish, renderResultExtras, fail, 결과 버튼 | onWin await·Game 동일성·기록·연습 출처·포커스 |
| 169~240, 695~762 | game/selected/selection/modes, noteView, saveGame, queueViewSave, captureView/applyView | view 저장 지연 600ms, 힌트 이전 view, 객체 동일성 |
| 241~267, 328~459, 985~1021, 1687~2190 | hintAbort/ticket/findingHintType/hs, frames/groups, ghosted, carriedEliminations, layoutHint, applyFoundHint, hintForward/apply | Worker·noteRevision·단계적 공개·DOM 이동·입력 차단 |
| 460~673, 1266~1399, 2540~2550 | 기준 셀/선택 집합, pointer drag, digitTap, picker, 후보·색·숫자 강조 | 순서 있는 Set, 터치/숫자 우선, 힌트 복귀·포커스 |
| 677~942, 1040~1265 | 숫자/색 견본·패드·키 안내, render, renderDigits, renderKeys | render가 activeDigit/removeNotes를 정리하고 queueViewSave를 실행함. 단순 순수 view 함수가 아님 |
| 944~978, 2515~2539, 2566~2572 | createClock, ticker, hold/release, pause/resume, visibility | idle/pause/hidden/dialog/print의 독립 이유, 편집·완료 시 시간 제외 |
| 1604~1686, 2473~2514, 2574~2703 | checkPractice/goalReached/input/enterDigit, doFill, Undo/Redo, onKey | 수/메모/색·실수 제한·연습 완료·저장·포커스 |
| 2194~2472, 2706~2748 | openTools, 체크포인트·관리·복사·직접 입력 검사 | 명령 원자성, 2회 확정, 동일 동작 핸들러 |
| 2749~2991 | prepare/edit/start/leave/persist/hold/release/back/current/printable | 리셋 순서, UI 수명·시간·힌트·지연 저장·완료 |

핵심: render가 상태 정리와 저장을 겸하고, 힌트가 탐색 view를 동결한다. selection·inputMode·inputOrder·분석 강조·힌트·paused/finished/edited는 독립 축이다. 단일 enum이나 여러 복제 상태로 통합하지 않는다(UI 설계서 §5.1). main→mountGame→하위 모듈의 조립 방향을 유지한다. 화면에 표시되는 후보는 core의 displayedNotes와 기존 noteView gating을 따른다. 논리 후보/표시 후보/명시 빈 메모를 섞지 않는다.

## 3. 목표 소유권과 경계 (권장)

| 책임 | 권장 위치 | 계약 |
| --- | --- | --- |
| 화면 수명 및 전환 | `js/ui/game.js` | Game 참조·편집/연습/paused/finished/failed, prepare/edit/start/leave, 공개 API, orchestration |
| 결과 표현·실행 잠금 | `js/ui/play-result.js` | 결과 표시와 resultBusy, 실패 복귀/버튼 상태, 완료 기록 실행은 game/session의 연결 |
| 시계 HUD와 banking | `js/ui/play-clock.js` | app/clock 인스턴스, ticker, hold/release, 현재 Game/편집 상태의 좁은 조회 |
| 탐색 및 저장 view | `js/ui/play-view.js` (+ 필요 시 작은 view-save 모듈) | 기준 셀·순서 있는 선택·입력 모드·강조 상태, capture/restore, 명시적 조작. view 타이머는 한 곳 |
| 힌트 표현/세션 | `js/ui/play-hint.js`, 필요 시 `play-hint-frames.js` | request ticket/abort, hs/frames/groups/scene/ghosted의 단일 소유자, 기존 hint-* 모듈 재사용 |
| 입력/선택 제스처 | `js/ui/play-input.js` 또는 작은 응집 모듈 | 키맵/포인터 수명, 좁은 명령과 읽기, 도메인 규칙은 core. 조작 정책 중복 금지 |
| 판 projection/도구 표시 | `js/ui/play-board.js`, `play-controls.js`, `play-tools.js` (필요 시) | 읽기 값→DOM, 공용 컨트롤·기존 id. 명령은 동일 경로 재사용 |

이름과 분할 개수는 구현 권장안이다. 호출자/상태 의존을 줄이지 못하면 해당 부분 유지 근거를 기록한다. Flat 경로로 시작하여 도구/빌드/테스트 경로 변경 최소화. 게임 전체 상태 객체를 하위 모듈에 넘기지 않고 상호 import하지 않는다. Game 자체의 변경 가능한 계약은 유지하며 조회 스냅숏으로 Game을 복제하지 않는다.

## 4. 실행 세션 및 체크포인트

AICO-04A~F는 각각 별도 구현 PR. 선행 세션의 독립 검토·병합 후 다음 시작. 기존 UI PR과 같은 파일을 병행 수정하지 않는다. AICO 규칙: 변경→커밋/Push→Draft PR→정식 검증; 같은 PR 사용, 최종 HEAD CI 통과 후 Draft 해제, 자동 머지 금지. 각 CP는 CURRENT 갱신·커밋·Push. 미푸시 변경을 보존하고 완료 CP는 반복하지 않는다.

각 세션 공통: CP0 현재 계약·관련 소비자·검증 확인, CP1~n 작은 추출, CP마감 기능 지도/계약 색인/현행 인수인계와 검증. 04A의 기준선 기록은 기존 425 unit/171 browser(03E 보고)를 참고하되 실제 결과를 확인한다. 대표 화면(1280×800, 390×844, 844×390)에서 기존 좌표·키보드·터치 검증을 재사용. 추가 UI 비교 필요 시 같은 판/설정/viewport로 before/after. 제품 배치 차이는 허용하지 않는다.

### AICO-04A — 결과 카드와 풀이 시계 (중 위험)

- A1: renderTechniques, resultBusy/lockResult/runResult/setNextLabel, renderResultExtras 및 결과 표시의 응집 부분을 추출. finish/fail의 Game 변경·onWin/onFail·saveGame·render 순서는 orchestration에 남긴다. onWin await 전후 won 동일성, 완료/실패 카드, 실수 감춤·공개, 일일/기록/업적/해법, 결과 다음 행동·즐겨찾기, disabled 복원·연타 방지·실패시 포커스/안내 유지. 실패 재시작은 같은 객체. 결과 버튼 리스너는 한 번만 설치.
- A2: clock/ticker, elapsed/renderTime/bankTime/hold/release/stop/covered의 소유권 이전. app/clock의 hold 이유와 bank 순서, 250ms ticker, idle/hidden/dialog/print/pause의 겹침, 편집 판 시간 제외 유지. pause/resume, visibility, prepare/edit/start/leave/persist의 호출 위치를 유지. game.hold/release의 중복 검사 및 render 순서 보존. 기존 clock을 다시 구현하지 않는다.
- 검증: unit/clock(실제 경로 확인), ledger/game/session; browser/cycle·lifecycle·progress·play·learning-flows·layout. 결과 카드, 중복 완료, 실패, 연타·생성 실패, 타이머/겹친 관리 창/인쇄, 연습 결과 출처. 결과 잠금·시계 연결 계약 시험은 실효성이 있을 때 추가.
- 03E 후속: FEATURE_MAP 앱 조립 행의 실제 초기화 순서 수정(createPersistence/slots → createSession → createCollections). ROADMAP에 03E 병합·04A 진행 기록.

### AICO-04B — 탐색 상태·view 저장 (높은 위험)

- B1: selected/selection, inputMode, multiSelectMode, activeDigit/removeNotes, digitFocus, candidateMask(null/0 구별), multiCandidateFocus, pickingColor 등 상태별 쓰기 지점을 확인한다. 함께 바뀌는 탐색 상태를 한 명시적 소유자에 두고 setSingle/add/toggle/selectUnit/clear/focus 등의 실제 명령을 제공한다. 모든 필드의 setter를 만드는 방식 금지. 일시 제스처(drag/digitTap 등)는 입력 수명으로 구분한다.
- B2: captureView/applyView 및 start/prepare/edit 리셋을 작업 단위 API로 정리한다. hs.view를 저장하는 동작과 clearHint의 기준 셀·선택 복원, 재개 시 activeDigit=0, 연습 제거 모드 제한, candidateMap·strip 표현, Set 삽입 순서, 마지막 선택 1개 보호를 유지한다. hint 자체 소유권은 C 전까지 유지한다.
- B3: saveGame/queueViewSave의 600ms 지연, savedView 비교, Game 동일성, editing/finished 차단, onChange 호출 시점, 타이머 취소 및 leave/persist/start/prepare의 현재 순서를 유지한다. render의 activeDigit/removeNotes 정리를 단순 삭제하거나 먼저/나중으로 바꾸지 않는다. 일관된 경계를 만들기 위해 일부 render/input 조작을 같이 이동해야 하면 최소 단위로 기록한다.
- 검증: unit/candidates·game·progress·settings·compat-v3 및 browser/play·convenience·progress·storage·layout·hint·hint-scene. S07 숫자 우선·후보 합집합·혼합 메모·키 반복, 데스크톱/터치 다중 선택, Undo 1회, 힌트 복귀, v4 view 저장/새로고침. 순수 탐색 명령/저장 타이머에 계약 시험 추가. 정규화 및 PlayView 포맷 변경 금지.

### AICO-04C — 힌트 요청·장면·적용 (최고 위험)

- C1: hintGroups/hintFrames/stagedIntro 및 frameCounts/stagedFrames 실제 결합을 확인. 표시 프레임 계획과 stage reveal을 함께 정리한다. core/hint 및 hint-explanation의 해법·장면·연구 알고리즘은 변경하지 않는다. 그룹/장면 순서·카운트·텍스트·비교 모드·상세 전환과 단계별 공개 유지.
- C2: hintAbort/ticket/findingHintType/hs/lastHintState/ghosted 소유권을 힌트 세션으로 옮긴다. requestHint async, 같은 종류/다른 종류, cancel/close/clear, noteRevision·Game 동일성·paused/finished/editing 검사 순서 및 ticket 일치할 때만 상태 정리, 늦은 응답·실패·취소의 차이를 유지한다. 연습의 동기 힌트 경로도 동일 계약. 힌트 전 view 동결/복원, cleared 안내 미집계(S13-F1), 같은 revision 중복 집계 방지, saveGame 및 focus 호출 순서 유지.
- C3: showHint/hintApply/힌트 nav·layoutHint를 응집 경계로 정리. 기존 overlay/peek/timeline/comparison을 재사용. 이전 제거 후보 취소선과 ghosted projection, 단계별 결론 감춤(툴팁·ARIA 포함), 마지막 장면 적용 제한, revision 재검사, 실제 변경 개수·미작성 메모 처리, 적용 전체 1 Undo, 연습 완료 및 save/render/focus 순서 유지. 좁은/짧은 화면 도크 이동·포커스·스크롤·ResizeObserver·측정 cache의 동작 그대로. UI-03 배치 개선 금지.
- 요청과 DOM의 경계를 나누되 힌트 상태를 두 곳에 보관하지 않는다. callback 수가 과도하면 좁은 단위부터 진행하고 조율자에게 차단 보고. 요청 취소/전환/동시 응답에 fake Worker 등 좁은 계약 시험, 기존 시각 시험을 유지.
- 검증: unit/hint·logic·game·candidates·generate-client, browser/hint·hint-scene·learning·learning-flows·play·progress·convenience·layout. S13-F1 및 S07 힌트 복귀, 후보 그림/장면 바/픽셀, 단계별 힌트, Worker 취소, 실제 적용 및 Undo.

### AICO-04D — 입력 명령·포인터·키보드 (최고 위험)

- D1: enterDigit/input, paint, doFill, travel/Undo/Redo, checkPractice/goalReached의 호출 흐름을 정리. 코어 mutation → clearHint/finish/fail/save/render/focus의 기존 순서를 보존. 입력/후보 메모·명시 제거·혼합 상태·색칠·주어진 칸·실수 제한·연습 목표·직접 입력 자동 전진. 같은 동작을 패드/키/칸 옆 숫자판에서 서로 다른 함수로 다시 구현하지 않는다.
- D2: pointer drag/suppressClick/digitTap/lastPointer, cellIndexAt, cell pointer/click handlers, moveTo 및 onKey/actionFor의 제스처 수명과 keymap cache를 검토하고 독립 부분만 이동. 실제 DOM 이벤트 등록 순서·preventDefault·repeat·포커스·pointercancel·클릭 억제 timer, Shift/Ctrl 조합, 터치/더블탭, 숫자 우선 첫 클릭 선택과 적용, 힌트 중 차단, 입력/대화상자 예외를 유지. keymap과 help의 모든 action이 접근 가능해야 한다.
- 셀 DOM 생성의 경로 변경은 §1의 디자인 규칙 조건을 따르고 테스트 우회 금지. pointer/cell 생성이 지나치게 결합됐다면 기존 위치에 얇은 event 연결을 남긴다. 범용 입력 dispatch나 중복 상태를 만들지 않는다.
- 검증: unit/keymap·settings·game·candidates·progress·practice, browser/play·convenience·progress·learning-flows·layout·home·cycle·hint. 데스크톱·터치·짧은 가로, 숫자 우선/메모/색/다중 선택, Undo/Redo, 직접 입력, 키 반복, 뒤로가기, 실패/완료. 의미 있는 국소 명령/제스처 계약 시험만 추가.

### AICO-04E — 판 렌더링·컨트롤·풀이 도구 (높은 위험)

- E1: render의 board projection(표시 메모·자동 후보·거짓 후보·색·오류·peer·head·ghosted·ARIA/roving tabindex)을 읽기 값으로 분리 가능한 부분부터 옮긴다. core/displayedNotes·noteDefined·carriedEliminations·noteDigits 재사용. render의 picker refresh/close→상태 정리→layout→판/HUD→컨트롤→hint nav→queueViewSave 순서를 보존한다. 전체 render를 새 god-file로 통째로 옮기지 않는다. 계산/DOM 갱신이 독립적이지 않은 경우 유지.
- E2: 숫자 현황·후보 위치·색 견본·키 안내·버튼 disabled/pressed/title의 표시와 조작을 응집 경계로 나눈다. 기존 DOM id/class, inert, is-invisible, tab order, 키 안내·레이아웃 안정성 유지. 기존 components 및 CSS 변수 사용. 새 UI 요소/디자인 변경 금지.
- E3: openTools의 dialog 조립에서 체크포인트·복사·후보/색 초기화·관리 명령의 좁은 콜백을 사용. 기존 confirmButton의 2회 확인, 진행 보존, 실패 시 dialog/판 유지, 툴 창이 시계를 멈추지 않는 계약, 재시작/다른 판/보관/삭제의 기존 session 경로를 유지한다. 모든 main/game 상태를 받는 별도 controller를 만들지 않는다. UI-03에서 바뀔 표현 코드는 최소로만 추출하고 중복 변경 방지.
- 검증: unit/design-rules·candidates·game·progress·settings, browser/layout·play·convenience·progress·storage·cycle·lifecycle·hint-scene. 3 viewport의 판 좌표 변화 기존 기준(≤1px), 버튼 중앙 정렬·가로 넘침·접근성·인쇄, 도구/복사/체크포인트 및 저장 실패 회귀. 픽셀·ARIA 단언 완화 금지.

### AICO-04F — 수명·조립 통합 검토 (중~높 위험)

- prepare/edit/start/leave/persist/back/hold/release/refresh/current/printable의 기존 공개 계약과 초기화·리셋·타이머 정리·리스너 수를 검토한다. 화면 상태와 Game 객체의 단일 소유자를 확인한다. 재개·완료·연습·편집·생성 취소의 상호 전환에서 늦은 hint/timeout/ticker가 새 판에 영향을 주지 않는지 확인한다. 기존 위험을 임의 수정하지 않는다.
- 필요할 때만 남은 독립 경계를 추출. mountGame이 실제 조립 역할을 하는지, session과 중복 상태가 없는지, 새 모듈이 이전 복잡성을 그대로 옮긴 것은 아닌지 확인. 실제 import graph/순환, 공개 API, 상태 소유권, 대표 기능별 시작점·필요 문맥, 파일 크기 및 테스트 수를 전후 비교.
- 전체 기능 지도·계약 색인·OVERVIEW·ROADMAP·docs/README 정합성, 최종 결과 기록 `docs/AICO_04_RESULT.md`. 토큰은 AICO-09에서 계측. 알려진 브라우저 간헐 실패 및 UI-03~06 재사용 지점/충돌 위험 기록. AICO-05/UI 개편 자동 착수 금지.

## 5. 공통 불변 조건과 완료 게이트

1. 기존 HTML/CSS·DOM 구조/속성·문구/키·접근성·포커스·스크롤·판 좌표·사용자 제스처 보존. UI-03 설계가 요구하는 독립 축을 유지.
2. Game 객체 동일성·view 저장 v4·noteDefined·후보 projection·Undo/Redo·체크포인트·색·직접 입력·연습 계약 유지. 저장 호출 횟수/지연·실패/충돌 처리는 AICO-03 계약 그대로.
3. 시간 hold 이유 및 누적·일시정지/인쇄·visibility·관리 창/풀이 도구 차이·완료/편집 시간 제외, 기존 timer cadence 유지.
4. Worker hint의 stale 결과 검사, revision, 단계적 공개, 시각/ARIA 및 완료 적용 단위·횟수·안내 유지. core 해법·연구 변경 금지.
5. 기존 테스트 보존, 각 세션의 신규 계약 시험은 이름·목적·수 기록. 국소 실행 후 최종 HEAD lint/typecheck/format:check/unit/browser/build/build:pages 및 CI all checks pass. 동일 HEAD의 성공 검증 반복 금지. 신규 flaky 가능성을 기존이라고 단정하지 않는다. baseline과 head의 실제 로그/환경/조건 비교.
6. 새 순환 import·외부 의존성 없음, core→app/ui 금지, UI의 저장 정책 재구현 금지. 범용 상태 접근·거대한 공유 context 없음. 숨은 상태/공개 메서드와 호출자가 명확.
7. 전체 코드량이 늘어도 근거가 있는 독립 책임·계약 검증이라면 수용 가능. 추출이 문맥이나 의존성에 실익 없으면 보류. 실제 토큰 절감 미측정, 비교 경로/파일 크기는 대리 지표일 뿐이다.
8. 조율자 검토·병합 이후에만 다음 세션. 불변 조건 위반/상태 중복/새 회귀가 해결 안 되면 PARTIAL/BLOCKED 보고. 최종 CI와 PR 상태의 권위는 GitHub. 문서 상태 갱신만을 위한 무한 커밋 금지.

## 6. 보고 형식

작업 ID/CP/상태 · 브랜치/PR/검증 SHA · 이전→이후 책임·상태 소유자 · 공개 계약 및 import · 추출하지 않은 부분과 이유 · DOM/이벤트/저장 순서 보존 근거 · 추가/기존 시험 결과와 실제 최종 CI · 간헐 실패/미검증·차단·다음 행동. 전체 대형 로그와 이전 분석 반복 금지. 04F는 종합 결과 문서 및 전후 비교를 포함한다.

## 7. 모델 권장

04A: 보통~높은 추론, 04B·C·D: 상위 모델/높은 추론(특히 C/D), 04E: 높은 추론, 04F: 높은 추론의 독립 검토. Claude/Codex 교체 시 동일 브랜치·PR·CURRENT에서 체크포인트 재개. 실제 사용 가능한 계정 내 모델을 선택한다.
