# CSS 탐색 지도

기능의 스타일을 고칠 때 **어느 파일의 어느 구간을 읽을지** 찾는 지도다(AICO-06A 초기본, 06B에서 `game.css`를 4개 파일로 분리, 06C에서 `components.css` 뒤쪽을 `dialog-features.css`로 분리). 규칙 자체의 권위는 `css/*.css`와 [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md)이고, 여기는 위치·소비처·시험·덮어쓰기 관계만 적는다. 대응하는 JS·시험 시작점은 [기능 지도](FEATURE_MAP.md), `index.html` 영역별 소유는 [HTML 지도](HTML_MAP.md).

- **줄 번호는 06C 분리 직후의 각 파일 안 줄**이다(`game.css`는 없어졌고, 옛 `game.css`·옛 `components.css` 줄 N은 §4의 표로 옮긴다 — 옛 문서·주석·PR의 `game.css:N`·`components:N` 참조용). 구간은 모두 완전한 규칙의 연속 범위이고 시작 줄은 구간 제목 주석 또는 첫 규칙이다. 줄은 움직이므로 **제목 주석·첫 selector를 검색어**로 쓴다. CSS 파일을 나누거나 옮기면 같은 PR에서 이 표를 고친다.
- 소비 JS·시험은 구간의 클래스·id가 소스에 나오는 파일을 세어 고른 **시작점**이다(전수가 아니다). 시험 열이 비어 있으면 전용 시험이 없다는 뜻이고, 화면 크기별 가로 넘침·버튼 가운데 맞춤은 `browser/layout`이 공통으로 본다.

## 1. 적용 순서(곧 우선순위)

`index.html`은 아래 순서로 링크하고, `hint-preview.html`(개발용)은 **`print.css`만 뺀 같은 순서** 뒤에 자기 inline `<style>`(`.preview*`)을 둔다. 같은 specificity이면 뒤가 이긴다. 빌드(`tools/build.mjs`)는 이 순서로 `"\n"`을 끼워 이어 붙여 minify한 뒤 첫 링크 자리의 `<style>` 하나로 넣는다. 순서·존재·빌드 포함은 `unit/stylesheet-links`, 소스 서버에서 두 HTML의 실제 로딩은 `browser/source-pages`가 검사한다.

| 순 | 파일 | 줄 | 책임 | 비고 |
| ---: | --- | ---: | --- | --- |
| 1 | `css/tokens.css` | 350 | 변수(색·간격·크기·글꼴)·시스템/명시 화면 색·보상 바탕 테마·reduced motion·판 역할 색 | 값의 권위. 다른 파일은 변수만 쓴다 |
| 2 | `css/base.css` | 128 | 문서 바탕·기본 요소·`[hidden]`·`.is-invisible`·`.sr-only`·아이콘 | |
| 3 | `css/controls.css` | 1071 | 버튼·세그먼트·카드 선택·드롭다운·스위치·슬라이더·글자 입력·목록 줄·도구 줄·키 칸 | 컨트롤 크기·여백·정렬의 **단일 권위**(`design-rules`) |
| 4 | `css/components.css` | 716 | 공용 조각(키캡·배지·알림 줄·제목)·대화상자·전용 화면·목록·상세·설정 줄·키 설정 표 | 옛 `components.css` 1~419에 UI-05의 전용 화면·목록·상세를 더했다. 풀이 도구·이 판 창·보관함 줄(`.dialog-tools`·`.copy-slot`·`.library-*`)이 59~193에 섞여 있다(§2.2) |
| 5 | `css/dialog-features.css` | 637 | 기능별 대화상자 내용 — 기록·조작 안내·코스·백업·업적·달력·해법 퀴즈·해법 상세 | 옛 `components.css` 421~815. 바로 앞 `components.css`의 대화상자·설정 줄 규칙 뒤라는 위치가 우선순위(§3) |
| 6 | `css/shell-home.css` | 509 | 머리글·로고·저장 경고·화면 전환·첫 화면(탭·카드·난이도·퍼즐 열기) | 옛 `game.css` 1~413 + 뒤에 더한 시작·저장 탭 안내(148~190)와 첫 화면 탭 |
| 7 | `css/play.css` | 909 | 판 자리·SVG 선·칸·계기판·숫자 패드·도구 묶음·보조 줄·결과·가림·키 안내·메모·만드는 중 | 옛 415~1049 |
| 8 | `css/play-hint.css` | 651 | 힌트 도구·장면 바·보드 근거·범례·가상 배치·도크·링크·가정 | 옛 1051~1696. 도크 두 조건·링크 강조 순서(§3) |
| 9 | `css/play-overrides.css` | 450 | 숫자 현황·위치 참조·이전 제거·색칠·직접 입력·터치/짧은 가로·cell-picker | 옛 1698~2125. 앞 시트를 덮는 후행 규칙이라 재배열하지 않는다 |
| 10 | `css/print.css` | 292 | 인쇄 대화상자·미리보기·종이·`@media print` | preview는 읽지 않는다 |

