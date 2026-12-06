# Proof Optimizer — 증명 간소화 제품 통합 설계 및 Codex 인수인계

> 문서 버전: 1.0 / Proof Optimizer v1.2의 제품 통합 분기
> 상태: 설계 확정 제안. 제품 코드는 아직 수정하지 않았다.
> 목적: 기존 힌트의 정확한 결론과 필수 논리만 유지하면서 불필요한 가상 추론을 제거하고, 별도로 발견한 모바일 타임라인 툴팁 결함을 수정한다.
> 대상: armydoyun/sudoku, 원본 ES Module / 단일 HTML 오프라인 배포 / PWA.
> 연구 브랜치: docs/inference-engine-beta. 실제 구현 브랜치는 Codex가 최신 main과 비교한 후 생성한다.

## 0. Codex에게 전달할 작업 지시

이 문서를 구현 계약으로 사용한다. 먼저 저장소 AGENTS.md, docs/DESIGN_SYSTEM.md, docs/UX_ROADMAP.md, docs/SOLVING_TECHNIQUES.md와 아래 선행 연구를 읽는다. 최신 main에서 실제 소스 구조를 확인하고, 기준 코드와 다르면 그 차이를 기록한 뒤 계약에 맞게 최소 수정한다.

**구현 대상은 두 가지뿐이다.**
1. 모바일 힌트 타임라인의 툴팁 가로 넘침 수정.
2. 기존 Forcing Chain / Forcing Net의 증명 간소화를 독립 기능으로 통합 (일반 플레이의 다음 한 수 G, 기본 OFF).

이번 작업에서 범용 추론 저장소, ALS/AIC 통합, 생성기 변경, 새 해법 추가, 설명 UI 재설계, H의 적용 정책 개편, 모든 해법의 공통 리팩터링은 하지 않는다. 검증된 PO-B 알고리즘을 그대로 복사하기보다 필요한 순수 함수만 제품 규칙에 맞춰 이식한다. 제품에서 Node 전용 API나 연구 스크립트를 import하지 않는다. 완료 기준을 만족하지 못하면 기존 방식으로 복귀하고 실패를 보고한다. AGENTS.md의 테스트 및 PR 절차를 준수하되 검사 우회 금지.

### 선행 자료

- [Proof Optimizer v1.2 설계](INFERENCE_ENGINE_BETA_DESIGN_V1_2.md)
- [Native Node 재현](PROOF_OPTIMIZER_NATIVE_VALIDATION.md)
- [PO-B 검증 결과](PROOF_OPTIMIZER_PO_B_RESULTS.md)
- [미리보기 검증](PROOF_OPTIMIZER_PREVIEW_VALIDATION.md)
- [기준 fixture 44개](../tools/experiments/proof-optimizer-fixtures.json)
- [기존 증명 재생 검증기](../tools/experiments/proof-optimizer-metrics.mjs)
- [증명 간소화 연구 구현](../tools/experiments/proof-optimizer-prune.mjs)
- [PO-B 회귀 테스트](../tools/experiments/proof-optimizer-po-b.test.mjs)
- [Node 미리보기 데이터 검증](../tools/experiments/proof-optimizer-preview-data.mjs)
- [Chromium 미리보기 비교](../tools/experiments/proof-optimizer-preview-browser.py)

연구 브랜치에는 실험용 대량 데이터와 임시 어댑터가 있으므로 main으로 브랜치 전체를 무조건 머지하지 않는다. 필요한 구현, 테스트, 문서만 선별한다. 기존 연구 자료는 참조 가능한 상태로 유지한다. 기준 fixture를 제품 테스트에 사용할 경우 실제 입력, 원래 Step, 필요한 기대값만 추려 출처 및 기준 소스 커밋을 보존한다.

## 1. 근거 및 설계 목표

29개 퍼즐에서 수집한 실제 강제 추론 힌트 44개를 대상으로 원시 가정·싱글·모순을 재생했다.

| 항목 | 기존 | 연구용 간소화 |
| --- | ---: | ---: |
| 상세 설명 장면 합계 | 1546 | 1224 |
| 가상 숫자 배치 합계 | 1395 | 1073 |
| 개선된 힌트 | - | 41/44 |
| 동일 결론 및 재생 검증 | 44/44 | 44/44 |
| 요약 장면 | 힌트당 2 | 힌트당 2 |

전체 상세 장면은 20.83% 감소, 가상 배치는 23.08% 감소했다. Forcing Chain 14개 중 11개, Net 30개 전부에서 배치 수가 감소했다. 연구 구현의 단일 Node 실행 p95는 약 22.72ms(축소 및 재생, 렌더링 제외)였다. 44개는 개발 표본이며 같은 퍼즐에서 나온 여러 힌트 및 유사 계열을 포함한다. 이 수치는 전체 퍼즐의 개선율, 사용자 이해도 또는 실제 브라우저 지연 보장이 아니다.

별도 함의 그래프는 동일 효과를 5/44에서 찾았으나 설명 우위를 검증하지 못했다. 이번 기능의 성공률에 합산하지 않는다. 이번 제품 통합은 추론 저장소의 최초 구상을 완성하는 것이 아니라, 그 연구 중 발견한 독립적인 설명 개선을 구현하는 작업이다.

브라우저는 실제 HTML/CSS/UI 모듈을 인라인 메모리 페이지에서 구동한 어댑터 테스트로 24개 구성, 상세 장면 580개, 게임 적용·Undo/Redo 12개를 확인했다. 44개 Node 비교도 완료했다. localhost 접근 정책 때문에 native 브라우저 ESM/Worker/저장/배포 E2E는 아직 검증되지 않았다.

