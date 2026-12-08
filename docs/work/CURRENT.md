# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03E — 남은 조립 책임 정리·통합 검토 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — E1·E2·E3 완료(로컬 검증). 최종 HEAD CI는 GitHub 확인 전까지 미검증 |
| Branch | `claude/nifty-clarke-qm61d3` → `main` |
| Base SHA | `05aa08f` (main; AICO-03D PR #109 병합 확인) |
| PR | Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). AICO-04·UI 개편은 시작하지 않는다 |

기준선(변경 전 `05aa08f`, `npm ci` 뒤): unit 413 통과, browser 171 통과.

## E1 — 퍼즐 생성과 취소: 추출함(작게)

- `js/app/generation.js` 신설(44줄): `createGeneration()` → `token()`·`wanted(token)`·`next()`·`begin()`·`signal()`. main의 `let generation`·`let making`과 `nextGeneration`을 대신한다. 공개 값은 숫자 표시와 취소 신호뿐 — 화면·play·notice를 모른다.
- 추출한 근거: ① "표시를 늘리고 요청을 취소한다"는 한 규칙이 `nextGeneration`·`enterPlay`·`switchToNew`에 두 줄씩(`++`·`new AbortController`) 흩어져 있었다 → `begin()` 하나로 모으고 main에서 `let` 둘이 사라졌다. ② 취소가 표시와 같은 순간에 일어나는 것·앞 신호만 취소되는 것이 이전에는 브라우저 시험으로만 닿았다 → `unit/generation`으로 고정.
- 옮기지 않은 것과 근거: `generateAndPlay`·`switchToNew`·`play`·`exitToMenu`의 await 앞뒤 검사는 `game.prepare/start/leave`·`showMenu`·`notice`·`session.activate`를 부르는 화면 흐름이다. 모듈로 옮기면 그 콜백을 모두 넘기는 "생성 컨트롤러"가 되어 main의 문맥을 줄이지 않고 옮길 뿐이라 main에 둔다. 검사 위치·횟수(await 뒤 1번, `play` 전환 안 1번·뒤 1번)·취소가 실패 알림이 되지 않는 분기(`isAbort`)·`switchToNew`의 실패 시 이전 화면 보존은 본문 그대로.
- `enterPlay`·`switchToNew`의 신호는 `begin()` 직후 `gen.signal()`로 읽는다(원래 `making?.signal`·`making.signal`과 같은 값). 기존 `generate-client`는 그대로 쓴다.

## E2 — 남은 앱 조립: 분리한 것과 두는 것

| 대상 | 결정 | 근거 |
| --- | --- | --- |
| 즐겨찾기·완료 이력 읽기·전환(`favoritesNow`·`historyNow`·`setFavorite`·`removeFromHistory`) | **분리** → `js/app/collections.js`(`createCollections({ store, readIn, now })`) | 세션 상태·화면·generation과 무관한 store 전환뿐인 독립 경계. 시험이 없던 가득 참·쓰기 거절·손상 원문 보존을 `unit/collections`로 고정. 본문은 그대로, 시각만 `now`(기본 `Date.now`)로 주입 |
| 받은 링크의 해시·sessionStorage 보관(`sharedHash`·`storedIncoming`·`INCOMING_KEY`·`setIncoming` 안 저장) | **분리** → `js/app/links.js`의 `sharedHash`·`readIncoming`·`writeIncoming` | 이미 링크 형식(`linkHash`·`parseLink`)의 소유자. 막힌 sessionStorage에서도 던지지 않는 계약을 `unit/links`로 고정. 화면 상태 `incoming`·`setIncoming`의 홈 표시·`playLink`·`openLink` 분기는 화면 결정이라 main |
| 학습 창 연결(`showCourse`·`showTechnique`·`showGlossary`·`showQuiz`·`showTutorial`)·`startCourse`·`openPractice` | **두기** | 이미 열린 UI 모듈에 값·콜백을 넘기는 연결 한두 줄씩. `courseStep`·`startPractice`·`closeLearningDialogs`와 화면 상태를 공유해 옮기면 공유 mutable이 생긴다 |
| 연습 재개 조회(`startPractice`·`startLesson`의 `store.read`→`restoreStored`→`isFinished`) | **두기** | 칸당 3~4줄의 읽기. 모듈로 옮기면 `restoreStored`·`finishedAttempts`·`practiceScene`·`normalizeOrigin`·`origin` 규칙을 인자로 받는 얇은 함수가 되고, 결과는 곧바로 `play`·`generateAndPlay`·`setOrigin`·`courseStep`에 쓰인다 |
| `session.js` 656줄 | **두기** | 줄 수만으로 나누지 않는다: 한 책임(저장 세션)이고 전환 본문이 상태를 공유한다(03D 기록) |

