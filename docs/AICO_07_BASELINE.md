# AICO-07A 기준선 — 실제 의존 그래프·계약

AICO-07([설계서](AICO_07_BLUEPRINT.md))의 첫 세션 결과다. **제품 JS·CSS·HTML·빌드 로직은 바꾸지 않았다.** 07B(`fillDialog` 이동)·07C(회귀 방지)가 이 문서의 수치·범위를 기준으로 삼는다. 수치는 모두 아래 §1의 명령으로 다시 낼 수 있고, 측정하지 않은 것은 §9에 따로 적었다.

- 기준: 최신 `origin/main` `0e9c8aa`(PR #130 설계 + PR #129 06D 병합 확인). AICO-07 기준 SHA `0614e12`와 제품 파일은 **글자까지 같다**(차이는 설계서 한 파일).
- 환경: Node v22.23.5 · TypeScript 5.6.3 · esbuild 0.24.2 · Linux x64. 새 패키지 없음.

## 1. 측정 방법과 재현

분석기 `tools/module-graph.mjs`(읽기 전용, 개발 의존성 `typescript`의 AST). 정규식으로 `import`를 찾지 않는다 — 주석·문자열·템플릿·정규식 리터럴 속 글자는 노드가 아니라서 세지 않는다.

```bash
node tools/module-graph.mjs                  # 보고서(Markdown)
node tools/module-graph.mjs --json           # 같은 내용 JSON(같은 입력이면 같은 출력)
node tools/module-graph.mjs --esbuild-check  # esbuild metafile과 진입점별 노드·간선 집합 대조
node tools/module-graph.mjs --init-refs [파일]  # 모듈 평가 시점에 import 바인딩을 쓰는 곳
node tools/module-graph.mjs --deps js/ui/dom.js # 한 파일의 정적 전이 의존(자기 제외)
node --test tests/unit/module-graph.test.mjs    # 분석기 검출력(합성 fixture 11개 + 실제 트리 정합 1개)
```

**간선 종류**(한 파일 안의 같은 종류 참조는 "출현", 같은 방향쌍은 "고유"로 센다):

| 종류 | 구문 | 실행되는가 |
| --- | --- | --- |
| `import` | `import a from`·`{ b }`·`* as c` | 정적 — 의존이 먼저 평가된다 |
| `side-effect` | `import "x"` | 정적 |
| `export-from` | `export { a } from`·`export * from`·`export * as ns from` | 정적(재노출도 로딩이다) |
| `dynamic` | 리터럴 `import("x")` | 분기가 실행될 때 |
| `type` | JSDoc `import("x").T`·`typeof import("x")` | **아니다**(타입 검사 전용) |
| `worker-url` | `new Worker(new URL("x", base))` | ESM 간선이 아니라 새 실행 맥락의 진입 주소 |

간선이 아닌 기록: `unresolved`(대상 파일 없음·지정자가 리터럴 아님), `external`(상대 경로가 아님), `dynamic-nonliteral`, `worker-nonliteral`. 노드는 `js/**/*.js` 전부(테스트·도구·생성물·HTML은 섞지 않는다). 진입점은 HTML `<script src>`(`index.html`·`hint-preview.html`)·Worker 주소·esbuild 진입점(`js/bundle.js`)이다.

**정의**: 노드 = 파일. **고유 간선** = 방향쌍 `A→B` 하나(같은 쌍의 여러 import·종류는 하나, 자기 루프 포함). "정적 보기" = import + side-effect + export-from, "실행 보기" = 정적 + dynamic, "전체 보기" = 실행 + type + worker-url. SCC = Tarjan, 자기 루프는 순환으로 센다(SCC 수에는 단일 노드 SCC도 들어간다). 전이 의존·도달 집합은 **자기 포함**(진입점 도달)·**자기 제외**(`--deps`)를 표마다 적는다. JSDoc은 TypeScript가 노드에 붙인 것만 본다(= `npm run typecheck`가 보는 것과 같다). 붙지 않은 주석 속 `import("…")` 글자는 간선으로 세지 않고 따로 센다(현재 0개).

## 2. 실제 그래프(`0e9c8aa` = 제품 JS는 `0614e12`와 같음)

| 항목 | 값 |
| --- | --- |
| 노드 | **115** — core 54 · ui 40 · app 15 · workers 2 · root(`main.js`·`bundle.js`) 2 · input 1 · hint-preview 1 |
| 출현 → 고유 방향쌍 | import 429 → 429 · export-from 3 → 3 · side-effect 0 · dynamic 2 → 2 · type 246 → 184 · worker-url 1 → 1 |
| 고유 간선 | 정적 **431** · 실행 433 · 전체 507 (정적 431 + 동적 2 + Worker 1 + 타입 전용 73) |
| 자기 루프 | 0 (세 보기 모두) |
| SCC(정적) | **113**, 그중 순환 **1개**: `ui/components.js`·`ui/dom.js`·`ui/select.js` |
| 미해결·외부 | 미해결 **0**, 외부(bare) **0**, 붙지 않은 주석 속 `import("…")` 0 |
| 리터럴이 아닌 참조 | 1 — `app/generate-client.js:61` `new Worker(sourceUrl)`(배포본의 Blob Worker; 소스는 `bundle.js`가 전역으로 넘긴 글). 동적 import 비리터럴은 0 |
| 동적 import | `bundle.js` 2곳: `import("./workers/generate.js")`(Worker 맥락) · `import("./main.js")`(페이지 맥락) |
| Worker 주소 | `app/generate-client.js:62` `new URL("./js/workers/generate.js", document.baseURI)` → `js/workers/generate.js`(기준: 문서 위치 = 저장소 루트) |

**타입 전용 순환(전체 보기에서만 보임, 실행과 무관)** — 정적 SCC가 아니고 `fee5c03`(AICO-05 기준)부터 같다. 둘 다 JSDoc 타입 참조다.

- `core/logic/index.js` ↔ `core/logic/advanced.js` — `advanced.js:9`의 `import("./index.js").Technique`(실행 import는 `index→advanced` 한 방향).
- `core/logic/step.js` ↔ `forcing.js`·`sk-loop.js`(+`basic.js`) — `step.js:37~39`의 `Step` typedef가 증명 타입을 `import("./forcing.js")`·`import("./sk-loop.js")`로 참조(실행 import는 `forcing/sk-loop/basic → step`).

07B 범위가 아니고 코어 구조(AICO-08)에 속하므로 **고치지 않는다**. 07C에서 "정적 순환 0"을 규칙으로 정할 때 타입 참조는 제외해야 한다는 사실로만 쓴다.

### 계층별 고유 간선(정적)

| from → to | 간선 | | from → to | 간선 |
| --- | ---: | --- | --- | ---: |
| core → core | 149 | | app → workers | **1** |
| ui → ui | 91 | | root → ui | 19 |
| ui → core | 69 | | root → app · root → core | 15 · 15 |
| app → core | 25 | | hint-preview → core · → ui | 5 · 5 |
| app → app | 19 | | workers → core · workers → workers | 4 · 1 |
| ui → app | **9** | | ui → input · app → input | 3 · 1 |

없는 방향(측정값 0): core→app/ui/input/workers · input→전부 · app→ui · workers→app/ui/input · ui→workers · `hint-preview`→app. 타입 참조도 같은 허용 안에 있다(ui→core 20, core→core 28, app→app 8, app→core 6, ui→ui 5, ui→app 3, ui→input 1, root→core 1, workers→core 1).

fan-in 상위(정적): `core/logic/grid.js` 36 · `ui/dom.js` 27 · `core/logic/step.js` 24 · `core/game.js` 23 · `ui/components.js` 20 · `core/logic/extended.js` 15 · `core/difficulty.js` 11 · `core/sudoku.js` 11. fan-out 상위: `main.js` 48 · `ui/game.js` 27 · `app/session.js`·`core/hint-explanation.js` 15 · `ui/dialogs.js`·`ui/quiz.js`·`ui/technique.js` 11 · `app/completion.js` 10. fan-in 0은 진입점 4개뿐(`main.js`·`bundle.js`·`hint-preview/main.js`·`workers/generate.js`), fan-out 0은 18개(말단).

### 진입점별 도달 범위(정적/실행, 자기 포함)

| 진입점 | 경유 | 정적 | 실행 | 구성 |
| --- | --- | ---: | ---: | --- |
| `js/main.js` | `index.html` | 112 | 112 | core 54 · ui 40 · app 15 · input 1 · workers 1(`tasks.js`, 메인 스레드 fallback) · main |
| `js/hint-preview/main.js` | `hint-preview.html` | 50 | 50 | core 40 · ui 9 · 자기 — **app 없음** |
| `js/workers/generate.js` | Worker 주소(개발) | 31 | 31 | core 29 · workers 2 — **ui·app 없음** |
| `js/bundle.js` | esbuild 진입점 | 32 | 114 | 정적은 `generate-client`→`tasks`→core 29. 두 동적 대상(`main.js` 112 + `generate.js`)을 더하면 `hint-preview/main.js`를 뺀 114 |

`main.js`의 도달 집합에 `workers/generate.js`는 없다(Worker 진입점은 주소 참조). `tasks.js`는 있다 — `generate-client`가 Worker를 못 쓸 때 같은 작업을 메인 스레드에서 돌린다(§5).

## 3. 이전 보고와의 비교

AICO_05_RESULT §4는 "기준 104 노드·391 간선·102 SCC → 최종 115·431·113, 순환 SCC 1개"였다. 이 분석기를 두 커밋의 `git archive` 트리에 돌린 결과(같은 정의):

| 커밋 | 노드 | 정적 고유 간선 | SCC | 순환 SCC | 정적 출현 |
| --- | ---: | ---: | ---: | --- | ---: |
| `fee5c03`(05 기준) | 104 | **391** | **102** | 1 (3파일) | 392 |
| `a97e9c8`(05 최종·06 기준) | 115 | **431** | **113** | 1 (3파일) | 432 |
| `0614e12` = `0e9c8aa` 제품 JS | 115 | 431 | 113 | 1 (3파일) | 432 |

- **차이 0**: 이전 보고의 수치가 두 시점 모두 그대로 재현된다. 따라서 이전 수치는 "정적 `import`/`export … from`의 고유 파일 쌍"이었고 정의 차이는 없다. 431은 출현 432(import 429 + export-from 3)에서 `core/generator.js→core/difficulty.js`가 import와 export-from을 함께 가져 한 쌍으로 합쳐진 값이다.
- 113 = 115 − 2(순환 SCC 3파일이 한 성분이 되면서 노드 3 → 1). 102 = 104 − 2, 같은 이유다.
- 104 → 115(+11 노드)·391 → 431은 AICO-04(`play-*.js` 12개)와 AICO-05(`explanation/*` 11개)의 실제 분리다. `a97e9c8` → `0614e12` 사이 제품 JS 변경은 주석 세 줄(06D)뿐이라 그래프는 같다.
- 이전 보고에 없던 것: 실행(433)·전체(507) 보기, 타입 전용 순환 2개, 진입점별 도달 범위, 계층별 표. 이는 측정이 더해진 것이지 구조가 바뀐 것이 아니다(`fee5c03`에서도 타입 전용 순환 2개가 같다).

## 4. 분석기가 믿을 만한가

| 검증 | 결과 |
| --- | --- |
| 합성 fixture 시험 11개 + 실제 트리 정합 1개(`tests/unit/module-graph.test.mjs`) | 구문 종류 구분(기본/named/namespace/side-effect/export-from 별칭·star/동적/JSDoc), 주석·문자열·템플릿·정규식 속 가짜 import 0개, JSDoc type 간선, 비리터럴 동적·Worker 주소(`document.baseURI`·`import.meta.url` 기준), 미해결·외부, SCC·자기 루프·export-from 순환·단일 노드 비순환, 타입 전용 순환의 보기별 차이, 중복 쌍·종류 혼합 집계, 진입점 도달·계층 표·입력 순서가 달라도 같은 출력, 평가 시점 사용 판별 |
| esbuild metafile 교차 확인 | 4개 진입점(`main.js` 112노드·419간선, `hint-preview/main.js` 50·148, `workers/generate.js` 31·87, `bundle.js` 114·423) **노드·간선 집합 차이 0건**(esbuild `import-statement`·`dynamic-import`와 대조). 같은 시험이 실제 트리에서도 돈다 |
| 실제 트리 변이 주입(임시 복사본, 제품 트리 무변경) | `core/rng.js`에 `import "../ui/dom.js"`·존재하지 않는 `./nope.js`·`import(someVar)`, `ui/dom.js`에 `import "../core/rng.js"`·`import "./dom.js"`, 주석·문자열 속 가짜 import를 넣었다 → 순환 SCC가 `rng`를 포함한 4파일로 커짐 · 자기 루프 `dom.js` · `core → ui` 간선 1 · 미해결 `rng.js:35` · 비리터럴 `rng.js:36` · 가짜 import는 간선 0. 전부 검출 |
| 결정성 | 같은 입력 두 번 → 출력 동일(`cmp`). 입력 키 순서를 뒤집어도 같음(시험) |

한계: ① TypeScript가 노드에 붙이지 않은 JSDoc 속 `import()`는 간선이 아니라 "붙지 않은 주석" 목록으로만 보고된다(현재 0개). ② `--init-refs`는 지역 변수의 이름 가림을 가리지 않아 **과대 보고**할 수 있다. **(07B 정정)** 반대로 **과소 보고도 할 수 있다**("과소 보고는 아님"이라고 적은 것은 틀렸다): `initTimeUses`는 함수·메서드 본문을 통째로 건너뛰므로 모듈 평가 때 바로 실행되는 함수 본문(즉시 실행 함수 `(() => {…})()`, 최상위에서 부른 지역 함수가 안에서 쓰는 import 바인딩)과 클래스의 계산된 멤버 이름 `[expr]`·decorator 같은 평가 시점 사용을 놓친다. 완전한 실행 흐름 분석기는 만들지 않으므로, 순환에 든 파일의 안전성은 이 도구 하나가 아니라 **실제 대상 소스 판독과 실행 시험**으로 확인한다(07B §B2 — 아래 §12). ③ `export * from`이 만드는 이름 충돌·실제 사용 여부는 보지 않는다(간선 존재만). ④ 번들러의 tree-shaking 결과는 보지 않는다.

## 5. 기존 순환 — components · dom · select

### 5.1 실제 import와 초기화

| 파일 | 줄 | import | 하는 일 |
| --- | ---: | --- | --- |
| `ui/components.js` | 442 | `el`←dom · `icon`←icons · `export { dropdown } from "./select.js"` | 컨트롤 16개 공개(`button`·`confirmButton`·`iconButton`·`segmented`·`menuRow`·`toggle`·`textInput`·`tabBar`…) |
| `ui/dom.js` | 115 | `button`·`iconButton`←components | `byId`·`el`·`fillDialog`·`fieldRow`·`focusKey`·`restoreFocus`. **`button`·`iconButton`은 `fillDialog` 함수 안에서만 쓴다**(`fillDialog`는 37~61줄, JSDoc은 28줄부터) |
| `ui/select.js` | 208 | `el`←dom · `icon`←icons | `splitOption`·`dropdown`. 모듈 상태 `current` 하나 + 최상위 `cancel` 리스너 |

순환: `components→dom→components`, `components→select→dom→components`(SCC 3파일). **초기화 안전성 확인**:

- `node tools/module-graph.mjs --init-refs`: 세 파일 모두 **평가 시점(함수 본문 밖)에 import 바인딩을 쓰는 곳 0곳**. 순환을 통해 아직 평가되지 않은 바인딩을 읽는 경로가 없다. 전체 제품에서 평가 시점 사용은 122곳(17파일)이고 전부 정적으로 순환이 아닌 모듈(`main.js`·`hint-preview/main.js`·`core/logic/index·extended·advanced`·테이블을 만드는 `core/glossary.js`·`core/quiz.js` 등)에 있다.
- Node에서 세 모듈을 가능한 6가지 순서(`dom→components`, `dom→select`, `components→dom`, `components→select`, `select→dom`, `select→components`)로 먼저 불러도 모두 오류 없이 `button`·`iconButton`·`dropdown`(`components.dropdown === select.dropdown`)·`fillDialog`·`splitOption`이 함수로 나왔다.
- 결론: **지금은 평가 오류가 없다**(설계서의 판단과 같다). 이 순환의 비용은 오류가 아니라 결합이다 — `dom.js`를 import하면(27파일) 컨트롤·드롭다운·아이콘이 전이로 딸려온다(§6.3).

### 5.2 `select.js`의 모듈 상태

- `current`(열린 목록 하나)와 `document`의 `cancel` 리스너(capture, `typeof document !== "undefined"`일 때 1회)는 `select.js` **안에서만** 읽고 쓴다(외부 접근 0). 리스너는 모듈 평가 때 한 번 등록돼 열린 목록이 있으면 Esc가 대화상자를 닫지 않고 목록만 닫는다.
- `select.js`는 `components.js`의 `export … from`으로만 평가된다 → `dropdown`을 쓰는 화면은 모두 components를 거치므로 **리스너는 목록이 열리기 전에 항상 등록돼 있다**. 07B는 `select.js`·`components.js`를 건드리지 않으므로 상태·리스너·평가 시점이 그대로다. 단 07B 뒤에는 `dom.js`만 import하는 파일(예: `play-board.js`, Node 시험)이 더 이상 `select.js`를 평가하지 않는다 — 리스너가 없어도 되는 곳이라 동작 변화는 없다.
- 시험·도구가 `select.js`·`components.js`·`dom.js`를 import하는 곳은 없다(`design-rules`가 소스를 글로만 읽는다). 동작 근거는 브라우저 시험이다(§10).

## 6. `fillDialog` — 소비처·이동 가능성

### 6.1 소비처 전수(js·tests·tools·문서 `rg fillDialog`)

호출 **15곳 / 13파일**(설계서의 "16곳"은 정의 줄을 센 값). 정의는 `ui/dom.js:37`이고 `dom.js` 안의 사용은 없다. 시험·도구·`index.html`·eslint 설정에는 이름이 없다. 재노출·콜백으로 넘기는 사용도 없다.

| 파일:줄 | 대화상자 | 옵션 |
| --- | --- | --- |
| `main.js:703` | `puzzle-confirm` | `closeLabel: "취소"`, 닫기 id `puzzle-confirm-cancel` |
| `ui/dialogs.js:347` | `settings` | `tabs` |
| `ui/dialogs.js:581` | `records` | `actions: [reset]` |
| `ui/dialogs.js:626` | `help` | `actions: [edit]` |
| `ui/library.js:175` | `library` | — |
| `ui/history.js:151` | `history` | `tabs: tabBar(…)` |
| `ui/calendar.js:125` | `calendar` | — |
| `ui/tutorial.js:58` | `tutorial` | — |
| `ui/course.js:96` | `course` | — |
| `ui/glossary.js:119` | `glossary` | `tabs: filters` |
| `ui/technique.js:109` | `technique` | `closeLabel: returnLabel` |
| `ui/quiz.js:468` | `quiz` | **`footClose: false`**(× 버튼이 `quiz-close`) |
| `ui/game.js:1403` | `play-tools` | — |
| `ui/print.js:325` | `print-dialog` | 제목이 상황별(`퍼즐 인쇄`·`학습지 인쇄`) |
| `ui/save-status.js:96` | `save-status` | 호출 뒤 `aria-describedby`·포커스 복원은 호출자가 함 |

`index.html`의 `<dialog>` 15개와 호출 15곳이 일대일이다. 13개 파일이 `from "./dom.js"`(또는 `"./ui/dom.js"`)에서 `fillDialog`를 가져오고, 다른 14개 `dom.js` 사용 파일(`el`·`byId`만)은 영향이 없다. **외부 계약의 증거는 없다**: 저장소 밖에서 가져다 쓰는 경로·시험·빌드 입력이 없고, 문서 언급은 설명뿐이다 — 현재 경로 언급(07B가 고칠 곳): `DESIGN_SYSTEM.md:71`(+`:4`의 공유 파일 목록), `architecture/HTML_MAP.md:49`, `architecture/CSS_MAP.md:50`, `architecture/FEATURE_MAP.md:17~18`. `OVERVIEW.md`·`contracts/README.md` K9에는 `fillDialog`/`dom.js` 경로가 없다(설계서의 "OVERVIEW·K9 갱신"은 해당 줄이 없으면 변경 0). 완료된 설계·결과 문서의 옛 언급(`UI_ARCHITECTURE_*`·`UX_SESSION_HANDOFF`·`AICO_03~06`)은 역사라 고치지 않는다.

### 6.2 `dialog-layout.js`로 옮기는 최소 방안 — 실행 가능성 확인

임시 복사본(저장소 밖)에서 시험했다. `fillDialog`와 JSDoc 블록(`dom.js` 28~61줄)을 **글자 그대로**(1,788자, 동일 비교 참) 새 `ui/dialog-layout.js`로 옮기고, `dom.js`에서 `components` import와 함수를 제거, 13개 소비처의 import 한 줄만 `dialog-layout.js`로 바꿨다(`dom.js`에는 `el` 등만 남김). 결과:

| 항목 | 현재 | 시뮬레이션 |
| --- | --- | --- |
| 노드 · 정적 고유 간선 | 115 · 431 | 116 · 445(−1 dom→components, +13 소비처→dialog-layout, +2 dialog-layout→components·dom) |
| 정적 SCC · **순환 SCC** | 113 · 1 | 116 · **0** |
| `dom.js` 정적 전이 의존(자기 제외) | 3 (components·select·icons) | **0** |
| `select.js` 전이 의존 | 3 | 2 (dom·icons) |
| components를 전이로 쓰는 파일 | 28 | 20 — 빠진 9개(`dom`·`select`·`hint-overlay`·`hint-peek`·`hint-timeline`·`keycap`·`play-board`·`play-controls`·`static-board`)에서 새 `dialog-layout`이 더해진 값 |
| `tsc` · `eslint --max-warnings=0` · `build` | — | 통과 · 통과 · 469,390 B(현재 469,304 B, +86 B) |
| esbuild 교차 확인 · `design-rules`·`stylesheet-links` | — | 차이 0건 · 21/21 |

→ 설계서의 권장 최소 해법은 **타당하고 내부 API를 그대로 옮길 수 있다**(`fillDialog`는 `button`·`iconButton`·`el` 외 `dom.js`의 다른 심볼을 쓰지 않고, `dom.js`의 나머지 함수는 `components`를 쓰지 않는다). 호환용 재노출은 필요 없다(`dom.js`가 `dialog-layout`을 다시 내보내면 순환이 되살아난다). 크기 차이는 모듈 평가 순서 변화 때문이며 07B에서 원인·배포 해시를 기록한다. 이 복사본은 버렸고 제품 트리에는 반영하지 않았다.

### 6.3 공개 API 소비처(전 `js/`·tests·tools, import 선언 기준)

- `ui/dom.js`: `el` 25파일 · `byId` 8 · `fillDialog` 13 · `fieldRow` 3(dialogs·print·game) · `focusKey`·`restoreFocus` 각 2(dialogs·calendar). 미사용 export 없음.
- `ui/components.js`: `button` 14 · `iconButton` 8 · `confirmButton`·`menuRow`·`segmented`·`setSegmented` 7 · `dropdown`(components 경유) 6 · `textInput`·`toggle` 4 · `tabBar` 2 · `fileButton` 1. **제품 소비처 없음: `segmentButtons`(`segmented` 내부에서만)·`choiceCards`·`slider`·`guardRangeTouch`(`rangeRow` 내부에서만)·`rangeRow`** — 공용 디자인 시스템의 공개 API이므로 07에서도 지우지 않는다. `select.js`의 `splitOption`도 어디서도 쓰이지 않는다(설계서가 보존을 요구한 공개 export).
- **슬라이더 증거**: `fillDialog`의 슬라이더 값 칸 폭 로직(`.field-section .range output[data-ch]`)에 닿는 제품 화면이 **지금 없다**(`rangeRow`·`slider` 소비처 0, `index.html`에 `type=range` 없음; 힌트 장면의 "슬라이더"는 별도 타임라인). 이 경로는 제품 DOM으로는 확인할 수 없어 07B에 합성 DOM이 필요하다(§8).

## 7. 허용 계층 관계 · 의도된 예외 · 보존 이유

실측(§2)에서 확인된 현재 방향. **07C가 규칙으로 고정할 후보이며 07A는 고정하지 않는다.**

| from | 허용(정적, 측정으로 확인) | 비고 |
| --- | --- | --- |
| core | core | `OVERVIEW` 주장과 일치. 순수성은 eslint `no-restricted-properties`가 따로 지킴 |
| input | (없음) | 일치 |
| workers | core · workers | `tasks.js`가 generator/hint/practice/quiz, `generate.js`가 `tasks.js` |
| app | core · input · app · **workers(`generate-client`→`tasks` 1건)** | 예외 아래 |
| ui | core · input · app · ui | **`ui→app` 9건**(예외 아래) |
| root(`main.js`) | core · app · ui | 조립. `bundle.js`는 `generate-client`(정적) + 두 동적 진입 |
| hint-preview | core · ui | app 없음 — 개발용 견본 |

**의도된 예외와 보존 이유**

1. **`app/generate-client.js` → `workers/tasks.js`(정적 import, `runTask`)** — Worker 주소 문자열만이 아니다. Worker를 만들 수 없거나(`file://`·Blob 거부 등) 오류가 나면 `generate-client`가 **같은 작업을 메인 스레드에서 직접 실행**한다(`generate-client.js:97`, `broken` 플래그). 정상·오류(Worker 오류 시 그 자리에서 만들기)·취소(대기/계산 중 AbortError)·fallback 전부 `unit/generate-client` 6개 시험이 지킨다(K6). 이 import를 없애면 fallback이 사라져 한 파일 배포본이 Worker 불가 환경에서 멈춘다 → 보존. `OVERVIEW`의 "Worker 주소·소스 글"만으로는 이 실행 의존이 안 보인다(§8 분류 D2).
2. **`ui → app` 9건**: `dialogs→settings`, `game→links`, `glossary→storage`, `history→daily-date`, `library→links`, `play-clock→clock`, `play-hint`·`print`·`quiz→generate-client`. UI가 Worker 작업을 요청하고(`requestHint`·`requestPuzzle`·`requestQuiz`) 풀이 시계·설정 규칙·링크를 쓰는 서비스 관계다. 이 요청 경로는 `generate-client`의 취소·fallback 계약(K6)과 묶여 있고 주입·이벤트 버스로 바꾸면 계약이 늘어난다 → 보존. `OVERVIEW` 그림에는 `ui→app` 화살표가 없다(§8 D1).
3. **`bundle.js`**: `generate-client`를 정적으로 import해 `WORKER_SOURCE_GLOBAL`을 쓰고, `document` 유무로 `workers/generate.js`(Worker)·`main.js`(페이지)를 **조건부 literal dynamic import**한다. 같은 스크립트를 페이지와 Worker 양쪽에서 돌려 생성기를 두 벌 담지 않는 설계(800 KiB 한도) → 순환 회피 목적으로 바꾸지 않는다.
4. **Worker 주소**: 개발은 `new URL("./js/workers/generate.js", document.baseURI)`(ESM 간선 아님), 배포는 Blob Worker(`new Worker(sourceUrl)`, 분석기에는 비리터럴 1건으로 남음).
5. **`core/explanation/*`**: 공개 facade(`core/hint-explanation.js`) 밖에서 정적으로 가져오는 파일 **0**(hint-explanation → explanation 11개만). 공개 5 API 소비처는 `ui/technique`·`ui/quiz`·`ui/play-hint-frames`·`ui/hint-scene`·`hint-preview/main`(AICO_05 §3과 일치).
6. **`play-*.js` 12개**: 소비처는 `ui/game.js`(모두)와 내부 둘뿐(`play-controls→play-board`, `play-hint-card→play-hint-frames`). `main.js`·다른 화면이 직접 조립하지 않는다. `ui/game.js` 소비처는 `main.js` 하나.

## 8. K1~K11 대조와 문서–구현 차이

방법: 색인의 모든 `js/` 경로·뒤따르는 심볼·`unit/`·`browser/` 시험 파일이 **실제로 있는지** 스크립트로 확인(11행 전부 이상 없음) + 의존 방향·소비처·상태 소유권을 그래프로 대조. 계약의 **동작 의미**는 이번 세션에서 새로 증명하지 않았다(기존 시험이 근거, 최종 HEAD의 전체 시험 §10).

| 계약 | 대조 결과 |
| --- | --- |
| K1·K5·K8(저장·완료) | 경로·심볼·시험 존재. `app/storage.js` 소비는 `app/*`·`main.js`(조립)와 **`ui/glossary.js` 1건**(`KEYS.techniqueTier` UI 선호값, §D3) — 판·진행 저장은 session이 단일 소유(소비처 그래프 일치) |
| K2·K3 | 존재. `core/game.js` 투영·`ui/play-board`·`play-view`·`play-view-save`·`play-tools` 방향 일치(ui→core, play-* 소비는 game.js뿐) |
| K4 | 공개 파일 `core/hint-explanation.js`의 5 API(`explainStep`·`explainStepForDetail`·`isExpertTechnique`, 재노출 `collectGroups`·`parseHintRefs`) 그대로. `explanation/*`를 facade 밖에서 정적으로 쓰는 곳 0 |
| K6 | `generate-client→tasks` fallback·취소·오류 시험 6개 존재(§7-1) |
| K7·K8 | 존재. 해당 코어·`app/completion`·`practice-slots` 소비 방향이 계층 표 안 |
| K9 | `components.js` export 전부가 `DESIGN_SYSTEM.md`에 적혀 있는지는 `design-rules`가 지킨다. 제품 소비처 없는 공개 export 5개는 §6.3 |
| K10 | `app/clock.js` 소비처는 `ui/play-clock.js` 하나(+타입) — "이유는 따로 넣고 빼고, HUD 갱신은 화면 연결"과 일치 |
| K11 | `mountGame`은 `ui/game.js` 하나에서 내보내고 소비처는 `main.js` 하나, `play-*` 직접 조립 0 |

**문서–구현 차이 분류(계약을 바꾸지 않았다 — 사실만 기록)**

| # | 분류 | 내용 | 처리 |
| --- | --- | --- | --- |
| D1 | 문서 불완전 | `OVERVIEW` 계층 그림에 `ui→app`(9건)이 없다. 규칙표도 "ui는 core·input" 위주 | 07C/최종 결과에서 OVERVIEW 정합 — 07A는 문서 변경 안 함 |
| D2 | 문서 부정확 | `OVERVIEW`: "`generate-client`가 `js/workers/`를 가리킨다(Worker 주소·소스 글)". 실제로는 `tasks.js`의 `runTask`를 **정적 import해 fallback 실행**(§7-1) | 같음 |
| D3 | 주의(차이 아님) | `ui/glossary.js`가 `app/storage.js`의 `KEYS`·`load`·`save`를 직접 쓴다(도감 마지막 단계 선호). 판 저장과 무관한 UI 선호값이라 K5와 충돌하진 않지만 "UI는 session을 통해서만 저장한다"고 읽을 수 있는 문장은 부정확하다 | 변경 안 함. 07C 규칙 후보에서 예외 근거로 기록 |
| D4 | 설계서 수치 | `fillDialog` 호출 "16곳" → 실제 15곳(13파일) | §6.1이 권위 |
| D5 | 공유 코드 | `DESIGN_SYSTEM.md:4`가 `dom.js`를 **tetri-sharp에서 가져온 공유 파일**로 적는다. `fillDialog`가 tetri-sharp의 `dom.js`에도 있고 같은 순환을 갖는지 확인하려 했으나 저장소 접근이 거부돼 **미검증** | 07B 착수 전 조율자 확인 필요(§9) |

## 9. 미검증·남은 위험(07A 시점)

- **tetri-sharp 쪽 `dom.js`**(D5): 이 저장소의 `dom.js`에서 `fillDialog`를 옮기면 두 저장소의 `dom.js`가 더 이상 같지 않게 된다. 공유가 실제로 글자 단위 동기화인지, `fillDialog`가 거기에도 있는지 확인하지 못했다. 설계서는 "외부 계약의 증거가 있으면 무리하게 적용하지 말고 조율자에게 보고"라고 한다. 이 저장소 안에서는 외부 계약 증거가 없다(§6.1).
- **런타임 동작의 새 증명 없음**: 07A는 제품을 바꾸지 않았다. 이동의 동작 동등성(DOM·포커스·Esc·탭·footClose·notice 높이·슬라이더 폭)은 07B에서 전/후로 측정해야 한다(§10). 시뮬레이션(§6.2)은 그래프·타입·린트·빌드·`design-rules`까지만이다.
- `--init-refs`는 지역 변수 가림을 구분하지 못해 과대 보고할 수 있고, 함수 본문을 건너뛰므로 **과소 보고할 수도 있다**(07B 정정, §4 ②). 순환 세 파일의 "0곳"은 이 도구만으로 증명된 것이 아니었다 — 07B에서 대상 5개 파일(`dom`·`components`·`select`·`icons`·`dialog-layout`)의 최상위 문장을 직접 판독하고 실행 시험으로 확인했다(§12).
- 타입 전용 순환 2개(§2)와 `ui/glossary→storage`(D3)는 07 범위 밖이라 그대로 둔다.
- 배포본 크기 변화(시뮬레이션 +86 B)는 모듈 순서 때문일 것으로 보이나 원인을 증명하지 않았다(07B 기록).
- 실제 AI 토큰 절감·범용 지도 자동 검증은 측정하지 않았다(AICO-09). 기존 05F 반복 비용·UI-01 도구 정리·간헐 저장/퀴즈/reload·학습 안내 누출은 별도 항목으로 유지한다.

## 10. 07B가 비교할 범위

**기준**: 07B 착수 시점의 `origin/main`(제품 JS = `0614e12`)의 깨끗한 워크트리. 같은 환경·같은 소스 서버(`tests/helpers/source-server.mjs`)로 기준/HEAD 양쪽을 잰다.

### 10.1 기존 시험이 이미 덮는 것

| 화면 | 기존 근거 | 덮는 정도 |
| --- | --- | --- |
| `play-tools`(풀이 도구) | `browser/play-render`의 DOM 스냅숏은 도구 창이 열려 있으면 그 `outerHTML`을 포함한다(`play-render.test.mjs:22`). 86개 중 이름에 "도구"가 든 20개가 이 창을 다루는 시나리오다(시나리오별 열림 여부는 07A에서 확인하지 않음) + `play`·`convenience`·`progress` | `fillDialog` 기본 경로(footClose=true)의 DOM 원문 — 가장 강한 기존 증거 |
| `settings`(탭) | `layout`(발·알림 높이 불변: "알림이 떠도 발이 움직이지 않는다"), `play`·`cycle`·`storage`·`progress`·`hint*`의 열기/닫기 | 탭·notice는 동작과 위치 단언. DOM 원문 전체는 아님 |
| `quiz`(footClose=false) | `layout`("퀴즈 바닥 버튼은 320px에서도 한 줄… 위쪽부터"), `learning`·`learning-flows`가 `#quiz-close` | 위치·동작 |
| `save-status`·`records`·`tutorial`·`course`·`glossary`·`technique`·`library`·`history`·`calendar`·`help`·`puzzle-confirm` | 각 화면의 browser 시험이 열고 닫기·핵심 조작 | 존재·동작. DOM 원문·포커스 순서는 단언하지 않는 것이 대부분 |
| `print-dialog` | `layout`·`source-pages`(열림) + `css-baseline --extra` `x-print-dialog` | 스타일 지문 |
| 43개 화면 지문(`tools/css-baseline.mjs --browser --extra`: 기존 26 + 대표 17) | 대화상자는 `x-print-dialog`·`x-settings`(터치 다크)·`x-quiz`(터치) 3개 | computed style·rect 지문. 15개 중 3개만 |
| 86 DOM 스냅숏 | 위 도구 창 20개 외의 시나리오는 판 화면 | `fillDialog` 직접 증거는 도구 창뿐 |

### 10.2 07B 필수 비교(부족분을 메우는 최소 범위)

1. **`fillDialog` 본문**: 이동 전후 함수·JSDoc 블록의 **문자 단위 동일**(§6.2 방식).
2. **15개 대화상자 전부**의 열린 DOM 원문(`dialog.outerHTML`, id·class·`aria-*`·자식 순서)과 포커스 순서(열 때 `document.activeElement`, Tab 한 바퀴, 닫은 뒤 복귀)를 기준/HEAD 두 트리에서 같은 시나리오로 덤프해 `diff`. 시나리오는 기존 시험이 쓰는 열기 방법을 그대로 쓴다(새 UI 흐름을 만들지 않는다). 특히: 탭 3개(`settings`·`glossary`·`history`) · `footClose=false`(`quiz`, × 버튼이 closeId) · `closeLabel`(`technique`·`puzzle-confirm`) · notice 슬롯 · 닫기(버튼 · × · Esc) · `save-status`의 포커스 복원.
3. **슬라이더 값 칸 폭**: 제품에 소비처가 없으므로(§6.3) 합성 입력으로 확인한다 — Chromium에서 `fillDialog`에 `.field-section > .range > output[data-ch]` 둘 이상을 담은 몸통을 넘겨 `minWidth`가 가장 큰 `data-ch`로 같아지는지(이동 전후 동일). 필요하면 이 한 건만 브라우저 시험으로 추가(기존 시험 변경 없음).
4. **dropdown 초기화**: 드롭다운이 있는 화면(설정 등)에서 목록을 열고 Esc가 목록만 닫고 대화상자는 닫지 않는지(`select.js`의 `cancel` capture 리스너·`current`), 두 번째 열기가 첫 목록을 닫는지. 이미 `browser/play`·`layout` 계열이 일부 덮는지 07B에서 확인하고 부족하면 최소 회귀 추가.
5. **초기화 순서**: 07A가 쓴 6가지 순서 시험(§5.1)을 이동 후 `dialog-layout`·`dom`·`components`·`select` 조합으로 다시 한다(Node), 그리고 `--init-refs`로 이동 후 평가 시점 사용이 새로 생기지 않았는지.
6. **43개 화면 지문**: `node tools/css-baseline.mjs --browser --extra`를 기준/HEAD 양쪽에서(예상: 지문 43개·`--dump` 원문 `diff -r` 차이 0). 대화상자 포함 상태가 3개뿐이므로 2번이 15개를 따로 덮는다.
7. **86 DOM 스냅숏·1,418+24 설명·참조 7·전문가 55**: 기존 시험 그대로(기대값 변경 금지).
8. **그래프**: 분석기로 기준/HEAD 비교 — 순환 SCC 1→0, 새 순환·계층 역전 0, `dom.js` 전이 의존 3→0 확인(시뮬레이션 §6.2와 대조), `--esbuild-check` 차이 0.
9. **빌드·배포**: 단일 HTML·Pages 크기·해시·SW 버전 기록(해시·크기 변화의 원인 = 모듈 순서), 819,200 B 미만, Worker 정상·오류·fallback(`unit/generate-client`)·`hint-preview.html` 소스 로딩(`browser/source-pages`)·전체 unit/browser/lint/typecheck/format.

범위 밖(07B에서도 건드리지 않음): `components.js`·`select.js`·`icons.js`, `fieldRow`·`focusKey`·`restoreFocus`, CSS·정적 HTML, 화면 틀 재설계(UI-03~05).

## 11. 이번 세션의 변경

추가: `tools/module-graph.mjs`(분석기, 읽기 전용) · `tests/unit/module-graph.test.mjs`(12개: 합성 fixture 11 + 실제 트리 정합 1) · 이 문서. 수정: `docs/work/CURRENT.md`·`docs/work/ROADMAP.md`·`docs/README.md`(색인). **제품 JS·CSS·HTML·`tools/build.mjs`·기존 시험·fixtures 무변경**(`git diff 0e9c8aa HEAD -- js css index.html hint-preview.html tools/build.mjs tests/browser tests/fixtures` 빈 출력).

## 12. 07B 실측 — `fillDialog` 이동 뒤(2026-12-09)

07B(`fillDialog`를 `ui/dialog-layout.js`로 이동)의 **측정 기록**이다. 위 §1~§11은 07A 시점의 기준선이라 의미를 바꾸지 않았고, 정정은 §4 ②·§9에만 표시했다. 기준 = `0614e12` 워크트리(제품 파일은 `99f6b40`과 같다), HEAD = 이 PR. 같은 환경·같은 도구 버전(HEAD의 `tools/module-graph.mjs`·`tools/css-baseline.mjs`를 두 트리에 적용).

### 12.1 그래프(`node tools/module-graph.mjs`, 두 트리)

| 항목 | 기준 | HEAD | 예상(§6.2) |
| --- | ---: | ---: | --- |
| 노드 | 115 | **116** | 116 |
| 정적 고유 간선 | 431 | **445** | 445 — 제거 1(`dom→components`) · 추가 15(소비처 13 + `dialog-layout→components`·`→dom`) |
| 순환 SCC(정적) · SCC 수 | 1 · 113 | **0 · 116** | 0 · 116 |
| `dom.js` 정적 전이 의존(자기 제외) | 3 | **0** | 0 |
| `select.js` 전이 의존 | 3 | 2(`dom`·`icons`) | 2 |
| components 전이 소비처(자기 제외) | 28 | **20** | 20 — 빠진 9(`dom`·`select`·`hint-overlay`·`hint-peek`·`hint-timeline`·`keycap`·`play-board`·`play-controls`·`static-board`), `dialog-layout` 합류 |
| `dom.js` 직접 fan-in | 27 | 28 | `dialog-layout` 합류 |
| 계층 방향 위반(§7 표 기준) | 0 | 0 | 신규 순환·미해결 0, 자기 루프 0, 타입 전용 순환 2개 그대로 |
| esbuild 교차 확인 | 차이 0 | 차이 0 | `main.js` 112→113·419→433, `hint-preview/main.js` 50→50·148→147, `workers/generate.js` 31·87 불변, `bundle.js` 114→115·423→437 |

예상과 실제의 차이는 **없다**(116 노드·445 간선·20 소비처 모두 일치). 계층 표에서 바뀐 칸은 `ui→ui` 91→104와 `root→ui` 19→20뿐이다. `workers/generate.js`(Worker) 도달 집합과 `app→workers` 1건은 그대로다.

### 12.2 초기화(직접 판독 + 새 realm 실행)

- **직접 판독**: `dom`·`dialog-layout`·`components`·`select`·`icons`의 최상위 문장은 import·arrow 함수 선언·`Object.freeze(리터럴)`(icons)·`let current = null`과 `if (typeof document !== "undefined") document.addEventListener("cancel", …, true)`(select)뿐이다. 즉시 실행 함수·클래스(계산된 멤버·static)·최상위 호출은 **없다**. 평가 시점에 일어나는 일은 `select`의 리스너 한 번뿐이고 import 바인딩을 쓰지 않는다. (이 판독이 `--init-refs`의 한계(§4 ②)를 메운다.)
- **실행**: 4모듈 가능한 첫 import 24순서 × {`document` 있음·없음}, 기준 3모듈 6순서 — 모두 오류 0, `components.dropdown === select.dropdown`, `cancel` 캡처 리스너 **1개**(`document` 없으면 0), 공개 export 같음(`dom`에서 `fillDialog`만 빠지고 `dialog-layout`에 있음). 소비처 12개 모듈(`dialogs`·`library`·`history`·`calendar`·`tutorial`·`course`·`glossary`·`technique`·`quiz`·`print`·`save-status`·`game`)을 각각 새 realm에서 불러도 기준/HEAD 같다.
- **알려진 변화(동작 영향 없음)**: `dom.js`만 쓰는 모듈(예: `play-board.js`)은 이제 `select.js`를 평가하지 않아 리스너가 등록되지 않는다(기준 1→HEAD 0). `dropdown`을 만들려면 반드시 `select`/`components`를 가져와야 하므로 리스너는 목록이 열리기 전에 항상 등록돼 있다(§5.2). 새 시험: `tests/unit/ui-module-init.test.mjs`.

### 12.3 동작 동등성

- `fillDialog` 함수·JSDoc 블록: 기준 `dom.js` 28~61줄 = HEAD `dialog-layout.js` 7줄 이후, **바이트 동일**(2,130 B, `cmp` 통과).
- 15개 대화상자 전부(탭 변형 `settings`·`history`·`glossary` 둘째 탭 포함 18 시나리오) × 데스크톱 1280×800·휴대폰 360×740 터치: 열린 `dialog.outerHTML`·모든 자손의 위치·크기(rect)·`aria-labelledby`·자식·발·머리 순서·열 때 포커스·Tab 한 바퀴·닫기 3방법(Esc·×·닫기/취소 버튼) 뒤 포커스 복귀·알림 칸 글자 주입 시 단추 위치 — 기준/HEAD **JSON 36개 `diff -r` 차이 0**(퀴즈 한 건은 비동기 문항 로딩을 기다리지 않은 덤프 도구의 타이밍 차이였고, 대기를 넣어 3회 재실행해 동일). `footClose=false`(`quiz`: `#quiz-close`가 ×), `closeLabel`(`technique` "도감으로"·`puzzle-confirm` "취소"), `save-status` 포커스 복원 모두 같다.
- 43개 화면 지문(`css-baseline --browser --extra`): 기준/HEAD 출력 `diff`가 환경 줄(`root`)과 빌드 줄뿐, 원문 덤프 86개 `diff -r` 차이 0.
- 슬라이더 값 칸 폭: 제품 소비처가 없어 합성 DOM으로 확인 — 같은 구역 `.range output[data-ch]`의 `minWidth`가 최댓값(ch)으로 같고, `data-ch` 없는 칸·`.range` 밖 칸은 그대로. 기준(`dom.js` 경로)·HEAD 모두 통과. 드롭다운: 대화상자 안 Esc가 목록만 닫고 포커스가 열기 버튼으로 돌아옴, 두 번째 Esc가 대화상자를 닫음, 두 번째 목록을 열면 첫 목록이 닫힘, 키보드 선택·같은 값 무시·disabled·`setValue`·`onChange` — 기준·HEAD 모두 통과. 새 시험: `tests/browser/dialog-layout.test.mjs`(5개, 변이 주입으로 검출력 확인).

### 12.4 배포본

| 항목 | 기준 | HEAD |
| --- | --- | --- |
| 단일 HTML | 469,304 B `ff495428…` | **469,390 B**(+86 B) `3929dda2…` |
| JS · CSS | 387,395 B · 68,960 B | 387,481 B · 68,960 B(**CSS·정적 HTML 불변**) |
| Pages `index.html` · SW 버전 | 469,360 B · `4fdd98125571` | 469,446 B · `f0cdc3d1e3eb` |

원인: esbuild가 `bundle.js`의 `import("./main.js")` 하위 모듈을 `__esm` 초기화 래퍼로 감싸는데(순환 때문이 아니다 — 기준·HEAD 모두 같다), HEAD는 모듈이 하나 늘어 `init_dialog_layout` 초기화 선언 1개와 소비처 13곳의 `init_dialog_layout()` 호출이 더해지고 `dom`의 `init_components()` 호출 1개가 빠진다. 같은 옵션으로 압축 안 한 번들·압축한 번들을 따로 만들어 비교한 결과 순증 +86 B로 실제 빌드와 같다(시뮬레이션 §6.2 +86 B와도 일치). 내용이 바뀌었으므로 내용 기반 SW 버전도 바뀐다(정상). 819,200 B 한도 미만. 동일 해시는 합격 조건이 아니다.

### 12.5 이월(07C 검토)

OVERVIEW의 `ui→app` 9건 누락·`generate-client→workers/tasks` fallback 설명 정정(D1·D2), `--init-refs`의 과소 보고(§4 ②)는 07C로 남긴다. 조율자가 07C 검토 사항으로 지정한 분석기 항목 — 루트 상대(`/…`) 경로 해석, 잘못된 HTML 진입점 누락 처리, 파일 반복 AST 파싱 — 도 07C에서 다룬다(이 세션에서는 재현·수정하지 않았다). 이 PR에서는 모두 고치지 않는다.
