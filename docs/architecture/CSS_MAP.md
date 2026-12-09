# CSS 탐색 지도

기능의 스타일을 고칠 때 **어느 파일의 어느 구간을 읽을지** 찾는 지도다(AICO-06A 초기본). 규칙 자체의 권위는 `css/*.css`와 [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md)이고, 여기는 위치·소비처·시험·덮어쓰기 관계만 적는다. 대응하는 JS·시험 시작점은 [기능 지도](FEATURE_MAP.md).

- **줄 번호는 기준 `3c0f116`(AICO-05F·06 설계 병합 직후)의 것**이다. 구간은 모두 완전한 규칙의 연속 범위이고 시작 줄은 구간 제목 주석 또는 첫 규칙이다. 줄은 움직이므로 **제목 주석·첫 selector를 검색어**로 쓴다. CSS 파일을 나누거나 옮기면 같은 PR에서 이 표를 고친다(AICO-06B~C).
- 소비 JS·시험은 구간의 클래스·id가 소스에 나오는 파일을 세어 고른 **시작점**이다(전수가 아니다). 시험 열이 비어 있으면 전용 시험이 없다는 뜻이고, 화면 크기별 가로 넘침·버튼 가운데 맞춤은 `browser/layout`이 공통으로 본다.

## 1. 적용 순서(곧 우선순위)

`index.html`은 아래 순서로 링크하고, `hint-preview.html`(개발용)은 **`print.css`만 뺀 같은 순서** 뒤에 자기 inline `<style>`(`.preview*`)을 둔다. 같은 specificity이면 뒤가 이긴다. 빌드(`tools/build.mjs`)는 이 순서로 `"\n"`을 끼워 이어 붙여 minify한 뒤 첫 링크 자리의 `<style>` 하나로 넣는다. 순서·존재·빌드 포함은 `unit/stylesheet-links`, 소스 서버에서 두 HTML의 실제 로딩은 `browser/source-pages`가 검사한다.

| 순 | 파일 | 줄 | 책임 | 비고 |
| ---: | --- | ---: | --- | --- |
| 1 | `css/tokens.css` | 214 | 변수(색·간격·크기·글꼴)·시스템/명시 테마·reduced motion·판 역할 색 | 값의 권위. 다른 파일은 변수만 쓴다 |
| 2 | `css/base.css` | 122 | 문서 바탕·기본 요소·`[hidden]`·`.is-invisible`·`.sr-only`·아이콘 | |
| 3 | `css/controls.css` | 907 | 버튼·세그먼트·드롭다운·스위치·슬라이더·글자 입력·목록 줄·도구 줄·키 칸 | 컨트롤 크기·여백·정렬의 **단일 권위**(`design-rules`) |
| 4 | `css/components.css` | 815 | 공용 조각(키캡·배지·제목)·대화상자·설정 줄·기록/달력/퀴즈/해법 상세 | |
| 5 | `css/game.css` | 2,125 | 머리글·첫 화면·판·입력·힌트·결과·편집·반응형·cell-picker | 파일 안 순서가 중요하다(§4) |
| 6 | `css/print.css` | 292 | 인쇄 대화상자·미리보기·종이·`@media print` | preview는 읽지 않는다 |

## 2. 기능별 지도

표의 "구간"은 `파일:시작-끝` 줄이다. `@`는 그 구간에 있는 최상위 `@media`다(줄 번호는 `@media` 줄).

