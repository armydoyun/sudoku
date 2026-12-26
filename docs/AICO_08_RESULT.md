# AICO-08 최종 결과 — 선택적 코어 분리·시험 문맥(08A~C)

[설계서](AICO_08_BLUEPRINT.md) · [08A 기준선](AICO_08_BASELINE.md). **후보 투영 다섯 함수만 `core/game-candidates.js`로 옮기고 순수 소비처 세 곳의 import를 바꿨다.** 동작은 아래 비교 범위에서 같다. 이득은 정적 전이 의존(구조 지표)뿐이고, 실제 AI 토큰·작업 시간 절감은 **재지 않았다**(AICO-09).

| 세션 | PR | 결과 |
| --- | --- | --- |
| 08A | #135 | 기준선·분리 가치 판정(`tools/candidate-compare.mjs`) |
| 08B | #181 (`a7b6982`) | 후보 투영 이동 + `unit/game-candidates` 3개 |
| 08C | #182 | 통합 비교와 이 문서. 제품·시험·빌드·golden 변경 없음 |

**표기**: [직접] = 08C가 2026-12-26에 `d7c0f99`(08B 직전)와 `a7b6982`의 별도 워크트리에서 같은 환경(Node v22.24.0 · Linux · 4 vCPU)으로 잰 값. [인용] = 이전 문서의 값.

## 1. 기준과 최종 [직접]

| 항목 | `d7c0f99` | `a7b6982` | 차이 |
| --- | --- | --- | --- |
| 제품 JS(`js/`) 파일 · 줄 · B | 142 · 30,342 · 1,356,306 | 143 · 30,350 · 1,357,012 | +1 · +8 · +706 |
| 간선 정적 · 실행 · 전체(타입) | 544 · 550 · 642 | 546 · 552 · 647 | +2 · +2 · +5 |
| 순환 구성 정적 · 실행 · 전체 | 0 · 0 · 2 | 0 · 0 · 3 | 타입 전용 `game ⇄ game-candidates` +1 |
| 계층 간선 | | | `core → core` 156→158만. 분석기 미해결·진입점 누락 0(비리터럴 1건은 양쪽 같음) |
| esbuild 대조(`--esbuild-check`) | 차이 0 | 차이 0 | |
| `core/game.js` 줄 · B | 958 · 42,212 | 898 · 40,155 | −60 · −2,057 |
| `core/game-candidates.js` | — | 68 · 2,730 | 새 파일 |
| 한 파일 배포본 B(한도 819,200) | 518,577 | 518,608 | +31 (해시 `a39cbfb7…`→`c7779506…`) |
| Pages `index.html` · sw | 518,633 · `f984affe8c34` | 518,664 · `0b858175dc84` | +31 · 버전 변경 |
| unit 시험(통과/전체) | 757/757 | 760/760 | +3(`unit/game-candidates`). 기존 시험 파일 변경 0 |
| unit 벽시계(각 1회) | 139초 | 138초 | 반복 측정이 아니라 차이를 말하지 않는다 |

[인용] 08A의 기준 `6fd8298` 값(JS 116개 · 1,027,819 B, 배포본 469,390 B)은 SAVE·UI 작업 전의 역사 값이라 위 표와 빼지 않는다.

### 직접·전이 의존(자기 제외, 정적) [직접]

| 파일 | 직접 | 전이 파일 · 줄 · B (`d7c0f99` → `a7b6982`) | 차이 |
| --- | --- | --- | --- |
| `core/hint.js` | 4→4 | 25 · 4,009 · 170,522 → 22 · 2,834 · 120,027 | −3파일 · −50,495 B |
| `ui/play-board.js` | 4→4 | 29 · 4,374 · 186,827 → 28 · 3,333 · 140,867 | −1파일 · −45,960 B |
| `ui/static-board.js` | 5→5 | 28 · 4,875 · 211,194 → 7 · 1,248 · 53,691 | −21파일 · −157,503 B |
| `core/game.js` | 5→6 | 24 · 3,051 · 128,310 → 25 · 3,119 · 131,040 | +1파일 · +2,730 B |
| `main.js` | 53→53 | 119 · 24,239 · 1,093,813 → 120 · 24,247 · 1,094,519 | +1파일 · +706 B |

제품 JS 142개 중 전이 파일 수가 **준 것 8 · 는 것 48 · 같은 것 86**이다. 준 8개는 위 세 소비처와, `hint.js`나 `play-board`·`static-board` 쪽을 거치는 `ui/calendar`·`course`·`play-hint-card`·`play-hint-frames`·`puzzle-names`다(각 −1 또는 −3파일). 는 48개는 모두 +1파일(새 모듈)이다. **진입점(`main`·`bundle`·`bundle-d4`·Worker·견본)은 모두 늘었다** — 앱 전체가 읽는 양은 줄지 않았다.

