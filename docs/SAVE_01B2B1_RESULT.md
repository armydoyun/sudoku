# SAVE-01B2B1 시작 권위와 명시적 migration

[PR #141](https://github.com/armydoyun/sudoku/pull/141)은 #140의 병합 커밋 `96132335622786b287b990e8fe8db602ce243fca`에서 시작했다. 해당 main의 CI와 Pages가 성공했다. [CI](https://github.com/armydoyun/sudoku/actions/runs/48594221178) · [Pages](https://github.com/armydoyun/sudoku/actions/runs/48595636103)

## 전환 경계

협력 legacy 문서는 `sudoku.saveAuthority`를 공유 모드로 잡고 잠금 안에서 고정 IDB와 marker를 다시 검사한다. 문서의 쓰기 권한은 lease와 함께 유지한다. 명시적 migration은 같은 이름의 배타 잠금을 즉시 얻을 수 있을 때만 진행한다. 살아 있는 공유 탭을 발견하면 닫거나 종료할 때까지 전환 결정을 보류한다. 실행 중인 migration을 기다리는 새 legacy 문서는 배타 잠금이 풀린 뒤 IDB를 재탐색한다.

기존 `sudoku.storage`는 협력 legacy transaction의 recover·plan·commit을 직렬화한다. 잠금 이름을 분리해 공유 lease를 든 문서가 자기 lease 뒤에 transaction을 대기시키는 구조를 피했다. 동기 recover/commit/quarantine과 지연 작업도 같은 쓰기 권한을 검사한다. 잠금 요청의 거부·미지원에는 쓰기를 보류한다. 테스트 진입점의 pagehide는 쓰기 권한을 먼저 폐기하므로 이미 대기하는 저장과 그 이벤트의 마지막 persist는 내보내기 전에 저장을 보장할 수 없다. BFCache로 돌아와도 그 lease는 폐기된 상태다. 실제 제품의 leave·BFCache 정책은 활성화 전에 정한다. 정상 IDB 저장은 기존 IDB transaction과 B2A facade의 held/recovery/메모리 정산을 사용한다.

대안 A의 기존 잠금 내 marker 재확인은 B1의 독립 저장소 뷰에서 실패했다. 앞선 migration이 marker를 기록한 뒤 다음 작성자가 잠금을 얻어도, 전파되지 않은 뷰는 marker 부재를 반환했다. IDB를 비동기로 재확인하는 방식은 transaction에 적용할 수 있다. 직접 동기 commit/recover/quarantine과 즉시 protect에 같은 방식을 적용하려면 저장의 동기 계약을 다시 설계하고 저장마다 탐색해야 한다. 이번 구현은 문서 수명의 공유 경계를 선택했다. 그 경계는 기존 legacy 작성자끼리의 localStorage 전파 문제를 해결하지 않는다.

## 저장소 상태와 권위

탐색은 `sudoku.save` v1만 열고 기존 저장소에서는 readonly transaction을 쓴다. 새 DB의 versionchange를 중단하고 open 요청의 AbortError가 확인돼야 부재로 판정한다. 늦게 풀린 blocked 요청도 업그레이드를 중단한다. `indexedDB.databases()`는 실제 시험에서 생성이 남지 않았는지 확인할 때만 사용했다.

| marker | 고정 DB와 원문 증거 | 시작 결과 |
| --- | --- | --- |
| 없음 | 확정 부재 | 공유 lease 안에서 둘 다 다시 부재이고 잠금 사용이 가능하면 협력 legacy. 두 저장소 삭제와 신규 설치는 같은 증거를 남긴다. |
| 없음 | 정상 head, head 소실, 손상 또는 접근 불명 | D. 정상 head·원본을 읽을 수 있으면 별도 사본으로 제공한다. |
| 정상 | 같은 epoch와 검증된 head, 같은 epoch의 원본 보관본, localStorage 전체 원문 대조 일치 | 테스트 진입점에서 기존 IDB facade 시작. |
| 정상 | DB 부재, head 소실, epoch 불일치, 원본 보관본 소실, 관측된 후기 변경 | D. 가능한 이력을 각각 읽을 수 있다. |
| 형식 오류·읽기 거부 | 임의의 DB 상태 | D. marker에서 DB 이름이나 주소를 받지 않는다. |
| 임의 | schema·format·manifest 오류 또는 접근 거부·blocked·버전 오류·취소·시간 초과 | D. 기존 DB의 head 소실과 신규 부재를 별도로 기록한다. |

D는 영구 쓰기 store 없이 `readCopies()`를 제공한다. legacy의 현재 exact raw, IDB의 확인 가능한 head와 전환 전 사본을 개별 내보내기 입력으로 반환한다. 읽을 수 없는 사본은 `null`이다. 새 복구 UI는 후속 승인 사항이다. IDB 사본의 독립 읽기 계약은 아래 「조율자 검토 후속 보완」이 현행이다.

## 명시적 전환과 실패

| 단계 | 확인과 실패 시 남는 상태 |
| --- | --- |
| 확인·잠금·재탐색 | 사용자 선택과 독립 사본 보존 확인을 인자로 요구한다. exact raw 사본의 키와 문자열을 배타 경계 안에서 대조한다. 잠금 실패나 기존 전환 증거가 있으면 진행을 중단한다. |
| 원문 고정·저널 | 키 부재, JSON `null` 문자열, 공백과 손상된 문자열을 구분한다. journal·revision·legacy.v3·unreadable을 포함한 원본을 고정한다. 기존 journal 복구는 복제한 Map에 적용한다. rev가 next인데 정확한 쓰기 원문이 뒤처졌거나 유효한 journal이 게임 밖 키를 가리키면 보류한다. |
| 초기화 | 동일 versionchange에서 한 새 epoch의 head와 `migration-source` 레코드를 함께 기록한다. 실제 abort와 주입 quota·취소에서는 두 레코드가 함께 롤백됐다. 다른 epoch와 경합하면 먼저 커밋한 입력만 남는다. |
| 재조회 | 새 연결에서 구조·epoch·초기 revision·키·exact raw와 원본 레코드를 대조한다. 접근 실패나 관측된 원본 변경이 있으면 marker를 남기지 않는다. 이미 커밋된 head와 원본 기록은 유지된다. |
| marker | 마지막에 marker를 기록하고 읽어 대조한다. marker 쓰기 거절 뒤의 DB 단독 상태는 다음 시작에서도 D다. localStorage의 Sudoku 원문과 타 게임 키 및 `techniqueTier`는 그대로 남는다. |

v1/v2 게임 백업은 값과 복원 가능한 데이터의 형식이다. migration용 exact raw 사본은 원문 표현과 v1/v2의 대상 밖 내부 키까지 보존한다. 확인 인자는 사용자가 별도 사본을 보존했다는 전제다. 앱 호출 성공으로 파일이 실제로 보관됐는지 알 수 없다.

## 구현과 검증

- `js/app/save-authority.js`, `save-head.js`에 고정 DB의 생성 없는 검사와 기존 head 검증, head·원본의 원자적 생성 및 재조회가 있다.
- `save-startup.js`, `save-transition.js`, `store.js`에 marker 분류, 공유 lease와 협력 legacy 쓰기 경계가 있다. `save-migration.js`가 정확한 원문 스냅숏·복구·검증·marker 기록을 담당한다. `save-entry.js`는 시험 시작 시 기존 store를 조립하거나 D의 읽기 전용 사본을 제공한다.
- `tests/browser/save-migration.test.mjs`는 실제 Chromium으로 저장소 행렬·늦은 blocked 요청·탭 경쟁·문서 폐기·지연 저장·pagehide·동시 migration·오류·이력 분리를 검증한다. `tests/unit/save-race.test.mjs`는 기존 전파 일정 12개에 A의 stale marker와 동기 쓰기 우회 사례를 더했다.
- 격리 사본의 세 변이를 각 표적 단언이 검출했다. lease 쓰기 권한 제거는 지연·직접 쓰기 시험, 기존 DB의 missing-head를 absent로 바꾼 변이는 상태 행렬, marker 실패 뒤 기존 head가 있어도 legacy를 허용한 변이는 marker 실패 시험에서 실패했다.
- Playwright의 로컬 소스 응답 치환은 `main.js`의 저장소 생성 부분만 대체한다. 동일 제품 session·UI에서 명시적 전환, Web Locks에 접근할 수 없는 상태의 IDB 게임 저장과 v2 다운로드를 검증했다. 일반 진입점은 같은 브라우저의 전환 증거가 있어도 localStorage를 사용했고 IDB open이 0회였다. 테스트 전용 진입과 전환에 공개 URL, localStorage 기능 플래그 또는 제품 UI가 없다.

## 한계와 다음 승인

구버전 HTML·SW·비협력 작성자는 전환 잠금을 사용하지 않는다. 사용자에게 해당 탭과 HTML을 모두 닫고 별도 exact raw 파일을 보존하도록 전제한다. 배타 잠금과 메시지 무응답은 구버전 부재를 증명하지 못한다. 두 번의 raw 대조도 전파되지 않은 변화나 검사 사이의 모든 쓰기를 증명할 수 없다. 시험에서 revision을 그대로 둔 raw 변경 및 새 키를 감지해 D에서 이력을 분리했다. 같은 변경을 stale 뷰에 가리면 초기 검사에서 잡히지 않았다. 전환 중 확인 가능한 후기 변경은 marker 기록을 멈추며, 어느 이력도 자동 삭제·병합하지 않는다. DB와 marker가 모두 지워진 프로필은 처음 설치와 구별할 수 없다.

B2B2는 영속 intent/receipt, 재시작·reload-required 이후 쓰기 재개와 미저장 메모리 보존을 맡는다. B2B1의 정상 시작은 검증된 head와 epoch를 요구하며, 이전 실행의 미확정 operation을 증명하는 영속 자료는 아직 없다. B2B3는 Firefox/WebKit/file://·저장 제한·실제 IDB 용량 초과·입력 경로 비용과 통합을 검증한다. 여기에서 확인한 quota는 장애 주입 결과다.

사용자 승인 항목은 실제 활성화와 배포, 독립 백업 확인 및 구버전 종료 안내, D에서의 복구·별도 내보내기·메모리 플레이, 제한 환경·BFCache·종료 직전 저장 정책이다. 활성화는 B2B2/B2B3와 01C 검증 뒤 별도 PR에서 결정한다. [PR 최종 검사](https://github.com/armydoyun/sudoku/pull/141/checks)

## 조율자 검토 후속 보완 (검토 HEAD `b2364b7`, CONDITIONAL)

### P1 재현

D의 `readCopies`가 `openAuthority`(정상 head 검증 필수)로 IDB를 읽어, 실제 Chromium에서 head 삭제·format/manifest 손상 시 정상 `migration-source`가 남아 있어도 `idb`가 `null`이었다. marker 부재와 epoch 불일치도 같은 이유로 읽히지 않거나 정상 데이터처럼 취급됐다. 새 `tests/browser/save-recovery.test.mjs` 13개가 수정 전 구현에서 전부 실패(`# pass 0`)하고 수정 후 전부 통과한다.

### 수정 계약

- `save-authority.js`에 `readRecovery`만 더했다. 고정 DB를 version 1로 열되 upgrade가 오면 즉시 abort해 생성하지 않고(부재는 abort 확인 뒤에만), 스키마(저장소 하나·keyPath·index·autoIncrement)를 확인한 뒤 한 readonly 트랜잭션에서 `head`와 `migration-source`를 검증 없이 돌려준다. 오류 분류(absent·denied·blocked·version·timeout·cancelled)는 기존 탐색과 같다. `openAuthority`의 엄격한 head 검증은 바꾸지 않았다.
- `save-entry.js`가 두 레코드를 독립 판정한다. head는 기존 `checkedHead` 규칙, source는 정확히 `format·epoch·raw`, `format===1`, 식별자 epoch, 허용 키와 문자열 원문이다.
- 확정(`confirmed`)은 marker가 present이고 유효 source의 epoch와 같으며 유효 head가 있으면 그 epoch도 같을 때뿐이다. 그때만 `idb.head`·`idb.original`을 채운다. marker 부재·거부·형식 오류, epoch 불일치, source 손상이면 `confirmed:false`, `mismatch` 사유를 주고 `idb.head`·`idb.original`은 `null`이며 유효한 레코드만 `idb.recovery`에 증거로 분리한다.
- 손상 레코드는 반환하지 않고 `headProblem`·`sourceProblem` 코드만 준다. DB 자체를 읽을 수 없으면 `idb:null`과 `idbFailure`(absent·version·denied·blocked 등), 읽을 수 있는 빈 사본은 `original:{}`로 구분한다.
- 모든 경우 `kind:"hold"`이며 store가 없다. 자동 복원·권위 선택·삭제·localStorage fallback은 없다. 일반 `main.js`는 그대로다.

### 시험 결과

13개 모두 DB 전체 레코드가 읽기 전후 동일함(`unchanged`)을 확인한다: head 삭제, head format·manifest 손상, 정상 head+source 삭제·외부 키·추가 필드·비문자열, marker epoch 불일치, marker 부재, localStorage 접근 거부+IDB source, 빈 source, DB 부재(읽기 뒤 `indexedDB.databases()`가 빈 목록), 더 높은 DB version(version 2 유지). 기존 정상 전환 및 후기 변경 이력 분리 시험은 같은 계약으로 유지한다.

### 남은 위험

- `idb.head`가 `null`이어도 source만으로는 head 이후의 게임 진행(revision>0)을 복원할 수 없다. source는 전환 시점의 원문이다.
- marker가 없거나 다른 epoch인 source는 증거일 뿐이며, 어느 쪽을 채택할지는 사용자 복구 UI(후속 승인)의 몫이다.

## B2B3 인수인계: 생명주기와 상태 표시 (구현 안 함)

- **lease 폐기 후 status 잔존**: `store.js`의 `status()`는 `writeAllowed`를 보지 않는다. 협력 lease가 폐기돼도 대기 쓰기가 없으면 다음 쓰기 시도 전까지 `clean`이다(격리 확인: 폐기 직후 `status === "clean"`). 쓰기는 실제로 실패하지만 상태 구독자에게 통지되지 않는다.
- B2B3는 (1) lease 폐기를 상태 통지 경로에 올릴지, (2) BFCache 복귀(pageshow `persisted`) 시 lease와 head 재검증 및 폐기된 store 사용 금지, (3) pagehide·종료 직전에 끝나지 못한 저장은 보장할 수 없다는 한계의 사용자 표시, (4) 상태 UI에서 clean이 아닌 "쓰기 불가"를 구분할지를 결정해야 한다. 이번에는 별도 생명주기 프레임워크나 복구 UI를 만들지 않았다.

### 실행 결과 (HEAD `836d14b` 이후 시험 접근 경로 1건 수정)

lint·typecheck·format·test:unit(616)·build·build:pages 통과. test:browser 256개 중 255 통과, 1건은 marker 미게시 시험이 새 계약의 `idb.recovery` 경로로 값을 읽어야 해 접근 경로를 고치고 `confirmed:false`·`mismatch:"marker-absent"`·`head/original:null` 단언을 더했다(값 단언은 그대로). 해당 시험 파일 두 개 28개 통과. 전체 browser는 최종 HEAD의 GitHub Actions에서 확인한다.
