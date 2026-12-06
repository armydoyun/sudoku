# Phase B 구현 인수인계

분석 기준은 구현 `b3b817aa9c0dab7830d3d1b8a1a388759962cb3d`, main `983cadd9eb2f2f38e490376314dcca99ae618c74`, 두 커밋을 부모로 둔 통합 `589898b6d926fbb5987b51831fe4b2b3ac1e725a`다. #81·#82의 도크 포커스와 반응형 보정이 포함됐다. 보존 커밋의 변경은 이 연구 디렉터리에 있다.

## 호출 경로와 책임

1. `js/ui/game.js`의 `hintForward`는 일반 플레이의 G이고 설정이 참일 때 옵션을 전달한다. `ordinaryStep`은 `exercise`, `guide`, `game.practice`를 제외한다. 연습·코칭은 기존 경로를 쓰고 H는 `hint` task로 구분한다.
2. `js/app/generate-client.js`의 `requestHint`는 puzzle·solution·board·notes를 `slice`로 복제한 뒤 비동기 Worker 시작을 기다린다. `TASKS.nextStep`만 선택적 옵션을 받아 `findNextStep`으로 넘긴다. 기존 `generate.js` 프로토콜 `{id,task,args}`와 `{id,result|error}`는 그대로 사용한다.
3. `js/core/hint.js`의 `findNextStep`은 `problems`, `hintGrid`, `nextTeachingStep` 순으로 기존 Step을 고른다. `simplifyForcingHints === true`이며 Step이 `forcing-chain` 또는 `forcing-net`일 경우에만 순수 코어에 Grid와 원본 Step을 넘긴다. 정답은 기존 힌트 전처리가 사용하며 간소화기에 전달하지 않는다. `hintGrid`는 값에서 후보를 계산하고, 0이 아닌 메모만 교차 적용한다. 반환하는 scene 후보는 간소화 전의 실제 스냅샷이다.
4. `js/core/logic/forcing-proof.js`가 형식 검사, 독립 재생, 보존 확인과 삭제를 맡는다. `forcing.js`는 현재 탐색기와 공유 Step 생성기 `chainStep`, `netStep`를 제공한다.
5. `applyFoundHint` → `hintFrames` → `explainStepForDetail` → `showHint`가 Step의 proof를 읽어 장면·후보·강조 및 타임라인을 만든다. 간소화는 별도 문장 합성기나 DOM 경로를 갖지 않는다. 적용은 마지막 장면에서 기존 `applyHintStep`을 사용하며 Undo/Redo는 게임의 기존 조작 이력을 사용한다.

## 실제 검증기

- **형식**. 지원 ID, 자기 Step의 own proof 필드 1개, 반대 proof 필드 없음, 빈 placements 및 단일 `[cell,digit]` eliminations를 요구한다. elimination은 공통 첫 가정이다. `Reflect.ownKeys`로 proof·split·contradiction의 필드 모양을 확인하고, 값과 무관한 여분 필드도 거부한다. `dense`가 희소 배열을 거부한다. placement와 근거 unit 배열은 같은 길이이며 첫 unit은 null이다. contradiction은 `{cell}` 또는 `{unit,digit}`이다. Net 분기는 nullable unit과 두 개의 단일 모순 branch를 갖고 중첩 분기는 허용하지 않는다.
- **Grid**. `values`와 `cands`는 길이 81의 밀집 배열이며 값 0–9와 마스크 0–511만 받는다. 확정 칸 후보 0, 빈칸 후보 존재, 이웃 확정과의 충돌 없음, 모든 단위에서 숫자가 확정 또는 후보로 존재함을 확인한다. peer 대조는 초기 한 번이다. 해 존재나 유일 해를 이 함수에서 다시 풀지 않는다.
- **재생**. `replayTrace`는 값과 후보 배열을 복제한다. 각 배치 전에 빈 활성 후보와 전체 판의 모순 부재를 확인한다. 가정 이후 null은 naked single, unit은 해당 단위의 해당 숫자 유일 위치다. 기존 `placeDigit`가 값과 후보를 갱신한다. 지정한 빈칸 또는 단위 숫자의 후보 소실로 끝나야 한다. 분기 Net은 공통 전제를 재생한 뒤 `exhaustiveSplit`으로 정확히 두 후보 또는 두 위치임을 확인하고, 각 branch를 같은 전제에서 독립 복제한다. 모순 검사에는 81칸 스캔과 27개 단위의 비트마스크 합집합을 쓴다.
- **보존**. `preservesProof`는 분기 유무·단위, 대응 trace의 첫 가정·종료 모순, `(placement, unit)`의 순서 있는 부분수열을 확인한다. branch 순서를 유지하고 각 종료 모순을 그대로 유지한다. 재구성 후 technique과 직접 효과를 다시 대조한다. 논리 검증만 통과하는 다른 증명도 이 경로에서 보존 조건을 충족해야 한다.

