# SAVE-01C — 독립 검증 및 배포 판정

## C0. 기준선과 판정 기준

검증 기준은 `armydoyun/sudoku`의 원격 `main`과 일치한 `7e718805c611bfb832decb5ba473e0c74dc7c9ae`다. PR #143의 병합 커밋이며 main push CI의 lint, browser, unit, build, all checks pass를 확인했다. [기준 CI](https://github.com/armydoyun/sudoku/actions/runs/48979531815)

일반 시작은 `main.js`의 localStorage 경로다. IDB 제품 시험은 `tests/browser/helpers/save-product.mjs`가 테스트 번들에서 시작부를 치환하는 방식이다. C(단일 IDB head), D(불확실 시 쓰기 보류), C-meta(동일 저장소의 작업 증거)는 승인된 설계다. 적용·자동 migration·복구 화면 공개는 사용자 승인 범위에 있다.

각 행은 지정한 관측이 성공 조건을 충족하면 **PASS**, 실패 조건을 재현하면 **FAIL**, 필요한 엔진·사건·자료를 관측하지 못하면 **미검증**이다. 합성 사건과 실제 사건은 독립적으로 기록한다. 이전 결과는 시험 설계의 입력이다.

| 단위 | 이전 자료와 공백 | 성공 조건 | 실패 조건 |
| --- | --- | --- | --- |
| C1 핵심 저장 | SAVE-01A에서 전파 모델의 손실, B1/B2A에서 엔진·세션 대조. K1/K5/K7/K8/K11 | 구 모델에서 세 종류의 위반 검출. IDB의 같은 시도 1회, 다른 시도 2회, 경합 승자·슬롯·원문·원자적 기록·정산·revision·no-op 및 독립 키 검증 | 중복 성공, 승인된 변경 소실, guard 우회, 지연 Game 덮어쓰기, 원문 변형, complete 전 성공 |
| C2 전환 | B2B1의 marker/head 행렬과 전환 초기화. 비협력 구버전과 전체 복원에는 관측 한계 | 부재 자동 생성 금지, 충돌/삭제/권한 오류 보류, 전환의 정확한 사본과 독립 복구 판정, 협력 권한 폐기 | 자동 LS fallback, 원본 삭제, 불일치를 정상 권위로 채택, 폐기 후 저장 |
| C3 영속 증거 | B2B2 M1~M12와 B2B3 증거 한도. 동시 한도 공백 | pending과 head 전환·abort·응답 유실·작성자/epoch/revision·revoke/acknowledge·정리·두 탭 한도 및 격리 변이 검출 | 완료/증거 분리, 자동 재계획, 폐기 증거 재생성, 임의 삭제·한도 초과 |
| C4 제품 수명 | B2B3 실제 focus·storage와 BFCache, 합성 실패. 타 탭 커밋과 재검증 공백 | 제품 UI/session/backup에서 실제 사건과 합성 주입 표기, 복귀 검증 전 쓰기 차단·실패 보류, 미저장 유지, PWA 재열기/전환 | 검증 전 쓰기·미확정 해제·메모리 삭제·오프라인 회귀 |
| C5 환경 | B2B3 Chromium HTTP/HTTPS와 비보안 HTTP. Firefox/WebKit/file/실기기/standalone 공백 | 환경과 실행 파일을 특정하고 실제 저장·재열기·네임스페이스 및 거부 동작을 확인. quota 실측과 주입 분리 | 원본 소실, 환경에서 D 보류 누락, 범위 밖 파일/게임 간 간섭 |
| C6 비용 | A 80/20/20, 병렬 4. B2B3 대형 일반 입력 논리 기록 약 99배 | 조건 일치한 표본에서 신규 안전성 위반 0건, 초기 로딩·migration·입력·rAF·정산·큐·논리 기록·정리·다중 탭·규모·크기 원자료 | 신규 안전성 1건 이상. 사용자가 승인한 비용 기준이 없으면 활성화 적합 판정 보류 |
| C7 복구 | B2B3 R6 상태 정책. 독립 사본과 실제 파일 공개 승인 필요 | 확인 head·전환 원본·현재 LS·메모리·미확정 완료·영속 증거 각각 보존, 삭제 의도 표현, v1/v2와 복구 입력 구별 | 증거 혼합·유실 또는 삭제 의도 반전 |
| C8 배포 | 기존 단일 HTML/Pages/PWA와 AICO-07 의존 계약 | 7개 프로젝트 명령과 최종 CI 성공, 800 KiB 이내, 배포에 시험 진입점과 IDB 권위 선택 없음, 기존 DOM·화면 계약 유지 | 검사 실패, 배포 권위 변경, 크기/회귀 계약 위반 |

문서 근거는 [SAVE-01 설계](SAVE_01_BLUEPRINT.md), [A 기준선](SAVE_01_BASELINE.md), [B1](SAVE_01B1_RESULT.md), [B2 설계](SAVE_01B2_BLUEPRINT.md), [B2A](SAVE_01B2A_RESULT.md), [B2B1](SAVE_01B2B1_RESULT.md), [B2B2](SAVE_01B2B2_RESULT.md), [B2B3](SAVE_01B2B3_RESULT.md), [계약 색인](contracts/README.md), [기능 지도](architecture/FEATURE_MAP.md), [AICO-07](AICO_07_RESULT.md)이다.

