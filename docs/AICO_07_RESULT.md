# AICO-07 최종 결과 — 모듈 계약과 의존 방향

AICO-07([설계서](AICO_07_BLUEPRINT.md))의 07A~C 최종 결과다. 기준 = `0614e124489069b92c8b91c7566160e53330c823`(AICO-07 기준 SHA), 최종 = PR #133(07C) HEAD. 07A·07B의 측정 기록은 [AICO_07_BASELINE.md](AICO_07_BASELINE.md)(§1~§11 = 07A, §12 = 07B)에 그대로 두고, 여기서는 기준/최종을 비교하고 07C의 결과를 적는다.

표기: **[직접]** 07C 세션에서 이 문서의 명령으로 실제로 잰 값 · **[인용]** 앞 세션 보고에서 가져온 값(다시 재지 않음) · **[미검증]** 재지 못했거나 잴 수 없는 것. 환경: Node v22.23.5 · TypeScript 5.6.3 · esbuild 0.24.2 · Chromium(Playwright 기본) · Linux x64.

## 1. 한눈에

| 항목 | 기준 `0614e12` | 최종 | 근거 |
| --- | --- | --- | --- |
| 제품 JS 노드 · 정적 고유 간선 | 115 · 431 | **116 · 445** | [직접] §2 |
| 정적 SCC · 순환 SCC(정적·실행) | 113 · 1 · 1 | **116 · 0 · 0** | [직접] |
| 타입 전용 순환(실행과 무관) | 2(+정적 순환 1이 전체 보기에 겹쳐 3) | 2 | [직접] |
| `ui/dom.js` 정적 전이 의존(자기 제외) | 3 | **0** | [직접] |
| `ui/components.js` 전이 소비처 | 28 | **20** | [직접] |
| 제품 변경 | — | JS 15파일(`fillDialog` 이동 + import 줄), CSS·HTML·빌드 로직 0 | [직접] `git diff 0614e12 HEAD` |
| 단일 HTML · Pages · SW | 469,304 B · 469,360 B · `4fdd98125571` | 469,390 B(+86) · 469,446 B · `f0cdc3d1e3eb` | [직접] §7 |
| 의존 계약 회귀 시험 | 없음 | `unit/module-contracts` 35개(계약 위반 0 + 위반 유형 32 검출) | [직접] §5 |

## 2. 그래프 — 기준 vs 최종

07C의 `tools/module-graph.mjs`(아래 §6 보완 포함)를 두 트리에 똑같이 돌렸다. 기준 트리는 `git worktree add --detach <임시> 0614e12`.

```bash
node tools/module-graph.mjs [--json|--esbuild-check|--deps js/ui/dom.js]   # 저장소 루트
node -e 'import("./tools/module-graph.mjs").then(m => console.log(m.loadRepo("<기준 워크트리>").result.views.static.edges))'
```

| 항목 [직접] | 기준 | 최종 |
| --- | ---: | ---: |
| 노드 | 115 | 116 (`ui/dialog-layout.js` +1) |
| 고유 간선 정적 · 실행 · 전체 | 431 · 433 · 507 | 445 · 447 · 521 |
| 정적 SCC · 순환 SCC · 자기 루프 | 113 · 1(`components·dom·select`) · 0 | 116 · **0** · 0 |
| 실행 보기 순환 SCC | 1 | **0** |
| 전체 보기 순환(타입 포함) | 3 | 2 — `core/logic/index↔advanced`, `step↔forcing·sk-loop·basic`(JSDoc 전용, AICO-08 영역) |
| 미해결 · 외부 · 리터럴 아님 · 진입점 문제 | 0 · 0 · 1 · 0 | 0 · 0 · 1(`generate-client` Blob Worker) · 0 |
| esbuild 교차 확인 | 차이 0(`main` 112·419, `hint-preview` 50·148, `generate` 31·87, `bundle` 114·423) | 차이 0(113·433, 50·147, 31·87, 115·437) |

