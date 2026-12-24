# AICO-05 힌트 설명 동등성 코퍼스·기준 출력

AICO-05A(A1·A2)의 결과. 설계 [AICO_05_BLUEPRINT.md](AICO_05_BLUEPRINT.md) §4 05A. 05B~F는 이 기준을 그대로 써서 출력이 바뀌지 않았음을 보인다.
기준 코드: `fee5c030` (AICO-04 완료 main). 기대값은 그 SHA의 워크트리 코드로 만들었다(아래 "기준 만들기").

| 파일 | 책임 |
| --- | --- |
| `tests/helpers/hint-explanation-corpus.mjs` | 코퍼스(사례 입력): 실제 Step·단계 직전 후보·판을 앱이 쓰는 길 그대로 만든다. 참조 해석 전용 사례(`REF_CASES`), isExpertTechnique 입력(`EXPERT_IDS`) |
| `tests/helpers/hint-explanation-snapshot.mjs` | 정규 직렬화·지문·차이 경로(아래 정책) |
| `tests/fixtures/hint-explanation.baseline.json` | 기준 지문(사례 1,418 · 참조 7 · isExpertTechnique 55) — 248,175 B |
| `tests/unit/hint-explanation-equivalence.test.mjs` | CI 시험 5개: 사례 목록·출력 지문·참조/전문가·입력 불변·실제 사례 coverage |
| `tools/hint-explanation-baseline.mjs` | `check`·`diff`·`dump`·`coverage`·`write` 명령 |
| `tests/unit/hint-explanation-baseline-tool.test.mjs` | CI 시험 18개: 도구 안전장치(write 성공·거부, `--only` 0개, 비교 계약, 참조 입력 불변, diff 누락 검출) |

## 1. 코퍼스(A1)

사례 종류는 id 앞부분으로 구분한다. **real**: 실제 퍼즐 상태. **artificial**: 실제 해법 탐색이 낸 Step이지만 판이 스도쿠가 아닌 시험 격자. **synthetic**: 손으로 만들거나 실제 Step을 일부러 섞은 것 — 실제 해법 사례로 세지 않는다.
같은 입력(단계·후보·판)이 다시 나오면 처음 것만 남긴다. 모든 원천은 결정적이다(고정 시드, `Math.random` 없음).

| 원천(id 앞부분) | 입력을 만드는 길 | 이유 |
| --- | --- | --- |
| `practice/<id>#0..3` | `createPractice(id, n)` → `practiceScene`, board = `game.board` | 연습 시작·해법 설명 화면(`ui/technique`)·hint-preview. 튜토리얼 4단계(`tags: tutorial:*`)도 여기 |
| `generated/<id>@1`, `generated/3d-medusa@5` | `generatePractice(id, seed)` → `practiceScene` | 퀴즈(`core/quiz`)·새 연습. 무작위 판 탐색과 예제 판 대칭 변형. `@5`는 드문 분기(아래) |
| `solver/<seed>/<n>` | `randomPuzzle(COVERAGE_SEEDS, 26)` + `nextStep`, 단계 직전 `g.cands`·`g.values` | `unit/logic`이 설명을 확인하는 그 진행 |
| `teaching/<seed>/<n>` | 같은 시드 + `nextTeachingStep` | 게임 힌트가 쓰는 탐색(확장 해법이 끼는 경로) |
| `hint/<level>/<move>.<i>` | `createGame(4242, level)` + `findHint` 반복, 장면 = `buildScenes`(relevantSteps로 고른 단계만 따라간 후보), board = 게임 판 | 다음 숫자 힌트의 실제 장면(`unit/hint`와 같은 판) |
| `easter/<n>` | `solveLogically(EASTER_MONSTER, { find: nextTeachingStep })` 단계 재생 | SK 루프·강제 네트(분기·직접)·니시오·묶음 AIC |
| `test/…` | 기존 시험의 실제 판: 프랑켄(상자 덮개, `samplePuzzle(25,22)`+31수), 막힌 판 데스 블로섬(561)·니시오(101) | `unit/logic`·`unit/hint` |
| `artificial/hidden-quad` | `unit/logic` 히든 쿼드 시험 격자 + `hiddenSubset(4)` | 실제 판에서는 히든 쿼드가 드물다(실제 사례는 연습 예제 5개) |
| `synthetic/…` | W-Wing `makeStep`(`unit/practice`), 등록 안 된 id(기본 두 장면·SUMMARY 없음 fallback), 지느러미 없는 finned(오류 계약), SK 루프+강제 네트·니시오+강제 네트·X-Wing+AIC 사슬(full/brief 분기 우선순위 차이) | 실제 판에서 나올 수 없는 fallback·우선순위 확인 |

