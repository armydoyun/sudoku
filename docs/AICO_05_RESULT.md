# AICO-05 최종 결과 — 힌트 설명 시스템의 해법별 응집과 출력 동등성

설계 [AICO_05_BLUEPRINT.md](AICO_05_BLUEPRINT.md), 코퍼스·기준 출력 [AICO_05_CORPUS.md](AICO_05_CORPUS.md). 기준 코드 `fee5c03`(AICO-04 완료 main), 최종 코드는 05F의 PR HEAD.
세션 기록의 권위는 각 PR과 병합 커밋의 `docs/work/CURRENT.md`다(05A `b842687` PR #119 · 05B `4d1576a` PR #120 · 05C `3e7ece4` PR #121 · 05D `96fed8a` PR #122 · 05E `96bee63` PR #123 · 05F PR #124).
이 문서의 수치는 05F에서 스크립트로 다시 센 것이고, 측정하지 않은 것은 "미측정"으로 적는다.

## 1. 세션별 결과

| 세션 | 옮긴 책임 | 공개 파일 줄·bytes(뒤) | 동등성 근거(그 세션 기록) |
| --- | --- | --- | --- |
| 05A | 코퍼스·기준 지문·도구, `refs.js`(참조 해석)·`shared.js`(공용 표현) | 2,368·124,152 → 2,188·115,165 | 기준 지문을 `fee5c03` 워크트리로 만듦. 변이 M1~M12 검출(M6은 참조 사례를 더한 뒤 검출) |
| 05B | `basic.js`(싱글·교차·부분집합)·`fish.js`, 도구 안전장치(write 거부·`--only` 0개) | → 1,793·92,936 | `check` 1,418+7 같음, 기초·Fish 변이 11종 1,012개 기준 복사본과 같음 |
| 05C | `wings.js`·`uniqueness.js`(UR1~6·히든 렉탱글·BUG+1) | → 1,371·69,009 | `check` 같음, Wing 672개·유일해 1,230개 같음 |
| 05D | `colors.js`(색칠·Medusa)·`sets.js`(ALS·Sue de Coq·Blossom), `candidateConflict` → `shared.js` | → 957·45,243 | `check` 같음, 색칠 495개 + ALS 1,155개 = **1,650개** 같음(아래 정정) |
| 05E | `chains.js`·`forcing.js`·`sk-loop.js` | → 361·14,397 | `check` 같음, 133사례 변이 **6,278개**(체크포인트별 3,883 + 2,145 + 313 = 6,341에서 두 계열에 걸친 `synthetic/sk-loop-with-net` 중복 63개를 뺀 수) 같음 |
| 05F | 추출 없음. 공개 파일 책임 주석 2줄, 민감도 사례 24개, 도구 안전장치 보강 | → 363·14,712 | 아래 §5 |

**05D 수치 정정**: PR #122 본문은 변이 비교를 "1,760개(합성 포함)"로 적었지만, 검증 가능한 기록 — `96fed8a`의 CURRENT(D1 495개 + D2 1,155개), 커밋 `306786c`(495개)·`51c0716`(1,155개) 메시지 — 은 모두 **1,650개**다. 1,760의 근거가 되는 기록이나 별도 실행은 저장소·PR에서 찾지 못했고, 05D 변이 스크립트가 남아 있지 않아 그런 실행이 있었는지 확인할 수 없다. 이 문서는 1,650개를 쓴다(차이 110개를 추가 실행으로 보지 않는다).

## 2. 파일 크기 (`fee5c03` → 최종)

스크립트(`js/**/*.js` 줄·bytes, Git 작업 트리 그대로)로 셌다. 줄 수 감소는 목표가 아니다(설계서 §1).

| 범위 | 기준 `fee5c03` | 최종 | 차이 |
| --- | --- | --- | --- |
| 공개 파일 `js/core/hint-explanation.js` | 2,368줄 · 124,152 B | 363줄 · 14,712 B | −2,005줄 |
| 설명 코드 전체(공개 파일 + `js/core/explanation/`) | 1파일 · 2,368줄 · 124,152 B | 12파일 · 2,657줄 · 142,456 B | +289줄 · +18,304 B(모듈 머리 주석·import/export·JSDoc 타입) |
| 제품 JS 전체(`js/**/*.js`) | 104파일 · 22,859줄 · 1,008,563 B | 115파일 · 23,148줄 · 1,026,867 B | +11파일 · +289줄 |
| 공개 파일의 전이 의존(자기 포함) | 23파일 · 5,259줄 | 34파일 · 5,548줄 | +11파일 |

최종 `explanation/`: basic 270 · chains 301 · colors 202 · fish 204 · forcing 257 · refs 134 · sets 288 · shared 83 · sk-loop 100 · uniqueness 331 · wings 124줄.

## 3. 공개 계약 (무변경)

- 경로 `js/core/hint-explanation.js`, export 5개 `explainStep`·`explainStepForDetail`·`isExpertTechnique`·`collectGroups`·`parseHintRefs` 그대로(뒤 둘은 `refs.js`에서 다시 내보낸다).
- 제품 소비처(실제 `import` 검색, 기준과 같음): `explainStep` ← `ui/technique.js`·`ui/quiz.js`, `explainStepForDetail` ← `ui/play-hint-frames.js`·`hint-preview/main.js`, `collectGroups`·`parseHintRefs` ← `ui/hint-scene.js`, `isExpertTechnique` ← 제품 소비처 없음(공개 파일 안과 시험). `explanation/*`를 직접 import하는 제품 파일 0 — 시험 "내부 모듈 경계"가 지킨다.
- 공개 파일에 남은 것(조립): `lessonOf`(자세히 고르기)·`briefRule`(요약 고르기·guard)·`resultFrame`·`resultText`·`lessonBasis`·`FOCUSED_RESULT`·`explainStep`·`explainStepForDetail`. 이 함수들의 본문은 `briefRule`을 빼고 **기준 `fee5c03`과 글자까지 같다**. `briefRule`은 최상위 guard 30개의 조건식·순서가 같고, 분기 본문이 해법 모듈 호출로 바뀌었으며, 안쪽 guard 세 곳(Medusa·ALS-XZ·ALS 체인)은 해법 모듈이 `undefined`를 돌려주고 공개 파일이 `text !== undefined`로 다음 분기·SUMMARY로 간다(05D).
- 자세히: kite → petals → forcing → forcingNet → skLoop → chain → nodes → 해법 switch → 기본 두 장면. 요약: petals → skLoop → forcingNet → forcing → 해법별 guard → chain → nodes → `SUMMARY`. 두 순서를 하나로 합치지 않았다. brief도 full을 먼저 계산해 결과 장면을 재사용한다.
- 05F 판단: 결과 조립을 더 떼지 않았다 — 결과 장면이 `lesson`·`step.visual`·basis를 함께 쓰고 brief가 full 결과를 재사용해서, 떼면 두 파일을 같이 읽어야 한다.

## 4. import graph (스크립트 계산, 정적 `import`/`export … from`)

| 항목 | 기준 | 최종 |
| --- | --- | --- |
| 제품 JS 노드·간선 | 104 · 391 | 115 · 431 |
| SCC 수 | 102 | 113 |
| 순환 SCC | 1개 — `ui/select.js`·`ui/dom.js`·`ui/components.js`(기존, AICO-07 범위) | 같은 1개(새 순환 0) |
| 동적 import | `bundle.js` 2곳(기존) | 같음 |
| `core/` → `app/`·`ui/` | 0 | 0 |
| `explanation/*`의 실행 의존 | — | `logic/grid.js`·`logic/step.js`·`shared.js`(refs·shared는 `grid.js`만). 해법 모듈끼리 0, 공개 파일로 0 |

- `shared.js` export 21개 중 20개는 둘 이상의 모듈이 쓴다. `strongReason`(`colors.js`만)은 기준의 공용 구간에 있던 것을 05A가 그대로 옮겼고 `strongHouse`(W-Wing)의 글 형태라 함께 둔다.
- 실제 공유 관계: `houseOf` — ALS(`alsFrame`)·Death Blossom·강제 증명(`forcingEvidence`)(설계서 §2를 05F에서 정정, SK는 쓰지 않음), `candidateConflict` — 색칠·강제 증명, `strongHouse` — W-Wing·`strongReason`(색칠).

## 5. 기능별 탐색 파일과 추가 문맥

"기준"은 모두 2,368줄 한 파일 안의 구간이었다. 최종 진입 파일 크기는 처음 열 파일의 크기일 뿐이다(대리 지표 — **AI 토큰 절감률은 측정하지 않았다**, AICO-09).

| 고칠 것 | 최종 진입 | 추가 문맥(필요할 때만) | 국소 시험 |
| --- | --- | --- | --- |
| 싱글·교차·부분집합 설명 | `explanation/basic.js`(270줄) | `shared.js`(83), 요약 guard는 공개 파일 `briefRule` | `unit/hint-explanation-equivalence`, `unit/logic`, `browser/hint-scene` |
| Fish·Finned·리모트 페어·빈 사각형 | `fish.js`(204) | 같음 | 같음 |
| XY/XYZ/W-Wing | `wings.js`(124) | `shared.js` `strongHouse` | 같음 + 민감도 `w-wing/*` |
| UR·히든 렉탱글·BUG+1 | `uniqueness.js`(331) | 결과 근거 `lessonBasis`·BUG 요약 후보 복원은 공개 파일 | 같음 + 민감도 `unique-rectangle-1/*`·`bug-plus-one/*` |
| 색칠·3D Medusa | `colors.js`(202) | `shared.js` `candidateConflict`·`strongReason` | 같음 + 민감도 `simple-colors/*`·`3d-medusa/*` |
| ALS·Sue de Coq·Blossom | `sets.js`(288) | 요약 guard 실패 흐름은 `briefRule` | 같음 + 민감도 `als-*` |
| 체인·묶음·kite | `chains.js`(301) | 자세히 kite→chain→nodes·전문가 도입 장면은 공개 파일 | 같음 + 민감도 `aic/*`·`continuous-loop/*`·`skyscraper/*` |
| 니시오·강제 네트 | `forcing.js`(257) | `shared.js` `houseOf`·`candidateConflict` | 같음 + 민감도 `forcing-*` |
| SK 루프 | `sk-loop.js`(100) | 요약 skLoop가 forcingNet보다 먼저(공개 파일) | 같음 + 민감도 `sk-loop/*` |
| 참조 해석(그룹·지시어) | `refs.js`(134) | 없음(설명 생성과 독립) | `unit/hint`, 참조 사례 7개 |
| 결과 장면·모드·dispatch | `hint-explanation.js`(363) | 해당 해법 모듈 | 전체 기준 + `browser/hint-scene`·`play-render` |

## 6. 동등성 — 05A~E와 05F 최종

- 매 세션: 기준 지문 `check` 1,418사례 + 참조 7 + isExpertTechnique 55 같음, `diff --base`(05B~E는 착수 시 `js/` 복사본) 다른 사례 0, 기준 지문(`54f8e913…`)·DOM 스냅숏(`aec98434…`, 86키) sha256 불변.
- 05F 최종: **실제 Git 워크트리 `fee5c03`**과 최종 HEAD의 원문 비교 — `diff --base <worktree>/js/core/hint-explanation.js` 1,418사례 + 민감도 24 + 참조 7, 다른 사례 0. 비교하는 부분: `explainStep`·full·brief·default, 장면마다 `collectGroups`(Map 순서·참조)·`parseHintRefs`(visual 있음/없음), 출력과 입력 사이 참조 관계(`aliases`), 모든 호출 뒤 입력 불변. 직렬화는 키 삽입 순서·`undefined` 키·배열 순서·빈 자리·오류(`$throw`)까지 구분한다(CORPUS §2). isExpertTechnique 55개는 `check`가 기준 지문과 비교.

## 7. 합성 검증(05F F2) — 범위와 한계

**실행 ≠ 검출**: 코퍼스가 어떤 줄을 실행한다는 것은 그 줄을 바꾸면 출력이 달라진다는 뜻이 아니다. 05F 변이에서 ALS-XZ 요약 guard의 `x !== undefined`, ALS 체인 guard `labels.length >= 2`, `explainNet` 분기 근거의 `choices[0]`은 실제 사례가 매번 실행하는 줄인데, 실제 사례에서는 x가 늘 있고 묶음 이름이 늘 둘 이상이며 두 분기 선택의 근거가 같아 바꿔도 출력이 같다 — 기준 지문이 잡지 못한다.

- **민감도 사례 24개**(`tests/helpers/hint-explanation-variants.mjs`, id `synthetic/variant/…`, kind synthetic — 실제 사례로 세지 않음): 실제 코퍼스 사례 하나 + 변이 하나. 변이 정의는 05C~E 기록을 재사용(후보 전부 511, 해법 칸 511, 칸 밀기 `(cell + 40) % 81`, 모두 묶기 = 같은 상자 첫 다른 칸, `easter/011` 분기 단위 0, `practice/forcing-net#1` 분기 같은 모순, AIC `practice/aic#0`의 chain을 붙이기 등).
- **기대값**: `tests/fixtures/hint-explanation.variants.json` — 기준 SHA `fee5c03`의 실제 Git 워크트리 코드로 `write --variants`(같은 안전장치)로 만들었다. 지금 구현의 출력을 정답으로 쓰지 않았다. 기존 기준 지문은 바꾸지 않았다.
- **CI**: `unit/hint-explanation-equivalence`의 시험 1개가 같은 파일이 이미 만든 코퍼스에서 변이를 만들어 비교한다(코퍼스를 다시 만들지 않는다).

| 지키는 갈래(기준 줄) | 민감도 사례 |
| --- | --- |
| W-Wing 근거 단위 없음(554·556·562, 요약 `unitName(undefined)`) | `w-wing/no-strong-unit` |
| UR 바닥 없음(636) | `unique-rectangle-1/no-floor` |
| BUG+1 단위별 자리 수(873) | `bug-plus-one/unequal-spots` |
| 강한 링크 근거 없음 `strongReason`(107) | `simple-colors/no-strong-unit` |
| Simple Colors wrap 충돌 없음 fallback(968)·trap 증인 없음(932) | `simple-colors/wrap-without-clash`·`trap-without-witness` |
| Medusa 거짓 역할 b(993)·`?? falseRole`(997)·같은 칸 충돌 문장(909)·충돌 없음 fallback(1038)·요약 guard 실패 → SUMMARY | `3d-medusa/roles-swapped`·`uncolored-node`·`same-cell-clash`·`wrap-without-conflict` |
| ALS 단위 밖(1078)·ALS-XZ 요약 guard 실패 → SUMMARY·ALS 체인 guard 실패 → chain 요약·`alsLinks ?? []`(2177) | `als-xz/outside-unit`·`brief-guard-fails`, `als-chain/brief-guard-to-chain`·`no-als-links-with-chain` |
| 체인 링크 근거 없음(1286·1295)·묶음 약한 링크 전체 faint(1486·1499)·kite '한 단위'(2097) | `aic/no-link-unit`, `continuous-loop/all-grouped`, `grouped-aic/all-grouped-as-loop`(05E의 `easter/024` id=continuous-loop), `skyscraper/shifted-chain` |
| 니시오 근거 없음(1601)·네트 분기 없음(1642, 기존 오류)·같은 단위 모순(1676)·분기 근거 없음(1716)·분기 근거 `choices[0]` | `forcing-chain/no-units`, `forcing-net/no-split`·`same-unit-contradiction`·`split-without-evidence`·`split-unit-zero` |
| SK 예시 없음: `skExample` null(1782)·자세히 `[]`(1846)·요약 `""`(2027) | `sk-loop/no-example` |

**검출된 변이**(최종 코드 사본에 한 가지씩, 저장소 코드는 바꾸지 않음): 24종 모두 기존 기준 지문(1,418+7)은 **0개 차이**, 민감도 사례는 1~3개 차이로 **모두 검출** — W-Wing '그 단위' · UR 바닥 문장 · BUG 자리 수 구분자 · 같은 칸 충돌 문장 · `?? falseRole` → `"b"` · 거짓 역할 b → a · Simple Colors·Medusa fallback 문장 · colorTrap `[]` → `[frame("")]` · strongReason 문장 · ALS-XZ guard에서 `x !== undefined` 빼기 · ALS 체인 guard `>= 2` → `>= 0` · `alsLinks ?? []` → `?? [0]` · alsFrame `""` → `" "` · strongText·weakText fallback 문장 · 묶음 약한 링크 `faint: true` → `false` · kite '한 단위' · `: single` · 같은 단위 모순 문장 · `choices[0]` → `choices[1]` · 분기 근거 없음 `""` · SK `[]` → `[frame("")]` · SK 요약 `""` → `" "`.

**미검출·미검증으로 남는 것**:
- 민감도 사례는 갈래마다 대표 하나다. 같은 갈래 안의 다른 모양(예: 다른 해법 id·다른 원천)의 변경은 놓칠 수 있다. 05B~E의 전수 변이 비교(1,012 + 1,902 + 1,650 + 6,278)는 그 세션의 임시 스크립트로만 했고 저장소에 없다.
- 기준 코드의 미실행 범위(코퍼스 + 참조, 인접 범위를 합쳐 32 = CORPUS의 34): 민감도 사례로 26곳 도달. 남은 6곳:
  - **56** `count` `?? String(n)` — ALS 묶음을 10칸 이상으로 늘린 입력에서 공개 API로 닿는다(변이 탐색 17,016입력 중 확인). 잘못된 묶음에서만 나는 숫자 표기라 CI에 넣지 않았다(미검증으로 남김).
  - **123** `resultFrame`의 `?? frame("").visual` — `lessonOf`의 모든 갈래가 장면 하나 이상을 담은 배열 리터럴을 돌려주거나 던진다(해법 모듈 `explain*` 25개의 return을 espree로 확인, 변이 17,016입력에서 빈 lesson 0) → 공개 API로 닿지 않음.
  - **1582** `forcingEvidence` 공통 단위 없음 — 막는 후보·대체 후보 충돌 조합 30,618개 전수에서 0(05E) → 닿지 않음.
  - **1646·1664** `binaryReason`·`splitOutcome`의 `return ""` — 분기 없는 증명은 `explainNet`이 먼저 던지고 요약은 자세히 뒤에만 계산된다(05E) → 닿지 않음.
  - **2313** `mergedPart` `return null` — 두 호출처가 목록 길이 2일 때만 부른다 → 닿지 않음.
  닿지 않는 5곳은 코드를 글자 그대로 옮긴 것과 리뷰로만 지켜진다. 테스트를 위해 private 함수를 제품에서 내보내지 않았다.

## 8. 검증 도구 (05F F3)

- `write`의 Git 확인: `git status`·`rev-parse HEAD`가 실패하면 **거부**(전에는 `undefined`가 "변경 없음"으로 통과). 기준 구현이 정적 import로 닿는 파일이 모두 확인한 폴더(`impl`이 있는 폴더) 안의 Git 추적 파일인지 본다 — 폴더 밖 import·무시된(`.gitignore`) 파일 import는 거부. 복잡한 범용 Git 검증은 만들지 않았다(정적 `from "./…"`만 따라간다).
- 국소 비교: `--only` 접두로 시작하는 기준 사례·참조 사례가 지금 코퍼스에서 빠지면 문제로 센다(전에는 국소 비교에서 누락을 보지 않았다). 0개 비교 실패 계약 그대로.
- `diff`의 누락 검출(최종 검토 보완): 위 국소 비교는 `check`(`compareToBaseline`)에만 있었고 `diff`는 지금 만든 사례의 출력 차이와 0개 일치만 봤다 — 기준 `practice/x-wing#0~#3` 중 하나가 코퍼스에서 빠지고 나머지 셋이 같으면 `diff --only practice/x-wing#`가 성공할 수 있었다. 이제 `diff`도 기준 지문의 설명 사례·민감도 기대값의 사례·참조 해석 사례 id가 이미 만든 `corpus`·`variants`·`REF_CASES`에 있는지 본다(`--only`가 있으면 그 접두 범위, 없으면 전체). 빠진 id는 `<id>: 코퍼스에서 사라진 (민감도|참조 해석) 사례`로 출력하고 요약 줄에 `사라진 사례 N개`를 더하며 실패(종료 1)한다. 출력 원문 비교와 0개 일치 실패는 그대로, 코퍼스는 더 만들지 않는다. 비교 함수는 `lostIds` 하나(`tests/helpers/hint-explanation-snapshot.mjs`)뿐이고 새 검증 프레임워크는 없다.
- `check`·`diff`의 `--only`가 기준 지문·민감도 기대값의 어느 id와도 맞지 않으면 **코퍼스를 만들기 전에** 같은 메시지로 실패한다 — 시험 "diff --only 0개"가 코퍼스 전체를 만들던 비용이 없어졌다. 코퍼스 id는 기준 지문과 같아야 하므로(동등성 시험) 기준에 없는 접두에는 비교할 사례가 없다.
- 시험 `unit/hint-explanation-baseline-tool` 9 → 14개(이후 최종 검토 보완에서 18개 — 아래): Git 상태 조회 실패(이름이 `git`인 감싸개가 `status`만 실패시킴), 폴더 밖·무시된 파일 import, `write --variants` 기존 파일 보호, `check --only` 0개, 국소 비교 누락. 새 안전장치 시험 2개는 고치기 전 코드에서 실패함을 확인했다.
- 최종 검토 보완 시험 4개(14 → 18): `diff` 전체 비교가 사라진 설명·민감도·참조 사례 셋을 모두 잡고 다른 사례 0·사라진 사례 3으로 실패, `--only`가 설명(`practice/x-wing#`)·민감도(`synthetic/variant/`)·참조(`refs/`) 접두별로 자기 범위의 누락 하나만 잡고(접두 밖 누락은 세지 않음) 실패, 누락이 없으면 같은 `--only` 비교는 통과(대조), `lostIds` 단위 계약. 결정적이다: 시험이 도구·코퍼스 도우미·`js/`를 임시 폴더에 복사하고 그 복사본의 기준 파일에만 지금 코퍼스에 없는 id(`practice/x-wing#99` 등)를 더해, 기준 구현 = 지금 구현이라 출력은 모두 같게 만든다(원본 기준 지문·민감도 기대값은 건드리지 않는다). 고치기 전 `diff`로 돌리면 앞의 둘이 **실패**함을 확인했다(누락을 못 잡고 성공 종료). 기존 14개의 이름·단언은 그대로.
- 실행 비용: §9.

## 9. 시험 수·시간·배포본

| 항목 | 기준 `fee5c03` | 05E `96bee63` | 최종(05F) |
| --- | --- | --- | --- |
| unit 실행 수 | 510 | 525 | 535 — 05A~E +15(동등성 6·도구 9), 05F +6(민감도 1·도구 5), 최종 검토 보완 +4(도구 4) |
| browser 실행 수 | 189 | 189 | 189(새 시험 없음) |
| unit 전체 벽시계·CPU(같은 컨테이너 4코어, 2회) | 111.6/107.0초 · CPU 286/278초 | 127.4/117.9초 · CPU 350/331초 | 123.4/115.7초 · CPU 339/311초 |
| 설명 시험 두 파일(도구+동등성, 3회) | — | 21.4/21.2/20.4초 · CPU 69.9/68.3/63.6초 | 18.2/20.0/19.4초 · CPU 44.7/47.5/46.6초 |
| 배포본 `deploy/index.html` | 468,281 B | 469,304 B | 469,304 B(pages 469,360 B) — 기준 대비 +1,023 B(모듈 경계 import/export), 한도 819,200 B 안 |
| 시험 전용 고정 자료 | — | 기준 지문 248,175 B | + 민감도 기대값 5,472 B(배포본 밖) |

- 시간: AICO-05 전체로 unit CPU는 기준보다 약 30~50초 많다(코퍼스 1,418사례를 동등성 시험과 도구 `write` 시험이 각각 만든다). 05F는 05E 대비 도구 시험의 코퍼스 실행 한 번을 없앴다(도구 시험 파일 CPU 약 42초 → 23초). 벽시계 차이는 반복 사이 흔들림(8~10초)보다 작아 개선으로 주장하지 않는다.
- 남은 비용의 원인: 동등성 시험과 `write` 성공 시험이 서로 다른 프로세스에서 각자 코퍼스를 만든다. 공유하려면 코퍼스 캐시나 시험 구조를 바꿔야 해서 AICO-09로 넘긴다.
- 최종 HEAD 결과: lint(`--max-warnings=0`)·typecheck·format:check 통과, unit **535/535**(최종 검토 보완 뒤 HEAD, browser와 동시에 돌려 벽시계 3분 41초·CPU 6분 24초 — 위 표와 비교하지 않는다. 보완 전 531/531은 114.5초·CPU 313초), browser **189/189**(5분 25초, unit과 동시 실행. 보완 전 4분 37초 — `hint-scene`·`play-render`(DOM 스냅숏 86개 기대값 그대로)·`hint`(적용·Undo)·`learning`·`learning-flows`(학습·직접 입력) 포함), build·build:pages. 각 1회. 기준 배포본 468,281 B는 `fee5c03` 워크트리를 05F에서 다시 빌드해 확인했다. CI 결과는 PR #124.

## 10. 남은 위험·미검증·다음 행동

- 실제 AI 토큰 절감률은 측정하지 않았다(AICO-09). §5의 줄 수는 대리 지표다.
- 별도 연구 아카이브는 git tree에서 확인되지 않았고 05A~F에 따로 받은 연구 입력도 없다 — 연구 자료는 **미검증**.
- §7의 닿지 않는 5범위와 대표 하나만 둔 갈래는 출력 비교로 완전히 지켜지지 않는다.
- AICO-04부터 알려진 다중 탭·저장 공간·퀴즈·reload 간헐 실패와 학습 안내 누출은 해결하지 않았다(05F 실행에서 보지 못했다는 것은 해결의 근거가 아니다).
- 검증 비용을 더 줄이려면 코퍼스를 원천별로 나눠 만들거나 시험 파일 사이에 공유해야 한다 — 구조 변경이라 AICO-09로 넘긴다(§9).
- AICO-06·UI 개편은 시작하지 않았다.
