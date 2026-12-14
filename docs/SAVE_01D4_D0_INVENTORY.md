# SAVE-01D4 D4-0 — 실제 제품 시작 구조 및 저장 계약 조사

상태: **D4-0 조사 완료** · 조율자 독립 검토 반영 · Q1~Q8 정책 확정(§13) · **제품 코드·테스트·build 설정·저장 프로토콜 변경 없음**  
다음: D4-1 + D4-2(이 PR에서 시작하지 않는다. 조율자의 추가 승인 전 구현 금지)  
설계: [SAVE-01D4 설계](SAVE_01D4_DESIGN.md) §8 D4-0 · 금지 사항 §1

표기: **[확인]** = 이 SHA의 코드·시험을 직접 읽거나 실행해 확인한 사실. **[제안]** = 설계 제안(승인 전 구현하지 않는다). **[미확인]** = 이번 조사에서 실행·관측하지 않은 것(PASS로 쓰지 않는다). **[확정]** = 조율자 독립 검토에서 확정된 정책(§13). 본문의 [제안] 중 §13과 다른 것은 §13이 우선한다.

## 1. 조사 기준 SHA

| 항목 | 값 |
|---|---|
| 기준 main | `bd811d4d5ab4b775434b397ecde1b99f39f05030` (PR #149 SAVE-01D4 설계 병합, 2026-12-14) |
| 브랜치 | `research/save-01d4-inventory` |
| 실행한 것 | 코드 읽기, `npm ci` 후 scratch 디렉터리(저장소 밖)에서 esbuild 0.24.2의 iife·top-level await·지연 dynamic import 동작 확인 2건(§8.1) |
| 실행하지 않은 것 | lint·typecheck·unit·browser 시험(문서만 바꾸므로 CI에 맡김), 장애 주입 시험, 실제 BFCache·다중 탭 관측 |

## 2. 전체 시작 호출 그래프

### 2.1 공개 제품 진입 [확인]

```
index.html <script type="module" src="./js/main.js">   (개발용, ES 모듈)
deploy/index.html <script>(iife 번들)</script>          (tools/build.mjs:44-55, format "iife", target es2020)
  └ js/bundle.js:13  import("./main.js")                 (페이지 분기, Worker 분기는 생성기만)
      └ js/main.js 모듈 평가 — 전부 top-level, 하나의 동기 실행
```

`main.js`에는 top-level `await`가 없다. 아래 1~11은 **한 번의 동기 모듈 평가** 안에서 순서대로 실행된다. "비동기"는 그 단계가 예약만 하고 결과가 첫 화면 뒤에 도착한다는 뜻이다.

| # | 단계 | 위치 | 동기성 | 비고 |
|---|---|---|---|---|
| 0 | `requestRecovery`·`requestSwitch` 선언(값 없음) | `main.js:61`, `:69` | Sync | 시험 조립이 store 구간을 치환하므로 구간 밖에 둔다(주석) |
| 1 | `createStore({ area: storageArea(), locks: navigator.locks ?? null, tab })` | `main.js:75` | Sync | `writeLease` 없음 → 잠금 거절 시 무잠금 실행(`store.js:295`) |
| 2 | `store.previewRecovery()` | `main.js:76` | Sync | 메모리 `stuck`만 설정(`store.js:375-378`). 쓰기 없음 |
| 3 | 저널 있으면 `void store.keepAsync(KEYS.journal, … transaction(() => null))` | `main.js:77-78` | Async 예약 | Web Lock 안 `recover()`가 쓰기(§3 W2) |
| 4 | `createPersistence({ store, onQuarantined })` | `main.js:81-87` | Sync | 생성만. 읽기 함수 제공 |
| 5 | `createPracticeSlots({ store })` | `main.js:91` | Sync | 생성만 |
| 6 | `createSession({ store, persistence, slots, completion })` | `main.js:98-103` | Sync + Async 예약 | 생성자 안에서 설정→기록→`preserveLegacySaves`→현재 칸→보관함→(손상 현재 판 보관)→코스→skills→퀴즈 읽기(`session.js:87-119`) |
| 7 | `createCollections({ store, readIn })` | `main.js:106` | Sync | 생성만 |
| 8 | `applyScheme`·`applyPad`(설정 적용) · `hydrateIcons()` | `main.js:108-110` | Sync | DOM만. 저장 쓰기 없음(`settings.js:135-146`) |
| 9 | `mountHome`, `mountGame`, 튜토리얼 배치, `createGeneration`, 각종 버튼·대화상자 리스너, `mountSettings` | `main.js:139-972`, `:840` | Sync | 콜백 등록만. Game은 만들지 않는다 |
| 10 | `pagehide`(bubble) → 플레이 중이면 `game.persist()` | `main.js:977-979` | 리스너 | 첫 화면 이후 |
| 11 | `mountSaveStatus({ store, …, onRecovery: requestRecovery })` | `main.js:1001-1009` | Sync | `requestRecovery`는 **이 시점의 값**이 들어간다 |
| 12 | `storage`·`focus`·`visibilitychange`·`pageshow` 리스너 | `main.js:1030-1049` | 리스너 | |
| 13 | `installBrowserLifecycle` | `main.js:1052-1057` | Sync | `beforeprint`·`afterprint`·`popstate`(`browser-lifecycle.js:58-71`) |
| 14 | `refreshHome()` · `checkDay()` | `main.js:1059-1060` | Sync | 읽기와 타이머만 |
| 15 | `store.quarantined`이면 알림 | `main.js:1062` | Sync | |
| 16 | `syncBackGuard()` | `main.js:1063` | Sync | `history.pushState`만 |
| 17 | `takeLink()` → `readIncoming()` → `setIncoming(previous)` → `openLink(initial)` | `main.js:1064-1067` | Sync + Async 예약 | 링크가 있고 진행 중인 판이 없으면 **바로 판 생성**(§3 W11) |
| 18 | `hashchange` 리스너 | `main.js:1069` | 리스너 | |
| 19 | 서비스 워커 등록(매니페스트·http(s)일 때만) | `main.js:1073-1081` | Async | 저장 쓰기 없음 |

첫 화면이 "완성"되는 경계는 14(`refreshHome`)다. 1~17이 끝나기 전에 사용자 입력은 처리되지 않는다(한 번의 동기 평가라서). **[확인]** `index.html`의 정적 버튼은 main.js 평가 전에도 보이지만, 리스너가 없어 아무것도 하지 않는다.

### 2.2 시험 전용 조립(현재 유일한 startSave 제품 경로) [확인]

`tests/browser/helpers/save-product.mjs:4-99` `productStartupSource()`는 `main.js` 원문에서 `const store = createStore(` ~ `/** 저장 읽기 정책` 구간(1~3단계)을 문자열로 잘라 다음으로 바꾼 뒤 `page.route`로 제공한다.

1. `lifetime` AbortController와 `pagehide` **capture·once** 리스너(legacy이거나 시작 전이면 `lifetime.abort()` → lease 폐기)를 **await 전에** 등록한다.
2. `started = await startSave(options)`. 이 **top-level await**가 4단계 이후 전부를 늦춘다.
3. `hold`이면 throw한다(일반 조립 안 함).
4. idb이면 `pagehide` capture에서 `event.persisted`일 때 `store.requireRevalidation()`을 호출한다.
5. legacy이면 기존 2~3단계(`previewRecovery`·저널 `keepAsync`)와 `requestSwitch`·`window.test*`를 붙인다.

hold 전용 조립은 `productHoldSource()`(같은 파일 `:110-137`)이고, main.js를 쓰지 않는다. `mountSaveStatus({ store: null, hold: started, … })`와 `body.dataset.screen = "hold"`만 한다.

이 조립은 **소스 ES 모듈로만** 동작한다. 번들 build에서는 쓸 수 없다(§8.1). 설계 §1에 따라 D4 제품 통합의 증거로 재사용하지 않는다.

### 2.3 startSave 내부 [확인]

```
startSave(input)                                   save-entry.js:204
 ├ inspectSaveStartup(area, options)              save-startup.js:44  — marker 동기 읽기 + probeAuthority(IDB 생성 없는 탐색, async)
 ├ legacy-candidate → enterLegacy(area, locks, tab, options)   save-startup.js:62
 │    ├ acquireLegacyLease(locks, signal)          save-transition.js:11  — 공유 Web Lock "sudoku.saveAuthority". locks 없으면 lock-unavailable
 │    ├ inspectSaveStartup 재확인(lease 안)
 │    └ createStore({ area, locks, tab, writeLease: lease.signal })  → { kind:"legacy", store, close }
 ├ idb → openAuthority → revalidate(head·source·LS 원문·marker) → createIdbStore(authority, tab, revalidate)
 │       → { kind:"idb", store, close, intents }
 └ 그 밖 → held(...) → { kind:"hold", evidence, reason, cause, readCopies, snapshotRecovery, downloadRecovery, downloadRecoveryReport }
```

## 3. 저장 쓰기 inventory

"시점"의 **시작 전**은 store가 생기기 전, **초기화 중**은 main.js 동기 평가(§2.1의 1~17) 안, **첫 화면 이후**는 그 뒤 비동기로 도착하거나 사용자 동작으로 시작되는 것이다. "필요한 gate"는 D4 비공개 entry에서 요구되는 것이다. [제안]

| ID | 항목 | 발생 위치 | 시점 | 동기성 | 쓰기 대상 | 현재 guard | 필요한 시작 gate | 시작 판정 이전 실행 가능성 |
|---|---|---|---|---|---|---|---|---|
| W1 | `previewRecovery` | `main.js:76` → `store.js:375` | 초기화 중 | Sync | 메모리(`stuck`)만 | — | legacy에서만 호출. **idb store는 `fail("legacy-only")`로 throw**(`idb-store.js:504`) | 공개: store 생성 직후. 비공개: 판정 뒤로 늦춰야 함 |
| W2 | 저널 복구 `keepAsync(KEYS.journal)` → `transaction` → `recover()` | `main.js:77-78`, `store.js:170-198`, `:280-308` | 예약은 초기화 중, 쓰기는 Lock 획득 뒤 | Async | localStorage(키 재쓰기·`sudoku.rev`·저널 삭제·`sudoku.unreadable`) | Web Lock `sudoku.storage`, `canWrite()`(writeLease 있을 때) | legacy에서만. hold에서는 0회 | 공개: 있음. 비공개 legacy는 lease 획득 뒤로 |
| W3 | **모든 legacy `transaction`의 선행 `recover()`** | `store.js:283` | 첫 transaction마다 | Async | localStorage | 위와 같음 | W2와 같음 | 아래 W4·W5·W6이 시작 중 transaction을 만들므로 W2가 없어도 복구 쓰기가 생길 수 있다 |
| W4 | `preserveLegacySaves(store)` | `session.js:89` → `backup.js:122-136` | 초기화 중 예약 | Async | LS: v3 판이 있을 때만 `sudoku.legacy.v3`. **IDB: 계획이 null이어도 intent 레코드(prepare) 쓰기 발생** | legacy transaction guard / IDB operation | session 생성은 판정 뒤. hold에서는 session 없음 | 공개: 매 시작. 비공개 idb: **매 시작마다 IDB 쓰기 트랜잭션 ≥1**(§4.3 D7) |
| W5 | 손상된 현재 판 → 보관함 원소로 보존 `transition` | `session.js:98-112` | 초기화 중 예약 | Async | LS 또는 IDB `sudoku.library` | transaction guard | 위와 같음 | 현재 칸 원문이 손상됐을 때만 |
| W6 | 읽지 못한 원문 보호 `protect` | `persistence.js:29-54`(`loadKept`·`restoreStored`·`parseLibrary` 경유) | 초기화 중 예약(session 생성자의 읽기) | Async | LS `sudoku.unreadable` / IDB keepAsync `protect:N` | LS는 `defer` 후 transaction. IDB는 `inTransaction` 아니면 keepAsync | 위와 같음 | 손상 원문이 있을 때 |
| W7 | 설정 정규화 | `session.js:87`(`normalizeSettings`) | 초기화 중 | Sync | **메모리만** | — | — | 정규화 결과를 저장하지 않는다. 저장은 사용자 변경(`saveSettings` `session.js:193`)이나 판 화면의 설정 콜백(`main.js:164-165`)에서만 |
| W8 | 설정 적용 `applyScheme`·`applyPad` | `main.js:108-109` | 초기화 중 | Sync | DOM만 | — | — | 저장 쓰기 없음 |
| W9 | `pagehide` → `game.persist()` | `main.js:977-979` | 첫 화면 이후 | Sync 접수 → Async 쓰기 | LS/IDB 현재·연습 칸 | 플레이 화면일 때만. 비공개 legacy는 capture의 `lifetime.abort()`로 lease를 먼저 폐기(시험 조립), idb는 `requireRevalidation()` | **비공개 entry가 main.js보다 먼저 capture 리스너를 등록**해야 한다. 이 로직은 지금 시험 조립에만 있고 main.js·`save-entry.js`에는 없다 | 판정 전에는 main.js 리스너가 없음 |
| W10 | Game 생성·편집 | `play`/`startNew`/`generateNew`(`main.js:331-497`) → `session.activate`·`persistGame` | 첫 화면 이후(사용자 동작 또는 W11) | Async | LS/IDB | session `gated`(IDB, `leave` 뒤 거절), 판 칸 guard | hold에서는 main.js를 조립하지 않음 → 0회 | mountGame 자체는 판을 만들거나 쓰지 않는다 |
| W11 | 공유 링크 자동 처리 | `main.js:1064-1067`, `openLink` `:689-705` | 초기화 중 시작 → 생성 Worker 뒤 쓰기 | Async | 판 생성 시 LS/IDB. `setIncoming`은 **sessionStorage `sudoku.incoming`**(`links.js:64-83`) | 진행 중 판이 있으면 메뉴로 보류 | 판정 뒤에만. hold에서는 링크를 읽지 않음(`takeLink`의 `history.replaceState`도 하지 않아 링크가 주소에 남음) | 비공개 entry가 main.js를 판정 뒤에 평가하면 자동으로 늦춰짐 |
| W12 | 일반 백업 복원 `restoreBackup` | `main.js:865` → `backup.js:83-115` | 사용자 동작 | Async | LS 전체 백업 키 / IDB head | 한 transaction(저널) | hold에서는 기록 창 자체가 없음 | — |
| W13 | 백업 내보내기 `downloadBackup` | `main.js:984-988` → `backup.js:26-72` | 사용자 동작 | Async | LS: `transaction`(빈 쓰기, `recover()` 포함). IDB: `refresh()` 읽기 | | 쓰기 아님. 단 LS는 W3 경로를 탄다 | — |
| W14 | 완료 기록·collections 변경 | `session.finishGame` `session.js:390-449`, `collections.js:33`, `:43` | 사용자 동작(승리·즐겨찾기) | Async | LS/IDB | keepAsync / transaction | hold 0회 | — |
| W15 | 다른 탭 동기화 | `session.syncOtherTabs` `session.js:684-693` | 이벤트(storage·focus·visible·pageshow) | Async | LS: 남의 저널이 있으면 `transaction` → W3 | `leaving` | idb는 `refresh` 읽기 | — |
| W16 | 다른 탭 칸 인수 `takeOver` | `main.js:996-999`, `session.js:710-717` | 사용자 동작 | Async | LS/IDB | conflict 상태에서만 | hold 0회 | — |
| W17 | `localStorage` 직접 쓰기 | `storage.js:92-93` `save()` | 호출자별 | Sync | LS | 없음(store 우회) | — | **main.js 시작 경로에는 호출자 없음** [확인: `js/` 전체 import grep — 유일한 호출 모듈은 `js/ui/glossary.js:5`의 독립 선호값 `techniqueTier`이고, 용어집을 연 뒤 사용자 동작에서만 쓴다]. 비공개 idb 시작에서도 이 키는 IDB가 아니라 LS에 남는다(B0 기록, CURRENT.md) |
| W18 | marker 쓰기 | `save-migration.js:201` | 명시적 전환만 | Sync | LS `sudoku.saveAuthority` | 배타 `TRANSITION_LOCK` | 공개 0회 | 시작 경로에 없음 |
| W19 | IDB 생성 | `createMigratedAuthority` `save-authority.js:204-299` | 명시적 전환만 | Async | IDB `sudoku-save`(head + migration-source) | versionchange 1회 | 공개 0회 | `probeAuthority`는 생성하지 않음(`save-migration.test.mjs:34` `databasesAfterProbe: []`) |
| W20 | sessionStorage `sudoku.incoming` | `links.js:79-83` | W11과 같음 | Sync | sessionStorage | — | 저장 권위 밖(백업·IDB 대상 아님) | — |
| W21 | `history.pushState`/`replaceState` | `browser-lifecycle.js:30`, `links.js:56` | 초기화 중 | Sync | 세션 기록 | — | 저장 아님 | — |

정리 [확인]: 공개 제품에서 시작 중 **실제 저장 쓰기가 생길 수 있는 경로는 W2·W3·W4·W5·W6·W11** 여섯 갈래다. 모두 `store` 메서드를 거치며, `store`가 만들어진 **뒤에만** 실행될 수 있다. store보다 먼저 저장소에 쓰는 top-level 코드는 없다. 따라서 "판정 전 쓰기 0"은 **store를 판정 뒤에 넘기고 그 뒤에 main.js를 평가하면** 구조적으로 성립한다. 이번 조사에서 관측으로 확인하지는 않았다.

## 4. 기존 Store와 신규 Store 인터페이스 비교

### 4.1 비교 대상 [확인]

- **P** = 공개 `createStore({ area, locks, tab })`(`main.js:75`). `writeLease` 없음.
- **L** = `startSave()`의 legacy: `createStore({ area, locks, tab, writeLease: lease.signal })`(`save-startup.js:68`). **같은 팩토리**이고 차이는 `writeLease` 하나다. 반환은 `{ kind, store, close }`.
- **I** = `startSave()`의 idb: `createIdbStore(authority, tab, revalidate)`(`idb-store.js:39`). 반환은 `{ kind, store, close, intents }`.

### 4.2 호출자가 실제로 쓰는 멤버 [확인: 모듈별 `store.` 사용 grep]

| 호출자 | 쓰는 멤버 |
|---|---|
| `main.js` | `previewRecovery` `text` `keepAsync` `transaction` `read` `kind` `quarantined` `status` `conflictId`(save-status 경유) |
| `session.js` | `kind`(30곳 분기) `pending` `transaction` `seen` `read` `keepAsync` `drop` `text` `markConflict` `unconfirmed`† `status` `recovery`† `note` `waitingIds` `revision` `refresh`† `recoveryMemory`† `conflictId` |
| `persistence.js` | `read` `quarantine` `protect` `kind` `quarantined` `onQuarantined`† `note` `keepAsync` `inTransaction`† |
| `practice-slots.js` | `read` `quarantine` |
| `collections.js` | `transaction` `read` |
| `backup.js` | `kind` `transaction` `keys`† `refresh`† `read` `quarantine` `held`† `display`† |
| `save-status.js` | `kind` `status` `onStatus` `detail`† |

† = I에만 있고, 호출부가 `store.kind === "idb"`로 분기한 안에서만 쓴다.

### 4.3 계약 비교

| 계약 | P(공개 LS) | L(startSave legacy) | I(startSave idb) | 판단 |
|---|---|---|---|---|
| 팩토리·`kind` | `createStore`, `"legacy"` | 같음, `"legacy"` | `createIdbStore`, `"idb"` | **D1** L은 P와 같은 객체 형태. 호출자의 `kind` 분기는 L을 P와 똑같이 다룬다 |
| `read`/`text` | LS 동기 읽기(+`stuck` 저널 우선) | 같음 | 확인된 head(`display`) 또는 계획 중 head의 동기 읽기 | 셋 다 동기. I는 다른 탭 변경을 `refresh()` 전에는 보지 못한다 |
| `transaction(plan, settle?)` | Web Lock `sudoku.storage` 안 동기 `recover`→plan→`commit`. Promise. **잠금 거절 시 무잠금 실행** | 같지만 **잠금 거절 시 `failed`**(`store.js:295`), lease 폐기 뒤 `put` 거절 | 직렬 큐(`enqueue`) → intent prepare → plan → head put. `settle`을 같은 순서에서 실행. **빈 계획도 IDB 쓰기** | **D2** 반환 모양 `{result,value,revision?,recovered?}`은 같다. `session.transition`이 I만 `settle`로 분기(`session.js:80-85`) |
| `keep(id, job)` | 동기 | 같음 | `fail("async-required")` throw | 시작·세션 경로에 `store.keep` 호출 없음 [확인 grep] |
| `keepAsync(id, job)` | 대기 Map + retry | 같음 | job·intent 객체, 앞선 job 취소, `reloadRequired`면 대기만 | 셋 다 Promise\<WriteResult> |
| `commit`/`recover`/`previewRecovery` | 동작 | 동작(lease 확인) | **`fail("legacy-only")` throw** | **D3** main.js 76~78행을 I에 그대로 쓸 수 없다. 시험 조립도 legacy에서만 부른다 |
| `protect(key,text,reason,{defer})` | defer 지원 | 같음 | 계획 안이면 stage, 아니면 `unsafe`에 추가(defer 무시) | persistence가 `kind`로 분기(`persistence.js:30-45`) |
| 상태 `status` | clean·dirty·failed·conflict | 같음 + **lease 폐기 시 `failed`**(`store.js:263`, abort 시 notify `:272`) | 같은 4값 + `reloadRequired`·`unavailable`·`unknown`·재검증 대기(`dirty`) | 값 집합 같음 |
| `onStatus` | 상태가 바뀔 때만 | 같음 + lease abort | 상태 또는 `detail` 키가 바뀔 때(`idb-store.js:98-107`) | save-status가 둘 다 처리 |
| revision | `sudoku.rev` `{n,tab}` | 같음 | `display.rev` | `session.currentResult`(`:57`)는 `n`만 비교 |
| guard | `seen` 글자 비교(`note`/`seen`) | 같음 | `seen` = `{text, n}`, 계획 안 guard는 authority가 판단 | 호출 형태 같음 |
| close·lease 수명 | 없음(탭 수명) | `started.close()` → 공유 lease 해제. `options.signal` abort → lease 폐기 | `started.close()` → `authority.close()` | **D4** L·I에는 문서 수명 동안 붙잡을 자원이 있다. main.js에는 `close`를 부를 곳이 없다(필요한 곳: 전환 직전·`reloadApp`) |
| conflict | `markConflict`/`resolve`/`conflictId` | 같음 | 같은 이름, 내부 job 형태만 다름 | 호환 |
| failed 후 재시도 | `retry()` | 같음(lease 폐기 뒤 영구 failed) | `retry()` + unknown 확인 + `confirmation` | **D5** L은 BFCache 복귀 뒤 lease를 다시 얻는 경로가 없다 |
| pagehide | main.js bubble 리스너의 `game.persist()`만 | 시험 조립 capture의 `lifetime.abort()`가 먼저 lease 폐기 | 시험 조립 capture의 `requireRevalidation()`(persisted일 때) | **D6** 이 capture 리스너는 **시험 조립에만** 있다 |
| pageshow·focus·storage | `refreshOtherTabs` → `syncOtherTabs`(restored면 아무것도 안 함) | 같음 | `refresh(restored)` → 재검증(`revalidate`) 후 sync | session이 분기(`session.js:695-704`) |
| 시작 시 IDB 쓰기 | 0 | 0 | **W4 `preserveLegacySaves`가 매 시작마다 intent prepare** | **D7** 설계 §4 "초기 화면이 불필요한 저장을 일으키지 않는지" 계측 대상. 프로토콜 변경 없이 기록만 한다 |
| 기존 session 호환 | 기준 | `createSession`에 그대로 넣을 수 있음(같은 팩토리) | 이미 `SessionStore` 유니언 타입(`idb-store.js:573`)이고, 시험 조립에서 실제 main 조립에 쓰인다 | **adapter 불필요** |

결론 [확인 + 판단]: **L·I 모두 반환된 `store` 객체를 그대로 persistence·slots·session·collections·save-status·backup에 넣을 수 있다.** 시험 조립이 같은 main.js 코드로 이미 이 조합을 쓴다. adapter는 필요 없다. 실제 차이는 아래 다섯 가지뿐이고, 모두 **main.js나 비공개 entry의 조립 순서** 문제다. store 계약을 바꿀 필요는 없다.

1. D3: legacy일 때만 `previewRecovery`·저널 keepAsync(main.js 76~78행).
2. D4: `started.close`를 전환·다시 열기 경계에서 쓸 수 있게 전달.
3. D6: 판정 전에 등록되는 capture `pagehide`(legacy: lease 폐기, idb: `requireRevalidation`).
4. D5: legacy lease가 폐기된 뒤 BFCache로 돌아온 문서의 처리(D4-3 범위. 지금은 영구 `failed`).
5. 복구 내보내기(`requestRecovery`)와 전환(`requestSwitch`)이 main.js 내부 값(`session`, `game.recoveryView`, `courseStep`, `courseFree`, `saveStatus`)을 써야 한다.

## 5. 초기화 전후 쓰기 가능성

| 구간 | 공개 P | 비공개 L/I(제안 구조) |
|---|---|---|
| 모듈 평가 전(정적 HTML) | 쓰기 없음 | 같음 |
| startSave 판정 중 | 해당 없음 | marker `getItem`, IDB 생성 없는 open(probe)만. **쓰기 0**(W19 아님) [확인: `probeAuthority`·`databasesAfterProbe`] |
| legacy lease 대기 | — | 쓰기 0. **시간 제한 없음**(§11 R5) |
| idb revalidate | — | 읽기만(`readMigration`, `captureLegacySource`, marker) |
| main.js 동기 평가 | W1(메모리), W2~W6 예약 | L: P와 같음. I: W1~W3 없음, **W4·(W5·W6) IDB 쓰기** |
| 첫 화면 이후 | W9~W16 | 같음 |

**[확인]** 시험 조립이 보여 주듯, 판정을 main.js 평가 **앞**으로 옮기면(그 동안 main.js의 어떤 코드도 실행되지 않음) 판정 전 저장 쓰기 경로는 남지 않는다. 판정이 끝나기 전에 시작되는 일은 비공개 entry가 직접 등록하는 capture `pagehide`뿐이고, 이것은 쓰기를 **막기만** 한다.

## 6. Hold 진입 및 차단 가능성

### 6.1 hold에서 금지된 동작과 차단 근거

| 금지 동작 | 차단 방법 | 근거 |
|---|---|---|
| Game 생성·편집 | **main.js를 평가하지 않는다** → `mountGame`·`play` 자체가 없다 | [확인] `productHoldSource`가 같은 방식이다 |
| 설정 저장·기본값 정규화 쓰기 | session 없음. 정규화는 원래 메모리만(W7) | [확인] |
| 저널 복구 | store 없음(`held()`는 store를 반환하지 않음) | [확인] `save-entry.js:178-201` |
| 일반 백업 복원 | 기록 창(`openRecords`) 리스너 없음 | main.js 미평가 |
| 공유 링크 자동 실행 | `takeLink`·`openLink` 미실행 | main.js 미평가. 링크는 주소에 남는다 |
| pagehide 저장 | main.js 리스너 없음 | |
| 저장 권위 인수 | `held` 객체에 `takeOver`·`close`·`store` 없음. save-status는 hold이면 "다시 열기"만 그린다 | [확인] `save-status.js:262-263` |
| 키보드 단축키·메뉴·home 콜백 | main.js·`mountGame`·`mountHome` 미평가로 리스너 없음 | |

### 6.2 재사용할 수 있는 읽기 전용 API [확인]

`held()`가 이미 `readCopies()`·`snapshotRecovery()`·`downloadRecovery(signal)`·`downloadRecoveryReport(signal)`·`cause`를 제공한다. `mountSaveStatus({ store: null, hold, onRecovery })`가 hold 문구(`save-view.js` `describeSave`의 `hold`), 복구 파일 받기(취소 포함), "다시 열기"를 그린다. 읽기 전용 동작은 `tests/browser/save-recovery.test.mjs`(CURRENT.md 기록상 표적 13개, hold·IDB 생성 없음 `:222-234`)와 `save-recovery-file.test.mjs`가 시험 조립에서 검증했다.

### 6.3 hold 화면에서 부족한 것 [확인 → D4-2 작업]

- `body[data-screen="hold"]`에 대한 CSS가 없다. `css/shell-home.css:143-146`은 `menu`이면 `.stage`, `play`이면 `.home`만 숨긴다. hold에서는 **첫 화면과 게임 화면이 둘 다 보이고**, 정적 버튼은 눌러도 반응이 없다. D4-2에서 hold 조합(무엇을 보이고 무엇을 숨기는지)을 `docs/DESIGN_SYSTEM.md` "화면 조합 패턴"에 추가하고 디자인 시험을 갱신해야 한다(AGENTS.md UI 규칙).
- 상태 창을 여는 머리글 버튼(`alert`)은 `view.alert`일 때만 보인다(`save-status.js:427`). hold에서 이 버튼이 실제로 보이는지는 시험 조립 시험이 다루지만, 비공개 build에서 다시 관측해야 한다. [미확인]
- `hydrateIcons()`만 하고 `mountSettings` 등은 하지 않으므로, 머리글의 설정·도움말 버튼도 반응하지 않는다. 숨길지 비활성으로 남길지는 D4-2 UI 결정이다.

## 7. 공통 앱 조립부 추출 제안

### 7.1 후보 비교 [제안]

| 후보 | 내용 | 공개 영향 | main.js diff | 판단 |
|---|---|---|---|---|
| A. main.js top-level await | 시험 조립처럼 `await startSave()` | **번들 불가**: esbuild iife·es2020에서 TLA 오류(§8.1) | 작음 | 기각 |
| B. 비공개만 ESM 번들 | 비공개 build를 `format:"esm"`+인라인 module script로 | 공개와 산출 형식이 다르다. `bundle.js:12`의 `document.currentScript`가 module script에서 `null`이라 Worker 소스가 빈다 | 작음 | 기각(산출 형식 차이 = 검증 대상 차이) |
| C. 본문 전체를 `startApp(store)` 함수로 | main.js 75~1069행을 함수로 감쌈 | 동작 같음 | **약 1000행 들여쓰기 변경**. 시험 조립의 문자열 잘라내기 깨짐 | 가능하지만 diff·검토 부담이 큼 |
| **D. 시작 인계 모듈 + 지연 import** | 비공개 entry가 `startSave()` 결과를 작은 모듈에 넘긴 뒤 `import("./main.js")`. main.js는 넘겨받은 것이 없으면 지금처럼 `createStore` | 공개 번들에는 인계 모듈의 읽기 함수만 들어가고 IDB 문자열은 없음 | 수십 행 | **추천** |

### 7.2 추천안 D의 구조 [제안]

```
공개:   bundle.js ──import("./main.js")──▶ main.js: takeStartup() === null → createStore(...) (현행 그대로)
비공개: bundle-d4.js ─ capture pagehide 등록 ─ startSave(options)
          ├ hold   → hold 전용 조립(main.js를 import하지 않음): hydrateIcons + mountSaveStatus({store:null, hold})
          └ legacy/idb → provideStartup(started) → import("./main.js")
                         main.js: takeStartup() → started.store 사용
```

main.js에서 바뀌는 곳(예상, 승인 후 확정):

1. 75행: `const startup = takeStartup();` `const store = startup?.store ?? createStore({...})`.
2. 76~78행: `if (store.kind === "legacy")`로 감싼다(D3). P와 L은 둘 다 legacy라 공개 동작은 같다.
3. `requestRecovery`·`requestSwitch`: 인계 객체가 주는 생성 함수를 main.js 내부 값으로 한 번 부른다. 예: `requestRecovery = startup?.recovery?.({ session, captureScreen })`. **`mountSaveStatus`(1001행) 전에** 정해야 한다. `saveStatus`가 필요한 `requestSwitch`는 클릭할 때 늦게 참조하는 클로저로 둔다.
4. `reloadApp`·전환 seal 경계에서 `startup?.close`(D4).

"인계 모듈"은 `let started = null`과 `provide`·`take` 두 함수뿐인 상태 칸이다. adapter·registry·event bus가 아니며, store 계약을 감싸지 않는다. 공개 번들에서 `provide`는 호출자가 없어 tree-shake된다(§8.1 실험).

### 7.3 질문별 답

| 질문 | 답 |
|---|---|
| 공통 함수로 분리할 수 있는 구간 | 분리하지 않는다. main.js 전체가 곧 공통 조립이다. 비공개 entry가 **평가 시점**을 늦추는 것으로 충분하다 |
| startSave를 기다리는 동안 늦춰야 하는 코드 | main.js 전부(§2.1 1~19). 비공개 entry의 capture `pagehide`만 먼저 등록한다 |
| 함수 분리만으로 해결되는가 | 된다(후보 C). 다만 D가 같은 효과를 훨씬 작은 diff로 낸다 |
| 별도 build entry가 가장 단순한가 | 그렇다. 번들이 iife라 시작 공급자를 고르는 유일한 build-time 경계가 entry다 |
| 공개 index.html·단일 파일 build 영향 | `index.html`·`bundle.js`·`build`/`build:pages` 출력 경로는 그대로 둔다. 공개 번들은 인계 모듈 연결만큼 바뀐다. **이전 번들과의 바이트 동일성은 요구하지 않는다**(§13 공개 번들 검증 기준). 대신 기존 LS 동작 유지, IDB·migration 코드 미포함(`save-public.test.mjs:51-65`), 일반 시작의 IDB open 0회, 기존 공개 제품 시험 전체 통과를 확인한다 |
| hold에서 일반 조립을 생략할 수 있는가 | 생략할 수 있다. 시험 조립 `productHoldSource`가 이미 그렇게 한다 |

## 8. 공개/비공개 build entry 분리 제안

### 8.1 확인한 build 제약 [확인]

- `tools/build.mjs:44-55`: entry `js/bundle.js`, `format: "iife"`, `target: "es2020"`, `define: { "globalThis.__SUDOKU_BUNDLED__": "true" }`.
- scratch 실험(저장소 밖, esbuild 0.24.2):
  - top-level await가 있는 모듈을 dynamic import하는 entry → `es2020`: "Top-level await is not available in the configured target environment", `es2022`: "Top-level await is currently not supported with the "iife" output format". **번들 불가.**
  - 인계 모듈 + `Promise.then(() => import("./main.js"))` → iife에서 main.js가 **provide 뒤에** 평가되고, 공개 entry 번들에는 비공개 값 문자열이 없다(minify).
- `tests/browser/save-public.test.mjs:51-65`: 공개 번들에 `indexedDB`·`sudoku.saveAuthority`·`migration-source`·`window.test` 등이 없어야 한다. `save-entry.js`·`save-recovery.js`는 `save-authority.js`를 가져오므로 **main.js가 정적으로 import하면 안 된다.**
- `bundle.js`의 Worker 분기는 `document.currentScript.textContent`를 Worker 소스로 쓴다. 비공개 entry도 이 앞부분을 똑같이 가져야 한다.

### 8.2 제안 [제안]

| 항목 | 제안 |
|---|---|
| 비공개 entry | `js/bundle-d4.js`(가칭, D4-1에서 확정). `bundle.js`와 같은 Worker 분기 + startSave 시작. **전환 UI(`ui/save-switch.js`)와 migration·recovery·startSave 모듈은 이 entry에서만 import한다**(§13 Q2) |
| build | `tools/build.mjs`에 entry·출력 위치를 인자로 받는 비공개 대상을 추가(예: `--d4` → `deploy-d4/`). 공개 `build`·`build:pages`의 인자와 출력은 그대로 |
| Pages 배포 | 비공개 산출물을 **공개 Pages workflow에 올리지 않는다**. Pages 형태 검증은 별도 hostname의 격리 환경에서만 한다(§13 Q3) |
| 런타임 분기 | 없다. URL query·localStorage flag·`window.test*`를 쓰지 않는다. 시험은 산출물의 실제 UI와 IndexedDB·localStorage 원자료로 관측한다 |
| 개발용 | 소스 ES 모듈 HTML 진입(예: `d4.html`)은 만들지 않는다. 개발·반복 시험은 localhost에서 비공개 build 산출물을 연다(§13 Q3) |

## 9. 초기화 실패 원자성 검증 현황

### 9.1 계약 [확인]

`createMigratedAuthority`(`save-authority.js:204`) → `connect(..., probe=false, original)`:

- `open(name, 1)`의 `onupgradeneeded`에서 `oldVersion !== 0`이면 `missing-head`로 중단한다(이미 있는 DB에는 시드하지 않음).
- 같은 versionchange 안에서 `createObjectStore(STORE)`, `add(seed, "head")`, `add({format:1, epoch, raw: original}, "migration-source")`를 실행한다. add 오류·예외·취소·시간 초과는 모두 `stop()` → `upgrade.abort()`로 이어진다.
- `onsuccess`에서 `original && !seeded`이면 `initial-conflict`로 닫고 실패한다.
- 이어서 `migrateSave`(`save-migration.js:180-207`)가 `verify` 단계(새 연결로 다시 열어 head·source·LS 원문·marker 부재 확인)를 거친 뒤 `marker` 단계(`setItem` 후 다시 읽어 확인)를 실행한다.

### 9.2 기존 시험 [확인: `tests/browser/save-migration.test.mjs`]

| 실패 지점 | 기존 시험 | 단언 | 판단 |
|---|---|---|---|
| DB 생성 직전(open 자체 실패) | **없음**(`deniedDb`는 probe 시험 `:49-53`이고 migrate 시험이 아님) | — | 추가 필요 |
| objectStore 생성 중 | **없음** | — | 추가 필요(`createObjectStore` throw 주입) |
| head 기록 중 | **없음**(주입은 `migration-source` add만 `:362-371`) | — | 추가 필요(`add(…, "head")` 오류·throw) |
| migration-source 기록 중 | `quota`(add throw), `abort`(add 성공 뒤 `tx.abort()`), `cancel`(add 성공 뒤 signal abort) `:353-428` | `reason:"initialize"`, 시작 판정 `legacy-candidate`/DB `absent`, `enterLegacy` 성공, `sudoku.current` 원문 1개 보존, marker null | 있음. 단 LS 원문은 **키 1개**(`"  null  "`)만 비교한다 |
| versionchange abort | 위 `abort` | 위와 같음 | 있음 |
| DB 재개방·검증 실패 | `reopen`(세 번째 open SecurityError) | `reason:"verify"`, 시작 판정 `hold`/DB `head`, `enterLegacy` → `hold` | 있음 |
| marker 기록 실패 | `marker`(area proxy `setItem` Quota) | `reason:"marker"`, 시작 판정 `hold`, legacy 거절 | 있음 |
| 원문 전체 byte-for-byte | 성공 경로만 `captureLegacySource` 전체 비교(`:264-324`) | 성공 시 LS 전체 보존 | 실패 경로에는 **없음** → 추가 필요 |
| DB·marker 둘 다 삭제 | probe 행렬 `bothDeleted → legacy-candidate`(`:73-74`, `:116`) | 신규 설치와 구별 불가 | 한계 기록(아래 3번) |

### 9.3 세 경우의 시작 판정 [확인 + 분석]

1. **초기화 transaction abort로 DB가 생성되지 않음**: versionchange가 commit되지 않으므로 DB가 없다(새 DB의 upgrade가 abort되면 DB가 남지 않는다. 위 시험의 `database.state === "absent"`가 관측 근거). marker도 쓰기 전이다. 다음 시작은 `legacy-candidate` → lease 안 재확인 → legacy다. `migrateSave`는 LS에 쓰지 않으므로(marker만 씀) 원문은 보존된다. **D4 A 정책의 종료 조건을 채우려면 실패 경로에서 원문 전체(키 목록 포함)를 비교하는 시험이 더 필요하다.** 주입 지점 3곳(open 전·objectStore·head)도 추가해야 한다.
2. **DB는 생성됐지만 marker가 기록되지 않음**(verify 실패·marker 실패·그 사이 강제 종료): DB `head` + marker `absent` → `hold`(`save-startup.js:51-55`)다. legacy store가 생성되지 않음을 `reopen`·`marker` 시험이 `enterLegacy → hold`로 확인한다. **강제 종료(탭 종료) 주입 시험은 없다.** 판정 규칙상 같은 행이지만 실제 관측은 없다. [미확인]
3. **IDB 전환 성공 후 DB와 marker가 외부에서 함께 삭제됨**: `absent/absent` → `legacy-candidate`이고 신규 설치와 구별할 수 없다(probe 행렬). LS 원문은 전환 시점 그대로라 그 뒤 IDB에서 저장한 진행을 담지 않는다. **조용한 stale legacy 시작 = 잠재적 최신 데이터 손실.** 현 스키마로는 탐지할 수 없다. D4에서는 고치지 않고 E의 별도 승인 항목으로 남긴다(설계 §0, §6).

### 9.4 D4-4에서 추가할 시험(작성·실행하지 않음) [제안]

- M1 open 직전 실패(`factory.open` throw)·M2 `createObjectStore` throw·M3 head add 오류/throw: 각각 `reason:"initialize"`, DB 부재, `databases()` 빈 목록, 시작 `legacy`.
- M4 `abort`/`quota`/`cancel`/M1~M3: 실패 전후 `captureLegacySource` **전체**와 `localStorage` 키 목록 비교(K5 원문 fixture: 키 없음·빈 문자열·`"null"`·공백·잘못된 JSON·다른 게임 키).
- M5 verify와 marker 사이에서 문서를 닫는 경우(페이지 close로 근사): 다음 시작 `hold`, legacy store 생성 0.
- M6 비공개 build 실제 시작에서 M1~M5 뒤 첫 화면 판정과 쓰기 계측(transaction·prepare·head put 수).

## 10. 예상 변경 파일 목록 (D4-1/D4-2, 추가 승인 후)

| 파일 | 변경 | 비고 |
|---|---|---|
| `js/main.js` | §7.2의 1~4(인계 받기, legacy 전용 복구 블록, `requestRecovery`/`requestSwitch` 생성 함수, close 경계) | 공개 동작 불변이 목표 |
| `js/app/<인계 모듈>.js` (신규) | `provide`/`take` | IDB 코드 import 금지 |
| `js/bundle-d4.js` (신규) | Worker 분기 + capture pagehide + `startSave` + hold 조립 + legacy/idb 인계 | `window.test*` 없음 |
| `tools/build.mjs` | 비공개 대상(entry·출력 인자) | 공개 출력은 인계 모듈 연결만큼만 달라진다. 바이트 동일성은 요구하지 않고 §13의 공개 번들 검증 기준을 따른다 |
| `css/shell-home.css` | `body[data-screen="hold"]` 화면 조합 | DESIGN_SYSTEM 갱신 동반 |
| `docs/DESIGN_SYSTEM.md` | hold 화면 조합 패턴 | AGENTS.md UI 규칙 |
| `tests/browser/save-d4-*.test.mjs` (신규) | 비공개 build의 legacy/idb/hold 실제 조립, 단일 store 공유, hold 쓰기 0 | 기존 시험 완화 금지 |
| `tests/unit/build.test.mjs`, `module-contracts.test.mjs`, `module-graph.test.mjs` | 새 entry를 **필수 진입점 목록**에 추가(§13 Q7). 금지 문자열·migration 비노출·`window.test*` 비노출·공개 IDB open 0회 검사는 그대로 | 허용 목록 완화 아님 |
| `tests/browser/helpers/save-product.mjs` | main.js 75~78행이 바뀌면 문자열 잘라내기가 깨질 수 있다 → 같은 계약을 유지하도록 갱신 | 단언 완화 금지 |
| `docs/architecture/FEATURE_MAP.md`, `docs/contracts/README.md` | 진입점·인계 모듈 추가 | AGENTS.md 규칙 |
| `.gitignore` | 비공개 출력 폴더 | |

변경하지 않는 것: `store.js`·`idb-store.js`·`save-*.js`의 계약, marker·DB schema, `index.html` 진입 태그, `bundle.js`, 공개 build 출력 위치.

## 11. 위험 요소 및 대안

| ID | 위험 | 근거 | 대안·완화 |
|---|---|---|---|
| R1 | 비공개 산출물을 공개 Pages와 **같은 origin·경로**에서 열면 실제 사용자의 localStorage·IndexedDB를 공유하고, 서비스 워커·캐시 이름도 겹칠 수 있다 | 저장 영역은 origin 단위다. `main.js:1073-1081` SW 등록 | **정정**: 같은 `armydoyun.github.io` 아래의 다른 저장소 경로는 origin(scheme+host+port)이 같으므로 격리가 아니다. 초판의 "별도 저장소의 Pages" 제안을 철회한다. 확정 정책은 §13 Q3(localhost + 별도 hostname, 확보 못 하면 Pages 검증 미완료) |
| R2 | main.js 75~78행 변경으로 시험 조립의 문자열 치환이 깨진다 | `save-product.mjs:6-8` assert | 같은 PR에서 helper를 갱신하거나 기존 시험을 비공개 entry 기반으로 옮긴다. 단언 완화는 금지 |
| R3 | idb 시작마다 `preserveLegacySaves`가 IDB intent를 쓴다(D7) | `session.js:89`, `save-authority.js:693` | D4는 기록·계측만 한다. 줄이려면 session 시작 계약이 바뀌므로 별도 승인 |
| R4 | legacy lease 폐기 뒤 BFCache로 돌아오면 영구 `failed`(D5) | `store.js:263`, 시험 조립 `once` capture | **확정 §13 Q5**: 자동 재획득 없음, 다시 열기 필요 상태. 현재 L에는 `recovery`·`detail`이 없어 상태 창이 일반 failed(다시 저장)로 그린다 → D4-3에서 store 계약을 바꾸지 않고 다시 열기 안내로 연결하는 방법을 설계한다 |
| R5 | `acquireLegacyLease`는 시간 제한 없이 기다린다 → 다른 문서가 배타 lock을 오래 쥐면 첫 화면이 비어 있다 | `save-transition.js:19-40`(signal만 있음) | **확정 §13 Q4**: 초기 10초 제한, 시간 초과 시 hold. 구현 제약은 §13 Q4 주의 참조(lease가 같은 signal의 abort로 폐기된다) |
| R6 | Web Locks가 없는 환경(비보안 HTTP·구형)에서 공개는 동작하지만 비공개는 `lock-unavailable` hold다 | `save-transition.js:12`, CURRENT B2B3 | 지원 행렬의 UNSUPPORTED/hold로 기록. 공개 영향 없음 |
| R7 | hold 화면에 CSS 조합이 없어 첫 화면과 게임 화면이 함께 보인다 | §6.3 | D4-2에서 디자인 시스템과 함께 정의 |
| R8 | 인계 모듈을 공개 번들이 포함해 "런타임 분기"로 오해받을 수 있다 | §7.2 | 분기 근거는 어느 entry를 번들했는지(build-time)뿐이다. 공개 번들에서 `provide`는 호출자가 없어 tree-shake되고 `take`는 기본값 `null`을 돌려준다. **확정 §13 Q1**(후보 D) |
| R9 | `startSave` 판정과 main.js 평가 사이에 다른 탭이 전환하면 legacy 문서가 오래된 판정으로 조립된다 | | L은 공유 lease를 쥔 동안 다른 탭의 배타 전환이 시작되지 못한다(`migrateSave` `ifAvailable`). idb는 `revalidate`가 쓰기마다 확인한다 — 기존 계약으로 막힘. 비공개 build에서 관측 필요 [미확인] |
| R10 | 성공 전환 뒤 DB+marker 동시 소실을 탐지하지 못함 | §9.3-3 | E 별도 승인. B(영속 증거)는 D4 범위 밖 |

조사 중 **즉시 수정이 필요한 새 안전 결함은 발견하지 못했다.** R1·R4·R5는 D4 구현 전에 정책을 정해야 하는 항목으로 기록한다.

## 12. D4-1/D4-2 구현 순서 [확정 정책 반영, 구현은 추가 승인 후]

1. **CP-a 인계 seam**: 인계 모듈(공개에서 `take()`는 `null`) + main.js 75~78행 분기. 공개 번들은 바이트 동일성을 요구하지 않는다. 대신 §13 공개 번들 검증 기준 네 가지(LS 동작 유지, IDB·migration 코드 미포함, 일반 시작 IDB open 0회, 기존 공개 제품 시험 전체 통과)를 확인한다.
2. **CP-b 비공개 entry·build**: `bundle-d4.js`(capture pagehide를 먼저 등록하고 `startSave` 실행, legacy lease 대기 제한 §13 Q4), build 대상, 계약 시험의 필수 진입점 추가(§13 Q7). legacy/idb에서 `started.store`가 모든 소비자에게 같은 객체인지 검사한다.
3. **CP-c hold 조립**: main.js를 import하지 않는 hold 경로 + `data-screen="hold"` 화면 조합 + 디자인 시스템. hold에서 쓰기 0(IDB 생성 0, LS `setItem`/`removeItem` 0, sessionStorage 0)을 계측한다.
4. **CP-d 복구·전환 연결**: `requestRecovery`(idb·legacy), `requestSwitch`(legacy, 실제 `migrateSave`→재시작→`startSave` 경로, §13 Q2), `close` 경계(`reloadApp`, 전환 seal).
5. **CP-e 시작 계측**: §13 Q6 항목(prepare, commit/noop, head put, 첫 화면 전후 쓰기 수, 실제 데이터 변경 여부)과 legacy lease 실제 대기 시간(Q4 최종값 근거), 설정·링크·Game 생성 시점을 원자료로 남긴다.

D4-3(생명주기), D4-4(경쟁·§9.4 원자성 시험), D4-5(독립 검증)는 설계 §8 순서대로 진행한다.

## 13. 확정 정책 (조율자 독립 검토, Q1~Q8)

초판의 질문 Q1~Q8은 아래 정책으로 확정됐다. 미결 질문으로 남은 것은 없다. 구현은 D4-1 + D4-2에서 하며, 조율자의 추가 승인 전에는 시작하지 않는다.

| # | 확정 정책 | D4-1/D4-2 구현·검증 요구 |
|---|---|---|
| Q1 시작 통합 | **후보 D.** 작은 인계 모듈에 startup 결과를 넘긴 뒤 `main.js`를 동적 import한다. main.js 전체 함수화(C)는 하지 않는다. adapter·registry·event bus 등 추가 추상화는 도입하지 않는다. 공개 build에서는 인계 모듈이 기본 상태(`null`)를 돌려주고 기존 localStorage 경로를 유지한다 | 인계 모듈은 IDB·migration 모듈을 import하지 않는다 |
| Q2 실제 전환 UI | 비공개 D4 build에 기존 legacy → IDB 전환 UI(`mountSaveSwitch`·`runSwitch`)를 넣는다. 실제 `migrateSave`·`startSave` 경로를 쓴다. 시험이 IndexedDB 레코드나 marker를 직접 만들어 IDB 상태를 흉내 내는 것으로 대체하지 않는다. 전환 UI와 migration 관련 모듈은 **비공개 entry에서만** import한다 | main.js의 정적 import가 공개 번들에 IDB·migration 코드를 끌어오지 않는다. main.js는 인계 객체가 준 생성 함수만 부른다(§7.2 3번) |
| Q3 검증 환경 | 실제 사용자 저장 자료와 완전히 분리된 origin만 쓴다. 개발·반복 시험은 **localhost**, Pages 검증은 **별도 hostname의 격리된 시험 환경**. 공개 Pages에는 비공개 D4 build를 배포하지 않는다. 같은 `armydoyun.github.io` 아래의 다른 저장소 경로는 같은 origin이므로 격리 수단으로 인정하지 않는다 | 별도 origin을 확보하지 못하면 해당 Pages 검증 행은 **미완료**로 기록한다(PASS·CONDITIONAL 아님) |
| Q4 legacy lease 대기 | 무한 대기를 허용하지 않는다. 초기 제한 **10초**. 실제 대기 시간을 계측해 D4-1에서 최종값을 정한다. 시간 초과 시 hold 진입, 자동 fallback·자동 재획득 금지, 사용자에게 대기 실패와 재시작 안내 | 일반 취소(pagehide 등)와 시간 초과의 원인을 가능하면 구분해 기록한다. 아래 주의 참조 |
| Q5 BFCache 복귀 | pagehide에서 legacy lease가 폐기된 뒤 BFCache로 돌아오면 자동 재획득하지 않는다. 다시 열기가 필요한 상태로 처리한다. 재검증이나 새 문서 시작 전에는 쓰기 권한을 복구하지 않는다 | D4-3 범위. 현재 L의 상태 창 표시(일반 failed)와의 차이를 store 계약 변경 없이 메운다(R4) |
| Q6 IDB intent 쓰기 | `preserveLegacySaves()`의 시작 intent 쓰기는 현재 프로토콜 그대로 둔다 | D4-1 검증 계획에 계측: **prepare 횟수, commit/noop 횟수, head put 횟수, 첫 화면 전후 쓰기 횟수, 실제 데이터 변경 여부** |
| Q7 build 계약 시험 | 새 D4 entry를 기존 build·module contract 시험의 **필수 진입점 목록**에 추가한다. 허용 목록 완화가 아니다 | 그대로 유지: 공개 번들의 IDB 관련 금지 문자열 검사, migration 코드 비노출 검사, `window.test*` 계열 전역 비노출 검사, 공개 시작 경로의 IDB open 0회 |
| Q8 초기화 실패 시험 | §9.4 M1~M5는 **D4-4**에서 구현·실행한다. A 정책의 안전성 종료 조건이므로 **E 활성화 전 반드시 완료** | 기존 시험 제거·단언 완화 금지 |

### 공개 번들 검증 기준 (정정)

초판 §10·§12는 공개 번들의 "변경 전과 바이트 동일(인계 모듈 외)"을 요구했다. 이를 정정한다. main.js의 인계 모듈 연결로 생기는 최소한의 번들 차이는 허용하고, 대신 다음을 검증한다.

1. 공개 제품의 기존 localStorage 동작 유지(기존 저장·백업 v1/v2·다중 탭·저널 회귀).
2. 공개 번들에 IDB·migration 코드 미포함(`save-public.test.mjs`의 금지 문자열 검사 유지).
3. 일반 시작의 IDB open 0회.
4. 기존 공개 제품 시험 전체 통과.

### Q4 구현 주의 [확인: `save-transition.js:31`, `save-startup.js:77`]

- `acquireLegacyLease(locks, signal)`는 lease를 얻은 **뒤에도** `signal`의 abort에 `close`를 걸어 둔다. 따라서 시간 제한을 `startSave`에 넘기는 signal(예: `AbortSignal.timeout(10000)`이나 그것을 합친 signal)에 넣으면, 시작이 성공한 뒤 10초가 지났을 때 **정상 legacy 문서의 lease가 폐기된다**. 시간 제한은 비공개 entry가 소유하고 **시작이 끝나면 해제할 수 있는** 타이머와 AbortController로 만들어야 한다. pagehide용 `lifetime` signal과는 분리하되 함께 전달해야 하며, 결합 방식은 D4-1에서 시험으로 확인한다.
- `enterLegacy`의 원인 분류는 `SaveError` 코드 외에는 `AbortError`만 `cancelled`로 보고 그 밖의 예외는 `lock-error`로 접는다. lock 요청이 abort 사유를 그대로 reject하는지는 브라우저 구현에 달려 있으므로 [미확인], 시간 초과는 `cancelled`나 `lock-error` 어느 쪽으로도 기록될 수 있다. 취소와 시간 초과는 `startSave`의 reason이 아니라 **entry가 어느 타이머·이벤트가 abort했는지 직접 기록**하는 방식으로 구분한다. 저장 모듈의 계약은 바꾸지 않는다.

### E 이전에 남는 항목

- 성공 전환 뒤 DB+marker 동시 소실 미탐지(R10, §9.3-3): E에서 사용자가 별도로 승인할 항목이다.
- M1~M5(Q8): E 전에 반드시 완료한다.

**D4-0은 조사 완료 상태다. 다음 작업은 D4-1 + D4-2이며, 이 PR에서는 구현을 시작하지 않는다. 조율자의 추가 승인 전에는 D4-1/D4-2 구현을 시작하지 않는다.**
