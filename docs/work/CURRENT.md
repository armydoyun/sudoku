# 현재 작업 스냅숏

활성 작업은 하나만 기록한다. 08A의 역사적 결과는 [AICO_08_BASELINE.md](../AICO_08_BASELINE.md), A/B1의 결과는 [SAVE_01_BASELINE.md](../SAVE_01_BASELINE.md) 및 [SAVE_01B1_RESULT.md](../SAVE_01B1_RESULT.md)에 있다. UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md).

| 항목 | 값 |
| --- | --- |
| Task | SAVE-01B2A — [제품 통합 설계](../SAVE_01B2_BLUEPRINT.md) |
| Status | PR #140 독립 검토 후속 구현 및 표적 검증 완료 |
| 기준 main | `c0b524b25c3a59db6acb10cf0bdb8fd886d02d07` (#139 병합 확인) |
| 다음 | 최종 HEAD의 all checks pass 확인 후 Draft 해제, 조율자 재검토 대기. |

## A0 호출 관계

| 경계 | 실제 소비자 및 관측 기준 |
| --- | --- |
| 읽기·guard | `persistence.loadKept`가 읽은 원문을 note하고 `session.saveSlot`이 그 seen으로 판 저장을 guard한다. 탭 동기화는 text를 비교해 대기 판과 충돌을 가린다. 연습 칸도 같은 계약을 쓴다. |
| 쓰기·상태 | session의 판·설정·퀴즈·완료·실패 작업은 keepAsync/retry에 남고 전환과 collections는 transaction 결과를 기다린다. drop은 판 교체·완료에서, resolve는 저장 상태 UI에서 호출한다. main은 startup journal과 storage 이벤트를 연결한다. |
| 원문 | persistence와 practice-slots는 transaction 안팎에서 read/보존을 호출한다. completion과 collections의 중첩 변환도 persistence를 경유한다. transaction 취소와 격리의 원자성을 IDB에서 검사한다. |
| 백업 | backup의 키 열거는 localStorage 직접 접근이다. session overlay가 대기 설정·현재 판·연습과 pendingFinishes를 적용한다. export와 import의 권위 읽기를 이 경계에서 연결한다. |
| 시험 기준 | B1의 전파 모형 12개 및 실제 탭 9개를 유지한다. source-only 브라우저에서 같은 제품 session을 조립해 동일 완료·다른 완료·같은 칸 guard의 Web Locks 대조군을 추가했다. |

## A1 체크포인트

- IDB 표시본과 최신 transaction 읽기 분리. 원문 guard, no-op revision, complete 이후의 seen 및 상태를 검증한다.
- 같은 탭 쓰기를 직렬화하고 미확정 operation과 대기 작업을 각각 보존한다. 새 연결은 같은 ID의 영수증을 확인하며 영수증이 밀리면 보류한다.
- A0의 legacy 대조군은 한 문서의 두 session으로 변경했다. 별개 문서에서는 Web Locks로 순서를 맞춰도 localStorage 관측이 불안정했다. 완료·guard 단언은 유지하고 실제 두 탭의 검증은 IDB에서 수행한다.

## A2 체크포인트

- 실제 IDB 두 탭에서 동일 완료·다른 완료·같은 슬롯 guard를 세 일정으로 검증했다. 보관함의 제3 판, Undo/Redo와 활성 Game 동일성을 확인했다.
- 원문 단계는 전환 안에서는 해당 쓰기에 속하고, 전환 밖에서는 재시도 가능한 격리 전용 쓰기다. 실제 abort와 guard, 계획 취소, 손상된 목록, 정확한 원문, 중복 및 20개 한도를 검사했다.
- 완료 정보가 유실되면 IDB session은 결과 카드를 요청하지 않는다. 같은 실행 안에서 확인한 head로 기록을 갱신한다. 기존 제품의 legacy 완료 fallback과 알림 경로를 유지한다.
- session/store 등 표적 단위 파일 8개와 Chromium A2 시나리오 5개 통과. 백업 키 열거와 내보내기·가져오기 검증은 A3.

## A3 체크포인트

- [SAVE-01B2A 결과](../SAVE_01B2A_RESULT.md)에 소비자 계약, 제품 진입점과 남은 검증을 정리했다.
- readonly export와 확인본 fallback, import의 실제 최신 키·격리 병합, v1/v2와 500/50/20, 완료 UI 및 원래 진입점의 Chromium 표적 검사를 통과했다.
- 재시도 중 이전 작업의 complete 응답이 유실되고 같은 ID의 후속 작업이 들어오는 경합을 보완했다. 양쪽 작업의 정산을 고정하는 Chromium 회귀를 추가했다.
- 연습 상태의 기존 콜백 시그니처를 유지하고, 모듈 계약이 검출한 타입 참조 순환을 제거했다. 표적 학습 시험과 모듈 계약 35개가 통과했다.
- 코드 HEAD `5fda751e2fcc8beec1668308d46b760d7928b9e7`에서 lint/typecheck/format/unit/browser/build/build:pages와 all checks pass가 성공했다. 검증 기록 커밋의 최종 Actions 뒤 Draft를 해제한다. [Actions](https://github.com/armydoyun/sudoku/actions/runs/48563334956)

## PR #140 독립 검토 후속

- 검토 HEAD `4d87037025d56787f2c26c9647d7a15cb8f91c65`에서 실제 session과 네이티브 IDB complete 유실로 재시작 및 백업 가져오기 후 이전 Game이 새 판을 덮는 현상을 재현했다.
- IDB의 직접 전환은 다음 쓰기에 앞서 메모리 정산을 확인한다. 영수증만 확인했거나 커밋된 결과의 정산을 할 수 없으면 같은 store의 쓰기를 보류하며 새 세션이 필요하다.
- 실제 abort, 유실 뒤 일치하거나 밀린 receipt, 같은 세션 연결 교체, 새 revision이 관측된 늦은 성공, 전환 대기 중인 활성 Game의 진행을 확인했다. 대기 작업과 신규 계획을 모두 보호한다.
- 제품 백업 호출에 파일 다운로드와 내용 완전성을 전달한다. 실제 기록 화면과 main의 가져오기·다시 열기 경계를 검증했다.
- 로컬 전체 브라우저 실행이 검출한 가져오기 시험의 초기화 경합을 고쳤다. 새 문서에서 테스트 store가 준비된 후 같은 단언을 실행한다. Actions가 검출한 S03-F3 시험의 연속 입력도 저장 결과에 맞춰 동기화했다. 기존 단언과 제한 시간은 유지했다.
- 표적 Chromium 검사 10개를 통과했다. 원래 코드의 두 덮어쓰기, 늦은 revision 검사를 제거한 변이, 불완전 내보내기를 완전으로 표시한 변이를 검출했다. 최종 검증과 다음 범위는 [결과 문서](../SAVE_01B2A_RESULT.md) 및 [PR 검사](https://github.com/armydoyun/sudoku/pull/140/checks) 참조.

## 결정 및 남은 위험

- A/B1에서 C(IndexedDB 단일 권위)+D(불확실 시 영구 쓰기 보류) 승인. B1의 기존 제품 미연결 엔진과 회귀 시험 유지. 현재 실제 제품의 legacy 다중 탭 경쟁은 미해결.
- B1 최종 HEAD `7003553de85f793d93d8122dabfb10f1747e3238` CI PASS, #138 병합 및 main CI 성공. 이전 체크포인트와 성능 수치는 B1 결과 문서/PR 이력 참조.
- main의 CI 성공은 Pages 자동 배포로 연결된다. B2A/B에서는 사용자 저장 권위 전환·자동 migration·공개 실험 UI 금지. 별도 C 검증 및 사용자 활성화 승인 필요.
- B2A: 실제 store/session/backup 소비자 계약, raw/guard/격리/미확정 작업/대기 상태 및 경합 시험. B2B: 생성 없는 탐색과 전환 경쟁, 재시작 증거, 제한 환경 및 비용 검증. 원본 삭제/LS fallback/자동 병합 금지.
- Firefox/WebKit/file:// 및 실제 quota 등 미검증 항목은 B2B/C에서 검증하고 제한 환경 제품 정책을 사용자와 확정한다.
- Sudoku 디자인 독립 정책 유지(#134 병합). 연구 중단·베타 기본 OFF 유지.
- AICO-08B의 후보 투영 5개 함수 이동 및 순수 소비처 3곳, 마스크·별칭 회귀 시험은 SAVE 종료 뒤 재개. 최신 main 기준 재측정, 역사적 수치 보존. codec 분리·타입 SCC 정리·helper 공용화·퍼즐 캐싱 기각. 08C는 통합 평가 중심. AICO-09/UI-03~06 보류.
- reload 간헐 실패·05F 반복 코퍼스 비용·UI-01 도구 정리·학습 안내 누출은 별도 과제.
