# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05D 기록은 PR #122와 `96fed8a`의 이 파일, 05C는 PR #121과 `3e7ece4`, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05E — 체인·강제 증명·SK 루프 ([설계서](../AICO_05_BLUEPRINT.md) §4 05E) |
| Status | IN PROGRESS — E0~E3 완료, 최종 검증 진행 |
| Branch | `claude/wizardly-dijkstra-ecws25` → `main` |
| Base SHA | `96fed8a` (PR #122 = AICO-05D 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | Draft [#123](https://github.com/armydoyun/sudoku/pull/123) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | E1 체인 → E2 강제 증명 → E3 SK 루프 → 최종 검증. 05F·UI 개편은 시작하지 않는다 |

## E0 — 기준·영향 범위

- 선행 확인: PR #122(AICO-05D) `merged: true`, 병합 커밋 `96fed8a` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 다시 시작.
- 대상 `js/core/hint-explanation.js` 957줄·45,243 B(05D 뒤). 이번 범위: "체인" 구간(`ChainNode`·`single`·`nodeName`·`placeOf`·`placeIn`·`nodeMarks`·`sameCell`·`linkUnit`·`strongText`·`weakText`·`meetPlace`·`bothEndsText`·`sameLink`·`linkFrames`·`chainEnd`·`explainChain`·`explainKite`·`explainNodeChain`), 강제 증명(`contradictionText`·`forcingEvidence`·`singlesFrames`·`contradictionFrame`·`assumptionFrame`·`explainForcing`·`netChoices`·`binaryReason`·`deadEnd`·`splitOutcome`·`inPart`·`explainNet`), SK 루프(`skExample`·`explainSkLoop`), `briefRule`의 skLoop·forcingNet·forcing·kite·chain·nodes 분기 본문.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 **이 작업에서 만들거나 바꾸지 않는다**(전후 sha256 비교). 착수 전 `check` 1,418사례+참조 7 = 같음(19.6초).
- 비교용 기준 복사본: 착수 시 `js/`를 그대로 scratchpad에 복사(`diff --base`·변이 비교용, 출력은 `fee5c03`과 같음).
- 이 계열 실제 사례 130개: skyscraper 8·two-string-kite 7·x-chain 5·xy-chain 20·aic 36·grouped-aic 6·continuous-loop 5·forcing-chain 15·forcing-net 23·sk-loop 5. 합성 우선순위 사례 3개(`synthetic/sk-loop-with-net` — 자세히 forcingNet 먼저·요약 skLoop 먼저, `synthetic/forcing-with-net` — 자세히 forcing 먼저·요약 forcingNet 먼저, `synthetic/fish-with-chain` — 자세히 chain 먼저·요약 Fish 먼저; 실제 사례로 세지 않음).

## E1 — 체인·묶음 노드 (`js/core/explanation/chains.js`)

- 결합 분석(기준 복사본 기준, 심볼별 호출처): `single` → `explainChain`·`explainKite`·요약 chain. `nodeName` → `strongText`·`weakText`·`linkFrames`·`chainEnd`·`explainNodeChain`·요약 chain·nodes. `placeOf`·`placeIn`·`sameCell`·`linkUnit` → `strongText`·`weakText`만. `nodeMarks` → `linkFrames`·`chainEnd`·`explainNodeChain`. `meetPlace` → `bothEndsText`만. `bothEndsText` → `chainEnd`·`explainKite`·`explainNodeChain`. `sameLink` → `linkFrames`·`explainNodeChain`. `linkFrames`·`chainEnd` → `explainChain`·`explainNodeChain`. **강제 증명·SK 루프는 이 헬퍼를 하나도 쓰지 않는다** — `singlesFrames` 안의 `single`은 같은 이름의 지역 문자열 변수(그림자)이지 노드 헬퍼가 아니다(기준 1601 `: single`이 그것). 요약 글은 자세히의 장면 함수를 부르지 않고 `single`·`nodeName`만 쓴다.
- 옮긴 것(글자 그대로 — 착수 시 복사본(05D 뒤) 144~405줄 블록, 기준 `fee5c03`의 1244~1505줄에 해당. 스크립트로 잘라 옮겼다, `export`만 더함): 타입 `ChainNode`·`ChainLink`, 헬퍼 `single`·`nodeName`·`placeOf`·`placeIn`·`nodeMarks`·`sameCell`·`linkUnit`·`strongText`·`weakText`·`meetPlace`·`bothEndsText`·`sameLink`·`linkFrames`·`chainEnd`(모두 모듈 안에만), 자세히 `explainChain`·`explainKite`·`explainNodeChain`(내보냄). 블록 전체를 기준 복사본과 `diff` — 같음.
- 요약 글: `briefRule`의 kite 분기 본문 → `briefKite(step)`, chain → `briefChain(step)`, nodes → `briefNodeChain(step)`(본문 글자 그대로, 들여쓰기만 다름 — 블록 diff 0). 세 분기 모두 guard 뒤 항상 글을 돌려주므로 `return brief*(step)` 한 줄. guard 조건식·위치 그대로: kite는 Fish 다음·XY-Wing 앞(`(skyscraper||two-string-kite) && step.chain`), chain(`step.chain && length >= 2`)·nodes(`step.nodes && length >= 2`)는 sue-de-coq 다음·SUMMARY 앞.
- 공개 파일: `lessonOf`(kite → petals → forcing → forcingNet → skLoop → chain → nodes)·`explainStep`·`resultFrame`·`explainStepForDetail`(전문가·확장 체인의 두 링크 도입 장면)은 기준 복사본과 diff 0. 바뀐 줄은 import·옮긴 블록 삭제·요약 세 분기 본문 → 호출뿐. 안 쓰게 된 import `sees`·`commonHouse`·`sortNum`을 뺐다.
- 공용 경계: 새로 `shared.js`로 옮긴 것 없음(체인 헬퍼는 이 계열만 쓴다). `chains.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환·동적 import 없음).
- 보존한 내용: 단일/묶음 노드 이름·자리(`placeOf`/`placeIn`), 강한 링크(같은 칸 두 후보 → 단위 두 자리 → 근거 단위 없음 fallback)·약한 링크(같은 칸 → 같은 단위 → 서로 보는 자리 fallback)의 문장과 방향, 링크 장면마다 지금 링크만 진하게·나머지 `faint`, 묶음 노드 역할 `b`/단일 `assumed-in`, 처음/끝 후보 `on`·제거 `assumed-out`, 연속 루프의 닫는 약한 링크 장면과 약한 링크별 바깥 후보 장면(묶음이 낀 링크는 `focusLink` null → 전체 `faint`), kite 네 장면.
- 비교: `check` 1,418+7 같음, `diff --base`(착수 시 복사본) 다른 사례 0.
- 미실행 갈래 코드 단위 확인: 코퍼스만 돌린 V8 coverage에서 `chains.js`의 실행 안 된 범위는 기준의 1286(`strongText` 근거 단위 없음)·1295(`weakText` 근거 단위 없음)·1486(`explainNodeChain` 묶음 약한 링크 `focusLink` null)·1499(그때 전체 `faint`)·2097(요약 kite `meet === undefined` → "한 단위")과 같은 5곳. **변이 비교**: 이 계열 88사례(실제 87 + `synthetic/fish-with-chain`) × 변이 51종(제거 뒤집기·하나·비움·칸 밀기·숫자 바꾸기, 링크 뒤집기·하나·비움·방향·`to` 칸 밀기·강약 바꾸기, 칸·digits·units·그림 비움, 후보 511·0, chain 뒤집기·밀기·두 끝만·하나·삭제, nodes 뒤집기·하나·삭제·묶음 풀기·모두 묶기(같은 상자 다음 칸 더하기)·밀기, 해법 id 12종, **합성**: AIC chain·Grouped AIC nodes·연속 루프 nodes·강제 네트(분기·직접)·니시오·SK 증명·빈 petals 덧붙이기) — 해당 없는 변이를 빼고 3,883개를 기준 복사본과 현재 코드로 `snapshotCase` 원문 비교, **다른 것 0**(오류를 담은 99개도 같은 오류). 같은 실행의 V8 coverage에서 `chains.js` 실행 안 된 범위 0(5곳 모두 도달). 검출력(확인 뒤 되돌림, 파일 `cmp` 같음): `strongText` fallback 문장에 공백 → `check` 통과(못 잡음)·변이 241개 차이, 묶음 약한 링크의 `faint: true` → `false` → `check` 통과·변이 2개(`easter/024` id=continuous-loop, `generated/continuous-loop@1` 모두 묶기), 요약 kite `"한 단위"` → `"한 단위 "` → `check` 통과·변이 10개(`practice/skyscraper#1`·`#3`·`two-string-kite#2`·`#3`·`generated/skyscraper@1` 등의 chain 칸 밀기). 재현 입력: 실제 사례 id + 위 변이(칸 밀기 = `(cell + 40) % 81`, 모두 묶기 = 각 노드 첫 칸에 같은 상자의 첫 다른 칸을 더함).
- 줄 수: `hint-explanation.js` 957줄·45,243 B → 684줄·28,932 B · `chains.js` 301줄·18,291 B.
- 시험(E1 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(83초). lint·typecheck·format:check 통과.

## E2 — 강제 증명 (`js/core/explanation/forcing.js`)

- 결합 분석(기준 복사본 기준): `contradictionText` → `contradictionFrame`·요약 forcingNet(직접 모순)·forcing. `forcingEvidence` → `singlesFrames`·`contradictionFrame`·`explainNet`(분기 근거), 그 안에서 `candidateConflict`·`houseOf`(둘 다 05D·05A에 `shared.js`로 옮긴 공용)·`holders`·`join`·`markList`를 쓴다. `singlesFrames`·`contradictionFrame`·`assumptionFrame` → `explainForcing`·`explainNet`. `explainForcing` → `lessonOf`·`explainNet`(직접 모순 네트). `netChoices` → `binaryReason`·`splitOutcome`·`explainNet`. `binaryReason`·`splitOutcome` → `explainNet`·요약 forcingNet(분기). `deadEnd` → `splitOutcome`·`explainNet`(경우 구간 detail). `inPart` → `explainNet`만. **체인 노드 헬퍼(`single`·`nodeName` 등)는 쓰지 않는다**(`singlesFrames`의 `single`은 지역 문자열). SK 루프와 공유하는 함수 없음(SK는 `skExample`만 쓰고 이 계열을 부르지 않는다). 요약은 `contradictionText`·`binaryReason`·`splitOutcome`·`name`만 쓰고 장면 함수는 부르지 않는다.
- 옮긴 것(착수 시 복사본 407~622줄 블록, 기준 `fee5c03`의 1551~1766줄. 스크립트로 잘라 옮겼다, `export`만 더함): `contradictionText`·`forcingEvidence`·`singlesFrames`·`contradictionFrame`·`assumptionFrame`·`netChoices`·`binaryReason`·`deadEnd`·`splitOutcome`·`inPart`(모듈 안에만), `explainForcing`·`explainNet`(내보냄). 기준 복사본과 블록 diff: **한 줄만 다름** — `singlesFrames`의 JSDoc 타입 경로 `import("./logic/forcing.js")` → `import("../logic/forcing.js")`(파일 위치가 바뀌어 타입 검사가 가리키는 같은 `ForcingTrace`를 그대로 찾게 함, 실행 코드 아님).
- 요약 글: `briefRule`의 forcingNet 분기 본문 → `briefForcingNet(step)`, forcing → `briefForcing(step)`(본문 글자 그대로 — 블록 diff 0). 둘 다 guard 뒤 항상 글을 돌려주므로 `return brief*(step)` 한 줄. 순서 그대로: 요약은 petals → skLoop → **forcingNet → forcing**, 자세히(`lessonOf`)는 kite → petals → **forcing → forcingNet** → skLoop(diff 0).
- 공용 경계: 새로 `shared.js`로 옮긴 것 없음. `forcing.js`는 `shared.js`의 `candidateConflict`·`houseOf`·`holders`·`name`·`cellList` 등 기존 공용을 import하고 `logic/grid.js`·`logic/step.js`만 더 import(순환·동적 import 없음). 공개 파일에서 안 쓰게 된 import `candidateConflict`·`holders`·`houseOf`·`name`을 뺐다.
- 보존한 내용: 첫 가정 장면(`pivot`·`assumed-in`), 싱글 장면마다 앞 placements(+분기면 `earlier` = 처음 가정의 placements)로 막는 후보 찾기 → 막는 후보 `assumed-in`·막힌 후보 `assumed-out`(blockers Map 삽입 순서), 같은 칸이면 "그 칸의 …", 칸/단위 모순 문장과 `처음 가정이 모순을…`/`이 경우에는 모순이…`, 네트 분기의 `shared`(처음 가정이 지운 후보) 유지·`keepShared`, 경우 i의 거두기 문장, 구간 `part` 제목·detail(첫 가정·분기·경우 1·경우 2·결론), 같은/다른 모순의 `splitOutcome` 문장, 결론 장면.
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0.
- 미실행 갈래 코드 단위 확인: 코퍼스만의 V8 coverage에서 `forcing.js` 실행 안 된 범위는 기준의 1582(`forcingEvidence` 공통 단위 없음 `""`)·1601(`singlesFrames` 근거 없음 `: single`)·1642(`netChoices` 분기 없음 `[]`)·1646(`binaryReason` `return ""`)·1664(`splitOutcome` `return ""`)·1676(단위 분기 같은 모순)·1716(`explainNet` 분기 근거 없음 `""`)과 같은 7곳. **변이 비교**: 이 계열 40사례(실제 38 = forcing-chain 15·forcing-net 23 + 합성 `forcing-with-net`·`sk-loop-with-net`) × E1 변이 + 강제 증명 변이 16종(모순 칸↔단위, placements 하나·꼬리 뒤집기, units 모두 null·0, 분기 같은 모순(같은 객체·복제), 분기 단위 null·0, 분기 뒤집기·삭제, 경우마다 placements 하나, 분기 → 직접 모순, 증명 덧붙이기·빼기) — 2,145개, **다른 것 0**(오류를 담은 87개도 같은 오류). 같은 실행의 coverage로 7곳 중 4곳(1601·1642·1676·1716) 도달. 남은 3곳은 **공개 API로 닿지 않는다**: `binaryReason`·`splitOutcome`의 `return ""`는 `explainNet`이 분기 없는 증명에서 `choices[0][0]`으로 먼저 던지고(변이 `split-delete` 7개 오류 — 기준도 같은 오류), 요약은 자세히를 먼저 계산하므로 닿지 못함. 두 함수를 임시 사본에서 내보내 직접 부른 비교(입력 3종: 칸 모순·단위 모순·모순 없음, `netChoices` 포함 9호출)는 기준과 같음(`""`·`[]`). `forcingEvidence`의 `""`는 기하적으로 닿지 않음: 막는 후보(81칸 × 숫자)와 대체 후보(27단위 × 칸, 81칸 × 다른 숫자)의 충돌 조합 30,618개를 전수로 세어 공통 단위가 없는 경우 0. 검출력(확인 뒤 되돌림, `cmp` 같음): `splitOutcome` 단위 같은 모순 문장 공백 → `check` 통과(못 잡음)·변이 6개(`practice/forcing-net#1`·`easter/006` 분기 같은 모순, `practice/forcing-net#0` 분기 단위 0), `singlesFrames` 근거 없음 `: single` → `` ` ${single}` `` → `check` 통과·변이 169개(후보 0·placements 꼬리 뒤집기·units null·0), **`explainNet` 분기 근거를 `choices[0]` → `choices[1]`로 → `check` 통과**·변이 1개(`easter/011` 분기 단위 0) — 코퍼스가 실행하는 줄이지만 실제 사례에서 두 선택의 근거가 같아 기준 지문이 이 변경을 잡지 못한다(05F 참고).
- 줄 수: `hint-explanation.js` 684줄·28,932 B → 446줄·18,265 B · `forcing.js` 257줄·12,384 B.
- 시험(E2 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(90초). lint·typecheck·format:check 통과.

## E3 — SK 루프 (`js/core/explanation/sk-loop.js`)

- 결합 분석(기준 복사본 기준): `skExample` → `explainSkLoop`(마지막 예시 장면)·요약 skLoop(예시 문장). **요약 소비처는 `briefRule`의 skLoop 분기 하나**(체인·강제 증명은 부르지 않는다). `explainSkLoop` → `lessonOf`만. 둘 다 `UNITS`·`unitName`·`josa`·`onCands`와 `shared.js`의 `cellList`·`clue`·`frame`·`house`·`join`·`markList`·`pattern`만 쓰고, 체인·강제 증명 모듈과 공유하는 함수가 없다. `houseOf`는 SK 설명이 쓰지 않는다(설계서 §2의 "houseOf는 ALS·blossom·SK 계열"은 05D·05E 결합 분석에서 ALS·Blossom·강제 증명으로 확인됨 — SK 설명 코드에는 없다).
- 옮긴 것(착수 시 복사본 624~704줄 블록, 기준 `fee5c03` 1768~1848줄. 스크립트로 잘라 옮겼다, `export`만 더함 — 블록 diff 0): `skExample`(모듈 안에만), `explainSkLoop`(내보냄).
- 요약 글: `briefRule`의 skLoop 분기 본문 → `briefSkLoop(step)`(본문 글자 그대로 — 블록 diff 0, 예시가 없으면 `""`를 붙이는 것 그대로). guard 뒤 항상 글을 돌려주므로 `return briefSkLoop(step)` 한 줄. 순서 그대로: 요약 petals → **skLoop** → forcingNet → forcing → … → chain → nodes, 자세히 kite → petals → forcing → forcingNet → **skLoop** → chain → nodes(`lessonOf` diff 0). 합성 `synthetic/sk-loop-with-net`(자세히 forcingNet·요약 skLoop)·`forcing-with-net`·`fish-with-chain`이 `check`에서 같음.
- 공개 파일에서 안 쓰게 된 import `UNITS`·`cellList`·`house`·`join`·`pattern`을 뺐다. `sk-loop.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환·동적 import 없음).
- 보존한 내용: 모서리(`anchors`) 단서 장면과 선택한 칸 수, 덮개 단위마다(`step.visual.units` 순서) 덮개 숫자(`locks` 필터 순서)·최대 칸 수 장면, 전체 덮개 자리 수·바깥 후보 장면, 예시(덮개 단위마다 제거 후보를 모아 한 칸에서 가장 많이 지우는 단위를 고르는 `sort` — 같으면 앞 단위)와 그 장면의 칸(선택한 칸 중 그 단위 + 제거 칸 `pattern`)·후보, 예시 없음 → 장면 없음(`[]`)·요약 끝 `""`.
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0.
- 미실행 갈래 코드 단위 확인: 코퍼스만의 V8 coverage에서 `sk-loop.js` 실행 안 된 범위는 기준의 1782(`skExample` `return null`)·1846(`explainSkLoop` 예시 없음 `[]`)·2027(요약 예시 없음 `""`)과 같은 3곳. **변이 비교**: 이 계열 6사례(실제 sk-loop 5 + 합성 `sk-loop-with-net`) × 공용·체인·강제 증명 변이 + SK 변이 10종(locks 뒤집기·비움·숫자 바꾸기, anchors 뒤집기, 제거를 선택한 칸 안으로만·칸마다 하나·뒤집기, 선택한 칸에 제거 칸 더하기, units 뒤집기·비움) — 313개, **다른 것 0**(오류 13개 같은 오류). 같은 실행의 coverage에서 `sk-loop.js` 실행 안 된 범위 0(3곳 모두 도달 — 제거 비움·밀기·바깥 제거 빼기·locks 비움·units 비움에서 예시가 없어진다). 검출력(확인 뒤 되돌림, `cmp` 같음): 예시 없음 `[]` → `[frame("")]` → `check` 통과(못 잡음)·변이 32개, 요약 `""` → `" "` → `check` 통과·변이 39개(`practice/sk-loop#0` 제거 비움·밀기·units 비움·locks 비움·바깥 제거 빼기 등).
- 줄 수: `hint-explanation.js` 446줄·18,265 B → 361줄·14,397 B · `sk-loop.js` 100줄·5,140 B.
- 시험(E3 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(87초). lint·typecheck·format:check 통과.

## 기술 부채(이번 범위 밖, 05F 또는 AICO-09로 이관)

- 검증 도구 실행 비용: unit 전체 89초(05A) → 121초(05B), 새 도구 시험이 코퍼스 전체를 두 번 더 돈다.
- `write` 안전장치의 `git status` 실패 처리: Git 명령 자체가 실패할 때의 처리·메시지가 시험으로 고정되지 않았다.
- 국소 비교(`--only` 접두 일치)가 일부 사례를 빠뜨릴 수 있다 — 접두로 고른 범위 밖의 사례(같은 해법의 다른 원천 등)는 보지 않으므로 국소 비교만으로 PASS를 주지 않고 전체 `check`·`diff`를 함께 돈다.
- 이번 세션에서는 도구를 고치지 않는다.
- 05D 기록의 수치 차이: PR #122 본문은 변이 비교를 "1,760개"로, 05D CURRENT(`96fed8a`)는 D1 495개 + D2 1,155개 = 1,650개로 적었다. 차이 110개의 실제 근거(따로 센 실행이 있었는지)는 05D 스크립트가 남아 있지 않아 이 세션에서 확인할 수 없다 — 05F에서 근거를 확인하거나 정정한다(05E는 이 수치를 고치지 않는다).
- 05D가 남긴 합성 검증 결과(요약 guard 실패 갈래·`alsLinks ?? []`)는 그대로 유효하다. 05E는 그 모듈(`colors.js`·`sets.js`)을 바꾸지 않는다.
