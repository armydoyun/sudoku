# SAVE-01D4 D4-1~D4-4B 재실행과 원자료

결과와 판단은 [설계 §12·§13·§14·§15](../../SAVE_01D4_DESIGN.md)에 있다. 모든 측정은 비공개 D4 build(`deploy-d4/index.html`)를 격리된 localhost origin(`127.0.0.1`, 시험마다 새 브라우저 컨텍스트)에서 연다. 실제 사용자 자료가 있는 origin은 쓰지 않았다.

```sh
npm run build:d4
node tools/save-d4-measure.mjs deploy-d4/index.html 20 > startup-measure.json
node --test tests/browser/save-d4.test.mjs | grep -o "D4-EVIDENCE.*" > d4-evidence.txt
```

D4-3 네이티브 BFCache(CDP 없이 Chromium을 직접 띄운다. 시험이 `deploy-d4`를 임시 폴더에 빌드한다):

```sh
node --test --test-concurrency=1 tests/browser/save-d4-lifecycle.test.mjs tests/browser/save-d4-settle.test.mjs | grep -o "D4-NATIVE.*" > native-lifecycle.txt
```

D4-4A 저장 경쟁·초기화 실패(시험이 각자 `deploy-d4`를 임시 폴더에 빌드한다. 네이티브는 CDP 없이 Chromium을 직접 띄운다):

```sh
node --test --test-concurrency=1 --test-reporter=tap tests/browser/save-d4-race.test.mjs tests/browser/save-d4-init.test.mjs tests/browser/save-d4-faults.test.mjs tests/browser/save-d4-native-race.test.mjs > d4-4a.tap
grep -o "D4-RACE.*" d4-4a.tap > d4-4a-race.txt     # 그 밖에 D4-INIT · D4-FAULT · D4-NATIVE
```

| 파일 | 내용 |
|---|---|
| `d4-4a-race.txt` | CP-a `D4-RACE` 줄 25개(원자료 기록 시험 제외): 경쟁마다 두 탭이 쓴 operation ID → 상태, rev 전후, 시도 ID·이력·승수, 남은 기록 |
| `d4-4a-init.txt` | CP-c·CP-d `D4-INIT` 줄: 장애마다 실패 순서(주입 지점 포함), 실패 직후 DB·marker, 다음 시작 M6 계수(첫 화면·판정 전 쓰기·트랜잭션·prepare·head put·lease), 전환 경쟁 결과 |
| `d4-4a-faults.txt` | CP-e·CP-f·R10 `D4-FAULT` 줄: 장애별 시작 판정·이유, C 누적 행, 한도 도달 표시·복구 파일, R10 차이 |
| `d4-4a-native.txt` | CP-b·M5 `D4-NATIVE` 줄: 계속/새 트랜잭션 쓰기, 트랜잭션 완료 순서, 대상 operation ID의 디스크 결과, BFCache 내보냄 사유, SIGKILL 뒤 두 번의 시작 |
| `d4-4a-mutations.txt` | D4-4A 변이 A~E(제품 코드를 바꿔 대상 시험만 돌린 뒤 되돌림)와 실패한 시험 |
| `d4-4a-followup-mutations.txt` | 보완(§14.10) 변이 F1·F2′·F3·B1·B2: 같은 제품 변이에서 이전 판정(905e378 시험 사본)과 강화한 판정의 결과 |
| `d4-4a-followup.txt` | 보완 뒤 CP-f 한도 도달 `D4-FAULT` 줄과 CP-b marker·legacy `D4-NATIVE` 줄(승인 epoch·계속 쓰기·재검증 뒤 쓰기·실패 창·사유·새 문서 hold) |
| `startup-measure.json` | 단독 실행 20회. 새 프로필에서 legacy lease 요청→획득(`leaseWaitMs`), `data-screen` `starting`→`menu`(`decideMs`), `menu` 전 저장 쓰기 수(LS set/remove/clear, IDB put/add/delete) |
| `startup-measure-loaded.json` | 같은 측정을 전체 browser 시험과 동시에 돌린 20회(부하 아래). 측정 스크립트를 `tools/`로 옮기기 전 같은 내용의 임시본으로 잰 값이다 |
| `d4-evidence.txt` | `save-d4.test.mjs`가 내는 `D4-EVIDENCE` 진단 줄: `legacy-start`, `hold-marker-only`, `timeout`, `idb-start`(Q6 prepare·commit·noop·head put·데이터 변경), `idb-persisted-pagehide`. 1/2A 조립 실패: `assembly-before-main`, `assembly-after-session`, `assembly-after-status-idb`(실패 전 접수 intent의 정산), `assembly-late-legacy`·`assembly-late-idb`(실패 뒤 쓰기). 1/2B: `assembly-reopen-idb`(첫 누름·취소·바뀐 진행·마지막 확인), `assembly-reopen-unknown`(엔진 시간 제한이 만든 결과 불명), `assembly-status-build-idb`(만들다 멈춘 창) |
| `native-lifecycle.txt` | D4-3·3A `D4-NATIVE` 진단 줄 38개: 실제 back/forward 왕복(`trusted`·`persisted`), legacy Q5와 표시 예외 주입(P1-10), IDB 1~5·반복·오래된 세대(§13.3), P2-6 B′+A·B·E·F·D′·D × BFCache·이동·새로고침·닫기와 C(§13.4, 대상 operation ID로 `observed`/`disk` 분리), CP-f 다시 열기 위험(§13.5). 머리 주석에 브라우저 버전·코드 HEAD |
| `lifecycle-mutations.txt` | D4-3 변이 M1~M3(+ M2 unit), 3A 변이 M4~M6·M5a(살아남음)와 P2-7 시험대 변이, 각 실패 메시지 |
| `assembly-mutations.txt` | 1/2A 조립 실패 경계 변이 8개(설계 §12.6)와 1/2B 다시 열기 보호·물린 창 경계 변이 8개와 이중 변이 1개(§12.8, 최종 코드에서 전체 다시 실행), 각 변이를 잡은 시험 |