## 2. 동작 보존 [직접]

| 대상 | 방법 | 결과 |
| --- | --- | --- |
| 원문 이동 | 기준 `game.js`와 문자열 비교 | 다섯 블록(JSDoc·본문) 글자 그대로. 남은 `game.js` = 기준 − 다섯 블록 + import·export 2줄. 그 밖의 제품 diff는 소비처 3곳의 import 한 줄씩. `bit`는 본문이 같은 `logic/grid`의 것 |
| 공개 API | Node에서 import 가능한 139개 모듈의 export 이름·종류·인자 수·함수 `toString`·값 | export 640개(함수 547) 차이 0. `main.js`·`workers/generate.js`·`hint-preview/main.js` 3개는 DOM·`self`가 필요해 제외 |
| 함수 동일성 | `game[name] === candidates[name]` | 5/5. `game.js` export 44개 |
| 후보 | `tools/candidate-compare.mjs` | 322줄 중 안내 1줄만 다름, FAIL 0 |
| 생성·힌트 | 일회용 비교(저장소에 두지 않음): 난이도 9단계 × seed 1·4242·987654321의 판 직렬화·`hint`·`nextStep` | 같음 |
| 연습·퀴즈 | 같은 비교: 해법 50개의 `createPractice`, `generatePractice` 4개, 퀴즈 6회 | 같음 |
| 저장 | 같은 비교: v3·v4 fixture의 판 31건 `restoreGame`→`serializeGame` (+ candidate-compare의 직렬화 왕복) | 같음. 저장 함수는 원문 불변 |
| 설명 | `hint-explanation-baseline check`·`dump` | 양쪽 1,418 + 참조 7 + 민감도 24 "기준과 같다", 원문 1,449개 `diff -r` 0 |
| 화면·CSS·HTML | `css-baseline --build --browser --extra --dump` | 화면 지문 43개 같음, 덤프 86개 `diff -r` 0, CSS·링크 같음(다른 줄은 `root`·배포본 2줄) |

배포본 +31 B의 원인은 모듈 경계 추가다(08A §4.3의 비minify 비교 [인용]: 모듈 래퍼·초기화 호출·`bit2→bit`). 08C는 그 비교를 다시 하지 않았다.

## 3. 선택과 기각

| 항목 | 판정 | 이유 |
| --- | --- | --- |
| 후보 투영 이동 + 소비처 3곳 | 적용 | 다섯 함수는 `createGrid`·`bit`만 쓰는데 `game.js`를 거치면 생성기·해법 전체가 따라왔다. 재노출만으로는 이득 0이라 소비처를 함께 바꿨다 |
| 혼합 소비처(`ui/game`·`print`·`play-hint`) 경로 변경 | 기각 | `game.js`를 여전히 읽어 이득이 없다 |
| 저장 codec 분리 | 기각 | `createGame`·`practiceStartNotes`를 되돌아 참조해 순환 또는 큰 이동이 필요하고 의존 감소가 없다(08A §6) |
| 시험 helper 공용화·퍼즐 캐싱 | 기각(C1 변경 없음) | 이름이 같아도 목적이 다르고, 캐싱은 CPU 약 11~17초 [인용] 외에 벽시계 근거가 없으며 시험 독립성을 해칠 수 있다(08A §7) |
| 상수·질의 분리, 타입 SCC 정리, `game.js` 추가 분할 | 기각 | 조율자 결정([08A §11.3](AICO_08_BASELINE.md)). 실익이 입증되지 않았다 |

## 4. 시험과 검출력

- 검사 [직접, 제품·시험 트리가 `a7b6982`와 같은 `5b21c11`]: `eslint . --max-warnings=0` · `tsc` · `prettier --check js tools tests css` 통과, unit 760/760, browser 638/638(실패·취소·skip 0, `^not ok` 0, 716초 1회), `build`·`build:pages` 성공(518,608 B · sw `0b858175dc84`). 최종 HEAD의 필수 CI 결과는 #182의 검사가 권위다.
- **연습 후보 마스크 무시 변이**(`return game.practiceCandidates && false`) [직접]: unit 760개 중 32개 실패 — 기존 `unit/practice-pairs` 31개(그 파일 48개 중, 원본 0)와 새 시험 1개. **새 시험을 뺀 757개에서 이 변이를 잡는 파일은 `practice-pairs`뿐이다**(`candidates`·`game`·`practice`·`practice-gen` 등은 통과). 새 시험의 몫은 검출 추가가 아니라 투영 함수 수준에서 직접 가리는 것이다. 08A 시점의 "기존 시험이 못 잡는다"(§5.2)는 `6fd8298`의 결과이고, `practice-pairs`가 있는 지금 트리에는 맞지 않는다.
- `unit/game-candidates`를 단독으로 돌려 확인한 변이 8개 [직접]: 마스크 무시 · `board` 별칭 반환 · 마스크 배열 별칭 반환 · 명시 `legal` 변경 · 메모 제자리 수정 · 반환 배열 공유 · 결과 캐싱 · `game.js`의 감싼 재노출 — 원본 3/3 통과, 변이마다 1개씩 실패.
- `unit/module-contracts`·`design-rules`·기존 기대값·golden·timeout·skip은 바꾸지 않았다.