사용자 승인 대상으로 지원 환경과 오프라인 제공 범위, 성능 허용 기준, 복구 내보내기 및 권위 선택·증거 정리 UX, 명시적 전환과 배포 범위를 추적한다. 검증 PR과 실제 활성화는 각각 판정한다.

## C1. 핵심 저장 안전성

Chromium 156.0.8078.79, Node 24.22.3, Playwright 1.63.0에서 `save-race`, `save-head`, `save-authority` 합계 **48/48 통과**. 단위 모델 12가지의 비전파·revision 먼저·attempts 먼저·공유 스냅숏을 실제 legacy store와 완료 계획으로 돌렸다. 비전파에서는 같은 시도에 두 번 비중복 성공을 반환하고, 다른 완료에서는 한 기록과 이력이 사라지고 보관 판이 되살아나며, 같은 칸에서는 두 번째 쓰기가 첫 쓰기를 덮었다. revision 단독 전파도 이를 막지 못했다. [실행 기록](evidence/save-01c/c1-tests.txt)

| 불변 조건 | 확인한 경계 | 판정 |
| --- | --- | --- |
| 동일 완료, 다른 완료, 같은 칸 | 신규 권위의 오래된 표시본·갱신·동시 실행 9조합에서 반환값과 final head/attempts/wins/history/library/revision 확인. 표시본 기반 계획 변형에서 이전 위반 재현 | PASS |
| 판·슬롯과 늦은 Game | 제품 세션의 일반 판과 연습 슬롯, 늦은 정상/유실 응답, 교체된 Game, 동일 객체의 명시적 재개, undo/redo. 추가 Chromium 시험에서 튜토리얼 슬롯 교체 후 이전 Game의 쓰기가 거절되고, 다른 연습 슬롯을 유지하면서 코스 완료·시도·이력·현재 칸 제거가 같은 revision에 반영됐다. [단계별 표적](evidence/save-01c/c1-course.txt) | PASS |
| 원자적 완료, no-op, 성공 시점 | head put 이후 실제 abort·탭 종료에서 이전 head 유지. 완료 UI는 complete 이후 표시. 중복 완료는 revision 유지. 응답 유실에는 확인한 head만 반영 | PASS |
| 원문·격리 | 읽지 못한 원문과 격리를 같은 쓰기 집합에 넣고 충돌·abort 시 함께 되돌림. 중복과 보존 한도 확인 | PASS |
| 가져오기·다른 게임 | 손상 원문 병합, 최신 키 기반 교체, 경쟁에서 guard, 가져오기 응답 유실·abort, 전환 검사에서 타 게임 키 원문 유지 | PASS |

## C2. 전환과 복구

Chromium의 `save-migration`·`save-recovery` **28/28 통과**. `save-startup.js`는 신규 open의 versionchange abort를 확인한 경우만 DB 부재로 분류한다. 기존 DB의 head 손상·누락, marker 누락·손상, epoch 불일치, denied/blocked/version은 D 보류다. marker와 DB가 모두 없으면 신규 또는 양쪽 삭제를 누가 구분할 수 있는지에 관한 정보가 없다. [실행 기록](evidence/save-01c/c2-tests.txt)

- **PASS** 임시 공유 lease는 전환 lock과 별개인 legacy 쓰기 lock을 쓴다. 폐기 후 직접·대기·retry 쓰기가 실패했고, lock 실패/미지원에서 비협력 legacy fallback이 열리지 않았다.
- **PASS** 승인 시점 exact-raw 백업을 배타 lease 안에서 재대조하고, 저널 복구는 사본에만 적용했다. 동시 초기화와 두 migration 경쟁에서 승자만 남았다. abort·quota 주입·취소·재열기 실패·marker 기록 실패에서 원본을 유지했다. 초기화 완료 후 marker 실패는 자동 LS fallback을 열지 않았다.
- **PASS** 마이그레이션 원본과 head를 같은 읽기 트랜잭션에서 각각 판정했다. 손상 head가 유효한 원본의 추출을 막지 않았고, marker와 어긋난 사본도 미채택 증거로 남았다. 복구 조회 자체는 사라진 DB를 생성하지 않았다. 늦은 구버전 LS 쓰기를 읽을 수 있는 시점에는 양쪽 원문을 보존하고 D에서 보류했다.
- 정상 형식의 전체 상태가 과거로 복원되면 일관된 marker/epoch/revision 내부에 과거 복원을 검출할 외부 기준이 없다. 구버전 비협력 writer나 아직 전파되지 않은 값을 완전히 통제할 수 없다. 사용자 전환의 구버전 종료·정확한 외부 사본 요구가 남는다.

## C3. 영속 작업 증거

Chromium의 기존 증거·후속 시험 **26/26**, 두 별도 탭이 기본 한도 255개에서 동시 prepare하는 독립 시험 **1/1** 통과. 준비가 commit 전 끝났는지에 따라 종료 뒤 증거 없음 또는 pending으로 구분했고, 실제 abort에서 head와 증거가 함께 되돌아갔다. 응답 유실 뒤 권위와 작성자에 맞는 최소 증거로 정산하고 오래된 증거가 최신 head의 guard를 부여하지 않는 것을 확인했다. 작성자·ID·epoch·revision·receipt 불일치, revoke/acknowledge 사이의 pending 읽기, 폐기 후 재생성 금지, 자동 재계획 금지, idle 정리와 다른 작성자의 증거 보존을 검증했다. 기본 한도 경합에서는 한 탭만 입장하고 기존 255개와 승자 하나의 ID가 유지됐으며 head revision은 0이었다. [기존 시험](evidence/save-01c/c3-tests.txt) · [기본 한도 경합](evidence/save-01c/c3-default-cap.txt)

