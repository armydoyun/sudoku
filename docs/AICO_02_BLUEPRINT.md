# AICO-02 — 기능별 테스트 구조 및 실행 효율 개선

상태: PROPOSED. 기준 main: `831f9cb64605bed007e3ec231dc3b2352c04a630` (AICO-01 PR #102 병합). UI-01·02 완료, UI-03 대기. 실제 착수 시 최신 main 및 열린 PR 확인. AICO-01 지도와 재개 체계를 사용한다.

## 1. 목적과 비범위

기능별로 테스트를 찾고 좁혀 실행하기 쉽게 만들면서 전체 회귀 검증의 의미·격리·실행 비용을 보존한다. 파일 개수나 줄 수 자체는 목표가 아니다.

- 제품 JS/CSS/HTML, 저장 포맷, 알고리즘, 배포 도구의 의미, 런타임 및 개발 의존성을 변경하지 않는다.
- 기존 테스트의 이름·입력·단언·시드·viewport·DPR·시간대·실패 주입·타임아웃·네트워크 조건을 보존한다. 삭제·중복·skip/only/todo 추가·재시도 추가·단언 약화·허용 목록 확대로 통과시키지 않는다.
- 새 테스트 프레임워크, 범용 테스트 DSL, 거대한 헬퍼 context, 자동 영향 분석 시스템을 도입하지 않는다.
- UI 개편, 제품 리팩토링, 기존 간헐 실패의 광범위한 수정은 별개다. AICO-03 이후 시작 금지. UI 작업과 동일 파일 동시 수정 금지.

## 2. 확인된 기준 구조

`tests/browser/build.test.mjs`: 4,632줄(마지막 개행 포함 split 기준), 줄 시작 `test(` 99개. 반복문/동적 등록까지 포함한 실제 테스트 수는 실행으로 재확인한다. AICO-01 에이전트 보고 기준 전체 unit 369, browser 171 PASS(새 기준선의 대체물 아님).
`build, convenience, cycle, learning, progress, storage` 6개 파일이 각각 임시 디렉터리 → 단일 HTML 빌드 → index.html만 응답하는 HTTP 서버(그 외 404) → Chromium 실행 → 종료/정리를 한다. `pages.test.mjs`는 buildPages, 다양한 MIME, 서비스 워커와 장애 응답을 검증하는 별도 환경이다. 공용 `tests/helpers/browser.mjs`에는 Chromium 경로와 launchOptions가 이미 있다.

중요한 차이:
- build: 기본 1280×800, locale ko-KR, DPR 및 터치 옵션, 외부 요청/오류 수집; 기본 Playwright timeout 유지.
- convenience: permissions, 15초 context timeout.
- cycle: 서울 timezone, 초기 저장값·init script, 15초 timeout.
- learning/progress: cycle과 유사하나 페이지 clock 설치·정지 지원.
- storage: 동일 context의 실제 여러 탭, fault injection, 다운로드 및 file:// 사용. 단일 페이지용 openApp으로 치환 금지.
- pages: PWA 전용 서버/오프라인/장애; 별도 유지.
- build의 `openOn`은 browser/origin에 직접 접근해 가짜 날짜·해시·권한을 사용한다. 1702행 근처의 esbuild hint-timeline 단독 번들 시험은 import.meta.url에 의존한다. 4080행 근처 v3 fixture도 상대 경로에 의존한다. 위치 이동 시 주의.
- ESLint 브라우저 전역 범위는 `tests/browser/**/*.mjs`. browser evaluate 콜백을 옮길 때 불필요하게 전역 허용 범위를 늘리지 않는다. typecheck는 제품 js만 검사한다.
- 현재 `npm run test:browser`는 `node --test "tests/browser/*.test.mjs"`: 파일 분리 시 프로세스/Chromium 수와 병렬 부하가 증가할 수 있다.

## 3. 체크포인트

AGENTS의 AICO 전용 순서(첫 커밋·Push·Draft PR 이후 정식 검증, 이후 동일 PR 사용) 및 CURRENT 재개 규칙 적용. CP마다 안전한 커밋과 Push. PR #102 이후 설계 PR 병합을 확인하고 최신 main에서 `refactor/aico-02`를 만든다. 기존 UI 인수인계는 수정하지 않는다.

### CP0 — 기준선·테스트 이동 계획

- 현재 브랜치/HEAD, Node·Chromium·Playwright 버전, CPU/메모리 및 실행 환경, 테스트 실행 명령을 기록한다. `npm ci` 및 Chromium 준비는 측정에서 분리한다.
- 변경 없는 기준선에서 전체 browser와 대표 국소 테스트를 실행한다(같은 HEAD에서 이미 확보된 동일 환경 결과가 있으면 재사용). 기본 예: 후보 메모/다중 선택, 힌트 장면 바. 성공·실패·skip/todo·실제 테스트 이름의 다중집합과 경과 시간, 가능한 경우 최대 동시 브라우저/메모리를 기록한다. 단순 grep의 99와 실제 실행 수를 혼동하지 않는다. 로그를 대화에 전부 출력하지 않는다.
- build.test의 모든 테스트 선언(동적 등록, 루프, 서브테스트 포함), 공유 fixture/헬퍼/전역의 읽기·쓰기, 실행 순서 의존성, 문서 참조를 파악해 기능별 이동표를 만든다. 길게 유지할 문서를 추가하지 말고 검토용 요약과 git diff를 근거로 삼는다.
- 기준선 실패 시 실패 이름/환경/재현 여부를 표시하고 분리로 인한 실패와 구분한다. 기존 실패의 수정이 필요하면 조율자 판단을 요청하고 무단으로 제품을 수정하지 않는다.

### CP1 — 최소 공용 실행 환경

- 여섯 단일 HTML suite의 공통 부분을 작은 factory 또는 명시적 setup/teardown 헬퍼로 추출한다. 권장 위치: `tests/browser/helpers/single-file.mjs` 또는 Node 전용이면 `tests/helpers/`. browser 전역이 필요한 코드만 적절한 기존 범위에 둔다.
- 각 suite가 독립 임시 디렉터리·서버·브라우저를 소유하도록 한다. 시작 실패 시 이미 만든 자원만 안전하게 정리하고 원래 오류를 보존한다. 종료 완료 후 파일 제거. 병렬 실행에서 공유 출력 경로·고정 포트·글로벌 싱글턴 사용 금지.
- 공통 계약은 build/outFile·html·origin·browser·cleanup 정도로 제한한다. 기존 404 정책, host(127.0.0.1), 임시 파일, Chromium launchOptions, 다운로드/오류 수집을 보존한다.
- 우선 build.test에서 추출한 뒤 기존 5개 suite 중 동일한 초기화만 치환한다. 특수 openApp/openProfile/openOn/PWA 구현 및 옵션은 그대로 유지한다. waitBoard/cell 등 확실히 동일한 저수준 헬퍼만 합칠 수 있다. generate 호출 여부·기본 timeout·clock·storage 주입 차이가 있는 openPuzzle/openApp을 강제로 통일하지 않는다.
- 각 파일의 국소 실행으로 실제 브라우저가 정상 생성·정리되는지 검증한다. 모든 테스트를 동시에 다시 쓰지 않는다.

### CP2 — build.test 기능별 분리

권장 분류(정확한 이름/경계는 CP0 이동표로 결정):
| 분류 | 포함 사례 | 권장 파일 |
| --- | --- | --- |
| 시작·홈·퍼즐 열기 | 첫 메뉴/외부 요청, 난이도, 생성, 번호/직접 입력, 공유, 일일/이스터 에그 | `home.test.mjs`, 필요 시 `puzzle.test.mjs` |
| 게임 입력·보드 상태 | 숫자 현황, 메모, 후보, 색칠, Undo, 키 설정, 터치, 일시정지, 다중 선택 | `play.test.mjs` |
| 힌트 | 탐색·취소·적용·장면·타임라인·근거·픽셀 검증 | `hint.test.mjs` (실제 책임이 독립적이면 logic/visual 두 파일) |
| 학습 | 튜토리얼·연습·도감·코스·퀴즈 | 기존 learning.test에 합치거나 `learning-flows.test.mjs` |
| 생명주기·저장·결과 | 결과·백업·저장 전환·이어서 하기·업적 | 기존 cycle/storage/progress에 합치거나 별도 작은 파일 |
| 화면·출력 계약 | 반응형·보드 안정성·버튼 정렬·인쇄·접근성 | `layout.test.mjs`, 필요 시 인쇄 분리 |

- 표는 강제 목표 파일 수가 아니다. 서로 공유하는 fixture/검증이 많은 경우 같은 파일에 둔다. 새 범용 bucket(또 다른 build.test)을 만들지 않는다.
- 테스트 본문은 가능한 한 그대로 이동한다. 기존 이름과 한 테스트의 검증 시나리오를 유지하고, 동적 테스트/모든 viewport/단언을 그대로 보존한다. 경로·import·공용 헬퍼 연결 등 필요한 변화만 한다. 서로 다른 테스트가 의미상 비슷해도 삭제하지 않는다.
- solveAll, arrowTo, peekCells, multiStepGame, timelineTipBounds, boardPixels/gridBands 등은 실제 사용 그룹에 둔다. 여러 그룹에서 동일하게 필요한 부분만 공유한다. fixture/import.meta.url 상대 경로와 esbuild 독립 시험을 검증한다.
- 기존 `build.test.mjs`는 모든 테스트가 이전된 경우 제거하고 새 파일을 직접 실행하게 한다. glob과 별도 aggregate가 같은 테스트를 이중 등록하지 않도록 한다. 초기에는 기존 npm test:browser 명령을 그대로 유지한다.
- 분리 직후 테스트 이름 다중집합 및 실행 수를 기준선과 비교하고 이동 전후 본문·단언·fixture diff를 확인한다. 정확히 동일한 이름이 여러 개면 개수도 보존한다. 기존 전체 브라우저 실행에서 빠진 테스트/의도하지 않은 추가 실행 0개.

### CP3 — 기능별 실행 및 문서 동기화

- FEATURE_MAP의 모든 현행 `browser/build` 참조를 실제 새 파일과 정확한 테스트 이름/명령으로 갱신한다. 계약 색인, DESIGN_SYSTEM의 현행 검증 링크, README, AGENTS 등 실제 참조를 확인한다. 과거 설계/인수인계의 역사적 경로는 원문을 보존하고 필요하면 현재 경로 안내만 별도로 둔다.
- `node --test tests/browser/<feature>.test.mjs`와 필요 시 `--test-name-pattern`의 실행 예를 제공한다. 별도 npm 명령·스크립트·테스트 매니페스트는 직접 명령보다 실질적 이점이 확인될 때만 최소로 추가한다.
- 후보/힌트/저장/레이아웃 등 대표 기능의 국소 명령을 실제 실행하고 이름·실행 수가 예상과 일치하는지 확인한다. 검사 대상을 찾기 위해 큰 파일 전체를 읽을 필요가 없어야 한다.
- UI 후속 단계에서 이동한 시험을 찾기 쉽게 하되 기존 UI 설계에서 요구한 회귀 조건과 원래 테스트 의미를 바꾸지 않는다.

### CP4 — 성능·회귀 게이트

- CP0과 같은 환경·명령·병렬 설정에서 전체 browser와 대표 국소 명령을 실행한다. 의존성 설치 시간을 제외하고 파일 분리로 인한 build/Chromium 시작 횟수·경과 시간·실패 여부를 비교한다. 가능한 경우 최대 동시 프로세스/메모리 측정. 측정 불가능 항목은 UNKNOWN.
- 목표: 전체 테스트 실행 시간의 의미 있는 악화 없이 국소 테스트 찾기/실행 비용 감소. 대표 국소 실행은 실제 실행된 테스트 수가 동일한 비교도 별도 기록한다(기존 이름 필터 vs 새 파일+동일 필터). 단일 측정의 잡음 또는 테스트 수 차이를 토큰 절감의 증거로 쓰지 않는다.
- 임시 판단 기준: 전체 실행 시간이 15% 이상 느려지거나 CI/로컬에서 새 자원 경합·간헐 실패가 발생하면 병합 전에 원인을 분석한다. 노이즈가 의심되면 동일 조건으로 추가 2회까지 측정하여 중앙값 비교. 통과시키기 위해 타임아웃/재시도/단언을 조정하지 않는다.
- 파일 수 증가가 원인인 경우 더 응집된 suite 경계 또는 명시적 test-concurrency 조정을 비교한다. 변경할 경우 실제 수치와 근거를 보고하며 전체 검증/격리 수준을 유지한다. 여러 suite를 한 프로세스에 등록하는 복잡한 대체 runner가 필요하다면 우선 조율자 판단을 받는다. 사용량 부족/측정 불가로 원인을 확인하지 못하면 CONDITIONAL/BLOCKED로 기록한다.
- 최종 필수 검사: lint, typecheck, format:check, test:unit, test:browser, build 및 CI all checks pass. 최종 HEAD에서 CI가 수행한 검사는 불필요하게 재실행하지 않는다. 동일한 수치(기준선과 실행 테스트 이름/개수/skip/todo)가 확인되어야 한다.
- 제품 파일·빌드 로직·의존성·CI 가드레일 변화가 없는지 git diff로 확인한다. 검사 실행 명령의 변경이 필요한 경우 검증 대상 전체가 유지됨을 증명한다.
- CURRENT에는 구현 상태·검증 대상 SHA·미검증·다음 행동만 남긴다. ROADMAP 및 문서 색인 갱신. 최종 HEAD/PR 상태의 권위는 GitHub. CI 확인 기록을 위한 무한 커밋 금지. 최종 검증 성공 후 Draft 해제, 자동 머지 금지.

## 4. 완료 조건

1. 기존 테스트의 실제 이름/개수/의미·입력·단언·실행 여부 보존(누락·중복·새 skip 0), 기존 제품 코드 변경 0.
2. build.test의 책임이 기능별로 구분되고 기능 지도에서 직접 실행할 수 있다. 독립 실행이 가능한 파일만 glob에 등록한다.
3. 공통 초기화는 단순하며 suite별 고유 환경을 유지한다. 별도 PWA 검증과 다중 탭/file:// 검증 보존. 실패 및 병렬 실행에서도 자원 정리가 안전하다.
4. 전체/국소 실행 비용 비교 및 성능 저하·새 경합의 근거 기록. 기준선이 불충분하면 정직하게 미검증으로 표시한다.
5. 최종 HEAD의 필수 검사 성공. AICO-01의 공통 규칙·기능 지도·CURRENT 재개 절차 유지.
6. 조율자 검토 전 AICO-03 및 제품 리팩토링을 시작하지 않는다.

## 5. 결과 보고

ID/CP/상태 · 브랜치/PR/검증 SHA · 이전→이후 테스트 파일/실행 수/이름 차이 · 테스트 본문/단언 보존 확인 방법 · 공용 헬퍼 범위 · 전체/국소 시간 비교(환경 포함) · 필수 검사 및 CI · 신규 실패/미검증 · 다음 행동. 성공 로그 전체, 거대한 테스트 이름 목록을 답변에 복제하지 않는다.
