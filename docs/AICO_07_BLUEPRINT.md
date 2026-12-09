# AICO-07 — 모듈 계약과 의존 방향

상태: PROPOSED. 기준 main `0614e124489069b92c8b91c7566160e53330c823`(PR #129 병합, AICO-06 완료). UI-01·02 완료, UI-03~06 대기. AICO-07은 내부 의존 경계 개선이며 기능/UI 재설계가 아니다.

## 1. 목표와 제약

- 실제 import 관계와 상태 소유권이 일치하는지 확인한다. 순환 개수·파일 수·줄 수 감소 자체를 목표로 하지 않는다. 신규 프레임워크, 런타임 의존성, 범용 context/registry, 의존 주입 컨테이너, barrel 증식, TypeScript 전환, 동적 import로 순환 숨기기 금지.
- 제품 UI·DOM·ARIA·CSS·접근성·포커스·컨트롤 구조·시계·저장·해법·난이도·생성·연구 알고리즘 변경 금지. 기존 core 순수성 및 공용 디자인 시스템 유지. AICO-03~06에서 정한 상태 소유권과 초기화/호출 순서를 보존한다.
- 기존 공개 계약 유지: core/hint-explanation의 5 API, mountGame·createSession 등 실제 소비 계약, components의 모든 export(특히 dropdown 재노출) 및 select의 splitOption. 단, 아래 07B의 내부 `fillDialog` import 경로 이동은 명시적으로 허용한다. 소비처 전체를 같은 변경에서 수정하고 이전 경로 호환을 위한 역방향 재노출은 하지 않는다. 다른 내부 API는 이유 없이 변경하지 않는다.
- 개발 ESM·단일 HTML IIFE·Pages/PWA·개발 힌트 견본·Worker/실패 fallback 모두 보존. 기존 bundle.js의 두 조건부 literal dynamic import는 의도된 진입점; 순환 회피 목적으로 변경하지 않는다. 800 KiB 제한. 기존 시험 삭제·단언 약화·timeout/retry/skip/허용 목록 확대·기대값 갱신 금지.
- AICO-05의 기준 설명 1,418+24·참조 7·전문가 55, AICO-04의 DOM 86개, AICO-06의 CSS 원문/압축 결과·정적 HTML·43개 화면 지문, 기존 디자인 규칙을 보존한다. 실제 토큰 절감 측정과 범용 지도 자동 검증은 AICO-09로 남긴다. AICO-08 코어 리팩터링을 선취하지 않는다.

## 2. 기준 근거와 실제 순환

현재 tree에서 제품 JS 115개. AICO_05_RESULT §4의 정적 import/re-export 분석은 115 노드·431 간선·113 SCC·순환 SCC 하나(components/dom/select)를 보고했다. AICO-06 제품 JS 변경은 주석 세 줄뿐이므로 동일할 것으로 예상하되 07A에서 실제 기준 SHA 전체를 다시 계산한다. 해당 수치는 이전 측정이며 이번 설계 단계에서 전체 그래프를 재실행한 수치가 아니다. 현재 기준 unit 546, browser 192, 단일 HTML 469,304 B(06D 보고; 실제 착수 때 확인).

### 직접 확인한 순환과 원인

- `ui/components.js`(442줄)는 `dom.js`의 el을 import하고 icons를 사용하며 `select.js`의 dropdown을 re-export한다.
- `ui/dom.js`(115줄)는 `components.js`의 button/iconButton을 import한다. 두 함수의 실제 소비는 fillDialog 한 함수 안이다. 다른 byId/el/fieldRow/focusKey/restoreFocus는 이를 필요로 하지 않는다.
- `ui/select.js`(208줄)는 dom의 el과 icons를 import하며 모듈 상태 current 하나를 소유한다(열린 드롭다운). components를 통하여 dropdown을 공개한다.
- 결과: components→dom→components 및 components→select→dom→components. SCC 세 파일. 현재 소스에서 fillDialog 내부의 지연된 참조 때문에 즉시 초기화 오류가 발생한다는 증거는 없다. 그러나 DOM 기초 헬퍼를 import하면 컨트롤/드롭다운까지 전이되는 불필요한 결합이고, 새 최상위 참조를 도입할 때 순환 초기화 위험이 생긴다.
- 확인한 fillDialog 소비처: main, ui/game, dialogs, history, library, course, quiz, print, save-status, technique, calendar, tutorial, glossary (13파일, 호출 16곳). 전체 소비처 및 테스트 import/re-export는 07A에서 재확인한다.

### 권장 최소 해법

`ui/dialog-layout.js`에 fillDialog 및 그 JSDoc만 그대로 옮기고 dom의 components import를 없앤다. fillDialog 소비처의 import만 해당 파일로 갱신한다. dom에는 byId/el/fieldRow/focusKey/restoreFocus를 유지하고 기존 components와 select의 경로/공개 export는 변경하지 않는다.

```
dialog-layout ──▶ components ──▶ select
      │                │          │
      └────▶ dom ◀─────┴──────────┘
                       components/select ──▶ icons
```

dom에서 fillDialog를 re-export하면 새 모듈을 경유해 순환이 되살아나므로 금지. 대안(저수준 el만 새 파일로 분리하고 dom이 fillDialog를 유지)은 옛 경로는 보존하지만 dom 소비자 대부분에 컨트롤 전이 의존이 남는다. 실제 소비처가 모두 내부인 것을 확인한 후 첫 안을 적용하는 것이 응집과 문맥 관점에서 낫다. 외부 계약으로 사용되는 증거가 있다면 무리하게 적용하지 말고 조율자에게 보고한다.

fillDialog는 close/done 버튼 생성 순서, footClose=false의 closeId, aria-labelledby, dialog-body/tabbed, 슬라이더 output minWidth(ch), replaceChildren의 머리/탭/몸통/발·notice/action 순서와 callback·focus 계약을 그대로 갖는다. button/iconButton은 반드시 components에서 사용. fieldRow/focusKey/restoreFocus 및 select current의 동작은 건드리지 않는다. UI-03~05가 바꿀 화면 틀을 선취하지 않는다.

### 계층과 의도된 특수 관계

현행 OVERVIEW 및 직접 판독에서 core→core, input 독립, workers→core/자기 계층, app→core/input/자기 계층 및 generate-client→workers/tasks, ui→core/app/input/자기 계층, main→조립 대상이 기본이다. 실제 전수 그래프로 확인 전 단정하지 않는다.

- generate-client는 `../workers/tasks.js`의 runTask를 import해 Worker 불가 시 메인 스레드에서 동일 작업을 실행한다. 단순 Worker 주소 문자열뿐이라는 해석은 틀리다. workers/tasks는 generator/hint/practice/quiz를 import, workers/generate는 tasks를 import하고 메시지를 처리한다. 정상·오류·취소 및 fallback은 K6 계약. app→workers/tasks는 의도된 예외; Worker entry로의 new URL은 별도 주소 참조이고 ESM 간선이 아니다.
- bundle.js는 generate-client의 WORKER_SOURCE_GLOBAL을 정적 import하고 document 유무에 따라 workers/generate 또는 main을 literal dynamic import한다. 개발은 index→main, preview→hint-preview/main, Worker→workers/generate. 그래프에서 static과 dynamic 및 주소 참조를 구분한다. 배포에서는 esbuild가 분기 포함 전체를 한 번 묶는다.
- K4의 core/explanation 내부는 공개 facade 이외에서 직접 소비하지 않는다(내부 가족끼리 공유 helper는 가능). play-*.js 12개는 mountGame 조립과 내부의 정당한 의존만 허용; 서로의 private state를 외부에서 읽거나 main/다른 화면이 직접 조립하지 않는다. K1~K11의 계약은 기존 색인과 원문이 권위. 물리적 import와 JSDoc 타입 참조, callback/상태 소유 관계를 구분한다.

## 3. 분석·검증 방법

- 실제 `js/**/*.js` 전체를 입력으로 AST 또는 동등하게 검증 가능한 방식으로 정적 import(기본/named/namespace/side-effect), export-from(별칭/star), literal dynamic import를 구분한다. 이미 설치된 dev TypeScript parser 사용 가능(런타임 추가 없음); 정규식으로 주석·문자열·JSDoc import를 간선으로 오인하지 않는다. 기존 esbuild metafile과 진입점별 도달 집합을 독립 교차 확인 가능. unresolved/external/nonliteral은 누락시키지 말고 종류와 위치를 보고. 기존 new URL Worker·HTML 진입점은 별도 기록. 가상 모듈/생성물/테스트/도구는 제품 노드에 섞지 않는다.
- 노드/간선 정의(중복 import 경로는 한 directed pair, 유형별 별도 집계), SCC(자기 루프 포함), 계층별 간선, fan-in/out, 전이 의존(자기 포함 여부 명시), 도달 집합 및 진입점별 초기화 경계를 기록. 같은 입력에서 결정적 출력; 새 graph 패키지 불필요. 431과 차이가 있으면 파싱/정의 차이인지 실제 변경인지 근거 제시. 간선 수 자체를 합격 조건으로 고정하지 않는다.
- 최소 분석 도구/단위 시험을 만들 경우 한 번 파일을 읽고 그래프 구성, 기존 dev dependencies 사용. 가상 그래프로 SCC·자기 루프·누락 import·export-from·주석·타입·dynamic 구분 확인. 거대한 전체 그래프 JSON fixture나 모든 export의 영구 목록·범용 규칙 DSL을 만들지 않는다.
- 07B에서는 실제 기준과 fillDialog 본문(문자 단위), 이동 전후 소비처, 호출/초기화 순서, 컴포넌트 API, 신규 SCC 및 DOM/스타일/행동을 비교. 실제 ESM 소스 및 bundled, Worker 정상/오류/fallback, preview를 확인. 원래와 같은 DOM에 같은 접근성/포커스, 닫기/Esc/탭/footClose/notice 높이/slider 폭. 동일 환경 기준/HEAD의 AICO-06 도구 43 상태(또는 차이 없는 기존 상태 및 필요한 대표 추가 상태를 근거로 명시), 86 DOM 스냅숏, hint-explanation 기준, 모든 기존 unit/browser. 기존 DOM 기대값 변경 금지.
- esbuild의 모듈 순서 변화로 JS 바이트/hash 및 Pages SW 버전이 바뀔 수 있다. 크기 차이 원인·CSS/정적 HTML 불변·동작 동등성을 기록. AICO-06의 배포본 byte-identical은 이 세션의 강제 합격 조건이 아니다. 실제 내용이 바뀌면 내용 기반 SW 버전도 바뀌어야 한다. 단일 HTML 819,200 B 미만.
- 영구 규칙은 증명된 의존 방향, 공개 facade 경계, 순환 회귀 등 최소 항목만 검사. 기존 테스트 러너와 lint/design-rules를 보완할 수 있으나 기존 의미/예외를 약화하지 않는다. 모든 미래 모듈 간선을 고정하거나 import 횟수 제한을 두지 않는다. UI가 바뀌는 이후 세션은 정당한 계약 변경을 명시적으로 검토받는다.

## 4. 구현 세션(각 독립 PR)

공통: AGENTS 및 AICO-01 CP2. 선행 PR 병합 후 최신 main에서 착수. 첫 변경 commit/push → Draft PR → 정식 검증, CP마다 CURRENT 갱신·commit/push, 동일 PR 유지. 최종 HEAD 필수 CI 성공 후 Draft 해제, 자동 머지 금지. 동일 HEAD 성공 검증 반복 금지. UI-03~06 병행 금지.

### 07A — 실제 의존 그래프·계약 기준선 (중간~높음)
- A1: §3의 전체 제품 그래프를 실제 기준에서 계산하고 `docs/AICO_07_BASELINE.md`에 측정 정의/재현 방법/결과를 기록. 115/431/113 이전 수치와 차이 설명, static/dynamic/주소/타입 구분, 모든 SCC와 초기화 참조를 분석. 필요한 경우 최소 분석 도구와 가벼운 parser/graph 시험. 제품 JS/HTML/CSS 변경 금지.
- A2: §2 fillDialog 소비처 전체 및 공유 헬퍼의 호출/초기화 확인. 실제 K1~K11 계약, 공개 API와 사용처 및 계층의 예외 대조. 핵심 경계(core/input/workers/app/ui/entrypoint, explanation facade, play 조립)의 실제 관계를 작은 표로 기록. 문서와 구현 차이를 분류하고 판단 근거 없이 계약을 바꾸지 않는다. 기존 app→workers/tasks 의도를 명시.
- A3: 07B에 필요한 대표 대화상자 검증 범위를 선정(15개 dialog, 특히 탭/footClose=false/슬라이더/포커스 회복/닫기). 기존 86 DOM·43 상태와 실제 기존 시험으로 무엇이 덮이는지 기록. 부족한 계약만 최소 시험으로 보완할 계획. ROADMAP에 06D 병합 반영. 기준선 도구의 반복 비용 등 09 과제 유지.
- 완료: 실제 그래프와 재현 절차, 이동 대상·소비처·안전한 경계 및 미검증 명시. 기존 전체 필수 CI. 07B 제품 변경 금지.

### 07B — DOM 기초와 대화상자 조립의 순환 해소 (중간~높음)
- B1: 07A에서 확인한 실제 소비처를 근거로 §2 해법 적용. fillDialog 본문·타입 주석 그대로 dialog-layout.js로 이동, dom의 역방향 import 제거, 소비처의 import만 수정. components/select/iconButton/button/dropdown 공개 계약, dom의 나머지 API 유지. 테스트/도구/문서의 경로 참조도 조사하고 실제 현재 참조만 갱신(역사 기록 불변). 새 호환 re-export·barrel 금지.
- B2: 기준 vs HEAD 그래프를 계산해 기존 순환 제거 및 새로운 순환/계층 역전 없음 확인. dom의 전이 의존 감소와 실제 초기화 영향 확인. 대표 대화상자 DOM 원문, 포커스/닫기/슬라이더/버튼 순서와 기존 화면 비교. 기존 test/browser/layout/home/cycle/storage/learning/learning-flows/play-render/hint-scene/source-pages 등 전체 및 unit/design-rules, components 직접 소스 소비와 preview, Worker 정상·fallback 확인. 필요한 회귀만 추가.
- B3: FEATURE_MAP·HTML_MAP·OVERVIEW·K9 등 실제 fillDialog 소유 경로 갱신. 기존 제품 동작 및 CSS/HTML 유지, 배포본 hash 변화의 원인·크기 기록. 07A 이외 발견한 별도 구조 문제는 보고만 하고 임의 변경 금지.

### 07C — 계약 경계 회귀 방지 및 최종 통합 (중간~높음)
- C1: 07A/B 실측으로 확인한 최소 규칙을 정식 단위 시험에 반영: 순환(자기 루프 포함) 및 의도된 계층 방향·facade 내부 접근·조립자 제한. 실제 허용 관계를 근거로 결정하고 과도한 허용 목록 금지. app→workers/tasks와 bundle 조건부 진입점을 명시적으로 다룬다. 실제 현행 예외는 원인·범위 기록, 불필요한 계층 재배치 금지. parser/graph 테스트에서 가상 불법 간선·순환·미해결 import를 검출하는지 확인, 제품 변이 필요 시 즉시 복원. 범용 지도 검사와 토큰 계측은 09.
- C2: 기준 `0614e12` 실제 워크트리 vs 최종 HEAD의 모든 변경, graph/계층/진입점, 내부 이동 본문·API·소비처, DOM/스타일/시계/저장/힌트/Worker, 기존 fixtures 및 빌드 계약 검증. 06D와 같은 조건의 대표 화면 비교 및 기존 86 DOM/설명 기준 유지. 기존 전체 CI.
- C3: `docs/AICO_07_RESULT.md` 작성. 기준/최종 노드·정적/동적 간선·SCC·전이 범위(특히 dom/components/select/dialog-layout 및 주요 entrypoint), 공개/내부 계약·허용 경계, 제품 코드량/배포본·검증 시간/수, 변이 검출·한계/미검증·남은 위험. README, docs/README, FEATURE_MAP, OVERVIEW, HTML_MAP, K1~K11 관련 색인·ROADMAP·AGENTS(필요시 작은 탐색 안내) 정합성. AICO-08/09·UI-03~06 착수 금지. 기존 05F 반복 비용, UI-01 도구 정리, 간헐 저장/퀴즈/reload 및 학습 안내 누출 등은 별도 유지.

## 5. 완료 게이트

제품의 기능·공개 계약·UI·CSS·정적 DOM·저장·증명 및 기존 기대값 불변. 순환 제거는 실제 초기화/응집 이득에 근거하고 새로운 순환/계층 위반이 없어야 한다. 기존 디자인 시스템은 그대로. lint, typecheck, format:check, 전체 unit/browser, build/build:pages 및 최종 HEAD all checks pass. 800 KiB 한도, 오프라인/Worker/preview 동작 확인. 모듈 순서에 따른 배포본 차이 및 실제 토큰 절감 미측정 명시. 제품 회귀와 기존 알려진 간헐 실패 구분. 07A Sonnet High, 07B Sonnet High 또는 Opus High(초기화/경계 위험이 큰 경우), 07C Opus High 또는 동급 Codex 권장. 모델 가용성에 맞춰 선택한다.
