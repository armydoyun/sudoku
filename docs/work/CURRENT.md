# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05C 기록은 PR #121과 `3e7ece4`의 이 파일, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05D — 색칠·Medusa·ALS·Sue de Coq·Death Blossom ([설계서](../AICO_05_BLUEPRINT.md) §4 05D) |
| Status | IN PROGRESS — D0 |
| Branch | `claude/aico-05d-colors-sets` → `main` |
| Base SHA | `3e7ece4` (PR #121 = AICO-05C 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | Draft 하나를 계속 쓴다(첫 push 뒤 생성). 상태·CI·머지의 권위는 GitHub |
| 다음 | D1 색칠·Medusa → D2 ALS·Sue de Coq·Death Blossom → 최종 검증. 05E·UI 개편은 시작하지 않는다 |

## D0 — 기준·영향 범위

- 선행 확인: PR #121(AICO-05C) `merged: true`, 병합 커밋 `3e7ece4` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 시작.
- 대상 `js/core/hint-explanation.js` 1,371줄·69,009 B(05C 뒤). 이번 범위: "색칠" 구간(`conflictReason`·`candidateConflict`·`colorPropagation`·`colorTrapWitnesses`·`colorTrap`·`explainColors`·`medusaGroups`·`medusaConflict`·`explainMedusa`), "묶음(ALS)" 구간(`alsFrame`·`explainAls`·`explainAlsChain`·`explainSueDeCoq`), `explainBlossom`, `briefRule`의 petals·simple-colors·3d-medusa·als-xz·als-chain·sue-de-coq 분기 본문.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 **이 작업에서 만들거나 바꾸지 않는다**(전후 sha256 비교). 착수 전 `check` 1,418사례+참조 7 = 같음(15.9초).
- 비교용 기준 복사본: 착수 시 `js/`를 그대로 scratchpad에 복사(`diff --base`·변이 비교용, 출력은 `fee5c03`과 같음).
- 이 계열 실제 사례 32개: simple-colors 5·3d-medusa 6·als-xz 5·als-chain 5·sue-de-coq 5·death-blossom 6.

## 기술 부채(05B 후속 — 이번 범위 밖, 05F 또는 AICO-09로 이관)

- 검증 도구 실행 비용: unit 전체 89초(05A) → 121초(05B), 새 도구 시험이 코퍼스 전체를 두 번 더 돈다.
- `write` 안전장치의 `git status` 실패 처리: Git 명령 자체가 실패할 때의 처리·메시지가 시험으로 고정되지 않았다.
- 국소 비교(`--only` 접두 일치)가 일부 사례를 빠뜨릴 수 있다 — 접두로 고른 범위 밖의 사례(같은 해법의 다른 원천 등)는 보지 않으므로 국소 비교만으로 PASS를 주지 않고 전체 `check`·`diff`를 함께 돈다.
- 이번 세션에서는 도구를 고치지 않는다.
