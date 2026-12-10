# SAVE-01A — 다중 탭 저장 기준선

**판정 · 구현 승인 보류.** 기존 저장소의 읽기 최신성 결함을 실제 제품 함수로 결정적으로 재현했다. B의 durable intent는 협력하는 작성자의 중단을 복구했으나 구버전 쓰기를 보호하지 못했다. C의 단일 IndexedDB 트랜잭션은 같은 DB에 참여하는 작성자의 중복 완료·갱신 손실·guard 경합을 처리했다. 기존 HTML과 새 HTML의 무제한 혼용, API 거부 중 영구 저장, 무인 migration까지 기존 동작 그대로 보장하는 후보는 없다. **명시적으로 전환한 프로필의 C + 불확실할 때 쓰기를 보류하는 D**가 조건부 선택이다. 조율자가 그 제품 경계를 수용하기 전에는 01B를 시작할 수 없다.

## 1. 출처와 범위

- [#135](https://github.com/armydoyun/sudoku/pull/135)의 병합 SHA는 `c8e830bc5488e083f03202d37caab58e8ea8b745`, [#136](https://github.com/armydoyun/sudoku/pull/136) 병합 후 A의 main은 `e84465f11fc9bd94450755122ed7f6dba66d0f55`. [실패 커밋과의 트리 비교](https://github.com/armydoyun/sudoku/compare/bfb0a8f...e84465f)에서 달라진 경로는 Markdown 10개뿐이다. 제품·기존 시험·빌드 입력의 Git blob은 동일하다. 생성 배포물은 §6에서 별도 측정했다.
- **직접 확인** · [실패 job 원본](https://github.com/armydoyun/sudoku/actions/runs/48447129837/job/148813615553)의 browser 197/198, `storage.test.mjs:199` 시작, 238행에서 중복 안내 기대 1·실제 0. 결과 카드가 보이기 전에 문구가 설정된다. 보이는 시점을 늦추는 수정 근거가 없다.
- **08A 인용** · [§11.2](AICO_08_BASELINE.md#112-ci-실패--기존-제품의-다중-탭-경쟁-상태08a-변경과-인과-없음)의 Linux 4 vCPU, Node 22.23.5, Chromium build 1243. 원래 시험 HEAD 6/80·기준 1/80 실패, 진단 복사본 4/192 실패. 3건의 뒤 잠금은 앞 잠금 종료 0.6/3.0/4.4ms 후 시작했고 attempts=null, rev.n=1을 읽었다. 두 탭 모두 duplicate=false와 n=2를 썼다. 같은 시도라 승리와 ID 수는 1로 남았다. 서로 다른 완료 손실이나 실제 이용자 발생률은 당시 측정한 값이 아니다.
- 이하 **실측**은 이번 세션의 합성 fixture와 일회용 브라우저 컨텍스트 결과다. **설계**는 작동한 PoC를 제품에 적용하는 데 필요한 조건이다. 실측하지 않은 환경과 중단 유형은 **미검증**으로 표시했다.

## 2. 계약과 호출 경로

[K5/K8/K1/K7/K11](contracts/README.md), [S04·S06](UX_SESSION_HANDOFF.md), [기능 지도](architecture/FEATURE_MAP.md), [설계 §2~3](SAVE_01_BLUEPRINT.md)를 아래 소스와 대조했다. 키는 별도 표시가 없으면 `sudoku.` 접두사다.

| 소유자·진입점 | 읽기·쓰기 순서 및 소비 계약 |
| --- | --- |
| [storage](../js/app/storage.js), [store](../js/app/store.js) | storageArea는 열기와 시험 읽기 거절 시 null. read는 missing/ok/corrupt/denied와 exact text를 반환한다. JSON null과 키 부재는 text로 구별한다. read 자체는 seen을 바꾸지 않는다. note가 기준 원문을 기록하고 성공한 commit이 쓴 키를 갱신한다. text/raw는 실제 뷰를 읽고 예외를 null로 접는다. revision은 유효한 정수 n과 tab, 아니면 {n:0,tab:""}. 같은 n도 tab이 다르면 다른 revision. 이 관대한 기본값은 신규 DB 초기화의 근거가 될 수 없다. |
| transaction·직접 commit | busy++ 및 통지 → Web Lock sudoku.storage → **동기** recover → plan(read) → 내부 commit → 잠금 반환 → Promise 정산·busy--. plan=null은 성공/no value. 예외는 failed. 계획의 value는 commit 실패에도 있을 수 있어 result와 함께 판단한다. 잠금이 없거나 request가 던지거나 Promise가 거절되면 job()을 무잠금으로 호출한다. 사건이 불명확한 실패를 새 방식에서 이 경로로 재실행하면 안 된다. 공개 동기 commit은 recover 후 직접 commit, 공개 recover도 잠금을 직접 얻지 않는다. 제품의 일반 쓰기는 transaction, 직접 API는 단위 시험도 소비한다. |
| 키별 commit·보호 | safeToWrite가 unsafe 항목의 원문/보관 원소를 재검사해 격리할 수 있을 때만 진행. 쓰는 키와 guard 합집합을 읽어 denied 차단 → 모든 guard에서 text===seen 비교 → null 삭제/나머지 JSON 직렬화. 모두 동일하면 seen만 갱신, rev 불변. 다중 키는 {expect,next,writes} journal → 키 순서대로 적용 → rev → journal 제거. 단일 키는 journal 생략. rev 성공 뒤 정리 실패도 현재 commit은 ok. |
| rollback·recover·previewRecovery | 키 또는 rev 실패 시 이미 쓴 키를 역순 복원. 다중 키에서 복원이 끝나면 journal 삭제, 삭제 실패 시 expect=next인 원복 저널 기록 시도. 롤백까지 실패하면 남은 forward journal이 재실행될 수 있다. 단일 키는 롤백 실패 시 지속 복구 정보가 없다. recover는 denied 중지, 저널 없음은 stuck 해제, 잘못된/낡은 저널은 원문 격리 후 삭제(실패하면 중지). 현재 rev=next면 정리만, expect면 쓰기 재생·rev·정리. 재생 중 키 실패 시 stuck=writes가 read에 우선한다. preview는 유효한 expect와 다른 next에 한해 동기 overlay만 설치한다. rev가 먼저 전파되는 뷰에서는 next만으로 모든 키 반영을 증명할 수 없다. |
| keep 계열·상태 | keep은 동기 job 정산, keepAsync는 id별 최신 active job만 정산. 같은 id의 실패를 waiting에 보관하고 성공하면 대기·충돌 해제. 성공 후 대기 있고 충돌 없으면 microtask retry. retry는 중복 실행·교체된 job·active를 가려 snapshot의 대기를 순차 재실행한다. drop은 해당 waiting/active/conflict 추적을 제거(이미 실행한 부작용을 취소하지 않음), resolve는 첫 충돌의 waiting·conflict 해제. markConflict는 재시도 job 보존. 상태 우선순위 conflict > failed(waiting 또는 area 없음) > dirty(busy 또는 active) > clean, 변경 때만 통지. 단순 transaction 실패와 keep의 영구 대기 상태는 구별한다. |
| [persistence](../js/app/persistence.js)·[practice-slots](../js/app/practice-slots.js) | loadKept는 read→note→손상 원문 보호. protect는 우선 defer/unsafe 표시 후 별도 transaction 안에서 quarantine을 시도한다. readIn은 denied/격리 실패 시 throw. quarantine은 unreadable에 직접 put하며 별도 rev 증가 없음. 동일 key+text 중복 제거·최근 20개 유지, 손상된 격리 목록 자체의 JSON도 보존한다. restoreStored는 legacy attempt ID를 결정적으로 보충하고 버린 필드 보호. parseLibrary는 읽을 수 없는 원소 keep, 완료한 시도 제외. 연습/튜토리얼 칸의 손상 원문도 교체 전 격리한다. plan 내부 부작용까지 C의 같은 쓰기 집합에 넣어야 한다. |
| [main](../js/main.js) → [session](../js/app/session.js) | createStore → previewRecovery → 저널 있으면 keepAsync(journal, transaction(null 계획)). 이를 await하기 전에 createSession이 settings/records를 동기 loadKept, preserveLegacySaves 예약, attempts/current/library/course/skills/quiz 순으로 초기 투영. 읽지 못한 current는 원문 재확인 뒤 보관함에 추가. storage 이벤트는 0ms로 모아 sync, focus/visible도 sync. 저널 없으면 동기 readOtherTabs, 있으면 transaction 안에서 읽는다. pending과 화면의 같은 칸은 conflict 또는 메모리 보존. pagehide는 플레이 중 game.persist(); 명시적 재열기는 session.leave() 뒤 reload라 뒤늦은 진행이 다시 쓰이지 않아야 한다. 종료가 비동기 쓰기의 완료를 보장하지 않는다. |
| 판·완료·기록·학습 | saveSlot은 current/practice.<기법>/tutorial.<단계>에 exact-text guard. activate는 attempts/current/library 또는 연습 칸을 재조회하고 다른 진행을 보관, 강제 인수·취소·Game 동일성 유지. 삭제/재시작·실패·pin·resetRecords·settings·quiz는 session의 전환. [completion](../js/app/completion.js) planFinish는 attempts, 슬롯, 일반 보관함, records/course, 필요 시 history/skills를 읽고 한 번의 writes로 집계·이력·슬롯 제거/다음 연습·학습 기록을 결정. 최근 ID 50, 만료 시 stored와 슬롯·보관 소유권 검사. 이력 한도 500. finishGame은 pendingFinishes[id]와 첫 완료 시각 보존, 슬롯 job drop, keepAsync(finish:id). 성공 뒤에만 대기 삭제·winEpoch 증가. 실패는 메모리 score, retry 때 today는 재평가. [collections](../js/app/collections.js)의 즐겨찾기와 이력 제거도 transaction, 조회는 동기. |
| [backup](../js/app/backup.js)·[codec](../js/core/backup.js) | storedKeys가 **localStorage 자체**를 열거한다. export는 transaction 안에서 store.read 값을 모으고 overlay→makeBackup, 전환 실패 때도 메모리로 snapshot 재시도. export 전 game.persist(). overlay는 손상 current를 library로 보존, 대기 settings/current/각 연습·튜토리얼을 반영, pendingFinishes를 preserve=false로 백업 안에서만 재생. quiz 등의 모든 대기값을 포괄하는 overlay는 아니다. import는 v1/v2 검증 뒤 기존 백업 대상 키 중 없는 것은 삭제, unreadable 병합·중복 제거·20개 제한, 한 번의 transaction. preserveLegacySaves는 v3 current/library/practice를 legacy.v3에 최초 한 번 남기며 백업에서 제외. v3/v4 판과 알 수 없는 보관함 원소·다른 게임 키 보존. |
| 우회 쓰기·기존 시험 | glossary의 load/save(techniqueTier)는 독립 UI 선호값으로 백업 allowlist 밖. hint-preview의 확인 표시는 개발 견본 전용. 둘을 게임 권위에 편입하지 않는다. 제품 게임에서의 직접 put은 store의 rev/journal/격리 포함. 브라우저 시험은 Storage.prototype 장애 주입 및 current/attempts/저널 등의 직접 setItem과 키 열거·검사를 한다. 199행 시험도 시작 fixture와 만료 ID를 rev 없이 쓴다. 이는 정상 협력 쓰기와 다르며 외부 수정 검출력도 있다. 단위 store/session의 같은 Map은 즉시 전파 대조군이다. 기존 단언의 의미를 보존할 수 있는 전환 전/후 시험 배치는 별도 승인 대상. |

## 3. 결정적 재현과 실제 브라우저

**재현 절차.** main의 실제 createStore, createCompletion, createPracticeSlots, createPersistence, createGame을 사용한다. seed 5와 77, easy의 두 Game에 합성 ID lab-0, lab-1을 붙인다. seed revision {n:1,tab:"seed"}, current=첫 판, library=[두 판]의 JSON 원문을 두 Map과 최종 쓰기 기록용 Map으로 복사한다. 각 area는 자기 Map에서만 읽고 set/remove는 자기 Map과 최종 기록을 갱신한다. 공통 locks.request는 callback을 FIFO에 넣는다. A/B 양쪽 transaction을 등록하고 A callback을 끝까지 실행한 후 지정한 키만 A→B로 복사한다(삭제는 remove). B callback을 실행하고 두 Promise를 기다린다. 이동 횟수나 시간에 의존하지 않는다. 공유 대조군은 두 area가 최종 Map 한 개를 본다.

- 동일/다른 완료에서는 planFinish에 preserve=true, stored=true, completedAt=100, 고정 today를 넘긴다. 동일은 두 탭 모두 첫 Game, 다른 완료는 B가 둘째 Game을 끝낸다. 실제 read·plan·journal·commit을 통과한다. 동일 칸 시험은 양쪽에 최초 current 원문을 note한 다음 guard:[current]인 단일 쓰기를 낸다. 이 쓰기의 값은 A/B 합성 표식이다.
- 아래 **12개 조합 모두** enter A, exit A, enter B, exit B, 동시 실행 최대 1. 결과에서 이력·보관함은 최종 쓰기 기록 기준이다. 실제 브라우저의 모든 전파 일정을 모델링했다는 뜻은 아니다.

| B에 보인 A의 쓰기 | 동일 시도 B duplicate | 서로 다른 완료 후 ID / wins / history / 남은 보관함 | 같은 칸 B |
| --- | --- | --- | --- |
| 전부(공유 Map) | true | 2 / 2 / 2 / 0 | conflict, A 보존 |
| 없음 | false, 두 탭 모두 n=2 | 1 / 1 / 1 / 1, 먼저 끝난 lab-0 재등장 | ok, B가 덮음 |
| rev만 | false, B는 n=3 | 1 / 1 / 1 / 1 | ok |
| attempts만 | true | 2 / 1 / 1 / 0 | ok |

**실제 브라우저 실측.** Windows 10.0.26200, 사용 가능 논리 CPU 12, Node 22.16.0, 잠금 파일의 Playwright 1.63.0, Chromium headless shell 153.0.8010.12. localhost, 일회용 컨텍스트마다 두 페이지가 같은 seed를 확인한 후 Promise.all로 실행. 세 번째 새 페이지에서 최종 원문을 검사했다. 네 컨텍스트씩 병렬, 짝/홀 반복에서 기존/C 시작 순서를 교대했다. 기존은 native localStorage/Web Locks와 위 제품 계획, C는 같은 계획·입력·부하에 단일 IDB readwrite(strict). 비교 실험은 UI·강제 지연·재시도가 없다. 한 쌍에서 반환된 duplicate 수/guard와 최종 집계·이력·보관함을 검사했다.

| 시나리오 | 기존 실패/횟수 | C 실패/횟수 | 기존 p50/p95 ms | C p50/p95 ms |
| --- | --- | --- | --- | --- |
| 같은 시도 | 0/80 | 0/80 | 6.3 / 11.0 | 5.3 / 8.3 |
| 다른 두 완료 | 0/20 | 0/20 | 7.4 / 12.7 | 5.3 / 8.4 |
| 같은 칸 guard | 0/20 | 0/20 | 2.5 / 4.5 | 1.6 / 2.4 |

시간은 각 탭의 API 호출부터 결과까지(경합 대기 포함). 모든 행에서 관찰된 실패 유형은 없음. 별도로 **기존 원형 UI 시험** 199행을 변경 없이 4병렬 × 4회, 16/16 통과했다. 초기 Windows 경로 접근 오류로 build hook에서 멈춘 16개와 실행 환경 중단 배치는 UI 관찰에 포함하지 않았다. 작업 디렉터리를 드라이브 루트에 매핑하고 LF 체크아웃으로 원인을 제거한 뒤 정해진 배치를 실행했다. 어느 PASS도 기존 실패를 취소하거나 실제 손실 확률을 추정하는 자료가 아니다. 이번 서로 다른 완료 손실과 guard 우회는 전파 제어 모델에서 직접 확인했다. 실사용 브라우저에서 그 두 사례의 자연 발생은 미관측이다.

## 4. 후보 비교 및 장애 복구

| 후보 | 권위·쓰기 경계 | 증거와 판정 |
| --- | --- | --- |
| A · 잠금 추가, 이벤트·시간·rev 대기 | 기존 localStorage | §3의 rev 먼저 도착 대조군이 결정적 반례. 이벤트는 갱신 힌트로만 사용한다. 기각. |
| B · localStorage + IDB intent | 협력 작성자 전원이 같은 독점 잠금에 참여해야 하고 두 저장소를 대조해야 한다 | 격리 PoC에서 intent 이전/중간/완료 후 중단은 복구했다. 검사 이후 구버전 쓰기를 덮는 반례가 있고 읽는 키 전체의 별도 증거가 필요하다. 기존 자료와 쓰기 비용을 크게 복제한다. 기각. |
| C · IDB 단일 권위 | 같은 object store를 scope로 하는 readwrite 하나가 최신 상태를 읽고 계획·guard·격리·쓰기·삭제를 함께 commit | 격리 PoC에서 실제 transaction abort, 중간 탭 종료, 중복 완료, 다른 완료, 같은 guard, 중복 초기화 검증. 정상 IDB·명시적으로 선택한 권위 경계에서만 선택 가능. |
| D · 보류 모드 | 영구 쓰기 보류, 메모리 Game/대기 job/백업 유지 | IDB가 정상인 C에는 Web Locks가 필요 없다. 한 탭처럼 보인다는 이유로 기존 무잠금 저장을 선택할 수 없다. 단일 작성자임을 강제할 수 없는 환경에서 완전한 다중 탭 저장 지원은 불가능하다. D 단독으로 기존 영구 저장을 대체할 수 없다. |

HTML 표준은 서로 다른 agent cluster의 localStorage 관측 관계를 정하지 않는다. Web Locks의 상호 배제는 같은 storage bucket에서 협력하는 참여자에 적용된다. IDB는 겹치는 scope의 readwrite를 직렬화한다. strict durability를 요청해도 장치 파괴나 저장소 삭제에서 복구한다는 보장은 없다. [HTML Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html) · [Web Locks](https://www.w3.org/TR/web-locks/) · [IndexedDB §2.7](https://www.w3.org/TR/IndexedDB-3/#transactions)

### B에서 필요한 최소 상태와 반례

**설계.** IDB clean은 epoch·유일한 tx ID·{n,tab} 및 게임 전체 키 집합과 exact raw snapshot을 갖는다(동적 칸, 저널·격리·legacy 포함, 누락과 문자열 "null" 구별). 새 작업은 같은 배타 잠금 안에서 열거 결과·모든 읽을 원문을 clean과 대조해 메모리에 고정한다. revision만 일치하거나 일부만 최신이면 계획 불가. 고정 snapshot으로 guard·plan을 수행한다. 변화가 없으면 쓰지 않는다. 쓰기 전 IDB readwrite로 clean 세대를 조건 검사하고 **intent의 complete를 기다린다**. intent에는 epoch/tx/기준과 다음 rev, 변경 키별 before/after, 삭제 표식, 변경하지 않는 키의 비교 기준이 남는다. 각 키·삭제를 적용하고 rev를 마지막에 둔다. 같은 tx의 intent일 때만 IDB에 다음 전체 clean을 기록하고 complete 후 성공한다. 분석용 2키+rev fixture는 필드가 고정이고 모든 실제 제품 쓰기/열거를 구현하지 않았다.

| 중단·실패 지점 | 다음 협력 작성자의 행동 | 직접 관찰/한계 |
| --- | --- | --- |
| intent 전/intent 저장 abort(quota 포함) | 기존 clean 유지, localStorage에 쓰기 시작 금지 | 실제 IDB abort, 원문 A/B 보존. quota는 동등한 abort일 때의 추론 |
| intent만, 첫 키만, 삭제·rev까지 | epoch/tx 재확인. 변경 키는 before/after 중 하나, 그 외 모든 키는 기준과 같을 때만 after로 재생. 삭제는 remove. 실패하면 intent 보존·새 커밋 금지 | 각 cut에서 합성 a=A2, b 삭제, rev=1 도달. 두 번째 복구는 clean |
| 마지막 메타 기록 abort, clean 이후 | pending이면 위와 같이 재생. clean이면 전체 대조 뒤 통과. 역롤백 추측 금지 | marker abort 후 재생, clean 후 무변경 확인 |
| foreign 원문, 세대 충돌, 새 키, journal, 같은 n 다른 tab, rev만 일치 | 원문·intent 보존, failed/conflict. 자동 덮어쓰기 금지 | foreign-raw를 두 번의 복구 모두 보존. commit 후 rev만 맞추는 제안은 §3에서 실패 |
| 기존 HTML/직접 쓰기가 최종 검사 직후 변경 | 비교와 localStorage put 사이에 원자적 CAS가 없다. 두 프로토콜이 같은 키를 쓰며 양쪽 성공을 보장할 수 없다 | 검사 뒤 합성 구버전 쓰기를 한 번 삽입하자 B가 덮고 정상 clean을 기록했다. 다른 프로세스의 아직 도달하지 않은 값도 판별할 수 없다 |

최대 clean 한 벌 + pending 한 건(before/after 또는 차이와 기준 참조), 다음 승인 전 정리하므로 무한 누적은 없다. 비용은 모든 관련 키 O(S) 확인, 변경분 O(W), 최소 두 번의 durable IDB commit과 다수의 localStorage 쓰기다. 작은 B intent 135 UTF-8 B는 a/b/rev만 담은 크기다. 가변 키·백업 import에서는 원문 두 벌에 가까울 수 있다. 재생 중 localStorage 거절은 멈추고 intent를 남긴다. 지연된 뷰가 before를 보인다고 해서 실제 최신 상태도 before라는 증명이 없다는 점이 최종 기각 이유다.

### C에서 유지할 최소 프로토콜

1. **입장과 권위.** 전환된 데이터의 유일한 권위는 한 DB·한 object store의 검증된 head다. PoC는 {format, raw} 한 레코드를 썼다. 제품에 필요한 추가 필드는 epoch(명시적 신규/복원 때만 새 값), {n,tab}, 마지막 작업 식별자·결과 확인용 정보, 키 목록·무결성 검사용 버전이다. raw는 해당 Sudoku 게임 도메인의 exact JSON 문자열 사전이다. 삭제는 키 부재다. 비어 있는 신규 설치와 잃어버린 DB는 저장소만 보고 완전히 구별할 수 없다. 불명확하면 읽기/복구 선택 화면에서 정지한다. 다른 게임 키 또는 구 LS를 기본값으로 읽지 않는다.
2. **시작.** open/버전·형식·키 목록·필수 필드 검사 → readonly로 일관된 snapshot 확보 → complete → store·session·화면 초기화. 손상 원문은 그대로 보존한다. 동기 read/text/revision/seen 조회는 이 완결된 메모리 투영에서 제공한다. plan 내부의 중첩 read는 **현재 트랜잭션의 snapshot**에 바인딩한다. display snapshot으로 guard 판단 금지. denied일 때 기존 게임/메모리 플레이와 파일 백업을 제공하되 자원 부재를 빈 저장 성공으로 표시하지 않는다.
3. **쓰기.** 같은 object store의 readwrite를 열고 head를 get. onsuccess 동기 구간에서 epoch/형식·읽기 기반·원문 guard를 다시 비교하고 기존 plan을 실행한다. foreign epoch/기준 불일치는 conflict, 격리 불가능·잘못된 형식은 failed. 원문 격리·쓰기·삭제를 같은 사본에 반영한다. current/연습은 guard의 exact text, 완료는 attempts→slot/library→records/course/history/skills의 한 snapshot, 백업 import는 snapshot의 allowlist 전체를 열거한다. guard 비교는 note한 원문을 기준으로 하고 새 snapshot을 받았다는 이유만으로 사용 중 칸의 seen을 전진시키지 않는다. 부작용 없는 null plan/동일 원문은 기존 revision 유지. 전체 원문에 변화가 있을 때만 next revision·작업 ID를 포함한 head를 put. IDB 요청 callback 밖에서 임의 await를 넣지 않는다.
4. **성공과 선형화.** IDB의 원자적 commit이 선형화 지점이다. JS 성공 통지·새 seen·UI 갱신·pendingFinishes 제거는 transaction.oncomplete 뒤에만 한다. 요청 onsuccess 시점에는 abort할 수 있다. 여러 응답이 늦게 도착하면 같은 epoch에서 더 오래된 투영이 최신 캐시·활성 Game을 역전시키지 않도록 비교한다. storage 이벤트에 기대는 대신 complete 뒤의 변경 알림, focus/visible·새로 열기에서 IDB 재조회. 알림 유실은 다음 쓰기의 최신성에 영향을 주지 않는다.
5. **실패·재시도.** 확인된 abort는 이전 head 전체 유지, 메모리와 대기 job 유지. 이전 순서의 localStorage 롤백/journal은 C의 정상 경로에 두지 않는다. 완료 통지가 끊긴 경우 새 연결에서 epoch와 마지막 tx ID/기준을 대조한다. 자기 tx의 완료가 확인되면 다시 쓰지 않고 해당 결과를 채택한다. 명백히 미적용이면 최신 snapshot에서 guard/시도 ID와 기존 취소 조건을 다시 확인한다. 다른 tx가 지나서 자신의 성공 여부를 결정할 수 없으면 일반 비멱등 작업을 자동 재실행하지 않는다. 원문·메모리·백업을 지키고 사용자 복구로 이동한다. 마지막 증표 한 건만 유지하는 설계의 가용성 비용이다. PoC에서 같은 완료의 재계획은 duplicate=true로 무변경이었다. 범용 tx 증표/결과 UX는 미구현이다.
6. **비용 상한.** 영구 head 한 벌과 크기가 제한된 마지막 작업 증표, 전환 중 임시 사본. 크기는 O(S), 전체 head를 clone/put하는 단순안이라 한 칸만 바뀌어도 O(S)다. JS 문자열 길이를 quota 잔여량으로 취급하지 않는다. 용량 초과는 실패와 백업으로 처리하고 공간 확보를 위해 데이터를 잘라내지 않는다. 실제 최대 보관함/손상 원문에서 입력 지연이 과하면 다음 단계에서 같은 store 안 키별 레코드+원자적 manifest와 비교한다. 새 framework는 필요 없다.

| C의 장애·경합 | 결과·복구 | 근거 |
| --- | --- | --- |
| 두 새 탭이 같은 전환 입력으로 동시 시작 | 한 readwrite만 생성, 두 번째는 기존 결과 확인. 다른 입력으로 덮지 않음 | 동일 불변 입력 created 1/already 1, 다른 입력 conflict. 합성 깨진 current, 미래 버전 보관 원소, legacy 원문 byte-for-byte 보존 |
| read/plan 전, put 요청 후 complete 전 | abort 시 이전 head 전체. 종료 직후 남은 연결에서 읽고 확인 | 실제 tx.abort, put.onsuccess에서 다음 IDB 요청을 이어 commit을 막은 탭을 실제 close한 후 제3의 상태 없이 이전 head 일치 |
| complete 이후·응답 유실 | DB에는 새 head 전체. 새 스냅샷에서 완료 ID 판정. 결과 불명확한 비멱등 작업 보류 | 같은 완료를 다시 요청해 duplicate=true, head 동일. 물리 전원 차단·일반 작업 receipt 처리는 미검증 |
| quota·abort 및 blocked/versionchange | 성공 통지 금지. 기존 head·미저장 overlay 보존. versionchange 시 신규 쓰기 중지·연결 close, blocked면 앱 진입을 보류하고 대기 중인 open이 늦게 성공해도 취소된 세션에 연결하지 않음 | 업그레이드 요청으로 양 이벤트 직접 관찰. abort에서 원본 보존. Chromium CDP로 낮은 quota를 요청해도 시험 쓰기는 허용돼 **실제 IDB quota 초과는 미재현** |
| 깨진/사라진 head, 부분 삭제, 동일 n 다른 tab, 뒤처진 세션 | 잘못된 epoch·manifest·필수 필드면 격리/읽기 보류. 별도 LS에 있는 옛 revision·일부 최신 키를 합치지 않음. 새 commit은 무조건 IDB 안에서만 결정 | head 삭제/필수 rev 누락 거절, LS 수정·삭제 시 기존 IDB 상태 동일. 임의의 유효한 과거 DB 전체로 되돌린 경우 외부 증거 없이 검출 불가 |
| 두 저장소 모두 삭제·브라우저 데이터 삭제 | 이전 데이터는 파일 백업 등 외부 원본이 있어야 복구. 조용히 빈 신규 head를 발행하지 않음 | 정보 부재에 따른 한계. 절대 물리 내구성·OS 전원 손실 미검증 |

### Migration·구버전·D의 정책 경계

**조건부 전환안.** 신규 모드는 기존 localStorage를 더 이상 쓰지 않는다. 최초 전환은 먼저 남길 수 있는 버전 호환 백업과 raw 구조(legacy.v3, unreadable, 동적 슬롯, 원래 journal/rev 포함)를 확보한다. 백업 v2만으로 내부 원문·legacy·부분 저널까지 완전히 보존한다고 간주하지 않는다. 구버전 작성자를 모두 닫고 사용자가 선택한 불변 입력을 별도 작업 사본에서 검증한다. 가능하면 백업 export 성공을 확인하고 기존 키를 그대로 남긴다. 손상·저널·혼합 원문이 있으면 원본과 rollback/replay 후보를 분리하고, 적용 근거가 불분명하면 전환 정지. 단순히 키를 두 번 읽어 같았다는 이유로 실시간 localStorage를 원자적 migration snapshot으로 승인하지 않는다. 완결된 입력만 IDB 한 transaction에 넣고 complete 뒤 재열어 원문·키 목록 대조. 실패 시 기존 원본을 유지하고 쓰기를 보류한다. PoC는 불변 입력의 동시 import와 원문 보존만 검증했다. 실제 사용자 프로필의 자동 변환은 하지 않았다.

구 HTML/구 SW는 신규 DB와 마커를 무시한다. 옛 탭을 다시 열어 저장하면 LS에 별도 이력이 생기고, 어느 쪽도 다른 쪽을 자동 병합할 수 없다. marker는 경고 단서일 뿐 단일 작성자 증명이 아니다. 이전 버전으로 돌아갈 때 해당 버전이 읽을 수 있는 백업으로 명시적으로 옮겨야 한다(v1/v2 읽기 범위 확인). 저장실패 상태의 백업은 오래된 LS mirror 대신 마지막으로 확인한 IDB snapshot+현재 탭 overlay에서 생성한다. 읽을 수 없는 권위가 있으면 불완전한 백업임을 알려 기존 내보내기 파일을 자동 대체하지 않는다.

| 환경 | 실제 확인 | 허용할 동작 / 승인 필요 사항 |
| --- | --- | --- |
| Web Locks 없음/동기 throw/Promise reject | 기존 createStore는 세 조건 모두 무잠금 쓰기 ok. C는 navigator.locks를 제거한 Chromium에서도 완료 ok | 전환한 프로필은 IDB만 사용. 필수로 잡아야 하는 migration 잠금 실패 시 작업 중지. 다른 탭 존재 불명 상태에서 legacy 쓰기로 하향 전환 금지 |
| IDB 없음·거부·업그레이드 blocked·versionchange·abort | blocked/versionchange/abort 실측. IDB 전면 거부 브라우저별 제품 흐름 미검증 | 쓰기 보류·메모리 진행·백업·명시적 복구. IDB 일부가 사라진 상태를 처음 실행으로 해석하지 않음. 단독 탭 주장이나 일정 시간 무응답을 근거로 legacy 쓰기 허용 불가 |
| localStorage denied/quota | area=null이면 기존 transaction failed. 실제 Chromium localStorage 가득 채워 QuotaExceededError 발생, 별도 IDB의 이미 저장한 승리 1 보존 | 전환 완료된 C는 LS를 권위로 읽지 않음. 전환 전 기존 데이터를 읽을 수 없으면 덮지 않고 보류. 브라우저가 둘 다 막으면 영구 저장 불가 |
| Chromium 153.0.8010.12 · WebKit 26.6 (Windows Playwright) | localhost와 file URL 각각 LS/IDB(strict 요청 및 속성값)/Locks 사용 가능. 탭을 닫고 같은 URL을 다시 열어 양쪽 표식 확인. 같은 디렉터리 다른 file URL에서도 양쪽 모두 같은 표식 관측 | 같은 파일 재열기 지원 가능성. 파일 이름 변경·다른 위치·Safari/iOS·OS 재시작까지 일반화 금지. 기존 무잠금 단일 HTML 생성/재열기 시험은 browser suite에서 별도 확인 |
| Firefox (Playwright build 1543), 기타 | 이 호스트의 Firefox headless launch가 시간 안에 연결되지 않았다. Firefox·Safari 실제 배포판 및 모바일 미검증 | 배포 지원 확정 전 대상 브라우저 실측. file origin의 저장 구획을 제품이 임의 가정할 수 없음 |
| 구버전 혼용, 이전 HTML, PWA 교체, 브라우저 종료 | 구 저장영역 수정이 신규 head에 반영되지 않는 분기, B의 덮어쓰기, C의 중간 탭 종료를 관찰 | 혼용을 지원하려면 불변 입력을 두 개 받아 사용자가 선택·백업. 무손실 자동 통합을 요구하는 경우 구현 중단. 명시적 독립 legacy 모드를 허용할지 또는 영구 저장 제한을 표시할지 제품 결정 |

file URL의 저장 동작은 브라우저별로 달라질 수 있다. [MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)

## 5. 조율자 결정과 01B 구현 계획

**승인 질문은 세 가지다.** (1) 기존 탭을 정리하고 사용자 선택·원본 백업을 거친 단방향 전환을 허용할지, (2) IDB를 사용할 수 없거나 초기화 여부가 불명확할 때 영구 쓰기를 보류하고 메모리·파일 백업을 제공할지, (3) 더 이상 권위가 아닌 localStorage를 직접 읽거나 바꾸는 호환 시험의 준비/관찰 경로를 어떤 범위에서 전환할지. 구버전 동시 쓰기 자동 병합이나 기존 LS 기반 관찰 전부가 필수라면 C를 승인할 수 없다. 구현은 보류 상태다.

| 승인 뒤 순서 | 예상 파일과 최소 변경 | 검증 통과 조건 |
| --- | --- | --- |
| 1. 회귀 시험 확보 | unit/store·session 및 browser/storage를 보완할 범위를 먼저 승인. 이번 독립 뷰의 네 전파 스케줄·기존 fixture·기존 단언을 보존. | 기존에서 중복·이력 손실·guard 미검출을 재현하고 새 권위에서 세 유형을 모두 검출. stale rev만 막아 통과할 수 없어야 함 |
| 2. 읽기·권위 경계 | js/app/store.js에 비동기 open/readwrite 및 완료된 snapshot 열거 추가. 기존 Plan과 결과·상태 API 유지. 동기 commit/recover를 권위 쓰기로 가장하지 말고 기존 legacy 시험 진입점 또는 승인된 async 경로로 분리. storage.js는 키/codec 유지 | guard 원문, no-op/rev, malformed/denied 구별, abort/duplicate/retry와 단일 키 포함 검증 |
| 3. 초기화·보호·백업 | js/main.js의 초기화/이벤트/leave, app/session.js의 초기 읽기/중첩 읽기/overlay, persistence.js·practice-slots.js의 원문 격리, backup.js의 열거·export/import·legacy 보존을 같은 권위에 연결. completion.js·collections.js의 계획은 필요한 read 주입만 변경. | 완료 전 UI 성공 없음, 오래된 응답/전환 취소/판 동일성·미저장 완료 백업·500/50/20 한도 유지. unreadable 쓰기 거절 시 원본 불변 |
| 4. 명시적 migration/D | raw 입력 백업·분석, 불변 입력의 1회 원자적 수입, 세대/버전 검증. 다른 게임·도감 선호값은 전환 밖. 화면/문구는 정책 승인 범위만. | 구버전 재진입·DB/LS 개별 삭제·양쪽 삭제·file/no-Locks·IDB 거부·실제 quota와 큰 백업 검증. 불명확한 경우 새 commit 0 |
| 5. 독립 검증 전 인계 | Pages/PWA·Worker·단일 HTML(800 KiB), baseline UI/solver·연구 중단·베타 기본 OFF 유지 | Firefox/file 환경, 기존 시험 fixture 전환 검출력, 대형 진행/가득 찬 보관함의 latency·quota·시작 시간을 실측. 새 사용자 데이터에 시험 PoC를 적용하지 않음 |

## 6. 비용과 기준선

- C의 합성 두 판 초기 head 2,719 B, 첫 완료 후 2,646 B(UTF-8 JSON; IDB 파일 실점유와 다름). C의 쓰기는 head get + 변경 시 put + complete, no-op은 put 없음. B는 clean 대조·intent commit·LS 키별 쓰기·clean commit 및 복구 분기가 추가된다.
- 동일 Chromium 별도 microbenchmark에서 64회씩 default/strict 순서를 교대해 read-modify-put complete를 측정했다. 기본 fixture의 strict p50/p95 0.3/0.4ms, default 0.3/0.5ms. 256 KiB 반복 문자열 추가 시 strict 1.2/1.6ms, default 1.1/1.5ms. 압축 가능한 자료·작은 표본이며 실제 최대 백업/디스크 flush 비용과 사용자 지연의 상한이 아니다. PoC는 UI 초기화·production migration·원문 격리 전체를 구현하지 않았다.
- LF 입력과 lockfile의 도구로 build 및 build:pages를 직접 실행했다. 단일 **469,390 B**, Pages **469,446 B**, SW **f0cdc3d1e3eb**. 모두 800 KiB 이내. PR의 변경 경로는 작업 기록과 이 보고서다. 정식 lint/typecheck/format:check·전체 unit 601/browser 198·두 build의 최종 HEAD 결과는 [PR 검사](https://github.com/armydoyun/sudoku/pull/137/checks)에서 확인한다. 이 문서 작성 시점에 아직 실행되지 않은 최종 검사를 PASS로 집계하지 않는다.

## 부록 · 재현 실행

기준 체크아웃 루트에서 아래 코드를 임시 .mjs 파일에 저장해 Node 22로 실행한다. 런타임 패키지가 필요 없다. 12줄의 JSON 결과와 종료 코드 0은 위 표에 기록한 기존 결함 및 대조군을 정확히 관찰했다는 뜻이다. 전체 CI에는 등록하지 않는다.

<details><summary>독립 뷰·키별 전파 모델 전체 코드</summary>

~~~js
import {createStore} from './js/app/store.js';
import {KEYS as K,parseStored} from './js/app/storage.js';
import {createPersistence} from './js/app/persistence.js';
import {createCompletion} from './js/app/completion.js';
import {createPracticeSlots} from './js/app/practice-slots.js';
import {createGame,serializeGame} from './js/core/game.js';

const games=[5,77].map((seed,i)=>Object.assign(createGame(seed,'easy'),{attemptId:'lab-'+i}));
export const fixture=()=>({[K.rev]:JSON.stringify({n:1,tab:'seed'}),[K.current]:JSON.stringify(serializeGame(games[0])),[K.library]:JSON.stringify(games.map(serializeGame))});
export function plan(store,tab,kind) {
  const slots=createPracticeSlots({store});
  const persistence=createPersistence({store,onQuarantined(){}});
  const completion=createCompletion({slots,parseLibrary:persistence.parseLibrary});
  const id=kind==='same'?0:tab==='A'?0:1;
  if(kind==='guard')return ()=>({writes:{[K.current]:{lab:tab}},guard:[K.current],value:tab});
  return read=>completion.planFinish(games[id],null,read,{preserve:true,completedAt:100,today:()=>'2026-12-10',stored:true});
}
export function facts(raw) {
  const get=k=>JSON.parse(raw[k]??'null');
  return {rev:get(K.rev),done:get(K.attempts)?.done??[],wins:get(K.records)?.levels.easy.wins??0,history:get(K.history)?.items?.length??0,library:get(K.library)?.map(g=>g.attemptId)??[],current:get(K.current)?.lab??null};
}
export function old(area,locks,tab,kind,basis){
  const store=createStore({area,tab,locks});
  store.note(K.current,basis);
  return store.transaction(plan(store,tab,kind)).then(r=>({result:r.result,dup:r.value?.score?.duplicate}));
}import assert from 'node:assert/strict';

for(const mode of ['shared','delayed','rev-first','attempts-first']){
 for(const kind of ['same','different','guard']){
  const disk=new Map(Object.entries(fixture()));
  const views=mode==='shared'?[disk,disk]:[new Map(disk),new Map(disk)];
  const queue=[],trace=[],results=[];
  let live=0,max=0;
  const basis=disk.get(K.current);
  const area=view=>({getItem:k=>view.get(k)??null,setItem(k,v){view.set(k,v);disk.set(k,v)},removeItem(k){view.delete(k);disk.delete(k)}});
  const locks={request(name,job){return new Promise(resolve=>queue.push(()=>{max=Math.max(max,++live);trace.push('enter');const out=job();trace.push('exit');live--;resolve(out)}))}};
  const jobs=views.map((view,i)=>old(area(view),locks,i?'B':'A',kind,basis));
  assert.equal(queue.length,2);
  queue.shift()();
  if(mode==='rev-first'||mode==='attempts-first'){
    const k=mode==='rev-first'?K.rev:K.attempts;
    if(disk.has(k))views[1].set(k,disk.get(k));
  }
  queue.shift()();
  results.push(...await Promise.all(jobs));
  const f=facts(Object.fromEntries(disk));
  assert.equal(max,1);assert.deepEqual(trace,['enter','exit','enter','exit']);
  if(kind==='guard')assert.equal(results[1].result,mode==='shared'?'conflict':'ok');
  if(kind==='same')assert.equal(results[1].dup,['shared','attempts-first'].includes(mode));
  if(kind==='different'){
    assert.equal(f.wins,mode==='shared'?2:1);
    assert.equal(f.history,mode==='shared'?2:1);
    assert.equal(f.library.length,['shared','attempts-first'].includes(mode)?0:1);
  }
  console.log(JSON.stringify({mode,kind,results,f,max}));
 }
}
~~~
</details>
