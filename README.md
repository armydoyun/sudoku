# Sudoku

브라우저에서 바로 하는 스도쿠. HTML · CSS · JS로 만들고, 배포물은 **`index.html` 파일 하나**입니다.

배포 주소: https://armydoyun.github.io/sudoku/

## 들어 있는 것

- **첫 화면(메뉴):** 열면 먼저 메뉴가 보입니다. 이어서 하기 · 난이도 목록(쉬움 · 보통 · 어려움, 줄마다 최고 기록) · 번호로 열기 · 기록 · 설정 · 조작법
- **퍼즐과 난이도:** 쉬움 · 보통 · 어려움 · 전문가. 난이도는 논리 풀이기로 **꼭 필요한 가장 어려운 해법**을 재서 정합니다(싱글 · 중급 · 고급 · 체인/ALS). 해법 26가지와 원리는 [docs/SOLVING_TECHNIQUES.md](docs/SOLVING_TECHNIQUES.md). 해는 늘 하나이고, 같은 번호·난이도면 누구나 같은 판이며, 완성하면 가장 어려운 해법과 난이도 점수를 보여 줍니다. 퍼즐은 Worker에서 만들어 화면이 멈추지 않습니다
- **플레이:** 키보드만으로 끝까지(기본: 방향키·WASD · 1–9 · Del · Z 되돌리기 · Y 다시 하기 · P 일시정지 · Esc 메뉴). 데스크톱에서는 숫자 패드 대신 키보드 안내가, 터치 기기에서는 숫자 패드가 보입니다(설정에서 바꿀 수 있음). 같은 줄·상자·숫자 강조, 실수 표시, 완성 카드. 브라우저·휴대폰 뒤로가기는 페이지를 떠나지 않고 한 단계씩 물러납니다(대화상자 닫기 → 힌트 닫기 → 다중 선택 해제 → 일시정지 → 메뉴)
- **숫자 현황:** 판 아래 1–9마다 남은 개수를 보이고, 9개를 다 채운 숫자는 체크로 표시합니다. 숫자를 누르면 그 숫자가 놓인 칸을 모두 다중 선택해 보여 주고, 다시 누르면 해제합니다
- **키 설정:** tetri-sharp처럼 칸 이동·메모 모드·지우기·되돌리기·다시 하기·힌트 두 가지·후보 채우기·일시정지 키를 동작마다 두 개까지 직접 고릅니다. 숫자 넣기(1–9)와 메뉴로(Esc)는 고정
- **힌트:** 두 가지. **다음 숫자**(H)는 확정할 수 있는 칸을 골라 주고, 그 근거를 판 위 그림 장면으로 하나씩 보여 준 뒤 넣습니다. **다음 한 수**(G)는 지금 쓸 수 있는 해법 하나를 찾아 살펴볼 곳 → 근거 그림 → 적용(후보 제거는 메모에) 순으로 알려 줍니다. 틀린 숫자나 정답이 빠진 메모가 있으면 그것부터 알려 주고, **후보 채우기**(F)로 빈칸마다 후보를 적을 수 있습니다. 여러 해법을 거치는 힌트는 앞 단계가 지운 후보를 판에 취소선으로 남기고, 그 단계 끝에서 **지우고 넘어가기**로 메모에서 바로 지울 수 있습니다(마지막 넣기 때 남은 후보도 함께 지웁니다). 카드 위 장면 바에서 단계마다 칸을 보여 주고, 마우스를 올리면 툴팁으로 어느 단계인지 알려 주며 누르면 그 장면으로 바로 갑니다. 설명에 나오는 위치("5행 2열", "3행", "4번 상자")에 마우스를 올리거나 누르면 판에서 그 자리를 짚어 보여 줍니다
- **후보 메모:** N(또는 패드의 메모 버튼)으로 메모 모드, Shift+숫자로 이번만 반대 모드. 숫자를 넣으면 같은 줄·칸·상자 메모에서 그 숫자를 자동으로 지웁니다
- **저장:** 진행 중인 판(흐른 시간 포함)과 기록을 이 브라우저에 저장합니다. 기록은 두 번 눌러 지웁니다
- **기록:** 난이도마다 최고 기록 · 힌트 없이 최고 기록 · 평균 시간 · 완료 횟수, 그리고 연속 완료(지금·최고)와 힌트 없이 완료한 횟수. 손댄 판을 끝내지 않고 다른 판을 시작하면 연속 완료가 끊깁니다. 완성 카드에 새 최고 기록·힌트 없이·연속 완료를 알려 줍니다
- **설정:** 화면 색(시스템 · 라이트 · 다크), 실수 표시(겹치는 숫자 · 정답과 다른 숫자 · 표시 안 함), 같은 숫자 강조, 시간 표시, 숫자 패드(자동 · 보이기 · 숨기기), 메모 자동 정리
- **오프라인 · 설치형 앱:** 배포 주소를 한 번 열면 서비스 워커가 게임을 저장해 두어, 인터넷이 없어도 열리고 새 퍼즐도 만들 수 있습니다. 홈 화면에 추가하면 앱처럼 쓸 수 있습니다. 새 버전이 나오면 연결돼 있을 때 바로 받습니다
- **디자인:** [tetri-sharp](https://github.com/armydoyun/tetri-sharp)와 같은 디자인 시스템 — [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)

## 개발

```bash
npm install
npx serve .        # 또는 아무 정적 서버. ES 모듈이라 file://로는 개발용 index.html이 안 열린다.
```

| 명령 | 하는 일 |
|---|---|
| `npm run build` | `deploy/index.html` 한 파일 생성 (file://로 더블클릭해도 동작) |
| `npm run build:pages` | `deploy-pages/` — 위 파일 + 매니페스트·아이콘·서비스 워커(`tools/sw-template.js`). GitHub Pages용 |
| `npm test` | 단위 테스트(`tests/unit`) + 실제 Chromium 테스트(`tests/browser`) |
| `npx serve .` → `/hint-preview.html` | 해법 26가지의 힌트 그림 견본(개발용, 배포하지 않음) |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | ESLint · JSDoc 타입 검사 · Prettier |

UI를 고칠 때는 [AGENTS.md](AGENTS.md)와 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)의 컴포넌트 약속을 따릅니다.

### 폴더

```
index.html        개발용 진입점(ES 모듈). 빌드가 CSS·JS·아이콘을 인라인한다
css/              tokens(색·간격) → base → controls(버튼·세그먼트·드롭다운·입력…) → components(대화상자·설정 줄) → game(화면 배치)
js/core/          순수 JS: 시드 난수, 백트래킹 풀이·판정, 난이도를 재는 생성기, 한 판의 상태·되돌리기·다시 하기, 기록 (DOM 없음)
js/core/logic/    논리 풀이기: 해법 26가지(기초·중급·고급·전문가), 한 수 단위 풀이, 등급·점수
js/app/           저장(localStorage), 설정, 퍼즐 생성 요청(Worker)
js/workers/       퍼즐 생성 Worker
js/input/         키 배치(동작 ↔ 키 코드)
js/ui/            컴포넌트(components·select·dom·icons)와 화면(home·game·dialogs)
tools/build.mjs   esbuild로 한 파일 배포본·Pages 폴더 생성
tests/            node:test 단위 테스트(디자인 규칙 포함), Playwright 브라우저 테스트
```

## CI/CD (GitHub Actions)

- **`ci`** (`.github/workflows/ci.yml`) — PR과 main push마다
  `lint`(ESLint · Prettier · tsc) → `test (unit)` · `test (browser)` → `build`(배포본을 Artifacts에 업로드) → **`all checks pass`**
- **`pages`** (`.github/workflows/pages.yml`) — main의 `ci`가 성공하면 같은 커밋으로 `deploy-pages/`를 만들어 GitHub Pages에 배포

처음 한 번 설정:

1. 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꾼다.
2. (권장) **Settings → Rules(또는 Branches) → main**에서 필수 상태 검사로 **all checks pass**를 고른다.
