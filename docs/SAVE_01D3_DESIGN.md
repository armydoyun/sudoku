# SAVE-01D3 설계 — 저장·복구·전환 UX (R0)

기준은 PR #147이 병합된 `main` `1eba0eb0fa8a8a7e5a38240bf162978e27b953cd`다. 활성화 설계 [§5](SAVE_01_ACTIVATION_BLUEPRINT.md#5-저장복구전환-ux)를 구현 가능한 계약으로 옮긴 작업 설계이며, 새 저장 아키텍처를 만들지 않는다. 일반 제품은 계속 localStorage 권위이고 IDB open은 0회다. 이 문서의 UI는 어떤 저장 권위나 쓰기 허가도 스스로 결정하지 않고, 저장소 facade와 시작 경계가 이미 내린 판단만 표시한다.

## 1. 소비하는 경계 (읽기만 한다)

| 경계 | UI가 읽는 것 | 비고 |
| --- | --- | --- |
| 일반 LS `createStore` | `status`(`clean/dirty/failed/conflict`), `retry`, `conflictId`, `onStatus` | 동작·문구·두 번 확인을 그대로 보존한다. `detail`이 없으면 기존 화면이다. |
| IDB `createIdbStore` | 위와 같음 + **신규 `detail`**(읽기 전용 getter) | 아래 §3의 최소 추가. |
| D 보류 `startSave`가 돌려주는 `hold` | `reason`, `evidence`, `downloadRecovery`, `readCopies` + **신규 `cause`** | 보류 판별(`cause`)은 시작 경계가 한다. UI가 `reason`·`evidence`를 해석하지 않는다. |
| 복구 파일 `downloadRecovery` | `requested`, `problem` + **신규 `summary`** | 실제 내려받는 같은 스냅숏에서 만든 요약. 두 번째 수집 금지. |

## 2. 사용자에게 보이는 열 가지 상태와 우선순위

우선순위(앞이 높다)는 활성화 설계 §5.2와 같다. **상위 상태에서 하위 상태의 쓰기 동작은 만들지도, 실행하지도 않는다.**

| 순위 | 상태 | 판정 근거(이미 아는 것만) | 허용 | 금지 |
| --- | --- | --- | --- | --- |
| 1 | 10 권위 불일치 | 시작 `hold.cause === "mismatch"` 또는 실행 중 `detail.reload === "authority"`(재검증이 `late-legacy`·`marker-changed`·`migration-source`로 실패) | 복구 자료 받기, (실행 중) 확인 뒤 다시 열기 | 저장·재시도·일반 백업(진행 판 persist 포함)·다른 쪽 판 열기·초기화 |
| 1 | 6 다시 열기 필요 | `detail.reload === "evidence"`(작업 증거 소실·취소·정산 불가) | 복구 자료 받기, 확인 뒤 다시 열기 | 저장·재시도·일반 백업·같은 문서의 일반 refresh 재개 |
| 2 | 5 저장 결과 확인 필요 | `detail.unconfirmed` | **같은 작업**의 확인(`store.retry()`는 기존 ID로 `confirm`), 복구 자료 받기 | 새 작업 재실행·완료 합성·일반 백업·판 전환 |
| 3 | 7 증거 한도 도달 | `detail.cause === "evidence-full"` | 복구 자료 받기, 일반 백업 | 재시도 버튼·정리·삭제·시간 만료(별도 승인) |
| 3 | 8 저장 공간 부족 | `detail.cause === "quota"` | 같은 확정 실패의 다시 저장, 복구 자료 받기, 일반 백업 | 브라우저 데이터 삭제 안내 |
| 3 | 9 접근 불가 | `detail.cause === "unavailable"` 또는 시작 `hold.cause === "inaccessible"` | 읽히는 자료·메모리 내보내기, 다시 확인(실행 중) | 쓰기 |
| 3 | 4 다른 탭과 충돌 | `status === "conflict"` | LS: 기존(이 탭으로 계속·불러오기 두 번 확인·백업). IDB: 복구 자료 받기 + 확인 뒤 다시 열기 | **IDB 강제 인수** |
| 3 | 3 확정 실패 | `status === "failed"`, 원인 미상 | 다시 저장, 일반 백업, 복구 자료 받기 | 자동 재시도 의존 |
| 4 | 2 저장 진행 중 | `status === "dirty"` | 대기(표시 없음, 창을 열면 안내) | 같은 동작 중복 실행 |
| 5 | 1 정상 | `clean` | 기존 | — |

- 3순위 안에서는 허용 동작이 **더 좁은 쪽을 먼저** 보인다: 충돌 → 증거 한도 → 접근 불가 → 저장 공간 부족 → 일반 확정 실패(`js/ui/save-view.js` `describeSave`). 원인이 둘 이상 겹쳐도 더 좁은 상태의 동작만 낸다.
- 정상 플레이 중에는 새 상시 표시를 두지 않는다. `#save-alert`는 평상시 `.is-invisible`이고, 위 상태 중 1·2가 아닐 때만 보인다.
- 사용자 문구에는 epoch·receipt·intent·authority 같은 이름을 쓰지 않는다. “이전에 저장된 판”, “이 탭에만 남은 진행”, “읽어 볼 수 있는 이전 저장 자료”로 구분한다.

## 3. 최소 추가 상태 전달

`SaveStatus` 네 값은 일부 원인을 `failed`로 합친다. 새 상태 관리 계층 없이 facade가 이미 아는 값을 **읽기 전용 getter 하나**(`store.detail`)로 낸다.

```js
// js/app/idb-store.js (신규, 읽기 전용)
get detail() {
  return Object.freeze({
    unconfirmed: unknown !== null,           // 같은 작업 ID로 확인해야 하는 결과 불명
    reload: reloadRequired ? reloadCause : null, // "authority" | "evidence"
    revalidating: needsRevalidation(),
    cause: unavailable ? "unavailable" : failure, // "quota" | "evidence-full" | "unavailable" | null
  });
}
```

- `failure`는 작업 catch에서 **타입이 있는 `SaveError.code`** 만 보고 정한다(`quota`, `evidence-full`). 메시지 문자열을 분석하지 않는다. 다음 성공 정산에서 지운다.
- `reloadCause`는 `reloadRequired`를 켜는 자리에서 정한다: 재검증 실패 코드가 `late-legacy`·`marker-changed`·`migration-source`면 `authority`, 그 밖(`EVIDENCE_LOST`·정산 불가·열린 증거 불일치)은 `evidence`.
- 기존 `status`·`held`·`recovery`·`retry`의 의미는 바꾸지 않는다. `detail`은 이를 **소비자에게 구분해 보여 줄 뿐** 새 허가를 만들지 않는다.
- 시작 경계: `startSave`의 `hold`에 `cause: "mismatch" | "inaccessible"`을 더한다. 데이터베이스 판독 코드가 구조 불일치(`missing-head`·`partial-head`·`format`·`schema`·`epoch`)이거나 marker와 DB 증거가 어긋나면 `mismatch`, 권한·버전·blocked·시간 초과·잠금 오류 등은 `inaccessible`. 두 저장소가 모두 부재인 legacy 후보의 잠금 실패(`lock-unavailable`)는 `inaccessible`이다.
- LS 저장소는 `detail`이 없다. UI는 `store.detail ?? null`로 읽고, 없으면 기존 `failed`/`conflict` 화면만 쓴다.

