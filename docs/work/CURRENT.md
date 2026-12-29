# 현재 작업 스냅숏

- [CI-01 — 브라우저 CI 병렬 분할](CI-01.md) · 별도 작업 기록
- [CI-02 — 브라우저 시험 수동 진단](CI-02.md) · 별도 작업 기록

## 결과 패널 (진행, 브랜치 `claude/result-panel`)

완료·실패 결과를 판 위 카드에서 입력 영역 자리의 패널로 옮긴다. 보조 행동·새 업적 전체·퍼즐 분석은 "결과 더 보기" 창. 규칙은 [디자인 시스템](../DESIGN_SYSTEM.md) "결과 패널"·"결과 더 보기", 시험은 `browser/result-panel`. 저장 형식·core 판정·행동의 구성은 그대로다. 전·후 수치와 바꾼 시험은 PR 본문.

## 저장·백업 잔여 결함 (진행, 브랜치 `claude/storage-residuals`)

기준 main `09d90f6`. 문서와 PR에 남긴 저장 항목을 다시 확인해 재현되고 작게 고칠 수 있는 셋만 고친다. 저장 키·형식 버전·저널·마이그레이션·가져오기 판정은 그대로다.

| 항목 | 결과 |
| --- | --- |
| 창이 열리는 순간이 새로고침과 겹치면 앱 밖으로 나감(#194의 "남은 것") | 고침. 겹친 `pushState`는 원래 칸에 표시만 남기거나, 새 문서가 보는 기록을 브라우저의 기록과 어긋나게 한다. 새로고침 전에서 물려받은 표시는 아래 칸이 이 앱의 것일 때만, `history.back()` 대신 그 칸의 키로 옮겨 치운다(`js/ui/browser-lifecycle.js`). Navigation API가 없는 브라우저는 예전 그대로다 |
| 읽지 못한 연습·단계 칸이나 목록이 아닌 보관함이 있으면, 내보낸 백업을 어디에도 가져올 수 없음 | 고침(내보내는 쪽). 그 값만 파일의 읽지 못한 원문으로 옮긴다. **남음**: 이미 내보낸 그런 파일은 여전히 거절된다(아래 SAVE-FIX의 "백업 부분 복원", 승인 필요) |
| 저장하지 못한 퀴즈 라운드가 백업에서 빠짐 | 고침. 설정·판과 같이 메모리의 값을 담는다 |

고치지 않은 것: 손상된 JSON인 연습·단계 칸의 백업 누락과 보관 1,000판의 삭제 거절(SAVE-FIX-2 표의 1·4), 실수 제한 실패 뒤의 옛 사본(같은 표 2), 조작 직후 이탈의 유실([SAVE-03](../SAVE_03_UNLOAD_LOSS.md) 결정 A)과 같은 문서 7절의 "남음".

## 가설 풀이 (병합 완료, [PR #195](https://github.com/armydoyun/sudoku/pull/195))

S11에서 보류한 8-04를 기준점 하나와 비교하는 작은 계약으로 구현했다. 힌트 줄에 "가설" 토글(I), 보조 줄에 확정·버리기, 저장본 v4에 선택 항목 `hypothesis` 하나(저장 키·버전·저널·다중 탭 규약은 그대로). 원안과 다른 점은 [설계 8-04](../UX_IMPLEMENTATION_BLUEPRINT.md) "구현 결과", 화면 규칙은 [디자인 시스템](../DESIGN_SYSTEM.md) "가설", 바꾼 시험과 미확인 항목은 PR 본문.

앞서 병합: [#193](https://github.com/armydoyun/sudoku/pull/193) 시간 칸 전체를 일시정지 버튼으로, [#194](https://github.com/armydoyun/sudoku/pull/194) 힌트 장면 시험의 CI 간헐 실패 수정.

## 나머지 화면 정리 (병합 완료, [PR #192](https://github.com/armydoyun/sudoku/pull/192))

[#191](https://github.com/armydoyun/sudoku/pull/191) 병합의 후속. 직접 입력 화면을 풀이 화면 배치로(844×390 스크롤 0, 입력 중 쓸 수 없는 도구 감춤), "풀이 도구"·"이 판" 창 버튼 아이콘·짧은 설명, 첫 화면 난이도 2열, 기록 창의 완료 0회 한 줄, 일시정지 버튼 테두리. 저장 형식·core 판정·기능은 바꾸지 않았다. 전·후 수치와 바꾼 시험 목록은 PR 본문.

## 풀이 화면 조작 정리 (병합 완료, PR #191)

버튼이 흩어지고 1~9 줄이 두 개이던 풀이 화면을 [숫자 패드 / 도구 여섯 / 다음 숫자·다음 한 수·풀이 도구 / 보조 줄]로 모았다. 모든 동작 버튼에 아이콘이 보인다. 규칙은 [디자인 시스템](../DESIGN_SYSTEM.md) "터치 화면"·"화면"의 게임 화면 항목, 시험은 `browser/play-controls`. 저장 형식·core 판정은 바꾸지 않았다(보기 모드는 저장하지 않는다). 전·후 수치와 바꾼 시험 목록은 PR 본문.

앞서 병합: [#189](https://github.com/armydoyun/sudoku/pull/189) 공유 링크 뒤로가기 결함 수정, [#190](https://github.com/armydoyun/sudoku/pull/190) 줄·상자 완성 강조.

## 지도 문서 줄이기 (완료, PR #184)

AICO-09 §6-1. `FEATURE_MAP` 27,331→10,516 B(최장 행 588), 계약 색인 11,626→5,767 B(최장 행 496). 긴 기능 행 셋은 하위 기능의 짧은 행으로 나눴다(17→21행). 설명은 이미 소스 주석·계약 원문에 있어 옮긴 주석은 없고, 제품 소스 변경이 없다. `unit/map-paths`는 `·`로 이어 쓴 파일 이름도 앞 경로의 폴더에서 확인한다. 토큰은 다시 재지 않았다(소유자 승인 사항).

## AICO-09 · 실제 AI 비용 측정 (완료, PR #183)

[결과](../AICO_09_RESULT.md). 지도 문서가 비용을 줄인다는 증거가 없었다(있는 쪽이 약 15% 높음, 판정은 "차이 확인 못 함"). 새 시험 `unit/map-paths`가 지도의 파일 경로를 검사한다. 지도 축소는 위 절.

## AICO-08C · 통합 검증·최종 결과 (완료, PR #182 — AICO-08 종료)

기준 main `a7b6982`. [설계 §3 08C](../AICO_08_BLUEPRINT.md), [최종 결과](../AICO_08_RESULT.md). 시험 helper 공용화 등은 조율자 결정으로 기각(C1 변경 없음) — 제품·시험·빌드·golden 변경 0.

- `d7c0f99` ↔ `a7b6982` 별도 워크트리 비교에서 후보·생성·연습·퀴즈·저장 복원·설명·화면 덤프 차이 0. 전이 의존은 준 8·는 48·같은 86파일(진입점은 모두 +1).
- unit 760/760 · browser 638/638 · lint·tsc·prettier·build·build:pages 통과(`5b21c11`).
- 실제 AI 토큰·작업 시간은 재지 않았다. AICO-09는 설계·착수하지 않았다(인계는 결과 문서 §8).

## AICO-08B · 후보 투영 경계 이동 (병합 완료, PR #181)

[설계 §3 08B](../AICO_08_BLUEPRINT.md), [08A 기준선](../AICO_08_BASELINE.md) §11.3의 승인 범위. 기준 main `d7c0f99`. 08A의 수치는 `6fd8298` 것이라 이동 전에 다시 쟀다.

- `noteDigits`·`legalCandidates`·`displayedNotes`·`logicalCandidates`·`noteRevision`과 JSDoc을 `core/game-candidates.js`로 글자 그대로 옮겼다(`bit`는 `logic/grid`의 것). `core/game.js`는 내부 import와 다섯 공개 이름의 재노출만 남는다(같은 함수 객체, 공개 export 44개 이름·종류·인자 수 같음).
- 새 경로로 읽는 곳은 `core/hint.js`·`ui/play-board.js`·`ui/static-board.js` 셋뿐이다. 혼합 소비처와 기존 시험은 `game.js` 경로 그대로다.
- 전이 의존(자기 제외, 정적): `hint.js` 25→22파일(4,009→2,834줄 · 170,522→120,027 B), `play-board.js` 29→28(4,374→3,333 · 186,827→140,867), `static-board.js` 28→7(4,875→1,248 · 211,194→53,691). 비용: `game.js` 24→25, 혼합 소비처·진입점 +1파일(`main.js` 119→120, +8줄·+706 B), 타입 전용 순환 +1(실행 순환 0). esbuild 대조 차이 0.
- 동등성: `tools/candidate-compare.mjs` 322줄 중 안내 1줄만 다름(FAIL 0), 설명 지문 1,418+7+24 같고 원문 1,449개 `diff -r` 0, 화면 지문과 덤프 86개 차이 0. 배포본 518,577→518,608 B(+31 B, 해시 변경 — 새 모듈 래퍼·초기화 호출·`bit2→bit` 이름), 800 KiB 안.
- 시험 `unit/game-candidates`(3개): 연습 후보 마스크 무시 변이(`return game.practiceCandidates && false`)는 기존 `unit/practice-pairs`도 잡는다(48개 중 31개 실패, 원본 0). 새 시험을 뺀 unit 757개에서 실패한 파일은 이것뿐이고 `candidates`·`game`·`practice`·`practice-gen` 등은 통과한다. 새 시험은 같은 변이를 투영 함수 수준에서 직접 가린다. 마스크 무시·`board`/마스크 배열 별칭·명시 `legal` 변경·메모 제자리 수정·반환 배열 공유·결과 캐싱·감싼 재노출 변이 8개가 각각 실패함을 확인했다. 기존 시험·기대값·golden은 바꾸지 않았다(`module-contracts`도 갱신 없음).
- 이득은 구조 지표(전이 의존)다. 실제 AI 토큰·작업 시간 절감은 재지 않았다(AICO-09). 08C는 별도 세션(위 절).

## SAVE-FIX · 명시적 보관 (병합 완료, PR #169)

[#169 병합](https://github.com/armydoyun/sudoku/pull/169) `8f0cdc7`. [설계 4-2·4-3](../UX_IMPLEMENTATION_BLUEPRINT.md)의 "명시적 보관"이 구현되지 않아 손대지 않은 고정·보관·직접 입력 판이 다른 판을 열 때 사라지던 결함을 고쳤다. 기준은 `js/core/game.js` `worthKeeping`, 판 저장본(v4)에 선택 항목 `kept: true` 하나를 더했다(예전 저장본은 없음으로 읽고, 예전 코드는 무시한다).
백업 부분 복원(읽지 못하는 연습 칸·배열이 아닌 보관함)은 보류: 거부를 단언하는 기존 시험(`unit/backup` 2곳, `unit/progress` 1곳)의 기대값 변경 승인이 필요하다.

## SAVE-FIX-2 · 낮은 심각도 저장 결함 (병합 완료, PR #171)

[#171 병합](https://github.com/armydoyun/sudoku/pull/171) `107377a`. 읽기 전용 점검의 6건을 먼저 재현한 뒤 고친다. 저장 키·형식·저널·잠금 규약은 그대로다.

| 항목 | 결과 |
| --- | --- |
| 1 손상된 즐겨찾기 백업 누락 | 고침(이력도 같다). 원문을 백업 파일의 읽지 못한 원문 목록에만 더하고 저장소에는 쓰지 않는다. 가져올 때 20개를 넘으면 백업 쪽 원문부터 뺀다(파일에는 남는다). **남음**: 손상된 연습·배우기 칸은 localStorage 백업에서 여전히 빠진다 — `browser/save-d4` "D4-5 혼합 원문"이 그 누락을 단언하므로 기대값 변경 승인이 필요하다 |
| 2 용량 부족 뒤 옛 사본 | 고침(다시 시작). 다시 시작이 성공한 뒤 그만둔 시도와 같은 시도 ID의 보관함 사본만 지운다. 완료 전환은 `unit/completion`의 계약(다른 시도 ID의 판은 지우지 않는다)대로 둔다. **남음**: 실수 제한 실패도 시도 ID를 바꿔 같은 사본이 남는다. 사용자가 고른 폐기가 아니라 두었다 |
| 3 읽지 못한 즐겨찾기 항목 | 고침. 보관함의 `keep`처럼 `items` 안에 원문 그대로 다시 쓴다. `sudoku.unreadable`은 쓰지 않는다 |
| 4 보관 1,000판·연속 3일 때 삭제 거절 | **보류**. 재현함(판당 약 2.6KB, 1,000판: 연속 0은 삭제됨, 3은 거절). 보관함과 기록을 한 저널로 쓰며 보관함 전체를 한 번 더 적는 것이 원인이다(S04-R3). 저널을 줄이거나 두 번에 나눠 쓰려면 "삭제와 연속 끊기는 한 전환" 계약을 바꿔야 한다. 저장값은 그대로이고 화면에 지우지 못했다고 알린다 |
| 5 미리 렌더링 오안내 | 고침. 화면에 나온 뒤에 잠금을 요청한다 |
| 6 조립 중 예외 빈 화면 | 고침. 안내와 "다시 열기"만 보인다. 자동 복구·초기화는 없다 |

## UI 개편 · UI-06 독립 통합 검증 (마무리, PASS · 제한 수용)

`d7e994e`를 UI-01~05를 구현하지 않은 세션이 검증했다([#178](https://github.com/armydoyun/sudoku/pull/178)). P0·P1 0건, P2 1건(U6-1), P3 7건. 기록은 [UI 인수인계](../UI_ARCHITECTURE_HANDOFF.md)의 UI-06.

결함은 [#179](https://github.com/armydoyun/sudoku/pull/179) `68221fb`에서 처리하고 다시 검증했다. 2026-12-26 소유자가 휴대폰 화면 확인 결과와 남는 제한(Safari·Firefox·스크린 리더, 판의 `row` 등)을 받아들여 UI 개편(UI-01~06)을 마무리했다. 제한과 열린 오너 판단은 인수인계의 UI-06 "마무리"·"오너 판단"에 있다.

## UI 개편 · UI-05 복합 화면과 결과 (병합 완료, PR #174)

보관함·완료한 퍼즐·기록·도감·퀴즈·코스를 전용 화면으로, 보관함·이력은 줄(바로 열기)과 상세(미리보기·고정·즐겨찾기·삭제)로 나누고, 결과 카드의 겹침(F1)을 고쳤다. [#174 병합](https://github.com/armydoyun/sudoku/pull/174). 기록은 [UI 인수인계](../UI_ARCHITECTURE_HANDOFF.md)의 UI-05.
앞 단계는 모두 병합됐다: UI-03A [#166](https://github.com/armydoyun/sudoku/pull/166) `043adcd`, UI-03B [#167](https://github.com/armydoyun/sudoku/pull/167) `508792b`, UI-04(첫 화면 탭·설정 분류·데이터 관리) [#172](https://github.com/armydoyun/sudoku/pull/172) `0946eb5`.

연습·힌트 결함 수정(맞는 제거의 오판정, 유니크 렉탱글 2형 요약)은 [#168](https://github.com/armydoyun/sudoku/pull/168) `4782ce8`로, 해법 표시·힌트 근거·퀴즈 보기의 낮은 심각도 결함은 [#170](https://github.com/armydoyun/sudoku/pull/170) `75825a6`으로 병합됐다.

## SAVE-03 · 조작 직후 이탈의 저장 유실 (결정 A)

[조사](../SAVE_03_UNLOAD_LOSS.md) 결정: **A(제품은 그대로 둔다)**, 2026-12-25. 조작 직후 새로고침하던 시험은 저장을 확인하고 떠나게 고쳤다 — [#177](https://github.com/armydoyun/sudoku/pull/177), 시험과 문서만 바꿨다.

- 새로고침 유실: 저장 잠금을 늦춰 찾은 7개(`learning` 퀴즈 재개, `learning-flows` X-Wing 연습, `lifecycle` 메뉴로 나가면, `play` 풀이 도구·화면 설정·메모·S07 숫자 우선)가 `waitSaved`(`tests/browser/helpers/app.mjs`)로 단언이 기대는 값을 기다린다. 새로고침하는 시험을 새로 쓸 때도 이것을 쓴다.
- 새로고침의 `net::ERR_ABORTED`: 메뉴로 나갈 때의 `history.back()`이 바로 뒤 새로고침과 겹친 것으로 확인했다(지연 주입으로 재현). `play` 2개·`hint-scene` 1개·`home` 4개·`cycle` 1개가 기록 칸이 빠진 것을 기다린다.
- 조작 직후 저장소·문구를 바로 읽던 시험 32개(D4 초기화 17개는 준비 함수와 기준 읽기 두 곳)도 저장된 값이나 문구를 기다린다. "저장되지 않는다"를 단언하기 전에는 `savesDone`(같은 파일)으로 앞서 줄 선 저장이 끝난 것을 확인한다.
- D4 시험 2건(BFCache 5b, CP-a)도 시험 쪽 원인을 확인해 고쳤다.
- **고침(제품, #189)**: 푸는 중에 받은 공유 링크를 두 번 받아 메뉴로 돌아가던 것은 링크가 주소에 있는 동안 뒤로가기 칸을 얹지 않게 해 없앴다. **남음(지연 주입에서만 관찰)**: 첫 화면에서 뒤로가기 직후 앱의 `back()`이 늦는 동안 다른 링크를 받아 열면 연 판이 일시정지된다([조사](../SAVE_03_UNLOAD_LOSS.md) 끝). 이탈 순간을 검증하는 `save-migration` real main pagehide는 그대로 두었다. 자세한 표는 #177 본문.

## SAVE-02 · 한 번에 한 탭만 저장 (현행 SAVE 작업)

[설계](../SAVE_02_SINGLE_TAB_BLUEPRINT.md) 승인(2026-12-23). 구현 [#163 병합](https://github.com/armydoyun/sudoku/pull/163) `6e9192a`, 조율자 검토 PASS, main CI(재실행 1회)·Pages 성공. 닫기 직전 흐른 시간 손실은 수용(설계 10절). 남은 확인: 실제 휴대폰·Safari에서 두 탭 오가기. 남은 한계는 설계 6절.

해결한 간헐 실패: `browser/storage` "같은 마지막 수를 동시에 완료…"의 "이미 기록한 판" 문구 수 `0 !== 1`(조율자 재현: 4개 병렬 400회 중 17회). 원인: 둘째 탭이 `sudoku.storage` 잠금을 받은 직후 첫째 탭이 쓰기 전의 localStorage를 읽을 때가 있다. SAVE-02 탭끼리는 동시에 쓰지 않고 브라우저가 보장하지 않는 동작([설계](../SAVE_02_SINGLE_TAB_BLUEPRINT.md) 6절)이라 제품 코드는 두고 시험만 고쳤다: 둘째 탭은 첫째 탭의 기록이 보인 뒤 저장하고, 첫째 탭이 잠금을 먼저 기다리는 것을 확인한다(단언·기대값 유지).

공개 localStorage 저장을 유지하며, IndexedDB 전환 경로(SAVE-01D4·01E)는 **동결**한다(코드·시험·CI 유지, 추가 개발·활성화 없음). 아래 SAVE-01 기록은 이력이다.

## SAVE-01D4-5 · 독립 검증

[#161 병합](https://github.com/armydoyun/sudoku/pull/161) · [결과·결정 자료](../SAVE_01D4_FINAL_VERIFICATION.md) · [원자료](../evidence/save-01d4/final/) · [최종 검사](https://github.com/armydoyun/sudoku/pull/161/checks). #160 병합 259f7ed 기준. **CONDITIONAL, 공개 LS 유지, 선배포·E·위험 수용 보류**.

- Chromium 격리 장애·SW 55/55, 네이티브 race 8/8, compat 29/30(L1 관리자 정책 차단). D′ G 단독 변경은 접수한 ID만 완료, 이후 쓰기 0. D2 기본 표본 시간 기준 충족, 절대 기록 비용 미결.
- 전환·첫 입력 정산 뒤 SIGKILL에서 G·marker 동반 소실: 기존 진단 6/7, 지연 측정 0~35초 11/12·75~150초 0/6, DB 25/25 생존. DB만 남으면 `startup-evidence` 보류이고 복구 파일 받기 외 재개 경로 없음(코드 확인). 이후 시험용 DB만 따로 삭제하자 옛 LS로 시작. 현행 LS 대조군은 별개로 입력 손실(0~40초 1/9 생존, 75초 3/3). 원인(Chromium LS 지연 커밋)은 추정, Linux headless Chromium 측정만. 손상 JSON은 IDB 일반 백업에 unreadable 한 행 추가. 조율자 검토 PASS(보고서 PR 병합 `01dd703`). 실배포 대상은 미결이며 트랙은 동결했다.

## SAVE-01D4-R3 · 격리 검증

[#160 병합](https://github.com/armydoyun/sudoku/pull/160) `259f7ed` · #159 병합 5675580 기준. [R0 §4](../SAVE_01D4_RESIDUAL_RISK_PLAN.md#4-r3--구버전-공존과-배포-철회) 참조. 승인 범위는 격리 검증까지. 공개 선배포·E·D4-5·최종 위험 수용 제외.

- CP1 ed3017c · file:// 신규 전환 제외, G 단독 보류 판정. CP2 5c5de58 · 임시 origin OFF → ON → 호환 OFF, 실제 worker와 캐시, LS 한도에서 G 전 중지와 marker 실패 분리.
- CP3 · 기존 cc748223 탭을 격리 ON과 함께 열기, 설치·대기·정리 실패 및 구 controller 검증. 실제 Pages는 LS 유지. 비협력 탭·구 캐시·파일 회수는 보장하지 않는다.

- CP4 · [원자료](../evidence/save-01d4/r3.txt)와 §4 결과. 격리 SW 9/9, 변이 4종 검출. 구버전 비협력 쓰기는 여전히 가능하며 공개 전환 보류. 최종 HEAD 검사와 브라우저별 수는 PR #160에 기록한다.

## SAVE-01D4-R2 · [R10 전환 증거 G](../SAVE_01D4_RESIDUAL_RISK_PLAN.md#3-r2--r10과-전환-중단)

기준 main 33709a2 (#158 R1 병합). 소유자 2026-12-23 09:11 KST 다섯 정책 격리 승인 중 R2(및 D′ 제한 유지)만 진행. 공개 LS 유지, R3·D4-5·E·최종 위험 수용 미승인.

- 기준본 재현: 33709a2 `deploy-d4`에서 전환 → rev 3 → DB·marker 외부 삭제 → 다음 시작 legacy, 세 칸 유실·경고 없음(`r10` 진단 줄).
- CP R2-1 예약 LS 키 `sudoku.saveTransition`(G, `{format:1, epoch}`). `migrateSave`가 배타 lock·원본 대조 아래 **DB 생성 직전** G 부재 확인 → 기록 → 재독, 원본·marker 재확인. 검증 재개방 뒤·marker 기록 뒤에도 G·원본 대조. 실패 단계 `guard`는 초기화 전으로 분류해 새 시작 관측에 맡긴다(G가 남으면 hold). `inspectSaveStartup`은 marker·G·DB 모두 확정 부재만 legacy 후보, G·marker·head epoch 일치만 IDB 후보. `startSave` 재검증(D′ 복귀 포함)에 G 포함 → `transition-changed`. 구 D4 DB+marker에 G 없음은 hold(소급 기록 0). marker·schema·intent 형식 불변. 공개 산출물에 G 문자열 0 검사.
- 표적: R10 G 생존 hold(첫 화면 프레임 0·쓰기 0·DB 재생성 0) / 대조군 DB·marker·G 모두 삭제 시 legacy 조용히 시작(탐지 한계 유지).
- CP R2-2 복구 파일 version 2에 `transition`(G 원문·두 LS 표본 재확인·`transition-denied/partial/changed/absent/format`·epoch 대조) 추가. version 1 파일은 그대로 판독하되 R1 정리·재개는 G가 read인 파일만(새로 발급한 v2와 바이트 동일해야 하므로 v1로 우회 불가). R1 `localMatches`·`disk`·새 탭 fingerprint에 G 원문 포함, G 거부는 불일치. D′는 `startSave` 재검증의 `transition-changed`가 `AUTHORITY_CHANGED`로 새 쓰기 차단(접수된 head 트랜잭션은 기존 계약대로 완료될 수 있음). 전환 화면은 G 기록 단계에서 멈춘 경우 "다른 저장 자료"라 하지 않는다.
- CP R2-3 실제 D4 진입 행렬(부분·쌍별 삭제, 다른 epoch, 손상, 읽기 거부, 원본 변경, G 기록/재독 실패 4종, R1 승인 뒤·정리 중·재개 digest 중 G 변경)과 대조군(모든 전환 증거·origin 전체 소실). 변이 4종(G 검사 생략·marker 뒤 G 기록·거부를 부재로·R1 G 대조 제거) 모두 검출, 원복 후 통과. 공개 산출물 G·IDB 문자열 0, main 대비 차이는 공용 안내 문구 한 항목. [결과](../SAVE_01D4_RESIDUAL_RISK_PLAN.md#r2-격리-구현-결과-save-01d4-r2-draft-pr-159) · [변이·해시](../evidence/save-01d4/r2-mutations.txt). 전체 CI는 PR #159 본문.
- 기존 시험 기대 변경(완화 아님): 초기화 중단(M1~M4·취소·탭 종료·초기화 중 quota)의 다음 시작 legacy → **hold**(G가 남아 R10과 구분 불가, 승인된 계약). 전환 뒤 LS 비교는 marker와 같은 epoch의 G 한 키 추가를 명시 단언. `recovery-d1.seed`는 완료 전환을 모델링하므로 G 포함(구 D4는 `guard:false`).

## SAVE-01D4-R1 · [증거 한도와 재개](../SAVE_01D4_RESIDUAL_RISK_PLAN.md#2-r1--증거-한도에서-진행-보존과-재개)

기준 main bd6d1aa (#157). 소유자 2026-12-23 09:11 KST 다섯 정책 격리 승인 중 R1만 진행. 공개 LS 유지, E·최종 위험 수용 미승인.

- CP1 정산 트랜잭션 내부에서 전체 head·source·키/값·대상·직전 조건 대조. 작성자 discard가 타 탭 취소 기록까지 지우던 경로에서 revoked 제외. 기존 두 인자 엔진 계약 유지.
- CP2 복구 JSON 원문·모든 관측값 대조, 재조회와 두 번 확정 화면. 정산 승인 뒤 기존 세션의 일반 쓰기를 정지. 새 탭은 주소 조각의 비교용 해시와 새 관측을 대조한다. LS·문서와 IDB는 원자화할 수 없고 응답 유실·사후 변경 시 재실행하지 않는다.
- CP3 D4 시작 인계에서만 정리 화면 연결, 새 문서 시작 시 비교 실패는 hold. 이어서 하기·설정 한도 문구와 공개 모듈 차단 시험 강화. 디자인·모듈·저장 문구 표적 unit 69 통과(차단 목록 확장 전).
- CP4 기존 save-d4-faults 그룹에 제품 실패 행렬 추가. Chromium 표적에서 255→256 및 양쪽 선행 순서, 한 건 삭제→255, 미저장 7/저장 0, 다른 키·head·source 변조 거절 확인. 원문 대조는 별도 연결의 getAllKeys/getAll과 전체 LS로 한다.
- CP5 메모리 캡처 3종·marker 공백·commit 후 legacy 변경·새 문서 재포화 주입 통과. D4에서만 버튼을 만들고 공개 산출물 금지 문자열을 검사한다. 원문이 같은 길이인 다른 파일도 거절. 확인 영역 360px 가로 넘침 없음. 재개는 opener 없는 새 탭에서 저장본만 사용하며 Web Crypto 미지원·팝업 차단 시 원 탭 유지. fragment의 비교값은 인증·일회용 권한이 아니며 시작 대조 후 제거한다.
- CP6 [변이 4종·실패 기록·빌드 해시](../evidence/save-01d4/r1-mutations.txt). 파일 대조 제거 변이 첫 미검출 후 생성 시각 단독 변경 단언으로 검출. 취소 응답 전달 전 실제 탭 종료 뒤 새 문서가 취소 기록을 재조회했고 자동 쓰기 0. 표적 시험과 전체 CI는 구분하며 최종 결과는 [#158](https://github.com/armydoyun/sudoku/pull/158)에서 확인한다. test:compat·D4-5·비 Chromium 검증은 이번 범위 밖이다.
- 독립 검토 보완 1 · 새 탭에서 첫 IDB 관측 후 Web Crypto 결과 전달을 시험 코드로 보류한다. 별도 연결의 head 변경·증거 교체·재포화 및 주소 변경·수명 취소 각각의 첫 화면과 쓰기를 검사한다. b27b164 제품 재현 전.
- 독립 검토 보완 2 · afe2628 전체 CI에서 head·증거 교체·재포화가 menu로 진입(앞 둘은 IDB 쓰기)한 결함 재현. 원인은 시작 대조가 IDB 관측 뒤 digest 대기만 하고 다시 읽지 않은 것. digest 뒤 마지막 await로 IDB·marker·legacy를 다시 읽어 해시한 관측과 정확히 같고 한도 미만이며 store.display·주소·LS와 일치할 때만 조립하고, 아니면 조립 전 hold(쓰기·생성·fallback 0). 판정 전 pagehide는 재관측이 거절돼도 기존 계약대로 cancelled. 재관측 뒤 조립까지의 간격과 IDB·LS·화면 비원자성은 남고 기존 쓰기 guard가 막는다. 결과는 #158 본문.

## 직전 SAVE 작업 · D4-4B

| 항목 | 값 |
|---|---|
| Task | SAVE-01D4 D4-4B — 환경 호환성·배포 안전성 검증 |
| 기준 main | `29dc04c64038829c89a87665e49ae3d5ab91bb66` · PR #153(D4-4A) 병합 · main CI 성공 |
| 브랜치 / PR | `claude/trusting-maxwell-swr94o`(세션 push 제한 브랜치, 권장 `feature/save-01d4-4b-compatibility` 대신) · [PR #154](https://github.com/armydoyun/sudoku/pull/154) · [최종 검사](https://github.com/armydoyun/sudoku/actions/runs/51031724074) `c948d7a` PASS → `4eb5d05` 병합 |
| 상태 | **시험·기록 및 병합 완료.** 제품 코드 변경 0(안전성 불변식 위반 재현 0). 새 시험 29개(`tests/compat/`: 버전 8 · 엔진 14×3 엔진 · 제한 7), 독립 명령 `npm run test:compat` — [설계 §15](../SAVE_01D4_DESIGN.md) |
| P0 구버전·롤백 | 구 `cc748223` 실제 빌드(공개 `39e8abe9…`, 489,747 B). 협력 D4 탭은 전환 거절 PASS. **비협력 구버전 탭은 전환을 막지 못함**(CONDITIONAL): 이후 쓰기 → 다음 시작 `late-legacy` hold, 두 출처 보존·병합 0. 롤백: legacy 프로필 PASS, IDB 프로필 CONDITIONAL(구버전은 IDB를 못 읽음, 두면 hold, 역마이그레이션·삭제 0) |
| 서비스 워커 | 공개 Pages 정상 갱신·오프라인 PASS. 갱신 실패 시 옛 캐시가 오프라인을 맡고 고아 부분 캐시가 남음. D4+서비스 워커 격리 시험대: 옛 캐시의 구 공개본이 IDB 프로필에서 열려 LS에 씀 → D4 hold(CONDITIONAL, 정책 필요) |
| P1 엔진 | Chromium 159 14/14 · Firefox 136 14/14(BFCache 복귀 간헐 — E9 CONDITIONAL) · WebKitGTK 2.52.6 14/14(Safari 아님, 버전 0 DB 잔여 — 분류 영향 없음). Playwright Firefox·WebKit은 내려받기 차단으로 NOT TESTED |
| P2 | file:// · 비보안 HTTP(D4 `lock-unavailable` 안전 정지) · 모바일 에뮬레이션·회전 · 실제 LS 한도 · 사이트 데이터 차단 · 연습 칸 완료 경쟁 · 튜토리얼 저장·완료 경쟁 — 7/7 |
| headed | Chromium 159 headed(Xvfb) 네이티브 14/14 · P2 7/7 |
| NOT TESTED | 별도 hostname HTTPS Pages · 실제 Safari·모바일·태블릿 · 설치한 PWA · 실제 시크릿 모드 · Firefox·WebKitGTK의 D′ 경합 · 실제 IDB/디스크 quota · `beforeunload` 대화상자 · Playwright Firefox·WebKit |
| 검토 후속 | 독립 검토 CONDITIONAL(검토 HEAD `f1ef90d`) 후속: E2·E5·E9·B2b·B3b·L3·L6a 판정 조건 강화(시험만, 제품 코드 변경 0), 변이 11개 모두 거부, WebKitGTK E9b 재검증 경계 판정 보정 — [설계 §15.7](../SAVE_01D4_DESIGN.md). `save-recovery-file.test.mjs:580` 간헐 실패 1회(`dad91ff` CI)는 **원인 미확정**, 시험 그대로 |
| 검증 | 필수 검사(lint·tsc·prettier·unit·browser·빌드 3종)와 호환성 시험(`npm run test:compat`, CI 밖)을 나눠 §15.6·§15.7에 적는다(시험 코드 HEAD는 PR 본문) |
| 다음 | R0에서 검토할 §15.4 결정 1~5(비협력 구버전 탭, 롤백 금지 여부, 서비스 워커 갱신 정책, Firefox 재확인). D4-5·E는 별도 승인 전 시작하지 않는다 |
| 범위 밖 | 공개 저장 권위 활성화 · CP-f 복구 기능 · R10·D′ 프로토콜 · marker/schema/intent 형식 · 자동 만료·증거 삭제·한도 확대 |

## 직전 작업 · SAVE-01D4 D4-4A (병합 완료, PR #153)

| 항목 | 값 |
|---|---|
| 결과 | 실제 제품 저장 경쟁·초기화 실패 안전성. 제품 코드 변경 0, 새 시험 66개, 보완 §14.10(판정 조건 강화·변이 F1·F2′·F3·B1·B2). 검증 HEAD `a316bf7`(unit 673, browser 520). CP-f pending 누적 정책·R10·D′ 수용은 조율자 결정 대기 — [설계 §14](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-3A (병합 완료, PR #152)

| 항목 | 값 |
|---|---|
| 결과 | P1-10 legacy capture `revoke()` try/finally로 lease 반납 보장 · P2-7 BFCache 미복귀 실패 처리·`assertNativeTrip` · P2-8 operation ID 대조·계속/새 트랜잭션 구분 · D′ 성격 정정. 검증 HEAD `da133f6`(unit 673, browser 454, 네이티브 38) — [설계 §13.8](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-3 (병합 완료, PR #152)

| 항목 | 값 |
|---|---|
| 결과 | 반납한 legacy 문서의 lock signal(`weblocks-contention` 탈락 수정) · `revoke()`/`revoked`(Q5) · IDB capture 재검증이 네이티브에서 필수임을 확인 · P2-6 행렬 · CP-f. 검증 HEAD `c8b58b1`(unit 673, browser 445) — [설계 §13](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-1/2B (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | 조립 실패 보류(`assembly`)의 다시 열기는 D3-R3 확인 흐름. 진행은 근거대로 읽는다(`reopenRisk` + 진행 중 작업, 세션 전이면 받은 작업, 읽지 못하면 위험). 물린 창: `retire()` 뒤 자동 표시와 늦은 직접 `open()`은 아무것도 하지 않는다(이미 열린 창을 닫거나 창 안 버튼을 막지는 않는다 — 그 경로가 산출물에 없어 뺐다, [§12.8](../SAVE_01D4_DESIGN.md) 4). 만들다 예외가 난 창은 스스로 `retire()`. 변이 1/2B 8/8. 검증 HEAD `cd9cb68`(unit 672, browser 416) |

## 직전 작업 · SAVE-01D4 D4-1/2A (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | P1-8: 조립 실패 시 옛 창 물리기(retire + 요소 교체) → `session.leave()`·legacy lease 반납(IDB 연결은 닫지 않음) → 보류 원인 `assembly`·화면 고정·링크/뒤로 가기 차단. P2-6 조사(§12.7). 장애 주입 5개, 변이 8/8. 검증 HEAD `cb37d39`(unit 669, browser 411) — [설계 §12.6](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-1 + D4-2 (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | 인계 모듈 + main.js 동적 import(후보 D) · 비공개 `build:d4` · 시작 제한 10초(승인) · 읽기 전용 hold · 실제 전환. 최종 CI(unit 668, browser 406) 성공(`f5eea3b`). [설계 §12](../SAVE_01D4_DESIGN.md) · [원자료](../evidence/save-01d4/README.md) |
| 계측 | lease 대기 중앙 1.3 ms(최대 4.4, 부하 아래 최대 24.3) · 판정 중앙 33.9 ms · 판정 전 쓰기 0 · IDB 시작 prepare 1·noop 1·head put 0 |

## 직전 작업 · SAVE-01D4 D4-0 (병합 완료, PR #150)

| 항목 | 값 |
|---|---|
| Task | SAVE-01D4 D4-0 — 실제 제품 시작 구조 및 저장 계약 조사 |
| 확정 정책 | Q1 인계 모듈 + `main.js` 동적 import · Q2 비공개 build에 실제 전환 UI · Q3 localhost + 별도 hostname · Q4 lease 대기 10초 → hold · Q5 BFCache 복귀 legacy는 다시 열기 · Q6 시작 intent 쓰기 계측만 · Q7 새 entry를 필수 진입점에 · Q8 M1~M5는 D4-4 |
| 보고서 | [SAVE_01D4_D0_INVENTORY.md](../SAVE_01D4_D0_INVENTORY.md) §13 · 설계 [SAVE_01D4_DESIGN.md](../SAVE_01D4_DESIGN.md) §11 |

## 직전 작업 · SAVE-01D2 (병합 완료, PR #147)

| 항목      | 값                                                                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D2 — 제품 저장 비용 독립 측정 및 적합성 판정                                                                                                                                                                                          |
| 기준 main | `8d5bd8ca0e0ba183439bdc6371ae2f5b199dc7d2` · PR #146 병합 · [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49039380932) 성공                                                                                  |
| 상태      | D2-R0~R6 독립 측정 및 판정 기록. 기본 Chromium 2·60·400개 잠정 시간 기준 PASS. 400개 단일 입력 732,081 B와 v3·긴 이력 1,578,937 B 관측. [권장안 3 및 검증 범위](../SAVE_01D2_RESULT.md) · [재실행과 원자료](../evidence/save-01d2/README.md) |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지.                                                                 |

## 직전 작업 · SAVE-01D1

| 항목      | 값                                                                                                                                                                                                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D1 — 출처별 복구 데이터 조립 및 파일 내보내기                                                                                                                                                                                                                                                                              |
| 기준 main | `de6b3f160bebaae8327e0f0dfa8abd6c7c81d178` (PR #145 병합, [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49033464137) 성공)                                                                                                                                                                        |
| 상태      | [PR #146](https://github.com/armydoyun/sudoku/pull/146)의 조율자 CONDITIONAL 후속. 검토 HEAD `74c5c4c`에서 정상 Game의 긴 이력이 `invalid/non-json`으로 분류되는 문제를 재현하고 메모리의 크기 한도와 구조 손상을 구분했다. 실제 다운로드를 포함한 표적 15개 통과 및 두 배포본 바이트 동등성 확인. [결과](../SAVE_01D1_RESULT.md) |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지.                                                                                                                                                      |

## 직전 작업 · SAVE-01D0

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D0 — 신규 저장 시스템 제품 적용 및 활성화 설계                                                                                                                        |
| 기준 main | `121a1fded7e536f353752da9e42a8dfa4f689060` (PR #144 병합, [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49031319384) 성공)                   |
| 상태      | [활성화 설계](../SAVE_01_ACTIVATION_BLUEPRINT.md) 작성 완료. 조율자 독립 검토 및 지원 환경·비용·복구·활성화 정책 승인 대기                                                   |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

## 직전 작업 · SAVE-01C1

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01C1 — BFCache 복귀 시 권위 재검증 전 쓰기 차단                                                                                                                         |
| 기준 main | `7e718805c611bfb832decb5ba473e0c74dc7c9ae` (PR #143 병합, 원격 main 및 [전체 CI](https://github.com/armydoyun/sudoku/actions/runs/48979531815) 성공)                         |
| 상태      | C4 P1 수정 후 네이티브 BFCache에서 다른 탭 원문·revision 2 보존. 표적 45/45, 변이 4/4 검출, 배포 바이트 동일. 병합 CONDITIONAL, 활성화 FAIL                                  |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

[검증 계획과 결과](../SAVE_01_RESULT.md)

## 직전 작업 기준

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01B2B3 — 호환성·성능·통합 검증 ([설계](../SAVE_01B2_BLUEPRINT.md) §4.4)                                                                                                 |
| 기준 main | `d54393ba28e7e4f13d0c9897cf3c78dbf05781cd` (PR #142 병합, 원격 main 확인)                                                                                                    |
| 상태      | 조율자 CONDITIONAL 후속 구현·표적 회귀 11개 및 Chromium 네이티브 BFCache 표본 확인. 검토 기준은 `15daf335325a6c6702dfbc83703acd719ccd7680`                                   |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

## 조율자 독립 검토 후속

- P1-1: focus·visible visibilitychange·storage에서 IDB head를 읽고, persisted pageshow에서는 전환 원본과 marker까지 재확인한다. Chromium의 실제 탭 focus와 storage 통지, 합성 visibilitychange·pageshow 및 장애 주입을 제품 시작 경로에서 검증한다. 메뉴의 이전 Game 참조와 실제 플레이를 구분하고, 미저장 판의 원문 기준을 보존한다.
- P1-2: 정산된 IDB 연습 판을 슬롯별로 기억한다. 교체가 정산되면 이전 Game의 늦은 저장을 막고, 같은 객체의 명시적 재개는 허용한다. 이전 판의 정상 저장과 실패한 대기 작업 두 경우에서 교체 판의 원문·revision 보존을 검사한다.
- 후속 재현·수정·시험 및 SAVE-01C의 남은 검증은 [결과 문서](../SAVE_01B2B3_RESULT.md#조율자-독립-검토-후속--conditional)에 기록했다.

## B2B3 체크포인트

- B2B1의 재현 기록에 따라 취소 신호를 기존 쓰기 가드와 상태 통지에 연결한다. 권한 폐기는 잠금 해제보다 먼저 적용된다. 일반 제품은 협력 lease를 사용하지 않는다.
- [Draft PR #143](https://github.com/armydoyun/sudoku/pull/143) 생성 뒤 Chromium 표적 시험 2개 통과. 전환을 마친 일반 Game의 늦은 저장이 원격 head를 덮어쓰는 결함을 재현하고, IDB 현재 칸에서 교체된 Game을 명시적으로 다시 열기 전까지 쓰기에서 제외했다.

- R0/R1 환경 기준과 R2 실제 탐색 기록 추가. Chromium HTTP(S)·두 PWA 경로의 저장 성공, 비보안 HTTP의 협력 시작 보류, Firefox/WebKit 설치와 `file://` 환경 제약 확인. 브라우저 자체 탐색에서 협력 LS·IDB의 실제 BFCache 복귀를 관측했고 복귀한 LS의 이전 lease 쓰기 거절을 확인했다. [BFCache 원자료](../evidence/save-01b2b3/bfcache.json)
- [결과](../SAVE_01B2B3_RESULT.md) · [환경 원자료](../evidence/save-01b2b3/compat.json)

## B2B3 장애·증거·성능 체크포인트

- R3/R5의 Chromium 네이티브 blocked/versionchange, 제한된 quota, 기본 256개 증거 한도 확인. 자연 quota 초과는 자원 상한 안에서 관측되지 않았다.
- [결과](../SAVE_01B2B3_RESULT.md) · [원자료](../evidence/save-01b2b3/faults.json). R4 제품 비용의 [표본과 트랜잭션 원자료](../evidence/save-01b2b3/product-bench.json) 및 R6 상태별 동작 정책을 기록했다.
- 로컬 lint·typecheck·format:check·unit(616개)·build·build:pages 통과. [브라우저·CI 확인](https://github.com/armydoyun/sudoku/pull/143/checks) · [SAVE-01C 인수인계와 사용자 승인](../SAVE_01B2B3_RESULT.md#사용자-승인-항목과-save-01c-인수인계)

## 이전 기록 · B2B2 후속 보완 (Antigravity 인수인계, 조율자 CONDITIONAL)

- 인수인계: PR #142 head = `armydoyun/sudoku:claude/confident-tesla-d5wmtw`(명시된 저장소·브랜치와 일치), 원격 HEAD `03e065f`가 마지막 확인 HEAD와 같았고 작업 트리는 깨끗했다(미커밋·미푸시 변경 없음).
- 환경 제약: 이 환경은 npm 레지스트리에 닿지 않아 `npm ci`가 실패했다(`EAI_AGAIN`). `eslint`·`tsc`·pinned `prettier`·`esbuild`는 로컬에서 실행하지 못한다. 브라우저 시험은 Python 패키지가 가진 playwright-core 1.65.1(저장소 고정 1.63.0과 다름)과 시스템 Chrome으로 돌렸다. lint·typecheck·build와 최종 판정은 CI에 의존한다.
- 체크포인트 2: P1-1~P2-2 구현·시험·변이 5종 검출 완료, 결과는 [결과 §9](../SAVE_01B2B2_RESULT.md). 저장 관련 브라우저 시험 전부 통과. lint·typecheck·build·esbuild/typescript 단위 시험은 로컬 불가(미검증) — CI 확인 대기. 남은 일: 최종 HEAD CI 성공 확인 → PR 제목·본문 갱신 → Draft 해제(자동 병합 금지).
- 최종 보완(조율자 후속, 1a470c3 이후): P1-3A(settle이 읽은 pending을 소비만 하도록 `prepared=true`)와 P1-2A(receipt fallback 작성자 검증) 구현, 새 시험 4개·변이 M11/M12 검출. 결과 [§10](../SAVE_01B2B2_RESULT.md). 남은 일: 최종 HEAD CI 확인 → PR 본문 갱신. 자동 병합·B2B3 금지.
- 단언 변경(완화 아님, 계약 명시): `confirm`은 작성자(tab)가 맞아야 한다. 기존 시험 3곳이 다른 tab의 새 연결로 confirm하던 부분을 같은 작성자의 새 연결로 바꾸고, 다른 문서가 confirm하면 `evidence-owner`로 거절하는 단언으로 바꿨다.

## B2B2 선택 요약

- 후보 C(IDB 내부)에서 **같은 `save` 저장소의 작업별 최소 레코드 `intent:<id>`**를 선택한다. 스키마·DB 버전 변경이 없고 head를 복제하지 않는다.
- 쓰기 전에 `pending`을 먼저 커밋하고, 계획·guard·head put은 같은 트랜잭션에서 레코드를 `committed`(또는 head 불변의 `noop`)로 바꾼다. 레코드가 `pending`일 때만 커밋할 수 있으므로 폐기(`revoked`)와 늦은 커밋은 IDB 트랜잭션 순서로 원자적으로 갈린다.
- 재시작 보고(`inspectIntents`)와 명시적 `resolveIntent`(revoke/acknowledge)는 자동 호출·UI가 없다. 복구 내보내기 입력(`memoryRecovery`·`snapshotRecovery`)은 IDB·전환 원본·메모리를 병합하지 않고 나란히 둔다.
- 비교·변이·한계·B2B3 인수인계와 승인 항목은 [SAVE-01B2B2 결과](../SAVE_01B2B2_RESULT.md).

## 이전 작업(B2B1) 기록

## B0 호출 경계

- `main.js`는 localStorage store를 만든 직후 동기 `previewRecovery`를 호출한다. 이 메서드는 메모리 projection만 바꾼다. 저널이 있으면 `keepAsync`와 `transaction`으로 복구를 예약한 뒤 session을 조립한다.
- `store.js`의 `transaction`은 `sudoku.storage`에서 복구·계획·commit을 동기적으로 실행한다. 기존 제품에는 잠금 거절 시 무잠금 재실행이 있다. 공개 동기 commit/recover/quarantine과 즉시 protect도 쓰기 경계다. retry와 pagehide는 같은 API에 뒤늦게 도착할 수 있으며 session.leave는 재열기 시 게임 저장을 막는다.
- `storage.js` 직접 쓰기 중 glossary의 `techniqueTier`는 독립 선호값이다. `backup.js`의 v1/v2 키 범위에는 저널·revision·legacy가 빠지고 JSON 원문의 표현 차이도 유지되지 않는다. 가져오기는 store transaction을 쓴다.
- `save-authority.js`는 신규 DB 생성 중단과 기존 DB의 head 소실을 현재 missing-head로 접는다. `save-head.js` 검증·IDB readonly 완료·`idb-store.js`의 held/recovery와 session 정산은 시작 경계에서도 유지한다.
- B1 전파 모델에서 Web Lock이 풀린 뒤에도 다른 탭에 아무 값도 도착하지 않거나 revision만 도착할 수 있었다. marker, revision, 잠금만으로 최신 localStorage 원문을 증명할 수 없다. [기준선](../SAVE_01_BASELINE.md) · [#140 결과](../SAVE_01B2A_RESULT.md)

B2B2는 영속 작업 증거와 재시작 복구, B2B3는 호환성·성능·통합 검증을 맡는다. main CI는 Pages 자동 배포를 실행하므로 일반 제품 경로의 사용자 저장 권위 활성화는 별도 승인 대상이다. AICO-08B 등 다른 작업의 인수인계는 [로드맵](ROADMAP.md)을 따른다.

## B1 생성 없는 탐색

- 고정 DB의 신규 upgrade를 중단하고 open 요청의 AbortError를 확인한 경우만 부재다. 기존 head 소실, 구조·형식·manifest 이상, 권한·blocked·버전·시간 초과는 각각 보류 증거다.
- 시작 선택표는 marker의 부재·거부·형식 오류·정상 epoch를 구분한다. 정상 head와 marker epoch가 일치할 때만 IDB 후보, 둘 다 부재일 때만 legacy 후보다. 두 저장소 삭제와 신규 설치는 구별할 수 없다.
- Chromium의 충돌·삭제·오류 행렬과 생성 없는 탐색, typecheck 통과. 실제 legacy 쓰기 권한은 B2에서 결정한다.

## B2 협력 탭 전환 경계

- A의 기존 lock 안 marker 재확인은 B1 전파 모델의 stale view에서 쓰기를 허용했다. IDB 재확인은 비동기 transaction에 넣을 수 있지만 직접 commit/recover/quarantine까지 같은 방법으로 보호하려면 동기 계약 변경이 필요하다.
- B의 공유 세션 lease를 선택했다. migration은 같은 이름의 배타 mode, legacy transaction은 별도의 기존 `sudoku.storage`로 직렬화한다. 권한을 먼저 폐기한 뒤 lease를 풀고 대기 작업을 실행 시점에 다시 막는다. 협력 store에서는 잠금 거절의 무잠금 경로를 막았다.
- startup 경쟁, 지연된 저장·retry·동기 쓰기, stale marker, 두 공유 lease의 독립 transaction, 잠금 거절·미지원·취소 및 문서 종료를 Chromium에서 확인했다. B1 전파 모델 포함 단위 13개 통과.

## B3 명시적 migration 및 원본 보호

- 사용자 확인과 별도 exact raw 사본을 입력으로 요구한다. 배타 lease에서 시작 증거를 재확인하고 전체 원문과 키 목록을 대조한다. 복구는 사본에서 기존 저널 함수로 실행하며 revision만 앞선 저널과 게임 범위 밖 쓰기는 보류한다.
- 새 epoch의 head와 복구 전 원문을 같은 IndexedDB versionchange에 쓴다. 새 연결에서 두 레코드를 읽어 전부 비교하고, 현재 localStorage 원문과 marker까지 다시 확인한 뒤 marker를 쓴다. 게임 원문은 수정하거나 삭제하지 않는다.
- Chromium 표적 11개 및 typecheck 통과. 실제 초기화 abort, quota 주입, 취소, 재조회 실패, marker 실패 후 보류, 두 탭 migration과 다른 epoch 초기화, 공백·null·손상·내부 키 보존과 타 게임·독립 선호값 비간섭을 확인했다.

## B4 제품 시작 경로와 표적 검증

- 소스 시험에서만 main의 store 생성 블록을 치환했다. 실제 제품 UI에서 명시적 전환, Web Locks 접근 거절 상태의 IDB 게임 저장·내보내기, pagehide의 협력 쓰기 권한 폐기와 일반 진입의 IDB open 0회를 확인했다.
- D의 읽기 전용 사본을 확인했다. revision이 그대로여도 정확한 원문과 키가 다르면 이력을 분리하며, 아직 전파되지 않은 변경은 확인할 수 없음을 테스트에 남겼다.
- 전환 쓰기 경계 제거·missing-head 오분류·marker 실패 후 fallback의 세 변이를 모두 검출했다. 결과와 한계는 [SAVE-01B2B1 결과](../SAVE_01B2B1_RESULT.md)에 기록했다.
- [PR #141](https://github.com/armydoyun/sudoku/pull/141)의 최종 HEAD 검사 성공 후 Draft를 풀고 조율자 독립 검토를 기다린다.

## 조율자 검토 후속 (b2364b7, CONDITIONAL)

- P1: D 보류의 IDB 사본을 정상 head 검증과 분리했다. `readRecovery`(생성·변경 없음)가 head와 `migration-source`를 한 readonly 스냅숏으로 읽고 `save-entry.js`가 각각 독립 판정한다. marker·epoch가 모두 일치할 때만 `idb.head`/`idb.original`을 채우고, 아니면 `idb.recovery` 증거와 `mismatch`로 분리한다. 표적 13개(`tests/browser/save-recovery.test.mjs`)는 수정 전 전부 실패한다.
- P2: 공유 lease 폐기 뒤 `store.status`가 다음 쓰기 전까지 `clean`으로 남음을 확인했고 B2B3 인수인계로만 기록했다. 결과·한계는 [SAVE-01B2B1 결과](../SAVE_01B2B1_RESULT.md).
