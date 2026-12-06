# Proof Simplification v1.2 — 최종 제품 구현 계약

> 판정: **설계 검토 완료 / 구현 착수 가능 / 사용자 승인 대기.**
> 이 문서는 증명 간소화 제품 통합의 단일 구현 기준이다. 이전 제품 통합 v1.0 및 v1.1 감사의 구현 계약을 대체한다. 이전 문서는 연구 이력으로만 참조한다. 제품의 실제 성공 및 사용자 이해도는 구현 후 검증해야 한다.
> 저장소: armydoyun/sudoku. 연구 브랜치: docs/inference-engine-beta. 제품 코드 수정, 구현 브랜치 생성, PR은 사용자가 별도로 승인한 이후에만 수행한다.

## 0. 작업 범위 및 우선순위

Codex는 승인받은 후 최신 main과 AGENTS.md, 실제 디자인/해법 문서, package.json/CI를 먼저 확인한다. 기준 연구 브랜치 전체를 main으로 병합하지 말고 필요한 코드·fixture·문서만 가져온다. 제품은 기존 순수 JS ES Module, 오프라인 단일 HTML, Blob Worker, PWA 구조를 유지한다. 외부 런타임 라이브러리, Node API, 대형 프레임워크, 연구용 어댑터를 제품에 추가하지 않는다.

두 작업을 독립적으로 시행한다.
- A: 모바일 힌트 타임라인 툴팁 결함 수정(설정 무관).
- B: 일반 플레이의 다음 한 수(G)에 기존 Forcing Chain / Net 설명 간소화를 기본 OFF 베타로 통합.

범위 밖: H(다음 숫자), 생성기, 난이도/점수/시드, 해법 순서/목록, 학습 해법 변경, 관계 그래프·ALS 통합, 해법 간 영구 추론 저장소, 새 설명 UI, 모든 힌트의 큐 스케줄러. 사용자 최초 아이디어인 해법 간 단서 공유의 완성이라고 부르지 않는다.

### 0.1 증거 및 참고 코드

- [최종 설계 감사](PROOF_SIMPLIFICATION_FINAL_AUDIT.md): 88개 증명/2770개 상세 장면의 근거 검사, 246쌍 부분 메모 적용, 형식 반례, 툴팁 12개 격리 비교.
- [v1.1 감사](PROOF_SIMPLIFICATION_DESIGN_REVIEW_V1_1.md): main 핵심 13개 파일 blob 일치, 강화 replay 비트마스크 실험.
- [PO-B 검증](PROOF_OPTIMIZER_PO_B_RESULTS.md): 44개 개발 사례, 41개 간소화, 1546→1224장면, 1395→1073 가상 배치. 기존 결과보다 쉽게 이해한다는 사람 대상 증거는 아직 없다.
- [미리보기 검증](PROOF_OPTIMIZER_PREVIEW_VALIDATION.md): 실제 모듈의 인라인 Chromium 24구성, 상세 장면 580개, 적용/Undo/Redo 12개. native URL/Worker/배포 E2E 아님.
- [기준 fixture](../tools/experiments/proof-optimizer-fixtures.json), [연구용 replay](../tools/experiments/proof-optimizer-metrics.mjs), [연구용 prune](../tools/experiments/proof-optimizer-prune.mjs), [연구 테스트](../tools/experiments/proof-optimizer-po-b.test.mjs), [미리보기 데이터 검사](../tools/experiments/proof-optimizer-preview-data.mjs).
- [v1.2 Proof Optimizer 연구 설계](INFERENCE_ENGINE_BETA_DESIGN_V1_2.md): 더 큰 관계 공유 연구의 별도 계획. 이번 작업의 구현 지시가 아니다.

이번 최종 감사에서도 코드 원본을 수정하지 않았다. 임시 실험은 로컬 Node/인라인 Chromium에서 수행했고, 아래 제품 API와 통합 방식은 아직 구현되지 않았다.

## 1. 기능 계약

| 입력/상태 | 동작 |
| --- | --- |
| 일반 플레이 및 사용자 입력 퍼즐 G, Beta ON, 대상 forcing Step | 기존 Step 확보 후 간소화 시도 |
| 일반 코스 퍼즐(지정 해법 학습 제외) | 일반 플레이와 동일 |
| 옵션 OFF/생략 | 기존 경로, 간소화기/검증기 호출 0회 |
| H, 해법 연습, guide, exercise, practice, 퀴즈 | 기존 동작 유지 |
| 다른 해법, mistake/notes/reveal/null | 기존 결과 그대로 |
| Worker 인프라 불가/실패, Beta 작업 이미 1개 실행 대기 | 기존 힌트, 추가 최적화 OFF |
| 유효한 원본, 더 줄일 수 없음/예산 소진 | 원본 Step identity |
| 유효한 원본, 수정 증명 오류 | 원본 Step identity, 실패 진단 |
| 지원 형식인데 원본 자체가 잘못됨 | Beta 요청 오류, 적용 불가, 사용자에게 기존 힌트 실패 문구 |
| 향후 다른 형식 또는 길이 상한 초과 | 미지원으로 원본 반환, 검증 완료 주장 금지 |
| 프로그래밍 오류 | 기존 오류 경로, 진단 및 수정. 무조건 성공/fallback으로 삼키지 않음 |

