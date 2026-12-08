# AICO-03 최종 결과 — `main.js` 책임·상태 소유권 개선

[설계서](AICO_03_BLUEPRINT.md)의 결과 기록이다(03A~E 완료 뒤의 사실만). 설계·과거 인수인계 본문은 고치지 않았다. 진행 중 상태는 [work/CURRENT.md](work/CURRENT.md), 기능별 시작점은 [기능 지도](architecture/FEATURE_MAP.md). 병합 상태·CI의 권위는 GitHub이다.
비교 기준: 03 이전 = `a339e40`(PR #104 병합, 설계서 기준), 최종 = 03E 최종 HEAD. 줄·바이트는 `wc` 실측, **토큰 절감은 측정하지 않았다**(AICO-09에서 독립 계측).

## 1. 세션별 결과

| 세션 | PR | 분리·이전한 것 |
| --- | --- | --- |
| 03A | #106 | `js/ui/browser-lifecycle.js` — 뒤로가기 guard·관리 창 시계 hold·인쇄 |
| 03B | #107 | `js/app/persistence.js`(저장 읽기·원문 보존·보관함 codec) · `js/app/practice-slots.js`(연습·튜토리얼 칸·출처) |
| 03C | #108 | `js/app/completion.js` — 완료 writes 계획(백업 재생 겸용) |
| 03D | #109 | `js/app/session.js` — 저장 상태의 단일 소유자·전환·다른 탭·백업 overlay |
| 03E | #110 | `js/app/generation.js`(생성 표시·취소) · `js/app/collections.js`(즐겨찾기·이력) · `links.js`에 받은 링크 보관 · 통합 검토 |

## 2. 파일 크기와 책임 (이전 → 최종)

| 파일 | 03 이전 | 최종 | 책임 |
| --- | --- | --- | --- |
| `js/main.js` | 1846줄 · 79,068 B | 1062줄 · 43,707 B | 조립·화면 연결. 저장·생성 상태를 소유하지 않는다 |
| `js/app/session.js` | — | 660줄 | 저장 세션(현재 칸·보관함·대기 판·완료 대기·projection) |
| `js/app/completion.js` | — | 115줄 | 완료 writes 계획 |
| `js/app/persistence.js` | — | 102줄 | 저장 읽기·원문 보존·보관함 codec |
| `js/app/practice-slots.js` | — | 111줄 | 학습 칸·출처·practiced |
| `js/app/generation.js` | — | 44줄 | 생성 표시·Worker 요청 취소 |
| `js/app/collections.js` | — | 53줄 | 즐겨찾기·완료 이력 전환 |
| `js/app/links.js` | 91줄 | 123줄 | 링크 해시·받은 링크 보관·공유 |
| `js/ui/browser-lifecycle.js` | — | 82줄 | 뒤로가기·시계 hold·인쇄 |

main의 최상위 `let` 20 → 8(`courseStep`·`courseFree`·`shownDay`·`lastWin`·`incoming`·`refreshCalendar`·`dayTimer`·`syncQueued`: 모두 화면·이벤트 상태), 최상위 `Map/Set/WeakMap` 6 → 0, 최상위 함수·화살표 상수 약 90 → 약 52. 줄 수 감소는 목표가 아니었고, 효과는 아래 소유권과 탐색 경로로 판단한다.

## 3. 상태 소유권 (이전 → 최종)

| 상태 | 이전 | 최종 소유자 |
| --- | --- | --- |
| `saved`·`library`·`pendingPractice`·`storedAttempts`·`discarded`·`leaving`·`winEpoch`·`pendingFinishes`·`outcomeOf` | main `let`·`Map`·`WeakSet` | `session.js` 클로저(읽기 메서드 + 작업 단위 메서드) |
| `settings`·`records`·`course`·`skills`·`quiz` projection | main `let` | `session.js` |
| 학습 출처(Game별) | main `WeakMap` | `practice-slots.js` `originOf`·`setOrigin` |
| 생성 표시·요청 취소(`generation`·`making`) | main `let` | `generation.js` |
| 즐겨찾기·이력(읽기·전환) | main 함수 | `collections.js`(상태 없음, store만) |
| 받은 링크 sessionStorage 보관 | main | `links.js` (`incoming` 화면 값은 main) |
| 저장 세션 `store`·저널 복구 순서 | main | main이 한 개 생성(초기화 순서의 권위) |
| 화면 상태(`game.current`·코스 단계·`lastWin`·`incoming`) | main·`mountGame` | 그대로 — `game.current`는 현재 칸과 같다고 가정하지 않는다 |

## 4. import 방향과 순환 (최종 HEAD를 스크립트로 계산)

- 새 순환 없음. 남은 순환은 03 이전부터 있는 `ui/select.js ↔ ui/dom.js ↔ ui/components.js` 하나(AICO-07 대상).
- `core → app/ui` import 0, `app → ui` import 0, `main`을 import하는 모듈 0(번들 진입점 제외).
- `session.js`·`collections.js`·`generation.js`를 import하는 것은 `main.js`뿐. `session.js`는 `core/*`와 `app/{attempt, backup, daily-date, links, persistence, settings, storage}`만 import(화면·generation을 모른다). 03 이전과 같은 방향 규칙이다.
- 공개 API: session 읽기 10 + 작업 메서드 16(범용 setter·내부 Map 노출 없음), generation 5, collections 4, completion·persistence·practice-slots는 03B~C 기록 그대로.

### session 읽기 계약

`session.js` "읽기" 주석에 명시했다(동작 변경 없음): 읽은 값은 지금의 값이며 밖에서 고치지 않는다 · `Game`은 복제·freeze하지 않는다(화면·학습 출처·보관함·현재 칸이 같은 객체) · `archived()`만 복사 배열 · projection(`settings`·`records`…)은 전환이 끝날 때 새 값으로 바뀌므로 들고 있지 말고 쓸 때마다 읽는다. 같은 객체·복사 배열은 `unit/session`이 고정한다.

## 5. 대표 기능별 탐색 경로 (이전 → 최종)

| 작업 | 03 이전 | 최종(먼저 읽는 곳) |
| --- | --- | --- |
| 저장 실패·quota 처리 | `main.js` 전체에서 `persistGame`·`activate*`·`finishGame` 흩어짐(1846줄) | `session.js` `persistGame`·`activate` · `store.js` · 시험 `unit/session`·`browser/storage` |
| 완료 기록·연속·중복 | `main.js` `scoreWin`·`planFinish`·`finishGame` | `completion.js` `planFinish`(계획) → `session.js` `finishGame`(실행·재시도) |
| 연습·튜토리얼 칸·출처 | `main.js` `slotKey`·`slotValue`·`originOf` | `practice-slots.js` |
| 저장 읽기·원문 보존 | `main.js` `protect`·`readIn`·`restoreStored` | `persistence.js` |
| 다른 탭·강제 인수·백업 overlay | `main.js` `readOtherTabs`·`takeOver`·`exportBackup` | `session.js` `syncOtherTabs`·`takeOver`·`overlayBackup`(화면 연결만 main `tabView`) |
| 생성 취소·늦은 결과 | `main.js` `generation`·`making` 변수 + 흐름 | 상태 `generation.js`(44줄) + 흐름 `main.js` `generateAndPlay`·`switchToNew` |
| 뒤로가기·시계 hold·인쇄 | `main.js` 끝 | `browser-lifecycle.js` |
| 즐겨찾기·완료 이력 | `main.js` | `collections.js` |
| 공유 링크·받은 링크 | `main.js` + `links.js` | 형식·보관 `links.js`, 화면 결정 `main.js` `openLink`·`setIncoming` |

## 6. 분리하지 않은 것과 근거

| 대상 | 근거 |
| --- | --- |
| 생성 흐름(`generateAndPlay`·`switchToNew`·`play`) | `game.prepare/start/leave`·`showMenu`·`notice`·`session.activate`를 부르는 화면 흐름. 옮기면 콜백 묶음이 되어 문맥을 줄이지 못한다 |
| 학습 창 연결·`startCourse`·`startPractice`·`startLesson` | 열린 UI 모듈에 값·콜백을 넘기는 연결이며 `courseStep`·`play`와 상태를 공유한다. 연습 재개 조회는 칸당 3~4줄 |
| `openLink`·`setIncoming`·`playLink` | 편집 중·열린 창·진행 중인 판을 보고 화면을 고르는 결정 |
| `session.js` | 한 책임이고 전환 본문이 상태를 공유한다. 줄 수만으로 나누지 않는다 |
| `store` 생성·저널 복구 순서 | 세션 생성보다 먼저여야 하는 초기화 순서의 권위 |

## 7. 검증

| 시점 | unit | browser | 비고 |
| --- | --- | --- | --- |
| 03 이전(설계서 인용) | 369 | 171 | 이전 에이전트 보고 |
| 03E 기준선 `05aa08f` | 413 | 171 | `npm ci` 뒤 직접 실행 |
| 03E 최종 | 425(+12: generation 5·collections 4·links 3) | 171(전체 3회 중 1회 전부 통과, 2회는 간헐 1건씩 — §8) | 기존 시험의 단언·수 변경 없음 |

build·build:pages 성공(447.6 KB). lint·typecheck·format 통과. 최종 HEAD의 CI(all checks pass)가 판정이다.

## 8. 알려진 위험·구조적 한계 (기록만 — 이번 리팩토링에서 동작을 고치지 않았다)

- **간헐 browser 실패(해결하지 않았다)**: 03D가 `browser/learning` "퀴즈 재개(7-5)"의 `page.reload()`가 비동기 퀴즈 저장(전환·Web Locks)보다 먼저 일어나 답이 남지 않는 경합을 보고했다(변경 없는 `origin/main`에서도 재현, 합계 HEAD 1/13·main 1/13). 03E에서 같은 환경으로 측정한 전체 browser 실행(171개):

  | 대상 | 실행 | 결과 |
  | --- | --- | --- |
  | `origin/main`(`05aa08f`, 변경 없음) | 기준선 1회 | 171 통과 |
  | | 비교 1회 | 170 통과·1 실패: `browser/play` "메모: N으로 메모 모드, Shift+숫자…" |
  | 03E HEAD | 3회 | ① 170·실패 `browser/storage` "실제 저장 공간 부족(S03-F3)"(`.cell[data-index="1"]` 클릭 대기 30초 초과, 판이 보이지 않음) ② 171 통과 ③ 170·실패 `browser/learning` "퀴즈 재개(7-5)"(03D 기록과 같은 시험) |

  단독 반복은 S03-F3이 HEAD 9/9·`origin/main` 6/6 통과(같은 부하로 동시 실행). 즉 **변경 없는 main도 전체 실행에서 서로 다른 시험이 간헐 실패**하므로 이 변경이 새 실패를 만들었다고도, 없다고도 단정하지 않는다: 원인·재현은 미확정이다. 표본이 작아 비율 비교는 하지 않는다. 같은 모양(저장 직후 읽기·가득 채운 저장소·키 입력 타이밍)의 시험은 [UI 인수인계](UI_ARCHITECTURE_HANDOFF.md) "검사 결과"의 UI-06 간헐 실패 점검 대상이다. 시험·타임아웃·재시도는 바꾸지 않았다. 판정은 최종 HEAD의 CI.
- 전환 본문을 그대로 옮겼으므로 기존 동작도 그대로다: 전환이 저장소에 쓴 뒤 `wanted()`가 false면 저장소에는 쓰였지만 projection은 갱신하지 않는다(`unit/session` "생성 취소와 저장 전환의 경합"이 현행을 고정). 바꿀지는 별도 결정.
- `normalizeRecords`는 0ms 일일 기록을 버린다(기존 정규화).
- 실제 브라우저 quota·Web Locks 경합은 `browser/storage`의 기존 시험 범위만큼만 확인했다.
- 구조적 한계: `main.js`는 여전히 화면 연결 약 1060줄이다 — 화면 상태(`courseStep`·`incoming`…)가 `game`·`home`·dialog 콜백과 얽혀 있어 UI 개편(UI-03~06)·`js/ui/game.js` 분리(AICO-04) 전에 더 쪼개면 공유 mutable이 생긴다. 남은 `ui/select·dom·components` 순환은 AICO-07.
- 토큰·문맥 절감은 **미측정**. 위 표의 파일 크기·경로는 읽어야 하는 범위의 대리 지표일 뿐이다.