## 2. 기능별 지도

표의 "구간"은 `파일:시작-끝` 줄이다. `@`는 그 구간에 있는 최상위 `@media`다(줄 번호는 `@media` 줄).

### 2.1 토큰·바탕·컨트롤

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 토큰·화면 색 | `tokens:1-145`·`268-350` — 다크 기본 49, 라이트 `@85`·`@324`(판 역할 색), reduced motion `@268`, 판 역할 색 278 | `:root` 변수, `:root:not([data-scheme="dark"])` | `js/app/settings.js`(`html[data-scheme]`)·`ui/dialogs.js`·`index.html` `#first-paint` | `browser/cycle`·`play-render`(화면 색), `unit/design-rules` |
| 보상 바탕 테마(GROWTH-04) | `tokens:147-266`(팔레트 한지 152·안개 175·먹 198, 고르는 규칙 221 `@236`) | `:root[data-theme]` `.theme-swatch` `--l-*` `--d-*` | `js/core/themes.js`·`app/settings.js` `applyTheme`·`index.html` `#first-paint` | `unit/themes`(대비·구분), `browser/themes` |
| 바탕·기본 요소 | `base:1-122` — 숫자 폭 41, 아이콘 56, `[hidden]` 68, 펼치기 84, `.sr-only` 114 | `.num` `.icon` `.is-invisible` `.sr-only` `[hidden]` | `ui/components.js`·`ui/icons.js`·거의 모든 화면 | `unit/design-rules`(hidden 허용 목록) |
| 버튼 | `controls:8-276` — 기본 8, 눌림 70, 도구 줄 버튼 92, 토글 116, 스택 134, 확정 버튼 172, 아이콘 196, 칸 전체 버튼 204, 단축키 표시 254, `@271` | `.btn` `.btn-primary` `.btn-ghost` `.btn-small` `.btn-toggle` `.btn-meta` `.btn-confirm` `.btn-cell` | `ui/components.js` `button`·`iconButton`·`confirmButton` | `unit/design-rules`(컨트롤 금지 속성), `browser/layout`(가운데 맞춤) |
| 세그먼트·선택지 | `controls:277-345` | `.segmented` `.choice` | `ui/components.js` `segmented` | `unit/design-rules` |
| 카드 선택 | `controls:346-438` | `.choice-cards` `.choice-card` `.choice-status` | `ui/components.js` `choiceCards`·`ui/dialogs.js`(설정 "바탕") | `browser/themes`, `unit/design-rules` |
| 드롭다운·스위치 | `controls:439-550`(스위치 551-576) | `.select*` `.switch` `.field-row` | `ui/select.js`·`ui/components.js` `dropdown`·`toggle` | `unit/design-rules`, `browser/convenience` |
| 슬라이더 | `controls:577-669`, 터치 `@611` | `.range` `.touch-range` `.range-gesture` | `ui/components.js` | `unit/design-rules`, `browser/hint-scene` |
| 글자 입력 | `controls:670-702` | `.text-input` | `ui/components.js` `textInput` | `unit/design-rules` |
| 목록 줄 | `controls:703-932`, `@881` | `.menu-list` `.menu-row` `.menu-index` `.mode-best` `.menu-note` | `ui/components.js` `menuRow`·`ui/home.js`·`ui/history.js`·`ui/library.js`·`ui/quiz.js` | `browser/home`·`cycle`·`lifecycle`, `unit/design-rules` |
| 도구 줄 | `controls:933-994` | `.tool-list` `.tool-row` `.tool-note` `.tool-meta` | `index.html`(첫 화면 보관함·학습지·기록 탭)·`ui/calendar.js` | `browser/home`·`play` |
| 키 칸 | `controls:995-1051` | `.key-slot` `.is-waiting` `.is-empty` | `ui/dialogs.js`·`ui/keycap.js`·`input/keymap.js` | `browser/play`·`hint`, `unit/keymap` |
| 터치 최소 크기 | `controls:1052-1068`, `@1053` | 컨트롤 전부(`--touch-min`) | — | `unit/design-rules`(9곳), `browser/layout` |