**뺀 범위와 이유**(시간 예산): 연습 예제의 숫자 회전(`createPractice` 4~35번)은 같은 구조에 숫자만 바꾼 것이라 빼고(생성 37초), `unit/logic`의 무작위 150판은 기본 해법만 쓰는 진행이라 COVERAGE_SEEDS·teaching으로 대신했다. Easter Monster의 `findHint` 반복은 `easter/*`와 같은 단계라 뺐다(측정: 같은 해법 분포 121단계).
`unit/hint`의 히든 렉탱글 직접 입력 판, `unit/logic` "새 해법"의 두 판은 입력이 다른 사례와 같아 합쳤다(아래 표).

### coverage (A1)

| 해법 | 실제 | 시험 격자 | 합성 |
| --- | --- | --- | --- |
| `full-house` | 373 | 0 | 0 |
| `naked-single` | 422 | 0 | 0 |
| `hidden-single` | 190 | 0 | 0 |
| `pointing` | 56 | 0 | 0 |
| `claiming` | 18 | 0 | 0 |
| `naked-pair` | 19 | 0 | 0 |
| `naked-triple` | 10 | 0 | 0 |
| `hidden-pair` | 7 | 0 | 0 |
| `hidden-triple` | 5 | 0 | 0 |
| `naked-quad` | 5 | 0 | 0 |
| `hidden-quad` | 5 | 1 | 0 |
| `x-wing` | 8 | 0 | 1 |
| `swordfish` | 5 | 0 | 0 |
| `jellyfish` | 5 | 0 | 0 |
| `skyscraper` | 8 | 0 | 0 |
| `two-string-kite` | 7 | 0 | 0 |
| `empty-rectangle` | 9 | 0 | 0 |
| `w-wing` | 13 | 0 | 1 |
| `xy-wing` | 8 | 0 | 0 |
| `xyz-wing` | 6 | 0 | 0 |
| `unique-rectangle-1` | 5 | 0 | 0 |
| `unique-rectangle-2` | 5 | 0 | 0 |
| `simple-colors` | 5 | 0 | 0 |
| `finned-x-wing` | 5 | 0 | 1 |
| `sashimi-x-wing` | 6 | 0 | 0 |
| `finned-swordfish` | 5 | 0 | 0 |
| `sashimi-swordfish` | 5 | 0 | 0 |
| `finned-jellyfish` | 5 | 0 | 0 |
| `sashimi-jellyfish` | 5 | 0 | 0 |
| `bug-plus-one` | 5 | 0 | 0 |
| `unique-rectangle-3` | 5 | 0 | 0 |
| `unique-rectangle-4` | 5 | 0 | 0 |
| `unique-rectangle-5` | 5 | 0 | 0 |
| `unique-rectangle-6` | 5 | 0 | 0 |
| `hidden-rectangle` | 6 | 0 | 0 |
| `remote-pairs` | 6 | 0 | 0 |
| `franken-swordfish` | 7 | 0 | 0 |
| `x-chain` | 5 | 0 | 0 |
| `xy-chain` | 20 | 0 | 0 |
| `aic` | 36 | 0 | 0 |
| `als-xz` | 5 | 0 | 0 |
| `3d-medusa` | 6 | 0 | 0 |
| `sue-de-coq` | 5 | 0 | 0 |
| `grouped-aic` | 6 | 0 | 0 |
| `continuous-loop` | 5 | 0 | 0 |
| `als-chain` | 5 | 0 | 0 |
| `death-blossom` | 6 | 0 | 0 |
| `forcing-chain` | 15 | 0 | 1 |
| `sk-loop` | 5 | 0 | 1 |
| `forcing-net` | 23 | 0 | 0 |
| `unknown-technique` | 0 | 0 | 1 |

실제 사례가 없는 등록 해법: 없음

| 원천 | 사례 | 같은 입력이라 뺀 수 |
| --- | --- | --- |
| practice | 200 | 0 |
| generated | 51 | 0 |
| solver | 695 | 67 |
| teaching | 124 | 761 |
| hint | 219 | 0 |
| easter | 119 | 2 |
| tests | 3 | 3 |
| artificial | 1 | 0 |
| synthetic | 6 | 0 |

