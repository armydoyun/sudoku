# AICO-04 최종 결과 — 풀이 화면(`js/ui/game.js`)의 책임과 상태 소유권

[설계서](AICO_04_BLUEPRINT.md)의 결과 기록이다(04A~F 뒤의 사실만). 설계서 본문은 고치지 않았다. 진행 상태는 [work/CURRENT.md](work/CURRENT.md), 기능별 시작점은 [기능 지도](architecture/FEATURE_MAP.md), 계약은 [계약 색인](contracts/README.md).

비교 기준: 04 이전 = `f9fa2a5`(PR #110 병합, 설계서 기준), 최종 = 04F 최종 HEAD(PR #117). 줄·바이트는 `wc` 실측, import graph·mutable 상태는 스크립트로 계산했다(§4).
**토큰 절감은 측정하지 않았다**(AICO-09에서 독립 계측). 아래 "진입 파일 크기"는 문맥 범위의 대리 지표일 뿐이고 토큰 절감량으로 읽지 않는다.

## 1. 세션별 결과

| 세션 | PR | 옮긴 책임(새 모듈) | 남긴 것(`game.js`) |
| --- | --- | --- | --- |
| 04A | #112 | 결과 카드 글·보조 행동·새 판 요청 잠금(`play-result.js`), 풀이 시계 연결·HUD ticker·bank(`play-clock.js`) | `finish`·`fail`의 Game 변경·`onWin`/`onFail`·save·render 순서 |
| 04B | #113 | 탐색 상태(`play-view.js`), 맥락 지연 저장 600ms(`play-view-save.js`) | 조건 검사·render·안내·포커스·`saveGame` |
| 04C | #114 | 힌트 세션 요청·취소·보이는 힌트·흐린 칸·집계·적용(`play-hint.js`), 장면 계획(`play-hint-frames.js`), 카드 컨트롤·도크·측정·포커스(`play-hint-card.js`) | `hintForward`(판 검사 순서)·`applyFoundHint`·`showHint`·`hintApply` 조율 |
| 04D | #115 | 입력 분기 `enterValue`·숫자 우선 조건(`play-input.js`), 포인터 제스처·키 배치 cache·칸 이동(`play-gesture.js`) | 칸 생성·리스너 연결(디자인 규칙 단일 예외), `input`·`onKey` 우선순위 |
| 04E | #116 | 판 투영·칸 DOM(`play-board.js`), 컨트롤 표시 상태·키 안내(`play-controls.js`), 풀이 도구 명령(`play-tools.js`) | `render` 순서·상태 정리, 컨트롤 생성·명령 연결, `openTools` 창 조립 |
| 04F | #117 | 새 모듈 없음 — 수명·소유권·import 검토, 시험 보완 2건과 순서 복원 1건(§8), 이 문서와 지도 정합성 | — |

## 2. 파일 크기와 책임 (`f9fa2a5` → 최종)

| 파일 | 04 이전 | 최종 | 책임 |
| --- | --- | --- | --- |
| `js/ui/game.js` | 2,991줄 · 125,463 B | 1,927줄 · 75,647 B (−35.6% 줄, −39.7% B) | 화면 수명·전환·공개 API, 조건 검사, 컨트롤·칸 생성과 명령 연결, render 순서, 힌트·입력·완료 조율, 도구 창 조립 |
| `play-result.js` | — | 295줄 · 13,848 B | 결과 카드 글·해법 목록·보조 행동·요청 잠금(`busy`) |
| `play-clock.js` | — | 80줄 · 3,164 B | app/clock 인스턴스·250ms ticker·bank·covered |
| `play-view.js` | — | 286줄 · 11,640 B | 기준 셀·순서 있는 선택·입력 모드·다중 선택·강조 10개 상태 |
| `play-view-save.js` | — | 61줄 · 2,795 B | 마지막 저장 맥락·600ms 타이머 하나 |
| `play-hint.js` | — | 228줄 · 12,508 B | 요청 번호·취소·찾는 중·보이는 힌트(얼림)·흐린 칸·집계, 적용 `applyHint` |
| `play-hint-frames.js` | — | 238줄 · 11,715 B | 장면 계획(순수): 장면·장면 바·단계적 공개·앞 단계 취소선 |
| `play-hint-card.js` | — | 268줄 · 14,467 B | 카드 컨트롤·도크 이동·측정 cache·포커스 정리 |
| `play-input.js` | — | 108줄 · 6,728 B | 입력 분기(순수 판정 + core 변경 하나)·숫자 우선 조건·연습 안내 |
| `play-gesture.js` | — | 185줄 · 7,840 B | 끌기·click 막기·숫자 우선 탭·포인터 종류, 키 배치 cache, 칸 이동 |
| `play-board.js` | — | 199줄 · 8,807 B | 칸 투영(순수)·칸 DOM 쓰기·HUD·판 클래스 |
| `play-controls.js` | — | 258줄 · 12,900 B | 컨트롤 표시 상태(순수)·컨트롤 DOM 쓰기·키 안내 |
| `play-tools.js` | — | 172줄 · 6,259 B | 풀이 도구 명령 14개(닫기 → 변경 → 저장 → 안내 → render) |
| 새 모듈 12개 합 | — | 2,378줄 · 112,671 B | |
| `game.js` + 새 모듈 | 2,991줄 · 125,463 B | 4,305줄 · 188,318 B (+1,314줄 · +62,855 B) | 주석·JSDoc 계약·좁은 인자 목록이 대부분의 증가분 |
| 제품 JS 전체(`js/**/*.js`) | 92파일 · 21,545줄 · 945,708 B | 104파일 · 22,859줄 · 1,008,563 B (+6.1% 줄) | `f9fa2a5..HEAD`에서 바뀐 제품 JS는 `game.js`와 새 12개뿐이다(`main.js` 무변경) |

`mountGame`의 함수 몸 안 상태:

| 항목 | 04 이전 | 최종 |
| --- | --- | --- |
| 최상위 `let`(가변 상태) | 38개 | **9개**: `game`·`paused`·`finished`·`failed`·`editing`·`originalGrid`·`exercise`·`guide`·`intro` — 설계서 §3 "화면 수명 및 전환"의 상태만 남았다 |
| 최상위 `const` | 167개 | 121개 |
| 큰 함수(줄) | `openTools` 279 · `api` 242 · `render` 172 · `onKey` 107 · 칸 생성 97 · `renderResultExtras` 84 · `finish` 77 | `api` 224 · `openTools` 212 · `onKey` 107 · `render` 97 · 칸 생성 64 · `hintForward` 45 · `input` 44 |

옮겨 간 가변 상태 29개: `play-view` 10(`selected`→`head`·`selection`·`inputMode`→`mode`·`multiSelectMode`→`multi`·`activeDigit`·`removeNotes`·`digitFocus`·`candidateMask`·`multiCandidateFocus`→`multiCandidate`·`pickingColor`), `play-view-save` 2(`savedView`·`viewTimer`), `play-hint` 6(`hs`→`shown`·`hintTicket`·`hintAbort`·`findingHintType`·`lastHintState`→`counted`·`ghosted`), `play-gesture` 5(`drag`·`suppressClick`·`digitTap`→`tap`·`lastPointer`·keymap `compiled`), `play-clock` 2(`ticker`, `clock` 인스턴스), `play-result` 1(`resultBusy`), `play-hint-card` 1(`measured`), `play-controls` 1(`keysFor`), 그리고 `frameCounts`·`stagedFrames`는 상태가 아니라 계획 값(`planHint` 결과 → 힌트 세션의 `shown`)이 되었다.

## 3. 공개 API와 상태별 단일 권위 소유자

### `mountGame` 공개 계약(무변경)

인자 13개(`getSettings`·`onChange`·`onAutoCandidates`·`onHintDetail`·`onWin`·`onHome`·`onNext`·`source`·`onFail`·`result`·`manage`·`onCustom`·`announce`)와 반환 API는 04 이전과 같다(`js/main.js`는 `f9fa2a5..HEAD`에서 한 줄도 바뀌지 않았다). 반환 API와 main의 소비처:

| API | main 소비처 | 계약 |
| --- | --- | --- |
| `prepare(level)` | `generateNew`(새 판 만들기 시작)·`startPractice`(연습 만들기) | 시계 idle → 연습·집계 잊기 → 힌트 닫기 → `game=null` → 맥락 저장 취소 → 선택 없음 → pause 해제 → 상태·모드·끌기 초기화 → 로딩 화면·컨트롤 잠금 |
| `edit(board, message)` | 직접 입력 열기(`startEditor` 경로) | 같은 초기화 후 빈 판 생성·`editing=true`·첫 빈칸 선택 → render → 안내 → 포커스. 편집 판은 저장하지 않고 시간도 모으지 않는다 |
| `start(game, {guide, intro})` | main `play`(모든 판 열기의 한 경로) · 안에서 결과 "다시 풀기"(실패)·도구 "처음부터"(`begin`) | `game=next`를 시계 정지 뒤에 바꾼다(앞 판에 시간 bank). 연습 목표가 이미 이뤄졌으면 바로 `finish`. 아니면 idle 해제 → 맥락 복원 또는 첫 빈칸 → `viewSave.mark` → render → 포커스 |
| `leave()` | `enterPlay`(다른 판으로 들어가기 전)·`play`(다른 판일 때)·`exitToMenu` | 힌트 요청 취소 → 편집이면 편집만 끝내고 판 버림 / 아니면 시계 정지 → 진행 중이면 저장 → 맥락 저장 취소 |
| `persist()` | `pagehide`·`archiveToMenu`·`exportBackup` | 시간 bank 후 저장(완료·편집·판 없음이면 아무것도 안 함) |
| `hold`·`release(reason)` | `installBrowserLifecycle`(관리 창·인쇄) | 이유별 중복 검사 뒤 시계 hold/release → render(판 가림) |
| `back()` | 뒤로가기 guard | 힌트 닫기 → 다중 선택 해제 → 숫자 강조 끄기 → 일시정지, 처리 못 하면 false |
| `refresh` | 설정 창 적용·다른 탭 동기화(`tabView`) | `render` 그대로 |
| `current` / `onScreen`(옛 이름 `printable`) | 다른 탭·링크·세션 `playing` / 인쇄·공유 | 완료 판은 `current`에서, 편집 판은 `onScreen`에서 숨긴다 |
| `editing`·`editorChanged`·`notify`·`onShareResult` | 링크 보류·편집 이탈 확인·알림·공유 | 그대로 |
| `elapsed` | (main·시험 모두 소비처 없음) | `playClock.elapsed`를 그대로 내보낸다. 04 이전에도 소비처가 없던 공개 멤버 — 공개 계약 변경 금지라 그대로 둔다 |

### 상태별 권위 소유자(최종)

| 상태 | 단일 소유자 | 밖에서 바꿀 수 있는가 |
| --- | --- | --- |
| 판(숫자·메모 의도·색·되돌리기·체크포인트·`hints`·`elapsed`) | core `Game` 객체(가변 계약 유지). 화면의 지금 판 참조는 `mountGame` `game` 하나 | 조회 스냅숏으로 복제하지 않는다. 새 모듈은 넘겨받은 `g`에 core 함수로만 쓴다 |
| 화면 수명(`paused`·`finished`·`failed`·`editing`·`originalGrid`·연습 `exercise`·`guide`·`intro`) | `mountGame` | 새 모듈에는 읽기 조회(`() => …`)로만 건넨다 |
| 탐색 상태 10개 | `play-view` `createPlayView` | 읽기 속성 + 조작 단위 명령뿐. `selection`은 읽을 때마다 복사본 |
| 맥락 지연 저장(마지막 맥락·타이머) | `play-view-save` | `stamp`·`mark`·`queue`·`cancel`만 |
| 힌트 요청·보이는 힌트·흐린 칸·집계 | `play-hint` `createHintSession` | 보이는 힌트·계획은 받을 때 복사해 얼림. core 힌트·장면 그림은 읽기 전용 참조(얼리지 않음). 결과 반영은 응답 검사와 같은 동기 구간(`settle`) |
| 시계(멈춘 이유·시각·ticker) | `play-clock`(이유·시각은 `app/clock`) | 판 쓰기는 `bank`(지금 판 `elapsed` += 흐른 시간) 하나 |
| 결과 카드 요청 잠금 | `play-result` | `run`·`showWin`·`showFail`만 |
| 카드 측정 cache·도크 | `play-hint-card` | 명령만 |
| 제스처(끌기·click 막기·탭·포인터) | `play-gesture` | `down`·`press`·`click`·`stopDrag`·`forgetTap` |
| 키 안내 cache | `play-controls` `createKeyGuide` | `render(keymap)`만 |
| 저장 세션·설정 | `js/app/session.js`(AICO-03) | 화면은 `onChange`·`getSettings`·`onAutoCandidates`로만 닿는다 |

**중복 상태 검토**: `paused`(화면)와 시계의 `pause` 이유, `finished`·판 없음과 시계의 `idle` 이유는 04 이전부터 둘로 표현됐고 늘 같은 자리에서 함께 바뀐다(`pause`·`resume`·`prepare`·`edit`·`start`·`finish`·`fail`). 시계는 "왜 멈췄나", 화면은 "입력을 받나"를 뜻해 합치지 않았다(설계서 §2 독립 축). 힌트의 `view`는 탐색 상태의 복제가 아니라 "힌트 직전 맥락"의 얼린 사본이고 닫을 때 한 번 되돌린다. 그 밖에 두 곳이 같은 값을 쥐는 곳은 찾지 못했다.

**session과 UI의 구분**: session은 화면 상태를 소유하지 않고 판 객체를 복제하지 않는다(AICO-03 계약). 04 동안 `js/app/`·`js/main.js`는 바뀌지 않았다.

## 4. import graph (스크립트 계산)

실행 import(정적 `import`/`export … from`과 `js/bundle.js`의 동적 `import()`)만 센다. JSDoc 타입 `import("…")`는 제외.

| 항목 | 04 이전 | 최종 |
| --- | --- | --- |
| 파일·간선 | 92 · 356 | 104 · 393 |
| 순환(SCC) | 1개: `ui/components.js` ↔ `ui/dom.js` ↔ `ui/select.js` | **같은 1개** — 새 순환 없음 |
| core → app/ui | 0 | 0 |
| `game.js`를 import하는 파일 | `main.js` | `main.js` |

새 모듈의 실행 import(최종):

```
game.js ─▶ play-result · play-clock · play-view · play-view-save · play-hint · play-hint-card · play-hint-frames
           · play-input · play-gesture · play-board · play-controls · play-tools  (+ 기존 ui·core)
play-controls ─▶ play-board          play-hint-card ─▶ play-hint-frames
play-view, play-view-save, play-tools, play-input ─▶ core만(또는 없음)
play-board ─▶ core/game, core/sudoku, ui/puzzle-names(levelName), ui/dom(el) — 기존 ui 모듈, 새 하위 모듈 아님
play-clock ─▶ app/clock, core/time   play-hint ─▶ app/generate-client, core   play-gesture ─▶ input/keymap, core/sudoku
```

`game.js`만 새 모듈을 조립한다(하위 모듈끼리의 import는 순수 계획·투영 재사용 두 줄뿐, 서로의 상태를 import하지 않는다). 공유 context·이벤트 버스·범용 dispatch는 없다. 계산 스크립트는 저장소에 두지 않았다(재현: 위 규칙으로 `js/**/*.js`의 `from "./…"`를 모아 Tarjan SCC).

## 5. 대표 기능별 진입 파일과 필요한 문맥·시험

"이전"은 모두 `game.js`(2,991줄 한 클로저) 안의 구간이었다. 아래 "최종"의 진입 파일 크기는 처음 열 파일의 크기일 뿐이다(대리 지표 — 토큰 미측정).

| 기능 | 최종 진입 | 함께 볼 문맥 | 국소 시험 |
| --- | --- | --- | --- |
| 숫자·메모·지우기 규칙 | `play-input.js` `enterValue`(108줄) | `game.js` `input`(완료·실패·저장 순서) | `unit/play-input`, `unit/candidates` |
| 칸 모양(메모·ARIA·tabindex) | `play-board.js` `projectBoard`(199줄) | `game.js` `render` 판 구간 | `unit/play-board`, `browser/play-render` |
| 버튼 눌림·꺼짐·이름 | `play-controls.js` `controlsView`(258줄) | `game.js` 컨트롤 생성·`controlRefs` | `unit/play-controls`, `browser/play-render` |
| 힌트 요청·취소·늦은 응답 | `play-hint.js` `begin`·`cancel`(228줄) | `game.js` `hintForward`·`clearHint` | `unit/play-hint`, `browser/hint` |
| 힌트 장면·단계적 공개 | `play-hint-frames.js` `planHint`(238줄) | `core/hint-explanation.js`(크다 — 심볼로) | `unit/play-hint-frames`, `browser/hint-scene` |
| 힌트 카드 자리·포커스 | `play-hint-card.js`(268줄) | `game.js` `showHint` | `browser/hint`, `browser/layout` |
| 끌기·숫자 우선 탭 | `play-gesture.js`(185줄) | `game.js` 칸 리스너(`cells`) | `unit/play-gesture`, `browser/play` |
| 선택·모드 상태 | `play-view.js`(286줄) | `game.js` 조건 검사 | `unit/play-view` |
| 맥락 저장 600ms | `play-view-save.js`(61줄) | `game.js` `saveGame` | `unit/play-view-save`, `browser/progress` |
| 시계·HUD 시간 | `play-clock.js`(80줄) | `game.js` `pause`·`resume`·visibility·수명 | `unit/play-clock`, `browser/progress` |
| 결과 카드 | `play-result.js`(295줄) | `game.js` `finish`·`fail` | `browser/cycle`, `browser/lifecycle` |
| 풀이 도구 명령 | `play-tools.js`(172줄) | `game.js` `openTools`(창 조립 212줄) | `unit/play-tools`, `browser/play-render` |
| 화면 수명·전환 | `game.js` `api`(224줄) | `main.js` 소비처 | `browser/cycle`·`lifecycle`·`progress`·`home` |
| 키 우선순위 | `game.js` `onKey`(107줄) | `play-gesture.js` `keyActions` | `browser/play` "키 동작\(AICO-04D\)" |

## 6. 시험 수와 배포본

| 항목 | 04 이전 `f9fa2a5` | 최종 | 증가 |
| --- | --- | --- | --- |
| unit(실행 수) | 425 | 510 | +85 — 새 파일 10개: play-board 8·clock 5·controls 7·gesture 8·hint-frames 6·hint 13·input 11·tools 10·view-save 6·view 11 |
| browser(실행 수) | 171 | 189 | +18 — `play-render` 12(새 파일, 86 스냅숏) · `cycle` +1 · `hint` +2 · `play` +2 · `progress` +1 |
| 기존 시험 | — | 삭제·이름·단언·timeout·retry·skip 변경 없음 | `unit/build`의 크기 한도 450→800 KiB는 04 기간에 사용자 지시로 바뀐 것(`7324337`)이고 그대로 둔다 |
| 배포본 `deploy/index.html` | 458,297 B (JS 376,388) | 468,281 B (JS 386,372) | +9,984 B(+2.2%) · 한도 800 KiB(819,200 B) 안 |

브라우저 기준 실행 결과와 최종 HEAD 결과는 [CURRENT](work/CURRENT.md) "최종 검증"과 PR #117에 적는다(간헐 실패는 §9).

## 7. 화면 생명주기 검토 (04F F1)

**순서 보존**: `prepare`·`edit`·`start`·`leave`·`persist`·`hold`·`release`·`back`의 문장 순서를 `f9fa2a5`와 한 줄씩 대조했다. 필드별 초기화(`inputMode`…`multiSelectMode`·`drag`)가 같은 자리의 `nav.reset()`·`gesture.stopDrag()`로, `lastHintState = ""`가 `hintSession.forget()`으로, `clearTimeout(viewTimer)`가 `viewSave.cancel()`로, `savedView = …`가 `viewSave.mark()`로 바뀌었을 뿐 순서는 같다. `nav.reset()`이 비우는 필드 8개는 이전 초기화 목록과 같다(선택은 각 수명 함수가 따로 정한다 — 이전과 같다).

**리스너·타이머 수**: 이전 `game.js` 리스너 26개 = 최종 `game.js` 16 + `play-gesture` 7 + `play-hint-card` 3. 모두 `mountGame`이 한 번 불릴 때 한 번 달리고(`main.js`가 한 번 부른다) 떼지 않는다(이전과 같다). 타이머: 250ms ticker 1(`play-clock`), 맥락 저장 1(`play-view-save`), click 막기 해제 0ms(`play-gesture`, 이전 두 곳 → 한 함수), ResizeObserver 2(`play-hint-card`) — 종류·주기 그대로.

**판 전환 사이 오염 방지(확인한 것)**:

| 늦게 오는 것 | 막는 곳 | 근거 |
| --- | --- | --- |
| Worker 힌트 응답 | `prepare`·`edit`·`start`의 `clearHint` → `cancel`(번호 증가·abort), `leave` → `cancelHintRequest`, 응답 때 `game === targetGame`·revision·일시정지·완료·편집 검사가 반영과 같은 동기 구간 | `unit/play-hint`(취소·경쟁·판 검사·Promise 경계), `browser/hint`; 04F 탐색: 힌트 찾는 중 공유 링크로 새 판 → 새 판 `hints` 0·안내 없음 |
| 맥락 저장 600ms | `prepare`·`start`·`leave`의 `cancel`, 타이머가 돌 때 `current() === g`(편집·완료·판 없음이면 null) | `unit/play-view-save`. `edit`은 `cancel`하지 않지만 편집 중 `current()`가 null이라 버려진다(이전과 같다) |
| 숫자 우선 탭 | click 때 `tap.game === game` | `unit/play-gesture`; 수명 함수는 `forgetTap`을 부르지 않는다(이전과 같다) |
| 끌기 | 수명 함수·완료·실패·힌트의 `stopDrag`, pointermove 때 `blocked()` | `unit/play-gesture` |
| 완료 기록(`onWin` await) | await 뒤 `game !== won`이면 결과 카드를 보이지 않는다 | `browser/cycle`·`lifecycle` |
| 결과 카드 새 판 요청 | `busy` 잠금, 실패 시 카드가 보일 때만 안내 | `browser/cycle` "결과 카드 잠금" |
| 시계 ticker·bank | `start`는 `playClock.stop()` 뒤에 `game = next` → 흐른 시간은 앞 판에 모인다. 편집 판·판 없음은 버림 | `unit/play-clock`, `browser/progress` |
| 칸 옆 숫자판 | render 1단계가 판이 막히면 닫는다. 04F 탐색: 숫자판을 연 채 공유 링크로 새 판 → 닫혀 있음 | (관찰만, 새 시험 없음) |

**`prepare`의 로딩 컨트롤 초기화 재사용 검토**: `prepare`는 컨트롤 25종을 하나씩 `disabled`로 두고 숫자 현황의 글·눌림·`is-done`을 비운다. `controlsView`·`drawControls`는 지금 판(`g`)과 보이는 메모를 받아 상태를 정하는 함수라 판이 없는 로딩 상태를 표현하려면 "판 없음" 분기나 가짜 판이 필요하다 — 순수 규칙에 수명 상태를 섞게 된다. 대상 목록을 `controlRefs`에서 뽑는 방법도 목록·순서를 바꾸는 일이라 얻는 것이 없다. **통합하지 않았다**(억지 통합 금지). UI-03이 컨트롤 묶음을 다시 짤 때 이 목록을 함께 본다(§10).

## 8. 04F 보완 (F3)

1. **`browser/play-render` Shift 클릭**: "다중 선택 모드" 직전의 `.click({ modifiers: ["Shift"] }).catch(() => {})`를 지웠다. 클릭 전(다중 선택 모드 눌림, 선택 `[d]`)과 뒤(선택 `[a, d]`)를 단언한다. 기대값은 바꾸지 않았다 — 같은 시험·기대값이 기준 `7e7403e`(기대값을 만든 코드)와 최종 코드 모두에서 12/12 통과했으므로 클릭은 원래도 성공했고 기대값은 실제 `[a, d]` 화면이다. 변이: pointerdown의 `additive`를 `false`로 → 새 단언이 실패.
2. **스냅숏 원문 파일 이름**: 어긋날 때 원문을 적는 파일 이름이 `name.replace(/\W+/g, "-")`라 한글 시나리오 86개가 파일 7개로 겹쳐(70개가 `play-render--.txt`) 서로 덮어썼다. 글자·숫자를 살리는 이름(86개 → 86파일)으로 고치고, 전후 전체 비교용 `PLAY_RENDER_DUMP`를 더했다(판정·기대값 그대로).
3. **`play-tools` 메모 해제 순서**: 04E가 `changed(autoCandidates() ? …)`로 옮기며 설정 읽기가 저장 **앞**으로 왔다. 저장(`onChange` → `stampPlayed`·`session.persistGame`)은 설정을 바꾸지 않아 결과는 같았지만, 저장이 던지면 이전에는 읽지 않던 설정을 읽는 차이가 있었다. 이전 순서(저장 → 읽기 → 안내 → render)로 되돌렸다. 새 unit 계약 시험 1개(04E 코드로 되돌리면 실패).
4. **복사의 Promise 경계**: `tools.copy`(async)가 끼어 클립보드 결과 뒤 창 DOM 갱신까지 microtask가 1~2개 늘었다. 그 사이에는 다른 microtask만 끼고 사용자 입력·타이머·그리기(모두 task)는 끼지 못한다. `copyText`는 던지지 않는다(`catch` → `false`). 고치지 않았다.
5. **04D 제스처 대입과 render 순서**: 이전에는 `digitTap`·`suppressClick`·`drag`를 정한 뒤 render, 지금은 render 뒤 `gesture.press`. render는 제스처 상태를 읽지 않고(판·탐색·힌트·시계만), 동기 render 안에서 window의 pointer·blur 리스너가 불릴 일이 없다(요소 blur는 window로 버블하지 않는다). 관찰 가능한 차이 없음 — `unit/play-gesture`·`browser/play`·`play-render`.
6. **04E `dropStaleView`와 판 클래스 순서**: `removeNotes` 정리가 render 중간(컨트롤 구간)에서 2단계로 올라왔다. 이전 코드에서 그 사이 `removeNotes`를 읽는 곳은 없다(읽는 곳은 `removeBtn` `aria-pressed`·`noteKeyState` — 모두 뒤; 칸 옆 숫자판 갱신은 이전에도 앞). 판 클래스 토글이 한 곳에 모였지만 render 안의 레이아웃 읽기는 `card.place()`(클래스 토글보다 앞, 이전과 같다)뿐이라 결과가 같다.

## 9. 보존 근거·미검증·알려진 위험

**보존 근거**: `main.js`·`js/app/`·HTML·CSS·저장 포맷 무변경(`git diff f9fa2a5 HEAD`), 기존 시험 무변경(새 시험만), `browser/play-render` 86 스냅숏이 리팩터링 전(`7e7403e`) 화면 DOM과 같음, `browser/layout` 3 viewport 판 좌표(≤1px)·버튼 가운데·가로 넘침, `unit/design-rules`(허용 목록·hidden 목록 불변, 칸 생성 예외 `js/ui/game.js:cell` 그대로).

**미검증**: 실제 저장 공간 부족에서의 도구 명령(시험은 가짜 거절), 실제 휴대폰 기기의 터치(Playwright 터치 에뮬레이션만), `onWin` await 중 같은 판 객체로 다시 `start`되는 경로(정상 UI로는 만들기 어렵고 시험 없음), 토큰 절감(AICO-09).

**알려진 위험(기록만 — 이번에 고치지 않았다)**:

1. **배우기 안내가 직접 입력으로 샌다(기존 결함, 04F에서 재현)**: `edit()`은 `exercise`만 비우고 `guide`·`intro`를 비우지 않는다. 따라 하며 배우기 판을 연 뒤 직접 입력을 열고 숫자를 넣으면 `clearHint("")`가 남은 `guide`를 판 아래 알림에 보인다. 기준 `f9fa2a5`에서도 같은 결과로 재현했다(04가 만든 회귀가 아니다). 영향: 직접 입력 화면의 안내 글 한 줄(판·저장·기록 무관). 고치려면 `edit()`에서 `guide = intro = ""`(제품 동작 변경이라 별도 작업).
2. **브라우저 간헐 실패(해결했다고 주장하지 않는다)**: `storage` "같은 마지막 수를 동시에 완료하거나 오래된 탭에서 완료해도 한 번만 기록한다"(두 탭 저장 잠금 경쟁, 04E에서 기준 코드도 8병렬 중 1회 실패), `storage` S03-F3 "실제 저장 공간 부족"(1회, 재현 안 됨), `home` "같은 번호로 이어서 풀고 색칠만 한 판도 보관했다가 다시 연다"(`page.reload: net::ERR_ABORTED`, 원인 미확정), 퀴즈 재개 계열. 04F CI(`8c1d61a`) 첫 실행에서 `play` "풀이 도구: 후보 다시 계산·자동 후보·체크포인트는 각각의 상태를 지킨다"가 같은 `page.reload: net::ERR_ABORTED`(Esc로 메뉴 직후 reload)로 실패했고 재실행은 통과했다 — 로컬 8병렬 HEAD·기준 각 16회 모두 통과(재현 못 함). 유력한 경로는 메뉴로 갈 때 `syncBackGuard`의 비동기 `history.back()`이 바로 뒤 reload를 끊는 것(미확정). 최종 HEAD CI가 권위다.
3. **`play-render` 기대값은 해시다**: 표현을 일부러 바꾸면 다시 만들어야 한다(아래 절차).
4. **`elapsed` 공개 멤버의 소비처 없음**: 지우면 공개 계약 변경이라 그대로 둔다.
5. **`controlsView` 입력 22개·`BoardFrame` 11개·`controlRefs` 32개**: 읽기 값·DOM 핸들 묶음이다(상태·콜백 없음). UI-03이 컨트롤 구성을 바꾸면 함께 바뀐다.

### 화면 스냅숏 비교 (`browser/play-render`)

- **판정**: 시나리오마다 `#stage` outerHTML + 포커스·`#sr-status`·열린 풀이 도구 창의 글(시계 칸 비움)을 SHA-256 앞 16자리로 `tests/fixtures/play-render.golden.json`과 비교한다. 어긋나면 그 시나리오의 원문을 `$TMPDIR/play-render-<시나리오>.txt`에 적고 실패한다.
- **원문 전후 비교**(리팩터링이 화면을 바꿨는지, 의도한 변경이 어디까지인지):

  ```bash
  git worktree add ../sudoku-base <기준 SHA>
  ```

  ```bash
  cp tests/browser/play-render.test.mjs ../sudoku-base/tests/browser/ && cp tests/fixtures/play-render.golden.json ../sudoku-base/tests/fixtures/
  ```

  ```bash
  (cd ../sudoku-base && npm ci && PLAY_RENDER_DUMP=/tmp/render-base node --test tests/browser/play-render.test.mjs)
  ```

  ```bash
  PLAY_RENDER_DUMP=/tmp/render-head node --test tests/browser/play-render.test.mjs
  ```

  ```bash
  diff -r /tmp/render-base /tmp/render-head
  ```

  기준 쪽에 같은 시험 파일을 복사하는 이유: 시나리오(조작)가 같아야 원문이 비교된다. 기준 코드에 없는 기능을 쓰는 시나리오는 기준 쪽에서 실패한다 — 그 시나리오만 따로 본다.
- **`UPDATE_GOLDEN=1`을 써도 되는 때**: 화면 표현을 **일부러** 바꾸는 작업(UI-03~06 등)에서, 위 원문 diff로 바뀐 줄이 의도한 변경뿐임을 확인한 뒤에만. 두 번 만들어 같은 값인지 확인하고, 기대값 갱신은 따로 커밋하며 PR에 바뀐 시나리오 이름과 이유를 적는다. 동작 보존 리팩터링(AICO)에서 실패를 없애려고 쓰지 않는다.

## 10. UI-03~06에서 재사용할 경계와 충돌 위험

| 경계 | 재사용 | 충돌 위험 |
| --- | --- | --- |
| `play-board` `projectBoard`·`boardHighlights` | 칸 모양 규칙(메모 종류·ARIA·tabindex)은 Workbench 배치와 무관하게 그대로 | 판 DOM 구조(`.cell` 안 메모 격자)를 바꾸면 `drawCell`·`notesGrid`와 스냅숏이 함께 바뀐다 |
| `play-controls` `controlsView` | 꺼짐·눌림·이름 규칙(잠금·힌트·편집·색칠·숫자 우선)을 새 배치에서도 | `drawControls`·`drawActions`·`controlRefs`는 지금 DOM 구조에 묶였다. `prepare`의 로딩 잠금 목록(§7)도 함께 고친다 |
| `play-tools` 명령 | UI-03 도구 재분류 때 버튼만 다시 배치하고 명령은 그대로 | 창 조립(`openTools`)은 `game.js`에 남아 있다 — UI-03이 다시 짤 자리 |
| `play-hint-card`·`play-hint-frames`·`play-hint` | 힌트 장면·세션은 그대로, 카드 배치(도크)만 바뀔 수 있다 | 도크 이동·측정 cache(`place`·`layout`)는 지금 레이아웃 가정(넓은/좁은 도크)에 묶였다 |
| `play-view`·`play-view-save` | 탐색 상태와 저장(v4 view)은 UI와 독립 | 새 입력 모드·강조를 더하면 PlayView(저장 포맷) 변경 여부를 먼저 정해야 한다 |
| `play-gesture`·`play-input` | 입력 규칙·제스처는 배치와 독립 | 칸 생성·리스너는 `game.js`(디자인 규칙 예외 경로 `js/ui/game.js:cell`) — 옮기면 예외 경로도 같이 |
| `game.js` 수명(`api`) | 그대로 | UI-04~05(설정·학습 화면)는 `main.js` 화면 전환과 `start`/`leave` 소비처를 함께 본다 |

다음 작업 주의: UI 트랙과 AICO-05/06은 같은 파일을 동시에 바꾸지 않는다. AICO-05(힌트 설명 코어)는 `play-hint-frames`가 쓰는 `explainStepForDetail`·장면 모양을 보존해야 `browser/play-render` 힌트 시나리오가 그대로다. 위 §9 위험 1은 별도 제품 수정 작업으로 다룬다.