D4-4B 환경 호환성·배포 안전성(필수 CI 밖, 독립 명령 `npm run test:compat`). 엔진이 없으면 그 엔진의 시험은 건너뛴다(skip, PASS 아님):

```sh
# P0 구버전·갱신·롤백·배포 격리(Playwright Chromium). 구 커밋을 임시 worktree로 빌드한다(OLD_COMMIT, 기본 cc748223)
node --test --test-reporter=tap tests/compat/d4-versions.test.mjs > v.tap
# P2 제한·추가 환경(Playwright Chromium)
node --test --test-reporter=tap tests/compat/d4-limits.test.mjs > l.tap
# P1 엔진 행렬(CDP 없는 네이티브 에이전트). Firefox·WebKitGTK는 실행 파일 경로를 준다
ENGINE=chromium node --test --test-reporter=tap tests/compat/d4-engines.test.mjs > e-chromium.tap
ENGINE=firefox SUDOKU_FIREFOX=/path/to/firefox node --test --test-reporter=tap tests/compat/d4-engines.test.mjs > e-firefox.tap
ENGINE=webkitgtk SUDOKU_WEBKITGTK=/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser DISPLAY=:99 node --test --test-reporter=tap tests/compat/d4-engines.test.mjs > e-webkitgtk.tap
grep -o "D4-COMPAT.*" e-*.tap   # D4-VERSION · D4-LIMIT도 같은 방식
# headed Chromium: 화면(예: Xvfb :99)을 띄우고 SUDOKU_HEADED=1을 더한다
DISPLAY=:99 SUDOKU_HEADED=1 ENGINE=chromium node --test --test-reporter=tap tests/compat/d4-engines.test.mjs > e-chromium-headed.tap
```

- Firefox 136: Playwright 내려받기가 막혀 Ubuntu focal 저장소의 `firefox_136.0+build3-0ubuntu0.20.04.1_amd64.deb`(sha256 `b8d0e0cb0f9aad8f264427400ee12bd9791601df4135a6f257e0449f495a842f`)를 `dpkg-deb -x`로 풀어 `usr/lib/firefox/firefox`를 썼다(설치 없음). 시험이 임시 프로필에 `user.js`(팝업·창 닫기 허용, 원격 설정 끔)를 쓴다.
- WebKitGTK 2.52.6: `apt-get install webkit2gtk-driver libwebkit2gtk-4.1-0 xvfb gstreamer1.0-plugins-base`, `Xvfb :99 &`. MiniBrowser를 임시 HOME·XDG 디렉터리로 띄운다. 실제 Safari가 아니다.
- 구버전 CI 산출물은 받지 못해(저장소 차단) 같은 커밋·같은 도구로 다시 빌드했다(해시는 두 번 빌드해 같음).

| 파일 | 내용 |
|---|---|
| `d4-4b-engines.txt` | P1 `D4-COMPAT` 줄: 엔진별 E0 지원 API·UA, E1~E9 결과(BFCache 복귀 여부·재검증 전 쓰기·DB 목록 `listed`), Firefox E9 재실행 3회 |
| `d4-4b-versions.txt` | P0 `D4-VERSION` 줄: 산출물 해시·크기·IDB 문자열, 공개 격리, 협력/비협력 공존, 롤백 두 프로필, 서비스 워커 정상·갱신 실패, D4+서비스 워커 시험대 |
| `d4-4b-limits.txt` | P2 `D4-LIMIT` 줄: file://, 비보안 HTTP, 모바일 에뮬레이션, 실제 LS 한도, 사이트 데이터 차단, 연습·튜토리얼 경쟁 |
| `d4-4b-mutations.txt` | 독립 검토 후속(§15.7) 변이 11개: 바꾼 줄·실행 엔진·실패한 단언. 위 세 파일 끝에 판정 강화 뒤 전체 재실행(시험 코드 HEAD `781d2b7`) 원자료를 덧붙였다 |

- 백분위수는 최근접 순위다. 20개 표본의 p95는 관측치 하나다.
- 시간은 `performance.now()` 기준 페이지 안 값이고, 쓰기 수는 원형 메서드를 감싸 센 호출 수다. 호출이 실제로 영속됐는지는 따로 판정하지 않는다(시험은 기록 뒤 원문·head를 직접 읽어 대조한다).
- 환경: Linux 컨테이너, Playwright Chromium 158.0.8127.88(D4-1/2), Chrome for Testing 159.0.8154.112를 CDP 없이 headless로(D4-3), D4-4A는 같은 159 바이너리를 Playwright와 CDP 없는 직접 실행 둘 다로. D4-4A까지 Firefox·WebKit·모바일·별도 hostname Pages는 측정하지 않았다. D4-4B는 Firefox 136·WebKitGTK 2.52.6(네이티브)과 모바일 에뮬레이션을 더했다(실제 Safari·기기·별도 hostname Pages는 여전히 아님, 설계 §15).