## 4. 상태 변경과 비동기 결과의 보호 경계

1. 상태 창의 모든 동작은 **화면을 그릴 때의 상태 키**(`view.key`)를 기억한다. 클릭(두 번 확인의 확정 포함) 시점마다 현재 상태에서 그 동작이 여전히 허용되는지 다시 계산하고, 아니면 실행하지 않고 “상태가 바뀌었어요” 안내와 함께 다시 그린다. 저장소 쪽 `retry`·`transaction`의 자체 가드는 그대로 마지막 방어선이다.
2. `await` 뒤의 결과 문구는 상태 키가 그대로일 때만 쓴다. 키가 바뀌었으면 결과를 버리고 새 상태 화면을 보인다(늦게 도착한 “모두 저장했어요”가 새 보류를 덮지 않는다).
3. 복구 자료 받기는 `game.persist()`·재시도·readwrite·정리를 호출하지 않는다. 일반 백업만 기존대로 진행 판을 `persist`하며, 일반 백업 버튼은 보류 상태(1~2순위)에서 만들지 않는다.
4. 같은 요청의 중복 실행은 동작별 진행 플래그와 `disabled`로 막고 자리는 유지한다. 복구 수집 중에는 “취소” 동작(`AbortController`)을 둔다.
5. 열린 창의 포커스는 같은 `id`의 동작에 유지하고, 사라지면 `#save-status-close`로 옮긴다.

## 5. 기존 LS 제품과 신규 권위의 동작 차이

| 항목 | LS(`kind: "legacy"`) | IDB(`kind: "idb"`) |
| --- | --- | --- |
| 저장 실패 | 다시 저장 · 백업 | 다시 저장(원인별 문구) · 백업 · 복구 자료 |
| 충돌 | 이 탭으로 계속 / 다른 탭 저장 불러오기(둘 다 두 번 확인) | **강제 인수 없음.** 복구 자료 + 다시 열기(두 번 확인) |
| 결과 불명 | 해당 없음(동기 저장) | 같은 작업 확인 · 복구 자료 |
| 복구 자료 | 없음(일반 백업만) | 있음. 장애 문구와 일반 백업을 구분 |
| 문구·ID | 변경 없음(기존 시험 보존) | 신규 문구 |

## 6. D 보류 상태에서 읽기·내보내기를 시험하는 방법

일반 앱에는 D 진입이 없다. 시험 조립(`tests/browser/helpers/save-product.mjs`)에 **보류 전용 조립**을 더한다: `startSave`가 `hold`를 돌려주면 `throw`하지 않고, 실제 `index.html`의 `#save-alert`·`#save-status`에 `mountSaveStatus`만 연결한다(판 세션·메뉴는 만들지 않는다). 상태 창은 `hold.cause`와 `hold.downloadRecovery`를 쓴다. 이 조립은 시험 전용이고 공개 번들·URL·localStorage 플래그에 노출하지 않는다. 실제 제품 시작의 보류 통합은 D4다.

## 7. 복구 자료 받기와 결과 요약 (R2)

`sudoku-recovery` v1 파일 계약은 바꾸지 않는다. 새 `downloadRecoveryReport`가 이미 만든 `recovery` 객체에서 `summary`를 계산해 `{requested, problem?, stage?, summary?}`로 돌려준다(읽기 전용 순수 함수 `summarizeRecovery`). 기존 `downloadRecovery`는 같은 함수를 감싸 D1이 고정한 `{requested[, problem]}` 모양을 그대로 돌려주므로 D1의 단언은 바뀌지 않는다. 파일 바이트는 변하지 않는다. `stage`는 실패 지점(`start` 취소·`collect` 수집 실패·`request` 요청 실패)이며 요약이 있으면 어느 출처를 읽었는지 알 수 있다.

출처 판정은 **세션 맥락**을 함께 본다. `absent`·`not-available`을 무조건 손상으로 보지 않는다.

| 출처 | 정상으로 보는 경우 | 확인이 필요한 경우 |
| --- | --- | --- |
| `lastConfirmedHead` | 실행 중 IDB의 `read`. 보류 시작의 `not-available`은 정상(채택한 head 없음) | 실행 중인데 `not-available` |
| `observedHead` · `migrationSource` | `read` / 구조 확인. DB·marker가 함께 부재(`database-absent`)면 “없음” | marker가 있는데 부재(`missing-head`·`source-missing`·`database-absent`)는 **손실 의심**, `invalid`는 **손상** |
| `legacy` · `marker` | `read`(빈 값 포함) / marker의 정상 부재 | `partial`(관측 중 변경) · `unreadable` |
| `intents` | `read`(빈 목록 포함) | `partial`·`invalid`·`unreadable` |
| `memory` | 실행 중 `read`. 보류 시작의 `not-available`은 “이전 문서의 메모리는 읽을 수 없음” | `partial`(일부 조작 입력을 못 담음)·`unreadable` |

요약 분류: 정상 수집 / 부분 수집(읽은 것과 못 읽은 것 병기) / 손상된 자료의 일부 확보(읽을 수 있는 원문은 그대로) / 자료 접근 실패 / 다운로드 요청 성공·실패 / 앱이 관측한 취소. 문구 원칙:

- 다운로드 **요청 성공**은 “내려받기를 요청했어요”까지만 말한다. 디스크 저장 완료나 전체 보존을 말하지 않는다.
- 브라우저·OS 저장 창의 취소는 앱이 알 수 없다. “저장 창에서 취소했다면 알 수 없어요. 파일이 내려받아졌는지 확인해 주세요”를 함께 보인다. “취소했어요”는 앱이 취소 신호를 관측한 경우(수집 중 취소 버튼)에만 쓴다.
- 이 탭의 메모리가 `partial`·`unreadable`이면 **이 탭의 진행이 안전하게 보존됐다고 말하지 않고** “이 탭의 진행이 모두 담겼는지 확인할 수 없어요. 이 탭을 닫지 마세요”라고 알린다. 부분 수집에서 정상 수집과 같은 확인 문구를 쓰지 않는다.
- 요약은 단일 시점의 복원본을 뜻하지 않는다(공통 트랜잭션 없음).

## 8. 기존 설계와의 충돌 점검

중대한 모순은 없다. 구현에서 지킬 두 점만 기록한다.

