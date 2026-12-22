# SAVE-01D4 — 실제 시작 통합 및 독립 검증 설계

상태: 설계 확정 · **D4-0 조사 완료**(PR #150, [D4-0 보고서](SAVE_01D4_D0_INVENTORY.md)) · D4-0 결정 Q1~Q8 확정(§11) · **D4-1/D4-2 구현·검증 기록(§12, PR #151 병합), 1/2A 조립 실패 경계 보완(§12.6~12.7), 1/2B 조립 실패 보류의 다시 열기 보호·물린 창 경계(§12.8)** · **D4-3 브라우저 생명주기·BFCache 통합 검증(§13, PR #152 병합), 3A 안전 경계·정산 시험 보완(§13.8)** · **D4-4A 저장 경쟁·초기화 실패 안전성 검증(§14, PR #153 병합, 제품 코드 변경 0), 독립 검수 CONDITIONAL 후속 판정 조건 강화(§14.10)** · **D4-4B 환경 호환성·배포 안전성 검증(§15, PR #154 Draft, 제품 코드 변경 0)** · D4-5 미착수(별도 승인) · 실제 저장 권위 활성화 미승인  
기준 main: `cc748223f25180968df6af84e6aa7f3db5c45b81` (SAVE-01D3 / PR #148 병합)  
선행: SAVE-01A~D3 병합 완료  
목표: 이미 구현된 저장 엔진을 실제 제품 시작 조립과 문서 생명주기에 연결할 수 있는지, 공개 저장 권위를 비활성으로 유지한 별도 검증 산출물에서 입증한다.

## 0. 조율자 요약 및 확정 결정

D4는 새 저장 엔진을 만드는 단계가 아니다. `js/app/save-entry.js`의 `startSave()`, `js/app/save-startup.js`의 marker·DB 탐색 및 legacy 진입, `js/app/save-migration.js`의 명시적 전환, `idb-store.js`·`session.js`의 guard와 생명주기를 실제 앱 조립에 연결할 수 있는지 검증한다. 기존 `main.js`는 현재 동기적으로 localStorage store를 생성한 뒤 복구 projection·저널 정리·persistence·slots·session·collections·UI를 조립한다. D4-0은 이 순서를 정확히 조사하고 최소 변경 경계를 제안한다.

### 사용자·조율자 결정 — D4 기본 정책

1. **초기화 실패 증거: A — 현 스키마 유지.** D4에서 pending migration intent나 새 marker/schema를 추가하지 않는다. 기존 versionchange의 원자성과 legacy 원문 불변을 장애 주입으로 입증한다. 이 결정은 E에서 모든 저장소가 함께 삭제된 뒤 stale legacy로 시작할 수 있는 위험까지 자동 승인한다는 뜻은 아니다. 해당 위험은 E의 별도 승인 게이트로 남긴다.
2. **공개 제품: 기존 localStorage 유지.** D4 동안 공개 entry는 기존 LS 저장 경로를 유지하고 IDB open·migration·전환 UI를 노출하지 않는다. 신규 시작 통합은 비공개 검증 entry/build에서만 실행한다.
3. **검증 우선순위: Chromium 데스크톱 우선.** P0는 Chromium 데스크톱 HTTP(S), GitHub Pages 배포 산출물, 두 탭 경쟁, 네이티브 BFCache다. P1은 Firefox와 WebKit의 핵심 저장 호환성, P2는 모바일·설치형 PWA의 추가 환경 및 제한 조건이다. 관측하지 않은 행은 PASS로 기록하지 않는다.
4. **개발 순서: 순차 체크포인트.** D4-0 조사 후 승인, D4-1 시작 조립과 D4-2 hold 경로는 하나의 구현 단위로 함께 완성, 이후 D4-3 생명주기, D4-4 경쟁·호환, D4-5 독립 검증 순서로 진행한다.

### A 정책의 정확한 실패 의미

`createMigratedAuthority()`는 IDB의 head와 migration-source를 하나의 versionchange transaction에서 생성한다. transaction이 abort되면 둘 다 commit되지 않는다. migration marker는 이 초기화·재개방 검증·legacy 원문 재확인 뒤에 별도로 기록된다. 따라서 초기화 transaction 자체가 실패한 경우 DB와 marker가 모두 없더라도 기존 localStorage 원문이 byte-for-byte 보존됐음을 확인할 수 있다면 legacy 재시작은 데이터 손실 없는 이전 권위의 지속으로 볼 수 있다. D4-0/D4-4에서 이를 직접 주입해 증명해야 한다.

다른 위험은 **성공적으로 IDB 전환한 뒤 IDB DB와 marker가 모두 외부에서 삭제된 경우**다. 현 스키마는 이를 신규 설치와 구별할 영속 흔적을 갖지 않는다. 기존 localStorage 원문은 migration 이후 변경되지 않으므로 IDB에서 이후 저장한 최신 상태를 포함하지 않을 수 있다. 따라서 이 경우 legacy로 조용히 재시작하는 것은 잠재적 최신 데이터 손실이다. 현재 스키마로 이 상태를 탐지할 수 없음을 D4 결과에 명시하고, E 승인 전 이 위험의 수용 여부를 다시 결정한다. 수용할 수 없으면 E를 보류하고 B(pending intent 또는 동등한 영속 증거)를 별도 프로토콜로 설계·승인한다.

**B는 D4 범위 밖이다.** 별도 승인 전에는 marker 형식, DB schema, 기존 저장 자료, 전환 프로토콜을 변경하지 않는다.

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

현재 공개 `main.js`는 파일 상단에서 동기적으로 `createStore({ area, locks, tab })`를 만들고, `previewRecovery()` 및 저널 정리 후 persistence, slots, session, collections, UI를 순서대로 조립한다. 이 top-level 실행은 저장 시작 판정이 비동기인 `startSave()`와 바로 호환되지 않는다. D4-0은 저장소 조립 블록과 그 이후 전역 초기화의 경계를 추적해, 최소한의 공통 앱 조립 함수 또는 동등한 seam을 제안해야 한다.

### 권장 아키텍처

- 앱의 UI·게임·세션 조립 코드는 한 벌만 유지한다.
- 공개 제품 entry와 비공개 검증 entry는 **build-time에서 시작 공급자만 선택**한다.
- 공개 entry는 현재 localStorage 시작 공급자를 유지한다. D4 검증 entry는 `startSave()`를 await한 결과를 공통 조립부에 전달한다.
- 런타임 query, localStorage flag, window 전역, 개발 메뉴로 제품 동작을 전환하지 않는다.
- 두 entry가 `main.js`의 앱 조립 코드를 복제하지 않게 한다. 별도 adapter 계층이나 범용 DI framework를 도입하지 말고, 기존 함수·객체 계약을 재사용한다.
- **D4-0 확정(§11 Q1)**: 비공개 entry가 `startSave()` 결과를 작은 인계 모듈에 넘긴 뒤 `main.js`를 동적 import한다. 공개 build에서는 인계 모듈이 `null`을 돌려주어 기존 localStorage 경로가 그대로 실행된다. main.js 전체 함수화는 하지 않는다. top-level await는 공개·비공개 번들(esbuild iife·es2020)에서 쓸 수 없다([D4-0 보고서 §8.1](SAVE_01D4_D0_INVENTORY.md)).

### 시작 결과별 계약

| 결과 | 허용되는 조립 | 금지되는 동작 |
|---|---|---|
| `legacy` | `startSave()`가 이미 확보한 legacy lease와 store를 그대로 사용하고, 공통 앱 조립부에 전달 | 두 번째 legacy store 생성, lease 없는 쓰기, IDB open |
| `idb` | `startSave()`가 반환한 IDB store 하나를 모든 persistence/session/collections에 주입 | 별도 LS write store, IDB 이중 연결, legacy fallback |
| `hold` | 읽기 전용 상태·복구 수집·파일 내보내기 전용 경로 | Game 생성·편집·저장·설정 정규화 쓰기·저널 복구/삭제·공유 링크 자동 시작·일반 백업 restore·takeover |
| 시작 중 오류/취소 | 쓰기 없는 안전 화면 또는 명시적 시작 실패 | 기존 LS로 조용히 되돌아가기, 부분 초기화 정리, 자동 migration 재시도 |

현재 `startSave()`의 legacy store와 기존 `createStore`가 동일한 앱 조립 계약을 제공하는지 D4-0에서 메서드·반환값·이벤트·동기성·lease 수명까지 대조한다. 차이가 있으면 adapter를 먼저 만들지 말고 실제 호출자가 요구하는 최소 차이만 목록화해 D4-1 설계 승인으로 넘긴다. legacy 결과가 반환한 store를 무시하고 기존 `createStore`를 다시 만드는 것은 금지한다.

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

| 상황 | 다음 시작의 관측 | 정책 |
|---|---|---|
| migration 초기 IDB versionchange abort, DB 부재, marker 부재, LS 원문 보존 | legacy 후보 | 기존 LS가 유일한 권위였음을 장애 시험으로 입증한 경우에만 lease 획득 후 legacy 지속 |
| IDB 초기화 transaction 성공, 검증 완료, marker 일치 | idb | IDB만 사용 |
| DB만 존재하거나 marker만 존재 | hold | 쓰기 금지, 복구 자료만 읽기 |
| marker/head/source epoch 불일치 또는 손상 | hold | 쓰기 금지 |
| marker/DB 접근 거부·blocked·timeout | hold | 쓰기 금지 |
| IDB 초기화 이후 검증 또는 marker 기록 실패로 DB만 남음 | hold | legacy fallback 금지 |
| BFCache 복귀 후 재검증 전/실패 | hold 또는 reload-required | 재검증 완료 전 쓰기 금지 |
| IDB 전환 이후 DB와 marker가 모두 외부에서 삭제됨 | 현 스키마로 legacy 후보와 신규 설치 구별 불가 | 잠재적 stale legacy 위험. E 별도 승인 전 활성화 금지 |
| 중복 시작·취소·늦은 async 결과 | 기존 시작 세대만 유효 | 오래된 결과의 앱 조립·쓰기 권한 획득 금지 |

### A 정책의 검증 종료 조건

- IDB 초기화 transaction의 head/source 생성이 원자적임을 abort 주입으로 입증한다.
- 초기화 transaction 실패 전후 localStorage 원문 전체가 byte-for-byte 동일함을 입증한다.
- marker 기록 실패 시 DB가 남으면 새 시작이 반드시 hold로 분류됨을 입증한다.
- marker/DB 불일치에서 legacy store가 생성되거나 쓰기되는 경로가 0임을 입증한다.
- 성공적 IDB 사용 이후 DB와 marker가 함께 사라진 경우의 미탐지 한계를 명시하고, E에서 사용자 승인을 받기 전 공개 활성화하지 않는다.

B(pending intent)는 이 미탐지 위험을 다루는 대안일 뿐, D4에서 임의로 추가하지 않는다.

## 7. 지원 환경·배포·철회 검증

지원 행렬은 실제 관측한 결과만 PASS로 표시한다.

### P0 — D4의 우선 검증 범위
- Chromium 데스크톱, HTTP(S).
- 실제 GitHub Pages 배포 산출물. 단 비공개 D4 build의 Pages 검증은 **별도 hostname의 격리 환경**에서만 한다. 같은 `armydoyun.github.io` 아래의 다른 저장소 경로는 같은 origin이라 인정하지 않는다. 확보하지 못하면 그 행은 미완료로 기록한다(§11 Q3).
- opener 유무를 구분한 두 탭 경쟁 및 저장 authority 확인.
- 네이티브 BFCache 뒤로/앞으로 왕복과 trusted/persisted event 기록.
- 공개 제품 build와 비공개 검증 build의 진입·저장 동작 분리.

### P1 — P0 종료 후 핵심 호환성
- Firefox 및 WebKit의 저장 시작, Web Locks, IDB blocked/versionchange, BFCache 핵심 동작.
- 각 브라우저에서 실제 관측한 기능만 지원으로 판정한다.

### P2 — 추가 환경 및 제한 조건
- 모바일·태블릿·설치형 PWA, orientation, offline 재시작.
- `file://`, 비보안 HTTP, storage denied, private/restricted profile.
- 업데이트 전 구버전 탭·다운로드 HTML·캐시된 PWA, 배포 rollback, origin/path 차이.

P2 항목은 진단·지원 범위 결정 대상이며 모두를 지원할 것을 전제하지 않는다. 검증하지 못한 환경은 UNSUPPORTED 또는 NOT TESTED로 구분하고 PASS로 올리지 않는다.

### 배포·철회 원칙
- D4 산출물은 비공개 검증용이다. 공개 사용자가 전환 UI나 새 권위를 선택할 수 없다.
- 공개 단일 HTML의 기존 저장 경로 및 기존 데이터는 D4 동안 보존한다.
- rollback 시 기존 LS 데이터가 계속 유효한지, 이미 전환한 프로필에서 구버전 번들이 최신 IDB 상태를 읽지 못할 수 있음을 명시한다. 자동 역마이그레이션은 금지.
- E 승인 전 공개 배포·전환 노출은 하지 않는다.

## 8. 구현 체크포인트

| 체크포인트 | 산출물 | 종료 조건 |
|---|---|---|
| D4-0 설계/계약 inventory — **완료** | 시작 호출 그래프, store interface 비교, write inventory, 실패 행렬, 최소 공통 조립 경계 제안([보고서](SAVE_01D4_D0_INVENTORY.md)) | 코드 변경 없이 조사 보고서 작성, 조율자 독립 검토 반영(§11) |
| D4-1 + D4-2 시작 조립·hold | build-time 비공개 검증 entry, 공통 main 조립부, 단일 store 주입, 읽기 전용 hold 화면 | legacy/idb/hold 분기에서 실제 공통 조립 검증, hold의 모든 쓰기 차단 |
| D4-3 lifecycle | 실제 pagehide/pageshow 및 BFCache 검증 | native event evidence와 stale generation 시험 |
| D4-4 경쟁/호환 | multi-tab, migration race, backup, old bundle, environment matrix | 지원 행별 PASS/CONDITIONAL/UNSUPPORTED 근거 |
| D4-5 독립 검증 | 별도 검증 산출물, 원자료, 동일 SHA CI | 조율자 독립 검토, 미해결 안전 결함 0 |

D4-0은 **읽기 전용 조사 작업**이었고 완료됐다. `main.js`, 저장 모듈, build 설정, 테스트를 수정하지 않았다. 다음 작업은 D4-1 + D4-2이며, 조율자의 추가 승인 후 별도 작업으로 시작한다. 이후 각 체크포인트도 별도 검토 후 진행한다.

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
- 단일 HTML·Pages build 검증. 공개 번들은 인계 모듈 연결로 생기는 최소 차이를 허용하며 **이전 번들과의 바이트 동일성을 요구하지 않는다**. 대신 기존 LS 동작 유지, 공개 번들의 IDB·migration 코드 미포함, 일반 시작 IDB open 0회, 기존 공개 제품 시험 전체 통과를 확인한다(§11).
- update/offline/rollback/old document 시나리오의 실제 증거.
- 스크린 리더/실기기/미검증 브라우저는 실제 검사 전 PASS로 쓰지 않는다.

### 필수 CI
AGENTS.md 기준: eslint(0 warnings), typecheck, prettier check, unit, browser. 추가로 build 및 build:pages. 최종 SHA에서 전체 CI가 성공해야 한다. 기존 시험을 제거·완화하지 않는다.

D4 완료는 '모든 환경에서 활성화 가능'을 뜻하지 않는다. 각 지원 행의 근거, 보류 사유, E에서 필요한 사용자 선택을 제시하고, 미해결 안전 결함 0건이어야 한다. 실제 저장 권위 활성화 및 전환 UI 노출은 E의 별도 사용자 승인 전까지 금지한다.

## 10. 확정된 정책 및 다음 단계

다음 정책은 D4 설계의 기본값으로 확정한다.

- A: 현 marker/DB schema 유지. pending migration intent는 D4에서 추가하지 않는다.
- D4 동안 공개 제품은 기존 localStorage 저장 경로를 유지한다. 공개 IDB open 및 migration UI는 0회/미노출이어야 한다.
- P0는 Chromium 데스크톱 HTTP(S), GitHub Pages, 두 탭 경쟁, 네이티브 BFCache다. P1 Firefox/WebKit, P2 모바일·PWA 및 제한 환경 순서로 확대한다.
- D4-1과 D4-2는 공통 앱 조립을 기준으로 한 구현 단위로 함께 완성한다.
- D4-0은 코드 수정 없는 조사·보고서만 수행한다.

### D4-0 종료 보고서 필수 내용

1. `main.js`의 저장 시작부터 첫 UI/게임 화면까지 호출 그래프.
2. 시작 시점 및 첫 화면 전후의 모든 저장 읽기·쓰기·정규화·비동기 예약 목록.
3. 기존 `createStore`와 `startSave()`가 반환하는 legacy/IDB store의 API·동기성·이벤트·lease 수명 비교표.
4. `previewRecovery`, journal `keepAsync`, persistence, slots, session, collections, settings apply, incoming link, Game mount, pagehide를 포함한 write inventory와 gate 여부.
5. 공통 앱 조립부를 추출할 최소 seam과 공개/비공개 build entry 분리 제안. 앱 조립 코드 복제·범용 adapter 도입은 피한다.
6. D4-1/D4-2에서 수정할 파일 목록, 위험·대안·테스트 계획.
7. migration 초기화 abort 원자성 및 LS 원문 보존을 검증할 시험 시나리오. 이 단계에서는 시험을 실행하거나 코드를 수정하지 않고 기존 시험 근거와 추가 필요 시험을 구분한다.
8. E에서 별도 승인해야 할 DB+marker 동시 소실 위험 및 A 정책의 잔여 한계.

D4-0은 조율자 검토가 끝나기 전 구현으로 넘어가지 않는다. 실제 저장 권위 활성화(E)는 이 설계와 D4 검증의 완료만으로 승인되지 않으며, 사용자 별도 승인이 필요하다.

## 11. D4-0 결과로 확정된 정책 (조율자 독립 검토)

근거와 코드 위치는 [D4-0 보고서](SAVE_01D4_D0_INVENTORY.md) §2~§12, 구현 주의는 같은 보고서 §13에 있다.

| # | 확정 정책 |
|---|---|
| Q1 시작 통합 | 후보 D: 작은 인계 모듈에 startup 결과를 전달하고 `main.js`를 동적 import한다. main.js 전체 함수화, adapter·registry·event bus 등 추가 추상화는 하지 않는다. 공개 build에서 인계 모듈은 기본 상태(`null`)를 돌려주고 기존 localStorage 경로를 유지한다. |
| Q2 실제 전환 UI | 비공개 D4 build에 기존 legacy → IDB 전환 UI를 포함하고, 실제 `migrateSave`·`startSave` 경로를 쓴다. IndexedDB 레코드·marker를 시험이 직접 만들어 IDB 상태를 흉내 내는 것으로 대체하지 않는다. 전환 UI와 migration 관련 모듈은 비공개 entry에서만 import한다. main.js의 정적 import가 공개 build에 IDB·migration 코드를 넣지 않게 한다. |
| Q3 검증 환경 | 실제 사용자 저장 자료와 완전히 분리된 origin만 쓴다. 개발·반복 시험은 localhost, Pages 검증은 별도 hostname의 격리된 시험 환경이다. 공개 Pages에 비공개 D4 build를 배포하지 않는다. 같은 `armydoyun.github.io` 아래의 다른 저장소 경로는 별도 origin이 아니다. 별도 origin을 확보하지 못하면 해당 Pages 검증은 미완료로 기록한다. |
| Q4 legacy lease 대기 | 무한 대기 금지. 초기 제한은 10초이고, 실제 대기 시간을 계측해 D4-1에서 최종값을 정한다. 시간 초과 시 hold에 들어가고, 자동 fallback·자동 재획득 없이 사용자에게 대기 실패와 재시작을 안내한다. 일반 취소와 시간 초과의 원인을 가능하면 구분해 기록한다. 시간 제한 signal은 lease 수명 signal과 분리하고 시작 뒤 해제해야 한다(보고서 §13 주의). |
| Q5 BFCache 복귀 | pagehide에서 legacy lease가 폐기된 뒤 BFCache로 돌아오면 자동 재획득하지 않고 다시 열기가 필요한 상태로 처리한다. 재검증이나 새 문서 시작 전에는 쓰기 권한을 복구하지 않는다. |
| Q6 IDB intent 쓰기 | `preserveLegacySaves()`의 시작 intent 쓰기는 현 프로토콜 그대로다. D4-1 검증 계획에서 prepare 횟수, commit/noop 횟수, head put 횟수, 첫 화면 전후 쓰기 횟수, 실제 데이터 변경 여부를 계측한다. |
| Q7 build 계약 시험 | 새 D4 entry를 기존 build·module contract 시험의 필수 진입점 목록에 추가한다(허용 목록 완화 아님). 공개 번들의 IDB 관련 금지 문자열, migration 코드 비노출, `window.test*` 계열 전역 비노출, 공개 시작 경로의 IDB open 0회 검사는 그대로 둔다. |
| Q8 초기화 실패 시험 | 보고서 §9.4의 M1~M5는 D4-4에서 구현·실행한다. A 정책의 안전성 종료 조건이므로 E 활성화 전 반드시 완료한다. 기존 시험을 제거하거나 단언을 완화하지 않는다. |

다음 작업: D4-1 + D4-2는 §12에 결과를 기록했다. D4-3·D4-4·D4-5는 조율자 별도 승인 전 시작하지 않는다.

## 12. D4-1/D4-2 구현 결과 (PR #151, 병합)

기준 main `a58e50125f7e366b0d9727cf5b7fa95b921c05c7`(PR #150 병합, main CI 성공). 브랜치는 세션 push 제한 때문에 권장 이름(`feature/save-01d4-startup`) 대신 `claude/youthful-einstein-9ejgyu`를 썼다. 원자료와 재실행 명령: [evidence/save-01d4](evidence/save-01d4/README.md).

### 12.1 구현한 경계 (사실)

| 항목 | 구현 |
|---|---|
| 인계 모듈 | `js/app/startup-handoff.js` — 실행 import 0(타입만). 상태 `public → waiting → ready → closed`. `takeStartup()`은 공개에서 `null`, 비공개에서 인계 전이면 **예외**(공개 localStorage 경로로 조용히 떨어지지 않음). 한 번만 꺼낼 수 있고 늦은·중복 인계는 거절 |
| `main.js` seam | `const startup = takeStartup(); const store = startup?.store ?? createStore(…)` 한 줄과, `startup`이 있을 때 `requestRecovery`·`requestSwitch`를 인계 콜백으로 바꾸는 블록. `previewRecovery`·저널 복구는 `store.kind === "legacy"`일 때만. 함수화·중복 조립·adapter 없음 |
| 비공개 진입점 | `js/bundle-d4.js`(Worker 분기 유지, `currentScript`를 비동기 전에 포착) → `js/startup-d4.js`의 `startD4(() => import("./main.js"))`. `npm run build:d4` → `deploy-d4/index.html`(iife·es2020, top-level await 없음). Pages workflow·CI 업로드에 넣지 않음, `--pages --d4`는 실패 |
| 시작 제한 | `START_LIMIT_MS = 10_000`. 문서 수명 signal과 분리된 제한 signal을 `AbortSignal.any`로 합쳐 `startSave`에만 넘기고, 판정 즉시 타이머를 지운다(lease 수명에 묶이지 않음). 초과 → hold(`stalled`/`timeout`), 자동 fallback·재획득 없음 |
| pagehide | 시작부터 capture로 관측. 판정 전 → 시작 취소(`cancelled`, 늦은 결과는 닫고 조립하지 않음). legacy 실행 중 → 수명 abort로 lease 반납(C1). idb 실행 중 persisted → `requireRevalidation()` |
| Hold | `data-screen="hold"`, main.js 조립 0. `#start-panel`(제목·설명)과 기존 `mountSaveStatus({ store: null, hold })` 재사용. 가능한 일: 상태 정보, 출처별 복구 보기·복구 파일 받기(읽기 전용, 이미 abort된 signal에 막히지 않음), 정책상 허락될 때 다시 열기(`mismatch`는 D3 정책대로 다시 열기 없음). 새 hold 원인 `stalled`(timeout·cancelled·startup-error·assembly) |
| 전환 | 비공개 진입점의 `mounted` 콜백(1/2A 전에는 `switcher`)이 돌려주는 함수가 `mountSaveSwitch` + 실제 `runSwitch`·`migrateSave`를 연결한다(legacy에서만). 성공 경로 시험은 IDB 레코드를 직접 만들지 않는다 |
| 계약 시험 | `module-contracts`: 두 bundle을 필수 진입점으로, 비공개 전용 모듈(PRIVATE_ONLY)에 `main.js`·공개 bundle이 닿으면 실패, 인계 모듈 실행 import 0. 금지 규칙은 그대로(완화 없음) |

### 12.2 실행한 시험

- unit: `startup-handoff`(5), `module-contracts`·`module-graph`(진입점 추가 사례 포함), `build`(D4 분리·Pages 비포함·`--pages --d4` 실패).
- browser: `tests/browser/save-d4.test.mjs` — 실제 `deploy-d4` 산출물을 격리 localhost origin에서 연다.
  - 시작 경계 1~9: 판정 전 쓰기 0(LS·sessionStorage·IDB put/add/delete·DB 생성) · lease 하나·store 하나 · hold에서 일반 조립 0·링크 미실행·키 입력 무반응 · hold에서 LS set/remove·IDB 영속 쓰기·DB 생성 0 · sessionStorage 변경 0 · 취소·시간 초과·늦은 결과 차단 · 10초 넘게 쓰기 권한 유지 · 시간 초과 뒤 복구 파일 받기 · Worker 안에서 시작·조립 없음.
  - 전환·동등성: 실제 전환 UI → 새 문서가 IDB로 시작, 설정·기록·라이브러리·현재 판·백업 v1/v2·원문·marker·source·head·revision 대조, 링크·Worker, persisted pagehide 뒤 head put 0.
  - hold 화면 1280·390·320px: 가로 넘침 0, 버튼 가운데 맞춤, 머리글 자리 유지, Tab 순서는 `#save-alert`·`#start-status`뿐.
- 기존 회귀: main.js 문자열을 바꾸는 시험 helper 두 곳(`tests/browser/helpers/save-product.mjs`, `save-authority.test.mjs`의 `useProductIdb`)은 앵커만 새 seam으로 옮겼다. 단언은 그대로이고 `takeStartup()` 선행을 추가로 단언한다.
- 공개 회귀: 공개 시작 IDB open 0·IDB/migration 문자열 비노출·`window.test*` 비노출 시험은 그대로 통과.
- 전체 로컬 검증(코드 HEAD `911bf6b`): lint · typecheck · format:check 통과 · unit 668/668 · browser 406/406 · `build`·`build:pages`·`build:d4` 성공. 같은 HEAD의 PR CI(lint·unit·browser·build·all checks pass) 성공.

### 12.3 계측 (Chromium 158, 격리 localhost, 한 컨테이너)

| 지표 | 값 |
|---|---|
| legacy lease 대기(20회, 단독 실행) | 최소 1.0 · 중앙 1.3 · p95 4.3 · 최대 4.4 ms |
| `starting` → `menu` 판정(20회, 단독 실행) | 최소 31.7 · 중앙 33.9 · p95 40.4 · 최대 47.8 ms |
| 같은 측정, 전체 browser 시험과 동시 실행(부하) | lease 대기 중앙 1.2 · 최대 24.3 ms · 판정 중앙 55.9 · 최대 109 ms |
| 판정 전 쓰기 | 0 (20회 모두) · 첫 화면 뒤 1초 안 쓰기 0 |
| hold(marker만) | IDB 탐색 open 2 · DB 생성 0 · 쓰기 0 |
| 시간 초과 | `starting` 뒤 10,002 ms에 hold (lease 요청은 33 ms) |
| IDB 시작(Q6) | 첫 화면까지 쓰기 0 · prepare 1 · commit 0 · noop 1 · head put 0 · LS 0 · sessionStorage 0 · head revision 변화 없음(데이터 변경 없음) |
| IDB persisted pagehide | 뒤따르는 put 0 |

`preserveLegacySaves()`의 시작 intent(prepare → noop)는 현 프로토콜 그대로 두었다(최적화하지 않음).

**Q4 최종값 제안: 10초 유지.** 정상 대기는 부하 아래서도 최대 24.3 ms라 10초는 400배 넘는 여유다. 다른 탭의 전환(배타 lease) 중 실제 대기 시간은 측정하지 않았다 — D4-4에서 M1~M5와 함께 잰다.

### 12.4 공개 산출물 차이

바이트 동일은 요구 사항이 아니다. `deploy/index.html` 478.3 KB(a58e501, js 398.2·css 67.3) → 479.5 KB(js 399.1·css 67.7).

- 의도한 차이: `takeStartup`과 그 오류 문자열, `main.js` seam(`startup` 분기), `css/shell-home.css`의 starting/hold 규칙(공용 CSS), `save-view.js`의 `stalled` 글(공유 모듈이라 공개에도 들어감).
- 공개에 들어가지 않음: `expectStartup`·`handStartup`(tree-shake), `startup-d4.js`, 전환·IDB·migration 모듈.
- 불필요한 차이: 확인한 것 없음.

### 12.5 시험하지 않은 환경과 남은 위험

- 미시험: Firefox·WebKit, 모바일 기기, 설치(PWA), 네이티브 BFCache 왕복(D4-3), 초기화 실패 M1~M5(D4-4), 별도 hostname Pages(Q3 — 별도 origin 미확보, **미완료**), 화면 읽기 프로그램.
- 남은 위험:
  - ~~조립 실패 경로에서 저장 상태 창이 두 번 장착될 수 있다~~ → 1/2A에서 수정·시험했다(§12.6).
  - ~~조립 실패 보류의 다시 열기가 확인 없이 바로 새 문서를 연다~~ → 1/2B에서 D3-R3 확인 흐름으로 바꿨다(§12.8).
  - R10, D5는 D4-0 보고서의 한계 그대로다.
  - 계측은 한 컨테이너·한 브라우저의 소표본이다.


### 12.6 D4-1/2A — 부분 조립 실패 경계 (P1-8)

조율자 CONDITIONAL(검토 HEAD `f5eea3b`) 후속이다. Q4 10초는 승인됐다.

**조사.** `launch()`는 esbuild의 지연 초기화로 `main.js`와 main.js만 쓰는 모듈을 평가한다. main.js 본문에는 top-level await가 없다. 그래서 동기 예외는 모두 `launch()`의 거절로 오고, 그 앞에서 걸어 둔 리스너·DOM·비동기 작업은 남는다. 실패 지점은 넷으로 나뉜다.

| 지점 | main.js가 만든 것 | 판별 |
|---|---|---|
| 인계 전(`before-main`) | 없음 — main.js만 쓰는 모듈 초기화 중이거나 `takeStartup()` 전 | `cancelStartup()`이 "꺼내지 않은 인계가 남아 있었다"(`true`)를 돌려준다 |
| 세션 전(`before-session`) | store를 받았다. legacy는 `previewRecovery`와 저널 복구(`keepAsync`) 접수 | `recovery` 호출 없음 |
| 세션 뒤(`after-session`) | 세션·즐겨찾기 이력 store, 화면(`mountHome`·`mountGame`), 판 키(`document` keydown)·DOM 리스너. IDB면 시작 intent(`preserveLegacySaves`) 접수 | `recovery`는 불렀고 `mounted`는 부르지 않았다 |
| 저장 상태 창 뒤(`after-status`) | 위에 더해 `mountSaveStatus`(store 구독·`#save-alert` 클릭·이탈 경고), pagehide 저장, 그 뒤 storage·focus·visibility·pageshow·뒤로 가기·첫 링크(Worker 생성)·hashchange | `mounted`까지 불렀다 |

1/2 구현의 문제는 세 가지였다. 첫째, 실패하면 main.js의 저장 상태 창이 남은 채 보류용 창을 하나 더 달았다(창 두 벌, 옛 창의 다시 저장·인수·백업 동작이 남는다). 둘째, IDB는 `close()`가 진행 중인 작업을 멈췄다. 셋째, 세션은 닫히지 않았다.

**수정(최소).** main.js 변경은 두 군데다. 기존 `if (startup)` 블록을 세션 생성 직후로 옮겼고, `startup.recovery({ session, captureScreen })`가 그 자리에서 불린다. 저장 상태 창을 단 직후에 `startup.mounted({ announce, saveStatus })`를 부른다. 이 콜백은 legacy 전환 여는 함수도 돌려준다(`switcher` 대체). 함수화, lifecycle manager, 이벤트 버스, adapter, 모듈별 dispose는 없다. 실패하면 `js/startup-d4.js`가 다음 순서로 멈춘다.

1. **옛 저장 상태 창을 먼저 물린다.** `saveStatus.retire()`로 알림·이탈 경고를 끄고, `#save-status`·`#save-alert`를 같은 빈 요소로 바꿔 옛 클릭·닫기 처리를 끊는다. 순서가 중요하다: 아래 lease 반납이 legacy store를 `failed`로 바꾸며 알리므로, 먼저 물리지 않으면 옛 창이 열리고 "저장 실패"를 알린다(변이 `abort-before-retire`로 확인).
2. **새 쓰기를 받지 않는다.**
   - `session.leave()`: 다시 열기와 같다. IDB 전환은 접수가 `failed`가 되고, 세션 저장 경로는 쓰기를 생략한다.
   - legacy: `lifetime.abort()`. C1 pagehide와 같은 lease 반납이라 이 뒤 LS 쓰기는 거절되고 저널은 남는다.
   - IDB: 연결을 닫지 않는다. 이미 받은 작업은 제 결과로 끝나고, 연결은 문서가 끝날 때 브라우저가 닫는다.
   - `requireRevalidation()`은 쓰지 않았다. 이미 prepare한 시작 intent의 head 단계를 막아 pending 기록을 남기기 때문이다(아래 시험의 정산을 바꾼다).
   - 세션 밖에서 쓰는 곳(즐겨찾기·완료 이력)은 화면 명령뿐이고, 그 화면은 빠진다.
3. **같은 보류 화면(원인 `assembly`, 정상 시작 보류 `stalled`와 구분)**
   - `body[data-halted]`(CSS)가 있으면 `data-screen`과 상관없이 첫 화면·게임 화면이 빠진다.
   - 늦은 main.js 처리가 `data-screen`을 바꾸면 곧바로 `hold`로 되돌린다. 판 키·뒤로 가기 처리는 `data-screen`을 보고 움직이므로 함께 멈춘다.
   - `hashchange`·`popstate`는 시작부터 건 capture 리스너가 막는다.
   - 패널 `data-hold-reason="assembly-<지점>"`.
4. **복구 파일.**
   - 인계 store(IDB)가 있으면 담는다. 세션을 받은 뒤 실패했으면 그 세션 메모리와 판 화면도 담는다.
   - 받지 못한 것은 `not-available`, 판 화면을 읽지 못하면 `partial`로 남는다(완전하다고 쓰지 않는다).
   - 자동 reload·LS fallback·권위 재획득은 없다.

**실제 산출물 장애 주입**(`tests/browser/save-d4.test.mjs` "조립 실패" 5개)
- 주입 방법
  - 시험이 `addInitScript`로만 심는다. 시작이 main.js로 넘어간 순간부터 브라우저 호출 하나를 한 번 실패시킨다.
  - `Object.freeze`(main.js만 쓰는 모듈 초기화 → `before-main`) · `matchMedia("(max-width: 680px)")`(`after-session`) · `window.addEventListener("storage")`(저장 상태 창 바로 뒤 → `after-status`) · `document.querySelector('link[rel="manifest"]')`(모든 리스너·첫 링크 뒤의 맨 끝 → `after-status`, legacy·IDB).
  - `before-session`은 외부 주입 지점이 없어 재현하지 않았다. 그 구간의 브라우저 호출은 store가 예외를 삼킨다. 판별과 처리는 `before-main`·`after-session`과 같은 코드다.
- 공통 확인
  - 보류 원인·지점.
  - 저장 상태 창 한 벌. 실패 뒤 저절로 열린 창 0, 조립 실패 안내 밖의 알림 0. 동작은 복구와 다시 열기뿐.
  - Tab·판 키·단축키·hashchange 링크·popstate로 일반 화면에 다시 들어가지 않는다. 자동 reload 없음.
  - 실제 다운로드한 복구 파일을 `readRecoveryFile`로 읽는다.
  - 원문·marker 그대로, lease 반납 뒤 재요청 0.
- 실패 전 접수와 실패 뒤 작업 구분(원자료 `D4-EVIDENCE assembly-*`)
  - 실패 전 접수: IDB 시작 intent 하나가 실패 뒤 `pending → noop → 정리`로 끝났다. head put 0, 지우거나 commit으로 꾸미지 않았다.
  - 실패 뒤 새 작업: 키 입력·pagehide·늦은 링크 생성(실패 뒤 Worker 결과가 게임 화면으로 바꾸려 함)으로 생긴 prepare·head put·LS 쓰기 0.
- 변이 8개(세션 닫기·창 물리기·요소 교체·화면 고정·링크 차단·lease 반납을 하나씩 빼거나, IDB `close()` 추가, 반납·물리기 순서 바꾸기)를 모두 검출했다: [assembly-mutations.txt](evidence/save-01d4/assembly-mutations.txt).

**검증(코드 HEAD `cb37d39`)**
- lint·typecheck·format:check 통과 · unit 669/669 · browser 411/411(새 조립 실패 5개 포함) · `build`·`build:pages`·`build:d4` 성공.
- 공개 산출물 479.5 KB → 480.0 KB. 의도한 차이: 공유 모듈의 `assembly` 안내 글, 공용 CSS `data-halted` 규칙, main.js seam(`startup.mounted` 호출 위치), `cancelStartup` 반환값.
- 조립 실패 경계 코드(`assembly-` 지점·요소 교체·화면 고정)는 비공개 산출물에만 있다. 공개 IDB 문자열 0.

**남은 한계**
- `before-session`의 실제 재현은 없다(위).
- 이미 걸린 main.js의 비동기 처리(판 생성 결과 등)는 실행된다. 화면·저장·입력으로 이어지지 않을 뿐이고, 판 화면 상태(DOM)는 숨은 채 바뀔 수 있다.
- 실패한 IDB 문서의 연결은 문서가 끝날 때까지 열려 있다. 다른 문서의 version 변경은 `versionchange`로 이 연결을 닫는다(기존 동작).
- ~~조립 실패 문서에는 이탈 경고가 없다~~ → 1/2B: 새 방식(IDB)으로 시작한 문서는 D3 정책대로 위험이 있는 동안만 경고한다. 옛 방식은 D3 정책대로 경고를 쓰지 않는다(§12.8).

### 12.7 명시적 다시 열기와 문서 폐기 (P2-6)

조사만 했고 코드는 바꾸지 않았다.

| 경로 | 새 쓰기 | 이미 받은 작업 | legacy lease | IDB 연결 |
|---|---|---|---|---|
| 문서 폐기(탭 닫기·이동·새로고침) | main.js pagehide 저장(`game.persist`)이 마지막으로 접수될 수 있다 | 끝까지 가는지 브라우저 문서 해제에 달렸다 | 시작 entry의 capture pagehide가 반납 | 시작 entry는 닫지 않는다. 문서가 사라질 때 브라우저가 닫는다 |
| 저장 상태 창의 다시 열기(`reloadApp`) | 이 문서에서 처음 `session.leave()` → 그 pagehide 저장도 생략 | 위와 같다(멈추지 않는다) | 위와 같다(pagehide) | 위와 같다 |
| 전환 뒤 다시 열기(`mountSaveSwitch.onReload`) | 세션은 전환 seal에서 이미 닫혔다 | 전환이 정산했다 | 전환이 반납(`releaseLease`) | 전환 결과(새 판정)의 연결만 `close()`한 뒤 reload |
| 조립 실패 보류의 다시 열기 | 이미 닫혔다(§12.6). 1/2B부터 확인 안내를 거친 뒤에만 연다(§12.8) | 위와 같다 | 이미 반납 | 위와 같다 |

`reloadApp()`에 `started.close()`를 더하지 않는다. IDB의 `close()`는 진행 중인 작업을 멈추고 결과를 알 수 없게 만든다. legacy는 같은 문서의 pagehide가 lease를 이미 거둔다. 따라서 명시적 다시 열기와 문서 폐기의 차이는 하나뿐이다: 다시 열기는 먼저 `leave()`로 새 쓰기와 pagehide 저장을 접수하지 않는다. 저장 상태 창은 위험이 있으면(`reopenRisk`) 다시 열기 전에 한 번 더 확인한다.

**D4-3에 남긴다.** 문서가 해제될 때 진행 중이던 IDB transaction이 끝나는지 중단되는지, BFCache 진입과 복귀가 섞인 경우는 네이티브 생명주기 측정이 필요하다.

### 12.8 D4-1/2B — 조립 실패 보류의 다시 열기 보호와 물린 창 경계 (P1-9)

조율자 CONDITIONAL(검토 HEAD `e567d0c`) 후속이다. P1-8 구조와 1/2A 수정은 그대로 두고, 다시 열기 확인과 물린 창만 보완했다.

**결함(재현).**
- **조립 실패 보류의 즉시 다시 열기.** `save-status.js`의 `if (hold)` 분기는 보류 원인과 상관없이 첫 누름에 바로 `location.reload()`했다. 시작 판정 보류에는 이 문서에 둔 진행이 없지만, 조립 실패 보류(특히 세션 뒤·창 뒤)에는 세션 메모리와 이미 받은 작업이 남는다. `enterHold()`는 진행 위험(`onProgress`)도 넘기지 않았다.
- **늦은 직접 `open()`.** `retire()`는 자동 표시(`show`)만 막았다. 물린 옛 창의 `open()`을 늦게 부르면 떨어진 `<dialog>`에 그리고 `showModal()`이 `InvalidStateError`를 던졌다. 요소를 바꾸지 않는 전환 경로(`switcher`)라면 옛 동작이 남은 창이 그대로 열린다. 시험이 옛 창의 `open`을 직접 불러 재현했다(변이 `open-after-retire`).
- **다 만들지 못한 창.** `mountSaveStatus`가 `#save-alert` 클릭과 저장소 구독을 건 뒤 첫 표시에서 예외가 나면 인계 `mounted`가 불리지 않는다(`after-session`). 그래서 `retire()`·요소 교체도 없다. 그 자리에 보류 창을 달면 표시 버튼에 처리가 두 개 걸리고, 옛 처리가 먼저 옛 내용(store 기준)으로 창을 연다. 저장소 상태 알림도 옛 창을 연다. 새 방식 문서에서 첫 표시가 진행 요약(`reopenRisk`)을 읽는 순간에 실패를 주입해 재현했다(변이 `no-build-retire`).

**수정(최소).** lifecycle manager·adapter·이벤트 버스·main.js 함수화는 없다. 저장 엔진·schema·marker·전환 정책·10초 제한은 그대로다.
1. **다시 열기 확인 재사용.** 조립 실패 보류(`assembly`)만 시작 판정 보류의 즉시 다시 열기에서 뺐다. 그 뒤로는 D3-R3 흐름을 그대로 탄다: 첫 누름은 안내(`describeReopen`)로만 들어간다 → 돌아가기·닫기는 취소다 → `confirmButton` 두 번 눌러 확정한다 → 안내를 본 때의 진행 표지(`stamp`)와 확정 순간의 표지가 다르면 열지 않고 바뀐 안내를 다시 보여 준다. 시작 판정 보류(`inaccessible`·`stalled`)는 바뀌지 않았다.
2. **근거대로 읽는 진행**(`js/startup-d4.js`의 `progress`, 읽기 전용).
   - 세션이 있으면 `session.reopenRisk()`를 쓴다. 엔진이 받아 아직 진행 중인 작업도 결과 불명으로 더한다. `reopenRisk`는 결과 불명이 된 뒤에만 세고, 시작 intent는 실패 뒤에도 진행 중일 수 있다(재현: 완료 알림이 늦으면 `operations[].state = "running"`인데 위험 0으로 보였다).
   - 세션 전이면 저장소가 받은 작업(`waitingIds`)만 본다. 없으면 "새로 둔 진행 없음", 있으면 결과 불명이다. 세션이 없으면 판 진행을 받은 적이 없다.
   - 읽다가 예외가 나면 `unknown`이다. 위험으로 보고 "확인할 수 없어요"라고 말한다. 잃을 것이 없다고 하지 않는다.
   - 복구 파일은 기존 규칙 그대로다. 요청 성공은 "요청했어요"이고, 일부만 담겼으면 "모두 담겼다고 할 수 없어요"다. 안전·보존을 말하지 않는다.
   - `describeReopen`에 선택 근거 두 개(`unknown`·`sessionless`)를 더했다. 근거가 없는 D3 호출의 문구는 그대로다(unit 고정).
3. **이탈 경고(D3 정책 검토).** D3는 새 방식(IDB) 제품의 경고 상태에서 실제 위험이 있을 때만 `beforeunload`를 둔다. 조립 실패 보류도 같은 정책을 따른다.
   - 새 방식으로 시작한 문서: 저장소 상태 알림(작업 시작·끝)마다 위험을 다시 읽어 붙이거나 뗀다(`leaveGuard` 구독).
   - 옛 방식으로 시작한 문서: 걸지 않는다.
   - 확정하면 먼저 뗀다. 상시 리스너는 없다.
4. **물린 창은 열리지 않는다.** `retire()` 뒤에는 자동 표시(`show`)와 마찬가지로 직접 부른 `open()`도 아무것도 하지 않는다. 남은 버튼 차단과 `retire()` 때 열린 창 닫기도 시도했지만 뺐다. 물린 창이 버튼을 단 채 열려 있는 경로가 산출물에 없어(조립 실패는 요소를 바꾸고, 전환은 자기 대화상자 뒤에서 봉인한다) 결함을 재현할 수 없었고, 변이로도 구분되지 않았다(검증 전 변이 실행에서 둘 다 미검출).
5. **다 만들지 못한 창은 스스로 물러난다.** `mountSaveStatus`의 리스너 등록과 첫 표시를 `try`로 감쌌다. 실패하면 `retire()`한 뒤 예외를 그대로 다시 던진다. 시작 경계는 기존대로 `after-session`으로 판정하고 보류 창 한 벌을 단다.

**실제 산출물 시험**(`tests/browser/save-d4.test.mjs` "조립 실패 보류의 다시 열기" 4개 + "저장 상태 창을 만드는 중" 1개, 장애·계측은 시험의 `addInitScript`뿐)
- IDB·창 뒤: 시작 intent의 완료 알림을 붙잡은 채 진행한다.
  - 첫 누름은 안내뿐이다(문서 그대로). 안내에는 결과 불명 줄과 "요청했어요"가 나온다.
  - 돌아가기 뒤 다시 받은 복구 파일의 메모리가 같고 head도 그대로다.
  - 안내를 다시 연 뒤 작업이 끝나면(표지 변경) 앞 확인으로 열지 않는다. 경고는 위험이 사라지면 떨어진다.
  - 확정의 첫 누름도 열지 않고, 두 번째 누름에서만 새 문서가 시작한다(`#continue-game`, `data-halted` 없음).
  - 실패 뒤 쓰기는 접수된 intent 하나의 정산뿐이다. head put은 0이다.
- IDB·결과 불명: 완료 알림을 끝내 전하지 않아 엔진 시간 제한이 결과 불명을 만든다.
  - 진행 중 → 결과 불명으로 표지가 바뀌면 앞 확인을 쓰지 않는다.
  - 결과 불명 줄과 "아직 받지 않았어요"가 나온다. 복구 파일 메모리에 `unknown` 작업이 담긴다.
  - 경고가 유지되고, 닫기는 취소다.
- 옛 방식·세션 전(`before-main`): "새로 둔 진행 없음"을 말하고 이탈 경고가 없다. 확정 첫 누름은 쓰기 0, 두 번째 누름에서만 새 문서가 시작한다. 원문은 그대로다.
- 옛 방식·세션 뒤: 진행 요약을 읽지 못하면(시험이 직렬화를 막음) "확인할 수 없음"과 위험 문구가 나온다. 다시 읽게 되면 표지가 바뀌어 앞 확인으로 열지 않는다. 돌아가기·닫기 뒤 메모리가 같고 쓰기는 0이다.
- 창을 만드는 중(IDB, `after-session`):
  - 공통 조립 실패 단언이 그대로 통과한다(자동으로 열린 창 0, 옛 알림 0, 누르면 보류 창 한 벌).
  - 늦은 옛 `open()`은 오류 없이 아무 일도 하지 않는다.
  - 실패 뒤 쓰기는 접수된 작업 하나뿐이고 head put은 0이다.
- 창 뒤(IDB)에서도 늦은 옛 `open()`이 아무 일도 하지 않는다.
- 회귀: 시작 판정 보류(IDB 열기 거부)는 첫 누름에 바로 다시 연다. 1/2A 조립 실패 5개는 그대로 통과한다(공통 단언에 "확인 안내를 거친다" 하나를 더했다).
- 변이(최종 코드에서 다시 실행, [assembly-mutations.txt](evidence/save-01d4/assembly-mutations.txt))
  - 1/2B 경계 8개를 모두 검출했다: 즉시 다시 열기 · 늦은 `open()` · 만들다 실패한 창 · 표지 대조 · 진행 읽기 · 진행 중 작업 · 이탈 경고 구독 · 읽지 못함.
  - 1/2A 경계 8개 중 7개를 단독으로 검출했다. `no-detach`(요소 교체 생략)는 단독으로는 살아남는다. 1/2B의 `open()` 차단이 같은 일을 하기 때문이다: 물린 옛 창의 표시 버튼 처리가 남아도 열지 않는다. 두 겹을 함께 빼면(`no-detach` + `open-after-retire`) 1/2A에서 이 변이를 잡던 세 시험을 포함해 6개가 실패한다. 요소 교체는 이중 방어로 남겼다(빼지 않았다). 1/2A 시험의 단언은 바꾸지 않았다.

**검증(코드 HEAD `cd9cb68`)**
- lint·typecheck·format:check 통과 · unit 672/672 · browser 416/416(새 5개 포함) · `build`·`build:pages`·`build:d4` 성공 · CI all checks pass · 공개 산출물 IDB 문자열 0 · 산출물 시험 전역·런타임 플래그 0(기존 산출물 계약 시험).
- 공개 산출물 480.0 KB → 480.4 KB. 의도한 차이: 공유 `save-status.js`(물린 창 경계, 조립 실패 보류의 확인 분기, 만들다 실패한 창의 retire)와 `recovery-report.js`(근거 문구). 공개 제품(LS)의 저장 상태 창 동작은 바뀌지 않는다. 시작 판정 보류는 공개 제품에 없고, 이탈 경고는 IDB만 쓴다.

**남은 한계**
- `switcher`(요소를 바꾸지 않는 전환 경로)에서 물린 창의 `open()`이 늦게 불리는 경우는 산출물에서 재현하지 않았다. 같은 `open` 경계가 막는다.
- 일반 D3 다시 열기(IDB 제품 경고 상태)의 `reopenRisk`는 진행 중 작업을 세지 않는다. 조립 실패 보류에서만 더했다. D3 흐름의 진입 상태(재검증 실패·권위 불일치)에서는 진행 중 작업이 드물지만 0이라고 확인하지는 않았다.
- `before-session`은 여전히 외부 주입 지점이 없다. 세션 전 진행(`sessionless`)은 `before-main`으로 확인했다.
- 네이티브 생명주기(문서 해제 시 진행 중 IDB transaction의 결과, BFCache)는 D4-3에 남는다 → §13.
- (D4-3 정정) 위 4의 결정이 최종 코드다: `retire()`는 자동 표시와 직접 `open()`만 막는다. 이미 열린 창을 닫거나 창 안 버튼을 막지 않는다. 같은 PR의 [CURRENT](work/CURRENT.md) 1/2B 줄이 "열린 창은 닫힌다"고 적었던 것을 고쳤다.

## 13. D4-3 — 실제 제품의 브라우저 생명주기와 BFCache (PR #152, 병합)

기준 main `dcb394b`(PR #151 병합). 브랜치는 권장 이름(`feature/save-01d4-lifecycle`) 대신 세션 push 제한 브랜치 `claude/eloquent-planck-ua2y2y`다. 새 저장 엔진·lifecycle manager·추상화는 없다. marker·DB schema·C+D·C-meta·단일 head·10초 시작 제한·시작 seam·비공개 build 격리는 그대로다. D4-4(다중 탭 행렬 M1~M5)·D4-5·E는 시작하지 않았다.

### 13.1 CP-a — 실제 호출 순서와 책임(조사, 코드 기준)

| 사건 | 받는 곳(등록 순서) | 하는 일 |
|---|---|---|
| `pagehide` capture | `js/startup-d4.js`(판정 전부터 등록) | 판정 중이면 시작 취소. legacy: `status.revoke()` → `lifetime.abort()`(lease 반납, 이 뒤 store 쓰기 거절). IDB이고 `persisted`: `store.requireRevalidation()`(새 세대, 재검증 전 commit 금지) |
| `pagehide` bubble | `js/main.js` | 게임 화면이면 `game.persist()` — capture 뒤에 오므로 legacy는 거절, IDB는 재검증 대기로 접수만 된다 |
| `beforeunload` | `js/ui/save-status.js` `syncGuard` | IDB 문서이고 이 탭에만 남은 진행·결과 불명 작업이 있을 때만 붙고, 없어지면 뗀다(상시 리스너 없음) |
| 복귀 직후 `visibilitychange`(visible) | `js/main.js`(+ `js/ui/game.js` 일시정지) | 일반 `syncOtherTabs()` — **네이티브 관측: `pageshow`보다 먼저 온다** |
| `pageshow`(`persisted`) | `js/main.js` | `syncOtherTabs(true)` → `session.refreshOtherTabs` → `store.refresh(true)`(재검증 세대) |
| `focus`·`storage` | `js/main.js` | 일반 `syncOtherTabs()`(재검증을 대신하지 않는다) |
| 다시 열기 | `js/main.js` `reloadApp` | `session.leave()` 뒤 `location.reload()`. 권한은 새 문서의 시작 판정으로만 돌아온다 |
| 전환 | `js/startup-d4.js` switcher | 기존 D3 경로(옛 창 retire) |

IDB store의 재검증 세대(`js/app/idb-store.js` `requireRevalidation`·`refresh(restored)`)는 직렬 큐에서 돈다. 새 재검증은 앞 재검증이 끝난 뒤에야 읽기를 시작하고, commit은 최신 세대가 검증된 뒤에만 허락된다(`revalidation-required`). 일반 refresh(visibility·focus·storage)는 세대를 풀지 않는다.

### 13.2 결함(실제 산출물에서 재현)과 수정

1. **legacy 문서의 BFCache 탈락(`weblocks-contention`).** capture가 lease를 거둔 뒤에도 bubble `pagehide` 저장이 배타 잠금 `sudoku.storage`를 요청했다. 잠금 안의 일은 `canWrite`에서 거절되지만, 문서가 그 잠금을 쥔(또는 기다리는) 채 얼면 다른 탭이 같은 잠금을 요청하는 순간 Chromium이 그 문서를 BFCache에서 내쫓는다. 계측으로 잠금 요청·승인 순서를 확인했다. **수정**: `js/app/store.js` `transaction`이 협력 문서(`writeLease`가 있는 store)에서만 `locks.request(LOCK_NAME, { signal: writeLease }, job)`을 쓴다. 거둔 뒤에는 요청하지도, 기다리던 요청을 이어가지도 않고 `failed`로 끝난다. 공개 store(writeLease 없음)는 두 인자 형태 그대로다. 수정 뒤 away 문서의 `navigator.locks.query()` 보유 0, 복귀 성공.
2. **돌아온 legacy 문서가 일반 저장 실패로 안내.** lease 반납이 store를 `failed`로 알리면 저장 상태 창이 "저장하지 못했어요"와 다시 저장(효과 없음)을 냈다(Q5 위반). **수정**: `save-status.js` `revoke()`와 보류 원인 `revoked`(`save-view.js`). capture에서 `lifetime.abort()`보다 먼저 부른다. 창은 "다시 열어야 저장할 수 있어요" + [복구 파일 받기 | 다시 열기]만 낸다. 다시 저장·인수 없음. 다시 열기는 즉시 reload가 아니라 조립 실패 보류와 같은 D3-R3 확인 흐름을 탄다. 자동 재획득은 없다(focus·visibility·storage·pageshow 어느 것도 lease를 다시 요청하지 않음 — 관측 0). 인계 타입(`startup-handoff.js`)에 `revoke`를 더했다. store 인터페이스는 바뀌지 않았다.
3. IDB 쪽 capture 재검증 요구(D4-1부터 있던 코드)는 네이티브에서 필수로 확인됐다: 복귀 때 일반 refresh가 `pageshow`보다 먼저 오므로, `pageshow`만으로는 재검증 전 쓰기를 막지 못한다(변이 M3).

### 13.3 네이티브 BFCache 관측(CP-b~d)

**방법.** Playwright가 띄운 Chromium은 BFCache를 쓰지 않는다(`notRestoredReasons` `masked`, `--disable-back-forward-cache`를 빼도 같음). 그래서 C1(`tools/save-native-restore-race.mjs`)처럼 CDP 없이 Chromium을 직접 띄우고(격리 `--user-data-dir`, 127.0.0.1), 빌드한 `deploy-d4/index.html`에 시험용 HTTP RPC 에이전트를 주입해 조종한다(`tests/browser/helpers/native-d4.mjs`). 계측(IDB·LS·Web Locks 감싸기, 장애 게이트)은 주입 스크립트에만 있고 제품 코드에는 전역·쿼리·플래그가 없다. 모든 왕복은 `pagehide`·`pageshow`가 `isTrusted: true`·`persisted: true`인지, capture가 bubble보다 먼저인지 단언한다. 돌아오지 않은 실행은 성공으로 세지 않고 `notRestoredReasons`를 담아 실패한다. 합성 `PageTransitionEvent`는 쓰지 않았다. 환경: Chrome for Testing 159.0.8154.112, headless, Linux 컨테이너. 원자료 [native-lifecycle.txt](evidence/save-01d4/native-lifecycle.txt).

| 시나리오(`save-d4-lifecycle.test.mjs`) | 관측 |
|---|---|
| legacy(Q5) | 다른 페이지에 있는 동안 이 문서의 lease 0, 다른 탭(opener 없음)이 lease 획득·저장. pagehide 뒤 LS 쓰기 0, 복귀 뒤 lease 요청 0. 알림은 "다시 열어야 저장할 수 있어요." 하나, 창 동작은 복구 파일·다시 열기. 다른 탭의 원문 그대로. 새 문서는 lease를 얻는다 |
| IDB 1 변경 없음 | 재검증 읽기 전 쓰기 0(bubble 저장 포함). 복귀 직후 일반 refresh 읽기 1이 pageshow보다 먼저. 재검증 뒤 쓰기 재개(rev+1) |
| IDB 2 다른 탭이 head·revision 변경 | 재검증 전 쓰기 0, 그 뒤 다른 탭의 rev 위에 쓴다(설정 원문 보존) |
| IDB 3 다른 탭이 이 판(guard 원문) 변경 | 저장 충돌, A의 head put 0, 자동 재시도 없음 |
| IDB 4 marker·migration-source(late legacy) 불일치 | "저장 멈춤", pagehide 뒤 쓰기 0, LS 원문 그대로 |
| IDB 5a 재검증 읽기 실패(장애 주입: abort) | "저장을 계속하려면 다시 열어야 해요"(복구 파일·다시 열기), 쓰기 0 |
| IDB 5b 재검증 완료 알림 지연(장애 주입: hold) | 붙잡은 동안 일반 refresh 읽기 6·네이티브 storage 이벤트 1이 와도 쓰기 0. 풀면 head 쓰기 1 |
| 반복 3회 왕복 | 왕복마다 재검증 1, 재검증 전 쓰기 0 |
| 오래된 세대 성공(네이티브 2회 + 완료 알림 2회 붙잡음) | R2 읽기는 R1을 놓아준 뒤에야 시작한다(큐 직렬) — "옛 응답이 새 응답보다 늦게 오는" 순서는 구조상 생기지 않는다. 옛 세대 성공 뒤 쓰기 0, 최신 세대 뒤에만 쓴다 |
| 최신 세대 실패·앞 세대 성공(R1 붙잡음, R2 abort) | 다시 열기 필요, 쓰기 0 |

**보이는 사실(바꾸지 않음).** IDB 1에서 복귀 직후 창은 "저장 안 됨"(다시 저장)을 보인다. 숨기 직전 bubble 저장이 재검증 대기로 멈췄기 때문이고 사실과 맞다. 다음 수 또는 다시 저장에서 정상으로 돌아온다. 오래된 세대의 *실패*는 최신 세대가 성공해도 다시 열기 필요로 남는다(fail-closed).

### 13.4 P2-6 — 받은 작업의 정산(CP-e, `save-d4-settle.test.mjs`, 3A에서 보완)

**상태의 정확한 성격.** 상태는 opener 없는 팝업 탭에서 시험 전용 주입으로 만든다. 3A(P2-8)에서 이름과 실제 성격을 나눴다. "완료 알림 지연"은 브라우저 안에서 트랜잭션이 이미 커밋된 상태이고, "진행 중"과 다르다. "시작 지연"은 트랜잭션을 요청했지만 다른 연결의 쓰기에 막혀 아직 시작하지 않은 상태이고, 역시 "진행 중"과 다르다.

| 키 | 성격 | 만드는 방법 |
|---|---|---|
| `B+A` (B′+A) | prepare 트랜잭션은 **커밋됨**, 제품에 완료 알림만 늦음 + 차례를 기다리는 두 번째 입력(A, operation 없음) | 완료 알림 붙잡기(hold) |
| `B-run` (B) | prepare 트랜잭션이 **진행 중**: 시작해 pending 기록을 썼지만 커밋 전 | 첫 쓰기 뒤 시험이 읽기를 이어 붙여 붙잡음(spin) |
| C | prepare 확정, head 단계 전 | prepare 완료 알림을 붙잡은 채 숨김(BFCache만) |
| `D` (D′) | head 트랜잭션을 **요청했지만 시작 지연**(다른 연결의 readwrite 트랜잭션이 4초 막음). 실행 중 아님 | 다른 연결의 쓰기로 막기(block) |
| `D-run` (D) | head 트랜잭션이 **진행 중**: 시작해 head·기록을 썼지만 커밋 전 | spin |
| E | head 트랜잭션은 커밋됨, 완료 알림만 늦음 | hold |
| F | E에서 엔진 시간 제한(15초)이 지나 결과 불명 | hold + 대기 |

A만 따로(실행 중 작업이 없는 순수 대기)는 만들지 않았다(NOT TESTED). 입력은 곧바로 operation이 되므로, A는 B′와 함께만 결정적으로 만들 수 있다.

**판정.** 대상 작업은 처음 입력한 숫자의 작업이다. 그 작업이 쓴 prepare 기록의 operation ID로 따라간다.
- **직접 관측:** 이 문서가 낸 트랜잭션 이벤트. 문서가 사라지는 경우에는 시험이 마지막 `pagehide` 리스너로 `sendBeacon`해 받은 기록이 근거다(3A, 탭 닫기 포함). 그 뒤 문서가 없어질 때까지의 일은 관측하지 못한다.
- **독립 관측:** 시험대 문서가 IDB를 직접 읽는다.
  - head에 들어갔는지는 receipt ID가 대상 ID인지로만 판정한다. 들어갔으면 revision이 정확히 +1이고, 칸 값이 그 숫자이며, 기록이 `committed`이고 그 revision이 head와 같다. 정리됐으면 기록이 없다.
  - 들어가지 않았으면 head(rev·receipt·raw)가 상태를 만들기 전과 똑같다. 대상 ID의 기록은 `pending`이거나 아예 없다.
  - 다른 pending 기록으로 대상 작업의 증거를 대신하지 않는다.
- **BFCache 칸:** 실제로 돌아와야 한다. 돌아오지 않으면 `notRestoredReasons`를 담아 실패한다. 공통 `roundTrip`·`assertNativeTrip`으로 trusted·persisted, pagehide→pageshow가 정확히 한 번씩, capture→bubble 순서를 확인한다.
- **돌아온 뒤 쓰기 나누기:** 숨기 전에 시작한 트랜잭션의 계속인지, 돌아온 뒤 새로 연 트랜잭션인지로 나눈다. 행렬은 돌아온 뒤 사용자 입력을 하지 않으므로, 새 트랜잭션의 prepare·head는 곧 자동 재실행이다.

원자료는 [native-lifecycle.txt](evidence/save-01d4/native-lifecycle.txt)의 `settle-*` 줄이다(`observed`·`disk` 필드).

| 상태 | BFCache(실제 복귀) | 이동 · 새로고침 · 탭 닫기 — 직접 관측(문서 끝까지) / 디스크 |
|---|---|---|
| B′+A | 돌아온 뒤 새 prepare·head 0, 계속된 쓰기 0. head 그대로, 대상 `pending`. 창 "저장 안 됨" | 관측: prepare complete, head 없음 / 디스크: head 그대로, 대상 `pending`. A는 기록 없음(메모리에만 있었다) |
| B | 진행 중이던 prepare는 돌아온 뒤 커밋됐고, head 단계는 재검증 요구로 멈춤. 새 쓰기 0. head 그대로, 대상 `pending` | 관측: prepare 시작만 있고 끝 없음(`open`) / 디스크: head 그대로, 대상 기록 **없음** → 문서 종료로 prepare가 커밋되지 않았다(디스크에서 추론) |
| C | 돌아온 뒤 자동 쓰기 0, 대상 `pending`. 사용자가 다시 저장(명시)하면 작업 하나가 새 ID로 커밋되고(head receipt = 그 ID, rev +1, 칸 값 일치) 대상 ID는 다시 돌지 않으며 `pending`이 남는다 | (BFCache만) |
| D′ | 숨기 전에 요청된 head 트랜잭션이 **돌아온 뒤** 막힘이 풀려 실행·커밋됐다(계속된 쓰기 head·기록). 이어 정리. 새 트랜잭션의 prepare·head 0 | 관측: prepare complete, head 시작 없음 / 디스크: head 그대로, 대상 `pending` |
| D | 진행 중이던 head 트랜잭션은 돌아온 뒤 커밋(쓰기는 숨기 전에 이미 냄). 정리. 새 쓰기 0 | 관측: head 트랜잭션 `open` / 디스크: head 그대로, 대상 `pending` → 문서 종료로 커밋되지 않았다(디스크에서 추론) |
| E | 커밋된 결과 그대로(rev +1, receipt = 대상). 확인 뒤 정리(대상 기록 삭제). 새 쓰기 0 | 관측: head complete / 디스크: rev +1, receipt = 대상, 대상 `committed` |
| F | "저장 확인" 유지, 대상 `committed`, 새 prepare·head 0(결과 불명 작업을 새 ID로 다시 실행하지 않음) | 관측: head complete / 디스크: 대상 `committed` |

- 문서가 사라지는 경우 제품의 `IDBDatabase.close()` 호출은 0이다(단언). 문서 끝까지 pagehide 뒤 IDB 쓰기는 이번 표본에서 모두 0이었다(기록만 했고 단언하지 않았다: 숨지 않고 사라지는 문서의 pagehide 저장은 계약상 막지 않는다). 모든 칸에서 대상 ID의 head·기록이 서로 맞는다. 결과를 꾸민 기록은 0이고, 확인하지 않은 증거를 지운 경우도 0이다(지운 기록은 head에 들어간 것이 확인된 작업뿐).
- **D′ BFCache의 의미(D4-3 기록 정정):** D4-3 표는 "BFCache에 있는 동안 막힘이 풀린 뒤 complete"라고 적었다. 3A 관측에서는 head 쓰기가 `pageshow` 뒤에 났다. 재검증 완료보다도 먼저다.
  - 이것은 새 쓰기가 아니다. `canCommit`을 통과해 숨기 전에 요청된 트랜잭션의 계속이다(엔진 계약: 진행 중인 작업은 끊지 않고 제 결과로 끝난다).
  - 그 트랜잭션은 안에서 최신 head를 읽고 계획한다. IndexedDB는 같은 저장소의 readwrite 트랜잭션을 만든 순서대로 실행한다. 그래서 다른 탭이 나중에 연 쓰기는 이 트랜잭션 뒤에 오고, 먼저 연 쓰기는 이 트랜잭션이 읽는다. 오래된 head에 덮어쓰지는 않는다.
  - "재검증 전 쓰기 0"은 **새로 시작하는** 쓰기에 대한 계약이다. 동작은 바꾸지 않았다. D′ 상태에서 다른 탭이 guard 키를 바꾸는 조합은 시험하지 않았다(NOT TESTED, 다중 탭 행렬 D4-4).
- 저장 상태 창은 이 상태들에서 "다시 열기"를 내지 않는다. 그래서 `reloadApp`의 `session.leave()` 경로는 이 행렬에 들어오지 않는다(경로는 그대로).
- `beforeunload` 리스너는 모든 칸에서 떠날 때 붙어 있었고, BFCache 복귀는 모두 성공했다. 진행 중인 IDB 트랜잭션(B·D)을 가진 문서도 다른 연결과 경합이 없으면 복귀했다.

### 13.5 CP-f — 다시 열기 위험

- 일반 D3 다시 열기가 나오는 IDB 상태(재검증 실패·권위 불일치·근거 불일치)는 저장 큐가 직렬이라 같은 큐에서 진행 중인 작업과 동시에 있을 수 없다. 충돌(다시 열기 제안)은 기다리는 작업을 남기므로 "저장 못 한 진행"으로 센다.
- 큐 밖 작업(주인 없는 store 작업: 즐겨찾기)을 붙잡은 채 다른 탭과 충돌시켜 실제로 확인했다: 안내는 "저장하지 못한 진행이 있어요"·"복구 파일을 아직 받지 않았어요"이고 위험 0이 아니다. 합성 `beforeunload`는 막혔다(`defaultPrevented`). 위험을 읽는 동안 쓰기 0(저장·재시도·증거 정리 없음).
- 결론: `reopenRisk` 코드는 바꾸지 않았다. §12.8 남은 한계("진행 중 작업을 세지 않음")는 이 경로에서 위험 0으로 드러나지 않음을 확인한 것으로 좁힌다.
- 실제 `beforeunload` 확인 창(사용자 활성화 필요)은 headless 자동화에서 띄울 수 없어 관측하지 않았다. 합성 이벤트로 리스너 동작만 확인했다.

### 13.6 시험·변이

- 새 네이티브 시험 29개(`tests/browser/save-d4-lifecycle.test.mjs` 11, `tests/browser/save-d4-settle.test.mjs` 18), 도우미 `tests/browser/helpers/native-d4.mjs`·`native-d4-flow.mjs`. `npm run test:browser`에 들어간다. 3A 뒤 38개(lifecycle 12, settle 26) — §13.8.
- unit: `store.test.mjs` lock signal 회귀 1개(네이티브 BFCache 없이 변이 M2를 잡는다), `save-view.test.mjs`에 `revoked` 단언.
- 변이([lifecycle-mutations.txt](evidence/save-01d4/lifecycle-mutations.txt)): M1 `revoke` 제거 → legacy 시험 실패(일반 저장 실패 안내). M2 lock signal 제거 → legacy 시험 `weblocks-contention`으로 복귀 실패 + unit 실패. M3 capture 재검증 요구 제거 → IDB 시험 10개 실패(재검증 전 쓰기).

**검증(코드 HEAD `c8b58b1`)**: lint·typecheck·format:check 통과 · unit 673/673 · browser 445/445(네이티브 29 포함, 전체를 한 번에) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 IDB 문자열 0(기존 산출물 계약 시험). 공개 산출물 491,879 → 492,451 B: 공유 `save-status.js`(`revoke`)·`save-view.js`(`revoked` 문구)·`store.js`(협력 store의 signal 분기). 공개 제품은 `revoke`를 부르지 않고 writeLease가 없어 동작이 바뀌지 않는다. 직접 띄운 Chromium은 구성요소 갱신 주소(`redirector.gvt1.com`·`www.google.com`)에 연결을 시도했고 컨테이너 네트워크가 거절했다 — 시험 결과와 무관하다.

### 13.7 시험하지 않은 환경과 남은 한계

- Chromium headless(Linux) 하나만. Firefox·WebKit·모바일·headed·별도 hostname Pages는 관측하지 않았다. 다른 엔진의 BFCache 자격(Web Locks·IDB 진행 중 tx·`beforeunload`)은 다를 수 있다.
- 실제 `beforeunload` 확인 창은 미관측(위).
- **대체된 prepare의 pending 기록이 남는다**(C). 엔진의 기존 동작이고 지우지 않는 것이 정책에 맞지만, 정리되지 않은 기록은 증거 한도(256)를 차지한다. D4-3 범위(새 엔진 아님)에서 바꾸지 않았다.
- 오래된 재검증 세대의 실패가 최신 성공을 이긴다(fail-closed, 다시 열기 필요). 안전 쪽이지만 드문 경우 불필요한 다시 열기를 요구할 수 있다.
- 다중 탭 경쟁 행렬(M1~M5)과 다중 탭 전환은 D4-4다.

### 13.8 D4-3A — 생명주기 안전 경계와 정산 시험 보완 (조율자 CONDITIONAL, 검토 HEAD `ecf7a30`)

**P1-10 — 표시 실패와 권한 반납의 독립.**
- 결함: legacy capture `pagehide`가 `status.revoke()` 다음에 `lifetime.abort()`를 불렀다. 그래서 `revoke()`가 표시 중에 예외를 던지면 lease 반납이 생략됐다.
- 수정: `js/startup-d4.js`에서 `try { status?.revoke(); } finally { lifetime.abort(); }`로 감쌌다. 정상 실행의 순서(revoked 안내 → 반납 → store "failed")는 그대로다. 예외는 삼키지 않고 그대로 드러난다(`page-error`). IDB 생명주기와 공개 LS 경로는 바꾸지 않았다.
- 시험(장애 주입, `save-d4-lifecycle.test.mjs` "P1-10"): 저장 상태 창의 `showModal`이 예외를 던지게 했다. 예외가 시작 entry의 capture 안(capture 실행 → 주입 예외 → bubble 실행 순서)에서 났음을 확인한 뒤 실제 BFCache 왕복을 했다.
  - 떠난 동안 이 문서의 lease 0. 다른 탭(opener 없음)이 lease를 얻어 저장했다.
  - pagehide 뒤 LS 쓰기 0. 돌아온 뒤 lease 재요청 0, 입력해도 쓰기 0.
  - 자동 표시는 주입 예외로 실패했지만 머리글 경고는 "다시 열기"다. 누르면 "다시 열어야 저장할 수 있어요"가 열리고 다시 저장은 없다.
  - 숨었다 돌아온 판은 일시정지 카드라, 시험이 "이어 하기"를 누른 뒤 입력했다.
- 변이: `try/finally`를 빼면(D4-3 코드) 같은 시험이 실패한다. lease를 쥔 채 얼어 `weblocks-contention`으로 BFCache에서 쫓겨났다.

**P2-7 — BFCache 칸의 엄격한 성공 조건.**
- 행렬의 BFCache 칸은 공통 `roundTrip`을 쓴다. 돌아오지 않으면 새 문서의 `notRestoredReasons`를 담아 실패하고, 문서 폐기 검증으로 넘어가지 않는다.
- `assertNativeTrip`을 강화했다. 왕복 하나의 기록에서 실제 pagehide·pageshow가 정확히 한 번씩이고, pagehide→pageshow 순서이며, 둘 다 trusted·persisted이고, 그 사이 capture가 bubble보다 먼저인지 본다. 행렬·C 시험과 오래된 세대 시험(왕복마다)도 이 단언을 쓴다.
- 확인: 시험대 변이로 BFCache를 막았다(숨은 문서가 쥔 잠금을 away 문서가 요청). 칸이 `weblocks-contention` 사유를 담아 실패했다.
- 참고 관측: `unload` 리스너만 단 문서는 이 Chromium에서 여전히 복귀했다. 이 방법으로는 BFCache를 막지 못한다.
- D4-3과 이번 CI 표본이 모두 복귀했다는 근거는 그대로다.

**P2-8 — 작업 정산의 검증력.**
- 대상 작업의 operation ID, head receipt·revision·칸 값, 대상 ID 자체의 기록으로 대조한다(§13.4 판정).
- 돌아온 뒤 쓰기를 둘로 나눈다: 접수된 작업의 계속(숨기 전에 시작한 트랜잭션), 새 트랜잭션(자동 재실행).
- C 시험은 자동 재실행 0, 명시적 다시 저장 1(새 ID, head receipt = 그 ID), 대상 ID 재실행 0을 각각 단언한다.
- 문서 종료(탭 닫기 포함)는 마지막 `pagehide` 리스너가 보낸 기록을 쓴다. 직접 관측과 디스크 결론을 필드로 나눴다(`observed`·`disk`). 종료 뒤 일은 관측했다고 하지 않고 "디스크에서 추론"으로 적는다.
- 진행 중 트랜잭션 상태 B·D를 시험 전용 spin으로 더했다(각 4칸). 기존 B′+A·D′의 성격을 문서에 바로잡았다.
- NOT TESTED:
  - 순수 A(실행 중 작업 없이 대기만)
  - D′와 다른 탭의 guard 변경 조합(D4-4)
  - 종료 뒤 트랜잭션의 abort 이벤트 자체(문서가 없어 관측 불가, 디스크로만 판단)
- 변이(돌아온 뒤 자동 재실행, 미확인 증거 삭제)와 결과는 [lifecycle-mutations.txt](evidence/save-01d4/lifecycle-mutations.txt).

**검증(코드 HEAD `da133f6`)**: lint·typecheck·format:check 통과 · unit 673/673 · browser 454/454(네이티브 38 포함, 전체를 한 번에) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 IDB 문자열 0. 3A의 제품 변경은 `js/startup-d4.js`뿐이라 공개 산출물은 바뀌지 않는다.

**계측 변경(시험 전용, `tests/browser/helpers/native-d4.mjs`):**
- 잡히지 않은 예외 기록(`page-error`)
- spin 게이트(`__gate(kind, "spin")`·`__unspin`)
- 문서 끝 기록(`__flushOnHide` → `/rpc/final`)

제품 코드에는 전역·쿼리·플래그를 더하지 않았다.

## 14. D4-4A — 실제 제품 저장 경쟁·초기화 실패 안전성 (PR #153 병합, 보완 §14.10)

범위는 D4-4A(저장 안전성)뿐이다. 환경 호환성(D4-4B)·D4-5·E는 시작하지 않았다. **제품 코드 변경 0**: 안전성 계약을 어기는 결함을 재현하지 못했다. 아래 발견은 모두 시험 결과·관측이며, 정책 결정이 필요한 것은 §14.7에 따로 모았다.

**방법.** 모든 시험은 실제 `build:d4` 산출물을 연다. 저장 권위는 실제 전환 UI(`migrateSave` → `startSave`)로 만든다. 시험이 DB·marker를 직접 만든 곳은 CP-e 손상·외부 삭제와 R10뿐이다. 그 경우는 시험하려는 상황 자체라 각 시험에 적었다.
- 판정 원자료는 시험대 문서(제품 코드 없음)가 별도 연결로 읽는다: head(rev·receipt·raw), migration-source, intent 기록(ID·상태), localStorage 전체 키 목록과 정확한 원문.
- 컨텍스트·프로필마다 새 임시 origin이다. 실제 사용자 자료와 섞이지 않는다.
- 관측 구분: **직접**(문서가 낸 브라우저 이벤트·트랜잭션), **주입**(init 스크립트 장애·게이트), **디스크**(별도 연결 읽기), **추론**(문서가 사라진 뒤의 일).
- 환경: Chromium 159.0.8154.112 headless(Linux). Playwright(CDP) 시험과 같은 바이너리를 CDP 없이 띄운 네이티브 시험(BFCache·SIGKILL).
- 새 시험 파일:
  - `tests/browser/save-d4-race.test.mjs`(CP-a, 26)
  - `save-d4-init.test.mjs`(CP-c·CP-d, 17)
  - `save-d4-faults.test.mjs`(CP-e·CP-f·R10, 16)
  - `save-d4-native-race.test.mjs`(CP-b·M5, 7)
  - 공통 도구 `tests/browser/helpers/d4-product.mjs`
- 원자료: [evidence/save-01d4/](evidence/save-01d4/README.md) `d4-4a-*.txt`.

### 14.1 CP-a — 다중 탭 저장 경쟁 (Playwright, 26/26)

**반복 수의 근거.** C6의 140쌍은 facade 위의 경쟁이었다. 이번 차이는 실제 UI → session → store → engine 경로뿐이다.
- 그래서 결정적 시험을 중심에 뒀다. 한 탭의 head 트랜잭션을 첫 쓰기 뒤 커밋 전으로 붙잡고(spin), 다른 탭이 그동안 판단 근거(guard·메모리 판)를 정해 요청한 뒤 놓는다. 두 계획이 겹치는 최악의 순서가 매번 생긴다.
- 자유 경쟁(동시 키 입력, 순서는 브라우저가 정함)은 게이트에 기대지 않는지 확인하는 정도로 6회씩만 돌렸다.
- 표본 실패 0은 실패 확률 0의 증명이 아니다.

| 경쟁 | 표본 | 결과(디스크·operation ID) |
|---|---|---|
| 같은 시도 동시 완료 | 결정적 4(opener 유무 × 순서) + 자유 6 | 매번 committed 1 + noop 1, rev +1, 시도 ID·이력·승수 각 1, 현재 판 지움, 남은 기록 0 |
| 같은 판 stale guard | 결정적 2 + 자유 6 | 매번 commit 1, rev +1. 진 쪽은 "저장 충돌", 그 ID의 `pending` 보존, prepare 1(새 ID 재실행 0), 메모리 판 유지 |
| 서로 다른 시도(현재 판·보관함) | 결정적 2 + 자유 1 | 둘 다 commit(rev +2), 시도 ID·이력·승수 2 |
| 서로 다른 전환 | 설정 ↔ 완료 ↔ 즐겨찾기 1 · 해법 연습 칸 ↔ 현재 판(두 방향) 1 | 네 전환 모두 commit, 서로의 키 유지 |
| 백업 가져오기 ↔ 다른 탭 저장 | 먼저 커밋 중인 쪽 2 | import 먼저: 저장 쪽 충돌·`pending`. 저장 먼저: 둘 다 commit, 가져온 판 유지. 보고한 성공은 모두 head에 있다 |

- 공통 불변식(모든 칸): revision 증가 = commit한 operation 수, head receipt ∈ commit한 operation, 남은 기록은 이 시험의 미commit `pending`뿐(꾸민 committed 0), ID 중복 0.
- opener 유무는 결과를 바꾸지 않았다(제품은 `window.opener`를 쓰지 않는다).
- 관찰: 가져오기 문서는 commit 직후 다시 열려 자기 `committed` 기록을 지우지 못하고 남길 수 있다(관측 0 또는 1). receipt·rev와 일치하는 기록이다(§14.6 누적에 포함).

### 14.2 CP-b — D′와 D의 잔여 경합 (네이티브 BFCache, 7/7)

D′ = prepare 완료, head 트랜잭션 요청됨, 다른 연결의 쓰기 트랜잭션 때문에 시작 전. 모든 BFCache 칸은 실제 trusted·persisted 왕복을 `assertNativeTrip`으로 확인했다. 미복귀는 실패로 처리한다.

**책임 위치(코드).**
- 최신 head와 guard는 head 트랜잭션 **안에서** 읽고 판정한다(`save-head.js` `planHead`의 guard 비교 → `conflict`).
- 권위(marker·migration-source)는 트랜잭션 밖의 재검증(`idb-store.js` revalidation, `canCommit`)이 맡는다. 새 작업만 막는다.
- localStorage는 IDB 트랜잭션에 들어갈 수 없다. 그래서 이미 요청된 head 트랜잭션은 marker를 다시 보지 않는다.

| 조합(막는 쪽) | 접수된 트랜잭션의 계속 | 새 트랜잭션 | 디스크 | 표시 |
|---|---|---|---|---|
| D′ + 다른 탭 guard 변경(B의 head가 먼저) | head 트랜잭션 안에서 conflict → 쓰기 없이 abort | 0 | rev +1(B만), B 입력 유지, A 대상 `pending` | 저장 충돌, A 메모리 유지 |
| D′ + 다른 키(B 설정, head·rev만 오름) | 최신 head 위에 commit | 정리(자기 기록 삭제)만 | rev +2, B 설정 유지, A 칸 값 | 저장 안 됨(숨기 직전 저장이 재검증 대기, §13.3의 알려진 표시) |
| D′ + marker 다름(BFCache 중 변경) | commit(rev +1, head + 대상 `committed` 한 트랜잭션) → 그 뒤 재검증이 불일치를 봄 | 0(재검증 뒤 쓰기는 receipt로 확인된 자기 기록 정리 하나) | 승인 epoch의 head, receipt = 대상, localStorage 전체가 외부 변경 직후와 같음 | 저장 멈춤 — 권위 불일치 창, 이후 입력의 쓰기 0 · 사유: 복구 파일 marker `epoch-mismatch`, 새 문서 hold `startup-evidence` |
| D′ + legacy 원문 변경(migration-source 불일치) | 위와 같음 | 위와 같음 | legacy 원문은 바뀐 그대로, 섞지 않음(localStorage 전체 불변) | 저장 멈춤 — 권위 불일치 창, 쓰기 0 · 사유: 복구 파일 legacy ≠ migration-source(`sudoku.current` 한 키), 새 문서 hold `late-legacy` |
| D(A의 head 실행 중) + B가 같은 판 | A 계속 commit | 0 | rev +1, B 입력은 들어가지 않음 | B 저장 충돌 |
| D′ + 다른 탭 쓰기가 A의 BFCache 중 진행 | — | — | A 대상 `pending`(commit 아님), rev +1(B만), B 유지 | A는 **BFCache에서 내보내짐**(`notRestoredReasons: masked`), 같은 자리 새 문서는 정상 시작 |

- 돌아온 뒤 재검증 읽기는 막힌 head 요청 **뒤에** 줄을 선다(같은 저장소 트랜잭션 순서). 그래서 계속된 head 트랜잭션이 재검증보다 먼저 실행된다(직접 관측 `order`).
- 판정: D′의 계속은 오래된 head에 덮어쓰지 않는다(guard·최신 head를 트랜잭션 안에서 판정).
- marker·legacy 불일치 조합에서 계속된 commit은 그 작업이 승인됐던 epoch의 IDB에만 쓴다. localStorage·두 번째 권위에는 쓰지 않는다. 직후 재검증이 새 쓰기를 멈추고, 다음 시작은 hold다(§14.4 CP-e).
- 이 commit을 막으려면 접수된 트랜잭션을 임의로 끊거나 트랜잭션 안에서 localStorage를 읽어야 한다. 앞은 금지 사항이고, 뒤는 IDB에서 원자적으로 할 수 없다(프로토콜 변경). 바꾸지 않았다.
- 비협력 쓰기가 만든 legacy 원문은 덮지도 합치지도 않고 별도 이력으로 남는다.
- Chromium은 다른 연결이 frozen 문서의 막힌 트랜잭션 뒤에서 기다리게 되면 그 문서를 BFCache에서 내보냈다(3/3 관측). 같은 경로로 marker·legacy 조합에서 다른 제품 탭이 storage 이벤트로 IDB를 읽어도 내보내졌다. 그래서 "BFCache 중 계속 실행"은 이 Chromium에서 관측되지 않는다. 내보내진 문서의 작업은 commit되지 않았다(디스크).

### 14.3 CP-c·CP-d — 전환 경쟁과 초기화 장애 (Playwright 17/17 + 네이티브 M5)

**K5 fixture.** 현재 판 원문, 빈 문자열, 원문 `"null"`, 공백·유니코드, 잘못된 JSON, 미래 `sudoku.*` 키, 관련 없는 origin 키(`other-app.data`). 키 없음은 `sudoku.records`다.
- 비교는 정확한 원문과 정렬한 전체 키 목록이다(정규화 비교 아님).
- 관찰: legacy 시작은 기존 DC-08대로 잘못된 JSON 원문을 `sudoku.unreadable`에 보관한다. 그래서 기준은 전환 직전 스냅숏이고, 시작이 더한 키는 그것 하나만 허용한다.

| 장애(주입 지점) | 초기화 트랜잭션 | 실패 직후 | 다음 시작(M6) |
|---|---|---|---|
| M1 `open("sudoku.save")` 직전 예외 | 시작 전 | DB 없음·marker 없음·LS 원문·키 동일 | legacy(공유 lease), 첫 화면 menu, 판정 전 쓰기 0, 트랜잭션·prepare·head put 0 |
| M2 versionchange `createObjectStore` 예외 | upgrade abort | 같음 | 같음 |
| M3a head add 요청 오류(비동기, migration-source add 요청 **뒤**) | abort(순서 직접 관측) | 같음(부분 head·source commit 0) | 같음 |
| M3b head add 동기 예외 | abort | 같음 | 같음 |
| M4 migration-source add quota | abort | 같음 | 같음 |
| M4 versionchange abort | abort | 같음 | 같음 |
| 취소(초기화 중 pagehide) | abort | 같음 | 같음 |
| 초기화 중 탭 닫기 | 문서와 함께 끝 | DB 없음 | legacy |
| 검증 재개방 실패(기존 보호) | commit됨 | DB만, marker 없음 | **hold**(`startup-evidence`), lease 0, 읽기 1, 쓰기·prepare·head put 0, 복구 파일 받기 가능 |
| marker 쓰기 실패(기존 보호) | commit됨 | DB만 | 같음 |
| **M5 실제 종료**: 검증 뒤 marker 쓰기 직전에 브라우저 프로세스 SIGKILL, 같은 프로필 재실행(네이티브) | commit됨 | 재실행 뒤 DB 있음(rev 0, source = legacy 원문), marker 없음, LS 원문 그대로 | 두 번 연속 **hold**(`startup-evidence`), 쓰기 0(DB 생성·삭제·재전환·LS 포함), lease 0, 복구 창 있음. 두 시작 뒤 디스크·LS 동일 |
| marker 다시 읽기 불일치(쓰기는 성공) | commit됨 | 전환은 성공이라 말하지 않음 | 디스크가 일치하므로 idb(관측 기록) |

- M5는 시험이 DB·marker를 만들지 않았다. 실제 전환이 verify까지 간 뒤, 마지막 `setItem(marker)` 호출 안에서 기록을 동기 전송하고 멈춘 문서를 프로세스째 죽였다(직접 + 디스크).
- 종료 전 localStorage가 디스크에 닿도록 7초 기다렸다. 그렇지 않으면 원문 손실과 구별할 수 없다.

| 전환 경쟁 | 결과 | 분류 |
|---|---|---|
| 다른 협력 legacy 문서가 lease를 쥠 | "다른 Sudoku 창이 아직 열려 있어" — 초기화 0, 원문 그대로, 다른 문서 계속 저장 | 차단 |
| 두 문서 동시 확정 ×6 | 6회 모두 둘 다 위와 같이 거절(서로의 공유 lease가 상대의 배타 전환 잠금을 막음), 초기화 0 | 차단(구조적) |
| 원본 받기 뒤 다른 탭이 원문 변경 | 확정 버튼 비활성, 초기화·배타 잠금 요청 0, 세션 유지 | 차단 |
| 초기화 뒤·marker 전 비협력 쓰기 | 검증이 원문 변경 탐지 → 멈춤, 두 이력 보존(LS 새 원문 + source 옛 원문), 다음 시작 hold | 탐지 |
| marker 뒤 비협력 쓰기 | 실행 중 IDB 문서는 모르고 계속 head에 씀. 다음 시작(또는 BFCache 재검증)이 `late-legacy`로 hold | 나중에 탐지. 실행 중에는 통제 불가 |
| 전환 중 시작한 다른 문서 | 시작 판정이 versionchange를 기다린 뒤(약 0.85초) DB 있음·marker 없음을 보고 hold. lease·LS 쓰기 0 | 안전. 안내상 불편(전환이 곧 끝나도 hold), 다시 열면 idb |
| 완료 뒤 이전 legacy 문서의 저장 | 협력 legacy 문서가 lease를 쥐면 전환이 완료되지 않는다(위). 전환한 문서는 migrate 전에 세션을 닫는다. BFCache로 돌아온 legacy 문서는 Q5 revoke(D4-3). 남는 것은 비협력 구버전뿐(위 두 줄) | — |

- 비협력 구버전은 localStorage 원문 직접 쓰기로 흉내 냈다. 실제 구버전 산출물·캐시·rollback 행렬은 D4-4B다.
- 협력하지 않는 코드를 실행 중에 막는다고 주장하지 않는다.

### 14.4 CP-e — 저장 API 장애·권위 불일치 (Playwright 13/13)

| 장애 | 결과 |
|---|---|
| Web Locks 없음 / `request` 거부 | legacy 후보는 hold(`lock-unavailable`·`lock-error`), 쓰기 0, DB 생성 0. IDB 권위 프로필은 잠금 없이 시작(IDB 쓰기는 Web Locks를 쓰지 않음, 관측) |
| localStorage 읽기 거부 | marker를 읽지 못해 legacy·IDB 프로필 모두 hold(`startup-evidence`), 쓰기 0, DB·원문 그대로 |
| localStorage 쓰기 거부(legacy 실행 중) | "저장 안 됨", IDB open 0(fallback 0), 원문 그대로 |
| IDB versionchange(다른 연결이 v2로 연다) | 실행 중 문서는 새 head 쓰기 0·LS 쓰기 0·삭제 0, "저장 안 됨". 다음 시작 hold, 쓰기 0 |
| head put quota / transaction abort | "저장 안 됨", head·원문 그대로, 남은 기록 0. 장애가 걷힌 뒤 다음 입력이 메모리 판 전체(실패한 입력 포함)를 저장 |
| marker epoch 다름 · marker 손상 · marker만(DB 외부 삭제) · DB만(marker 외부 삭제) · head 손상 · head epoch 다름 | hold(`startup-evidence`), legacy lease 0, 쓰기·삭제·초기화 0, 복구 파일 받기도 쓰기 0 |
| migration-source 없음 · epoch 다름 | hold(`migration-source`), 위와 같음 |
| 늦은 비동기 응답 | prepare·head 완료 알림 지연(hold)과 진행 중 붙잡기(spin)를 CP-b·CP-f·D4-3 행렬에서 사용. 늦게 온 결과는 그 operation ID로만 정산되고 새 ID 재실행 0 |

- 판정은 모두 그 시점의 DB·marker 실제 존재(디스크)와 대조했다.
- 시작 hold·revoke·조립 실패 보류의 복구 UX(읽기 전용 복구 파일, 다시 열기 확인)는 바꾸지 않았다. 기존 시험도 그대로 통과한다.

### 14.5 R10 — 현 스키마의 탐지 한계 (재현, 잔여 위험)

- 순서: 정상 전환 → IDB에서 세 칸 저장(rev 3) → 시험대가 DB와 marker를 함께 삭제(외부 삭제 흉내) → 실제 시작.
- 결과: 경고 없이 **legacy로 시작**(공유 lease)했고, 화면은 옛 판이다.
  - localStorage 원문은 전환 시점 그대로다(marker 제외).
  - IDB에서 저장한 세 칸 모두 legacy 원문에 없다.
- **정상적인 자료 보존이 아니다.** 승인된 A 정책의 잔여 위험이고, E 승인 전 사용자 결정 사항이다(§11 1). B(pending migration intent 등 영속 증거)는 도입하지 않았다.

### 14.6 CP-f — pending 작업 증거 누적과 한도 256

**누적 조건(결정적 재현, 합성 생명주기 이벤트).**
- C 상태: prepare 완료 알림과 head 요청 사이에 persisted pagehide가 오면, 재검증 요구 때문에 head 단계가 멈춘다.
- 이때마다 대체된 operation의 `pending` 하나가 남는다(3회 → 3개).
- 다음 입력은 새 ID로 최신 판 전체를 commit한다(진행 손실 0). 대체된 ID는 다시 돌지 않는다.
- 남은 기록은 다시 열어도 지워지지 않는다. 엔진은 자기 탭의 확인된 기록만 지운다. 다른 문서의 기록은 `resolveIntent`로만 지우는데, 제품 UI에는 부르는 곳이 없다.

**다른 누적 원인(관측).**
- stale guard에서 진 쪽의 `pending`(CP-a 매번 1)
- 가져오기 직후 다시 연 문서가 남긴 자기 `committed`(0 또는 1)
- 문서가 사라질 때 끝나지 못한 작업의 `pending`(D4-3 행렬)

**한도에서의 실제 동작.** 실제 경로로 2개를 만들고, 나머지 254개는 같은 형식의 다른 문서 기록(`{format, epoch, id, tab, state:"pending"}`)으로 채웠다.
- 새 쓰기는 prepare에서 `evidence-full`로 멈춘다. head put 0, 삭제 0, LS fallback 0. 기록 수는 256 그대로다.
- 표시는 "저장 멈춤 — 이전 저장을 확인할 항목이 쌓여 새 저장을 멈췄어요"이고 복구·백업 안내가 붙는다(창이 자동으로 열린다).
- 복구 파일의 `intents` 256개는 디스크 기록과 ID·상태·탭까지 같다. 메모리 `current`(직렬화한 판)에는 멈춘 칸의 입력이 있고 head에는 없다(판 차이는 그 한 칸뿐, `pending`에 `sudoku.current`). 조회와 복구 파일 받기의 쓰기는 0이다(§14.10).
- **새 문서도 시작부터 "저장 멈춤"**이다. 한도에 닿으면 제품 안에서 풀 방법이 없다.
  - 시작 전후 쓰기 0. "이어서 하기"는 판을 열지 못하고 메뉴에 남는다(안내: "진행 중인 판을 보관할 수 없어요. 브라우저 저장 공간을 확인해 주세요." — 원인은 저장 공간이 아니라 증거 한도, §14.10 발견).
  - 설정 변경으로 실제 저장을 시도하면 `evidence-full`(새 저장을 멈췄어요). head·증거·migration-source·localStorage 전체 원문과 키 목록이 그대로이고 fallback·삭제·자동 초기화는 0이다.

**평가.** 안전성(덮어쓰기·삭제·꾸밈)은 지켜진다. 다만 한도 도달은 영구적인 저장 중단이다.
- C·충돌·문서 종료의 실제 발생 빈도는 측정하지 않았다. 그래서 소진 기간을 계산하지 않는다.
- 자동 만료·삭제·한도 확대는 하지 않았다. E 활성화 전 정책 결정 대안은 §14.7.

### 14.7 결정이 필요한 사항 (조율자)

1. **pending 누적(CP-f), E 전 필수.** 대안:
   - (a) 사용자가 복구 파일을 받은 뒤 확인하고 미확정 기록을 정리하는 UI. 기존 `resolveIntent` 사용, 프로토콜 변경 없음, UX·문구 설계 필요.
   - (b) 자기 문서가 head 요청을 한 적이 없음을 아는 대체된 prepare를 엔진이 자기 기록으로 정산. 작업 증거 형식·프로토콜 변경이라 승인 필요.
   - (c) 그대로 두고 발생 빈도를 먼저 측정. 측정 없이 한도 여유를 주장하지 않는다.
2. **R10(§14.5)**: A의 잔여 위험을 E에서 사용자에게 받아들이게 할지, B를 별도 프로토콜로 설계할지.
3. **D′ 계속과 권위 불일치(§14.2)**: 접수된 head 트랜잭션은 marker·legacy 변경 뒤에도 승인된 epoch의 IDB에 commit한다(그 뒤 재검증이 멈춤). 바꾸려면 프로토콜 변경이다. 현 계약대로 수용할지 결정이 필요하다.
4. **안내(안전 문제 아님)**:
   - 전환 중 시작한 문서의 hold(§14.3)
   - 동시 전환 확정은 둘 다 거절
   - D′ 계속 뒤 "저장 안 됨" 표시(사실과 맞음)
5. **D4-4B로 넘김**: 다른 엔진(Firefox·WebKit·모바일)의 BFCache 내보냄·IDB 순서·Web Locks, 실제 구버전 산출물·캐시·rollback 행렬, 별도 hostname, 실제 quota.

### 14.8 변이 검증 ([d4-4a-mutations.txt](evidence/save-01d4/d4-4a-mutations.txt))

| 변이(제품 코드, 실행 뒤 되돌림) | 잡은 새 시험 |
|---|---|
| A guard 비교 제거(`save-head.js`) | CP-a guard 결정적 2/2 실패, CP-b D′+guard 실패 |
| B 검증 단계의 legacy 원문 재비교 제거(`save-migration.js`) | 초기화 뒤·marker 전 비협력 쓰기 실패 |
| C DB가 있어도 marker가 없으면 legacy 후보(`save-startup.js`) | 검증 재개방·marker 쓰기 실패 2/2, DB만 있음, M5(네이티브) 실패 |
| D 증거 한도 검사 제거(`save-authority.js`) | CP-f 한도 도달 실패 |
| E 같은 시도 중복 판정 제거(`completion.js`) | 같은 시도 동시 완료 결정적 4/4 실패 |

보완(§14.10)의 변이 F1·F2′·F3·B1·B2는 [d4-4a-followup-mutations.txt](evidence/save-01d4/d4-4a-followup-mutations.txt)에 따로 적었다.

### 14.9 시험하지 않은 것 (NOT TESTED)

- Chromium 159 headless(Linux)만. 다른 엔진·headed·모바일·별도 hostname은 D4-4B다.
- 실제 구버전 산출물(비협력 쓰기는 원문 직접 쓰기로 흉내), 실제 저장 공간 고갈(quota는 주입), 실제 `beforeunload` 확인 창.
- 해법 연습 칸의 **완료** 경쟁(입력 저장 경쟁만 시험), 튜토리얼 단계 칸 경쟁.
- marker 쓰기가 멈추는(hang) 늦은 응답. 동기 API라 문서 종료(M5)로 대신했다.
- 정상 사용에서 C·충돌·문서 종료의 발생 빈도.
- 다른 엔진의 BFCache 내보냄 조건.

**검증(시험 코드 HEAD `5282986`, 제품 코드는 기준 main `e61dda9`과 같음)**: lint·typecheck·format:check 통과 · unit 673/673 · browser 520/520(기존 454 + D4-4A 66, 네이티브 45 포함, 전체를 한 번에) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 IDB 문자열 0·전환 창은 빈 틀뿐(`save-public` 통과) · 공개 산출물 492,451 B(D4-3A와 같음, 제품 코드 변경 0). 직접 띄운 Chromium의 구성요소 갱신 연결(`redirector.gvt1.com`·`www.google.com`)은 컨테이너 네트워크가 거절했다 — 시험 결과와 무관하다. 최종 HEAD의 CI는 PR #153에 적는다.

### 14.10 보완 — 독립 검수 CONDITIONAL 후속 (판정 조건 강화)

검수 판정 CONDITIONAL에 따라 **시험의 판정 조건만** 강화했다. 제품 코드·저장 프로토콜·사용자 정책·CP-f 정책·R10 정책·D′ 프로토콜은 바꾸지 않았다. 기존 단언은 지우거나 약화하지 않았다.

**CP-f 한도 도달 — 복구 파일(`save-d4-faults.test.mjs`).**
- `JSON.stringify(...).includes(셀 번호)`를 지웠다. 셀 번호 문자열은 판이 없어도 다른 숫자에 섞여 통과했다(변이 F1에서 이전 판정 통과).
- 복구 형식대로 읽는다: `memory.status = "read"`, `memory.data.pending`에 `sudoku.current`, `memory.data.current`는 직렬화한 9×9 판이다.
- 멈춘 칸의 입력 `"7"`이 메모리 판에 정확히 있고, 저장된 head의 그 칸은 한도 전 값 그대로다. 메모리와 head의 판 차이는 그 한 칸뿐이고, 시도 ID가 같다.
- 증거: 개수가 아니라 ID·상태·탭 집합이 디스크와 같고(키 = `intent:` + 기록 ID, 중복 0), 모두 `pending`이다. 저장 시도 전후의 디스크 증거 집합도 같다.

**CP-f 새 문서.**
- `next.screen = "menu"`, 시작 전후 쓰기 `[]`, 시작 경고 "저장 멈춤"을 단언한다(전에는 기록만).
- 실제 저장 시도 두 가지: "이어서 하기"(판 열기도 저장을 시도함 — 메뉴에 남고 쓰기 0, 관측한 안내 그대로 단언)와 설정 변경(readwrite 트랜잭션 시작을 확인한 뒤 `evidence-full` 창 문구).
- 새 문서 시작 직전의 localStorage 전체(키 목록·원문), head, 증거 ID·상태·탭, migration-source가 끝까지 같다.
- 새 문서 전체 이벤트에서 `idb:delete`·`idb:deleteDatabase`·`idb:created`·`idb:upgrade`·`ls:*` 0(fallback·증거 삭제·자동 초기화 0).

**CP-b D′ + marker·legacy(`save-d4-native-race.test.mjs`).**
- 외부 변경 직전·직후 localStorage 전체(모든 키 정렬 + 정확한 원문)를 그 문서에서 찍는다. 바뀐 키가 그 하나인지 먼저 확인한다.
- 이 스냅숏이 계속된 트랜잭션 뒤, 재검증 뒤, 이후 입력 뒤, 새 문서 시작 뒤에도 그대로다. 전에는 `sudoku.*` 키만 비교했다(변이 B2: `sudoku.*` 밖 키 쓰기를 이전 판정이 놓침).
- 계속된 트랜잭션의 쓰기는 정확히 `head` + 대상 `committed`이고, 재검증 완료보다 먼저 끝난다. 재검증 뒤의 쓰기는 receipt로 확인된 자기 기록 정리(`delete intent:대상`) 하나뿐이다.
- 승인 epoch(숨기 전 marker) = head epoch = migration-source epoch. revision은 `{n: 이전+1, tab: 그대로}`, receipt = 대상 operation ID, 남은 기록 0.
- 재검증 실패 상태를 정확히: 경고 "저장 멈춤", 상태 창 제목 "저장 자료가 서로 달라서 저장을 멈췄어요"(권위 불일치, `detail.reload = "authority"` → `mismatch-live`), 동작에 복구·다시 열기, 다시 저장 없음. 전에는 `assert.ok(alert)`라서 "다시 열기"(증거 재확인 창)도 통과했다(변이 B1).
- 불일치 사유는 제품의 복구 파일로 대조한다: marker 조합은 `marker.data.text` = 주입한 원문, `verification: mismatch`, `problem: epoch-mismatch`, legacy는 migration-source와 같다. legacy 조합은 legacy 원문 = 주입한 원문 ≠ migration-source(다른 키는 `sudoku.current` 하나), marker는 승인 epoch 그대로. 같은 근거로 새 문서의 시작 hold 사유가 `startup-evidence` / `late-legacy`다.
- 이후 입력의 IDB·localStorage 쓰기 0, 디스크 전체 그대로.

**거절 확인([d4-4a-followup-mutations.txt](evidence/save-01d4/d4-4a-followup-mutations.txt)).** 제품 파일 하나를 바꾸고 이전 판정(905e378 시험 사본)과 강화한 판정을 각각 돌린 뒤 되돌렸다.

| 변이 | 이전 판정 | 강화한 판정 |
|---|---|---|
| F1 복구 메모리에서 현재 판 누락(`session.js`) | 통과(놓침) | 실패: 메모리 현재 판 |
| F2′ 복구 파일 증거 상태를 `revoked`로 거짓 보고(`save-recovery.js`) | 통과(놓침) | 실패: 증거 ID·상태·탭 = 디스크 |
| F3 새 문서 시작 때 미확정 증거 자동 revoke(`save-entry.js`) | 통과(놓침) | 실패: 새 문서 시작 쓰기 0 |
| B1 재검증 실패 사유 잃음 → "다시 열기" 창(`idb-store.js`) | 통과(놓침) 2/2 | 실패 2/2: 경고 `저장 멈춤` ≠ `다시 열기` |
| B2 재검증 실패 때 `sudoku.*` 밖 localStorage 쓰기(`idb-store.js`) | 통과(놓침) 2/2 | 실패 2/2: 재검증 뒤 쓰기 |

첫 F2(같은 기록 256번 반복)는 복구 형식 검사가 거절해 두 판정 모두 "복구 파일을 읽을 수 있다"에서 실패했다. 판정 구분에 쓰지 않았다.

**새 발견(수정하지 않음, 별도 보고).** 증거 한도에서 새 문서의 "이어서 하기"는 판을 열지 못하고 "진행 중인 판을 보관할 수 없어요. 브라우저 저장 공간을 확인해 주세요."를 보인다.
- 저장된 head는 그대로라 진행 손실은 없다. 복구·백업 안내는 상단 상태 창에 있다.
- 다만 원인이 저장 공간이 아니라 증거 한도라서 안내가 사실과 다르다. 사용자는 저장된 판을 이 문서에서 볼 수도 없다.
- 안전성 계약 위반은 아니다(덮어쓰기·삭제·꾸밈 0). §14.7-1 CP-f 정책 결정과 함께 다룰 안내 문제로 넘긴다.

**남은 위험(재분류하지 않음).** CP-f 한도 도달은 여전히 영구적인 저장 중단이고 정책 결정이 필요하다(§14.7-1). R10(§14.5)과 D′ 계속 뒤 승인 epoch commit(§14.7-3)도 그대로 잔여 위험·결정 사항이다. 이번 보완은 이 위험들을 안전 통과로 바꾸지 않는다.

**검증(시험 코드 HEAD `a316bf7`, 제품 코드는 기준 main `e61dda9`과 같음)**: lint·typecheck·format:check 통과 · unit 673/673 · browser 520/520(전체를 한 번에, 네이티브 45 포함) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 492,451 B·IDB 문자열 0(제품 코드 변경 0) · 원자료 [d4-4a-followup.txt](evidence/save-01d4/d4-4a-followup.txt). 최종 HEAD의 CI는 PR #153에 적는다.

## 15. D4-4B — 환경 호환성·배포 안전성 검증 (PR #154, Draft)

기준 main `29dc04c64038829c89a87665e49ae3d5ab91bb66`(PR #153 병합, main CI 성공). 브랜치는 권장 이름(`feature/save-01d4-4b-compatibility`) 대신 세션 push 제한 브랜치 `claude/trusting-maxwell-swr94o`다. **제품 코드 변경 0**: 새 저장 프로토콜·스키마·marker·intent 형식·CP-f·R10·D′ 변경 없음. 시험(`tests/compat/` 3개 파일, 29개)·시험 도구(`native-d4.mjs` 엔진 선택, `native-d4-flow.mjs` 새로고침 클릭 지연)·문서만 더했다. 원자료와 재실행 방법은 [evidence/save-01d4](evidence/save-01d4/README.md)의 `d4-4b-*.txt`.

### 15.0 검증 계획 (먼저 커밋)

| 행 | 방법 | 산출물 | 판정 근거 |
|---|---|---|---|
| B1 구버전 산출물 | 임시 git worktree에서 `cc748223`(PR #148 병합, D4 통합 이전)의 `tools/build.mjs`로 공개·Pages 빌드. 도구 버전(package-lock) 같음을 단언 | `tests/compat/d4-versions.test.mjs` B1 | SHA-256·크기·IDB 문자열 |
| B2 구버전·D4 공존 | 같은 origin·같은 프로필(Playwright 컨텍스트)에서 `/index.html`에 배포 산출물을 바꿔 끼운다. 실제 구버전 탭이 실제 UI로 저장 → D4 탭이 실제 전환 UI | B2a(협력 D4 탭)·B2b(비협력 구버전 탭) | marker·epoch·revision·receipt·migration-source·intent·LS 전체 원문을 시험대가 독립 대조 |
| B3 롤백·업데이트 | 구 → D4 → 구 → D4(legacy 프로필 / IDB 전환 프로필). 공개 Pages의 서비스 워커 정상 갱신·갱신 실패(오래된 캐시)·오프라인. D4 + 서비스 워커는 격리 시험대에서만 조합 | B3a~B3d | 역마이그레이션·삭제·병합 0, 두 출처 보존, 서비스 워커 상태·캐시 이름 |
| B4 배포 격리 | 공개 단일 HTML·Pages 산출물을 실제 탭으로 열어 IDB open 0·전환 진입 없음. 별도 hostname Pages는 확보 못 하면 NOT TESTED | B4 | 계측 기록 |
| P1 엔진 | 같은 네이티브 에이전트(`native-d4.mjs`)를 엔진만 바꿔 띄운다(`ENGINE`=chromium·firefox·webkitgtk). 핵심 사례 E0~E9 | `tests/compat/d4-engines.test.mjs` | D4-COMPAT 진단 줄 |
| P2 제한 환경 | file://·비보안 HTTP·모바일 에뮬레이션·실제 localStorage 한도·제한 프로필·방향 전환, 연습 칸 완료·튜토리얼 저장 경쟁(Chromium) | `tests/compat/d4-limits.test.mjs` | 관측/주입/에뮬레이션 구분 |

- 관측 구분: **실제**(그 엔진·산출물이 낸 동작) · **주입**(init script 장애) · **에뮬레이션**(뷰포트·터치·호스트 매핑) · **추론**. 관측하지 않은 행은 PASS로 올리지 않는다.
- 새 시험은 필수 CI(`npm run test:browser`, 15분 제한)에 넣지 않는다. 독립 명령 `npm run test:compat`(엔진은 `ENGINE`·`SUDOKU_FIREFOX`·`SUDOKU_WEBKITGTK`)으로 돌린다.

### 15.1 실제 환경과 산출물

| 항목 | 값 |
|---|---|
| OS·런타임 | Ubuntu 24.04.5 x86_64 컨테이너, Node v22.24.0, Playwright 1.63.0 |
| Chromium | Chrome for Testing **159.0.8154.112** headless. Playwright로(P0·P2) · CDP 없이 직접 실행(P1) |
| Firefox | **136.0**(Ubuntu focal deb `firefox_136.0+build3-0ubuntu0.20.04.1`, sha256 `b8d0e0cb…a842f`) — 설치 없이 풀어 `--headless --no-remote --profile <임시>`로 직접 실행. Playwright Firefox 155는 내려받기 차단(403), Playwright BiDi는 이 판과 맞지 않아(`network.addDataCollector` 미지원) 쓰지 않았다 |
| WebKitGTK | **2.52.6** MiniBrowser(Ubuntu apt `libwebkit2gtk-4.1-0`), Xvfb `:99`, UA `Version/60.5 Safari/605.1.15`. **실제 Safari·Playwright WebKit 아님**(Playwright WebKit 26.6 내려받기 차단) |
| origin·프로필 | 시험마다 새 임시 프로필(Playwright 컨텍스트 / 엔진 임시 디렉터리) · `127.0.0.1:<임의 포트>` 로컬 서버 · 비보안 HTTP는 `sudoku.test`→127.0.0.1 호스트 매핑 · file://는 임시 폴더. 실제 사용자 origin·공개 Pages 사용 0, 비공개 D4 산출물의 외부 배포 0 |
| 구버전 | `cc748223f25180968df6af84e6aa7f3db5c45b81`(2026-12-14). 공개 `index.html` 489,747 B `39e8abe9…cb2f5a`(다시 빌드해도 같음), Pages `index.html` `b35e63e7…99d4d9`, `sw.js` `8e830635…212505`(캐시 `sudoku-f88728656b5b`). CI 산출물(`sudoku-cc748223…`, id 16714117095)은 저장소가 막혀 받지 못했다 — 같은 커밋의 같은 도구로 다시 빌드한 것을 썼다 |
| 현재 | 공개 `index.html` 492,451 B `b34bc5cd…a7c5c0`(IDB 문자열 0) · Pages `index.html` 492,507 B `e89c6b9d…2d81dee`, `sw.js` `21bfd66d…482096` · 비공개 D4 548,755 B `8bd3e66d…9b6a38`(IDB 문자열 2, 전환 UI) |

### 15.2 판정 행렬

| 행 | 판정 | 관측 | 요지 |
|---|---|---|---|
| B1 구버전·현재 산출물 | **PASS** | 실제 | 해시·크기 기록. 구 공개·구 Pages·현재 공개·현재 Pages IDB 문자열 0, D4만 IDB·전환 UI |
| B4 공개 배포 격리(localhost Pages형) | **PASS** | 실제 | 현재 공개·현재 Pages·구 공개 모두 IDB open 0·쓰기 0·전환 버튼 0·LS 저장·DB 0 |
| B4 별도 hostname HTTPS Pages | **NOT TESTED** | — | 별도 hostname 환경 없음. 같은 origin 다른 경로는 격리가 아니므로 대신 쓰지 않았다 |
| B2a 협력 D4 문서 공존 | **PASS** | 실제 | D4 legacy 탭이 열려 있으면 전환 거절("다른 Sudoku 창이 아직 열려 있어서…"), DB 0 |
| B2b 비협력 구버전 탭 공존 | **CONDITIONAL** | 실제 | 구버전 탭은 lease를 쥐지 않아 **전환을 막지 못한다**(열린 채 전환 성공). 전환 뒤 구버전 탭의 `sudoku.current`·`sudoku.rev` 쓰기를 실행 중 IDB 문서는 모른다. 다음 D4 시작은 `late-legacy` hold(쓰기 0), marker·epoch·head·source·intent 불변, LS 칸 = 구버전 값, head 칸 = IDB 값(병합 0). 구버전 탭을 새로고침하면(배포 = D4) 같은 hold, LS 변화 0 |
| B3a 롤백 — legacy 프로필 | **PASS** | 실제 | 구→D4→구→D4 모두 첫 화면, 진행 1·2·3·4 연속, LS 키 그대로, DB·marker 0 |
| B3b 롤백 — IDB 전환 프로필 | **CONDITIONAL** | 실제 | **구버전은 IDB를 읽지 못한다**(전환 시점 LS가 보인다 — IDB에서 둔 수는 없다, 명시적 한계). 첫 화면만·판 보기만(2.5초 뒤 실제 닫기)은 LS 변화 0 → 다음 D4 첫 화면. 구버전에서 수를 두면 다음 D4는 `late-legacy` hold(쓰기 0·복구 파일 받기 포함), head·source·marker 그대로, LS에 IDB 진행 없음 — 자동 역마이그레이션·IDB 삭제·병합 0 |
| B3c 서비스 워커(공개 Pages) | **PASS**(관찰 사항 있음) | 실제 | 정상: 온라인 새 판(network-first), 갱신 activated, 캐시 새것 하나, 오프라인 새 판, LS 진행 유지. **갱신 실패**(새 manifest 500): 새 워커 redundant, 캐시에 새(부분·고아) `sudoku-2b8cd6e949a7`와 옛 `sudoku-f88728656b5b`가 함께 남고 **오프라인은 구버전**을 연다. 다음 갱신 성공으로 회복. 공개본끼리는 같은 LS라 자료 위험 없음 |
| B3d D4 + 서비스 워커(격리 시험대) | **CONDITIONAL** | 실제(시험대 조합) | 정상 갱신이면 오프라인도 D4. **갱신 실패로 옛 캐시가 남으면 IDB 전환 프로필에서 오프라인에 구 공개본이 열린다** → IDB 진행이 안 보이고, 둔 수는 LS에 → 온라인 D4는 `late-legacy` hold. head(1,2,0)·LS(1,0,3) 둘 다 보존. 공식 `build:d4`·Pages 분리는 그대로 두었다(시험대만 조합) |
| P1 Chromium 159 | **PASS** 14/14 | 실제(네이티브) | E1~E9 전부. BFCache 실제 왕복(trusted·persisted) legacy·IDB 모두 복귀 |
| P1 Firefox 136 | **PASS** E0~E8 · **CONDITIONAL** E9 | 실제(네이티브) | 14/14 통과. BFCache 복귀가 **간헐적**: 첫 행렬 실행은 legacy·IDB 복귀, 최종 실행은 둘 다 미복귀, E9 재실행 3회(부하 아래) 6번 중 1번 복귀. 복귀한 경우 재검증 전 쓰기 0·상대 rev 위 쓰기, 미복귀는 새 문서(back_forward)로 따로 기록하고 왕복 성공으로 세지 않았다 |
| P1 WebKitGTK 2.52.6 | **PASS** 14/14 | 실제(네이티브, Safari 아님) | BFCache 왕복 복귀. `navigator.storage`·`notRestoredReasons` 없음. **차이**: 첫 업그레이드를 중단해도 `indexedDB.databases()`에 `sudoku.save@0`이 남는다(Chromium·Firefox는 없음). 제품은 `databases()`를 쓰지 않고 생성 없는 탐색이 다시 AbortError(없음)로 판정 — 분류 영향 없음 |
| P1 Playwright Firefox 155·WebKit 26.6 | **NOT TESTED** | — | 내려받기 차단(`playwright.download.prss.microsoft.com`·`cdn.playwright.dev` 403) |
| P1 실제 Safari(macOS·iOS) | **NOT TESTED** | — | 장비 없음 |
| L1 file:// 단일 HTML | **PASS**(관찰 사항 있음) | 실제 | Chromium은 file://를 보안 컨텍스트로 보고 Web Locks가 있다. 공개본 저장, D4 첫 화면·전환 성공. **관찰**: Chromium의 file:// 문서는 origin 하나(`file://`)를 함께 쓴다 — 로컬 HTML 사이 저장 격리는 없다 |
| L2 비보안 HTTP(localhost 아님) | **PASS**(D4는 UNSUPPORTED로 안전 정지) | 실제(호스트 매핑) | `isSecureContext=false`·Web Locks·`randomUUID` 없음. D4 `lock-unavailable` hold, 쓰기 0, DB 0. 공개본은 정상 저장 |
| L3 모바일 뷰포트·터치·방향 전환 | **PASS** | 에뮬레이션 | Pixel 7·iPad Mini: 터치로 legacy·전환 UI·IDB 저장, 회전 2번 사이 쓰기 0·가로 넘침 0. 실제 기기 아님 |
| L4 실제 localStorage 한도 | **PASS** | 실제(엔진 한도까지 다른 키로 채움) | legacy 저장 실패 → "저장 안 됨", LS 전체 원문 그대로, IDB open 0. 전환: IDB는 만들어지고 marker 쓰기가 실제 QuotaExceeded → "새 저장 방식은 만들었지만 시작 표시를 확인하지 못했어요", LS 그대로, 다음 시작 `startup-evidence` hold(쓰기 0) |
| L5 쿠키·사이트 데이터 차단 프로필 | **PASS** | 실제(Chromium 설정) | localStorage `SecurityError`. D4 `startup-evidence` hold·쓰기 0. 공개본은 첫 화면과 "저장 안 됨" |
| L6a 해법 연습 칸 완료 경쟁 | **PASS** | 실제(결정적 spin) | committed 1 + noop 1, rev +1, 끝낸 시도 한 번, 칸 `{next, practiced:true}`, 학습 기록 한 번, 남은 기록 0 |
| L6b 튜토리얼 단계 칸 저장·완료 경쟁 | **PASS** | 실제(결정적 spin) | 저장: commit 1, 진 탭 pending 보존·"저장 충돌". 완료: committed 1 + noop 1, 두 탭 결과 카드, 끝낸 시도 한 번, 단계 칸 삭제, 앞 pending은 지워지지 않음 |
| Chromium 159 headed(Xvfb) | **PASS** | 실제(화면 있는 창, `SUDOKU_HEADED=1`) | 네이티브 E0~E9 14/14(UA에 `HeadlessChrome` 없음, BFCache legacy·IDB 복귀) · P2 L1~L6 7/7. 실제 데스크톱 화면·GPU가 아니라 가상 디스플레이 |
| D/D′ 경합의 엔진별 실행 | Chromium **PASS**(D4-4A CP-b, 네이티브) · Firefox·WebKitGTK **NOT TESTED** | — | 이번 엔진 행렬의 E9는 BFCache 왕복·재검증 경계만 본다. D′(얼어 있는 문서의 계속 쓰기)를 Firefox·WebKitGTK에서 재현하는 시험은 만들지 않았다 — 엔진의 frozen 문서·내보냄 규칙이 달라 별도 설계가 필요 |
| private 창(시크릿) 모드 | **NOT TESTED**(근사만) | — | 모든 시험이 새 임시 프로필(Playwright 컨텍스트는 시크릿과 비슷한 일회 프로필)이지만, 브라우저의 실제 시크릿 모드 저장 정책(Firefox·Safari 사설 브라우징의 IDB 제약 등)은 실행하지 않았다. 제한 프로필은 L5(사이트 데이터 차단)로 대신 관측 |
| 설치한 PWA·오프라인 재시작 · 실제 모바일/태블릿 | **NOT TESTED** | — | 설치 UI·기기 없음(오프라인 재시작은 B3c·B3d의 서비스 워커 경로만) |
| 실제 IDB·디스크 quota 고갈 · 실제 `beforeunload` 대화상자 | **NOT TESTED** | — | IDB 한도는 D4-4A 주입(CP-e)만. 대화상자는 headless에서 관측 불가 |

### 15.3 안전 불변식 (관측한 모든 환경)

무단 fallback · stale head 덮어쓰기 · 중복 완료 집계 · 가짜 성공 표시 · 새 operation ID 자동 재실행 · hold 중 무단 쓰기 · 미확인 증거 자동 삭제 · 자동 역마이그레이션 — **모두 0**(B1~B4, P1 세 엔진, P2 L1~L6). D4-4A의 CP-f 판정·R10·D′ 계약은 바꾸지 않았다. 제품 결함 재현 0.

### 15.4 결정이 필요한 사항 (사용자·조율자)

1. **비협력 구버전 탭(B2b)**: 공개 활성화 때 이미 열려 있는 구버전 탭은 전환을 막지 못하고, 그 탭의 이후 쓰기는 다음 시작에 `late-legacy` hold가 된다(자료 손실 0, 사용자는 복구 창). 받아들일지, 활성화 전에 "모든 탭이 새 판을 받은 뒤" 같은 단계(예: 일정 기간 D4 legacy 배포 뒤 전환 노출)를 둘지.
2. **롤백(B3b)**: IDB로 바꾼 사용자에게 공개 구버전을 다시 배포하면, 구버전은 IDB 진행을 보지 못하고 수를 두는 순간 다음 D4 시작이 hold다. E 이후 공개 롤백을 금지할지, IDB를 읽는(또는 marker를 보고 멈추는) 롤백 판을 둘지.
3. **서비스 워커 갱신 정책(B3c·B3d)**: 갱신 설치가 실패하면 옛 캐시가 오프라인을 맡는다. D4를 Pages(서비스 워커)로 내기 전에, marker가 있는 프로필에서 pre-D4 번들을 열지 않게 할 방법(캐시 버전 경계 등)과 실패한 설치의 고아 캐시 처리 방침이 필요하다. 이번 작업은 정책만 드러냈고 바꾸지 않았다.
4. **Firefox BFCache 간헐 미복귀**: 미복귀 시 새 문서로 안전하게 다시 열린다. 별도 조치 불필요로 보이나, Firefox를 대상 환경에 넣을 때 실제 데스크톱 Firefox(headed)에서 다시 볼지.
5. 그 밖(정보): WebKitGTK의 버전 0 DB 잔여(분류 영향 없음), file:// 공유 origin, 저장소 차단 시 hold 이유가 `startup-evidence`(문구는 D3 범위).

### 15.5 시험 도구 메모

- 결정적 경쟁(spin)의 준비 단계에서 칸 선택은 지연 저장(`view`)을 낳는다. 가라앉히지 않으면 두 번째 탭이 그 저장 뒤에 줄을 서고, 붙잡힌 트랜잭션이 제품 기한(15초)에 스스로 중단된다(관측). L6는 1.5초 기다린 뒤 1초 조용함을 확인한다.
- 연습·튜토리얼 판은 빈 판에서 목표 칸 하나로 끝난다(`practiceProgress`) — 경쟁 전 다른 수는 되돌린다.
- headed: `SUDOKU_HEADED=1`이면 `tests/helpers/browser.mjs`(Playwright)와 `native-d4.mjs`(네이티브 Chromium)가 `--headless` 없이 띄운다. 기본값·CI는 그대로 headless.
- Firefox는 떠나는 문서의 진행 중 요청을 끊어서, 전환 뒤 새로고침 버튼 클릭은 명령 응답을 보낸 다음(50 ms) 누른다(`native-d4-flow.mjs`, Chromium 기존 시험 영향 없음 — 전체 browser 통과).

### 15.6 검증

| 명령 | 결과 |
|---|---|
| `npx eslint . --max-warnings=0` · `npx tsc -p tsconfig.json` · `npx prettier --check js tools tests css` | 통과(시험 코드 HEAD `f5c159e`) |
| `npm run test:unit` | 673/673 (fail 0) |
| `npm run test:browser` | 520/520 (fail 0, skipped 0, 네이티브 포함, 전체를 한 번에) — `native-d4.mjs`·`native-d4-flow.mjs` 변경 뒤 기존 Chromium 시험 회귀 0 |
| `npm run build` · `build:pages` · `build:d4` | 성공. 공개 492,451 B `b34bc5cd…a7c5c0`(D4-4A와 같은 크기, IDB 문자열 0) · Pages `index.html` 492,507 B · `sw.js` 2,116 B · D4 548,755 B |
| `tests/compat/d4-versions.test.mjs` | 8/8 (B3b는 `f5c159e`에서 다시 1/1) |
| `tests/compat/d4-engines.test.mjs` | chromium 14/14 · firefox 14/14 · webkitgtk 14/14 (+ Firefox E9 재실행 3회 각 2/2) |
| `tests/compat/d4-limits.test.mjs` | 7/7 · headed(`SUDOKU_HEADED=1`, Xvfb) 7/7 |
| `ENGINE=chromium` headed | 14/14 |

필수 CI(`.github/workflows/ci.yml`)와 제한 시간은 바꾸지 않았다. `tests/compat/`는 CI가 돌리지 않는다(`npm run test:compat`).

### 15.7 독립 검토 CONDITIONAL 후속 — 판정 조건 강화

검토 HEAD `f1ef90d`. 제품 코드·저장 정책·서비스 워커/롤백 정책 변경 없이 시험 판정만 강화한다.

| 행 | 바꾼 판정 |
|---|---|
| E2 | 입력 칸·값을 디스크 head 판에서 확인(입력 전 0 → 5), receipt = 그 저장의 committed operation, 두 번 다시 연 뒤 head 전체(판·rev·epoch·receipt·raw)·source·localStorage 전체 원문 동일, 다시 연 판의 같은 칸 화면 값 |
| E5 | 진 탭(B)의 대상 작업 = B 입력 뒤 처음 준비된 operation. 입력 전 작업은 따로 분류(commit 0이어야 함). 충돌 뒤 1.5초 안에 B가 새 ID로 준비한 operation 0을 직접 단언. 디스크 판 = A 입력값, B 화면 = B 입력값, 디스크에 B 대상 작업의 pending(rev 없음, B 탭) |
| E9 | 결과를 restored / not-restored / 실패로 나눈다. 새 문서를 확보하지 못하면 실패. 미복귀는 새 문서 ID·`back_forward`·시작 판정·쓰기(legacy 0, idb는 자기 intent 정산만 — head·localStorage·다른 키 쓰기 0, commit 0)를 단언하고 왕복 PASS로 세지 않는다. 다른 탭의 실제 저장 값(legacy 칸 값, IDB 화면 색 설정)을 두 경로 모두 대조 |
| B3b·B2b | 복구 파일을 `readRecoveryFile`로 읽고 observedHead = 디스크 head 전체, migrationSource = 디스크 source, legacy = localStorage 원문, marker 원문, intent 수를 대조. 출처별 판 칸 값(IDB 진행은 observedHead에만, 구버전 진행은 legacy에만). 받기 전후 head·source·intent·marker·localStorage 전체 동일. B2b: 보류 문서·새로고침한 구버전 탭의 쓰기 0, intent 그대로 |
| L3 | `rotateWrites = []` 단언, 회전 전후 IDB·localStorage 전체 동일(에뮬레이션, 실기기 아님) |
| L6a | `normalizeSkills`·`skillOf`로 그 해법의 변화량: 독립 성공 +1·도움 성공 +0·새 예제 = 그 예제 하나, 다른 해법 변화 0. 칸 = `{ next: 판 번호 + 1, practiced: true }` |

**판정 변화와 관측.** 강화 뒤 PASS/CONDITIONAL 판정은 §15.2와 같다(새 제품 결함 0). 바뀐 것은 시험이 직접 보장하는 범위다.

- E5 표본(Chromium): A·B가 같은 칸(nth 0)에 5·6. 디스크 판 5, B 화면 6, B 대상 작업 1개 pending(rev 없음)·입력 전 작업 0·재실행 0, 알림 "저장 충돌". 세 엔진 같은 결과.
- E9 표본(대상 재실행 → 전체 재실행): Chromium 복귀·복귀 → 복귀·복귀 · Firefox legacy 미복귀·IDB 복귀 → **둘 다 미복귀** · WebKitGTK 복귀·복귀 → 복귀·복귀. Firefox 복귀는 이번에도 간헐적이며 그대로 적는다. 미복귀 표본은 왕복 PASS가 아니다.
  - Firefox legacy 미복귀: 새 문서(다른 ID, `back_forward`) `menu`·lease 1·쓰기 `[]`, 다른 탭이 저장한 칸 값 그대로.
  - Firefox IDB 미복귀: 새 문서 `menu`, 쓰기 `intent pending → intent noop → intent delete`(자기 noop operation의 정상 시작 정산, commit 0), head rev 2(다른 탭 값) 그대로, 다른 탭이 바꾼 화면 색 `light` 그대로.
- **WebKitGTK E9b 관측**: 첫 실행에서 재검증 읽기(`tx-complete revalidate`)가 돌아온 직후 기록(pageshow까지)에 없어 강화한 단언이 실패했다. 재검증 완료가 pageshow 뒤에 기록되는 엔진이 있어서다. 판정을 "pagehide 뒤 새 입력의 저장까지 전체 기록에서, 모든 IDB 쓰기가 재검증 완료 뒤"로 바꿨다(조건을 넓힌 것이 아니라 경계를 저장 시점까지 연장 — 새 입력의 저장이 기록 안에 있어야 한다는 단언 추가). 이후 WebKitGTK 3/3·세 엔진 통과. 제품 동작 문제가 아니다(재검증 전 쓰기 0).
- B3b 복구 파일: observedHead 판 c0·c1·c2 = 1·2·0, legacy = 1·0·3, intent 0, 받기 전후 저장소 동일. B2b: observedHead c0·c1 = 1·0, legacy = 1·2, 보류 문서 쓰기 `[]`, 새로고침한 구버전 탭 쓰기 `[]`.
- L3: 두 기기 모두 `rotateWrites = []`, 회전 전후 IDB·localStorage 동일(에뮬레이션).
- L6a: 도감 연습 `full-house` 독립 성공 +1·도움 성공 +0·새 예제 1개, 칸 `{ next: 2, practiced: true }`.

**변이 검사(11개 모두 기대 단언으로 실패, 되돌림 확인)** — [`d4-4b-mutations.txt`](evidence/save-01d4/d4-4b-mutations.txt): E2 입력값·다시 연 뒤 head 되돌림, E5 새 ID 재실행 주입, E9 미복귀인데 새 문서 없음·미복귀 새 문서의 쓰기(Firefox 실제 미복귀 경로), B3b legacy에 옛 LS·출처 바꿔치기, B2b 보류 탭 쓰기, L3 회전 중 쓰기, L6a 이중 집계·다음 판 번호(제품 코드 임시 변이, 되돌림). 첫 회 Chromium 미복귀 유도(unload 처리기)는 Chromium이 그래도 복귀시켜 표본에서 뺐다.

**간헐 실패 기록(원인 미확정).** `dad91ff` CI `test (browser)`([job](https://github.com/armydoyun/sudoku/actions/runs/50989026568/job/157414883749))에서 이 PR이 바꾸지 않은 `tests/browser/save-recovery-file.test.mjs:580`(`file.marker.problem` 기대 `marker-changed`, 실제 `undefined`)이 한 번 실패했다. 다음 HEAD CI·로컬 단독 5/5·전체 520/520은 통과했다. 앞서 PR 본문에 적은 "탭 간 localStorage 전파 시점" 추정은 근거가 없다(이 시험은 같은 페이지에서 쓴다) — 철회하고 **원인 미확정**으로 둔다. 시험은 바꾸거나 완화하지 않았다. 재현 시도: 그 시험만 단독 10회 10/10, 4개 동시 실행 3회 12/12 통과 — 재현 0, 원인 미확정 그대로.

**검증(후속)** — 필수 검사와 호환성 시험을 나눈다.

| 구분 | 명령 | 결과 |
|---|---|---|
| 필수 | `npx eslint . --max-warnings=0` · `npx tsc -p tsconfig.json` · `npx prettier --check js tools tests css` | 통과 |
| 필수 | `npm run test:unit` | 673/673 |
| 필수 | `npm run test:browser` | 520/520 (fail 0) |
| 필수 | `npm run build` · `build:pages` · `build:d4` | 성공, 산출물 해시 §15.1과 같음(공개 `b34bc5cd…`, Pages `e89c6b9d…`·`sw.js` `21bfd66d…`, D4 `8bd3e66d…`) — 제품 변경 0 |
| 호환성(CI 밖) | 대상: `ENGINE=… --test-name-pattern="E2\|E5\|E6\|E9"` | chromium 5/5 · firefox 5/5 · webkitgtk 4/5 → E9b 경계 보정 뒤 E9b 3/3 |
| 호환성(CI 밖) | 대상: versions `B2b\|B3b` · limits `L3\|L6a` (Playwright Chromium) | 2/2 · 2/2 |
| 호환성(CI 밖) | 전체: `ENGINE=chromium` engines+versions+limits · `ENGINE=firefox` engines · `ENGINE=webkitgtk` engines | 29/29 · 14/14 · 14/14 (skip 0) |
| 변이 | `d4-4b-mutations.txt` | 11/11 거부 |

**이번 후속에서 하지 않은 것(NOT TESTED 유지)**: 별도 hostname HTTPS Pages · 실제 Safari·모바일 기기 · 설치한 PWA · Firefox·WebKitGTK의 D′ 경합.


## 참고 근거
- `docs/SAVE_01_ACTIVATION_BLUEPRINT.md` §2, §5, §6, §7, §8
- `docs/SAVE_01D3_DESIGN.md` §13.2, §13.6, §13.7
- `docs/work/CURRENT.md`의 D3 최종 상태 및 기존 한계
- `AGENTS.md`의 탐색·UI·검증·PR 운영 규칙
- `js/main.js`, `js/app/save-entry.js`, `js/app/save-startup.js`, `js/app/save-migration.js`