중요: 원본 잘못됨과 미지원은 구분한다. 현재 forcing-chain/net ID의 현재 필드가 누락/중복/타입 불일치이면 malformed이며 단순 미지원으로 처리하지 않는다. 진짜 미지원 버전이나 허용 길이 초과는 원본을 변경하지 않는다. 현재 스키마에 version 필드는 없으므로 버전 지원을 임의 추측하지 않는다. 원본 오류가 추가 표본에서 발생하면 베타를 노출하지 않고 원인 분석한다. OFF 기존 처리와 정답 공개 정책은 변경하지 않는다.

설정: Settings.simplifyForcingHints: boolean, 기본 false, normalizeSettings에서 raw 값이 정확히 true일 때만 true. 이름 **강제 추론 설명 간소화 (Beta)**. 설명: "다음 한 수에서 강제 추론의 결론에 필요하지 않은 중간 과정을 줄여요. 끄면 기존 설명을 볼 수 있어요." 자세히/요약은 기존 독립 설정이다. 원본 보기용 새 UI는 만들지 않는다.

논리적 의미: 삭제되는 가상 배치는 잘못된 논리가 아니라 같은 가정, 분기, 지정 모순 및 최종 효과를 증명하는 데 생략해도 되는 배치다. 사용자가 생략된 배치를 배워서는 안 된다는 의미가 아니다. '전역 최소 증명'이나 '가장 쉬운 증명'이라는 보장을 하지 않는다.

## 2. 최소 코드 구조

| 위치 | 계약 |
| --- | --- |
| js/core/logic/forcing.js | Chain/Net의 기존 Step 생성 규칙 공유가 필요한 경우 작은 factory 추출. trace/splits/탐색/선택 순서 불변 |
| js/core/logic/forcing-proof.js (신규 제안) | 순수 shape 검사, replay, 삭제·보존 검증 및 간소화 |
| js/core/hint.js | findNextStep(game, options?)에만 선택적 후처리 |
| js/workers/tasks.js | nextStep만 선택적 옵션 전달 |
| js/app/generate-client.js | 요청 스냅샷, Beta in-flight, 인프라 fallback OFF |
| js/app/settings.js, js/ui/dialogs.js | 기존 설정/컴포넌트 재사용 |
| js/ui/game.js, js/main.js | 옵션 전달, 설정 변경 및 표시/적용 상태 무효화 |
| js/ui/hint-timeline.js, css/game.css | 독립 툴팁 수정 |
| tests/unit, tests/browser, 관련 docs | 실제 제품 경로 테스트 및 설명 |

파일명은 설계 제안이며 실제 최신 구조에 맞게 최소 수정한다. 순환 import를 피한다. 예: forcing.js의 factory를 forcing-proof.js가 import하고 반대 방향은 금지. core의 js/core/hint-explanation.js, js/core/game.js, js/core/logic/extended.js, overlay는 원칙적으로 수정하지 않는다. 검증에서 필수 변경이 드러나면 범위를 설명하고 별도 회귀를 추가한다. 새 technique ID/등급/점수는 만들지 않는다.

## 3. 증명 형식·유효성·간소화 보존을 분리

세 검사 모두 필요하다. 논리적으로 유효한 새 증명이라고 해서 기존 증명을 삭제만 하는 이번 계약을 만족하는 것은 아니다.

### 3.1 입력 shape

Grid: values/cands는 길이 81의 밀집 Array, 정수 각각 0..9 및 0..511. 희소 배열, undefined, NaN, Infinity, 잘못된 타입 거부. 확정 칸 후보 0, 빈칸 후보 nonzero, 각 단위 중복 확정 없음. 모든 활성 후보는 확정 이웃과 충돌하지 않으며 각 단위 미배치 숫자의 후보 위치가 하나 이상이다. 이것은 전체 퍼즐의 해 존재/유일성 검사와 다르다. 현재 problems()의 기존 검사는 그대로 선행한다.

Step: technique이 forcing-chain 또는 forcing-net, placements는 빈 배열, eliminations는 정확히 하나의 Mark. Mark는 길이 2 밀집 배열 [칸 0..80, 숫자 1..9]. 제거 대상은 최초 가정과 정확히 동일하고 활성 상태여야 한다.

