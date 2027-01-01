# 정적 HTML 탐색 지도

`index.html`(약 230줄, 정적 진입점)의 **영역마다 누가 채우고 어디서 꾸미고 무엇이 지키는지**만 적는다(AICO-06C). HTML을 다시 설명하지 않는다 — 구조는 파일을 열면 보이고, 이 지도는 기능별 **진입점**이다. 심볼·시험은 [기능 지도](FEATURE_MAP.md), 스타일 구간은 [CSS 지도](CSS_MAP.md)(`파일:줄` 표기와 줄 번호의 약속은 거기와 같다 — 제목 주석·id를 검색어로 쓴다).

- DOM 구조·id·class·`data-*`·ARIA·`hidden`·`inert`·`tabindex`·버튼 자식 순서는 시험과 JS가 기대는 계약이다. 영역을 옮기거나 id를 바꾸지 않는다. `index.html`을 조립·분할하지 않는다(HTML 템플릿·fetch 조립·Shadow DOM 없음) — 빌드가 이 파일 하나를 읽는다(`tools/build.mjs`).
- 버튼은 `[<span data-icon>] [<span class="btn-label">] [<small class="btn-meta">] [<kbd>]` 구조를 지킨다(AGENTS.md). 런타임이 만드는 컨트롤은 `js/ui/components.js`가 만든다.
- 칸 안의 내용(판 칸 `.cell`, 패드 키, 힌트 SVG 등)은 JS가 그린다 — HTML에는 빈 컨테이너만 있다. 그 그림의 소유자는 아래 표의 모듈이다.
- 단일 HTML 배포본에서는 소스의 **한 줄짜리 `<!-- … -->` 주석 줄이 지워진다**(`tools/build.mjs`). 주석을 고쳐도 배포본 바이트는 같다.

## 1. 문서 머리와 진입

| 영역 | id · class | 소유 | CSS | 검증 |
| --- | --- | --- | --- | --- |
| 스타일시트 링크 10개 | `<link rel="stylesheet">` | `tools/build.mjs` `cssHrefs`·`build`(링크 순서대로 이어 minify해 `<style>` 하나로) | 순서 = 우선순위, [CSS_MAP §1](CSS_MAP.md) | `unit/stylesheet-links`, `unit/build`, `browser/source-pages`(소스 서버에서 두 HTML 로딩)·`browser/pages` |
| 첫 그림 | `<script id="first-paint">`(head, 스타일시트 뒤) — `html[data-scheme]`·`[data-theme]`·`meta[name="theme-color"]`를 저장값에서 먼저 칠한다(읽기만) | 인라인. 조건은 `js/core/themes.js`와 같고 이후는 `js/main.js` `applyLook` | `tokens.css` | `unit/themes`(대조), `browser/themes` "첫 그림" |
| 앱 진입 | `<script type="module" src="./js/main.js">` | `js/main.js`(저장소 한 개 → `createSession` → `mountHome`·`mountGame`), 배포본은 `js/bundle.js` IIFE | — | `unit/build`, `browser/home`(오류·외부 요청 0) |
| 힌트 견본(개발용) | `hint-preview.html` | `js/hint-preview/main.js` — `index.html`과 같은 CSS 9개(print 제외) + 자기 inline `.preview*` | `play-hint`·`play`의 판을 재사용 | `unit/stylesheet-links`, `browser/source-pages` |

## 2. 머리글과 첫 화면

