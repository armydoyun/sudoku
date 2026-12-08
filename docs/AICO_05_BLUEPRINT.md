# AICO-05 — 힌트 설명 시스템의 해법별 응집과 출력 동등성

상태: PROPOSED. 기준 main `fee5c030ffe31ba85b286ac5387b56d1cb067a4a` (PR #117 병합, AICO-04 완료). 대상 `js/core/hint-explanation.js` 2,368줄·124,152 B(Git tree). 실제 착수 시 최신 main/열린 PR 확인. 제품 동작을 보존하는 리팩터링이며 힌트 연구/최적화 세션이 아니다.

## 1. 목적·불변 조건

해법 하나의 설명을 고칠 때 다른 해법의 증명과 UI의 상태까지 읽을 필요가 없게 한다. 공통 표현·해법별 장면·공개 진입점의 경계를 명확히 한다. 총 줄 수 감소나 파일 수 증가는 목표가 아니다. 기존 설명의 정확성·교육적 정보량·표시 순서·근거와 결론을 그대로 유지한다.

- 공개 경로 `js/core/hint-explanation.js`와 다섯 export `explainStep(scene, board)`, `explainStepForDetail(scene, board, detail = "full")`, `isExpertTechnique(id)`, `collectGroups(visual)`, `parseHintRefs(text, visual)`를 보존한다(아래 검증에서 전부 확인). 반환 형식·순서·optional 필드의 유무·오류/기존 fallback·입력 변경/참조 계약을 그대로 둔다. 내부 경로를 UI가 직접 읽게 하지 않는다.
- `Scene`은 단계 직전 후보 `cands`와 `step`, board는 전달받은 값이다. 입력 복제/동결을 강제하지 않는다. 후보를 임의 재계산·정규화하지 않고 기존 createGrid(board)와 실제 후보 비교의 의미를 보존한다.
- `Explanation`: text, visual(units/cells/cands/links), optional examples/part. 역할, group, faint, 배열 순서, 중복 제거 우선순위, links 방향, examples 순서, part 제목/내용, 한국어 조사·공백·구두점까지 동등. 단순 장면 수 일치로 통과시키지 않는다.
- `logic/step.js`의 Step/Visual과 `logic/extended.js`의 등록 목록·해법 순서/난이도·생성/풀이/검증 알고리즘, `hint.js`의 findHint/findNextStep/buildScenes/relevantSteps, `practice.js`·튜토리얼·glossary 등 변경 금지. 설명 생성은 해법을 다시 증명하거나 새로운 제거 대상을 만들지 않는다.
- AICO-04의 planHint/힌트 UI(brief/full, 단계적 공개, 비교 예시, 장면 그룹, 보드 강조/ARIA, apply/Undo), 기존 HTML/CSS/DOM/저장 포맷 불변. UI/코어 해법이 새 내부 모듈을 직접 import하지 않게 한다. 기존 K4와 SOLVING_TECHNIQUES의 의미 유지.
- 연구 자료/코퍼스/설명 품질 지표를 재선정하거나 결과를 개선하려 하지 않는다. 현재 git tree에서 별도 PS 연구 아카이브는 확인되지 않았다. 별도 제공받은 연구 입력이 있으면 출처·버전·접근 여부와 사용 범위를 기록한다. 없는 자료를 재현했다고 주장하지 않는다.
- 순수 ESM, 런타임 의존성 0, core→app/ui/DOM·Date.now·Math.random 금지. 해법별 클래스·플러그인 registry 프레임워크·범용 context·동적 import·중복 dispatch 엔진 금지. 기존 build, PWA, hint-preview 유지. 내부 모듈 사이 순환 import 금지. 공유 헬퍼는 실제 다중 사용·의미 일치로 판단하며 이름이 같다는 이유로 logic/step의 구현을 합치지 않는다.
- 기존 시험의 이름·개수·단언·fixture·환경·timeout·retry·skip을 보존한다. 800 KiB 제한 불변, 실제 배포본 기록. AICO-04에서 알려진 다중 탭·저장 공간·퀴즈·reload 간헐 실패 및 학습 안내 누출은 별도 과제.

## 2. 현재 구조와 중요한 결합

기준 SHA 줄 번호(이동 후 심볼로 탐색):

| 구간 | 실제 책임 |
| --- | --- |
| 31~110 | frame/house/focus/clue/pastClues/pattern, 단위·후보 이름·목록, holders, uniqueBy, strongHouse/strongReason |
| 120~164 | resultFrame/resultText: 결론·근거 병합, keyOf/uniqueBy/markList |
| 168~370 | full-house/naked-single/hidden-single, pointing/claiming, naked/hidden subset |
| 371~531 | fish/franken, remote-pairs, finned/sashimi, empty-rectangle |
| 532~906 | wing, rectangleIntro/rectangle/rectangleExtended, BUG+1 |
| 907~1247 | candidateConflict/conflictReason, colors/medusa, alsFrame/ALS-XZ/ALS chain/Sue de Coq |
| 1248~1507 | ChainNode, 단일/묶음 노드, strongText/weakText/linkFrames, chain/kite/nodeChain |
| 1508~1550 | Death Blossom |
| 1552~1850 | forcingEvidence, singlesFrames, contradictionFrame, forcing chain/net, skExample/skLoop |
| 1853~1979 | lessonOf dispatch, lessonBasis, FOCUSED_RESULT, explainStep, isExpertTechnique |
| 1982~2202 | briefRectangle/briefRule (full과 우선순위 다름, 일부 조건 실패시 계속 탐색) |
| 2211~2240 | explainStepForDetail (full을 먼저 계산; brief는 결과 재사용; expert chain intro) |
| 2247~2368 | collectGroups, INLINE_REF, parseHintRefs |

**결론 병합 계약**: resultFrame은 결과 후보(place/off)를 먼저 두고, 마지막 장면 및 basis의 on/a/b와 모든 장면의 blocked를 결합하며 keyOf 첫 항목 우선. cells는 확정 pivot→마지막 장면의 non-clue→basis→모든 clue 순, units는 basis 우선, links는 basis. hidden-single의 별도 결과 문장, hidden-rectangle의 lessonBasis(가정/단서 제외, links 빈 배열), optional group 속성 보존.

**자세히 dispatch**: skyscraper/two-string-kite → petals → forcing → forcingNet → skLoop → chain → nodes → technique switch → 두 기본 장면 fallback.
**요약 dispatch**: petals → skLoop → forcingNet → forcing → 개별 해법 순서 → chain → nodes → SUMMARY[technique]. 중간 조건문이 일치해도 fin/medusa/ALS 등의 추가 조건이 실패하면 뒤로 진행하는 경로가 있다. full과 brief를 하나의 registry 순서로 통일하지 않는다. detail="brief"도 기존처럼 full 계산을 먼저 수행하고 마지막 결과 장면을 재사용한다. hidden-single 결과 대상 제거, BUG+1 후보 복원, 전문가/확장 chain의 두 링크 도입 설명 보존.

**공통 헬퍼의 실제 결합**: strongHouse는 wing과 요약 및 강한 링크 근거, candidateConflict는 색칠과 forcingEvidence에서 공유, houseOf는 ALS(alsFrame — ALS-XZ·ALS 체인)·Death Blossom(꽃잎 장면)·강제 증명(forcingEvidence)이 공유(SK 설명은 쓰지 않음 — 05E 결합 분석·05F import 확인으로 정정), medusaGroups/medusaConflict/colorTrapWitnesses는 full과 brief 공용. skExample·contradictionText·binaryReason·splitOutcome은 증명 요약도 사용. 이들을 범용 객체로 전달하지 않고 실제 응집 경계에 둔다.

## 3. 권장 내부 모듈

기존 공개 facade를 유지하고 `js/core/explanation/` 아래 flat 모듈을 권장한다. 기존 ESM 빌드와 정적 검사(경로/glob)가 하위 폴더를 읽는지 확인한다. 실제 의존성 때문에 다른 이름·경계를 선택할 수 있다.

| 모듈 권장명 | 책임 |
| --- | --- |
| shared.js | Explanation/Mark 타입과 진짜 공용 frame·표시·목록·근거 헬퍼 |
| refs.js | 그룹 수집 및 텍스트 참조 해석(설명 생성과 독립) |
| basic.js | 싱글·교차·부분집합 full/관련 brief |
| fish.js | fish/finned/sashimi/franken·remote pairs·empty rectangle |
| uniqueness.js, wings.js (또는 한 패턴 모듈) | UR/hidden rectangle/BUG, wing |
| sets.js, colors.js | ALS/Sue de Coq/Blossom, 색칠/Medusa |
| chains.js | 단일/묶음 체인·고리·kite |
| forcing.js, sk-loop.js | 강제 증명·분기 및 SK 예시 |
| 기존 hint-explanation.js | 공개 API, 정확한 full/brief dispatch 및 결과 조립 |

공유 텍스트 helper와 visual helper를 더 나눌 필요가 있을 때만 나눈다. leaf 간 직접 참조는 같은 의미의 작고 순수한 함수로 제한. facade는 어느 leaf에서도 import하지 않는다. resultFrame/briefRule 일부가 facade에 남는 것은 정상(조립 책임). 신규 파일별 JSDoc 타입은 실제 권위 정의를 import; Step/Visual/Scene 재정의 금지. full/brief 대응 로직은 가급적 같은 계열 모듈에 두되 분기 순서·guard·fallback은 facade에 명시. 매 세션마다 필요한 부분만 옮긴다.

## 4. 세션·체크포인트

AICO-05A~F 각각 별도 구현 PR. 선행 세션 조율자 검토·병합 후 착수. AGENTS의 AICO 순서 준수: 첫 변경 커밋·push→Draft PR→정식 시험, CP마다 CURRENT 업데이트·커밋·push, 같은 PR 유지. 최종 HEAD 필수 CI 성공 후 Draft 해제, 자동 머지 금지. UI-03~06 및 다른 AICO 세션과 병행 금지. 공통 CP0 기준·영향 범위 확인, CP1~n 최소 단위 이동, CP마감 국소+전체 검증 및 지도 갱신. 실패/부분 완료/미검증 구분. 동일 HEAD 성공 검증을 반복하지 않는다.

### 05A — 기준선·참조 해석·공통 기반 (중~높 위험)
- A1 먼저 기준 main의 정확한 출력에서 재현 가능한 설명 동등성 코퍼스와 검증 도구를 구축한다. 기존 tests/unit/logic의 COVERAGE_SEEDS 및 150 시드, 테스트의 hidden-quad/Franken/Blossom/Nishio/Easter Monster·SK/forcing-net 실제 사례, createPractice/튜토리얼/연습 예제, 실제 등록 ALL_TECHNIQUES를 조사·재사용한다. 전체 150개를 무조건 새 시험에 복제할 필요는 없으며 시간 예산과 범위를 기록한다. 생성 난수 고정, 실제 scene.cands 및 board 저장/재현, applyStep 전 상태. 모든 등록 id의 실제 유효 사례 확보 여부와 부족한 id를 명시하고 임의 가짜 증명으로 채우지 않는다. 일반·확장·희귀 해법 분기(UR1~6/hidden, finned/sashimi, 단일/묶음/loop, Medusa wrap/trap, forcing cell/unit contradiction·net split/direct, SK examples, singles 이미 지운 후보, optional fields)별 coverage 표. 가능한 실제 변형 예제를 추가. 인위적인 fallback/우선순위 충돌 검사는 별도 synthetic로 표시한다.
- A2 고정 기준 출력 검증: explainStep/full/brief/default, isExpertTechnique, 각 장면 collectGroups/parseHintRefs. 입력 순서·배열·Map 엔트리 삽입 순서·키 존재(undefined vs absent)까지 비교하는 직렬화/동등성 정책 명시. 원문 차이를 케이스 ID/해법/모드/장면/필드까지 진단 가능. 기준 SHA에서 만든 기대값/해시를 커밋하고 정기 시험은 비교만(실패 해결용 갱신 금지). 원문 dump+기준 worktree 비교 방법, 실제 값과 참조/입력 불변 검증(기존 alias를 무조건 복제하지 않는다). 기준과 HEAD에서 같은 시험 실행, 대표 문구·role·배열 순서 변이가 실패하는지 확인 후 되돌린다. 비결정적 사례 제외 시 이유/대체 사례를 적는다. 기존 연구 파일이 있다면 별도 읽기 검증, 변경 금지.
- A3 refs의 collectGroups/parseHintRefs(좌표 먼저, 그룹 A~D·pivot·두 날개·링크 faint 제외·지시어 문맥·미해석 text 유지)를 이동하고 공개 facade re-export 유지. shared의 기존 공용 표현 함수만 이동. resultFrame/dispatch 및 해법 본문은 그대로. baseline 검증 도구가 너무 무거우면 별도 수동 전체 corpus 명령과 제한된 결정적 CI subset을 두되 대표 모든 id/핵심 분기 및 누락 보고 유지; CI 시간 증가 실측. 기존 시험 축소 금지.
- 검증: unit/logic,hint,play-hint-frames,play-hint 및 신규 동등성 시험, browser/hint,hint-scene,play-render,learning/learning-flows, build/pages. 04F 결과 문서의 play-board 실제 dom/puzzle-names import 설명 수정, ROADMAP 04F 병합 및 05A 진행 반영.

### 05B — 기초 해법과 Fish 계열 (중~높 위험)
- B1 full-house/naked-single/hidden-single, pointing/claiming, naked/hidden subset. board와 cands 비교, 제외 이유, 단서 faint, 숨은 싱글 결과 문장 및 brief의 대상 숨김 그대로.
- B2 fish/franken, finned/sashimi, remote-pairs, empty-rectangle. base/cover/box·fin·분기 가정과 공통 제거, 링크 방향, 후보/그룹 순서 유지. full/brief 부분을 함께 이동하되 briefRule의 기존 guard와 순서 보존. 별도 가족 dispatch 도입 불필요.
- 검증: 해당 계열의 실제 사례 출력 일치, 전체 A 기준 fixture 불변, 기존 unit/logic,hint,play-hint-frames 및 browser/hint-scene(히든 싱글 등), hint, play-render, learning. 05C 범위 침범 금지.

### 05C — Wing·유일해 패턴 (높 위험)
- C1 explainWing(XY/XYZ/W), strongHouse/strongReason의 실제 공용 위치 재사용. pivot/wing 그룹, 링크와 두 가정의 후보 역할, 결론 이전 공개 수준 유지.
- C2 rectangleIntro/explainRectangle/explainRectangleExtended/briefRectangle와 BUG+1. UR1~6, hidden rectangle의 모서리/roof/floor·추가 후보·가상 배치 examples, FOCUSED_RESULT의 lessonBasis, 유일해 전제·문장·결론 시각 정보·BUG brief 후보 복원 그대로. 관련 brief를 계열 모듈에 놓고 guard/fallback은 유지.
- 검증: 실제 UR 모든 유형·hidden·BUG 및 wing 사례별 full/brief 출력 비교, examples/그룹/링크 및 결과 누적 근거, 기존 browser/hint-scene(XY-Wing 라이트/다크, UR 비교 예시), play-render, learning/hint, 전체 기준.

### 05D — 색칠·ALS·Death Blossom (높 위험)
- D1 simple-colors/3D Medusa. colorPropagation/colorTrapWitnesses/colorTrap, medusaGroups/medusaConflict, conflictReason/candidateConflict. wrap/trap, 같은 칸·같은 단위 충돌 및 빈칸 후보가 모두 막힘의 증거 선택·순서 보존. candidateConflict는 forcingEvidence와 실제 공유하므로 작은 공용 헬퍼 또는 순수한 leaf 경계로 옮겨 순환 방지.
- D2 ALS-XZ, ALS chain, Sue de Coq, Death Blossom. alsFrame·집합/후보/제한 공통 후보/중심·꽃잎 순서, 묶음 A~D의 역할·가정별 결과. Death Blossom의 step.petals 분기 위치 유지. full/brief의 medusa·ALS 조건이 성립하지 않을 때 기존 후속 분기와 SUMMARY fallback 보존.
- 검증: 해당 실제 변형 coverage, unit/logic,hint,play-hint-frames, browser/hint-scene(Sue de Coq·색/그룹), hint, learning, play-render, 전체 기준.

### 05E — 체인·강제 증명·SK Loop (최고 위험, E1~E3 별도 CP)
- E1 ChainNode/single/nodeName/placeOf/placeIn/nodeMarks/linkUnit/strongText/weakText/meetPlace/bothEndsText/sameLink/linkFrames/chainEnd와 explainChain/explainKite/explainNodeChain. skyscraper/kite가 chain보다 먼저인 full 분기, 단일/묶음 노드·연속 루프·강/약 링크·faint·기존 chain intro 및 결과 후보 보존. brief chain과 node의 순서/조건 유지.
- E2 forcingEvidence/singlesFrames/contradictionFrame/assumptionFrame/explainForcing, netChoices/binaryReason/deadEnd/splitOutcome/inPart/explainNet. Step.forcing/forcingNet의 proof 데이터 소비만 분리. cell/unit 모순, 분기 순서, 이전 placements·earlier, part title/detail, blocked/assumed-in/out, 가정별 결론을 그대로. 새 증명 탐색·축약 금지.
- E3 skExample/explainSkLoop(예시 배치, anchors/locks, 집합/단위/결론)와 brief 연동. 실제 싱글·증명·고리 코드에 손대지 않는다. full/brief의 proof 우선순위 차이 재확인.
- 검증: 실제 긴 AIC, grouped-aic, continuous-loop, forcing chain/net, SK, Easter Monster 증명 사례, 기존 정답 대조 및 설명 동등성, browser/hint-scene(긴 AIC·마지막에 제거), hint, play-render, learning. 각 CP의 결과 동등성 비교 및 최종 전체. E2/E3가 자원 제한으로 어려우면 조율자 승인 하에 추가 PR 분할, 기존 PR의 성공 체크포인트 보존.

### 05F — 공개 조립·전체 동등성 최종 검토 (높 위험)
- F1 남은 facade의 lessonOf/briefRule/resultFrame/lessonBasis/explainStepForDetail를 검토한다. 가독성과 문맥 감소의 이점이 있을 때만 결과 조립을 작은 모듈로 옮긴다. 공통 결과/전문가 intro/full→brief의 정확한 순서, fallback·조건 short circuit, optional fields·기존 참조 계약 보존. 기존 다섯 공개 심볼과 모든 import 소비처(hint preview, UI play-hint-frames/hint-scene 등)를 실제 확인.
- F2 A에서 만든 기준과 최종 모든 실제 케이스의 출력 비교(기대값 파일 무변경), 기존 86 DOM 스냅숏/레이아웃/힌트 픽셀·학습·실제 적용과 Undo. corpus/분기 coverage와 누락·시간·용량 명시. 같은 기준 입력과 설정, 본문/시각 배열 비교(필요시 PLAY_RENDER_DUMP 활용, UI 스냅숏 갱신 금지).
- F3 `docs/AICO_05_RESULT.md` 작성: 기준과 최종 전체 소스/대상 영역 줄·bytes·파일 수·직접/전이 import·SCC·공개 계약·대표 기능 진입 파일/필요 문맥·시험 수/시간/번들, 기준 출력 일치 및 미검증·연구 자료 접근 여부. docs/README·OVERVIEW·FEATURE_MAP·K4 계약 색인·ROADMAP 정합성. 토큰 절감량 미측정(AICO-09). AICO-06/UI 개편 자동 착수 금지.

## 5. 완료 게이트
- 기준 출력을 고정한 검증이 전체 세션에서 유지돼야 한다. 내용/순서 차이 0(기준의 기존 결함도 별도 기록). 해시 충돌 가능성에 대비해 원문 비교 및 입력·결과 구조 계약 시험을 유지. 실제 실행하지 않은 실험을 PASS로 보고하지 않는다.
- 기존 해법 목록·발견 순서·풀이 결과·연구 자료·hint.js·HTML/CSS·UI·저장 형식·외부 공개 경로·기존 시험을 변경하지 않는다. 새 모듈은 기존 의존 경계를 유지. 신규 코드 복잡성 및 전체 영역 증가량을 측정, 필요 없는 추출은 하지 않는다.
- 매 세션 최종 HEAD lint, typecheck, format:check, unit/browser, build/build:pages 및 CI all checks pass. 기준 보고 unit 510/browser 189, 배포 468,281 B; 실제 착수 시 확인. 간헐 실패는 기록 및 기준 비교, 신규 회귀 의심은 숨기지 않는다.
- 조율자 검토 후 병합, 다음 세션 독립 착수. 차단은 PARTIAL/BLOCKED. 자동 머지 금지.

## 6. 보고 형식 및 모델
ID/CP/브랜치/PR/HEAD · 옮긴 심볼/책임·공개 계약·분기 순서 · 비교 케이스/해법/모드/장면 수 및 누락 · 구체 동등성 근거/실패 차이 · 기존 시험과 신규 시험, 시간·배포본 · 알려진 위험/미검증/다음 행동. 05A·C·D·E·F 상위 모델/High, 05B 일반~상위 모델/High 권장. 실제 실행 환경 기준. 에이전트 교체는 같은 브랜치·PR·CURRENT에서 미완료 CP 재개.
