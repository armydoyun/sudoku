# Proof Simplification — 설계 최종 감사 실험 기록

> 연구 검증만 수행. 제품 파일, main, 구현 브랜치 및 PR은 변경하지 않음.
> 기준: [v1.0](PROOF_SIMPLIFICATION_IMPLEMENTATION_DESIGN.md), [v1.1 감사](PROOF_SIMPLIFICATION_DESIGN_REVIEW_V1_1.md), [PO-B](PROOF_OPTIMIZER_PO_B_RESULTS.md), [미리보기 검증](PROOF_OPTIMIZER_PREVIEW_VALIDATION.md).
> 실행: 기존 사용자 제공 ZIP의 원본 ES Module, Node v22.16.0, Chromium/Playwright 인라인 테스트 페이지. 임시 감사 스크립트 및 출력은 로컬 작업 환경에서만 사용했다. 기존 연구 코드의 재현 명령은 선행 보고서 참조. 이번 추가 감사 스크립트를 정규 제품 테스트로 통합한 상태는 아니다.

## 1. 설명의 논리적 근거 확인

hint-explanation.js의 실제 explainStepForDetail(scene, board, "full")을 원본과 기존 prune로 생성한 증명에 각각 호출했다. 검사기는 설명 생성기의 forcingEvidence를 호출하지 않고 행/열/상자 좌표에서 후보 충돌을 독립 계산하고 가상 배치를 순서대로 재생했다. 초기 후보에서 사라져야 하는 대안 후보 각각에 대해 실제 앞선 배치와의 충돌, assumed-out 강조, 실제 선행 assumed-in 근거의 존재, 근거 칸 이름의 텍스트 등장 여부를 검사했다. 각 싱글의 현재 성립 조건 및 지정 모순도 확인했다. Net의 분기 선택 집합은 직전 가상 상태에서 다시 계산하고 두 갈래를 독립 복제했다. 두 분기 간 다른 상태의 가상 배치를 활성 근거로 보여 주는지 검사했다.

| 검사 범위 | 수량 |
| --- | ---: |
| 원본/간소화 상세 증명 | 88 |
| 생성된 상세 장면 | 2770 |
| 싱글 근거 장면 | 2296 |
| 모순 장면 | 130 |
| 분기 장면 | 42 |
| 분기 가정 장면 | 84 |
| 두 분기 종합 결론 | 42 |
| 필수 후보 제거 근거 확인 | 5611 |
| 검사 실패 | 0 |

끝 장면의 off 표시가 실제 Step.eliminations와 일치하는 것도 확인했다. 앞선 브라우저 감사의 출력 일치보다 강한 검사지만, 한국어 전체 문장의 의미나 사람이 이해하는 과정까지 독립적으로 증명하는 검사는 아니다. 분기 시작 프레임의 시각적 강조와 이전 경우 철회 문구가 사용자의 모든 혼동을 방지한다는 결론도 아니다. 기존 overlay는 매 draw에서 이전 marks를 지운다. 기존 두 번째 경우 문구는 이전 가정을 거둔다고 설명한다. 실제 branch의 상태 격리는 확인했지만, 학습자가 그 가정 아래에서 도출한 모든 결과도 철회됨을 명확히 이해하는지 별도 사용자 평가가 필요하다. 기존 OFF 설명을 변경하지 않기 위해 이번 제품 베타에서 새로운 분기 설명 문구는 필수 범위로 추가하지 않는다.

## 2. 부분 메모와 메모 없는 상태

hintGrid는 createGrid(board)의 후보와 nonzero notes만 교집합을 구한다. 따라서 notes=0은 후보가 하나도 없다는 뜻이 아니다. 모든 fixture의 기본 후보(base)를 재계산하고 네 종류의 notes를 만들었다.

| notes 구성 | 원래 후보 상태 재현 | 상태 변경 |
| --- | ---: | ---: |
| 전체 저장 후보 | 44 | 0 |
| 기본 후보와 같던 칸만 0 (minimal) | 44 | 0 |
| 제거 대상 칸만 0 | 34 | 10 |
| 전 칸 0 | 1 | 43 |
| 합계 | 123 | 53 |

