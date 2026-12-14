# SAVE-01D4 — 실제 시작 통합 및 독립 검증 설계

상태: 설계 초안 · 구현 및 실제 저장 권위 활성화 미승인  
기준 main: `cc748223f25180968df6af84e6aa7f3db5c45b81` (SAVE-01D3 / PR #148 병합)  
선행: SAVE-01A~D3 병합 완료  
목표: 이미 구현된 저장 엔진을 실제 제품 시작 조립과 문서 생명주기에 연결할 수 있는지, 공개 저장 권위를 비활성으로 유지한 별도 검증 산출물에서 입증한다.

## 0. 조율자 요약 및 핵심 결정

D4는 새 저장 엔진을 만드는 단계가 아니다. `js/app/save-entry.js`의 `startSave()`, `js/app/save-startup.js`의 marker·DB 탐색 및 legacy 진입, `js/app/save-migration.js`의 명시적 전환, `idb-store.js`·`session.js`의 guard와 생명주기를 **실제 앱 조립 순서**에 연결하고, 기존 main 경로와의 동등성·실패 안전성을 독립 검증하는 단계다.

D3가 남긴 가장 중요한 미결 사항은 초기화 도중 실패해 IDB와 완료 marker가 모두 존재하지 않을 때, 다음 문서가 이를 신규 설치와 구별할 수 없다는 것이다. 현재 증거만으로는 구별 불가능하다. D4는 이 문제를 숨기거나 추측으로 해결하지 않는다.

### 권고 결정: 영속적인 사전 시도 증거를 별도 정책 승인 항목으로 분리

초기화 전 사전 증거(pending migration intent)를 추가하는 선택은 기술적으로 가능하지만, 기존 marker 계약과 LS 원문·K5 guard·다른 탭·구버전 문서의 동작을 바꾸는 **저장 프로토콜/스키마 변경**이다. 따라서 D4의 기본 구현 범위에는 넣지 않는다.

D4에서는 다음 두 정책을 비교하고 실제 비용·실패 행렬을 만든다.

- **A. 기존 스키마 유지(기본 권고, 보수적)**: 초기화 전 증거가 없는 실패는 구별할 수 없음을 명시적으로 수용한다. 공개 권위는 비활성으로 유지하고, E 승인 전 이 한계를 허용할지 사용자 결정을 받는다.
- **B. 사전 시도 증거 추가(별도 사용자 승인 필요)**: IDB 초기화보다 먼저 LS에 pending intent를 원자적으로 기록하고 검증한다. 기록 실패 시 IDB 초기화를 절대 시작하지 않는다. 최종 marker가 검증되기 전에는 모든 시작을 hold로 분류한다. pending intent의 형식·epoch·원문 fingerprint·복구·정리·구버전 호환·quota/denied/partial write 정책을 별도 프로토콜 설계와 시험으로 확정해야 한다.

**D4 구현은 A를 기준으로 진행하며 B를 임의로 구현하지 않는다.** A가 E의 안전 기준을 충족하지 못하면 E를 보류하고 B의 별도 설계·승인을 요청한다. 사용자가 승인하기 전 marker 형식, DB 스키마, 기존 데이터, 전환 프로토콜을 변경하지 않는다.

## 1. 범위와 금지 사항

### 포함
- 실제 `main.js` 시작 조립에 `startSave`를 연결하는 비공개 검증 경로.
- 시작 판정 결과(`legacy` / `idb` / `hold`)에 따른 단일 store·session 조립.
- `hold`의 읽기 전용 복구 화면과 쓰기 명령 차단.
- 시작 전·중·후의 설정 정규화, 저널 처리, 공유 링크, 첫 화면, Game 생성 및 pagehide/pageshow 경계.
- 기존 LS 시작과 IDB 시작의 기능·원문·revision·화면 동등성.
- 네이티브 BFCache, 다중 탭, 전환 경쟁, 실패 주입, Pages/PWA 및 배포 철회 검증.
- D4 증거표, 지원 행렬, 미해결 정책 및 E 승인 체크리스트.

### 금지
- 사용자 대상 공개 전환 진입 및 실제 사용자 저장 권위 활성화.
- 자동 전환, 이중 쓰기, 자동 LS fallback, 강제 인수, 자동 복구·병합.
- 기존 marker/DB schema/intent 형식 변경(사전 시도 증거 B는 별도 승인 전 금지).
- 기존 저장 자료 삭제·정리·초기화, migration 재시도 자동화.
- `window.test*`, URL query, localStorage 플래그, 개발용 메뉴 등 런타임 시험 진입점을 배포물에 포함.
- 시험 전용 `save-product.mjs` 조립을 실제 제품 통합의 증거로 재사용.
- 성능 연구 재개, 범용 adapter/registry/event bus/새 프레임워크 도입.
- 실패 시험 단언 삭제·완화.

## 2. 실제 시작 조립의 목표 구조

현재 공개 `main.js`는 동기적으로 `createStore({ area, locks, tab })`를 만들고, `previewRecovery()` 및 저널 정리 후 `persistence`, `slots`, `session`, `collections`, UI를 순서대로 조립한다. `startSave()`는 현재 시험 조립에서만 사용된다.

D4는 기존 초기화 순서를 임의로 재배치하지 않고, **저장 시작 판정이 끝나기 전에는 어떤 앱 모듈도 쓰기 가능한 세션을 갖지 못하도록** 시작 경계를 만든다.

권장 책임 분리:

1. `save-startup`: marker·DB 증거 탐색 및 legacy lease.
2. `save-entry`: `startSave()` 판정과 결과 객체.
3. `main` 시작 조립: 결과를 받아 저장 facade 하나만 선택하고 앱 객체를 조립.
4. `hold` 조립: read-only 복구 조회·파일 내보내기만 허용하며 persistence/session/collections/Game의 쓰기 가능한 경로를 만들지 않음.
5. `save-status`: 선택된 저장 facade의 상태와 복구 안내만 표시. 권위 판정을 UI가 다시 하지 않음.

### 시작 결과별 계약

| 결과 | 허용되는 조립 | 금지되는 동작 |
|---|---|---|
| `legacy` | 기존 `createStore` 호환 경로(legacy lease를 이미 확보한 동일 세션), 기존 persistence/session/UI | 두 번째 legacy store 생성, lease 없는 쓰기, IDB open |
| `idb` | `startSave`가 반환한 IDB store 하나를 모든 persistence/session/collections에 주입 | 별도 LS write store, IDB 이중 연결, legacy fallback |
| `hold` | 읽기 전용 상태·복구 수집·복구 파일 내보내기 전용 조립 | Game 생성·편집·저장·기본값 정규화 쓰기·저널 복구/삭제·공유 링크 자동 시작·일반 백업 restore·takeover |
| 시작 중 오류/취소 | 시작 실패를 명시하고 쓰기 없는 안전 화면 유지 | 기존 LS로 조용히 되돌아가기, 부분 초기화 정리, 새 migration 시도 |

중요: 현재 `startSave()`의 `legacy` 결과가 반환하는 store를 그대로 앱에 연결할 수 있는지, 기존 `createStore`와 인터페이스가 완전히 같은지 확인한다. adapter를 새로 만들지 말고 공개 메서드·이벤트·동기성 차이를 표로 대조한다. 차이가 있으면 그 차이를 최소 수정으로 해결하거나 조립을 보류한다.

## 3. 시작 순서와 쓰기 차단

### CP0 — 시작 전 inventory

- `main.js`에서 저장소 읽기·쓰기·정규화가 발생하는 모든 top-level 및 초기 콜백을 열거한다.
- `createStore`, `previewRecovery`, journal `keepAsync`, `persistence`, `session`, `collections`, settings apply, 첫 화면, 공유 링크 처리, Game 생성, `pagehide` 저장을 포함한다.
- 호출 그래프와 시작 중 가능한 쓰기 목록을 만들고, 각 쓰기에 시작 gate가 적용되는지 기록한다.
- `startSave`가 읽는 동안 오래된 비동기 결과가 늦게 도착해 앱을 조립하지 못하도록 abort/generation 또는 단일 promise 소유권을 검토한다. 필요 이상의 새 lifecycle manager는 만들지 않는다.

### CP1 — 단일 비공개 시작 조립

- 별도 검증 entry/build target에서 실제 `main.js`의 조립 함수를 호출한다.
- 공개 배포 entry는 기존 LS 경로를 유지한다. 런타임 query/flag로 분기하지 않는다.
- build-time entry 분리 또는 테스트 harness가 실제 main 조립을 주입하는 방식 중 가장 단순한 것을 선택한다. 두 경로가 서로 다른 앱 조립 코드를 복제하지 않게 한다.
- startup 완료 전에는 설정 저장, journal 복구, 링크 자동 시작, Game 생성, 게임 상태 변경을 허용하지 않는다.
- 시작 완료 후 모든 하위 모듈이 같은 store 객체를 참조하는지 검사한다.
- `legacy`와 `idb`에서 동일한 session API를 제공하지 못하면 명시적으로 hold/fail closed 한다.

### CP2 — hold 전용 읽기 전용 조립

- `hold`는 일반 게임 앱을 조립하지 않는다.
- `readCopies()`, `snapshotRecovery()`, `downloadRecovery()`, `downloadRecoveryReport()` 등 이미 존재하는 읽기 전용 API만 사용한다.
- 저장 상태의 source별 관측 가능성(읽을 수 있는 빈 자료와 부재, 거부, 손상)을 보존한다.
- 화면에 복구 파일을 제공하되, 복구 자료를 현재 게임으로 적용하거나 저장 권위로 채택하지 않는다.
- hold에서 키보드 단축키·메뉴·공유 링크·home callback·pagehide가 Game 또는 저장 쓰기로 이어지지 않음을 검증한다.
- 파일 생성 실패·취소·부분 수집에서도 읽기 전용 보호를 해제하지 않는다.

## 4. 기존 기능 및 데이터 동등성

D4는 단순히 앱이 열리는지를 보는 단계가 아니다. 기존 LS 사용자의 동작과 IDB 저장 시작이 서로 다른 데이터를 읽거나 쓰지 않는지 확인한다.

### 기준 데이터
- 설정, 기록, 현재 판, 보관함, 완료 이력, 연습 슬롯, 튜토리얼/코스 진행, 퀴즈, 즐겨찾기, 일일 기록, 저널 및 revision.
- K5 exact raw: 키 없음, 빈 문자열, 원문 `"null"`, 공백/유니코드, 잘못된 JSON, 메모리 삭제 `null`을 구분.
- K8 일반 백업 v1/v2: export/import 형식과 기존 동작 유지.
- 현재 Game 객체와 메뉴/보관함에 표시된 이전 Game 참조를 구분.

### 검증 방법
- 동일한 고정 fixture를 LS와 IDB 시작 경로에 넣고 시작 후 projection을 비교한다.
- 저장 전·후 raw key/value, revision, head, migration-source, marker, intent 상태를 별도 기록한다.
- IDB 시작 후 실제 write가 의도된 명령에서만 발생하는지 transaction/prepare/head write 수를 계측한다.
- 초기 화면 렌더·설정 적용·정규화가 불필요한 저장을 일으키지 않는지 검사한다.
- 시작 실패 시 fixture 원문과 기존 권위가 byte-for-byte 보존되는지 검사한다.

## 5. 문서 생명주기와 경쟁 검증

### 필수 native browser 관측
- `pagehide` 및 `pageshow`의 `isTrusted`와 `persisted`를 기록한다.
- 실제 BFCache 왕복(뒤로/앞으로), 반복 왕복, 첫 완료 전달 지연을 관측한다.
- capture 단계에서 이전 세대 쓰기가 차단되고, 복귀 후 새 세대 검증 완료 전까지 모든 쓰기가 막히는지 확인한다.
- 재검증 중 일반 focus/visibility/storage refresh가 guard를 풀지 않는지 확인한다.
- 가장 최근의 검증만 쓰기 재개 권한을 얻는지, 오래된 비동기 검증이 늦게 완료되어 guard를 해제하지 않는지 검사한다.
- 이미 시작된 트랜잭션과 아직 prepare되지 않은 대기 작업을 구분한다.

### 다중 탭 및 전환 경합
- opener 없는 별도 탭이 head를 변경하고 marker 또는 migration-source가 바뀌는 경우.
- 전환 도중 다른 탭이 열려 있는 경우, 구버전 문서가 협력하지 않는 경우.
- 전환 완료 직전/직후 legacy raw가 변경되는 경우.
- stale legacy lease, lock unavailable, storage denied, IDB blocked/versionchange, quota, transaction abort, marker write/read mismatch.
- 경쟁 상황에서 plan 시작 수와 실제 head 쓰기 수를 모두 측정한다.
- 중복 클릭·취소·페이지 종료·늦은 async 결과에서 세션이 중복 생성되거나 쓰기 권한이 두 개 생기지 않는지 검사한다.

## 6. 실패 행렬과 D4의 보수적 정책

| 상황 | 시작 결과 | 쓰기 | 자동 복구/대체 |
|---|---|---:|---|
| marker·DB 모두 확정 부재 + legacy lease 획득 | legacy 후보 | legacy만 | 없음 |
| marker와 DB head/source epoch 일치 | idb | IDB만 | 없음 |
| marker 단독/DB 단독/epoch 불일치 | hold | 금지 | 없음 |
| marker/DB 접근 거부 또는 blocked | hold | 금지 | 없음 |
| head/source 손상·누락 | hold | 금지 | 없음 |
| BFCache 복귀 재검증 전/실패 | hold 또는 기존 session reload-required | 금지 | 없음 |
| 초기화 전 migration 실패, 새 관측이 legacy 후보이며 배타 lease 획득 | 명시적 재시작 가능한 legacy | 새 문서의 legacy만 | 자동 재시작 금지 |
| 초기화 이후 실패 + DB/marker 존재 | hold | 금지 | 없음 |
| 초기화 이후 실패 + DB/marker 모두 부재 | **현재는 legacy 후보와 구분 불가** | 새 문서 판정에 따름 | E 보류 결정 필요 |

마지막 행은 D4의 핵심 정책 게이트다. A(현 스키마 유지)를 선택하면 이 위험을 문서화하고 E에서 허용할지 별도 사용자 승인을 받는다. 허용하지 않으면 B(사전 시도 증거) 설계가 필요하다. D4 구현 에이전트가 이 결정을 대신하지 않는다.

## 7. 지원 환경·배포·철회 검증

지원 행렬은 실제 관측한 결과만 PASS로 표시한다.

- Chromium desktop: HTTP(S), Pages, PWA/설치형, offline 재시작.
- Chromium mobile/tablet: touch, orientation, PWA 제한 및 강제 종료 한계.
- Firefox/WebKit: storage, Web Locks, IDB blocked/versionchange, BFCache 동작.
- `file://`, 비보안 HTTP, storage denied, private/restricted profile.
- 업데이트 전 구버전 탭·다운로드 HTML·캐시된 PWA가 남은 상태.
- 배포 도중 실패, 이전 버전으로 rollback, 이미 전환된 프로필에서 구버전 번들 실행.
- origin/path가 달라질 때 저장 영역이 어떻게 공유되는지 확인.

지원하지 않거나 관측할 수 없는 환경은 기존 LS 유지 또는 D hold 중 어느 정책을 적용할지 명시한다. 구버전이 marker를 이해하지 못한다는 사실을 숨기지 않는다.

### 배포·철회 원칙
- D4 산출물은 비공개 검증용이다. 공개 사용자가 전환 UI나 새 권위를 선택할 수 없다.
- 공개 단일 HTML의 기존 저장 경로 및 기존 데이터는 D4 동안 보존한다.
- rollback 시 기존 LS 데이터가 계속 유효한지, 이미 IDB로 전환한 프로필을 구버전이 안전하게 열 수 없는 점을 명시한다. 자동 역마이그레이션은 금지.
- E 승인 전 공개 배포·전환 노출은 하지 않는다.

## 8. 구현 체크포인트

| 체크포인트 | 산출물 | 종료 조건 |
|---|---|---|
| D4-0 설계/계약 inventory | 시작 호출 그래프, store interface 비교, write inventory, 실패 행렬 | 조율자 설계 승인 |
| D4-1 조립 경계 | 비공개 build entry에서 실제 main 조립, 단일 store 주입 | legacy/idb/hold 조립 분기 단위·브라우저 시험 |
| D4-2 hold UX | 실제 main과 동일한 복구 read-only 화면 | 모든 쓰기·Game 진입 차단, 원문 보존 |
| D4-3 lifecycle | 실제 pagehide/pageshow 및 BFCache 검증 | native event evidence와 stale generation 시험 |
| D4-4 경쟁/호환 | multi-tab, migration race, backup, old bundle, environment matrix | 지원 행별 PASS/CONDITIONAL/UNSUPPORTED 근거 |
| D4-5 독립 검증 | 별도 검증 산출물, 원자료, 동일 SHA CI | 조율자 독립 검토, 미해결 안전 결함 0 |

각 체크포인트는 별도 검토 후 다음으로 진행한다. D4-0 결과와 D4-1 범위를 승인받기 전 실제 시작 조립 코드를 변경하지 않는다.

## 9. 필수 테스트 및 종료 기준

### 기능/데이터
- legacy·idb·hold 각각 실제 main 조립 경로를 통과.
- 모든 session consumer가 정확히 하나의 store를 공유.
- hold에서 Game, settings normalization, journal recovery, backup restore, links, takeover, pagehide write 0.
- K5/K8, 기존 저장·완료·보관함·연습·설정·기록 회귀.
- marker/head/source/raw/epoch/revision/intent의 독립 대조.
- 시작 중 오류·취소·늦은 결과·중복 시작에서 쓰기 권한 중복 0.

### 생명주기/경쟁
- native BFCache의 trusted/persisted event 기록 및 반복 왕복.
- 새 검증 완료 전 write 0, stale validation에 의한 guard release 0.
- opener 없는 탭의 head 및 marker/source 변경 검출.
- migration lock/lease 경합, legacy active, storage/IDB 실패 행렬.
- transaction/prepare/head write 카운터 대조.

### 제품/배포
- 공개 build는 D4 중 기존 LS 권위 유지, IDB open 0, migration UI/시험 전역/런타임 플래그 없음.
- 별도 검증 build에서만 실제 main 조립 검증.
- 단일 HTML·Pages build 및 byte-level artifact comparison.
- update/offline/rollback/old document 시나리오의 실제 증거.
- 스크린 리더/실기기/미검증 브라우저는 실제 검사 전 PASS로 쓰지 않는다.

### 필수 CI
AGENTS.md 기준: eslint(0 warnings), typecheck, prettier check, unit, browser. 추가로 build 및 build:pages. 최종 SHA에서 전체 CI가 성공해야 한다. 기존 시험을 제거·완화하지 않는다.

D4 완료는 '모든 환경에서 활성화 가능'을 뜻하지 않는다. 각 지원 행의 근거, 보류 사유, E에서 필요한 사용자 선택을 제시하고, 미해결 안전 결함 0건이어야 한다. 실제 저장 권위 활성화 및 전환 UI 노출은 E의 별도 사용자 승인 전까지 금지한다.

## 10. 조율자 승인 필요 항목

1. **초기화 이전 영속 시도 증거**: A(현 스키마 한계 수용) 또는 B(별도 pending intent 프로토콜 설계). 권고는 D4에서 A를 유지하고, E의 안전 기준에 맞지 않으면 E를 보류한 뒤 B를 별도 승인하는 것.
2. **지원 환경 범위**: 실제 검증에 사용할 브라우저·OS·Pages/PWA·offline·file URL 범위. 관측하지 않은 행은 지원 PASS로 표기하지 않는다.
3. **D4 비공개 검증 빌드 방식**: build-time 별도 entry 또는 test harness가 실제 main 조립 함수를 주입하는 방식. 공개 런타임 플래그는 금지.
4. **D4에서 공개 build의 기존 LS 경로 유지**: 권고 기본값이며, D4는 실제 제품 시작 코드 경계를 검증하되 공개 저장 권위는 바꾸지 않는다.

## 참고 근거
- `docs/SAVE_01_ACTIVATION_BLUEPRINT.md` §2, §5, §6, §7, §8
- `docs/SAVE_01D3_DESIGN.md` §13.2, §13.6, §13.7
- `docs/work/CURRENT.md`의 D3 최종 상태 및 기존 한계
- `AGENTS.md`의 탐색·UI·검증·PR 운영 규칙
- `js/main.js`, `js/app/save-entry.js`, `js/app/save-startup.js`, `js/app/save-migration.js`