main 결과: 1126 → 1062줄. 크기가 아니라 `generation`·`making`·즐겨찾기·이력·incoming 키가 main에서 사라진 것이 효과다.

## E3 — 통합 검토 요약 (상세·비교표: [AICO_03_RESULT.md](../AICO_03_RESULT.md))

- import 방향: 새 순환 없음(03 이전부터 있는 `ui/select·dom·components`만), `core→app/ui`·`app→ui`·`main` import 0. session·collections·generation은 main만 import.
- session 읽기 계약을 `session.js` 주석으로 명시(Game 복제·freeze 없음, `archived()`만 복사 배열). 동작 변경 없음.
- 문서: FEATURE_MAP(생성·기록 행 갱신, "앱 조립·시작 순서" 행 추가)·OVERVIEW(상태 소유권)·계약 K6·K8·ROADMAP·docs/README, 새 `docs/AICO_03_RESULT.md`. 토큰 절감은 미측정.

## 검증 (최종 코드 HEAD)

- lint·typecheck·format 통과, unit 425 통과(기준 413 + generation 5·collections 4·links 3), build·build:pages 성공(447.6 KB).
- browser 전체 171: HEAD 3회 중 1회 전부 통과·2회 간헐 1건씩(`storage` S03-F3, `learning` 퀴즈 재개 7-5). 변경 없는 `origin/main`도 전체 1회 중 1건(`play` 메모 N). 단독 반복은 HEAD·main 모두 통과. 원인·재현 미확정, 해결했다고 주장하지 않는다 — 표와 UI-06 이관은 AICO_03_RESULT §8.

## 알려진 위험 — 기록만 한다(이번 리팩토링에서 동작을 고치지 않았다)

03D가 보고한 간헐 실패(03D 기록 그대로 보존):

- browser 전체 171 중 170 통과, 1 실패: `browser/learning` "퀴즈 재개(7-5)"의 414행 — 답한 직후 `page.reload()`가 비동기 퀴즈 저장(전환·Web Locks)보다 먼저 일어나 4번째 답이 남지 않았다(`.is-correct` 대기 시간 초과).
  - 원인 판단: 이 변경과 무관한 기존 시험 경합. 퀴즈 저장 경로(`saveQuiz` 본문·keepAsync·전환 수)는 그대로이고, **변경 없는 `origin/main`에서도 같은 행·같은 증상으로 재현**했다.
  - 재실행 결과(원인 해결이 아니다): `learning.test.mjs` 전체 HEAD 3회 중 1회·main 3회 중 0회 실패, 같은 시험 단독을 HEAD·main 동시에 10회씩(같은 부하) HEAD 0회·main 1회 실패. 합계 HEAD 1/13, main 1/13.
  - 같은 모양(저장 직후 읽기)의 시험은 [UI 인수인계](../UI_ARCHITECTURE_HANDOFF.md) "검사 결과"에서 UI-06 간헐 실패 점검 대상으로 남아 있다. 시험·타임아웃은 바꾸지 않았다.
- 03E 측정과 추가 간헐 실패(S03-F3, 메모 N)는 위 검증 절·[AICO_03_RESULT.md](../AICO_03_RESULT.md) §8. 알려진 경합은 UI-06 또는 별도 안정화 작업으로 남긴다. 판정은 최종 HEAD의 CI(all checks pass).