### 1.1 제거의 의미

삭제되는 가상 배치는 잘못된 숫자가 아니다. 반사실 가정에서 올바르게 유도되었지만, 유지된 나머지 논리와 원래 모순을 증명하는 데 없어도 되는 단계다. 다른 증명이나 교육 맥락에서 가치가 없다는 뜻은 아니다.

예: X를 참이라고 가정한 뒤 A, B, C를 확정하고 모순에 도달한다. B를 생략한 상태에서도 A와 C의 확정 조건이 성립하며 동일한 모순을 증명할 수 있다면 B를 제거한다. 삭제된 배치로 인해 사라졌던 후보는 재생 중 자동으로 다시 남는다. 이전 가상 상태에서 계산한 후보를 그대로 복사하는 방식은 금지한다.

## 2. 제품 기능의 확정 범위와 동작 정책

| 조건 | 첫 배포 정책 |
| --- | --- |
| 일반 플레이 및 사용자 입력 퍼즐 G | 설정 ON일 때만 최적화 |
| Forcing Chain | 단일 제거 Step만 대상 |
| Forcing Net | 분기 없음 및 정확히 두 갈래의 기존 형식만 대상 |
| H(다음 숫자) | 변경하지 않음 |
| 해법 연습 / 튜토리얼 / 특정 해법 가이드 / 퀴즈 | 변경하지 않음 |
| 일반 코스 퍼즐 | 일반 플레이와 동일, 지정 해법 학습 단계 제외 |
| 기타 48개 해법 및 오류/메모 수정/정답 공개 | 변경하지 않음 |
| 생성기 / 난이도 / 점수 / 시드 / 일일 퍼즐 | 완전 불변 |
| 기본값 | OFF, 기존 저장 설정도 OFF |
| Worker 미지원/실패 | 원래 힌트 반환 (최적화 OFF) |
| 시간/작업량 상한, 지원하지 않는 proof, 검증 실패 | 원본 Step 반환 |
| 개선 없을 때 | 원본 Step 객체 그대로 |
| 브라우저 타임라인 결함 | 설정과 무관하게 수정 |

G부터 도입하는 결정은 검증 범위를 지키기 위해서다. H의 여러 Step 전제 및 notes=0 처리 문제는 별도 작업이다. G의 간소화는 최종 Step.effects를 바꾸지 않으므로 기존 applyHintStep을 그대로 사용한다.

설정 명칭 제안: **강제 추론 설명 간소화 (Beta)**. 설명: "다음 한 수에서 강제 추론의 결론에 필요하지 않은 중간 과정을 줄여요. 끄면 기존 설명을 볼 수 있어요." 기존 자세히/요약은 별도의 설정이다. OFF가 전체 기존 추론을 보는 선택지이며, 첫 배포에서 별도 원본 보기 버튼이나 비교 뷰를 만들지 않는다. 이미 열린 힌트에서 설정을 바꾸면 해당 힌트를 닫고 다음 요청부터 적용하도록 한다. 기존 상세/요약 전환은 현재 선택된 증명에만 적용한다.

## 3. 최소 변경 구조

```mermaid
flowchart TD
    A[일반 플레이 G 요청] --> B[기존 problems / hintGrid]
    B --> C[기존 nextTeachingStep]
    C --> D{설정 ON 및 지원하는 forcing Step?}
    D -->|아니오| Z[원본 Hint]
    D -->|예| E[순수 증명 간소화]
    E --> F[원본/수정 trace 독립 재생]
    F -->|검증 통과 및 더 짧음| G[동일 효과 Step 재구성]
    F -->|실패 / 상한 / 개선 없음| Z
    G --> H[기존 kind next / Scene]
    Z --> H
    H --> I[기존 Worker 응답 및 stale guard]
    I --> J[기존 상세/요약/타임라인]
    J --> K[기존 applyHintStep / Undo]
```

| 파일 | 필요한 수정 |
| --- | --- |
| js/core/logic/forcing.js | 기존 Chain/Net Step 생성 로직을 공통 생성 함수로 추출하는 최소 변경(필요할 경우). 알고리즘과 반환 데이터 동등성 유지 |
| js/core/logic/forcing-proof.js (신규 제안) | proof 형식/재생 검증 및 간소화 순수 함수 |
| js/core/hint.js | findNextStep에 선택적 옵션, 기존 found 확보 후 한 번만 간소화 |
| js/workers/tasks.js | nextStep task 옵션 전달, H는 불변 |
| js/app/generate-client.js | requestHint 옵션·스냅샷 복사 및 fallback OFF |
| js/app/settings.js | Settings와 정규화에 boolean |
| js/ui/dialogs.js | 기존 toggle/fieldRow로 설정 |
| js/ui/game.js | G 옵션 전달 및 기존 요청 무효화 재사용 |
| js/main.js | 설정 변경 시 관련 힌트 무효화 연결 |
| js/ui/hint-timeline.js | 툴팁 표시·측정·위치 계산 및 lifecycle |
| css/game.css | 툴팁 폭/긴 문자열 줄바꿈 |
| tests/unit / tests/browser | 실제 제품 경로 회귀 테스트 |
| docs/SOLVING_TECHNIQUES.md | 기존 해법과 설명 최적화의 구분 명시 |

