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

D는 영구 쓰기 store 없이 `readCopies()`를 제공한다. legacy의 현재 exact raw, IDB의 확인 가능한 head와 전환 전 사본을 개별 내보내기 입력으로 반환한다. 읽을 수 없는 사본은 `null`이다. 새 복구 UI는 후속 승인 사항이다.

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