### 2.2 공용 조각·대화상자·설정 줄(`components.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 키캡·배지·공용 줄 | `components:1-231`(키캡 5, 배지 32, 풀이 도구·이 판·결과 더 보기 창 구역 59, 직접 복사 칸 169, 보관함·이력 줄과 목록 칸 178·186, 알림 줄 200, 제목 213) | `.keycap` `.badge` `.is-soft` `.notice-slot` `.section-title` `.copy-slot` `.library-*` `.dialog-tools` | `ui/dialogs.js`·`ui/game.js`·`ui/history.js`·`ui/library.js` | `browser/layout`·`lifecycle`·`play` |
| 대화상자·전용 화면 | `components:232-476`(전용 화면 257·311, 좁은 화면의 해법 상세 275 `@276`, 낮은 화면 `@318`, 도감 필터·개수 350·369 `@356`, 탭 378·404·438, `@396`·`@406`·`@440`) | `.dialog` `.dialog-screen` `.dialog-wide` `.dialog-tabbed` `.dialog-head` `.dialog-body` `.dialog-foot` `.dialog-tabs` `.technique-filters` `.technique-count` | `ui/dialog-layout.js`(`fillDialog`)·`ui/dialogs.js`·`ui/glossary.js`·`ui/history.js` | `browser/layout`·`lifecycle`·`learning-flows`, `unit/design-rules` |
| 목록·상세(P05) | `components:477-596`(좁거나 낮은 화면 `@497`, 넓은 화면 `@513`, 도감 상세 칸 531, 수치 563) | `.list-detail` `.list-pane` `.detail-pane` `.detail-nav` `.detail-content` `.detail-title` `.detail-stats` `.detail-actions` | `ui/list-detail.js`·`ui/library.js`·`ui/history.js`·`ui/glossary.js` | `browser/screens`·`cycle`·`learning-flows` |
| 설정 줄·키 설정 표 | `components:597-704`, `@634`·`@684` | `.field-section` `.field-row` `.field-label` `.key-row` `.key-head` | `ui/dialogs.js`·`ui/dom.js` | `browser/cycle`·`convenience` |

### 2.2b 기능별 대화상자 내용(`dialog-features.css`)

앞의 `components.css` 규칙(`.dialog*`·`.field-*`·`.keycap`·`.badge`)을 **가져다 쓰기만** 하는 기능별 내용이다. 이 파일 안의 클래스는 거의 전부 한 기능 전용이고(`record-*`·`keys`·`achievement*`·`calendar*`·`cal-*`·`quiz-*`·`technique-*`), 앞 파일과 겹치는 이름은 `.icon`·`.btn`(복합 selector의 한 조각)·`.records-subtitle`(정의는 여기 `dialog-features:143` 근처, 앞 파일 `components:76`이 `.dialog-tools >`로 한정해 덧붙임) 뿐이다.

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 기록·조작 안내·백업·업적 | `dialog-features:1-198`(기록 1, 난이도별 기록과 업적 나란히 50 `@56`, 조작 안내 91, 코스 112, 백업 133, 업적 142) | `.record-*` `.keys` `.backup-actions` `.save-actions` `.achievement*` | `ui/dialogs.js`·`ui/history.js`·`ui/course.js`·`ui/save-status.js`(`.save-actions`)·`ui/play-controls.js`(`.keys`, §3) | `browser/lifecycle`·`storage` |
| 오늘의 퍼즐 달력 | `dialog-features:199-252` | `.calendar*` `.cal-day` | `ui/calendar.js` | `browser/home`·`progress` |
| 해법 퀴즈 | `dialog-features:253-421`(판 크기 269, 넓은 화면 두 칸 `@293`, 질문·판정 한 자리 334), `@355` | `.quiz-*` `.technique-example` `.detail-board` | `ui/quiz.js` | `browser/learning`·`learning-flows` |
| 해법 상세 | `dialog-features:422-452` | `.technique-detail` `.technique-summary` `.technique-frames` | `ui/technique.js` | `browser/learning` |
| 바탕 테마 견본 | `dialog-features:598-637` | `.theme-swatch` `.swatch-board` | `ui/dialogs.js` `themeSwatch` | `browser/themes` |