같은 후보 스냅샷을 재현한 123개 구성에서 autoClear ON/OFF 각각 원본 및 간소화 Step을 직접 applyHintStep으로 적용했다. 총 246쌍 비교, 판/notes/history 및 Undo/Redo 동일. 여기서 같은 원본 후보를 재현하지 못한 53개 구성에 저장 Step을 재사용하지 않았다.

minimal 및 전 칸 0의 두 구성에서 실제 findNextStep도 다시 호출했다(88회). minimal 44개는 원래 scene과 완전히 동일했다. 전 칸 0은 43/44에서 기존 Step이 달라졌고, 결과는 Sk Loop 8, Forcing Net 8, Finned Swordfish 7, Finned X-Wing 1, Hidden Pair 10, Pointing 10이었다. Forcing Net 8개 요청을 실제 새 후보 상태에서 다시 간소화하고 엄격 재생·효과 적용·Undo/Redo를 비교해 모두 통과했다. 다만 모두 Inkala-2012의 동일한 값 배열/무메모 스냅샷을 재현하므로 독립적인 8개 성공 사례가 아니다. 각 경우 6개 가상 배치가 줄었다. 44개 원본 값 배열 자체도 11개 고유 배치 상태로 구성된다.

결론: 원래 proof는 후보 스냅샷에 종속된다. 부분 메모를 모두 채우거나 지우는 식의 변환으로 이전 proof를 재사용하면 안 된다. 직접 적용 동등성 테스트와 실제 재탐색 테스트는 별개의 검사다. G의 기존 applyHintStep 경로는 변경할 필요성이 발견되지 않았다. H의 중간 효과 보존은 미검증 범위다.

## 3. 증명 형식과 보존 계약 반례

기존 validator 및 최초 모순 이전 배치를 엄격히 검사하도록 보완한 replay를 사용해 10개 변조를 검사했다. 두 검증기 모두 다음 3개를 받아들였다.

- forcing과 forcingNet이 동시에 존재하는 Step.
- forcing-chain인데 proof가 forcingNet에만 들어 있는 Step.
- contradiction에 cell과 unit/digit가 동시에 존재하는 객체.

이는 44개 실제 원본에 오류가 있다는 뜻이 아니라, 연구 validator의 형식 검증 책임이 부족하다는 반례다. 나머지 7개(희소 units, NaN 후보, 잘못된 최종 대상, 중복/누락 분기, split+contradiction, 후보 0)는 두 검증기 모두 거부했다.

별도 임시 형식 검사기를 작성해 원본/간소화 88개 모두 정상 형식 및 강화 replay 통과를 확인했다. 44개 모두 원래 (placement,unit) 순서의 부분수열, 첫 가정, 분기 순서/단위, 모순 및 효과를 보존했다. 7개 형식 위조(두 proof 필드, 타입 불일치, 혼합 모순, 희소 units, 중첩 split, split+contradiction, 길이 초과)를 거부했다. 두 branch의 순서를 뒤집으면 논리 재생 자체는 통과하지만 순서 보존 검사는 거부했다. 따라서 형식 검사·논리 검사·간소화 정책 검사는 독립 책임으로 유지한다.

실제 21개 분기 Net의 공통 prefix에서 한 배치씩 삭제하는 시도 중 8건이 non-exhaustive split으로 거부되었다. 단순히 최종 모순 두 개만 재검증하는 방식은 충분하지 않다.

## 4. 툴팁 격리 실험

실제 hint-timeline.js의 createTimeline 및 원래 CSS를 인라인 페이지에서 로드했다. 원래 showTip과 수정 후보(가용 폭 설정, 표시 후 getBoundingClientRect().width 측정, viewport 교집합으로 중심 clamp, overflow-wrap:anywhere)를 메모리에서만 교체했다. 화면 폭 320/390/1280 × 정상/160글자 연속 문자열/왼쪽 일부 가림/오른쪽 일부 가림. 첫 End 키 입력으로 실제 render→showTip 경로를 호출했다.

