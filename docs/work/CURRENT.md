# 현재 작업 스냅숏

활성 작업은 하나만 기록한다. 08A의 역사적 결과는 [AICO_08_BASELINE.md](../AICO_08_BASELINE.md), A/B1의 결과는 [SAVE_01_BASELINE.md](../SAVE_01_BASELINE.md) 및 [SAVE_01B1_RESULT.md](../SAVE_01B1_RESULT.md)에 있다. UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md).

| 항목 | 값 |
| --- | --- |
| Task | SAVE-01B2 — [제품 통합 설계](../SAVE_01B2_BLUEPRINT.md) |
| Status | B1 PASS 및 병합(#138), B2 설계 검토/병합 대기 |
| 기준 main | `1938f31c58b543ee678fb5ecba45dd151808d4b7` (#138 병합) |
| 다음 | 설계 PR 병합 확인 및 조율자 실행 프롬프트 후 B2A만 착수. B2B/C/활성화는 별도 검토·승인. |

## 결정 및 남은 위험

- A/B1에서 C(IndexedDB 단일 권위)+D(불확실 시 영구 쓰기 보류) 승인. B1의 기존 제품 미연결 엔진과 회귀 시험 유지. 현재 실제 제품의 legacy 다중 탭 경쟁은 미해결.
- B1 최종 HEAD `7003553de85f793d93d8122dabfb10f1747e3238` CI PASS, #138 병합 및 main CI 성공. 이전 체크포인트와 성능 수치는 B1 결과 문서/PR 이력 참조.
- main의 CI 성공은 Pages 자동 배포로 연결된다. B2A/B에서는 사용자 저장 권위 전환·자동 migration·공개 실험 UI 금지. 별도 C 검증 및 사용자 활성화 승인 필요.
- B2A: 실제 store/session/backup 소비자 계약, raw/guard/격리/미확정 작업/대기 상태 및 경합 시험. B2B: 생성 없는 탐색과 전환 경쟁, 재시작 증거, 제한 환경 및 비용 검증. 원본 삭제/LS fallback/자동 병합 금지.
- Firefox/WebKit/file:// 및 실제 quota 등 미검증 항목은 B2B/C에서 검증하고 제한 환경 제품 정책을 사용자와 확정한다.
- Sudoku 디자인 독립 정책 유지(#134 병합). 연구 중단·베타 기본 OFF 유지.
- AICO-08B의 후보 투영 5개 함수 이동 및 순수 소비처 3곳, 마스크·별칭 회귀 시험은 SAVE 종료 뒤 재개. 최신 main 기준 재측정, 역사적 수치 보존. codec 분리·타입 SCC 정리·helper 공용화·퍼즐 캐싱 기각. 08C는 통합 평가 중심. AICO-09/UI-03~06 보류.
- reload 간헐 실패·05F 반복 코퍼스 비용·UI-01 도구 정리·학습 안내 누출은 별도 과제.
