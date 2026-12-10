# 현재 작업 스냅숏

활성 작업은 하나만 적는다. 지나간 일은 이 파일에 쌓지 않는다(PR·git 기록이 근거 — 07C는 PR #133과 `6fd8298`, 07B는 PR #132과 `9b6a33d`, 07A는 PR #131과 `99f6b40`, 06D는 PR #129, 06C는 PR #128, 06B는 PR #127, 06A는 PR #126, 05F는 PR #124). UI 개편 인수인계는 [UI_ARCHITECTURE_HANDOFF.md](../UI_ARCHITECTURE_HANDOFF.md)에 따로 둔다.

| 항목 | 값 |
| --- | --- |
| Task | AICO-08A — 코어·시험 기준선 및 분리 가치 판정(AICO-08 설계서 §3 08A, 설계 PR #134). 제품 JS·CSS·HTML·빌드는 바꾸지 않는다 |
| Status | **조율자 결정 대기** — 08A 분석·문서 완료(조율자 독립 검토 기술 PASS). CI 간헐 실패의 원인이 기존 제품의 다중 탭 저장 경쟁으로 확인돼 보고함([BASELINE §11.2](../AICO_08_BASELINE.md)). 해결 전이라 PASS·병합 가능을 선언하지 않는다 |
| Branch | `claude/aico-08a-session-sraflb` → `main` |
| Base SHA | `6fd8298`(AICO-08 기준 SHA `6fd829826cd8c1a589b133bb173a5397c97f9305`) |
| 통합 | 설계 PR #134 **병합 완료**(`35f76c5`). 조율자의 ROADMAP 정리 `bfb0a8f` 위에 `origin/main`을 일반 병합(`95ff993`, 충돌 없음). 강제 push 없음 |
| PR | #135 하나를 계속 쓴다(Draft로 되돌림 — 상태·CI는 GitHub가 권위). 자동 머지 금지 |
| 다음 | 조율자가 §11.2 저장 경쟁의 처리(별도 과제 여부·08A 병합 판단)를 정한다. **08B는 승인됐지만 착수하지 않는다.** 08C·AICO-09·UI-03~06은 시작하지 않는다 |

## 체크포인트

| CP | 내용 | 상태 |
| --- | --- | --- |
| A0 | 착수 기록·`tools/candidate-compare.mjs`(후보 투영 동작 지문, 읽기 전용 개발 도구)·Draft PR #135 | 완료 |
| A1~A3 | 실측(그래프·esbuild 대조·임시 이동판: unit 601·browser 198·화면 지문 43/덤프 86·설명 지문 같음)·계약/시험 대조·검출력 변이 7종·테스트 helper 조사 | 완료 |
| A4 | `docs/AICO_08_BASELINE.md`·ROADMAP·docs/README 색인 | 완료 — 조율자 독립 검토 기술 PASS |
| 통합 | #134 병합 반영·`origin/main` 병합(`95ff993`)·제품/시험/배포본 기준과 같음 확인 | 완료 |
| CI 조사 | `bfb0a8f` browser 1건 실패(storage 199행) 원인 확인 — 제품 결함(08A 무관), 제품·시험 무변경 | 보고 — 조율자 결정 대기 |

## 사용자·조율자 결정

- Sudoku 디자인 시스템은 tetri-sharp 호환 의무가 없다(#134로 `AGENTS`·`DESIGN_SYSTEM`·`README`·UI 설계서에 반영, 병합 완료). 08A는 UI·디자인을 바꾸지 않는다.
- 08B: 후보 투영 다섯 함수 이동과 순수 소비처 세 곳(`hint.js`·`ui/play-board.js`·`ui/static-board.js`)의 import 변경만 승인. 연습 후보 마스크 무시 변이 검출 시험·배열 참조/별칭 회귀 시험은 08B에서 추가. **미착수.**
- 기각: 저장 codec 분리, 추가 상수·질의 분리, 타입 SCC 정리, 테스트 helper 공용화, 퍼즐 캐싱.
- 08C: 통합 검증과 최종 보고에 집중.

## CI 실패 조사(요약 — 자세한 것은 [BASELINE §11.2](../AICO_08_BASELINE.md))

- 실패: run 48447129837 · job 148813615553 · `bfb0a8f` · `storage.test.mjs:199` "같은 마지막 수를 동시에 완료…" 238행 기대 1·실제 0. AICO-04부터 기록된 같은 간헐 실패.
- 원인: Web Locks로 차례가 정해져도 뒤 탭의 `localStorage`가 앞 탭의 커밋을 아직 받지 못한 채(잠금 끝 0.6~4.4 ms 뒤) 완료를 계획해, 두 탭이 모두 `duplicate:false`로 커밋한다. 결과 글은 카드를 보이기 전에 채워지므로 시험의 관찰 시점 문제가 아니다.
- 재현(로컬 4 vCPU·병렬 부하): 원래 시험 HEAD 6/80·기준 `6fd8298` 1/80, 진단 복사본 4/192. 제품·시험·배포본이 기준과 바이트가 같으므로 08A 변경과의 인과는 없다. `95ff993` CI는 통과했지만 해결의 근거가 아니다.
- 처리: 제품·시험을 고치지 않았다(timeout·sleep·retry·skip·단언 완화 없음). 최소 수정안(IndexedDB revision으로 잠금 순서와 같은 순서의 값 확인, `store.js` `transaction` 한정)은 §11.2에 적고 조율자 결정에 맡긴다.

## 미검증·남은 것

- **남은 위험**: 위 다중 탭 저장 경쟁은 해결되지 않았다. 최종 HEAD CI가 통과해도 같은 시험은 다시 간헐 실패할 수 있다. 완료 외 `store.transaction` 쓰기에도 같은 전제가 걸린다(실사용 빈도 미측정).
- 실제 AI 토큰 절감 미측정(AICO-09). 05F 반복 비용·UI-01 도구 정리·간헐 퀴즈/reload·학습 안내 누출은 별도 과제.

## 검증 기록

- 08A 정식 검증(`da8fbeb`): 제품 JS·CSS·HTML·빌드 무변경(변경: `tools/candidate-compare.mjs`·문서). `eslint . --max-warnings=0`·`tsc`·`prettier --check js tools tests css` 통과, unit **601/601**(152초), browser **198/198**(284초), `^not ok`·skip 0. `build` 469,390 B `3929dda2…`, `build:pages` 469,446 B·sw `f0cdc3d1e3eb`(모두 기준과 같음, 819,200 B 미만). 임시 이동판 결과는 [BASELINE §5.4](../AICO_08_BASELINE.md).
- 통합·문서 뒤(`93534e5`, 로컬 1회씩): eslint·tsc·prettier 통과, unit **601/601**(105초), `build` 469,390 B `3929dda2…`, `build:pages` 469,446 B·sw `f0cdc3d1e3eb`(모두 기준과 같음). browser **197/198**(249초) — 실패 1건은 `hint-scene.test.mjs:953` "히든 싱글: 좁은 화면…"의 `page.reload()` 뒤 `#continue-game` 30초 대기 초과(storage 199행은 이 실행에서 통과). 같은 시험만 HEAD·기준 번갈아 4+4 병렬 × 3회: HEAD 0/12·기준 0/12 실패 — **재현 안 됨**. 배포본이 기준과 바이트가 같아 08A와의 인과는 없고, 기존 reload 계열 간헐 실패로 기록만 한다(원인 미확정, 해결 주장 없음).
- CI: `93534e5` [48450191792](https://github.com/armydoyun/sudoku/actions/runs/48450191792) lint·unit·browser·build·all checks pass 성공. 이 문서 커밋 뒤 최종 HEAD CI는 PR #135가 권위.