| 영역 | id · class | 소유(JS) | CSS | 검증 |
| --- | --- | --- | --- | --- |
| 머리글 | `.app-header`, `#go-home`(로고, 7회 누르면 이스터 에그), `#session-title`, `.header-actions` | `js/main.js`(홈 이동·제목·`open-help`·`open-settings` 연결), `ui/game.js`(게임 중 `#share-game`·`#open-game-menu` 상태와 "이 판" 창 열기) | `shell-home:1-141` | `browser/layout`·`home`·`lifecycle` |
| 저장 경고·저장 상태 창 | `#save-alert`(`.is-invisible`로 자리 유지), `#save-status`(dialog) | `ui/save-status.js` `mountSaveStatus` | `shell-home` `.save-alert`, `dialog-features` `.save-actions` | `browser/storage`·`play-render` |
| 화면 전환 | `body[data-screen]`, `#menu.home`, `#stage.stage` | `js/main.js` `showMenu`·`enterPlay`·`exitToMenu`, `ui/browser-lifecycle.js` | `shell-home:142-147` | `browser/home`·`cycle`·`play` |
| 첫 화면 탭·받은 퍼즐 | `.home-top`, `#home-tabs-slot`(→ `#home-tabs`), `#link-row`, `#menu-notice`, 블록의 `data-tab`(고르지 않은 탭은 `inert`) | `ui/home.js` `HOME_TABS`·`selectTab`·`focusReturn` | `shell-home:191-278` | `browser/home-settings`·`home` |
| 플레이 탭(대표 카드·난이도·보관함·번호·직접 입력·학습지) | `#home-new`, `#home-other`(`#open-library`), `#home-more`(`#tutorial-row`·`#open-worksheet`), `#continue-card`·`#continue-*`, `#daily-card`·`#daily-*`, `#mode-list`, `#open-panel-number`·`#open-by-number`, `#open-panel-custom`·`#custom-input`(`inert` 탭) | `ui/home.js` `mountHome`, `#tutorial-quick`은 `js/main.js` | `shell-home:280-493`, 목록 줄 `controls:575-804` | `browser/home`·`convenience`·`cycle`·`storage` |
| 학습·기록 탭 | `#home-learn`(`#learn-tutorial-row`·`#course-row`·`#glossary-row`·`#quiz-row`), `#home-records` `.tool-list`(`#open-history`·`#open-records`·`#open-calendar`) | 줄 내용 `ui/tutorial.js` `tutorialRow`·`ui/course.js` `courseRow`·`ui/glossary.js` `glossaryRow`·`ui/quiz.js` `quizRow`(`js/main.js`가 채움), 도구 줄 클릭·`*-meta` 글은 `js/main.js` | 도구 줄 `controls:788-849`, `.menu-list` `controls:575-804` | `browser/home`·`home-settings`·`learning-flows`·`layout` |

## 3. 풀이 화면(`#stage`)

풀이 화면의 소유자는 `ui/game.js` `mountGame` 하나이고, 아래 하위 모듈을 여기서만 조립한다([FEATURE_MAP "풀이 화면 수명·조립"](FEATURE_MAP.md)). 영역별 그림·표현 소유자는 다음과 같다.

