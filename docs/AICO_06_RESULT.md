# AICO-06 최종 결과 — HTML·CSS 책임 정리와 캐스케이드 동등성

[설계서](AICO_06_BLUEPRINT.md) §5의 보고. 기준 `a97e9c856c3649aaddf2fdd08a8b121dd6c4b470`(PR #124, AICO-05 완료) → 최종 HEAD(06D, PR #129). 기준 측정은 [AICO_06_BASELINE.md](AICO_06_BASELINE.md), 탐색 지도는 [CSS_MAP](architecture/CSS_MAP.md)·[HTML_MAP](architecture/HTML_MAP.md)·[FEATURE_MAP](architecture/FEATURE_MAP.md).

**결론**: 규칙·선언·순서·조건은 바이트 단위로 그대로이고(링크 순서대로 이은 원문·minify·단일 HTML·Pages·서비스 워커 버전 모두 기준과 같음), 정적 DOM·제품 JS 실행 코드·공개 API도 같다. 소스 서버 브라우저 상태 43개(기존 26 + 06D 대표 17)의 computed style·rect 지문과 원문 덤프가 기준 워크트리와 같다. 실제 AI 토큰 절감은 측정하지 않았다(AICO-09).

## 1. 세션별 결과

| 세션 | PR | 내용 |
| --- | --- | --- |
| 06A | #126 | 기준선([AICO_06_BASELINE](AICO_06_BASELINE.md)), 측정 도구 `tools/css-baseline.mjs`·소스 서버 `tests/helpers/source-server.mjs`, 링크 계약 시험 `unit/stylesheet-links`·`browser/source-pages`, CSS 지도 초기본. 제품 파일 변경 없음 |
| 06B | #127 | `game.css`(2,125줄)를 연속 구간 그대로 `shell-home`·`play`·`play-hint`·`play-overrides`로 분리하고 제거. 두 HTML 링크 갱신 |
| 06C | #128 | `components.css` 421~815행을 `dialog-features.css`로 분리. 정적 HTML 지도(HTML_MAP), `index.html` 주석 두 줄 정정 |
| 06D | #129 | 기준 워크트리 vs 최종 HEAD 통합 동등성(아래 §3~§6), 검증 도구 정리 경로 보완·회귀 시험, 시험 이름·주석 정정, 이 보고서와 문서 정합성 |

## 2. 파일 구조 (기준 → 최종)

### 2.1 CSS 파일(링크 순서, UTF-8 바이트)

| 기준 파일 | 줄 | bytes | → | 최종 파일 | 줄 | bytes |
| --- | ---: | ---: | --- | --- | ---: | ---: |
| `tokens.css` | 214 | 7,360 | 그대로 | `tokens.css` | 214 | 7,360 |
| `base.css` | 122 | 3,181 | 그대로 | `base.css` | 122 | 3,181 |
| `controls.css` | 907 | 23,293 | 그대로 | `controls.css` | 907 | 23,293 |
| `components.css` | 815 | 18,700 | 1~419 | `components.css` | 419 | 10,742 |
| | | | 421~815 | `dialog-features.css` | 395 | 7,957 |
| `game.css` | 2,125 | 51,931 | 1~413 | `shell-home.css` | 413 | 8,805 |
| | | | 415~1049 | `play.css` | 635 | 15,378 |
| | | | 1051~1696 | `play-hint.css` | 646 | 16,763 |
| | | | 1698~2125 | `play-overrides.css` | 428 | 10,982 |
| `print.css` | 292 | 6,985 | 그대로 | `print.css` | 292 | 6,985 |
| **합계** | **4,475** | **111,450** | | **합계(10개)** | **4,471** | **111,446** |
| 링크 순서대로 `"\n"`으로 이은 원문 | 4,475 | 111,455 | | 같음 | 4,471 | **111,455** |

- 기준 6개 → 최종 10개. 파일별 합 111,450 → 111,446 B(−4)와 줄 4,475 → 4,471(−4)은 **구간 사이의 빈 줄 4개**(옛 `game.css` 414·1050·1697, 옛 `components.css` 420)가 파일 끝 빈 줄 대신 빌드가 파일 사이에 끼우는 `"\n"`으로 옮겨 간 것이다. 이은 원문은 `"\n"`이 5개 → 9개로 늘어 둘 다 111,455 B이고 **바이트 단위로 같다**(§3).
- 소스 위치의 원문 비교: `shell-home + "\n" + play + "\n" + play-hint + "\n" + play-overrides` = 옛 `game.css`(51,931 B), `components + "\n" + dialog-features` = 옛 `components.css`(18,700 B) — 둘 다 `===` 참(같은 Node에서 문자열 비교).
- **06C 기록의 정정**: 06C의 CURRENT(`c94efca`)가 옛 `components.css`를 "16,325 B"로 적은 것은 JS 문자열 길이(UTF-16 코드 단위 = 코드 포인트 16,325)다. 실제 UTF-8 바이트는 **18,700 B**이다(한글 주석). 위 표와 기준선이 바이트의 권위이고, 원문이 같다는 결론은 그대로다.

### 2.2 HTML과 링크

| | 기준 | 최종 |
| --- | --- | --- |
| `index.html` | 230줄 17,788 B, 링크 6개 | 234줄 18,058 B, 링크 10개 |
| `hint-preview.html` | 60줄 4,247 B, 링크 5개(print 없음) + inline `<style>` | 64줄 4,479 B, 링크 9개(print 없음) + 같은 inline `<style>` |
| `index.html` 순서 | tokens → base → controls → components → game → print | tokens → base → controls → components → **dialog-features → shell-home → play → play-hint → play-overrides** → print |
| `hint-preview.html` 순서 | 위에서 print만 뺌 | 위에서 print만 뺌(공통 9개 뒤 inline style — 기존 위치) |

`@import`·`@layer`·외부 URL·CSS 상대 리소스 경로는 기준과 같이 없다. 링크 표기는 `tools/build.mjs` `STYLE_LINK`가 읽는 기존 형식 그대로이고 빌더는 바꾸지 않았다.

## 3. 동등성 — 원문·minify·배포본

같은 컨테이너에서 `tools/css-baseline.mjs`를 기준 워크트리(`--root`)와 HEAD에 돌린 결과(재현 §8). **규칙·결과 줄**은 모두 같고, 다른 줄은 구조 줄뿐이다(`root`·링크·`css.files`·파일별 줄/바이트/sha·`css.total` 줄 수·두 HTML의 줄/바이트/sha).

| 항목 | 기준 `a97e9c8` | 최종 HEAD |
| --- | --- | --- |
| 이은 원문 | 111,455 B `75dd059b0a272ff905541163575dd2167274d56c1dd54cde4cb378cf6df193d6` | 같음 |
| minify(build와 같은 esbuild 0.24.2 `transform` css·minify·charset utf8) | 68,960 B `50c7767fec92fa64fed1167a70d41a52dd8f570237da9f727c13fbaa4b9b6935` | 같음 |
| `npm run build` 단일 HTML | 469,304 B `ff49542800e52aa368ecabe9f2fbf1911e99732a112de0c740b5708fb1d3a2ec`(js 387,395 + css 68,960) | 같음 |
| `<style>` = minify 결과 / `<style>` 수 / 남은 stylesheet 링크 | 참 / 1 / 0 | 같음 |
| `npm run build:pages` `index.html` | 469,360 B `eb5273d4ffd89d5f542d15339fd9fae82df547cab97acde90463a2c6b1d2cf02` | 같음 |
| 서비스 워커 버전(내용 해시) | `4fdd98125571` | 같음 |
| Pages 파일 | `.nojekyll icon-192.png icon-512.png icon.svg index.html manifest.webmanifest sw.js` | 같음 |

- 크기만이 아니라 전체 산출물의 sha256이 같다. 800 KiB(819,200 B) 한도 대비 여유 349,896 B — 단일 HTML·Pages·PWA 오프라인 계약은 그대로다.
- 원문이 바이트 단위로 같으므로 selector·at-rule 조건·순서·중복·속성·값·`!important`가 모두 같다(minifier가 지우는 차이도 원문 비교가 잡는다). 정규화는 하지 않았다.

## 4. 제품 JS·정적 DOM·검사 범위

| 항목 | 결과 | 방법 |
| --- | --- | --- |
| 제품 JS | 115개 파일 목록 같음. 글자가 다른 파일 3개(06D 주석) — **esbuild minify(주석 제거) 결과 차이 0**, `export` 이름 목록 같음 | 기준 워크트리·HEAD의 `js/**/*.js`를 파일마다 minify해 비교(scratch 스크립트) + 단일 HTML js 387,395 B·sha 동일 |
| `index.html` DOM | 링크·주석을 뺀 노드 478개(요소·속성·텍스트·순서) **같음**, button 23개 | Chromium `DOMParser`로 두 파일을 파싱해 요소 이름·모든 속성(`id`·`class`·`data-*`·`aria-*`·`role`·`hidden`·`inert`·`tabindex`…)·텍스트 노드(공백 포함)를 문서 순서대로 비교 |
| `hint-preview.html` DOM | 링크·주석 제외 51개 노드 같음(inline `<style>` 내용·위치 포함) | 같음 |
| 텍스트 diff | 두 HTML: 링크 줄과 `index.html` 주석 두 줄(06C)뿐 | `git diff a97e9c8 HEAD -- index.html hint-preview.html` |
| 제품 JS 주석(06D) | `js/ui/board-lines.js`·`js/ui/hint-timeline.js`·`js/app/settings.js`의 옛 `css/game.css` → `css/play.css`·`css/play-hint.css`·`css/play.css`(selector가 실제로 있는 파일을 grep으로 확인) | 실행 코드 변경 0 |
| 디자인 규칙 범위 | `unit/design-rules`는 `walk("css")`로 `css/*.css` 10개를 모두 읽는다(controls 외 덮어쓰기 금지·중괄호·이모지 등). 변이 확인은 §6.4 | 시험 파일은 기준과 같다 |
| 기존 시험·기대값 | `git diff a97e9c8 HEAD -- tests`는 **새 파일 4개만**(`unit/stylesheet-links`·`unit/verify-tools`·`browser/source-pages`·`helpers/source-server`). 기존 시험·`tests/fixtures`(86 DOM 스냅숏 `play-render.golden.json`, 힌트 설명 1,418+24 기대값)·`design-rules` 변경 없음 | git diff |

## 5. 브라우저 상태 비교(소스 서버, 기준 워크트리 vs HEAD)

환경: Node v22.23.5 · esbuild 0.24.2 · Playwright 1.63.0 · Chromium 158.0.8127.88 headless · Linux 6.18.44-fc-v1422 x64 4코어. 상태마다 모든 요소의 computed style(속성 이름 정렬)과 rect(0.01px)의 sha256, 콘솔 오류·`pageerror`·요청 실패·404, 가로 넘침을 잰다.

### 5.1 기존 26개 상태(06A와 같은 정의)

첫 화면·풀이 화면 × viewport 5(1280×800 마우스, 390×844·844×390·320×568·568×320 터치) × 시스템 다크/라이트 = 20, 힌트 견본 4(1280×800·390×844 × 2), 인쇄 미디어 2. **26개 지문 모두 기준과 같고 `--dump` 원문 52개 파일 `diff -r` 차이 0.** 오류·404·가로 넘침 0(견본 favicon 404 예외, §7).

알아 둘 점: 기존 "인쇄 미디어" 2개는 출력 DOM이 없는 상태라 화면 지문과 style 해시가 같다(`print.css`의 실제 인쇄 규칙은 `#print-output`이 찼을 때만 적용). 그래서 06D가 아래 실제 출력 상태를 더했다.

### 5.2 06D 대표 추가 상태 17개(`--extra`)

같은 도구에 옵션으로 더했다(같은 `snapshot`·`capture`; 시각 회귀 프레임워크나 모든 조합 시험이 아니다). 이 상태들만 `Math.random` 순서와 `Date`를 고정한다(퀴즈 문항·날짜 글자가 실행마다 같도록 — 두 쪽에 똑같이 적용).

| 상태 | 조건 | 기준 = HEAD |
| --- | --- | --- |
| 명시 화면 색 라이트(시스템 다크) / 명시 다크(시스템 라이트) | 설정 `#set-scheme`로 고른 뒤 풀이 화면, 1280×800 | 같음 |
| DPR 2 | 풀이 화면 1280×800 라이트, 390×844 터치 다크 | 같음 |
| reduced motion | 풀이 화면 1280×800 라이트 | 같음 |
| 퍼즐 인쇄 대화상자 | 숫자·메모를 넣고 "풀던 상태"+"정답지 포함", 화면 미디어 | 같음 |
| 실제 인쇄 출력 | 위에서 인쇄 버튼(`window.print` 막음) → `#print-output` 생성 → 인쇄 미디어, 1280×800·390×844 | 같음. **실제 PDF**(`page.pdf`, `preferCSSPageSize`) 2쪽, 날짜·ID를 뺀 PDF 바이트 sha·첫 장·판 위치 같음 |
| 힌트 위치 짚기 | 어려움+ 4242 "다음 숫자" → 위치 이름 둘 이상 장면 → 첫 위치 이름 호버(`.loc-peek`) | 같음 |
| 힌트 카드(좁은 화면 도크) | 390×844 보통 4242 "다음 숫자" | 같음 |
| 링크 강조 | `hint-preview.html#aic`에서 링크 꼬리표 호버(`board[data-link-focus]`), 1280×800 다크 | 같음 |
| 포커스·호버 | 머리글 버튼 키보드 포커스(Shift+Tab→Tab) + 칸 호버 | 같음 |
| 직접 입력 | 첫 화면 → 직접 입력 탭 → 판에 직접 → 칸에 숫자 | 같음 |
| 결과 | 390×844 보통 4242를 끝까지 풀어 결과 카드 | 같음 |
| 가림(일시정지) | `p` 키, 1280×800 다크 | 같음 |
| 설정 / 퀴즈 | 390×844 다크 설정 창, 라이트 퀴즈 창 | 같음 |

- 17개 모두 오류·404·요청 실패·가로 넘침 0. HEAD에서 두 번 돌려 17개 지문이 같았다(결정성) — 수치는 §8.
- 명시 라이트(시스템 다크)·명시 다크(시스템 라이트)는 각각 시스템 라이트·다크 풀이 화면(§5.1)과 지문이 같다 — `html[data-scheme]`이 시스템 설정을 이기고 같은 토큰 값을 준다는 기존 동작의 확인이다.

### 5.3 기존 시험이 맡은 부분(반복하지 않음)

호버·클릭으로 바뀌는 힌트 장면 단계·범례·긴 AIC 링크 단계별 상태·외곽선 픽셀(6개 배율), 상태 변화 중 판 좌표 0px, 버튼 가운데 맞춤 1px, 학습지 인쇄의 PDF 쪽 수, 브라우저 배율은 기존 `browser/hint-scene`·`hint`·`play-render`(86 스냅숏)·`layout`이 HEAD에서 기대값 변경 없이 통과한 것으로 갈음한다(§6). 기대값이 기준 이전부터 그대로이므로 통과는 기준과 같은 결과를 뜻한다.

## 6. 시험·실행

### 6.1 실행 결과(최종 코드 HEAD)

코드 HEAD `8059e24`(이후 커밋은 문서만), 위 §5 환경에서 각 1회:

| 검사 | 결과 | 시간 |
| --- | --- | --- |
| `npx eslint . --max-warnings=0` · `npx tsc -p tsconfig.json` · `npx prettier --check js tools tests css` | 통과 | — |
| `npm run test:unit` | **546/546**, fail·skip·cancelled 0 | 2분 40초 |
| `npm run test:browser` | **192/192**, `not ok` 0, skip 0 | 5분 8초 |
| `npm run build` | `deploy/index.html` 469,304 B, sha256 `ff495428…fb1d3a2ec`(기준과 같음) | — |
| `npm run build:pages` | `deploy-pages/index.html` 469,360 B `eb5273d4…2cf02`, sw `4fdd98125571`(기준과 같음) | — |
| 최종 HEAD CI(all checks pass) | PR #129에서 확인(GitHub가 권위) | — |

시험 수 변화(기준 → 최종): unit 535 → 546(06A `stylesheet-links` +8, 06D `verify-tools` +3), browser 189 → 192(06A `source-pages` +3). 06B·06C는 시험 수를 바꾸지 않았다. 기존 시험의 단언·timeout·retry·skip·허용 목록은 바꾸지 않았다. 간헐 실패는 이번 실행에서 보지 못했다(해결됐다는 뜻은 아니다).

### 6.2 06D 신규 시험 `unit/verify-tools`(3개, 약 0.5초, 브라우저·코퍼스 없음)

- `closeAll`: `close()`의 동기 예외·비동기 거부·성공·빈 항목이 섞여도 셋 다 닫고 실패를 순서대로 돌려준다.
- `closeAll`: 앞 자원의 `close`가 동기적으로 던져도 실제 소스 서버가 닫힌다(연결 거부 확인). 회귀로 서버가 남아도 `finally`가 닫아 시험이 멈추지 않고 실패로 끝난다.
- `css-baseline --browser --dump <파일 아래 경로>`: 덤프 폴더를 못 만들면 브라우저를 띄우지 않고 원래 `ENOTDIR`와 종료 코드 1로 곧바로 끝난다(실패가 숨지 않는다).

**민감도(실제로 되돌려 확인)**: `closeAll`을 06C의 `resources.map(r => r?.close())`로 되돌리면 앞 두 시험이 `not ok`. 덤프 순서를 06C로 되돌리면 셋째 시험은 **그대로 통과**한다 — Node는 최상위 `await`의 거부로 프로세스를 끝내므로 열린 서버가 프로세스 밖으로 새지 않는다. 즉 옛 경로의 누출은 같은 프로세스 안에서만의 문제였고, 06D는 자원 획득 전에 폴더를 만들도록 순서를 바꿔 그 경로 자체를 없앴다(코드 순서로 확인). 셋째 시험은 "실패가 숨지 않고 브라우저 전에 끝난다"는 계약을 지킨다.

### 6.3 06B/06C 후속 기술 부채

| 부채 | 처리 |
| --- | --- |
| `css-baseline` `dumpDir` 생성이 서버 정리 `try/finally` 밖 | 해결: `mkdirSync`를 `startSourceServer` 앞으로 옮김(최소 수정) |
| `closeAll`이 동기 `close` 예외를 못 모음 | 해결: `resources.map(async r => r?.close())` — 동기 예외가 거부가 되어 나머지도 닫는다 |
| 회귀 시험 | `unit/verify-tools` 3개(§6.2) |
| `browser/source-pages` 시험 이름의 "9개"/"8개" | 해결: 이름을 `SHEETS`의 실제 개수로 만든다(지금 10/9). 단언은 그대로(`unit/stylesheet-links`가 명시 순서 10개를 고정) |
| 06C CURRENT의 `components.css` 16,325 B | 정정: UTF-8 18,700 B(§2.1). 역사 커밋은 고치지 않는다 |
| 제품 JS 주석의 옛 `game.css` | 해결: 3곳 주석만(§4), minify 차이 0·단일 HTML sha 같음 |
| 검증 도구 정리 경로 점검 | `css-baseline`: `--build` 임시 폴더 `try/finally`, 서버·브라우저 `closeAll`, 컨텍스트마다 `finally` `ctx.close()`. `browser/source-pages`: `before` 실패 시 서버 닫기, `after`의 `closeAll`. `browser/helpers/single-file`: 단계별 `attempt`. 범용 자원 관리 도구는 만들지 않았다. **남은 것**: UI-01 도구 `tools/ui-baseline.mjs`는 `try/finally` 없이 끝에서만 정리한다(실패 시 임시 폴더가 남을 수 있음) — UI-01 기준 도구라 바꾸지 않고 기록만 |
| `hint-preview.html` favicon 404 | 기존 예외 유지(탭 아이콘 링크가 없어 브라우저가 `/favicon.ico`를 요청). 제품 파일을 바꾸지 않고 도구·시험이 이 경로만 제외 |

### 6.4 검사 범위·민감도

- `unit/design-rules`: 분리로 생긴 파일 6개(`components`·`dialog-features`·`shell-home`·`play`·`play-hint`·`play-overrides`) 끝에 각각 `.quiz-x .btn { padding: 0; }`를 임시로 붙이면 6번 모두 "controls.css 밖의 CSS는 컨트롤의 여백·높이·정렬을 직접 덮어쓰지 않는다"가 `not ok`, `play-hint.css`에 닫히지 않은 `{`를 붙이면 "CSS 파일마다 중괄호 짝"이 `not ok`였다(확인 뒤 원본 복원, `git status` 깨끗). 시험 파일은 기준과 같고 `walk("css")`가 새 파일을 자동으로 읽는다.
- 기준선 §4의 민감도(링크 두 개 순서만 바꿔도 이은 원문·minify·단일 HTML·Pages 버전과 21개 지문이 달라짐)는 06A에서 확인했다. 06D 추가 상태는 각자 기본 풀이 화면과 다른 지문을 내(명시 라이트 제외 — 같은 값이 맞다) 상태를 실제로 바꾼다는 것만 확인했고, 상태별 변이 민감도는 따로 재지 않았다.

## 7. 미검증·남은 위험

- 지문은 이 Chromium 버전·글꼴 환경에서만 비교할 수 있다. Firefox·Safari·실기기·실제 프린터 출력은 보지 않았다(PDF는 Chromium `page.pdf`).
- 모든 상호작용 조합을 덮지 않는다: 상태 43개 + 기존 browser 시험이 범위다. 예: 학습지 인쇄의 화면 비교, 기록·달력·백업 창의 지문, 844×390·568×320의 추가 상태, 브라우저 배율 줌(DPR 2로 대표)은 지문 비교에 없다 — 원문·minify가 같으므로 같은 입력에서 다른 결과가 날 근거는 없지만 직접 측정은 아니다.
- `hint-preview.html` favicon 404(기존 예외).
- 별도 과제로 유지: AICO-05F 검증 도구의 반복 코퍼스 생성 비용(AICO-09), 기존 간헐 실패(저장·퀴즈·reload — 이번 실행에서 보지 못함은 해결을 뜻하지 않는다), 학습 안내 누출.
- 실제 AI 토큰 절감: 측정하지 않음(AICO-09).

## 8. 재현

```bash
git worktree add <임시>/base a97e9c856c3649aaddf2fdd08a8b121dd6c4b470
ln -s "$PWD/node_modules" <임시>/base/node_modules
node tools/css-baseline.mjs --build --browser --extra --dump <임시>/dump-head > head.txt
node tools/css-baseline.mjs --root <임시>/base --build --browser --extra --dump <임시>/dump-base > base.txt
diff base.txt head.txt          # 구조 줄(§3)만 다르면 동등
diff -r <임시>/dump-base <임시>/dump-head   # 비어 있어야 한다
```

소요(4코어 컨테이너): 한쪽 `--build --browser --extra` 약 2분 30초, 기존 26개 상태만(`--build --browser`) 약 70초. 06D에서는 기준 1회·HEAD 2회(결정성)를 돌렸다. 정적 DOM·JS 비교는 scratch 스크립트로 했다(§4의 방법 — 영구 도구로 두지 않음).

## 9. 탐색 지도와 UI-03~06 경계

### 9.1 세 지도의 역할

| 지도 | 역할 | 언제 연다 |
| --- | --- | --- |
| [FEATURE_MAP](architecture/FEATURE_MAP.md) | 기능 → JS 심볼·시험 시작점·계약 | 기능 하나를 고칠 때 맨 먼저(AGENTS 탐색 순서) |
| [CSS_MAP](architecture/CSS_MAP.md) | 적용 순서(우선순위), 기능 → `파일:줄` 구간 → 대표 selector → 소비 JS → 시험, 여러 파일이 같은 요소를 만지는 곳(§3), 옛 `game.css`·`components.css` 줄 대응(§4) | 스타일을 고칠 때 |
| [HTML_MAP](architecture/HTML_MAP.md) | `index.html` 영역 → id·class → 소유 JS → CSS 구간 → 시험, dialog 15개·두 hint dock·`#print-output` | 정적 HTML 영역의 주인을 찾을 때 |

06D 점검: 두 지도의 `파일:줄` 범위 99곳·`@media` 줄 47곳·selector 261개·id 87개·JS 경로 164곳·심볼 45개를 실제 파일과 대조해(scratch 스크립트) 실재하지 않는 참조가 없다(와일드카드 표기 `.mark-assumed-*`·`#daily-*`·`#hud-*`와 역사 설명의 `css/game.css`만 걸렸고 의도된 것). §3의 순서 관계(`play-hint` 링크 강조 612가 601 뒤, `.records-subtitle` 112·67, 퀴즈 판 247·281 등)도 줄을 열어 확인했다.

### 9.2 기능별 주 탐색 범위(최종)

| 고칠 것 | 읽을 CSS(줄) | 함께 볼 후행 규칙 |
| --- | --- | --- |
| 첫 화면·머리글 | `shell-home.css`(413) | 터치 머리글 `play-overrides:201-373` |
| 판·입력·HUD·결과·가림 | `play.css`(635) | 숫자 현황·색칠·직접 입력·터치 `play-overrides`(428) |
| 힌트 카드·장면·근거·링크 | `play-hint.css`(646) | 위치 짚기·다음 숫자 `play-overrides:32-112`, 도크 터치 배치 `play-overrides:201-373` |
| 대화상자 틀·설정 줄·키 설정 | `components.css`(419) | 컨트롤 크기는 `controls.css`(변수만) |
| 기록·달력·퀴즈·해법 상세·업적 | `dialog-features.css`(395) | 틀은 `components.css`, `.keys`는 풀이 화면 `#key-guide`와 공유 |
| 인쇄 | `print.css`(292) | — |

기준에서는 같은 일을 위해 `game.css` 2,125줄(전체 CSS의 47.5%) 또는 `components.css` 815줄을 열어야 했다. 파일 경계가 읽을 범위를 줄인다는 것은 구조상 사실이고, **AI 토큰이 실제로 얼마나 줄었는지는 재지 않았다(AICO-09)**.

### 9.3 UI-03~06에 넘기는 경계

- **UI-03 Workbench(게임 화면)**: `play.css`·`play-hint.css`·`play-overrides.css`, HTML은 HTML_MAP §3. `play-overrides`는 여러 기능의 후행 override라 재배열하지 않았다 — UI-03이 화면을 다시 짤 때 이 파일의 터치·짧은 가로 규칙(`@202`~`@290`)이 앞 두 파일을 덮는다는 점을 먼저 본다.
- **UI-04 홈·설정**: `shell-home.css`, 설정 줄·키 설정은 `components.css:312-419`.
- **UI-05 학습·기록·결과**: 기능별 창 내용 `dialog-features.css`, 결과 카드 `play.css:402-498`·`602-635`, 퀴즈·해법 예제의 판 크기는 `dialog-features:247-282`.
- **UI-06 통합 검증**: 이 보고서의 도구(`css-baseline --browser --extra`)는 동등성 측정 도구일 뿐 기준값을 고정하지 않는다. UI가 의도적으로 바뀌면 새 기준을 승인하는 기존 절차를 따른다.
- **공유 규칙의 위치(바꾸지 않음)**: 값은 `tokens.css`, 컨트롤 크기·여백·정렬의 단일 권위는 `controls.css`(화면 CSS는 변수만, `unit/design-rules`), 상태 안정성(판 좌표 0px·버튼 가운데 1px)은 [DESIGN_SYSTEM](DESIGN_SYSTEM.md)·`browser/layout`, 적용 순서는 `index.html` 링크(`unit/stylesheet-links`).
- [UI_ARCHITECTURE_BLUEPRINT](UI_ARCHITECTURE_BLUEPRINT.md)·[HANDOFF](UI_ARCHITECTURE_HANDOFF.md)의 역사적 기준·결정과 UI-01 기준선(`docs/ui-baseline/`)은 바꾸지 않았다. 거기의 `game.css`·`components.css` 참조는 CSS_MAP §4의 대응표로 새 파일·줄을 찾는다.

## 10. 다음 행동

- 조율자 검토·병합(자동 머지 안 함). AICO-07·UI-03~06은 이 PR에서 시작하지 않았다.
- AICO-09: 지도·계층 자동 검사와 토큰 비용 재측정, 05F 반복 코퍼스 비용.
