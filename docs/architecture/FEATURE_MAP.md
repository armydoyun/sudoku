# 기능 지도

사용자가 요청하는 기능 단위의 **시작점**이다(모듈 전수 목록이 아니다). 현재 존재하는 경로·심볼만 적는다. 검증 범위는 맨 아래.
계약 열은 [contracts/README.md](../contracts/README.md)의 항목 번호 또는 문서 절. 큰 파일은 심볼로 찾아 해당 구간만 읽는다.

| 기능 | 주 소유 (파일 · 심볼) | 보조 | 계약 | 국소 테스트 (`tests/`) | 통합 테스트 |
| --- | --- | --- | --- | --- | --- |
| 게임 세션·완료 | `js/core/game.js` `createGame`·`place`·`isComplete`·`restartGame`·`outOfMistakes` · `js/app/completion.js` `createCompletion`(`planFinish`: 완료 writes 계획) · `js/app/session.js` `createSession`(`activate`·`finishGame`: 실행·재시도·fallback·`pendingFinishes`·winEpoch, `restart`·`failedAttempt`·`discard`·`keepCurrent`) · `js/main.js` `play`·`startNew`·`enterPlay`·`exitToMenu`(화면 연결) | `js/core/ledger.js` `scoreWin`·`summarizeAttempt`·`addHistory`, `js/core/records.js` `recordWin`, `js/ui/game.js` `mountGame`(`finish`·`fail`: Game 변경·`onWin`/`onFail`·save·render 순서), 결과 카드 글·보조 행동·연타 잠금 `js/ui/play-result.js` `createResultCard`·`renderTechniques` | K1, K9 | `unit/game`, `unit/ledger`, `unit/completion`, `unit/session` | `browser/cycle`, `browser/lifecycle`(결과 카드·기록) |
| 선택·키보드·메모·후보 | `js/core/game.js` `legalCandidates`·`displayedNotes`·`logicalCandidates`·`toggleNote(s)`·`fillNotes` · `js/ui/game.js` `onKey`·`shownNotes` | `js/input/keymap.js` `compileKeymap`, `js/app/settings.js`(`autoCandidates`·`autoClearNotes`) | K2 | `unit/candidates`, `unit/game`, `unit/keymap`, `unit/settings` | `browser/convenience`; `browser/play`: "풀이 도구: 후보 다시 계산·자동 후보", "후보 메모: 불가능한 숫자"(자동 후보·비운 칸), "다중 선택\(데스크톱\)", "다중 선택\(터치\)", "메모: N으로 메모 모드", "선택 채우기와 후보 위치 보기", "S07 숫자 우선:", "S07 숫자 우선 마우스", "S07 후보 합집합", "S07 키 반복", "후보 채우기(F)와 메모 확인"; `browser/layout`: "숫자·메모·색칠·후보 위치·다중 선택·힌트를 바꿔도 판의 문서 좌표"(3개 viewport) |
| 탐색 상태·Undo·체크포인트 | `js/core/game.js` `undo`·`redo`·`saveCheckpoint`·`restoreCheckpoint`·`hasProgress` · `js/ui/game.js` `applyView` | `js/main.js`(판별 view 보관) | K3 | `unit/progress`, `unit/game` | `browser/progress` |
| 힌트 및 설명 | `js/core/hint.js` `findHint`·`findNextStep`·`buildScenes` · `js/core/hint-explanation.js` `explainStep`·`explainStepForDetail` · `js/core/logic/`(해법별 파일, 진입 `js/core/logic/index.js`) · `js/core/game.js` `applyHintStep` | 화면: `js/ui/hint-scene.js`·`hint-overlay.js`·`hint-timeline.js`·`hint-peek.js`, `js/ui/game.js` `showHint`·`applyFoundHint`; Worker `js/workers/tasks.js` `runTask`; 견본 `js/hint-preview/main.js` | K4 + `SOLVING_TECHNIQUES.md` "힌트" | `unit/hint`, `unit/logic` | `browser/hint`(탐색·취소·적용), `browser/hint-scene`(장면·근거·픽셀), `browser/learning`(단계적 힌트) |
| 저장·다중 탭·복원 | `js/app/store.js` `createStore`·`LOCK_NAME` · `js/app/storage.js` `KEYS`·`read`·`save`·`parseStored` · `js/app/persistence.js` `createPersistence`(`loadKept`·`readIn`·`restoreStored`·`parseLibrary`·`protect`)·`isFinished`·`libraryValue` · `js/app/session.js` `createSession`(저장 상태 단일 소유: `persistGame`·`saveSettings`·`saveQuiz`·`waitingPractice`·`syncOtherTabs`·`takeOver`·`overlayBackup`·`leave`) · `js/main.js` "저장 상태(S04)" 구간(`tabView`·storage/focus/visibility 이벤트 연결) | `js/ui/save-status.js`, `js/core/game.js` `serializeGame`·`restoreGame` | K5 | `unit/store`, `unit/persistence`, `unit/session`, `unit/compat-v3`(fixtures `storage-v3`·`v4`) | `browser/storage`, `browser/lifecycle`(v4 전환) |
| 퍼즐 생성·직접 입력·일일 | `js/core/generator.js` `generatePuzzle`·`samplePuzzle` · `js/core/custom.js` `checkCustom`·`parsePuzzleText` · `js/core/daily.js` `dailyPuzzle`·`dailySeed` · `js/app/generate-client.js` `requestPuzzle`(요청·취소) · `js/app/generation.js` `createGeneration`(`begin`·`next`·`wanted`·`token`·`signal`: 표시와 AbortController의 단일 소유) | `js/workers/generate.js`·`tasks.js`, `js/core/difficulty.js`, `js/app/links.js` `sharedHash`·`readIncoming`·`writeIncoming`(받은 링크 해시·sessionStorage 보관)·`takeLink`; 화면 흐름 `js/main.js` `enterPlay`·`generateAndPlay`·`switchToNew`·`makePuzzle`·`startCustom`·`startDaily`·`openLink`·`setIncoming` | K6 + `SOLVING_TECHNIQUES.md` "난이도" | `unit/generator`, `unit/custom`, `unit/daily`, `unit/generate-client`, `unit/generation`, `unit/links`, `unit/practice-gen` | `browser/home`(번호·직접 입력·공유·일일·생성 실패), `browser/progress`(생성 취소) |
| 학습·코스·퀴즈·연습 | `js/app/practice-slots.js` `createPracticeSlots`(`slotKey`·`slotValue`·`originOf`·`setOrigin`·`practiced`·`markPracticed`·`keepSlotText`)·`practiceKey`·`tutorialKey`, `js/core/learning.js`, `js/core/course.js` `COURSE`·`courseProgress`, `js/core/quiz-session.js` `newSession`·`advance`, `js/core/practice.js` `createPractice`·`generatePractice`, `js/core/tutorial.js`, `js/core/skills.js` | UI: `js/ui/course.js`·`quiz.js`·`tutorial.js`·`technique.js`·`glossary.js`; `js/main.js` `startPractice`·`startCourse`·`showQuiz` | K7 | `unit/course`, `unit/quiz`, `unit/quiz-session`, `unit/practice`, `unit/practice-slots`, `unit/tutorial`, `unit/skills` | `browser/learning`, `browser/learning-flows`(연습·도감·코스·퀴즈), `browser/progress`(튜토리얼 분리) |
| 기록·보관·백업 | `js/core/records.js`, `js/core/library.js` `viewLibrary`, `js/core/ledger.js`, `js/core/backup.js` `makeBackup`·`readBackup`, `js/app/backup.js` `downloadBackup`·`restoreBackup` · `js/app/collections.js` `createCollections`(`favorites`·`history`·`setFavorite`·`removeFromHistory`: 즐겨찾기·완료 이력 읽기·전환) · `js/app/session.js` `overlayBackup`(미저장 값·미저장 완료를 `completion` `planFinish` preserve=false로 재생) · `js/main.js` `exportBackup`(연결) | `js/core/achievements.js`, UI: `js/ui/library.js`·`history.js`·`calendar.js` | K8 | `unit/library`, `unit/backup`, `unit/ledger`, `unit/completion`, `unit/session`, `unit/collections`, `unit/achievements` | `browser/storage`, `browser/cycle`, `browser/lifecycle`(백업) |
| UI·디자인·화면 전환 | `index.html`, `css/*.css`, `js/ui/components.js`, `js/ui/icons.js`, `docs/DESIGN_SYSTEM.md` · 전환 `js/main.js` `showMenu`·`exitToMenu` · 뒤로가기·관리 창 시계 hold·인쇄 `js/ui/browser-lifecycle.js` `installBrowserLifecycle`(`BACK_KEY`·`ignoredPops`·`syncBackGuard`·`goBackInApp`) | `js/ui/dom.js`·`dialogs.js`·`home.js`, 기준선 `docs/ui-baseline/`, `tools/ui-baseline.mjs` | `DESIGN_SYSTEM.md`, `UI_ARCHITECTURE_*` | `unit/design-rules` | `browser/layout`(가로 넘침·버튼 가운데 맞춤·좌표 안정성·인쇄), `browser/pages`; 뒤로가기·시계 hold(`browser-lifecycle`): `browser/play` "뒤로가기: 게임·대화상자에서는", `browser/progress` "풀이 시계\(4-7\)" |
| 풀이 시계·HUD 시간 | `js/ui/play-clock.js` `createPlayClock`(`hold`·`release`·`stop`·`bank`·`covered`·250ms ticker·`elapsed`) · `js/app/clock.js` `createClock`(멈춘 이유 idle·pause·hidden·dialog·print) | `js/ui/game.js` `mountGame`(`pause`·`resume`·visibility·`prepare`·`edit`·`start`·`leave`·`persist`·공개 `hold`·`release`), `js/ui/browser-lifecycle.js` | K10 | `unit/play-clock`, `unit/progress`("풀이 시계") | `browser/progress` "풀이 시계\(4-7\)", `browser/lifecycle`, `browser/play` "뒤로가기", `browser/layout`(인쇄) |
| 앱 조립·시작 순서 | `js/main.js`(약 1060줄): store 한 개 생성 → `createPersistence`·`createPracticeSlots` → `createSession` → `createCollections` → 화면(`mountHome`·`mountGame`) 연결 → 이벤트(storage·focus·`installBrowserLifecycle`) → 첫 링크 | 상태 소유자: 저장 `js/app/session.js`, 생성 취소 `js/app/generation.js`, 판 화면 `js/ui/game.js` `mountGame`; main에 남은 화면 상태 `courseStep`·`courseFree`·`lastWin`·`incoming`·`shownDay`·`refreshCalendar`·`dayTimer`·`syncQueued` | [AICO_03_RESULT.md](../AICO_03_RESULT.md) | 해당 기능 행의 시험 | `browser/home`·`play`·`progress`·`cycle`(화면 연결 전체) |
| 배포 | `tools/build.mjs` `build`·`replaceOnce`, `js/bundle.js`, `package.json` scripts | `.github/workflows/ci.yml`, `tools/app-icons.mjs` | — | `unit/build` | `browser/pages`, `browser/storage`(file:// 시험) |

## 시험을 좁혀 돌리기

단위: `node --test --test-name-pattern="<이름 일부>" tests/unit/<파일>.test.mjs`(이름은 한글이라 일부만 쓴다). 확인한 예:

```bash
node --test --test-name-pattern="N06|N09|N12" tests/unit/candidates.test.mjs
node --test --test-name-pattern="Worker 힌트|설명 레퍼런스" tests/unit/hint.test.mjs
node --test tests/unit/store.test.mjs
```

브라우저(기능 파일 직접 실행, 확인한 예 — `play` 4개·`hint-scene` 1개. 이전 `build` 한 파일의 "다중 선택|후보 메모" 7개는 `play` 4개 + `layout` 3개로 나뉜다):

```bash
node --test --test-name-pattern="다중 선택|후보 메모" tests/browser/play.test.mjs
node --test --test-name-pattern="힌트 장면 바" tests/browser/hint-scene.test.mjs
node --test tests/browser/storage.test.mjs
```

브라우저 시험은(괄호는 정규식이라 `\(`로 쓴다) Chromium이 필요하고 한 파일을 직접 고를 수 있다(`tests/browser/<기능>.test.mjs`: `home`·`play`·`hint`·`hint-scene`·`learning-flows`·`lifecycle`·`layout` + 기존 `convenience`·`cycle`·`learning`·`progress`·`storage`·`pages`). 같은 `--test-name-pattern`을 쓰되, 바꾼 곳과 닿는 이름만 고른다. 변경을 마치면 전체(`npm run test:unit`, `npm run test:browser`)를 돌린다 — 좁히기는 반복 속도를 위한 것이고 검증을 대신하지 않는다.

## 검증 범위 (이 지도가 확인된 것)

- 확인함: 표의 모든 파일 경로가 저장소에 존재하고, 언급한 심볼이 해당 파일에 `export`되었거나 정의되어 있다(AICO-01 CP4에서 스크립트로 대조). `unit/…`·`browser/…` 파일이 존재한다. 위 세 단위 명령은 실행해 통과했다.
- 확인함(AICO-02, `3d5bd14`): `browser` 13개 파일 전체 171개 실행·통과, 실행 이름은 분리 전과 동일, CI 전체 통과. 실행한 국소 명령은 `play` "다중 선택|후보 메모"(4개), `play`+`layout` 같은 필터(7개), `hint-scene` "힌트 장면 바"(1개)뿐이다.
- 미검증: 위 외 `--test-name-pattern` 조각(`hint`·`home`·`lifecycle`·`learning-flows` 등), `\(`처럼 괄호를 쓴 이름. 줄 번호는 일부러 적지 않는다 — 코드가 움직인다.
- 미래 구조(AICO-03~05의 분리 등)는 적지 않는다. 파일이 나뉘면 이 표를 같은 PR에서 고친다.
