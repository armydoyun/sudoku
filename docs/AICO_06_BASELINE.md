# AICO-06 기준선 (06A A1)

AICO-06(HTML·CSS 책임 정리)의 **현재 main 기준 측정**이다([설계서](AICO_06_BLUEPRINT.md) §3·§4 06A). UI-01·02의 기준선([UI_ARCHITECTURE_HANDOFF](UI_ARCHITECTURE_HANDOFF.md)·`ui-baseline/`)과 별개이며 그것을 덮어쓰지 않는다. 06B~D의 동등성은 **같은 도구를 같은 환경에서 기준 워크트리와 최종 HEAD에 돌려** 비교한다. 이 값을 시험이나 fixture로 고정하지 않는다(UI가 의도적으로 바뀌면 기준도 바뀐다).

## 1. 기준 커밋과 환경

| 항목 | 값 |
| --- | --- |
| 기준 | `a97e9c856c3649aaddf2fdd08a8b121dd6c4b470`(PR #124 병합, AICO-05 완료) |
| 측정 시점 main | `3c0f116`(PR #125 설계 병합). 기준과의 차이는 `docs/AICO_06_BLUEPRINT.md` 추가 한 파일뿐(`git diff a97e9c8 3c0f116 -- css js tools tests index.html hint-preview.html` 비어 있음) |
| Node / esbuild / Playwright | v22.23.5 / 0.24.2 / 1.63.0(`npm ci` 고정 버전) |
| 브라우저 | Chromium 158.0.8127.88 headless(`--no-sandbox`), 사전 설치본 |
| OS | Linux 6.18.44-fc-v1362 x64, 4코어 컨테이너 |
| viewport | 1280×800 마우스, 390×844 터치, 844×390 터치 landscape, 320×568 터치, 568×320 터치 짧은 가로 (`isMobile`·`hasTouch`는 터치 4개) |
| 테마 | 시스템 설정(`prefers-color-scheme`)을 dark·light로 에뮬레이트(`html[data-scheme]` 없음). 인쇄는 `emulateMedia print`. reduced motion은 측정하지 않았다 |
| DPR | 1(전부). DPR 2·브라우저 배율·실제 PDF는 측정하지 않았다 — 기존 `browser/layout`이 본다 |
| 판·상태 | 번호 4242 보통 난이도(`tests/browser/helpers/app.mjs` `SEED`와 같음), 새 프로필(저장소 비어 있음) |

## 2. 링크·CSS·HTML (기준 = 측정 시점 main, 동일)

링크 순서(`index.html`): `tokens → base → controls → components → game → print`. `hint-preview.html`: 같은 순서에서 `print`만 없고 그 뒤에 inline `<style>` 하나(`.preview*`).

| 파일 | 줄 | 바이트 | sha256 |
| --- | ---: | ---: | --- |
| `css/tokens.css` | 214 | 7,360 | `e1a02b50…f8f6e04` |
| `css/base.css` | 122 | 3,181 | `26880feb…176ad0e` |
| `css/controls.css` | 907 | 23,293 | `8a53d4c3…5377285` |
| `css/components.css` | 815 | 18,700 | `f86c1740…477a980` |
| `css/game.css` | 2,125 | 51,931 | `f0ff1314…0125197` |
| `css/print.css` | 292 | 6,985 | `e5c25747…d276d72` |
| 링크 순서대로 `"\n"`으로 이은 원문 | 4,475 | 111,455 | `75dd059b…193d6` |
| 그것을 build와 같은 옵션(`transform` loader css·minify·charset utf8)으로 minify | — | 68,960 | `50c7767f…b6935` |
| `index.html` | 230 | 17,788 | `227e2f0c…e51e34` |
| `hint-preview.html` | 60 | 4,247 | `840aa502…927fad3` |

(설계서 §2의 `111,450`은 파일별 바이트 합이고, 위 `111,455`는 파일 사이 `"\n"` 다섯 개를 더한 이은 원문이다. 줄 수 4,475는 같다. 해시 전체는 `node tools/css-baseline.mjs`가 출력한다.)

## 3. 배포본

| 산출물 | 바이트 | sha256 |
| --- | ---: | --- |
| `npm run build` 단일 HTML | 469,304 (js 387,395 + css 68,960) | `ff495428…fb1d3a2ec` |
| `npm run build:pages`의 `index.html` | 469,360(+ manifest 링크) | `eb5273d4…2cf02` |
| Pages 서비스 워커 버전 | — | `4fdd98125571` |

- 단일 HTML의 `<style>`은 하나이고 위 minify 결과와 글자 단위로 같다(`escapeClosing` 외 변환 없음). `rel="stylesheet"` 링크·`./css/`는 남지 않는다.
- 한도 819,200 B(800 KiB) 대비 여유 349,896 B. 05F 최종 기록(469,304 B)과 같다.
- Pages 파일 목록: `.nojekyll icon-192.png icon-512.png icon.svg index.html manifest.webmanifest sw.js`.

## 4. 소스 서버 computed style·위치 지문

`--browser`는 소스 서버로 `index.html`(첫 화면·풀이 화면)과 `hint-preview.html`을 열어, 상태마다 **모든 요소의 computed style(정렬한 전체 속성)**과 **요소 위치(rect, 0.01px)**의 sha256을 낸다. 상태 26개: 첫 화면 10(viewport 5 × 다크/라이트), 풀이 화면 10, 힌트 견본 4(1280×800·390×844 × 2), 인쇄 미디어 2(첫 화면·견본, 1280×800). 요소 수는 첫 화면 650, 풀이 화면 744, 견본 1,979.

- 같은 환경에서 **두 번 돌려 26개 지문이 모두 같다**(속성 열거 순서가 실행마다 달라 속성 이름을 정렬한다). 기준 워크트리와 측정 시점 main도 26개 모두 같다.
- 모든 상태에서 콘솔 오류·`pageerror`·요청 실패·404가 없다. 예외: `hint-preview.html`에는 탭 아이콘 링크가 없어 브라우저가 `/favicon.ico`를 요청해 404가 난다(기존 동작, 제품 HTML을 바꾸지 않으므로 기록만 — 도구와 시험이 이것만 제외한다).
- 가로 넘침은 전 상태 0px.
- **민감도**(기준 워크트리에서 `index.html`의 `components`·`game` 링크 순서만 맞바꿈, 바이트는 같음 — 확인 뒤 되돌림): 이은 원문 sha·minify sha·단일 HTML sha·Pages 버전이 모두 달라졌고, 26개 상태 중 21개(첫 화면 10·풀이 화면 10·첫 화면 인쇄 1)의 style 지문이 달라졌고 풀이 화면 10개는 rect도 달라졌다. `index.html`만 바꿨으므로 힌트 견본 5개는 그대로였다. 규칙 순서만 바뀌어도 이 도구가 잡는다.
- 한계: 위 지문은 이 Chromium 버전·글꼴 환경에서만 비교할 수 있다(다른 환경 값과 비교하지 않는다). 지문이 같다는 것은 위 상태에서의 computed style·위치가 같다는 뜻이며, 모든 상호작용 상태(호버·포커스·힌트 장면 등)를 덮지 않는다 — 그 범위는 기존 browser 시험(`hint-scene`·`play-render` 등)과 minify 동등성이 맡는다.

## 5. 재현

```bash
git worktree add /tmp/aico06-base a97e9c856c3649aaddf2fdd08a8b121dd6c4b470
ln -s "$PWD/node_modules" /tmp/aico06-base/node_modules
node tools/css-baseline.mjs --build --browser > head.txt
node tools/css-baseline.mjs --root /tmp/aico06-base --build --browser > base.txt
diff head.txt base.txt      # root 줄만 다르면 동등
```

- 옵션: `--root <폴더>`(기본은 이 저장소) · `--build`(단일 HTML·Pages 바이트·sha) · `--browser`(위 26개 상태) · `--dump <폴더>`(상태마다 원문 `*.style.txt`·`*.rect.txt` — `diff -r`로 어디가 다른지 본다). 소요 약 45초(`--browser` 포함, 4코어).
- 도구는 `tools/css-baseline.mjs`, 소스 서버는 `tests/helpers/source-server.mjs`(시험 `browser/source-pages`와 공용). 기준 워크트리에는 도구를 복사하지 않고 **이 저장소의 도구에 `--root`를 준다** — 두 쪽이 같은 esbuild·같은 코드로 재어진다.
- 시험(`unit/stylesheet-links`·`browser/source-pages`)은 기준 값을 고정하지 않고 링크 순서·존재·빌드 포함·실제 로딩의 계약만 지킨다(§4와 별개).

## 6. 06B 비교 읽는 법(분리 뒤)

파일을 나눈 뒤 같은 도구를 기준 워크트리와 HEAD에 돌리면 줄은 **두 종류**로 갈린다.

- **구조가 바뀌어서 다른 줄(정상)**: `root`, `index.links`·`preview.links`(파일 6→9개·5→8개), `css.files`, `css.file …`(파일별 줄·바이트·sha), `css.total`의 **줄 수**(4,475→4,472: 옛 414·1050·1697줄의 빈 줄 3개가 파일 끝 빈 줄이 되는 대신 빌드가 끼우는 `"\n"`이 같은 빈 줄을 만든다), `html …`(링크 줄만 늘어난 두 HTML). 06B 분리본은 이 줄들만 다르다.
- **규칙·결과가 바뀌면 다른 줄(동등성 게이트)**: `css.total`의 **바이트**(111,455)와 `css.joined.sha256`(`75dd059b…193d6` — 분리본을 `"\n"`으로 이은 원문이 옛 `game.css`를 이은 것과 **바이트 단위로 같다**), `css.minified`, `build.*`(단일 HTML·Pages 바이트·sha·서비스 워커 버전), `browser …` 26개 지문. 이 줄이 하나라도 다르면 규칙 내용·순서가 바뀐 것이다(§4 민감도: 링크 순서 교체 시 전부 달라진다).

파일 경계를 줄 수만 맞추려 다시 옮기지 않는다.