### 2.1 토큰·바탕·컨트롤

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 토큰·테마 | `tokens:1-214` — 다크 기본 48, 라이트 `@81`·`@190`(판 역할 색), reduced motion `@139`, 판 역할 색 149 | `:root` 변수, `:root:not([data-scheme="dark"])` | `js/app/settings.js`(`html[data-scheme]`)·`ui/dialogs.js` | `browser/cycle`·`play-render`(테마), `unit/design-rules` |
| 바탕·기본 요소 | `base:1-122` — 숫자 폭 41, 아이콘 56, `[hidden]` 68, 펼치기 84, `.sr-only` 114 | `.num` `.icon` `.is-invisible` `.sr-only` `[hidden]` | `ui/components.js`·`ui/icons.js`·거의 모든 화면 | `unit/design-rules`(hidden 허용 목록) |
| 버튼 | `controls:8-241` — 기본 8, 눌림 70, 도구 줄 버튼 92, 토글 116, 스택 134, 확정 버튼 172, 아이콘 196, 단축키 표시 219, `@236` | `.btn` `.btn-primary` `.btn-ghost` `.btn-small` `.btn-toggle` `.btn-meta` `.btn-confirm` | `ui/components.js` `button`·`iconButton`·`confirmButton` | `unit/design-rules`(컨트롤 금지 속성), `browser/layout`(가운데 맞춤) |
| 세그먼트·선택지 | `controls:242-310` | `.segmented` `.choice` | `ui/components.js` `segmented` | `unit/design-rules` |
| 드롭다운·스위치 | `controls:311-422`(스위치 423-448) | `.select*` `.switch` `.field-row` | `ui/select.js`·`ui/components.js` `dropdown`·`toggle` | `unit/design-rules`, `browser/convenience` |
| 슬라이더 | `controls:449-541`, 터치 `@483` | `.range` `.touch-range` `.range-gesture` | `ui/components.js` | `unit/design-rules`, `browser/hint-scene` |
| 글자 입력 | `controls:542-574` | `.text-input` | `ui/components.js` `textInput` | `unit/design-rules` |
| 목록 줄 | `controls:575-771`, `@737` | `.menu-list` `.menu-row` `.menu-index` `.mode-best` `.menu-note` | `ui/components.js` `menuRow`·`ui/home.js`·`ui/history.js`·`ui/library.js`·`ui/quiz.js` | `browser/home`·`cycle`·`lifecycle`, `unit/design-rules` |
| 도구 줄 | `controls:772-833` | `.tool-list` `.tool-row` `.tool-note` `.tool-meta` | `index.html`(첫 화면 오른쪽 칸)·`ui/calendar.js` | `browser/home`·`play` |
| 키 칸 | `controls:834-890` | `.key-slot` `.is-waiting` `.is-empty` | `ui/dialogs.js`·`ui/keycap.js`·`input/keymap.js` | `browser/play`·`hint`, `unit/keymap` |
| 터치 최소 크기 | `controls:891-907`, `@892` | 컨트롤 전부(`--touch-min`) | — | `unit/design-rules`(9곳), `browser/layout` |

### 2.2 공용 조각·대화상자·기능별 상세(`components.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 키캡·배지·공용 줄 | `components:1-134`(키캡 5, 배지 32, 알림 줄 103, 제목 116) | `.keycap` `.badge` `.is-soft` `.notice-slot` `.section-title` `.copy-slot` `.library-*` | `ui/dialogs.js`·`ui/game.js`·`ui/history.js`·`ui/library.js` | `browser/layout`·`lifecycle`·`play` |
| 대화상자 | `components:135-311`(탭 213·239·273, `@231`·`@241`·`@275`) | `.dialog` `.dialog-tabbed` `.dialog-head` `.dialog-body` `.dialog-foot` `.dialog-tabs` | `ui/dom.js`(`openDialog`)·`ui/dialogs.js`·`ui/glossary.js`·`ui/history.js` | `browser/layout`·`lifecycle`·`learning-flows`, `unit/design-rules` |
| 설정 줄·키 설정 표 | `components:312-420`, `@349`·`@399` | `.field-section` `.field-row` `.field-label` `.key-row` | `ui/dialogs.js`·`ui/dom.js` | `browser/cycle`·`convenience` |
| 기록·조작 안내·백업·업적 | `components:421-587`(기록 421, 조작 안내 494, 코스 515, 백업 522, 업적 531) | `.record-*` `.keys` `.backup-actions` `.save-actions` `.achievement*` | `ui/dialogs.js`·`ui/history.js`·`ui/course.js` | `browser/lifecycle`·`storage` |
| 오늘의 퍼즐 달력 | `components:588-641` | `.calendar*` `.cal-day` | `ui/calendar.js` | `browser/home`·`progress` |
| 해법 퀴즈 | `components:642-784`, `@718` | `.quiz-*` `.technique-example` | `ui/quiz.js` | `browser/learning`·`learning-flows` |
| 해법 상세 | `components:785-815` | `.technique-detail` `.technique-summary` `.technique-frames` | `ui/technique.js` | `browser/learning` |

