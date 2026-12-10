# AICO-08 — 선택적 코어 구조 및 테스트 문맥 개선

상태: PROPOSED. 기준 main `6fd829826cd8c1a589b133bb173a5397c97f9305` (PR #133 병합, AICO-07 종료). 설계 PR은 문서만 변경한다. UI-01·02 완료, UI-03~06 대기.

## 1. 목적과 비목표

작은 기능 변경에서 불필요하게 읽는 코어·테스트 문맥을 줄인다. 파일 수·길이·타입 SCC 감소는 목표가 아니다. 실제 응집·소비처·전이 의존·검증 비용을 근거로 가치가 있는 것만 이동한다. 08A에서 이득을 입증하지 못하면 해당 분리는 하지 않고 근거를 기록한다. 연구 중단 및 베타 기본 OFF 유지. 해법·풀이 순서·난수 소비·생성·난이도·증명·저장·UI 변경, 성능을 위한 알고리즘 변경, 프레임워크·신규 의존성·범용 추상화 금지. 07C 실행 의존 계약, 공개 API/JSDoc 경로, 객체·함수 동일성, 기존 K1~K11 및 fixture·시험을 보존한다. 09의 실제 AI 토큰 측정과 05F 반복 코퍼스 실행 비용 개선을 선취하지 않는다.

### 디자인 정책 결정(사용자 승인)
Sudoku는 tetri-sharp에서 물려받은 블록 기반 디자인 언어를 독립적으로 발전시킨다. 다른 저장소와 외형·파일 구조·토큰·컴포넌트의 호환 의무는 없다. 현재 컨트롤 일관성·접근성·상태 안정성 및 기존 검사는 유지한다. 새 표현이 필요한 경우 기존 조합으로 부족한 근거·접근성·상태 계약을 제안하고 Sudoku 자체 디자인 시스템 및 검사를 같은 UI 작업에서 갱신할 수 있다. 기존 패턴 재사용 우선; 단일 화면 전용 조합은 로컬 유지, 공용화는 실수요에 따른다. 이 설계 PR에서 AGENTS/DESIGN_SYSTEM/README/UI 설계서의 현행 정책만 갱신한다. 제품 CSS·JS·HTML 및 tetri-sharp 저장소는 수정하지 않는다. 과거 기록은 역사 자료로 유지한다. AICO-08은 UI 개편 착수 허가가 아니다.

## 2. 기준 조사와 후보

기준 tree의 core 54개. 가장 큰 제품 core 파일 game.js 946줄/41,321 B. 다음은 explanation/uniqueness.js 19,188 B, chains.js 18,291 B, glossary.js 17,257 B, sets.js 16,694 B, ledger.js 352줄/14,936 B. 설명 계열은 AICO-05에서 검증된 책임 분리이므로 재분할하지 않는다. glossary/course/practice-boards의 데이터는 크기만으로 분리하지 않는다. logic/index 139줄, advanced 41줄, step 127줄, forcing 153줄, sk-loop 82줄, generator 151줄. 현재 해법별 구조는 이미 작고 응집되어 있다.

game.js의 실제 책임:
- 13~91: Difficulty/Rating/NoteView/Game/PlayView 등 공개 타입. 93~159: 색·시드·메모 비트·판 생성. createGame은 생성 결과가 없을 때 generator를 호출하고 puzzle/solution 참조를 유지하며 board만 복사한다.
- 170~244: 색칠, validCell/editable/blankCell, legalCandidates/displayedNotes/logicalCandidates/noteRevision. 후보 투영은 판/의도/작성 여부/연습 후보를 읽으며 정답을 보지 않는다. hint.js는 logicalCandidates만, ui/play-board.js는 noteDigits만 game에서 가져온다. noteDigits만 읽어도 현재 generator와 전체 해법 계열의 전이 의존이 생긴다.
- 247~588: recorder/commit, place/메모/지우기/힌트 적용, Undo/Redo/체크포인트. 한 조작의 기록/배열·객체 동일성/호출 순서가 밀접하므로 쪼개지 않는다.
- 590~655: 읽기 질의. 663~759: serializeGame, normalizeView, normalizeRating 및 검증 함수. 768~809: practiceScene/practiceStartNotes/restartGame/outOfMistakes. 823~946: restoreGame/restoreDropped(legacy v3/v4, 손상 부분 보고).
- 저장 codec은 실제로 응집된 책임이지만 restoreGame이 createGame, practiceStartNotes, editable/validCell/isColor/isMask 등을 사용한다. serializeGame은 history/future 참조를 그대로 돌려주는 등 별칭 계약이 있다. 이를 game에서 re-export하면서 codec이 game을 import하면 순환이 생긴다. 큰 분리·새 context·복제 없이는 안전한 분리가 어렵다면 유지한다. 이번 기본 구현 범위에 포함하지 않는다. 08A에서 구체 대안을 보고하고 조율자 승인 후에만 별도 세션으로 진행.
- logic/index↔advanced, step↔forcing/sk-loop/basic 계열의 두 SCC는 JSDoc 전용이다. 실행 순환 0. 타입만 이동해 SCC 수를 줄이는 작업은 하지 않는다. 실제로 타입을 찾는 작업의 문제가 입증되면 별도 제안(기존 타입 import 경로 유지).
- game.js와 grid.js의 bit 본문은 동일하다. 이동 때문에 중복 구현을 새로 추가하지 않는다. 공유할 필요가 있는 경우 기존 grid.bit을 사용하되 기존 game의 비트 연산을 일괄 정리하지 않는다.

기준 수치(07C 보고, 08A 재확인): JS 116개/23,165줄/1,027,819B, 정적 445·실행 447 간선, 실행 순환 0, 단일 HTML 469,390B, Pages 469,446B, SW f0cdc3d1e3eb, unit 601/browser 198. 모든 측정은 같은 환경·도구로 기준/HEAD 비교.

## 3. 세션(각 독립 PR)

공통: 최신 main·선행 PR 병합·AGENTS 확인. 첫 변경 commit/push→Draft PR→정식 시험. 동일 PR, CP마다 CURRENT 갱신·commit/push. 최종 HEAD 필수 CI 성공 후 Draft 해제, 자동 머지 금지. 동일 HEAD의 성공 시험을 이유 없이 반복하지 않는다.

### 08A — 코어·시험 기준선 및 분리 가치 판정 (Sonnet High)

A1. 현재 module-graph 및 esbuild 대조를 재사용해 core/game.js 및 주요 소비처의 직접·전이 범위(자기 제외 파일 수/줄/UTF-8 bytes), API별 사용 심볼과 유형(런타임/타입), 함수 경계와 실제 공유 helper를 조사. game.js 전체를 임의로 잘게 나누지 않는다. 후보 투영 모듈의 예상 의존 감소를 실제 임시 복사본으로 검증하고 기존 game API re-export와 순환 0을 확인. 저장 codec은 필요한 leaf/이동 범위와 역참조 비용을 비교하는 문서상 대안만; 승인 전 구현 금지. 다른 코어는 실익 없으면 유지.
A2. K1~K8 및 K11의 baseline. 기존 candidates(N01~N25), game, progress, compat-v3, storage-v3/v4, backup, session, hint, logic, generator, practice/quiz, Worker 시험을 대조한다. baseline 43 화면/86 DOM/1,418+24 설명·참조 7·전문가 55 보존. 후보 투영의 명시 메모·비운 메모·숫자 아래 메모·자동 정리/후보 옵션·연습 마스크·legal 인자·입력 불변·순서/별칭·revision 계약을 작은 결정적 추가 비교로 확보. 실제 동일 환경에서 기준/임시 이동판을 비교할 재현 방법을 기록. 생성 결과 고정 비교는 기존 seed/level 시험을 재사용해 대표 난이도·master 및 연습/퀴즈 결과에 적용; 모든 seed 조합 추가 금지.
A3. 테스트 helper 조사: tests/helpers/puzzles.mjs의 samplePuzzle 재노출과 EASTER_MONSTER, candidates/game/progress/compat-v3의 준비 코드, logic.test와 hint-explanation-corpus의 COVERAGE_SEEDS 등 중복의 실제 의미·호출 수·실행 비용 조사. 같은 이름/값이라고 의미를 합치지 않는다. 동일 입력/같은 목적/독립 실행·실패 격리가 증명된 작은 helper만 08C 후보. 특히 05F baseline-tool의 병렬 child corpus 재생성은 09 비용 측정 대상으로 유지. 기존 기준 fixture/seed/ID/테스트 이름/단언 변경 금지. 테스트 분리 자체가 목적 아님.
A4. docs/AICO_08_BASELINE.md에 실측·재현 명령·계약/검증 지도·승인 후보/기각 이유·08B/C 범위·미검증을 기록. 제품 JS/CSS/HTML/build 수정 금지. 07C 병합 상태는 ROADMAP에 반영. 08B는 조율자가 보고를 검토한 후에만 진행.

### 08B — 후보 투영 경계의 선택적 이동 (Sonnet High, 승인 후)

B1. 기본 후보: `js/core/game-candidates.js`에 noteDigits, legalCandidates, displayedNotes, logicalCandidates, noteRevision 다섯 함수와 의미 있는 JSDoc을 그대로 이동. Game/NoteView 타입은 기존 game.js에서 JSDoc import(실행 간선 아님). noteDigits의 bit는 같은 기존 grid.bit을 사용 가능; 다른 몸체·기본 인자·배열 순서·반환 의미 변경 금지. game.js는 내부 사용에 필요한 함수 import 및 다섯 공개 export 재노출, 동일 함수 객체 보존. 사용하지 않는 import만 제거. 후보 조작(setNotes/clearCells/applyHintStep/fillNotes 등), recorder/commit/swap, practiceScene, 생성/저장/복원은 기존 game에 둔다.
B2. 08A가 확인한 후보 투영만 쓰는 실제 런타임 소비처(hint.js의 logicalCandidates, play-board.js의 noteDigits, 기타 확인된 소비처)는 새 경로로 직접 import해 전이 이득을 실현. 혼합 소비처는 기존 game 경로 유지 우선. 모든 기존 public game 경로/API/JSDoc 타입은 보존. 새로운 실행 순환·계층 위반 0. game-candidates에서 game을 실행 import하지 않는다. 코어 내 타입 SCC 추가가 생기면 이유와 실제 실행 그래프를 구분. 새 모듈은 호출마다 추가 캐싱·복제·state/context를 도입하지 않는다. 08A 실험에서 이득이 없다면 이동하지 말고 보고.
B3. 원문 비교(이동/타입 import/bit 사용 외 동일), 동일 함수 객체(re-export), 기준/HEAD 대표 후보 반환·입력·alias·Game 조작/Undo/Redo/저장 v3/v4·연습·힌트·생성·Worker 결과 비교. 기존 explanation 1,418+24 등 fixture, 86 DOM, 43 화면·CSS/HTML, 단일 HTML/Pages/PWA 및 800 KiB 보존. 배포본 해시가 달라지면 실제 모듈 초기화/크기 원인 기록. graph 측정 및 esbuild 대조, 관련 전체 시험/최종 CI. FEATURE_MAP/K2/K4/OVERVIEW 실제 경로 갱신. 다른 game 책임·logic 타입 재설계 금지.

### 08C — 검증 문맥 선택적 개선 및 최종 평가 (Sonnet High 또는 Opus High)

C1. 08A 승인된 작은 시험 helper만 적용. 예를 들어 동일한 fixture 읽기 또는 같은 목적의 결정적 준비가 반복되고, 실제 의미와 독립 상태가 일치하는 경우에만 기존 helper에 합치거나 작은 전용 helper를 추가. shared mutable Game/배열·캐시·공용 RNG 상태 금지. 각 시험의 seed/level/준비 순서·fresh 객체·실패 경로·단언·이름·기존 fixture 및 테스트 수 유지. 이익이 확인되지 않으면 변경 없음으로 종료 가능. 비교 fixture나 별도 측정 도구를 대형 프레임워크로 만들지 않는다. 05F 비용 및 UI-01 도구, 간헐 저장/퀴즈/reload·학습 안내 누출은 별도 과제.
C2. 기준 실제 워크트리와 최종 비교. 모듈 graph/계층/직접·전이 파일 및 bytes, 공개 API/함수 동일성·정확한 원문 변경, 후보·저장·연습·생성·설명·UI/Worker 결과, 테스트 선언/기대값/비용·배포본. 기존 full CI. 반복 준비 비용 감소는 동일 환경의 반복 측정(동시 실행·wall/CPU 구분); 통계 근거 없으면 향상 단정 금지. 실제 AI 토큰은 09.
C3. docs/AICO_08_RESULT.md: 기준/최종 수치, 선택·기각 이유, 실측/인용/미검증, 실제 문맥 추정과 한계, 파일별 변경, 시험·빌드·검출력, 09 인계. README/docs/README/FEATURE_MAP/OVERVIEW/계약 색인/ROADMAP/CURRENT 정합성. UI-03~06과 09 자동 착수 금지. 역사 기준선·연구 자료 변경 금지.

## 4. 공통 완료 조건

동작 보존이 최우선. 신규 제품 실행 의존성·순환·계층 위반·미해결 0, 기존 module-contracts 및 design-rules를 약화하지 않는다. 기존 public runtime/type export 경로·함수 동일성·Game 객체/배열 참조 및 저장 JSON 키·값·순서/legacy·손상 의미 보존. 기존 모든 시험/기대값/timeout/retry/skip/허용 목록 유지. lint/typecheck/format:check/unit/browser/build/build:pages 및 최종 HEAD all checks pass. 같은 환경에서 실제 baseline과 비교하고 미검증 항목을 명시. 800 KiB 한도, 오프라인 및 Worker 경로 유지. 결과가 분리 비용보다 작으면 현행 구조 유지가 합격이다. 08A/B/C의 실제 작업량은 승인된 범위에 따라 줄일 수 있다.
