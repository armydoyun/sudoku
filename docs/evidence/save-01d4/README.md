# SAVE-01D4 D4-1~D4-3 재실행과 원자료

결과와 판단은 [설계 §12·§13](../../SAVE_01D4_DESIGN.md)에 있다. 모든 측정은 비공개 D4 build(`deploy-d4/index.html`)를 격리된 localhost origin(`127.0.0.1`, 시험마다 새 브라우저 컨텍스트)에서 연다. 실제 사용자 자료가 있는 origin은 쓰지 않았다.

```sh
npm run build:d4
node tools/save-d4-measure.mjs deploy-d4/index.html 20 > startup-measure.json
node --test tests/browser/save-d4.test.mjs | grep -o "D4-EVIDENCE.*" > d4-evidence.txt
```

D4-3 네이티브 BFCache(CDP 없이 Chromium을 직접 띄운다. 시험이 `deploy-d4`를 임시 폴더에 빌드한다):

```sh
node --test --test-concurrency=1 tests/browser/save-d4-lifecycle.test.mjs tests/browser/save-d4-settle.test.mjs | grep -o "D4-NATIVE.*" > native-lifecycle.txt
```

| 파일 | 내용 |
|---|---|
| `startup-measure.json` | 단독 실행 20회. 새 프로필에서 legacy lease 요청→획득(`leaseWaitMs`), `data-screen` `starting`→`menu`(`decideMs`), `menu` 전 저장 쓰기 수(LS set/remove/clear, IDB put/add/delete) |
| `startup-measure-loaded.json` | 같은 측정을 전체 browser 시험과 동시에 돌린 20회(부하 아래). 측정 스크립트를 `tools/`로 옮기기 전 같은 내용의 임시본으로 잰 값이다 |
| `d4-evidence.txt` | `save-d4.test.mjs`가 내는 `D4-EVIDENCE` 진단 줄: `legacy-start`, `hold-marker-only`, `timeout`, `idb-start`(Q6 prepare·commit·noop·head put·데이터 변경), `idb-persisted-pagehide`. 1/2A 조립 실패: `assembly-before-main`, `assembly-after-session`, `assembly-after-status-idb`(실패 전 접수 intent의 정산), `assembly-late-legacy`·`assembly-late-idb`(실패 뒤 쓰기). 1/2B: `assembly-reopen-idb`(첫 누름·취소·바뀐 진행·마지막 확인), `assembly-reopen-unknown`(엔진 시간 제한이 만든 결과 불명), `assembly-status-build-idb`(만들다 멈춘 창) |
| `native-lifecycle.txt` | D4-3·3A `D4-NATIVE` 진단 줄 38개: 실제 back/forward 왕복(`trusted`·`persisted`), legacy Q5와 표시 예외 주입(P1-10), IDB 1~5·반복·오래된 세대(§13.3), P2-6 B′+A·B·E·F·D′·D × BFCache·이동·새로고침·닫기와 C(§13.4, 대상 operation ID로 `observed`/`disk` 분리), CP-f 다시 열기 위험(§13.5). 머리 주석에 브라우저 버전·코드 HEAD |
| `lifecycle-mutations.txt` | D4-3 변이 M1~M3(+ M2 unit), 3A 변이 M4~M6·M5a(살아남음)와 P2-7 시험대 변이, 각 실패 메시지 |
| `assembly-mutations.txt` | 1/2A 조립 실패 경계 변이 8개(설계 §12.6)와 1/2B 다시 열기 보호·물린 창 경계 변이 8개와 이중 변이 1개(§12.8, 최종 코드에서 전체 다시 실행), 각 변이를 잡은 시험 |

- 백분위수는 최근접 순위다. 20개 표본의 p95는 관측치 하나다.
- 시간은 `performance.now()` 기준 페이지 안 값이고, 쓰기 수는 원형 메서드를 감싸 센 호출 수다. 호출이 실제로 영속됐는지는 따로 판정하지 않는다(시험은 기록 뒤 원문·head를 직접 읽어 대조한다).
- 환경: Linux 컨테이너, Playwright Chromium 158.0.8127.88(D4-1/2), Chrome for Testing 159.0.8154.112를 CDP 없이 headless로(D4-3). Firefox·WebKit·모바일·별도 hostname Pages는 측정하지 않았다.