1. `main.js`의 `exportBackup`은 진행 판을 `persist`한 뒤 일반 백업을 만든다. 이 호출은 복구 자료에 쓰면 안 된다(쓰기 경로이며 보류 중 작업을 교체할 수 있다). 복구 자료는 별도 핸들러(`onRecovery`)로 연결한다.
2. 활성화 설계 §5.2는 증거 한도에서 읽기·파일만 허용한다. 이를 따라 “다시 저장” 버튼을 내지 않는다. 증거 정리(선택)는 별도 승인 대상이고 D3에서 만들지 않는다.

## 9. 범위와 체크포인트

| 체크포인트 | 내용 |
| --- | --- |
| D3-R0 | 이 문서 · `CURRENT.md` |
| D3-R1 | `detail`·`hold.cause`, 상태 표시 모델(순수 함수), 상태 창·배너, 보호 경계 시험 |
| D3-R2 | `summarizeRecovery`·`downloadRecovery` 요약, 상태 창의 복구 자료 받기와 결과 안내, 보류 전용 시험 조립 |
| D3-R3 | 독립 검토 보완(P1-1·P1-2·P2)과 다시 열기·미저장 진행 보호(§10) |
| D3-R3A | 후속 검토(P1-3 CI 실패 분석·P1-4 닫힌 세션 쓰기 접수·P1-5 결과 확인 안내·P2-3 이탈 경고 등록 계약, §11) |

R4(저장 방식 전환 UX) 이후는 이 PR에서 구현하지 않는다. 조율자의 다음 지시를 기다린다.

## 10. 독립 검토 보완과 다시 열기 보호 (R3)

### 10.1 검토 보완

| 항목 | 결함 | 고침 | 시험 |
| --- | --- | --- | --- |
| P1-1 | `idb-store.js` `notify()`가 상태(`clean/dirty/failed/conflict`)가 같으면 통지하지 않아, 실패→실패에서 세부 원인(`detail`)만 바뀌면 열려 있는 화면이 낡았다 | `detailKey()`(결과 불명 여부·다시 열기 원인·실패 원인)를 상태와 함께 비교한다. 원인 갱신은 통지보다 앞선다. 같은 세부의 반복은 통지하지 않는다 | `save-ux` 2건. 옛 `notify()`로 되돌리면 두 건 모두 실패 |
| P1-2 | 복구 요약이 "DB 자체가 없다"와 "있는 DB 안에서 레코드만 없다"를 같은 `none`으로 보았다 | `databaseRead`(`intents` 관측·`missing-head`·`source-missing`)와 `idbTrace`로 구분한다. 새 DB 읽기는 없다 | 단위 7건·브라우저 5건. 옛 요약으로 되돌리면 단위 3건 실패 |
| P2 | 복구 파일 문구가 "다시 읽을 수 있다"는 보장으로 읽혔다 | 파일은 일부만 담길 수 있고, 내려받기 요청은 보관이 아니며, 지금은 복구 파일을 불러오는 기능이 없다고 쓴다 | `save-view` 단위 |
| P2 | `저장 결과 확인` → `store.retry()` 경계 | 같은 작업 ID로 결과 불명 작업을 확인한 뒤 다른 대기 작업을 다시 시도한다. 새 ID를 만들지 않는다. 화면은 "그 저장의 결과는 확인했어요. 기다리던 다른 저장은 아직 끝나지 않았어요"처럼 둘을 나눠 말한다 | `save-ux` 같은 작업 확인(대기 작업 포함) |
| 회귀 | R2의 `const requestRecovery`가 시험 조립이 통째로 바꾸는 구간 안에 있어 `save-authority` 1건이 실패했다 | 선언을 구간 밖(`let requestRecovery`)으로, 대입은 시험 조립으로 | `save-authority` 통과 |

### 10.2 다시 열기 보호 (활성화 설계 §5.3·§6)

- **위험 구분**: `session.reopenRisk()`가 `memoryRecovery()`에서 `{unsaved, unconfirmed, stamp}`를 낸다. 저장하지 못한 진행(`unsaved`)과 저장됐는지 알 수 없는 작업(`unconfirmed`)을 따로 말한다. `stamp`는 그 내용의 해시로, 안내를 본 뒤 진행이 바뀌었는지 확인하는 데만 쓴다.
- **흐름**: 다시 열기가 필요한 상태(IDB 권위 불일치·재검증 실패)에서 "다시 열기"는 바로 열지 않고 안내 패널로 들어간다(안내 → 복구 파일 받기 → 기다리기·취소 → 남은 위험 → "정말 다시 열기" 두 번 누름 → `session.leave()` → 다시 열기). 돌아가기·창 닫기는 문서·Game·메모리·대기 작업·보호를 그대로 둔다.
- **문구**: 복구 파일 요청 성공을 안전으로 말하지 않는다. 부분·실패·취소 결과는 각각 "일부만 담겼어요 / 받지 못했어요 / 취소했어요"로 남은 위험을 보인다. 파일을 받은 뒤 진행이 바뀌면 "다시 받아 두세요"를 보인다. 마지막 줄은 늘 "다시 열면 저장된 판이 열려요. 복구 파일을 불러와 이어서 하는 기능은 아직 없어요"이다.
- **진행이 바뀐 경우**: 확인을 누르는 순간 `stamp`가 안내를 띄운 때와 다르면 열지 않고 "그 사이 이 탭의 진행이 바뀌었어요. 안내를 다시 확인해 주세요"를 보인다.
- **늦은 쓰기 차단**: `leave()` 뒤에는 판 저장뿐 아니라 설정·퀴즈 저장, 실패 기록, 판 완료도 새 쓰기를 시작하지 않는다. (결함 재현: `leave()` 뒤 `saveSettings`가 계획이 비어 있어도 의도 기록 put·head put·delete를 남겼다.) 같은 확인의 반복 클릭·늦은 비동기 응답은 `reopened`·`perform` 재검사로 한 번만 처리한다.
- **이탈 경고**: `beforeunload`는 IDB 제품이 경고 상태(`alert`)이고 아직 다시 열기를 확정하지 않았으며, 저장하지 못한 진행 또는 결과 불명 작업이 있을 때만 붙고 그 밖에는 떼어 둔다(상시 리스너 없음). LS 제품(공개 제품)은 이 경고를 쓰지 않는다. C1의 capture 단계 `pagehide.persisted` 보호·BFCache 재검증은 건드리지 않았고, `pagehide` 저장 기회도 유지한다(`leave()`는 다시 열기 확정 직전에만).
- **유지**: LS 충돌의 "다른 탭 저장 불러오기" 두 번 누름과 일반 백업은 그대로다. 공개 제품의 IDB open은 0이다.

### 10.3 남은 한계