B2B2의 M1~M12를 각각 기준 커밋의 별도 임시 복제본에서 주입했다. 원본의 표적 시험은 성공했고 변형은 모두 해당 시험의 단언 실패로 검출됐다. 변형 복제본은 회차마다 삭제했다. [검출 요약](evidence/save-01c/summary.json)

| 변이 | 독립 주입 | 검출 |
| --- | --- | --- |
| M1 | 쓰기 전 prepare 생략 | 1 |
| M2 | 완료 증거 put을 별도 트랜잭션으로 연기 | 1 |
| M3 | 한도에서 기존 pending 삭제 | 1 |
| M4 | revoke된 레코드로 작성자 커밋 허용 | 1 |
| M5 | 증거와 receipt가 없을 때 다시 prepare | 1 |
| M6 | 오래된 정산 결과 허용 | 1 |
| M7 | 정합성 검사를 ID 하나로 축소 | 1 |
| M8 | 명시적 prepare의 응답 유실을 확정 실패로 분류 | 1 |
| M9 | 버려진 idle 작업의 정리 제거 | 2 |
| M10 | reload-required 중 후속 저장 대기 등록 제거 | 1 |
| M11 | settle의 pending 소비 전용 표시 제거 | 1 |
| M12 | confirm의 receipt 작성자 검증 제거 | 1 |

## C4. 제품 수명과 복귀

기존 제품 동기화 표적 **9/9 통과**. 포커스와 peer의 storage 알림은 실제 브라우저 사건이었다. visibilitychange와 persisted pageshow의 일부는 합성으로 고장 순서를 제어했다. 연결 종료·blocked·versionchange, 실패 뒤 보류, 미확정 상태 유지 및 늦은 Game의 일반·연습 보호도 대조했다. [제품 시험](evidence/save-01c/c4-tests.txt) · [연결 장애](evidence/save-01c/faults.json)

### P1 — 복귀 전에 대기열에 있던 쓰기가 권위 재검증을 앞섬

테스트 제품 진입으로 정상 migration을 마쳤다. 실제 IDB의 첫 쓰기 complete 통지만 잠시 보류하고 후속 기록 쓰기를 대기열에 넣었다. marker를 다른 epoch로 바꾸고 합성 `pageshow.persisted=true`를 보낸 뒤 보류한 통지를 전달했다. 대기 중이던 작업이 계획을 실행해 **ok**를 반환했다. 새 쓰기는 **failed**, 최종 상태는 **reload-required**였다. 독립 연결에서 앞서 완료된 설정과 이후 기록을 모두 읽었고 head revision은 2였다. 두 독립 실행에서 같은 결과를 얻었다. `refresh(true)`의 권위 확인이 기존 쓰기와 같은 FIFO 뒤에 추가되고, 먼저 등록된 작업은 실행 시점에 재검증 대기 여부를 읽지 않는다. [재현 도구](../tools/save-restore-race.mjs) · [1차 관측](evidence/save-01c/restore-race.json) · [2차 관측](evidence/save-01c/restore-race-second.json)

**FAIL.** 권위 불일치가 있는 복귀 경계에서 보류해야 하는 쓰기를 실제 트랜잭션이 커밋했다. 합성 사건의 재현과 별도로 실제 Chromium BFCache에서도 같은 위반을 관측했다. 테스트 전용 IDB 앱을 메뉴에서 떠나기 전 실제 첫 commit의 완료 전달을 지연했다. opener 없이 열린 별도 탭은 문서가 캐시된 동안 IDB를 커밋하고 marker를 다른 epoch로 썼다. 실제 `pagehide.persisted=true`·`pageshow.persisted=true` 뒤 첫 완료를 전달하자 복귀 전 대기 작업은 ok, 복귀 후 등록 작업은 failed, 최종 상태는 reload-required였다. 독립 연결에서 대기 작업의 기록 원문과 revision 3을 읽었다. 복귀 사건은 실제였고 완료 통지 지연은 시험이 제어했다. 발생 빈도는 미검증이다. [실제 BFCache와 독립 head](evidence/save-01c/native-write-race-disk.json) 조율자 승인 범위는 복귀 재검증보다 앞선 미실행 쓰기의 진입 차단, 이미 시작한 트랜잭션의 결과 보존, 재검증 실패 때 미저장 메모리와 작업 증거 유지 및 해당 회귀 시험으로 제한한다. 구현 변경은 제출하지 않았다.

### 실제 탐색 결과

