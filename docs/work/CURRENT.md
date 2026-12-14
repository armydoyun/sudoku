# 현재 작업 스냅숏

| 항목           | 값                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Task           | SAVE-01D3 — 저장·복구·전환 UX (기존 디자인 시스템 안)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 기준 main      | `1eba0eb0fa8a8a7e5a38240bf162978e27b953cd` · PR #147 병합 · 기준 main CI 성공                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 브랜치 / PR    | `claude/blissful-euler-w34euy` · Draft PR(아래 링크는 생성 뒤 갱신) · 자동 병합 금지                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 상태           | **D3 최종(R0~R6) PR #148 병합 완료. D4 설계 초안 작성·조율자 검토 대기.**  구현 범위 R0~R3A(상태 열 가지·복구 파일·다시 열기 보호·닫힌 세션 경계) · R4(명시적 저장 방식 전환 UX, 시험 전용 진입) · R4 후속(P1-6 epoch 동일성·P1-7 초기화 이후 재열기 경계·P2-5 일반 백업 회귀) · R5(접근성·반응형) · R6(공개 제품 비활성 최종 통합). 상세·시험 자료·한계는 [설계서 §10~§13](../SAVE_01D3_DESIGN.md). 공개 제품은 기존 localStorage 권위 그대로이며 IDB open 0회·전환 진입 없음·시험 전역 객체 없음을 배포 파일 기준으로 시험한다. 최종 검증 수치와 CI는 아래 "최종 검증" 행.                                                                                                 |
| R3A 결과       | **P1-3** CI `storage.test.mjs:199` 실패: R3 회귀가 아니라 기준 main `1eba0eb`에서도 CPU 부하로 재현되는 기존 localStorage 탭 간 가시성 지연(잠금 안에서 두 탭이 모두 낡은 값을 읽음). 단언은 그대로, 저장 구조는 건드리지 않았고 별도 처리 범위로 기록. **P1-4** 닫힌(leave) IDB 세션의 쓰기 접수 경계 `gated()`와 접수 뒤 닫힌 저장의 정직한 정산. **P1-5** `confirmation.kind`로 취소·기록 손상·권위 불일치·다른 대기 저장 실패를 구분(성공을 합성하지 않음). **P2-3** 이탈 경고 등록을 실제 미저장·미확정 진행과 일치. **P2-4**(조율자 추가 발견) 저장 중(`dirty`) 구간의 리스너 공백을 없앴다 — `show()`가 `syncGuard()`를 early return보다 먼저 부른다. |
| 다음           | 조율자 최종 검토·병합 판단. D4(실제 시작 통합)와 E는 시작하지 않았다 — 해결·독립 검증할 사항은 [설계서 §13.6](../SAVE_01D3_DESIGN.md). PR #148은 Draft 유지, 자동 병합 금지.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| R4 이력        | 조율자 R0~R3A PASS · R4 착수 승인(검토 HEAD `d96c14a`) → R4 구현·시험(전환 순서 `js/app/save-switch.js`·안내 창 `js/ui/save-switch.js`·`onSwitch` 진입·`retire()`) → 조율자 R4 CONDITIONAL(검토 HEAD `2401c03`: P1-6·P1-7·P2-5, R5·R6 지시).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 최종 보완 결과 | P1-6 전환 성공은 이번 `migrateSave`의 epoch와 시작 판정이 고른 head의 epoch(`store.display.epoch`)가 같을 때만 · P1-7 초기화 이후 보류에는 일반 "다시 열기"를 내지 않고 새 문서의 시작 판정을 앱이 정하지 못한다고 말함(초기화 실패에서 DB·marker가 남지 않으면 새 문서는 옛 방식 후보가 되는 한계는 현재 구조에서 해결 불가 — 조율자 결정 필요, 설계서 §13.2) · P2-5 일반 백업 시험을 실제 선택·확인·복원·v1/v2·전환 원본/복구 파일 거절로 교체 · R5 실제 결함 1건(전환 창의 늦게 끝난 파일 확인이 새로 연 창에 반영) 수정 · R6 공개 제품 비활성 시험 4건.                                                                                                  |
| 최종 검증      | 로컬(코드 최종 `a2f93bb`, 이후는 문서만): eslint 0 warnings · tsc · format:check · unit 654 통과 · browser 394 — 첫 전체 실행에서 1건 실패(`save-recovery-file` "a peer saves while collection is pending…", 두 탭 사이 localStorage 가시성 지연 유형 · 이 파일은 main과 동일하고 단독 3회 통과), 같은 코드의 재실행에서 394/394 통과 · `build`·`build:pages` 성공. 시험을 완화하거나 건너뛰지 않았다. CI 결과는 PR #148 최종 HEAD 기준. 확인하지 못한 환경: 실제 스크린 리더·실기기 터치·Chromium 외 브라우저·가로 방향 전환 창([설계서 §13.4](../SAVE_01D3_DESIGN.md)).                                                                                    |
| 범위 메모      | 지시는 R0~R2(최초) → R3 → R3A → R4 → 최종(R4 후속·R5·R6) 순으로 받았다. 실제 활성화·강제 인수·증거 정리·자동 복구·자동 fallback·저장 스키마 변경은 하지 않았다. 앞선 기록의 `save-authority` 회귀(R2의 `const requestRecovery`가 시험 조립 구간 안에 있던 문제)는 해결됐고 이력으로 남긴다. R3A P1-3의 CI 실패(기존 localStorage 탭 간 가시성 지연)는 숨기거나 시험을 완화하지 않았다.                                                                                                                                                                                                                                                                       |

## SAVE-01D4 설계 기준

- D3 병합 main: `cc748223f25180968df6af84e6aa7f3db5c45b81`.
- D4 목표: 실제 `main.js` 시작 조립에 `startSave()`를 연결할 수 있는지 비공개 검증 산출물에서 검증하되, 공개 제품은 기존 localStorage 권위와 IDB open 0회를 유지한다.
- 핵심 미결: 초기화 실패에서 DB와 완료 marker가 모두 없으면 신규 설치와 구분할 수 없다. 현 스키마 유지(A)를 기본 설계로 두고, 사전 시도 증거(B)는 별도 저장 프로토콜·스키마 승인 없이는 구현하지 않는다. D4-0에서 조율자 승인 후 구현 범위를 확정한다.
- [SAVE-01D4 설계](../SAVE_01D4_DESIGN.md).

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