공통 클래스(`.btn`·`.board-wrap`·`.cell`·`.is-done`)가 기능별 구간에서도 쓰이거나 뒤 파일과 이름이 겹친다. 기능별 구간은 컨트롤 크기를 직접 덮지 않고 변수만 바꾼다(`design-rules`). 겹치는 곳은 §3에 위치만 적는다.

### 2.3 첫 화면·머리글(`shell-home.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 머리글·로고·저장 경고 | `shell-home:1-141`, `@43`·`@75`·`@94` | `.app` `.app-header` `.header-actions` `.logo*` `.save-alert` `#share-game` `#print-game` | `index.html`·`ui/save-status.js`·`ui/game.js`·`ui/dialogs.js` | `browser/layout`·`home`·`storage` |
| 화면 전환 | `shell-home:142-190`(시작·보류 148, 저장 탭 안내 167) | `.stage` `.home` `.start-panel` | `js/main.js`(`body[data-screen]`)·`app/session.js` | `browser/home`·`learning` |
| 첫 화면 배치·탭 | `shell-home:191-278`, `@253` | `.home` `.home-top` `#home-tabs` `.home-block` `.home-rows` | `ui/home.js`·`index.html` | `browser/home-settings`·`home` |
| 대표 카드·진행 막대·수치 | `shell-home:280-402` | `.home-hero` `.hero-card` `.continue-card` `.hero-progress*` `.hero-stats` | `ui/home.js`·`index.html` | `browser/home`·`cycle`·`storage` |
| 난이도 목록·다른 퍼즐 열기 | `shell-home:404-493`, `@444` | `.level-groups` `.level-grid` `.open-panels` `.open-by-number` `.input-error` | `ui/home.js`·`ui/components.js` | `browser/home`·`convenience`·`cycle` |

### 2.4 판·입력·결과(`play.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 판 자리(stage·board-column) | `play:1-74`, `@24`·`@34` | `.stage` `.board-column` `.board-wrap` `.board` | `index.html`·`ui/game.js`·`ui/board-lines.js` | `browser/layout`·`play`·`hint-scene` |
| 판 선·칸·바탕·선택 | `play:75-298`(SVG 선 75, 칸 101, 바탕 169, 단서 210, 숫자 강조 223, 가설 숫자 156·240, 줄·상자 완성 248, 선택 279, 다중 선택 290) | `.board-lines` `.cell` `.is-given` `.is-error` `.board-fills` `.is-digit-focus` | `ui/board-lines.js`·`ui/play-board.js`·`ui/static-board.js`·`ui/hint-overlay.js` | `browser/play`·`play-render`·`hint-scene`, `unit/play-board` |
| 오른쪽 열·계기판(HUD) | `play:299-392`, `@387` | `.stage-side` `.hud` `.hud-time` `.hud-action`(일시정지, 버튼 모양은 `controls.css` `.btn-cell`) | `ui/game.js`·`ui/play-clock.js` | `browser/progress`·`play-render` |
| 숫자 패드·도구 묶음·보조 줄 | `play:393-657`(패드 415, 도구 458, 쌓은 버튼 472, 보조 줄 483 — 넓은 화면 두 줄이 기본, 한 줄은 `@602`), `@555`·`@572`·`@590`·`@602` | `.input-controls` `.pad` `.pad-key` `.is-color` `.play-controls` `.mode-tools` `.mode-row` `.mode-group` `.mode-note` `.count-pair` `.count-cycle` | `ui/play-controls.js`·`ui/game.js` | `browser/play`·`play-controls`·`layout`, `unit/play-controls` |
| 결과 패널·일시정지·가림 | `play:658-846`(결과 패널 658 — 입력 영역 자리 바꿈 678, 낮은 세로·짧은 가로 `@768`·`@787`, 버튼 줄 806, 가림 820) | `.result-card` `.result-head` `.result-slot` `.result-status` `.actions-row` `.is-covered` `.pause-card` | `ui/play-result.js`·`ui/game.js` | `browser/result-panel`·`cycle`·`screens`·`lifecycle` |
| 키 안내·후보 메모(숫자 현황을 보일지도 여기서) | `play:847-971`, `@864`·`@904`·`@911` | `.key-guide` `.key-none` `.cell-notes` `.note` | `ui/play-board.js`·`ui/game.js` | `browser/play`·`hint-scene`, `unit/play-board` |
| 만드는 중·결과 요약 | `play:972-1010` | `.loading-card` `.is-loading` `.result-rating` `.result-techniques` | `ui/play-result.js`·`ui/game.js` | `browser/learning`·`cycle`·`lifecycle` |

