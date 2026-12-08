# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05E 기록은 PR #123과 `96bee63`의 이 파일, 05D는 PR #122와 `96fed8a`, 05C는 PR #121과 `3e7ece4`, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05F — 공개 조립·전체 동등성 최종 검토 ([설계서](../AICO_05_BLUEPRINT.md) §4 05F) |
| Status | IN PROGRESS — F0 착수 |
| Branch | `claude/practical-edison-dfqgkw` → `main` |
| Base SHA | `96bee63` (PR #123 = AICO-05E 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | 첫 푸시 뒤 Draft 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | F1 공개 조립·import graph 검토 → F2 대표 합성 사례 → F3 도구 부채 → F4 전체 검증·결과 문서 |

## F0 — 기준·영향 범위

- 선행 확인: PR #123(AICO-05E) `merged: true`, 병합 커밋 `96bee63` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 시작.
- 기준 비교는 이번에는 **실제 Git 워크트리**(`git worktree add <scratchpad>/base fee5c030ffe31ba85b286ac5387b56d1cb067a4a`)로 한다 — 05B~E의 "착수 시 `js/` 복사본" 한계를 없앤다.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 이 작업에서 만들거나 바꾸지 않는다(전후 sha256 비교).
- 대상: `js/core/hint-explanation.js` 361줄(공개 API·`lessonOf`·`briefRule`·`resultFrame`·`lessonBasis`·`explainStepForDetail`). 줄 수를 줄이려는 추가 추출은 하지 않는다. 검증 도구 `tools/hint-explanation-baseline.mjs`·`tests/helpers/hint-explanation-snapshot.mjs`·`tests/unit/hint-explanation-baseline-tool.test.mjs`.
- 범위 밖: 제품 동작·설명 문구·해법·증명·UI·HTML/CSS·저장 포맷, AICO-06, UI 개편.
