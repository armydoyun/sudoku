# Sudoku

브라우저에서 바로 하는 스도쿠. HTML · CSS · JS로 만들고, 배포물은 **`index.html` 파일 하나**입니다.

배포 주소: https://armydoyun.github.io/sudoku/

## 들어 있는 것

- 시드로 만드는 퍼즐(해가 하나뿐인 것만): 쉬움 · 보통 · 어려움. `?seed=123`으로 같은 판을 다시 열 수 있습니다
- 칸 선택(클릭·방향키), 숫자 입력(숫자 패드·키보드 1~9), 지우기(⌫ · Backspace · Delete · 0)
- 같은 행·열·상자 강조, 같은 숫자 강조, 겹치는 숫자 표시, 완성 알림
- 시스템 라이트/다크, 휴대폰 화면 대응

## 개발

```bash
npm install
npx serve .        # 또는 아무 정적 서버. ES 모듈이라 file://로는 개발용 index.html이 안 열린다.
```

| 명령 | 하는 일 |
|---|---|
| `npm run build` | `deploy/index.html` 한 파일 생성 (file://로 더블클릭해도 동작) |
| `npm run build:pages` | `deploy-pages/` — 위 파일 + 매니페스트·아이콘. GitHub Pages용 |
| `npm test` | 단위 테스트(`tests/unit`) + 실제 Chromium 테스트(`tests/browser`) |
| `npm run lint` · `npm run typecheck` · `npm run format:check` | ESLint · JSDoc 타입 검사 · Prettier |

### 폴더

```
index.html        개발용 진입점(ES 모듈). 빌드가 CSS·JS·아이콘을 인라인한다
css/style.css
js/core/          순수 JS: 시드 난수, 퍼즐 생성·풀이·판정 (DOM 없음, Node 테스트에서 그대로 돈다)
js/ui/            화면
tools/build.mjs   esbuild로 한 파일 배포본·Pages 폴더 생성
tests/            node:test 단위 테스트, Playwright 브라우저 테스트
```

## CI/CD (GitHub Actions)

- **`ci`** (`.github/workflows/ci.yml`) — PR과 main push마다
  `lint`(ESLint · Prettier · tsc) → `test (unit)` · `test (browser)` → `build`(배포본을 Artifacts에 업로드) → **`all checks pass`**
- **`pages`** (`.github/workflows/pages.yml`) — main의 `ci`가 성공하면 같은 커밋으로 `deploy-pages/`를 만들어 GitHub Pages에 배포

처음 한 번 설정:

1. 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꾼다.
2. (권장) **Settings → Rules(또는 Branches) → main**에서 필수 상태 검사로 **all checks pass**를 고른다.
