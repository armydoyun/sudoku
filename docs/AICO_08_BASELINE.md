# AICO-08A 기준선 — 코어·시험 의존 실측과 분리 가치 판정

AICO-08([설계서](AICO_08_BLUEPRINT.md) §3 08A, 설계 PR #134)의 첫 세션 결과다. **제품 JS·CSS·HTML·빌드 로직은 바꾸지 않았다.** 추가한 것은 읽기 전용 개발 도구 `tools/candidate-compare.mjs`와 이 문서(및 색인·진행 기록 문서 3개, §10)뿐이다. 수치는 모두 아래 §2의 명령으로 다시 낼 수 있고, 직접 잰 값은 **[직접]**, 이전 문서에서 가져온 값은 **[인용]**으로 구분한다.

- 기준: `origin/main` `6fd8298`(= AICO-08 기준 SHA, PR #133 07C 병합 확인). **설계 PR #134는 이 세션 시점에 Draft·미병합**이라 설계서는 PR 브랜치(`docs/aico-08-blueprint`)에서 읽었다 — 위 설계서 링크는 #134가 병합돼야 열린다.
  - **후속 기록(2026-12-10)**: #134는 그 뒤 `35f76c5`로 병합됐고, 이 PR(#135) 브랜치에 `95ff993`로 통합했다(§11). 위 문장은 세션 당시의 기록으로 남긴다.
- 환경: Node v22.23.5 · TypeScript 5.6.3 · esbuild 0.24.2 · Linux x64 · 4 코어. 새 패키지 없음.

## 1. 결론

| 질문 | 판정 |
| --- | --- |
| 후보 투영 다섯 함수를 `game-candidates.js`로 옮기면 실제 의존이 줄어드는가 | **줄어든다, 단 소비처를 새 경로로 바꿀 때만.** `game.js`를 다시 내보내기만 하면 감소는 0이고 모든 진입점이 파일 1개씩 늘어난다(§4.2). 순수 소비처 3곳(`hint.js` 25→22파일, `play-board.js` 29→28, `static-board.js` 28→7)에서 줄고 혼합 소비처·진입점은 +1파일이다 |
| 동작 보존이 확인되는가 | 임시 이동판에서 unit 601/601·browser 198/198·lint·tsc·prettier·esbuild 대조 차이 0·설명 지문 1,418+7+24 같음·화면 지문 43개/덤프 86개 `diff -r` 0·`tools/candidate-compare.mjs` 지문 같음(§5) |
| 비용 | 새 파일 1개, 진입점 전이 +1파일(+8줄·+723 B), 배포본 +31 B(해시가 바뀐다), 타입 전용 순환 1개 추가(실행 순환 0), 문서 색인 갱신(§4.4) |
| 저장 codec 분리 | **기각 권고.** 의존 감소가 없고(`createGame`·`practiceStartNotes`를 되돌아 참조) 순환이나 대규모 이동 없이는 불가능하다(§6) |
| 테스트 helper | **변경 없음 권고.** 같은 이름·값처럼 보이는 것은 의미가 다르거나 고정 기준 fixture이고, 실제 반복 비용(`createGame` 재생성)은 CPU 약 11~17초이며 벽시계 임계 경로가 아니다(§7) |
| 08B | **조율자 결정 사항.** 이득은 구조 지표(전이 의존)로만 입증됐고 실제 AI 토큰은 측정하지 않았다(AICO-09). 진행한다면 §8.1의 최소 범위만 권한다. 승인 전 제품 변경은 시작하지 않았다 |

## 2. 측정 방법과 재현

분석기 `tools/module-graph.mjs`(07A, AST 기반)와 esbuild metafile 교차 확인을 그대로 재사용했다. 줄 수는 `wc -l`(개행 수), 바이트는 UTF-8이다. 전이 의존은 **정적 간선, 자기 제외**다(이 트리에서는 실행 간선 보기와 같다 — 동적 `import()`는 `bundle.js`에만 있다).

```bash
npm ci
node tools/module-graph.mjs --esbuild-check                       # 진입점 4개: esbuild 노드·간선과 분석기 차이 0건이어야 한다
node tools/module-graph.mjs --json | node -e 'const r=JSON.parse(require("fs").readFileSync(0,"utf8"));for(const v of ["static","runtime","all"])console.log(v,"순환",JSON.stringify(r.views[v].cyclic),"SCC",r.views[v].sccCount)'
# 한 파일의 전이 의존(자기 제외) — 파일 수 · 줄 · 바이트
f=js/core/hint.js; node tools/module-graph.mjs --deps $f | tail -n +2 | wc -l; node tools/module-graph.mjs --deps $f | tail -n +2 | xargs cat | wc -lc
# 한 파일을 직접 import하는 곳(심볼 포함)은 AST로: import/export-from 선언의 moduleSpecifier를 해석해 대상 경로와 비교(08A 임시 스크립트, 저장소에 두지 않음)
```

기준 트리 총계 **[직접]**: 제품 JS 116개 · 23,165줄 · 1,027,819 B, 간선 정적 445 · 실행 447 · 전체(타입 포함) 521, 실행 순환 0, esbuild 대조 차이 0(`main` 113·433, `hint-preview` 50·147, `generate` 31·87, `bundle` 115·437). 07C 보고(RESULT)와 같다. 배포본 `deploy/index.html` 469,390 B(`3929dda2c271faca`), Pages 469,446 B · sw `f0cdc3d1e3eb`, 한도 819,200 B.

## 3. `core/game.js`의 실제 의존과 소비처

### 3.1 파일과 의존 범위 **[직접]**

| 항목 | 값 |
| --- | --- |
| `game.js` 자체 | 946줄 · 41,321 B, 직접 실행 import 5개(`sudoku`·`generator`·`daily`·`logic/extended`·`logic/grid`) |
| `game.js` 전이 의존(자기 제외) | **24파일 · 3,008줄 · 125,654 B**(core 24: `generator`·`difficulty`·`rng`·`daily`·`logic/*` 18·`sudoku`) |
| 이 파일을 가져오는 곳 | 31개 파일이 간선을 가진다 — 실행 import 23(+ 한 파일에서 type 병행) · **타입 전용 8**(`attempt`·`generate-client`·`settings`·`play-clock`·`play-gesture`·`play-result`·`play-view`·`workers/tasks`) |
| `game.js` 안에서 쓰는 외부 심볼 | `CELLS`·`conflicts`·`isSolved`·`solve`(sudoku) · `generatePuzzle`(생성은 `createGame`만) · `isDailyKey` · `ALL_TECHNIQUE_BY_ID`(복원·연습 장면) · `createGrid`(후보 투영·연습 장면) |

core 54개 중 큰 파일은 `game.js` 41,321 B, `explanation/uniqueness.js` 19,188 B, `chains.js` 18,291 B, `glossary.js` 17,257 B, `sets.js` 16,694 B, `ledger.js` 14,936 B. 설명 계열 `explanation/*`는 05에서 검증된 책임 분리(각 5파일 전이)라 다시 나누지 않고, `glossary`·`course`·`practice-boards`는 데이터라 크기만으로 나누지 않는다. 그 밖의 core에서 "작은 투영만 쓰는 소비처가 큰 전이를 끌어오는" 같은 구조는 후보 투영 외에 이번 조사에서 찾지 못했다(아래 관측 제외).

### 3.2 후보 투영 다섯 함수의 실제 소비처 **[직접]**

| 함수 | `game.js` 내부 사용 | 제품 소비처(import) | 시험 |
| --- | --- | --- | --- |
| `noteDigits` | 없음(정의만 — 로컬 `bit` 사용) | `ui/play-board.js`·`ui/static-board.js`(**이 함수만**) · `ui/print.js`·`ui/game.js`(혼합) | candidates·game·play-input |
| `legalCandidates` | `setNotes`·`noteTargets`·`fillNotes`·`resetNotes` 4곳 + 다른 투영의 기본 인자 | **제품 외부 소비처 없음** | candidates·game·play-input |
| `displayedNotes` | `setNotes`·`noteTargets`·`clearCells` | `ui/game.js`(`shownNotes`)·`ui/print.js`(혼합) | candidates·game·play-board·play-controls |
| `logicalCandidates` | `applyHintStep` | `core/hint.js`(**이 함수만**) · `ui/play-hint.js`(혼합) | candidates·game·practice-gen |
| `noteRevision` | 없음 | `ui/game.js` 4곳(힌트 요청·적용 판 검사) | candidates·practice-gen |

- 투영은 `Game`의 `board`·`notes`·`noteDefined`·`practiceCandidates`와 `NoteView`(보이는 설정)만 읽는다. 정답(`solution`)·기록(`history`)·색은 보지 않는다. 외부 의존은 `createGrid`(`legalCandidates`)와 비트 연산(`noteDigits`의 `bit`) 둘뿐이다.
- 타입/런타임: 다섯 함수는 `Game`·`NoteView`(JSDoc typedef — `game.js` 소유)를 쓰고, 런타임으로 `game.js`의 다른 값을 읽는 것은 **없다**. 그래서 옮겨도 `game-candidates.js → game.js`는 JSDoc `import()` 타입 간선이고 실행 간선이 아니다.
- `game.js`의 로컬 `bit`와 `logic/grid.js`의 `bit`는 본문이 같다(`1 << (d - 1)`). 옮긴 파일은 기존 `grid.bit`를 쓴다 — 중복 구현을 새로 더하지 않았다. `game.js`의 나머지 비트 연산(`setNotes` 등)은 건드리지 않았다.

### 3.3 `game.js`의 책임 구역(줄 번호는 기준 `6fd8298`)

| 구역 | 줄 | 판정 |
| --- | --- | --- |
| 공개 타입·색·시드·`createGame` | 13~159 | 유지(타입 31개 파일이 경로로 참조) |
| 색칠·셀 검사 | 170~190 | 유지 |
| **후보 투영 다섯 함수** | 105~110 · 191~244 | **후보(§4)** |
| recorder·commit·메모/숫자/힌트 적용·Undo/Redo·체크포인트 | 247~588 | 유지 — 한 조작의 기록·배열 동일성·호출 순서가 밀접 |
| 읽기 질의(`isComplete`·`emptyCount`·`digitCells`·`errorCells` 등) | 590~660 | 유지 |
| 저장 codec(`serializeGame`·`normalizeView`·`normalizeRating`·`restoreGame`·`restoreDropped`) | 663~766 · 812~946 | 분석만(§6) |
| 연습 장면·`restartGame`·`outOfMistakes` | 768~809 | 유지 |

관측(범위 밖, 승인 없이 다루지 않음): `core/library.js`(`blankCount`·`emptyCount`)·`ui/library.js`(`emptyCount`)·`core/custom.js`·`app/links.js`·`ui/home.js`(`MAX_SEED`·`isSeed`)도 작은 질의·상수만 쓰면서 `game.js`의 24파일 전이를 끌어온다(`library.js` 25파일 · 3,954줄 · 166,975 B). 같은 종류의 이득이 이론상 있지만 이번 승인 범위는 후보 투영이고, 상수·질의 분리는 공개 경로·배럴 문제를 따로 낳으므로 **제안만 하고 시작하지 않는다**.

## 4. 임시 이동판 실험 **[직접]**

### 4.1 만드는 법(저장소 밖 임시 복사본, 기준 줄 번호 기준)

기준 트리를 `tar`로 복사(`.git`·`node_modules`·`deploy*` 제외)한 뒤 `node_modules`만 링크하고:

```bash
G=js/core/game.js; C=js/core/game-candidates.js
{ <머리 주석 2줄 + import { bit, createGrid } from "./logic/grid.js"; + Game·NoteView 타입 2줄>; sed -n 105,110p $G; echo; sed -n 191,244p $G; } > $C
sed -i -e '191,245d' -e '105,111d' $G      # 두 블록과 뒤 빈 줄 제거
sed -i '11a import { displayedNotes, legalCandidates, logicalCandidates } from "./game-candidates.js";\nexport { displayedNotes, legalCandidates, logicalCandidates, noteDigits, noteRevision } from "./game-candidates.js";' $G
# 순수 소비처 3곳(08B의 B2에 해당)
sed -i 's#import { logicalCandidates } from "./game.js";#import { logicalCandidates } from "./game-candidates.js";#' js/core/hint.js
sed -i 's#import { noteDigits } from "../core/game.js";#import { noteDigits } from "../core/game-candidates.js";#' js/ui/play-board.js js/ui/static-board.js
```

- 옮긴 두 블록은 **JSDoc·본문 모두 글자 그대로**다(기준 `game.js`에서 잘라낸 텍스트가 `game-candidates.js`에 그대로 들어 있고, 나머지 `game.js`는 "기준 − 두 블록 + import/export 2줄"과 같음을 문자열 비교로 확인). `bit` 한 곳만 같은 본문의 `grid.bit`로 풀린다.
- `game.js`의 `export` 43개는 이름·순서·`typeof`가 기준과 같고, 다섯 함수는 `game-candidates.js`와 **같은 함수 객체**(`===`)이며 `name`·`length`도 같다. `tsc`·`eslint .`·`prettier --check js tools tests css` 통과.

### 4.2 의존 감소 — 직접·전이(자기 제외, 정적)

`game.js` 하나만 다시 내보낸 경우(V0)와 순수 소비처까지 바꾼 경우(V1)를 나눠 쟀다.

| 대상 | 기준 | V0 다시 내보내기만 | V1 소비처 변경 | V1 − 기준 |
| --- | --- | --- | --- | --- |
| `game.js` 자체 | 946줄 · 41,321 B | 886줄 · 39,264 B | 같음 | **−60줄 · −2,057 B**(−6.3% · −5.0%) |
| `game-candidates.js` 자체 | — | 68줄 · 2,747 B | 같음 | 새 파일 |
| `game.js` 전이 | 24 · 3,008줄 · 125,654 B | 25 · 3,076 · 128,401 | 25 · 3,076 · 128,401 | **+1파일 +68줄 +2,747 B** |
| `core/hint.js` | 25 · 3,954 · 166,975 | 26 · 3,964 · 167,667 | **22 · 2,791 · 117,388** | **−3파일 −1,163줄 −49,587 B**(−29.4%·−29.7%) |
| `ui/play-board.js` | 29 · 4,318 · 183,163 | 30 · 4,328 · 183,855 | **28 · 3,289 · 138,111** | **−1파일 −1,029줄 −45,052 B**(−23.8%·−24.6%) |
| `ui/static-board.js` | 28 · 4,820 · 207,647 | 29 | **7 · 1,248 · 53,708** | **−21파일 −3,572줄 −153,939 B**(−75%·−74.1%) |
| `ui/print.js`(혼합) | 38 · 6,265 · 255,839 | 39 | 39 · 6,273 · 256,540 | +1파일 |
| `ui/play-hint.js`(혼합) | 31 · 5,270 · 213,604 | 32 | 32 · 5,278 · 214,305 | +1파일 |
| `ui/game.js`(혼합) | 78 · 14,239 · 652,765 | 79 | 79 · 14,247 · 653,477 | +1파일 |
| `main.js` | 112 · 21,875 · 975,320 | 113 | 113 · 21,883 · 976,043 | **+1파일 +8줄 +723 B** |
| `bundle.js` · `workers/generate.js` · `hint-preview/main.js` | 31 · 5,270 · 213,604 / 30 · 5,078 · 205,723 / 49 · 9,484 · 434,583 | +1 | 32 · 5,278 · 214,305 / 31 · 5,086 · 206,424 / 50 · 9,492 · 435,284 | 모두 **+1파일 +8줄 +701~723 B** |
| 제품 JS 총계 | 116 · 23,165줄 · 1,027,819 B | 117 | 117 · 23,173줄 · 1,028,542 B | +1파일 +8줄 +723 B |

- **다른 import가 감소 효과를 상쇄하는 경우**: `play-board.js`는 `puzzle-names.js`를 거쳐 `core/hint.js`(해법 이름)와 `daily.js`·`difficulty.js`를 직접 읽는다. 그래서 `game.js`와 `generator.js`만 빠지고 `logic/*` 18파일·`daily`·`difficulty`는 남는다(−1파일로 보이는 이유). `hint.js`는 자기가 직접 `logic/index`·`logic/extended`·`logic/grid`를 읽어 `logic/*`가 남고 `game`·`generator`·`daily`·`difficulty`가 빠진다. `static-board.js`는 이 하나로 `game.js` 전체를 끌어오던 경우라 감소가 가장 크다.
- 혼합 소비처(`ui/game.js`·`print.js`·`play-hint.js`)와 모든 진입점은 `game.js`를 여전히 읽으므로 **+1파일·+8줄·+723 B**(새 파일의 머리 주석·타입 줄·import)다. 진입점 기준 이득은 0이고, 이득은 "그 파일 하나를 열어 따라 읽는 범위"에만 있다.
- 간선: 정적 445→447, 실행 447→449, 전체 521→524(실행 +2: `game→game-candidates`·`game-candidates→grid`; 소비처 3곳은 대상만 바뀌어 0). esbuild 대조 차이 0(`main` 114·435, `hint-preview` 51·149, `generate` 32·89, `bundle` 116·439 — 노드·간선). 정적·실행 순환 0, 계층 위반 0(`game-candidates.js`는 core → core만).
- **타입 전용 순환 +1**: `game-candidates ⇄ game`(JSDoc `import("./game.js").Game`). 전체 보기 순환 구성 2→3(SCC 수 112로 같음, `logic` 두 개는 그대로). 실행 순환이 아니고 `module-contracts`의 "타입 전용 순환은 core 안에서만" 검사를 통과한다. 타입을 옮겨 없애지 않는다(공개 JSDoc 경로 `import("…/game.js").Game` 31개 파일 보존).

### 4.3 배포본 **[직접]**

| 항목 | 기준 | 이동판 | 차이 |
| --- | --- | --- | --- |
| `deploy/index.html` | 469,390 B `3929dda2c271faca` | 469,421 B `11a2e332b6149d52` | **+31 B**(해시 변경) |
| Pages `index.html` · sw | 469,446 B · `f0cdc3d1e3eb` | 469,477 B · `51e48b59d110` | +31 B · 서비스 워커 버전 변경 |
| 한도 | 819,200 B | — | 한도 안(여유 약 340 KiB) |

esbuild 번들을 minify 없이 만들어 정렬 비교하면 차이는 새 모듈 래퍼(`__esm`·`init_game_candidates`)와 그 초기화 호출, `bit2→bit` 변수 이름, 모듈 주석 경로뿐이다. 즉 해시·크기 변화의 원인은 모듈 경계 추가이고 함수 본문은 같다. 08B에서 배포본 해시가 달라지는 것은 예상된 결과다(설계서 B3).

### 4.4 문서 비용(08B가 하게 될 일)

`FEATURE_MAP`(선택·후보 행·힌트 행), `contracts/README.md`의 K2·K4 구현 경로, `OVERVIEW` core 표 — 현행 지도만 갱신하고 역사 기준선(AICO_07 등)·연구 자료는 바꾸지 않는다.

## 5. 동작 보존 기준선(A2)

### 5.1 계약·시험 지도

| 계약 | 후보 투영 이동이 건드리는 것 | 기존 시험(기준에서 통과) | 비고 |
| --- | --- | --- | --- |
| K2 후보 메모 | **직접**: 투영 다섯 함수 · `setNotes`·`noteTargets`·`fillNotes`·`resetNotes`·`clearCells`가 투영을 부름 | `unit/candidates` N01~N25 25개(숫자 아래 메모 N01·N05, 비운 칸 N07, 자동 정리 N10·N11, 자동 후보 N06·N09·N12, 채우기 N08·N13, 혼합 선택 N14, 연습 마스크 N22, Worker N23, revision N24, 모순 판 N25)+S03 3개 =28 · `unit/game` · `unit/play-board`(8)·`play-input`·`play-controls`·`play-tools` | 아래 5.2의 빈틈은 도구로 보강 |
| K4 힌트 | `core/hint.js`가 `logicalCandidates`를 새 경로로 읽는다 · `applyHintStep` | `unit/hint`·`unit/logic`·`unit/hint-explanation-equivalence`·N15~N17·N23 · `unit/practice-gen` | 설명 지문 1,418+24·참조 7·전문가 55는 §5.4 |
| K1 판·완료 | `game.js` 나머지는 같다 | `unit/game`·`ledger`·`completion`·`session`·`browser/cycle`·`storage` | |
| K3 Undo·체크포인트 | recorder·swap은 이동하지 않는다 | `unit/game`·`progress`·`compat-v3`·`play-view`·`play-tools`·`browser/progress` | |
| K5 저장 | `serializeGame`·`restoreGame`은 이동하지 않는다 | `unit/store`·`persistence`·`session`·`compat-v3`(fixture v3/v4·백업 v1)·`backup`·`browser/storage` | |
| K6 생성 | `generator`가 `hint.js`·`play-board.js` 전이에서 빠진다 | `unit/generator`(seed 1·4242·987654321 × 레벨)·`generate-client`·`generation`·`module-contracts`(Worker·fallback) | |
| K7 학습 | `practice.js`는 `game.js`를 그대로 쓴다 | `unit/practice`·`practice-gen`·`quiz`·`quiz-session`·`course`·`skills`·`browser/learning*` | |
| K8 기록·백업 | 이동 없음 | `unit/library`·`backup`·`collections`·`completion` | |
| K11 `mountGame`·`play-*` | `play-board`·`print`·`ui/game`의 import 경로(순수 소비처만 바뀜) | `unit/play-board`·`play-hint`·`play-controls`·`play-view*`·`browser/play-render`(86 DOM)·`play`·`layout` | |

### 5.2 기존 시험이 직접 묻지 않는 것과 보강 도구

`candidates` 시험은 후보 투영의 **결과**를 많이 묻지만, 다음은 어떤 시험도 직접 단언하지 않는다. 도구 `tools/candidate-compare.mjs`가 이 빈틈을 결정적으로 메운다(시험을 추가하지 않았다).

| 빈틈 | 도구의 확인 |
| --- | --- |
| 명시 `legal` 인자(`displayedNotes(g, view, legal)`·`logicalCandidates(g, legal)`) — 제품은 `game.js` 내부에서만 넘긴다 | `legalCandidates(g)`를 명시로 준 결과 = 기본 인자 결과, 판과 무관한 마스크를 준 결과의 지문, 인자 배열 불변 |
| 입력 불변 | 투영 호출 전후 `JSON.stringify(game)` 같음, 명시 `legal` 불변 |
| 반환 배열 별칭 | 매 호출 새 배열(`legalCandidates` 두 번이 `!==`), 반환이 `board`·`notes`·`noteDefined`·`puzzle`·`solution`·`practiceCandidates`·명시 `legal`과 같은 객체가 아님 |
| 반환 순서 | `noteDigits(0..511)` 전부의 지문 · `noteDigits(0b101) → [1,3]` |
| 보이는 설정 4조합 | `{}`·`{autoClear:false}`·`{autoCandidates:true}`·둘 다, 자동 정리 기본값 |
| revision | 조작열마다 `noteRevision` 지문, 색칠·숫자·메모에 따른 변화 |
| 연습 후보 마스크 | `createPractice`의 6개 해법(`naked-single`·`hidden-single`·`naked-pair`·`x-wing`·`xy-wing`·`forcing-net`)의 시작 마스크 지문과 전 조작열 |
| 함수 동일성(이동 후) | `game-candidates.js`가 있으면 다섯 함수 `game[name] === candidates[name]` |

입력은 고정이다: 레벨 5개(`intro`·`medium`·`hard`·`expert`·`master`, seed 4242 — 기존 generator·practice-gen 시험이 쓰는 seed) + 연습 6판 × 결정적 조작열(`fillNotes`·`place`·`toggleNote`·`clearCells(notesOnly)`·`resetNotes`·`unsetNotes`·`undo`·`redo`). 한 상태마다 `legal`·`shown`(4조합)·`logical`·`custom legal`·`digits`·`rev` 지문을 낸다(약 320줄). 판 생성 결과(`puzzle`·`solution`·`rating`)·`findHint`·`serializeGame` 왕복 지문도 같은 줄에 남겨 생성기와 힌트 소비처의 이동 영향을 본다. 모든 seed 조합을 더하지 않았다. 약 7초.

**검출력**(임시 이동판의 `game-candidates.js`에 한 가지씩 넣고 원복. 기존 시험 열은 해당 시험 파일 7개를 단독 실행한 결과 — 못 잡은 변이는 unit 전체로 다시 확인):

| 변이 | 도구 | 기존 시험(candidates·game·play-board·play-input·play-controls·hint·practice-gen) |
| --- | --- | --- |
| `noteDigits` 순서 뒤집기 | 지문 575줄 + 내부 FAIL | **잡음** — candidates·game·play-board |
| `legalCandidates`가 연습 마스크 무시 | 지문 162줄 | **못 잡음** — 선택 시험 7개뿐 아니라 unit 전체 601/601 통과. N22는 마스크 안쪽임을 단언하지만 그 fixture(`pointing`)의 시작 후보가 판에서 가능한 후보와 같아 마스크 유무를 가리지 못한다. 마스크가 실제로 더 좁은 연습(`naked-pair`·`xy-wing`·`forcing-net`)에서는 시작 판부터 `legalCandidates` 지문이 달라진다(`naked-single`·`x-wing` 등은 같음) |
| `displayedNotes` 자동 정리 반대 | 지문 576줄 | 잡음 — candidates·game |
| `logicalCandidates`가 작성 여부 무시 | 지문 70줄 | 잡음 — candidates·game·hint |
| `noteRevision`에서 `noteDefined` 빠짐 | 지문 584줄 | 잡음 — candidates(N24) |
| `legalCandidates`가 `board` 별칭 반환 | 지문 762줄 + 내부 FAIL 368 | 잡음 — candidates·game·play-board·play-input·hint·practice-gen |
| `displayedNotes`가 명시 `legal` 인자를 바꿈 | 지문 306줄 + 내부 FAIL 294 | 잡음 — candidates·hint |

### 5.3 기준/이동판 비교 절차(08B가 그대로 쓴다)

```bash
git worktree add ../base 6fd8298 && (cd ../base && npm ci)          # 기준(또는 기준 SHA를 가진 다른 복사본)
node tools/candidate-compare.mjs ../base  > base.txt                # 기준
node tools/candidate-compare.mjs .        > head.txt                # 이동판(HEAD)
diff base.txt head.txt                                              # 마지막 "game-candidates.js …" 한 줄만 달라야 한다
node tools/css-baseline.mjs --root ../base --browser --extra --dump /tmp/d-base > css-base.txt
node tools/css-baseline.mjs --root .        --browser --extra --dump /tmp/d-head > css-head.txt
diff css-base.txt css-head.txt; diff -r /tmp/d-base /tmp/d-head     # 43개 화면 지문 · 덤프 86개 — 앞은 `root:` 줄만, 뒤는 차이 없어야 한다
node tools/hint-explanation-baseline.mjs check                      # 1,418 사례 + 참조 7 + 민감도 24 — "기준과 같다"
```

### 5.4 이번 세션의 임시 이동판 비교 결과 **[직접]**

| 항목 | 결과 |
| --- | --- |
| `tools/candidate-compare.mjs` 기준 vs 이동판 | 출력 321줄 중 달라진 줄 1개(`game-candidates.js 없음/존재`), 내부 확인 모두 통과 |
| unit(`node --test "tests/unit/*.test.mjs"`) | 기준과 같은 **601/601**, 실패·취소·skip 0, 133.8초(레시피 복사본) |
| browser(`tests/browser/*.test.mjs`) | **198/198**, `^not ok` 0(첫 이동판 복사본; 레시피 복사본과는 `game.js`의 빈 줄 2개만 다르다 — `diff -B` 같음). 86 DOM 스냅숏(`play-render`) 포함 |
| 화면 지문 43개(`css-baseline --browser --extra`) | 출력 `diff` 없음, 원문 덤프 86개 `diff -r` 차이 0 |
| 설명 지문(`hint-explanation-baseline check`) | 두 트리 모두 사례 1,418 · 참조 7 · 민감도 24 · "기준과 같다"(전문가 55는 기준 지문 안에서 확인) |
| lint·tsc·prettier | 통과(두 트리) |
| esbuild 교차 | 차이 0 |

## 6. 저장 codec 분리 — 문서상 대안(구현 안 함)

범위: `serializeGame`·`normalizeView`·`normalizeRating`·`restoreGame`·`restoreDropped`와 비공개 보조(`VIEW_MODES`·`intIn`·`isDigit`·`isMask`·`isColor`·`techniqueCounts`·`definedFlags`) — 약 240줄(663~766 · 812~946).

**역참조(AST로 센 값)**: codec → `game.js` 로컬 `validCell`·`editable`·`ALL_NOTES`·`COLORS`·`MAX_SEED`·`bit`·**`createGame`**·**`practiceStartNotes`**, 외부 `solve`·`CELLS`. 반대로 codec 밖에서 codec을 쓰는 곳은 `paintCells`→`isColor` 하나(복원 쪽 `isMask`·`isDigit`은 codec끼리).

| 대안 | 평가 |
| --- | --- |
| A. `game-codec.js`가 `game.js`를 import하고 `game.js`가 다시 내보냄 | 정적 순환(`game ⇄ codec`) — 07C 계약(실행 순환 0)과 충돌 |
| B. codec이 `createGame`·`practiceStartNotes`를 인자로 받음 | 공개 시그니처 `restoreGame(raw, difficulties)` 변경 — 금지 |
| C. 공유 프리미티브(`validCell`·`editable`·`isColor`·`isMask`·`COLORS`·`ALL_NOTES`·`MAX_SEED`)를 leaf로 빼고 `createGame`·`practiceScene`도 leaf로 이동 | `createGame`은 `generator`를 끌어오므로 codec의 전이 의존은 줄지 않는다. 이동 대상이 codec보다 커진다 |
| D. `game.js`를 `game-core.js`로 바꾸고 `game.js`를 얇은 배럴로 | 공개 JSDoc 경로 `import("…/game.js")`·`Game` 타입 위치가 흔들리고 이동량이 가장 크다 |
| E. 유지 | **권고.** 이득은 파일 길이(−240줄)뿐이고 serialize의 별칭 계약(`history`·`future` 참조)·복원의 `createGame` 호출 순서·legacy v3/v4·손상 보고가 한 곳에 있는 편이 읽기 쉽다 |

실질 이득이 입증되지 않으므로 08B 범위에 넣지 않는다. 필요가 생기면 별도 설계·승인으로 다룬다.

JSDoc 타입 순환(`logic/index ⇄ advanced`, `step ⇄ forcing·sk-loop·basic`)은 그대로 둔다 — 실행 순환 0, 타입 위치를 옮겨 SCC 수만 줄이는 일은 하지 않는다.

## 7. 테스트 helper 조사(A3) **[직접]**

| 후보 | 실제 의미·비용 | 판정 |
| --- | --- | --- |
| `tests/helpers/puzzles.mjs`의 `randomPuzzle`(= `samplePuzzle` 재노출) | 같은 함수의 이름 둘. `hint-explanation-corpus`가 둘 다 import하고 사례 `origin` 글자에 `randomPuzzle(…)`가 들어간다. 합쳐도 줄어드는 비용이 없다 | 변경 없음 |
| `EASTER_MONSTER`(helper) / `ui/easter-egg.js`(제품) / `custom.test.mjs`(점 표기) | 세 값은 **다른 목적**이다: helper는 제품 상수와 독립된 정답 기준(`home.test`가 제품이 판에 올린 값을 대조), `custom.test`는 점 표기 입력 파싱. 같은 이름이라 합치면 시험의 독립성이 사라진다 | 합치지 않음 |
| `COVERAGE_SEEDS` 13개(`logic.test.mjs` 로컬 / `hint-explanation-corpus.mjs`) | 값은 같지만 코퍼스 쪽은 **고정 기준 fixture**(1,418사례 지문의 입력)이고 logic 쪽은 시험 입력이다. 한쪽을 바꿔도 다른 쪽이 따라가면 기준이 흔들린다. 본문 주석이 같음을 이미 밝힌다 | 합치지 않음 |
| 시험 파일별 로컬 준비(`candidates.setup`·`progress.fresh`·`play-input.fresh`·`compat-v3.state`·`candidates.snapshot` 등) | 이름은 비슷해도 입력(seed·레벨)·반환 모양·검사 대상이 다르다(`setup`은 이웃 빈칸 쌍 탐색, `state`는 문자열 요약, `snapshot`은 배열 사본) | 변경 없음 |
| `g.puzzle.flatMap((d, i) => (d ? [] : [i]))` | 단위+browser 38곳(그중 로컬 `empties` 정의 6). 같은 뜻의 한 줄 식. helper로 모으면 읽을 줄은 줄지만 import가 늘고 파일 38곳이 바뀐다 | 이익 입증 못 함 — 변경 없음 |
| `createGame(seed, level)` 반복 생성 | 아래 표 | 아래 판단 |

`createGame`은 호출마다 생성기를 다시 돌린다(캐시 없음). 같은 인자가 한 파일 안에서 반복되는 경우 **[직접, 유휴 상태 중앙값]**:

| 인자 | 1회 비용 | 반복 위치 |
| --- | --- | --- |
| `(4242, "medium")` | 약 930 ms | `play-board.test` 7회 · `play-controls.test` 7회(각 파일 약 6.7초 중 6.5초가 생성) · `hint` 2 · `play-hint-frames`·`play-hint`·`play-tools` 각 1 |
| `(4242, "hard")` | 약 500 ms | `candidates` 3 · `play-hint` 2 · `hint`·`play-hint-frames` 각 1 |
| `(5, "medium")` | 약 220 ms | `candidates.test`의 `setup()` 기본 인자 22회 + 직접 2회(단독 실행 10.8초 중 약 5초) |
| `(7, "easy")` | 약 25 ms | `game.test` 18회 등 27회 |

한 파일 안의 중복 생성을 한 번으로 줄이면 CPU는 약 11초(`play-board`·`play-controls` 각 약 5.6초)~약 17초(`candidates`·`hint` 포함) 준다 — 파일별 단독 실행 합 292초의 4~6%다. 그러나 (1) unit 전체 벽시계 133.8초의 임계 경로는 `hint-explanation-baseline-tool.test` 42.4초(05F 코퍼스 반복 생성 — **AICO-09 과제**)이고 위 파일들은 다른 코어에서 병렬로 돈다 — 벽시계 이득은 입증되지 않는다. (2) `createGame`은 `puzzle`·`solution`을 참조로 두므로 캐시를 쓰려면 매번 복사한 새 `Game`을 만들어야 하고(공유 가변 상태 금지), 시험의 독립 실행을 해칠 위험이 생긴다. 파일별 단독 실행 합 292초(unit 52개 파일), 상위: 42.4초(`hint-explanation-baseline-tool`) · 23.9초(`generator`) · 19.5초(`practice-gen`) · 16.4초(`hint-explanation-equivalence`) · 16.0초(`hint`) · 11.4초(`play-tools`) · 10.8초(`candidates`).

**08C 후보(조건부)**: 유일하게 이익이 보이는 것은 `play-board`·`play-controls` 두 파일의 `(4242, "medium")` 생성 공유이고, 구현한다면 `tests/helpers`에 "한 번 만든 퍼즐에서 `puzzle`·`solution`·`rating`을 **복사해** 새 `Game`을 돌려주는" 작은 함수 하나 정도다(결과는 `createGame`과 `deepEqual`이어야 한다). 이익이 CPU 11~17초이고 벽시계 근거가 없으므로 **기본 권고는 변경 없음**이다. 05F 코퍼스 반복 비용(`hint-explanation-baseline-tool`·`-equivalence`가 각자 1,418사례를 만든다)은 AICO-09로 남긴다. 시험 이름·기대값·seed·ID·단언은 바꾸지 않았다.

## 8. 선택·기각과 08B/08C 권장 범위

### 8.1 08B — 조율자 결정 필요

| 항목 | 권고 |
| --- | --- |
| 후보 투영 이동(B1) | **조건부 승인 권고.** 다섯 함수와 JSDoc을 `game-candidates.js`로, `game.js`는 import와 다섯 공개 재노출만 |
| 소비처 변경(B2) | **`hint.js`·`ui/play-board.js`·`ui/static-board.js` 세 곳만.** 혼합 소비처(`print`·`ui/game`·`play-hint`)와 시험은 기존 `game.js` 경로 유지. 재노출만 하고 소비처를 안 바꾸면 이득이 0이므로 B1만 단독 진행하지 않는다 |
| 이동 전 확인 | 이동하기 **전**에 같은 도구로 기준 지문을 저장하고(§5.3), 후보 투영의 별칭·입력 불변·명시 `legal` 단언을 작은 unit 시험으로 추가할지(+1 파일 · 약 1~2초가 되도록 `intro`/`easy`·연습 판만) 조율자가 정한다 |
| 문서 | FEATURE_MAP·K2/K4 구현 경로·OVERVIEW 갱신(§4.4). 역사 기준선은 변경 금지 |
| 기각 | 저장 codec 분리(§6), 타입 SCC 정리, `game.js` 잘게 쪼개기, 라이브러리·상수 소비처 분리(관측만) |

기각해도 합격이다. 이동 후 이득은 **구조 지표**(전이 의존)이며, 실제 AI 토큰·작업 시간 절감은 측정하지 못했다. 이득의 크기: 순수 소비처 세 곳의 전이 의존 25~75%·진입점 +1파일 비용 — 이 비율이 분리 비용(새 파일·문서 3곳·배포본 해시 변경)보다 크다고 보는지는 조율자 판단이다.

### 8.2 08C

시험 helper는 **변경 없음**이 기본이다(§7). 조율자가 CPU 11~17초 절감을 원할 때만 해당 파일의 생성 공유를 한다. 08C의 최종 비교는 이 문서의 §5.3 절차를 쓰고, 실제 AI 토큰은 AICO-09.

## 9. 미검증·남은 것

- **실제 AI 토큰·문맥 절감은 측정하지 않았다**(전이 의존 파일 수·줄·바이트는 따라 읽기 범위의 대리 지표). AICO-09.
- 임시 이동판의 browser는 첫 복사본(`game.js`에 빈 줄 2개 더)으로 한 번 돌렸고, 레시피로 다시 만든 복사본은 unit·css-baseline·설명 지문·lint·tsc·prettier·build까지 했다(`diff -B`로 두 복사본이 같음을 확인). 최종 비교는 08B가 실제 트리에서 다시 한다.
- 화면 지문 43개는 `css-baseline`의 출력과 덤프 비교이고, 15개 대화상자 36 덤프(07B)는 재현하지 않았다.
- 최종 HEAD의 CI와 Pages 배포는 GitHub가 권위다. 이 세션에서 Windows·다른 Node 버전은 쟀지 않았다.
- 05F 코퍼스 반복·UI-01 도구 정리·간헐 저장/퀴즈/reload·학습 안내 누출은 별도 과제다.
- 설계 PR #134가 병합되기 전에는 이 문서의 설계서 링크가 열리지 않고, ROADMAP의 AICO-08 행은 #134가 병합된 뒤 갱신된다(이 PR은 07C 병합 상태만 반영).
  - 후속: #134 병합(`35f76c5`) 뒤 설계서 링크가 열리고 ROADMAP AICO-08 행도 갱신했다(§11).

## 10. 이번 세션의 변경

| 파일 | 내용 |
| --- | --- |
| `tools/candidate-compare.mjs` | 후보 투영 동작 지문 도구(읽기 전용 · 약 7초 · 시험 아님) |
| `docs/AICO_08_BASELINE.md` | 이 문서 |
| `docs/work/CURRENT.md` · `docs/work/ROADMAP.md` | 08A 진행 기록 · 07C 병합 반영 |
| `docs/README.md` | 문서 색인에 이 문서 추가 |

제품 JS·CSS·HTML·빌드 로직·기존 시험·fixture는 바꾸지 않았다.

## 11. 후속 기록 — main 통합·CI 실패 조사(2026-12-10)

§1~§10의 실측 수치와 기준 SHA(`6fd8298`)는 바꾸지 않았다. 이 절은 그 뒤에 일어난 일만 적는다.

### 11.1 통합

- 설계 PR #134 병합 완료(`35f76c5`, AICO-08 설계서·디자인 시스템 독립 정책 — `AGENTS`·`DESIGN_SYSTEM`·`README`·UI 설계서).
- 조율자가 `bfb0a8f`에서 ROADMAP을 #134와 같은 내용으로 맞췄고, 이 브랜치에 `origin/main`을 병합했다(`95ff993`, 일반 병합 — 충돌 없음·강제 push 없음).
- `6fd8298..95ff993`의 변경은 문서 9개와 `tools/candidate-compare.mjs`뿐이다. 제품 JS·CSS·HTML·빌드·시험·`package*.json`은 같다(`git diff` 0). 시험이 쓰는 한 파일 배포본도 기준과 바이트가 같다(469,390 B, sha256 `3929dda2…`).

### 11.2 CI 실패 — 기존 제품의 다중 탭 경쟁 상태(08A 변경과 인과 없음)

- 실패: run [48447129837](https://github.com/armydoyun/sudoku/actions/runs/48447129837) · job 148813615553 · `bfb0a8f` · browser 197/198. `tests/browser/storage.test.mjs:199` "같은 마지막 수를 동시에 완료하거나 오래된 탭에서 완료해도 한 번만 기록한다", 238행 `이미 기록한 판` 개수 기대 1·실제 0. 같은 시험·같은 단언의 간헐 실패가 이미 기록돼 있다([AICO_04_RESULT §9](AICO_04_RESULT.md) "두 탭 저장 잠금 경쟁, 기준 코드도 8병렬 중 1회 실패", [UX_SESSION_HANDOFF](UX_SESSION_HANDOFF.md) "기대 1, 실제 0"). 이번에 원인을 확인했다.
- **시험 관찰 시점 문제가 아니다.** `play-result.js` `showWin`이 `#result-note`를 채운 뒤에 같은 동기 구간에서 `game.js` `finish`가 `resultCard.hidden = false`를 한다. 카드가 보이면 글은 이미 최종이다.
- **원인**: Web Locks는 두 탭의 완료 전환을 차례로 실행시키지만(잠금 구간이 겹치지 않음), 뒤 탭의 `localStorage`가 앞 탭이 잠금 안에서 쓴 값을 아직 받지 못한 상태에서 잠금을 얻을 수 있다. 그러면 두 탭이 같은 옛 상태(`sudoku.attempts` 없음·`sudoku.rev` n=1)로 `planFinish`를 세워 둘 다 `duplicate:false`로 커밋한다(둘 다 `rev` n=2를 쓴다). 두 탭 모두 "첫 기록"을 보이고 "이미 기록한 판"은 0개가 된다. 같은 옛 상태에서 같은 값을 계산하므로 이 장면에서는 `wins`·`attempts`가 1로 남아 앞의 단언들은 통과한다.
- 증거(진단은 저장소 밖 시험 복사본에서 페이지 안 `navigator.locks.request`·`Storage.setItem`을 감싸 기록만 했다. 제품·시험 파일은 바꾸지 않았다): 실패 4회 모두 두 탭이 `dup:false`·`rev` n=2를 썼다. 실패 3회의 절대 시각 기록에서 뒤 탭의 잠금 시작은 앞 탭의 잠금 끝 **0.6·3.0·4.4 ms 뒤**였고, 그 순간 뒤 탭은 `attempts=null`·`rev` n=1을 읽었다. 통과한 2회에서는 잠금 시작 때는 옛 값이었다가 계획 중에 `attempts`만 먼저 도착해(`rev`는 아직 n=1) `dup:true`가 됐다 — 키 단위로 늦게 도착한다.
- 재현(로컬 컨테이너 · Linux · 4 vCPU · Node v22.23.5 · Playwright Chromium 1243 · 병렬 부하):

| 대상 | 조건 | 실패/실행 |
| --- | --- | --- |
| 이 브랜치 `95ff993`(원래 시험) | 단독 1회 | 0/1 |
| 이 브랜치 `95ff993`(원래 시험) | 8병렬 × 4회 | 2/32 |
| 기준 `6fd8298`(원래 시험) | 8병렬 × 4회 | 0/32 |
| `95ff993` · `6fd8298` 번갈아(원래 시험) | 회마다 4+4 병렬 × 12회 | 4/48 · 1/48 |
| 진단 복사본(`95ff993` 제품) | 8병렬 × 24회 | 4/192 |

  합계 원래 시험 HEAD 6/80 · 기준 1/80. 제품·시험·배포본이 바이트 단위로 같으므로 비율 차이는 부하 잡음으로 본다(표본이 작아 비율 비교는 하지 않는다). 최신 `main`(`35f76c5`)은 기준과 제품·시험이 같아(차이는 문서뿐) 따로 돌리지 않았다. CI: `bfb0a8f` 실패 1회, 같은 내용의 `95ff993`은 [48448553560](https://github.com/armydoyun/sudoku/actions/runs/48448553560) 통과 — 통과는 해결의 근거가 아니다.
- **영향**: 서로 다른 탭의 저장 전환이 몇 ms(부하 시 더 길게) 안에 이어지면 뒤 전환이 앞 전환의 쓰기를 보지 못하고 덮어쓸 수 있다(완료 중복 판정 누락·기록/이력/보관함 갱신 손실·같은 `rev` 번호 두 번). 완료만이 아니라 `store.transaction`을 쓰는 모든 다중 탭 쓰기의 전제("잠금 안에서 저장소의 지금 값")가 Chromium에서 엄밀히 성립하지 않는다. 사람이 두 탭에서 같은 판을 수 ms 안에 끝내는 일은 드물어 실사용 빈도는 낮다고 보지만 측정하지 않았다.
- **처리**: 08A 승인 범위 밖의 제품 결함이므로 제품·시험을 고치지 않았다. 시험은 이 결함을 정확히 잡고 있으므로 완화·재시도·skip하지 않는다. 조율자 결정이 필요하다.
- **최소 수정안(구현하지 않음, 조율자 검토용)**: 잠금 순서와 같은 순서로 보이는 값이 필요하다. 프로세스 사이에서 일관된 저장소(IndexedDB)에 마지막 커밋 revision만 잠금 안에서 함께 기록하고(쓰기 완료를 기다린 뒤 잠금 해제), 다음 잠금 보유자는 계획 전에 그 값과 `localStorage`의 `sudoku.rev`를 비교해 뒤처졌으면 `storage` 이벤트로 따라잡을 때까지 기다리거나(상한을 넘으면 기존 "failed" → 다시 저장 경로) 전환을 미룬다. 범위는 `js/app/store.js` `transaction` 하나와 그 단위·브라우저 시험이다. 고정 지연(sleep)은 해결이 아니다. 별도 설계·승인 과제(예: UI-06 저장 안정화 또는 독립 저장 과제)로 다루기를 권한다.

- 통합 뒤 로컬 전체 실행(`93534e5`): unit 601/601, browser 197/198 — 다른 시험 `hint-scene.test.mjs:953`이 `page.reload()` 뒤 `#continue-game` 30초 대기 초과로 1회 실패했고, 같은 시험만 HEAD·기준 각 12회(병렬)에서는 재현되지 않았다(기존 reload 계열 간헐 실패로 기록, 원인 미확정). 같은 HEAD의 CI [48450191792](https://github.com/armydoyun/sudoku/actions/runs/48450191792)는 전부 통과.

### 11.3 조율자 결정(08B·08C 범위)

- 08B: 후보 투영 다섯 함수의 `game-candidates.js` 이동과 순수 소비처 세 곳(`hint.js`·`ui/play-board.js`·`ui/static-board.js`)의 import 변경**만** 승인. 연습 후보 마스크 무시 변이를 잡는 시험과 배열 참조·별칭 회귀 시험은 08B에서 추가한다. **아직 착수하지 않았다.**
- 기각: 저장 codec 분리, 추가 상수·질의 분리, 타입 SCC 정리, 테스트 helper 공용화, 퍼즐 캐싱.
- 08C: 통합 검증과 최종 보고에 집중한다.
