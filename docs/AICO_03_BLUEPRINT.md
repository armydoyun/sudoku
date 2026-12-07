# AICO-03 — main.js 책임 및 상태 소유권 개선

상태: PROPOSED. 기준 main: `a339e402bb733a5f4c73cd350fed7299acc7d56e` (PR #104 병합). UI-01·02 완료, UI-03 대기. 실제 착수 시 최신 main, 열린 PR, 적용 규칙 확인. AICO-01의 문맥 관리, AICO-02의 기능별 시험 체계를 사용한다.

## 1. 목표와 제약

`main.js`를 기능 구현의 집합에서 브라우저 앱의 조립·연결 지점으로 개선한다. 특정 기능을 바꿀 때 관계없는 상태와 로직을 읽지 않아도 되는 구조가 목표다. 파일 길이 자체는 성공 조건이 아니다. 동작·데이터·UI를 변경하지 않는 리팩토링이며, 작은 검증 가능한 단위로 진행한다.

- 순수 바닐라 ES 모듈, 단일 HTML 및 Pages 배포, 기존 오프라인 정책, UI 디자인 시스템을 유지한다. 외부 의존성, 새 프레임워크, 전역 상태 관리자, 이벤트 버스, 서비스 로케이터, 거대한 공유 context 금지.
- `js/app/store.js`, `storage.js`, `core/game.js`, `core/ledger.js`의 기존 계약이 우선이다. 저장 키·포맷·직렬화 버전·시도 ID·해법/생성기·기록 정책은 변경하지 않는다. `js/ui/game.js`의 내부 책임 재설계는 AICO-04, UI 레이아웃 개편은 UI-03~06/AICO-06. 제품 CSS/HTML 변경 금지.
- 모듈 간 import는 단방향. app이 UI 표시 함수·DOM을 필요로 하면 조립 지점에서 필요한 콜백을 전달하거나 UI 모듈로 분리한다. core가 app/UI를 import하지 않는다. main을 다른 모듈에서 import하지 않는다.
- 일반적인 콜백, 명시적인 값, 좁은 도메인 메서드를 사용한다. 모든 main 변수를 묶은 객체를 넘기거나 각 변수의 get/set을 노출하여 사실상 공유 전역으로 만드는 것은 실패다. 기존 store를 감싸는 중복 저장 엔진을 만들지 않는다.
- 기존 시험의 단언, fixture, 환경, 수를 보존한다. 새 계약에 대한 작고 목적 있는 테스트 추가는 허용한다. 회귀가 나오면 현재 체크포인트에서 해결하고 설계 변경 또는 기존 결함 발견은 보고한다. 타임아웃·retry·skip·허용 목록 변경으로 숨기지 않는다.

## 2. 현재 코드 근거와 위험 지도

기준 main의 `js/main.js`는 1846줄(마지막 개행 제외). 아래 위치는 이 기준 SHA의 근사 진입점이며 이후에는 심볼로 찾는다.

| 구간/심볼 | 현재 책임 | 주요 결합 |
| --- | --- | --- |
| 87~199: store, protect, loadKept, readIn, restoreStored, parseLibrary | 초기 저널 복구, 원문 보존, 현재/보관함 해석 | store, attempts, saved/library, notice |
| 210~304: practiceKey, tutorialKey, originOf, practiced, slotKey, slotValue, keepSlotText, markPracticed | 연습·튜토리얼 칸 계약 및 학습 출처 | store, Game 객체 동일성, TUTORIAL |
| 308~357: pendingPractice, storedAttempts, discarded, winEpoch, leaving, persistGame, saveSlot | 저장 시도와 재시도 | 활성 판·대기 판·generation·완료 |
| 359~469: mountHome, mountGame | UI 콜백 연결, 결과 모델, 다음 행동 | 저장, 학습, 기록, generation |
| 543~831: generation, making, enterPlay, generateAndPlay, makePuzzle, switchToNew, play, startPractice/Lesson, exitToMenu | Worker 취소·화면 전환·판 진입 | 저장 전환, 학습 출처, 현재 UI |
| 835~980: 공유·인쇄·incoming·openLink·confirmChange | URL/sessionStorage 및 화면 선택 | 저장된 판, 편집 중, 알림 |
| 981~1098: findSaved, activatePuzzle, activatePractice | 현재/보관/연습 칸의 원자적 전환 | 읽기 guard, token, 저장 실패, 미저장 값 |
| 1100~1214: scoreWin, planFinish, pendingFinishes, finishGame | 중복 집계 방지, 기록·학습·진행 삭제, 실패 후 재시도 | store, slot, attempts, winEpoch, 기록/코스/skills |
| 1216~1403: deleteSaved, restartPuzzle/Practice, failedAttempt, archive/discard, favorite/history/pin | 시도 수명·기록·보관 관리 | store, saved/library, discarded, winEpoch |
| 1478~1636: settings, 학습 창, quiz, calendar, checkDay | UI와 설정·학습·일일 날짜 연결 | course/skills/quiz, generation, 기록 |
| 1640~1755: exportBackup, reloadApp, takeOver, readOtherTabs, syncOtherTabs | 미저장 값·완료 재생, 충돌, 다른 탭 최신 상태 | 거의 모든 저장 상태와 UI |
| 1761~1846: history guard, popstate, 시계 hold, 초기 링크·SW | 브라우저 생명주기/탐색 | game, menu, dialog, 초기화 순서 |

핵심: `planFinish`는 단순 순수 함수가 아니다. preserve=true일 때 원문 격리/보존 경로를 호출하고, slot/attempt/outcome/날짜에 의존한다. backup overlay의 preserve=false 재생도 같은 알고리즘을 사용한다. `activatePuzzle/Practice`, `finishGame`, `readOtherTabs`는 서로의 상태와 store의 재시도/guard를 공유한다. 무리하게 독립 controller로 찢지 않는다.

## 3. 목표 책임 경계 (권장, 실제 검증에 따라 조정)

| 책임 | 권장 위치 | 공개 계약의 방향 |
| --- | --- | --- |
| 브라우저 뒤로가기·관리 창 hold·인쇄 이벤트 | `js/ui/browser-lifecycle.js` | 명시적 install, game.back/hold/release, showMenu 같은 좁은 콜백 |
| 저장 읽기·격리·정규화·보관 codec | `js/app/persistence.js` | store와 원문 보존 알림을 인자로 받는 작은 정책 함수/factory. UI import 없음 |
| 연습/튜토리얼 칸·출처·연습 완료 표시 | `js/app/practice-slots.js` | originOf의 소유자, slotKey/slotValue/lessonOf 및 명시적 출처 조회/기록, 보존·표시 함수 |
| 완료 전환의 writes 계획 | `js/app/completion.js` | read와 필요한 정책/판 정보/시각을 명시적으로 받아 동일한 결과. 저장 실행·화면 제어 금지 |
| 판 저장·생명주기 및 동기화 | `js/app/session.js` 또는 응집된 소수 모듈 | 저장 projection과 대기 상태의 단일 소유자, 작업 중심 메서드. UI 호출은 main에서 조율 |
| 생성 취소·세션 이동의 조립 | `js/app/generation.js`(필요 시), main/UI | token/AbortController의 단일 소유권. 화면 표시/기능 연결은 main |
| 화면/학습 흐름·공유 | main 및 필요한 UI/app 모듈 | 현재 실제 소비처로 제한. 단순한 UI 연결을 과도하게 모듈화하지 않는다 |

경로/이름은 권장이다. 최소 변경으로 더 적절한 경계를 제시하면 근거를 보고한다. 기존 `js/app/links.js`, `backup.js`, `generate-client.js`, `attempt.js`를 우선 재사용한다. app에서 필요한 난이도 목록은 `core/difficulty.js` LEVELS가 `ui/puzzle-names.js` DIFFICULTY_ORDER와 같은 원천인지 확인하고 사용한다.

### 소유권 계약

- store: 기존 createStore 한 인스턴스, journal, seen, pending, lock, conflict의 권위. 저수준 동작 유지.
- 세션: saved/library/pendingPractice/storedAttempts/discarded/leaving/pendingFinishes 및 winEpoch를 비롯해 저장 전환에서 함께 일관성을 유지해야 하는 상태. 기록·코스·skills/settings/quiz 등 최신 projection의 소유자를 명시한다. 하나의 값에 두 권위 소유자를 두지 않는다. Map/WeakMap을 범용 외부 수정 API로 노출하지 않는다.
- 학습 출처: Game 객체별 WeakMap과 기존 슬롯 분리 유지. Game 복제/복원/동일성 변경 금지. outcome은 완료 계획에 필요한 시점에 읽히는 의미 보존.
- 화면: mountGame의 내부 상태는 그대로. game.current는 UI가 소유하며 현재 저장 칸과 같다고 가정하지 않는다(편집, 결과, 연습, 실패 시 다를 수 있다). main은 화면 상태와 저장 결과를 연결한다.
- generation: 새 판·메뉴·취소 사이의 token과 controller는 단일 소유자. await 전후 검사 및 취소 결과의 의미를 유지한다.
- 읽기에는 현재 값을 조회하되 내부 mutable map 자체를 넘겨 외부 수정하지 않는다. 데이터 복사로 기존 Game 동일성을 깨지 않는다. 세션 모듈이 새 god-file로 변하지 않도록 읽기/slot/완료 계획은 앞 단계에서 먼저 분리한다.

## 4. 실행 세션 및 병합 게이트

AICO-03A~E는 각각 별도 구현 PR, 같은 세션 내 CP별 커밋/Push. 한 세션 완료 후 조율자 검토·병합을 거쳐 다음 세션을 시작한다. 하나의 프롬프트로 전체 03A~E를 진행하지 않는다. AICO 전용 Git 순서: 변경 → 커밋/Push → Draft PR → 정식 검증, 같은 PR 재사용, 최종 CI 통과 후 Draft 해제, 자동 머지 금지. 변경 없는 기준선 시험은 PR 전 가능. 다른 UI 트랙과 충돌하면 중지·조율한다.

모든 세션 공통 CP: (0) 현재 HEAD·관련 계약·호출자·시험 확인, (1) 작은 추출/연결 변경, (2) 국소 시험 및 필요한 계약 시험, (3) 현행 기능 지도·계약 색인·CURRENT/ROADMAP 업데이트 및 최종 검증. 완료/미완료를 기록하고 같은 브랜치에서 이어받는다. 과거 설계/인수인계 본문은 덮어쓰지 않는다. 이전 세션의 성공 로그나 전체 분석을 반복하지 않는다.

### AICO-03A — 브라우저 탐색·생명주기 분리 (저~중 위험)

- history guard(`BACK_KEY`, `ignoredPops`, `syncBackGuard`, `goBackInApp`), MutationObserver, popstate 및 관리 창 hold/release, beforeprint/afterprint를 작은 브라우저 UI 모듈로 추출한다. 설치 지점과 초기 sync 시점은 기존과 동일하게 유지한다.
- dialog.requestClose/cancel 우선, 뒤로가기의 순서(상단 대화상자 → 게임 back → 메뉴), history가 막혔을 때 원래 동작, ignoredPops, 풀이 도구만 시계 유지, 겹친 창/print hold의 이유를 보존한다.
- showScreen/setTitle/confirmChange 등은 실제 응집성이 있을 때만 이동한다. initialLink/SW, 날짜·storage 이벤트·pagehide, 저장 전환은 이 단계에 건드리지 않는다.
- 시험: browser/home·play·progress·layout 및 뒤로가기/시계/인쇄 실제 시험의 이름을 확인하고 국소 실행. 해당 회귀가 기존에 충분하면 추가 테스트 강제 없음.

### AICO-03B — 저장 읽기와 학습 슬롯 정책 분리 (중~높 위험)

- `protect/loadKept/readIn/restoreStored/finishedAttempts/isFinished/parseLibrary/libraryValue`를 정책 경계로 추출. 기존 저널 복구 호출 순서와 시작 시 저장 값 읽기·store.note/seen·legacy 보존·읽지 못한 현재 판을 보관하는 transaction·알림 타이밍 유지. protect의 비동기 notice는 main의 좁은 알림 콜백으로 연결한다.
- practiceKey/tutorialKey/practiced/lessonOf/slotKey/slotValue/isPracticeMark/keepSlotText/markPracticed 및 originOf를 하나의 슬롯 계약으로 묶는다. 저장된 일반 연습 표시·튜토리얼 예제·출처 복원·다른 판 원문 보존·preserve=false에서 side effect를 일으키지 않는 조건 유지. UI에서 필요한 origin 조회는 메서드로 연결.
- 이 단계에서는 activate/finish의 transaction 경계나 saved/library 소유권을 바꾸지 않는다. 두 작은 CP(B1 저장 읽기, B2 슬롯)로 분리하고 각 커밋에서 기존 동작 확인.
- 테스트: unit/store, compat-v3, game, practice, skills, backup, browser/storage·lifecycle·learning·learning-flows·convenience. 신규 좁은 unit 테스트로 잘못된 raw 보존, 일반/튜토리얼 슬롯 및 preserve=false 동작을 확인할 수 있다.

### AICO-03C — 완료 계획 및 백업 재생 경계 (높은 위험)

- planFinish/scoreWin의 실제 의존 관계를 확인하고 writes 계획을 app/completion으로 추출한다. store read 함수, 슬롯 정책, 현재 시도 보관 여부/직접 성공 등 필요한 값 또는 좁은 조회 함수, now/today 전달의 기존 평가 시점을 보존한다. 새로운 저장 쓰기 경로를 만들지 않는다.
- 같은 시도 중복·ATTEMPTS_KEEP 만료·현재/보관함 소유권·이력/기록/코스·튜토리얼 완료와 일반 연습 표시·독립 성공 정책을 유지한다. 완료 시각은 재시도/백업에서 원래 시각을 사용. 날짜 기준은 기존과 같은 시점에서 계산한다.
- 백업은 동일 planner를 preserve=false로 재생하며 원문 보존 쓰기/부수 효과가 없어야 한다. 복사된 데이터에서만 계획을 적용한다. finishGame의 재시도와 in-memory fallback, winEpoch, pendingFinishes의 소유권은 D에서 이전하기 전까지 유지한다.
- 단위 검증: 가능하면 같은 입력의 writes/value 비교와 중복 완료·다른 탭의 판 보존·튜토리얼과 일반 슬롯 독립·backup replay의 읽기 전용 계약을 검증한다. 기존 ledger/game/skills/backup/store와 browser/lifecycle·cycle·storage·learning·learning-flows를 사용한다.
- C 완료 전까지 planner의 정책을 고치거나 기존 scoreLedger를 다시 구현하지 않는다.

### AICO-03D — 저장 세션 소유권 및 전환 (최고 위험)

이 세션은 큰 작업이다. D1~D3에서 각각 안전한 커밋/Push를 한다. 필요 시 조율자 승인으로 별도 구현 PR로 쪼개되 경계가 일관되고 독립 검증 가능한 상태여야 한다.

- D1: store 인스턴스 및 초기 저장 projection의 소유권/초기화 순서를 정리하고 persistGame/saveSlot 및 대기 판 관리, leaving의 권위 소유자를 만든다. 메모리-only 저장·동일 Game 참조 확인·discarded 및 pending 조건·store.drop 시점 그대로. 설정/quiz 저장은 기존 마지막 값 의미 유지.
- D2: activatePuzzle/Practice, delete/restart/failedAttempt/pin, finishGame·pendingFinishes/winEpoch의 동작을 작업 중심 API로 이전한다. transaction 안에서 최신 값을 읽는 경계, 원자적 writes, guard 및 force/충돌 처리, token 검사, mustKeep 분기, fallback 시 메모리 결과, 재시도 결과의 projection 업데이트를 보존한다. favorite/history 등 독립 작업은 좁은 모듈 또는 기존 domain으로 둘 수 있다.
- D3: takeOver/readOtherTabs/syncOtherTabs/backup overlay/reload 보호 연결. storage 이벤트 coalescing, journal이 남았을 때 lock 안 읽기, focus/visibility 시점, pending 값 우선, game.current와 현재 칸의 차이, same-attempt 중복 완료/backup replay를 유지한다. UI side effects(applyScheme/Pad, refresh, notice, refreshCalendar)는 main/UI의 명시적 연결로 둔다.
- D가 끝나면 main에서 저장 상태에 대한 직접 할당/Map 변경이 남았는지 조사한다. 남는다면 소유권 근거를 명시한다. 소유권 변경을 위해 공용 mutable bag이나 광범위 getter/setter를 만드는 것은 금지. 이보다 작고 명료한 구조를 입증할 수 없다면 부분 완료로 보고해 조율한다.
- 필수 국소: unit/store·compat-v3·game·ledger·backup·skills·progress, browser/storage·cycle·lifecycle·progress·learning·learning-flows. 정상 저장/쓰기 거절/실제 quota/denied/손상된 저장/저널/다중 탭 동시 완료/취소 중 전환/미저장 백업을 포함한다. 관련 시험 실제 이름/위치를 확인한다.

### AICO-03E — 남은 조립 책임 정리 및 통합 검토 (중~높 위험)

- generation/making, makePuzzle 등 취소·생성 경계를 점검. 작은 generation 소유자가 실제로 호출자 문맥을 줄인다면 추출한다. token 검사를 await 이전/이후 동일하게 유지하고 취소는 실패 알림을 발생시키지 않는다. switchToNew는 새 판 생성 실패 시 현재 화면을 보존한다.
- 공유 incoming/link, 학습 창/코스·튜토리얼 경로는 실제 독립 경계가 있으면 추출한다. 기존 app/links 및 UI 모듈 활용. 동작 연결 몇 줄을 옮기기 위한 추상화 금지. UI-03~06의 예정 배치·컴포넌트는 건드리지 않는다.
- main이 화면 조립, 초기화 순서, UI callbacks, 도메인 연결의 역할을 수행하는지 확인한다. 분리 전후 파일/함수 책임, 상태 소유자, imports 및 순환 여부, 기능별 탐색 경로, 전체 테스트 결과를 비교한다.
- 시험: unit/generate-client·daily·course·quiz-session, browser/home·progress·play·cycle·learning·learning-flows·storage·lifecycle·layout·pages. 특히 공유 링크, 일일 자정, 생성 취소/실패, 뒤로가기, 저장 실패, 결과 다음 행동, 오프라인 배포를 보존한다.
- 모든 세션을 통과했다고 AICO-04를 자동 시작하지 않는다. 불필요한 추출이거나 UI 개편과 충돌하는 잔여 작업은 이유를 적고 보류할 수 있다.

## 5. 불변 조건 및 검증 기준

1. 저장 형식/키와 journal/guard/lock/재시도 시점 유지. 읽지 못한 원문 보호, 삭제한 판 재생성 방지, 다른 탭의 판 덮어쓰기 금지.
2. 동일한 시도 한 번 집계, 재시작/실패 새 ID, 중복/만료 시도, 연속 기록, 일반/일일/직접 입력/연습의 집계 차이 유지.
3. 튜토리얼 슬롯과 일반 연습 슬롯·origin·practiced·quiz/skills/코스의 계약 유지.
4. 저장 실패에도 기존 메모리·화면의 fallback, 보존이 필요한 전환의 차단, 강제 인수와 reload 시 leaving, 백업 overlay 및 원래 완료 시각 유지.
5. 생성 취소, 늦은 Worker 결과 무시, 앱 뒤로가기·키보드·포커스·창과 시계·공유 링크 및 PWA 유지.
6. 새로운 제품 import cycle 금지(기존 components/dom 등은 AICO-07 대상). core 방향, 빌드 동작 및 UI 디자인 규칙 보존.
7. baseline은 기준 main의 기존 369 unit/171 browser라는 이전 에이전트 보고를 참고하되 각 단계의 실제 수를 확인한다. 기존 테스트 누락 0, 추가 시험은 이름·목적과 수를 기록. build 단일 HTML/Pages 둘 다 성공.
8. 각 구현 PR의 최종 HEAD: lint, typecheck, format:check, unit, browser, build 및 CI all checks pass. 현재 HEAD에 이미 성공한 동일 검증을 반복하지 않는다. 현재 기능 지도와 관련 계약의 실제 경로를 업데이트하고 역사 기록은 유지한다.
9. 효과: main 및 새 모듈의 책임/파일 크기, 대상 작업별 필요한 파일/공개 API 수·의존 방향을 보고한다. 단순 줄 수 절감, 실제 미측정 토큰 절감을 성공이라고 주장하지 않는다. AICO-09에서 독립 계측.

## 6. 보고 형식

작업 ID/CP/상태 · 브랜치/PR/검증 SHA · 실제 변경한 책임·소유권(이전→이후) · 공개 계약·변경 이유 · 보존 확인 방법 · 관련 테스트/최종 CI · 새 발견·미검증·차단 · 다음 행동. 설계와 달라진 결정은 이유를 기록한다. CURRENT는 실시간 PR 상태가 아닌 스냅숏으로 관리하고 최종 CI/머지 상태의 권위는 GitHub. 무한 후속 커밋 금지.

## 7. 실행 권장

03A: 보통 추론 모델, 03B: 보통~높은 추론 모델, 03C·03D: 상위 모델/높은 추론 권장, 03E: 보통~높은 추론 모델. Claude/Codex 교체 시 같은 브랜치·PR·CURRENT에서 미완료 CP만 재개. 모델 이름과 계정별 사용 가능 여부는 실행 환경에서 선택한다. 각 세션은 독립 검토·병합이 끝날 때까지 다음 세션에 착수하지 않는다.