공통 클래스(`.btn`·`.board-wrap`·`.cell`)가 기능별 구간에서도 쓰인다. 기능별 구간은 컨트롤 크기를 직접 덮지 않고 변수만 바꾼다(`design-rules`).

### 2.3 첫 화면·머리글(`game.css` 앞부분)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 머리글·로고·저장 경고 | `game:1-141`, `@43`·`@75`·`@94` | `.app` `.app-header` `.header-actions` `.logo*` `.save-alert` `#share-game` `#print-game` | `index.html`·`ui/save-status.js`·`ui/game.js`·`ui/dialogs.js` | `browser/layout`·`home`·`storage` |
| 화면 전환 | `game:142-147`(+첫 화면 전체 148-414) | `.stage` `.home` `.home-main` `.home-side` `.home-block` | `js/main.js`(`body[data-screen]`)·`app/session.js` | `browser/home`·`learning` |
| 대표 카드·진행 막대·수치 | `game:194-317` | `.home-hero` `.hero-card` `.continue-card` `.hero-progress*` `.hero-stats` | `ui/home.js`·`index.html` | `browser/home`·`cycle`·`storage` |
| 난이도 목록·다른 퍼즐 열기 | `game:318-414`, `@358` | `.level-groups` `.level-grid` `.open-panels` `.open-by-number` `.input-error` | `ui/home.js`·`ui/components.js` | `browser/home`·`convenience`·`cycle` |

### 2.4 판·입력·결과(`game.css` 가운데)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 판 자리(stage·board-column) | `game:415-469`, `@430` | `.stage` `.board-column` `.board-wrap` `.board` | `index.html`·`ui/game.js`·`ui/board-lines.js` | `browser/layout`·`play`·`hint-scene` |
| 판 선·칸·바탕·선택 | `game:470-656`(SVG 선 470, 칸 496, 바탕 557, 단서 598, 숫자 강조 611, 선택 632, 다중 선택 643) | `.board-lines` `.cell` `.is-given` `.is-error` `.board-fills` `.is-digit-focus` | `ui/board-lines.js`·`ui/play-board.js`·`ui/static-board.js`·`ui/hint-overlay.js` | `browser/play`·`play-render`·`hint-scene`, `unit/play-board` |
| 계기판(HUD) | `game:658-735`, `@702` | `.stage-side` `.hud` `.hud-time` | `ui/game.js`·`ui/play-clock.js` | `browser/progress`·`play-render` |
| 숫자 패드·상시 조작 | `game:736-815`, `@796` | `.input-controls` `.pad` `.pad-key` `.pad-tools` `.pad-history` `.pad-units` | `ui/play-controls.js`·`ui/game.js` | `browser/play`·`layout`, `unit/play-controls` |
| 결과 카드·일시정지·가림 | `game:816-912` | `.result-card` `.result-status` `.actions-row` `.is-covered` `.pause-card` | `ui/play-result.js`·`ui/game.js` | `browser/cycle`·`lifecycle`·`progress` |
| 키 안내·후보 메모 | `game:913-1015`, `@926`·`@962`·`@970` | `.key-guide` `.key-none` `.cell-notes` `.note` | `ui/play-board.js`·`ui/game.js` | `browser/play`·`hint-scene`, `unit/play-board` |
| 만드는 중·결과 요약 | `game:1016-1050` | `.loading-card` `.is-loading` `.result-rating` `.result-techniques` | `ui/play-result.js`·`ui/game.js` | `browser/learning`·`cycle`·`lifecycle` |