## 삭제 순서와 Step 재구성

`simplifyForcingProof`는 원본 모양·Grid를 검증하고 원본 proof를 재생한다. 분기 Net은 branch 2, branch 1, prefix 순이다. 한 trace에서 끝부터 index 1까지 `withoutSingle`로 placement와 unit을 한 쌍씩 제거한다. 해당 배열과 필요한 분기 컨테이너만 복제하고 후보 proof 전체를 새 Grid에서 재생한다. 실패하면 현재 proof를 유지한다. 한 순회에서 삭제가 있으면 다시 순회한다. 끝나면 보존 검사와 최종 재생을 실행한다.

원본과 동일하면 원래 Step 객체를 반환한다. 변경된 proof는 `chainStep`/ `netStep`가 `makeStep`을 통해 cells·digits·visual을 재계산한다. Chain은 가정 및 종료 지점, Net 분기는 prefix와 두 branch 첫 후보를 기존 개요에 표시한다. detail과 원본 일반 메타데이터를 보존하고, 대체 Step의 ID와 제거 효과는 원본과 일치해야 한다. 설명 생성기에서 필요한 대안 제거 근거와 앞선 가상 배치가 나오는지 독립 검사한다.

## Worker와 UI 상태

- `pending`은 작업 ID, `betaRequestId`는 ON으로 보낸 G 한 개를 추적한다. 슬롯이 찬 동안 새 G는 OFF로 보낸다. 정상 응답과 task 오류 모두 그 ID만 해제한다. 알 수 없는 ID와 늦은 중복 응답은 무시한다.
- Worker 미지원·시작 실패는 OFF로 fallback한다. G의 동기 `postMessage` 예외는 등록을 제거하고 OFF로 한 번 fallback한다. Worker `onerror`는 종료·pending 정리 뒤 요청별 fallback을 탄다. 메인스레드 fallback은 기존 30ms 예약을 쓴다. UI 취소는 기존 ticket으로 수락을 차단하며 동기 실행 중인 Worker 작업을 강제 중단하지 않는다. `workerStartup`은 현재 페이지에서 최초 시작 결과를 유지한다.
- UI는 game identity, board·notes, ticket과 플레이 상태를 확인해 응답을 수락한다. ON으로 요청한 G에는 Worker가 OFF로 처리했어도 UI에 옵션 세대와 상태를 잡아 둔다. 설정 변경 시 `main.js`가 Boolean 차이를 감지해 `invalidateForcingOption`을 부른다. 일반 G 열림·대기는 정리하고 H 단독은 유지한다. 마지막 장면에서도 값·메모·게임·옵션 세대가 달라졌으면 적용을 막는다. 옵션 세대나 proof는 저장 스키마에 넣지 않는다.
- `settings.js`의 `simplifyForcingHints` 기본값은 false이고 정확히 true인 저장값만 참이다. 사용자에게 보이는 토글은 합격까지 보류 상태다. 브라우저 테스트는 저장 설정 또는 테스트 전용 설정 이벤트로 실제 경로를 검증한다.

## 예산과 실패

Chain 17, Net trace당 37개 배치까지 지원한다. 최대 세 trace가 있으므로 proof의 총 배치는 111 이하이다. 삭제 성공·실패를 합산해 256번째에 도달하면 원본 객체로 돌아간다. 원본·최종 재생을 포함해 `111 × (256 + 2) = 28,638 < 30,000`이므로 배치 방문 상한은 별도 제품 카운터 없이 구조적으로 보장한다. 이 값은 wall-clock 제한이 아니다.