일반 Chromium 명령줄 프로필에서 협력 LS는 변경 없는 히스토리 복귀 한 건에서 `persisted=true`였고 폐기된 lease 쓰기는 실패했다. 일반 LS의 두 복귀와 협력 LS 변경 표본은 새 문서였다. 기본 도구의 IDB 두 표본은 시간 초과였다. 별도 계측에서는 다른 실제 탭이 첫 문서의 `pagehide.persisted=true` 이후 IDB를 커밋했다. 돌아온 문서는 `pageshow.persisted=false`였고 최신 값 3600을 읽었다. 그 표본은 정상 재열기 증거다. 메뉴에서 떠나고 opener 없는 별도 탭을 사용한 추가 계측에서는 IDB의 변경 없는 복귀와 다른 탭 커밋 뒤 복귀에서 모두 실제 `persisted=true`를 관측했다. 후자는 peer의 latest elapsed=3600을 읽었다. [메뉴의 실제 BFCache 원자료](evidence/save-01c/native-menu.json) 탭 종료 직전 비동기 쓰기는 완료를 보장할 수 없다. [기본 도구 원자료](evidence/save-01c/bfcache.json) · [peer 탭 원자료](evidence/save-01c/native-peer.json)

## C5. 실제 실행 환경

| 엔진·환경 | 일반 제품 LS | 테스트 IDB 권위 및 제한 |
| --- | --- | --- |
| Chromium 156, loopback HTTP·로컬 HTTPS | UI 입력·재열기 PASS | 명시적 전환·입력·재열기·전환 원본 유지 PASS. strict 트랜잭션 완료 관측 |
| Chromium 156, 비보안 HTTP | UI 입력 PASS | Web Locks 비노출, 협력 시작은 D 보류. 일반 제품 지원 범위 변경은 승인 대상 |
| Chromium 156, `file://` | 미검증 | 관리 정책의 `ERR_BLOCKED_BY_ADMINISTRATOR`. IDB 권위 및 파일 간 범위 미검증 |
| Firefox 153.9.0 ESR, loopback HTTP·로컬 HTTPS | UI 저장 PASS | 실제 WebDriver 키 입력, 명시적 전환·입력·재열기·전환 원본 유지 PASS |
| Firefox 153.9.0 ESR, `file://` | 단일 HTML 입력·재열기 PASS | 시험 전용 단일 HTML에서 전환·저장·재열기 PASS. 같은 디렉터리와 별도 하위 디렉터리 모두 동일 프로필의 LS·IDB 시험 표식을 읽었다. 다른 파일의 시험 번들도 marker와 새 IDB head를 채택했다 |
| WebKitGTK 2.54.3 MiniBrowser, loopback HTTP | 원시 LS 정확 읽기 PASS. UI 입력 미검증 | 실제 엔진에서 협력 LS 진입→명시적 전환→IDB 선택→설정 쓰기→별도 연결 원문·전환 원본 확인 PASS. HTTPS·file·제품 UI·Safari 미검증 |
| Chromium Pages PWA | 서비스 워커 업데이트·오프라인 입력·재열기 PASS | 시험용 IDB Pages 묶음에서도 업데이트·오프라인 입력·재열기 PASS |
| Chromium 설치형 standalone, Linux | 실제 설치·독립 창의 standalone 표시·키 입력 저장·오프라인 재열기 PASS | 같은 설치 절차의 테스트 전용 IDB PWA에서도 입력 저장·오프라인 재열기·LS 원본 유지 PASS |
| 실제 모바일 | 미검증 | 실기기·실제 모바일 브라우저를 확보하지 못함 |

Firefox ESR은 공식 Debian 패키지와 geckodriver를 임시 경로에서 실행했다. 초기 기본 실행은 Firefox 하위 샌드박스가 읽기 전용 uid_map에서 실패해, 브라우저 자체 설정을 보존한 실행 권한에서 재시험했다. 고정 Playwright의 Firefox·WebKit 다운로드는 관리 네트워크 403이었다. Debian WebKitGTK는 임시 패키지와 고정 경로를 제공한 사설 마운트에서 실제 MiniBrowser를 실행했다. WebDriver 세션에는 응답 제한이 있어 페이지 자체 보고로 저장 API를 관측했다. Firefox의 파일 공유는 관측한 릴리스·프로필의 결과이며 파일 위치에 따른 분리나 다른 브라우저의 동작을 전제로 사용할 수 없다. [Chromium 환경 원자료](evidence/save-01c/compat.json) · [Firefox 원자료](evidence/save-01c/firefox-file-authority.json) · [WebKitGTK 원자료](evidence/save-01c/webkit-direct.json) · [일반 설치형 앱](evidence/save-01c/standalone-ui.json) · [IDB 시험용 설치형 앱](evidence/save-01c/standalone-idb.json)

Opaque iframe에서 LS·IDB·Web Locks의 실제 `SecurityError`를 확인했다. 연결 장애와 개별 저장소 삭제는 C2/C3 원자료를 참고한다. Chromium default quota 실험은 12 MiB 자원 상한에서 실제 초과가 없었다. CDP로 origin quota를 1 MiB로 낮춘 실험은 실제 엔진 `QuotaExceededError` 두 건을 관측했고 head는 유지됐다. 기존 브라우저 시험에서는 기본 localStorage 공간을 실제로 채워 실패 후 원본과 미저장 진행을 보존했다. 별도의 put 오류 주입은 분류·복구 경계를 시험했다. strict 옵션의 관찰과 OS 전원 손실 후 물리적 내구성은 다른 검증 항목이다. [quota 원자료](evidence/save-01c/faults.json)

## C6. 독립 스트레스와 비용

### 동일 조건의 두 탭 스트레스

