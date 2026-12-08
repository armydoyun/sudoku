# 핵심 계약 색인

계약의 **본문은 원문 한 곳**에 있다. 여기에는 무엇이 계약인지·어디가 권위인지·어디서 검증하는지만 적고 규칙을 다시 쓰지 않는다. 소스와 문서가 어긋나면 어긋남을 표시하고 임의로 고르지 않는다.

| 번호 | 계약 | 권위 문서 | 구현 | 검증 |
| --- | --- | --- | --- | --- |
| K1 | 판·완료·실수·재시작(시도 ID로 같은 완료를 한 번만 기록) | `UX_IMPLEMENTATION_BLUEPRINT.md` 6-1~6-3, `UX_SESSION_HANDOFF.md` S08 | `js/core/game.js`, `js/core/ledger.js`, `js/app/completion.js` `createCompletion`(`planFinish`: 완료 writes 계획), `js/main.js` `finishGame`(실행·재시도) | `unit/game`, `unit/ledger`, `unit/completion`, `browser/cycle`, `browser/storage`(같은 시도 두 탭) |
| K2 | 후보 메모: 의도(`notes`)·작성 여부(`noteDefined`)와 투영(`legalCandidates`·`displayedNotes`·`logicalCandidates`). 자동 후보 보기는 판 기록이 아니다 | `UX_IMPLEMENTATION_BLUEPRINT.md` 1.2~1.4, 1.9(N01~N25) | `js/core/game.js` 투영 함수 위 주석 | `unit/candidates` (N번호가 시험 이름) |
| K3 | Undo·Redo·체크포인트 한 조작 단위, 탐색 맥락(선택·모드) 저장 | `UX_IMPLEMENTATION_BLUEPRINT.md` 1.5, 4-1, 4-7 | `js/core/game.js` | `unit/progress`, `unit/game`, `browser/progress` |
| K4 | 힌트: 정답을 먼저 알리지 않고 살펴볼 곳→근거→결론, 내 메모를 따른다, 적용은 되돌리기 한 번. 설명 장면·보드 강조 | `UX_IMPLEMENTATION_BLUEPRINT.md` 1.6, 5-1~5-5; `SOLVING_TECHNIQUES.md` "힌트", "설명 장면과 보드 강조" | `js/core/hint.js`, `js/core/hint-explanation.js`, `js/ui/hint-*.js` | `unit/hint`, `unit/logic`(정답 대조), `browser/hint`, `browser/hint-scene`, `browser/learning` |
| K5 | 저장: 상태 clean·dirty·failed·conflict, 칸 덮어쓰기 막기(guard), 저널·Web Locks 전환, 읽지 못한 원문 보존 | `UX_IMPLEMENTATION_BLUEPRINT.md` 2-4, 2-5, 2.6; `UX_SESSION_HANDOFF.md` S04·S06 | `js/app/store.js`, `js/app/storage.js`, `js/app/persistence.js`(읽기·원문 보존·보관함 codec), `js/app/practice-slots.js` `keepSlotText`(연습 칸 원문 보존), `js/main.js` "저장 상태(S04)" | `unit/store`, `unit/persistence`, `unit/practice-slots`, `unit/compat-v3`, `browser/storage` |
| K6 | 생성: 같은 번호면 같은 퍼즐, 난이도 기준, 생성 취소·Worker 수명 | `SOLVING_TECHNIQUES.md` "난이도", `UX_IMPLEMENTATION_BLUEPRINT.md` 4-6; `AGENTS.md`(코어 순수성) | `js/core/generator.js`, `js/app/generate-client.js` | `unit/generator`, `unit/generate-client`, `browser/progress` |
| K7 | 학습: 도감·연습 분리, 독립 성공 vs 힌트, 튜토리얼 고정 예제, 퀴즈 세션 저장 | `UX_IMPLEMENTATION_BLUEPRINT.md` 7-1~7-6 | `js/core/skills.js`, `course.js`, `quiz-session.js`, `tutorial.js`, `js/app/practice-slots.js`(일반 연습·튜토리얼 칸 분리·출처·practiced), `js/app/completion.js`(완료 시 칸 정리·독립 성공) | `unit/course`, `unit/quiz-session`, `unit/skills`, `unit/practice-slots`, `unit/completion`, `browser/learning`, `browser/learning-flows` |
| K8 | 기록·보관·백업: 보관 기준, 이력 500개 한도, 백업 가져오기 한 번에(저널), 예전 백업 복원 | `UX_IMPLEMENTATION_BLUEPRINT.md` 1.8, 4-2~4-4, 6-1; `UX_SESSION_HANDOFF.md` S06 | `js/core/records.js`, `library.js`, `backup.js`, `js/app/backup.js`; 미저장 완료의 백업 재생은 `js/main.js` `exportBackup` → `js/app/completion.js` `planFinish`(preserve=false) | `unit/library`, `unit/backup`, `unit/completion`(재생 무부작용), `unit/compat-v3`, `browser/storage` |
| K9 | 판·컨트롤 크기·위치 불변, 컨트롤은 `components.js`로만, 화면 조합 패턴 P01–P08 | `DESIGN_SYSTEM.md` "컴포넌트"·"화면 조합 패턴", `AGENTS.md`, `UI_ARCHITECTURE_BLUEPRINT.md` | `js/ui/components.js`, `css/controls.css`, `css/tokens.css` | `unit/design-rules`, `browser/layout`(좌표·가로 넘침·버튼 정렬), `browser/hint-scene`(외곽선 픽셀) |

불확실·확인 필요: `UX_IMPLEMENTATION_BLUEPRINT.md`의 번호 절은 설계 당시 기준이며 구현 후 결정은 `UX_SESSION_HANDOFF.md`(예: 메모 비움 처리 S13-F1)에 있다. 둘이 다르면 인수인계의 결정이 현행이고, 소스 주석·시험이 마지막 근거다. 이 색인은 그 대조를 대신하지 않는다.