모듈 수는 제안이다. forcing.js의 Step factory 공유 시 순환 import를 피한다. 예를 들어 forcing-proof.js가 forcing.js의 factory를 호출하고 forcing.js는 forcing-proof.js를 import하지 않는다. 또는 작은 factory를 기존 forcing.js 내부에 유지하고 hint 계층에서 간소화 후 factory를 호출한다. 전체 그래프·추론 클래스·새 프레임워크는 필요하지 않다.

`js/core/hint-explanation.js`, `js/core/game.js`, `js/ui/hint-overlay.js`, `js/core/logic/extended.js`는 초기 구현에서 수정하지 않는 것을 원칙으로 한다. 필요한 변경이 검증에서 발견되면 원인 및 최소 수정 범위를 먼저 기록한다. 새로운 Step ID나 가짜 해법 점수는 도입하지 않는다.

## 4. 증명 계약과 순수 검증기

현재 forcing.js의 데이터 형식을 그대로 사용한다.

- ForcingTrace: placements: Mark[], units: (number|null)[]. 배열은 길이가 같고 첫 units[0]은 null(가정).
- ForcingProof: 위 trace + contradiction ({cell} 또는 {unit,digit}).
- NetProof: 위 trace + contradiction 또는 split:{unit,branches:[ForcingProof,ForcingProof]}.
- Mark는 [0기준 칸, 1기준 숫자]. 단위 번호는 기존 UNITS의 인덱스다.
- 기존 Step은 technique forcing-chain/forcing-net, placements 빈 배열, eliminations 정확히 한 후보, 제거 후보와 최초 가정 동일.
- units[i]가 null이면 i>0에서는 naked single, 그 외에는 hidden single의 근거 단위다.

제안 API: `validateForcingProof(grid, step): boolean`, `simplifyForcingStep(grid, step, options?): Step`. 진단용 삭제 수/시도 횟수는 테스트·벤치마크에서만 필요하며 제품 Hint 스키마에 저장하지 않는다. 내부 함수명이 달라도 계약을 충족하면 된다.

### 4.1 입력 경계

grid.values/cands 길이 81, 정수 범위 각각 0..9 및 0..511. 확정 칸 후보 0, 빈칸 후보 nonzero, 확정 숫자 단위 충돌 없음, 활성 후보와 확정 이웃 충돌 없음, 각 단위의 미배치 숫자에 적어도 하나의 후보 위치 존재.

사용자가 이미 지운 후보는 다시 생성하지 않는다. createGrid를 호출해 적법한 후보의 상한을 검사하는 것은 가능하지만 기존 후보 마스크를 그 결과로 대체하면 안 된다.

proof 형식은 정확히 하나의 forcing 또는 forcingNet만 허용한다. technique와 맞지 않는 필드, 정의되지 않은/잘못된 unit, 추가 split, 빈 배열, 배열 길이 불일치, 가정/효과 불일치, 범위 밖 값, 모순 유형이 둘 다 들어간 객체 등은 원본 반환 대상이다. validator는 불신 가능한 데이터를 받는 테스트에서도 예외 전파 대신 false를 반환하도록 한다. original 자체가 유효하지 않은 경우 조용히 수정한 것처럼 취급하지 않는다. 연구/테스트에서 실패를 기록하고 기존 힌트 정책은 변경하지 않는다.

현재 trace의 상한은 MAX_SINGLES=16, NET_SINGLES=36이므로 가정 포함 각각 최대 17, 37 배치다. Net의 공통 prefix와 두 branch 합계는 최대 111. 최신 코드에서 이 상한이 변경되면 상한 정책을 재검토하고 테스트한다. 제품 간소화기는 현재 지원 길이를 초과한 proof를 처리하지 않고 원본 반환한다.

### 4.2 재생 검증의 구체적인 조건

원본 snapshot을 절대 변경하지 않고 복제해서 재생한다. 최초 가정도 현재 활성 후보인지 확인한다. 이전 배치에서 제거된 후보를 복원하거나 다른 가정을 섞지 않는다.

각 i>0 배치 직전:
1. 칸이 빈칸이고 해당 후보가 현재 활성 상태이며 확정된 이웃과 충돌하지 않는다.
2. naked single이면 해당 칸의 후보 마스크가 정확히 bit(d).
3. hidden single이면 지정 단위에 칸이 포함되고, d가 아직 확정되어 있지 않으며 해당 칸 외에는 d 후보가 없다.
4. 현재 가상 판에 이미 모순이 발생했다면 이후 배치를 유효한 설명으로 계속 실행하지 않는다. 기존 proof에서 최초 모순 이후 기록이 발견되면 그 증명은 이 최적화의 지원 범위에서 제외한다. 연구 validator는 매 배치 직전 모든 모순을 검사하지 않았으므로 제품에서는 이 차이를 의도적으로 강화하고 44개를 재검증한다.

각 배치 후 해당 칸의 후보를 0으로 하고 같은 단위의 이웃 후보에서 그 숫자를 지운다. 기존 placeDigit의 가정/전제를 확인한 뒤 호출하거나 간결한 독립 put을 사용한다. 기존 trace() 탐색기를 다시 실행하여 검증하는 방식은 금지한다. 기존 순서로 다른 싱글을 찾는 행위와 지정된 싱글이 성립하는지 검증하는 행위는 다르다.

