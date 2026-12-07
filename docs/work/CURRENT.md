# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-02 — 기능별 테스트 구조 및 실행 효율 ([설계서](../AICO_02_BLUEPRINT.md)) |
| Status | IN PROGRESS — CP0·CP1 완료, CP2 진행 |
| Branch | `claude/zen-johnson-r3zljy` → `main` (설계서의 `refactor/aico-02` 대신 세션이 지정한 브랜치) |
| Base SHA | `c9d0294` (main, PR #103 = 설계서 병합 확인) |
| 검증 대상 SHA | 아직 없음(최종 HEAD의 CI가 권위) |
| PR | Draft — 상태·CI의 권위는 GitHub |
| 다음 | CP2 build.test 기능별 분리 |

## CP0 기준선 (변경 없는 `c9d0294`)

환경: Node 22.23.5 · Playwright 1.63.0(Chromium 1243) · 4 vCPU / 16GB · `node --test --test-reporter=tap "tests/browser/*.test.mjs"`(기본 동시성). `npm ci`·Chromium 준비는 측정 밖.

- 전체 browser: **171 실행 · 171 PASS · fail 0 · skipped 0 · todo 0**, 벽시계 **236.5s**(첫 측정 1회). 실행 이름 다중집합은 정렬한 목록으로 보관했다(중복 이름 0).
- `build.test.mjs`: 줄 시작 `test(` 99 + 들여쓴 `test(` 3(반복문 3개 → viewport별 동적 등록) = 102 선언. 반복 등록까지 합쳐 build 파일의 실제 실행 수는 다른 5개 파일(convenience 5 등)을 뺀 값이다.
- 조건부 skip: `storage.test.mjs`의 `t.skip`(관리자 정책이 `file://`을 막을 때만) — 이 환경에서는 skip 0.
- 대표 국소(같은 환경, 단일 측정): `--test-name-pattern="다중 선택|후보 메모" build.test.mjs` 7개 PASS 18.1s · `"힌트 장면 바"` 1개 PASS 1.5s.
- 미측정(UNKNOWN): 최대 동시 브라우저 수·메모리.

## CP1 공용 실행 환경

`tests/browser/helpers/single-file.mjs`의 `singleFileSuite(name)` — 여섯 suite의 글자 단위로 같던 `before`/`after`(임시 폴더 → 단일 HTML 빌드 → index.html만 응답하는 127.0.0.1 서버 → Chromium)를 한 곳으로. 계약은 `env.{dir,html,origin,browser,server}`뿐. 파일마다 자기 임시 폴더·포트(0)·브라우저를 가진다. `openApp`/`openProfile`/`openOn`/PWA(`pages`)/다중 탭·`file://`(`storage`)은 손대지 않았다. 테스트 본문은 `origin`→`env.origin`, `browser`→`env.browser`, `dir`→`env.dir` 치환만.

## 재개

에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존, reset·force push 금지, 끝낸 CP는 반복하지 않는다. AICO-03·제품 리팩토링은 조율자 검토 전 시작하지 않는다.