간선 차이 +14 = 제거 1(`dom→components`) + 추가 15(소비처 13 → `dialog-layout`, `dialog-layout→components`·`→dom`). 계층 표에서 바뀐 칸은 `ui→ui` 91→104, `(root)→ui` 19→20뿐이고 나머지(`ui→app` 9, `app→workers` 1, `core→core` 149 …)는 같다.

### 진입점별 실행 도달 범위(자기 포함) [직접]

| 진입점 | 기준 | 최종 | 구성(최종) |
| --- | ---: | ---: | --- |
| `js/main.js`(`index.html`) | 112 | 113 | core 54 · ui 41 · app 15 · input 1 · workers 1(`tasks.js` fallback) · 자기 |
| `js/hint-preview/main.js` | 50 | 50 | core 40 · ui 9 · 자기 — app·workers 없음 |
| `js/workers/generate.js`(Worker 주소) | 31 | 31 | core 29 · workers 2 |
| `js/bundle.js`(esbuild) 정적 / 실행 | 32 / 114 | 32 / 115 | 정적은 `generate-client→tasks→core`, 실행은 두 조건부 동적 대상 포함 |

## 3. 계층·허용 경계(07C가 시험으로 고정한 것)

실행 간선(정적 import·side-effect·export-from·리터럴 동적 import) 기준. JSDoc 타입 참조와 Worker 주소는 ESM 간선이 아니라 따로 본다. 개별 간선이 아니라 **방향 규칙**과 **좁은 예외**만 고정했다(간선·노드 수·export 목록은 고정하지 않음).

| from | 갈 수 있는 계층 | 근거 |
| --- | --- | --- |
| core | core | 순수 로직. 순수성(DOM·`Math.random`·`Date.now`)은 eslint |
| input | input | 독립 |
| workers | core · workers | Worker 맥락에 화면·앱 코드 없음 |
| app | core · input · app · **예외: `generate-client.js → workers/tasks.js` 한 쌍** | Worker 불가·오류 시 메인 스레드 fallback(K6) |
| ui | core · input · app · ui | `ui→app` 9쌍은 서비스 관계(생성 요청·시계·설정·링크·UI 선호값). `glossary→storage`는 도감 단계 UI 선호값이라 판 저장 소유(K5)와 무관 |
| hint-preview | core · ui · hint-preview | 개발용 견본. 제품은 견본을 가져오지 않는다 |
| (root) `main.js` | core · input · app · ui | 조립자. 진입점·조립자는 다른 모듈이 가져오지 않는다 |
| `bundle.js` | 정적은 `app/generate-client.js` 하나, `typeof document === "undefined"`면 `workers/generate.js`, 아니면 `main.js`(리터럴 동적) | 한 파일 배포본이 페이지·Worker 겸용. 제품의 동적 import는 이 둘뿐 |

추가 경계: `core/explanation/*`는 facade `core/hint-explanation.js`와 가족끼리만 가져온다(재노출 우회 포함). `ui/play-*.js`는 `ui/game.js`와 `play-*` 서로만, `ui/game.js`는 `main.js`만 가져온다. Worker 주소는 `generate-client → workers/generate.js`(`document.baseURI`) 하나, 리터럴 아닌 참조는 배포본 Blob Worker(`new Worker(sourceUrl)`) 하나. 진입점별 실행 도달 범위: 페이지(`main.js`)에 Worker 진입점·견본 없음, 견본에 app·workers 없음, Worker에 core·workers 밖 없음, `bundle.js`의 정적 범위(Worker 맥락에서도 평가됨)에 화면·조립자 없음 — 허용된 간선만 여러 번 거쳐 닿는 우회 경로도 여기서 걸린다.

OVERVIEW의 문서–구현 차이(07A D1·D2)는 이번에 고쳤다: `ui→app` 9쌍과 `generate-client→workers/tasks`의 fallback(정적 import)을 [OVERVIEW](architecture/OVERVIEW.md) "계층과 의존 방향"에 실제대로 적었다.

