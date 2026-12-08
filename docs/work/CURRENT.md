# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 05B 기록은 PR #120과 `4d1576a`의 이 파일, 05A 기록은 PR #119와 `b842687`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-05C — Wing·유일해 패턴 ([설계서](../AICO_05_BLUEPRINT.md) §4 05C) |
| Status | IN REVIEW 준비 — C0~C2·최종 검증 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `claude/peaceful-pasteur-tj7p28` → `main` |
| Base SHA | `4d1576a` (PR #120 = AICO-05B 병합, 2026-12-08). 출력 기준 코드는 그대로 `fee5c03`(기준 지문의 기준) |
| PR | Draft [#121](https://github.com/armydoyun/sudoku/pull/121) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). 05D 이후·UI 개편은 시작하지 않는다 |

## C0 — 기준·영향 범위

- 선행 확인: PR #120(AICO-05B) 병합 `4d1576a`가 `origin/main` HEAD(착수 시 fetch로 확인). 브랜치는 그 커밋에서 시작.
- 대상 `js/core/hint-explanation.js` 1,793줄·92,936 B(05B 뒤). 이번 범위: `explainWing`(XY/XYZ/W), `rectangleIntro`·`explainRectangle`·`explainRectangleExtended`·`briefRectangle`·`explainBug`, `briefRule`의 Wing·BUG+1 분기 본문.
- 출력 기준: `tests/fixtures/hint-explanation.baseline.json`(sha256 `54f8e913…`, 248,175 B)·`play-render.golden.json`(`aec98434…`)은 **이 작업에서 만들거나 바꾸지 않는다**(전후 sha256 비교). 착수 전 `check` 1,418사례+참조 7 = 같음.
- 비교용 기준 복사본: 착수 시 `js/`를 그대로 복사(`diff --base`용, 출력은 `fee5c03`과 같음).
- 이 계열 실제 사례 68개: xy-wing 8·xyz-wing 6·w-wing 13, UR1~6 각 5(30)·hidden-rectangle 6·bug-plus-one 5 (+ 합성 W-Wing 1).

## C1 — Wing (`js/core/explanation/wings.js`)

- 옮긴 것(글자 그대로 — 원문 줄을 스크립트로 잘라 옮겼다, `export`만 더함): `explainWing`(XY·XYZ·W 세 갈래). pivot·날개 칸 표시(`step.visual.cells`), 두 가정의 `assumed-in`/`assumed-out` 역할, W-Wing 링크 세 개의 쓰임, 결론 장면의 공개 순서 그대로.
- 요약 글: `briefRule`의 두 분기 본문을 `briefXyWing(step)`·`briefWWing(step, cands)`로 옮겼다(본문만 — 들여쓰기만 다름). **guard와 분기 순서는 `briefRule`에 그대로**(`(xy-wing||xyz-wing) && eliminations[0]`, `w-wing && eliminations[0]` — 조건식 글자 그대로, 위치도 skyscraper 다음·UR 앞 그대로).
- 공용 헬퍼: `strongHouse`·`commonHouse`·`targetCells` 등 `shared.js`의 기존 것을 그대로 쓴다(새 헬퍼 없음). 공개 파일은 `strongHouse`를 더 쓰지 않아 import에서 뺐다(`strongReason`은 다른 계열이 계속 쓴다).
- W-Wing 방어 갈래(링크의 단위를 못 찾으면 자세히의 빈 앞말·빈 단위·`"그 단위"`, 요약의 `unitName(undefined)`)는 손대지 않았다 — 코퍼스 V8 미실행 554·556·562줄.
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0. 줄 수 1,793 → 1,683(86,839 B) · wings.js 124줄. `wings.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환 없음).
- guard·방어 갈래 코드 단위 확인(코퍼스에 없는 경로): Wing 사례 28개 × 변이 24종(placements·eliminations·units·links 비움, 링크 1개, 표시 칸·후보 비움, cells 3·4칸, digits 0·1개·역순, 후보 전부 511·전부 0·해법 칸만 511, chain·nodes 추가, 순서 뒤집기, 해법 id 바꾸기 3종) 672개를 기준 복사본과 현재 코드로 `snapshotCase` 비교 — 다른 것 0(요약에 오류를 담은 70개도 같은 오류). 후보 전부 511 변이에서 W-Wing 14개 모두 `"그 단위에 꼭…"` 방어 문장에 닿음을 확인. 검출력: wings.js 문구에 공백 하나를 넣으면 같은 비교가 224개 차이를 내는 것을 확인하고 되돌렸다. 임시 스크립트라 저장소에 넣지 않았다.
- 시험(C1 커밋 `b693154`과 같은 작업 트리): unit `logic`·`hint`·`practice`·`play-hint-frames`·`play-hint`·`hint-explanation-equivalence`·`design-rules` 142/142(67초).

## C2 — 유일해 패턴 (`js/core/explanation/uniqueness.js`)

- 옮긴 것(글자 그대로 — 원문 줄을 스크립트로 잘라 옮겼고, 기준 복사본과 함수 본문을 비교해 `export` 외 같음을 확인): `rectangleIntro`(모듈 안에서만 씀 — export 안 함)·`explainRectangle`(UR1·2)·`explainRectangleExtended`(UR3~6·히든 렉탱글)·`explainBug`(BUG+1)·`briefRectangle`(요약 글, 원래도 별도 함수).
- 요약 글: `briefRule`의 BUG+1 분기 본문을 `briefBug(step)`로 옮겼다. guard(`bug-plus-one && placements[0]`)와 위치는 `briefRule`에 그대로. UR/히든 렉탱글 guard(`startsWith("unique-rectangle-") || hidden-rectangle`)도 글자 그대로 `briefRule`에 남아 `briefRectangle(scene)`을 부른다.
- 공개 파일에 남긴 것(결과 조립·guard): `lessonOf`의 UR·BUG case 순서, `FOCUSED_RESULT`(hidden-rectangle)·`lessonBasis`(가정/단서 빼고 장면 근거만, links 빈 배열)로 결과 근거를 모으는 `explainStep`, `explainStepForDetail`의 BUG+1 요약 후보 복원(`onCands(digitsOf(scene.cands[cell])…)`)과 결과 장면 재사용.
- 보존한 내용: 네 모서리 표시·바닥(`a`)/지붕(`b`)/추가 칸(`pattern`) 역할, 두 가상 배치 `examples`(`[p,q,q,p]`·`[q,p,p,q]` 순서), UR3 묶음 세기·UR4 강한 링크·UR6 대각선·히든 렉탱글 행·열과 맞은편 모서리, `assumed-in`/`assumed-out` 후보, BUG 세 후보·단위별 자리·가정 장면 순서.
- 공용 헬퍼: `shared.js`의 기존 것(`cellList`·`count`·`focus`·`frame`·`holders`·`house`·`join`·`pattern`·`ro`·`targetCells`·`unitList`)만 쓴다. 공개 파일은 `CELL_UNITS`·`unitList`를 더 쓰지 않아 import에서 뺐다. `uniqueness.js`는 `logic/grid.js`·`logic/step.js`·`shared.js`만 import(순환 없음).
- 비교: `check` 1,418+7 같음, `diff --base` 다른 사례 0, 기준 지문 파일 sha256 불변. 줄 수 1,683 → 1,371(69,009 B) · uniqueness.js 331줄.
- guard·방어 갈래 코드 단위 확인: UR1~6·히든 렉탱글·BUG+1 사례 41개 × 변이 30종(C1의 21종 + 행에 확정 숫자 후보 더하기 + 해법 id 바꾸기 8종 — UR↔히든 렉탱글 바꿈으로 `FOCUSED_RESULT` 결과 근거 갈래도 교차 확인) 1,230개를 기준 복사본과 현재 코드로 비교 — 다른 것 0(요약에 오류를 담은 132개도 같은 오류). 코퍼스 V8 미실행 갈래 도달: `rectangleIntro`의 "다른 후보도 함께 있어요."(636줄) — 해법 칸 후보를 511로 둔 변이에서 36/36, `explainBug`의 단위별 자리 수가 다른 문장(873줄) — 행에 숫자 후보를 더한 변이에서 5/5. 검출력: examples 순서 한 줄 변이 → 242개 중 203개 차이, BUG 요약 문구 공백 → 110개 중 105개 차이(확인 뒤 되돌림, `check` 같음 재확인).

## 최종 검증 (코드 HEAD `9dc3ad3` — 이후는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과.
- unit **525/525**(96초, 같은 컨테이너 4코어 1회 — 05B 기록 121초보다 짧지만 같은 조건의 반복 측정이 아니므로 개선으로 보지 않는다). 시험 수는 05B와 같다(새 시험 없음).
- browser **189/189**(4분 11초): `hint-scene`의 "XY-Wing: 라이트와 다크에서 세 근거 그룹의 라벨과 외곽선 색이 구분된다"·"유니크 렉탱글: 두 가상 배치는 설명 카드에서만 보여 준다", `hint`·`play-render`·`learning`·`learning-flows` 포함 전체.
- 설명 출력: `check` 1,418사례+참조 7+isExpertTechnique 55 기준과 같음, `diff --base`(착수 시 `js/` 복사) 다른 사례 0. 기준 지문(`54f8e913…`)·`play-render.golden.json`(`aec98434…`) sha256 불변, `write` 실행 안 함.
- 기존 시험·fixture·DOM 스냅숏 기대값·단언·timeout 변경 0(`git diff origin/main -- tests/` 0줄).
- build·build:pages: 배포본 `deploy/index.html` **468,792 B**(pages 468,848 B), 05B 468,645 B(+147 — 모듈 경계 import/export 문), 한도 819,200 B 안.
- 구조: `hint-explanation.js` 1,793줄·92,936 B → 1,371줄·69,009 B. `explanation/` basic 270 · fish 204 · refs 134 · shared 76 · uniqueness 331 · wings 124줄. 새 모듈은 `logic/grid.js`·`logic/step.js`·`shared.js`만 import — 순환·동적 import·registry·공유 context 없음. 공개 export 5개 그대로.
- V8 미실행 34범위(CORPUS §1) 중 이 계열: `explainWing` 554·556·562(W-Wing 단위 없음), `rectangleIntro` 636(바닥 칸 없음), `explainBug` 873 두 범위(단위별 자리 수 다름) — 모두 함수 본문을 글자 그대로 옮겼고(기준 복사본과 본문 비교), 변이로 갈래에 닿게 해 기준 복사본과 출력이 같음을 확인(C1·C2). `strongReason` 107(공용, shared.js)·`resultFrame` 123·`briefRule` 2027·2097·2177(SK·kite·ALS)은 이번에 손대지 않은 코드다.
- 미검증·남은 위험: briefRule guard 실패 갈래(요약이 SUMMARY로 떨어지는 길)는 실제 판 사례가 0이라 출력 비교로는 지켜지지 않고, 조건식을 글자 그대로 둔 것과 변이 비교(Wing 672·유일해 1,230)로만 확인했다. 변이 비교 스크립트는 저장소에 없다(재현은 이 기록의 변이 목록으로). 05B 후속 도구 부채는 아래 그대로.

## 기술 부채(05B 후속 — 이번 범위 밖, 05F 또는 AICO-09로 이관)

- 검증 도구 실행 비용: unit 전체 89초(05A) → 121초(05B), 새 도구 시험이 코퍼스 전체를 두 번 더 돈다.
- `write` 안전장치의 `git status` 실패 처리: Git 명령 자체가 실패할 때의 처리·메시지가 시험으로 고정되지 않았다.
- 국소 비교(`--only` 접두 일치)가 일부 사례를 빠뜨릴 수 있다 — 접두로 고른 범위 밖의 사례(같은 해법의 다른 원천 등)는 보지 않으므로 국소 비교만으로 PASS를 주지 않고 전체 `check`·`diff`를 함께 돈다.
- 이번 세션에서는 도구를 고치지 않는다.
