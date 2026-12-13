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