Chromium 156, Node 24.22.3, Playwright 1.63.0, Cloud 논리 실행 병렬도 2의 환경에서 **네 컨텍스트 병렬**, 원본 A와 같은 완료·guard 빈도(80/20/20)에 가져오기 20회를 추가했다. 시행마다 새로운 loopback origin에서 두 기록자가 전체 seed의 일치를 단언하고, 실제 native Web Locks/LS 또는 IDB 제품 facade를 호출했다. 순서는 시행별로 교대하고 제3페이지로 저장 원문과 집계·revision을 검사했다. p50/p95/p99는 경합 대기를 포함한 각 탭 호출 기준이다. [독립 도구](../tools/save-independent-races.mjs) · [280 시행 원자료](evidence/save-01c/races.json)

| 경합 | LS 실패/시행 | IDB 실패/시행 | LS p50/p95/p99 ms | IDB p50/p95/p99 ms |
| --- | ---: | ---: | --- | --- |
| 동일 시도 완료 | 5/80 | 0/80 | 78.5 / 293.8 / 581.8 | 98.4 / 239.5 / 483.8 |
| 서로 다른 두 완료 | 0/20 | 0/20 | 97.0 / 308.5 / 406.4 | 105.7 / 219.3 / 285.7 |
| 같은 칸 guard | 2/20 | 0/20 | 45.6 / 250.9 / 308.3 | 89.4 / 149.6 / 255.5 |
| 백업 가져오기와 같은 칸 쓰기 | 1/20 | 0/20 | 59.2 / 183.8 / 295.4 | 77.2 / 272.1 / 287.7 |

LS 동일 시도 5건은 두 탭 모두 새 완료로 보고했다. guard 2건은 둘 다 성공하고 마지막 쓰기만 남았다. 가져오기 1건은 가져오기와 다른 탭 쓰기가 모두 성공했으나 가져온 판 대신 경쟁 판이 남았다. 서로 다른 완료 손실은 C1 결정 모델에서 재현했고 위 표본에서는 미관측이다. 이전 파일의 캐시가 남을 수 있는 초기 도구 실행은 통계에서 제외했고 시행별 origin과 양 탭 전체 seed 단언을 추가했다. IDB 관찰 대상 140쌍에서 위반 0건을 확인했다. C4의 다른 장애 일정에서는 위반이 있었다.

### 제품 입력과 논리 기록량

B2B3 제품 UI 도구를 3회 반복하고, 별도 probe가 실제 키 입력과 put/setItem의 UTF-8 값을 독립 계측했다. 일반 입력 n=54, 연속 입력 배치 n=18(각 12키), 두 탭 정산 n=48, 완료·다운로드 각 n=3은 각 프로필·권위별 수다. 시간 단위는 ms이며 최근접 순위 p50/p95다.

| 보관 판·권위 | 일반 입력 논리 B | 동기 이벤트 | 다음 rAF | 정산 | 연속 입력 디스패치 뒤 정산 | 두 탭 정산 |
| --- | --- | --- | --- | --- | --- | --- |
| 2 · LS | 1,175 / 1,283 | 18.5 / 72.9 | 81.9 / 235.4 | 113.7 / 256.0 | 125.3 / 355.1 | 45.2 / 297.0 |
| 2 · IDB | 5,549 / 5,657 | 13.0 / 61.3 | 60.6 / 154.8 | 112.2 / 296.5 | 97.1 / 513.2 | 208.3 / 585.4 |
| 60 · LS | 1,175 / 1,283 | 19.2 / 67.3 | 95.7 / 162.1 | 121.1 / 194.2 | 200.4 / 686.9 | 41.6 / 401.4 |
| 60 · IDB | 111,634 / 111,742 | 18.0 / 77.0 | 80.0 / 207.9 | 175.2 / 380.6 | 126.7 / 503.4 | 219.2 / 699.2 |

연속 입력 배치의 피크 미정산 작업은 각 그룹 12개였고 관측한 최종 값·clean 상태는 모두 일치했다. 키별 동기 이벤트 p50/p95/p99는 60개 대조군 LS 49.1/99.8/149.0, IDB 33.7/156.8/254.8이었다. 두 탭 rAF 간격 p95는 1.07~1.16초였다. 백그라운드 탭 스케줄링과 동시 프로젝트 검사로 CPU를 공유한 환경이다. 프레임 콜백이 실제 픽셀이 보인 시각을 뜻하지 않으며 정산 대기와 별개다. 완료·일반 백업·longtask·쓰기 요청·삭제·tx 모드와 durability 표본은 원자료에 있다. [제품 벤치 원자료](evidence/save-01c/product-bench.json)

별도 probe에서 60개 프로필의 입력당 p50은 LS **1,120 B**, IDB **111,578 B**로 **99.6배**였다. 동일 제품 도구에서는 **95.0배**였다. 400개 보관함의 730,977 B 원문 프로필에서 입력당 p50은 LS **1,120 B**, IDB **731,893 B**로 **653.5배**였다. 보관함 개수 상한은 없으며 400개는 큰 사용자의 비용을 보기 위한 시험 데이터다. 논리 값은 JSON UTF-8이며 데이터베이스 파일, 압축, 디스크 flush, OS 쓰기량과 다르다.

