# SAVE-01D1 결과 — 출처별 읽기 전용 복구 파일

기준은 PR #145 병합 직후 원격 main `de6b3f160bebaae8327e0f0dfa8abd6c7c81d178`이다. 기준 CI와 `all checks pass`가 성공했다. D1 파일은 실행 중 IDB 세션과 D 보류 시작의 시험 전용 진입에서 생성한다. 일반 제품의 저장은 localStorage와 기존 저널을 사용한다. [기준 CI](https://github.com/armydoyun/sudoku/actions/runs/49033464137) · [PR #146](https://github.com/armydoyun/sudoku/pull/146)

## 수집·조립과 파일 계약

`snapshotRecovery`는 요청 시 메모리와 마지막으로 채택한 head를 동기 사본으로 만든다. 첫 localStorage·marker 표본 뒤, 독립 연결의 IDB 조회가 한 `readonly` 트랜잭션으로 `head`, `migration-source`, `intent:` 범위를 읽는다. 그 결과를 받은 뒤 localStorage·marker를 다시 읽는다. `readRecovery`는 버전·스키마·시간 제한과 연결 종료를 유지하며, 새 DB의 upgrade를 중단하고 AbortError를 확인한다. 공개 권위의 `openAuthority`, `inspectIntents`, K5의 guard와 C1의 BFCache 보호가 사용하는 저장 프로토콜은 현행 계약을 유지한다. [활성화 설계 §3·§6](SAVE_01_ACTIVATION_BLUEPRINT.md#3-복구-입력) · [C1](SAVE_01_RESULT.md#save-01c1--c4-p1-후속-보완)

UTF-8 JSON 최상위 필드는 `format: "sudoku-recovery"`, `version: 1`, UTC ISO 8601 `capturedAt` 및 다음 일곱 출처다. 각 출처는 `{status, observedAt, verification, data, problem?}`이다. `observedAt`은 해당 관측 단계의 시각이다. 여러 출처의 관측에는 공통 트랜잭션이 없다. [수집 구현](../js/app/save-recovery.js) · [형식 검사](../js/app/save-recovery-format.js)

| 출처 | 자료와 판정 |
| --- | --- |
| `lastConfirmedHead` | 활성 IDB store가 채택한 마지막 사본과 그 시각. `confirmed`는 사본의 채택 시점을 가리킨다. 보류 시작은 `not-available`. |
| `observedHead` | 이번 조회의 `{format, epoch, rev, keys, raw, receipt}`. 읽힌 유효 사본은 `structural-only`. 다른 유효 출처의 epoch와 다르면 `mismatch`. receipt는 각 head 안에만 남긴다. |
| `migrationSource` | 전환 직전 `{format, epoch, raw}`의 독립 관측. head와 무관하게 구조를 확인하며 비교 가능한 epoch가 다르면 `mismatch`. 머리 레코드 누락과 DB 부재는 각각 `missing-head`, `database-absent`로 구분한다. |
| `legacy` | 관측한 키와 실제 문자열 `raw`, 해석 가능한 `revision`, `invalidKeys`, 키 열거 상태 `listed`, 접근 문제 `failures`, 재대조 결과 `recheck`. 재대조가 다르거나 불완전하면 확보한 두 번째 원문도 보존한다. 정상 빈 저장소는 `read` 및 `raw: {}`. 완전한 열거에서 없는 키, 빈 문자열, 문자열 `"null"`, 접근에 실패한 키가 구분된다. |
| `marker` | 정확한 `text`, 파싱 `reading`, 재대조 시각과 문자열. 부재·손상·접근 거부 및 epoch 불일치, 표본 간 변경을 표현한다. |
| `intents` | 키, 원래 값과 항목별 검사. 구조와 키, epoch, 작성자, revision, 상태 및 outcome을 검사한다. 이번 head의 같은 revision에 속하는 commit은 작성자와 receipt의 ID·outcome이 모두 맞을 때 `confirmed`. 이전 revision의 기록은 구조 수준이며 pending은 `unconfirmed`. head가 없거나 손상됐으면 유효한 레코드도 `unconfirmed`다. 목록의 빈 값과 DB 부재가 구분된다. |
| `memory` | `pending`, `settings`, `current`, `quiz`, `practice`, `course`, `finishes`, `protectedRaw`, `pendingJobs`, `unavailableJobs`, `operations`, `screen`, `screenState`. pending에 포함된 키의 명시적 null은 삭제 의도다. 활성 화면 사본에는 아직 합산하지 않은 경과 시간, 선택·모드 등 탐색 상태 및 코스 맥락을 보존한다. |

상태는 `read`, `absent`, `unreadable`, `invalid`, `partial`, `not-available`이다. `verification`은 `confirmed`, `structural-only`, `unconfirmed`, `mismatch`, `not-applicable`이다. 조회 성공, 같은 관측 안의 관계 확인, 실행 중 store가 채택한 사본은 각각 계약이 다르다. D에서 읽은 사본에 쓰기 권위가 생기지 않는다. pending 레코드는 작성자의 종료나 사용자 데이터의 복구 가능성을 입증하지 않는다. [기존 증거 계약](SAVE_01B2B2_RESULT.md#3-r2--영속-증거-계약)

- 정상 저장의 256개 증거 한도와 별도로 복구 읽기는 최대 1,024개를 수집한다. 1,025번째가 보이면 `partial/intent-limit`이다. 개별 요청이 실패해도 먼저 읽은 자료를 유지한다. 요청 결과가 도착했지만 트랜잭션 완료가 시간 안에 전달되지 않으면 얻은 점 조회를 보존하고 증거 목록에 `partial/timeout`을 기록한다.
- localStorage의 범위는 기존 `gameKey`, `legacy.v3`, 저널·revision이다. 다른 게임과 `techniqueTier`는 수집 대상에서 제외한다. 원문은 파싱 결과와 별도로 보존한다. JSON으로 손실 없이 표현할 수 없는 IDB 구조는 `invalid/non-json` 및 `{rawStrings, omissions}`로 표시한다. 배열 구멍, 순환 및 공유 참조, BigInt·특수 객체를 정상 레코드로 바꾸지 않는다. 특수 객체 내부와 구조 순회 한도(깊이 64, 레코드당 50,000 방문) 밖은 경로와 표현 불가 사유로 남긴다.
- 메모리는 저장·재시도, 화면 시각 누적, 완료 정산을 호출하지 않는다. 완료에는 시도 ID·판·단계·시각, `unsaved` 또는 `unconfirmed`, 연결이 가진 기존 ID를 담는다. 직접 transaction의 결과가 불명이면 보유한 작업 ID와 상태를 남기고 입력 범위를 `partial`로 표시한다. 계획·실행 함수·재시도 참조는 파일에 들어가지 않는다. D의 이전 문서 메모리는 `not-available`이다.
- 파일 `sudoku-recovery-<UTC 시각>.json`의 시간 부분에서 콜론을 하이픈으로 바꾼다. 기존 백업과 작은 Blob/URL 요청 함수를 공유하며 조립·판독은 별도다. 취소·예외 시 즉시 URL을 해제하고 요청한 URL은 기존과 같은 10초 뒤 정리한다. 앵커는 두 경우 모두 제거한다. 클릭이 반환됐다는 결과는 브라우저의 다운로드 시도까지만 표시한다.

## 결정적 검증

시험은 합성 fixture만 사용했다. Playwright 다운로드 이벤트 뒤 다운로드 경로의 실제 바이트를 읽었으며, 엄격한 UTF-8 디코딩과 바이트 재인코딩 일치, 필드 계약의 독립 Node 판독, 원문 문자열 단위 대조까지 수행했다. `readRecoveryFile`은 라이브 저장소를 조회하지 않는다. 파일로 확인할 수 있는 범위는 구조와 내부 교차 관계다. [Chromium 시험](../tests/browser/save-recovery-file.test.mjs)

| 요구 | 관측 |
| --- | --- |
| A, J, L, N | 시험 전용 제품 화면에서 실파일 두 번을 내려받았다. 아직 합산하지 않은 4,200ms와 화면 탐색 변경을 보존했고, Game의 elapsed·view 및 세션 메모리는 그대로였다. 수집 문서에서는 IDB open 두 번, readonly 두 번, IDB put/add/delete/clear와 LS 쓰기 0회였다. 별도 페이지가 읽은 전후 IDB 전체 레코드와 localStorage 전체 문자열이 동일했다. |
| B, F, G, H | D의 실제 파일에서 전환 당시와 현재 LS를 분리했다. 선행 공백·탭·CRLF·Unicode·이스케이프, 빈 문자열·문자열 `"null"`·손상 JSON이 바이트 왕복 뒤 같았다. 이종 epoch marker, 손상 marker, revision 원문과 해석 값을 확인했다. |
| C, D, E, O | head 부재·구조 손상에서도 전환 자료와 pending 및 완료 레코드를 유지했다. 키/ID, epoch, 작성자, 미래 revision, receipt 불일치·특수 구조·범위 끝 유니코드 키를 확인했다. 부재·읽기 거부·open 및 트랜잭션 시간 초과·부분 수집·정상 빈 목록이 구분됐다. 신규 DB는 upgrade가 중단됐고 후속 `indexedDB.databases()` 목록이 비어 있었다. |
| I, J | 일반·연습·튜토리얼 판, 코스 진행과 출처, 설정, 퀴즈 null, 미정산·결과 불명 완료, 메모리 원문, 기존 작업 ID를 확인했다. 요청 직후 실제 Game의 시간과 이력, 연습 판, 설정을 바꿔도 사본은 유지됐다. 직접 transaction의 확인 응답 소실에서 재실행 0회와 입력 범위 `partial`을 확인했다. |
| K, N | readonly 네이티브 완료 전달을 제어한 동안 다른 탭에서 head·LS·marker를 갱신했다. 파일에는 먼저 관측한 IDB revision과 이후 달라진 exact LS 및 marker가 함께 기록됐다. 수집 문서의 트랜잭션과 쓰기 호출을 별도 계측했다. 세션 화면 시험의 기존 600ms 탐색 타이머는 수집 구간에서 분리했다. |
| L, M | 실제 요청, 반복 요청, 클릭 예외, 시작 전 취소 및 앵커 부착 직후 취소를 검증했다. 성공과 실패·취소의 URL 해제, 원본 불변을 확인했다. 일반 백업의 실제 v2 파일을 읽고 v1/v2를 현행 가져오기 경로로 적용했다. 복구 파일과 전환 원문 파일은 둘 다 일반 `readBackup`에서 거절됐다. |

### 표적 변이

격리한 복사본에서 readonly를 readwrite로 교체, 신규 DB upgrade 중단 제거, LS 원문 trim, 메모리 캡처를 첫 비동기 읽기 뒤로 이동, 증거 한도 표시 제거, receipt outcome 검사 무력화, head 누락 시 증거 폐기, 실패·취소 URL 해제 제거를 각각 적용했다. 해당 시험이 기대한 동작 위반을 검출했으며, 실행 뒤 원래 바이트로 모두 복원했다.

## 배포 대조 및 검사

일반 단일 HTML과 Pages는 합성 판 입력·재열기에서 localStorage 권위를 검증하며, 제품 문서의 IDB `open`은 0회다. 기준 main과 두 빌드의 바이트 차이는 내장 JS에서 생긴다. 공개 앱 번들에 이미 들어 있던 세션과 게임 API에 읽기 전용 메모리 사본 및 화면 사본이 추가됐고, 기존 백업의 다운로드 요청이 공용 함수로 이동했다. 변경된 HTML의 해시가 Pages 서비스 워커 캐시 식별자에 반영된다. 복구 파일 조립기와 검증 진입은 공개 번들에서 제외됐다.

| 파일 | 기준 → D1 | SHA-256 앞 12자리 |
| --- | --- | --- |
| 일반 `index.html` | 473,432 → 474,211 bytes | `0c18b12a4252` → `97fbc65f4f23` |
| Pages `index.html` | 473,488 → 474,267 bytes | `f2af3f7d41d1` → `04fa356e21dd` |
| Pages `sw.js` | 캐시 버전 `12220f0364e7` → `224fed1522ec` | `7328ddbd87c4` → `7180060d7b10` |

두 HTML에서 내장 JS 구간을 제외한 바이트, Pages 아이콘·manifest·.nojekyll은 같았다. Node 24, Playwright 1.63.0, 시스템 Chromium 156에서 로컬 검사를 실행했다. PR의 CI는 Node 22에서 필수 정적 검사, unit/browser, 두 빌드와 `all checks pass`를 기록한다. [PR 필수 검사](https://github.com/armydoyun/sudoku/pull/146/checks)

## 인수인계 및 관측 한계

- D2는 현행 저장 프로토콜과 메모리·작업 증거 경계를 유지하고 비용을 독립 계측한다. 이번 변경에는 저장 최적화·스키마 변경이 없다.
- D3는 각 출처의 상태 및 `problem`, LS·marker 재대조, `screenState`, `unavailableJobs`를 사용자 안내에 연결할 수 있다. 파일 생성 요청 결과와 실제 보관 확인은 다른 단계다. 복구 파일 적용, 권위 선택, 병합, 데이터 복원은 별도 승인 범위다.
- 아직 전파되지 않은 LS 변경, 두 관측 사이의 변경 후 원복, 전환과 함께 이미 종료된 문서의 메모리는 알 수 없다. 메모리는 현재 세션이 갖고 있는 값의 사본이다. 직접 계획의 원래 입력이나 아직 작업 ID를 받지 않은 직접 호출은 수집할 수 없다. 오래된 증거가 이미 정리됐으면 하나의 receipt로 다른 작업을 정산할 수 없다.
- 이 검증의 실제 다운로드·결함 주입은 Chromium에서 수행했다. OS 디스크 기록, 저장 대화상자 이후의 브라우저/OS 취소, 대상별 실제 출시 검증은 관측 범위 밖이다. 저장소 전체의 외부 인증·최신성이나 파일 진위를 파일 자체로 입증할 수 없다.

## 조율자 독립 검토 후속 · 대형 메모리 보존

검토 기준 `74c5c4c48fb0452d18ac6f914cfa75f5a33d4ef4`에서 실제 `Game`에 후보 메모와 숫자를 입력하고 8회 되돌렸다. 단일 판의 직렬화 결과는 이력 8,993개, 다시 실행 기록 8개, JSON 구조 방문 54,111회, UTF-8 108,803바이트였다. 기존 50,000회 제한은 이 정상 자료를 `memory.invalid/non-json`으로 표시했다. 메모리 항목에 남은 필드는 `rawStrings`와 `omissions`뿐이어서 숫자·불리언 설정, 후보 메모, 조작 배열, pending의 퀴즈 null이 사라졌다. 같은 조작을 일반 판, 연습 판 두 개와 화면 사본에 적용한 Chromium 다운로드에서 `memory.status === "read"` 단언이 수정 전에 실패했다.

### 변경된 메모리 계약

- 분리한 메모리의 값을 JSON으로 복사하면서 키, 구두점, 문자열 이스케이프를 포함해 최대 512 Ki UTF-16 코드 단위를 보유 자료에 배정한다. 깊이 제한은 64다. 작은 조작 이력을 방문 횟수만으로 분류하던 기준은 IDB 구조화 자료에 적용하던 기존 경계로 남긴다. pending과 설정 등 세션 요약은 판 이력보다 먼저 복사한다.
- 완전한 `read`에서 일반 `memory.data` 필드 계약은 같다. 크기나 깊이만 제한되면 `partial/unconfirmed/memory-structure-limit`과 `{retained, omissions}`를 기록한다. 실제 순환 참조, 희소 배열, 특수 객체를 발견하면 `invalid/not-applicable/non-json`이며 확보한 값과 발견한 사유를 같은 형태로 남긴다.
- `retained`는 숫자, 불리언, 문자열과 관측한 null을 원본 경로에 보존한다. 누락된 객체 멤버는 생략하고 배열은 원래 인덱스의 앞부분을 유지한다. `omissions`의 `path`, `problem`과 필요 시 `remainingItems`·`remainingKeys`로 누락 시작 위치 또는 남은 멤버가 있는 객체를 표시한다. 파일 검사기는 경로와 보존 자료가 맞는지 확인하며 기존 v1의 `rawStrings`·`omissions` 보고도 읽는다.

### 검증과 남은 한계

- 8,993개 이력의 일반 판과 연습 판 두 개, 같은 크기의 화면 사본을 브라우저에서 실제 다운로드했다. 파일 경로의 UTF-8 바이트를 Node에서 읽고 독립 파일 검사기로 확인했다. 표본 파일은 440,184바이트였다. 세션 사본과 전체 배열을 대조해 후보 메모 및 Undo/Redo 이력, 설정, 문자열, pending 퀴즈 null을 확인했다.
- 52,000개 이력으로 실제 출력 크기 제한을 넘겼다. 앞에서 확보한 37,332개 이력 위치와 누락 경계, 읽은 원본 IDB head·revision·pending intent, 전환 원문 및 현재 LS를 확인했다. 별도 시험에서 깊이 제한과 순환 참조·특수 객체·희소 배열을 구분했고, 누락된 값을 파일에 null로 넣거나 상태를 바꾸면 독립 판독이 거절했다.
- 두 실제 세션에서 내보내기 전후 메모리 스냅숏, IDB 전체 레코드와 LS 원문을 직접 대조했다. 수집 경로는 readonly 트랜잭션 1회와 쓰기 호출 0회였다. 기존 D1 12개와 신규 3개를 포함한 Chromium 표적 시험 15개가 로컬에서 통과했다. 일반 v1/v2 백업 호환성과 두 복구 형식의 일반 가져오기 거절도 포함했다. [표적 브라우저 시험](../tests/browser/save-recovery-file.test.mjs) · [PR #146 검사](https://github.com/armydoyun/sudoku/pull/146/checks)
- 검토 HEAD와 후속의 `build`, `build:pages`를 로컬에서 각각 실행했다. 일반 단일 HTML과 Pages 배포 파일 전체가 검토 HEAD와 바이트 단위로 일치했다.
- 한도는 이미 분리한 메모리의 JSON 보유 자료에 적용한다. 원래 Game, 최초 분리 복사, 누락 위치 정보나 다른 출처까지 포함한 파일 전체의 메모리 사용량·바이트 한도와는 범위가 다르다. 배열 누락 경계 이후는 순회하지 않으므로 파일이 보여 주는 손상 원인은 관측한 범위에 한정된다.
