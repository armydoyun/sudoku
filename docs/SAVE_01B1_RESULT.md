# SAVE-01B1 — 독립 IndexedDB 권위 엔진 결과와 B2 통합 계획

**판정 · B1 범위 완료, 제품 무변경.** 조율자가 승인한 C(IndexedDB 단일 권위)+D(불확실할 때 쓰기 보류)의 엔진을 제품 진입점에 연결하지 않은 채 구현하고 시험했다. 제품의 저장 backend, 기존 데이터, fallback, UI는 바꾸지 않았다. `js/app/save-authority.js`·`js/app/save-head.js`는 시험(`tests/`)과 측정 도구(`tools/save-bench.mjs`)만 import한다. 진입점 `js/bundle.js`의 모듈 그래프 밖이라 배포물에 들어가지 않는다. B2(제품 통합·명시적 migration)는 §5의 승인 질문에 답을 받은 뒤 별도 세션에서 시작한다.

기준: [설계서](SAVE_01_BLUEPRINT.md) §3 C·D, [기준선](SAVE_01_BASELINE.md) §4 "C에서 유지할 최소 프로토콜"·§5. 기준 main `6eddc0d`(#137), PR [#138](https://github.com/armydoyun/sudoku/pull/138).

## 1. 엔진 프로토콜

| 단계 | 동작 | 근거 시험 |
| --- | --- | --- |
| 형식 | DB 하나, object store `save` 하나, 레코드 `head` 하나: `{format:1, epoch, rev:{n,tab}, keys, raw, receipt}`. `raw`는 Sudoku 게임 키(백업 allowlist·`sudoku.legacy.v3`)의 exact 원문 사전. 삭제는 키 부재. `keys`와 `raw`의 불일치는 `partial-head`, 필수 필드 누락·형식 위반은 `format`, 다른 epoch는 `epoch` | `unit/save-head` 2 |
| 초기화 | `initial`을 명시했을 때만 `onupgradeneeded`에서 store 생성과 첫 head `add`를 한 upgrade transaction에 둔다. `initial` 없이 head가 없으면 `missing-head`로 거절하고 빈 head를 만들지 않는다. 같은 입력의 동시 초기화는 둘 다 같은 head를 받고, 다른 입력은 `initial-conflict` | browser "명시적 동시 초기화" |
| 쓰기 | readwrite 하나에서 head를 `get`하고 `onsuccess` 동기 구간에서 검사 → 계획 → guard(exact text) → 격리 → 삭제·쓰기 → 변화가 있을 때만 `put`. 계획 함수의 `read`와 `quarantine`은 그 트랜잭션의 head에 묶인다. 무변경이면 rev 유지, `put` 없음 | browser "put 성공 뒤 실제 abort", "신규 권위" |
| 발행 | `oncomplete`에서만 결과를 반환하고 표시본(`display`)을 갱신한다. 표시본보다 오래된 head나 같은 n의 다른 tab은 `conflict`. 표시본은 guard 기준(seen)을 전진시키지 않는다 | `unit/save-head` "늦은 표시본" |
| 결과 상태 | 연산 하나는 `idle`·`running`·`applied`·`unknown`. 아래 표 | browser "불명확한 결과" |
| 연결 정리 | `close()`·`AbortSignal`·`versionchange`·`onclose`가 진행 중 트랜잭션을 abort하고 이후 호출은 같은 사유로 거절. open 대기 중 취소·`blocked`는 늦게 성공한 연결을 닫는다 | browser "실제 blocked/versionchange", "연결 정리" |

| 실패 유형 | 엔진의 판정 | 같은 연산을 다시 `run()` |
| --- | --- | --- |
| `abort`·`quota`·`conflict`·`plan`·`format`·`partial-head`·`epoch`, commit 전 `timeout`·`closed`·`cancelled`(`abort()` 성공) | 확정 미적용(`idle`) | 최신 head에서 다시 계획. guard는 처음 기준 그대로 |
| complete/abort 통지를 받지 못했고 `abort()`가 실패, `put`을 요청함 | `unconfirmed`(`unknown`) | head만 다시 읽는다. 자기 receipt → 적용(`{head, outcome}`), head의 rev가 계획 기준 n 또는 n+1이고 receipt가 다르면 미적용 증명 → 1회 재계획, 그보다 뒤면 `unconfirmed` 유지·재계획 없음 |
| 이미 `applied` | complete를 본 결과 | 저장한 결과를 그대로 반환. 다른 커밋이 receipt를 밀어도 재계획 없음 |

**불명확한 작업의 보류(후속 보완).** 같은 연결에 `unknown` 연산이 하나라도 있으면 다른 연산의 새 `run()`은 계획도 쓰기도 없이 `held`(확정 미적용)로 거절한다. 판정이 나기 전에는 이미 반영 중인 쓰기가 있을 수 있어 새 쓰기가 그 위에 쌓이면 사용자가 결과를 설명할 수 없기 때문이다(기준선 §4의 D). 범위와 해제는 다음과 같다.

| 대상 | 보류 중 동작 |
| --- | --- |
| `refresh`·`confirm(id)` | 허용. 읽기 전용이며 `display`만 전진시킨다 |
| 그 `unknown` 연산 자신의 `run()` | 허용(`settle`). 자기 receipt면 `applied`, 밀리지 않은 미적용 증명이면 그 연산만 1회 재계획 |
| 아직 `run()`하지 않았거나 확정 실패로 `idle`인 다른 연산 | `held`. 만든 시점이 보류보다 앞서도 같다(계획 함수 호출 0) |
| 이미 실행 중(`running`)이던 연산 | 중단하지 않는다. 자기 결과대로 끝나며, 그 결과도 불명확이면 같은 집합에 들어간다 |
| 해제 | 집합이 비면 즉시: `unknown` 연산이 `applied`가 되거나 재계획 결과가 확정(`applied`·`idle`)일 때 |
| 판정 불가(`unconfirmed`, n+2 이후) | 해제되지 않는다. 자동 재계획 없음. 연결이 닫히면 `closed`만 남고, 새 연결은 이 정보를 모른다 |

범위는 연결 하나다. 다른 탭·다른 연결을 막는 분산 잠금이나 별도 계층은 두지 않는다. 다른 연결의 쓰기는 exact-text guard와 head 최신성이 지킨다. 실행 중이던 연산이 영수증을 밀어 먼저 보류된 연산이 판정 불가로 남는 경로는 시험으로 고정했다(browser 9의 "in flight").

n+1 판정의 근거: 같은 epoch에서 변화가 있는 커밋만 rev를 정확히 1 올리므로 n+1은 커밋 하나에만 배정된다. 그 커밋의 receipt가 자기 것이 아니면 자기 쓰기는 반영되지 않았다. receipt는 한 건만 남기므로 n+2 이후에는 판정할 수 없다(기준선 §4 C-5의 가용성 비용). ID만 가진 새 연결의 `confirm(id)`도 receipt가 밀리면 `unconfirmed`다.

## 2. 시험 행렬

| 시험 | 내용 | 결과 |
| --- | --- | --- |
| `unit/save-race` 12 | SAVE-01A 부록의 실제 store·완료 계획, 공유/지연/rev 먼저/attempts 먼저 × 동일 완료/서로 다른 완료/같은 칸 guard. 기존 결함(두 번 첫 완료, 이력·승리 손실, guard 통과)을 결정적으로 재현 | 12/12 |
| `unit/save-head` 2 | 격리·삭제가 한 쓰기 집합이고 취소·예외·충돌이 전부 버려짐, 표시본 역전·epoch·부분 손실 | 2/2 |
| browser 1 | 실제 `put` 성공 뒤 abort, quota 예외 주입, no-op, 응답 유실 뒤 새 연결 확인과 receipt 밀림 | 통과 |
| browser 2 | 동시 초기화, 누락 head 재생성 차단, 손상 head와 epoch | 통과 |
| browser 3 | 실제 blocked/versionchange, open 대기 중 취소, IDB 거부, Web Locks 거부, localStorage 변경·다른 게임 키 무간섭 | 통과 |
| browser 4 | `put` 성공 후 complete 전 실제 탭 종료 → 이전 head 전체 | 통과 |
| browser 5 **신규 권위 회귀** | 두 실제 탭, 세 유형 × B가 A의 커밋을 못 봄/봄/동시. 중복은 정확히 한 번 duplicate 및 무변경, 서로 다른 완료는 ID·승리·이력 2와 보관함 0, guard는 한쪽 conflict. 완료는 둘 다 성공해야 하므로 오래된 rev 거절만으로 통과할 수 없다 | 9/9 조합 |
| browser 6 검출력 | 표시본으로 계획하는 변이에서 중복 판정·완료 손실·guard 덮어쓰기가 되살아남 | 통과 |
| browser 7 불명확한 결과 | complete 유실(적용), abort 유실(미적용 증명→재계획), abort 유실+다른 커밋(n+1, 재계획), complete 유실+다른 커밋(n+2, 거절), commit 전 시한 초과(확정 실패). 계획 횟수 1→3→5→6→8. 마지막 불명확 연산이 남은 연결의 신규 쓰기는 `held`(**기존 "신규 쓰기 허용" 단언을 보류 계약으로 교체**, 시한 초과 시험은 새 연결에서 수행) | 통과 |
| browser 8 연결 정리 | 진행 중 close는 `closed` 확정 실패, 이후 호출 거절, 다른 연결과 저장소 무변경 | 통과 |
| browser 9 불명확한 작업의 보류 | 적용(complete 유실)·미적용 증명(abort 유실)·판정 불가(n+2) 각각에서 신규·대기 연산 `held`(계획 0, 저장소 무변경), `refresh`·`confirm`·자기 `run()` 허용, 해제 뒤 정상 쓰기, 연결 재생성 뒤 보류 정보 소실, 실행 중이던 연산과의 관계 | 통과 |

엔진 변이 대조(임시 적용 뒤 원복): ① 트랜잭션 head 대신 표시본으로 계획, ② 표시본 rev가 head와 다르면 거절(오래된 rev만 막는 수정). 둘 다 browser 5의 `same/stale`에서 실패했다. 계획 함수에는 store 대역을 넘겨 트랜잭션 밖 읽기·격리·쓰기가 생기면 즉시 실패한다.

**추가 변이 검증(후속 보완, 한 번에 하나씩 적용하고 `git checkout --`으로 원복).** 위 두 변이는 반복하지 않았다. 각 변이는 아래 명령으로 실행했고 실제로 실패한 시험을 기록한다. 원복 뒤 `git status` 깨끗함을 매번 확인했다.

`node --test tests/browser/save-authority.test.mjs tests/unit/save-head.test.mjs`

| # | 변이(위치) | 결과 · 실패한 단언 |
| --- | --- | --- |
| M1 | guard 제거: `save-head.js` `planHead`의 `seen.get(key) !== (head.raw[key] ?? null)` 비교 삭제 | 실패 2: browser 5(같은 칸 guard가 `conflict`여야 하는데 `null`), unit `save-head` "보호된 원문과 삭제는 같은 쓰기 집합이며…"(`Missing expected exception`) |
| M2 | complete 이전 성공 통지: `save-authority.js` `store.put(...)`의 `onsuccess`에서 `resolve(next)` | 실패 3: browser 1(`abort`가 와야 하는데 성공 `undefined`), browser 7(`unconfirmed` 기대), browser 9(`applied` 기대) |
| M3 | abort 뒤 잘못된 표시본: `tx.onabort`에서 `display = displayHead(display, next.head)`; 검사 없이 `display = next.head` 변형 | 둘 다 실패 1: browser 1. **약한 검출**: 표시본 값을 직접 단언해서 잡힌 것이 아니라, 오염된 표시본 때문에 같은 시험의 다음 트랜잭션이 `conflict`를 던져 `page.evaluate`가 예외로 끝났다. 기존 시험으로 잡히므로 시험을 더하지 않았다 |
| M4 | 불명확한 작업 무조건 재실행: (a) `settle`의 자기 receipt 확인을 제거, (b) `head.rev.n <= read.n + 1` 판정을 제거하고 항상 `submit()` | (a) 실패 2: browser 7(`ok` 기대에 재실행 `ran`, 계획 횟수 1 기대에 2), browser 9. (b) 실패 2: browser 7(판정 불가 `unconfirmed`/`unknown`이 `ran`/`applied`로 바뀌고 저장값 4 → 5), browser 9 |
| M5 | 신규 보류 계약 제거: `run()`의 `held` 거절 삭제 | 실패 2: browser 7(`held` 기대에 쓰기 수행, 저장값 4 → 5), browser 9 |

변이 도구는 임시 스크립트이며 저장소에 넣지 않았다.

## 3. 비용

`node tools/save-bench.mjs 60` · Chromium 158.0.8127.88 · 이 컨테이너 · 60회. 프로필은 실제 직렬화 함수로 만들었다(메모를 채우고 25수를 둔 판).

| 프로필 | 키 | head UTF-8 | 첫 생성 | 재열기 | 읽기 p50/p95 | 쓰기 p50/p95 | 무변경 p50/p95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| small · 2판 | 2 | 5,583 B | 5.4 ms | 1.3 ms | 0.7/1.8 ms | 1.0/2.0 ms | 0.8/2.1 ms |
| heavy · 상한 키 전부 + 보관함 60판 + 연습 칸 전부 + 8 KiB 손상 원문 20개 | 57 | 683,605 B | 9.6 ms | 3.0 ms | 2.3/5.3 ms | 4.3/5.7 ms | 2.3/3.4 ms |
| huge · heavy의 보관함만 400판 | 57 | 1,334,130 B | 15.7 ms | 4.6 ms | 3.2/6.3 ms | 7.3/9.8 ms | 3.3/7.5 ms |

- 위는 strict. relaxed와의 차이는 이 표본의 잡음 안이었다(heavy 쓰기 4.1/5.5 ms, huge 7.6/9.5 ms).
- 같은 페이지의 기존 localStorage 단일 칸+rev 쓰기는 p50 0.1 ms. 새 엔진은 한 칸(1,740 B)만 바뀌어도 head 전체를 다시 쓰므로 논리 쓰기량은 heavy 393배, huge 767배다. 지연은 head 크기에 대략 비례한다.
- 무변경도 readwrite get을 거치므로 읽기와 비슷한 비용이 든다. B2에서 맥락 저장(600 ms 지연)처럼 잦은 무변경 호출은 계획 전에 걸러야 한다.
- `navigator.storage.estimate()`의 사용량(74~111 KB)은 압축된 추정치라 저장량 근거로 쓰지 않는다. 실제 IDB quota 초과는 여전히 미재현이다(예외 주입만 시험).
- 보관함은 개수 상한이 없다. head 단일 레코드 방식의 한계를 B2 실제 입력 경로에서 다시 재고, p95가 한 프레임(16 ms)을 넘는 프로필이 현실적이면 같은 store 안 키별 레코드+원자적 manifest와 비교한다(기준선 §4 C-6).

## 4. 한계와 미검증

- **브라우저.** 이번 세션은 Chromium만 실행했다. 이전 세션의 Firefox·WebKit 실행 보고는 저장소에 결과가 남지 않아 근거로 쓰지 않는다. 시험 파일은 `SAVE_BROWSER=firefox|webkit`, `SAVE_BROWSER_PATH`로 다른 엔진을 받을 수 있다. 배포 판정(SAVE-01C) 전 실측이 필요하다.
- **file://·물리 내구성.** file URL 저장 구획, OS 전원 손실, strict durability의 실제 flush는 미검증.
- **receipt 한 건.** n+2 이후의 불명확 결과는 판정할 수 없어 사용자 복구로 넘겨야 한다. 여러 세대 receipt는 비용·정리 규칙과 함께 B2에서 필요할 때만 검토한다.
- **head O(S).** §3.

## 5. B2 통합 계획

B2는 기존 localStorage 경로를 지우지 않는다. 전환하지 않은 프로필은 현행 그대로 동작하고, 명시적으로 전환한 프로필만 IDB 권위를 쓴다. 자동 fallback(IDB 실패 시 localStorage 쓰기)은 두지 않는다.

### 5.1 시작(`js/main.js` 60~83행)

현재는 `createStore` → `previewRecovery` → `createSession`의 동기 초기 읽기다. 빌드가 `iife`·es2020이라 top-level await를 쓸 수 없으므로 시작을 async 함수 하나로 감싼다.

**모순과 해결.** "표식 없음 → IDB를 열지 않는다"(시작 비용 0)와 "표식 없음 + head 존재 → 보류"는 둘 다 지킬 수 없다. 표식은 단서일 뿐 권위가 아니므로(구버전 HTML·저장소 삭제·접근 거부로 사라질 수 있다) 표식 없음을 근거로 head 부재를 단정하지 않는다. 대신 **생성 없는 존재 탐색**을 표식 부재일 때만 한 번 한다. 시작 비용 0은 포기하고 측정 대상으로 돌린다(B2-5).

표식 `sudoku.authority`(localStorage, `{v, epoch, db, rev}`) 읽기 결과는 세 가지로 나눈다. `getItem`이 예외를 던지거나 `localStorage` 접근 자체가 거부되면 **denied**, 정상적으로 null이면 **absent**, 값이 있으나 파싱·형식 위반이면 **invalid**, 형식이 맞으면 **present**.

| 표식 | 탐색 | 결과 |
| --- | --- | --- |
| denied | 하지 않는다 | D 보류. 표식이 없는 것이 아니라 읽지 못한 것이므로 legacy 경로로 내려가지 않고, IDB도 열지 않는다. 새 데이터의 localStorage 쓰기도 없다(이 경우 legacy 저장 자체가 불가능한 환경이다) |
| invalid | 하지 않는다 | D 보류 + 복구 선택(승인 질문 2). 표식을 덮어쓰지 않는다 |
| present | `openAuthority({ epoch })` → `refresh` | 정상 시작. `missing-head`·`epoch`·`partial-head`·`format`·`blocked`·IDB 거부는 D 보류. 빈 head 생성·localStorage 채움 없음 |
| absent | **생성 없는 head 탐색** | head 없음 → legacy 경로. head 있음 → D 보류 + 복구 선택(전환 커밋 뒤 표식 쓰기 실패 또는 표식 삭제). 자동 채택하지 않는다 |

생성 없는 head 탐색은 두 가지로 구현할 수 있다. 어느 쪽도 `initial`을 쓰지 않으므로 DB를 만들지 않는다.

1. `indexedDB.databases()`가 있으면 이름 목록만 본다(열지 않는다). 브라우저마다 지원·정확도가 다르므로 최적화일 뿐이며 단독 근거로 쓰지 않는다.
2. 엔진의 열기를 그대로 쓴다. 없는 DB를 `open(name, 1)`하면 `onupgradeneeded`가 `oldVersion === 0`에서 `initial`이 없다는 이유로 upgrade를 abort하고 `missing-head`로 끝난다. **이 경로가 DB를 남기지 않는다는 것을 실제 Chromium에서 확인했다**(`browser/save-authority` "명시적 동시 초기화" — `missing-head` 직후 `indexedDB.databases()`가 빈 배열). 탐색 결과는 `missing-head`(없음)와 그 밖(있음 또는 열기 실패)으로 나눈다. 열기가 `blocked`·거부·시한 초과면 "없음"으로 간주하지 않고 D 보류다.

탐색에는 epoch가 없어 `epoch` 검사를 통과할 수 없다. B2는 읽기 전용 탐색 함수(존재 여부와 head의 `epoch`·`rev.n`만 반환, 쓰기·구독 없음)를 엔진에 하나 더하되 이 문서의 B1 범위에서는 만들지 않는다. 그 함수의 시험 조건은 위 두 경로, 동시에 다른 탭이 전환을 커밋하는 경우(탐색은 단서이지 잠금이 아니다: 탐색 직후 생기는 head는 다음 시작·표식 기록 단계에서 드러난다), 탐색이 어떤 상황에서도 DB·store·head를 만들지 않는 것이다.

측정상 재열기+읽기(p50 합)는 heavy 5.3 ms, huge 7.8 ms다. 첫 render 전 대기의 표시 여부는 UI 승인 범위다. 전환하지 않은 프로필의 탐색 비용(미측정)은 B2-5에서 잰다.

### 5.2 store 어댑터와 session

`js/app/store.js`에 IDB 모드 factory를 더해 session이 쓰는 API 모양(`transaction`·`read`·`text`·`seen`·`note`·`revision`·`keep`/`keepAsync`/`retry`/`drop`/`resolve`, 상태 clean/dirty/failed/conflict)을 유지한다. 범용 adapter 계층은 만들지 않는다.

- `transaction(plan)` → `authority.operation(plan, seen).run()`. 계획 안의 `read`는 트랜잭션 head, 밖의 `read`/`text`는 `display`. Web Locks와 무잠금 재실행 경로는 IDB 모드에 없다.
- 결과 대응: `conflict` → conflict, `unconfirmed` → failed이되 **같은 operation 객체를 waiting에 보관**해 retry가 새 계획이 아니라 `settle`을 부르게 한다. `held` → 확정 미적용이므로 보류 해제까지 failed로 두고 해제 뒤 같은 연산을 다시 실행한다. 그 밖의 오류 → failed(새 계획 허용).

**결과 두 형태.** 정상 `run()`은 `{head, value}`(`value`는 계획 함수의 메모리 값: 완료 카드·중복 판정 등)를 돌려주고, 응답 유실 뒤 자기 receipt로 확인된 결과(`settle`·`confirm`)는 `{head, outcome}`뿐이다. `value`는 응답과 함께 사라졌고 엔진이 지어내지 않는다. 어댑터는 `"value" in r`과 `"outcome" in r`을 구분해 처리한다.
  - `{head, value}`: 현행처럼 `value`로 UI·후속 처리를 한다.
  - `{head, outcome}`: 제품 완료 결과(완료 카드, 승리 수 증가 표시, 중복 판정)를 `outcome` 코드 한 줄에서 재구성하지 않는다. 계획을 다시 실행하지도 않는다. 확인된 사실은 "이 연산이 커밋됐다"와 `head`뿐이다. 필요한 상태는 `head`(복구된 `display`)에서 읽는다. 연산별로 `summarize(value)`가 남기는 코드를 정하고(예: `finish:ok`·`finish:duplicate`), 어댑터가 코드 → 제품 반응 표를 가진다. 표에 없는 코드는 중립 상태("저장됨")이며 결과 카드를 만들지 않는다. 이 표와 카드 재현 범위는 UI 승인 항목이다.

**불명확한 연산의 보존 책임(B2).** 엔진의 보류는 연결 객체의 메모리 상태다(`unresolved`). 연결이 닫히거나 재생성되면(versionchange·onclose·재열기) 보류 정보도 사라지고 새 연결에서는 새 쓰기가 막히지 않는다. 따라서 B2 어댑터가 다음을 맡는다.
  1. `unconfirmed`를 받은 operation 객체(id 포함)를 연결 수명과 분리해 보관한다. 연결 재생성 뒤 새 연결에서 `confirm(id)`를 먼저 한다. 자기 receipt면 `{head, outcome}`으로 정산한다.
  2. `confirm`이 `unconfirmed`이면 어댑터 수준에서 신규 쓰기를 계속 보류한다(엔진의 `held`와 같은 의미). 해제는 사용자가 결과를 확인하고(파일 백업 후) 명시적으로 넘기는 경우뿐이며 자동 재계획은 없다. 문구와 진입점은 UI 승인 범위다.
  3. 새로고침으로 어댑터 메모리가 사라지면 id도 잃는다. 이 경우를 복구할 증거는 head뿐이고 receipt가 밀렸으면 판정할 수 없다. id를 `sessionStorage`에 보존할지는 B2 설계 결정이며, 보존하지 않는다면 재시작 뒤 이 한계를 사용자에게 알리는 경로가 필요하다. B2-4에 "불명확할 때 새 커밋 0"과 함께 시험으로 둔다.
  4. 엔진은 다른 탭·연결의 쓰기를 막지 않는다. 다른 탭이 이미 이어서 쓴 head는 n+2 이후이므로 그 자체가 판정 불가의 대표 경로이며, 어댑터는 이를 위 2번으로 처리한다.
- 동기 `commit`·`recover`·`previewRecovery`·journal은 localStorage 개념이라 IDB 모드에서 호출되면 예외로 드러낸다(권위 쓰기로 가장하지 않는다).
- 다른 탭 동기화: `storage` 이벤트는 IDB 쓰기에서 오지 않는다. complete 뒤 `BroadcastChannel` 알림 + focus/visible에서 `refresh`. 알림은 힌트일 뿐이고 다음 쓰기의 최신성은 트랜잭션 head가 보장한다. `readOtherTabs`·`changed(key)`는 `display` 원문과 seen 비교로 그대로 쓴다.
- `pendingFinishes`·winEpoch·완료 전 UI 성공 금지·Game 동일성(K11)은 현행 유지. 결과 카드 문구는 complete 뒤 값만 쓴다.

### 5.3 원문 격리

- `persistence.protect`는 지금 계획 밖에서 별도 `store.transaction`을 연다. IDB 모드에서는 `quarantine`만 하는 operation으로 보내고, defer 표시는 현행대로 둔다.
- 계획 안의 `store.quarantine` 호출(`persistence.readIn`, `practice-slots` `keepSlotText`, `parseLibrary`·`restoreStored`의 `protect`)은 현재 트랜잭션의 `quarantine`에 묶는다. 엔진의 격리는 같은 쓰기 집합이라 취소·충돌·abort 때 함께 버려진다(`unit/save-head`). 바인딩은 `read`와 같은 방식(트랜잭션 중에만 유효)으로 하고, 밖에서 부르면 예외.
- 격리 목록 20개·같은 key+text 중복 제거·손상된 목록 자체 보존 규칙은 엔진이 기존 `UNREADABLE_KEEP`를 그대로 쓴다.

### 5.4 백업(`js/app/backup.js`)

- `storedKeys()`가 localStorage를 직접 열거한다. IDB 모드에서는 트랜잭션 head의 `keys` 중 `isBackupKey`를 쓴다. export는 readonly 하나의 head로 만들고 overlay(대기 settings·current·연습·pendingFinishes 재생)는 현행.
- import는 operation 하나: allowlist 전체 열거, 없는 키 삭제, 격리 보존이 한 head 커밋으로 원자적이다.
- 저장 실패 상태의 export는 마지막 확인한 `display` + 현재 탭 overlay에서 만든다. 오래된 localStorage mirror를 섞지 않는다. 권위를 읽을 수 없으면 불완전한 백업임을 표시(문구는 UI 승인 범위).

### 5.5 명시적 migration

1. 전환 시작 조건: 사용자가 고른 전환(진입점·문구는 UI 승인) + 다른 탭 없음 확인(BroadcastChannel 응답·Web Lock `sudoku.storage` 독점). 잠금은 협력하는 탭만 막으므로 다른 탭 확인은 보조 조건이다.
2. 잠금 안에서 기존 `recover` 완료(journal 없음 확인) → 게임 키 원문 전체를 한 번 읽어 **불변 입력**으로 고정. 실시간 localStorage를 두 번 읽어 같았다는 것으로 원자적 snapshot을 주장하지 않는다(기준선 §4). 가능하면 그 입력으로 백업 파일 export 성공을 먼저 확인.
3. 새 epoch(`crypto.randomUUID`, app 계층)로 `openAuthority({ initial })` → 같은 store 생성+첫 head가 한 upgrade transaction. 재열어 원문·키 목록 대조(엔진의 `initial-conflict` 검사).
4. 표식 `sudoku.authority` 기록. 기존 localStorage 게임 키는 지우지 않고 더 쓰지도 않는다(구버전 복귀·수동 복구용 원본).
5. 실패 지점별: 2 이전·3 abort → 원본 그대로, legacy 계속. 3 성공·4 실패 → §5.1-5(복구 선택). 같은 입력의 동시 전환은 엔진이 한 번만 생성.
6. 구버전 탭이 전환 뒤 localStorage에 쓰면 두 이력이 갈라진다. 표식에 전환 시점 `sudoku.rev`를 함께 남겨 시작 시 달라졌으면 알리고, 그 localStorage를 별도 불변 입력으로 백업·선택하게 한다. 자동 병합하지 않는다.
7. 이전 버전으로 돌아가기: IDB head에서 v2 백업 export → 구버전에서 import. v2가 담지 못하는 내부 원문(`unreadable`·legacy)은 head에 남는다.

### 5.6 D 보류 모드

IDB 없음·거부·blocked·versionchange·연결 끊김·표식과 head 불일치·손상 head에서 영구 쓰기를 보류한다. 메모리 Game·대기 job·pendingFinishes를 유지하고 현행 failed/conflict 상태와 파일 백업을 제공한다. localStorage 쓰기로 내려가지 않는다. 전환하지 않은 프로필의 Web Locks 없음·file://는 현행 legacy 계약 그대로다.

### 5.7 시험과 순서

| 체크포인트 | 내용 | 통과 조건 |
| --- | --- | --- |
| B2-0 | 제품 경로의 회귀 시험 먼저: `unit/save-race` 12조합과 browser 5 세 유형을 실제 session·main 경로에 연결(legacy는 결함 재현, IDB 모드는 검출) | 기존 결함 재현 유지, IDB 모드 9/9 |
| B2-1 | store IDB 어댑터 + 트랜잭션 바인딩 `read`/`quarantine`, 결과 대응 | `unit/store`·`unit/session` 기존 단언 유지, 격리 누출 0 |
| B2-2 | 시작·동기화·leave | 완료 전 UI 성공 0, 오래된 응답 역전 0, reload·다른 탭 |
| B2-3 | 백업 export/import·실패 상태 백업 | 500/50/20 한도, v1/v2 호환, import 경쟁 |
| B2-4 | migration·표식·D | 구버전 재진입, DB만 삭제·LS만 삭제·둘 다 삭제, IDB 거부, 동시 전환, 불명확할 때 새 커밋 0 |
| B2-5 | 비용·배포 | 실제 입력 경로 지연(save-bench 프로필), 단일 HTML 800 KiB 이내, 기존 browser 지문 보존 |

기존 `browser/storage`의 localStorage 직접 주입 시험은 legacy 경로 시험으로 그대로 둔다. IDB 모드용 준비 경로를 새로 더할 때는 같은 단언을 두 모드에서 돌려 검출력을 대조한다(설계서 §4 B).

### 5.8 조율자 승인 질문

1. **전환 진입점.** 사용자가 고르는 명시적 전환(UI 추가)인가, 새 버전 첫 실행의 자동 1회 전환인가. 기준선은 명시적 전환을 전제로 했다.
2. **표식과 head 불일치.** 표식 없이 head만 있거나 표식은 있는데 head가 없을 때 복구 선택 화면을 둘지(UI), 아니면 보류+백업만 제공할지.
3. **D의 노출.** 보류 상태를 기존 failed/conflict 표시로 충분하다고 볼지, 별도 안내가 필요한지.
4. **head 단일 레코드.** §3의 쓰기량·지연을 B2에서 수용할지, 실제 입력 경로 측정 뒤 키별 레코드 비교를 B2 범위에 넣을지.
5. **브라우저 기준.** Firefox·WebKit·file:// 실측을 B2 병합 조건으로 할지, SAVE-01C로 둘지.
