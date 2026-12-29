# Sudoku 작업 안내 (에이전트용)

브라우저에서 바로 도는 스도쿠. 런타임 의존성 없는 바닐라 HTML/CSS/JS(ES 모듈)이고, `npm run build`가 파일 하나(`deploy/index.html`)로 묶는다.
오프라인이 원칙이다: 서버·계정·외부 요청을 더하지 않는다. 디자인 시스템은 tetri-sharp의 블록 기반 시각 언어를 계승한 Sudoku 자체 시스템이다. 다른 저장소와의 호환 의무는 없다. 현행 기준은 [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)다.
UI·UX 검수 후속 작업의 순서와 완료 기준은 [개선 로드맵](docs/UX_ROADMAP.md)에 있다.
화면 구조 개편(UI-01~06)의 설계는 [UI Architecture 설계서](docs/UI_ARCHITECTURE_BLUEPRINT.md), 진행과 기준선은 [UI 인수인계](docs/UI_ARCHITECTURE_HANDOFF.md)에 있다.

## 문맥 탐색 — 필요한 만큼만 읽는다

이 파일은 이미 자동으로 읽혔다면 다시 읽지 않는다. 순서: 이 파일 → 맡은 작업의 설계·현재 상태([work/CURRENT.md](docs/work/CURRENT.md), 해당 작업만) → [기능 지도](docs/architecture/FEATURE_MAP.md)의 해당 행 → 관련 함수·시험 → **근거가 있을 때만** 호출자·[계약](docs/contracts/README.md)·과거 이력으로 넓힌다. 문서 목록은 [docs/README.md](docs/README.md).

- 큰 파일(`js/ui/game.js`·`js/main.js`, `docs/UX_SESSION_HANDOFF.md`)은 심볼·절 제목으로 찾아 해당 구간만 읽는다. 저장소 전체 읽기·대형 로그 출력·불필요한 병렬 에이전트 탐색을 기본으로 삼지 않는다.
- 생성 파일(`deploy/`)·잠금 파일은 변경에 필요할 때만 읽는다. 완료된 UX 기록(HISTORY)은 결정의 이유가 필요할 때만 쓴다.
- 파일·심볼을 옮기거나 이름을 바꾸면 기능 지도·계약 색인을 같은 PR에서 고친다.
- 이 규칙은 필요한 검증을 줄이라는 뜻이 아니다. 측정하지 않은 토큰·검사 결과를 PASS로 적지 않는다.
- Claude Code는 `CLAUDE.md`가 이 파일을 불러온다. 공통 규칙은 이 파일 하나에만 쓴다.

## UI를 만들거나 고칠 때 — 먼저 `docs/DESIGN_SYSTEM.md` "컴포넌트"를 읽는다

- 버튼·세그먼트·스위치·슬라이더·글자 입력·드롭다운·목록 줄은 **`js/ui/components.js`로만 만든다.** 크기·여백·정렬은 **`css/controls.css`에서만** 정한다.
  `document.createElement("button")`, `el("button", …)`, `el("input", …)`을 화면 코드에 쓰지 않는다(판 칸 `.cell`과 키 설정 칸 `.key-slot`만 예외).
  ```js
  import { button, iconButton, confirmButton, segmented, toggle, textInput, dropdown, menuRow } from "./components.js";
  button({ label: "되돌리기", icon: "undo", kbd: "Z", onClick: doUndo });
  ```
- `index.html`에 버튼을 적을 때는 구조를 그대로 지킨다: `[<span data-icon>] [<span class="btn-label">] [<small class="btn-meta">] [<kbd>]`.
  맨 글자(`<button class="btn">편집</button>`)는 안 된다.
- 버튼 안 내용은 **아래 턱(3px)을 뺀 면**의 가운데에 놓인다. 다른 CSS에서는 컨트롤의 `padding` `height` `line-height` `display` `align-items` `gap` `font-size` `box-shadow` 등을
  덮어쓰지 않고 변수만 바꾼다: `--btn-size` `--btn-min` `--btn-px` `--btn-py` `--btn-gap` `--btn-font` `--btn-icon` `--btn-flow`, 세그먼트 `--seg-*`, 드롭다운 `--select-size`, 글자 입력 `--input-size`.
