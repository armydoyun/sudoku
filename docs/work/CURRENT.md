# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05A 기록은 PR #119와 `b842687`의 이 파일, 04F 기록은 PR #117과 `fee5c03`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05B — 기초 해법과 Fish 계열 ([설계서](../AICO_05_BLUEPRINT.md) §4 05B) + 05A 후속(검증 도구 안전장치) |
| Status | IN PROGRESS — CP0·CP1(도구 안전장치) 완료, B1·B2 대기 |
| Branch | `claude/aico-05b-basic-fish` → `main` |
| Base SHA | `b842687` (PR #119 = AICO-05A 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | 첫 푸시 뒤 Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | B1(기초 해법) → B2(Fish·관련 패턴) → 최종 검증·FEATURE_MAP·계약 색인 → 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 05C 이후·UI 개편은 시작하지 않는다 |

## CP0 — 기준·영향 범위

- 선행 확인: PR #119(AICO-05A) 병합 `b842687`(REST로 확인: merged, 2026-12-08T15:55:05Z). 열린 PR 없음. 착수 시 main `b842687`.
- 대상 `js/core/hint-explanation.js` 2,188줄(05A 뒤). 공개 export 5개·소비처·내부 경로 금지 시험은 05A와 같다.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(54f8e913…, 248,175 B)은 **이 작업에서 만들거나 바꾸지 않는다**(sha256 전후 비교). `check` 1,418사례+참조 7 = 같음(착수 전 확인).
- 비교용 기준 워크트리: 착수 시 `js/`를 그대로 복사(`diff --base`용, 출력은 `fee5c03`과 같음 — 05A 병합 기록).

## CP1 — 05A 후속: 검증 도구 안전장치

- `write`: `--impl`이 Git 워크트리의 추적 파일이고 그 HEAD가 `--i-am-at-baseline`(약식 SHA 가능)과 같고, 코드 폴더(impl이 있는 폴더)에 변경·추적 안 된 파일이 없을 때만 쓴다. 기록에 `meta.baselineHead`(전체 SHA)를 남긴다. `--only`와는 거부(종료 2). `--out <파일>`은 다른 파일에 써서 도구를 확인할 때만 쓴다.
- `check`·`diff`: `--only`가 일치한 사례(참조 포함)를 하나도 못 찾으면 실패(종료 1). `check`는 `compareToBaseline`(시험 헬퍼)에 위임 — 전체 비교에서 **사라진 참조 해석 사례**·기준에 없는 참조 사례도 문제로 센다(전에는 사례 id만 봤다).
- 참조 해석 전용 사례(`snapshotRefCase`)가 호출마다 입력 `visual` 불변을 확인한다(`changed` 목록, 지문은 그대로 — 기준 지문 파일 불변). `diff`도 기준·지금의 입력 변경을 비교.
- 시험 `unit/hint-explanation-baseline-tool` 9개: write 성공(임시 Git 저장소·`--out`, 기준 지문과 같은 사례), write 거부 4가지(`--only`·HEAD 불일치/없는 커밋·변경·추적 안 된 파일·Git 밖·이미 있음), diff 0개 실패, 비교 계약 2, 참조 입력 불변(변이 포함).
- 확인: 착수 전후 `check` 1,418+7 같음, 기준 지문·play-render 골든 sha256 불변.
