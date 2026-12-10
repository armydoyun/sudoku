# SAVE-01B2A 제품 저장 통합 결과

기준 main은 `c0b524b25c3a59db6acb10cf0bdb8fd886d02d07`이며 설계 PR #139의 병합 커밋과 일치한다. 변경은 [PR #140](https://github.com/armydoyun/sudoku/pull/140)에 있다. 테스트 전용으로 B1 권위를 실제 제품 저장 소비처에 연결했다.

## 계약 지도

| 경계 | 구현 및 보존한 계약 |
| --- | --- |
| K5 표시·읽기 | `idb-store.js`의 read/text/keys는 전환 안에서는 최신 head를, 밖에서는 완결된 표시본을 사용한다. JSON null과 키 부재가 구분된다. refresh는 표시본만 갱신한다. 성공은 complete 이후 처리하며 원문이 승인된 키와 guard만 seen에 반영한다. 더 최신 revision의 note와 표시본을 유지한다. |
| K5 쓰기·상태 | `save-authority.js`의 readwrite 안에서 계획, guard, 격리, 쓰기와 삭제가 끝난다. 취소 및 no-op은 revision을 유지한다. session의 keepAsync와 충돌 재시도는 작업에 바인딩된 transact를 받는다. IDB의 동기 keep/commit과 legacy journal/recover 호출은 명시적으로 오류를 돌려준다. 일반 제품의 동기 계약은 legacy 구현에 있다. |
| K5 미확정 | 한 facade 안의 쓰기를 직렬화한다. 미확정 operation, 최초 guard와 취소 판정은 보존한다. 뒤의 교체 작업은 결과가 정해질 때까지 계획 없이 보류된다. drop과 resolve는 사용자 선택을 기존 작업의 취소 판정에 전달하고 미확정 ID를 유지한다. 읽기는 가능하다. 새 연결에서 ID를 confirm하며 영수증이 밀리면 같은 실행에서 쓰기가 계속 보류된다. |
| K5 원문 | persistence와 practice-slots 등 중첩 호출은 현재 트랜잭션에 격리를 단계화한다. 전환 밖의 보호는 재시도 가능한 격리 전용 전환으로 실행한다. 보존을 마칠 때까지 unsafe 원문이 있는 키를 보호한다. 손상된 격리 목록의 원문과 같은 key/text dedup을 유지하고 최근 20개를 보존한다. |
| K11 Game·완료 | 일반 IDB 완료는 실제 value를 사용한다. 응답 유실 뒤 영수증은 커밋 사실과 head만 확인한다. session은 최신 기록·보관함 projection을 읽고 완료 점수나 duplicate 카드를 합성하지 않는다. 끝난 판의 작업만 해당 슬롯에서 취소해 다른 활성 Game과 대기 진행을 유지한다. 늦은 결과에 최신 표시본이나 활성 Game을 양보하지 않는다. |
| K8 백업 | export는 readonly head 하나에 미저장 진행·설정·퀴즈·연습·확정 실패한 완료를 반영한다. 읽기가 실패하면 확인된 표시본을 쓰고 complete=false를 반환한다. 미확정 완료는 재생하지 않으며 결과 역시 불완전으로 표시한다. import는 최신 격리 목록과 키 집합에서 삭제·쓰기·격리를 한 번에 계획한다. 새로 보호한 원문은 파일에서 가져온 항목보다 20개 보존 순위가 높다. 명시적 목록 쓰기와 자동 보호가 겹치면 protection-conflict를 유지한다. |

## 파일과 제품 영향

- `js/app/idb-store.js`를 추가했다. `store.js`는 기존 legacy 저장과 작업 상태를 유지하고, job이 쓸 transaction 인자 및 타입을 연결했다. `save-head.js`는 최신 head를 계획에 넘기고 import가 명시한 격리 병합을 처리한다. B1의 `save-authority.js`는 변경 없이 사용한다.
- `persistence.js`, `practice-slots.js`, `session.js`, `backup.js`에서 backend를 좁게 연결했다. completion과 collections는 기존 계획과 readIn을 그대로 사용한다. collections와 save-status는 저장 타입 참조만 갱신했다. 저장 실패·미확정 IDB 완료는 결과 값을 돌려주지 않는다. legacy의 메모리 점수 fallback과 노출 동작은 유지한다. pin 실패 롤백은 최초 대상 Game에 적용한다.
- `main.js`는 원래 localStorage store와 저널 복구로 시작한다. 완료 값 부재 처리와 다운로드 결과의 성공 여부 연결을 추가했다. `ui/game.js`는 결과 값이 없는 경우 카드를 만들지 않는다. 테스트는 라우팅한 Chromium 컨텍스트에서만 store 생성 블록을 치환한다. 공개 URL 옵션·실험 플래그·사용자 저장본 전환 경로가 없다.
- `tests/browser/save-authority.test.mjs`에 실제 제품 session, 백업, 결과 UI, 기존 진입점 시험을 추가했다. `tests/browser/helpers/save-session.mjs`는 테스트 store를 기존 소비자에 조립한다. B1 시험의 기존 설정과 단언은 그대로다. 제품 회귀 중 발견한 연습 상태 콜백의 호출 형태와 모듈 타입 참조 순환을 수정했으며 관련 기존 시험을 그대로 실행했다.