## 4. 공개 API·내부 이동 동등성

| 확인 [직접] | 결과 |
| --- | --- |
| `fillDialog`+JSDoc | 기준 `dom.js` 28~61줄 = 최종 `dialog-layout.js` 7줄~끝, **2,130 B `cmp` 동일** |
| 소비처 | 호출 15곳 / 13파일(`main`·`dialogs` 3·`game`·`library`·`history`·`calendar`·`tutorial`·`course`·`glossary`·`technique`·`quiz`·`print`·`save-status`) 모두 `dialog-layout.js`에서 import. `dom.js`의 `fillDialog`는 머리 주석의 안내 글뿐(재노출 없음) |
| `dom.js` 나머지 | `byId`·`el`·`fieldRow`·`focusKey`·`restoreFocus` 원문 동일(머리 주석 2줄·`components` import 1줄 교체, 함수를 뺀 자리의 빈 줄 1개 외 차이 0). 115줄 5,655 B → 79줄 3,512 B |
| `components.js`·`select.js`·`icons.js` | `git diff 0614e12 HEAD` 빈 출력(공개 export·`dropdown` 재노출·`splitOption`·`current` 그대로) |
| `core/hint-explanation` 5 API · `mountGame` | `js/core`·`js/app`·`js/workers`·`js/input` 차이 0. `ui/game.js`는 import 한 줄만 |
| CSS · 정적 HTML · `tools/build.mjs` · `sw-template` · `tests/fixtures` · `tests/helpers` | 차이 0 |
| 기존 시험 | 삭제·수정 0(추가만: `unit/module-graph`·`ui-module-init`·`module-contracts`, `browser/dialog-layout`) |

## 5. 의존 계약 시험과 검출력(07C C1)

`tests/unit/module-contracts.test.mjs` — 실제 트리를 `loadRepo()`로 **한 번** 읽고 같은 검사 함수 하나(`contractViolations`, 규칙은 §3의 코드 그대로 — 범용 DSL 없음)를 쓴다.

| 시험 | 결과 [직접] |
| --- | --- |
| 실제 트리 계약 위반 | 0 |
| 의도된 예외가 실제로 있고 좁다 | `app→workers` 실행 간선 = fallback 한 쌍, `bundle` 조건부 가지 = `page:main`·`worker:generate`, 리터럴 아님 = Blob Worker 하나, 타입 전용 순환은 core 안 |
| 축소 대조군(실제 구조 축소, 타입 전용 순환·`ui→app`·`glossary→storage` 포함) | 위반 0 |
| 위반 유형 32개(합성) | 모두 해당 유형으로 검출 — 정적 순환·자기 루프·export-from 순환·동적 import만으로 생긴 실행 순환, 미해결·루트 상대·외부 패키지·리터럴 아닌 동적 import·bundle 밖 동적 import·다른 Worker 주소, core→ui·core→app(재노출)·input→core·workers→app·app→ui·ui→workers·다른 app→tasks·generate-client→Worker 진입점 정적 import·제품→견본·견본→app·화면→main·알 수 없는 계층, facade 우회(직접·core 재노출), play-* 외부 import·main의 play-* 직접 조립·조립자 외부 import, bundle 가지 뒤바뀜·조건 없음·화면 정적 import, 허용 간선만 거친 진입점 우회 2종 |

**실제 트리 변이**(제품 트리가 아닌 임시 복사본, `loadRepo(<복사본>)`) [직접] — 8종 모두 검출: `dom→components`(07B 순환 복귀 → cycle), `core/rng→ui/dom`(layer + Worker·bundle 진입 범위), `quiz→explanation/shared`(facade), `main→play-board`(assembly), `bundle` 가지 뒤바꿈(bundle), `tasks→ui/dom`(layer + entry), `session→workers/tasks`(layer), `index.html` script 오타(entry: 없는 진입점 + 도달 범위 없음).