끝의 contradiction은 원래와 정확히 동일한 객체(대상 칸 또는 단위+숫자)여야 한다. 빈칸의 후보 0 또는 특정 단위 내 확정/후보 위치 0으로 실제 성립해야 한다. 최초로 발견하는 모순의 검색 순서가 다르다는 이유만으로 모순을 새 위치로 바꾸지 않는다.

### 4.3 분기 있는 Net

공통 prefix를 먼저 재생하고, 아직 모순되지 않은 상태에서 정확히 원래 두 갈래가 모든 가능한 경우를 포괄하는지 검사한다.

- unit=null이면 동일한 빈칸의 정확히 두 후보를 서로 다른 branch의 첫 가정으로 사용한다.
- unit 번호가 있으면 해당 단위에서 아직 확정되지 않은 동일한 숫자의 정확히 두 후보 위치를 사용한다.
- 두 branch가 서로 다르며 전체 가능한 집합과 정확히 동일해야 한다.
- branch별로 공통 prefix 상태를 독립 복제한다. branch A의 배치가 B의 근거로 유입되면 안 된다.
- 각 branch의 첫 가정, 원래 모순, 순서 보존. 하나라도 재생 실패하면 후보 삭제 시도 전체를 거부한다.

중간 배치를 삭제한 결과 분기의 후보가 3개가 되었다면, 두 기존 분기가 각각 모순을 일으키더라도 제거를 승인할 수 없다. 이 조건이 특히 중요하다.

## 5. 간소화 알고리즘 및 자원 제한

연구의 44개 비교에서 확인한 결정론적 역순 삭제 + 재생 방식을 우선 사용한다. 새 의존성 DAG나 백트래킹 최적화는 실측 병목이 확인된 후 별도 검토한다.

```text
simplify(grid, original):
    지원 형식이 아니거나 원본 검증 실패 → original
    workProof = proof 복제 (원본 참조 변경 금지)
    attempts = 0
    repeat:
        changed = false
        traces = [공통 trace, branch1, branch2] 또는 [trace]
        뒤쪽 trace부터, 각 trace의 마지막 배치부터 index 1까지:
            예산 확인
            placements[i] 및 units[i]를 함께 제거한 후보 proof 생성
            후보 proof를 전체 재생 (분기·모순 포함)
            통과: workProof 채택, changed = true
            실패: 후보 proof 폐기
        변경 없으면 종료
    동일 효과 및 원래 가정·분기·모순·순서 보존 검사
    최종 proof 재검증
    삭제가 있었다면 기존 factory로 Step 재구성
    실패 / 미지원 / 상한 도달 → original
    그 외 최종 Step
```

삭제만 허용한다. 싱글을 재정렬하거나 다른 단위로 바꾸거나 새로운 싱글을 탐색하지 않는다. 가정(index 0)은 모든 trace에서 삭제 금지. 배열 splice의 인덱스와 trace를 매번 현재 채택된 proof 기준으로 처리한다. 한 번에 여러 삭제를 추측하지 않는다. 반복 pass는 이전 실패가 나중에 성공할 수도 있는 경우를 다루기 위한 것이며 전역 최소 부분집합을 보장하지 않는다.

### 5.1 예산

- 한 G 요청당 최대 1회 호출.
- 원래 연구와 동일하게 삭제 검증 시도 최대 256회.
- 원본 및 최종 검증은 별도 필수 검사로 예약. 최대 배치 수와 분기 수를 제한하므로 모든 replay 비용의 상한이 존재한다.
- 전체 replay 배치 시도 횟수도 계측하여 초기 제안 30,000 이하로 제한(256×111 + 원본/최종 검증의 보수적 상한 이내). 후보 배열 clone, Grid 검사, 단위 검사 및 모순 검사도 측정한다. 이 수치는 CPU 명령 수나 ms가 아니다.
- 상한에 도달한 경우 검증되지 않은 부분 결과는 절대 노출하지 않는다. 초기 제품 정책은 원본 반환이다(연구 구현은 마지막 검증 성공 결과를 반환할 수 있었으므로 차이를 테스트).
- 예외, 잘못된 proof, 검증 결과 불일치 시 원본 반환. 의도하지 않은 오류를 정상 개선으로 집계하지 않는다.
- Date.now/Math.random/DOM을 코어에 넣지 않는다. 시간은 외부 벤치마크에서 측정한다. Worker가 없는 경우 최적화 비활성화.
- 수치의 초기값은 실험용 결정론적 제한이다. 기준 44개에서 정책의 강화가 결과에 영향을 주면 실제 변경값을 보고한다. 결과를 맞추려고 검증을 약화하지 않는다.

### 5.2 Step 재구성

현재 forcingChain의 makeStep과 netStep(proof)을 확인하고, 동일한 생성 규칙으로 proof, cells, digits, visual을 다시 생성한다. 기존 설명 문자열/detail 정책은 보존한다.

- Chain: 유지된 placements에 해당하는 cells/digits, pivot, 원래 모순 칸 또는 단위, 가정 이후의 onCands.
- Net: 현재 netStep의 규칙 그대로. split이면 공통 trace의 가정 이후 및 두 branch의 첫 가정을 요약 표시하고, 비분기면 가정 이후 전체. 상세 branch 표시에는 실제 proof를 사용한다.
- makeStep에서 제거 대상에 off 역할을 부여하는 기존 동작 재사용.
- 기존 proof를 얕게 덮어쓰기만 해서 삭제된 근거가 visual/cells/digits에 남는 것을 금지한다.
- 효과는 placements=[] 및 eliminations=[[원래 c,원래 d]] 그대로. technique 불변. 제거 대상을 정답 배열과 맞추기 위해 고치는 일 금지.
- 원본 proof와 Step, Grid의 변형 여부를 deep equality 및 freeze 기반 테스트로 확인한다.
- 간소화한 Step에서 실제 설명 생성기가 사용하는 모든 필드가 일치해야 한다. 문자열 및 강조를 별도 임시 축약기에서 만들지 않는다.

