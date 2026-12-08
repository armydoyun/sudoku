# AICO-06 — HTML·CSS 책임 정리 및 캐스케이드 동등성

상태: PROPOSED. 기준 main `a97e9c856c3649aaddf2fdd08a8b121dd6c4b470` (PR #124 병합, AICO-05 완료). 시작 시 최신 main과 열린 PR 확인. UI-01·02 완료, UI-03~06 대기. AICO-06은 표현 구조의 동작 보존 리팩터링이며 UI 재설계가 아니다.

## 1. 목적과 범위

기능의 스타일을 수정할 때 무관한 화면·힌트·반응형 규칙을 함께 읽지 않도록 탐색 경계를 정한다. CSS 선언과 캐스케이드, DOM/JS의 계약, 배포 방식은 보존한다. 전체 파일 수 증가나 줄 수 감소가 목표가 아니다. UI-03 Workbench, UI-04 홈/설정, UI-05 학습/기록/결과가 변경할 구조를 미리 추상화하지 않는다.

- 제품 화면의 배치·문구·색·크기·접근성·상태·조작·인쇄·저장·해법 동작 변경 금지. 기존 UI의 결함은 기록하되 이 트랙에서 수정하지 않는다.
- `index.html`은 230줄의 정적 진입점이다. 이를 유지한다. DOM 조각 fetch/import, HTML 템플릿 엔진·런타임 조립·Shadow DOM·컴포넌트 프레임워크·HTML 전처리 도구를 추가하지 않는다. 필요한 경우 기존 주석/지도만 정리한다. id/class/data-*/ARIA/role/hidden/inert/tabindex/버튼 자식 순서·공백 의미·script 실행 시점·정적 dialog·도크 위치를 그대로 유지한다.
- `tokens.css`·`base.css`·`controls.css`·`print.css`는 그대로 둔다. controls는 컨트롤 크기/여백/정렬의 단일 권위이며 tokens의 값/테마 순서를 바꾸지 않는다. 새 변수·selector·specificity 변경, @layer 도입, @import, 리셋/중복 삭제/선언 정렬·압축을 금지한다. 분리는 완전한 기존 규칙의 연속 구간 이동으로 한다.
- 기존 제품 JS(ESM), 공개 API, 이벤트·생명주기·SVG 판 픽셀 경계, Worker 및 저장 형식 불변. 새 런타임 의존성 0. 외부 리소스 요청 금지.
- `index.html`과 개발용 `hint-preview.html`이 공유하는 CSS의 순서·내용을 일치시킨다. preview는 현재 print를 읽지 않으므로 그 차이를 유지한다. CSS 파일은 flat `css/*.css`로 유지해 빌드/검사 구조를 변경할 이유를 없앤다.
- 기존 DESIGN_SYSTEM, AGENTS, UI 설계의 실제 컴포넌트/토큰 규칙과 상태 안정성(판 위치 0px, 측정 오차 1px) 보존. `unit/design-rules`의 두 특수 버튼 예외 및 hidden 허용 목록, controls 외 직접 덮어쓰기 금지, 모든 CSS 검사 범위 유지. 기존 테스트 삭제·단언 약화·환경/timeout/retry/skip 변경 금지.
- 기존 86 DOM 스냅숏 및 힌트 설명 1,418+24 기대값 불변. 기존 UI-01 기준선과 실측 자료는 역사 기록이므로 덮어쓰지 않는다. 새 기준은 현재 main에서 별도 비교. 실제 토큰 측정은 AICO-09.

## 2. 기준 구조(실제 tree/소스)

| 파일 | 줄 | bytes | 책임 |
| --- | ---: | ---: | --- |
| css/tokens.css | 214 | 7,360 | 디자인 토큰, 시스템/명시 테마, reduced motion, 판 역할 색 |
| css/base.css | 122 | 3,181 | 문서 바탕, 기본 요소, hidden/invisible, 아이콘·접근성 |
| css/controls.css | 907 | 23,293 | 버튼·세그먼트·select·스위치·슬라이더·입력·목록/도구 줄·키 칸 |
| css/components.css | 815 | 18,700 | 공용 조각, dialog, 설정·키 설정, 기록/달력/학습/퀴즈/해법 상세 |
| css/game.css | 2,125 | 51,931 | 헤더·홈·판·입력·힌트·결과·편집·반응형·picker |
| css/print.css | 292 | 6,985 | 인쇄 대화상자, 미리보기·종이·A4 실제 인쇄 |
| 합계 CSS | 4,475 | 111,450 | 6개 |
| index.html | 230 | 17,788 | 정적 헤더/홈/게임/힌트 도크/15개 dialog, module entry |
| hint-preview.html | 60 | 4,247 | 개발용 힌트 미리보기, 자체 inline style 및 별도 entry |

`game.css`는 전체 CSS 줄의 약 47.5%. `components.css`의 뒤쪽 기능별 스타일도 공용 패턴과 섞인다. 반대로 index의 HTML은 작고 조립을 도입할 이익이 불명확하다.

### 실제 캐스케이드 및 빌드 계약

`index.html`: tokens → base → controls → components → game → print. `hint-preview.html`: 같은 순서(마지막 print 없음) → 기존 inline style. `tools/build.mjs`의 STYLE_LINK/cssHrefs는 flat 경로와 현재의 정확한 link 표기만 매칭한다. build는 링크 순으로 CSS를 읽어 개행으로 합쳐 esbuild transform(minify) 후 첫 링크 자리에 하나의 style을 삽입하고 나머지를 제거한다. JS는 js/bundle.js를 IIFE로 묶어 기존 entry tag 자리에 삽입한다. build:pages는 여기에 manifest/sw/icons를 추가한다. 기존 build.test의 단일 파일/Pages 출력 계약 유지. 배포 HTML은 800 KiB 미만. 기준 보고 469,304 B, unit 535/browser 189(착수 시 실제 확인).

현재 CSS에 @import/@layer/외부 URL 없음(base의 data SVG mask는 기존대로). 규칙 이동을 이유로 빌더를 범용화하지 않는다. `design-rules.test.mjs`는 SOURCES/walk로 CSS를 찾아 컨트롤 금지 속성을 검사하고 중괄호 검사는 flat css 디렉터리를 읽는다. 모든 분리 파일이 검사와 빌드의 대상이어야 한다. 기존 regex를 깨는 폴더·link 속성·CSS 상대 리소스 경로 변경 금지.

### game.css의 실제 순서(기준 줄)

| 범위 | 현재 내용 | 권장 파일 |
| --- | --- | --- |
| 1~414 | app-header·로고·저장 경고·화면 전환·홈/카드·난이도·퍼즐 열기 | shell-home.css |
| 415~1050 | stage/board·SVG fills/lines·셀·HUD·패드·결과·가림·키 안내·메모·로딩 | play.css |
| 1051~1697 | 힌트 도구·장면 바·보드 근거·범례·가상 배치·도크·링크·가정 | play-hint.css |
| 1698~2125 | 숫자 현황→힌트 참조→이전 제거→색칠→직접 입력→터치/가로 화면→cell-picker | play-overrides.css |

위 경계는 **연속 구간의 순서를 유지하기 위한 권장안**이다. 마지막 구간은 여러 책임이 섞인 기존 후행 규칙으로, 지금 완전히 재배열하면 캐스케이드 위험과 UI-03 중복이 커진다. 후행 위치와 개별 @media 조건을 유지하고 지도에서 관련 구간을 안내한다. 실제 완전한 규칙 경계와 의존성을 확인해 조정 가능. 중간 파일 이름은 합리적 근거가 있을 때 조정해도 된다. 예를 들어 1662의 링크 강조 규칙은 1651의 밀집/맥락 규칙 뒤에 있어야 한다. 1605/1619 도크 media, 1899~2070 터치/short landscape override가 앞선 규칙을 덮는 의미 보존. `components.css`는 1~420 공용 조각/설정, 421~815 기록·안내·과정·백업·업적·달력·퀴즈·해법 상세의 연속 구간을 후보로 한다. 기존 controls에서 정의한 실제 컴포넌트와 화면별 변수 조정 경계를 유지한다.

## 3. 검증 원칙

CSS 분리는 단순 문구나 DOM 비교보다 캐스케이드가 핵심이다. 같은 선언이라도 순서가 바뀌면 다른 결과가 나올 수 있다.

1. 실제 기준 워크트리와 HEAD에서 **링크 순서대로 모든 CSS를 결합**하고 동일 버전 esbuild transform(현 build 옵션) 출력이 바이트 단위로 일치하는지 비교한다. 파일 경계의 개행·주석만 차이를 허용하며 원본의 selector/at-rule 조건/순서/중복/속성/값/!important를 별도로 대조한다. minifier가 지워버리는 차이를 놓치지 않도록 이동 전후 연속 구간을 소스 단위로 비교한다. minified CSS 차이 0이 기본 게이트; 이유가 설명되지 않는 차이는 병합하지 않는다. 정규화를 위해 문자열·URL 안 공백/주석을 무조건 regex로 지우지 않는다.
2. 동일 조건에서 전체 single-file 산출물의 byte/hash를 비교한다. 기존 HTML 주석 제거·link 압축 결과가 같으면 최종 HTML도 같을 수 있다. 달라졌다면 CSS/HTML/JS 및 Pages 버전 변경을 분리해 원인을 보고한다. PWA hash는 내용 기반으로 유지. 생성물을 커밋할 필요가 없으면 올리지 않는다.
3. 정식 HTML과 preview에 모든 필요한 stylesheet가 존재·한 번만 링크되고 상대 순서가 일치하는지 검증한다. build CSS 경로 수/순서 및 모든 규칙이 inline에 포함, 외부 CSS/JS 요청 없음. 소스 서버에서 dev index와 hint-preview도 열어 로딩 404/console error/스타일 적용을 직접 확인한다(기존 browser는 주로 bundled HTML). 실제 DOM element/attribute/order/접근성 비교, 원본 HTML 단순 텍스트와 정적 link/comment만 다른지 확인한다.
4. 같은 판·저장/설정·테마·viewport·DPR·브라우저 버전에서 기준/HEAD 비교. 1280×800(마우스), 390×844(터치), 844×390(터치 landscape), 320×568 또는 320×640(좁은 창), 568×320(짧은 가로)와 기존 시험의 DPR/zoom/print. 라이트/다크/시스템, 기존 reduced motion 등 실제 CSS 조건 확인. 주요 header/menu/board/HUD/pad/hint-card/docks/overlay/result/edit/설정/기록/학습/quiz/print의 computed style, rect, overflow, focus·ARIA/inert·버튼 중앙 정렬. 픽셀 차이는 동일 환경 반복 캡처 노이즈와 구분. 기존 86 DOM 스냅숏은 CSS 픽셀 증명이 아님. 기존 hint-scene 픽셀 시험/레이아웃 단언 유지. 자료가 필요하면 재현 명령·조건을 기록하고 새 대형 이미지 아카이브/범용 시각 프레임워크 금지.
5. 영구 시험은 stylesheet link/순서, build coverage와 실제 중요한 계약을 지킨다. 이번 리팩터링 동등성에 쓰는 기준 CSS digest를 UI-03 이후에도 영원히 고정하는 강제 계약으로 만들지 않는다. 실제 UI 변경 시 새로운 승인된 기준을 갖는 기존 절차 유지. 기존 golden은 이번 세션에서 갱신 금지.

## 4. 구현 세션(각각 독립 PR)

공통: AGENTS 및 AICO-01 CP2, 선행 세션 병합 후 착수, 첫 변경 commit/push→Draft PR→정식 시험, 동일 PR 유지, CP마다 CURRENT 갱신·commit/push. 최종 HEAD CI 필수 성공 후 Draft 해제, 자동 머지 금지. 동일 HEAD 성공 검증 불필요 반복 금지. UI-03~06과 병행 금지.

### 06A — 기준선·스타일시트 로딩/빌드 계약 (중간)
- A1: main의 실제 CSS/HTML/preview/style link와 사용처·빌드·design-rules 탐색. 기준 §3의 결합/minify 결과, 소스·single-file/Pages byte/hash, 기존 UI 기준선과 분리된 현재 main 측정, 환경/실행 시간 기록. 재현 가능한 최소 명령/비교 도구가 필요할 때만 추가. 현재 CSS가 가진 구간/소비처/후행 규칙을 기록.
- A2: unit/build 및 필요한 신규 테스트로 cssHrefs 실제 링크 순서·파일 존재/중복·preview 공유 순서·빌드 포함을 검사. 테스트의 미래 의도적 stylesheet 추가는 명시 순서 검증을 갱신할 수 있되 이번 리팩터링 중 기대값 약화 금지. 기존 검사 범위 유지. 실제 dev index/preview 로딩과 bundle 결과 확인, viewport 대표 기준 측정. 제품 HTML/CSS/JS와 빌드 실행 로직을 변경하지 않는다.
- A3: AICO-05F 병합을 ROADMAP에 반영, CSS 탐색 지도 초기 문서(기능→selector→현재 구간→소비 JS→시험, 캐스케이드 우선순위) 작성. AICO-05F 신규 CLI 회귀 시험의 코퍼스 반복 생성 비용은 AICO-09 유지, 기존 PR 본문 531 vs 최종 535는 실제 최종 보고가 권위.
- 검증: unit/build, design-rules, browser/pages·layout·play-render·hint-scene 및 dev/preview; 전체 필수 CI. 신규 기준 파일은 최소 용량으로.

### 06B — game.css 연속 구간 분리 (높음)
- B1: 1~414 shell/home, 415~1050 play 기반 구간을 원래 위치에 순서대로 추출. B2: 1051~1697 hint와 1698~2125 후행 구간을 분리. 각 CP에서 기준 규칙 순서와 결합 CSS가 동등해야 한다. 실제 구조에 맞춰 파일명 조정 가능, 하나의 @media/selector 블록 중간을 자르지 않는다. 기존 game.css가 완전히 비면 제거하고 중복 호환 파일을 만들지 않는다.
- index와 preview를 같은 커밋에서 explicit link로 갱신(순서: tokens/base/controls/components/shell-home/play/play-hint/play-overrides/print, preview print 제외). 기존 STYLE_LINK 형식 및 CSS 검사 유지. DOM/JS 변경 금지. 서로 다른 단계의 override를 재배치하지 않는다. 기능별 CSS 지도 갱신.
- 검증: 매 CP 결합/minify 및 원본 규칙 일치, source+preview, bundle. unit/build/design-rules, browser/layout/play/convenience/home/hint/hint-scene/play-render/progress/cycle/lifecycle/learning/pages. 상태 좌표와 힌트 SVG 픽셀, touch portrait/short landscape, direct edit, 결과/가림/picker 및 print 우선순위.

### 06C — 공용 컴포넌트와 화면별 스타일·정적 HTML 지도 (중간~높음)
- C1: components.css의 공용 조각/설정(1~420)과 기능별 dialog content(421~815)의 실제 응집 관계를 검토한다. 연속 구간을 `dialog-features.css` 등으로 분리할 가치가 있다면 components 직후, shell-home 앞에 삽입하고 양쪽 HTML 순서를 유지한다. 기존 공용 클래스가 기능별 구간에서 공유되면 지도에서 안내하며 선언을 재배열하지 않는다. 이득이 작거나 UI-05 중복이라면 그대로 두고 근거를 보고한다. settings나 records/quiz마다 작은 파일을 쪼개지 않는다.
- C2: index의 header/home/stage/board/힌트 두 dock/overlay/pad/15 dialog/print-output 등의 소유 JS 및 CSS 위치를 FEATURE_MAP 또는 작은 CSS 구조 지도에 정리. 현재 230줄의 HTML을 그대로 유지하고 잘못된 주석(실제 함수 이동 후 경로)만 근거에 따라 수정 가능. button 구조, id/class/ARIA/hidden/inert, focus 순서, module entry, preview inline style 유지. 디자인 규칙을 바꾸지 않는다.
- 검증: 동일한 CSS/HTML 의미, unit/build/design-rules, browser/home/layout/learning/learning-flows/storage/records 관련 실제 시험/cycle/progress/hint-scene/pages; dialog/quiz/setting 키/좁은 창/print/테마. UI-03~05의 기존 계획이나 기준선 수정 금지.

### 06D — 통합 동등성 검증·최종 보고 (중간~높음)
- D1: 기준 main 실제 워크트리 vs 최종 HEAD 전체 CSS 결합/minify·원문 순서·HTML 의미·single-file+Pages+dev/preview 비교. 이전/최종 import/link 관계와 검사 범위, 기존 test/golden 변경 여부. §3의 viewport/테마/인쇄/힌트 비교를 실행하고 실제 검증과 추정을 구분한다. 파일 경계를 줄 수만을 위해 재조정하지 않는다.
- D2: `docs/AICO_06_RESULT.md` 작성: 기준/최종 CSS와 HTML 파일 크기·전체 줄/bytes·link 수/순서, 원본 규칙 및 minified CSS·배포본 동등성, 제품 JS 및 DOM 불변, feature별 주 탐색 경로와 관련 후행 규칙, 실제 시험 수/시간·실행 조건·미검증 범위, 기존 UI-03~06에 넘길 경계와 알려진 결함. AICO-05F의 검증 반복 비용·기존 간헐 저장/퀴즈/reload 및 학습 안내 누출은 별도 과제 유지. 토큰 절감 미측정(AICO-09).
- D3: README, docs/README, FEATURE_MAP, OVERVIEW, K9 디자인 계약 및 DESIGN_SYSTEM의 CSS 파일/순서 참조(규칙 자체 변경 금지), ROADMAP, AGENTS 큰 파일 탐색 안내 필요시 갱신. UI_ARCHITECTURE_BLUEPRINT/HANDOFF의 역사적 기준/결정은 변경하지 말고 최종 보고서에 대응 경로 기록. AICO-07이나 UI-03 자동 착수 금지.

## 5. 완료 게이트 및 보고

기준 CSS의 실제 규칙/순서, minified CSS, 정적 DOM/기존 JS·설정·접근성 및 동작이 동일해야 한다. 브라우저/인쇄 차이 원인이 설명되지 않으면 중단. 기존 디자인 규칙·테스트·기대값을 보존한다. lint, typecheck, format:check, 전체 unit/browser, build/build:pages, 최종 HEAD all checks pass. 단일 HTML 819,200 B 미만, Pages/PWA 오프라인 유지. known flaky는 별도 기록하며 신규 회귀를 숨기지 않는다.

보고: ID/CP/PR/HEAD·변경 파일/기존 구간·규칙 순서·비교 결과/hash·DOM/viewport/테마·실제 실행·미검증/위험·빌드 용량·다음 행동. 06A/06C Sonnet급 High, 06B/06D Opus급 High 또는 동급 Codex 권장. 작업 교체 시 기존 브랜치/PR/CURRENT의 미완료 CP부터 진행. 실제 실행 환경의 모델 가용성 기준.