## 5. 실제 문맥 추정과 한계

- **가장 낙관적인 경우**: 후보 투영만 고치는 작업이 파일 전체를 읽는다면 `game.js` 42,212 B 대신 `game-candidates.js` 2,730 B다. 그러나 AGENTS는 큰 파일을 심볼로 찾아 구간만 읽게 하므로 실제 차이는 이보다 작다. 재지 않았다.
- 전이 의존의 감소는 "의존을 끝까지 따라 읽는 경우"의 상한이다. 에이전트가 실제로 그렇게 읽는지는 확인하지 않았다. 바이트를 토큰으로 환산하지 않는다(한국어 주석 비율에 따라 달라지고 재지 않았다).
- 고정 문서가 코드 감소분보다 훨씬 크다 [직접, 08C 작업 중]: `work/CURRENT.md` 45,121 B · `FEATURE_MAP.md` 27,331 B · `contracts/README.md` 11,626 B · `AGENTS.md` 6,876 B. 모두 읽는 것은 아니지만(해당 행·절만), 코드 이동보다 문서 읽기 범위가 더 큰 변수일 수 있다.
- 비용: 새 파일 1개, 48개 파일의 전이 +1, 배포본 +31 B, 타입 전용 순환 +1, 지도·계약 문서의 경로 유지.

## 6. 파일별 변경(08 전체, 제품·시험)

| 파일 | 변경 | 세션 |
| --- | --- | --- |
| `js/core/game-candidates.js` | 새 파일 — 다섯 함수 | 08B |
| `js/core/game.js` | 다섯 함수 제거, import·재노출 | 08B |
| `js/core/hint.js` · `js/ui/play-board.js` · `js/ui/static-board.js` | import 경로 한 줄 | 08B |
| `tests/unit/game-candidates.test.mjs` | 새 시험 3개 | 08B |
| `tools/candidate-compare.mjs` | 읽기 전용 비교 도구 | 08A |
| 문서 | 08A: 기준선 · 08B: FEATURE_MAP·OVERVIEW·계약 K2/K4·CURRENT·ROADMAP · 08C: 이 문서, 색인·README·ROADMAP·CURRENT, OVERVIEW·FEATURE_MAP의 `main.js` 크기 | |

남은 사소한 것(고치지 않음): `tools/candidate-compare.mjs` 머리 주석이 재현 절차를 "AICO_08_BASELINE.md §6"이라고 적었지만 실제는 §5.3이다(주석만, 동작 영향 없음).

## 7. 미검증

- 실제 AI 토큰·작업 시간·오류율. 의존 지표와의 상관도 모른다.
- 브라우저 시험은 `a7b6982`와 같은 제품 트리에서만 돌렸고 `d7c0f99`에서는 다시 돌리지 않았다(브라우저 시험 파일 diff 0).
- 비교 입력 밖의 seed·조작열, Windows·다른 Node, Safari·Firefox, Pages 실제 배포.
- DOM·`self`가 필요한 진입 파일 3개의 export 비교(원문 diff가 없음으로 대신한다).

## 8. AICO-09 인계 — 실제로 재야 할 것

설계·착수하지 않았다. 재지 않으면 08의 효과는 판단할 수 없다.

1. **대표 작업의 실제 입력 토큰**: 같은 작업(후보 메모 수정 K2, 힌트 소비처 수정 K4, 판 표시 수정 K11)을 `d7c0f99`와 `a7b6982`에서 새 세션으로 여러 번 수행해 도구 결과 토큰·연 파일·읽은 구간·재시도 수를 비교한다. 분산이 커서 한 번으로는 말할 수 없다.
2. **고정 문맥**: 세션 시작에 자동으로 들어가는 양과 `CURRENT`·`FEATURE_MAP`(행 하나가 수 KB)·계약 색인에서 실제 읽힌 양. 코드보다 먼저 볼 후보다.
3. **검증 비용**: unit·browser의 벽시계와 CPU를 나눠 반복 측정, 05F 설명 코퍼스 반복 생성의 비중(08A [인용]: unit 임계 경로 `hint-explanation-baseline-tool` 약 42초).
4. 지도·계층 자동 검사는 1~2의 결과가 필요를 보일 때만(과도한 관리 도구 금지).