같은 입력이라 합친 기존 시험 사례:
- `test/teaching-remote-pairs` = `practice/remote-pairs#0`
- `test/teaching-franken` = `practice/x-wing#2`
- `test/custom-hidden-rectangle` = `teaching/523658/022`

| 분기 | 실제 | 그 밖 | 예 |
| --- | --- | --- | --- |
| 3D Medusa 요약: trap | 4 | 0 | `practice/3d-medusa#0` `practice/3d-medusa#2` |
| 3D Medusa 요약: wrap 두 후보 충돌 | 1 | 0 | `generated/3d-medusa@5` |
| 3D Medusa 요약: wrap 빈칸 | 1 | 0 | `practice/3d-medusa#1` |
| SK 루프 예시 장면: 없음 | 0 | 1 | `synthetic/sk-loop-with-net` |
| SK 루프 예시 장면: 있음 | 5 | 0 | `practice/sk-loop#0` `practice/sk-loop#1` |
| 강제 네트 분기 결과: 같은 모순 | 1 | 2 | `practice/forcing-net#0` `synthetic/sk-loop-with-net` |
| 강제 네트 분기 결과: 다른 모순 | 5 | 0 | `practice/forcing-net#1` `practice/forcing-net#2` |
| 강제 네트 분기: 단위(두 자리) | 2 | 0 | `practice/forcing-net#1` `easter/006` |
| 강제 네트 분기: 칸(두 후보) | 4 | 2 | `practice/forcing-net#0` `practice/forcing-net#2` |
| 강제 네트 직접 모순: 단위 | 11 | 0 | `easter/010` `easter/014` |
| 강제 네트 직접 모순: 칸 | 6 | 0 | `practice/forcing-net#3` `generated/forcing-net@1` |
| 네이키드 싱글 요약: 놓인 숫자만 | 344 | 0 | `practice/naked-single#0` `practice/naked-single#1` |
| 네이키드 싱글 요약: 앞에서 지운 후보 있음 | 78 | 0 | `practice/naked-single#3` `solver/209471/026` |
| 니시오 모순: 단위 | 11 | 1 | `practice/forcing-chain#0` `practice/forcing-chain#3` |
| 니시오 모순: 칸 | 4 | 0 | `practice/forcing-chain#1` `practice/forcing-chain#2` |
| 단순 색칠 요약: trap(두 그룹이 보는 칸) | 4 | 0 | `practice/simple-colors#0` `practice/simple-colors#1` |
| 단순 색칠 요약: wrap(같은 그룹 충돌) | 1 | 0 | `practice/simple-colors#2` |
| 단일 노드 사슬(aic) | 36 | 0 | `practice/aic#0` `practice/aic#1` |
| 단일 노드 사슬(skyscraper) | 8 | 0 | `practice/skyscraper#0` `practice/skyscraper#1` |
| 단일 노드 사슬(two-string-kite) | 7 | 0 | `practice/two-string-kite#0` `practice/two-string-kite#1` |
| 단일 노드 사슬(x-chain) | 5 | 0 | `practice/x-chain#0` `practice/x-chain#1` |
| 단일 노드 사슬(x-wing) | 0 | 1 | `synthetic/fish-with-chain` |
| 단일 노드 사슬(xy-chain) | 20 | 0 | `practice/xy-chain#0` `practice/xy-chain#1` |
| 데스 블로섬 꽃잎 | 6 | 0 | `practice/death-blossom#0` `practice/death-blossom#1` |
| 묶음 노드 사슬(continuous-loop) | 5 | 0 | `practice/continuous-loop#0` `practice/continuous-loop#1` |
| 묶음 노드 사슬(grouped-aic) | 6 | 0 | `practice/grouped-aic#0` `practice/grouped-aic#1` |
| 선택 필드: examples(가상 배치) | 36 | 0 | `practice/unique-rectangle-1#0` `practice/unique-rectangle-1#1` |
| 선택 필드: part(구간) | 6 | 1 | `practice/forcing-net#0` `practice/forcing-net#1` |
| 선택 필드: 옅은 링크(faint) | 87 | 0 | `practice/skyscraper#0` `practice/skyscraper#1` |
| 선택 필드: 옅은 칸(faint) | 596 | 0 | `practice/naked-single#0` `practice/naked-single#1` |
| 선택 필드: 칸 group | 24 | 0 | `practice/xy-wing#0` `practice/xy-wing#1` |
| 선택 필드: 후보 group | 1038 | 6 | `practice/naked-single#0` `practice/naked-single#1` |
| 오류: 설명 호출이 던짐(기존 오류 계약) | 0 | 1 | `synthetic/finned-without-fin` |
| 요약 첫 장면: briefRule 규칙 글 | 1411 | 5 | `practice/full-house#0` `practice/full-house#1` |
| 요약 첫 장면: SUMMARY 없음 → 자세히 첫 장면 글 | 0 | 1 | `synthetic/unknown-technique` |
| 자세히 dispatch: chain | 61 | 1 | `practice/x-chain#0` `practice/x-chain#1` |
| 자세히 dispatch: forcing | 15 | 1 | `practice/forcing-chain#0` `practice/forcing-chain#1` |
| 자세히 dispatch: forcingNet | 23 | 1 | `practice/forcing-net#0` `practice/forcing-net#1` |
| 자세히 dispatch: kite | 15 | 0 | `practice/skyscraper#0` `practice/skyscraper#1` |
| 자세히 dispatch: nodes | 11 | 0 | `practice/grouped-aic#0` `practice/grouped-aic#1` |
| 자세히 dispatch: petals | 6 | 0 | `practice/death-blossom#0` `practice/death-blossom#1` |
| 자세히 dispatch: skLoop | 5 | 0 | `practice/sk-loop#0` `practice/sk-loop#1` |
| 자세히 dispatch: 기본 두 장면(등록 안 된 id) | 0 | 1 | `synthetic/unknown-technique` |
| 자세히 dispatch: 해법별 | 1275 | 2 | `practice/full-house#0` `practice/full-house#1` |
| 자세히: 전문가·확장 체인 도입 장면 | 61 | 0 | `practice/x-chain#0` `practice/x-chain#1` |
| 후보 역할: a | 64 | 0 | `practice/simple-colors#0` `practice/simple-colors#1` |
| 후보 역할: assumed-in | 172 | 3 | `practice/empty-rectangle#0` `practice/empty-rectangle#1` |
| 후보 역할: assumed-out | 233 | 4 | `practice/skyscraper#0` `practice/skyscraper#1` |
| 후보 역할: b | 59 | 0 | `practice/simple-colors#0` `practice/simple-colors#1` |
| 후보 역할: blocked | 612 | 0 | `practice/naked-single#0` `practice/naked-single#1` |
| 히든 싱글 요약: 놓인 숫자만 | 162 | 0 | `practice/hidden-single#0` `practice/hidden-single#1` |
| 히든 싱글 요약: 앞에서 지운 후보로 막힌 칸 있음 | 28 | 0 | `solver/209471/017` `solver/209471/038` |