| 보관 판 | 초기 원문 B | 재열기 준비 관측 LS / IDB p50/p95 ms | 명시적 migration ms | IDB 증거 24개 일괄 정리 ms |
| ---: | ---: | --- | ---: | ---: |
| 2 | 4,577 | 2,120.3 / 2,360.6 · 2,910.7 / 3,315.9 | 374.6 | 24.7 |
| 60 | 110,662 | 3,450.2 / 4,298.3 · 3,855.3 / 4,276.1 | 423.6 | 59.2 |
| 400 | 730,977 | 5,291.3 / 5,998.5 · 3,187.7 / 3,651.4 | 368.6 | 27.3 |

재열기는 navigation 시작부터 제품 facade 준비를 처음 관측한 시점(n=3, 전체 로딩 포함)이다. migration은 사용자 백업 문자열이 준비된 뒤 호출부터 반환까지 한 번이다. 정리는 한 번씩 권위의 24개 정산 증거를 제거했으며 revision 불변을 확인했다. 별도 probe의 실제 키 입력은 그룹당 12개다. `navigator.storage.estimate()`의 IDB 사용량은 세 크기에서 81,920, 155,648, 573,440 B이고 LS 보고값 0은 추정 API의 관측 범위를 나타낸다. 증거의 제품 기본 한도 256은 C3에서 검증했고 origin quota는 브라우저별이다. [독립 계측 원자료](evidence/save-01c/independent-cost.json)

대형 판의 전체 head 기록 증가는 활성화 비용 승인 항목이다. 후보 적용 범위·현실적인 데이터 규모·프레임/정산 허용 기준을 확정한 후 동일 부하에서 검토한다. 비용 때문에 채택 기준을 넘으면 승인된 단일 head 안에서 입력 저장 빈도 절감의 안전성과 효과부터 검증하고, 다른 저장 표현을 검토할지는 별도로 결정한다.

## C7. 복구 입력과 사용자 보호

Chromium에서 실제 migration 뒤 작업 증거를 prepare하고 구버전 LS 원문을 공백 차이로 바꿨다. 복귀의 재검증은 `late-legacy`를 반환했다. `snapshotRecovery`의 확인된 IDB head, migration 원문, 호출자가 제공한 pending 증거가 보존됐다. 미저장 현재 판 elapsed=12345, 퀴즈 null과 pending 키를 따로 확인했고 초기 pending 부재와 구별했다. 새 D 세션의 `readCopies`는 변경된 LS 원문을 정확히 반환했다. 이 원문은 `snapshotRecovery` 결과에 들어가지 않았고, D의 `readCopies`는 실행 중 세션의 메모리나 영속 증거 목록을 조립하지 않는다. [독립 관측](evidence/save-01c/recovery-input.json)

| 자료 | 검증 결과 |
| --- | --- |
| 확인 IDB head | epoch, revision, keys, exact raw 및 조회 성공 상태 PASS. D에서는 marker와 어긋난 사본을 미채택 증거로 유지 |
| migration-source | 전환 직전 원문 독립 유지 PASS. 기존 저널 복구를 적용한 head와 별개 |
| 현재 localStorage 원문 | D `readCopies().legacy` PASS. 실행 중 `snapshotRecovery`에 포함할 조립 계약은 공백 |
| 미저장 메모리·완료 | `memoryRecovery`의 pending 키와 null 삭제 의도 PASS. 완료는 저장 결과를 모르는 시도, Game, 단계, 완료 시각의 증거로 표현 |
| 영속 작업 증거 | 정상 head의 `intents.list`와 전달값 유지 PASS. D의 읽기 계약은 head/source/LS 중심이며 손상·누락 head에서 영속 작업 증거의 독립 추출은 미제공 |
| 백업 및 내보내기 | 일반 v1/v2 다운로드·import는 표적 시험에서 통과. 복구 포맷은 실제 `readBackup`에서 거절됐다. 복구 입력을 모아 실제 파일로 내려받는 제품 UI는 미구현·미검증 |

| 상태 | 허용 범위와 승인 경계 |
| --- | --- |
| 정상 | 확인한 권위에서 플레이·저장·일반 백업 |
| 확정 실패 | 원인이 해소된 뒤 같은 작업 재시도, 그전에는 원문과 미저장 사본 보존 |
| 충돌 | 양쪽 사본을 읽고 별도 내보내기. 쓰기 권위의 명시적 선택과 재검증은 승인 대상 |
| 결과 불명 | 원 작업의 증거와 확인·정산, 자료 조회. 새 쓰기·자동 재계획 보류 |
| reload-required | 지원되는 개별 사본 확보 뒤 명시적 재열기. 새로고침·종료 전에 메모리 진행의 독립 보존 필요 |
| 증거 한도 | 목록과 백업, 확인된 확정 레코드의 명시적 acknowledge. 살아 있는 작성자의 pending revoke는 의도한 작업을 취소하므로 사용자 확인과 권한 경계가 필요 |
| 접근 불가·lease 폐기 | 읽을 수 있는 사본과 메모리 확보, 접근 회복 또는 재열기 |
| 권위 불일치 | D에서 출처별 원문 유지 및 선택 가능한 권위의 검토. marker 재작성, 원본 삭제, 병합은 사용자 승인 항목 |

일반 백업 버튼의 다운로드 성공은 미저장·미확정 데이터가 모두 담겼음을 뜻하지 않는다. 실제 활성화에는 실행 중 자료와 D 자료의 출처·확인 상태를 갖춘 복구 입력을 조립하고, 각 형식의 다운로드·가져오기·취소와 원본 복원 시 차이를 검증해야 한다. UI와 자동 복구 정책은 검증 PR의 승인 범위 밖이다.

