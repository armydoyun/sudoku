# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 07C는 PR #133과 `6fd8298`, 07B는 PR #132과 `9b6a33d`, 07A는 PR #131과 `99f6b40`, 06D는 PR #129, 06C는 PR #128, 06B는 PR #127, 06A는 PR #126, 05F는 PR #124). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-08A — 코어·시험 기준선 및 분리 가치 판정(AICO-08 설계서 §3 08A, 설계 PR #134). 제품 JS·CSS·HTML·빌드는 바꾸지 않는다 |
| Status | IN PROGRESS — A1~A4 문서(`AICO_08_BASELINE`) 작성 완료, 정식 검증·최종 HEAD CI 확인 전 |
| Branch | `claude/aico-08a-session-sraflb` → `main` |
| Base SHA | `6fd8298`(AICO-08 기준 SHA `6fd829826cd8c1a589b133bb173a5397c97f9305`, PR #133 07C 병합 확인) |
| 선행 | 설계 PR #134는 **아직 Draft·미병합**(`docs/AICO_08_BLUEPRINT.md`는 PR 브랜치 `docs/aico-08-blueprint`에만 있다). 조율자 지시로 PR 브랜치의 설계서를 읽고 08A만 진행한다 |
| PR | Draft 하나를 계속 쓴다(상태·CI는 GitHub가 권위). 최종 HEAD CI 성공 전에는 Draft 유지, 자동 머지 금지 |
| 다음 | A4 [AICO_08_BASELINE](../AICO_08_BASELINE.md) 완성 → 정식 검증 → 최종 HEAD CI → Draft 해제. **08B 제품 변경은 조율자 승인 전 시작하지 않는다.** AICO-09·UI-03~06은 시작하지 않는다 |

## 체크포인트

| CP | 내용 | 상태 |
| --- | --- | --- |
| A0 | 착수 기록·`tools/candidate-compare.mjs`(후보 투영 동작 지문, 읽기 전용 개발 도구)·Draft PR #135 | 완료 |
| A1~A3 | 실측(그래프·esbuild 대조·임시 이동판: unit 601·browser 198·화면 지문 43/덤프 86·설명 지문 같음)·계약/시험 대조·검출력 변이 7종·테스트 helper 조사 | 완료 |
| A4 | `docs/AICO_08_BASELINE.md`·ROADMAP 07C 병합 반영·docs/README 색인 | 완료 — 조율자 검토 대기(08B 승인 여부) |

## 사용자 결정(이어받음)

- Sudoku 디자인 시스템은 tetri-sharp 호환 의무가 없다(설계 PR #134가 `AGENTS`·`DESIGN_SYSTEM`·`README`·UI 설계서 문구에 반영). 08A는 UI·디자인을 바꾸지 않는다.

## 미검증·남은 것

- 실제 AI 토큰 절감 미측정(AICO-09). 05F 반복 비용·UI-01 도구 정리·간헐 저장/퀴즈/reload·학습 안내 누출은 별도 과제.

## 검증 기록

제품 JS·CSS·HTML·빌드 무변경(변경: `tools/candidate-compare.mjs`·문서). `eslint . --max-warnings=0`·`tsc`·`prettier --check js tools tests css` 통과, unit **601/601**(기준과 같은 수, 152초), browser **198/198**(284초), `^not ok`·skip 0. `build` 469,390 B `3929dda2…`(기준과 같음), `build:pages` 469,446 B·sw `f0cdc3d1e3eb`(기준과 같음, 819,200 B 미만). 각 1회. 임시 이동판(저장소 밖)에서 같은 시험을 따로 돌린 결과는 [BASELINE §5.4](../AICO_08_BASELINE.md). 최종 HEAD CI는 GitHub가 권위.
