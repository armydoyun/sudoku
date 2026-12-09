# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 06B는 PR #127과 `3f760db`의 이 파일, 06A는 PR #126과 `b127138`, 05F는 PR #124와 `a97e9c8`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-06C — 공용 컴포넌트와 기능별 화면 스타일·정적 HTML 지도 ([설계서](../AICO_06_BLUEPRINT.md) §4 06C) |
| Status | IN REVIEW(Draft) — C1·C2 완료, 정식 검증·최종 HEAD CI 확인 전 |
| Branch | `claude/aico-06c-session-exqax0` → `main` |
| Base SHA | `64d55e7`(PR #127 06B 병합, 2026-12-09). AICO-06 기준 `a97e9c8`과 제품 JS·HTML 본문·CSS 선언 동일 |
| PR | Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | 최종 HEAD CI → Draft 해제. 06D·UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #127(06B) `merged`(2026-12-09 07:27Z, 병합 커밋 `64d55e7`), `origin/main` = `64d55e7`. 작업 브랜치는 그 위에서 시작했다.

## C1 — `components.css` 분리 판단과 결과

**판단: 분리한다.** `components.css`(815줄)의 421행 이후를 `css/dialog-features.css`(395줄)로 옮기고 `components.css`는 1~419줄(10,742 B)로 남긴다. 구간 사이의 빈 줄 420은 빌드가 끼우는 `"\n"`이 채운다.

근거(실제 selector 대조, 파일 내용은 변경 없음):

- **응집**: 뒤 구간(기록·조작 안내·코스·백업·업적·달력·해법 퀴즈·해법 상세)의 클래스 49개 중 앞 구간과 겹치는 이름은 `.icon`·`.btn`(복합 selector의 한 조각)·`.records-subtitle` 3개뿐이고, 뒤 구간은 `.dialog*`·`.field-*`·`.keycap`·`.badge`를 selector에 쓰지 않는다. 소비 JS도 기능별 모듈(`history`·`calendar`·`quiz`·`technique`·`course`)로 갈라진다.
- **경계**: 421행은 규칙 사이(괄호 깊이 0)이고 하나의 `@media`·규칙도 가르지 않는다. 앞쪽은 공용 조각·대화상자 틀·설정 줄·키 설정 표(키캡·배지·공용 줄·대화상자·설정 줄 — 요청대로 `components.css`에 둔다).
- **캐스케이드 위험 0**: 새 파일은 `components` 바로 뒤라 두 구간의 상대 순서·뒤 시트(`shell-home`~`print`)와의 순서가 그대로다. 앞 구간의 `.dialog-tools > .records-subtitle:first-child`(`components:67`)가 뒤 구간이 정의하는 `.records-subtitle`(`dialog-features:112`)을 한정해 덧붙이는 관계는 specificity가 더 높아 순서와 무관하고, 그대로 두었다.
- **이익**: 퀴즈·달력·기록 스타일을 고칠 때 대화상자 틀·설정 줄 395줄을 안 읽고, 대화상자 틀을 고칠 때 기능별 395줄을 안 읽는다. 06B가 `game.css`를 나눈 것과 같은 종류의 탐색 경계이며 파일은 하나만 늘었다.
- **UI-05 관계**: UI-05(학습·기록·결과)가 바꿀 구간은 이 파일에 모여 있어 착륙 지점이 분명해진다. 내용은 재분류하지 않았으므로 UI-05 설계를 선취하지 않는다. 구간별(기록·달력·퀴즈) 작은 파일로 쪼개지 않았다.
- **옮기지 않은 것**: `components:59-102`의 풀이 도구·보관함 줄(`.dialog-tools`·`.copy-slot`·`.library-*`)은 기능 전용이지만 공용 줄 사이의 연속 구간이 아니라 그대로 두었다. `components.css` 머리 주석은 원문 일치를 위해 고치지 않았다.

링크 순서(양쪽 HTML 같은 커밋): tokens → base → controls → components → **dialog-features** → shell-home → play → play-hint → play-overrides → print. `hint-preview.html`은 print 없이 같은 순서 뒤에 기존 inline style. HTML 변경은 링크 한 줄씩뿐이다. `unit/stylesheet-links`: `INDEX_SHEETS`·파일별 표지(`.record-summary,.record-stats{`)를 새 구조에 맞췄다(검사 의미 그대로).

### 동등성(기준 `a97e9c8` 실제 워크트리 vs HEAD, 같은 환경·같은 도구 `--root`)

- **원문**: `components.css` + `"\n"` + `dialog-features.css`가 옛 `components.css`와 바이트 단위로 같다(16,325 B). 링크 순서대로 이은 전체 원문 111,455 B `75dd059b…193d6` — 기준과 같다.
- **minified CSS**: 68,960 B `50c7767f…b6935` — 기준과 같다. 단일 HTML 469,304 B `ff495428…fb1d3a2ec`, Pages `index.html` 469,360 B, 서비스 워커 `4fdd98125571` 모두 같다.
- **도구 출력의 차이는 구조 줄뿐**: `root`·링크(6→10, 5→9)·`css.files`·파일별 줄/바이트/sha·`css.total` 줄 수·두 HTML의 줄/바이트/sha. 읽는 법은 [기준선 §6](../AICO_06_BASELINE.md).
- **화면**: 26개 상태 지문(computed style·rect) 모두 같고, `--dump` 원문 52개 파일 `diff -r` 0, 콘솔 오류·요청 실패·404·가로 넘침 0(favicon 404 예외 그대로).
- **C2 커밋(`d3d1a38`) 뒤 재측정**: 위 결과가 그대로이고(이은 원문·minify·단일 HTML·Pages·SW·26개 지문·덤프), 달라진 것은 `index.html` 소스 바이트(주석 두 줄: 18,020→18,058 B)뿐이다 — 배포본은 한 줄 주석을 지우므로 같다.

## C2 — 정적 HTML 탐색 지도

- 새 [HTML_MAP.md](../architecture/HTML_MAP.md)(작은 표 4개): 영역(header·home·stage·board·HUD·pad·힌트 카드·**두 hint dock**·result·가림·dialog 15개·`#print-output`) → id/class → 소유 JS·주요 심볼 → CSS 구간(CSS_MAP 줄) → 시험. HTML을 다시 설명하지 않고 기존 FEATURE_MAP·CSS_MAP 링크로 잇는다. 소유 관계는 JS가 `$("id")`·클래스 문자열을 쓰는 곳과 CSS selector를 대조해 확인했다(전수 보장은 아니다).
- 대조 중 찾은 것: `.keys`·`.keys-label`은 조작법 창과 풀이 화면 `#key-guide`가 함께 쓰는데 규칙은 `dialog-features:75-93`에 있다(지도에 기록, 이동 없음). 용어 도감 필터(`.technique-filters`·`.technique-count`)는 이름과 달리 `components:194-210`(대화상자 구간)에 있다. 지도의 옛 `openDialog` 표기(실재하지 않음)는 `fillDialog`로 고쳤다.
- `index.html` 주석 두 곳만 고쳤다(DOM 불변): 옛 `js/ui/game.js layoutHint`(없음) → `js/ui/play-hint-card.js createHintCard`의 `place`·`layout`, `#result-extra`를 채우는 곳 `js/ui/game.js` → `js/ui/play-result.js`. 한 줄 주석은 빌드가 지우므로 배포본 바이트는 그대로다.
- FEATURE_MAP·CSS_MAP·docs/README에서 HTML_MAP을 링크했다. 제품 JS·`UX_SESSION_HANDOFF` 등 역사 문서는 건드리지 않았다.

## 06B 후속 기술 부채 — 06D로 이관(코드 변경 안 함)

1. `tools/css-baseline.mjs`: `dumpDir` 생성(`mkdir`) 실패 경로가 서버 정리 `try/finally` 밖에 있다.
2. `tests/helpers/source-server.mjs` `closeAll`: 동기적으로 던지는 `close` 예외는 처리하지 못한다(비동기 실패만 모은다).
3. 기존 한계 유지: DPR 2·브라우저 배율·reduced motion·실제 PDF 인쇄·호버/포커스 등 상호작용 중 computed style은 26개 지문에 없다(기존 browser 시험이 본다).
4. 제품 JS 주석의 옛 `game.css` 참조(`js/ui/board-lines.js`·`hint-timeline.js`·`app/settings.js`)는 제품 JS 변경 금지 범위라 06C에서 고치지 않았다. 06D가 주석만 정리할 수 있는지 판단한다(옛 줄은 [CSS_MAP §4](../architecture/CSS_MAP.md)로 찾는다). `UX_SESSION_HANDOFF.md` 같은 역사 문서는 바꾸지 않는다.

## 검증 기록

- 코드 HEAD(`d3d1a38`과 CSS·JS 동일): lint(`--max-warnings=0`)·typecheck·format:check 통과. unit **543/543**(2분 40초), browser **192/192**, `not ok` 0, skip 0 — 시험 수는 06B와 같다(신규 시험 없음, `stylesheet-links`의 링크 순서·표지만 갱신). `build` 469,304 B(한도 819,200 B 안)·`build:pages` 469,360 B. 각 1회 실행, 간헐 실패는 보지 못했다(해결됐다는 뜻은 아니다). unit·browser는 C2 문서·`index.html` 주석 커밋 중에 돌았으나 CSS·JS·DOM은 같은 상태이고, 주석 수정 뒤 동등성 도구는 위처럼 다시 돌렸다.
- 변경 안 한 것: 제품 JS(`git diff 64d55e7 -- js` 비어 있음)·`tools/build.mjs`·tokens/base/controls/print·play 계열 CSS·golden·기존 시험의 단언·timeout·retry·skip·허용 목록. 시험 파일 변경은 `unit/stylesheet-links`의 링크·표지 두 줄뿐이다.
- 미검증: DPR 2·브라우저 배율·reduced motion·실제 PDF·호버/포커스 상태의 computed style은 26개 지문에 없다(기존 browser 시험 `layout` 등이 통과). 최종 HEAD CI는 PR #128.
