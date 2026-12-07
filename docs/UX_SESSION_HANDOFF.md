# Sudoku UX 세션 인수인계

[설계서](./UX_IMPLEMENTATION_BLUEPRINT.md)(원문 변경 금지, SHA-256 `257b3091…6f9a`)와 [세션 계획](./UX_SESSION_PLAN.md)을 따르는 세션별 기록이다. 최신 요약을 위에 두고, 세션 기록은 아래에 시간 역순으로 쌓는다. 설계와 다른 판단은 "설계 변경 권고(DC)"로 따로 적고 원문은 고치지 않는다.

## 현재 요약 (S02 종료 시점)

| 항목 | 값 |
|---|---|
| 기준 HEAD | S02 시작 `97d1f99`(main, PR #87 머지). 결과는 브랜치 `claude/blissful-hamilton-w2tglk`, [PR #88](https://github.com/armydoyun/sudoku/pull/88) — 아직 main에 없다 |
| 마지막 세션 | S02 후보·힌트·Undo·저장 계약 구현 — **IMPLEMENTED / REVIEW_REQUIRED** |
| 다음 세션 | **S03** 후보 시스템 독립 검증 및 수정. S03이 PASS를 내기 전에는 S04로 넘어가지 않는다 |
| 검사 | eslint·tsc·prettier 0건, 단위 287/287(N01~N25 포함), 브라우저 98/98, 빌드 375.9 KB. CI 결과는 PR #88 |
| 새 테스트 자산 | `tests/unit/candidates.test.mjs`(N01~N25), `tests/fixtures/storage-v4.json`(저장 v4·백업 v2·연습 v3 fixture) |
| 열린 P0 | 2-5 두 탭 진행 유실, 2-4 저장 실패 무경고(S04), 7-4 튜토리얼이 랜덤 연습 판을 엶(S05/S09). 5-5 오답 지우기 Undo 분할은 S02에서 고쳤다(N18) |
| 오너 확인 권장 | DC-01 ④(업데이트 전 탭·예전 단일 HTML이 v4 판을 못 읽음)와 S02-R1(읽지 못한 판이 든 백업은 다시 가져오지 못함). 릴리스 설명 문안은 S02 기록의 "릴리스 설명에 적을 동작 변화" |

---

## S02 — 후보·힌트·Undo·저장 계약 구현

```text
SESSION: S02 / 모델·effort는 저장소 문서에 적지 않는다(세션 계획 표의 S02 권장값으로 시작, 세션 중 변경 없음)
STATUS: IMPLEMENTED — REVIEW_REQUIRED(S03 독립 검증 대상)
BASE_HEAD / RESULT_HEAD / BRANCH / 미커밋 변경:
  BASE_HEAD 97d1f99 · RESULT_HEAD 이 기록을 담은 커밋(브랜치 끝) · BRANCH claude/blissful-hamilton-w2tglk · PR #88 · 미커밋 없음
범위 및 항목 ID: UX-01 — 2-1, 2-2, 5-5, §1 전체. S01 인계의 DC-01 ①~③, DC-02~DC-07, §11 기본안
완료 / 보류 / 미완료:
  완료 — 후보 상태(notes·noteDefined)와 투영(legal·displayed·logical), 숫자 넣기·바꾸기·지우기, 자동 후보·자동 정리,
         메모 토글(단일·다중·명시적 빼기), 채우기·다시 계산·메모 해제, 힌트 입력·적용(Worker 포함)·stale 검사,
         오답 일괄 지우기의 원자성(5-5), Undo/Redo, 체크포인트, 해법 연습 시작 후보·재시작·판정,
         저장 v4와 v3 변환, 백업 v2(v1 읽기), DC-01 완화책 ①~③, 화면·인쇄·힌트 그림 소비자 전환, 설정·도구 안내와 문서
  보류(다른 세션 몫) — 다중 선택 메모의 3상태 시각 표현과 넣기·빼기 버튼(S07), 저장 충돌·저장 실패 경고(UX-02, S04),
         attemptId 발급과 완료 멱등성(S04), 복원 시 조용한 정리(DC-08, S04), 읽기 실패 분류(S04)
  미완료 — 실제 기기·모바일 Safari·화면 읽기·file:// 실행(이 환경에서 불가). 늦은 Worker 응답의 브라우저 테스트 없음(아래)
실제 적용한 계약, 이전 설계 대비 변경(근거·승인 여부): 아래 "채택한 계약"과 "구현 판단"
수정 파일 및 관련 테스트 위치: 아래 "수정 파일"
실행 검사: 아래 "검사 결과"
브라우저/기기: Playwright Chromium 에뮬레이션만(빌드된 deploy/index.html을 로컬 HTTP로, 데스크톱·터치 휴대폰). 실제 기기·Safari·스크린 리더 미검증
P0/P1 결함, 데이터 위험, 정책 결정 필요 사항: 아래 "위험과 남은 일"
다음 세션과 진입 조건: 아래
```

### 채택한 계약

설계서 §1과 §11 기본안을 그대로 따랐다. 상세는 `js/core/game.js` 머리 주석과 `tests/unit/candidates.test.mjs`(N01~N25)에 있다.

- **상태.** `notes[81]`는 사용자의 메모 의도다. `noteDefined[81]`는 1이면 직접 정한 칸, 0이면 아직 메모하지 않은 칸이다. 0이면 notes도 0이고, 주어진 칸은 0/0이다.
- **투영.** 화면·힌트·연습이 원시 notes를 직접 읽지 않고 세 함수를 쓴다(DC-07).
  - `legalCandidates`: 규칙 후보 ∩ 연습 시작 후보
  - `displayedNotes(game, view)`: 숫자 칸은 0. 직접 정한 칸은 자동 정리가 켜져 있으면 `notes & legal`, 꺼져 있으면 `notes`. 아직 메모하지 않은 칸은 자동 후보가 켜져 있으면 `legal`, 아니면 0
  - `logicalCandidates`: 숫자 칸은 0. 직접 정한 칸은 `notes & legal`, 아직 메모하지 않은 칸은 `legal`
  - 보기 설정 `NoteView {autoClear=true, autoCandidates=false}`는 판에 저장하지 않는다
- **숫자 넣기·바꾸기·지우기**(`place`)는 이웃 메모를 쓰지 않는다. 자동 정리는 되돌릴 수 있는 표시 필터다(N01~N05, N10). 이력에는 그 칸만 남는다.
- **메모 토글**
  - 넣을 수 있는 칸이 있으면 넣고, 없으면 그 숫자가 보이는 칸에서 뺀다.
  - 자동 정리가 켜져 있을 때 지금 불가능한 숫자를 넣는 것은 기록 없는 무동작이다. 화면은 이유를 알린다(N11).
  - 자동 후보만 보이던 칸을 고치면 보이던 후보를 메모로 적은 뒤 고친다(N06).
  - 마지막 후보를 빼거나 빈칸을 지우면 일부러 비운 칸이 된다(N07).
- **다중 선택**(`toggleNotes`·`setNotes`). 혼합이면 모두에 넣고, 모두 보이면 모두에서 뺀다. 메모 모드에서 Shift+숫자는 명시적 빼기다(N14).
- **채우기·다시 계산·해제**
  - `fillNotes`는 아직 메모하지 않은 칸만 채운다(N08·N13).
  - `resetNotes`는 가능한 후보로 다시 쓴다.
  - `unsetNotes`는 아직 메모하지 않은 칸으로 되돌린다(N09). 풀이 도구에 "선택한 메모 해제" 버튼을 새로 두었다.
- **힌트**
  - `hintGrid`는 `logicalCandidates`를 쓴다.
  - 일부러 비운 칸에는 메모 고치기를 알린다(N15).
  - `applyHintStep`의 순서:
    1. 제거 대상 중 아직 메모하지 않은 칸은 논리 후보를 메모로 먼저 적는다.
    2. 같은 제거는 한 번만 센다.
    3. 확정은 실수로 세지 않는다.
    4. 전체가 이력 한 칸이 된다(N16·N17).
  - 오답 지우기는 `clearCells` 한 번이다(N18, 5-5).
- **stale 검사.** `noteRevision` = board|notes|noteDefined이고, 세 곳이 같은 키를 쓴다(DC-02, N24):
  - 힌트 횟수 중복 판정
  - 늦은 Worker 응답 버리기
  - 적용 직전 검사(바뀌었으면 적용하지 않고 다시 찾게 한다)
- **Worker.** `HintGame`에 `noteDefined`·`practiceCandidates`를 더했다(N23).
- **이력.** 숫자·메모 튜플은 `[cell, prevDigit, prevNotes, prevDefined]`, 색 튜플은 `[cell, prevColor]`이다. `length !== 2`로 가른다(DC-03).
  - v3의 3원소 튜플은 읽을 때 `prevDefined`를 채운다.
  - 체크포인트에도 noteDefined를 담는다(N19).
- **해법 연습**
  - 시작 후보가 있는 연습은 빈칸 모두를 직접 정한 칸으로 시작한다.
  - `restartGame`은 시작 후보와 작성 여부를 되살린다(DC-04).
  - 판정은 의도와 시작 후보를 비교한다(N22).
  - 50해법 × 3번호에서 목표 단계를 적용하면 완료하고, 저장·복원 뒤에도 완료이며, 되돌리기 한 번으로 시작 상태다(`practice-gen.test.mjs`).
- **저장 v4**
  - `noteDefined`는 "0/1" 81글자다. 선택 필드 `attemptId`(`[A-Za-z0-9_-]{1,64}`)는 왕복 보존만 한다(DC-06).
  - v3 → v4 변환: 메모가 있는 칸만 작성한 칸으로 본다. 시작 후보를 쓰는 연습은 빈칸 모두를 작성한 칸으로 본다(DC-05). 이력·체크포인트도 같은 기준이다(N20).
  - v5 이상은 열지 않는다.
- **저장 보호와 백업**(DC-01 ①~③, N21)
  - ① 읽지 못한 보관함 원소는 원문 그대로 남는다. 읽지 못한 진행 중인 판은 보관함 앞으로 한 번 옮긴다(같은 원문이면 다시 넣지 않는다).
  - ② v3 판 저장본이 있으면 첫 실행 때 `sudoku.legacy.v3`에 한 번만 따로 남긴다. 진행 중·보관함·연습이 대상이고, 백업 키가 아니다.
  - ③ 백업 형식은 2이고 1도 읽는다. 가져오기 전에 담긴 판을 모두 검사해 하나라도 열 수 없으면 아무것도 가져오지 않는다(이유 "game").

### 구현 판단 (설계 원문에 없는 현장 결정)

| 판단 | 근거 | 대안 · 영향 | 승인 |
|---|---|---|---|
| 명시적 빼기를 "메모 모드 + 다중 선택 + Shift+숫자"에 연결 | §1.9는 S02에 코어와 기본 UI 연결을 요구한다. 다중 선택에서 Shift+숫자(반대 모드 = 숫자 넣기)는 원래 막혀 있어서, 이 연결로 잃는 기능이 없다 | 전용 버튼과 3상태 표시는 S07이 만든다. 지금은 README와 도움말 설명 글로만 드러난다 | 현장 위임(§9), S03 확인 |
| 불가능 숫자 메모 시도는 판을 바꾸지 않고 힌트 칸 문구로 알린다 | §11 "불가능 후보 추가 no-op". 아무 변화 없이 눌리면 고장처럼 보인다 | 문구: "이 칸에는 N이 들어갈 수 없어요. 자동 정리를 끄면 메모할 수 있어요." 화면 읽기에도 알린다 | 현장 위임 |
| 읽지 못한 진행 중인 판을 보관함으로 옮김 | 시작할 때 현재 슬롯에 새 판을 쓰므로, 그 자리에 두면 덮인다 | 보관함 목록에는 보이지 않는다(열 수 없는 원소). 정리·안내는 S04의 읽기 실패 분류에서 한다 | DC-01 ① 확정 범위 |
| v3 원문 보존을 별도 키 한 개로 | DC-01 ② "별도 키 또는 백업 안내". 키 하나가 가장 단순하다 | fixture normal 프로필 전체가 약 5.6 KB다. 보존 실패(용량)는 조용히 넘어가고 게임은 계속된다 | DC-01 ② 확정 범위 |
| 힌트 적용 안내 문구 | 실제로 바뀐 칸·후보만 센다. 미작성 칸을 먼저 적은 사실을 알린다 | "후보 N개를 지웠어요(메모하지 않았던 X칸은 지금 후보를 먼저 적었어요)." 등 | 현장 위임 |

### 바뀐 기대값 (기존 테스트, 의도적 변경)

S01 부록 F-3의 옛 계약 테스트만 새 계약으로 고쳤다. 검사를 끄거나 허용 목록을 늘리지 않았다.

- `tests/unit/game.test.mjs`
  - "힌트로 넣는 숫자도 메모 자동 정리 설정을 따른다"는 이웃 의도를 바꾸지 않고 가려 보이기만 하는 것으로 바뀌었다.
  - "다시 하기: 자동 정리로 지운 메모까지…"는 이웃 의도가 그대로인 것으로 바뀌었다.
  - "숫자를 넣으면서 함께 지울 후보(erase)"는 `applyHintStep`으로 옮겼다. 미작성 칸은 먼저 적고, 같은 제거는 한 번이다(`place`의 `erase`·`autoClear` 옵션 삭제).
  - "메모 자동 정리"는 지우기에서 가리기로 바뀌었고, 숫자를 지우면 다시 보인다.
  - "다중 선택 메모"는 기준 셀 방식에서 혼합 추가·전체 제거로 바뀌었다.
  - `restoreGame({ v: 4 }) === null`은 `v: 5`로 바꿨다. 저장 `v`는 3에서 4가 되었다.
  - 아무 숫자나 메모하던 테스트는 자동 정리를 끈 보기(`FREE`)를 명시한다. N11 때문이다.
- `tests/unit/hint.test.mjs`
  - 풀이기 후보를 메모로 쓰는 곳은 `noteDefined`도 채운다(`writeNotes`).
  - `applyHintStep`·`fillNotes`·`resetNotes`는 새 시그니처를 쓴다.
  - "후보 채우기"는 미작성 칸만 채운다.
  - "다음 한 수는 내 메모를 따른다"에서 미작성 칸을 적은 결과를 검사한다.
  - Worker 작업 테스트에 N23을 더했다.
- `tests/unit/backup.test.mjs`: 백업 형식 2, 형식 3 거절, 담긴 판 검사(이유 "game").
- `tests/unit/practice.test.mjs`: `applyHintStep` 새 시그니처.
- `tests/browser/build.test.mjs`
  - 숫자 현황·칸 옆 숫자판·터치 휴대폰 테스트는 지금 판에서 가능한 숫자로 메모한다. 예전 숫자는 N11로 막힌다.
  - 다중 선택(데스크톱) 테스트는 새 규칙으로 다시 썼다.

새 테스트:
- `tests/unit/candidates.test.mjs`(N01~N25)
- `practice-gen.test.mjs`의 50해법 적용·완료 단정
- 브라우저: "후보 메모: 불가능한 숫자는…메모 해제로 되돌린다"
- 브라우저: "저장 v4 전환: v3 판은 원본을 한 번 따로 남기고…읽지 못한 판은 보관함에 그대로 남긴다"

`tests/unit/compat-v3.test.mjs`(S01)는 고치지 않고 통과한다.

### 수정 파일

| 영역 | 파일 |
|---|---|
| 코어 | `js/core/game.js`(계약 전체), `js/core/hint.js`, `js/core/practice.js`, `js/core/backup.js` |
| 앱·저장 | `js/main.js`(읽지 못한 판 보존, v3 원문 보존 호출), `js/app/backup.js`(`preserveLegacySaves`), `js/app/storage.js`(`KEYS.legacy`), `js/app/generate-client.js`, `js/workers/tasks.js` |
| 화면 | `js/ui/game.js`(그리기·입력·힌트 적용·풀이 도구), `js/ui/print.js`, `js/ui/dialogs.js`(자동 정리 안내, 도움말의 다중 선택 메모 설명) |
| 테스트 | 위 "바뀐 기대값"과 새 테스트, `tests/fixtures/storage-v4.json` |
| 문서 | `README.md`(풀이 도구·후보 메모·백업·설정), `docs/DESIGN_SYSTEM.md`(후보 메모·힌트), `docs/UX_ROADMAP.md`(S02 행), 이 문서. 설계서 원문은 고치지 않았다 |

### 검사 결과

로컬(Node v22, `npm ci --ignore-scripts`, 이 세션의 컨테이너):

```bash
npx eslint . --max-warnings=0            # 0
npx tsc -p tsconfig.json                 # 0
npx prettier --check js tools tests css  # 0
npm run test:unit                        # 287/287 (N01~N25 25개, compat-v3 5개, 50해법 연습 생성·적용 50개 포함)
npm run test:browser                     # 98/98, "^not ok" 0줄
npm run build                            # deploy/index.html 375.9 KB
```

- **CI**: PR #88의 CI 결과와 최종 상태는 PR 본문에 적는다.
- **진행 중 고친 실패**: 첫 푸시(`070191a`)의 CI는 로컬에서 먼저 찾은 것과 같은 실패였다. 모두 새 변경에서 생긴 실패다(기존 실패 아님).
  - 린트: 쓰지 않는 import
  - tsc: v3 튜플 타입
  - 단위 1개: 테스트가 고른 칸의 후보가 하나뿐이었다
  - 브라우저 4개: N11로 막힌 숫자를 메모하던 옛 테스트
  - 기준을 바꾸지 않고 `fb073db`·`a57070c`에서 고쳤다.
- **자체 검토에서 고친 것**: README 조작 항목과 도움말 설명에 옛 규칙 문구가 남아 있었다("숫자를 넣으면 메모에서 자동으로 지운다", "기준 셀의 후보 상태에 맞춰"). DC-07의 소비자 누락이라 새 계약 문구로 고쳤다.
- **미실행·미검증**:
  - 늦은 Worker 응답과 적용 직전 stale 검사는 단위 테스트(N24)와 코드 판독으로만 확인했다. 힌트가 떠 있는 동안 화면 입력이 막혀 있어서, 화면에서는 재현 경로가 없다.
  - 실제 기기·모바일 Safari·화면 읽기·`file://`·실제 오프라인 실행은 확인하지 못했다.
- **새 UI 화면 확인**:
  - 대상: 막힌 메모 안내 문구, 풀이 도구의 "선택한 메모 해제".
  - 데스크톱 1280×800과 휴대폰 390×844 터치에서 라이트·다크로 Playwright 스크립트를 돌려 찍고 쟀다. 버튼 가운데 맞춤(1px)·넘침·가로 넘침·콘솔 오류·바깥 요청이 모두 0이었다.
  - 풀이 도구 대화상자는 저장소 브라우저 테스트의 정렬 검사 대상이 아니어서 이 세션에서 따로 쟀다. 스크린샷은 저장소에 넣지 않았다.

### 릴리스 설명에 적을 동작 변화

- 숫자를 넣어도 같은 줄·칸·상자의 메모를 지우지 않고 가리기만 한다. 숫자를 지우면 다시 보인다. 자동 정리를 끄면 가려졌던 메모가 보인다.
- 자동 정리가 켜져 있으면 지금 판에서 들어갈 수 없는 숫자는 메모되지 않는다(안내가 나온다).
- 메모를 모두 지운 칸은 자동 후보를 켜도 비어 있다. 자동 후보로 되돌리려면 풀이 도구의 "선택한 메모 해제"를 쓴다.
- 후보 채우기는 아직 메모하지 않은 칸만 채운다. 비운 칸을 다시 채우려면 "선택한 후보 다시 계산"을 쓴다.
- 다중 선택 메모는 기준 칸과 상관없다. 일부 칸에 없으면 모두에 넣고, 모두 있으면 모두에서 뺀다. 메모 모드에서 Shift+숫자는 고른 칸에서 그 숫자를 뺀다.
- "다음 숫자"·"다음 한 수"를 적용하면, 아직 메모하지 않은 칸 중 제거 대상인 칸에 지금 후보가 메모로 적힌다. 되돌리기 한 번으로 모두 되돌린다.
- 틀린 숫자 여러 개를 힌트로 지우면 되돌리기 한 번으로 돌아온다.
- 저장 형식 v4, 백업 형식 2.
  - 업데이트 전에 열어 둔 탭이나 예전 단일 HTML 파일은 새 저장본을 읽지 못하고 판을 새로 시작할 수 있다. 업데이트 뒤에는 예전 탭을 닫고 백업을 한 번 받아 두기를 권한다.
  - 예전 앱은 새 백업 파일을 거절한다.

### 위험과 남은 일

| ID | 등급 | 내용 | 담당 |
|---|---|---|---|
| DC-01 ④ | P1 데이터, 오너 확인 | 이미 배포된 구버전(열어 둔 탭, 예전 단일 HTML, 갱신 전 서비스 워커 캐시)은 v4 판을 못 읽고 덮어쓸 수 있다. 새 앱 쪽 완화(①~③)는 했지만 구버전 코드는 고칠 수 없다. `sudoku.legacy.v3`에 v3 원문이 한 번 남는다 | 오너(릴리스 설명) |
| S02-R1 | P1 | 읽지 못한 보관함 원소를 보존하므로 그 원소가 든 채로 내보낸 백업은 다시 가져올 때 이유 "game"으로 거절된다(데이터는 기기에 남아 있다) | S04 읽기 실패 분류 |
| S02-R2 | P2 | `sudoku.legacy.v3`를 꺼내 쓰는 화면이 없다. 지금은 개발자 도구로만 되찾을 수 있다 | S04에서 필요 여부 결정 |
| DC-08 | P1 | 복원의 조용한 정리(잘못된 notes·이력·체크포인트)는 그대로다. 손상 판은 읽을 수 있는 부분만 이어진다 | S04 |
| S02-R3 | 검증 | 늦은 Worker 응답·적용 직전 stale 검사는 화면 테스트가 없다(단위 N24) | S03 판독 |
| 환경 | — | 실제 기기·Safari·스크린 리더·`file://` | S12·S13 |

### 다음 세션과 진입 조건 (S03)

S03 후보 시스템 독립 검증을 시작할 수 있다.
- **대상**: PR #88의 브랜치 끝(이 기록을 담은 커밋)이다. 머지됐으면 main이다.
- **검증할 것**:
  1. 위 "채택한 계약"이 §1과 맞는지
  2. 소비자 전수 전환(`rg "\.notes\[" js`)
  3. v3·v4·백업 v1·v2 fixture의 왕복과 읽기 실패 보존
  4. 바뀐 기대값 목록이 계약 변경만 담는지
  5. S02-R1·R3
- **S04 진입**: S03이 PASS를 내기 전에는 S04(저장 충돌·저장 실패)로 넘어가지 않는다.

---

## S01 — 설계 독립 검토 및 기준선 확보

```text
SESSION: S01 / 모델·effort는 저장소 문서에 적지 않는다(세션 계획 표의 S01 권장값으로 시작, 세션 중 변경 없음)
STATUS: READY — UX-01 구현 진입 가능(조건은 아래 "다음 세션과 진입 조건")
BASE_HEAD / RESULT_HEAD / BRANCH / 미커밋 변경:
  BASE_HEAD 69f5eee · RESULT_HEAD 이 기록을 담은 커밋(브랜치 끝) · BRANCH claude/youthful-mayer-wuthv6 · 미커밋 없음
범위 및 항목 ID: UX-01~06 전체(2-1~7-6, §8은 목록만), 중점 §0·§1·§2·§6·§7·§9~11
완료 / 보류 / 미완료:
  완료 — 기준선, 항목별 구현 현황(부록 A), N01~N25 코어 재현(부록 B), U01~U10 중 자동화 가능한 화면 확인(부록 C),
         계약 독립 검토·설계 변경 권고(부록 D), v3/백업 v1 fixture와 호환 테스트, 재현 경로(부록 E), 코드 위치·명령(부록 F)
  보류 — §8 선택 과제 14개의 현재 구현 여부 세부 확인(S11에서), 6-2·6-3 결과 화면·연속 기록 경로의 세부 확인(S08에서)
  미완료 — 실제 기기·모바일 Safari·화면 읽기·file:// 실행·실제 터치(부록 C의 미실행 목록)
실제 적용한 계약, 이전 설계 대비 변경(근거·승인 여부):
  제품 계약 변경 없음(분석 세션). 설계 변경 권고 DC-01~DC-10은 부록 D. 원문은 수정하지 않았다.
수정 파일 및 관련 테스트 위치:
  추가 tests/fixtures/storage-v3.json, tests/unit/compat-v3.test.mjs, docs/UX_SESSION_HANDOFF.md
  수정 docs/UX_ROADMAP.md(S01 검증 결과 한 절만 추가)
실행 검사: 부록 F-1. 기존 실패 없음, 신규 실패 없음. 미실행: CI(푸시 후 PR에서 확인)
브라우저/기기: Playwright 1.63 Chromium 에뮬레이션만(빌드된 deploy/index.html을 로컬 HTTP로). 실제 기기·Safari·스크린 리더 미검증
P0/P1 결함, 데이터 위험, 정책 결정 필요 사항: 부록 G
다음 세션과 진입 조건: 아래
```

### 다음 세션과 진입 조건 (S02)

S02는 진행해도 된다. 근거: 설계서 §0은 "확정 권고"를 별도 결정 없이 구현 기본값으로 삼도록 하고, §11의 기본안이 UX-01의 의미 차이를 모두 정한다. S01에서 그 기본안을 뒤집을 반례는 찾지 못했다.

1. **채택할 정책(오너가 바꾸지 않으면 그대로):** §11 기본안. 수동 후보는 의도를 보존하고 배치로만 가린다. 자동 정리는 가역적인 표시 필터다. 마지막 후보 제거는 명시적 빈 집합이다. 후보 채우기는 미작성 칸만 채운다. 다음 숫자는 미작성 제거 대상을 materialize한다. 다중 메모 토글은 "혼합이면 추가, 모두 있으면 제거"이고 명시적 제거를 함께 둔다(N14가 §1.9에 있으므로 코어 `setNotes`는 S02 몫, 버튼·키 UI는 S07).
2. **S02가 같이 처리할 것(부록 D의 확정 가능 항목):** DC-02(힌트 스냅샷 키에 noteDefined), DC-03(튜플 판별은 `length !== 2`), DC-04(연습 재시작), DC-05(연습 v3 마이그레이션), DC-06(v4에 attemptId 자리), DC-07(소비자 전수 전환), DC-01의 완화책 ①~③.
3. **오너 확인을 받으면 좋은 것(차단 아님):** DC-01의 남는 위험. 업데이트 전에 열어 둔 탭이나 예전 단일 HTML 파일이 v4 판을 못 읽어 버릴 수 있다. 이미 배포된 구버전은 고칠 수 없으므로 릴리스 설명과 "업데이트 직후 백업 권장" 안내로 대응한다. 오너가 다르게 정하면 S02 시작 전에 이 문서에 적는다.
4. **반드시 지킬 것:**
   - 이 브랜치(또는 머지된 main)에서 시작한다. `tests/unit/compat-v3.test.mjs`는 v4 도입 뒤에도 통과해야 한다. 기대값을 바꿀 때는 부록 D의 계약 변경만 반영한다.
   - 옛 계약을 담은 기존 테스트(부록 F-3)는 새 계약에 맞춰 의도적으로 고치고, PR에 바뀐 기대값을 나열한다.
   - S03 승인 전에는 S04로 넘어가지 않는다.

---

### 부록 A. 항목별 구현 현황 (HEAD `69f5eee`)

"미구현"은 설계서가 요구하는 동작이 없다는 뜻이다. "현재 동작"은 소스 판독과 화면 재현으로 확인했다.

| ID | 현황 | 현재 동작·근거 위치 | 담당 |
|---|---|---|---|
| 2-1 | 미구현 | `place()`의 자동 정리가 이웃 메모 비트를 영구 삭제한다(`js/core/game.js` place). N01·N03·N04·N05 실패 | S02 |
| 2-2 | 미구현 | `notes=0`이 미작성과 명시 빈 메모를 겸한다. N06~N09·N15 실패 | S02 |
| 2-3 | 미구현 | 숫자 현황은 배치 9개 이상이면 정오와 무관하게 `check` 아이콘을 표시한다(`js/ui/game.js` renderDigits, 10개 배치도 완료처럼 보임) | S07 |
| 2-4 | 미구현 | `persistGame()`이 `save()` 결과를 무시한다(`js/main.js`). 화면 재현: Quota 오류에도 경고가 없고, 입력이 저장되지 않는다 | S04 |
| 2-5 | 미구현 | 탭 간 보호가 없다. 화면 재현에서 **진행이 유실**된다(부록 C) | S04 |
| 2.6 | 부분 | 퍼즐 정체성은 `linkHash()`가 맡는다. attemptId·PlayViewState는 없다. 현재 판→보관→새 판은 키를 하나씩 쓴다(`activatePuzzle`·`finishSaved`·`removeFromLibrary`) | S04·S05 |
| 3-1 | 미구현 | 숫자 우선 입력 설정 없음 | S07 |
| 3-2 | 미구현 | 후보 강조는 숫자 하나뿐이다(`candidateDigit`) | S07 |
| 3-3 | 미구현 | 같은 색 칸 선택(`selectColor`)은 있으나 후보 칸 선택은 없음 | S07 |
| 3-4 | 미구현 | 다중 메모는 기준 셀 상태로 추가·제거를 정한다(N14 실패) | 코어 S02, UI S07 |
| 3-5 | 부분 | `noteMode`·`colorMode`가 서로 다른 boolean이다. 배타성은 S07에서 확인 | S07 |
| 3-6 | 부분 | F/Shift+F·풀이 도구(전체/선택/다시 계산)가 있다. 채우기가 명시 빈 메모를 덮어쓴다(N08) | 의미 S02, 배치 S07 |
| 3-7 | 부분 | `.pad-tools`(메모·다중·되돌리기·다시·정지)가 숫자 패드 안에 있다. 1280×720 `pad:auto`에서는 `#note-mode`가 보이지 않는다. 마우스만으로 같은 조작이 가능한지(칸 옆 숫자판 등) S07에서 확인 | S07 |
| 3-8 | 미구현 | `onKey()`가 `e.repeat`를 보지 않는다. Space를 누르고 있으면 메모 모드가 켜짐·꺼짐·켜짐으로 바뀐다 | S07 |
| 4-1 | 미구현 | 재개하면 선택이 첫 빈칸으로, 메모 모드가 꺼짐으로 돌아간다(화면 재현) | S05 |
| 4-2 | 미구현 | `hasProgress()`는 history·future·colors·checkpoint만 본다. 시간·힌트는 보지 않는다 | S05 |
| 4-3 | 미구현 | `restartGame()`은 실수 제한 실패(`fail()`)에서만 호출된다. 사용자 명령은 없다 | S08 |
| 4-4 | 미구현 | 보관함 메타데이터(pinned·lastPlayedAt) 없음 | S08 |
| 4-5 | 미구현 | 홈·달력이 `saved?.daily`만 본다. 일일 판이 보관함으로 가면 "풀기"로 표시된다(화면 재현) | S05 |
| 4-6 | 미구현 | 요청 취소 없음. `failAll()`이 실패 시 `generateHere()`로 넘어간다 | S05 |
| 4-7 | 미구현 | pause·visibilitychange만 시계를 멈춘다. 설정 창을 열어도 시간이 흐른다(화면 재현) | S05 |
| 5-1 | 부분 | 이름·키(H/G)는 있다. 차이 안내는 S07에서 확인 | S07 |
| 5-2 | 미구현 | — | S10 |
| 5-3 | 미구현(선택) | — | S10 |
| 5-4 | 미구현 | 힌트를 열면 `colorMode=false`, `candidateDigit=null`로 바뀐다(`js/ui/game.js` 힌트 열기). 선택은 복원된다 | S07 |
| 5-5 | 미구현 | `hintApply()`의 mistake 분기가 칸마다 `place(g,c,0)`을 부른다. Undo가 여러 번 필요하다(N18 실패, 화면 재현) | S02 |
| 6-1 | 미구현 | attemptId·완료 이력·즐겨찾기 없음 | S04(ID)·S08 |
| 6-2 | 부분 | 결과 화면의 주 버튼(`#result-next`)이 있다. 난이도 변경·같은 판 다시는 S08에서 확인 | S08 |
| 6-3 | 부분 | 실패하면 `fail()`이 `restartGame` 후 저장한다. 표의 이벤트별 기록 변화는 S08에서 대조 | S08 |
| 6-4 | 미구현 | `showMistakes`·프리셋 없음 | S08 |
| 7-1 | 미구현 | 도감 항목을 누르면 바로 `onPractice(id)`가 실행된다(`js/ui/glossary.js`) | S09 |
| 7-2 | 미구현 | 연습 결과는 `practiced` boolean뿐이다 | S09 |
| 7-3 | 미구현 | 코스 단계는 `disabled: i > progress.open`으로 잠긴다(`js/ui/course.js`) | S09 |
| 7-4 | 미구현 | `startPractice()`가 `fixed`보다 슬롯 복원을 먼저 본다. 튜토리얼이 저장된 랜덤 판을 연다(화면 재현) | 분리 기반 S05, 완성 S09 |
| 7-5 | 미구현 | 퀴즈 round·index·correct·missed가 `openQuiz()`의 지역 변수다. 점수 분모는 `round.length` | S10 |
| 7-6 | 미구현 | 결과에 "가장 어려운 해법"만 적고, 집계 주체(풀이기)를 밝히지 않으며, 해법으로 가는 연결이 없다 | S10 |
| §8 | 미검토 | 선택 과제. S01은 목록만 확인했다 | S11 |
| §9 | 기준선만 | 부록 C | S12 |

### 부록 B. N01~N25 코어 재현 (현재 계약 기준)

코어 함수로 직접 재현했다. "실패"는 설계서의 기대와 다르다는 뜻이다. 테스트가 깨진다는 뜻이 아니며, 현재 테스트는 모두 통과한다.

| 결과 | ID와 관찰 |
|---|---|
| 실패 | N01: A={4,7}, B=4를 넣고 지우면 A={7}로 남는다(의도 손실) · N03 · N04: 의도가 비워진다 · N05: 불가능 후보가 표시된다 |
| 실패 | N06: 자동 {1,4,7}에서 4를 토글하면 {4}가 된다(materialize 없음) · N07 · N08: 채우기가 명시 빈 메모를 덮는다 · N09: 메모 해제 조작이 없다 · N10: 투영이 없다 · N11: 자동 정리 ON에서도 불가능 후보 추가를 허용한다 |
| 실패 | N14: 결과가 기준 셀에 따라 다르다 · N15: 명시 빈 메모에서 힌트가 `next`를 돌려준다(메모 교정 아님) · N17: 다음 숫자 적용에서 미작성 제거 대상 8칸이 기록되지 않는다 · N18: 오답 3개를 지우면 Undo 3번이 필요하다 · N20·N21: v4가 없다 |
| 현재 계약으로는 통과 | N02 · N12 · N13 · N16 · N19 (noteDefined가 없어서 생기는 차이는 S02에서 다시 본다) |
| 잠복 | N22: `hintGrid()`는 `practiceCandidates`를 보지 않는다. 연습 힌트는 동기 경로라 지금은 드러나지 않는다(DC-05 참조) |
| 통과 | N23: Worker와 메인이 같은 4필드를 쓴다 · N24: ticket과 board·notes 스냅샷으로 늦은 응답을 버린다 · N25 |

### 부록 C. 실제 화면 확인 (U01~U10, Chromium 에뮬레이션)

빌드한 `deploy/index.html`을 로컬 HTTP로 띄웠다. 320×568·390×844·844×390은 `isMobile`·`hasTouch`로, 1280×720은 데스크톱으로 열었다.

- **배치:** 네 크기 모두 콘솔 오류와 가로 넘침이 없다.
  - 320×568: 보드 아래 숫자 패드, 도구 버튼은 3열이다(키캡 없음).
  - 844×390: 짧은 가로 배치다. 보드는 322px이고 패드가 옆에 놓인다.
- **주의(S12):** `isMobile` 에뮬레이션에서 `fullPage` 스크린숏을 찍으면 뷰포트가 바뀌어 미디어 쿼리가 달라진다. 이때 320 키캡 겹침이나 844 배치 깨짐처럼 보이는 것은 허상이다. 뷰포트 스크린숏과 측정값으로 판단한다.

| 시나리오 | 결과 | 관찰 |
|---|---|---|
| U03 (N06·N01 화면) | 불일치 | 자동 후보 '135'에서 Shift+1을 누르면 '1'이 남는다. '13'에서 B=1을 넣고 지우면 '3'만 남는다 |
| U03 (3-8) | 불일치 | Space keydown과 반복 2회 → 메모 모드 true, false, true |
| U04·3-7 | 부분 | 1280에서 패드 도구가 숨는다(`#note-mode` 클릭 불가). 마우스만으로 끝까지 풀 수 있는지는 미확인 |
| U06 (4-1) | 불일치 | 선택 15번 칸 → 새로고침 후 이어서 풀면 1번 칸. 메모 모드가 꺼진다 |
| 4-7 | 불일치 | 설정 창을 연 채 2.5초 → HUD 00:01 → 00:04 |
| N18·5-5 | 불일치 | 오답 2개를 힌트로 지운 뒤 Ctrl+Z 한 번 → 1개만 돌아온다 |
| U09 (2-4) | 불일치 | `setItem`이 QuotaExceededError를 던지면 숫자는 화면에 보이지만 저장되지 않는다. 경고가 없다 |
| U09 (2-5) | **데이터 유실** | 탭1 medium-4242, 탭2 easy-777을 각각 입력한 뒤 탭1에서 한 수 더 두면, 저장소에는 medium-4242만 남고 easy-777 진행은 사라진다 |
| U02 (4-5) | 불일치 | 일일 판에 메모를 적고 다른 판을 열면, 홈의 일일 버튼이 "이어서 풀기" 대신 "풀기"를 보인다 |
| 7-4 | 불일치 | `practice.full-house`에 랜덤 판(seed 123456)을 넣고 튜토리얼 1단계를 열면 그 랜덤 판이 열린다 |

**미실행:**
- U01 첫 방문 전체 흐름
- U05 실제 터치·드래그·스크롤 충돌
- U07 퀴즈 흐름
- U08 클래식 프리셋(아직 없음)
- U10 스크린 리더·확대·reduced motion
- 실제 iOS Safari와 Android 기기
- `file://`로 연 단일 HTML

스크린숏과 실행 로그는 세션 임시 폴더에만 있어 남지 않는다. 다시 확인하려면 부록 E의 재현 경로를 따른다.

### 부록 D. 계약 독립 검토와 설계 변경 권고 (DC)

**확정 가능**은 설계 의도 안의 보완이다. S02~S04가 구현 판단으로 채택하고 PR에 적는다. **오너 확인**은 정책 변화나 남는 위험을 수용할지 정하는 문제다.

| ID | 구분 | 반례 | 권고·대안 | 관련 테스트 |
|---|---|---|---|---|
| DC-01 구버전과 v4 공존 | 오너 확인(완화책 ①~③은 확정 가능) | 새 앱이 저장을 v4로 바꾼 뒤 구버전 코드가 같은 저장소를 읽는다. 업데이트 전에 열어 둔 탭, 서비스 워커가 바뀌기 전 오프라인 캐시, 내려받은 예전 단일 HTML 등이다. 구버전 `restoreGame()`은 `v!==3`에서 null을 돌려준다. 그러면 시작 시 현재 판을 "없음"으로 보고 새 판을 덮어쓴다. 보관함에서 복원 실패한 원소는 메모리에서 빠지고, 다음 `writeLibrary`에서 저장소에서도 사라진다. 연습 슬롯도 새 판으로 덮인다(코드 판독, 단위 확인: v:4·v:5 → null) | ① 새 앱 자신은 읽지 못한 원소를 버리거나 덮지 않는다. 원문 문자열을 그대로 유지한다(§1.8 "조용히 덮어쓰지 않는다"를 보관함 원소 단위까지 적용). ② 첫 v4 쓰기 전에 v3 원문을 한 번 보존한다(별도 키 또는 백업 안내). 용량은 실측한다. fixture normal 프로필 전체가 약 5.6 KB다. ③ 백업 외부 버전을 v2로 올려 구버전이 명시적으로 거절하게 한다. ④ 구버전 쪽 유실은 막을 수 없다. 릴리스 설명에 적는 것을 오너가 수용한다. 대안: v3 번호를 유지하고 필드만 더하기. 구버전이 4원소 튜플을 걸러 Undo 기록을 잃으므로 채택하지 않는다 | compat-v3, 새 v4 왕복, "읽지 못한 보관함 원소 보존" 단위 테스트 |
| DC-02 힌트 스냅샷 | 확정 가능 | 명시 빈 0과 미작성 0이 같은 키 `${board}\|${notes}`를 만든다. 메모 해제나 materialize 뒤에도 늦은 힌트가 적용되고, 힌트 횟수 중복 판정(`lastHintState`)이 틀린다 | §1.6-5의 revision은 새 카운터 대신 기존 스냅샷에 noteDefined를 더해 만든다. 상태 하나를 덜 늘린다. `hintForward`, `applyFoundHint`, 늦은 응답 검사가 같은 키 함수를 쓴다 | N15, N24, 힌트 횟수 테스트 |
| DC-03 튜플 판별 | 확정 가능 | `hasMoves()`가 `change.length === 3`이다. 4원소 튜플이면 false가 되어 연속 기록 판정이 바뀐다. `swap`과 `restoreGame` 검증도 길이에 기댄다 | 색 튜플을 `length === 2`로 판별하고, 나머지는 숫자·메모로 본다. 길이를 비교하는 코드와 테스트를 `rg "length === [23]"`로 전수 확인한다 | game.test의 hasMoves·swap, compat-v3의 Undo·Redo |
| DC-04 연습 재시작 | 확정 가능 | `restartGame()`은 메모를 0으로 만든다. 후보 제거 연습에 쓰면 시작 후보가 사라진다(지금은 연습에서 호출되지 않음) | §1.5대로 연습은 `practiceScene()`의 시작 후보와 defined를 다시 쓴다. 일반 판만 전부 미작성으로 만든다 | practice 테스트 |
| DC-05 연습 저장본 마이그레이션 | 확정 가능(§1.7 우선) | 후보 제거 연습(v3)에서 사용자가 한 칸의 메모를 모두 지우면 notes=0이 된다. §1.8 규칙(0 → 미작성)을 그대로 적용하면 v4에서 그 칸이 자동 후보 대상이 된다. 그러면 논리 후보가 연습 기준보다 넓어지고(N22), 표시도 다시 생긴다 | 연습 판(practice≠null이고 시작 후보를 쓰는 연습)은 §1.7을 따른다. 시작 후보가 있던 빈칸을 모두 defined=1로 옮긴다. `hintGrid()`도 `practiceCandidates`와 교집합한다. 지금 fixture에는 이 경우가 없으니 S02가 추가한다 | compat-v3에 연습 빈 메모 칸 추가, N22 |
| DC-06 attemptId 자리 | 확정 가능 | S02가 v4를 만든 뒤 S04가 attemptId를 넣으면 형식을 한 번 더 바꾸거나 v4 선택 필드를 만들어야 한다. 그 사이 v4 앱이 모르는 필드를 지우면 ID가 두 번 발급된다 | S02의 v4 정의에 선택 필드 `attemptId`(문자열)를 두고 왕복 보존만 한다. 발급과 멱등성은 S04가 맡는다. 원하지 않으면 S04가 v5로 올리고 이 사실을 기록한다 | v4 왕복 테스트 |
| DC-07 소비자 전수 전환 | 확정 가능 | 원시 `notes`를 직접 읽는 곳이 많다. `render`의 `automatic`, `candidateCells`·숫자 현황 후보 모드, 칸 옆 숫자판의 메모 상태, 인쇄(`js/ui/print.js`의 `game.notes`), `hint-overlay`의 playerNotes, `carriedEliminations`·`visibleCarried`, 연습 `practiceProgress` 등이다. 한 곳이라도 빠지면 화면·인쇄·힌트가 서로 다르게 보인다 | 투영 함수 한 곳(`displayed`·`logical`)을 만들고 위 소비자를 모두 거기에 연결한다. 인쇄 "풀던 상태"는 `displayed`를 쓰고, 원본 인쇄는 지금처럼 시작 후보를 쓴다. 연습 판정은 의도(`notes`)와 시작 후보를 비교한다 | `rg "notes\[" js` 전수, 인쇄·힌트 오버레이 브라우저 테스트 |
| DC-08 복원의 조용한 정리 | S04에서 확정 | `restoreGame()`은 잘못된 notes를 0으로 바꾸고, 잘못된 history 원소를 걸러 내고, 잘못된 checkpoint를 버린다. 그런 뒤 다음 저장에서 원본을 덮는다(DoD 3 "원본을 조용히 덮어쓰지 않는다"와 어긋남) | S02는 지금의 관용을 그대로 두고 테스트로 고정한다(compat-v3의 corrupt 프로필). 원본 보존과 읽기 실패 분류(`load()`가 없음·손상·거부를 모두 null로 돌려줌)는 2-4와 함께 S04가 정한다 | compat-v3 corrupt, S04 오류 주입 |
| DC-09 완료 처리 연계 | S04에서 확정 | `onWin`에 attemptId가 없다. `finishSaved`는 기록을 쓴 뒤 진행을 지우는 여러 키 쓰기다. 중간에 실패하고 새로고침하면 다시 완료가 집계될 수 있다(코드 판독, 미재현) | 2-5의 전환 저널이나 권위 스냅샷 중 하나와 attemptId 멱등성을 한 묶음으로 구현한다(§2-5-4, §6-1) | S04 오류 주입·중복 완료 |
| DC-10 학습 출처 계약 | S05·S09에서 확정 | `lesson`·`courseStep`은 `js/main.js`의 세션 지역 변수다. 튜토리얼 세션 키·퀴즈 세션 키가 새로 생기면 `isBackupKey`에 빠질 수 있다(현재 `sudoku.techniqueTier`도 백업 제외) | `LearningOrigin`은 한 곳에 정의한다. 그 Game을 소유한 학습 세션(튜토리얼·퀴즈) 쪽에만 저장하고 Game에는 넣지 않는다(§2.6). 새 키는 `isBackupKey`에 정확히 추가하고 backup 테스트로 확인한다. techniqueTier 제외가 의도인지는 S09가 확인한다 | backup.test, tutorial·quiz 테스트 |

**검토했지만 이견이 없는 부분:**
- §1.2 투영식
- §1.3 의미 결정
- §1.5 체크포인트에 defined를 넣는 것
- §1.6-3·4의 materialize 순서
- §1.8 일반 판 변환 규칙(연습은 DC-05)
- §2-5 Web Locks와 best-effort 구분
- §4-7 pauseReasons
- §6-3 기록 표
- §7-5 점수 분모

S02 이후에도 바뀌지 않는 사실:
- 힌트 Worker는 4필드만 받는다.
- 연습 힌트는 Worker를 거치지 않는다.
- 판 상태의 정답 비교는 힌트의 오답·메모 검사에만 쓰인다.

### 부록 E. fixture와 재현 계획

**fixture**: `tests/fixtures/storage-v3.json`. HEAD `69f5eee` 코드로 만든 합성 데이터이고, 실제 사용자 데이터는 쓰지 않았다. localStorage 원문 문자열을 키별로 그대로 담는다.

| 프로필 | 담긴 경우 |
|---|---|
| `normal` | <ul><li>설정: dark·wrong·limit 3·autoClear off·autoCandidates on</li><li>기록: 예전 모양 records</li><li>현재 판: medium 20261207. 메모, 자동 정리 튜플, 오답, 주어진 칸 색, 채우기 전 체크포인트, 숫자 밑에 숨은 메모, 다중 토글 후 Undo(future 1)</li><li>보관함 3판: easy, daily hard, custom</li><li>코스</li><li>연습: x-wing 진행 중, pointing은 practiceCandidates 있음·practiced</li><li>연습 sentinel 3종</li><li>techniqueTier</li></ul> |
| `boundary` | 일일 현재 판. 자동 정리 off에서 남은 불가능 메모, 마지막 메모를 지워 0, `future` 필드 없음, counts가 없는 rating |
| `corrupt` | 설정 JSON 손상, 기록 손상, current v:5, 보관함 불일치 원소와 `"x"`, 연습 notes 길이 오류 |
| `backups.v1` | normal 프로필로 `makeBackup`을 만든 결과(techniqueTier 제외) |

`cells`에 시나리오별 칸 번호(a·b·c·f1·f2·h, boundary a·b·z)를 적어 두었다. 생성 스크립트는 저장소에 넣지 않았다. fixture는 얼린 값이며, 다시 만들면 안 된다.

**호환 테스트** `tests/unit/compat-v3.test.mjs` (5개):
1. 저장된 8판이 같은 퍼즐·판·메모·색·집계·이력 길이로 열리고, 직렬화 왕복을 견딘다.
2. 끝까지 Undo하면 시작 판이 된다(제거 연습은 시작 후보). Redo하면 저장된 판으로 돌아온다.
3. 체크포인트로 복원하고, 그 복원을 Undo 한 번으로 되돌린다.
4. 백업 v1을 읽는다. wins 3, practice 3, 6판이 열린다.
5. 손상·미래 데이터를 읽을 때 예외가 없고 거절한다.

기대값은 저장 모양이 아니라 동작으로 확인한다. 그래서 v4 이후에도 그대로 유지되어야 한다. 1번의 `notes` 비교는 §1.8 변환상 의도가 같으므로 유지된다. S02는 v4 전용 기대값(defined 배열)을 **새 테스트로 추가**한다.

**S02가 더할 fixture 경우:**
- 연습 빈 메모 칸(DC-05)
- 4원소 튜플을 담은 v4 저장본(새로 생성해 따로 얼림)
- 백업 v2

**재현 경로.** 자동 테스트로 옮길 때 쓰는 최소 단계다.

| 항목 | 단계 |
|---|---|
| N01 등 코어 | 부록 B 표의 순서대로 `createGame` → `toggleNote` / `place` / `clearCells` / `applyHintStep`을 호출한다. 단위 테스트는 `tests/unit/game.test.mjs` 옆에 N 번호로 둔다 |
| 화면 공통 | `npm run build` 후 `deploy/index.html`을 로컬 HTTP로 연다. `#open-difficulty` → medium → `#open-seed` 4242 → `#open-seed-go`. 1280×800에서는 메모를 Shift+숫자 또는 KeyN으로 넣는다(패드가 숨음) |
| 4-1 | 빈칸 10번째 선택 → KeyN → Escape → 새로고침 → `#continue-game` → `.cell.is-head`와 `#note-mode[aria-pressed]` 확인 |
| 3-8 | 판에서 `keyboard.down("Space")` 3회(2·3회는 repeat) → `#note-mode[aria-pressed]` |
| 4-7 | `#open-settings` 열고 2.5초 → `#hud-time` 비교 |
| 5-5 | 빈칸 2곳에 `solution%9+1`을 넣음 → `#hint` → `#hint-apply` → Ctrl+Z 1회 → 두 칸 확인 |
| 2-4 | 판을 연 뒤 `Storage.prototype.setItem`이 QuotaExceededError를 던지게 함 → 숫자 입력 → 화면 안내 유무 → 새로고침 후 이어서 풀기 유무 |
| 2-5 | 같은 컨텍스트 두 페이지. 탭1 medium-4242에 한 수 → 탭2 easy-777에 한 수 → 탭1에 한 수 더 → `sudoku.current`와 `sudoku.library`의 `difficulty-seed` 목록 확인 |
| 4-5 | `#daily-puzzle` → 메모 하나 → Escape → 번호로 easy 99 열고 메모 → Escape → `#daily-puzzle .daily-action` 글자 |
| 7-4 | `sudoku.practice.full-house`에 `serializeGame(generatePractice("full-house",123456))` → 새로고침 → `#open-tutorial` → `[data-lesson="full-house"]` → 주어진 숫자 비교 |

### 부록 F. 검사·코드 위치

**F-1 기준선** (Node v22, `npm ci --ignore-scripts`, HEAD `69f5eee`, 이 세션의 컨테이너)

```bash
npx eslint . --max-warnings=0          # 0
npx tsc -p tsconfig.json               # 0
npx prettier --check js tools tests css  # 0
npm run test:unit                      # HEAD 257/257, fixture 추가 후 262/262 (~90초)
npm run test:browser                   # 96/96, "^not ok" 0줄 (~240초)
npm run build                          # deploy/index.html 372.5 KB (js 295.6 · css 65.4)
node --test tests/unit/compat-v3.test.mjs  # 5/5 — v3·백업 v1 호환만 빠르게
```

**F-2 계약별 코드 위치.** 함수 이름으로 찾는다. 줄 번호는 S02 변경 뒤 달라진다.

| 계약 | 위치 |
|---|---|
| 메모·Undo·저장 | `js/core/game.js`: `place`(autoClear·erase) · `toggleNote` · `toggleNotes`(기준 셀) · `clearCells` · `applyHintStep`(`notes[c] \|\| cands[c]`) · `fillNotes` · `resetNotes` · `swap`·`hasMoves`(길이 판별) · `hasProgress` · `restartGame` · `serializeGame`(v:3) · `restoreGame`(v3만, 조용한 정리) · 체크포인트 |
| 힌트 입력 | `js/core/hint.js`: `hintGrid`(notes truthiness) · `problems`(오답 → 메모). `js/workers/tasks.js`의 `HintGame` 4필드. `js/app/generate-client.js`의 `pickHintGame`·`failAll`·`generateHere` |
| 연습 | `js/core/practice.js`: `practiceGame`(scene.cands를 notes에) · `practiceProgress`(`cands & ~notes`) · `practiceScene` |
| 화면 소비자 | `js/ui/game.js`: `render`(`automatic`) · `gameCandidates`·`candidateCells` · `renderDigits` · `hintApply`(mistake 반복) · `hintForward`·`applyFoundHint`(스냅샷 키) · `start`(선택·모드 초기화) · `onKey`(repeat) · `fail`. `js/ui/print.js`의 `show`(원시 notes). `js/ui/hint-overlay.js`의 playerNotes. `js/ui/cell-picker.js` |
| 저장·전환 | `js/main.js`: `persistGame` · 시작 복원 · `activatePuzzle`·`finishSaved`·`removeFromLibrary` · `startPractice`(fixed 순서) · `onWin`. `js/app/storage.js`(`load` null 겸용, `save` boolean). `js/app/backup.js`·`js/core/backup.js`(`isBackupKey`, v1, 게임 내용 미검증) |
| 문서 | `README.md` 27·32줄(풀이 도구·자동 정리 설명). `docs/DESIGN_SYSTEM.md` "후보 메모" 항목(지금은 "숫자를 넣으면 이웃 메모에서 지운다"). `js/ui/dialogs.js`의 "메모 자동 정리" 토글 — S02가 새 의미로 함께 고친다 |

**F-3 옛 계약을 담은 기존 테스트.** S02가 계약 변경으로 기대값을 바꿀 대상이다.

- `tests/unit/game.test.mjs`:
  - "힌트로 넣는 숫자도 메모 자동 정리 설정을 따른다"
  - "다시 하기: 자동 정리로 지운 메모까지…"
  - "숫자를 넣으면서 함께 지울 후보(erase)…"
  - `restoreGame({ ...raw, v: 4 }) === null` 단정
  - "다중 선택 메모: 기준 셀 상태에 따라…"
- `tests/unit/hint.test.mjs`:
  - "다음 한 수는 내 메모를 따른다…"
  - "틀린 숫자, 정답이 빠진 메모 순서로…"(명시 빈 메모 추가)
  - "후보 채우기: …"
- `tests/browser/build.test.mjs`:
  - "풀이 도구: 후보 다시 계산·자동 후보·체크포인트는…"
  - 저장된 `notes` 비트를 직접 읽는 단정(`sudoku.current` notes)

### 부록 G. 위험과 미결정

| 등급 | 내용 | 담당 |
|---|---|---|
| P0 데이터 | 2-5 두 탭 진행 유실(화면 재현). S04 전까지 남는다. 사용자에게 알릴지는 오너가 정한다 | S04 |
| P0 데이터 | 2-4 저장 실패 무경고. 저장 거부 환경에서 진행이 사라진다 | S04 |
| P0 | 5-5 오답 지우기 Undo 분할 · 7-4 튜토리얼과 랜덤 연습 혼선 | S02 · S05/S09 |
| P1 데이터 | DC-01 구버전과 v4 공존(오너 확인) · DC-08 손상 원본을 조용히 정리함 · DC-09 완료 중복 가능성 | S02 · S04 |
| 정책 | §11 기본안 전체(오너가 바꾸지 않으면 그대로). 행동이 바뀌는 점(자동 정리를 끄면 예전에 가린 메모가 다시 보임, 불가능 후보 추가 no-op, 채우기가 불가능 메모를 지우지 않음, 다중 토글 규칙)은 릴리스 설명에 적는다 | 오너 / S02 |
| 환경 | 실제 기기·Safari·스크린 리더·`file://`는 이 환경에서 검증할 수 없다. S12와 S13은 에뮬레이션 결과를 실제 기기 결과로 보고하지 않는다 | S12·S13 |
