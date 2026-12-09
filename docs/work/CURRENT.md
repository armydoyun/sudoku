# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 06A는 PR #126과 `b127138`의 이 파일, 05F는 PR #124와 `a97e9c8`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-06B — game.css 연속 구간 분리 ([설계서](../AICO_06_BLUEPRINT.md) §4 06B) |
| Status | IN REVIEW(Draft) — B1·B2·06A 후속 완료, 로컬 정식 검증 통과, 최종 HEAD CI 확인 전 |
| Branch | `claude/aico-06b-session-2xfbf1` → `main` |
| Base SHA | `b127138`(PR #126 06A 병합, 2026-12-09). AICO-06 기준 `a97e9c8`과 CSS·HTML·JS 동일 |
| PR | [#127](https://github.com/armydoyun/sudoku/pull/127) Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | 최종 HEAD CI → Draft 해제. 06C·UI-03~06은 시작하지 않는다 |

## 선행 확인

- PR #126(06A) `merged`(2026-12-09 06:34Z, 병합 커밋 `b127138`), `origin/main` = `b127138`. 작업 브랜치는 그 위에서 시작했다.

## B1·B2 — 분할

- 옛 `css/game.css`(2,125줄)를 완전한 규칙의 연속 구간 그대로 4개로 옮기고 `game.css`를 지웠다(중복 호환 파일 없음). 줄 대응은 [CSS_MAP §4](../architecture/CSS_MAP.md).

  | 파일 | 옛 줄 | 줄 |
  | --- | --- | ---: |
  | `shell-home.css` | 1~413 | 413 |
  | `play.css` | 415~1049 | 635 |
  | `play-hint.css` | 1051~1696 | 646 |
  | `play-overrides.css` | 1698~2125 | 428 |

  옛 414·1050·1697줄은 구간 사이의 빈 줄이다. 파일 끝 빈 줄은 prettier가 허용하지 않지만, 빌드가 파일 사이에 끼우는 `"\n"`이 같은 빈 줄을 만든다.
- 링크 순서(양쪽 HTML 같은 커밋에서 갱신): tokens → base → controls → components → shell-home → play → play-hint → play-overrides → print. `hint-preview.html`은 print 없이 같은 순서 뒤에 기존 inline style. HTML 변경은 링크 줄뿐이다.
- 보존 확인: 링크 강조(옛 1651→1662 = `play-hint` 601→612)와 도크 조건(옛 1605/1619 = `play-hint` `@555`/`@569`)은 같은 파일 안 순서 그대로, 터치·짧은 가로(옛 1899~2070 = `play-overrides` 202~373)는 `play-hint` 뒤. 숫자 현황·위치 참조·색칠·직접 입력·cell-picker는 `play-overrides` 안에서 재배치하지 않았다.

## 동등성(기준 `a97e9c8` 실제 워크트리 vs HEAD, 같은 환경·같은 도구 `--root`)

- **원문**: 네 파일을 링크 순서대로 `"\n"`으로 이으면 옛 `game.css`와 **바이트 단위로 같다**. 최상위 규칙 291개(주석 포함 원문) 순서·내용 동일, `@media` 19개·`!important` 0개 동일. 따라서 전체 이은 원문도 같다(`75dd059b…193d6`, 111,455 B).
- **minified CSS**: 68,960 B `50c7767f…b6935` — 기준과 같다. 단일 HTML 469,304 B `ff495428…fb1d3a2ec`, Pages `index.html` 469,360 B, 서비스 워커 `4fdd98125571` 모두 같다.
- **도구 출력의 차이는 구조 줄뿐**: `root`·링크(6→9, 5→8)·`css.files`·파일별 줄/바이트/sha·`css.total` 줄 수(4,475→4,472)·두 HTML의 줄/바이트/sha. 규칙·결과 줄(이은 원문 sha·바이트, minify, build.\*, 26개 지문)은 모두 같다 — 읽는 법은 [기준선 §6](../AICO_06_BASELINE.md).
- **화면**: 26개 상태 지문(computed style·rect, 1280×800·390×844·844×390·320×568·568×320 × 다크/라이트, 풀이 화면, 힌트 견본, 인쇄) 모두 같고, `--dump` 원문 52개 파일도 `diff -r` 0. 콘솔 오류·요청 실패·404·가로 넘침 0(favicon 404 예외는 그대로, 확대 없음).
- **민감도**: `play-hint`·`play-overrides` 링크 순서만 바꾸면 이은 원문·minify·단일 HTML·Pages 버전이 모두 달라지고 `unit/stylesheet-links` 4개가 실패했다(되돌림).

## 06A 후속

1. `tools/css-baseline.mjs`·`browser/source-pages`: 브라우저 실행 실패 시 이미 연 서버를 닫고 원래 오류를 던지며, 종료는 한쪽이 실패해도 다른 쪽을 닫고(`tests/helpers/source-server.mjs` `closeAll`) 종료 실패를 숨기지 않는다(도구는 실패 줄·종료 코드 1, 시험은 `after`에서 던짐). `open()`의 `goto` 실패 때 컨텍스트도 닫는다. `CHROMIUM_PATH=/nonexistent`로 두 경로 모두 여전히 실패함을 확인했다. 변경 전에도 이 재현에서 프로세스가 매달리지는 않았다(보완은 코드 경로의 보장).
2. `stylesheet-links`: `INDEX_SHEETS`·파일별 표지를 새 구조에 맞춤(표지: `.app-header{`·`.stage{`·`.hint-panel{`·`.digit-strip{`). 시험 개수 8, 검사 의미 그대로.
3. `source-pages` 시험 이름의 파일 수 6·5 → 9·8. 단언 변경 없음.
4. 기준선 차이의 두 종류 구분: [기준선 §6](../AICO_06_BASELINE.md).
5. favicon 404 예외 확대 없음. 6. CSS_MAP·FEATURE_MAP·ROADMAP·OVERVIEW·DESIGN_SYSTEM의 파일 경계 갱신.

## 검증 기록

- 최종 코드 HEAD: lint(`--max-warnings=0`)·typecheck·format:check 통과. unit **543/543**(2분 27초), browser **192/192**(4분 51초), `not ok` 0, skip 0 — 시험 수는 06A와 같다(신규 시험 없음). `build` 469,304 B(한도 819,200 B 안)·`build:pages` 469,360 B. 두 시험을 순서대로 각 1회 돌렸고 간헐 실패는 보지 못했다(해결됐다는 뜻은 아니다).
- 변경 안 한 것: 제품 JS·DOM·`tools/build.mjs`·tokens/base/controls/components/print·golden·기존 시험의 단언·timeout·retry·skip·허용 목록(`git diff b127138 -- js` 비어 있음, tests는 위 두 시험 파일의 파일 수·표지·정리 경로만).
- 미검증: DPR 2·브라우저 배율·reduced motion·실제 PDF·호버/포커스 상태의 computed style은 26개 지문에 없다(기존 browser 시험 `layout`·`hint-scene`·`play-render` 등이 통과). 최종 HEAD CI는 PR #127.
- 남은 것(06C·06D): `js/ui/board-lines.js`·`hint-timeline.js`·`app/settings.js` 주석과 `UX_SESSION_HANDOFF.md`의 옛 `game.css` 참조(제품 JS 변경 금지라 두었다 — CSS_MAP §4 대응표로 찾는다).
