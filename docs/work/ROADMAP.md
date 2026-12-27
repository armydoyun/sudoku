# AICO 로드맵

AI 문맥·인수인계 개선 트랙. 범위·완료 조건은 각 설계서가 권위이고, 여기는 순서·의존·상태만 적는다. 순서는 기본 계획이며 UI 일정과 실제 측정에 따라 조율자가 바꾼다. 파일·줄 수 자체는 성공 지표가 아니다.

| ID | 범위 | 선행·주의 | 상태 |
| --- | --- | --- | --- |
| AICO-01 | 지도·계약 색인·공통 에이전트 규칙·재개 가능한 인수인계(문서만) | [설계서](../AICO_01_BLUEPRINT.md) | 병합 완료(PR #102) · 효과 계측은 AICO-09 |
| AICO-02 | 기능별 테스트 실행·거대 `browser/build` 분리 | [설계서](../AICO_02_BLUEPRINT.md) · 테스트 의미 보존 | 병합 완료(PR #104) |
| AICO-03 | `js/main.js` 책임·상태 소유권 분리 | [설계서](../AICO_03_BLUEPRINT.md) · 저장·완료·탭 충돌 회귀 검증, 작은 CP · 세션별 PR·조율자 병합 | 03A 병합 완료(PR #106) · 03B 병합 완료(PR #107) · 03C 병합 완료(PR #108) · 03D 병합 완료(PR #109) · 03E 병합 완료(PR #110) · 최종 결과 [AICO_03_RESULT](../AICO_03_RESULT.md) |
| AICO-04 | `js/ui/game.js` 분리(04A~F) | [설계서](../AICO_04_BLUEPRINT.md) · UI-03~06과 충돌 방지 · 세션별 PR·조율자 병합 | 설계 병합 완료(PR #111) · 04A 병합 완료(PR #112) · 04B 병합 완료(PR #113) · 04C 병합 완료(PR #114) · 04D 병합 완료(PR #115) · 04E 병합 완료(PR #116) · 04F 병합 완료(PR #117) · 최종 결과 [AICO_04_RESULT](../AICO_04_RESULT.md) |
| AICO-05 | 힌트 설명 해법별 분리(05A~F) | [설계서](../AICO_05_BLUEPRINT.md) · 공개 API·설명 출력 동등성·연구 보존 · 세션별 PR·조율자 병합 | 설계 병합 완료(PR #118) · 05A 병합 완료(PR #119) · 05B 병합 완료(PR #120) · 05C 병합 완료(PR #121) · 05D 병합 완료(PR #122) · 05E 병합 완료(PR #123) · 05F 병합 완료(PR #124) · 최종 결과 [AICO_05_RESULT](../AICO_05_RESULT.md) |
| AICO-06 | HTML/CSS 책임 정리(06A~D) | [설계서](../AICO_06_BLUEPRINT.md) · 캐스케이드·빌드·화면 계약 보존 · UI-03~06과 병행 금지 · 세션별 PR·조율자 병합 | 설계 병합 완료(PR #125) · 06A 병합 완료(PR #126, [기준선](../AICO_06_BASELINE.md)) · 06B 병합 완료(PR #127 — `game.css`를 `shell-home`·`play`·`play-hint`·`play-overrides`로 분리) · 06C 병합 완료(PR #128 — `components.css` 뒤쪽을 `dialog-features`로 분리·정적 HTML 지도, [CSS 지도](../architecture/CSS_MAP.md)·[HTML 지도](../architecture/HTML_MAP.md)) · 06D 병합 완료(PR #129 — 통합 동등성 검증·후속 부채) · 최종 결과 [AICO_06_RESULT](../AICO_06_RESULT.md) |
| AICO-07 | 모듈 계약·순환 의존성(07A~C) | [설계서](../AICO_07_BLUEPRINT.md) · 공용 디자인 시스템·공개 계약·초기화 순서 보존 · UI-03~06과 병행 금지 · 세션별 PR·조율자 병합 | 설계 병합 완료(PR #130) · 07A 병합 완료(PR #131 — 실제 그래프·계약 기준선, [AICO_07_BASELINE](../AICO_07_BASELINE.md)) · 07B 병합 완료(PR #132 — `fillDialog` 이동으로 순환 해소, [BASELINE §12](../AICO_07_BASELINE.md)) · 07C 병합 완료(PR #133 — 의존 계약 시험 `unit/module-contracts`·분석기 보완·최종 결과 [AICO_07_RESULT](../AICO_07_RESULT.md), [CURRENT](CURRENT.md)) |
| AICO-08 | 선택적 코어 분리·테스트 헬퍼 | [설계서](../AICO_08_BLUEPRINT.md) · 효과가 입증되는 범위만 · Sudoku 디자인 시스템 독립 선언 및 호환 의무 해제(현행 정책 문서에 반영) | 설계 병합 완료(PR #134) · 08A 병합 완료(PR #135, [기준선](../AICO_08_BASELINE.md)) · 08B 병합 완료(PR #181 — 후보 투영 `core/game-candidates.js`) · 08C 완료 · PR #182(통합 검증·[최종 결과](../AICO_08_RESULT.md), 제품 변경 없음) — AICO-08 종료. "SAVE-01 종료 후 재개" 보류는 SAVE-01E 동결·SAVE-02 병합으로 해소 |
| AICO-09 | 지도·계층 자동 검사·비용 재측정 | 과도한 관리 도구 금지 | [설계서](../AICO_09_BLUEPRINT.md) · 완료([결과](../AICO_09_RESULT.md): 지도의 비용 절감 증거 없음) · 지도 줄이기 완료(PR #184) — AICO 트랙 종료 |

AICO-08 이후는 앞 단계 조율자 검토 뒤에 각자 설계서를 만든다. 이 로드맵의 "설계 전"은 아무 작업도 시작하지 않았다는 뜻이다.

## 저장 안정화 트랙(별도)

SAVE-01 — 다중 탭 저장 일관성 결함([설계서](../SAVE_01_BLUEPRINT.md), [08A 발견 근거](../AICO_08_BASELINE.md)). SAVE-01A 기술 PASS(#137), C+D 승인. B1 독립 엔진·시험 PASS 및 병합(#138, [결과](../SAVE_01B1_RESULT.md)). [B2 통합 설계](../SAVE_01B2_BLUEPRINT.md): [B2A 구현과 회귀](../SAVE_01B2A_RESULT.md)(PR #140) → 별도 검토 뒤 B2B(시작·전환·복구 경계) → C(독립 검증) → 사용자 승인 후 활성화 PR. 중간 병합에서 실제 사용자 권위 전환 금지(main 자동 Pages 배포). 당시 걸었던 AICO-08B/C·09와 UI-03~06 착수 보류는 SAVE-01E 동결·SAVE-02 병합으로 해소됐다(08B·UI-03~06 병합 완료). 08A의 역사적 기준은 그대로 두고 08B가 이동 직전 기준을 다시 쟀다.

SAVE-01C의 초기 C4 P1과 활성화 FAIL은 [독립 결과](../SAVE_01_RESULT.md)에 기록돼 있다. SAVE-01C1에서 해당 BFCache 대기 쓰기 경계를 보완했고 [PR #144](https://github.com/armydoyun/sudoku/pull/144)가 병합됐다. 실제 활성화는 다음 단계의 독립 검증과 사용자 승인을 기다린다.

| 단계 | 범위 | 상태 |
| --- | --- | --- |
| SAVE-01D0 | [제품 적용 및 활성화 설계](../SAVE_01_ACTIVATION_BLUEPRINT.md) | 설계 PR #145 · 조율자 독립 검토 및 사용자 정책 승인 대기 |
| SAVE-01D1 | 출처별 복구 데이터와 파일 내보내기 | [구현·검증 결과](../SAVE_01D1_RESULT.md) · [PR #146](https://github.com/armydoyun/sudoku/pull/146) 병합 |
| SAVE-01D2 | 제품 저장 비용 실측 및 판정 · 안전성이 확인된 최적화만 조건부 | [독립 평가](../SAVE_01D2_RESULT.md) · [PR #147](https://github.com/armydoyun/sudoku/pull/147) · Chromium에서 확인한 범위를 초기 적용 후보로 권고. 절대 기록 비용과 대상 환경 승인 대기 |
| SAVE-01D3 | 기존 디자인 시스템의 저장 상태·복구·전환 UX | [설계](../SAVE_01D3_DESIGN.md) · [Draft PR #148](https://github.com/armydoyun/sudoku/pull/148) · R0~R2(상태 표시·복구 자료 받기) 구현. 전환 흐름 등 R3 이후는 지시 미수신 |
| SAVE-01D4 | 비활성 조건의 실제 진입 통합 및 독립 검증 | [설계](../SAVE_01D4_DESIGN.md) · D4-0~D4-3A 병합(PR #150~#152) · D4-4A 저장 경쟁·초기화 실패 안전성(§14, PR #153 병합) · D4-4B 환경 호환성·배포 안전성 [PR #154 병합](https://github.com/armydoyun/sudoku/pull/154)(§15, 제품 코드 변경 0) · [D4-5 조건부](../SAVE_01D4_FINAL_VERIFICATION.md) |
| SAVE-01D4-R0 | [잔여 위험 설계](../SAVE_01D4_RESIDUAL_RISK_PLAN.md) | [#157 병합](https://github.com/armydoyun/sudoku/pull/157) · R1 증거 한도 → R2 전환 증거 → R3 공존·철회 → D4-5 독립 검증 제안 · R0 병합은 위험 수용·증거 삭제·프로토콜 변경·권위 활성화 승인이 아님 |
| SAVE-01D4-R1 | 증거 한도에서 진행 보존과 재개 | 격리 구현 [PR #158](https://github.com/armydoyun/sudoku/pull/158) 병합 |
| SAVE-01D4-R2 | 전환 증거 G로 R10 부분 소실 탐지 | 격리 구현·검증 [PR #159](https://github.com/armydoyun/sudoku/pull/159) · 모든 전환 증거 동반 소실은 탐지 한계 · 병합 5675580 |
| SAVE-01D4-R3 | 권위 인식 호환판·철회·SW 혼용 제한 | 격리 구현·검증 [#160 병합](https://github.com/armydoyun/sudoku/pull/160) · 구 탭·오프라인 혼용 잔여 · 공개 선배포·E 보류 |
| SAVE-01D4-5 | [독립 검증·E 결정 자료](../SAVE_01D4_FINAL_VERIFICATION.md) | [#161 병합](https://github.com/armydoyun/sudoku/pull/161) · [원자료](../evidence/save-01d4/final/) · CONDITIONAL · 정산 뒤 종료로 G·marker 동반 소실(이 환경 0~35초 11/12, 75초 이상 0/6), DB 잔존 시 재개 경로 없는 보류 · 현행 LS도 입력 손실(별개) · 혼용·장기 보류·지원 범위와 비용 미결 |
| SAVE-01E | 대상 환경의 실제 활성화와 배포 검증 | **동결**(2026-12-23 사용자 결정) · 미착수 |
| SAVE-02 | 공개 localStorage 저장에서 한 번에 한 탭만 쓰기 | [설계](../SAVE_02_SINGLE_TAB_BLUEPRINT.md) · [#163 병합](https://github.com/armydoyun/sudoku/pull/163) · PASS · 실기기 확인 남음 |

## UI 트랙(별도)

UI-01~06 마무리(2026-12-26, PASS · 제한 수용 — [CURRENT](CURRENT.md)의 UI-06, 남는 제한과 열린 오너 판단은 인수인계). 설계 [UI_ARCHITECTURE_BLUEPRINT.md](../UI_ARCHITECTURE_BLUEPRINT.md), 진행·기준선 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)가 우선하며 이 로드맵이 대신하지 않는다. AICO-03·04·06은 같은 파일을 UI 작업과 동시에 바꾸지 않는다.
