# 구조 개요 (탐색용)

현재 소스에서 확인한 구조만 적는다. 기능별 시작점은 [FEATURE_MAP.md](./FEATURE_MAP.md), 계약 위치는 [../contracts/README.md](../contracts/README.md). 이 문서가 소스와 다르면 소스가 맞다 — 고친다.

## 계층과 의존 방향

```
js/main.js ──▶ js/ui/*  ──▶ js/core/*  (core/logic/*·core/explanation/* 포함)
     │            ├─────▶ js/input/keymap.js
     │            └─────▶ js/app/*  (서비스: 생성 요청·시계·설정·링크·UI 선호값)
     └──▶ js/app/*  ─────▶ js/core/*, js/input/
                └─ generate-client.js ──▶ js/workers/tasks.js (Worker 불가 시 메인 스레드 fallback — 이 쌍 하나)
js/workers/*  ──▶ js/core/*        js/bundle.js ──▶ app/generate-client.js(정적) · main.js | workers/generate.js(조건부 동적)
```

| 계층 | 역할 | 규칙 |
| --- | --- | --- |
| `js/core/` | 판·규칙·해법·힌트·기록의 순수 로직. 직렬화·정규화(`normalize*`) 포함 | DOM·`Math.random`·`Date.now` 금지. 같은 번호면 같은 퍼즐. `core`는 `core` 안에서만 import한다. `core/explanation/*`는 공개 facade `core/hint-explanation.js`와 가족끼리만 가져온다(K4) |
| `js/app/` | 브라우저 저장소·Worker 클라이언트·설정·백업 입출력 | 저장 상태 기계는 `store.js`, 원시 읽기·쓰기는 `storage.js`. `core`·`input`·`app`만 import한다(예외 아래 1) |
| `js/input/` | 키 배치(`keymap.js`) | 다른 계층을 import하지 않는다 |
| `js/ui/` | 화면·대화상자·컨트롤. 판 화면은 `game.js`의 `mountGame`(수명·조립)과 그것만 만드는 `play-*.js` 12개([AICO_04_RESULT.md](../AICO_04_RESULT.md)) | 컨트롤은 `components.js`로만 만든다([DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) "컴포넌트", [AGENTS.md](../../AGENTS.md)). `core`·`input`·`app`·`ui`를 import한다(아래 2). `play-*`는 `game.js`와 서로만, `game.js`는 `main.js`만 가져온다 |
| `js/workers/` | 퍼즐·힌트·연습·퀴즈 생성 작업(`tasks.js` `runTask`) | `core`와 `workers`만 부른다 |
| `js/hint-preview/` | 개발용 힌트 견본 | `core`·`ui`만. 제품 코드는 견본을 가져오지 않는다 |

예외·주의(실측 [AICO_07_BASELINE.md](../AICO_07_BASELINE.md) §7, 회귀 시험 `tests/unit/module-contracts.test.mjs`):

1. `js/app/generate-client.js`는 `js/workers/tasks.js`의 `runTask`를 **정적 import**한다. Worker를 만들 수 없거나 Worker가 오류를 내면 같은 작업을 메인 스레드에서 직접 실행하는 fallback이다(K6). Worker 주소 `new URL("./js/workers/generate.js", document.baseURI)`(개발)와 배포본의 Blob Worker(`new Worker(sourceUrl)`)는 ESM 간선이 아니라 새 실행 맥락의 진입 주소다. `app→workers`는 이 한 쌍뿐이다.
2. `ui → app`은 서비스 관계로 허용한다(9쌍): `play-hint`·`print`·`quiz → generate-client`(Worker 작업 요청·취소), `play-clock → clock`, `dialogs → settings`, `game`·`library → links`, `history → daily-date`, `glossary → storage`(도감 단계 UI 선호값 — 판·진행 저장은 session이 단일 소유, K5). `app → ui`는 없다.
3. 단일 HTML 배포본은 `js/bundle.js` 한 진입점이 같은 스크립트를 페이지와 Worker 양쪽에서 돌린다: `generate-client`의 `WORKER_SOURCE_GLOBAL`만 정적으로 가져오고, `typeof document === "undefined"`면 `workers/generate.js`, 아니면 `main.js`를 리터럴 동적 import한다. 제품의 동적 import는 이 둘뿐이다.
4. 타입 전용 JSDoc 순환 3개(`core/logic/index↔advanced`, `step↔forcing·sk-loop·basic`, `core/game↔game-candidates`)는 실행 순환이 아니다. 정적·실행 순환은 0이다(AICO-07B에서 `components·dom·select` 순환 해소).

## 진입점

- 게임: `index.html` → `js/main.js`(약 1190줄). **조립·연결 지점**이다: 모듈을 만들고 순서대로 잇고(저장 세션 → 화면 → 이벤트 → 첫 링크), 화면 전환과 UI 콜백을 저장·생성 모듈에 연결한다. 저장 상태·생성 취소 상태는 소유하지 않는다([AICO_03_RESULT.md](../AICO_03_RESULT.md)).
- 저장 권위: 일반 제품 진입은 `store.js`의 localStorage/저널을 사용한다. 테스트용 시작 합성만 IDB 권위와 D 보류를 연결한다. P1 복귀 순서 결함과 활성화 판정은 [SAVE-01C 결과](../SAVE_01_RESULT.md)에 있다.
- 개발용 힌트 견본: `hint-preview.html` → `js/hint-preview/main.js`.
- 배포: `npm run build` → `tools/build.mjs`가 `js/bundle.js`를 esbuild로 묶어 `deploy/index.html` 한 파일을 만든다. `npm run build:pages`는 PWA 파일을 더한다.
- 스타일: `css/tokens.css`(색·간격·크기 변수) → `base.css` → `controls.css`·`components.css`·`dialog-features.css`·`shell-home.css`·`play.css`·`play-hint.css`·`play-overrides.css`·`print.css`. 순서는 `index.html` 링크 순서가 곧 우선순위(`hint-preview.html`은 `print.css`만 뺀 같은 순서). 기능별 구간·소비 JS: [CSS_MAP.md](CSS_MAP.md).