## C8. 배포 동등성과 회귀

기준 main을 별도 임시 체크아웃으로 빌드해 이 브랜치의 결과와 비교했다. 단일 HTML은 `cmp`, Pages 전체는 `diff -qr`에서 동일했다. HTML 마커 검사에서도 시험 시작이나 저장 권위 활성화 문자열이 없었다. 제품 시작 표적은 기존 localStorage 쓰기와 IndexedDB open 0회를 단언한다. 변경 범위는 검증·원자료·문서다.

| 배포 파일 | 바이트 | SHA-256 |
| --- | ---: | --- |
| `deploy/index.html` | 473,432 | `0c18b12a42529744def86e5bbcb9e2c1b88d7f8805c60c572c9eb91547887b56` |
| `deploy-pages/index.html` | 473,488 | `f2af3f7d41d194526b5beb7c13de092c2b60309387366d50b4e60f2d6f3f4235` |
| `deploy-pages/sw.js` | 빌드 버전 `12220f0364e7` | `7328ddbd87c4b66af74eb2d4b8e96a357d3c23abb75ccf603c1be9fefecdec13` |

두 HTML 모두 800 KiB 이하이며 Pages 매니페스트·아이콘·서비스 워커도 동일하다. 일반 Pages와 시험 전용 IDB PWA의 실제 서비스 워커가 새 캐시로 넘어가고 오프라인에서 기존 입력과 추가 저장을 재열었다. 이전 배포판과 비협력 혼용의 한계는 C2에 기록했다.

