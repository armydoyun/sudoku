# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05C 기록은 PR #121과 `3e7ece4`의 이 파일, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05D — 색칠·Medusa·ALS·Sue de Coq·Death Blossom ([설계서](../AICO_05_BLUEPRINT.md) §4 05D) |
| Status | IN REVIEW 준비 — D0~D2·최종 검증 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `claude/aico-05d-colors-sets` → `main` |
| Base SHA | `3e7ece4` (PR #121 = AICO-05C 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | Draft [#122](https://github.com/armydoyun/sudoku/pull/122) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 05E 이후·UI 개편은 시작하지 않는다 |

## D0 — 기준·영향 범위

- 선행 확인: PR #121(AICO-05C) `merged: true`, 병합 커밋 `3e7ece4` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 시작.
- 대상 `js/core/hint-explanation.js` 1,371줄·69,009 B(05C 뒤). 이번 범위: "색칠" 구간(`conflictReason`·`candidateConflict`·`colorPropagation`·`colorTrapWitnesses`·`colorTrap`·`explainColors`·`medusaGroups`·`medusaConflict`·`explainMedusa`), "묶음(ALS)" 구간(`alsFrame`·`explainAls`·`explainAlsChain`·`explainSueDeCoq`), `explainBlossom`, `briefRule`의 petals·simple-colors·3d-medusa·als-xz·als-chain·sue-de-coq 분기 본문.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 **이 작업에서 만들거나 바꾸지 않는다**(전후 sha256 비교). 착수 전 `check` 1,418사례+참조 7 = 같음(15.9초).
- 비교용 기준 복사본: 착수 시 `js/`를 그대로 scratchpad에 복사(`diff --base`·변이 비교용, 출력은 `fee5c03`과 같음).
- 이 계열 실제 사례 32개: simple-colors 5·3d-medusa 6·als-xz 5·als-chain 5·sue-de-coq 5·death-blossom 6.

## D1 — 색칠·Medusa (`js/core/explanation/colors.js`)

- 결합 분석(기준 복사본 기준): `conflictReason`은 `colorTrap`·`explainColors`(wrap)·`explainMedusa`(두 후보 충돌·빈칸)·요약 Medusa에서만 쓴다(강제 증명은 자기 문장을 만든다). `candidateConflict`는 `colorTrapWitnesses`·`medusaConflict`·`explainMedusa`(빈칸의 witness)와 **강제 증명 `forcingEvidence`**(막는 후보 찾기)가 쓴다. `colorPropagation`·`colorTrap`은 자세히 두 해법, `medusaGroups`·`medusaConflict`·`colorTrapWitnesses`는 자세히와 요약이 함께 쓴다.
- 옮긴 것(글자 그대로 — 원문 줄을 스크립트로 잘라 옮겼다, `export`만 더함): `conflictReason`·`colorPropagation`·`colorTrapWitnesses`·`colorTrap`·`explainColors`·`medusaGroups`·`medusaConflict`·`explainMedusa`. 자세히로 내보내는 것은 `explainColors`·`explainMedusa`뿐이고 나머지는 모듈 안에만 있다.
- 공용 경계: `candidateConflict`만 `shared.js`로 옮겼다(색칠 계열과 강제 증명 두 계열이 실제로 함께 쓰는 순수 함수 — 본문 글자 그대로, JSDoc만 뜻을 적음). `shared.js`가 `sees`를 import한다. `forcingEvidence`·강제 증명 본문은 손대지 않았다(공개 파일이 `shared.js`에서 `candidateConflict`를 import, 05E 범위). `conflictReason`은 색칠 계열만 쓰므로 `shared.js`에 넣지 않았다.
- 요약 글: `briefRule`의 simple-colors 분기 본문을 `briefSimpleColors(step)`로, 3d-medusa 분기 본문을 `briefMedusa(scene)`으로 옮겼다(본문 글자 그대로, 들여쓰기만 다름 — 기준 복사본 블록과 diff 0). guard와 위치는 `briefRule`에 그대로(`simple-colors && step.digits[0]`, `3d-medusa`, bug-plus-one 다음·als-xz 앞). **Medusa는 guard 안에서 근거를 못 찾으면 원래 아무것도 돌려주지 않고 다음 분기로 갔다** — `briefMedusa`는 그때 `undefined`(본문 끝까지 가서 값 없음)를 돌려주고 `briefRule`은 `if (text !== undefined) return text;`로만 끝낸다. 돌려주는 글은 모두 내용 있는 템플릿 문자열이라 빈 문자열·null과 섞이지 않는다(`??`·참거짓 검사로 바꾸지 않았다).
- 보존한 내용: 그룹 A/B 고르기(`known`/`opposite`, `falseRole`·`roleOf`의 결과 후보 우선과 `?? falseRole`), 첫 링크 장면과 전파 장면(`colorPropagation`)의 순서, 충돌 근거 선택 순서(같은 그룹 안 첫 충돌 쌍 → 빈칸, wrap의 `firstClash`/`secondClash`, trap의 a→b witness), `assumed-in`/`assumed-out` 역할, 근거를 못 찾을 때 `step.detail` 장면 fallback.
- 비교: `check` 1,418+7 같음, `diff --base`(착수 시 복사본) 다른 사례 0, 함수 본문 9개·요약 두 블록을 기준 복사본과 글자 비교해 같음(`forcingEvidence` 본문도 같음).
- 실제 사례 출력 비교(`diff --base --only` 각 0 + full/brief 원문 대조): Simple Colors trap `practice/simple-colors#0`(두 그룹 witness 76:1 a·46:1 b → 73:1 assumed-out), wrap `practice/simple-colors#2`(A 그룹 20:8·10:8 assumed-in, "같은 1번 상자"), 3D Medusa trap `practice/3d-medusa#0`, wrap 두 후보 충돌 `generated/3d-medusa@5`(5:6·32:6 assumed-in, "같은 6열"), wrap 빈칸 `practice/3d-medusa#1`(55:8 assumed-out). 이 계열 실제 사례 11개(simple-colors 5·3d-medusa 6) 모두 같음.
- 미실행 갈래 코드 단위 확인: 코퍼스 V8 coverage에서 `colors.js`의 실행 안 된 범위는 기준 `fee5c03`의 909·932·968·993·997·1038과 같은 6곳(같은 칸 충돌 문장, colorTrap witness 없음, Simple Colors wrap 충돌 없음 → `step.detail`, `medusaGroups`의 `"b"`, `roleOf`의 `?? falseRole`, Medusa pair·빈칸 없음 → `step.detail`). 실제 사례 11개 × 변이 45종(역할 a↔b·a/b 지우기·제거 순서·하나·비움, 링크 순서·하나·방향, 칸·digits 비움, 후보 511·0, 같은 칸 두 후보 링크, 제거=링크 노드, 해법 id 바꾸기 8종 등) 495개를 기준 복사본과 현재 코드로 `snapshotCase` 비교 — 다른 것 0(오류를 담은 44개도 같은 오류). 같은 변이 실행의 V8 coverage에서 `colors.js` 실행 안 된 범위 0(6곳 모두 도달), 요약 guard 실패로 뒤 분기·SUMMARY로 간 사례 Medusa 33·Simple Colors 5. 검출력: 같은 칸 충돌 문장에 공백 하나 → 19개 차이, `roleOf`의 `?? falseRole` → `"b"` → 24개 차이(확인 뒤 되돌림). 변이 스크립트는 임시(scratchpad)라 저장소에 없다 — 재현은 이 목록으로.
- 줄 수: `hint-explanation.js` 1,371줄·69,009 B → 1,190줄·59,516 B · `colors.js` 202줄 · `shared.js` 76 → 83줄. `colors.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환·동적 import 없음).
- 시험(D1 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(82초). lint·typecheck·format:check 통과.

## D2 — ALS·Sue de Coq·Death Blossom (`js/core/explanation/sets.js`)

- 결합 분석: `alsFrame`은 `explainAls`·`explainAlsChain`만 쓴다(Sue de Coq·Blossom은 쓰지 않음). `houseOf`(`shared.js`, 05A)는 `alsFrame`·`explainBlossom`과 강제 증명 `forcingEvidence`가 함께 쓰므로 그대로 `shared.js`. ALS·Sue de Coq·Blossom 사이에 다른 공용 헬퍼는 없다. 요약 글은 자세히의 함수를 부르지 않는다(각자 step에서 직접 계산).
- 옮긴 것(글자 그대로, `export`만 더함 — 기준 복사본과 함수 본문 비교 같음): `alsFrame`(모듈 안에서만 씀)·`explainAls`·`explainAlsChain`·`explainSueDeCoq`·`explainBlossom`.
- 요약 글: `briefRule`의 petals 분기 본문 → `briefBlossom(step)`, als-xz → `briefAlsXz(step)`, als-chain → `briefAlsChain(step)`, sue-de-coq → `briefSueDeCoq(step)`(본문 글자 그대로, 들여쓰기만 다름 — 블록 diff 0). guard 조건식과 위치는 `briefRule`에 그대로: `step.petals`는 맨 앞(skLoop·forcingNet·forcing보다 먼저), `als-xz && eliminations[0]`·`als-chain && eliminations[0]`·`sue-de-coq && units.length >= 2`는 3d-medusa 다음·chain 앞. **ALS-XZ(x·두 묶음 칸)·ALS 체인(묶음 이름 둘 이상)은 guard 안의 조건이 안 맞으면 원래 다음 분기로 갔다** — 두 함수는 그때 `undefined`를 돌려주고 `briefRule`은 `if (text !== undefined) return text;`로만 끝낸다(돌려주는 글은 모두 내용 있는 템플릿 문자열). Blossom·Sue de Coq 요약은 guard 뒤 항상 글을 돌려주므로 `return brief*(step)` 한 줄.
- 자세히 dispatch: `lessonOf`는 바뀌지 않았다(기준 복사본과 diff 0) — kite 다음 `step.petals` → `explainBlossom(step, step.petals)`, switch의 als-xz·als-chain·sue-de-coq. `explainStepForDetail`도 diff 0.
- 보존한 내용: 묶음 A·B(ALS-XZ `role a/b` → `group A/B`)·A~D(ALS 체인 `group` 등장 순서), 묶음 소개 순서와 첫 묶음만 긴 설명, 제한 공통 후보 x·제거 숫자 z, 연결 숫자(`alsLinks`) 순서와 가정 장면의 `assumed-out`/`on`, Sue de Coq 교차 칸·A(줄)·B(상자)·공통 숫자 예시·`neutral` 장면 유무, Blossom 중심 후보 순서(`petals` 순서) → 꽃잎마다 `assumed-out`(꽃잎 숫자)·`assumed-in`(중심) → 결론 칸.
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0. 실제 사례 원문 대조(full/brief 전체 JSON 같음): ALS-XZ `practice/als-xz#0`(A 45·54·63·72, B 51·69, x=3·z=6), ALS 체인 `practice/als-chain#0`(A~D, 연결 1·5·1, 10장면), Sue de Coq `practice/sue-de-coq#0`(3행·3번 상자, neutral 6 장면 포함 8장면), Death Blossom `practice/death-blossom#0`(중심 1행 5열, 6장면). 이 계열 실제 32개(D1 11 + D2 21) 모두 변이 없는 비교에서 같음.
- 미실행 갈래 코드 단위 확인: 코퍼스 V8 coverage에서 `sets.js` 실행 안 된 범위는 기준의 1078(`alsFrame` 단위 없음 `""`)·2177(`briefRule` ALS 체인 `alsLinks ?? []`)과 같은 2곳. D2 실제 21개 × 변이 55종(D1 변이 + `alsLinks` 비움·삭제, 묶음 이름 지우기, ALS 칸을 단위 밖으로, 꽃잎 순서·하나·삭제·칸 벌리기, **합성**: 실제 AIC 사례 `practice/aic#0`의 chain·links를 붙여 자세히는 chain 분기로 보내고 요약은 해법별 분기에 닿게 한 9종) 1,155개를 기준 복사본과 비교 — 다른 것 0(오류를 담은 165개도 같은 오류). 같은 실행의 V8 coverage에서 `sets.js`·`colors.js` 실행 안 된 범위 0. 요약 guard 실패로 뒤 분기(chain)·SUMMARY로 간 사례: ALS-XZ 20·ALS 체인 15·Sue de Coq 5·Medusa 87, petals 삭제로 Death Blossom SUMMARY 32. `alsLinks ?? []`는 `alsLinks`가 없으면 자세히(`explainAlsChain`)가 먼저 던지므로 공개 API로는 chain을 붙인 합성 입력에서만 닿는다. 검출력: `?? []` → `?? [0]`은 `check`가 **못 잡고**(실제 사례 미실행) 변이 비교가 5개 차이로 잡음, `alsFrame` 짧은 문장 공백 → 330개, Blossom 꽃잎 장면의 `assumed-in` 순서 → 294개(`check`도 6사례 실패) — 확인 뒤 되돌림(파일 cmp 같음).
- 줄 수: `hint-explanation.js` 1,190줄·59,516 B → 957줄·45,243 B · `sets.js` 288줄. `sets.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환·동적 import 없음).
- 시험(D2 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(81초). lint·typecheck·format:check 통과.

## 최종 검증 (코드 HEAD `51c0716` — 이후는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과.
- unit **525/525**(2분 5초, 같은 컨테이너 4코어 1회 — 05C 기록 96초보다 길지만 같은 조건의 반복 측정이 아니고 시험 수·도구는 그대로라 회귀로도 개선으로도 보지 않는다). 시험 수는 05C와 같다(새 시험 없음).
- browser **189/189**(4분 51초): `hint-scene`의 "수드콕 자세히: 좁은 화면에서 자리 부족 가정을 보이고 결론에서만 후보를 지운다"·"힌트 범례: 그룹·역할 꼬리표…"·"위치 짚기는 떨어진 칸·하우스·연결된 묶음에…"·"힌트 설명 설정: 요약은 핵심 규칙과 결론을…", `play-render`(DOM 스냅숏 86개, 기대값 그대로)·`hint`·`learning`·`learning-flows` 포함 전체.
- 설명 출력: `check` 1,418사례+참조 7+isExpertTechnique 55 기준과 같음, `diff --base`(착수 시 `js/` 복사) 다른 사례 0. 기준 지문(`54f8e913…`)·`play-render.golden.json`(`aec98434…`, 86키) sha256 불변, `write` 실행 안 함.
- 기존 시험·fixture·DOM 스냅숏 기대값·단언·timeout·retry·skip 변경 0(`git diff origin/main -- tests/` 0줄).
- build·build:pages: 배포본 `deploy/index.html` **469,088 B**(pages 469,144 B), 05C 468,792 B(+296 — 모듈 경계 import/export 문), 한도 819,200 B 안.
- 구조: `hint-explanation.js` 1,371줄·69,009 B → 957줄·45,243 B. `explanation/` basic 270 · colors 202 · fish 204 · refs 134 · sets 288 · shared 83 · uniqueness 331 · wings 124줄. 새 모듈은 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(그 밖은 JSDoc 타입 import뿐) — 순환·동적 import·registry·공유 context·중복 dispatch 없음. 공개 export 5개(`explainStep`·`explainStepForDetail`·`isExpertTechnique`·`collectGroups`·`parseHintRefs`) 그대로, UI·코어는 새 모듈을 import하지 않는다.
- V8 미실행 34범위(CORPUS §1) 중 이 계열: `conflictReason` 909, `colorTrap` 932, `explainColors` 968, `medusaGroups` 993, `roleOf` 997, `explainMedusa` 1038(→ `colors.js`), `alsFrame` 1078, `briefRule` 2177(ALS 체인 `alsLinks ?? []` → `sets.js` `briefAlsChain`) — 8범위 모두 함수 본문을 글자 그대로 옮겼고(기준 복사본과 본문 비교), 변이로 8곳 모두 실행시켜 기준 복사본과 출력이 같음을 확인(D1·D2, V8 coverage로 도달 확인). `candidateConflict`(shared.js)는 실행 안 된 범위 없음. 이번에 손대지 않은 코드: `strongReason` 107·`count` 56(shared), `resultFrame` 123, 체인·강제 증명·SK(05E), `briefRule` 2027·2097(SK·kite), `mergedPart` 2313(refs).
- 미검증·남은 위험: (1) 요약 guard 실패 갈래(Medusa·ALS-XZ·ALS 체인·Sue de Coq·Simple Colors의 다음 분기·SUMMARY)는 실제 판 사례가 0이라 CI의 출력 비교로는 지켜지지 않는다 — 조건식을 글자 그대로 두고, `undefined` 반환으로 이어 가는 흐름을 합성 변이(실제 AIC의 chain을 붙인 입력 포함)로만 확인했다. (2) `alsLinks ?? []` 같은 미실행 갈래는 `check`가 변이를 못 잡는다(D2 검출력 기록) — 다음 세션에서 이 갈래를 바꾸면 CI가 알려 주지 않는다. (3) 변이 비교 스크립트(`mutate.mjs`·coverage 파서)는 scratchpad의 임시 파일이라 저장소에 없고, 컨테이너가 사라지면 재현은 이 기록의 변이 목록으로만 가능하다(05C와 같은 한계). (4) 기준 복사본은 착수 시 작업 트리의 `js/` 복사로, 출력은 `fee5c03`과 같음을 `check`로 확인했지만 그 자체가 Git 워크트리는 아니다.

## 기술 부채(05B 후속 — 이번 범위 밖, 05F 또는 AICO-09로 이관)

- 검증 도구 실행 비용: unit 전체 89초(05A) → 121초(05B), 새 도구 시험이 코퍼스 전체를 두 번 더 돈다.
- `write` 안전장치의 `git status` 실패 처리: Git 명령 자체가 실패할 때의 처리·메시지가 시험으로 고정되지 않았다.
- 국소 비교(`--only` 접두 일치)가 일부 사례를 빠뜨릴 수 있다 — 접두로 고른 범위 밖의 사례(같은 해법의 다른 원천 등)는 보지 않으므로 국소 비교만으로 PASS를 주지 않고 전체 `check`·`diff`를 함께 돈다.
- 이번 세션에서는 도구를 고치지 않는다.