- 다시 열면 이 탭의 메모리에만 있던 진행은 사라진다. 복구 파일을 불러오는 기능이 없다.
- 브라우저 저장 창의 취소·실제 저장 여부는 앱이 알 수 없다.
- 공개 제품(LS)에는 이탈 경고가 없다. IDB 활성화(D4/E)에서 정책을 다시 정한다.
- 경고가 붙어 있는 동안 `beforeunload` 리스너가 BFCache 적격성에 영향을 줄 수 있다(브라우저 구현 의존, 미측정).
- 저장 방식 전환 UX(R4)는 시작하지 않았다.

## 11. R3A — 조율자 후속 검토 (검토 HEAD `26a3e60`)

### 11.1 P1-3 — CI `storage.test.mjs:199` 실패의 원인

**결론: R3 회귀가 아니다. 기준 main `1eba0eb`에서도 재현되는 기존 localStorage 전파 경쟁이며, 시험의 단언은 그대로 두었다.**

- 실패: "같은 마지막 수를 동시에 완료하거나 오래된 탭에서 완료해도 한 번만 기록한다". 실제 완료 횟수(`wins`)·시도 기록(`attempts`)·현재 판 삭제 단언은 통과하고, 238행의 "이미 기록한 판" 안내 개수가 1이어야 하는데 0이었다.
- 재현: 일반 상태에서는 반복해도 실패하지 않는다(부하 없이 현재 HEAD 8회 0건). CPU를 포화시키면(4코어에 busy loop 12~16개) 기준 main `1eba0eb`에서 1/30, 진단 코드를 넣은 같은 기준 main에서 5/40·3/40, 현재 HEAD에서 2/15로 같은 지점이 실패한다.
- 원인(진단으로 확인): 실패한 실행에서는 두 탭의 완료 전환이 모두 `sudoku.attempts = null`·`sudoku.current` 있음을 읽고 `duplicate=false`로 계획해 각자 "첫 기록"을 만들었다. 두 전환은 Web Locks로 직렬화되어 있어 겹쳐 돈 것이 아니다 — 먼저 끝난 탭의 `localStorage` 쓰기가 다른 탭(다른 렌더러 프로세스)의 `getItem`에 아직 보이지 않았다. 잠금은 순서를 지킬 뿐 Chromium의 탭 간 `localStorage` 가시성까지 보장하지 않는다. 부하가 클수록 그 지연이 커진다.
- 저장 원문과 실제 결과: 두 탭이 같은 낡은 값에서 같은 새 값(`wins=1`, 같은 시도 ID)을 계산해 쓰므로 저장된 원문은 한 번 센 것과 같다(단언 통과). 그러나 두 번째 탭의 화면에는 "이미 기록한 판" 대신 "첫 기록"이 보이고, 두 탭이 서로 다른 값을 계산하면(예: 완료 시간) 낡은 값에서 계산한 나중 쓰기가 앞 쓰기를 덮을 수 있다(관측한 실행에서는 값이 같아 이 단언은 통과했다; 다른 값에서의 덮어쓰기는 코드 읽기에 따른 추정이고 재현하지 않았다).
- 영향 범위: 기존 localStorage 권위(공개 제품)의, 두 탭이 같은 판을 같은 순간에 끝내는 드문 경우. 신규 IDB 권위는 트랜잭션 안에서 읽으므로 해당 없다(활성화 설계의 동기).
- 이 PR에서 하지 않은 것: 단언 삭제·완화, 재시도 허용, 저장 구조 변경. 해결하려면 LS 전환에 저장소 가시성 확인(예: 잠금 안에서 다른 탭의 마지막 쓰기를 확인할 때까지 기다리기)이 필요한데 이는 기존 LS 저장 설계의 변경이라 SAVE 범위 밖이다. 별도 작업으로 다루거나 IDB 활성화(D4/E)로 이 경로가 대체될 때 사라진다. 그 전까지 이 시험은 CPU가 포화된 러너에서 드물게 실패할 수 있다.

### 11.2 P1-4 — 닫힌 세션의 쓰기 접수

- 결함 재현: `leave()` 뒤 `saveSettings`가 계획이 비어 있는데도 IDB 쓰기(의도 기록 put · head put · 의도 기록 delete)를 남겼다. 의도 기록(prepare)은 계획보다 먼저 쓰이기 때문이다. `transition()`을 쓰는 공개 API(`resetRecords`·`deleteSaved`·`discard`·`pinGame`·`activate`·`restart`·`keepCurrent`)와 저장 작업(`saveSlot`·완료·실패 기록)도 같은 경로였다.
- 고침(최소 공통 경계): `session.js`의 `gated(transact)`가 IDB 세션에서 `leaving`이면 트랜잭션 접수 자체를 `failed`로 거절한다. `transition()`·`saveSlot`·설정·퀴즈·완료·실패 기록의 모든 `transact`가 이 경계를 지난다. 이미 접수되어 진행 중인 전환의 정산은 막지 않는다. 옛 저장소(LS)는 빈 계획이 아무것도 쓰지 않으므로 동작을 바꾸지 않았다.
- 접수된 뒤 닫힌 저장: 계획이 건너뛰어졌는데 `ok`로 정산되면 저장된 것처럼 대기 작업에서 빠지므로(진행이 복구 자료에서 사라짐), `saveSlot`은 `failed`로 돌려 기다리는 작업으로 남긴다.
- R4를 위한 계약: 세션 종료(`leave`)는 되돌리지 않고, 이 경계가 종료 뒤의 신규 쓰기를 모두 거절한다. 협력 lease 반납은 이 위에서 R4가 정한다(구현하지 않았다).
- 시험: `save-ux` "R3A" 2건(공개 쓰기 API 10여 개를 `leave()` 뒤 호출해 IDB 쓰기·readwrite 트랜잭션 0, 대기 작업 불변 / 접수 직후 닫힌 저장이 저장됨으로 처리되지 않음). 경계를 없애면 두 건 모두 실패한다.

### 11.3 P1-5 — 결과 확인 안내의 정확성

- 결함: `저장 결과 확인` 뒤 `detail.unconfirmed === false`를 "확인했어요"로 해석했다. 그러나 `unknown` 해제는 취소(revoked)·기록 누락/손상·권위 불일치에서도 일어난다(그때는 `reload`가 켜진다).
- 고침: `idb-store`가 `retry()`가 확인한 결과를 읽기 전용 `confirmation.kind`로 알린다 — `committed`(그 작업의 기록이 저장을 증명) · `revoked`(복구 결정으로 취소) · `evidence-lost`(기록 없음·손상·소유 불일치) · `authority`(권위 불일치) · `unfinished`(확인했으나 저장되지 않았거나 이 탭에 반영하지 못함). `unknown`이 풀렸다는 사실만으로는 어느 것도 만들지 않는다. 화면은 순수 함수 `describeConfirmation`으로 확인한 것과 확인하지 못한 것을 나눠 말한다. 같은 작업 ID·영속 증거 계약, `retry()` 구조는 그대로이고 새 작업으로 재실행하지 않는다.
- 상위 보류가 있으면(다시 열기·권위 불일치) 성공 문구에도 그 상태를 덧붙여 늦은 성공이 보류 안내를 덮지 못한다.
- 시험: 단위 5건(`describeConfirmation` 전 분기), 브라우저 4건(취소된 저장 · 손상된 기록 · 확인 뒤 다른 대기 저장 실패 · 확인이 늦게 끝나 상위 상태가 이미 다시 열기 필요). 확인 결과를 "항상 성공"으로 바꾸면 앞의 두 건이 실패한다.

