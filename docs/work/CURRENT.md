# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-03A — 브라우저 탐색·생명주기 분리 ([설계서](../AICO_03_BLUEPRINT.md) §4) |
| Status | IN PROGRESS — CP1 추출 완료, 최종 HEAD 검증·CI 대기(CI는 GitHub 확인 전까지 미검증) |
| Branch | `claude/gifted-planck-85zl0n` → `main` |
| Base SHA | `f00ddb5` (main; 설계서 PR #105·AICO-02 PR #104 병합 확인) |
| PR | Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 HEAD CI 확인 → Draft 해제 → 조율자 검토·병합(자동 머지 금지). AICO-03B는 그 뒤 |

## 03A 변경 요약

- `js/ui/browser-lifecycle.js` `installBrowserLifecycle({ back, showMenu, hold, release })` 신설. `BACK_KEY`·`ignoredPops`·`syncBackGuard`·`goBackInApp`·`SOLVING_DIALOGS`·`syncClockHold`·beforeprint/afterprint·MutationObserver·popstate를 `main.js`에서 그대로 옮겼다(본문 동일, game·showMenu는 콜백).
- `ignoredPops`의 소유자: main(모듈 최상위 변수) → 설치 클로저(이 모듈만). 반환값은 `syncBackGuard`뿐이며 main이 첫 화면 동기화(기존 위치의 `syncBackGuard()`)에만 쓴다.
- 설치 위치·이벤트 등록 순서·초기 sync 시점은 기존과 같다. 저장 전환·초기 공유 링크·SW·Worker 변경 없음. 제품 CSS/HTML 변경 없음.

## 재개

에이전트가 바뀌면 `git fetch`로 원격 HEAD·`git status`·`git log`와 이 파일을 먼저 본다. 미푸시 변경은 보존, reset·force push 금지, 끝낸 CP는 반복하지 않는다. AICO-03B 이후는 조율자 검토 전 시작하지 않는다.