## 6. 실제 힌트 요청 및 설정 통합

기존 흐름: UI hintForward(type) → requestHint(type,targetGame) → workers/tasks.js nextStep → findNextStep → problems/hintGrid/nextTeachingStep → kind next + Scene. 이 경로에서 기존 결과 확보 직후만 최적화한다.

권장 계약:
- Settings.simplifyForcingHints (boolean), default false, normalizeSettings는 raw 값이 정확히 true인 경우만 true.
- HintOptions: { simplifyForcingHints?: boolean }. 옵션 없으면 기존 결과와 완전 동일.
- findNextStep(game, options?) 내부에서 found.step이 대상일 때만 순수 함수 호출.
- requestHint(kind,game,options?)의 nextStep에만 옵션 전달. hint task 및 findHint의 기존 시그니처와 결과 불변. 모든 퍼즐/연습/퀴즈 task에 옵션 추가 금지.
- pickHintGame의 puzzle/solution/board/notes는 요청 생성 시 .slice()로 복사. request()가 workerStartup을 await하기 전에 스냅샷 확보. 기존 해결 정답 데이터는 problems()에만 쓰며 간소화기에는 Grid만 넘긴다.
- Worker 미지원, start 실패, onerror failAll, postMessage 동기 예외 시 nextStep fallback에서는 옵션 OFF. pending Map 누수와 Promise 미완료를 방지한다. OFF 기존 요청의 오류 정책을 불필요하게 변경하지 않는다. Worker가 특정 오류를 응답한 경우 최적화 내부의 실패는 원래 Step으로 처리하도록 순수 함수 경계에서 차단한다. 기존 풀이 자체의 실패와 혼동하지 않는다.
- Worker를 중단하여 퍼즐 생성/연습 요청을 함께 취소하는 정책은 이번 범위 밖.

### 6.1 UI stale guard

현재 game.js hintForward에는 hintTicket, 대상 게임 비교, board/notes 문자열 비교, paused/finished/editing 검사가 있다. 이를 제거하지 않는다.

- 실제 설정 ON/OFF 값은 요청마다 고정한다. 설정 변경 시 기존 clearHint/cancelHintRequest 경로로 힌트와 pending UI를 무효화한다. OFF→ON→OFF도 이전 ticket을 재사용하지 않는다.
- main.js mountSettings onChange에서 이전 값과 새 값이 다를 때만 명시적으로 게임에 알린다. 기존 refresh() 호출과 충돌하지 않게 한다. 작은 API(예: invalidateHint()) 추가 가능. 다른 설정 변경까지 힌트를 무조건 닫지 않는다.
- 선택 상태 복원, overlay clear, 로딩 문구, focus/aria는 기존 clearHint의 정책을 보존한다. 늦은 응답은 새 힌트 또는 새 로딩 표시를 덮지 않는다.
- 일반 플레이 및 직접 입력 퍼즐만 옵션을 활성화한다. 기존 practiceProgress 분기는 변경하지 않고, exercise/guide 등 학습 상태도 명시적으로 차단한다. 최신 코드에 학습 구분자가 더 있다면 동일 계약 적용.
- 설정 저장/백업/복구는 기존 normalizeSettings 경로 재사용. 저장 버전 변경 불필요. 문자열 "true"나 숫자 1을 ON으로 해석하지 않는다.
- 기존 힌트 횟수, history, 통계 및 applyHintStep 경로에 최적화 전용 추가 기록 금지.

### 6.2 미리보기 정책

일반 게임의 G는 기존 hintFrames → explainStepForDetail → hintGroups → timeline.render → overlay.draw를 그대로 사용한다. 새 Step 데이터에 맞춰 frameCounts, groups, scene 번호가 자연스럽게 다시 계산되어야 한다.

개발용 hint-preview.html은 기존 지정 해법 연습 scene을 보여 주는 도구다. 일반 제품 설정을 강제로 적용하지 않는다. 검증 시 동일 fixture 원본/간소화 proof를 공급하는 테스트 어댑터를 사용하거나 개발 미리보기 전용 명시적인 테스트 진입점을 별도로 제공한다. 이번 배포에 미리보기 비교 UI 추가는 필수가 아니다.

사용자가 상세→요약→상세로 바꾸면 현재 proof를 그대로 사용하여 기존 이동 규칙을 따른다. 요약 모드는 증명 자체의 간소화와 독립이며, 분기와 필수 근거는 상세 모드에 모두 남는다. 마지막 장면에 도달하기 전 적용 금지. 적용 전 가상 배치가 실제 game.board/game.notes/history에 기록되면 안 된다.

## 7. 모바일 타임라인 툴팁 수정 설계 (별도 첫 커밋)

### 7.1 확인한 원인과 증거

현재 js/ui/hint-timeline.js showTip(frame,x)는 내용을 설정한 뒤 tip.offsetWidth를 읽고, 마지막에 element.classList.add("is-tip")를 실행한다. css/game.css .timeline-tip 기본값은 display:none이며 .hint-timeline.is-tip .timeline-tip에서 display:grid가 된다.

