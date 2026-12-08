# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 04E 기록은 PR #116과 `7856ed6`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04F — 수명·조립 통합 검토 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04F) |
| Status | IN REVIEW 준비 — CP1~CP3 완료, 최종 HEAD CI 확인 전(Draft 유지) |
| Branch | `claude/zen-volta-6yktq0` → `main` |
| Base SHA | `b301ebb` (main; 04E PR #116 병합 확인, 2026-12-08) · AICO-04 전체 기준 `f9fa2a5` |
| PR | Draft [#117](https://github.com/armydoyun/sudoku/pull/117) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub |
| 다음 | 최종 HEAD CI 확인 → Draft 해제(자동 머지 금지). AICO-05·UI 개편은 시작하지 않는다. §9 위험 1(배우기 안내 누출)은 별도 제품 수정 작업 |

## CP1 — F3 시험·순서 보완

- `browser/play-render` "다중 선택 모드": Shift+클릭 실패를 삼키던 `.catch(() => {})`를 지우고, 클릭 전(다중 선택 모드 눌림·남은 한 칸 `[d]`)과 클릭 뒤(`[a, d]`) 선택을 단언한다. 스냅숏 기대값은 바꾸지 않았다.
  - 같은 시험 파일·기대값을 기준 `7e7403e`(기대값을 만든 코드) 워크트리에 복사해 12/12 통과, HEAD(`b301ebb` 코드)도 12/12 — 클릭은 원래도 성공했고 기대값은 실제 선택 `[a, d]` 화면이다.
  - 변이 확인: pointerdown의 `additive`를 `false`로 → 새 단언이 `[a]` ≠ `[a, d]`로 실패(되돌림).
- `play-tools` 메모 해제: 04E에서 `changed(autoCandidates() ? … : …)`로 옮기며 설정 읽기가 `save` **앞**으로 왔다(원래 `saveGame` → `getSettings().autoCandidates` → `clearHint`). 저장(`onChange` → `stampPlayed`·`session.persistGame`)은 설정을 바꾸지 않아 실제 결과 차이는 없지만, 저장이 던지면 원래는 읽지 않던 설정을 읽는다. 원래 순서(`save` → 읽기 → `say` → `render`)로 되돌렸다. 새 unit 시험 1개(읽기는 save 뒤·save가 던지면 읽지 않음), 변이 확인(04E 코드로 되돌리면 실패).
- 복사: `tools.copy`(async)가 끼어 `copyText` 결과 뒤 DOM 갱신까지 microtask가 1~2개 늘었다. 그 사이에 끼어들 수 있는 것은 다른 microtask뿐이고 사용자 입력·타이머·그리기(task)는 끼지 못한다. `copyText`는 던지지 않는다(`catch` → `false`). 고치지 않는다(근거 기록).

## CP2 — F1 생명주기·F2 소유권·import graph, 결과 문서

- 결과 전부: [AICO_04_RESULT.md](../AICO_04_RESULT.md)(§3 공개 API·소유자, §4 import graph, §7 생명주기, §8 F3, §9 위험, §10 UI-03~06).
- F1: `prepare`·`edit`·`start`·`leave`·`persist`·`hold`·`release`·`back`의 문장 순서를 `f9fa2a5`와 대조 — 같다. 리스너 26 = 16 + gesture 7 + hint-card 3, 타이머 종류·주기 같음. 판 전환 오염 방지 경로 표(§7). `prepare` 로딩 컨트롤 초기화는 통합하지 않음(근거 §7).
- 기존 결함 재현(고치지 않음): 따라 하며 배우기 뒤 직접 입력에서 숫자를 넣으면 배우기 안내(`guide`)가 판 아래 알림에 보인다 — `edit()`이 `guide`·`intro`를 비우지 않는다. 기준 `f9fa2a5`에서도 같은 결과(04 회귀 아님).
- F2: 실행 import graph(JSDoc 타입 import 제외) 92파일·356간선 → 104·393, 순환은 기준과 같은 1개(`components`↔`dom`↔`select`), 새 순환·core→ui 없음. `mountGame` 최상위 `let` 38 → 9.
- F3 추가: `play-render`가 어긋날 때 원문을 적는 파일 이름이 한글 시나리오 86개를 7개 이름으로 겹쳐 덮어썼다 → 글자·숫자를 살린 이름(86개)으로 고치고 `PLAY_RENDER_DUMP=<폴더>`(모든 원문 기록, 판정 그대로)를 더했다. 절차를 실제로 써 봄: 기준 `7e7403e`와 HEAD의 86 원문 `diff -r` 동일.
- 기준선 측정: `f9fa2a5` unit 425/425, browser 171/171(1회, 3분 49초 — 같은 실행에 섞인 04F 진단 시험 1개는 뺀 수), 배포본 458,297 B. 최종 HEAD는 아래 "최종 검증"에.

## CP3 — 지도·계약 정합성

- FEATURE_MAP: "풀이 화면 수명·조립" 행 추가, `play-render` 86 스냅숏·비교 절차 링크. 계약 색인: K11(풀이 화면 수명) 추가. OVERVIEW: `js/ui/` 행·상태 소유권 5행(수명·탐색·맥락 저장·힌트 세션·제스처)·큰 파일 크기(`game.js` 약 76KB). docs/README: 결과 문서. ROADMAP: 04E 병합·04F 검토 대기.

## 최종 검증 (코드 HEAD `905bc9e` — 이후는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과. build·build:pages 성공: 배포본 **468,281 B**(pages 468,337 B) — 한도 800 KiB(819,200 B) 안. 04 이전 `f9fa2a5` 458,297 B(+9,984).
- unit **510/510**(기준 `f9fa2a5` 425, 04E 끝 509 + 04F 1).
- browser 전체 **189/189**(1회, 4분 08초). 기준 `f9fa2a5` 171/171(같은 환경 1회). 시험 이름 대조: 기준 171개 모두 HEAD에 있고, 늘어난 18개는 04A~E가 더한 것(`play-render` 12 포함). 이번 실행에서는 04E가 적은 간헐 실패(`storage` 두 탭 완료 경쟁·`home` reload)가 나오지 않았다 — 해결됐다는 뜻이 아니다.
- 화면 동일성: `PLAY_RENDER_DUMP`로 기준 `7e7403e`와 HEAD의 86 원문 `diff -r` 동일.
- CI(`8c1d61a`): 첫 실행 browser 188/189 — `play` "풀이 도구: 후보 다시 계산·자동 후보·체크포인트는 각각의 상태를 지킨다"가 `page.reload: net::ERR_ABORTED`(play.test.mjs:213, Esc로 메뉴 직후 reload)로 실패. 그 시험은 메모 해제(04F가 순서를 고친 곳)를 reload 뒤에야 쓰고, 실패 지점은 그 전이다. 로컬 8병렬 ×2회: HEAD 16/16·기준 `f9fa2a5` 16/16 통과(재현 못 함). 유력한 경로: 메뉴로 가면 `browser-lifecycle.js` `syncBackGuard`가 비동기 `history.back()`을 부르고 그 이동이 바로 뒤 `reload`를 끊는다(04E `home` reload 실패와 같은 모양, 파일은 AICO-03A 이후 무변경) — 확정은 아니다. 실패 작업만 재실행 → all checks pass 성공. 해결했다고 보지 않는다(결과 문서 §9 위험 2).
- 최종 HEAD(이 문서 커밋) CI는 PR #117에서 확인(권위는 GitHub).