### 2.5 힌트(`game.css` 1051~1697)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 힌트 도구·설명 카드 | `game:1051-1117`, `@1069` | `.hint-panel` `.hint-buttons` `.hint-card` `.hint-head` `.hint-chip` | `ui/play-hint-card.js`·`js/hint-preview/main.js` | `browser/hint`·`play`·`convenience` |
| 장면 바(타임라인) | `game:1118-1270`(밀집 1173), `@1265` | `.hint-timeline` `.timeline-seg` `.timeline-tip` `.hint-text` `.hint-nav` | `ui/hint-timeline.js`·`ui/play-hint-card.js` | `browser/hint-scene`·`hint` |
| 보드 근거(하우스·후보·그룹 꼬리표·단서) | `game:1271-1443` | `.hint-overlay` `.area-*` `.mark-*` `.hint-candidates` `.hint-tags` `.badge-slot` | `ui/hint-overlay.js`·`ui/board-lines.js`·`ui/static-board.js`·`ui/hint-scene.js` | `browser/hint-scene`·`hint` |
| 범례·링크 꼬리표·가상 배치 | `game:1444-1582` | `.hint-tag*` `.loc-ref` `.tag-key` `.hint-examples` | `ui/hint-scene.js`·`ui/hint-peek.js` | `browser/hint-scene` |
| 설명 카드 도크 | `game:1583-1631`, `@1605`·`@1619` | `.hint-dock` `.hint-dock-side` `.hint-dock-pad` `.hint-card` | `index.html`·`ui/play-hint-card.js`·`js/hint-preview/main.js` | `browser/hint-scene`·`hint`·`layout` |
| 링크 선·맥락·가정 | `game:1632-1697` | `.hint-links` `.link-strong` `.link-weak` `.is-faint` `.board[data-link-focus]` `.mark-assumed-*` | `ui/hint-overlay.js`·`ui/board-lines.js`·`ui/hint-peek.js` | `browser/hint-scene`·`hint`, `unit/links` |

### 2.6 후행 구간·반응형 override(`game.css` 1698~2125)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 숫자 현황·후보 위치 보기 | `game:1698-1728` | `.digit-strip` `.digit-chip` `.is-candidate-mode` `.candidate-tools` | `ui/play-controls.js`·`ui/game.js` | `browser/play`·`play-render` |
| 힌트 글 위치 이름·후보 짚기·다음 숫자 | `game:1729-1809` | `.loc-ref` `.loc-peek*` `.hint-candidate` `.is-gone` | `ui/hint-peek.js`·`ui/hint-overlay.js`·`ui/board-lines.js` | `browser/hint-scene`·`hint` |
| 칸 색칠 | `game:1810-1866` | `.strip-slot` `.color-strip` `.color-chip` `.cell-mark` | `ui/game.js`·`ui/play-board.js`·`ui/play-controls.js` | `browser/play`·`cycle` |
| 직접 입력(편집) | `game:1867-1897` | `.edit-bar` `.stage.is-editing` | `ui/game.js`·`main.js` | `browser/home`·`layout`·`learning-flows` |
| 터치·짧은 가로 화면 | `game:1898-2070` — `@1899`(coarse ≤680 또는 짧은 가로) · `@1927`(coarse ≤680) · `@1970`(coarse ≤680, 높이 ≤590) · `@1987`(짧은 가로) | `.app` `.app-header` `.board-column` `.pad-key` `.hint-dock-pad` `.stage-info` `.hint-buttons` | `ui/game.js`·`ui/play-hint-card.js` `createHintCard` | `browser/play`·`hint-scene`·`progress`·`layout` |
| 칸 옆 숫자판 | `game:2071-2125` | `.cell-picker` `.picker-digits` `.picker-colors` `.picker-key` | `ui/cell-picker.js` | `browser/play` |