| 방식 | 툴팁 및 자식 rect 경계 합격 |
| --- | ---: |
| 기존 | 0/12 |
| 수정 후보 | 12/12 |

모든 기존 첫 표시 전 offsetWidth는 0이었다. 390px 요청 화면의 실제 documentElement.clientWidth는 스크롤바로 380px이었다. 정상 구성의 툴팁 오른쪽 경계는 기존 439.45px, 수정 332px(타임라인 오른쪽 경계). 긴 문자열의 내부 넘침도 수정 후보에서 사라졌다. 오른쪽 일부 가림에서 수정 폭은 120px로 제한됐다.

이 격리 페이지의 scrollWidth는 실제 게임 화면에서 이전에 발견한 넘침을 그대로 재현하는 환경이 아니다. 평가 기준은 툴팁 자체와 자식의 rect 및 내부 overflow다. 이를 기존 앱의 문서 scrollWidth 문제 해결 완료로 간주하지 않는다. 실제 제품의 pointer/touch/capture, 숨김/resize/dock/포커스 및 native ESM/Worker E2E는 구현 후 검사해야 한다. 가용폭 32px 미만에서 숨기는 것은 실험 후보의 정책으로, 제품의 가용폭과 가독성 테스트에 맞추어 확정한다.

## 5. 요청 수명 설계 감사

실제 game.js에서 기존 hs가 열려 있는 동안 다른 종류의 힌트 요청을 시작할 수 있고, 마지막 장면의 applyBtn은 findingHintType에 따라 비활성화되지 않는다. UI는 ticket, 값/notes 비교를 결과 승인에 사용하지만 적용 자체의 snapshot 검사는 없다. 따라서 새로운 베타 요청에서 이미 열린 G를 적용하는 순간 기존 pending H/G가 남는 혼합 상태를 반드시 정의해야 한다.

설계 결정: 기존 UI 흐름을 크게 바꾸지 않고 ON 일반 G가 열린 상태에서 적용할 때 pending 요청이 있으면 기존 clear/cancel 경로로 무효화하여 이전 snapshot의 결과가 나중에 표시되지 않게 한다. 적용 전에 game identity, board/notes, 설정 세대 및 paused/finished/editing를 확인한다. 옵션 변경이 pending/open 일반 G와 관련 있다면 기존 clearHint가 pending과 open을 함께 지우므로 다른 종류가 동시에 걸려 있을 경우도 같이 닫는 정책을 명시한다. H만 pending/open인 경우 유지한다. 설정 모달 내부 포커스는 보존한다. OFF의 기존 로직은 옵션 자체가 불변일 때 그대로 둔다. Worker가 실제 실행 중인 작업은 취소된 것으로 간주하지 않는다.

Worker는 현재 공용 pending Map과 동기 runTask를 사용하며 postMessage 동기 예외 cleanup, start 실패 fallback, failAll의 인수 보존 경로가 있다. Beta in-flight의 정확한 획득/해제와 fallback 강제 OFF는 별도 상태표로 확정할 필요가 있다. 이 항목은 정적 코드 감사이며 실제 Worker 구현/동시성 테스트가 아니다.

## 6. 결론

최종 구현 설계에 반영할 증거를 확보했다. 기존 44개 표본에서 설명 근거, 부분 메모 적용, 증명 형식 및 보존 계약, 툴팁 좌표 수정 후보가 검증되었다. 이번에 발견한 검증기의 형식 빈틈은 설계에 추가한다. 모든 미검증 영역을 완료했다고 주장하지 않는다. 특히 실제 사용자 이해도, 신규 홀드아웃, 반복 성능, 전체 제품 통합, native Worker/브라우저/배포 CI는 구현 후 별도 게이트다. 사용자 승인 전 제품 구현을 시작하지 않는다.