### 11.4 P2-3 — `beforeunload` 등록 계약

- 정책과 등록 조건을 일치시켰다: 리스너는 IDB 제품에서 **이 탭에만 남은 저장 못 한 진행 또는 결과 불명 작업이 실제로 있고**(`reopenRisk`) 다시 열기를 확정하지 않았을 때만 있다. 이전에는 경고 상태(`alert`)만 조건이어서 잃을 것이 없는 경고에도 붙었다.
- 상태별(P2-4로 정정): 정상 — 없음 · 저장 작업 시작(저장 중 포함) — 실제 미저장 위험이 있으면 등록 · 저장 성공 — 해제 · 확정 실패·재시도 중 — 유지 · 결과 불명 — 유지 · 잃을 진행 없는 경고 — 없음 · 재열기 확정 — 닫히기 전에 해제. (R3A 첫 구현은 저장 중에는 판단을 바꾸지 않는다고 적었으나 §11.5에서 고쳤다.)
- 같은 상태(`failed`) 안에서 대기 작업이 생기는 경우를 놓치지 않도록 `idb-store`의 세부 상태 통지에 "대기 작업 유무"를 더했다(상태가 같아도 그 값이 바뀌면 한 번 통지).
- 시험은 이벤트의 `defaultPrevented`뿐 아니라 실제 `addEventListener`/`removeEventListener` 등록 수를 센다. 브라우저의 종료 경고는 환경에 따라 표시되지 않을 수 있어 항상 신뢰할 수 있다고 주장하지 않는다. C1의 capture 단계 `pagehide.persisted` 보호와 `pagehide` 저장 기회는 건드리지 않았다.

### 11.5 P2-4 — 저장 중 구간의 보호 공백 (조율자 추가 발견, 검토 HEAD `25de428`)

- 원인: `save-status.js`의 `show()`가 `store.status === "dirty"`이면 `syncGuard()`보다 먼저 반환했다. 그런데 `waitingIds`는 진행 중(active) 작업도 포함하고 `reopenRisk()`는 이를 미저장 위험으로 센다. 그래서 저장 작업이 시작된 뒤 끝나기 전의 구간에는 실제 위험이 있어도 리스너가 없었다(경고 표시 갱신을 건너뛰려던 early return이 보호 판단까지 건너뜀).
- 재현: 다른 탭의 트랜잭션이 저장 칸을 붙들게 해 저장 작업을 `dirty`로 붙잡아 두고(결정적) 리스너 수를 세면 0이었다. `syncGuard()`를 early return 뒤로 되돌리면 새 시험이 실패한다.
- 고침: `show()`의 첫 줄에서 `syncGuard()`를 부르고(표시 갱신과 분리), early return은 표시 갱신만 건너뛴다. 계약: 저장 작업 시작 — 위험이 있으면 등록 · 성공 — 해제 · 실패·재시도 중·결과 불명 — 유지 · 정상 — 없음 · 재열기 확정 — 페이지가 닫히기 전에 해제. 정상 입력도 저장이 진행되는 짧은 동안은 붙었다가 성공하면 떨어진다(`add`→`remove`).
- 시험: 저장 중 등록(`add`)·성공 뒤 해제(`remove`), 실패 뒤 유지·재시도 중 유지(`remove` 없음)·결과 불명 유지, 재열기 확정 시 `pagehide` 시점 해제, 정상 상태 0개. 모두 실제 `addEventListener`/`removeEventListener` 호출 수를 센다. 브라우저가 종료 경고를 실제로 표시하는지는 환경에 따르며 보장하지 않는다. BFCache 보호와 `pagehide` 저장 기회는 건드리지 않았다.

## 12. R4 — 명시적 저장 방식 전환 UX (검토 HEAD `d96c14a`)

범위: 옛 방식(localStorage)으로 시작한 문서에서 사용자가 직접 새 방식(IDB)으로 옮기는 순서와 화면. **시험 전용 조립에서만** 진입이 있고(`tests/browser/helpers/save-product.mjs`의 `requestSwitch`), 공개 제품은 진입이 없으며 IDB를 열지 않고 옛 권위 그대로다. 새 저장 권위·marker·원문 대조 규칙·저장 스키마는 만들지 않았고 `migrateSave`(독점 lease·재스캔·원문 대조·초기화·독립 재독·marker 검증)와 `startSave`(시작 판정)를 그대로 쓴다.

### 12.1 구성

| 층 | 파일 | 책임 |
| --- | --- | --- |
| 순서·분류(화면 없음) | `js/app/save-switch.js` | `switchReadiness`(정산 상태) · `captureSwitchSource`/`sourceUnchanged`(전환 원본 파일 글·변화 대조) · `runSwitch`(확정 뒤 순서와 결과 분류) · `migrationFileName` |
| 화면 | `js/ui/save-switch.js`, `index.html #save-switch` | 안내 → 정산 확인 → 원본 파일 받기 → 보관 확인 → `confirmButton` 두 번 눌러 확정 → 결과. 문구 함수 `describeReady`·`describeBlocked`·`describeSwitchResult`는 순수 함수 |
| 진입 | `js/ui/dialogs.js` `backupSection`의 `onSwitch`(있을 때만 `#backup-switch`) · `js/main.js` `requestSwitch`(시험 조립이 채움) | 기록 → 백업 영역 |
| 세션 정지 | `js/ui/save-status.js` `retire()` | 닫은 세션의 상태 창·경고·이탈 경고를 거둔다 |

### 12.2 정산 경계(새 편집과 쓰기 접수의 경계)

- 정산 확인(`switchReadiness`)은 미저장 · 결과 불명 · 저장 중 · 충돌 중 하나라도 있으면 보류한다. 미확정·미저장을 성공으로 합성하거나 버리지 않고, 화면에는 이유와 저장 상태 창으로 가는 길만 둔다. 이 상태에서는 원본 파일 받기·확정이 모두 막힌다.
- 확정 직후의 두 단계 — (1) 받아 둔 원본이 지금 저장 자료와 같은가 (2) 정산 상태 재확인 + `session.leave()` + `saveStatus.retire()`("seal") — 는 **하나의 동기 구간**이다(`await` 없음). 그 사이 새 쓰기가 접수될 틈이 없다. (1)·(2)가 실패하면 세션은 손대지 않은 채 `blocked`로 돌아온다(원본이 바뀌었으면 확인을 버리고 새 파일을 요구한다).
- 이후 `started.close()`로 협력 lease를 반납한다(이때 옛 저장소의 `writeLease`가 취소된다). 닫은 세션의 늦은 쓰기는 `leaving`(R3A `gated`는 IDB 쪽) **그리고** 취소된 `writeLease`로 거절된다 — 옛 방식 store의 `transaction`·`keep`이 `failed`를 돌려주고 저장소에 닿지 않음을 시험이 직접 확인한다(성공·사전 실패·사후 실패·보류 모두).