사례 1418개(실제 1411) · 참조 해석 사례 7개

### 실제 사례가 없거나 닿지 않는 갈래

- `generatePractice` 2~12번(50해법 × 11 = 550판)을 더 찾아도 **요약이 SUMMARY로 떨어지는 사례(briefRule guard 실패)는 하나도 없었다**: Medusa·ALS-XZ·ALS 체인·Sue de Coq·지느러미의 guard 실패 뒤 다음 분기·SUMMARY로 가는 길은 실제 사례가 없다. 지느러미 없는 finned는 자세히(`explainFinnedFish`)가 먼저 던지므로 요약 guard에 닿을 수 없다(`synthetic/finned-without-fin`이 그 오류를 기록).
- 단위 `group`은 어느 해법도 쓰지 않는다(위 550판 포함 0). 3D Medusa wrap의 두 후보 충돌은 기본 원천에 없어 `generatePractice("3d-medusa", 2..60)`에서 처음 걸린 5번을 넣었다(26·40·53도 같은 갈래, 7은 빈칸 갈래).
- 기준 코드의 V8 coverage(코퍼스 전체, `NODE_V8_COVERAGE`): `hint-explanation.js` 줄 100% · 분기 96.62% · 함수 99.54%(`node --test --experimental-test-coverage`). 실행되지 않은 범위 34개(줄 번호는 기준 `fee5c03`):

