# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04C — 힌트 요청·장면·적용 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04C) |
| Status | IN REVIEW — C1·C2·C3 완료, 독립 검토 후속(P1 Promise 경계·P2 예외 범위·P2 캡슐화) 반영. 최종 HEAD CI 확인 |
| Branch | `claude/aico-04c-session-0rcgj9` → `main` |
| Base SHA | `5a5198f` (main; 04B PR #113 병합 확인) |
| PR | Draft [#114](https://github.com/armydoyun/sudoku/pull/114) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 검토 후속 최종 HEAD CI 확인(자동 머지 금지). 04D·UI 개편은 시작하지 않는다 |

기준선(변경 전 `5a5198f`, 별도 워크트리): unit 447 통과, browser 173 통과(전부 1회).

## C1 — 힌트 장면 계획 (완료)

- 실제 결합(조사): `hintFrames(hint, board)`가 화면 변수 `stagedFrames`(단계적 공개 장면)·`frameCounts`(해법 단계별 장면 수)를 남기고, `hintGroups(hint, frames)`가 그 둘을 읽었다. `showHint`도 `stagedFrames.length`로 장면 바 설명을 가렸다. 두 호출(`applyFoundHint`·`toggleHintDetail`)은 늘 같은 힌트로 연달아 불려, 변수는 언제나 지금 보이는 힌트(`hs`)의 계획이었다 — 숨은 전달 통로였을 뿐 독립 상태가 아니다. 읽는 설정은 `hintStaged`·`hintDetail`, 연습 여부(`exercise`)는 틀린 숫자·메모 안내의 말에만 쓴다.
- 새 모듈 `js/ui/play-hint-frames.js`(DOM 없음): `planHint(hint, board, { practice, staged, detail })` → `{ frames, groups, staged }`. 장면 바 묶기·단계적 공개 장면은 계획 안에서 끝나고 화면 변수가 없다. 함께 옮긴 순수 읽기: `atLastFrame`·`timelineGroups`(단계적 공개면 마지막 장면 전 설명 가림)·`groupIndex`·`carriedEliminations`(앞 단계 취소선)·`sameStepScene`(자세히/요약 전환 뒤 장면).
- `game.js`: `stagedFrames`·`frameCounts` 변수와 `stagedIntro`·`hintFrames`·`hintGroups`·`chipOf`·`focusCells`·`groupIndex` 삭제. `hs`에 `staged`(장면 수)가 들어간다. `planFor`가 설정을 계획할 때 읽는다(원래도 `hintFrames` 안에서 그때 읽었다). `toggleHintDetail`은 `onHintDetail` 호출 → 다시 계획 → `sameStepScene(이전 hs, 새 단계)` 순서 그대로(이전 값은 호출 전 `hs` 참조로 잡는다 — 계산이 순수라 원래의 "호출 전 계산"과 같다).
- 보존 근거: 기존 구현(기준 `game.js`의 해당 구간을 그대로 떼어 낸 함수)과 새 `planHint`를 힌트 1,143개(다음 숫자 372·다음 한 수 767·틀린 숫자·메모 확인·비운 메모·답 보기, 강제 네트 구간 장면 포함) × 단계적 공개 2 × 자세히/요약 2 × 연습 여부 2에서 대조: 장면·단계·공개 장면 수, 장면마다(49,040개) 취소선·단계 번호·가린 장면 바·자세히/요약 전환 장면이 모두 같았다(일회성 대조 스크립트, 커밋하지 않음).
- 시험(새): `unit/play-hint-frames` 6개 — 장면 순서(공개 → 시작 → 해법 단계)·장면 바가 장면을 빈틈없이 덮음·공개 장면에 결론 없음, 단계적 공개의 설명 가림(마지막 장면에서만 보임), 한 장면 힌트(공개 설정 무시·연습의 말), 앞 단계 취소선, 자세히/요약 전환 장면, 계획의 독립성(숨은 변수 없음). 변이 확인: 가림에서 마지막 장면 조건을 빼거나 취소선에 지금 단계를 넣으면 각각 1개 실패(되돌림).

### C1 검증

- lint·typecheck·format 통과. unit 전체 453 통과(447 + 6).
- browser hint·hint-scene·learning·learning-flows 59 통과(1회).

## C2 — 요청·상태 소유권 (완료)

- 실제 결합(조사): 요청 쪽 `hintAbort`·`hintTicket`·`findingHintType`은 `hintForward`(시작·결과 검사)·`cancelHintRequest`(취소)만 쓰고, render는 `findingHintType`으로 힌트 버튼을 끈다. `hs`는 약 70곳에서 읽히지만(입력 차단 조건·render·힌트 nav) 쓰기는 `applyFoundHint`(열기)·`clearHint`(닫기)·장면 이동 세 곳·근거 보기·자세히/요약 전환뿐이다. `lastHintState`는 `applyFoundHint`(집계)와 `prepare`·`edit`·`start`(잊기), `ghosted`는 `showHint`(그림 결과)·`clearHint`(비우기)·render(`is-ghosted`)뿐이다. 즉 요청·보이는 힌트·횟수는 한 묶음으로 바뀌고 읽기만 흩어져 있다.
- 새 소유자 `js/ui/play-hint.js` `createHintSession({ request? })`(DOM 없음, 기본 계산은 `generate-client` `requestHint`): 위 여섯 상태를 모두 옮겼다. 읽기 `shown`(얼린 객체 — 밖에서 바꾸면 TypeError)·`finding`·`isGhosted(cell)`(검토 후속에서 `ghosted` Set 조회를 바꿈), 명령 `begin(type)` → `ask(game, fresh, settle)`(검토 후속에서 결과 반환을 settle 호출로 바꿈)·`cancel()`(찾는 중이었는가)·`open`·`goTo`(범위 맞춤)·`showEvidence`·`replan`·`ghost`·`close()`(직전 맥락 반환)·`tally(revision)`·`forget()`. 범용 setter 없음, `game.js`에 같은 상태의 복제 없음.
- 순서 보존: `begin`은 번호 증가·찾는 중 표시만 하고, `game.js`가 "힌트를 찾는 중…"을 쓰고 render한 뒤 `ask`가 AbortController를 만들어 계산을 맡긴다(원래 순서). 결과 검사는 번호 일치 → `fresh()`(`game === targetGame` → `noteRevision` → `!paused` → `!finished` → `!editing`, 원래 `||` 사슬 순서) — 번호가 다르면 `fresh`를 부르지 않는다. 결과: `found`(찾는 중 해제 → `applyFoundHint`), `none`(힌트 없음 또는 같은 번호의 오래된 판 → 찾는 중 해제·"찾는 중" 글 지우기·render), `failed`(실패 안내·render), 번호가 다르거나 AbortError면 settle을 부르지 않는다(아무것도 안 함, 같은 번호의 AbortError도 원래처럼 찾는 중을 건드리지 않는다). 다른 종류를 새로 찾을 때 앞 요청은 원래처럼 취소하지 않고 결과만 버린다. 연습 판의 동기 경로(`checkPractice` → `applyFoundHint`)는 요청을 거치지 않아 그대로.
- 힌트 직전 맥락: `applyFoundHint`가 `open({ …, view: captureView() })` — 인자를 먼저 계산하므로 이미 다른 종류 힌트를 보던 중이면 그 힌트의 `view`가 이어진다(원래와 같음). `clearHint`는 `close()`가 돌려준 맥락으로 `nav.restoreSelection`. `captureView`는 `hintSession.shown?.view ?? nav.capture()`(04B의 play-view·play-view-save 재사용).
- 횟수: `applyFoundHint`의 `counts && hintSession.tally(revision)` — 비운 메모 안내(cleared)는 `tally`를 부르지 않아 기억도 바꾸지 않는다(원래 `counts && revision !== lastHintState`의 단락 평가와 같음, S13-F1). `prepare`·`edit`·`start`의 `lastHintState = ""` → `forget()` 같은 자리.
- 시험(새): `unit/play-hint` 7개 — 요청 하나(그리기 전에는 계산을 맡기지 않음), 취소(신호 abort·늦은 성공/실패/AbortError 버림·새 요청 보존·새 요청 없이 닫은 뒤 늦은 성공 버림), 요청 경쟁(앞 요청 신호 그대로·응답 순서 바뀌어도), 다른 판·상태(같은 번호면 none, 검사는 응답 뒤 한 번), 보이는 힌트(얼림·범위·replan·close), 횟수(tally·forget), 실제 Worker 연결(가짜 Worker로 취소 시 Worker 종료·늦은 답 버림·새 Worker). `browser/hint` "힌트 요청 경쟁(AICO-04C)" 1개 — 찾는 중 다른 종류(앞 응답 먼저 와도 카드·찾는 중 해제 없음, 버튼 상태), 같은 판 상태 재열기 횟수 1, 찾는 중 다른 판으로 옮긴 뒤 늦은 응답이 새 판을 바꾸지 않음. 이 브라우저 시험은 기준 `5a5198f`에서도 통과(동작 보존). 변이 확인: 번호 검사 제거(unit 2개·browser 1개 실패), 취소 시 번호 유지(1), AbortError를 실패로(1), abort 호출 제거(2), 같은 판 중복 허용(1) — 모두 되돌림.

### C2 검증

- lint·typecheck·format 통과. unit 전체 460 통과(453 + 7).
- browser hint·hint-scene·learning·learning-flows·play·progress·convenience 103 통과(1회, 새 시험 포함). S13-F1(`convenience` "메모 모두 지우기 직후 힌트(S13-F1)"), S07 힌트 복귀(`play` "S07 후보 합집합", `progress` "탐색 맥락 동결(AICO-04B)"), Worker 취소(`hint` "힌트(S03·S05)…", "힌트를 찾는 중에 숫자를 넣으면…") 포함.

## C3 — 표시·적용 (완료)

- 실제 결합(조사): `showHint`는 카드 DOM(머리·설명·결과만/근거·장면 수·장면 바) → 판 그림(`overlay.draw`, 흐린 칸) → render → 포커스 정리 → 안내 순서다. 카드 컨트롤 생성·도크 이동(`placeHintPanel`·`layoutHint`, 측정 cache `measured`, ResizeObserver 둘·matchMedia 둘·resize)·`renderHintNav`는 보이는 힌트 읽기와 `locked`·`hintDetail`만 쓴다 — 게임 상태와 독립. 판 그림(`overlay`)·위치 짚기(`peek`)는 칸을 만든 뒤의 `boardLines`가 필요해 mount 뒤쪽에서 만든다. `hintApply`의 Game 변경·안내 글은 DOM 없이 core 함수만 쓴다.
- 새 모듈 `js/ui/play-hint-card.js` `createHintCard({ shown, boardEl, inputControls, on })`: 컨트롤(이전·다음·결과로·적용·자세히/요약·닫기, `createTimeline`·`createResultSwitch` 재사용)과 `place`·`layout`·`renderNav(locked, brief)`·`show(state, notes, carried)`(그릴 그림 반환)·`settle(focused)`·`reveal`·`clear`·`contains`. 보이는 힌트는 읽기(`shown`)로만 받고 컨트롤은 `on`의 명령 7개(back·forward·go·apply·evidence·detail·close)만 부른다 — 조건 검사는 `game.js`. 결과로 건너뛰기와 장면 바는 같은 조건(`힌트 && !paused && !finished`)이라 `go` 하나로 묶었다.
- `js/ui/play-hint.js` `applyHint(g, hint, { practice })`: `hintApply`의 적용·개수 계산을 그대로 옮겼다(실제 지운 후보만, 메모하지 않았던 칸 수, "이미 메모에 없어요", 연습의 "입력한" 숫자, 모두 `applyHintStep` 등 한 조작 → 되돌리기 한 번). 기존 코드와 대조: 2,488건(힌트·연습 여부, 메모 직접 적은 칸 섞음)에서 판 전체·안내 글·되돌리기 한 번 결과가 같았다(일회성 스크립트).
- `game.js`에 남긴 것과 이유: `showHint`의 순서 조율(peek 초기화 → 카드 → 안내 글 비우기 → 판 그림·흐린 칸 → render → `card.settle` → announce), `hintApply`의 조건·revision 재검사·포커스·`goalReached`/`finish`·`saveGame`·render·`refocus` 순서, 장면 명령(`hintBack`·`goToFrame`·`hintForward`·`toggleHintDetail`·`closeHint`) — 모두 paused·finished·game·render를 함께 쓰므로 옮기면 상태를 넘겨야 한다. overlay·peek 생성 자리도 그대로(옮기면 board-lines의 ResizeObserver·resize 순서가 바뀐다). 카드는 원래 컨트롤을 만들던 자리에서 만들어 DOM 삽입·ResizeObserver·리스너 등록 순서와 첫 `layout()` 시점이 같다.
- 순서가 바뀐 곳(서로 독립이라 결과 같음): `showHint`의 peek 초기화가 머리 글 쓰기보다 앞(peek는 판·설명 안 꼬리표만 만진다), 안내 글 비우기가 장면 수·장면 바 뒤(다른 요소). `clearHint`의 장면 바 초기화가 peek·닫기·overlay 정리 뒤로(카드 감추기와 함께). 포커스를 잡는 시점(`document.activeElement`를 판 그림 뒤·render 앞에서 읽기)은 그대로다.
- 시험(새): `unit/play-hint` 적용 3개 — 다음 한 수 후보 제거(실제 지운 개수·메모하지 않았던 칸 1칸 안내·한 조작·되돌리기 한 번·이미 없는 후보), 다음 숫자(확정+앞 단계 제거 "앞 단계" 말·되돌리기 한 번·답 보기), 틀린 숫자(연습 "입력한")·비운 메모 해제·메모 다시 채우기. 변이 확인: 메모하지 않았던 칸 수를 모두로 세거나 지운 후보를 실제 여부와 관계없이 세면 각각 1개 실패(되돌림).
- 화면 동일성(일회성, 커밋하지 않음): 기준 `5a5198f`와 이 변경을 각각 빌드해 같은 판(어려움 4242)·같은 조작으로 1280×800·390×844 터치·844×390 터치(짧은 가로 — 힌트 칸이 입력 영역으로 옮겨 감)에서 다음 숫자·다음 한 수·단계적 공개 다음 숫자를 장면마다 찍고 적용·되돌리기까지 75장: 장면마다 기록한 포커스·스크롤·카드/힌트 칸 부모·설명 칸 높이·카드 폭·장면 수·적용 버튼 설명·흐린 칸 수·적용 안내·적용 뒤 포커스가 기준과 바이트까지 같다. 픽셀은 같은 빌드를 두 번 찍어도 생기는 안티에일리어싱 차이(최대 41픽셀, 채널 차 2/255) 안에서만 달랐다(기준↔변경 최대 34픽셀, 2/255). 참고: Playwright의 전체 페이지 캡처는 모바일 에뮬레이션에서 `(pointer: coarse)`를 풀어 버려 짧은 가로 배치를 놓친다 — 화면 크기만 찍었다.

### C3 검증

- lint·typecheck·format 통과. unit 전체 463 통과(460 + 3).
- browser 전체 174 통과(1회, 기준 173 + C2의 요청 경쟁 1). C3 대상 hint·hint-scene·learning·learning-flows·play·progress·convenience·layout 포함 — 3 viewport 판 좌표·버튼 가운데·가로 넘침(`layout`), 장면 바·근거·픽셀(`hint-scene`), 단계적 힌트(`learning`), 적용·Undo(`hint`).
- build·build:pages 성공. 배포본 462,589 bytes(기준 460,797, +1,792) — 한도 800 KiB(819,200) 안. `game.js` 2,612 → 2,188줄, 새 모듈 play-hint-frames 238·play-hint 202·play-hint-card 268줄.

## 독립 검토 후속 (P1·P2)

### P1 — 응답 검사와 반영 사이의 Promise 경계

- 문제: 기준 `5a5198f`의 `hintForward`는 Worker 응답 뒤 번호·Game·revision·paused·finished·editing 검사와 `applyFoundHint`를 한 동기 구간에서 했다. C2(`c5732ec`)는 `ask` 안에서 검사하고 `finding = null` 뒤 결과를 돌려주고, `game.js`가 `await ask` 뒤에 반영했다 — 그 사이 마이크로태스크 틈에서 끼어든 코드는 (1) 취소: `finding`이 이미 null이라 `cancel()`이 false(번호도 안 올림), 보이는 힌트도 없어 닫기가 할 일이 없고 그 뒤 옛 힌트가 뜬다. Esc는 힌트도 찾는 중도 없다고 보고 다음 분기(메뉴로)까지 간다. (2) 새 요청: 새 번호·찾는 중을 세운 뒤 옛 결과가 `applyFoundHint`로 반영된다. (3) 판 전환: `fresh()`를 통과한 옛 결과가 `applyFoundHint`(지금 `game` 기준)로 새 판에 반영된다.
- 재현: 사용자 입력(키·클릭)은 매크로태스크라 실제 조작으로는 이 틈에 들어갈 수 없다 — 마이크로태스크를 일부러 끼우면 결정적으로 재현된다. `c5732ec` API로 응답 직후 마이크로태스크 0번 뒤에 취소·새 요청·판 전환을 넣으면 셋 모두 행동 뒤에 옛 결과가 반영됐다(일회성 스크립트). 아래 브라우저 시험도 `c5732ec`에서 실패(microtask 0: Esc가 메뉴로 나감), 기준 main `5a5198f`와 수정본에서 통과.
- 해결(최소 계약): `begin(type)`이 돌려주는 함수를 `ask(game, fresh, settle)`로 바꿨다. 번호 검사 → `finding = null` → `fresh()` → `settle(결과)`를 await 없이 이어 부른다(검사·찾는 중 해제·반영이 한 동기 구간). 번호가 다르거나 AbortError면 settle을 부르지 않는다(기존 dropped). `game.js` `hintForward`는 settle에서 found → `applyFoundHint`, failed → 실패 안내·render, none → 찾는 중 글 지우기·render를 한다(기준 main과 같은 분기). 취소·다른 종류 요청(앞 요청은 취소하지 않고 결과만 버림)·늦은 응답 정책·검사 순서는 그대로다. `finding` 해제는 settle 직전 같은 구간이라, `cancel()`이 false를 돌려주는 때는 이미 반영이 끝난 뒤뿐이다 — 그때 보이는 힌트는 `closeHint`가 닫는다.
- 시험(새): `unit/play-hint` "검사와 반영 사이에 Promise 경계가 없다" — 취소·새 요청·판 전환을 응답 전(-1)과 응답 직후 마이크로태스크 0~6번 뒤에 넣어 결과 순서를 정확히 본다(응답 전: 반영 없음/none, 뒤: 반영 다음에만 행동, 찾는 중 상태). `browser/hint` "힌트 응답 직후 끼어든 닫기" — 앱 Worker의 `onmessage`를 감싸 응답 처리 직후 같은 작업에서 마이크로태스크 0~6번 뒤 Esc를 보낸다: 판에 머물고 카드가 닫혀 있고 찾는 중이 남지 않는다. 변이 확인: settle 직전 `await null`·검사와 찾는 중 해제 사이 `await null` 모두 unit 1개 실패(되돌림), C2 코드에서 browser 실패.

### P2 — 예외 처리 범위

- 기준 main의 try는 계산·검사·`applyFoundHint`·응답 뒤 render까지 감쌌고, catch는 번호가 같고 AbortError가 아니면 찾는 중 해제·실패 안내·render였다(catch 안 render 예외는 올라감). C2에서는 반영이 `ask` 밖이라 `applyFoundHint`·render 예외가 실패 안내 없이 `hintForward`의 거부로 새었다(의미 변경).
- 해결: settle을 `ask`의 try 안에서 부르므로 범위가 기준과 같다 — found/none 반영 중 예외는 catch로 가서 번호가 그대로일 때만 `settle(failed)`(실패 안내·render), 반영 중 새 요청·취소로 번호가 바뀌었으면 아무것도 안 한다. failed 반영의 예외는 삼키지 않고 올라간다. 새 catch를 더하지 않았다.
- 시험(새): `unit/play-hint` "반영 중 예외" — found 반영이 던지면 found → failed, 반영 중 새 요청을 열고 던지면 failed 없음·새 찾는 중 보존, failed 반영의 예외는 `ask`가 거부. 변이 확인: catch의 번호 검사 제거(3개 실패)·failed 반영 예외 삼키기(1개 실패) — 되돌림.

### P2 — 힌트 상태 캡슐화

- 점검: `ghosted` 조회가 안의 Set을, `ghost(cells)`가 넘긴 Set을 그대로 공유했다. `shown`은 얕은 동결이라 `view`·`view.selection`·`frames`·`groups`와 각 장면·단계 객체, `scenes` 배열을 밖에서 바꿀 수 있었고, `open`·`replan`에 넘긴 원본을 나중에 바꿔도 세션 상태가 바뀌었다.
- 경계(코드 머리 주석에 적음): 세션 소유 = 보이는 힌트 객체, `view`(+`selection`), `frames`·`groups` 배열과 각 장면·단계 객체(장면의 `part` 포함), `scenes` 배열, 흐린 칸. core에서 빌린 읽기 전용 = `hint`, `scenes`의 각 단계, 장면의 `visual`·`cands`·`examples` — 복사·동결하지 않는다(core 힌트 객체를 얼리지 않고, 읽을 때마다 깊은 복사하지 않는다).
- 해결: `open`·`replan`이 받을 때 한 번 한 층씩 복사해 얼린다(`ownPlan`·`frozenList`, Proxy·범용 관리자 없음). 장면 이동·근거 보기는 같은 배열을 이어 써 카드 측정 캐시(`frames` 정체 비교)가 그대로다. `ghost`는 `new Set(cells)`로 복사, 조회는 `isGhosted(cell)`만(render가 칸마다 부름, Set을 내주지 않음). 타입은 기존 가변 배열 타입을 그대로 두고 동결은 실행 중에 지킨다(타입을 readonly로 바꾸면 카드·장면 바·계획 모듈까지 번진다). 앱 안에서 이 객체들을 바꾸는 곳이 없음을 확인했다(`normalizeView`·`restoreSelection`·저장 직렬화는 복사, 장면 바는 읽기만).
- 참조 동일성 계약 변경: 기존 "보이는 힌트" 시험의 `close()`가 넘긴 `view`와 같은 참조라는 단언은, view를 복사해 쥐므로 같은 값(`deepEqual`)·얼린 객체(`view`·`selection`) 단언으로 바꿨다. 원본과 분리되는지는 새 "소유 경계" 시험이 대신 본다. `[...s.ghosted]`·`s.ghosted.size` 단언은 81칸 `isGhosted` 목록 비교로 같은 내용을 본다.
- 시험(새): `unit/play-hint` "소유 경계" — 넘긴 view·selection·frames·장면 title·part·groups·scenes를 바꿔도 그대로, 읽은 값의 view·selection·frames·장면·part·groups·단계·scenes 변경은 TypeError, 빌린 hint·visual·scene은 같은 참조이고 얼리지 않음, 장면 이동 뒤 같은 frames, replan 원본 변경 무영향, ghost에 넘긴 Set 변경 무영향, `ghosted` 조회 없음. 변이 확인: ghost 공유·open의 계획 복사 제거·view 복사 제거·replan 복사 제거 각각 실패(되돌림).

### 검토 후속 검증

- lint·typecheck·format 통과. unit 전체 466 통과(463 + 3). 기존 단언은 약화하지 않았다(위 동일성 변경 1건만, 대체 검증 기록). timeout·retry·skip 변경 없음.
- browser 전체 175 통과(1회, C3 174 + 끼어든 닫기 1).
- build 성공. 배포본 462,820 bytes(C3 462,589, +231) — 한도 800 KiB 안.