| 영역 | id · class | 소유(JS) | CSS | 검증 |
| --- | --- | --- | --- | --- |
| 자리 | `.stage` = `.hud` · `.board-column` · `.stage-side`(문서 순서 = 화면 순서: 계기판 → 판·숫자 현황 → 패드·도구 → 힌트 → 보조 줄 → 키 안내. 짧은 가로 화면은 `ui/play-hint-card.js` `place`가 계기판·좁은 도크를 옮긴다) | `ui/game.js`, `ui/play-hint-card.js` | `play:1-74`, `@24`·`@34` | `browser/layout`(문서 좌표 불변)·`play` |
| 판 | `.board-wrap` > `#board`(`role=grid`) | `ui/play-board.js` `projectBoard`·`drawCell`, `ui/board-lines.js`(SVG 선·칸 바탕), `ui/play-gesture.js`(포인터), `ui/static-board.js`(읽기 전용 판) | `play:75-298` | `browser/play`·`play-render`·`hint-scene`, `unit/play-board` |
| 계기판·일시정지 | `.hud`(`#hud-*`), 시간 칸 전체를 덮는 `#hud-pause`>`#pause` | `ui/play-board.js` `projectHud`(값), `ui/game.js`(쓰기), `ui/play-clock.js` `createPlayClock`(`#hud-time`) | `play:290-371`, `@361` | `browser/progress`·`play-render` |
| 힌트 도구·설명 카드 | `#hint-panel`>`.hint-buttons`(`#hint`·`#hint-step`·`#hypothesis`·`#open-play-tools`), `#hint-card`(`#hint-head`·`#hint-text`·`#hint-nav`), `#hint-feedback` | 카드 `ui/play-hint-card.js` `createHintCard`, 세션 `ui/play-hint.js` `createHintSession`, 장면 `ui/play-hint-frames.js` `planHint`·`ui/hint-timeline.js`·`hint-overlay.js`·`hint-peek.js`, 버튼 연결 `ui/game.js` `showHint` | `play-hint:1-210` | `browser/hint`·`hint-scene`·`convenience`, `unit/play-hint-*` |
| **두 hint dock** | `#hint-dock.hint-dock-side`(넓은 화면, 키 안내 위), `#hint-dock-pad.hint-dock-pad`(좁은 화면은 `.board-wrap` 안 — 판 바로 아래에 겹친다, 짧은 가로는 `#input-controls` 앞) | `ui/play-hint-card.js` `place`·`layout`(카드를 둘 중 한 곳에 옮김, ResizeObserver) | `play-hint:523-586`, 조건 `@560`·`@574`(반대 조건), 터치 배치 `play-overrides:233-395` | `browser/hint-scene`·`hint`·`layout` |
| 숫자 현황·색 견본 | `.strip-slot`>`#digit-strip`·`#color-strip`(겹쳐 두고 `.is-invisible`. 숫자 패드가 보이면 줄째 없다 — 패드 키가 겸한다) | `ui/play-controls.js` `controlsView`·`drawControls`, `ui/game.js` | `play-overrides:1-24`, `106-161`, 보임 `play:847-876` | `browser/play`·`play-render` |
| 직접 입력(편집) | `#edit-bar`(`.stage-side` 첫 자식) · 입력 중 숨기는 도구·패드 남은 개수 | `ui/game.js`(`edit`·편집 버튼), `ui/play-controls.js`(패드 키), `js/main.js` | `play-overrides:162-232`, `.stage.is-editing` | `browser/home`("직접 입력") |
| 보조 줄(모드마다 내용만 바뀐다) | `#mode-tools`>`#view-tools`(`#view-kind`·`#candidate-tools` — 후보 개수는 넓은 화면 `#candidate-count-2`·`-3`, 좁은 화면 `#candidate-count-cycle`)·`#multi-tools`·`#color-tools`(`#color-pick`)·`#hypothesis-tools`(`#hypothesis-commit`·`#hypothesis-discard`) | `ui/play-controls.js` `auxMode`·`showAux`, 버튼 `ui/game.js` | `play:483-657` | `browser/play-controls`·`view-row-space`·`hypothesis`, `unit/play-controls` |
| 숫자 패드·도구 묶음 | `#input-controls`>`#pad`·`#play-controls`(`#undo`·`#redo`·`#note-mode`·`#multi-select`·`#color-mode`·`#view-mode`) | `ui/play-controls.js` `controlsView`·`drawControls`·`drawActions`, 키 반응 `ui/game.js` `onKey`·`enterDigit` | `play:393-657`, `@577`·`@595` | `browser/play`·`play-controls`·`layout`, `unit/play-controls` |
| 키보드 안내 | `#key-guide.keys`(`#key-guide-mode`·`#key-guide-rows`) | `ui/play-controls.js` `createKeyGuide`(keymap이 바뀔 때만) | `play:847-922` + 공유 `.keys`·`.keys-label`(`dialog-features:92-110`, 조작법 창과 같은 클래스) | `browser/play`·`layout`·`hint-scene` |
| 가림·만드는 중 | `#pause-card`(`hidden`)·`#loading-card` | 가림·일시정지 `ui/game.js`, 만드는 중 `ui/game.js`·`js/main.js` | `play:820-846`, `972-985` | `browser/progress`·`home`("전문가") |
| 결과 패널 | `#result-card`(`<section>`, `.stage-side` 안 `#input-controls` 앞, `hidden`)·`#result-*`·`#result-extra`(`#result-back` 복귀)·`#result-more-slot`(`#result-more`). 보이는 동안 `.stage-side`의 나머지와 `.strip-slot`은 CSS `:has()`가 뺀다. 보조 행동·새 업적 전체·퍼즐 분석은 창 `#result-tools` | `ui/play-result.js` `createResultCard`, 완료·실패 순서 `ui/game.js` `finish`·`fail`, 공유 등 알림 `notify` | `play:566-726`, `886-909` | `browser/result-panel`·`cycle`·`screens`·`lifecycle`, `unit/play-result` |
| 칸 옆 숫자판 | (HTML에 없음 — 런타임) | `ui/cell-picker.js` `createCellPicker` | `play-overrides:402-456` | `browser/play` |
| 스크린 리더 안내 | `#sr-status`(`aria-live`) | `js/main.js`(`announce`) | `base` `.sr-only` | `browser/play`·`hint` |