Proof:
- chain: forcing만 존재, forcingNet 부재. placements/units/contradiction.
- net: forcingNet만 존재, forcing 부재. placements/units/contradiction 또는 placements/units/split 중 정확히 하나.
- 각 trace: placements, units 길이 동일, 밀집 배열, 최소 길이 1, units[0] === null. 나머지는 null 또는 정수 0..26.
- contradiction 객체는 정확히 {cell} 또는 {unit,digit}. 혼합/누락/잘못된 타입 금지.
- split 객체는 {unit,branches}. unit null 또는 0..26. branches 밀집 Array 길이 2, 각각 split 없는 ForcingProof.
- 현재 forcing.js의 MAX_SINGLES=16, NET_SINGLES=36에 따라 가정 포함 trace 최대 각각 17/37, Net 총 최대 111. 이 상한을 확인하기 전 큰 proof 복제 금지. 최신 코드에서 상한이 바뀌면 검토한다.
- Step의 다른 일반 메타데이터는 보존할 필요가 있지만 proof 하위의 현재 스키마와 충돌하는 필드는 허용하지 않는다. 새 필드가 추가되면 미지원 여부 및 validator 계약을 함께 갱신한다.

임시 형식 검사로 실제 88개 정상 증명과 7개 위조 반례를 확인했다. 기존 연구 validator는 두 proof 필드, 잘못된 proof 타입, 혼합 모순을 통과시켰으므로 그대로 제품에 복사하지 않는다.

### 3.2 독립 재생

Grid는 원래 실제 후보 스냅샷을 한 번 검증한 뒤 불변 입력으로 유지한다. 각 검증은 독립 복제된 값/후보에서 시작한다. createGrid로 적법한 후보 상한을 구할 수 있지만 notes에서 지운 후보를 복구하거나 원래 mask를 교체하지 않는다. 정답 배열을 간소화기나 replay에 전달하지 않는다.

각 가상 배치 직전:
1. 현재 판에 모순이 없어야 한다.
2. 대상 칸이 비어 있고 해당 후보가 활성 상태이며 확정 이웃과 충돌하지 않는다.
3. 첫 가정은 활성 후보임을 확인. 이후 unit=null이면 그 칸의 후보가 정확히 bit(d), 지정 unit이면 d가 미확정이며 해당 칸이 단위의 유일 후보 위치다.
4. 가상 배치 후 해당 칸 후보 0, 이웃 후보에서 해당 숫자를 제거한다.

기존 탐색 trace()를 다시 실행하여 같은 순서의 싱글을 고르는 방식으로 검증하지 않는다. 지정한 싱글의 현재 성립 여부를 검증한다. 단위/비트/peer 등 작은 기본 헬퍼 공유는 허용한다.

모순 검사는 현재 forcing.js와 동일한 마스크 원리를 사용: 비어 있는 칸에 후보 0 또는 각 단위의 (확정 숫자 bit와 후보 mask를 OR한) present가 ALL(511) 미만. 초기 중복 검증 및 put 충돌 검사와 함께 사용. 매 배치 전 확인하므로 이미 모순인 판에 추가 배치를 기록한 proof는 거부한다.

끝 상태에서 원래 지정한 모순이 실제로 성립해야 한다. 동시에 여러 모순이 생긴 경우도 지정 모순이 참이면 유효하다. 기존 contradictionIn의 '처음 발견되는 위치'를 강제하지 않는다.

### 3.3 분기

공통 prefix 재생 후 모순이 없어야 한다. split.unit=null이면 같은 빈칸의 정확히 두 활성 후보, unit이면 미확정 숫자 하나의 정확히 두 활성 위치. 두 branch의 첫 가정 집합이 그 전체 집합과 같아야 한다. 중복 및 누락 금지. 각 branch는 prefix 상태를 따로 복제하여 재생하고 원래 지정 모순을 검사. A의 배치는 B에 섞이지 않는다.

원래 분기 두 개가 여전히 모순을 만들더라도 삭제 후 가능한 경우가 세 개로 늘어나면 잘못된 증명이다. 실제 개발 표본에서 prefix 단일 삭제 시도 중 non-exhaustive split 8건을 확인했다.

### 3.4 보존

원래 Step과 최종 Step의 technique, placements, eliminations 정확히 동일. 각 trace는 원래 (placement,unit) 쌍의 순서 있는 부분수열, 첫 가정 고정. 분기 유무, split.unit, branch 순서와 첫 가정, 각 contradiction 객체 동일. 논리적으로 유효하더라도 branch 재정렬/싱글 재배열/다른 근거 단위 선택/새 가정 도입 금지. 원본 Grid/Step은 변형 금지. 반환 전 최종 replay 및 보존 검증 필수.

