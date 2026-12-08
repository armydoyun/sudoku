# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04C — 힌트 요청·장면·적용 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04C) |
| Status | IN PROGRESS — C1(장면 계획)·C2(요청·상태 소유권) 완료. C3(표시·적용) 대기 |
| Branch | `claude/aico-04c-session-0rcgj9` → `main` |
| Base SHA | `5a5198f` (main; 04B PR #113 병합 확인) |
| PR | Draft [#114](https://github.com/armydoyun/sudoku/pull/114) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | C3 → 최종 검증·Draft 해제(자동 머지 금지). 04D·UI 개편은 시작하지 않는다 |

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
- 새 소유자 `js/ui/play-hint.js` `createHintSession({ request? })`(DOM 없음, 기본 계산은 `generate-client` `requestHint`): 위 여섯 상태를 모두 옮겼다. 읽기 `shown`(얼린 객체 — 밖에서 바꾸면 TypeError)·`finding`·`ghosted`, 명령 `begin(type)` → `ask(game, fresh)`·`cancel()`(찾는 중이었는가)·`open`·`goTo`(범위 맞춤)·`showEvidence`·`replan`·`ghost`·`close()`(직전 맥락 반환)·`tally(revision)`·`forget()`. 범용 setter 없음, `game.js`에 같은 상태의 복제 없음.
- 순서 보존: `begin`은 번호 증가·찾는 중 표시만 하고, `game.js`가 "힌트를 찾는 중…"을 쓰고 render한 뒤 `ask`가 AbortController를 만들어 계산을 맡긴다(원래 순서). 결과 검사는 번호 일치 → `fresh()`(`game === targetGame` → `noteRevision` → `!paused` → `!finished` → `!editing`, 원래 `||` 사슬 순서) — 번호가 다르면 `fresh`를 부르지 않는다. 결과: `found`(찾는 중 해제 → `applyFoundHint`), `none`(힌트 없음 또는 같은 번호의 오래된 판 → 찾는 중 해제·"찾는 중" 글 지우기·render), `failed`(실패 안내·render), `dropped`(번호가 다르거나 AbortError — 아무것도 안 함, 같은 번호의 AbortError도 원래처럼 찾는 중을 건드리지 않는다). 다른 종류를 새로 찾을 때 앞 요청은 원래처럼 취소하지 않고 결과만 버린다. 연습 판의 동기 경로(`checkPractice` → `applyFoundHint`)는 요청을 거치지 않아 그대로.
- 힌트 직전 맥락: `applyFoundHint`가 `open({ …, view: captureView() })` — 인자를 먼저 계산하므로 이미 다른 종류 힌트를 보던 중이면 그 힌트의 `view`가 이어진다(원래와 같음). `clearHint`는 `close()`가 돌려준 맥락으로 `nav.restoreSelection`. `captureView`는 `hintSession.shown?.view ?? nav.capture()`(04B의 play-view·play-view-save 재사용).
- 횟수: `applyFoundHint`의 `counts && hintSession.tally(revision)` — 비운 메모 안내(cleared)는 `tally`를 부르지 않아 기억도 바꾸지 않는다(원래 `counts && revision !== lastHintState`의 단락 평가와 같음, S13-F1). `prepare`·`edit`·`start`의 `lastHintState = ""` → `forget()` 같은 자리.
- 시험(새): `unit/play-hint` 7개 — 요청 하나(그리기 전에는 계산을 맡기지 않음), 취소(신호 abort·늦은 성공/실패/AbortError 버림·새 요청 보존·새 요청 없이 닫은 뒤 늦은 성공 버림), 요청 경쟁(앞 요청 신호 그대로·응답 순서 바뀌어도), 다른 판·상태(같은 번호면 none, 검사는 응답 뒤 한 번), 보이는 힌트(얼림·범위·replan·close), 횟수(tally·forget), 실제 Worker 연결(가짜 Worker로 취소 시 Worker 종료·늦은 답 버림·새 Worker). `browser/hint` "힌트 요청 경쟁(AICO-04C)" 1개 — 찾는 중 다른 종류(앞 응답 먼저 와도 카드·찾는 중 해제 없음, 버튼 상태), 같은 판 상태 재열기 횟수 1, 찾는 중 다른 판으로 옮긴 뒤 늦은 응답이 새 판을 바꾸지 않음. 이 브라우저 시험은 기준 `5a5198f`에서도 통과(동작 보존). 변이 확인: 번호 검사 제거(unit 2개·browser 1개 실패), 취소 시 번호 유지(1), AbortError를 실패로(1), abort 호출 제거(2), 같은 판 중복 허용(1) — 모두 되돌림.

### C2 검증

- lint·typecheck·format 통과. unit 전체 460 통과(453 + 7).
- browser hint·hint-scene·learning·learning-flows·play·progress·convenience 103 통과(1회, 새 시험 포함). S13-F1(`convenience` "메모 모두 지우기 직후 힌트(S13-F1)"), S07 힌트 복귀(`play` "S07 후보 합집합", `progress` "탐색 맥락 동결(AICO-04B)"), Worker 취소(`hint` "힌트(S03·S05)…", "힌트를 찾는 중에 숫자를 넣으면…") 포함.