- 컨트롤·작업 중 상태(눌림·선택·비활성, 숫자·메모·모드·선택·힌트)가 바뀌어도 판과 컨트롤의 크기·위치가 그대로여야 한다(판 좌표 변화 0px). 흐름 안의 요소를 `hidden`으로 빼지 말고 `disabled`나 `.is-invisible`로 자리를 남긴다.
  사용자가 탭·접이식·상세를 직접 고르는 전환과 창 크기·방향 변화에서만 배치가 바뀔 수 있다 — `docs/DESIGN_SYSTEM.md` "화면 조합 패턴". 여러 컨트롤을 묶는 화면 구조는 그 표의 조합을 우선한다. 기존 표현으로 부족한 Sudoku 전용 요구는 근거·접근성·상태 계약을 제시하고 디자인 시스템과 관련 검사를 같은 UI 작업에서 갱신할 수 있다. 승인 없이 기존 규칙을 우회하지 않는다.
- 되돌릴 수 없는 일은 `window.confirm` 대신 `confirmButton()`(두 번 눌러 확정)으로. `window.confirm·alert·prompt`는 테스트가 막는다.
- 색·간격·크기는 `css/tokens.css` 변수만 쓴다. 이모지·기호 글자 아이콘(× ← ✓ 등)은 쓰지 않는다 — `js/ui/icons.js`의 SVG.
- 코어(`js/core/`)는 DOM·`Math.random`·`Date.now`를 쓰지 않는다(같은 번호면 같은 퍼즐, Node 테스트에서 그대로 돈다).
- 해법을 더하거나 고칠 때는 `docs/SOLVING_TECHNIQUES.md`를 함께 고치고, `tests/unit/logic.test.mjs`의 정답 대조(틀린 확정·제거 0개)를 통과시킨다. 저장본은 퍼즐 자체를 담으므로 생성기를 바꿔도 진행 중인 판은 그대로 이어진다(같은 번호의 새 판만 달라진다).

## 확인

```bash
npx eslint . --max-warnings=0
npx tsc -p tsconfig.json
npx prettier --check js tools tests css
npm run test:unit
npm run test:browser   # 실패는 "^not ok" 줄로 확인한다
```

PR을 올리면 CI(`.github/workflows/ci.yml`)가 위 다섯 가지를 모두 돌리고, 마지막 **all checks pass**가 초록이어야 머지할 수 있다.
`tests/unit/design-rules.test.mjs`가 위 UI 약속을, 브라우저 테스트가 세 화면 크기에서 가로 넘침과 버튼 가운데 맞춤(1px 안)을 검사한다.
검사를 끄거나 허용 목록을 늘려서 통과시키지 않는다.

## 작업을 마치면 — PR까지 올린다

커밋은 작업 단위로 나누고, 각 커밋에 관련 변경과 검증을 함께 담는다.
묻지 않고 커밋·푸시·Draft PR(`main` 대상)을 먼저 올려 GitHub Actions와 로컬 전체 검사(위 "확인")를 동시에 돌린다.
로컬이 실패하면 고쳐 다시 푸시하고, 통과하면 같은 HEAD의 Actions 결과를 확인한 뒤 Draft를 푼다.
본문은 `.github/pull_request_template.md`의 제목을 따라 채우고, 검사가 끝나기 전에는 검증 전이라고 적는다.
앞 PR이 이미 머지됐으면 같은 브랜치를 최신 `main`에서 다시 시작해 새 PR로 올린다.

### 설계서가 조건을 더하는 작업

순서와 검사 기준은 위와 같고, 아래 작업에는 해당 설계서의 조건이 더 붙는다. 다른 작업으로 넓히지 않는다.

- **UI 개편(UI-01~06)**: [UI 설계서 §13.2](docs/UI_ARCHITECTURE_BLUEPRINT.md) — 인수인계와 PR 본문에 실제 검증 결과·미검증 범위를 남긴다.
- **AICO 작업**: [AICO-01 설계서](docs/AICO_01_BLUEPRINT.md) §2 CP2 — 체크포인트마다 커밋·푸시하고 첫 푸시 뒤 Draft PR 하나를 계속 쓴다. 최종 HEAD의 필수 검사가 통과한 뒤에만 Draft를 풀고, 자동 머지하지 않는다.