이미 다른 시험이 지키는 것은 다시 단언하지 않았다: 미해결·외부·진입점 목록·esbuild 대조(`unit/module-graph`), 순환 세 파일의 초기화 순서·리스너(`unit/ui-module-init`), `explanation` 내부 → 공개 파일 역방향(`unit/hint-explanation-equivalence`), 코어 순수성(eslint). 그 equivalence 시험의 facade 검사는 `from` 구문 글자만 보므로(side-effect `import "…"`·재노출 우회는 못 봄) `module-contracts`가 AST로 푼 경로로 보완한다.

## 6. 분석기 보완(07C C2)

| 항목 | 처리 [직접] |
| --- | --- |
| ① 루트 상대 경로 | 예전 `resolveSpec`은 `/…`도 `posix.join(dirname(from), spec)`로 풀었다(`/js/b.js`를 `js/a/js/b.js`로 오해). 이제 루트 상대는 **서버 루트 기준**이라 개발 서버(저장소 루트)와 Pages(하위 경로)에서 대상이 달라지므로 **미해결("지원하지 않음")로 보고**하고 개발 서버 기준 대상을 `target`에 남긴다. `//host`·URL 스킴은 외부. Worker 주소는 base가 정확히 `document.baseURI`(문서 = 저장소 루트)나 `import.meta.url`(파일 폴더)일 때만 풀고(`new URL`은 맨 이름도 상대), 그 밖의 base·base 없음·저장소 밖은 미해결. 합성 시험 2개 |
| ② HTML 진입점 누락 | `loadRepo`의 `entries.filter(e => e.file in files)`를 없앴다. 없는 파일·루트 상대·외부 주소 `<script src>`는 진입점 목록에 남고 `result.missingEntries`로 보고되며 CLI는 실패 코드로 끝난다. `<script src>`는 따옴표 종류·`./` 없는 상대 경로도 읽는다. 정상 진입점 하나가 남아 있어도 다른 HTML의 누락 3종이 보고되는 임시 저장소 시험 1개. 정상 진입점 4개는 그대로 |
| ③ 반복 파싱 | `analyze`가 파일마다 `scan` 한 번으로 참조와 붙지 않은 주석을 함께 얻는다(공개 `parseModule`·`unattachedImportText` 그대로). `loadRepo`는 전체를 한 번 분석한 `result`(진입점 도달 포함)를 함께 돌려줘 CLI·시험이 다시 분석하지 않는다. 실측: 전체 파싱 1회 ≈ 0.19 s, CLI 보고서 1.41 s → 0.71 s. `--json` 출력은 끝에 `missingEntries`만 더해지고 나머지 바이트 동일. 같은 결과를 공개 함수와 대조하는 시험 1개. 이득이 미미하지 않고 변경이 작아 AICO-09로 넘기지 않았다 |
| ④ 초기화 분석 한계 | `initTimeUses` 주석에 실측대로 적었다(07B 정정 유지). 과소: 즉시 실행 함수(화살표·`function`·기본 매개변수), 최상위에서 부른 지역 함수·`new`한 지역 클래스 생성자, 최상위에서 읽은 getter, 클래스의 계산된 멤버 이름(메서드·필드·static 필드 이름), decorator. 과대: 지역 가림(선언 이름까지 셈). 잡는 것: 상속식·static 필드 값·static 블록·`export default 식`. 실행 흐름 분석기는 만들지 않았다 |
| `esbuildCheck` | 다른 폴더의 트리를 잴 때 metafile 경로가 현재 폴더 기준이 되어 차이 2,768건이 나던 문제를 `absWorkingDir: root`로 고쳤다(기준 트리 차이 0으로 확인) |

`--init-refs` 전체 결과는 07A 기준선과 같은 122곳이다(근사치 — 위 한계 포함).

