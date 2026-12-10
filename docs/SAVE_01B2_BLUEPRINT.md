# SAVE-01B2 — 제품 통합 설계 및 활성화 계약

기준 main: `1938f31c58b543ee678fb5ecba45dd151808d4b7` (#138 병합). [SAVE-01 설계](SAVE_01_BLUEPRINT.md), [A 기준선](SAVE_01_BASELINE.md), [B1 결과](SAVE_01B1_RESULT.md)와 함께 읽는다. 본 문서는 B1 결과 §5의 제안 중 후속 작업의 승인 경계를 명확하게 하는 조율자 설계다. 역사적 결과를 수정하지 않는다. 제품 활성화·배포 승인이나 자동 마이그레이션 승인이 아니다.

## 1. 결정과 위험

- C(IndexedDB 단일 권위)+D(불확실할 때 영구 쓰기 보류)를 유지한다. B1 독립 엔진을 사용하고, 필요한 계약 보완은 최소 변경 및 표적 회귀로 검증한다.
- main CI 성공 시 `.github/workflows/pages.yml`이 자동 배포한다. B2의 개발 중간 결과가 기존 사용자 데이터에 닿지 않게 한다. B2A/B의 병합 가능한 산출물은 실제 제품 진입점에서 신규 권위를 활성화하지 않는다. 일반 단일 HTML/Pages/PWA 사용자는 기존 경로 그대로다. 테스트 전용 진입점에서 실제 제품 startup/session/UI/backup 경로를 구동하되 공개 URL 옵션, localStorage 실험 플래그, 자동 전환, 배포된 개발용 UI를 만들지 않는다. 가능하면 실제 경로를 공유하는 최소 factory/초기화 함수를 쓰고 제품 진입점·번들 영향은 검사한다.
- 실제 사용자에게 노출하는 활성화는 별도 PR(01C의 최종 검증 뒤) 및 사용자 승인 사항이다. main 자동 배포를 고려하여 활성화 코드 병합을 배포 승인과 동일한 위험도로 취급한다.
- 권장 전환은 명시적 사용자 선택, 원본 파일 백업, 기존 탭/HTML 종료, 단방향 전환. 자동 첫 실행 migration은 기각한다. 구버전·비협력 작성자와의 무손실 혼용은 보장할 수 없다.
- marker와 DB 불일치에는 복구 선택을 제공하는 방향을 권장한다. 실패/불확실 상태에서 별도 설명, 파일 백업, 읽기 및 메모리 게임을 제공한다. 임의 초기화·원본 삭제·조용한 LS fallback·자동 병합 금지. 구체 사용자 문구/진입점 및 제한 환경의 영구 저장 정책은 활성화 전 사용자 승인.
- 현재 단일 head 유지. B1 heavy/huge의 strict p95 5.7/9.8ms는 격리 엔진 측정이다. 실제 입력 경로의 UI 반응·큐 적체·저장 지연·대형 원문·쓰기량을 측정하고 문제가 실증될 때만 키별 레코드 대안을 별도 승인한다. 비동기 완료 지연을 프레임 지연으로 오인하지 않는다.
- Chromium 회귀/실제 경합은 각 구현 PR 필수. Firefox/WebKit/file://의 실측 및 실제 quota 실패 가능 범위는 B2B에서 조기 확인하고 01C에서 최종 판단한다. 지원/비지원 및 원래 제품과의 차이를 기록한다. 현재 오프라인 지원을 근거 없이 축소하지 않는다.

## 2. 작업 단위

| 세션 | 범위 | 금지/종료 조건 |
| --- | --- | --- |
| B2A | IDB store facade, 실제 session/persistence/practice/completion/collections/backup의 계약 검증, 격리된 제품 경로 시험 | migration, 공개 UI, 실제 사용자 권위 전환 금지. 정상/장애/경합 회귀와 기존 CI 통과. |
| B2B | 테스트 전용 실제 startup·sync·leave·migration·복구 경계, 미확정 작업의 재시작 증거 정책, 실제 경로 비용·브라우저 탐색 | 실제 제품 활성화 금지. 전환 프로토콜 검증 및 제한 환경 정책/복구 UX 승인 질문 제출. |
| C | 독립 안전성·호환성·성능·배포 검증 | 미해결 손실/회귀가 있으면 활성화 승인 금지. |
| 활성화 PR | C 결과와 사용자 승인에 따른 제품 진입점 및 최소 UI 연결 | 최종 HEAD CI, 실제 배포 대상 동일성 검증. 자동 병합 금지. |

B2A가 끝나기 전에 B2B를 임의로 시작하지 않는다. B2B 범위는 B2A의 실제 결과로 좁혀 확정한다. 각 세션은 동일 PR에서 체크포인트를 이어간다. 현재 설계 PR 병합 후 B2A만 착수 가능.

## 3. B2A — 구체 구현 및 시험

### A0 계약과 회귀 기준

AGENTS.md, CURRENT.md, FEATURE_MAP 관련 행, K5/K8/K11, B1 결과 §1/§5.2~5.4를 읽는다. 실제 store 호출자의 읽기/쓰기/동기 API/직접 localStorage/실패·재시도/overlay 사용을 좁혀 지도화한다. 기존 store/session 및 browser/storage의 기대값을 보존한다. B1의 12개 전파 모형과 9개 IDB 실제 탭 조합을 재사용한다. 동일 완료·다른 완료·같은 판 guard는 제품 session 경로에서도 검증한다. legacy 모형의 결함 재현은 관측 시험이지 CI 실패 시험이 아니다.

### A1 IDB store facade

기존 createStore의 공개 소비자 계약을 보존하는 명확한 IDB factory/구현을 만든다. 범용 adapter/DI/context/registry/event bus 금지. legacy를 통째로 복제하지 말고 차이가 실제 backend 경계에 드러나도록 한다. 상태 관리 공용화가 필요하다면 동작 보존을 증명하고 범위를 보고한다.

- 읽기/원문/revision/seen/note/changed: 완결된 표시본과 현재 트랜잭션 read를 구분. refresh 자체는 seen을 갱신하지 않음. JSON null과 부재, denied/corrupt의 의미 보존.
- transaction(plan)은 최신 IDB head의 readwrite 안에서 동기 계획/guard/격리/삭제. 트랜잭션 바깥의 쓰기 금지. success는 complete 이후. legacy journal/recover/동기 commit을 IDB에서 성공으로 가장하지 않음. 실제 필요한 호출자는 좁게 수정하거나 명시적 비동기 경로 사용.
- 성공 후 seen은 해당 작업이 실제 승인한 원문에 한정. no-op 및 guard가 읽은 원문의 계약도 보존. 늦은 결과로 최신 표시본/활성 Game 역전 금지.
- keep/keepAsync/retry/drop/resolve와 clean/dirty/failed/conflict 상태를 실제 소비처로 검증. 기존 retry closure가 새로운 operation을 생성해 미확정 비멱등 작업을 재실행하지 않도록 같은 operation과 취소 기준을 보존. 대기 작업 대체/세션 변경 시 이전 미확정 작업을 조용히 버리지 않는다. 새 작업의 보류 상태는 화면/백업에 전달한다.
- unknown에서 같은 연결의 새로운 쓰기는 held, 읽기와 기존 안전한 settle만 허용한다. 연결 교체 시에도 메모리에 남은 미확정 ID를 먼저 확인하고 판정 불가면 보류 유지. 같은 operation의 정상 결과와 receipt 결과를 구분한다. 불명확 결과에서 임의 retry/rollback 금지. 이전 작업이 확정되지 않은 채 새 쓰기가 시작되는 것을 제품 계층에서 막도록 필요한 직렬화 범위를 검증한다.
- 정상 {head,value}는 기존 처리, 복구 {head,outcome}은 실제 확인된 사실 및 최신 head만 사용. 성공 확인을 duplicate/승리 카드로 추측하지 않으며 원래 plan을 다시 실행하지 않는다. 완료 상태·pendingFinishes·Game 동일성은 확인된 결과만으로 조정하고, 결과 값이 없으면 중립 복구 상태를 명시한다. UI 노출은 별도 승인.

### A2 원문 보호와 제품 소비처

persistence, practice-slots, completion, collections, session의 중첩 read/격리 호출을 같은 transaction에 바인딩한다. plan 취소/guard 충돌/abort에서 모든 staged 격리가 함께 폐기되는지 확인한다. 격리만 필요한 operation도 명시적으로 커밋되며 보존 실패를 성공으로 보고하지 않는다. 기존 unsafe/deferred 원문 보호, 최대 20개 정책, 동일 key/text, 손상된 격리 목록 원문 보호를 보존한다. 기존 정상 소비처를 수정할 때 실제 계약 변경과 단순 주입 변경을 구분한다.

### A3 백업 및 회귀

- export는 일관된 readonly head 하나와 해당 탭 overlay로 작성. 실패 시 마지막 확인된 head와 미저장 overlay만 사용하고 불완전함을 결과로 드러낸다. LS 원문과 섞지 않는다. 기존 v1/v2 파일 형식 및 500/50/20 계약 유지. 별도 migration용 exact raw 보관은 B2B.
- import는 단일 transaction의 실제 최신 키 집합으로 삭제/쓰기/격리/원문 병합을 수행. import의 격리 목록 직접 쓰기와 자동 quarantine의 충돌(protection-conflict)을 실제 손상 입력으로 시험하고 보존 정책을 명시한다. 다른 게임 키 변경 금지.
- 정상/실패/보류 경로의 실제 session, 완료 및 보관함, guard, 동일 Game, backup overlay, active/pending job, reload에 앞선 연결 교체를 검증한다. no-op, raw null/부재, 격리·import 경쟁, stale 결과 및 응답 유실(복구된 값 없음)을 포함한다.
- 제품 startup 경로가 활성화되지 않는 테스트 전용 구동으로 검증한다. B1 기존 테스트 삭제/완화 금지. 기존 12/9 조합과 실제 소비자 검출력을 대조한다. full CI 및 두 build가 성공해야 한다.

## 4. B2B — 전환과 시작의 안전 계약(후속 설계 게이트)

### 4.1 탐색

B1 결과 §5.1의 marker 존재/부재/denied/invalid 분기를 유지하되 탐색 결과를 더 세분화한다. 고정된 DB 이름을 쓰고 marker의 임의 DB 주소를 신뢰하지 않는다. 신설 DB의 upgrade를 중단한 확정 부재와 기존 DB에 head가 사라진 경우를 절대 같은 missing-head로 처리하지 않는다. 후자는 손상/복구 대상이다. blocked, 버전 오류, 시한 초과, 접근 거부, schema 오류는 부재가 아니다. databases()는 최적화/진단일 뿐 단독 판정 근거가 아니다. 기존 DB 탐색은 쓰기 없음, 부재 탐색은 새 DB/schema/head가 남지 않음을 시험한다. epoch 미지 상태에서도 구조 검증·필요 최소 메타 조회가 가능해야 한다. 둘 다 삭제된 상태는 신규 설치와 구분할 수 없는 정보 한계이며 조용한 복구 성공 주장 금지.

| 관측 | 허용 |
| --- | --- |
| marker 정상 + 같은 epoch/head 검증 성공 | IDB 읽기/쓰기(미확정 복구 조건 충족 시) |
| marker 없음 + DB 확정 부재 | 전환 전 legacy 경로 후보(동시 전환 경계 확보 시) |
| marker 없음 + DB 존재/손상 | D, 복구 선택, 자동 채택/덮어쓰기 금지 |
| marker 있음 + DB 부재/손상/epoch 불일치 | D, 원본 보호 |
| marker 접근 거부/잘못된 형식 또는 탐색 결과 불명 | D 후보, 원본 보호. 제한 환경의 기존 legacy 호환 정책은 활성화 전 사용자 결정. |

### 4.2 진입 경쟁과 전환

탐색만으로 권위 선택을 확정하면 다른 탭의 전환과 경쟁한다. 협력하는 신규 버전의 legacy writer와 migration이 공유하는 배타 경계(기존 Web Lock 재사용/필요 시 명확한 별도 모드 lock)를 설계·시험한다. startup/recover/quarantine/직접 쓰기/지연된 저장/leave까지 포함한다. 잠금 아래 최신 권위와 전환 표식을 검증한 뒤 쓰거나, legacy 탭의 수명 동안 모드 경계를 유지하는 방식을 비교한다. stale localStorage marker만으로 판정하지 않는다. IDB 확인 불능/lock 실패 시 안전한 전환을 주장하거나 무잠금으로 migration을 실행하지 않는다. 장시간 lock/중첩 교착/비정상 탭 종료를 시험한다. 정상 IDB 쓰기에는 Web Locks 의존을 도입하지 않는다.

구버전은 이 경계를 따르지 않는다. 사용자에게 다른 구버전 HTML/탭을 닫고 원문 파일 백업을 수행하도록 안내한다. BroadcastChannel 무응답 또는 독점 lock 성공은 구버전 부재 증명이 아니다. 임의 비협력 쓰기까지 원자적 snapshot을 보장할 수 없다는 한계를 명시한다.

원본 exact raw(게임 키, legacy, unreadable, 복구 전 필요한 journal/revision 포함) 백업/보존 → journal recovery 결과 확인 → 잠금 경계에서 불변 입력 확보 → 새 epoch와 head 원자적 초기화 → 재조회 원문 및 키 대조 → marker 기록. 원본 자동 삭제 금지. 전환 중 실패한 단계별 결과, 초기화 완료 후 marker 기록 실패, 동시 초기화의 서로 다른 epoch, 구버전이 나중에 쓴 원본(원문 비교, rev만으로 증명하지 않음), marker/DB 개별 삭제 및 양쪽 삭제를 검증한다. 미전환 상태로 돌아가는 것이 확정되지 않으면 D 유지. 구버전 복귀는 명시적 백업/선택이며 자동 병합 없음. 파일 다운로드 호출 성공이 실제 파일 보존을 증명한다고 주장하지 않는다.

### 4.3 미확정 작업과 재시작

B1 receipt 한 건과 연결 내 hold를 보존한다. B2A의 동일 세션/연결 재생성 회복 외에 reload·페이지 종료 전에 어떤 증거를 남겨야 하는지 검증한다. 단순히 오류 수신 뒤에만 ID를 기록하면 commit 후 응답 유실 창을 놓친다. 최소 write-ahead ID/epoch 증거(sessionStorage 등)와 필요 시 bounded durable intent/receipt를 비교한다. sessionStorage는 탭 종료·새 탭·일부 복원에서 보존을 보장하지 않으므로 그 범위를 명시한다. 증거 기록 실패 또는 미확정 증거가 사라지는 경우의 정책을 설계하여 조율자 승인 받기 전 실제 데이터 활성화 금지. 영속 증거를 선택한다면 게임 데이터 커밋과 결과 증표의 원자성, 크기·정리·실패·다른 탭 진행 및 orphan 복구를 검증하고 필요 없는 범용 로그/저널 시스템을 도입하지 않는다.

재시작 뒤 자동 재계획 금지. 확인 가능한 커밋만 채택하고 판정 불가는 읽기/백업·명시적 사용자 복구로 넘긴다. IDB 전환 상태에서 LS 쓰기로 강등하지 않는다. 기존 IDB head의 valid 내용이 외부 증거 없이 통째로 과거로 복원된 경우 검출 불가임도 기록한다.

### 4.4 비용, UI 및 호환성 게이트

실제 startup/sync/leave/backup 경로에서 IDB/Locks 거부, blocked/versionchange, quota/abort, 탭 종료/응답 유실, 파일 URL 및 PWA 업데이트를 검증한다. IDB 알림은 힌트로만 사용한다. strict 옵션의 실제 지원 및 비용 기록. Firefox/WebKit 실행 실패 시 원인을 기록하고 성공으로 간주하지 않는다. 기존 오프라인 저장 가능한 환경에서 새 정책이 저장을 막는 경우 사용자 결정 필요. 복구 UI에는 원본 보호, 파일 백업, 권위 선택의 위험, 저장 보류 이유를 이해 가능한 한국어로 표기한다. 기존 디자인 시스템 적용. UI 구현은 활성화 승인 범위와 분리한다.

## 5. 체크포인트와 승인

각 세션은 AGENTS.md 및 실제 package.json을 우선 읽는다. 첫 의미 있는 변경과 CURRENT.md를 커밋·push하고 Draft PR을 정식 전체 테스트 전에 생성한다. 각 체크포인트에서 커밋·push, 동일 PR 유지, 최종 HEAD의 lint/typecheck/format/unit/browser/build/build:pages 및 all checks pass를 확인한 뒤 Draft 해제. 기존 시험의 의미와 설계 검사 유지. 실행하지 않은 시험, 실제 토큰 감소, 물리 내구성을 주장하지 않는다. 자동 병합·다음 세션 임의 착수 금지.

B2A 결과에는 실제 코드/시험 계약, 기존 제품 진입점 및 사용자 저장 영향, 신규 테스트의 검출력, B2B 잔여 위험을 기록한다. B2B에서는 위 전환/재시작 경계의 구체 설계 및 시험으로 확인된 정책을 제출하고, C 이전에 활성화 조건을 사용자에게 명시한다. 설계 승인과 제품 사용자의 데이터 전환·배포 승인은 별개다.

권장 모델(비용 우선): B2A Claude Sonnet 5.5 High 또는 GPT-6.2 Sol High. 명확한 제한적 구현은 Medium으로 충분하면 낮춘다. B2B 역시 Sonnet/Sol을 우선하며 해결되지 않은 특정 문제에만 Opus/Astra를 제한적으로 사용한다. 상위 모델을 일반 기본값으로 쓰지 않는다.
