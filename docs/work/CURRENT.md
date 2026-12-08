# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03C — 완료 계획 및 백업 재생 경계 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — CP1(추출)·CP2(계약 시험)·CP3(문서) 완료. 최종 HEAD CI는 GitHub 확인 전까지 미검증 |
| Branch | `claude/bold-goodall-565fla` → `main` |
| Base SHA | `8140ecc` (main; AICO-03B PR #107 병합 확인) |
| PR | Draft [PR #108](https://github.com/armydoyun/sudoku/pull/108) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). 03D는 그 뒤 |

## 의존 관계 (분석)

- `planFinish`가 읽는 것: 전환 안의 `read`(attempts·현재/연습/튜토리얼 칸·library·records·course·history·skills), 슬롯 정책(`slotKey`·`lessonOf`·`keepSlotText`·`markPracticed`), 보관함 codec(`parseLibrary`·`libraryValue`), main 상태 두 개(`storedAttempts.has(g)`, `outcomeOf.get(g)?.direct`), 오늘 날짜(`todayKey()` — main의 `scoreWin`이 계획 중에 불렀다), `completedAt`.
- main의 `scoreWin`은 `core/ledger.js` `scoreWin`에 `today`만 묶은 얇은 감쌈이다. 계획 밖의 사용처는 `finishGame`의 메모리 fallback 하나.
- 부수 효과는 preserve=true일 때 `keepSlotText`·`markPracticed`·`parseLibrary`의 원문 보존(store.quarantine/protect)뿐. preserve=false는 read가 준 값 밖을 바꾸지 않는다.

## C1 변경 요약 (추출)

- `js/app/completion.js` 신설: `createCompletion({ slots, parseLibrary })` → `{ planFinish(g, stage, read, facts) }`. `facts = { preserve, completedAt, today, stored, direct }`. 본문은 main에서 그대로 옮겼고 `DIFFICULTY_ORDER` 대신 같은 값의 `core/difficulty.js` `LEVELS`, `scoreWin` 대신 `core/ledger.js` `scoreWin`(today를 직접 넘김).
- main의 `planFinish(g, stage, read, preserve, completedAt)`는 얇은 연결로 남는다: `todayKey()`·`storedAttempts.has(g)`·`outcomeOf.get(g)?.direct`를 **계획을 세우는 그 호출에서** 평가해 넘긴다 → 재시도(`keepAsync`)·백업 재생마다 새로 읽는 기존 시점 그대로. `completedAt`은 `finishGame`이 처음 한 번 정한 값(재시도·백업에서도 같은 값).
- 그대로 둔 것(03D 대상): `finishGame` 실행·`store.keepAsync` 재시도·메모리 fallback(`scoreWin`), `pendingFinishes`, `winEpoch`, `records`/`course`/`library`/`skills` 갱신, `storedAttempts`/`outcomeOf` 소유. `exportBackup`의 재생 루프도 main(같은 planner, preserve=false).
- 등가성: 원래 `planFinish`(HEAD 본문)와 새 모듈을 10,800개 입력 조합(판 종류 10 × 시도 3 × 칸 6 × 보관함 5 × stored 2 × direct 3 × preserve 2)에서 writes·value·저장소 원문·판 객체까지 비교해 모두 같음(작업 중 일회성 스크립트, 커밋하지 않음. 일부러 바꾼 변이는 잡아냄).

## C2 변경 요약 (시험)

- `unit/completion`(+9) 신설: 처음 완료(기록·끝낸 시도·이력·현재 칸 삭제·처음 완료 시각), 같은 시도 두 번, ATTEMPTS_KEEP 만료(저장된 적 없음·칸 소유·보관함 소유는 센다), 다른 탭의 현재 칸·보관함 보존과 keep 유지, 코스·일일(넘겨받은 today, 미래 제외), 일반 연습(다음 예제 표시·다른 시도 판 보존·독립/도움 성공), 튜토리얼 단계(단계 칸만 삭제·일반 연습 판 보존·일반 연습은 튜토리얼 칸 무시), preserve=true 원문 보존과 실패 시 멈춤, 백업 재생 무부작용(저장소·알림 그대로, 복사본에만 적용, 같은 입력이면 preserve와 무관한 writes).
- 03B 후속: `unit/persistence` parseLibrary 제외 시험에 실제 해법 연습 판(`createPractice`) fixture를 넣음(기존 단언 유지).

## C3 문서

계약 색인 K1(completion·unit/completion), K5(persistence·practice-slots `keepSlotText`·unit/persistence·practice-slots — 03B 후속), K7(practice-slots·completion·unit/practice-slots·completion·browser/learning-flows), K8(백업 재생 경로). 기능 지도 "게임 세션·완료"·"기록·보관·백업" 행. ROADMAP(03B 병합 PR #107, 03C 진행 PR #108).

## 재개

에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존, reset·force push 금지, 끝낸 CP는 반복하지 않는다. AICO-03D 이후는 조율자 검토 전 시작하지 않는다.