따라서 처음 표시할 때 또는 그룹 갱신으로 hideTip 후 다시 표시할 때 폭이 0으로 읽힐 수 있다. 이때 half=0으로 계산되어 오른쪽 끝 x에 중심을 배치하고, translateX(-50%)로 실제 표시된 폭 절반이 화면을 벗어난다. 정적 코드에서 확인한 직접 원인 후보다. 실제 브라우저 보고서는 아래 overflow 요소가 #hint-timeline-tip임을 확인했다. 수정의 인과관계는 Codex가 회귀 테스트로 확인해야 한다.

| 390px 화면 | 기존 proof scrollWidth | 축소 proof scrollWidth |
| --- | ---: | ---: |
| top95-7:22 | 418 | 417 |
| hardest-2:6 | 404 | 397 |
| Easter Monster:4 | 449 | 448 |

원본에도 발생하므로 간소화와 독립적인 UI 버그다.

### 7.2 위치 계산 계약

기존 tooltip DOM, role=tooltip, aria-describedby, 디자인, pointer-events:none은 유지한다. 화면 밖을 숨기기 위해 body overflow-x:hidden을 추가하는 편법은 금지한다.

1. 툴팁 내용 갱신. 숨겨진 타임라인 또는 폭 0인 타임라인에서는 표시하지 않는다.
2. is-tip을 추가해 display:grid 상태로 바꾼 뒤 너비를 측정한다. 같은 동기 호출 내에서 수행해 잘못된 중간 위치가 화면에 그려지지 않도록 한다.
3. 실제 표시 가능한 폭은 타임라인 padding box와 viewport의 교집합으로 제한한다. 현재 CSS에서 가로 border/padding은 없지만 좌표계 혼용을 피한다. viewport 폭은 document.documentElement.clientWidth를 기준으로 한다(스크롤바 포함 innerWidth만으로 판단하지 않음).
4. tooltip에는 기존 max-width:100% 및 border-box를 유지하고, 긴 제목/설명/연속 문자열을 줄바꿈할 수 있도록 min-width:0과 overflow-wrap:anywhere를 검토한다. 타임라인 일부가 viewport 밖이면 교집합의 실제 폭으로 max-width를 제한한 뒤 다시 측정한다. 가용폭이 0 또는 내용 표시가 불가능할 정도로 좁다면 숨긴다.
5. tooltip 중심을 허용 구간 안으로 clamp. tip의 실제 border-box 폭을 사용한다. 타임라인의 왼쪽 padding edge를 기준으로 좌표를 환산한다. x는 기존 frameAt/xOf에서 사용하던 상대 좌표다.
6. 최종 좌표를 left에 적용. 경계에서 1px 이내로 맞춘다. 개발 테스트에서 rect와 scrollWidth를 모두 검사한다.

개념식(실제 좌표 기준으로 구현):
- L=max(timelineLeft, viewportLeft), R=min(timelineRight, viewportRight)
- w=표시 후 측정된 tip.width (w≤R-L)
- center=clamp(pointerOrFrameCenter, L+w/2, R-w/2)
- tip.style.left=(center - containingBlockLeft)+"px"

CSS에서 이미 max-width가 적용되더라도 긴 grid 자식의 intrinsic min-width로 내부가 넘칠 수 있으므로 실제 tip 내부 rect도 검사한다. 불필요하게 복잡한 fixed overlay/portal이나 신규 전역 UI 상태는 만들지 않는다.

### 7.3 상태 및 입력

- pointer hover/move/down/drag, touch pointer up/cancel, pointerleave, blur의 기존 동작 유지.
- Home/End, ArrowLeft/Right, ArrowUp/Down, PageUp/Down에서 원래 frame 선택 및 e.preventDefault/stopPropagation 보존.
- 내용이 길어지는 다른 그룹으로 옮길 때마다 최신 폭을 측정.
- 새 groups, detail 변경, 타임라인 숨김, 힌트 닫기, 화면 전환에서는 툴팁을 숨긴다. 키보드 focus-visible로 재표시할 때 현재 geometry로 다시 계산.
- resize / dock 이동 / 방향 전환 시 현재 열린 tooltip을 숨기거나 새 geometry로 계산. 기존 게임 resize/layout 경로를 먼저 재사용. 추가 listener가 필요하면 단일 mount에 한 번 등록하고 수명에 맞춰 제거하며, 매 render마다 listener 생성 금지.
- pointer capture가 예기치 않게 해제되는 경우 dragging 및 tip이 고착되지 않는지 확인. 필요할 때만 lostpointercapture 정리 추가.
- 기존 slider ARIA의 min/max/now/text, tabIndex/inert, 타임라인 높이 및 버튼 정렬 보존.

## 8. H(다음 숫자) 확장 계약 — 후속 단계, 이번 구현 제외

H의 findHint는 최대 400 Step 탐색, relevantSteps 필터 및 buildScenes를 사용한다. relevantSteps는 forcing/forcingNet/Sk Loop가 포함될 때 이전 단계를 보수적으로 유지한다. G에 사용한 간소화를 nextTeachingStep 자체에 삽입하면 생성·학습·H 모두 바뀔 수 있으므로 금지한다.