## 4. 알고리즘과 예산

연구의 역순 단일 삭제 후 독립 재생을 채택한다. 복잡한 증분 의존 DAG는 현재 필요하지 않다.

```text
대상/지원 형식 검사 → 원본 shape 및 Grid 검증 → 원본 replay
원래 proof의 작은 복제본 준비
반복:
  changed=false
  trace를 뒤에서부터 순회(branch2, branch1, prefix 또는 단일 trace)
  각 trace의 마지막 배치부터 index=1까지:
    예산 확인
    (placement,unit)을 함께 삭제한 후보 생성
    prefix + 양 branch(또는 단일 trace) 전체 독립 재생
    유효하면 채택, 아니면 원복
  변경 없으면 종료
원본 대비 보존 검사 및 최종 replay
삭제가 없으면 original
삭제가 있고 유효하면 기존 factory로 최종 Step 재구성
검증/보존 실패 또는 예산 초과는 원본 반환
```

proof가 아닌 전체 Step을 삭제마다 새로 생성할 필요는 없다. 변경된 작은 trace를 재생하고 성공 후보만 보존한다. 배열 위치는 항상 현재 채택된 proof를 기준으로 계산한다. 최종 결과만 makeStep으로 다시 구성한다.

예산(결정론적):
- G 요청당 최대 1회.
- 삭제 검증 시도 256회. 실패 시도 포함. 256회 도달 시 제품 첫 버전은 항상 원본 반환. 연구의 부분 성공 반환과 구분한다.
- 원본 Grid 검사 1회, 원본 replay 1회, 후보마다 prefix 및 각 branch 각각 최대 1회, 최종 replay 1회.
- 배치 방문 상한 30000. 최대 111×(256+2)=28638이라는 구조적 상한. 마지막 replay 예산 예약. 불완전한 후보를 반환하지 않는다.
- 길이/분기 상한을 먼저 확인하고 복제. 코어에서 Date.now, Math.random, DOM 사용 금지.
- 이 예산은 CPU 시간 상한이 아니다. 배열 복제/단위 검사도 존재하므로 실제 기기 성능을 별도로 측정한다. Worker가 없으면 최적화 OFF.
- 원본 replay 실패는 invalid-original, 후보 실패는 정상적인 삭제 거부, 최종 재구성 불일치는 rejected-alternative(진단). 예상 검증 실패와 프로그래밍 오류를 구별한다.

기존 research에서 엄격 모순 검사 추가 후 44개 모두 같은 최적화 결과. 비트마스크 검사 단일 실행 p95 20.12ms(이전 숫자별 전수 감사 84.30ms); 정식 반복 측정은 아니다. 제품에서 성능을 맞추기 위해 검사 조건을 약화하지 않는다.

## 5. Step 및 설명 생성 계약

기존 forcingChain의 Step 생성과 netStep(proof)을 재사용/최소 추출한다. 공통 factory 추출 시 옵션 OFF의 기존 Step 및 설명 JSON이 이전 버전과 완전히 동일해야 한다.

- Chain cells/digits: 유지된 placements에서 계산. pivot 및 원래 모순 칸/단위, 가정 이후 onCands.
- Net: 공통 prefix의 가정 이후 + 두 branch 첫 가정(분기 없음이면 전체 가정 이후). 기존 netStep의 visual 규칙 그대로.
- makeStep의 off 표시와 기존 detail 유지. proof만 덮어쓰고 삭제된 cells/digits/visual을 남기지 않는다.
- 원래 Step에 새 의미를 가진 필드가 있다면 조용히 버리지 않는다. 지원 contract 또는 factory를 확인.
- 기존 hint-explanation.js의 forcingEvidence, singlesFrames, contradictionFrame, explainNet이 수정된 proof에서 근거를 다시 계산하도록 한다. 독자적인 텍스트 축약/프레임 숨기기 금지.

실제 렌더링 검증 시:
- 모든 상세 싱글의 활성 후보/유일 위치와 가상 배치 직전 상태가 일치.
- 필수 제거의 assumed-out과 선행 assumed-in blocker가 실제 충돌. 근거가 되는 칸·단위가 설명에 표현되는지 확인.
- Net의 양 branch는 이전 경우의 상태를 사용하지 않는다. keepShared는 공통 가정에서 제거된 실제 후보만 유지.
- 삭제된 배치를 다른 논리의 확정 근거로 표시 금지. 동일 후보가 정상적인 다른 역할로 표시될 수는 있다.
- 모순 장면의 지정 칸/단위와 실제 모순 일치.
- 최종 결과 off/place 집합은 원래 효과와 동일. 요약 두 장면은 기존대로 유지하고 근거 그림은 새 proof에 맞춰 재구성.
- 설명이 짧아졌다고 정확성을 생략하지 않는다. 다만 사람이 더 잘 이해하는지는 사용자 평가로 별도 검증한다.