### 12.3 원본 파일과 보관 확인

- 파일은 기존 `exportMigrationSource()`가 만든 `{ "format": 1, "raw": { …저장 자료 전체의 원문 … } }`이다. 이름은 `sudoku-migration-source-YYYY-MM-DD.json`. 일반 백업(`data`·`app`), 복구 파일(`format: "sudoku-recovery"`)과 이름·모양이 다르고, 복구 파일 읽기(`readRecoveryFile`)는 이 파일을 받아들이지 않는다.
- "내려받기 요청"과 "파일이 보관됨"은 다르다. 앱은 요청만 알 수 있으므로 별도로 **"받은 파일을 따로 보관했어요"**를 직접 켜야 확정할 수 있다(요청이 실패하면 이 확인 자체가 막힌다). 받은 파일을 다시 골라 글자까지 같은지 비교하는 확인(`받은 파일 확인(선택)`)은 있되 필수는 아니다.
- 파일을 받은 뒤 저장 자료의 값 또는 키 목록이 달라지면(같은 문서·다른 문서 모두) 이전 확인을 모두 버리고 새 파일을 요구한다 — 화면 갱신 전에 확정을 눌러도 확정 직전 동기 구간에서 다시 대조해 `blocked`.
- 확정 전 취소(취소 버튼·Esc·닫기)는 받아 둔 확인을 버릴 뿐 문서·세션·상태 창·쓰기 권한을 바꾸지 않는다(시험: 쓰기 0·IDB open 0·이후 같은 세션이 옛 방식으로 계속 저장).

### 12.4 확정 순서

`confirmButton`(두 번 누름) → ① 원본 변화 대조 + ② 정산 재확인 + 세션 닫기(동기) → ③ 협력 lease 반납 → ④ `migrateSave({ confirmed: true, backup: 받은 원본 글 그대로 })` → ⑤ `startSave`의 실제 판정. ④의 `migrated` 반환만으로는 성공이라고 하지 않고, 새 시작 관측이 `idb`이면서 **그 head의 epoch(`store.display.epoch`)가 이번 `migrateSave`가 만든 epoch와 같을 때만** "바꿨어요"를 말한다(연결은 바로 닫는다). 다른 epoch의 새 방식은 `epoch-mismatch` 읽기 전용 보류다(§13.1). 반복 누름은 `busy`로 한 번만 받아들이고 `leave`·marker 쓰기도 한 번이다(시험).

### 12.5 결과 분류 — 초기화 전과 후

- **초기화 전**(`migrateSave`의 `confirmation-required`·`lock-unavailable`·`source-format`·`legacy-active`·`existing-evidence`·`source-changed`·`lock`·`inspect`·`source`): 새 시작 관측(`startSave`)을 한다. 관측이 옛 방식 후보이면 `resume` — 새 문서로 다시 열 수 있다(관측이 얻은 lease는 다시 열기 때 반납). 이미 새 방식이면 `other-switched`, 읽기 전용 보류이면 before-init 보류(복구 자료 받기만).
- **초기화 후·알 수 없음**(`initialize`·`verify`·`marker`와 목록에 없는 이유·`migrateSave` 예외·시작 판정이 `idb`가 아님): 되살리지 않는다. 새 관측도 하지 않고 D 읽기 전용 보류다(복구 자료 받기만, 새 판 놀이 없음). 목록에 없는 이유를 초기화 전으로 보지 않는 보수적 분류다.
- 금지(코드와 시험 모두): 닫은 세션 되살리기 · 자동 옛 방식 fallback · DB·marker 삭제 · 새 ID로 재실행. 시험이 `deleteDatabase`·`localStorage.removeItem/clear`·IDB 쓰기 0, marker 쓰기 시도 1회를 직접 센다.
- 결과를 보여 준 뒤 창은 닫을 수 없다(Esc·닫기 막음). 남는 것은 "다시 열기"(성공·재시작 가능·초기화 전 보류) 또는 "복구 파일 받기"뿐이며, 초기화 이후의 멈춤에는 "다시 열기"를 내지 않는다(§13.2).

### 12.6 시험

- 단위 `tests/unit/save-switch.test.mjs` 11건: 원본 정확성·형식·파일명 · 정산 보류 사유 · 닫기 전 차단 · 순서(seal→반납→migrate→start→idb 닫기) · 정확한 원본 전달 · `migrated`지만 시작 판정이 idb가 아닌 경우 · 사전 실패 세 갈래 · 사후 실패는 `start` 미호출 · 반납 실패 · 문구.
- 브라우저 `tests/browser/save-switch.test.mjs` 14건(실제 클릭·다운로드): 안내 문구와 취소 · 미저장 차단 · 결과 불명 차단 · 정확한 원본 파일(독립 파싱, 일반 백업·복구 파일과 구분) · 파일 생성 실패와 보관 확인 없음 · 값·키 변화 세 경우 무효화 · 다른 협력 탭이 열려 있을 때 보류(DB·marker 없음, 원문 불변, lease 반납) · 성공(DB·marker·이동 원본이 받은 파일과 같음, 실제 `startSave`가 idb, localStorage 쓰기는 marker 1회, 옛 자료 그대로) · 사전 실패 후 안전한 재시작 · 초기화 전 증거로 읽기 전용 · 초기화 후 marker 쓰기 실패(DB·옛 자료 유지, 삭제·재시도 없음, 이후 실제 시작 판정 hold) · 반복 누름 · 일반 백업 회귀 · 공개 제품(진입 없음·IDB open 0).

### 12.7 남은 한계

- 다른 문서(탭·설치 앱·예전에 내려받은 HTML)가 정말 닫혔는지는 브라우저 API로 증명할 수 없다. 협력하는 현재 문서는 Web Locks의 배타 lease로 감지해 `legacy-active`로 멈추지만 협력하지 않는 오래된 문서는 감지하지 못한다 — 안내 문구가 이를 숨기지 않는다.
- 내려받기 요청은 파일이 보관됐다는 증거가 아니다(직접 확인과 선택적 재선택 비교뿐).
- "다시 열기"는 새 문서로 시작하며(시험 조립에서는 `location.reload`), 옛 세션을 이어 쓰지 않는다. 초기화 후 보류에서 자동 복구·강제 인수는 없다(범위 밖).
- 결과 불명 상태의 **미확정 작업**(`unconfirmed`)은 옛 방식 store에서 만들기 어려워 브라우저 시험은 `reopenRisk`를 대체해 차단 경로를 확인했다(진짜 상태 생성은 IDB 세션 시험이 맡는다).
- 실제 제품 활성화(D4/E)·R5·R6은 하지 않았다.