### 2.5 힌트(`play-hint.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 힌트 도구·설명 카드 | `play-hint:1-63`, `@15` | `.hint-panel` `.hint-buttons` `.hint-card` `.hint-head` `.hint-chip` | `ui/play-hint-card.js`·`js/hint-preview/main.js` | `browser/hint`·`play`·`convenience` |
| 장면 바(타임라인) | `play-hint:64-210`(밀집 119) | `.hint-timeline` `.timeline-seg` `.timeline-tip` `.hint-text` `.hint-nav` | `ui/hint-timeline.js`·`ui/play-hint-card.js` | `browser/hint-scene`·`hint` |
| 보드 근거(하우스·후보·그룹 꼬리표·단서) | `play-hint:211-383` | `.hint-overlay` `.area-*` `.mark-*` `.hint-candidates` `.hint-tags` `.badge-slot` | `ui/hint-overlay.js`·`ui/board-lines.js`·`ui/static-board.js`·`ui/hint-scene.js` | `browser/hint-scene`·`hint` |
| 범례·링크 꼬리표·가상 배치 | `play-hint:384-522` | `.hint-tag*` `.loc-ref` `.tag-key` `.hint-examples` | `ui/hint-scene.js`·`ui/hint-peek.js` | `browser/hint-scene` |
| 설명 카드 도크 | `play-hint:523-586`, `@545`·`@560`·`@574` | `.hint-dock` `.hint-dock-side` `.hint-dock-pad` `.hint-card` | `index.html`·`ui/play-hint-card.js`·`js/hint-preview/main.js` | `browser/hint-scene`·`hint`·`layout` |
| 링크 선·맥락·가정 | `play-hint:587-651` | `.hint-links` `.link-strong` `.link-weak` `.is-faint` `.board[data-link-focus]` `.mark-assumed-*` | `ui/hint-overlay.js`·`ui/board-lines.js`·`ui/hint-peek.js` | `browser/hint-scene`·`hint`, `unit/links` |

### 2.6 후행 구간·반응형 override(`play-overrides.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 숫자 현황(패드가 없을 때)·후보 위치 보기 색 | `play-overrides:1-24` | `.digit-strip` `.digit-chip` `.is-candidate-mode` | `ui/play-controls.js`·`ui/game.js` | `browser/play`·`play-render` |
| 힌트 글 위치 이름·후보 짚기·다음 숫자 | `play-overrides:25-105` | `.loc-ref` `.loc-peek*` `.hint-candidate` `.is-gone` | `ui/hint-peek.js`·`ui/hint-overlay.js`·`ui/board-lines.js` | `browser/hint-scene`·`hint` |
| 칸 색칠(패드 키의 견본 색 포함) | `play-overrides:106-161` | `.strip-slot` `.color-strip` `.color-chip` `.pad-key` `.cell-mark` | `ui/game.js`·`ui/play-board.js`·`ui/play-controls.js` | `browser/play`·`cycle` |
| 직접 입력(편집) | `play-overrides:162-232` | `.edit-bar` `.stage.is-editing` | `ui/game.js`·`main.js` | `browser/home`·`layout`·`learning-flows` |
| 터치·짧은 가로 화면 | `play-overrides:233-395` — `@234`(coarse ≤680 또는 짧은 가로) · `@262`(coarse, 높이 ≤590의 좁은 세로) · `@317`(짧은 가로) · `@377`(짧은 가로 중 폭 ≤700) | `.app` `.app-header` `.stage-side` `.play-controls` `.pad-key` `.hint-dock-pad` `.hud` `.hint-buttons` | `ui/game.js`·`ui/play-hint-card.js` `createHintCard` | `browser/play`·`hint-scene`·`progress`·`layout` |
| 칸 옆 숫자판 | `play-overrides:396-450` | `.cell-picker` `.picker-digits` `.picker-colors` `.picker-key` | `ui/cell-picker.js` | `browser/play` |

