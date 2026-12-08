# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05D 기록은 PR #122와 `96fed8a`의 이 파일, 05C는 PR #121과 `3e7ece4`, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05E — 체인·강제 증명·SK 루프 ([설계서](../AICO_05_BLUEPRINT.md) §4 05E) |
| Status | IN PROGRESS — E0 착수 |
| Branch | `claude/wizardly-dijkstra-ecws25` → `main` |
| Base SHA | `96fed8a` (PR #122 = AICO-05D 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | 첫 푸시 뒤 Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | E1 체인 → E2 강제 증명 → E3 SK 루프 → 최종 검증. 05F·UI 개편은 시작하지 않는다 |

## E0 — 기준·영향 범위

- 선행 확인: PR #122(AICO-05D) `merged: true`, 병합 커밋 `96fed8a` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 다시 시작.
- 대상 `js/core/hint-explanation.js` 957줄·45,243 B(05D 뒤). 이번 범위: "체인" 구간(`ChainNode`·`single`·`nodeName`·`placeOf`·`placeIn`·`nodeMarks`·`sameCell`·`linkUnit`·`strongText`·`weakText`·`meetPlace`·`bothEndsText`·`sameLink`·`linkFrames`·`chainEnd`·`explainChain`·`explainKite`·`explainNodeChain`), 강제 증명(`contradictionText`·`forcingEvidence`·`singlesFrames`·`contradictionFrame`·`assumptionFrame`·`explainForcing`·`netChoices`·`binaryReason`·`deadEnd`·`splitOutcome`·`inPart`·`explainNet`), SK 루프(`skExample`·`explainSkLoop`), `briefRule`의 skLoop·forcingNet·forcing·kite·chain·nodes 분기 본문.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 **이 작업에서 만들거나 바꾸지 않는다**(전후 sha256 비교). 착수 전 `check` 1,418사례+참조 7 = 같음(19.6초).
- 비교용 기준 복사본: 착수 시 `js/`를 그대로 scratchpad에 복사(`diff --base`·변이 비교용, 출력은 `fee5c03`과 같음).
- 이 계열 실제 사례 130개: skyscraper 8·two-string-kite 7·x-chain 5·xy-chain 20·aic 36·grouped-aic 6·continuous-loop 5·forcing-chain 15·forcing-net 23·sk-loop 5. 합성 우선순위 사례 3개(`synthetic/sk-loop-with-net` — 자세히 forcingNet 먼저·요약 skLoop 먼저, `synthetic/forcing-with-net` — 자세히 forcing 먼저·요약 forcingNet 먼저, `synthetic/fish-with-chain` — 자세히 chain 먼저·요약 Fish 먼저; 실제 사례로 세지 않음).

## 기술 부채(이번 범위 밖, 05F 또는 AICO-09로 이관)

- 검증 도구 실행 비용: unit 전체 89초(05A) → 121초(05B), 새 도구 시험이 코퍼스 전체를 두 번 더 돈다.
- `write` 안전장치의 `git status` 실패 처리: Git 명령 자체가 실패할 때의 처리·메시지가 시험으로 고정되지 않았다.
- 국소 비교(`--only` 접두 일치)가 일부 사례를 빠뜨릴 수 있다 — 접두로 고른 범위 밖의 사례(같은 해법의 다른 원천 등)는 보지 않으므로 국소 비교만으로 PASS를 주지 않고 전체 `check`·`diff`를 함께 돈다.
- 이번 세션에서는 도구를 고치지 않는다.
- 05D 기록의 수치 차이: PR #122 본문은 변이 비교를 "1,760개"로, 05D CURRENT(`96fed8a`)는 D1 495개 + D2 1,155개 = 1,650개로 적었다. 차이 110개의 실제 근거(따로 센 실행이 있었는지)는 05D 스크립트가 남아 있지 않아 이 세션에서 확인할 수 없다 — 05F에서 근거를 확인하거나 정정한다(05E는 이 수치를 고치지 않는다).
- 05D가 남긴 합성 검증 결과(요약 guard 실패 갈래·`alsLinks ?? []`)는 그대로 유효하다. 05E는 그 모듈(`colors.js`·`sets.js`)을 바꾸지 않는다.