## 13. D3 최종 — R4 후속 보완과 R5·R6 (검토 HEAD `2401c03`)

조율자가 R4를 CONDITIONAL로 판정하고(P1-6·P1-7·P2-5) R5·R6을 이어 지시했다. 이 절은 그 결과다. 저장 스키마·새 영속 marker·자동 복구·자동 fallback·강제 인수·증거 삭제는 도입하지 않았다.

### 13.1 P1-6 — 전환 성공의 epoch 동일성

- 결함: `observe`가 새 시작 판정이 `idb`라는 사실만으로 `switched`를 돌려줬다. 다른 문서가 먼저 바꿨거나 이전 시도의 흔적으로 다른 epoch의 새 방식이 골라져도 이번 전환의 성공으로 보였다.
- 고침: 시작 판정이 고른 head의 epoch(기존 증거 `store.display.epoch`)가 이번 `migrateSave`가 돌려준 epoch와 같을 때만 성공이다. 다르거나 읽지 못하면 `{ kind: "hold", stage: "after-init", reason: "epoch-mismatch" }`(연결은 닫고 아무것도 되살리지 않는다). legacy·hold는 기존대로 성공이 아니다. 새 권위 판별 체계·스키마는 없다.
- 시험: 단위 — 다른 epoch·`undefined`·`null`·읽기 실패는 보류, 같은 epoch만 성공(`save-switch.test.mjs`).

### 13.2 P1-7 — 초기화 이후 보류의 재열기 경계

정리한 사실(시험 조립에서 실제로 관찰):

| 멈춘 지점 | 이후 저장 증거 | 새 문서의 실제 시작 판정 | 화면 |
| --- | --- | --- | --- |
| 초기화 전(lease·검사·원본 대조·기존 증거) | 변화 없음 | 관측이 옛 방식 후보면 다시 열기 가능 | "다시 열기"(새 문서) |
| 초기화 실패 — 새 DB 생성이 원자적으로 취소됨(예: 이동 원본 저장 거절) | **DB 없음 · marker 없음** | **옛 방식 후보(legacy)** | 다시 열기 없음 |
| marker 쓰기 실패(`marker`) | DB 있음 · marker 없음 | 읽기 전용 보류(hold) | 다시 열기 없음 |
| 이동은 끝났으나 새 시작 관측이 실패 | DB·marker 있음 | 새 문서는 idb로 열릴 수 있음 | 다시 열기 없음 |
| `epoch-mismatch`·`migrate-threw`·알 수 없는 이유 | 알 수 없음 | 저장 증거에 따라 다름 | 다시 열기 없음 |

- 결정: 초기화 이후의 멈춤(`stage: "after-init"`)에는 일반 "다시 열기"를 내지 않는다. 그 버튼이 "옛 방식으로 안전하게 돌아가는 길"처럼 읽히거나 결과 불명 상태의 자동 legacy fallback 우회 경로가 되지 않게 하기 위해서다. 화면은 멈춘 지점(초기화 도중 · 확인 실패 · 시작 표시 확인 실패 · epoch 불일치)을 구분해 말하고, "이 창을 닫고 새로 여는 것은 앱이 막을 수 없다, 새로 열었을 때 예전 방식으로 열릴 수도 읽기 전용으로 멈출 수도 있다, 이 창이 그 결과를 정해 주지 않는다"고 알린다. 남는 동작은 복구 파일 받기뿐이고 창은 닫히지 않는다(닫으면 닫힌 세션 화면이 남기 때문). 초기화 전 보류와 성공·재시작 가능 결과는 그대로 "다시 열기"를 낸다.
- 시험: 실제 새 문서의 시작 판정으로 확인했다 — marker 실패 뒤 D 보류 조립(`useHoldStartup`)이 `hold`, 초기화 실패 뒤 제품 조립이 `legacy`(관찰 기록), 두 경우 모두 옛 저장 원문·DB·marker가 그대로이고 `deleteDatabase`·`removeItem`·IDB 쓰기가 0임. 이 시험은 reload 호출 횟수가 아니라 새 문서의 `startSave` 판정을 본다.
- **한계(조율자 보고)**: "초기화 실패에서 DB·marker가 모두 없으면 새 문서는 옛 방식 후보가 된다"는 현재 저장 구조(영속 시도 증거 없음)에서 구분할 수 없다. 브라우저 밖에서 저장 증거가 모두 지워진 경우나 새 설치와도 구분하지 못한다. 이를 막으려면 초기화 **이전**에 남는 영속 시도 증거(새 marker 또는 스키마)가 필요하고 이는 저장 스키마 변경이라 이번 범위 밖이다 — D4에서 결정해야 한다(§13.6).

### 13.3 P2-5 — 일반 백업 회귀

`count() >= 0` 단언을 없애고 실제 흐름으로 바꿨다: 내보내기(파일 이름·`app: "sudoku"`·`version: 2`·`raw` 없음) → 전환 원본 파일과 복구 파일을 고르면 "이 게임의 백업 파일이 아니에요"이고 바꾸기가 닫혀 있으며 저장 원문 불변 → v2 백업 선택·확인(두 번 누름)·복원(새 문서에서 반영, 새 저장 권위 없음) → v1 백업도 선택·확인 가능. v1/v2 계약과 D1 복구 파일 계약은 바꾸지 않았다. 공개 제품에서도 같은 거절·복원을 시험한다(`save-public.test.mjs`).

### 13.4 R5 — 접근성·반응형 (실제 결함 1건)

`tests/browser/save-surfaces.test.mjs` 11건. 세 화면 크기에서 열린 창마다 문서·창 가로 넘침, 창 밖 버튼·글, 버튼 글자·내용 잘림, 접근성 이름, 터치 높이를 잰다(각 상태·크기의 측정값은 시험 출력의 `SURFACE` 줄).

| 화면 크기 | 측정한 창 | 결과 |
| --- | --- | --- |
| 320×740(터치) | 저장 상태(공간 부족)·복구 안내·다시 열기 확인·전환 안내·원본 받음·전환 결과 | 위반 0 · 버튼 최소 44×44 · 창 폭 286px |
| 768×1024(터치) | 같음 | 위반 0 · 최소 44×44 · 창 폭 600px |
| 1280×800 | 같음 | 위반 0 · 최소 32×32(디자인 시스템의 비터치 크기; 44px 기준은 터치 화면) · 창 폭 600px |

