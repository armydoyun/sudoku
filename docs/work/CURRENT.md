# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-04B — 탐색 상태·view 저장 ([설계서](../AICO_04_BLUEPRINT.md) §4 AICO-04B) |
| Status | IN PROGRESS — B1(탐색 상태 소유권)·B2(저장·복원 계약)·B3(지연 저장)·04A 후속 완료. 로컬 최종 검증 완료, 최종 HEAD CI는 GitHub 확인 |
| Branch | `claude/determined-allen-eto329` → `main` |
| Base SHA | `202f247` (main; 04A PR #112 병합 확인) |
| PR | Draft [#113](https://github.com/armydoyun/sudoku/pull/113) 하나를 계속 쓴다. 상태·CI·머지의 권위는 GitHub(이 파일은 스냅숏) |
| 다음 | 최종 검증·Draft 해제(자동 머지 금지). 04C·UI 개편은 시작하지 않는다 |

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

## B2 — 탐색 상태 저장·복원 (완료)

- 코드: 저장·복원 경로는 B1에서 소유자와 함께 옮겼다(`capture`·`apply`·`reset`·`restoreSelection`). B2는 그 경로의 계약을 고정하고 보존 근거를 적는다. `PlayView` 모양·`normalizeView`·v4 저장 형식은 그대로.
- 보존 근거:
  - 힌트 동결: `showHint` 진입(`hs = { …, view: captureView() }`)이 힌트 직전 맥락을 잡고, 힌트 중 `captureView()`는 `hs.view`를 돌려준다 → 힌트 중 저장·떠나기도 힌트 직전 맥락. `clearHint`는 `hs`를 비우기 전에 `nav.restoreSelection(hs.view)`(기준 셀·선택 순서). 모드·강조는 힌트가 바꾸지 않으므로 되돌리지 않는다(원래 코드와 같음).
  - 재개: `start`는 `nav.reset()` → `clearHint()` → (연습 완료 검사) → `nav.apply(view)` 또는 첫 빈칸 `selectOnly` → `savedView` 기록 → render 순서 그대로. `apply`는 입력 숫자 0, 후보 제거 연습이면 "value"→"note", `pickingColor`는 색칠 모드에서만, `candidateMask`는 `candidateMap || (!color && strip) || mask`일 때만 값(그 외 null) — 0(켜 두었지만 고른 숫자 없음)과 null(꺼짐)을 구별한다.
  - `capture`: 입력 숫자는 숫자 우선일 때만, `strip`은 색칠 모드면 `pickingColor` 아니면 `candidateMask !== null`, `candidateMap`은 색칠 모드 + 후보 보기를 켜 둔 때만, `activeColor`는 0.
- 시험(새): `unit/play-view` 4개 — capture 모양·apply(재개 입력 숫자 0, 연습 메모 모드, null/0/candidateMap)·capture→normalizeView→apply 왕복·reset(선택 보존, 기본 모드). `browser/progress` "탐색 맥락 동결(AICO-04B)" 1개 — 선택 순서 [b, c, a]·기준 셀 a, 힌트 중 판 선택 0칸이어도 저장 맥락은 힌트 직전 것, 닫으면 선택·기준 셀 복원, 힌트를 연 채 떠났다 이어서 열면 힌트 직전 맥락. 변이 확인: `captureView`를 `nav.capture()`만 쓰게 바꾸면 이 시험이 실패한다(되돌림).

### B2 검증

- unit/play-view 10개, compat-v3·progress·game 47개 통과.
- browser progress·play·hint·storage 64개 통과(1회, 새 시험 포함).

## B3 — 지연 저장 (완료)

- 새 소유자 `js/ui/play-view-save.js` `createViewSave({ capture, current, save, delay? })` → `stamp(g)`·`mark()`·`queue()`·`cancel()`, `VIEW_SAVE_DELAY`(600). `mountGame`의 `savedView`·`viewTimer`·`VIEW_SAVE_DELAY`와 `queueViewSave` 본문, `saveGame`의 맥락 적기가 옮겨졌다. DOM 없음.
- 남긴 것(`game.js`): `saveGame`의 편집 차단(`if (editing) return`)·Game 동일성(`g === game`일 때만 `stamp`)·`onChange(g)` 호출, `current`의 정의(`game && !editing && !finished ? game : null`), `captureView`(힌트 동결). render 끝의 `queueViewSave()` 호출과 render 안의 `activeDigit`·`removeNotes` 정리는 자리·순서 그대로.
- 동치 근거: 원래 `queueViewSave`의 첫 검사 `!game || editing || finished` = `current() === null`, 타이머 안의 `game === g && !editing && !finished` = `current() === g`(g는 null 아님). `saveGame`의 순서(view 적기 → 저장 맥락 기록 → 타이머 취소 → `onChange`)는 `stamp` 뒤 `onChange`로 같다. `prepare`·`start`·`leave`의 `clearTimeout(viewTimer)` → `viewSave.cancel()`, `start`의 `savedView = …` → `viewSave.mark()`, 모두 같은 줄 자리. `persist`는 원래처럼 `saveGame`만(타이머는 `stamp`가 취소).
- 시험(새): `unit/play-view-save` 6개(가짜 setTimeout) — 600ms·연속 변경 시 재시작·타이머 하나, mark/stamp와 같은 맥락은 예약 안 함·stamp가 대기 취소·정규화 값 적기, 정규화 불가면 view 삭제, 판 교체·편집·완료 차단(대기 중/예약 시), cancel, save 안 stamp 순서. 변이 확인: 타이머 안 판 동일성 검사를 없애거나 `stamp`의 대기 취소를 없애면 각각 1개가 실패한다(되돌림).

### B3 검증

- lint·typecheck·format 통과. unit candidates·game·progress·settings·compat-v3·play-clock·play-view·play-view-save·design-rules 113개 통과.
- browser progress·storage·play·convenience·layout·hint·hint-scene 104개 통과(1회).

## 04A 후속 (완료)

1. `unit/play-clock` "ticker 중복 검출(04A 후속)" 1개 추가: HUD 칸 쓰기 횟수를 세는 가짜 칸으로 흐르는 동안 1초에 4번, 멈춘 동안 0번, 이유가 남으면 0번, 다시 흐르면 4번(중복 release·다른 이유 넣고 빼기를 섞어도). 변이(이미 도는 ticker 검사 제거)에서 실패 확인. 기존 ticker 시험은 그대로.
2. 결과 카드 계약: 기존 근거는 `browser/cycle` "새 판을 못 만들면 풀던 판이 그대로…"(실패 뒤 카드 유지·다시 누를 수 있음·기록 한 번)였지만 잠금 중 연타·포커스 복귀를 직접 보지 않았다. `browser/cycle` "결과 카드 잠금(AICO-04A 후속)" 1개 추가: 응답을 붙잡는 가짜 Worker로 같은 틱에 다음 버튼 두 번 + 메뉴 버튼 → 결과 카드 버튼 모두 잠김·만들기 요청(`puzzle`) 한 번·화면 그대로, 실패 뒤 잠근 버튼만 풀림·포커스는 누른 버튼(`result-next`, 누르기 전 포커스는 `result-home`)·완료 기록 한 번. 변이(`back.focus()` 제거, `lock(true)` 제거)에서 각각 실패 확인.
3. `docs/README.md`에 AICO_04_BLUEPRINT 연결(B1 커밋). 4. ROADMAP 04A 병합(PR #112)·04B 진행(B1 커밋).

## 배포본 크기 예산 (최종 검증에서 발견·해결)

- `1854a9a` 전체 실행에서 `unit/build` "index.html은 CSS·JS·아이콘을 모두 품는다"가 실패했다: 배포본 461,379 bytes > 한도 450 KiB(460,800). 기준 `202f247`은 458,965(여유 1,835). 새 모듈의 읽기 속성·명령 이름은 축소되지 않고(속성 이름), `game.js`의 `nav.x` 읽기 약 200곳이 지역 변수보다 길어 +2,414 bytes가 됐다. 한도는 바꾸지 않았다.
- 줄인 방법(동작 그대로, 읽기 위치만): render·`input`·`paint`·`renderDigits`·`noteKeyState`·`initialCandidateDigit`·칸 pointerdown/click·`onKey` 분기·`move`·`selectMatchingCells`에서 명령보다 먼저 읽는 값을 한 번에 읽는다(render는 `dropActiveDigit` 뒤에 읽고, 그 아래에서 바뀌는 `removeNotes`는 `nav`에서 바로 읽는다). `toggleCandidateView`는 켜졌는지, `inspect`는 강조 비트를 돌려준다(명령 뒤 다시 읽지 않게). 읽기 `cursor`(기준 셀, 없으면 0)와 `focusCursor()`, 기존 `refocus()` 재사용(`finishDrag`·`showHint` 닫기 뒤·`checkCustom`·`edit`·`start` — 모두 기준 셀이 0 이상인 자리). `apply`가 `restoreSelection`을 다시 쓴다. `createViewSave`의 `delay` 인자·`Object.freeze` 제거(상태를 내보이지 않는 객체), `captureView`를 `nav` 옆으로 옮겨 그대로 넘긴다. 힌트 코드의 지역 `const nav = $("hint-nav")`는 새 소유자를 가리므로 `hintNav`로 바꿨다(그 블록만).
- 결과: 460,788 bytes(450 KiB 한도에 여유 12). `game.js` 번들 몫 −456, 새 모듈 +2,285.
- 한도 조정(사용자 지시): 사용자가 PR 진행 중 한도를 800 KiB로 올리라고 직접 지시했다 → `tests/unit/build.test.mjs`의 `450 * 1024`를 `800 * 1024`로 바꿨다(다른 단언은 그대로). 위 읽기 모음 정리는 동작이 같고 읽기 쉬워 그대로 둔다.

## 최종 검증 (코드 HEAD `600b1f8` — 이후 `7324337`은 크기 한도 한 줄, 그 뒤는 문서만)

- lint(`--max-warnings=0`)·typecheck·format:check 통과, build·build:pages 성공(460,788 bytes).
- unit 446 통과(기준 429 + play-view 10 + play-view-save 6 + play-clock 1). `7324337`에서 `unit/build` 5개 다시 통과.
- browser 173 통과 1회(기준 171 + progress "탐색 맥락 동결" + cycle "결과 카드 잠금").
- 간헐: `1854a9a` 전체 실행에서 `browser/storage` "같은 마지막 수를 동시에 완료하거나…"가 1회 실패(두 탭 중 "이미 기록한 판" 안내 0개, 기대 1). 단독 6회씩 반복: HEAD 6/6·기준 `202f247` 6/6 통과, 다음 전체 실행(`600b1f8`)도 통과. 이 변경이 원인이라고도 아니라고도 단정하지 않는다(여러 탭·Web Lock 경합 모양 — [AICO_03_RESULT](../AICO_03_RESULT.md) §8의 알려진 간헐과 같은 부류). 시험·타임아웃·재시도는 바꾸지 않았다.
- 사용 시나리오: S07 숫자 우선·혼합 메모·후보 합집합·명시적 메모 제거·키 반복(`browser/play` "S07 …", "메모: N으로…", "다중 선택(데스크톱)/(터치)"), 힌트 복귀(`play` "S07 후보 합집합", 새 `progress` 시험), v4 view 저장·새로고침(`progress` "탐색 맥락(4-1, U06)"), 3 viewport 좌표(`layout`) — 전부 위 실행에 포함.
- 추출하지 않은 것: 제스처(`drag`·`suppressClick`·`digitTap`·`lastPointer`, 04D), 힌트 상태(`hs`·`hintTicket` 등, 04C — `captureView`가 `hs.view`를 읽는 것만 남김), `saveGame` 자체(편집 차단·Game 동일성·`onChange`의 연결), render 안의 정리 호출(04E).

## 독립 검토 후속 — 선택 집합 읽기 (PR #113)

- 문제: `createPlayView`의 `selection` 읽기 속성이 내부 `Set`을 그대로 돌려줬다. `Object.freeze(nav)`와 JSDoc `ReadonlySet`은 그 Set의 `add`·`delete`·`clear`를 막지 못해, 밖에서 바꾸면 내부 선택과 기준 셀이 어긋날 수 있었다.
- 수정: 읽을 때마다 복사본(`new Set(selection)`)을 돌려준다. 넣은 순서는 복사에서도 그대로다. 소비처(`game.js`)는 읽기만 하므로 바뀐 코드가 없다. 명령 API·조작 동작·Game 객체 동일성·저장 형식은 그대로다. 빌드 한도(800 KiB)는 건드리지 않았다.
- 시험: `unit/play-view` 첫 시험에 받은 Set을 바꿔도 내부 선택이 그대로인지 단언을 더했다(기존 단언은 그대로). 새 시험 "밖에서 선택 집합을 바꿔도 내부 선택 순서·기준 셀·명령 동작은 그대로다" 1개: 받은 Set의 delete·add·clear 뒤에도 순서·기준 셀·`drop`·`capture`가 그대로다. 내부 Set을 그대로 돌려주게 되돌리면 두 시험이 실패한다(확인 뒤 되돌림).
- 검증: lint·typecheck·format:check 통과. unit 전체 447 통과(446 + 1). browser play·convenience·progress·layout·hint·hint-scene 89 통과(1회). 최종 HEAD CI는 GitHub에서 확인한다.
