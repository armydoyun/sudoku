# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04B — 탐색 상태·view 저장 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04B) |
| Status | IN PROGRESS — B1(탐색 상태 소유권) 완료. B2·B3·04A 후속 남음 |
| Branch | `claude/determined-allen-eto329` → `main` |
| Base SHA | `202f247` (main; 04A PR #112 병합 확인) |
| PR | Draft PR 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | B2(저장·복원 계약 시험) → B3(지연 저장 분리) → 04A 후속 → 최종 검증·Draft 해제(자동 머지 금지). 04C·UI 개편은 시작하지 않는다 |

기준선(변경 전 `202f247`, 별도 워크트리): unit 429 통과, browser 171 통과(전부 1회).

## B1 — 탐색 상태 소유권 (완료)

- 새 소유자 `js/ui/play-view.js` `createPlayView({ eliminates, digitFirst })`. `mountGame`의 `selected`·`selection`·`inputMode`·`multiSelectMode`·`activeDigit`·`removeNotes`·`digitFocus`·`candidateMask`·`multiCandidateFocus`·`pickingColor` 열 개가 옮겨졌다. 밖에는 읽기 속성(`head`·`selection`(ReadonlySet)·`mode`·`multi`·`activeDigit`·`removeNotes`·`digitFocus`·`candidateMask`·`multiCandidate`·`pickingColor`)과 조작 단위 명령만 있다. 객체는 동결, 쓰기 속성 없음(시험이 고정).
- 명령(실제 쓰기 지점에서 뽑음): 선택 `selectOnly`·`add`·`drop`(마지막 한 칸 보호, 기준 셀이면 남은 마지막)·`toggle`·`headTo`(고른 칸 안이면 기준 셀만)·`extendTo`(Shift+방향키)·`selectGroup`(기준 셀 맨 끝)·`restoreSelection`(힌트 닫기)·`setMulti`·`collapse`(다중 선택 해제)·`clearSelection`(완료·실패) / 모드 `setNoteMode`·`setColorMode`·`toggleRemoveNotes`·`dropRemoveNotes`·`toggleActiveDigit`·`dropActiveDigit` / 강조 `toggleDigitFocus`·`clearDigitFocus`·`togglePicking`·`stopPicking`·`toggleCandidateView`(켤 때만 첫 숫자를 묻는다)·`toggleMultiCandidate`·`inspect` / 수명 `reset`·`capture`·`apply`.
- 남긴 것(`game.js`): 조건 검사(판·일시정지·완료·힌트·편집·연습)·render·announce·포커스·`saveGame`·`queueViewSave`. 제스처 `drag`·`suppressClick`·`digitTap`·`lastPointer`(입력 수명, 04D). render 안의 `activeDigit`·`removeNotes` 정리는 같은 자리에서 명령(`dropActiveDigit`·`dropRemoveNotes`)으로만 바뀌었다 — 순서 그대로.
- `capture`·`apply`·`reset`도 B1에 들어갔다: 쓰기 속성이 없으므로 상태를 쓰는 코드는 소유자와 함께 옮겨야 한다(설계서 §1 "상태 변경 코드와 소유권은 함께"). `prepare`·`edit`·`start`의 8줄 리셋은 `nav.reset()` 한 줄 — 기본 모드는 `eliminates()`를 따르고, `prepare`·`edit`은 바로 위에서 `exercise = null`이라 원래처럼 "value"다. `captureView`는 `hs ? hs.view : nav.capture()`(힌트 소유는 04C까지 `game.js`).
- 동작 동일성 메모: `travel`의 `selection.size > 1 && has(at) ? selected = at : setSingle(at)`과 `openPicker`의 `has(i) ? selected = i : setSingle(i)`는 한 칸 선택에서 결과가 같아 `headTo` 하나로 합쳤다. `selectAll`·`selectMatchingCells`·`selectUnit`은 모두 "새 Set → 묶음 → 기준 셀 맨 끝"이라 `selectGroup`.

### B1 검증

- lint·typecheck·format:check 통과. `unit/play-view` 6개(새) 통과. unit candidates·game·progress·settings·compat-v3·play-clock·design-rules + play-view = 107 통과.
- browser play·convenience·progress·storage·layout·hint·hint-scene = 103 통과(1회).