그 밖에: 상태가 바뀌어도(공간 부족 → 복구 안내 → 다시 열기 확인) **판 좌표 변화 0px** · 다시 열기 확인의 첫 초점은 돌아가기(안전한 쪽)이고 돌아가기·Esc는 취소이며 눌렀던 자리로 초점이 돌아옴 · 전환 창에서 Tab·Shift+Tab이 배경 문서로 나가지 않고(모달 마지막에서는 Chromium이 초점을 브라우저 화면 쪽으로 넘겨 `document.activeElement`가 `body`가 된다 — 배경 요소로는 가지 않음) Esc·닫기는 `#backup-switch`로 복귀 · 창 이름(`aria-labelledby`)·`role="status"` 알림 칸·`aria-describedby`·스위치의 `label[for]`·모든 버튼의 이름 · 같은 상태 반복에서 화면 낭독 알림이 늘지 않고 회복 때 한 번 더 · 저장 상태·전환 창이 열린 동안 풀이 시계가 멈추고 판이 `aria-hidden`·`visibility: hidden`이며 좌표가 그대로이고 닫으면 다시 흐름(기존 관리 창 계약).

- **발견한 결함**: 전환 창의 "받은 파일 확인(선택)"이 파일 읽기를 기다리는 동안 창을 취소했다 새로 열고 원본 파일을 다시 받으면, 늦게 끝난 이전 읽기가 새 창의 안내 문구(그리고 확인 상태)를 덮어썼다. 같은 원본 객체와 확정 전 단계(`phase === "intro"`, 창이 열려 있음)일 때만 반영하도록 고쳤다. 재현 시험이 고치기 전에 실패했고 고친 뒤 통과한다.
- 확인하지 않은 환경: 실제 스크린 리더(NVDA·VoiceOver·TalkBack)의 낭독, 실기기 터치, Chromium 외 브라우저(Firefox·Safari), 강제 색상·고대비·큰 글꼴 설정, 가로 방향(844×390)의 전환 창. 시험은 Playwright Chromium의 `isMobile`·`hasTouch` 에뮬레이션이다.

### 13.5 R6 — 최종 통합과 공개 제품 비활성

`tests/browser/save-public.test.mjs` 4건(빌드한 한 파일 배포본):

- 배포 파일에 `indexedDB`·`sudoku.saveAuthority`·`migration-source`·시험 전역 이름이 없고, 전환 창 `#save-switch`는 빈 틀뿐이며 전환 창의 내용을 그리는 코드(`save-switch-confirm`·`save-switch-export`)도 없다.
- 첫 화면·판 풀이·기록·백업 내보내기 동안 **IDB open·deleteDatabase·databases 0회**, `#backup-switch` 없음, `window`에 `test*` 전역 없음, marker 없음, 값이 있던 키의 `removeItem`은 쓰기 저널 정리 외에 없음, 기존 localStorage 쓰기는 계속 일어남.
- 다른 문서가 남긴 marker가 있는 프로필에서도 공개 제품은 marker를 읽지도 지우지도 않고 옛 방식으로 열며 IDB를 열지 않음.
- 일반 백업 파일 선택·확인·복원 유지, 전환 원본·복구 파일 모양은 거절, 복원이 새 저장 권위를 만들지 않음.

이전 main(`1eba0eb`)과 공개 배포 산출물 비교: 단일 HTML 463.1 → 이 브랜치 478.3 KB(JS 383.1 → 398.2 KB). 번들에 들어가는 변경 파일은 `idb-store.js`(상태 세부 통지)·`save-recovery-summary.js`·`recovery-report.js`·`save-view.js`·`save-status.js`(상태 창)·`session.js`(`gated`·`reopenRisk`·`leave`)·`dialogs.js`(`onSwitch`가 있을 때만 버튼)·`main.js`(`requestRecovery`·`requestSwitch` 선언)이며 모두 새 방식이 아닌 한 동작하지 않는 경로다. `save-entry.js`·`save-recovery.js`·`save-switch.js`(앱·UI)는 번들 밖이다. 의도한 차이와 번들에 남는 유일한 시각적 흔적은 빈 `<dialog id="save-switch">`와 `dialogs.js`의 조건부 버튼 문자열이다(렌더되지 않음). 이 비교로 찾은 회귀는 없다(기존 localStorage·백업·두 탭·생명주기 시험 통과).

### 13.6 D4에서 해결하거나 독립 검증해야 할 사항

1. **영속 시도 증거**: 초기화 이후 결과 불명(§13.2)에서 새 문서가 옛 방식으로 열리지 않으려면 초기화 이전에 남기는 시도 증거(새 marker·스키마)가 필요하다. 현재 구조에서는 해결 불가이며 조율자 결정이 필요하다.
2. **실제 시작 통합**: 공개 `main.js`의 시작이 `startSave`를 부르게 할 때 — `hold` 상태의 읽기 전용 화면, 초기화 이후 멈춤의 "다시 열기 없음" 규칙, `epoch` 동일성 확인을 실제 제품 경로에서 유지해야 한다. 이 시험 조립의 `requestSwitch`·`window.test*`는 제품 검증이 아니다.
3. 협력하지 않는 오래된 문서(예전에 내려받은 HTML·설치 앱)와 새 방식의 공존, 브라우저 밖 저장 증거 삭제·신규 설치와의 구분, 자동 복구·강제 인수 정책.
4. 저장 상태 창·전환 창의 실기기 접근성(스크린 리더·터치) 검증, 가로 방향·Chromium 외 브라우저.
5. 옛 localStorage 탭 간 가시성 문제(§11.1)는 그대로다 — 이 작업은 시험을 완화하거나 가리지 않았다.

### 13.7 남은 저장·복구·전환 정책의 한계

- 초기화 이후 보류의 사용자 안내는 "앱이 결과를 정해 주지 않는다"까지만 말한다. 자동으로 되돌리거나 지우거나 다시 시도하지 않으므로 사용자가 복구 파일을 받아 두고 직접 판단해야 한다.
- 전환 원본 파일의 보관은 사용자의 확인에 의존한다.
- 시험 조립(`save-product.mjs`)은 공개 제품이 아니다. 실제 제품에서의 활성화·전환 진입은 D4/E다.

### 13.8 최종 검증 기록

- 로컬: eslint 0 warnings · tsc · format:check · unit 654 · browser 394(신규: `save-switch` 16 · `save-surfaces` 11 · `save-public` 4) · `build` · `build:pages` 성공.
- 첫 전체 browser 실행에서 `save-recovery-file.test.mjs` "a peer saves while collection is pending and the LS recheck reports exact in-scope changes" 1건이 실패했다(다른 탭이 쓴 `sudoku.settings`가 이 탭의 재확인에 보이지 않음 — §11.1과 같은 유형의 localStorage 탭 간 가시성 지연). 이 시험 파일은 `main`과 같고 단독 3회·전체 재실행에서 통과했다. 단언을 바꾸지 않았고 원인 해결은 여전히 이 작업의 범위 밖이다.
