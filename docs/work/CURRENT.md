# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05E 기록은 PR #123과 `96bee63`의 이 파일, 05D는 PR #122와 `96fed8a`, 05C는 PR #121과 `3e7ece4`, 05B는 PR #120과 `4d1576a`, 05A는 PR #119와 `b842687`). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05F — 공개 조립·전체 동등성 최종 검토 ([설계서](../AICO_05_BLUEPRINT.md) §4 05F) |
| Status | IN REVIEW — F0~F4 완료, 조율자 최종 검토(CONDITIONAL PASS, 기준 `ca6fc89`) P2 보완 F5 완료, 최종 HEAD CI 확인 전 |
| Branch | `claude/practical-edison-dfqgkw` → `main` |
| Base SHA | `96bee63` (PR #123 = AICO-05E 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | [#124](https://github.com/armydoyun/sudoku/pull/124) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → 조율자 재검토(자동 머지 금지). AICO-06·UI 개편은 시작하지 않는다 |

## F0 — 기준·영향 범위

- 선행 확인: PR #123(AICO-05E) `merged: true`, 병합 커밋 `96bee63` = `origin/main` HEAD(착수 시 fetch·GitHub API로 확인). 브랜치는 그 커밋에서 시작.
- 기준 비교는 이번에는 **실제 Git 워크트리**(`git worktree add <scratchpad>/base fee5c030ffe31ba85b286ac5387b56d1cb067a4a`)로 한다 — 05B~E의 "착수 시 `js/` 복사본" 한계를 없앤다.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`)·`play-render.golden.json`(`aec98434…`)은 이 작업에서 만들거나 바꾸지 않는다(전후 sha256 비교).
- 대상: `js/core/hint-explanation.js` 361줄(공개 API·`lessonOf`·`briefRule`·`resultFrame`·`lessonBasis`·`explainStepForDetail`). 줄 수를 줄이려는 추가 추출은 하지 않는다. 검증 도구 `tools/hint-explanation-baseline.mjs`·`tests/helpers/hint-explanation-snapshot.mjs`·`tests/unit/hint-explanation-baseline-tool.test.mjs`.
- 범위 밖: 제품 동작·설명 문구·해법·증명·UI·HTML/CSS·저장 포맷, AICO-06, UI 개편.

## F1 — 공개 조립·의존 관계 최종 검토

- **공개 API 5개와 소비처**(실제 `import` 문 검색, 기준 `fee5c03` 워크트리와 같음): `explainStep` ← `ui/technique.js`·`ui/quiz.js`(+ 시험 `unit/logic`·`unit/practice`), `explainStepForDetail` ← `ui/play-hint-frames.js`·`hint-preview/main.js`(+ `unit/practice`), `collectGroups`·`parseHintRefs` ← `ui/hint-scene.js`(+ `unit/hint`), `isExpertTechnique` ← 제품 소비처 없음(공개 파일 안 `explainStepForDetail`과 시험 `unit/practice`·동등성 도구). 제품에서 `explanation/*`를 직접 import하는 파일 0(UI·코어 해법·hint-preview 모두 공개 파일만).
- **공개 파일 책임**(기준과 글자 비교): `lessonOf`·`resultFrame`·`resultText`·`lessonBasis`·`FOCUSED_RESULT`·`explainStep`·`explainStepForDetail`·`isExpertTechnique`·`keyOf`·`uniqueBy`는 기준 `fee5c03`의 같은 함수와 **본문이 글자까지 같다**. `briefRule`은 최상위 guard 30개의 조건식·순서가 기준과 같고(espree로 조건식 원문 비교), 달라진 것은 분기 본문이 해법 모듈 함수 호출로 바뀐 것과, 안쪽 guard 세 곳(Medusa `contradiction`, ALS-XZ `x !== undefined && …`, ALS 체인 `labels.length >= 2`)이 해법 모듈 안으로 들어가 실패 시 `undefined`를 돌려주고 공개 파일이 `text !== undefined`로 이어 가는 것뿐이다(05D). 강제 네트의 `"contradiction" in proof`는 `briefForcingNet` 안(항상 글을 돌려줌).
  - 자세히(`lessonOf`): kite → petals → forcing → forcingNet → skLoop → chain → nodes → 해법 switch → 기본 두 장면. 요약(`briefRule`): petals → skLoop → forcingNet → forcing → 해법별 guard → chain → nodes → `SUMMARY`. 두 순서를 하나로 합치지 않는다. `explainStepForDetail`은 brief에서도 `explainStep`(full)을 먼저 계산하고 마지막 장면을 재사용, 히든 싱글 대상 칸 제외·BUG+1 후보 복원·전문가 체인 도입 장면 그대로.
  - 판단: 조립 책임(두 dispatch·결과 병합·모드)은 서로 얽혀 있고(결과 장면이 `lesson`과 `step.visual`을 함께 씀, brief가 full 결과를 재사용) 361줄로 한 번에 읽힌다 — 결과 조립을 따로 떼면 공개 파일과 새 모듈을 함께 읽어야 해서 문맥 이점이 없다. **추가 추출 없음.** 공개 파일 머리 주석에 이 파일이 맡는 책임(조립만)과 해법 모듈 위치를 두 줄 더했다(배포본은 minify라 크기 영향 없음).
- **import graph**(제품 `js/**/*.js` 정적 `import`/`export … from`, 임시 스크립트 — Tarjan SCC): 기준 104파일·391간선·SCC 102 → HEAD 115파일·431간선·SCC 113. 순환 SCC는 둘 다 기존 UI 하나(`ui/select.js`·`ui/dom.js`·`ui/components.js`, AICO-07 범위)뿐 — **새 순환 없음**. 동적 import는 기존 `bundle.js` 둘뿐. `core/` → `app/`·`ui/` 의존 0(기준·HEAD). `explanation/*`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(refs·shared는 `grid.js`만), 해법 모듈끼리 직접 import 0, 공개 파일을 import하는 내부 모듈 0. JSDoc 타입 import(`core/hint.js`·`logic/forcing.js`)는 실행 의존이 아니다.
  - 공개 파일의 전이 의존: 기준 23파일·5,259줄 → HEAD 34파일·5,546줄(+11 모듈·+287줄 — 모듈 머리 주석·import/export 문).
- **공용화 점검**(`shared.js` export 21개의 실제 import처): 20개는 둘 이상의 모듈이 쓴다. `strongReason`만 소비 모듈이 하나(`colors.js`)지만 기준에서도 공용 구간(기준 31~110줄)에 있던 것을 05A가 그대로 옮긴 것이고, 같은 판단 함수 `strongHouse`(W-Wing이 씀)의 글 형태라 함께 둔다 — 새로 공용화한 것이 아니어서 옮기지 않는다.
- **설계서 §2 정정**: "houseOf는 ALS·blossom·SK 계열" → 실제 공유는 ALS(`alsFrame` — ALS-XZ·ALS 체인)·Death Blossom(꽃잎 장면)·강제 증명(`forcingEvidence`). SK 설명은 `houseOf`를 쓰지 않는다(기준 `fee5c03`의 `houseOf(` 호출 1074·1521·1581줄도 같은 세 곳).

## F2 — 검증 민감도와 대표 합성 사례

- 근거 조사(각 병합 커밋의 CURRENT): 05B `4d1576a`(기초·Fish 변이 11종 1,012개, 이 계열에 미실행 범위 없음), 05C `3e7ece4`(Wing 24종 672개·유일해 30종 1,230개 — 554·556·562는 "후보 전부 511", 636은 "해법 칸 511", 873은 "행에 숫자 후보 더하기"), 05D `96fed8a`(색칠 45종 495개·ALS 55종 1,155개 — 909·932·968·993·997·1038·1078·2177, `alsLinks ?? []`은 AIC chain을 붙인 합성에서만), 05E `96bee63`(체인 51종 3,883·강제 16종 2,145·SK 10종 313 — 칸 밀기 `(cell + 40) % 81`, 모두 묶기 = 같은 상자 첫 다른 칸, `easter/011` 분기 단위 0, `practice/forcing-net#1` 분기 같은 모순). 그 스크립트는 저장소에 없어 **변이 정의를 다시 구현**했다(같은 정의·사례 id).
- 새 파일(시험 전용, 배포본 밖): `tests/helpers/hint-explanation-variants.mjs` — 민감도 사례 24개. 각 사례 = 실제 코퍼스 사례 id(`from`) + 변이 하나(결정적, `structuredClone` 뒤 변경 — 원래 사례 불변), id `synthetic/variant/<이름>`, kind `synthetic`(실제 사례로 세지 않음). `tests/fixtures/hint-explanation.variants.json`(24개 지문, 5,472 B) — **기준 SHA `fee5c03`의 실제 Git 워크트리 코드로 만들었다**(`write --variants --impl <worktree>/js/core/hint-explanation.js --i-am-at-baseline fee5c030…`, `meta.baselineHead` = fee5c03 전체 SHA). 지금 구현의 출력을 정답으로 쓰지 않았다. 기존 기준 지문(`54f8e913…`)·DOM 스냅숏은 그대로.
- 시험: `unit/hint-explanation-equivalence`에 1개 추가 — 코퍼스를 다시 만들지 않고 같은 파일이 이미 만든 사례(`now.corpus`)에서 변이를 만들어 지문 비교(사례 목록·순서·입력 불변 포함). 도구 `check`·`diff`·`dump`도 민감도 사례를 함께 본다. `write --variants`는 기준 지문과 같은 안전장치를 거친다.
- 기준 워크트리 대조: `diff --base <worktree>/js/core/hint-explanation.js --only synthetic/variant/` 24개 다른 것 0(원문 비교), `check` 1,418+7+민감도 24 같음.
- 사례와 닿는 갈래(기준 코드 inspector precise coverage, 사례별): W-Wing 근거 단위 없음 554·556·562 / UR 바닥 없음 636 / BUG 단위별 자리 수 873 / strongReason 근거 없음 107 / Simple Colors wrap 충돌 없음 968·trap 증인 없음 932 / Medusa 거짓 역할 b 993·`?? falseRole` 997·같은 칸 충돌 문장 909·충돌·빈칸 없음 1038(요약 SUMMARY) / ALS 단위 밖 1078·ALS-XZ 요약 guard 실패 → SUMMARY·ALS 체인 요약 guard 실패 → chain 요약·`alsLinks ?? []` 2177 / 체인 링크 근거 없음 1286·1295·묶음 약한 링크 전체 faint 1486·1499·kite '한 단위' 2097 / 니시오 근거 없음 1601·네트 분기 없음 1642(기존 오류 계약 — `proof.split.unit`에서 던짐)·같은 단위 모순 1676·분기 근거 없음 1716·**분기 단위 0(`easter/011`) — `choices[0]` 선택** / SK 예시 없음 1782·1846(`[]`)·2027(`""`).
- 미실행 범위(코퍼스+참조, 기준 코드, 인접 범위를 합치면 32 = CORPUS의 34): 민감도 사례로 26곳 도달. 남은 6곳: **56**(`count` ≥ 10) — ALS 묶음 칸을 10칸 이상으로 늘린 입력에서 공개 API로 닿지만(탐색 17,016입력 중 확인) 잘못된 묶음에서만 나는 숫자 표기라 CI에 넣지 않음. **123**(`resultFrame` `?? frame("")`) — `lessonOf`의 모든 갈래가 장면 하나 이상을 담은 배열 리터럴을 돌려주거나 던진다(espree로 해법 모듈 `explain*` 25개의 return 확인, 변이 17,016입력에서 빈 lesson 0) → 닿지 않음. **1582·1646·1664** — 05E 분석 그대로(공개 API로 닿지 않음: 기하 전수·`explainNet`이 먼저 던짐). **2313**(`mergedPart` `return null`) — 두 호출처가 `wings.length === 2`·`groups.size === 2`일 때만 부른다 → 닿지 않음.
- **검출력**(HEAD 코드 사본에 한 가지씩, 확인 뒤 사본 삭제 — 저장소 `js/` 변경 0): 24종 모두 기존 기준 지문 1,418+7은 **0개 차이(못 잡음)**, 민감도 사례는 1~3개 차이로 **모두 잡음**. 목록: W-Wing '그 단위'·UR 바닥 문장·BUG 구분자·같은 칸 충돌 문장·`?? falseRole`→"b"·거짓 역할 b→a·Simple Colors/Medusa fallback·colorTrap `[]`·strongReason 문장·ALS-XZ guard에서 `x !== undefined` 빼기·ALS 체인 guard `>= 2`→`>= 0`·`alsLinks ?? []`→`?? [0]`·alsFrame `""`·strongText/weakText fallback 문장·묶음 약한 링크 `faint: true`→`false`·kite '한 단위'·`: single`·같은 단위 모순 문장·`choices[0]`→`choices[1]`·분기 근거 없음 `""`·SK `[]`→`[frame("")]`·SK 요약 `""`→`" "`.
- **실행 ≠ 검출**: ALS-XZ·ALS 체인 guard 조건과 `explainNet`의 `choices[0]`은 코퍼스가 매번 **실행하는 줄**인데도 실제 사례에서는 바꿔도 출력이 같아(x가 늘 있음, 묶음 이름이 늘 둘 이상, 두 분기 선택의 근거가 같음) 기준 지문이 잡지 못했다. coverage 100%가 검출을 뜻하지 않는다 — 이 셋은 이제 민감도 사례가 지킨다.

## F3 — 검증 도구 기술 부채

- `write` 안전장치(`verifyBaselineWorktree`): `git status`가 실패하면 `undefined`를 "변경 없음"으로 보던 것을 **거부**로 바꿨다(`rev-parse HEAD` 실패도 거부). `--impl`이 정적 import(`from "./…"`)로 닿는 파일을 모두 모아 ① 확인한 폴더(`impl`이 있는 폴더) 밖이면 거부 ② `git ls-files --error-unmatch`로 모두 추적 파일인지 확인(무시된 파일 import 거부). 기준 `fee5c03`의 공개 파일 전이 의존 23개는 모두 `js/core/` 안. 범용 Git 검증은 만들지 않았다.
- 국소 비교(`compareToBaseline`): `--only` 접두로 시작하는 기준 사례·참조 사례가 지금 코퍼스에서 빠지면 문제로 센다. 0개 비교 실패 계약 그대로.
- `check`·`diff`의 `--only`가 기준 지문·민감도 기대값의 어느 id와도 맞지 않으면 코퍼스를 만들기 전에 같은 메시지·코드(1)로 실패한다 — 시험 "diff --only 0개"가 코퍼스 전체(약 12초 CPU)를 만들던 중복 비용 제거. `dump`의 `--only` 0개는 그대로(통과 — 05B부터 범위 밖, 변경하지 않음).
- 시험 `unit/hint-explanation-baseline-tool` 9 → 14개(+`check --only` 0개, Git 상태 조회 실패 — PATH 앞에 `status`만 실패시키는 `git` 감싸개, 폴더 밖·무시된 파일 import, `write --variants` 기존 파일 보호, 국소 비교 누락). 기존 9개의 이름·단언 그대로. 새 안전장치 시험 2개(상태 조회 실패·import 범위)는 고치기 전 코드에서 **실패함**을 확인하고 되돌렸다.
- **비용 측정**(같은 컨테이너 4코어, 순서대로 반복, `time`의 real/user — user는 자식 프로세스 포함 CPU):

| 대상 | `fee5c03`(AICO-05 기준) | `96bee63`(05E) | 05F HEAD |
| --- | --- | --- | --- |
| unit 전체(`node --test tests/unit/*.test.mjs`) 2회 | 510개 · 111.6/107.0초 · CPU 286/278초 | 525개 · 127.4/117.9초 · CPU 350/331초 | 531개 · 123.4/115.7초 · CPU 339/311초 |
| `hint-explanation-baseline-tool` 3회 | — | 9개 · 19.1/18.3/17.5초 · CPU 44.3/42.0/40.2초 | 14개 · 18.3/18.0/19.4초 · CPU 23.2/22.9/24.1초 |
| 위 + `hint-explanation-equivalence` 함께 3회 | — | 15개 · 21.4/21.2/20.4초 · CPU 69.9/68.3/63.6초 | 21개 · 18.2/20.0/19.4초 · CPU 44.7/47.5/46.6초 |

  - 도구 시험 파일의 CPU는 약 45% 줄었고(코퍼스 전체 실행 2회 → 1회) 벽시계는 그대로다 — 남은 한 번은 `write` 성공 시험이 자식 프로세스에서 코퍼스 전체로 기준 지문과 같은 결과를 만드는 것(그 계약의 핵심이라 줄이지 않음)이고 파일 안의 다른 시험과 병렬로 돈다. unit 전체 벽시계는 반복 사이 차이(약 8~10초)가 05E와 05F의 차이(약 2~4초)보다 커서 개선으로 주장하지 않는다. CPU는 05E 대비 11~20초 적다(민감도 시험 24사례 추가 포함).
  - 더 줄이려면 코퍼스를 시험 파일 사이에 공유하거나 원천별로 만들어야 한다(`write` 시험과 동등성 시험이 각각 다른 프로세스에서 코퍼스를 만든다) — 구조 변경이라 **AICO-09로 넘긴다**.

## F4 — 전체 최종 검증 (코드·시험 HEAD = F3 커밋, 이후는 문서만)

- **기준 Git 워크트리 원문 비교**: `diff --base <scratchpad>/base/js/core/hint-explanation.js`(실제 `git worktree add … fee5c030…`, 깨끗함) — 1,418사례 + 민감도 24 + 참조 7, **다른 사례 0**(explainStep·full·brief·default·장면별 collectGroups·parseHintRefs·aliases·입력 불변). `check` 1,418+7+민감도 24+isExpertTechnique 55 같음. 민감도 기대값을 같은 워크트리에서 다시 만들어 저장된 파일과 바이트까지 같음(`cmp`).
- 기준 지문 `54f8e913…`·`play-render.golden.json` `aec98434…` sha256 불변, `write`로 기존 기준 지문을 다시 쓰지 않음. `git diff 96bee63 -- tests/`의 지운 줄은 `compareToBaseline` 조건 확장과 `runTool` 감싸기뿐 — 기존 시험 이름·단언·timeout·retry·skip 변경 0. 제품 코드 변경은 공개 파일 주석 2줄(`git diff 96bee63 -- js css index.html hint-preview.html`).
- lint(`--max-warnings=0`)·typecheck·format:check 통과. unit **531/531**(114.5초·CPU 313초), browser **189/189**(4분 37초 — `hint-scene`·`play-render` DOM 스냅숏 86개·`hint`·`learning`·`learning-flows` 포함), `not ok` 0. 각 1회 — 간헐 실패는 이번 실행에서 보지 못했다(해결됐다는 뜻은 아니다).
- build **469,304 B**(pages 469,360 B) — 05E와 같다(주석은 minify로 빠짐). 기준 `fee5c03` 워크트리를 다시 빌드해 468,281 B 확인. 한도 819,200 B 안.
- import graph(최종): 115파일·431간선·SCC 113, 순환은 기존 UI 1개뿐, `core`→`app`/`ui` 0, 내부 모듈 직접 소비 0.
- 결과 문서 [AICO_05_RESULT.md](../AICO_05_RESULT.md). 지도 정합: `docs/README`(결과 문서 색인)·`FEATURE_MAP`(공개 파일 = 조립, 민감도 사례)·`OVERVIEW`(큰 파일 설명)·K4 계약 색인(민감도·도구 안전장치)·`ROADMAP`(05F 상태)·`README`(폴더 `js/core/explanation/`)·`AGENTS.md`(큰 파일 목록에서 `hint-explanation.js` 제외 — 이제 363줄)·`AICO_05_CORPUS`(05F 도구 변경).
- 05D 수치 정정: PR #122의 "1,760개"는 검증 가능한 기록(CURRENT·커밋 메시지: 495 + 1,155 = 1,650)과 맞지 않고, 1,760의 근거는 찾지 못했다(스크립트가 없어 확인 불가) — 결과 문서는 1,650을 쓴다. 05E의 6,278개(중복 63개 제외) 기록은 그대로.
- 미검증·남은 위험: 결과 문서 §10. 실제 AI 토큰 절감률 미측정(AICO-09), 연구 아카이브 미확인(미검증), 닿지 않는 5범위(123·1582·1646·1664·2313)는 리뷰로만 지켜짐, 56은 닿지만 CI 밖, 민감도 사례는 갈래마다 대표 하나, 05B~E의 전수 변이 스크립트는 저장소에 없음, 검증 비용 구조 개선은 AICO-09.

## F5 — 최종 검토 보완: `diff`의 누락 사례 검출 (P2)

- 문제: `tools/hint-explanation-baseline.mjs diff`는 지금 만든 corpus·variants·`REF_CASES`의 출력 차이와 `--only` 0개 일치만 봤다. `compareToBaseline`(check)의 "기준에 있던 id가 빠짐" 계약이 없어, 기준 `practice/x-wing#0~#3` 중 하나가 코퍼스에서 빠지고 나머지 셋이 같으면 `diff --only practice/x-wing#`가 성공할 수 있었다.
- 수정(최소): `tests/helpers/hint-explanation-snapshot.mjs`에 `lostIds(expected, current, only)`(기준 id 중 지금 목록에 없는 것, `only`가 있으면 그 접두만) 하나, `diff` 분기 끝에서 이미 만든 `corpus`·`cases`(+variants)·`REF_CASES`의 id와 기준 지문 `cases`·민감도 기대값 `cases`·기준 지문 `refs`를 비교. 빠진 id는 `<id>: 코퍼스에서 사라진 (민감도|참조 해석 )사례`로 출력, 요약 줄 `… 다른 사례 N개 · 사라진 사례 M개`, 다르거나 빠졌으면 종료 1. 코퍼스를 더 만들지 않고, 출력 원문 비교(`diffValues`·입력 변경)와 0개 일치 실패 조기·사후 계약은 그대로. `compareToBaseline`은 건드리지 않았다(공용화·새 프레임워크 없음).
- 회귀 시험(`unit/hint-explanation-baseline-tool` 14 → 18개, 기존 14개 이름·단언 그대로): 시험이 `tools`·`tests/helpers`·`js`·`package.json`을 임시 폴더로 복사하고 그 복사본의 기준 파일에만 지금 코퍼스에 없는 id 셋(`practice/x-wing#99`, `synthetic/variant/lost-sensitivity`, `refs/lost-reference`)을 더한다 — 기준 구현 = 지금 구현이라 나머지 출력은 모두 같다. ① 전체 `diff`가 셋을 모두 `사라진 …`으로 잡고 `다른 사례 0개 · 사라진 사례 3개`로 실패 ② `--only practice/x-wing#`·`synthetic/variant/`·`refs/`가 각각 자기 접두의 누락 하나만 잡고(`사라진 사례 1개`, 접두 밖은 세지 않음) 실패 ③ 대조: 원본 저장소에서 누락 없는 `--only refs/wing` 통과(`사라진 사례 0개`) ④ `lostIds` 단위 계약. 원본 기준 지문·민감도 기대값·DOM 스냅숏은 건드리지 않는다. **수정 전 도구로 돌리면 ①②가 실패**(누락을 못 잡고 성공 종료, ③은 새 요약 문구 때문에 실패)함을 확인하고 되돌렸다.
- 실제 기준 워크트리 대조(`git worktree add … fee5c030…`): 전체 `diff --base` **비교 1,442개 사례(민감도 포함, +참조 7) · 다른 사례 0개 · 사라진 사례 0개**(15.8초), `--only practice/x-wing#` 4개·0·0. 기준 지문 `54f8e913…`·`play-render.golden.json` `aec98434…`·민감도 기대값 `c2c1b78d…` sha256·내용 불변(`git diff -- tests/fixtures` 0).
- 문서: `AICO_05_CORPUS.md`(도구 설명·시험 수 18·`diff` 누락 검출)·`AICO_05_RESULT.md`(§8 `diff` 누락 검출·시험 4개, §9 최종 수치).
- 검증(HEAD = 보완 커밋): `npm ci`로 고정 버전을 설치한 뒤 lint(`--max-warnings=0`)·typecheck·format:check 통과, unit **535/535**, browser **189/189**(두 시험을 동시에 돌려 벽시계는 비교하지 않는다: unit 3분 41초·browser 5분 25초), build 469,304 B(한도 819,200 B 안). 제품 코드(`js/`·css·html)·`deploy/` 변경 0, timeout·retry·skip·800 KiB 한도 변경 0. 최종 HEAD CI는 PR #124.
