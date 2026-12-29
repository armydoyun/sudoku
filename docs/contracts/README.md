# 핵심 계약 색인

계약의 **본문은 원문 한 곳**에 있다. 여기에는 규칙을 다시 쓰지 않는다.
**UXB** = `docs/UX_IMPLEMENTATION_BLUEPRINT.md`, **HANDOFF** = `docs/UX_SESSION_HANDOFF.md`, **TECH** = `docs/SOLVING_TECHNIQUES.md`, 그 밖의 설계 문서도 `docs/`에 있다. 소스와 문서가 어긋나면 표시하고 임의로 고르지 않는다.
`·`로 이어 쓴 파일 이름은 앞 경로와 같은 폴더다. 파일 전체 목록은 [기능 지도](../architecture/FEATURE_MAP.md).

| 번호 | 계약 | 권위 문서 | 구현 | 검증 |
| --- | --- | --- | --- | --- |
| K1 | 판·완료·실수·재시작(시도 ID로 같은 완료 한 번) | UXB 6-1~6-3, HANDOFF S08 | `js/core/game.js`·`ledger.js`, `js/app/completion.js` `planFinish`, `js/app/session.js` `finishGame`, `js/ui/play-result.js` | `unit/game`, `unit/ledger`, `unit/completion`, `unit/session`, `browser/cycle`, `browser/storage` |
| K2 | 후보 메모의 의도(`notes`·`noteDefined`)와 투영. 자동 후보는 판 기록이 아니다 | UXB 1.2~1.4, 1.9(N01~N25) | `js/core/game-candidates.js`·`game.js`, `js/ui/play-input.js` `enterValue`, `js/ui/play-board.js` `projectBoard` | `unit/candidates`, `unit/game-candidates`, `unit/play-input`, `unit/play-board`, `browser/play-render` |
| K3 | Undo·Redo·체크포인트·가설 버리기 한 조작 단위, 탐색 맥락 저장 | UXB 1.5, 4-1, 4-7, 8-04(구현 결과); `AICO_04_BLUEPRINT.md` §4 04B | `js/core/game.js` `normalizeView`·`discardHypothesis`, `js/ui/play-view.js`·`play-view-save.js`·`play-tools.js` | `unit/progress`, `unit/game`, `unit/hypothesis`, `unit/play-view`, `unit/play-view-save`, `unit/play-tools`, `browser/progress`, `browser/hypothesis` |
| K4 | 힌트: 곳→근거→결론, 적용=Undo 1회 | UXB 1.6, 5-1~5-5; TECH "힌트", "설명 장면과 보드 강조" | `js/core/hint.js`·`hint-explanation.js`·`game-candidates.js`·`game.js`, `js/ui/play-hint.js`·`play-hint-frames.js`·`play-hint-card.js` | `unit/hint`, `unit/logic`, `unit/hint-explanation-equivalence`, `unit/hint-explanation-baseline-tool`, `unit/play-hint`, `unit/play-hint-frames`, `unit/module-contracts`, `browser/hint`, `browser/hint-scene`, `browser/learning` |
| K5 | 저장: 덮어쓰기 막기·저널·원문 보존·한 탭 저장 | UXB 2-4, 2-5, 2.6; HANDOFF S04·S06; [SAVE_02](../SAVE_02_SINGLE_TAB_BLUEPRINT.md) | `js/start.js`, `js/app/writer.js`·`store.js`·`storage.js`·`persistence.js`·`practice-slots.js`·`session.js`·`startup-handoff.js`, `js/main.js` | `unit/store`, `unit/persistence`, `unit/session`, `unit/compat-v3`, `unit/practice-slots`, `unit/startup-handoff`, `browser/single-tab`, `browser/storage`, `browser/save-d4` |
| K6 | 생성: 같은 번호는 같은 퍼즐, 난이도, 취소·Worker 수명 | TECH "난이도", UXB 4-6; `AGENTS.md` | `js/core/generator.js`, `js/app/generate-client.js`·`generation.js`, `js/bundle.js`·`bundle-d4.js` | `unit/generator`, `unit/generate-client`, `unit/generation`, `unit/module-contracts`, `browser/progress` |
| K7 | 학습: 도감·연습 분리, 독립 성공 vs 힌트, 고정 예제, 퀴즈 저장 | UXB 7-1~7-6 | `js/core/skills.js`·`course.js`·`quiz-session.js`·`tutorial.js`, `js/app/practice-slots.js`·`completion.js` | `unit/course`, `unit/quiz-session`, `unit/skills`, `unit/practice-slots`, `unit/completion`, `browser/learning`, `browser/learning-flows` |
| K8 | 기록·보관·백업: 보관 기준, 이력 500개, 원자적 가져오기, 예전 백업 | UXB 1.8, 4-2~4-4, 6-1; HANDOFF S06 | `js/core/records.js`·`library.js`·`backup.js`, `js/app/backup.js`·`collections.js`·`session.js` `overlayBackup`·`completion.js`, `js/main.js` | `unit/library`, `unit/backup`, `unit/collections`, `unit/completion`, `unit/session`, `unit/compat-v3`, `browser/storage` |
| K9 | 판·컨트롤 크기·위치 불변, `components.js`만, 조합 P01–P08 | `DESIGN_SYSTEM.md` "컴포넌트"·"화면 조합 패턴", `AGENTS.md`, `UI_ARCHITECTURE_BLUEPRINT.md` | `js/ui/components.js`·`play-controls.js`, `css/controls.css`·`tokens.css`, `index.html` 링크 순서([CSS_MAP §1](../architecture/CSS_MAP.md)) | `unit/design-rules`, `unit/play-controls`, `unit/stylesheet-links`, `browser/hint-scene`, `browser/layout`, `browser/play-render`, `browser/source-pages` |
| K10 | 풀이 시계: 멈춘 이유별 합산, 힌트·도구·체크포인트 중에는 흐름 | UXB 4-7, `AICO_04_BLUEPRINT.md` §4 04A | `js/app/clock.js`, `js/ui/play-clock.js`·`play-tools.js` | `unit/progress`, `unit/play-clock`, `unit/play-tools`, `browser/progress`, `browser/lifecycle`, `browser/layout` |
| K11 | 풀이 화면 수명: `mountGame` API·Game 동일성, 판이 바뀌면 늦은 결과는 버림 | `AICO_04_BLUEPRINT.md` §1·§4 04F, `AICO_04_RESULT.md` §3·§7 | `js/ui/game.js` `mountGame`, `js/ui/play-*.js`, `js/main.js` | `unit/play-hint`, `unit/play-view-save`, `unit/play-gesture`, `unit/play-clock`, `unit/module-contracts`, `browser/cycle`, `browser/lifecycle`, `browser/progress`, `browser/home`, `browser/hint` |

주의:

- UXB의 번호 절은 설계 당시 기준이다. 구현 후 결정(HANDOFF, 예: S13-F1)과 다르면 인수인계가 현행이고, 마지막 근거는 소스 주석·시험이다.
- K4 설명 동등성 기준은 [AICO_05_CORPUS](../AICO_05_CORPUS.md)·[AICO_05_RESULT](../AICO_05_RESULT.md) §7.
- K5 일반 배포는 localStorage·저널이다. 비공개 IDB 권위의 보류 계약은 [SAVE-01C C4](../SAVE_01_RESULT.md#c4-제품-수명과-복귀), 전환·복구는 [SAVE-01D3](../SAVE_01D3_DESIGN.md)·[D1](../SAVE_01D1_RESULT.md), [R3 후보](../SAVE_01D4_RESIDUAL_RISK_PLAN.md#4-r3--구버전-공존과-배포-철회).
- K8 제품 백업(v1/v2)과 시험 전용 `sudoku-recovery` 복구 파일은 다르다: [D1](../SAVE_01D1_RESULT.md), [R2](../SAVE_01D4_RESIDUAL_RISK_PLAN.md).