### 2.7 인쇄(`print.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 인쇄 대화상자·미리보기 | `print:1-51` | `.print-settings` `.print-preview` `#print-output` | `ui/print.js`·`ui/dialogs.js` | `browser/layout` |
| 종이(머리·판·정답지·메모) | `print:52-257`(`@property --pt` 54) | `.print-document` `.print-page` `.print-head` `.print-grid` `.print-given` | `ui/print.js` | `browser/layout`(PDF 쪽수·좌표) |
| 실제 인쇄 | `print:258-292`, `@258 print` | `html:has(#print-output:not(:empty))` | `ui/print.js`(`window.print`) | `browser/layout` |

## 3. 같은 요소를 여러 파일이 만지는 곳(위치만 안내)

규칙을 옮기거나 합치지 않는다. 순서에 기대는 관계만 적는다.

- **컨트롤 vs 화면**: `.btn` 같은 컨트롤의 크기·여백·정렬은 `controls.css`가 정하고, 화면 CSS(`components`·`dialog-features`·`shell-home`·`play*`)는 `--btn-size`·`--btn-min` 같은 변수만 바꾼다. 예: `play:415-657`의 패드·쌓은 버튼, `play-overrides:233-` 터치 override의 `.pad .pad-key { --btn-size: … }`.
- **두 번 나오는 터치 조건**: `controls:@613`·`@1056`(any-pointer/pointer coarse — 컨트롤 최소 크기)와 `play:@555~@602`·`play-overrides:@234~@377`(화면 배치)은 서로 다른 책임이다. 뒤쪽(`play-overrides`)이 앞선 `play`·`play-hint` 규칙을 덮는다.
- **도크 조건**: `play-hint:@560`(좁은 화면 또는 짧은 가로)와 `@574`(그 부정, `@media not (…)`)는 서로 반대 조건이고 `.hint-dock-side`·`.hint-dock-pad`의 자리를 번갈아 접는다. 터치 배치 override(`play-overrides:@234`·`@317`)의 조건은 `pointer: coarse`를 함께 요구하므로 도크 조건과 같지 않다 — 둘을 하나로 합치지 않는다.
- **링크 강조**: `play-hint:618`(`data-link-focus`)는 `606`(맥락·밀집) 뒤에 있어야 앞선다(주석에 이유가 적혀 있다). 둘 다 `play-hint.css` 안이라 파일을 나눠도 순서가 유지된다.
- **숫자 현황 ↔ 색 견본**: `play-overrides:1-24`·`106-161`는 한 자리에 겹쳐 두고 `.is-invisible`(`base`)로 하나만 보인다. 그 자리(`.strip-slot`) 자체는 패드가 없을 때만 있다(`play:847-876`).
- **보조 줄**: `play:483-657`의 `.mode-row` 넷이 한 칸에 겹치고 `ui/play-controls.js` `showAux`가 하나만 보인다. 자리(`min-height`)는 비어도 남는다.
- **후보 메모 vs 힌트 후보**: `play:923-971`(메모)와 `play-hint:366`(힌트 후보 — 원래 메모와 겹치지 않게)이 같은 칸 안 3×3 자리를 쓴다. 메모는 `play`, 힌트 후보는 `play-hint`(뒤)에 있다.
- **판 선 SVG**: 선·테두리·힌트 외곽선은 JS가 그리는 `.board-lines`(`ui/board-lines.js`)에 있고 CSS는 `play:75-100`·`279-298`·`play-hint:587-659`에서 색·두께만 정한다.
- **`components` ↔ `dialog-features`**: 두 파일은 붙어 있어(`components`가 바로 앞) 앞 파일의 `.dialog*`·`.field-*` 규칙 뒤에 기능별 규칙이 온다. `.records-subtitle`은 `dialog-features:143`가 정의하고 `components:76`이 `.dialog-tools >`로 한정해 `margin-top`만 덧붙인다(specificity가 더 높아 순서와 무관하지만 두 파일을 합치거나 뒤바꾸지 않는다). 풀이 도구·보관함 규칙(`.dialog-tools`·`.copy-slot`·`.library-*`, `components:59-178`)은 이름과 달리 기능 전용이지만 공용 줄 사이에 있어 옮기지 않았다(연속 구간이 아니다).
- **퀴즈·해법 예제의 판**: `dialog-features:279-284`가 `.quiz-stage`·`.technique-example`·`.detail-board` 아래의 `.board-wrap` 크기(`width`·`height`·`justify-self`)를, `329-332`가 같은 아래의 `.cell:focus-visible` 윤곽을 정한다. 판 자체(`.board-wrap` `play:54`, `.cell:focus-visible` `play:282`)는 `play`가 뒤에 있지만 한정 selector의 specificity가 더 높고(`.board-wrap`은 겹치는 속성도 없다) 순서와 무관하다.
- **`.keys`·`.keys-label`**: 조작법 창(`#help`, `ui/dialogs.js` `openHelp`)과 풀이 화면의 키 안내(`#key-guide`, `ui/play-controls.js` `createKeyGuide`)가 같은 클래스를 쓴다. 규칙은 `dialog-features:92-110`에 있고, 풀이 화면 쪽 자리·표시는 `play:847-922`의 `.key-guide`가 정한다. 대화상자 구간을 기능별로 더 쪼개거나 옮길 때 이 공유를 놓치지 않는다.
- **`.is-done`**: `dialog-features:171`(`.achievement.is-done`)과 `play-hint:107`(`.timeline-seg.is-done`)는 서로 다른 복합 selector이며 이름만 같다.
- **미리보기**: `hint-preview.html`의 inline `.preview*`는 공통 시트 9개 뒤에 있고 `.preview-scene .board-wrap` 등으로 `play.css`의 판을 덮는다 — 제품 화면에는 없다.

