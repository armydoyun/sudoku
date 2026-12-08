# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04C — 힌트 요청·장면·적용 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04C) |
| Status | IN PROGRESS — C1(장면 계획) 완료. C2(요청·상태 소유권)·C3(표시·적용) 대기 |
| Branch | `claude/aico-04c-session-0rcgj9` → `main` |
| Base SHA | `5a5198f` (main; 04B PR #113 병합 확인) |
| PR | 첫 Push 뒤 Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | C2 → C3 → 최종 검증·Draft 해제(자동 머지 금지). 04D·UI 개편은 시작하지 않는다 |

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
