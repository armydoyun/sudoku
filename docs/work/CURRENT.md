# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05A 기록은 PR #119와 `b842687`의 이 파일, 04F 기록은 PR #117과 `fee5c03`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05B — 기초 해법과 Fish 계열 ([설계서](../AICO_05_BLUEPRINT.md) §4 05B) + 05A 후속(검증 도구 안전장치) |
| Status | IN REVIEW 준비 — CP0~CP4 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `claude/aico-05b-basic-fish` → `main` |
| Base SHA | `b842687` (PR #119 = AICO-05A 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | Draft [#120](https://github.com/armydoyun/sudoku/pull/120) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 05C 이후·UI 개편은 시작하지 않는다 |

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

## CP2 — B1 기초 해법 (`js/core/explanation/basic.js`)

- 옮긴 것(글자 그대로, 기준 파일과 함수 본문 비교로 확인): `pastClues`(싱글 계열만 쓰던 헬퍼)·`explainFullHouse`·`explainNakedSingle`·`explainHiddenSingle`·`explainIntersection`·`explainSubset`.
- 요약 글: `briefRule`의 해당 분기 본문 5개를 같은 모듈의 `briefIntersection`·`briefFullHouse`·`briefNakedSingle`·`briefHiddenSingle`·`briefSubset`으로 옮겼다(본문만 — 들여쓰기만 다름).
  **guard와 분기 순서는 공개 파일 `briefRule`에 그대로** 남아 한 줄로 부른다(`if (… guard …) return briefX(…)`; 조건식은 기존 글자 그대로). full과 brief의 dispatch 순서·fallback(`SUMMARY[technique]`)은 바뀐 것 없음.
- 공개 파일에 남긴 것: `lessonOf`(자세히 dispatch)·`explainStep`의 히든 싱글 별도 결과 문장·`explainStepForDetail`의 요약에서 확정 칸 숨김(hidden-single)·BUG+1 후보 복원·`resultFrame`·`keyOf`·`uniqueBy`.
- 새 공용 헬퍼 없음(`shared.js` 그대로). 새 모듈은 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환 없음).
- 비교: `check` 1,418+7 같음, `diff --base`(착수 시 `js/` 복사) 다른 사례 0. 기준 지문 파일 sha256 불변. 줄 수 2,188 → 1,961 · basic.js 270줄.
- 시험(같은 HEAD): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence` 129/129.

## CP3 — B2 Fish 및 관련 패턴 (`js/core/explanation/fish.js`)

- 옮긴 것(글자 그대로, 기준 파일과 함수 본문 비교로 확인): `FISH`(finned 설명만 쓰던 상수)·`explainFish`(일반 Fish·Franken Swordfish)·`explainFinnedFish`(Finned/Sashimi)·`explainRemotePairs`·`explainEmptyRectangle`.
- 요약 글 본문 4개를 `briefFish`·`briefFinnedFish`·`briefRemotePairs`·`briefEmptyRectangle`로 옮겼다. guard·분기 순서는 `briefRule`에 그대로: finned/sashimi는 `fin`(역할 `b` 후보)이 있을 때만 부르고 없으면 기존처럼 다음 분기로 떨어진다. 빈 사각형(단위 2+·링크·제거)·리모트 페어(칸 4+·숫자 2+) guard도 글자 그대로.
- 지느러미 없는 finned: 자세히(`explainFinnedFish`)가 `fins[0].cell`에서 던지는 기존 오류 그대로(요약도 full을 먼저 계산하므로 같은 오류) — `synthetic/finned-without-fin` 지문이 오류를 담고 있다.
- 새 공용 헬퍼 없음, `shared.js` 재사용(`cellList`·`commonHouse`·`count`·`frame`·`house`·`lineKind`·`name`·`targetCells`·`unitList`). 순환 없음(`fish.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import).
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0, 기준 지문 파일 sha256 불변. 줄 수 1,961 → 1,793 · 공개 파일 약 93KB · fish.js 204줄.
- guard·fallback 코드 단위 확인(코퍼스에 없는 경로): 기초·Fish 계열 23종 사례 × 변이 11종(placements·units·links·eliminations 비움, fin 제거, cells 3칸, digits 0·1개, chain 추가, cands 비움) 1,012개를 기준 복사본과 현재 코드로 `snapshotCase` 비교 — 다른 사례 0(오류로 끝난 160개도 같은 오류, 요약이 SUMMARY로 떨어진 12개 포함). 임시 스크립트라 저장소에 넣지 않았다.
- V8 미실행 34범위(CORPUS §1)는 이 계열 코드에 하나도 없다(범위의 해당 줄은 공용 `count`·`strongReason`·`resultFrame`, Wing 이후 해법, 요약의 SK 예시·kite·ALS 사슬) — 그 갈래들은 05B에서 건드리지 않았다.

## CP4 — 최종 검증 (코드 HEAD `079117c` — 이후는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과.
- unit **525/525**(121초, 같은 컨테이너 4코어 1회). 05A 최종 516 + 새 도구 시험 9. 05A 기록(89초)보다 약 32초 길다 — 새 시험 파일이 코퍼스 전체를 두 번 더 돈다(write 성공·diff 0개, CPU 약 45초). 간헐 실패 없음(해결됐다는 뜻은 아니다).
- browser **189/189**(4분 47초): `hint`·`hint-scene`·`play-render`·`learning`·`learning-flows` 포함 전체. 기존 DOM 스냅숏·`play-render.golden.json` 기대값 불변(sha256 전후 같음).
- 설명 출력: `check` 1,418사례+참조 7 기준과 같음, `diff --base`(착수 시 `js/` 복사) 다른 사례 0. 기준 지문 파일(sha256 `54f8e913…`, 248,175 B) 불변 — 이 작업에서 `write`를 기준 지문 파일에 실행하지 않았다(성공 사례는 시험이 임시 `--out`으로 확인).
- 기존 시험 파일·fixture·단언·timeout 변경 0(`git diff origin/main --stat -- tests/`: 새 시험 파일 1개와 헬퍼 `hint-explanation-snapshot.mjs`만).
- build·build:pages: 배포본 `deploy/index.html` **468,645 B**(pages 468,701 B), 05A 468,333 B(+312 — 모듈 경계 import/export 문), 한도 819,200 B 안.
- 구조: `hint-explanation.js` 2,188줄·115,165 B → 1,793줄·92,936 B. `explanation/` basic 270 · fish 204 · refs 134 · shared 76줄. 순환·동적 import·registry 없음.
- 미검증·남은 위험: V8 미실행 34범위는 이 계열 코드에 없다(위 CP3). briefRule guard 실패 갈래(요약이 SUMMARY로 떨어지는 길)는 실제 판 사례가 0이라 출력 비교로는 지켜지지 않고, 조건식을 글자 그대로 둔 것과 변이 비교로 확인했다. `dump`의 `--only` 0개는 여전히 통과한다(요구 범위 밖). 새 시험의 CI 시간 +약 30초.