## 4. 대화상자 17개와 인쇄 출력

`<dialog>`는 모두 빈 껍데기이고, 내용은 열 때 `ui/dialog-layout.js` `fillDialog`(머리·탭·몸통·바닥)가 채운다(17개 모두). 열기 함수 연결은 `js/main.js`(`openHistory`·`openCourse` 등을 부르고, 풀이 도구·이 판·저장 상태는 각 모듈이 `$("play-tools")`·`$("game-menu")`·`$("save-status")`로 직접 잡는다). 틀·탭·설정 줄은 `components`, 기능별 내용은 `dialog-features`이다(양쪽 구간은 [CSS_MAP §2.2·2.2b](CSS_MAP.md)). 아래 JS는 모두 `js/ui/`.

| dialog id | 채우는 모듈 · 심볼 | 기능별 CSS | 검증 |
| --- | --- | --- | --- |
| `#settings` | `dialogs.js` `mountSettings`(탭: 플레이·화면·조작·힌트·데이터, 백업·기록 지우기는 데이터 `dataSections`), 키 칸 `ui/keycap.js`·`input/keymap.js` | `components:597-704`(설정 줄·키 설정 표), 컨트롤 `controls:850-906` | `browser/cycle`·`convenience`·`home-settings`·`lifecycle`·`storage`(백업), `unit/keymap` |
| `#help` | `dialogs.js` `openHelp`(조작 안내) | `dialog-features:91-111`(`.keys`는 풀이 화면 `#key-guide`도 쓴다) | `browser/play`("키 동작") |
| `#records`(`.dialog-screen`) | `dialogs.js` `openRecords`(기록·업적, 읽기 전용. `#records-data`가 설정의 데이터를 연다) | `dialog-features:1-90`, `133-198` | `browser/lifecycle`·`storage` |
| `#library`(`.dialog-screen`) | `library.js` `openLibrary` + `list-detail.js` `createEntryDetail`(상세 칸 `#library-detail`) | `components:178-199`(`.library-*`)·`477-596`(목록·상세) | `browser/cycle`·`lifecycle`·`storage`·`screens` |
| `#history`(`.dialog-screen`) | `history.js` `openHistory` + `list-detail.js` `createEntryDetail`(상세 칸 `#history-detail`) | `components:178-199`·`477-596` | `browser/cycle`·`layout`·`screens` |
| `#calendar` | `calendar.js` `openCalendar` | `dialog-features:199-252` | `browser/home`·`cycle` |
| `#tutorial` | `tutorial.js` `openTutorial` | `controls:575-804`(목록 줄) | `browser/learning`·`learning-flows` |
| `#course`(`.dialog-screen`) | `course.js` `openCourse` | `dialog-features:112-132` | `browser/learning`·`learning-flows`·`screens` |
| `#glossary`(`.dialog-screen`) | `glossary.js` `openGlossary`(필터·개수 `.technique-filters`·`.technique-count`) + `list-detail.js` `createListDetail`(넓은 화면은 상세 칸에 `#technique`을 옮겨 연다) | `components:350-377`·`477-596` | `browser/learning`·`learning-flows`·`screens` |
| `#technique`(`.dialog-wide`, `#quiz` 뒤 — 뒤로가기는 문서 순서의 마지막 창부터 닫는다) | `technique.js` `openTechnique`(`pane`: 도감 상세 칸) | `dialog-features:422-452`, `components:275-309` | `browser/learning`·`learning-flows`·`screens` |
| `#quiz`(`.dialog-screen`) | `quiz.js` `openQuiz` | `dialog-features:253-421`, `@293`·`@355` | `browser/learning`·`learning-flows`·`layout`·`screens` |
| `#play-tools` | `game.js` `openTools` + `play-tools.js` `createToolCommands`(풀이 중에도 시계를 멈추지 않는 유일한 창, `browser-lifecycle` `SOLVING_DIALOGS`) | `components`(`.dialog-tools`) | `browser/play-render`·`play`·`convenience`·`cycle`·`layout` |
| `#game-menu`("이 판") | `game.js` `openGameMenu` + 같은 `createToolCommands`, 인쇄는 `js/main.js` `onPrint`(안의 `#print-game`). 관리 창이라 시계가 멈춘다 | `components`(`.dialog-tools`·`.copy-slot`) | `browser/play-render`·`progress`·`convenience`·`cycle`·`layout` |
| `#result-tools`("결과 더 보기", `#technique` 앞 — 해법 상세가 위에 열린다) | `play-result.js` `renderMore`(완료할 때마다 새로 채우고 `#result-more`가 연다. 새 판을 여는 행동은 창을 먼저 닫는다) | `components`(`.dialog-tools`), `play:986-1010` | `browser/result-panel`·`cycle`·`screens`·`learning` |
| `#print-dialog` | `print.js` `openPrint`(학습지·미리보기) | `print:1-51` | `browser/layout`(학습지 인쇄) |
| `#puzzle-confirm` | `js/main.js`(진행 중인 판이 있을 때 새 판 확인) | `components`(대화상자 틀) | `browser/home`·`cycle` |
| `#save-status` | `save-status.js` `mountSaveStatus` | `dialog-features:133-141`(`.save-actions`) | `browser/storage`·`play-render` |
| `#print-output`(`aria-hidden`) | `print.js`가 종이 DOM을 채우고 `window.print()` | `print:52-292`, `html:has(#print-output:not(:empty))` `@258 print` | `browser/layout`(PDF 쪽수·좌표)·`source-pages` |

## 5. 알려둘 것

- 풀이 시계를 멈추는 이유(대화상자·인쇄)는 `ui/browser-lifecycle.js`가 `dialog[open]`에서 본다 — 새 대화상자를 더하면 풀이 중에도 시계가 가야 하는지(`SOLVING_DIALOGS`) 정한다.
- `#hint-card`는 풀이 화면에서 `.board-column`의 마지막 근처에 있지만 실제 자리는 `layout`이 두 dock 중 하나로 옮긴다. 두 dock과 카드 순서를 HTML에서 바꾸지 않는다(포커스 순서·`hint-scene` 픽셀).
- 제품 JS 주석의 옛 `game.css` 참조(`js/ui/board-lines.js`·`hint-timeline.js`·`app/settings.js`)는 06D가 실제 파일로 고쳤다(주석만). 역사 문서의 옛 줄은 [CSS_MAP §4](CSS_MAP.md)의 대응표로 찾는다.
