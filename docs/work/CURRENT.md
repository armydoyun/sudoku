# 현재 작업 스냅숏

| 항목 | 값 |
|---|---|
| Task | SAVE-01D4 D4-4A — 실제 제품 저장 경쟁 및 초기화 실패 안전성 검증 |
| 기준 main | `e61dda92cece969ae0d732b9d9d8b95f0cd07014` · PR #152(D4-3·3A) 병합 |
| 브랜치 / PR | `claude/elegant-carson-pnzb51`(세션 push 제한 브랜치, 권장 이름 대신) · [PR #153](https://github.com/armydoyun/sudoku/pull/153) Draft · 자동 병합 금지 |
| 상태 | **독립 검수 CONDITIONAL 후속(판정 조건 강화) 완료, 조율자 재검토 대기.** 제품 코드 변경 0(안전성 계약 위반 재현 0). 새 시험 66개(Playwright 59 + 네이티브 7)와 공통 도구 — [설계 §14](../SAVE_01D4_DESIGN.md), 보완 [§14.10](../SAVE_01D4_DESIGN.md) |
| 보완(§14.10) | CP-f: 복구 파일 메모리 판을 형식대로 읽어 멈춘 칸 입력 = 메모리, ≠ head(차이 한 칸), 증거 256개 ID·상태·탭 = 디스크. 새 문서: 화면·시작 쓰기·경고 단언, 판 열기·설정 저장 실제 시도 → evidence-full, head·증거·source·LS 전체 원문/키 불변, 삭제·초기화·fallback 0. CP-b marker·legacy: LS 전체 스냅숏이 계속·재검증·이후 입력·새 문서 뒤 불변, 계속 쓰기 = head+대상 committed, 재검증 뒤 쓰기 = 확인된 자기 기록 정리 하나, 승인 epoch·receipt·rev, 권위 불일치 창 제목·동작, 사유(복구 파일 marker `epoch-mismatch` / legacy≠source, 새 문서 hold `startup-evidence`/`late-legacy`). 거절 확인: 변이 F1·F2′·F3·B1·B2 — 이전 판정 모두 통과(놓침), 강화한 판정 모두 실패([원자료](../evidence/save-01d4/d4-4a-followup-mutations.txt)) |
| 새 발견(미수정) | 증거 한도에서 새 문서의 "이어서 하기"가 판을 못 열고 "브라우저 저장 공간을 확인해 주세요" 안내 — 원인(증거 한도)과 다른 문구. 진행 손실·쓰기 0. CP-f 정책 결정(§14.7-1)과 함께 다룰 안내 문제 |
| CP-a | 두 탭 경쟁 26/26(opener 유무): 같은 시도 중복 완료 0, stale guard 덮어쓰기 0, 독립 변경 유실 0, 꾸민 성공 0, 새 ID 재실행 0. 결정적(spin) 중심 + 자유 6회씩 |
| CP-b | D′+guard는 트랜잭션 안 conflict(덮어쓰기 0), D′+다른 키는 최신 head 위 commit, D′+marker·legacy 불일치는 접수된 계속이 commit된 뒤 재검증이 멈춤(쓰기 0), D는 A commit·B 충돌. 다른 연결이 frozen D′ 문서를 기다리면 Chromium이 BFCache에서 내보냄(작업 commit 0) |
| CP-c·d | M1~M4·취소·종료: 초기화 abort, DB·marker 0, K5 전체 원문·키 동일, 다음 시작 legacy(쓰기 0). 검증 재개방·marker 쓰기 실패·**M5 실제 SIGKILL**: DB만 → hold 두 번, 쓰기·lease 0, 복구 창. 동시 전환은 구조적으로 거절, 비협력 쓰기는 marker 전 탐지·후 다음 시작 탐지 |
| CP-e | Web Locks·LS 읽기 거부 → hold, LS 쓰기 거부·versionchange·quota·abort → 실패 표시·fallback 0, 권위 불일치·손상 8종 → hold·쓰기 0 |
| CP-f | C마다 대체된 pending +1, 지워지지 않음. 256에서 `evidence-full` "저장 멈춤"(head 0·삭제 0·복구 파일에 256개 전부) — **새 문서도 멈추고 제품 안에서 풀 방법 없음.** 정책 결정 필요(§14.7) |
| R10 | 재현: DB+marker 동시 소실 뒤 경고 없이 legacy, IDB 진행 3칸 없음. A의 잔여 위험(E 결정), B 미도입 |
| 변이 | A guard·B 검증 재비교·C 시작 판정·D 증거 한도·E 중복 완료 — 5/5 새 시험이 잡음 · [원자료](../evidence/save-01d4/d4-4a-mutations.txt) |
| 검증(보완) | 시험 코드 HEAD `a316bf7`: lint·typecheck·format:check 통과 · unit 673/673 · browser 520/520(전체를 한 번에, 네이티브 45 포함) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 492,451 B·IDB 문자열 0(제품 코드 변경 0) · 원자료 [d4-4a-followup.txt](../evidence/save-01d4/d4-4a-followup.txt) |
| 검증(처음) | 시험 코드 HEAD `5282986`(제품 코드는 기준 main과 같음): lint·typecheck·format:check 통과 · unit 673/673 · browser 520/520(기존 454 + D4-4A 66, 네이티브 45 포함, 전체를 한 번에) · `build`·`build:pages`·`build:d4` 성공 · 공개 산출물 IDB 문자열 0·전환 창은 빈 틀뿐(`save-public` 통과) · 공개 산출물 492,451 B(D4-3A와 같음, 제품 코드 변경 0) |
| 남은 한계 | Chromium 159 headless만 · 실제 구버전·quota 미관측 · 연습 칸 완료 경쟁·튜토리얼 칸 NOT TESTED · 발생 빈도 미측정 |
| 다음 | 조율자 재검토(보완 §14.10): pending 누적 정책(§14.7-1, 한도에서 판 열기 안내 포함), R10, D′ 계속 수용 여부. D4-4B·D4-5·E는 별도 승인 전 시작하지 않는다 |
| 범위 밖 | 공개 저장 권위 활성화 · marker/schema/증거 형식 변경 · pending 자동 만료·삭제·한도 확대 · 성능 연구 |

## 직전 작업 · SAVE-01D4 D4-3A (병합 완료, PR #152)

| 항목 | 값 |
|---|---|
| 결과 | P1-10 legacy capture `revoke()` try/finally로 lease 반납 보장 · P2-7 BFCache 미복귀 실패 처리·`assertNativeTrip` · P2-8 operation ID 대조·계속/새 트랜잭션 구분 · D′ 성격 정정. 검증 HEAD `da133f6`(unit 673, browser 454, 네이티브 38) — [설계 §13.8](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-3 (병합 완료, PR #152)

| 항목 | 값 |
|---|---|
| 결과 | 반납한 legacy 문서의 lock signal(`weblocks-contention` 탈락 수정) · `revoke()`/`revoked`(Q5) · IDB capture 재검증이 네이티브에서 필수임을 확인 · P2-6 행렬 · CP-f. 검증 HEAD `c8b58b1`(unit 673, browser 445) — [설계 §13](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-1/2B (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | 조립 실패 보류(`assembly`)의 다시 열기는 D3-R3 확인 흐름. 진행은 근거대로 읽는다(`reopenRisk` + 진행 중 작업, 세션 전이면 받은 작업, 읽지 못하면 위험). 물린 창: `retire()` 뒤 자동 표시와 늦은 직접 `open()`은 아무것도 하지 않는다(이미 열린 창을 닫거나 창 안 버튼을 막지는 않는다 — 그 경로가 산출물에 없어 뺐다, [§12.8](../SAVE_01D4_DESIGN.md) 4). 만들다 예외가 난 창은 스스로 `retire()`. 변이 1/2B 8/8. 검증 HEAD `cd9cb68`(unit 672, browser 416) |

## 직전 작업 · SAVE-01D4 D4-1/2A (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | P1-8: 조립 실패 시 옛 창 물리기(retire + 요소 교체) → `session.leave()`·legacy lease 반납(IDB 연결은 닫지 않음) → 보류 원인 `assembly`·화면 고정·링크/뒤로 가기 차단. P2-6 조사(§12.7). 장애 주입 5개, 변이 8/8. 검증 HEAD `cb37d39`(unit 669, browser 411) — [설계 §12.6](../SAVE_01D4_DESIGN.md) |

## 직전 작업 · SAVE-01D4 D4-1 + D4-2 (병합 완료, PR #151)

| 항목 | 값 |
|---|---|
| 결과 | 인계 모듈 + main.js 동적 import(후보 D) · 비공개 `build:d4` · 시작 제한 10초(승인) · 읽기 전용 hold · 실제 전환. 최종 CI(unit 668, browser 406) 성공(`f5eea3b`). [설계 §12](../SAVE_01D4_DESIGN.md) · [원자료](../evidence/save-01d4/README.md) |
| 계측 | lease 대기 중앙 1.3 ms(최대 4.4, 부하 아래 최대 24.3) · 판정 중앙 33.9 ms · 판정 전 쓰기 0 · IDB 시작 prepare 1·noop 1·head put 0 |

## 직전 작업 · SAVE-01D4 D4-0 (병합 완료, PR #150)

| 항목 | 값 |
|---|---|
| Task | SAVE-01D4 D4-0 — 실제 제품 시작 구조 및 저장 계약 조사 |
| 확정 정책 | Q1 인계 모듈 + `main.js` 동적 import · Q2 비공개 build에 실제 전환 UI · Q3 localhost + 별도 hostname · Q4 lease 대기 10초 → hold · Q5 BFCache 복귀 legacy는 다시 열기 · Q6 시작 intent 쓰기 계측만 · Q7 새 entry를 필수 진입점에 · Q8 M1~M5는 D4-4 |
| 보고서 | [SAVE_01D4_D0_INVENTORY.md](../SAVE_01D4_D0_INVENTORY.md) §13 · 설계 [SAVE_01D4_DESIGN.md](../SAVE_01D4_DESIGN.md) §11 |

## 직전 작업 · SAVE-01D2 (병합 완료, PR #147)

| 항목      | 값                                                                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D2 — 제품 저장 비용 독립 측정 및 적합성 판정                                                                                                                                                                                          |
| 기준 main | `8d5bd8ca0e0ba183439bdc6371ae2f5b199dc7d2` · PR #146 병합 · [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49039380932) 성공                                                                                  |
| 상태      | D2-R0~R6 독립 측정 및 판정 기록. 기본 Chromium 2·60·400개 잠정 시간 기준 PASS. 400개 단일 입력 732,081 B와 v3·긴 이력 1,578,937 B 관측. [권장안 3 및 검증 범위](../SAVE_01D2_RESULT.md) · [재실행과 원자료](../evidence/save-01d2/README.md) |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지.                                                                 |

## 직전 작업 · SAVE-01D1

| 항목      | 값                                                                                                                                                                                                                                                                                                                                |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D1 — 출처별 복구 데이터 조립 및 파일 내보내기                                                                                                                                                                                                                                                                              |
| 기준 main | `de6b3f160bebaae8327e0f0dfa8abd6c7c81d178` (PR #145 병합, [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49033464137) 성공)                                                                                                                                                                        |
| 상태      | [PR #146](https://github.com/armydoyun/sudoku/pull/146)의 조율자 CONDITIONAL 후속. 검토 HEAD `74c5c4c`에서 정상 Game의 긴 이력이 `invalid/non-json`으로 분류되는 문제를 재현하고 메모리의 크기 한도와 구조 손상을 구분했다. 실제 다운로드를 포함한 표적 15개 통과 및 두 배포본 바이트 동등성 확인. [결과](../SAVE_01D1_RESULT.md) |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지.                                                                                                                                                      |

## 직전 작업 · SAVE-01D0

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01D0 — 신규 저장 시스템 제품 적용 및 활성화 설계                                                                                                                        |
| 기준 main | `121a1fded7e536f353752da9e42a8dfa4f689060` (PR #144 병합, [main CI 및 all checks pass](https://github.com/armydoyun/sudoku/actions/runs/49031319384) 성공)                   |
| 상태      | [활성화 설계](../SAVE_01_ACTIVATION_BLUEPRINT.md) 작성 완료. 조율자 독립 검토 및 지원 환경·비용·복구·활성화 정책 승인 대기                                                   |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

## 직전 작업 · SAVE-01C1

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01C1 — BFCache 복귀 시 권위 재검증 전 쓰기 차단                                                                                                                         |
| 기준 main | `7e718805c611bfb832decb5ba473e0c74dc7c9ae` (PR #143 병합, 원격 main 및 [전체 CI](https://github.com/armydoyun/sudoku/actions/runs/48979531815) 성공)                         |
| 상태      | C4 P1 수정 후 네이티브 BFCache에서 다른 탭 원문·revision 2 보존. 표적 45/45, 변이 4/4 검출, 배포 바이트 동일. 병합 CONDITIONAL, 활성화 FAIL                                  |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

[검증 계획과 결과](../SAVE_01_RESULT.md)

## 직전 작업 기준

| 항목      | 값                                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task      | SAVE-01B2B3 — 호환성·성능·통합 검증 ([설계](../SAVE_01B2_BLUEPRINT.md) §4.4)                                                                                                 |
| 기준 main | `d54393ba28e7e4f13d0c9897cf3c78dbf05781cd` (PR #142 병합, 원격 main 확인)                                                                                                    |
| 상태      | 조율자 CONDITIONAL 후속 구현·표적 회귀 11개 및 Chromium 네이티브 BFCache 표본 확인. 검토 기준은 `15daf335325a6c6702dfbc83703acd719ccd7680`                                   |
| 다음      | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지. |

## 조율자 독립 검토 후속

- P1-1: focus·visible visibilitychange·storage에서 IDB head를 읽고, persisted pageshow에서는 전환 원본과 marker까지 재확인한다. Chromium의 실제 탭 focus와 storage 통지, 합성 visibilitychange·pageshow 및 장애 주입을 제품 시작 경로에서 검증한다. 메뉴의 이전 Game 참조와 실제 플레이를 구분하고, 미저장 판의 원문 기준을 보존한다.
- P1-2: 정산된 IDB 연습 판을 슬롯별로 기억한다. 교체가 정산되면 이전 Game의 늦은 저장을 막고, 같은 객체의 명시적 재개는 허용한다. 이전 판의 정상 저장과 실패한 대기 작업 두 경우에서 교체 판의 원문·revision 보존을 검사한다.
- 후속 재현·수정·시험 및 SAVE-01C의 남은 검증은 [결과 문서](../SAVE_01B2B3_RESULT.md#조율자-독립-검토-후속--conditional)에 기록했다.

## B2B3 체크포인트

- B2B1의 재현 기록에 따라 취소 신호를 기존 쓰기 가드와 상태 통지에 연결한다. 권한 폐기는 잠금 해제보다 먼저 적용된다. 일반 제품은 협력 lease를 사용하지 않는다.
- [Draft PR #143](https://github.com/armydoyun/sudoku/pull/143) 생성 뒤 Chromium 표적 시험 2개 통과. 전환을 마친 일반 Game의 늦은 저장이 원격 head를 덮어쓰는 결함을 재현하고, IDB 현재 칸에서 교체된 Game을 명시적으로 다시 열기 전까지 쓰기에서 제외했다.

- R0/R1 환경 기준과 R2 실제 탐색 기록 추가. Chromium HTTP(S)·두 PWA 경로의 저장 성공, 비보안 HTTP의 협력 시작 보류, Firefox/WebKit 설치와 `file://` 환경 제약 확인. 브라우저 자체 탐색에서 협력 LS·IDB의 실제 BFCache 복귀를 관측했고 복귀한 LS의 이전 lease 쓰기 거절을 확인했다. [BFCache 원자료](../evidence/save-01b2b3/bfcache.json)
- [결과](../SAVE_01B2B3_RESULT.md) · [환경 원자료](../evidence/save-01b2b3/compat.json)

## B2B3 장애·증거·성능 체크포인트

- R3/R5의 Chromium 네이티브 blocked/versionchange, 제한된 quota, 기본 256개 증거 한도 확인. 자연 quota 초과는 자원 상한 안에서 관측되지 않았다.
- [결과](../SAVE_01B2B3_RESULT.md) · [원자료](../evidence/save-01b2b3/faults.json). R4 제품 비용의 [표본과 트랜잭션 원자료](../evidence/save-01b2b3/product-bench.json) 및 R6 상태별 동작 정책을 기록했다.
- 로컬 lint·typecheck·format:check·unit(616개)·build·build:pages 통과. [브라우저·CI 확인](https://github.com/armydoyun/sudoku/pull/143/checks) · [SAVE-01C 인수인계와 사용자 승인](../SAVE_01B2B3_RESULT.md#사용자-승인-항목과-save-01c-인수인계)

## 이전 기록 · B2B2 후속 보완 (Antigravity 인수인계, 조율자 CONDITIONAL)

- 인수인계: PR #142 head = `armydoyun/sudoku:claude/confident-tesla-d5wmtw`(명시된 저장소·브랜치와 일치), 원격 HEAD `03e065f`가 마지막 확인 HEAD와 같았고 작업 트리는 깨끗했다(미커밋·미푸시 변경 없음).
- 환경 제약: 이 환경은 npm 레지스트리에 닿지 않아 `npm ci`가 실패했다(`EAI_AGAIN`). `eslint`·`tsc`·pinned `prettier`·`esbuild`는 로컬에서 실행하지 못한다. 브라우저 시험은 Python 패키지가 가진 playwright-core 1.65.1(저장소 고정 1.63.0과 다름)과 시스템 Chrome으로 돌렸다. lint·typecheck·build와 최종 판정은 CI에 의존한다.
- 체크포인트 2: P1-1~P2-2 구현·시험·변이 5종 검출 완료, 결과는 [결과 §9](../SAVE_01B2B2_RESULT.md). 저장 관련 브라우저 시험 전부 통과. lint·typecheck·build·esbuild/typescript 단위 시험은 로컬 불가(미검증) — CI 확인 대기. 남은 일: 최종 HEAD CI 성공 확인 → PR 제목·본문 갱신 → Draft 해제(자동 병합 금지).
- 최종 보완(조율자 후속, 1a470c3 이후): P1-3A(settle이 읽은 pending을 소비만 하도록 `prepared=true`)와 P1-2A(receipt fallback 작성자 검증) 구현, 새 시험 4개·변이 M11/M12 검출. 결과 [§10](../SAVE_01B2B2_RESULT.md). 남은 일: 최종 HEAD CI 확인 → PR 본문 갱신. 자동 병합·B2B3 금지.
- 단언 변경(완화 아님, 계약 명시): `confirm`은 작성자(tab)가 맞아야 한다. 기존 시험 3곳이 다른 tab의 새 연결로 confirm하던 부분을 같은 작성자의 새 연결로 바꾸고, 다른 문서가 confirm하면 `evidence-owner`로 거절하는 단언으로 바꿨다.

## B2B2 선택 요약

- 후보 C(IDB 내부)에서 **같은 `save` 저장소의 작업별 최소 레코드 `intent:<id>`**를 선택한다. 스키마·DB 버전 변경이 없고 head를 복제하지 않는다.
- 쓰기 전에 `pending`을 먼저 커밋하고, 계획·guard·head put은 같은 트랜잭션에서 레코드를 `committed`(또는 head 불변의 `noop`)로 바꾼다. 레코드가 `pending`일 때만 커밋할 수 있으므로 폐기(`revoked`)와 늦은 커밋은 IDB 트랜잭션 순서로 원자적으로 갈린다.
- 재시작 보고(`inspectIntents`)와 명시적 `resolveIntent`(revoke/acknowledge)는 자동 호출·UI가 없다. 복구 내보내기 입력(`memoryRecovery`·`snapshotRecovery`)은 IDB·전환 원본·메모리를 병합하지 않고 나란히 둔다.
- 비교·변이·한계·B2B3 인수인계와 승인 항목은 [SAVE-01B2B2 결과](../SAVE_01B2B2_RESULT.md).

## 이전 작업(B2B1) 기록

## B0 호출 경계

- `main.js`는 localStorage store를 만든 직후 동기 `previewRecovery`를 호출한다. 이 메서드는 메모리 projection만 바꾼다. 저널이 있으면 `keepAsync`와 `transaction`으로 복구를 예약한 뒤 session을 조립한다.
- `store.js`의 `transaction`은 `sudoku.storage`에서 복구·계획·commit을 동기적으로 실행한다. 기존 제품에는 잠금 거절 시 무잠금 재실행이 있다. 공개 동기 commit/recover/quarantine과 즉시 protect도 쓰기 경계다. retry와 pagehide는 같은 API에 뒤늦게 도착할 수 있으며 session.leave는 재열기 시 게임 저장을 막는다.
- `storage.js` 직접 쓰기 중 glossary의 `techniqueTier`는 독립 선호값이다. `backup.js`의 v1/v2 키 범위에는 저널·revision·legacy가 빠지고 JSON 원문의 표현 차이도 유지되지 않는다. 가져오기는 store transaction을 쓴다.
- `save-authority.js`는 신규 DB 생성 중단과 기존 DB의 head 소실을 현재 missing-head로 접는다. `save-head.js` 검증·IDB readonly 완료·`idb-store.js`의 held/recovery와 session 정산은 시작 경계에서도 유지한다.
- B1 전파 모델에서 Web Lock이 풀린 뒤에도 다른 탭에 아무 값도 도착하지 않거나 revision만 도착할 수 있었다. marker, revision, 잠금만으로 최신 localStorage 원문을 증명할 수 없다. [기준선](../SAVE_01_BASELINE.md) · [#140 결과](../SAVE_01B2A_RESULT.md)

B2B2는 영속 작업 증거와 재시작 복구, B2B3는 호환성·성능·통합 검증을 맡는다. main CI는 Pages 자동 배포를 실행하므로 일반 제품 경로의 사용자 저장 권위 활성화는 별도 승인 대상이다. AICO-08B 등 다른 작업의 인수인계는 [로드맵](ROADMAP.md)을 따른다.

## B1 생성 없는 탐색

- 고정 DB의 신규 upgrade를 중단하고 open 요청의 AbortError를 확인한 경우만 부재다. 기존 head 소실, 구조·형식·manifest 이상, 권한·blocked·버전·시간 초과는 각각 보류 증거다.
- 시작 선택표는 marker의 부재·거부·형식 오류·정상 epoch를 구분한다. 정상 head와 marker epoch가 일치할 때만 IDB 후보, 둘 다 부재일 때만 legacy 후보다. 두 저장소 삭제와 신규 설치는 구별할 수 없다.
- Chromium의 충돌·삭제·오류 행렬과 생성 없는 탐색, typecheck 통과. 실제 legacy 쓰기 권한은 B2에서 결정한다.

## B2 협력 탭 전환 경계

- A의 기존 lock 안 marker 재확인은 B1 전파 모델의 stale view에서 쓰기를 허용했다. IDB 재확인은 비동기 transaction에 넣을 수 있지만 직접 commit/recover/quarantine까지 같은 방법으로 보호하려면 동기 계약 변경이 필요하다.
- B의 공유 세션 lease를 선택했다. migration은 같은 이름의 배타 mode, legacy transaction은 별도의 기존 `sudoku.storage`로 직렬화한다. 권한을 먼저 폐기한 뒤 lease를 풀고 대기 작업을 실행 시점에 다시 막는다. 협력 store에서는 잠금 거절의 무잠금 경로를 막았다.
- startup 경쟁, 지연된 저장·retry·동기 쓰기, stale marker, 두 공유 lease의 독립 transaction, 잠금 거절·미지원·취소 및 문서 종료를 Chromium에서 확인했다. B1 전파 모델 포함 단위 13개 통과.

## B3 명시적 migration 및 원본 보호

- 사용자 확인과 별도 exact raw 사본을 입력으로 요구한다. 배타 lease에서 시작 증거를 재확인하고 전체 원문과 키 목록을 대조한다. 복구는 사본에서 기존 저널 함수로 실행하며 revision만 앞선 저널과 게임 범위 밖 쓰기는 보류한다.
- 새 epoch의 head와 복구 전 원문을 같은 IndexedDB versionchange에 쓴다. 새 연결에서 두 레코드를 읽어 전부 비교하고, 현재 localStorage 원문과 marker까지 다시 확인한 뒤 marker를 쓴다. 게임 원문은 수정하거나 삭제하지 않는다.
- Chromium 표적 11개 및 typecheck 통과. 실제 초기화 abort, quota 주입, 취소, 재조회 실패, marker 실패 후 보류, 두 탭 migration과 다른 epoch 초기화, 공백·null·손상·내부 키 보존과 타 게임·독립 선호값 비간섭을 확인했다.

## B4 제품 시작 경로와 표적 검증

- 소스 시험에서만 main의 store 생성 블록을 치환했다. 실제 제품 UI에서 명시적 전환, Web Locks 접근 거절 상태의 IDB 게임 저장·내보내기, pagehide의 협력 쓰기 권한 폐기와 일반 진입의 IDB open 0회를 확인했다.
- D의 읽기 전용 사본을 확인했다. revision이 그대로여도 정확한 원문과 키가 다르면 이력을 분리하며, 아직 전파되지 않은 변경은 확인할 수 없음을 테스트에 남겼다.
- 전환 쓰기 경계 제거·missing-head 오분류·marker 실패 후 fallback의 세 변이를 모두 검출했다. 결과와 한계는 [SAVE-01B2B1 결과](../SAVE_01B2B1_RESULT.md)에 기록했다.
- [PR #141](https://github.com/armydoyun/sudoku/pull/141)의 최종 HEAD 검사 성공 후 Draft를 풀고 조율자 독립 검토를 기다린다.

## 조율자 검토 후속 (b2364b7, CONDITIONAL)

- P1: D 보류의 IDB 사본을 정상 head 검증과 분리했다. `readRecovery`(생성·변경 없음)가 head와 `migration-source`를 한 readonly 스냅숏으로 읽고 `save-entry.js`가 각각 독립 판정한다. marker·epoch가 모두 일치할 때만 `idb.head`/`idb.original`을 채우고, 아니면 `idb.recovery` 증거와 `mismatch`로 분리한다. 표적 13개(`tests/browser/save-recovery.test.mjs`)는 수정 전 전부 실패한다.
- P2: 공유 lease 폐기 뒤 `store.status`가 다음 쓰기 전까지 `clean`으로 남음을 확인했고 B2B3 인수인계로만 기록했다. 결과·한계는 [SAVE-01B2B1 결과](../SAVE_01B2B1_RESULT.md).