향후 H에 도입할 때는 기존 hint가 완전히 확보된 후 유지된 Scene의 직전 후보 상태에서만 순수 최적화를 수행한다. 원래 Step 효과 집합 및 순서를 변경하지 않으며, 실제 시작 Grid부터 Scene을 재생한 결과와 비교해야 한다. H 전체 요청에 합산 예산을 따로 둔다. H에서 notes=0인 칸에 대한 앞선 후보 제거 보존 여부는 기존 place(...,{erase})의 정책과 별개로 검증한다. 그 동작을 바꾸려면 독립 설계·테스트가 필요하다. 단순히 이번 G 기능을 켠 설정으로 H가 자동 최적화되는 일은 없어야 한다.

## 9. 테스트 계획과 합격 기준

### 9.1 순수 코어

기존 44개 fixture의 값, 후보, Step, 원본 효과를 그대로 사용해 실제 제품 API로 검증한다. 연구 구현의 PASS만으로 대체하지 않는다. 성공 조건:

- 44개 전부 원본 효과 및 정확한 최초 가정·분기·모순 보존, 순서가 원래 trace의 부분수열.
- 원본/수정 proof의 독립 재생 100%, 정답을 제공하지 않는 검증기.
- 기존 41개 개선/1224장면을 재현하는 것을 목표로 한다. 강화한 검증 또는 상한으로 차이가 날 경우 각 사례와 원인을 기록. 기존 수치 재현을 위해 안전 조건 삭제 금지.
- 원본 및 Grid deep equality, frozen input, 재호출 결정론, 비대상은 원본 identity.
- 검증 실패, 0/작은 예산, 지원 상한 초과, 잘못된 데이터에서 안전 fallback.
- 처음부터 모순된 Grid, 중복 확정, 후보 mask 0/범위 밖, 미배치 숫자의 후보 위치 0.
- 가짜 제거, 가짜 모순, 잘못된 naked/hidden single, units 누락, branch 하나 누락/중복/다른 숫자·다른 칸, exhaustive split이 삭제 후 성립하지 않는 반례, branch 간 상태 오염, 이미 발생한 모순 이후의 배치, 잘못된 형식.
- 원래 proof와 같은 결과를 반환한다는 이유만으로 원시 근거 검증을 건너뛰지 않는다.

### 9.2 제품 회귀

- 옵션 생략 및 OFF에서 findNextStep/findHint/nextTeachingStep 및 기존 fixture의 반환 객체/설명 JSON 완전 동일(성능 시간 등 비결정적 측정값 제외).
- ON에서도 일반 Step, mistake, notes, reveal, 완료, H, 연습/가이드/퀴즈 결과 동일.
- 실제 기존 findNextStep→최적화→설명 생성→applyHintStep. 기존 효과, notes=0/부분 메모/전체 메모, autoClear 설정 ON/OFF, Undo/Redo 및 history 1개.
- hint count, 통계, 저장/복원, 설정 migration 및 backup/restore.
- Worker 실제 native ESM 요청, 단일 HTML Blob Worker 및 PWA 배포. 옵션 전달, Worker OFF fallback 및 pending cleanup. 늦은 결과, 설정 변경 중 요청, ON→OFF→ON, 보드/메모 변경, 새 게임, pause/close.
- 기존 생성기/난이도/시드/도감/해법 순서·점수의 회귀 0. 기존 테스트를 모두 유지한다.

### 9.3 실제 브라우저

기존 tests/browser/build.test.mjs 및 pages.test.mjs의 실행 체계에 맞춰 Node Playwright 테스트를 추가한다. 임시 인라인 어댑터 테스트는 보조 자료로만 유지한다. native browser ESM 및 실제 빌드를 실행한다.

원본/간소화 × Chain/Net 비분기/Net 분기 × 기존 테스트의 세 화면 크기(추가로 390×844 포함) × 라이트/다크 중 필요한 조합. 실제 키보드, 마우스, 터치 입력을 사용한다.

- 표시 장면 수, 텍스트, 후보 위치·role, 격자 오차 1px 이내.
- 상세·요약·결과만·근거와 결과, 처음/마지막/중간 장면, 타임라인 aria, 적용 잠금, skip, focus.
- 모든 조작 중 실제 게임 상태 불변. 적용/Undo/Redo 후 두 버전 완전 동일.
- tooltip 첫 표시를 특히 검사: 닫힌 상태에서 End, 처음 hover, 다른 긴 그룹 이동, Home/End 반복, blur 후 다시 표시, resize/dock 전환, touch release.
- tooltip이 보이는 모든 프레임에서 documentElement.scrollWidth ≤ viewport + 1, tip/자식 rect가 가용 구간 이내. tip이 숨겨진 상태에서도 가로 넘침 없음.
- 원본/간소화 3개 사례에서 위 390px 실패를 수정 전 재현하고 수정 후 390px(허용오차 1px) 이내 확인.
- 320px 등 좁은 화면과 긴 문자열, dense timeline, 6장면 미만의 숨김, 포커스 이동. 기존 버튼 중심 1px 규칙 및 디자인 테스트 통과.
- 테스트가 이미 존재하는 다른 버그로 실패하면 원인과 범위를 보고하고 테스트를 꺼서 통과시키지 않는다.

### 9.4 성능과 확대 검증

기준 44개는 개발 표본이다. v1.2의 200개 이상 코퍼스 확대 및 별도 홀드아웃은 정식 채택 판단의 후속 검증으로 남긴다. 제품 기본 OFF 베타를 위한 최소 기준으로 기존 표본 전부 재검증, 독립 퍼즐 계열의 추가 forcing 사례 확보 및 실패 없는 결과를 요구한다. 목표 표본 30개 이상의 별도 힌트(가능하면 200개 퍼즐에서 수집), 표본 부족 시 해당 기준 미검증으로 기록.