## 상태 소유권

| 상태 | 소유 | 비고 |
| --- | --- | --- |
| 판(숫자·메모 의도·색·되돌리기·체크포인트) | `js/core/game.js`의 `Game` 객체 | 화면에 보이는 메모는 `core/game-candidates.js` `displayedNotes`가 투영한다(설정은 판 기록이 아니다) |
| 저장 세션(clean·dirty·failed·conflict, 칸 덮어쓰기 막기, 저널) | `js/app/store.js` `createStore`, `js/main.js`가 한 개 생성(저널 복구 순서의 권위) | 쓰기는 모두 이 경로 |
| 현재 칸·보관함·대기 판·완료 대기·winEpoch·leaving, 설정·기록·코스·skills·퀴즈 projection | `js/app/session.js` `createSession` | 읽기는 이름 있는 메서드(`saved`·`archived`·`settings`…), 쓰기는 작업 단위 메서드. 판(`Game`)은 복제·freeze하지 않는다 |
| 생성 표시(token)·Worker 요청 취소 | `js/app/generation.js` `createGeneration` | 화면 흐름(`generateAndPlay`·`switchToNew`)은 main이 정한다 |
| 풀이 시계(멈춘 이유·흐른 시간·HUD 갱신) | `js/ui/play-clock.js` `createPlayClock`(이유·시각은 `js/app/clock.js`) | 지금 판·편집 여부는 `mountGame`이 갖고 읽기 조회만 받는다. 판에 시간을 더하는 것이 유일한 쓰기 |
| 결과 패널과 "더 보기" 창(보조 행동·새 판 요청 잠금) | `js/ui/play-result.js` `createResultCard` | 완료·실패의 Game 변경과 `onWin`·`onFail`·save·render 순서는 `mountGame` `finish`·`fail`이 쥔다 |
| 풀이 화면 수명(지금 판 참조·일시정지·완료·실패·편집·연습·배우기 안내) | `js/ui/game.js` `mountGame`(최상위 가변 상태 9개) | 하위 모듈에는 읽기 조회로만 건넨다. Game을 복제하지 않는다(K11) |
| 탐색 상태(기준 셀·순서 있는 선택·입력 모드·다중 선택·강조) | `js/ui/play-view.js` `createPlayView` | 읽기 속성 + 조작 단위 명령. `selection`은 읽을 때마다 복사본 |
| 맥락만 바뀐 저장의 600ms 대기 | `js/ui/play-view-save.js` `createViewSave` | 타이머 하나. 돌 때 같은 판이 아니면 버린다 |
| 힌트 요청·보이는 힌트·흐린 칸·횟수 집계 | `js/ui/play-hint.js` `createHintSession` | 보이는 힌트는 복사해 얼림, core 힌트는 읽기 전용 참조. 응답 검사와 반영은 한 동기 구간 |
| 포인터 제스처(끌기·click 막기·숫자 우선 탭·포인터 종류)·키 배치 cache | `js/ui/play-gesture.js` `createGestures`·`keyActions` | 판·창 리스너는 여기서 한 번 단다 |
| 판의 학습 출처(`origin`) | `js/app/practice-slots.js` `createPracticeSlots` | 판 객체별 WeakMap, 밖으로 내지 않는다 |
| 설정 값·키 배치 | `js/app/settings.js` `normalizeSettings`, `js/input/keymap.js` | 최신 값은 `session.settings()`, 화면은 `main.js`가 `ui`에 내려 준다 |
| 기록·이력·즐겨찾기·보관 | `js/core/records.js`, `ledger.js`, `library.js` | 즐겨찾기·이력 읽기·전환은 `js/app/collections.js` |
| 받은 도전 기록(판 식별자 → 시간·힌트) | `js/app/challenges.js` `createChallenges` | 기록이 아닌 화면 목표라 저장 세션을 거치지 않는다(도감의 등급 선호와 같다). 이 판에서 겨루는 값은 `mountGame`이 든다 |
| 학습 진행(코스·튜토리얼·퀴즈 세션·해법 숙련) | `js/core/course.js`, `tutorial.js`, `quiz-session.js`, `skills.js` | |
| 화면 모드·대화상자·코스 단계·받은 링크 | `js/main.js`(`courseStep`·`incoming` 등)와 각 `js/ui/*.js` | 판 화면 안 상태는 위 행들(`mountGame`과 `play-*.js`). `game.current`는 현재 칸의 판과 같다고 가정하지 않는다 |

저장 키는 `js/app/storage.js`의 `KEYS`. 저장본은 퍼즐 원본을 담아 생성기가 바뀌어도 진행 중인 판이 이어진다([AGENTS.md](../../AGENTS.md)).

## 탐색 규칙

기본 순서는 [AGENTS.md](../../AGENTS.md) "문맥 탐색". 이 저장소의 큰 파일(`js/core/hint-explanation.js`는 AICO-05 뒤 약 15KB·363줄로 공개 API와 조립만 남았고 해법 계열별 설명은 `js/core/explanation/`의 300줄 안팎 모듈 — [AICO_05_RESULT](../AICO_05_RESULT.md) §5, `js/ui/game.js` 약 76KB·1,900줄, `js/main.js` 약 51KB, `docs/UX_SESSION_HANDOFF.md` 1100줄 이상)은 통째로 읽지 말고 심볼·절 제목으로 찾아 해당 구간만 읽는다.