기존 개발용 hint-preview.html의 지정 연습 scene에는 일반 플레이 Beta 설정을 강제 적용하지 않는다. 테스트에서 기준 원본/간소화 scene을 공급하거나 별도 연구 어댑터를 사용한다. 실제 G의 미리보기·상세/요약·타임라인·적용·Undo/Redo UI는 기존 시스템을 그대로 사용한다.

## 6. 힌트 요청 및 수명 계약

### 6.1 옵션 및 호출

findNextStep(game, {simplifyForcingHints?:boolean} = {}): 기존 problems/hintGrid/nextTeachingStep 실행 후 기존 found.step이 대상이고 옵션 true일 때만 간소화. kind next 및 scene.cands의 스냅샷은 유지. findHint 및 nextTeachingStep에 공통 후처리를 넣지 않는다. Worker TASKS.nextStep에 선택적 인수를 추가하고 다른 task는 기존과 동일.

UI hintForward(type)는 일반 플레이의 type=step이고 exercise/guide/game.practice 등의 학습 상태가 없으며 설정 true일 때만 옵션 ON. checkPractice 동기 경로는 변경하지 않는다. 최신 코드에 추가 학습 모드가 있다면 명시적으로 제외한다.

requestHint 호출 시 puzzle/solution/board/notes를 .slice()로 스냅샷 복사. workerStartup을 await하기 전에 완료. boolean 옵션도 이때 고정. 실제 Solver용 solution은 기존 problems 경로에만 쓰고 간소화에는 Grid만 전달. Hint 데이터의 저장 형식을 바꾸지 않는다.

### 6.2 Worker 상태표

기존 pending Map과 workerStartup을 재사용. Beta in-flight은 'ON으로 실제 전송한 nextStep 작업의 ID 또는 null' 정도로 충분하다. Worker의 동기 runTask는 메시지로 즉시 취소할 수 없다.

| 사건 | 계약 |
| --- | --- |
| Worker 준비, Beta ON G, in-flight null | pending 등록, ID를 Beta 슬롯으로 지정, postMessage |
| 이미 슬롯 점유 중인 새 G | 옵션 OFF로 전송. 기존 UI 최신 ticket 정책 유지 |
| 같은 종류 중복 UI 입력 | 기존 findingHintType guard 유지 |
| 성공/정상 task 오류 응답 | pending 삭제, 같은 ID의 Beta 슬롯만 해제, Promise 1회 완료 |
| 이전 UI ticket 폐기 | Worker pending/슬롯 유지, 결과 수신 시 정리 |
| postMessage 동기 예외 | 해당 pending 및 슬롯 제거, 해당 G 인프라 fallback OFF로 1회 실행 |
| Worker 시작 실패/미지원 | 슬롯 점유하지 않고 nextStep fallback OFF |
| onerror/failAll | 해당 Worker terminate, pending 정리, Beta 슬롯 해제, 각 요청 기존 fallback; nextStep만 옵션 OFF |
| invalid-original/task error 응답 | 일반 task 실패로 reject. 인프라 fallback을 실행해 무검증 원본을 노출하지 않음 |
| 알 수 없는/중복/늦은 응답 ID | 무시. 새로운 작업의 슬롯 해제 금지 |

동기 postMessage 예외 처리 시 Promise executor의 자동 reject만으로는 pending이 삭제되지 않는다. 명시적으로 cleanup한다. onerror 이후 기존 workerStartup 재시작 정책은 필요 없는 범위에서 변경하지 않는다. 공용 puzzle/practice/quiz task를 취소하거나 재정렬하지 않는다. 슬롯은 추가 최적화 작업만 제한하며 일반 G/H 전체 큐의 무한 증가를 해결한다는 주장을 하지 않는다.

### 6.3 승인·적용·설정 변경

기존 hintTicket, targetGame identity, board/notes snapshot, paused/finished/editing 검사를 유지. 원본/간소화 선택은 Worker에서 완료하고 반환한다.

ON 일반 G 요청은 Worker에서 OFF로 다운그레이드됐더라도 표시 상태 hs에 요청 스냅샷(game identity, board/notes, 옵션 세대)를 작은 내부 메타데이터로 유지한다. 저장 스키마에 추가하지 않는다. 기존 UI 상태와 ticket을 재사용하고 독립적인 대형 상태 머신 금지.