## 시험과 검출 경계

| 시험 | 검출하는 실패 |
| --- | --- |
| 기존 B1 전파 모형 12개와 Chromium IDB 9개 조합 | stale head를 계획에 쓰면 중복 완료·기록 유실·guard 덮어쓰기가 재현된다. 기존 B1 변이 시험과 abort·응답 유실 단언을 유지했다. |
| 제품 session 9개 조합 및 legacy Web Locks 대조군 | 동일 완료 한 건, 다른 완료 두 건, 기존 제3 보관 판 유지, 한 판에 guard 승자 한 명을 각각 확인한다. Undo/Redo와 저장을 거쳐 같은 Game 객체와 입력을 유지한다. legacy 대조군의 두 session은 한 문서의 localStorage를 함께 쓴다. |
| 원문·no-op·오류 | JSON null/부재와 공백 포함 원문 비교, guard·취소·실제 abort에서 격리 해제, 보존 실패 알림 금지, 격리 전용 커밋과 중복·20개 한도를 검사한다. |
| 미확정·늦은 응답 | 실제 네이티브 complete의 전달을 지연하거나 유실시킨다. 기존 작업 정산을 새 계획으로 실행하면 계획 횟수와 revision이 바뀐다. 같은 키의 교체·drop 및 새 연결에서 영수증이 밀린 채 재시도해도 보류된다. retry 중 응답이 유실된 작업과 같은 ID로 대기하는 후속 쓰기 모두를 보존하는 회귀도 추가했다. 활성 후속 작업 확인을 뺀 격리 사본에서는 후속 계획이 0회라 이 시험이 실패했다. 결과 카드·기록·활성 Game이 늦은 완료에 역전되지 않는지 확인한다. |
| 백업 | readonly 한 건, 오래된 localStorage mirror 배제, 읽기 장애와 미확정에서 complete=false, 진행·미저장 완료 overlay를 확인한다. 손상된 실제 입력의 protection-conflict, abort 뒤 head 동일성, 새 키가 생긴 뒤 import 삭제, v1/v2 왕복 및 500/50/20 경계를 확인한다. 다른 게임 키와 legacy 보존 키의 비간섭을 검사한다. |
| 제품 진입점 | 테스트에서 생성부를 바꾼 Chromium의 실제 완료 결과 UI를 검증한다. 원래 진입점으로 연 페이지는 플레이와 완료를 localStorage로 기록하며 IDB open을 호출하지 않는다. |

## 실행 기록

검증한 코드 HEAD는 `5fda751e2fcc8beec1668308d46b760d7928b9e7`이다. 정적 검사, 단위, 브라우저, 두 빌드와 **all checks pass**가 모두 성공했다. 결과 기록 커밋의 전체 검사는 PR에서 확인할 수 있다. [코드 HEAD Actions](https://github.com/armydoyun/sudoku/actions/runs/48563334956)

| 검사 | 확인 결과 |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | 로컬 및 Actions 통과. |
| `npm run test:unit` | 로컬 Node에서 615개 통과, Actions 통과. 모듈 계약의 표적 시험 35개와 기존 B1 모형을 포함했다. |
| `npm run test:browser` | Actions 전체 통과. 로컬 Chromium 표적 시험에서 실제 두 탭, 중첩 격리, 응답 지연·유실, 백업 및 결과 UI를 확인했다. 새 회귀에서 활성 후속 작업 확인을 제거한 격리 사본의 실패도 확인했다. |
| `npm run build`, `npm run build:pages` | 로컬 및 Actions 통과. 두 HTML과 Pages 서비스 워커에서 테스트 진입점과 IndexedDB 엔진이 제외된 것을 확인했다. esbuild 입력에서 두 권위 엔진 모듈과 IDB facade가 제품 그래프에 들어오지 않는 것을 확인했다. |

첫 전체 실행에서 검출한 연습 상태 콜백의 호출 형태와 모듈 타입 참조 순환은 제품 소스에서 고쳤다. 기대값·대기 시간·skip 설정은 유지했다.

## 한계 및 B2B 인수인계

- 같은 실행 세션에서만 미확정 ID를 보존한다. 영속 증거, 재시작과 연결 해제 이후의 운영 복구, 구버전 또는 비협력 탭과의 전환 경쟁은 B2B의 별도 설계 대상이다.
- 단일 head와 단일 영수증 제약이 있다. 영수증이 밀려 결과를 판정할 수 없으면 보류하며, v2 백업 파일 별도 형식이나 migration용 exact raw 파일은 추가하지 않았다.
- Chromium의 주입 abort·응답 유실을 검증했다. Firefox/WebKit, 실제 quota·저장소 제한 환경의 전환 정책, 물리 장애 내구성 및 입력 경로의 비용은 이번 검증 범위 밖이다. 제한 환경에서 완료를 확인하지 못할 때의 사용자 복구 문구와 실제 활성화는 승인 대상이다.
