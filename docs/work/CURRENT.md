# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 04E 기록은 PR #116과 `7856ed6`의 이 파일). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04F — 수명·조립 통합 검토 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04F) |
| Status | IN PROGRESS — CP1(F3 시험·순서 보완) |
| Branch | `claude/zen-volta-6yktq0` → `main` |
| Base SHA | `b301ebb` (main; 04E PR #116 병합 확인, 2026-12-08) · AICO-04 전체 기준 `f9fa2a5` |
| PR | Draft 하나를 계속 쓴다(첫 푸시 뒤 생성). 상태·CI·머지의 권위는 GitHub |
| 다음 | F1 생명주기 → F2 소유권·import graph → F4 결과 문서 → 최종 검증·CI → Draft 해제(자동 머지 금지). AICO-05·UI 개편은 시작하지 않는다 |

## CP1 — F3 시험·순서 보완

- `browser/play-render` "다중 선택 모드": Shift+클릭 실패를 삼키던 `.catch(() => {})`를 지우고, 클릭 전(다중 선택 모드 눌림·남은 한 칸 `[d]`)과 클릭 뒤(`[a, d]`) 선택을 단언한다. 스냅숏 기대값은 바꾸지 않았다.
  - 같은 시험 파일·기대값을 기준 `7e7403e`(기대값을 만든 코드) 워크트리에 복사해 12/12 통과, HEAD(`b301ebb` 코드)도 12/12 — 클릭은 원래도 성공했고 기대값은 실제 선택 `[a, d]` 화면이다.
  - 변이 확인: pointerdown의 `additive`를 `false`로 → 새 단언이 `[a]` ≠ `[a, d]`로 실패(되돌림).
- `play-tools` 메모 해제: 04E에서 `changed(autoCandidates() ? … : …)`로 옮기며 설정 읽기가 `save` **앞**으로 왔다(원래 `saveGame` → `getSettings().autoCandidates` → `clearHint`). 저장(`onChange` → `stampPlayed`·`session.persistGame`)은 설정을 바꾸지 않아 실제 결과 차이는 없지만, 저장이 던지면 원래는 읽지 않던 설정을 읽는다. 원래 순서(`save` → 읽기 → `say` → `render`)로 되돌렸다. 새 unit 시험 1개(읽기는 save 뒤·save가 던지면 읽지 않음), 변이 확인(04E 코드로 되돌리면 실패).
- 복사: `tools.copy`(async)가 끼어 `copyText` 결과 뒤 DOM 갱신까지 microtask가 1~2개 늘었다. 그 사이에 끼어들 수 있는 것은 다른 microtask뿐이고 사용자 입력·타이머·그리기(task)는 끼지 못한다. `copyText`는 던지지 않는다(`catch` → `false`). 고치지 않는다(근거 기록).
