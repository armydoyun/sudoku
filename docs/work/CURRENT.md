# 현재 작업 스냅숏

활성 작업은 하나만 기록한다. 08A의 결과는 [AICO_08_BASELINE.md](../AICO_08_BASELINE.md) 및 PR #135에 있다. UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | SAVE-01 — 다중 탭 저장 일관성 안정화 ([설계서](../SAVE_01_BLUEPRINT.md)) |
| Status | SAVE-01B1 B5 완료 · 불명확한 결과와 연결 정리 |
| A 기준 SHA | `c8e830bc5488e083f03202d37caab58e8ea8b745` (08A PR #135 병합) · A 세션 시작 main `e84465f11fc9bd94450755122ed7f6dba66d0f55` (#136) |
| B1 기준 main | `6eddc0de5eb68d39649f20f98ad09a1438be0c0e` (#137 병합) |
| 다음 | B1 결과 검토 뒤 별도 승인 시 B2 제품 통합·명시적 migration. 배포 정책도 별도 결정 |

## 결정 및 남은 위험

- 08A 병합 완료; 기존 제품과 테스트는 변경되지 않았다. 다중 탭 저장 경쟁은 미해결([BASELINE §11.2](../AICO_08_BASELINE.md)). CI 통과는 결함 해결의 증거가 아니다.
- 조율자 결정 · SAVE-01A 기술 PASS. A/B 기각, C(IndexedDB 단일 권위)와 D(불확실할 때 쓰기 보류) 승인. B1 범위는 제품 진입점에 연결하지 않는 엔진 및 시험이다.
- Sudoku 디자인 독립 정책 유지(#134 병합). 연구 중단·베타 기본 OFF 유지.
- 08B 승인 범위는 후보 투영 5개 함수 이동 및 순수 소비처 3곳, 마스크·별칭 회귀 시험. SAVE 종료 후 최신 main으로 비교 기준 재측정. codec 분리·타입 SCC 정리·helper 공용화·퍼즐 캐싱 기각; 08C는 통합 평가 중심.
- reload 간헐 실패·05F 반복 코퍼스 비용·UI-01 도구 정리·학습 안내 누출은 별도 과제.

- A1 완료 · 원본 08A job의 storage:238 오류와 bfb0a8f…e84465f 문서 전용 차이를 확인했다. startup preview 직후 동기 session 초기화, quarantine의 직접 쓰기, 백업의 localStorage 키 열거, 잠금 요청 거절 후 재실행을 확인했다. 결과표는 A4에 통합한다.

- A2 완료 · 동일 시도, 서로 다른 완료와 보관함, 같은 칸 guard에 대해 4개 전파 일정 × 3개 사례를 실행했다. 전파 보류 시 직렬 잠금에서도 두 완료의 wins/history가 1, guard는 두 번 ok. Chromium 동일 부하에서 기존/PoC 각각 80+20+20회, 이번 표본의 실패 0건. 08A 원본 결과와 별도.

- A3 완료 · 실제 IndexedDB abort 및 put 성공 뒤 탭 종료에서 원본 보존, 완료 뒤 같은 시도 재실행 무변경 확인. B는 비협력 작성자가 검사 뒤 쓴 값을 덮었다. C는 단일 권위 경계 안에서만 성립한다. 혼용·migration·제한 환경 정책은 조율자 결정 대기.

- A4 완료 · [재현 코드·계약 지도·후보 비교·장애표·01B 계획](../SAVE_01_BASELINE.md). C+D는 명시적 전환 조건에서만 성립. 기존 HTML 무제한 혼용과 무잠금 영구 저장의 동시 보존을 요구하면 선택 후보 없음. [#137 최종 검사](https://github.com/armydoyun/sudoku/pull/137/checks) 확인 뒤 사용자 병합 대기.

- B0 완료 · 기준선 부록의 실제 store·완료 계획과 공유/독립 뷰 12조합을 자동화했다. 직접 실행 12/12. 전파 보류에서 두 번 첫 완료, 서로 다른 완료의 이력·승리 손실과 같은 칸 덮어쓰기를 관찰했다. A의 IDB 임시 소스는 main에 없다.

- B1 엔진 · 명시적 입력으로만 schema 생성과 첫 head를 한 번에 커밋한다. 이후 쓰기는 같은 readwrite에서 최신 head를 읽어 계획·guard·격리·삭제·put하며 complete에서만 표시본을 발행한다. typecheck 직접 통과. 제품 import 없음.

- B2 계약 확인 · 트랜잭션 read와 표시본 분리, 오래된 표시본 거절, exact-text guard, 취소·충돌·예외의 격리 폐기, 정상 다중 키 격리 및 삭제를 합성 시험 2/2로 확인했다. 제품 session 연결은 후속 SAVE-01B2 범위다.

- B3 완료 · Chromium에서 실제 put 성공 후 abort, 커밋 전 탭 종료, blocked/versionchange 및 취소 정리를 확인했다. 응답을 버리고 새 연결에서 결과 증표를 확인했으며 후속 커밋으로 증표가 바뀌면 재계획 횟수 0. 격리 시험 4/4. quota 예외 주입은 실제 용량 시험과 구분한다.

- B4 완료 · 신규 권위 회귀. 두 실제 탭(같은 context의 두 page)에서 동일 완료·서로 다른 완료·같은 칸 guard × B가 A의 커밋을 못 본 일정/본 일정/동시 일정 9조합 직접 통과: 중복은 정확히 한 번 duplicate=true이며 무변경, 서로 다른 완료는 ID·승리·이력 2와 보관함 0, guard는 한쪽 conflict. 완료는 둘 다 성공해야 하므로 오래된 rev 거절만으로 통과할 수 없다. 검출력: 엔진이 표시본으로 계획하는 변이와 표시본 rev가 head와 다르면 거절하는 변이를 임시 적용해 둘 다 실패를 확인한 뒤 원복했다. 계획에는 store 대역을 넘겨 트랜잭션 밖 읽기·격리·쓰기가 생기면 실패하게 했다. 제품 `persistence.protect`가 별도 store.transaction을 여는 점은 B2 통합 항목이다. Firefox·WebKit 실행은 이전 세션 보고만 있고 저장소에 기록이 없어 이번에 미검증으로 둔다.

- B5 완료 · 연산 상태를 idle/running/applied/unknown으로 나눴다. 확정 실패(abort·quota·conflict, commit 전 시한 초과·close로 abort()가 성공한 경우)는 idle이며 다시 부르면 최신 head에서 다시 계획한다. abort()가 실패하고 put을 요청했으면 unknown("unconfirmed"). unknown은 head로만 판정한다: 자기 증표면 적용, head가 계획 기준 rev 또는 그 다음 rev(다른 커밋)이면 미적용 증명 뒤 1회 재계획, 그보다 뒤면 증표 한 건으로는 판정할 수 없어 거절하고 재계획하지 않는다. complete를 본 탭은 증표가 밀려도 결과를 그대로 반환한다(B3의 "밀리면 unconfirmed"는 ID만 가진 새 연결에만 남김). Chromium 실제 트랜잭션에서 complete/abort 통지를 지운 네 경우와 commit 전 시한 초과, 진행 중 close를 시험했고 계획 횟수 1→3→5→6→9로 분기를 확인했다. 시험용 `deadline`(≤15초) 옵션 추가. B1 브라우저 시험 8/8.
