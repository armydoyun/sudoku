# SAVE-01 — 다중 탭 저장 일관성 안정화

상태: PROPOSED. 기준 main `c8e830bc5488e083f03202d37caab58e8ea8b745` (08A PR #135 병합). AICO와 별도 제품 결함 수정 트랙이다. SAVE-01 완료까지 08B 및 UI-03~06 착수 보류. 08A의 역사적 기준 SHA와 수치는 변경하지 않는다.

## 1. 문제 및 증거

[AICO_08_BASELINE §11.2](AICO_08_BASELINE.md), 실패 run [48447129837](https://github.com/armydoyun/sudoku/actions/runs/48447129837). `tests/browser/storage.test.mjs:199`의 238행(동일 시도 동시 완료 시 중복 안내 정확히 한 번) 기대 1, 실제 0. 08A 제품·시험·빌드 무변경. 원래 시험 HEAD 6/80, 기준 1/80 실패(병렬 부하), 진단 4/192 실패. 뒤 탭이 잠금 획득 후 옛 attempts·rev를 읽어 두 탭 모두 duplicate:false 및 n=2를 기록했다. 관측된 잠금 간격 0.6·3.0·4.4ms. 같은 값을 덮으므로 해당 사례에서 wins와 attempts 개수는 1로 남았다. 실제 사용자 발생률이나 서로 다른 완료의 손실은 아직 측정하지 않았다. 결과 카드 전에 문구를 채우므로 대기 시점 변경으로 해결할 문제가 아니다. 다른 reload 간헐 실패는 별도(원인 미확정).

HTML 표준은 multiprocess agent cluster 간 localStorage 동기화/잠금을 규정하지 않는다([Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html)). [Web Locks](https://www.w3.org/TR/web-locks/)의 같은 storage bucket 내 상호 배제와 localStorage의 관측 최신성은 별개다. [IndexedDB](https://www.w3.org/TR/IndexedDB/)는 한 DB의 transaction 내 원자적 작업을 제공하지만 localStorage와의 원자적 이중 쓰기나 절대적인 물리 내구성을 보장하지 않는다. strict durability는 지원 범위와 비용을 실측한다. file:// 저장소 공유 범위는 브라우저별로 직접 확인하며 일반 웹 origin과 같다고 가정하지 않는다.

## 2. 현행 계약 및 경계

- K5/K8/K1/K7/K11, [계약 색인](contracts/README.md), UX_SESSION_HANDOFF S04/S06. `js/app/store.js`의 seen/guard, rev {n,tab}, journal {expect,next,writes}, stuck/unsafe, recover/previewRecovery, commit/transaction, keep/keepAsync/retry/drop/resolve 및 clean/dirty/failed/conflict 상태를 보존. 읽지 못한 원문·저널 격리, 다중 키 전환, 실패 시 rollback 및 재시도, no-op/revision/시도 ID 계약 유지.
- `transaction` 246~273행: recover→plan(read)→commit. locks.request 거절/예외 시 job을 잠금 없이 실행하는 경로도 조사. 신규 일관성 모드에서 실패한 transaction을 같은 쓰기로 무조건 재실행하거나 무잠금으로 재진입 금지.
- `main.js` 60~63행: createStore→previewRecovery→비동기 journal 전환. 이어지는 session 초기 읽기와 storage 이벤트(1015행)·pagehide/leave·백업의 관계가 중요하다. `persistence.js` protect/quarantine와 backup, session의 모든 쓰기, 동기 commit/recover 공개 경로, glossary의 techniqueTier 원시 load/save 등 실제 소비처와 우회 쓰기를 조사. 선호값을 게임 기록 쓰기로 오인하지 말고 분리 여부 명시.
- 기존 localStorage key/JSON, v3/v4, 백업 v1/v2 및 손상 원문, 같은 origin의 다른 게임 비간섭, 단일 파일 file://, Pages/PWA, 네트워크 없는 실행, 저장 거부 중 플레이 및 백업 가능을 유지. 이전 버전 탭·서비스 워커 교체·이전 HTML·저장소 일부 삭제/초기화와 새 프로토콜 동시 사용은 별도 계약을 반드시 설계. 새 저장소가 필요하면 기존 데이터의 안전한 import/export·전환·실패 복구와 downgrade 한계를 먼저 정한다. 자동 삭제/덮어쓰기 금지.
- Sudoku 자체 디자인 규칙, core 순수성, AICO-07 실행 의존 계약, 기존 UI/해법/생성/연구 유지. 정상 저장 동작은 보존하되 실제 경쟁 결함과 검증된 실패 처리만 수정한다.

## 3. 후보 설계 및 선택 gate

A. sleep, storage 이벤트 수신만 기다리기, rev 번호만 확인, lock 추가/기존 retry 반복: 기각. 최신성·모든 키의 일치·crash recovery 증명이 없다. 메시지 수신/순서만으로 durable state를 증명하지 않는다.

B. 기존 localStorage 주 저장 + IndexedDB 조정 레코드: 최소 변경 우선 조사. 단순히 쓰기 후 마지막 rev를 IDB에 기록하는 §11.2 제안은 승인하지 않는다. localStorage 쓰기 전 durable intent/세대/트랜잭션 식별자를 먼저 남기고, 변경 키·삭제·기대 원문(필요한 rollback 정보) 및 완료/미완료 상태의 복구 절차를 정의해야 한다. 각 crash cut에서 다음 작성자가 안전한 상태를 결정할 수 있고 rev뿐 아니라 읽을 모든 관련 키 및 저널의 일관된 최신 snapshot이 확인돼야 한다. 바깥 쓰기/기존 탭/동기 읽기/원문 격리/저널 복구를 포함한다. 두 저장소가 불일치하면 안전하게 중단/재복구하며 모호한 상태에서 새 커밋을 허용하지 않는다. 제한된 대기 후 실패 및 메모리 보존은 가능하나 시간을 안전성 조건으로 쓰지 않는다. intent를 남기기 전에 quota 실패하면 원본 무변경; 적용 후 마커 갱신 실패, abort/탭 종료, journal 제거 실패, 단일 키 쓰기 및 no-op도 표로 설계. 무한 journal/메타데이터 누적 금지.

C. IndexedDB 단일 권위 저장소 + 필요한 동기 읽기 snapshot/호환 표현: B가 안전성/복잡도/성능 gate를 만족하지 못하면 비교. readwrite transaction 하나에서 권위 snapshot의 읽기→계획→쓰기→완료를 처리(임의 await로 transaction inactive가 되지 않게). IDB complete 이전에 성공 처리 금지. localStorage mirror는 권위가 아니며 섞어 읽지 않는다. 기존 startup·동기 read/commit·seen/guard·백업·장애·migration·구버전/fixture 호환 비용이 큼. 대규모 전환은 자동 승인하지 않는다. 테스트용 기존 localStorage 직접 주입을 무작정 새 테스트로 바꿔 통과시키지 않는다.

D. 안전한 single-writer/degraded mode: API 제한 환경의 대안. Web Locks/IDB를 지원하지 않거나 차단, file://, DB blocked/versionchange/abort/삭제, quota와 잠금 요청 실패를 구분. 일관성 보장 모드의 다른 탭이 있을 수 있을 때 예전 무잠금 쓰기로 조용히 강등하지 않는다. 보장 불가능한 환경에서 안전하게 저장 보류·failed/conflict·메모리/백업·명시적 복구 제공. 기존 file:// 정상 저장 및 재열기, Web Locks 없는 환경의 기존 테스트 계약을 유지할 수 있는지 실험; 불가능하면 제품 정책 변경 승인 전 구현 보류. 기존 버전 탭은 새 프로토콜을 따르지 않으므로 완전한 혼용 보장은 주장하지 않는다.

선택 기준: 데이터 손실 방지가 첫째, 기존 정상 계약 보존이 둘째, 구현·검증 복잡도 및 비용이 셋째. A 세션에서 실제 작동하는 작은 임시 PoC와 장애표를 비교하고 조율자가 한 후보를 승인하기 전 제품 코드 구현 금지. 모든 후보 실패 시 보고 후 중단한다. 하나의 backend 권위와 명확한 실패 처리를 우선하며 범용 DB 프레임워크·불필요한 adapter 계층은 만들지 않는다.

## 4. 작업 세션

### SAVE-01A — 재현 기준선·설계 검증 (Opus High)

A1. 위 원인과 기존 재현을 확인. 실제 store/read/commit/recover/previewRecovery/keepAsync, session/backup/persistence, startup/storage listener/leave 및 직접 쓰기/테스트 주입을 추적해 소유·호출·저장 키·동기/비동기·guard·중복 ID 계약 표를 작성. 최신 제품과 실패 기준의 blob/배포 동일성 확인. 기존 CI 로그 및 §11.2를 인용하되 자체 측정과 구분.
A2. 실제 브라우저/테스트에서 두 탭 동시 동일 시도 및 서로 다른 시도·기록/보관함 갱신, 같은 칸 guard 경합을 재현. 잠금은 직렬이어도 읽기 값이 늦는 상황을 두 독립 localStorage view와 명시적 propagation scheduler로 결정적으로 모델링(단일 공유 Map은 이 실패를 못 표현). 기존 코드에서 실패함을 증명. 진단 로그·원문 fixture에는 실제 개인정보 없음. 실제 브라우저 stress는 정해진 횟수(예: 기준 80회와 선택 PoC 80회, 환경/병렬도/실패 유형 동일 기록), 실패 0만으로 완전성 주장 금지. 실패 재현/미재현·탭 격리 방법을 기록.
A3. B/C/D의 작고 격리된 임시 PoC로 안전성·crash cut·fallback·동기 startup·quota·기존 데이터 전환·old/new 혼용·file:// 및 실제 브라우저 지원 검증. 지원 조합별로 어떤 쓰기가 허용되는지 표 작성. 사라진/깨진 IDB 레코드·localStorage만 삭제·둘 다 삭제·동일 n 다른 tab·revision 먼저 도착/부분 키 최신·중간 탭 종료·동시 초기화·lock reject를 고려. 정확한 authority, 진입/커밋/복구 선형화 지점, 상태 전이와 재시도 멱등성, 현재 실패 후 백업/복원 경로를 설명. PoC 제품 트리에는 반영하지 않으며 신규 런타임 패키지 금지.
A4. `docs/SAVE_01_BASELINE.md`에 계약·기존 실패의 결정적 재현 방법/작은 시험 또는 개발용 도구(통과하는 진단 시험만), 비교 결과·기각 이유·선택 후보의 구체 프로토콜/변경 범위/비용/실패표·검증 계획 작성. 제품 JS/CSS/HTML/build 및 기존 시험 불변. 승인 대기.

### SAVE-01B — 승인 프로토콜의 최소 구현 (Opus High)

A 승인 범위만. store의 전환·복구·startup 계약을 필요한 만큼만 바꾸고 session/backup 호출자는 가능한 한 기존 Plan·결과/status 유지. 안전성 실패를 정상 완료로 처리하지 않으며 메모리의 Game/진행/미저장 backup 보존. 성공/실패가 불명확하면 동일 시도 재실행 시 멱등성·guard를 보장. 기존 데이터 변환/동기화는 승인 프로토콜에 따르고 삭제/강제 초기화 금지. 제품 변경 전 재현 가능한 결정적 회귀 시험을 확보하고 구현 후 통과시킨다. 기존 테스트 이름/단언·fixture의 의미를 유지. 환경 차이에 따라 시험 준비 경로 변경이 필수라면 조율자 승인 및 기존 검출력 대조. 작은 fault injection(단계별 abort/탭 종료/일부 쓰기 실패·저장소 거부·stale snapshot)과 실제 브라우저 다중 탭 테스트 추가. 제품 UI 변경은 실패 표시를 보존하기 위한 승인된 최소 범위만. 신규 런타임 의존성 없음.

### SAVE-01C — 독립 검증·배포 판정 (Opus High)

결정적 모델에서 기존 버그와 주요 실패 변이를 검출하고 원복. 실제 기존 storage.test의 동시 완료/오래된 탭/guard, 다른 시도 완료 모두 보존, backup import 중 경쟁, 저널/장애/미저장 backup, IDB/Locks 각각 거부 및 file://, 기존 버전/legacy·PWA 업데이트, 시작/reload/leave와 여러 탭 sync, 다른 게임 키 불변 확인. 기준/HEAD 같은 조건으로 실제 stress 및 실패율·전환 latency/초기 로딩·쓰기량·저장 용량·배포 크기 비교(측정치와 환경 한계 명시). 실제 Chromium에 더해 가능한 Firefox/WebKit·file:// 지원 확인(미검증 브라우저는 명시). 무한 대기/재시도 없음. 결정적 시험 + 목표 스트레스 실패 0 + 기존 전체 CI를 함께 요구(확률 0을 증명하는 것은 아님). 미해결 데이터 손실/안전성 실패는 병합 차단. 결과 `docs/SAVE_01_RESULT.md`, K5/K8·FEATURE_MAP·OVERVIEW·README 등 현행 문서 갱신. SAVE 종료 후 조율자가 최신 병합 SHA에서 08B 비교 기준을 다시 측정하고 08A 역사 자료와 SAVE에 의한 변화는 구분한다.

## 5. 모든 세션의 검증 및 운영

첫 변경 commit/push/Draft PR 후 정식 시험, 체크포인트마다 CURRENT 갱신·commit/push, 같은 PR, final HEAD lint/typecheck/format:check/full unit/browser/build/build:pages 및 all checks pass 뒤 Draft 해제. 사용자 수동 병합. AICO 기준 601 unit/198 browser, 단일 469,390B·Pages 469,446B·SW f0cdc3d1e3eb (A에서 재확인). 800KiB 제한, core/hint/생성/설명 기준 1,418+24·참조 7·전문가 55, 기존 86 DOM 및 43 화면 지문 중 실제 저장 결함 교정과 관계없는 결과 보존. 정상 저장 경로와 실패 UX 변화는 의도와 실제 원인을 구분하고 필요시 새 기대값은 승인된 수정만. timeout 증가·고정 sleep·retry/skip·허용 목록으로 결함 숨기기 금지. 기존 간헐 실패는 재현/원인/인과를 분류하고 성공 한 번으로 해결 주장 금지. 구현/검증 미실행·한계 기록. 연구 중단·베타 기본 OFF. 08B/C/09 및 UI 개편 자동 착수 금지.