| UI 시나리오 | 기대 결과 |
| --- | --- |
| G 요청 후 후보/값 변경, 새 게임, 화면 이탈, pause | 기존 ticket/state 검사로 결과 폐기 |
| 일반 G pending 중 옵션 변경 | clearHint/cancelHintRequest로 무효화, 늦은 결과는 UI 미반영 |
| 일반 G open 중 옵션 변경 | 기존 선택 복원, overlay/card 제거, 다음 요청에서 새 옵션 |
| H만 open/pending 중 옵션 변경 | H 유지. 옵션과 무관한 설정도 힌트 강제 종료 금지 |
| G open + H pending 또는 H open + G pending 중 옵션 변경 | 기존 clearHint가 둘을 함께 정리하는 보수적 정책. 혼합 상태도 명시적 무효화 |
| G pending 중 H 요청 또는 반대 | 기존 최신 ticket만 응답 승인, 실제 오래된 Worker 작업은 슬롯 정리 전까지 실행 가능 |
| ON→OFF→ON 왕복 | 이전 G 결과 폐기. 값이 다시 같다고 유효화하지 않음 |
| ON G 표시 후 board/notes/게임/옵션 변경 | 적용 직전 재검사 실패 시 닫고 적용 금지 |
| ON G 마지막 장면에서 다른 요청 pending 중 적용 | 유효하면 pending UI ticket을 먼저 무효화한 후 기존 applyHintStep. 기존 Worker는 계속 cleanup |
| ON G 가상 미리보기 중 | 실제 board/notes/history 변경 없음 |
| Worker fallback 후 늦은 원래 응답 | pending ID 없으면 무시. 한 요청 이중 적용 금지 |

설정 변경은 main.js의 mountSettings onChange에서 기존/새 값 비교. 실제 옵션 변화에만 작은 invalidate API 호출. settings modal 내부 포커스를 강제로 판으로 옮기지 않게 clearHint + render 정책 사용(기존 closeHint의 focus 이동을 무조건 재사용하지 않음). 다른 설정(hintDetail 포함)은 기존 정책. backup/restore는 normalizeSettings 및 기존 reload 경로 유지.

적용은 기존 applyHintStep, autoClear, history recorder 그대로. 적용 직전 ON G의 snapshot이 정확히 일치하고 마지막 장면, !paused/finished/editing이어야 한다. 메모 전체/부분/0을 고려한다. 기존 hint count는 stateKey 정책 유지. 새로운 기록이나 hint count 중복 금지.

## 7. 메모 상태의 정확한 의미

hintGrid = createGrid(board) 후 notes가 nonzero인 칸만 AND. notes=0은 빈 후보 집합이 아니라 메모 없음. 같은 board라도 후보 스냅샷이 다르면 기존 proof를 재사용하면 안 된다.

최종 감사에서 44×4 notes 구성 중 123개가 동일한 후보 상태, 53개가 다른 상태. 동일 상태의 246쌍(autoClear ON/OFF) 적용 및 Undo/Redo 일치. 전체 notes=0의 43/44는 Step이 달라졌다. 8개 Forcing Net 요청은 모두 동일 Inkala 배치 상태였고 실제 재탐색한 proof로 적용이 정상. 독립 8개 표본으로 집계하지 않는다.

테스트를 두 부류로 나눈다:
- 동일 스냅샷: full, minimal(기본 후보와 동일한 칸만 0), 대상 칸 0 가능 사례. 저장 proof와 새 hintGrid 동등 확인 후 원본/간소화 적용 비교.
- 변경 스냅샷: 실제 findNextStep을 다시 호출하여 그 결과를 간소화. 이전 fixture Step 강제 재사용 금지. 잘못된 notes나 값의 기존 오류 안내가 우선.

H는 이 변경에서 제외한다. 향후 H는 기존 결과를 완전히 얻은 뒤 각 Scene의 정확한 직전 snapshot에서 동일 효과를 유지하는 경우만 최적화. relevantSteps, H의 notes=0 앞선 제거 보존, 전체 요청 예산 및 원자적 적용은 별도 설계/검증 필요.

## 8. 모바일 타임라인 독립 수정

원인: showTip이 display:none 상태에서 tip.offsetWidth를 읽고 is-tip을 마지막에 추가한다. 첫 폭 0으로 clamp가 실패. 격리 Chromium에서 실제 createTimeline, CSS, End 경로 사용. 원본 경계 0/12, 후보 수정 12/12 통과. 이는 실제 앱 최종 E2E가 아니다.

### 8.1 위치

기존 DOM, slider/tooltip ARIA, pointer-events, 디자인 유지. body overflow-x:hidden 같은 숨김 편법 금지.