회귀 명령은 `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run test:unit`, `npm run test:browser`, `npm run build`, `npm run build:pages`다. 단위 검사는 생성·해법·AICO-07 모듈 계약·힌트 지문을, 브라우저 검사는 제품 회귀·디자인 규칙·DOM/화면 지문을 포함한다. 로컬 정적 세 검사·두 빌드·전체 단위 616개·추가 브라우저 표적 두 개가 통과했다. 전체 브라우저 시험과 대상 PR의 GitHub CI 및 집계 `all checks pass`는 [검사 페이지](https://github.com/armydoyun/sudoku/pull/144/checks)에서 같은 head SHA로 대조한다.

## 독립 판정

| 게이트 | 판정 | 근거 |
| --- | --- | --- |
| 검증 PR 병합 | **FAIL** | 기준 설계의 미해결 안전성 실패 병합 차단 조건이 C4 P1에 해당한다. 이 PR의 배포물 동등성은 확인됐다. 조율자 검토에서 재현과 수정 범위를 확인해야 한다 |
| 실제 제품 활성화 | **FAIL** | 권위 재검증 앞에 남아 있던 작업이 실제로 커밋됐다. 상태별 복구 입력 조립, 대형 데이터 비용 승인, 대상 환경 확인도 남았다 |

활성화 전에는 C4 P1 수정의 조율자 승인과 독립 재시험, 지원 브라우저 및 배포 형태의 판정, 비용 허용 기준, 원본·전환 원문·현재 LS·미저장 및 미확정 작업·영속 증거를 유지하는 복구 UX와 사용자 승인이 필요하다. 그 뒤의 활성화 PR 범위는 승인한 환경에서의 진입 선택, 전환 전 원본 내보내기와 명시적 전환, 보류 상태 대응, 전환 이후 호환성·되돌림 검증 및 배포 승인으로 한정한다. AICO-08B/C·09 및 UI-03~06은 현재 로드맵에 따라 대기한다.

## SAVE-01C1 — C4 P1 후속 보완

[PR #144](https://github.com/armydoyun/sudoku/pull/144)의 같은 저장소·브랜치에서 검토 기준 `5d9092438d7502cb8ae5c62a061e79132848e8e5`를 재현했다. 위 C0~C8 판정은 각 검증 때의 역사적 결과다.

### 원인과 수정 계약

기존 FIFO의 복귀 read는 먼저 등록된 쓰기와 prepare 이후의 continuation을 따라갔다. 그 사이 실제 IDB head를 열 수 있었다. 복귀 후 먼저 실행 대기열에 들어온 일도 일반 read 성공만으로 권위를 확인할 수 없었다.

- IDB 시험용 제품 조립에서 `pagehide.persisted`의 capture 단계부터 쓰기를 보류한다. `pageshow.persisted`는 새 재검증 세대를 등록한다. 가장 최근의 권위 검증 성공만 보류를 해제한다. 일반 refresh는 원문을 읽을 수 있지만 보류 중 표시본과 권위 세대는 갱신하지 않는다.
- 직렬 대기열에서 아직 시작하지 않은 작업은 보류 중 계획 없이 반환하고, prepare나 미확정 작업의 pending 증거를 읽은 뒤에도 head 트랜잭션을 열기 바로 전에 동기적으로 검사한다. 보류된 작업이 자기 뒤의 재검증을 기다리는 교착 경로를 만들지 않는다.
- 이미 열린 head 트랜잭션은 실제 commit 또는 abort로 정산한다. 완료 콜백이 늦게 전달돼도 성공한 데이터를 되돌리지 않는다. prepare까지만 끝난 작업의 pending 증거와 결과 불명 작업의 기존 ID를 보존한다.
- 보류 중 실행 순서가 된 직접 `transaction`은 `failed`를 반환한다. `keepAsync`는 기존 대기 작업과 guard 원문을 보존한다. 같은 연결에서 허용된 재시도는 기존 작업 ID를 사용하며 복귀 성공만으로 재시도하지 않는다. 보류 중 등록됐거나 보류 때문에 돌려보낸 쓰기는 이후에도 당시 guard 기준으로 최신 원문을 비교한다.
- 권위 불일치는 `reload-required`를 유지한다. 이후 일반 refresh나 성공한 재검증이 이 상태를 해제하지 않는다. 미저장 판·설정·퀴즈 삭제 의도·완료와 미확정 작업을 별도 입력으로 유지한다. 일반 LS 제품과 협력 legacy lease의 시작·종료 경로는 기존 계약을 따른다.

### 수정 전후와 독립 관측

| 재현 | 수정 전 | 수정 후 |
| --- | --- | --- |
| 기존 합성 `pageshow.persisted` 도구 | 첫 완료 ok, 오래된 대기 쓰기 ok, 이후 쓰기 failed. 독립 head에 대기 기록 존재, revision 2 | 첫 완료 ok, 두 대기 쓰기 failed. 설정 원문만 남고 대기 기록 없음, revision 1 |
| Chromium 네이티브 BFCache와 opener 없는 별도 탭 | 별도 탭이 revision 2로 기록하고 marker를 바꾼 뒤, 복귀한 탭의 대기 계획 1회가 원문을 덮어 revision 3 | 첫 완료 ok, 대기 작업 둘 다 failed, 계획 0회. 독립 연결의 head 전체가 별도 탭의 revision 2·원문과 일치 |

[합성 수정 전](evidence/save-01c1/before.json) · [합성 수정 후](evidence/save-01c1/after.json) · [네이티브 수정 전](evidence/save-01c1/native-before.json) · [네이티브 수정 후](evidence/save-01c1/native-after.json)

네이티브 재현에서 `pagehide`와 복귀 `pageshow`는 모두 `isTrusted=true`, `persisted=true`였다. 첫 IDB 트랜잭션의 실제 완료 이후 콜백 전달만 지연했다. 다른 탭은 그 사이 첫 쓰기의 committed 증거와 revision 1을 읽고 자신의 쓰기를 revision 2로 커밋했다. [재실행 도구](../tools/save-native-restore-race.mjs)는 `node tools/save-native-restore-race.mjs`로 실행한다. 기존 `node tools/save-restore-race.mjs`의 실패 조건도 대조했다.

새 브라우저 회귀는 여기에 권위 일치/불일치, pagehide와 pageshow 사이 continuation, 직접·재시도 작업의 prepare, native commit·abort, 복귀 직후 새 쓰기, 중첩 재검증과 일반 읽기, 미확정 작업 및 미저장 세션을 더했다. 기준 스냅숏의 표적 다섯 개는 의도한 단언에서 모두 실패했다. [수정 전 회귀](evidence/save-01c1/before-tests.tap) · [브라우저 회귀](../tests/browser/save-product-sync.test.mjs)

격리 복제본마다 대기열 검사, head 시작 검사, pagehide 보류, 최신 세대 판정 중 하나를 제거했다. 네 변이 모두 표적 단언이 실패했고 복제본을 제거했다. [변이 원자료](evidence/save-01c1/mutations.json)

### 배포와 기존 회귀

제품 동기화 18개(새 회귀 9개 포함), B2B2 영속 증거와 후속 27개를 합쳐 표적 Chromium 45/45가 통과했다. 증거의 prepare, abort, 응답 유실, revoke·acknowledge, 동일 ID 소비·한도 경계를 확인했다. [표적 전체 출력](evidence/save-01c1/targeted.tap)

로컬 `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`, `npm run build:pages`를 통과했다. 일반 단일 HTML(473,432 B)은 `cmp`, Pages 전체 배포 디렉터리(HTML 473,488 B)는 `diff -qr`로 기준 검토 HEAD와 당시 원격 `main`의 양쪽 독립 빌드와 일치했다. 800 KiB 한도 및 C8의 두 HTML·서비스 워커 지문이 유지된다. 협력 legacy lease는 기존 제품 경로와 함께 프로젝트 브라우저 검사의 대상이다. 로컬 전체 단위·브라우저 결과와 최종 HEAD CI는 [PR 검증 기록](https://github.com/armydoyun/sudoku/pull/144)에서 대조한다.

### 판정과 범위

검증 PR 병합 적합성은 **CONDITIONAL**이다. 재현한 P1 일정에서 쓰기 보류와 원문 보존을 확인했다. 최종 필수 CI와 조율자의 독립 재검토를 병합 게이트로 둔다. 실제 제품 활성화는 **FAIL**이다. 지원 환경의 확정, 비용 허용 기준, 복구 원문·메모리·영속 증거의 조립 및 내보내기, 명시적 전환·활성화 결정이 남았다.

이번 후속 시험은 Chromium의 합성 일정과 실제 BFCache 표본을 검증했다. Firefox/WebKit/실제 모바일의 생명주기, 비정상 브라우저 종료와 물리 내구성, 운영 발생 빈도는 다시 계측하지 않았다. 앞선 C5~C7의 제한과 원자료를 적용한다.
