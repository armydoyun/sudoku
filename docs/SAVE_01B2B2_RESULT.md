# SAVE-01B2B2 영속 작업 증거와 재시작 복구

기준 main은 `38c109f105036fbb91dc3fb9c26881e89ecabf5f`(#141 병합, main CI 성공)다. 변경은 [PR #142](https://github.com/armydoyun/sudoku/pull/142)에 있다. 테스트 전용 엔진(`save-authority.js`·`idb-store.js`)에만 연결했다. 일반 제품 시작 경로는 localStorage 그대로이며 자동 migration, 공개 옵션, 권위 전환, 복구 UI는 없다. B2B3·SAVE-01C·실제 활성화는 시작하지 않았다.

## 1. R0 — 기존 장애 창

| 경계 | 코드에서 확인한 사실 |
| --- | --- |
| ID 생성 | `operation()`의 `crypto.randomUUID()`가 메모리에서만 만들어진다. 쓰기 전에 어디에도 남지 않는다. |
| 실제 쓰기 | 한 readwrite 트랜잭션에서 최신 head 읽기 → `planHead`(계획·guard) → head put. 성공은 `complete` 이후다. head의 `receipt`는 **하나**뿐이다. |
| 확정 실패 / 불명 | abort·quota·conflict·timeout 전 abort 성공은 확정 실패. `abort()`가 던지면(커밋 중) `unconfirmed`(unknown)다. |
| 불명의 정산 | 같은 연결에서는 head의 receipt로만 판정한다. 다른 탭이 다음 revision을 쓰면 receipt가 밀려 "성공했는지 모름"이 된다. |
| idb-store | unknown/held/`reload-required`는 **메모리에만** 있다. 연결 교체는 메모리의 ID를 `confirm`한다. 직접 전환은 정산 불가면 `reload-required`, keepAsync는 같은 operation으로 재시도한다. seen은 메모리 정산 뒤에만 갱신한다. |

#### 재현 근거 (기준 main에서 실측)

Chromium에서 `origin/main` 소스로: ① 커밋은 됐지만 complete가 유실된 작업, ② 계획만 하고 쓰기 전에 문서가 종료된 작업을 만든 뒤 문서를 닫고 새 문서에서 판정했다.

| 상황 | 새 문서의 판정(기준 main) |
| --- | --- |
| ① receipt가 아직 head에 있음 | `confirm(id)` 성공 |
| ① 다른 탭이 한 번 더 커밋해 receipt가 밀림 | `unconfirmed` |
| ② 쓰기 전 종료 | `unconfirmed` — ①의 밀린 경우와 **구별할 수 없다** |

즉 정상 성공, 쓰기 안 한 종료, 커밋 후 응답 유실이 receipt가 밀린 뒤에는 같은 증거(없음)로 보였다. DB 원자성에는 문제가 없고, 제품 메모리 정산·재시작 판정에 쓸 증거가 없다는 문제였다. 이 장면은 이제 `tests/browser/save-evidence.test.mjs`가 새 구현에서 결정적으로 다룬다.

## 2. R1 — 후보 비교

`tools/save-evidence-poc.mjs`(CI 아님, `node tools/save-evidence-poc.mjs 150`)로 실제 Chromium IndexedDB에서 strict durability 연산 150회를 측정했다. 프로필은 `small`(head 약 5.6KB)·`heavy`(60판, 약 116.6KB). 값은 이 호스트·표본의 것이며 최종 성능 평가가 아니다(B2B3). 헤드리스의 strict flush는 실제 디스크 지연을 반영하지 않을 수 있다.

| 후보 | 작업당 트랜잭션 | 작업당 기록량(small / heavy) | p50 / p95 ms (heavy) | 두 탭 동시 75+75회 wall(heavy) | 안전성 |
| --- | --- | --- | --- | --- | --- |
| base(증거 없음) | 1 | 5.7KB / 116.7KB | 1.8 / 2.3 | 295ms | 장애 창 존재 |
| A sessionStorage write-ahead ID + 기존 receipt | 1 | 같음 | 1.7 / 2.4 | 측정 생략 | ID는 쓰기 전에 남지만 탭 종료·새 탭·복원에서 보존 보장이 없고, 커밋 여부는 여전히 단일 receipt에 의존. 다른 탭이 ID를 볼 수 없어 orphan 경쟁 해결 불가 |
| B head 안 최근 receipt 8개 | 1 | 6.0KB / 117.0KB | 1.8 / 2.1 | 측정 생략 | 밀림이 늦어질 뿐 영구 증명이 아님. **실패·미실행 작업의 존재 자체를 남기지 않는다**(쓰기 전 증거 없음). 개수 제한으로 증거를 버리게 됨 |
| C-head head 안 pending 필드를 쓰기 전 head 전체로 커밋 | 2 | 11.5KB / **233.5KB**(2배) | 3.4 / 4.7 | 505ms | 안전하나 head 전체를 두 번 복제 |
| **C-meta 별도 `intent:<id>` 레코드(채택)** | 2 | 5.9KB / 116.9KB(+약 0.2KB) | 2.2 / 2.7 | 347ms | 쓰기 전 증거 + head와 결과 원자 확정 + 폐기 경계 |
| C-meta+즉시 정리 | 3 | 5.8KB / 116.8KB | 2.6 / 3.3 | 미측정 | 정리까지 매번 트랜잭션 |

선택한 C-meta는 기존 저장소와 DB 버전을 그대로 쓴다(스키마·저장 형식 변경 없음, `readRecovery`·migration의 `head`·`migration-source` 읽기에 무관). Web Locks를 정상 저장 경로에 쓰지 않는다. C-meta의 추가 비용은 작업당 읽기·쓰기 트랜잭션 1개와 약 0.2KB의 레코드 쓰기이며, 정리는 다음 작업의 기록 트랜잭션에 합쳐 별도 트랜잭션을 만들지 않는다(§3). 기각: A(탭 수명 의존, 교차 탭 폐기 불가), B(증거가 사라지고 쓰기 전 증거 없음), C-head(head 2배 복제). 전체 작업 저널·재생·무제한 로그는 구현하지 않았다.

## 3. R2 — 영속 증거 계약

기록: 기존 `save` 저장소의 `intent:<operation id>` → `{ format: 1, epoch, id, tab, state }`. 상태는 `pending` → `committed`(+`outcome`, `rev`) | `noop`, 명시 결정으로 `revoked`. 길이 제한과 정확한 키 집합을 `judgeIntent`가 검사한다.

| 단계 | 계약 |
| --- | --- |
| 생성 | `operation()`에서 id·epoch(연결의 epoch)가 쓰기 전에 정해진다. 첫 실행은 **별도 readwrite 트랜잭션(`prepare`)**으로 `pending`을 커밋한다. 실패(quota·abort)면 계획도 head 쓰기도 시작하지 않고 unknown도 아니다. 같은 operation의 재실행은 기존 `pending`을 재사용한다(멱등). |
| 커밋 | 두 번째 트랜잭션이 head와 자기 레코드를 함께 읽는다. 레코드가 `pending`·같은 id·tab·epoch일 때만 계획한다. 변경이 있으면 head put과 레코드 `committed`(outcome·rev)를 **같은 트랜잭션**에 쓴다. 변경이 없으면(no-op·취소) head revision은 그대로이고 레코드만 `noop`이 된다. quota·abort는 둘 다 되돌린다. |
| 정산 | unknown은 읽기 트랜잭션으로 레코드를 본다: `committed`/`noop`은 성공(receipt가 밀려도), `revoked`는 영구 실패, `pending`은 커밋되지 않음이 증명돼 같은 operation을 한 번 더 제출, **레코드가 없으면** 밀리지 않은 receipt만 인정하고 아니면 `unconfirmed`로 보류(자동 재계획 없음). 예전 receipt 휴리스틱(`rev ≤ read+1`)은 제거했다. |
| 정리 | 정산된 operation만 `discard`한다(idb-store가 메모리 정산 성공 후, 취소·drop된 대기 job에서). 삭제는 다음 operation의 기록 트랜잭션에 합쳐지거나 지연 타이머 한 번의 트랜잭션이다. 자기 tab의 레코드만 지우고 unknown·미정산은 지우지 않는다. 정리 실패는 커밋을 실패로 만들지 않는다(레코드만 남아 다음 문서가 `reassemble`로 본다). |
| 한도 | `maxIntents`(기본 256). 초과하면 **새 증거 생성만** `evidence-full`로 쓰기 전에 거절한다. 기존 증거는 개수·시간으로 버리지 않는다. 자기 정산 레코드는 개수 계산 전에 삭제된다. |

레코드 크기는 약 0.1~0.2KB다. 증거 최대 개수는 한도, 최대 크기는 한도×약 0.3KB(약 77KB)이다.

## 4. R3 — 재시작·orphan·살아 있는 작성자

`inspectIntents()`(읽기 전용)는 head와 모든 레코드를 한 스냅숏으로 분류한다.

| 분류 | 의미 |
| --- | --- |
| `settleable` | 이 연결이 아직 쥔 operation의 확정 결과 |
| `reassemble` | 다른 문서의 `committed`. 새 세션은 최신 head로 조립하면 된다 |
| `unchanged` | 다른 문서의 `noop` |
| `undetermined` | `pending`. 작성자가 죽었는지 **알 수 없다**(시간·heartbeat로 판정하지 않음) |
| `revoked` | 명시적 폐기 표식 |
| `damaged` | 형식 오류·키 불일치·epoch 불일치 |

- 명시적 결정만 레코드를 바꾼다: `resolveIntent(id, "revoke")`는 `pending`을 `revoked`로 바꾸고, `"acknowledge"`는 끝난(`committed`/`noop`/`revoked`) 또는 손상된 레코드만 지운다. `pending`은 acknowledge로 지워지지 않는다. 이 연결이 쥔 operation은 거절한다. UI나 자동 호출은 없다.
- 원자 경계: 작성자의 커밋 트랜잭션은 같은 `save` 저장소의 readwrite이며 레코드가 `pending`일 때만 진행한다. revoke도 같은 저장소의 readwrite라 IDB가 둘을 직렬화한다. 이긴 쪽이 결과다: 폐기가 먼저면 작성자는 계획 없이 `revoked`로 실패하고 head는 그대로, 커밋이 먼저면 revoke는 `committed`를 돌려주고 아무것도 바꾸지 않는다(40회 교차 경쟁 시험).
- 새 문서의 쓰기는 다른 문서의 증거에 막히지 않는다. 막히는 것은 **그 operation 자신의 연결**(unknown 보류)과, 자기 레코드가 폐기·손상·소실된 문서(`reload-required`, 그 문서만)다. 한 탭의 복구 상태는 다른 탭의 쓰기를 막지 않는다(시험: 같은 DB에서 다른 탭이 정상 커밋). 다만 증거 한도에 도달하면 모든 문서의 새 증거 생성이 거절된다(승인 항목).
- 재시작 뒤 원래 plan의 재생, 새 ID로 자동 재실행, localStorage fallback은 없다(새 문서의 plan 호출 0회를 시험으로 확인).

## 5. R4 — reload-required와 미저장 데이터

- 기존 B2A 계약(차단 시 신규·대기 쓰기는 계획 전에 거절, 같은 세션 연결 교체로 해제 불가)을 유지하고, 새 원인으로 레코드 폐기·소실·손상·owner/epoch 불일치를 `reload-required`에 추가했다. 새 시험은 reload-required 뒤 이전 Game의 반복 저장과 `store.transaction`이 다른 탭의 더 최신 head를 덮지 않음(디스크 revision·원문 동일)을 확인한다. restart·import·완료의 기존 B2A 시험은 그대로 통과한다.
- `overlayBackup`은 reload-required에서 계속 overlay를 생략한다(오래된 메모리의 덮어쓰기 방지).
- **복구용 내보내기 입력(UI·파일 아님)**: `session.memoryRecovery()`는 이 탭의 저장되지 않은 설정·현재 판·퀴즈·연습 칸·끝내지 못한 완료(판·단계, `unsaved`/`unconfirmed`)를 그대로 낸다. 완료를 성공 기록으로 합성하지 않는다. `snapshotRecovery(store, memory, { migrationSource, intents })`는 `format: "sudoku-recovery"`로 **서로 다른 증거를 나란히** 둔다: `idb`(마지막으로 확인한 head 사본·revision·`refreshed`), `migrationSource`(호출자가 읽은 전환 원본), `memory`, `intents`. 이력을 병합하지 않으며 v1/v2 `readBackup`이 거절한다. 실제 파일 형식·UI·채택 정책은 승인 대상이다.
- 한계: 메모리에만 있던 값은 탭이 닫히기 전에 내려받지 않았다면 되찾을 수 없다(레코드에는 게임 데이터를 담지 않는다). `idb.refreshed=false`면 마지막 확인본이다.

## 6. R5 — 시험과 변이

`tests/browser/save-evidence.test.mjs` 14개와 기존 시험 적응. 전체: lint·typecheck·prettier 통과, 단위 616 통과(타입 전용 순환 1건은 수정), 브라우저 270 통과(수정 후 최종 HEAD는 §8).

| 시험 | 확인 |
| --- | --- |
| 쓰기 전 증거·트랜잭션 수 | `pending`이 계획 0회 상태로 존재, 작업당 readwrite 2개(put `intent·head·intent`), 정리 1개 |
| 기록 실패 | 레코드 put의 quota·실제 abort에서 계획 0회·head 불변, 같은 operation은 이후 1회만 실행 |
| 원자 확정 | head put 성공 뒤 실제 abort에서 레코드도 `pending`으로 롤백. complete 유실 뒤 새 연결과 receipt가 밀린 뒤에도 `confirm` 성공 |
| no-op | revision 유지, `noop` 확정, 새 연결이 noop 확인 |
| 정리 | 정산 후 지연 정리·다음 작업과 합침, 삭제 실패에도 커밋 데이터 유지·재시작 시 `reassemble` |
| 한도 | 3개 pending에서 4번째와 다른 탭 모두 쓰기 전 거절, 3개 보존 |
| orphan | 다른 문서의 pending은 `undetermined`이고 다른 문서의 쓰기를 막지 않음, acknowledge 불가, revoke 뒤 살아 있는 작성자의 커밋은 계획 0회로 `revoked` |
| 경쟁 | 40회 교차 실행: 항상 (커밋 && revoke는 committed) 또는 (revoked && head 불변) |
| 손상 | 다른 epoch·잘못된 상태·키 불일치 `damaged`, 쓰기 중 손상(`evidence-corrupt`)·소실(`evidence-missing`)은 head 불변 |
| 문서 종료 | 커밋 직후·증거만 쓴 뒤 `page.close()`: 새 문서가 `reassemble`/`undetermined`로 판정, 재계획 0회 |
| 증명 불가 | 레코드·receipt 모두 없으면 `unconfirmed`로 보류, 같은 operation 자동 재계획 없음 |
| store·R4 | 폐기된 job은 `reload-required`, 다른 탭은 정상 진행. reload-required 뒤 덮어쓰기 없음, 내보내기가 IDB·원본·메모리를 분리하고 v2 백업으로 읽히지 않음 |

기존 시험은 단언을 완화하지 않았다. 훅 대상이 "다음 readwrite 트랜잭션"에서 "head를 커밋하는 트랜잭션"(`nextCommit`)으로, put 관찰이 head 한정(`interceptPut`)으로 바뀌었다. 영수증만 있는 모호 경계를 검증하는 기존 시험 5곳은 `dropEvidence()`로 레코드를 지운 뒤 같은 `unconfirmed`/`held` 단언을 유지하고, 레코드가 있으면 성공이라는 새 단언을 더했다. 기존 `puts`/`plans` 수량은 quota 주입을 head put에 한정해 유지했다.

#### 변이 시험(격리 사본에서 실제 수행 후 원복)

| 변이 | 실패한 시험 |
| --- | --- |
| M1 `pending`을 쓰기 전에 기록하지 않음 | 신규 10개 + 기존 2개 |
| M2 head와 레코드 결과를 별개 트랜잭션으로 확정 | 신규 3개(원자 확정·경쟁·응답 유실)와 기존 7개 |
| M3 한도에서 미확정 증거 임의 삭제 | 한도 시험 |
| M4 revoke 뒤 기존 작성자의 늦은 커밋 허용 | 신규 4개(orphan·경쟁·store·R4) |
| M5 증거가 사라진 뒤 자동 재계획 | 신규 증명 불가 시험과 기존 2개 |

## 7. 독립 보호·한계·인수인계

- 메모리(`memoryRecovery`), 확인된 IDB 사본, B2B1의 `migration-source`는 서로 다른 입력이며 어느 하나도 다른 쪽으로 대체·자동 채택되지 않는다. B2B1의 marker·migration·`readRecovery` 시험은 수정 없이 통과한다. 일반 제품 시작 경로는 IDB를 열지 않는다(기존 시험).
- 미검증: Firefox/WebKit·file://, 실제 디스크 내구성·OS 장애, 실제 quota 소진, 두 문서가 동시에 한도에 도달하는 경쟁, 레코드 삭제로 head가 통째로 과거 복원되는 경우(B2B1 한계 그대로 검출 불가).
- 복구 불가: 쓰기 전에 문서가 종료되면 그 plan과 메모리의 미저장 진행은 영구 증거에 담기지 않아 되찾을 수 없다. `pending`만 남은 orphan은 작성자 생존 여부를 알 수 없으며 revoke는 그 작업을 영구히 막는 사용자 결정이다.
- 비용: 작업당 readwrite 1개 증가(PoC small p50 +0.3ms/heavy +0.4ms, 헤드리스 값). 최종 평가는 B2B3.

**B2B3 인수인계**: pagehide·BFCache에서 쓰기 권한·lease·evidence 정리 시점, 정리 타이머가 종료 직전에 못 끝나는 창, 증거 한도 도달 시 사용자 안내, Firefox/WebKit/file://·실제 quota·입력 경로 비용, `store.status`의 쓰기 불가 표시.

**활성화 전 승인할 사항**: ① `reload-required`·`undetermined` 복구 선택 UI와 문구, 복구 내보내기의 실제 파일 형식·다운로드, ② orphan `revoke`/`acknowledge`의 노출 방식(자동 정리 금지 유지 여부), ③ 증거 한도 도달 시 정책, ④ 저장 쓰기당 트랜잭션 증가 수용, ⑤ 기존 활성화 승인(B2B1 §한계).

## 8. 실행 기록

로컬 최종 코드: lint·typecheck·format:check 통과, test:unit 616 통과, test:browser 270 통과(`# fail 0`), `npm run build`·`build:pages` 통과.

GitHub Actions 첫 실행에서 `test (browser)`의 기존 시험 `퀴즈 재개(7-5)`(`learning.test.mjs`, 제품 localStorage 경로, 이 PR이 건드리지 않는 화면)가 15초 대기 시간 초과로 한 번 실패했다. 같은 시험을 로컬에서 5회 반복해 모두 통과했고 시험·대기 시간은 바꾸지 않았다. 실패한 job만 재실행했고 `all checks pass`를 포함해 모두 성공했다. 원인은 확정하지 못했으며 일시적 시간 경합으로 추정할 뿐이다. [PR #142 검사](https://github.com/armydoyun/sudoku/pull/142/checks)

## 9. 조율자 후속 보완 (Antigravity 인수인계)

**인수인계 상태**: PR #142 head는 `armydoyun/sudoku:claude/confident-tesla-d5wmtw`로 명시와 일치했고 원격 HEAD는 마지막 확인 HEAD `03e065f`와 같았다. 미커밋·미푸시 변경은 없었다. 이전 에이전트의 보고가 아니라 코드와 시험으로 아래 결함을 확인했다.

| 항목 | 확인된 결함 | 수정 | 시험 |
| --- | --- | --- | --- |
| P1-1 | 응답 유실 뒤 `confirm`/`settle`이 최신 head를 돌려주고, 저장소가 그 최신 원문을 `seen`에 기록했다(다른 탭이 같은 키를 바꿨어도) | 결과에 증명된 커밋 revision(`rev`)을 싣고, head가 그보다 앞서면 정산하지 않고 기존 `reload-required` 경계로 보낸다. head는 되돌리지 않는다. noop 레코드도 관찰한 revision을 담는다 | 같은 키·다른 키·단독 커밋 3경우 |
| P1-2 | `settle`은 ID·작성자·epoch를 검사하지 않았고 `confirm`은 작성자를, `resolveIntent`는 키·epoch를 검사하지 않았다. 현재 head보다 큰 revision이나 head·receipt와 모순되는 커밋 증거를 걸러내지 않았다 | `save-head.js`의 `intentProblem` 하나를 confirm·settle·prepare·decide·resolve·정리·classify가 공유한다. `confirm`은 작성자만 가능(다른 문서는 `evidence-owner`) | 6가지 변조 + settle 일치 + resolve 비폐기 |
| P1-3 | `prepare`가 "증거 생성 결과 불명"을 확정 실패로 취급해, revoke·acknowledge 뒤 같은 작성자가 pending을 다시 만들 수 있었다 | `prepare`의 결과 불명은 `unknown`이 되고 그 작업은 레코드를 읽기만 한다(재생성 없음). 확정 abort는 기존처럼 재시도 가능 | Chromium 실제 순서 + 확정 abort 대조 |
| P2-1 | 직접 transaction의 확정 실패·취소된 job·연결 교체로 버려진 idle 작업의 pending이 남았다. 정리가 레코드의 ID·epoch·작성자를 검사하지 않았다 | 버려진 idle/applied 작업만 `discard`(미확정 작업은 거부). 정리는 `intentProblem`이 없는 자기 레코드만 삭제하고 손상·타 문서 레코드는 잊기만 한다 | maxIntents=2 반복 실패, 연결 교체, 타 탭 pending 보존, 두 탭 한도 동시 도달(총 3개 유지, 5개 거절·계획 0) |
| P2-2 | `reload-required` 뒤 `keepAsync`가 job을 등록하지 않아 새 변경이 `memoryRecovery`에서 빠졌다 | 보류 중에도 job을 대기로 등록(실행은 안 함). `memoryRecovery().pending`으로 null 삭제와 부재를 구분한다 | 보류 뒤 설정·판 변경이 내보내기에 남음 |

**기존 시험 변경**(완화 아님): `confirm`·연결 교체의 새 연결을 같은 작성자(tab)로 열도록 3곳(`save-evidence` 2, `save-authority` 1)을 바꾸고, 다른 문서의 confirm은 `evidence-owner`로 거절하는 단언으로 바꿨다.

**변이(실제 수행 후 원복)**: M6 오래된 성공 정산 허용 → P1-1 시험 실패 / M7 증거 검사를 ID만으로 축소 → P1-2 시험 실패 / M8 prepare 결과 불명을 확정으로 처리 → P1-3 시험 실패 / M9 버려진 증거 정리 제거 → P2-1 시험 2개 실패 / M10 보류 중 keepAsync 등록 제거 → P2-2 시험 실패.

**비용**: 정상 작업의 트랜잭션 수·put 순서는 불변(기존 `[intent, head, intent]`·readwrite 2개 시험 통과). noop 레코드에 revision 필드 하나가 더해졌다. 새 비용 측정은 하지 않았다.

**실행 환경 제한**: 이 환경은 npm 레지스트리에 닿지 않아 `eslint`·`tsc`·pinned prettier·`esbuild`가 없다. 브라우저 시험은 playwright-core 1.65.1(고정 1.63.0과 다름)과 시스템 Chrome으로 실행했다. 로컬에서 통과: 저장 관련 시험 `save-authority`·`save-recovery`·`save-migration`·`save-evidence`·`save-evidence-followup` 전부. 로컬에서 실행 불가(미검증): `npm run lint`, `typecheck`, `build`, `build:pages`, esbuild·typescript를 쓰는 단위 시험 4개와 제품 페이지 브라우저 시험들. 서식은 전역 prettier 3.10.1로 변경 파일에만 적용했다. 이 항목은 CI 결과로만 확인한다.

**한계·남은 위험**: (1) 응답 유실 뒤 head가 앞서면 같은 키·다른 키를 구분하지 못하고 둘 다 `reload-required`로 보낸다(레코드에 값이 없으므로 보수적). 이후 저장이 막히고 사용자는 새로 고쳐야 한다. (2) 정상 형식의 전체 데이터 롤백은 외부 증거 없이 검출할 수 없다. (3) 메모리 데이터는 탭 종료 전에 내려받지 않으면 복구를 보장하지 않는다. (4) `prepare` 결과 불명인 작업은 레코드가 사라지면 영구히 `unconfirmed`다(재생성 금지의 대가).

**B2B3 인수인계 추가**: 위 §7 항목에 더해 — `reload-required`가 응답 유실+타 탭 커밋에서 늘어나는 빈도 평가, 결과 불명 prepare의 사용자 안내, 증거 정리 실패 누적 정책.

## 10. 최종 보완 (조율자 후속 검토, CONDITIONAL)

**P1-3A 재현 근거**: `prepare` 커밋 후 완료 응답 유실(`unknown`, `prepared=false`) → 작성자의 `settle`이 pending을 읽음 → 다른 연결이 레코드를 지움(revoke+acknowledge의 최종 상태) → `submit`이 `prepared=false`라서 `prepare`를 다시 실행해 같은 ID의 pending을 재생성하고 계획·커밋했다. 시험은 작성자의 복구 읽기 트랜잭션이 만들어지는 순간 같은 스토어에 삭제 트랜잭션을 동기적으로 큐에 넣어, IDB의 트랜잭션 생성 순서로 경쟁을 결정적으로 만든다(sleep·재시도 없음).
**수정**: `settle`이 유효한 pending을 읽으면 `prepared = true`로 두고 커밋 경로만 진행한다. 커밋 트랜잭션의 `decide`가 레코드를 읽어 없거나 revoked이면 계획 전에 거절한다(`evidence-missing`→`reload-required`). 잠금·스키마·정상 경로 트랜잭션 증가 없음. 확정 abort 뒤의 재시도는 `prepared=false`로 남아 기존대로 동작한다(기존 시험 통과).

**P1-2A**: `confirm`과 `settle`의 receipt fallback(레코드 없음)이 operation ID만 보았다. 이제 현재 head의 작성자(`head.rev.tab`)도 예상 작성자와 같아야 한다. 같은 작성자는 복구, 다른 작성자는 `unconfirmed`, 레코드와 receipt가 모두 없으면 보류(재계획 0회)임을 시험한다.

**추가 시험(실제 session)**: 일반 판(`sudoku.current`)과 연습 판 슬롯에서 응답 유실 뒤 다른 탭이 같은 키를 바꾸면 `reload-required`이고 `seen`이 최신 원문을 갖지 않으며, 이후 같은 이전 Game의 저장도 최신 head를 덮지 않는다. reload-required 뒤 `saveQuiz`는 변경이 `pending`과 값으로, `saveQuiz(null)`은 값 null + `pending` 키(삭제 의도)로, 변경 없음은 `pending` 부재로 구분된다.

**변이**: M11 `settle`이 `prepared`를 설정하지 않음 → 경쟁 시험 실패(실제 재생성 확인) / M12 receipt fallback이 작성자를 무시 → fallback 시험 실패. 둘 다 원복했다.

**검증 범위**: 로컬 `tests/browser/save-*.test.mjs` 전체(§9와 같은 환경 제약: playwright-core 1.65.1 + 시스템 Chrome). lint·typecheck·build와 전체 단위·브라우저 시험은 CI 결과로만 확인한다(로컬 미검증).
**남은 한계**: §9와 같다. 결과 불명 prepare가 읽기로도 증명되지 못하면 영구 `unconfirmed`다.