동일 장치에서 충분히 워밍업하고 원본과 ON을 반복하여 기존 탐색, 간소화, 렌더링, 전체 요청의 p50/p95/최대, 상한 도달률을 기록. 초기 허용 기준: 기존 적격 힌트의 전체 지연 p95에 대해 추가 15% 이내 또는 사전에 정한 절대 허용 지연(초기 제안 30ms), 최적화 단독 p95와 절대값도 함께 기록. 기준의 OR 정책으로 큰 절대 지연을 숨기지 않도록 두 수치 및 저사양 기기 상태를 보고한다. OFF에서 비용/동작 회귀가 없어야 한다. 초과하면 예산/범위를 축소하거나 베타 노출을 보류한다.

설명 부담은 실제 full 장면/가상 배치/고유 및 최대 동시 표시 후보/분기/선수 지식으로 비교. 상세 장면 25% 이상 감소 사례와 전체 감소율을 기록한다. 원래 proof보다 더 많은 가상 배치/분기/선수 지식을 도입하지 않는다. 사용자 이해도는 별도 참여 평가 없이는 개선되었다고 단정하지 않는다. 요약 장면이 같다는 이유로 기능을 실패로 판단하지도 않는다.

## 10. 구현 순서 및 PR 분리

### A. 모바일 결함 수정

1. 최신 main에서 독립적인 브랜치 생성(예: fix/hint-timeline-tooltip).
2. 기존 실패 재현 테스트 추가 → 최소 JS/CSS 수정 → 모든 UI 테스트.
3. 원래/간소화 연구 fixture를 이용한 증거 확보.
4. 별도 PR 권장. 제품 기능의 성공 여부와 무관하게 머지할 가치가 있다.

### B. 증명 간소화 코어

1. 최신 main(또는 A가 적용된 기준)에서 feat/forcing-proof-simplification 브랜치.
2. 기존 Step 생성 방식의 정확한 baseline 동등성 검증.
3. 순수 verifier → 탐욕 삭제 → final verify → factory 재구성.
4. 44개 및 위조 테스트, 작업량, 원본 불변 검증.
5. 연구 데이터와 실제 제품 모듈의 차이를 문서화.

### C. G 통합 및 옵션

1. 옵션·Worker·stale guard 계약 구현.
2. G의 실제 UI에서 ON/OFF, 학습 제외, 미리보기, 적용 검증.
3. 설정 toggle은 코어 및 회귀 검증 후 노출. 기본값 OFF.
4. 정상 브라우저/빌드 환경에서 실패 없이 검증하고 AGENTS.md의 PR 기준을 따른다.

### D. 완료 보고

실행한 명령과 실제 결과, 기준 및 최종 커밋, 실패/미수행 테스트, 44개 및 추가 표본의 변화량, 기존 기능 회귀, 구현 파일 목록을 보고한다. 결과가 충분하지 않으면 제품 통합 보류로 표시한다. 설정 UI까지 작성했다고 기능 완료로 간주하지 않는다.

```bash
npm ci
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run test:browser
npm run build
npm run build:pages
```

실제 최신 package.json/CI 명령을 우선한다. 네트워크 제한으로 설치/브라우저 실행을 못했다면 그 검사를 PASS로 쓰지 말고 가능한 범위와 재현 명령을 제시한다. 기존 연구 파일이 lint/format 대상에 포함될 때도 allowlist 확장 또는 검사 제거를 하지 않는다. 제품 브랜치에 필요한 정리만 한다.

## 11. 최종 완료 체크리스트

- [ ] 실제 최신 main과 기준 연구 코드 차이 확인.
- [ ] 모바일 overflow 원인 재현 및 수정 후 모든 입력/해상도 검증.
- [ ] 증명 검증기: 정확한 가정·싱글·분기·모순 및 잘못된 상태 거부.
- [ ] 간소화: 원본 불변·동일 효과·결정론·작업량 상한·fallback.
- [ ] 실제 기존 factory/렌더러의 44개 재현, 추가 홀드아웃.
- [ ] G에만 기본 OFF 적용, H 및 학습 모드 불변.
- [ ] Worker와 설정/스냅샷/stale guard 통과.
- [ ] 실제 미리보기·타임라인·적용·Undo/Redo·저장 회귀 0.
- [ ] 기존 생성·시드·난이도·해법 목록 회귀 0.
- [ ] 전체 CI, 배포/오프라인, 접근성, 디자인 규칙 검증.
- [ ] 정량적 설명 부담 및 지연 결과 보고, 미검증 사항 공개.

**최종 원칙:** 계산할 때 필요한 탐색 기록을 모두 사용자에게 설명할 필요는 없다. 정확한 결론과 그 결론을 성립시키는 전제를 모두 유지한 상태에서 불필요한 논리만 삭제한다. 복잡한 기능을 추가하는 것 자체가 목적이 아니다.

본 문서는 실제 ZIP의 forcing.js, hint.js, step.js, Worker, settings, UI 요청 및 타임라인/CSS와 선행 실험 보고서를 검토하여 작성한 구현 설계다. 이 작업에서는 제품 코드를 수정하거나 신규 테스트를 실행하지 않았다. 위 신규 API, 강화된 verifier, 예산 및 수정 알고리즘은 구현·검증 전 제안이다. 새로운 개발 브랜치/PR도 생성하지 않았다.