1. frame/group 유효, 타임라인 표시 상태 및 폭 확인. 보이지 않거나 유효 폭이 너무 좁으면 tip 숨김.
2. 내용 설정. element rect, padding-box 기준 왼쪽, clientWidth와 documentElement.clientWidth로 타임라인과 layout viewport의 가로 교집합 [L,R] 계산.
3. tip의 max-inline-size를 R-L 이하로, border-box 유지, 긴 제목/연속 문자열 overflow-wrap:anywhere 및 grid 자식 min-width:0 검토.
4. is-tip 추가 후 실제 getBoundingClientRect().width 측정. 같은 동기 호출 내 처리하여 중간 잘못된 위치가 그려지지 않도록 함.
5. 실제 폭 w가 양수 및 R-L 이내인지 검사. 맞지 않으면 안전하게 숨기거나 폭 재제한. 매우 작은 가용 폭의 경우 기존 실험 초깃값 32px 미만 숨김. 제품 테스트로 가독성 보완.
6. viewport 기준 desiredCenter = elementRect.left + x. clamp(desiredCenter,L+w/2,R-w/2). left = center - (elementRect.left + element.clientLeft). 현재 timeline 가로 border/padding 0 유지. 잘못된 clamp(min>max) 금지.
7. 다음 표시 때 항상 현재 geometry/폭으로 재계산. 숨길 때 임시 폭/좌표 정리.

viewport는 innerWidth 대신 documentElement.clientWidth. pinch zoom/visualViewport 지원 확대는 별도 범위. 실제 좁은 화면 및 짧은 landscape/touch는 필수.

### 8.2 수명/입력

기존 pointer hover/move/down/drag/up 및 keyboard Home/End/방향/Page 키와 event propagation 유지. frameAt에서 0폭/total 0일 때 NaN 발생 방지. 마지막 frame no-op 키 입력에서도 필요한 tip 갱신 확인. 단일 group + total<6은 기존대로 숨김, 다중 group 예외 유지.

- 새 groups, render visible=false, 힌트 close/clear, 화면 전환에서 hide 및 필요 시 drag reset.
- 작은 timeline.hide/reset API를 기존 clearHint/layoutHint 경로에서 호출. 매 render마다 listener 추가 금지.
- pointercancel/lostpointercapture는 drag 정리 및 hide. releasePointerCapture 전에 hasPointerCapture 확인. normal mouse up 후 hover tip은 기존대로 유지.
- 실제 dock/viewport/좌표 변화 시 열린 tip 숨김 또는 재계산. layoutHint가 단순 호출될 때마다 hide하여 focus-visible tip이 바로 사라지지 않도록 실제 geometry 변화로 제한. ResizeObserver loop 방지.
- 기존 keyboard 포커스 및 touch release, ARIA min/max/now/text, 높이, 버튼 배치 보존.

## 9. 구현 후 합격 기준 (설계 실험과 별개)

### 9.1 코어 및 회귀

- 실제 제품 API를 사용해 44개 baseline 재현, 강화 검증 및 동일 효과·부분수열·원본 불변. 개선 41개, 1224장면 재현 목표. 차이가 있으면 증명과 안전 조건에 따른 이유 보고. 결과를 맞추려 안전 조건 삭제 금지.
- shape 위조, 잘못된 Grid/마스크/후보, 모순/가정/싱글, 가짜/누락/중복 분기, 분기 전제가 삭제로 무너짐, branch 오염, 모순 뒤 배치, 순서 변경, 길이/예산 및 cap 경계. invalid-original vs unsupported vs 후보 거부 구분.
- 정답 배열 없이 replay. 동일 해법·동일 명시적 제거, 원본 deep equality/frozen input, 재호출 결정론, 비대상/OFF identity 및 호출 0.
- 실제 설명 근거 확인(§5) 및 각 장면의 text/visual. 독립 검사에서 2770장면/5611 근거 검증한 방법을 정규 테스트로 이식.
- 실제 hintGrid/findNextStep의 notes 0/부분/전체, autoClear ON/OFF, apply/Undo/Redo/history 1회, hint count 및 통계, 저장/복구.
- OFF 및 옵션 생략에서 기존 Step/설명/해법 순서와 생성기/난이도/시드/도감/일일/학습 결과 불변. H 및 다른 해법은 ON에서도 불변.
- 설정 strict true, 구버전/백업/복원, Worker 상태표 및 UI 시나리오 전부 회귀. 프로그래밍/인프라 실패에서 pending/슬롯 누수 없음.

### 9.2 실제 브라우저 및 배포