## 4. 옛 `components.css`·`game.css` 줄 → 새 파일 줄

**06C**가 옛 `css/components.css`(815줄)를 둘로 나눴다 — 구간 사이의 빈 줄 420은 파일 끝 빈 줄 대신 빌드가 끼우는 `"\n"`이 채운다. 줄은 `dialog-features` = 옛 줄 − 420.

| 옛 `components.css` 줄 | 새 파일 | 새 줄 | 바꾸는 법 |
| --- | --- | ---: | --- |
| 1~419 | `components.css` | 1~419 | 같음 |
| 421~815 | `dialog-features.css` | 1~395 | 줄 − 420 |

**06B**가 옛 `css/game.css`(2,125줄)를 **연속 구간 그대로** 4개 파일로 옮겼다. 선언·순서·`@media`·중복·`!important`는 그대로이고, 링크 순서대로 `"\n"`으로 이은 네 파일은 옛 `game.css`와 바이트 단위로 같다(옛 414·1050·1697줄은 구간 사이의 빈 줄이라, 파일 끝 빈 줄 대신 빌드가 끼우는 `"\n"`이 그 자리를 채운다). 옛 문서(`UX_SESSION_HANDOFF` 등 역사 기록)·PR의 `game.css` 참조는 이 표로 찾는다. 제품 JS 주석 세 곳(`js/ui/board-lines.js`·`hint-timeline.js`·`js/app/settings.js`)의 옛 `css/game.css`는 06D가 실제 파일(`play.css`·`play-hint.css`)로 고쳤다(주석만, 빌드 결과 같음).

| 옛 `game.css` 줄 | 새 파일 | 새 줄 | 바꾸는 법 |
| --- | --- | ---: | --- |
| 1~413 | `shell-home.css` | 1~413 | 같음 |
| 415~1049 | `play.css` | 1~635 | 줄 − 414 |
| 1051~1696 | `play-hint.css` | 1~646 | 줄 − 1050 |
| 1698~2125 | `play-overrides.css` | 1~428 | 줄 − 1697 |

마지막 구간은 여러 기능의 후행 규칙이 섞인 것이라 기능별로 재배열하지 않는다. 구간 경계는 모두 규칙 사이(괄호 깊이 0)이며 어느 `@media`·규칙 블록 안에도 없다(분리 직후 파일별 괄호 깊이 0과 이은 원문 일치로 확인, 영구 시험은 아님).