## 7. 제품 코드량·배포본 [직접]

| 항목 | 기준 | 최종 |
| --- | ---: | ---: |
| 제품 JS 파일 · 바이트 · 줄 | 115 · 1,026,872 · 23,148 | 116 · 1,027,819(+947) · 23,165(+17) |
| CSS · 정적 HTML(두 파일) | 111,446 B · 22,537 B | 같음 |
| 단일 HTML(`npm run build`) | 469,304 B `ff495428…` (JS 387,395 · CSS 68,960) | **469,390 B** `3929dda2…` (JS 387,481 · CSS 68,960) |
| Pages `index.html` · SW 버전 | 469,360 B · `4fdd98125571` | 469,446 B · `f0cdc3d1e3eb` |

`tools/css-baseline.mjs --build`로 두 트리를 같은 환경에서 다시 빌드한 값이 07B 보고와 **바이트·해시까지 같다**. 원인(07B §12.4, 이번에 다시 증명하지는 않음 [인용]): esbuild가 `bundle.js`의 `import("./main.js")` 하위 모듈을 `__esm` 초기화 래퍼로 감싸는데 모듈이 하나 늘어 `init_dialog_layout` 선언 1개·소비처 13곳 호출이 더해지고 `dom`의 `init_components()` 호출 1개가 빠진다. 내용이 바뀌었으므로 내용 기반 SW 버전도 바뀐다. 819,200 B 한도 미만.

## 8. 동작 동등성

| 대상 | 결과 | 구분 |
| --- | --- | --- |
| 43개 화면 지문(`css-baseline --browser --extra`)·원문 덤프 86개 | 두 트리 출력 차이 = 환경 줄(`root`)·빌드 두 줄뿐, `--dump` 86개 `diff -r` 차이 0 | [직접] 각 약 1분 55초 |
| 86 DOM 스냅숏(`browser/play-render`) | 기대값 파일 `tests/fixtures/play-render.golden.json` 기준 이후 무변경, 최종 HEAD에서 통과(§9) | [직접] |
| 설명 기준 1,418+24·참조 7·전문가 55(`unit/hint-explanation-equivalence`) | 기준 JSON·민감도 JSON 무변경, 최종 HEAD에서 통과(§9). 개수는 기준 파일이 정하고 시험이 사례 목록 동일을 단언 | [직접] 통과 · 개수는 [인용] AICO-05 |
| 07B 초기화 계약(4모듈 24순서 × `document` 유무, `cancel` 리스너 1, 공개 API, `document` 없는 환경) | `unit/ui-module-init` 4개가 최종 HEAD에서 통과(§9) | [직접] |
| `select.js` cancel 캡처 리스너 | 새 `browser/dialog-layout` 시험: 열린 목록이면 기본 동작을 막고 목록만 닫음·전파는 유지, 목록이 없으면 가로채지 않음. 제품 변이 4종(preventDefault 제거·항상 막기·캡처 해제·전파 차단) 모두 검출 후 원복(`cmp` 동일) | [직접] |
| 15개 대화상자 · 18 시나리오 · JSON 덤프 36개(데스크톱·휴대폰) | 기준/HEAD `diff -r` 차이 0 | **[인용] 07B §12.3**. 07B의 임시 덤프 스크립트와 덤프는 저장소에 남지 않았고(커밋되지 않음) 07C에서 **재현하지 않았다**. 대신: 최종 제품 파일이 07B가 잰 HEAD `cfed5aa`와 같고(`git diff cfed5aa HEAD -- js css *.html` 빈 출력), `fillDialog` 바이트 동일, 15개 화면을 여는 기존 브라우저 시험·43 지문이 통과한다. 덤프 자체를 다시 비교한 것은 아니다 |
| 저장·게임·해법·시계·Worker 정상/오류/fallback·견본 소스 로딩 | 기존 unit/browser 전체(§9) | [직접] |

## 9. 시험 수·실행 시간