### 2.7 인쇄(`print.css`)

| 기능 | 구간 | 대표 selector | 소비 JS | 시험 |
| --- | --- | --- | --- | --- |
| 인쇄 대화상자·미리보기 | `print:1-51` | `.print-settings` `.print-preview` `#print-output` | `ui/print.js`·`ui/dialogs.js` | `browser/layout` |
| 종이(머리·판·정답지·메모) | `print:52-257`(`@property --pt` 54) | `.print-document` `.print-page` `.print-head` `.print-grid` `.print-given` | `ui/print.js` | `browser/layout`(PDF 쪽수·좌표) |
| 실제 인쇄 | `print:258-292`, `@258 print` | `html:has(#print-output:not(:empty))` | `ui/print.js`(`window.print`) | `browser/layout` |

## 3. 같은 요소를 여러 파일이 만지는 곳(위치만 안내)

규칙을 옮기거나 합치지 않는다. 순서에 기대는 관계만 적는다.

- **컨트롤 vs 화면**: `.btn` 같은 컨트롤의 크기·여백·정렬은 `controls.css`가 정하고, 화면 CSS(`components`·`game`)는 `--btn-size`·`--btn-min` 같은 변수만 바꾼다. 예: `game:736-815`의 패드, `game:1898-` 터치 override의 `.pad .pad-key { --btn-size: … }`.
- **두 번 나오는 터치 조건**: `controls:@483`·`@892`(any-pointer/pointer coarse — 컨트롤 최소 크기)와 `game:@796`·`@1899~@1987`(화면 배치)은 서로 다른 책임이다. 뒤쪽이 앞선 `game` 규칙을 덮는다.
- **도크 조건**: `game:@1605`(좁은 화면 또는 짧은 가로)와 `@1619`(그 부정, `@media not (…)`)는 서로 반대 조건이고 `.hint-dock-side`·`.hint-dock-pad`의 자리를 번갈아 접는다. 터치 배치 override(`@1899`·`@1987`)의 조건은 `pointer: coarse`를 함께 요구하므로 도크 조건과 같지 않다 — 둘을 하나로 합치지 않는다.
- **링크 강조**: `game:1662`(`data-link-focus`)는 `1651`(맥락·밀집) 뒤에 있어야 앞선다(주석에 이유가 적혀 있다).
- **숫자 현황 ↔ 색 견본**: `game:1698-1728`·`1810-1866`은 한 자리에 겹쳐 두고 `.is-invisible`(`base`)로 하나만 보인다.
- **후보 메모 vs 힌트 후보**: `game:976-1015`(메모)와 `1426`(힌트 후보 — 원래 메모와 겹치지 않게)이 같은 칸 안 3×3 자리를 쓴다.
- **판 선 SVG**: 선·테두리·힌트 외곽선은 JS가 그리는 `.board-lines`(`ui/board-lines.js`)에 있고 CSS는 `game:470-495`·`632-657`·`1632-1697`에서 색·두께만 정한다.
- **미리보기**: `hint-preview.html`의 inline `.preview*`는 공통 시트 5개 뒤에 있고 `.preview-scene .board-wrap` 등으로 `game.css`의 판을 덮는다 — 제품 화면에는 없다.

## 4. 이후 분리(AICO-06B~C)를 위한 경계 메모

설계서 §2 "game.css의 실제 순서"의 권장 경계(1~414 / 415~1050 / 1051~1697 / 1698~2125)는 위 표의 구간 경계와 모두 규칙 사이에 있다(어느 `@media`·규칙 블록 안에도 경계가 없다 — 이 문서의 모든 구간 시작 줄에서 괄호 깊이가 0임을 주석을 뺀 글자 수준 스캔으로 확인, 영구 시험은 아님). 마지막 구간(1698~2125)은 여러 기능의 후행 규칙이 섞인 것이라 기능별로 재배열하지 않는다.