```
56-56 [count] ?? String(n)
107-107 [strongReason] ? `두 자리 중 하나에는 ${josa(from[1], "이")} 들어가야 해요.`
123-123 [resultFrame] ?? frame("").visual
554-554 [explainWing] ? ""
556-556 [explainWing] ? []
562-562 [explainWing] ? "그 단위"
636-636 [rectangleIntro] : "다른 후보도 함께 있어요."
873-873 [explainBug] : `${spots.map(list => list.length).join("·")}곳`
873-873 [(anon)] list => list.length
909-909 [conflictReason] ? `한 칸(${cellName(a[0])})에 ${josa(a[1], "과")} ${josa(b[1], "을")} 함께 넣을 수 없어요.`
932-932 [(anon)] return [];
968-968 [explainColors] return [...intro, frame(step.detail)];
993-993 [medusaGroups] ? "b"
997-997 [roleOf] ?? falseRole
1038-1038 [explainMedusa] return [...intro, frame(step.detail)];
1078-1078 [alsFrame] ? ""
1286-1286 [strongText] ? `${nodeName(from)}가 빠지면 ${nodeName(to)}가 들어가요.`
1295-1295 [weakText] ? `그러면 ${placeOf(to)}의 각 자리가 그 숫자가 들어간 칸과 행·열·상자 중 하나를 공유해서, 같은 숫자를 넣을 수 없어요. 따라서 ${nodeNa
1486-1486 [explainNodeChain] : null
1499-1499 [explainNodeChain] : step.visual.links.map(other => ({ ...other, faint: true }))
1499-1499 [(anon)] other => ({ ...other, faint: true })
1582-1582 [(anon)] ? ""
1601-1601 [(anon)] : single
1642-1642 [netChoices] : []
1646-1646 [binaryReason] return "";
1664-1664 [splitOutcome] return "";
1676-1676 [splitOutcome] ? `${lead}든 ${cellName(other)}에 넣든 ${deadEnd(a, "어요")}.`
1716-1716 [explainNet] : ""
1782-1782 [skExample] return null;
1846-1846 [explainSkLoop] : []
2027-2027 [briefRule] : ""
2097-2097 [briefRule] ? "한 단위"
2177-2177 [briefRule] ?? []
2313-2313 [mergedPart] return null;
```

대부분 방어용 fallback(`?? frame("")`, `return ""`, `return null`)이거나 실제 Step이 만들지 않는 모양(같은 칸의 두 후보 충돌 문장, 단위 분기에서 두 경우가 같은 모순, SK 예시가 없는 고리 등)이다. 이 갈래들은 05B~F에서 옮길 때 **출력 비교로 지켜지지 않는다** — 코드를 글자 그대로 옮기고 리뷰로 확인한다.

## 2. 기준 출력과 비교(A2)

사례마다 다음을 부른다. 입력은 corpus가 만든 객체를 그대로 넘긴다(UI와 같다, 복제·동결하지 않는다).

| 부분 | 내용 |
| --- | --- |
| `explainStep` | `explainStep(scene, board)` |
| `full`·`brief`·`default` | `explainStepForDetail(scene, board, "full" \| "brief")`, 인수 없이 |
| `groups` | 네 모드의 장면마다 `collectGroups(frame.visual)`(Map 엔트리 순서 포함)와 그 결과가 visual을 가리키는 참조 |
| `refs` | 장면마다 `parseHintRefs(frame.text, frame.visual)`·`parseHintRefs(frame.text)`와 참조 |
| `aliases` | 모드별 출력 객체가 입력(`scene.step.visual.links` 등)이나 출력의 다른 자리와 **같은 참조**인 경로 목록 |

참조 해석 전용 7사례는 `collectGroups(visual)`·`parseHintRefs(text, visual)`·`parseHintRefs(text)`. `isExpertTechnique`는 등록 50개와 `""`·`unknown`·`constructor`·`toString`·`__proto__`의 값을 그대로 담는다.
모든 호출 뒤 입력(장면·판)의 원문이 같은지 본다(바뀌면 실패 — 기준에서도 0건).

**직렬화 정책**: 객체 키는 삽입 순서 그대로(정렬 안 함), `undefined` 값은 `{"$":"undefined"}`로 남겨 키 없음과 구분, 배열 순서·빈 자리, Map·Set 삽입 순서, NaN·±Infinity·-0 구분, 일반 객체가 아니면 클래스 이름, 던진 오류는 `{"$throw":{name,message}}`. 참조는 내용을 모두 적은 뒤 `aliases`에 따로 적는다(기존 alias를 복제로 바꾸면 내용은 같아도 실패한다).
**지문**: 부분마다 정규 JSON의 SHA-256 앞 16자리(`play-render.golden.json`과 같은 길이). 한 줄 = `해법 종류 장면수(explainStep,full,brief,default) 지문×7`. 어느 부분이 다른지는 CI 실패 메시지가 바로 말한다.

### 어긋났을 때 — 원문 비교 절차

```bash
git worktree add /tmp/base fee5c030ffe31ba85b286ac5387b56d1cb067a4a
```

```bash
node tools/hint-explanation-baseline.mjs diff --base /tmp/base/js/core/hint-explanation.js --only "practice/unique-rectangle-1#0"
```

`diff`는 같은 코퍼스 입력에 기준 구현과 지금 구현을 함께 불러 원문을 경로로 비교한다(예: `.explainStep[1].examples[0][0]: 기준 3 · 지금 8`). `--only` 없이 부르면 전체(설명 1,418 + 민감도 24 + 참조 7)를 비교하고 다른 사례 수와 사라진 사례 수를 낸다. 기준 지문·민감도 기대값·참조 해석에 있던 id가 지금 코퍼스에 없으면(`--only`가 있으면 그 접두로 시작하는 것만) 나머지 출력이 모두 같아도 `사라진 사례`로 세어 실패한다 — 이미 만든 코퍼스·민감도·`REF_CASES`의 id와 비교하므로 코퍼스를 더 만들지 않는다(`lostIds`).
파일로 남기려면 `dump <폴더> [--impl <파일>]`를 기준·지금 두 번 부르고 `diff -r`한다(사례마다 JSON 한 파일, 전체 원문 약 37 MB). 사례 하나만 보려면 `--only`.
`check`는 CI 시험과 같은 비교를 명령줄에서 한다.

### 기준 만들기(한 번만)

`write --impl <기준 워크트리>/js/core/hint-explanation.js --i-am-at-baseline <SHA>`: 기준 SHA의 코드로만 만든다. 이미 있으면 거부한다(`--replace`는 코퍼스를 넓힐 때 기준 코드로 다시 만들 때만). **실패를 고치려고 다시 쓰지 않는다.**
05B에서 안전장치를 더했다: `--impl` 파일은 Git 추적 파일이어야 하고, 그 워크트리의 HEAD가 `--i-am-at-baseline`과 같아야 하며(전체 SHA는 `meta.baselineHead`), 그 코드 폴더에 변경·추적 안 된 파일이 없어야 한다 — 입력한 SHA만 믿지 않는다. `--only`와는 쓰지 못한다. `--out <파일>`은 도구를 확인할 때 다른 파일에 쓰는 용도다(기본은 기준 지문 파일).
`check`·`diff`의 `--only`가 일치한 사례를 하나도 못 찾으면(0개 비교) 실패한다. 전체 `check`는 사라진 사례뿐 아니라 사라진 참조 해석 사례도 문제로 센다(`compareToBaseline`, 시험 `unit/hint-explanation-baseline-tool`이 같은 함수를 쓴다). 참조 해석 사례도 호출 전후 입력 불변을 본다.
05F에서 더했다: `git status`·`rev-parse HEAD`가 실패하면 거부하고(상태를 모르면 깨끗하다고 보지 않는다), `--impl`이 정적 import로 닿는 파일이 모두 그 폴더 안의 추적 파일인지 본다. `check`·`diff`의 `--only` 비교는 그 접두로 시작하는 기준 사례·민감도 사례·참조 사례의 누락도 잡고(`check`는 `compareToBaseline`, `diff`는 `lostIds` — 05F 검토 보완에서 `diff`에도 적용), 기준 지문에 없는 접두는 코퍼스를 만들기 전에 실패한다. 실제 사례가 닿지 않는 갈래를 지키는 **민감도 사례 24개**(`tests/helpers/hint-explanation-variants.mjs`, 기대값 `tests/fixtures/hint-explanation.variants.json` — `write --variants`로 기준 워크트리 코드에서만 만든다)를 `check`·`diff`·`dump`와 `unit/hint-explanation-equivalence`가 함께 본다 — [AICO_05_RESULT](AICO_05_RESULT.md) §7·§8.
05A에서는 코드 변경 전에, 코퍼스에 드문 분기 사례(Medusa@5, 참조 3사례)를 더할 때 세 번 `fee5c03` 워크트리 코드로 다시 만들었다 — 기준 코드가 아닌 HEAD로 만든 적은 없다.

**의도한 문장 수정으로 바꾼 지문**: 기준 문장이 사실과 달라 고칠 때만, `diff`로 다른 사례가 그 문장뿐인지 확인하고 해당 사례의 줄만 손으로 바꾼다(`write`로 전체를 다시 만들지 않는다). 이 사례는 `fee5c03`과의 `diff`에서 계속 다르게 나온다.

| 사례 | 바뀐 부분 | 이유 |
| --- | --- | --- |
| `practice/unique-rectangle-2#0` · `generated/unique-rectangle-2@1` | `brief`·`refs` | 2형 요약이 추가 후보가 없는 바닥 두 칸까지 "추가 후보가 들어가야" 하는 칸으로 말했다. 지붕 두 칸만 말하게 고쳤다 |
| 유니크 렉탱글 1~6형·히든 렉탱글 전부 36개(`practice/…#0..3` 28 · `generated/…@1` 7 · `teaching/523658/022`) | `refs` | 문장은 그대로다. "…은 두 후보만 남아 있어요. **이 칸들**을 바닥"의 링크가 사각형 네 칸을 모두 짚었다. 바로 앞에서 부른 바닥 칸만 짚게 고쳤다 |
| 강제 네트 요약 6개(`practice/forcing-net#0`·`#2`, `easter/011`·`012`, `synthetic/forcing-with-net`, 민감도 `synthetic/variant/forcing-net/split-without-evidence`) | `refs` | 문장은 그대로다. "5행 8열에 남은 후보는 2·6뿐이에요. **이 칸**에는"의 링크가 처음 가정한 칸을 짚었다. 갈림 칸을 짚게 고쳤다 |

### 변이 시험(검출력) — 05A CP2, 기준 코드에 한 가지씩 바꾸고 `check` 뒤 되돌림

| 변이 | 결과 |
| --- | --- |
| M1 대표 문구(`결론:` → `결론 :`) | 실패 800사례 |
| M2 후보 역할(단서 `clue` → `pattern`) | 실패 989 |
| M3 배열 순서(결과 칸: basis를 마지막 장면보다 먼저) | 실패 77 |
| M4 선택 필드(`group: undefined` 키 → 키 없음) | 실패 1,019 |
| M5 Map 순서(collectGroups가 후보를 칸보다 먼저) | 실패 13(`groups`만) |
| M6 지시어 우선순위(`이 칸`: 테두리 칸을 확정 칸보다 먼저) | 처음엔 **통과(못 잡음)** → 참조 사례 `refs/this-cell-priority` 추가 뒤 실패 1 |
| M7 요약 dispatch 순서(forcing을 forcingNet보다 먼저) | 실패 1(`synthetic/forcing-with-net` — 실제 사례에는 두 증명이 함께 오지 않는다) |
| M8 참조 관계(결과 `links: [...basis.links]`) | 실패 1,410(`aliases`만) |
| M9 examples 순서 | 실패 36 |
| M10 part 제목(`첫 가정` → `첫 가정 `) | 실패 7 |
| M11 faint 제거(앞 장면 단서) | 실패 596 |
| M12 링크 방향(결과 links from↔to) | 실패 1,410 |

## 3. 비용

- 코퍼스 생성 약 12초(연습 예제 3.7·새 연습 1.7·Easter 2.4·힌트 2.0·풀이기 1.0초 등), 사례 1,418개 지문 1.3초. CI 시험 파일 하나 약 12~13초(4코어, 다른 unit 파일과 병렬).
- `npm run test:unit` 벽시계(같은 컨테이너 1회씩): 기준 `fee5c03` 510개 86초 → CP2 515개 93초 → 최종(경계 시험 포함) 516개 89초.
- 고정 자료 248,175 B(지문), 도구·헬퍼·시험 약 50 KB. 배포본에는 들어가지 않는다(시험·도구만).

## 4. 연구 자료

git tree에 별도 연구 아카이브가 없고(설계서 §1), 이 세션에 따로 받은 연구 입력도 없다. 연구 자료를 검증했다고 보지 않는다.