| 시점 | unit | browser | 근거 |
| --- | ---: | ---: | --- |
| 기준 `0614e12` | 546 | 192 | [인용] 06D·설계서 |
| 07A | 558 | 192 | [인용] PR #131 |
| 07B | 562 (2분 20초) | 197 (4분 45초) | [인용] PR #132 |
| **07C 최종**(코드 HEAD `f4acc8e`) | **601** (2분 11초) | **198** (4분 35초) | [직접] 각 1회, 실패·skip·`^not ok` 0 |

07C 추가: `unit/module-contracts` 35 · `unit/module-graph` +4(16) · `browser/dialog-layout` +1(6) = 562+39 · 197+1. 새 계약 시험 파일 실행 약 0.9초(전체 그래프 1회 읽기 포함). 같은 HEAD에서 `eslint --max-warnings=0`·`tsc`·`prettier --check`·`build`(469,390 B `3929dda2…`)·`build:pages`(469,446 B·sw `f0cdc3d1e3eb`) 통과. 이후 커밋은 문서만 바꾸며 최종 HEAD CI는 GitHub가 권위다.

## 10. 미검증·남은 위험

- **15개 대화상자 덤프 재현 안 함**(§8): 07B 측정을 인용한다. 07C는 제품 코드를 바꾸지 않았다.
- **동적 바인딩 우회**: 계약 시험은 리터럴 import·Worker 주소만 그래프로 본다. 전역 객체·`window` 속성·콜백 주입으로 넘긴 함수(예: `main.js`가 화면에 넘기는 콜백)는 import가 아니라서 계층 규칙 밖이다. 리터럴 아닌 `import()`·`new Worker(식)`은 금지 목록으로 걸리지만 `eval`·`new Function`·`importScripts`는 그래프가 보지 않는다(현재 제품 `js/`에서 `rg`로 사용 0 확인 — 시험으로 막지는 않음).
- **타입 참조 경계**: JSDoc 타입 참조는 계층 규칙에서 뺐다(실행되지 않음). 측정상 모두 허용 계층 안이었지만 시험으로 고정하지 않았다. 타입 전용 순환 2개는 core 안에 있어야 한다는 것만 단언한다.
- `initTimeUses`는 근사다(§6 ④). 순환이 다시 생기면 대상 판독·실행 시험이 필요하다(지금은 순환 0이 시험으로 막힌다).
- 루트 상대 경로는 "지원하지 않음"으로 실패시킨다. 쓰려면 배포 위치 계약을 먼저 정해야 한다.
- 새 최상위 폴더(`js/<새 계층>/`)는 계약 시험이 "알 수 없는 계층"으로 막는다 — 의도된 검토 지점이다.
- **실제 AI 토큰 절감은 측정하지 않았다**(AICO-09). 범용 문서 지도 자동 검사도 AICO-09.
- 별도 과제로 유지(이번에 다루지 않음): 05F 반복 코퍼스 비용, UI-01 도구 정리, 간헐 저장/퀴즈/reload 실패, 학습 안내 누출.

## 11. 다음 작업으로 넘기는 것

- **사용자 결정(AICO-08 설계 PR)**: Sudoku 디자인 시스템을 tetri-sharp에서 **독립**시키는 선언과 **호환 의무 해제**를 AICO-08 설계 PR에서 함께 반영한다(`AGENTS.md`·`DESIGN_SYSTEM.md`·`README.md`·UI 설계서의 호환 문구). 07C는 정책 문구 전면 개정이나 UI 디자인 변경을 하지 않았다.
- AICO-08(코어): 타입 전용 순환 2개, `core/logic` 구조. AICO-09: 지도·계층 자동 검사 범위 확대·토큰 계측·반복 비용. UI-03~06은 계약 시험의 계층 규칙 안에서 화면 틀을 바꾼다(정당한 계약 변경이면 시험과 OVERVIEW를 같은 PR에서 고친다).