| 코어 결과 | G에서의 처리 |
|---|---|
| `unsupported` | 대상 외 또는 지원 길이 초과. 원본 유지. |
| `invalid-original` | Step/증명/Grid/재생 오류. `findNextStep`에서 throw. Worker task 오류로 UI 오류 상태. |
| `unchanged`, `budget` | 원본 identity 유지. |
| `rejected-alternative` | 최종 검증 또는 재구성 불일치 진단을 기존 콘솔에 남기고 원본 유지. |
| `simplified` | 동일 효과의 검증된 Step을 전송. |

task가 `invalid-original`을 반환한 경우 인프라 오류로 취급하여 미검증 결과로 재시도하지 않는다. 후보 하나의 재생 실패는 정상적인 삭제 거부다.

## 설계서와의 대응 및 불변 조건

[최종 설계 계약](legacy/docs/PROOF_SIMPLIFICATION_FINAL_DESIGN.md)의 삭제·검증 계약을 구현했다. 실제 차이는 노출 기준이 충족되지 않아 설정 토글을 붙이지 않은 점, 별도 30,000 카운터 대신 기존 형식·길이와 256회에서 상한을 도출한 점, 현재 스키마에는 version이 없어 지원하는 필드만 엄격히 받는 점이다. 형식을 먼저 순회하고 지원 길이를 분류하며, 큰 입력을 재생용으로 복제하기 전 상한을 적용한다. Stage A는 독립 PR의 코드를 통합했다. 연구 기사에 나온 캐시, 영향 단위만 검사, 한 순회 생략, 정방향 및 최소 부분수열은 구현 경로에 들어 있지 않다.

후속 설계도 실제 후보 스냅샷, 최초 Step 및 직접 효과, OFF 및 G 범위 밖의 경로, 원본·최종 검증, 분기 격리·완전성, 적용 직전 스냅샷 재확인, 실패별 원본 반환 또는 오류 처리, 결정적 예산, 오프라인 배포 및 통과한 Stage A 회귀를 유지해야 한다. Proof Composition이 기존 표현·보존 계약 자체를 바꿀 필요가 있다면 승인된 새 계약과 의미 동등성 검증이 필요하다.

## 변경 파일 및 남은 검증

통합 기준 main 대비 제품 구현 diff의 전체 22개 파일이다.

| 범주 | 파일 |
|---|---|
| 코어 | `js/core/hint.js`, `js/core/logic/forcing-proof.js`, `js/core/logic/forcing.js` |
| 연결 | `js/app/generate-client.js`, `js/app/settings.js`, `js/main.js`, `js/ui/game.js`, `js/workers/tasks.js` |
| 테스트 | `tests/browser/forcing-hints.test.mjs`, `tests/unit/backup.test.mjs`, `tests/unit/forcing-proof.test.mjs`, `tests/unit/forcing-worker.test.mjs`, `tests/unit/settings.test.mjs` |
| 데이터·도우미 | `tests/fixtures/README.md`, `tests/fixtures/forcing-hints.jsonl`, `tests/fixtures/forcing-holdout.json`, `tests/helpers/forcing-evidence.mjs`, `tests/helpers/forcing-hints.mjs` |
| 도구·문서 | `tools/benchmark-forcing-browser.mjs`, `tools/benchmark-forcing-hints.mjs`, `tools/verify-forcing-holdout.mjs`, `docs/SOLVING_TECHNIQUES.md` |

기존 통합 커밋에서 단위 265개·Chromium 124개와 정적 검사·두 빌드가 통과했다. 실물 저사양 기기, 홀드아웃 전수의 브라우저 지연, 모든 상세 장면 전환의 타이밍, 실사용자 이해도 및 통합 커밋의 원격 Actions는 미검증이다. 제품 256회 도달 표본은 없었고 축소 상한 탐침에서만 원본 반환을 동작으로 확인했다. 연구 감사의 문서상 5,611개 근거와 제품 독립 검사의 5,427개 집계 차이는 당시 임시 감사 스크립트가 없어 해소하지 못했다.
