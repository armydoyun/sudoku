# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-02 — 기능별 테스트 구조 및 실행 효율 ([설계서](../AICO_02_BLUEPRINT.md)) |
| Status | IN PROGRESS — CP0~CP4 로컬 검증 완료, 최종 HEAD CI 대기 |
| Branch | `claude/zen-johnson-r3zljy` → `main` (설계서의 `refactor/aico-02` 대신 세션이 지정한 브랜치) |
| Base SHA | `c9d0294` (main, PR #103 = 설계서 병합 확인) |
| 검증 대상 SHA | 아직 없음(최종 HEAD의 CI가 권위) |
| PR | Draft — 상태·CI의 권위는 GitHub |
| 다음 | 최종 HEAD의 CI 통과 확인 후 Draft 해제(자동 머지 금지), 조율자 검토. AICO-03은 그 뒤 |

## CP0 기준선 (변경 없는 `c9d0294`)

환경: Node 22.23.5 · Playwright 1.63.0(Chromium 1243) · 4 vCPU / 16GB · `node --test --test-reporter=tap "tests/browser/*.test.mjs"`(기본 동시성). `npm ci`·Chromium 준비는 측정 밖.

- 전체 browser: **171 실행 · 171 PASS · fail 0 · skipped 0 · todo 0**, 벽시계 **236.5s**(첫 측정 1회). 실행 이름 다중집합은 정렬한 목록으로 보관했다(중복 이름 0).
- `build.test.mjs`: 줄 시작 `test(` 99 + 들여쓴 `test(` 3(반복문 3개 → viewport별 동적 등록) = 102 선언. 반복 등록까지 합쳐 build 파일의 실제 실행 수는 다른 5개 파일(convenience 5 등)을 뺀 값이다.
- 조건부 skip: `storage.test.mjs`의 `t.skip`(관리자 정책이 `file://`을 막을 때만) — 이 환경에서는 skip 0.
- 대표 국소(같은 환경, 단일 측정): `--test-name-pattern="다중 선택|후보 메모" build.test.mjs` 7개 PASS 18.1s · `"힌트 장면 바"` 1개 PASS 1.5s.
- 미측정(UNKNOWN): 최대 동시 브라우저 수·메모리.

## CP1 공용 실행 환경

`tests/browser/helpers/single-file.mjs`의 `singleFileSuite(name)` — 여섯 suite의 글자 단위로 같던 `before`/`after`(임시 폴더 → 단일 HTML 빌드 → index.html만 응답하는 127.0.0.1 서버 → Chromium)를 한 곳으로. 계약은 `env.{dir,html,origin,browser,server}`뿐. 파일마다 자기 임시 폴더·포트(0)·브라우저를 가진다. `openApp`/`openProfile`/`openOn`/PWA(`pages`)/다중 탭·`file://`(`storage`)은 손대지 않았다. 테스트 본문은 `origin`→`env.origin`, `browser`→`env.browser`, `dir`→`env.dir` 치환만.

## CP2·CP3 분리 결과

`browser/build.test.mjs`(102 선언) 삭제 → 7개 파일. 선언 수: home 15 · play 28 · hint 11 · hint-scene 18 · learning-flows 13 · lifecycle 7 · layout 10(합 102; 반복문 3개는 viewport별 동적 등록 그대로). 낮은 수준 헬퍼는 `tests/browser/helpers/app.mjs`(`createOpenApp(env)`·`SEED`·`openPuzzle`·`waitBoard`·`waitHint`·`cell`·`boardDigits`·`chip`·`hintText`·`hintFeedback`·`overlayCount`·`savePractice`·`chooseTechnique`·`solveAll`·`openCustomTab`·`chooseDifficulty`), 둘 이상의 파일이 쓰는 것만. `openOn`(home)·`openHintFixture`·`peekCells`·`multiStepGame`·픽셀/타임라인 도우미(hint-scene)·`arrowTo`(play)는 쓰는 파일에 남겼다. `import.meta.url` 상대 경로(esbuild 단독 번들·`storage-v3.json`)는 같은 `tests/browser/`에서 그대로 유효.
FEATURE_MAP·DESIGN_SYSTEM의 `browser/build` 참조를 새 파일로 고쳤다(과거 설계·인수인계 문서는 원문 보존).

## 검증 (로컬, 같은 환경)

| 항목 | 이전(`c9d0294`) | 이후 |
| --- | --- | --- |
| browser 파일 수 | 7 | 13 |
| 실행 테스트 | 171 PASS · fail/skip/todo 0 | 171 PASS · fail/skip/todo 0 |
| 실행 이름 다중집합 | — | **기준선과 동일**(정렬 diff 0) |
| 전체 `test:browser` 벽시계 | 236.5s | 219.8s (1회) |
| 대표 국소 "다중 선택\|후보 메모" | build 7개 18.1s | play+layout 7개 11.5s (play 단독 4개 11.3s) |
| 대표 국소 "힌트 장면 바" | build 1개 1.5s | hint-scene 1개 1.5s |

본문 보존: 원본 `build.test.mjs`의 줄 다중집합과 새 파일들의 줄 다중집합(원본 `origin`/`browser`/`dir`로 되돌려 비교)을 대조했다 — 원본에만 있는 줄은 이동한 `before`/`after`·`SEED`·헬퍼 선언(`export`·팩토리화)뿐이고 테스트 본문 줄은 누락 0. lint·tsc·prettier·unit 369 통과.

## CP4 성능·회귀 게이트 (같은 4 vCPU/16GB, 같은 명령, 1초 간격 샘플링)

| 실행 | 벽시계 | 테스트 | 최대 Chromium 프로세스 | 최대 사용 메모리 |
| --- | --- | --- | --- | --- |
| 이전 `c9d0294` ×2 | 236.5s · 257.2s | 171 PASS | UNKNOWN · 12 | UNKNOWN · 1672MB |
| 이후 ×3 | 219.8s · 223.3s · 222.6s | 171 PASS | 12 | 1709MB |

중앙값 이전 ≈ 246.9s(2회라 잡음 큼) → 이후 222.6s: 15% 악화 기준에 해당 없음, 실패·간헐 실패 0. 파일 수 7→13으로 build·Chromium 시작은 6→12회가 됐지만 기본 동시성(3)에서 가장 긴 단일 파일(build 약 3분 → 최대 28개 파일)이 쪼개져 오히려 짧아졌다. 동시성 조정·타임아웃·재시도 변경 없음. 국소 실행 비용: 같은 테스트 수 7개 비교에서 18.1s → 11.5s(두 파일 지정), 파일 하나만 쓰면 4개 11.3s — 테스트 수가 달라 토큰 절감의 증거로 쓰지 않는다(탐색 비용은 측정하지 않음, UNKNOWN).

변경 범위: `c9d0294` 대비 제품 JS/CSS/HTML·빌드·의존성·CI 0(`tests/browser/**`·`docs/**`만).

## 재개

에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존, reset·force push 금지, 끝낸 CP는 반복하지 않는다. AICO-03·제품 리팩토링은 조율자 검토 전 시작하지 않는다.