기존 Node Playwright 테스트 구조를 사용. 원본/간소화 Chain, Net 비분기, Net 분기. 데스크톱 및 기존 지원 화면, 390×844, 320px, 짧은 landscape, 필요한 light/dark 조합. 기존 3가지 문제 사례(원본 418/404/449px, 390px 화면)를 수정 전후 재현. 툴팁 rect 및 자식 내부 폭, documentElement.scrollWidth ≤ clientWidth+1px. fixture가 원래부터 밖으로 나가는 격리 테스트는 툴팁 rect 기준으로 별도 평가. 첫 표시/긴 문자열/Home·End/hover/drag/touch/cancel/blur/dock/resize/dense timeline. 보이지 않는 상태/포커스/키보드/ARIA 정상.

상세·요약, 근거와 결과/결과만, 마지막 장면 적용 잠금, 버튼 정렬/격자 오차 1px, 실제 적용·Undo/Redo. Worker native browser ESM 및 배포 Blob Worker, PWA/오프라인, localStorage/backup/restore, 실패 fallback 테스트. 임시 인라인 실험만으로 E2E PASS 표시 금지.

### 9.3 개선·성능·홀드아웃

아래는 사전 제안 합격 기준이며 기존 측정 성능 보장이 아니다. 홀드아웃을 수집하기 전에 기준을 고정한다.

- 44개 개발 표본 + 개발 표본과 독립적인 퍼즐 계열의 적격 힌트 최소 30개. 200개 이상 고정 퍼즐 코퍼스를 수집 목표로 사용. 퍼즐/상태/계열의 실제 고유 수 및 유사 계열 분리 보고. 표본 부족 시 미검증, 제품 베타 노출 보류.
- 홀드아웃 적격 힌트 전체를 분모로 상세 장면 25% 이상 감소 비율 20% 이상. proof의 가상 배치/분기/선수 지식 증가 0, 필수 설명 근거 오류 0. 상한 도달/변화 없음은 성공에 포함하지 않음. 더 어려운 퍼즐 완주율은 목표 아님.
- 동일 장치, 런타임, 정확한 state, OFF/ON 교차 순서, 워밍업 이후 각 10회 이상. 기존 탐색·최적화·검증·렌더링 및 end-to-end 별도 측정. 실패/fallback 포함 paired 추가 지연 p95 ≤30ms AND (전체 p95 상대 증가 ≤15% OR 전체 p95 절대 증가 ≤5ms). 5ms 예외는 매우 빠른 기준의 작은 절대 지연을 위한 것. 모두 기록하고 낮은 사양의 실제 브라우저에서도 확인.
- OFF 및 비대상 새 검증 호출 0, 번들 용량 변경 보고. 성능 초과면 예산/범위 재설계 또는 베타 노출 보류. 기준을 본 후 유리하게 변경 금지.
- 실제 사용자 이해도는 독립 평가 전에는 주장하지 않음. 동일 상태·효과의 설명을 순서 균형 배정, 근거 이해/다음 논리 재현/시간/주관 부담 평가. 기본 OFF 제품 베타의 기술적 채택과 사용자 이해도 증명은 다른 게이트다.

## 10. 순서·PR·최종 보고

사용자 승인 후 A부터 독립 브랜치(fix/hint-timeline-tooltip 등)에서 수정 전 실패 테스트→최소 수정→정규 브라우저 회귀. 별도 PR 권장. B는 최신 main 또는 A 적용 기준의 독립 브랜치에서 코어 verifier와 factory 동등성→삭제 알고리즘→G/Worker/설정→UI/실제 브라우저→홀드아웃 및 성능→기본 OFF toggle 노출 순서. 정규 CI와 AGENTS.md를 통과한 경우에만 PR 제안/생성한다. 실패하면 기능 노출을 보류하고 원인을 보고한다.

실제 최신 package.json/CI 우선. 확인된 기준 명령: npm ci, npm run lint, npm run typecheck, npm run format:check, npm run test:unit, npm run test:browser, npm run build, npm run build:pages. 검사 우회, 테스트 삭제, 무리한 allowlist 확대 금지. 실패/미수행을 PASS라고 쓰지 않는다.

완료 보고에 기준/최종 commit, 변경 파일, 실행 명령 및 결과, 정확성/설명/홀드아웃/성능/번들 크기, 모든 미검증 항목, 제품 노출 여부 포함. 이번 설계에서 남긴 실제 Worker/브라우저/사용자 이해도 검증은 제품 구현 이후에만 확인할 수 있다.

**설계 판정:** 현재 범위에서 주요 안전 조건, 실패 정책, 메모 상태, UI 수명, 자원 및 완료 기준을 구체화했다. 추가적인 제품 코드를 작성하기 전 설계 자체에서 검증 가능한 주요 항목은 조사·실험을 마쳤다. 설계 완벽무결함을 수학적으로 보장하거나 구현 성공을 미리 주장하지 않는다. 사용자 승인 이후 구현을 시작할 수 있는 수준으로 판단한다.
