# Sudoku 디자인 시스템

[tetri-sharp](https://github.com/armydoyun/tetri-sharp)의 디자인 시스템을 그대로 따른다. 토큰(`css/tokens.css`), 바탕(`css/base.css`), 컨트롤(`css/controls.css`),
컴포넌트 코드(`js/ui/components.js` · `js/ui/select.js` · `js/ui/dom.js` · `js/ui/icons.js`)는 tetri-sharp에서 가져왔고, 바꿀 때도 두 저장소가 같은 모양을 유지하도록 한다.

시각 언어는 **블록**이다. 모서리는 거의 각지고(2–4px), 누를 수 있는 것은 블록처럼 아래쪽에 턱(`--ledge`, 3px)이 있어 누르면 1px 내려앉는다. 화면은 게임 메뉴처럼 목록과 계기판으로 짜고, 홍보 문구나 장식 카드는 두지 않는다. 브라우저 기본 모양의 입력 요소는 쓰지 않는다.

## 색과 표면

| 역할 | 라이트 | 다크(게임 화면) |
| --- | --- | --- |
| 페이지 배경 `--bg` | `#eceee6` | `#141614` |
| 표면 `--surface` | `#f9faf4` | `#1d201d` |
| 보조 표면·호버 `--surface-2` | `#e2e6da` | `#262a25` |
| 움푹 들어간 칸(입력·트랙·세그먼트 홈) `--surface-3` | `#dde1d4` | `#0f110f` |
| 본문 `--text` | `#1d221b` | `#f1f2e9` |
| 보조 문구 `--text-dim` | `#4d584a` | `#aab3a6` |
| 경계선 `--border` | `#cdd3c4` | `#2f342e` |
| 강조 `--accent` / 강조 턱 `--accent-ledge` | `#3f5b29` / `#253a16` | `#d6ed84` / `#9fb553` |

색은 `css/tokens.css`에서 역할별 변수로 관리한다. **보조색 `--accent-2`**(라이트 `#2f5f86`, 다크 `#8fb6d8`, 채도를 낮춘 파랑)는 강조색과 짝을 이루는 둘째 역할 — 힌트 그림의 덮개 줄·링크·둘째 색 — 에만 쓴다. 첫 화면과 게임 화면 모두 설정의 "화면 색"(시스템 · 라이트 · 다크, `html[data-scheme]`)을 따른다. 스도쿠 판의 색(`--grid-*`, `--cell-*`)도 위 역할 색에서 만든다 — 판 전용으로 새로 둔 색은 틀린 숫자 색(`--cell-error`) 하나뿐이다. 그림자는 대화상자·드롭다운 목록에만 쓴다.

## 글자와 간격

- 글자는 시스템 산세리프, 숫자(시계·점수·기록·키 이름)는 고정폭 글꼴 `--font-num`.
- 제목은 굵게(800–900). 구역 제목 앞에는 강조색 8px 정사각형 표식을 둔다(`.section-title::before`).
- 본문 14px, 보조 12–13px, 대화상자 제목 20px. 간격은 4·8·12·16·24·32px.
- 아이콘은 24 격자, 각진 선(square cap, miter join), 현재 글자색.

## 컴포넌트

누르고 고르고 적는 것(컨트롤)은 모두 **`js/ui/components.js`** 한 곳에서 만들고, 크기·여백·정렬은 **`css/controls.css`** 한 곳에서 정한다.
화면 코드와 화면 CSS(`components.css` 대화상자·표 등, `game.css`)는 이것들을 *가져다 쓰기만* 한다 — 배치(폭·격자 칸·바깥 여백)와 각 컨트롤이 열어 둔 변수만 바꾼다. 이 약속은 테스트가 지킨다(아래 "검사").

버튼에는 동작을 이해하는 데 필요한 말만 적는다. 화면에서 대상이 이미 분명하면 이름을 반복하지 않는다. 예를 들어 규칙 원정 결과에서는 “규칙 원정 목록”을 “목록으로”로 줄인다. 버튼 글자가 길어지면 줄바꿈을 추가하기 전에 문구를 줄일 수 있는지 확인한다.

결과 화면에서는 **성공·실패·종료 상태**를 짧은 제목으로 가장 크게 표시한다. 이번 판을 대표하는 시간·점수·진행 수는 그 아래 한 줄에 둔다. 실패 사유와 추가 목표, 비교 안내는 제목 가까이에 작은 글씨로 표시하고, 모드나 단계 이름은 머리글에 한 번만 적는다. 목록으로 돌아가는 동작은 **목록으로**를 쓴다. 시간차처럼 재도전 범위를 구분해야 하면 **다시 기록**(첫 번째 플레이 뒤), **2차 재도전**, **처음부터**처럼 차이를 짧게 드러내고, R은 늘 "방금 한 플레이를 다시"에 둔다. 주 버튼은 하나다: 다음 단계가 있으면 다시 하기는 보조 버튼이 된다.

### 세 가지 약속

1. **가운데는 "버튼 면"의 가운데다.** 누를 수 있는 것은 아래에 턱(`--ledge`, 3px)이 있다. 턱은 `box-shadow: inset`으로 그려 크기에 영향이 없으므로,
   내용(아이콘·글자)은 상자 전체가 아니라 **턱을 뺀 면**의 한가운데에 와야 한다. 바탕 CSS가 아래 여백에 턱 몫(`--face-pad` = 3px, 눌렀을 때 1px)을
   늘 더해서 이걸 맞춘다. 그래서 화면 CSS가 `padding`·`height`·`line-height`·`align-items`를 직접 덮어쓰면 가운데가 어긋난다 → **변수로만 바꾼다.**
2. **구조는 하나다.** 버튼 안에는 `[아이콘] [이름 .btn-label] [부가 정보 .btn-meta] [단축키 kbd]`만 들어간다. 맨 글자(`<button>편집</button>`)나
   `<span>` 아무거나를 넣지 않는다 — 줄 높이가 달라져 글자가 1–2px 뜨거나 가라앉는다.
3. **상태가 바뀌어도 크기·글자 위치가 그대로다.** 바뀌는 것은 색·투명도와, 눌렀을 때 1px 내려앉는 것뿐이다. 세그먼트는 고르지 않은 칸도 턱 자리를 비워 둔다.
   숨길 때는 `hidden` 대신 자리를 남기는 `.is-invisible`·`visibility`를 쓴다(원칙 2).

### 한눈에

| 컴포넌트 | 만들기(`js/ui/components.js`) | class | 모양 |
| --- | --- | --- | --- |
| 버튼 | `button({ label, icon?, variant?, size?, wrap?, kbd?, onClick? })` | `.btn` (+ `.btn-primary` `.btn-ghost` `.btn-small` `.btn-wrap`) | 표면 + 진한 테두리 + 아래 턱. 주 버튼은 강조색 면과 진한 강조 턱 |
| 아이콘 버튼 | `iconButton({ icon, label, variant = "ghost", size = "s" })` | `.btn.btn-icon-only` | 정사각형. 이름은 `aria-label`·`title`로만 |
| 줄 전체 버튼 | `button({ label, meta })` 또는 정적 HTML | `.btn.btn-split` | 이름은 왼쪽, `.btn-meta`는 오른쪽 (첫 화면 "이어서 하기") |
| 쌓은 좁은 버튼 | `button({ label, meta, stack: true })` | `.btn.btn-stack` | 이름 아래 `.btn-meta`를 작게. 정보 줄은 글자든 아이콘이든 높이가 같다 (게임 화면 숫자 현황) |
| 켜고 끄는 버튼 | `button({ label, class: "btn-toggle", "aria-pressed": "false" })` | `.btn.btn-toggle` | 모드를 켜고 끄는 버튼 하나(메모). 켜지면 강조색 테두리·옅은 강조 면·강조색 글자, 크기·글자 위치는 그대로 |
| 두 번 눌러 확정 | `confirmButton({ label, confirmLabel, onConfirm })` | `.btn.btn-confirm` | 되돌릴 수 없는 일(지우기·초기화). 처음 누르면 짧은 확인 이름("정말 지우기")과 강조 테두리, 4초 안에 한 번 더 누르면 실행. 두 이름을 겹쳐 폭이 바뀌지 않는다. 브라우저 `window.confirm` 대신 |
| 세그먼트 | `segmented({ label, options, value, onChange, wrap?, arrows? })` | `.segmented` / `.choice` | 움푹 들어간 홈 안의 칸. 고른 칸만 강조색 블록으로 솟는다 |
| 탭 줄 | `tabBar({ tabs, active, onSelect })` | `.segmented` | 세그먼트 + ←→ Home End로 이동 |
| 세그먼트 칸만 | `segmentButtons(options, value, onChange)` | — | HTML에 이미 있는 `.segmented` 틀을 채울 때 |
| 카드 선택 | `choiceCards({ options: [{ value, title, desc?, preview? }], compact? })` | `.choice-cards` `.choice-card` | 이름 + 긴 설명. 설명은 잘리지 않고 줄바꿈. `compact`는 견본 + 이름만 있는 3열 칩(설명은 다른 곳에, 예: 테마 미리보기) |
| 드롭다운 | `dropdown({ id, label, options, value, onChange })` | `.select` | 턱 있는 버튼 + 목록. ↑↓ Home End Enter Space Esc Tab, 바깥 클릭으로 닫힘 |
| 스위치 | `toggle({ id, checked, disabled, onChange? })` | `.switch` | 홈 안에서 블록 하나가 좌우로 옮겨 간다(켜면 강조색) |
| 슬라이더 | `rangeRow(slider({ id, min, max, step, value }), output, format)` | `.range` | 10칸 막대, 채운 칸은 강조색, 손잡이는 턱 있는 블록. 값 칸 폭은 가장 긴 값에 고정 |
| 글자 입력 | `textInput({ id, value, placeholder, num? })` | `.text-input` | 움푹 들어간 칸(위쪽 안 그림자). 코드·숫자는 `num: true` |
| 목록 줄 | `menuRow({ index?, title, desc, meta?, onClick })` | `.menu-row` (번호 없으면 `.menu-row-stacked`) | 번호 있음: [번호 \| 이름·설명 \| 정보 \| >]. 번호 없음: [이름·설명 / 정보 \| >](첫 화면 난이도 목록). 왼쪽 4px 막대가 호버·포커스에 강조색. 600px 이하에서는 정보가 설명 아래로 |
| 도구 줄 | (정적 HTML) | `.tool-row` | [`.tool-label` \| `small.tool-meta`(늘 보임) 또는 `small.tool-note`(누를 수 없을 때 이유) \| >], 선으로만 나뉜 한 줄 |
| 설정 한 줄 | `fieldRow({ id, label, hint, control })` (`js/ui/dom.js`) | `.field-row` | [이름 + 설명 줄 \| 조작]. 설명 줄은 비어도 자리를 차지 |
| 대화상자 | `fillDialog(dialog, { title, body, notice, actions, closeId, tabs? })` (`js/ui/dom.js`) | `.dialog` | 위쪽 4px 강조 띠 · 제목과 닫기 · 탭 · 스크롤 몸통 · 알림 칸과 동작 |

### 버튼

```
┌──────────────────────────────┐  ← 테두리 1px (--border-strong, 주 버튼은 --accent-ledge)
│  [icon]  이름  [kbd]          │  ← 면: 내용은 이 면의 한가운데
│▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁│  ← 턱 3px (inset 그림자, 크기에 영향 없음)
└──────────────────────────────┘
```

| 크기 | 높이 | 좌우 여백 | 사이 | 글자 |
| --- | --- | --- | --- | --- |
| 보통(`size: "m"`) | `--control-h` 38px | 16px | 8px | `--text-l` |
| 작게(`size: "s"`, `.btn-small`) | `--control-h-s` 32px | 12px | 4px | `--text-m` |
| 터치 화면 | 최소 44px(`--touch-min`, 모든 컨트롤 공통) | | | |

| 종류 | 쓰는 곳 |
| --- | --- |
| `default` | 대부분. 대화상자 아래 "닫기"도 이것 |
| `primary` | 화면에 하나뿐인 주 동작(이어서 하기, 계속하기, 다음 퍼즐) |
| `ghost` | 머리글처럼 버튼이 여럿 늘어선 곳. 테두리·턱이 없으니 내용은 상자 한가운데 |

| 상태 | 모양 |
| --- | --- |
| 호버 | 면 색만 `--surface-2`(주 버튼 `--accent-hover`) |
| 누름 | 1px 내려앉고 턱이 1px로 줄며 내용도 그 면의 가운데로 |
| 포커스 | 2px 강조색 윤곽선 |
| 사용 안 함 | 투명도 0.4, 색 그대로. 이유는 옆 설명 줄에 |
| 고름(`aria-pressed="true"`) | 세그먼트처럼 쓰는 버튼 묶음에서만 |

```js
import { button, iconButton } from "./components.js";

button({ id: "undo", label: "되돌리기", icon: "undo", kbd: "Z", onClick: doUndo });
button({ id: "open-seed-go", label: "열기", onClick: open });
iconButton({ icon: "erase", label: "지우기", variant: "default", size: "m", onClick: () => input(0) });
```

버튼 안 단축키(`kbd`)는 글자가 아니라 **키캡**(`.keycap`, `js/ui/keycap.js`)으로 보인다 — 지금 키 배치의 첫 키를 채우고(화살표 키는 아이콘), 키를 바꾸면 따라 바뀐다. tetri-sharp의 버튼과 같은 모양이다. 터치 화면에서는 숨긴다.

정적 HTML(`index.html`)도 같은 구조를 그대로 적는다. 아이콘은 `<span data-icon="이름">`(시작할 때 SVG로 바뀐다),
JS가 나중에 아이콘·글자를 바꾸는 자리는 `.btn-icon`·`.btn-label`에 훅 class를 덧붙인다.

```html
<button id="open-help" class="btn btn-ghost" type="button" aria-label="도움말"><span data-icon="help"></span><span class="btn-label header-label">도움말</span></button>
<button id="resume" class="btn btn-primary" type="button"><span data-icon="play"></span><span class="btn-label">계속하기</span></button>
```

#### 화면에 맞춰 크기 바꾸기 — 변수로만

화면 CSS에서 버튼을 손볼 때는 아래 변수만 쓴다. 바탕 CSS가 이 값으로 여백·높이를 계산하면서 턱 몫을 더한다.

| 변수 | 뜻 | 예 |
| --- | --- | --- |
| `--btn-size` | 높이. `auto`면 글자에 맞춰 늘어난다 | `--btn-size: 34px` |
| `--btn-min` | 최소 높이(`--btn-size: auto`와 함께) | `--btn-min: var(--control-h-s)` |
| `--btn-px` / `--btn-py` | 좌우 / 위아래 여백(아래에는 턱 몫이 자동으로 더해진다) | `--btn-px: var(--space-1)` |
| `--btn-gap` | 아이콘·이름·단축키 사이 | `--btn-gap: 4px` |
| `--btn-font` | 글자 크기 | `--btn-font: var(--text-s)` |
| `--btn-icon` | 아이콘 크기 | `--btn-icon: 14px` |

바깥에서 정하는 배치 속성(`width` `min-width` `flex` `grid-*` `justify-self` `margin` `white-space` `word-break` `overflow-wrap` `visibility` `color`)은 그대로 써도 된다.

```css
/* 좋음: 숫자 패드 */
.pad .pad-key { --btn-size: 48px; --btn-px: 0px; --btn-font: var(--text-2xl); }

/* 안 됨: 턱 몫이 사라져 글자가 면의 아래쪽으로 1.5px 내려간다 */
.pad .pad-key { height: 48px; padding: 0; line-height: 48px; }
```

### 세그먼트

```
┌───────────────────────────────────┐  ← 홈: --surface-3, 안쪽 여백 3px
│           ┌───────┐                │
│   쉬움    │ 보통  │    어려움      │  ← 고른 칸만 강조색 블록 + 턱
│           └▁▁▁▁▁▁▁┘                │
└───────────────────────────────────┘
```

- 짧은 선택지 2–5개. 칸 폭은 같다(`grid-auto-columns: 1fr`). 5개를 넘거나 설명이 필요하면 드롭다운이나 카드 선택.
- `wrap: false` → `.segmented`: 한 줄 고정(번호로 열기의 난이도, 대화상자 탭). `wrap: true` → `.choice`: 설정 선택지처럼 이름이 길면 두 줄로 꺾는다(한국어는 단어 중간에서 꺾지 않는다).
- 고른 값은 `aria-pressed`. 다시 그리지 않고 표시만 바꿀 때는 `setSegmented(group, value)`.
- 칸 크기도 변수로만 바꾼다: `--seg-size` `--seg-min` `--seg-px` `--seg-py` `--seg-font`.

```js
fieldRow({ id: "set-scheme", label: "화면 색", hint: "시스템은 기기 설정을 따른다", control: segmented({ id: "set-scheme", label: "화면 색", wrap: true, options, value, onChange }) });
```

### 스위치 · 슬라이더 · 글자 입력 · 드롭다운

- **스위치**는 켜고 끄는 즉시 반영되는 설정에만. 이름은 `fieldRow`의 label이 붙는다(`for` = 스위치 id). 둘 중 하나를 고르는 데 이름이 필요하면 세그먼트.
- **슬라이더**는 늘 `rangeRow`로 값 칸과 함께. 값 칸 폭은 가능한 가장 긴 값에 맞춰 두므로 값이 바뀌어도 막대 길이가 흔들리지 않는다.
  한 구역의 슬라이더들은 `fillDialog`가 값 칸 폭을 가장 넓은 것에 맞춘다.
- **글자 입력**은 높이 `--control-h-s`(바꿀 때는 `--input-size`). 위아래 여백은 늘 같다. 옆에 버튼을 둘 때는 `.inline-control`([입력 | 버튼]) 안에 넣는다(번호로 열기).
- **드롭다운**은 선택지가 많거나 설명이 필요할 때. 구조는 [`.select-value` \| 아래 화살표], 턱이 있으므로 버튼처럼 내용이 턱을 뺀 면의 가운데(높이를 바꿀 때는 `--select-size`). 목록은 `position: fixed`로 떠서 대화상자 스크롤에 잘리지 않는다.
- **스위치**는 어디서나 48×26. 크기를 바꾸지 않는다.

| 컨트롤 | 열어 둔 변수 |
| --- | --- |
| 버튼 | `--btn-size` `--btn-min` `--btn-px` `--btn-py` `--btn-gap` `--btn-font` `--btn-icon` |
| 세그먼트 칸 | `--seg-size` `--seg-min` `--seg-px` `--seg-py` `--seg-font` |
| 드롭다운 | `--select-size` |
| 글자 입력 | `--input-size` |
| 모든 컨트롤 | `--touch-min`(터치 화면에서 controls.css가 44px로 정한다) |

### 특수 버튼

모양이 따로 정해진 것들은 각자 class를 쓰고 `components.js`를 거치지 않는다. 새로 늘리지 않는다 — 꼭 필요하면 이 표와 테스트 허용 목록에 함께 올린다.

| 요소 | class | 위치 |
| --- | --- | --- |
| 스도쿠 판 칸 | `.cell` | `js/ui/game.js` |
| 키 칸(키 설정) | `.key-slot` | `js/ui/dialogs.js` — tetri-sharp의 키 칸과 같다. 점선 테두리 = 비어 있음, 강조색 면 = 키를 기다리는 중 |
| 로고 | `.logo-btn` | `index.html` 머리글 |

### 그 밖의 표면

| 컴포넌트 | 모양 | 코드 |
| --- | --- | --- |
| 계기판(HUD) | 카드 없이 이름(작게) 위 · 값(크게, 고정폭) 아래, 칸 사이 가는 선. 시간은 강조색 | `.hud` |
| 스도쿠 판 | 9×9 칸, 3×3 상자 경계는 굵은 선(`--grid-box`). 주어진 숫자는 본문색 굵게, 넣은 숫자는 강조색. 같은 줄/상자·같은 숫자·실수는 배경색으로만 구분(크기·위치 그대로). 고른 칸은 배경색 + 2px 강조색 테두리(`::after`)를 칸 안쪽(padding box)에서 1px 띄워 그린다 — 마우스·터치·키보드 모두 같고, 칸 선·상자 경계·판 테두리를 덮지 않는다. 여러 칸을 고르면 나머지 칸은 옅은 강조 배경(`--cell-multi`)·1px 테두리로, 마지막으로 조작한 기준 셀(`.is-head`)은 진한 배경·2px 테두리와 오른쪽 위 모서리 삼각형 표식(테두리 안쪽 `1px`에 밀착)으로 구분한다. 포커스 윤곽선은 따로 그리지 않는다(포커스는 늘 기준 셀) | `.board` `.cell` |
| 후보 메모 | 빈칸 안 3×3 작은 숫자, 숫자마다 자리가 정해져 있다(1은 왼쪽 위, 9는 오른쪽 아래). 보조 글자색, 고른 칸의 숫자와 같은 메모는 강조색. 메모 모드에서는 고른 칸 테두리가 점선 | `.cell-notes` `.note` |
| 힌트 도구와 설명 카드 | 다음 숫자·다음 한 수·후보 채우기. 전체 장면에서 근거와 겹치지 않는 공통 자리가 있으면 보드 위에, 없으면 보드 쪽 열에서 숫자 패드 뒤에 표시한다. 장면을 넘겨도 카드·보드·패드 위치는 유지한다. 적용은 마지막 장면에서 가능하다 | `.hint-panel` · `.hint-card` |
| 힌트 강조 | 실제 보드의 CSS 격자선에 하우스, 셀, 후보를 배치한다. 셀과 강조의 오른쪽·아래 경계는 같은 규칙을 쓰며, 배경은 셀 구분선 안쪽에서 끝난다. 주 하우스의 CSS 테두리나 셀 배경으로 볼 곳을 찾고, 숫자와 후보는 원래 자리에서 강조한다. 후보 관계는 설명 카드에서 읽는다 | `.hint-overlay` |
| 힌트 장면 바 | 카드 머리 아래 막대. 해법 한 단계(시작 포함)가 칸 하나이고 폭은 장면 수에 비례. 지난 단계는 옅은 강조색, 지금 단계는 지금 장면까지 채움. 마우스를 올리면 툴팁(“3/5단계 · XY-Wing · 고급 / 후보 2개 지우기 / 장면 10/17”), 누르거나 끌면 그 장면으로. 키보드(role="slider"): ←/→ 장면, ↑/↓·PageUp/PageDown 단계, Home/End. 단계가 하나면 자리만 남긴다(.is-invisible) | `.hint-timeline` (`js/ui/hint-timeline.js`) |
| 위치 짚기 | 설명 글의 위치 이름(“5행 2열”·“3행”·“7열”·“4번 상자”, `parseLocations`)은 점선 밑줄 조각. 마우스를 올리거나 Tab으로 옮기면 그동안, 누르면(터치·Enter·Space) 다시 누를 때까지 판의 그 자리를 힌트 그림 위에 굵은 글자색 테두리와 옅은 면으로 보인다. 떠 있는 카드가 그 자리를 가리면 카드를 잠시 비친다. 누른 자리가 화면 밖이면 그 자리만 보이게 굴린다. 장면이 바뀌거나 힌트를 닫으면 지운다 | `.loc-ref` · `.loc-peek` |
| 키보드 안내 | 숫자 패드 대신 계기판 아래. [동작 \| 키캡] 줄, 맨 위 "입력" 줄에 지금 모드(숫자 · 메모)를 강조색으로 | `.key-guide` |
| 결과 카드 | 판 위에 뜬다. 위쪽 4px 강조 띠 + 큰 제목("완성"), 아래 한 줄에 시간·실수, 그 아래 작은 강조 글씨로 기록 안내(첫 기록·최고 기록·힌트 없이 최고 기록·연속 n판), 그 아래 보조 글씨로 이 판에 꼭 필요했던 가장 어려운 해법과 난이도 점수. 주 버튼은 "다음 퍼즐" 하나 | `.result-card` |
| 일시정지 | 판 전체를 가린다(숫자를 보며 시간을 멈추지 못하게) | `.pause-card` |
| 만드는 중 | 퍼즐을 Worker에서 만드는 동안 판 위에 같은 카드 모양으로 "퍼즐을 만드는 중". `.board-wrap.is-loading`일 때만 보인다(흐름 밖 겹친 카드) | `.loading-card` |
| 기록 | 위에 요약 세 칸(연속 완료 · 최고 연속 · 힌트 없이 완료), 아래 난이도마다 카드 [이름 · 완료 n회 / 최고 · 힌트 없이 · 평균]. 표 대신 세 칸 격자라 320px에서도 넘치지 않는다. 숫자는 고정폭, 없는 값은 "-" | `.record-summary` · `.record-level` |

포커스는 2px 강조색 윤곽선. 선택 상태는 시각 표시와 `aria-pressed`·`aria-selected`·`aria-checked`를 함께 쓴다. 값이나 탭이 바뀌어도 주변이 움직이지 않도록 숫자 폭과 알림 영역을 확보한다.

### 보드 선택과 힌트 강조의 경계

| 표시 | 기준이 되는 면 | 여백 |
| --- | --- | --- |
| 일반 셀 선택 | 선택한 셀의 안쪽 면(padding box) | `.cell.is-selected::after`에 `inset: 1px`을 적용한다. 이 1px은 CSS `margin`이 아닌 테두리 위치이며, 선택 테두리 두께는 2px이다. |
| 힌트의 셀·하우스 강조 | 대상 셀 또는 하우스의 안쪽 경계 | 테두리와 배경을 경계에 맞춰 그린다. 추가 간격은 0px이다. |
| 힌트의 후보·확정 숫자 | 실제 셀의 안쪽 면과 기존 메모의 3×3 자리 | 후보는 기존 메모 자리의 여백을 쓰고, 선택 테두리의 1px은 적용하지 않는다. |

**셀의 안쪽 경계**는 칠하거나 테두리를 그릴 수 있는 면의 끝이다. 왼쪽과 위쪽은 해당 셀의 CSS 그리드 시작선이다. 오른쪽과 아래쪽은 실제 셀에 그 방향의 구분선이 있으면 구분선이 시작하는 곳까지다. 일반 셀 선은 `--border-w`, 3×3 상자 경계는 `--board-border`의 두께를 사용한다. 보드의 마지막 행·열에서는 해당 방향의 셀 구분선 폭이 0이며, 보드 외곽선은 셀 격자 바깥에 따로 그려진다. 하우스는 첫 셀의 시작점부터 마지막 셀의 안쪽 끝까지 이어진다. 하우스 배경은 내부 격자선 뒤에 그린다.

**위치와 경계 폭은 실제 보드가 정한다.** `js/ui/hint-overlay.js`는 힌트 요소를 `.board`의 CSS 그리드 안에 두고 `grid-area`로 범위를 지정한다. `.hint-overlay`는 `display: contents`를 써서 별도 위치나 크기를 가진 박스를 만들지 않는다. 셀과 힌트에 같은 `data-grid-right`·`data-grid-bottom` 경계 유형과 CSS 너비 규칙을 적용한다. 힌트 요소는 오른쪽·아래쪽에 같은 폭의 투명 테두리를 두고 `background-clip: padding-box`로 배경을 그린다. 테두리도 이 안쪽 면에서 시작한다. 게임 화면과 해법 견본은 같은 렌더러를 사용한다.

힌트가 열리면 선택을 저장하고 셀 선택·연관 셀·같은 숫자 강조를 비운다. 힌트 중 보드 선택과 숫자 입력은 잠시 멈추고, 닫기나 적용 뒤 원래 선택을 복구한다. Esc는 힌트가 열려 있으면 먼저 힌트를 닫는다.

이미 놓인 근거 숫자는 원래 위치에 작은 보조색 배경을 둔다. 이미 불가능한 숫자는 메모 자리에 붉은 빗금만, 이번에 지울 후보는 빗금과 붉은 배경으로 표시한다. 가정에서 들어가거나 빠지는 후보는 각각 실선과 점선으로 표시하고 카드에 상태를 적는다. 가정이나 이미 제외된 숫자는 판과 메모를 수정하지 않는다. 결과 장면의 근거가 있으면 세그먼트에서 `결과만`과 `근거와 결과` 중 하나를 고른다. Tab은 고른 항목으로 이동하고 방향키로 다른 항목을 선택한다.

보드나 힌트 스타일을 수정할 때는 **선택 테두리의 1px과 힌트의 0px을 각각 확인**한다. 보드 안쪽 하우스와 보드 가장자리에 닿는 하우스에서 테두리·배경이 격자선을 덮지 않는지 확인한다. `tests/browser/build.test.mjs`는 실제 셀과 힌트 요소의 좌표, 오른쪽·아래쪽 구분선 폭, 배경이 그려지는 범위를 비교한다. 320px·390px·1280px에서 검증하고, 125% 확대와 보드 위치·외곽선 두께 변경도 검사한다.

### 하지 말 것

| 하지 말 것 | 대신 |
| --- | --- |
| `window.confirm(…)`·`alert`·`prompt`(브라우저 기본 창) | `confirmButton()`(두 번 눌러 확정) |
| `document.createElement("button")`, `el("button", …)`, `el("input", …)` | `button()` `iconButton()` `segmented()` `dropdown()` `toggle()` `slider()` `textInput()` `menuRow()` |
| `<button class="btn">편집</button>` (맨 글자) | `<button class="btn"><span class="btn-label">편집</span></button>` |
| 아이콘만 있는 버튼에 글자 없이 `class="btn"` | `iconButton({ icon, label })` 또는 `.btn-icon-only` + `aria-label` |
| `.foo .btn { padding: …; height: auto; line-height: … }` | `.foo .btn { --btn-py: …; --btn-size: auto; --btn-min: … }` |
| 고른 칸만 굵게·크게 | 색만 바꾼다(크기·글자 위치 그대로) |
| 버튼을 `hidden`으로 빼서 옆 버튼이 밀림 | 자리는 두고 `disabled`, 또는 `.is-invisible` |
| 기호 글자(×, ←, ✓)나 이모지로 아이콘 | `js/ui/icons.js`의 SVG(`icon: "close"`) |
| 새 색·새 크기 값 직접 쓰기(`#333`, `37px`) | `css/tokens.css` 변수(`--surface-2`, `--control-h`) |

### 키보드 · 화면 읽기

- 대화상자는 열면 안쪽으로 포커스가 가고, 닫으면 **연 버튼으로 돌아온다**.
- 누를 수 있는 것과 입력은 모두 이름이 있다(글자, `aria-label`, 연결된 `label`). 아이콘은 `aria-hidden`.
- 판 칸은 `aria-label`로 행·열·값·주어진 숫자·실수를 읽는다. 방향키로 칸을 옮기면 포커스도 따라간다.
- 알림 칸(`.notice-slot`, `#sr-status`)은 `role="status"`. 두 번 눌러 확정하는 버튼은 숨은 `aria-live`로 알린다.

### 검사

- `tests/unit/design-rules.test.mjs`(tetri-sharp와 같은 검사)
  - 이모지·글자 기호 아이콘 금지, 아이콘은 24 격자 선 요소만
  - `controls.css` 밖의 CSS가 컨트롤의 `padding` `height` `line-height` `display` `align-items` `gap` `font-size` `box-shadow` 등을 덮어쓰면 실패
  - `index.html`의 `.btn` 안에 정해진 구조 밖의 내용(맨 글자 등)이 있으면 실패
  - `js/`에서 버튼·입력을 직접 만들면 실패(위 "특수 버튼"만 허용)
- `tests/browser/build.test.mjs`: 1280·390·320px에서 가로 넘침이 없고, 보이는 모든 버튼의 내용이 **턱을 뺀 면의 세로 가운데 1px 안**인지 잰다.

## 화면

- **첫 화면(메뉴)**: 처음 열면 늘 이 화면이다. 넓으면 [새 게임 · 번호로 열기 | 기록과 도구] 두 칸, 680px 이하는 한 칸.
  - **새 게임**: 진행 중인 판이 있으면 맨 위에 주 버튼 "이어서 하기"(난이도 · 번호 · 시간 · 남은 칸). 그 아래 난이도 목록(쉬움 · 보통 · 어려움 · 전문가 — 설명은 필요한 해법), 줄마다 최고 기록과 완료 횟수.
  - **번호로 열기**: 난이도 세그먼트 + [번호 입력 | 열기]. 같은 번호·난이도면 누구나 같은 퍼즐.
  - **기록과 도구**: 기록 · 설정 · 조작법(도구 줄).
- **게임 화면**: 넓으면 [판 | 계기판], 680px 이하는 계기판이 판 위 한 줄. 머리글 가운데에 "난이도 · No. 번호". 시작하면 첫 빈칸이 골라져 있다.
  - **입력은 키보드가 기본**. 키는 `e.code`(물리 위치)로 읽어 한글 입력 상태에서도 같다.
    - 고정 키: 1–9 넣기(숫자 줄·키패드) · 0 지우기 · Shift+숫자(이번만 반대 모드) · Esc 힌트 닫기 또는 메뉴로 · Ctrl+Z 되돌리기 · Ctrl+Y(Ctrl+Shift+Z) 다시 하기. Tab·Enter와 Shift·Ctrl·Alt·Meta도 배정하지 않는다.
    - 바꿀 수 있는 키(설정 → 키 설정, 동작마다 기본·보조 두 칸, `js/input/keymap.js`): 위·아래·왼쪽·오른쪽 칸으로(기본 방향키 · WASD), 메모 모드(N · Space), 지우기(Del · Backspace), 되돌리기(Z), 다시 하기(Y), 일시정지(P). 한 키는 한 동작에만 — 다른 동작에 있던 키를 고르면 그쪽에서 빠지고 알림 칸에 알린다. 키를 기다리는 중 Backspace는 칸 비우기, Esc는 취소(대화상자는 닫히지 않는다). "키 초기화"는 두 번 눌러 확정.
    - 게임 화면 키보드 안내·도움말·패드 버튼의 단축키 표시는 지금 키 배치를 따른다.
  - **힌트**: 다음 숫자(H) — 칸과 필요한 해법, 근거 장면(H 다음 · Shift+H 이전), 넣기. 다음 한 수(G) — 쓸 수 있는 해법과 살펴볼 곳, 근거 그림, 적용(후보 제거는 메모에). 틀린 숫자·정답이 빠진 메모가 있으면 먼저 알린다. 후보 채우기(F). 판이 바뀌면 힌트는 처음부터. 본 힌트 수는 결과 카드에.
  - **숫자 현황**(판 아래 1–9, 데스크톱·터치 공통): 숫자마다 남은 개수(9 − 판에 놓인 수, 맞고 틀림은 따지지 않는다)를 숫자 아래에 보이고, 9개를 다 채우면 체크와 흐린 면. 누르면 그 숫자가 놓인 칸을 모두 다중 선택하고(눌린 모양), 다시 누르면 해제한다. 힌트를 보는 중·일시정지·완성 후에는 누를 수 없다.
  - **숫자 패드**(1–9 · 지우기, [메모 | 다중 선택] / [되돌리기 · 다시 하기(아이콘 버튼) | 일시정지] / [행 | 열 | 상자 | 전체])는 설정 "숫자 패드"를 따른다. 자동이면 마우스·키보드 기기(`hover: hover` + `pointer: fine`)에서 숨기고 그 자리에 키보드 안내를 보인다. 터치 기기에서는 패드가 보이고 키보드 안내는 숨긴다.
  - **후보 메모**: 메모 모드에서 숫자는 메모를 켜고 끈다. 지우기는 숫자가 있으면 숫자를, 없으면 메모를 지운다. 숫자를 넣으면 같은 줄·칸·상자 메모에서 그 숫자를 지운다(설정 "메모 자동 정리"). 되돌리기는 한 조작(정리된 메모 포함)을 통째로 되돌리고, 다시 하기는 되돌린 조작을 같은 단위로 다시 한다. 새 조작을 하면 다시 하기 기록은 비워진다(저장본에 함께 남는다).
- 로고를 누르면 첫 화면으로 돌아가고, 진행 중인 판은 저장되어 "이어서 하기"로 돌아온다. 다른 탭으로 가면 시간이 멈추고 일시정지 카드가 뜬다.

## 변경 후 확인

`npm test`로 판정과 브라우저 흐름을 확인한다(컴포넌트 약속 검사 포함). 첫 화면과 게임 화면을 라이트·다크, 좁은 화면에서 각각 확인한다. 배포 전 `npm run build`와 `npm run build:pages`를 실행한다.
