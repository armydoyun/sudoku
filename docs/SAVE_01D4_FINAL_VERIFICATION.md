# SAVE-01D4-5 독립 검증과 E 결정 자료

**종합 판정은 CONDITIONAL, E는 보류한다.** 공개판은 LS 기본을 유지한다. Chromium 데스크톱의 격리 전환·복구·철회는 관측한 경계 안에서만 평가했다. **G 기록·재독 성공은 강제 종료 후 생존을 보증하지 않는다.** 전환 성공과 첫 입력 정산 뒤에도 G·marker가 함께 사라진 표본이 있다. DB가 남았을 때는 안전하게 멈췄다. 이 상태에서 DB까지 잃으면 옛 판을 구별할 수 없다. 별도 HTTPS 배포 대상, 실제 설치 경로, 비용과 손실 위험 수용은 미결이다.

## 검증 기준과 재현

- [독립 원자료 확인] 시작 때 원격 main과 깨끗한 작업본은 `259f7ed3af41b55b27cbef668b46688617c8d8d5` (#160 병합), 열린 PR 0건. 동일 SHA [CI](https://github.com/armydoyun/sudoku/actions/runs/51235550883)와 [Pages](https://github.com/armydoyun/sudoku/actions/runs/51236518396)는 성공했다. 원격 운영 프로필에서 전환을 시도하지 않았다.
- [직접 시험] [Draft #161](https://github.com/armydoyun/sudoku/pull/161) CP1 `f76ba01` 계획·D′ 추가 후 정식 검증 시작. CP2 `1a400ed` 복귀·M5·변이, CP3 `27e0f4e` compat·종료 진단, CP4 `5471fd7c1b61a968bd8fc73858ebf666c0b7f125` 방문 식별·혼합 원문·비용. 이들 사이에 제품·빌드·워크플로 변경은 없다. 실행 코드 기준은 전부 #160이다. 최종 문서 커밋 SHA·전체 CI 실행 및 **실제** 그룹별 수는 [PR 본문](https://github.com/armydoyun/sudoku/pull/161)과 [Checks](https://github.com/armydoyun/sudoku/pull/161/checks)를 대조한다. 대상 시험만으로 전체 통과를 선언하지 않는다.
- [직접 시험] Debian 13, Node 24.22.3, Playwright 1.63.0, 시스템 Chromium 156.0.8078.79 headless, 127.0.0.1 임시 포트·시험별 새 프로필. 네이티브는 CDP 없이 별도 프로세스를 사용했다. Chromium의 LS·IDB·SW는 실제 API이며 실패 주입과 합성 이벤트는 아래에서 구분한다. 일반 CI는 Node 22와 CI용 Chromium이다.
- [판정 기준](SAVE_01D4_RESIDUAL_RISK_PLAN.md#6-d4-5-독립-종료-기준과-잔여-위험-대장) · [D4 §§9·14·15](SAVE_01D4_DESIGN.md) · [활성화 설계](SAVE_01_ACTIVATION_BLUEPRINT.md) · [시험 그룹](../tools/browser-groups.json). 최초 증거 수집 스크립트의 ESLint 오류는 `node:console` 명시적 import로 수정했다. 검사 제외·허용 목록·기존 기대값 완화는 없다.

```sh
npm run build && npm run build:pages && npm run build:d4
node docs/evidence/save-01d4/final/artifacts.mjs
npm run test:compat
node --test tests/compat/d4-crash.mjs
node --test --test-concurrency=1 tests/browser/save-d4-native-race.test.mjs tests/browser/save-d4-lifecycle.test.mjs
node --test --test-concurrency=1 tests/browser/save-d4-faults.test.mjs tests/browser/save-r3.test.mjs
node tools/save-d2-bench.mjs --profiles 2,60,400 --trials 1 --force-peer-click > d2.ndjson
node tools/save-d2-summary.mjs docs/evidence/save-01d4/final/d2.ndjson.gz
```

## 새 관측과 중단선

### 1. 전환 직후 종료와 R10의 결합

[직접 시험] [진단 코드](../tests/compat/d4-crash.mjs) · [초기 실패 포함 로그](evidence/save-01d4/final/crash.txt) · [M5 재확인](evidence/save-01d4/final/m5.txt). 종료는 Linux 시험용 Chromium 부모 프로세스에 SIGKILL을 보냈다. OS 전원 차단이나 자연스러운 브라우저 퇴거의 빈도는 측정하지 않았다.

1. `sudoku.current` 원문을 심고 7초 뒤 실제 D4 전환·다시 열기를 거쳐 첫 칸 5를 저장했다. G와 marker의 원문 및 epoch 일치, 별도 readonly 조회로 head rev 1·receipt·판 5와 source의 처음 원문을 확인했다.
2. 추가 지연 0ms와 7000ms 각 1회 후 종료했다. 같은 프로필을 다시 열자 두 표본 모두 G·marker가 없었고 DB의 head와 source는 그대로였다. 실제 새 문서는 `startup-evidence` hold, 쓰기 0이었다. 별도 M5에서는 marker 직전 G setItem 1회가 관측됐지만 재시작 때 G가 없었고 DB rev 0만 남았다. 최초 방문과 reload 모두 hold, lease·쓰기 0, 복구 진입 가능이었다.
3. **여기서 별도로** 시험용 DB만 외부 삭제했다. DB 목록과 G·marker의 부재, 나머지 LS 불변을 확인했다. 다음 새 문서는 모두 menu, 기존 LS 칸 0, DB 재생성·쓰기 0이었다. 첫 입력이 사라지는 데 이 두 번째 사건이 필요했다. 따라서 G 생존 시의 R10 방어는 유지되지만, G와 marker가 같은 LS에 있어 둘을 독립적인 디스크 사본으로 계산할 수 없다.
4. 초기 진단에서는 삭제 후에도 hold가 나왔다. 경로만으로 고른 index 문서가 DB 삭제 전의 read를 갖고 있었고, 재현 시 새 탐색 표식도 없었다. 초기 결과를 성공으로 세지 않았다. 같은 D4 본문을 제공하는 `/peer.html`에 방문별 임의 표식을 붙여 일치해야만 판정했다. 초기 7초 표본 중 G·marker가 살아남은 경우도 있어 대기 시간을 내구성 보장으로 사용하지 않는다.

**권고**. DB만 남으면 창을 유지하고 출처별 복구 자료를 먼저 보관한다. 증거 재발급·자동 복원·LS로의 자동 복귀는 금지한다. G의 종료 후 생존이 필수 조건이라면 현 프로토콜은 그 조건을 충족하지 못한다. 이 결합 위험의 수용 또는 별도 설계·수정·재검증이 E보다 앞선다.

### 2. 손상 JSON을 포함한 백업

[직접 시험] [혼합 원문](evidence/save-01d4/final/mixed.txt) · [실제 배포본 시험](../tests/browser/save-d4.test.mjs). v3 연습·보관함 및 보존 사본, v4 현재 판, 코스, 기록, 설정, 퀴즈와 손상된 튜토리얼 JSON을 함께 넣었다. 전환 파일·IDB source·head의 각 계약 범위를 전체 원문으로 대조하고 두 번 다시 열었다. LS에는 G·marker만 추가됐다. 일반 정상 자료의 백업 data는 전환 전후 동일하다. 손상 혼합 표본의 **일반 백업은 완전히 같지 않다**.

- [코드 확인] 최초 비교에서 빠진 `sudoku.techniqueTier`는 [§3.1](SAVE_01_ACTIVATION_BLUEPRINT.md)의 독립 UI 선호값이다. 최초 LS의 정확한 값 보존과 게임 원본에서의 제외를 각각 단언했다. rev는 전환 원본에는 있고 게임 raw 밖에 있다.
- [직접 시험·코드 확인] LS 일반 백업이 생략한 손상 문자열을 IDB [snapshotBackup](../js/app/backup.js)는 `sudoku.unreadable`에 key·text·reason=json 한 행으로 더 담았다. 첫 일괄 비교 실패를 남기고 해당 행과 전체 나머지 데이터를 함께 단언했다. 원문 손실은 관측하지 않았다. 일반 백업은 독립 exact raw 파일을 대체할 수 없다.

## 제품·저장·배포 판정표

| 근거 | 실제로 대조한 경계 | 판정과 한계 |
|---|---|---|
| [직접 시험] [산출물 SHA-256](evidence/save-01d4/final/artifacts.txt) · [B1/B4](evidence/save-01d4/final/compat.txt) | 공개 단일·Pages 본문 해시 동일. 공개 HTML·Pages HTML·SW와 D4 모두 [R3 기록](evidence/save-01d4/r3.txt)과 일치. OFF·ON·rollback 각각 HTML·SW 해시 별도. D4 네이티브 실행 본문은 [계측 전후](evidence/save-01d4/final/g-check.txt) 동일 | PASS. 공개 두 문서 menu와 LS 입력 5, DB 목록 빈 배열, open·IDB 쓰기·전환 버튼 0. G·marker·migration-source·release·시험 전역 코드 없음. 비어 있는 dialog 틀은 있다. D4 legacy는 생성 없는 probe 2회를 관측해 공개와 구별했다 |
| [직접 시험] 실제 D4·[compat E1~E8, L4~L6](evidence/save-01d4/final/compat.txt) | E2 전환 후 칸 0→5→5→5, rev 0→1→1→1, receipt·head·source·LS 동일. E5 패자 메모리 6·pending, 디스크 5, 새 ID 재시도 0. E6 및 연습·튜토리얼 동일 시도 완료는 commit 1 + noop 1, 연습 독립 성공 +1. L6b Undo 후 완료 | PASS. 잠금 거부·부재, versionchange, 쿠키 차단 및 초기화 abort 대조. E8은 이전 세대의 legacy 재개가 아니라 G만 남아 hold. 실제 LS 포화는 G 이전 실패와 이후 marker 실패를 구분했다. IDB quota는 주입이다 |
| [직접 시험] [R1·R2 장애와 R3](evidence/save-01d4/final/faults.txt) · [정산 코드](../js/app/save-authority.js) | CP-f 실제 pending 2 + 주입 254로 256개. head의 칸 값 0·메모리 7, 새 prepare 거부. 원본 다운로드·정확한 재선택, 취소·revoke·삭제의 별도 확인, 255→256 양 순서, 승인한 한 키 삭제로 255, 재포화, 응답 전 종료와 digest 도중 변경 | 한도·stale UI는 쓰기 중지. head 전체·rev·receipt·source·epoch·모든 intent 키와 값 및 현재 메모리 재대조. 원 탭 7과 새 탭 0은 별개다. 재개는 명시적 새 탭만 허용한다. LS 사후 불일치 때 이미 완료한 정산은 되돌리지 못한다 |
| [직접 시험] R2와 R10 · [코드 확인](../js/app/save-migration.js) | 배타 lock 아래 G 기록·재독 후 DB 생성, 별도 검증과 marker. G만 남은 rev 3 소실, 각 단독·쌍별 삭제, 구 D4 G 부재, 변조·읽기 거부·epoch 불일치 | 부분 소실은 옛 판 첫 프레임·쓰기·DB 재생성 0. 소급 G 생성 없음. DB·marker·G 전부 삭제 대조군은 경고 없이 옛 판, 세 칸 유실. origin 전체 삭제는 빈 시작. 장기 hold 해소 시간과 자연 발생률은 알 수 없다 |
| [직접 시험] [네이티브 D·D′](evidence/save-01d4/final/native.txt) · [G](evidence/save-01d4/final/g-check.txt) | 실제 trusted·persisted. D는 A 선행 후 B 충돌. D′는 같은 판 B 선행 시 A pending, 별도 설정이면 두 변경 유지. G·marker·legacy 각각 변경 시 승인 epoch의 접수된 한 ID만 head+committed, rev +1, receipt 대조 뒤 자기 증거 삭제 1 | 제한적 완료. 이후 입력 쓰기·새 prepare·재실행 0, 새 문서는 hold. 접수 전 일반 G 삭제 복귀는 pagehide 이후 쓰기 0. 내보내진 표본은 별도 문서 ID·back_forward·상대 값 보존·자기 pending→noop→삭제 외 쓰기 0. **왕복 PASS에 포함하지 않았다** |
| [직접 시험] 격리 R3 SW 및 B2~B3 | 실제 OFF→ON→호환 OFF에서 새 전환만 차단하고 기존 IDB와 복구 유지. controller 교체·구 controller·installing/waiting·activate/claim 예외·고아·manifest 실패, 구 HTML 200·500·offline·부분/빈 cache와 다른 scope 대조 | 통제된 경로로 한정. 구 앱 cc748223은 claim 뒤에도 LS에 썼다. B3d에서 실패한 갱신 후 오프라인 구 앱이 쓴 LS (1,0,3)와 head (1,2,0)은 다음 시작 late-legacy hold. SW는 이미 열린 JS·미제어 탐색·옛 캐시를 회수하지 못한다 |

### 회귀와 시험 강도

- [직접 시험] 격리 장애 46건과 실제 R3 9건은 55/55. 네이티브 경합은 8/8, G 표적 2/2, 방문 표식 보강 M5 1/1, 혼합 자료 1/1이다. 표적 재검증은 중복 표본이다. 별도 `npm run test:compat`은 **29/30, 종료 코드 1**이다. L1에서 관리 정책이 첫 공개 HTML 탐색을 `ERR_BLOCKED_BY_ADMINISTRATOR`로 차단했다. 로컬 file:// PASS로 세지 않는다. [코드 확인] [D4 진입](../js/startup-d4.js)과 CI의 별도 file 시험은 신규 전환 제외를 검증한다. 비보안 HTTP는 호스트 매핑 실험에서 lock-unavailable이었다.
- [직접 시험] [대표 변이](evidence/save-01d4/final/mutations.txt)는 CP1 임시 archive에서 한 건씩 적용했다. 파일 문자열 비교 제거 시 선택지 256개 노출, G 부재 조건 제거 시 hold 대신 menu, SW 온라인 검증 제거 시 구 공개 HTML 해시 반환, D′ G 재검증 제거 시 권위 중지 안내 대신 일반 실패가 관측됐다. 네 경우 모두 해당 단언에서 실패했고 원복 파일 바이트 대조 후 각 1/1 통과했다. timeout 검출은 없다. [독립 원자료 확인] [R1](evidence/save-01d4/r1-mutations.txt)의 타 키 삭제·같은 rev 변경, [R2](evidence/save-01d4/r2-mutations.txt)의 순서·읽기 거부, [R3](evidence/save-01d4/r3.txt)의 전역 캐시·hold 쓰기·출처 교체는 각각 전체 기록, 생성 시점, 실제 응답 및 복구 원문 단언과 대응한다. 과거 변이 전부를 재실행한 것은 아니다.
- [코드 확인·전체 CI 대조 대상] [초기화](../tests/browser/save-d4-init.test.mjs)의 K5 누락·빈 문자열·null·비정상·유니코드와 무관 키, lock·지연·중단·양방향 경쟁, [저널](../tests/browser/save-migration.test.mjs), [K8 v1/v2 복원](../tests/browser/save-d4.test.mjs), [protectedRaw](../tests/browser/save-recovery-file.test.mjs), [승수·시도·이력·가져오기 경합](../tests/browser/save-d4-race.test.mjs), [종료·미확정 ID](../tests/browser/save-d4-settle.test.mjs), [반복·오래된 세대](../tests/browser/save-d4-lifecycle.test.mjs)와 [일반 refresh](../tests/browser/save-product-sync.test.mjs)를 유지한다. 계획·요청·prepare·head put·정산은 시험별 관측값이다. 단순 호출을 영속화 증명으로 사용하지 않는다. 무단 권위 변경, stale 덮어쓰기, 중복 집계, 가짜 성공, 새 ID 자동 재실행, hold 쓰기, 승인 외 증거 삭제, 혼합 복원은 한 건이라도 중단 사유다.
- [직접 시험] L3은 Pixel 7·iPad Mini 에뮬레이션에서 각각 두 방향 변경, 터치 5·6, 가로 넘침과 회전 쓰기 0, IDB 및 LS 불변이다. [코드 확인·전체 CI 대조 대상] [화면 시험](../tests/browser/save-surfaces.test.mjs)은 제품 시험 조립의 320×740·768×1024·1280×800, 판 좌표 변화 0px, 키보드 Tab·Esc·초점 복귀, 이름·설명·상태 알림과 중복 억제, 시계 정지·판 가림을 검사한다. 실제 화면 낭독 품질은 미검증이다. 과거 learning/hint 및 marker-changed 간헐 실패는 최종 CI에서 재발 여부를 따로 확인한다.

## 비용

[직접 시험] [NDJSON 원자료](evidence/save-01d4/final/d2.ndjson.gz) · [요약기](../tools/save-d2-summary.mjs). D2와 같은 소스 시험 조립과 계측을 사용했다. 배포 번들 자체의 실사용 시간으로 해석하지 않는다. 2 CPU 할당·8 GiB 제한, 가속/감속 없는 Chromium, 권위·크기당 1회 순회, 일반 40키·합성 12키 6배치·동시 설정 10쌍이다. 설정 클릭 force, LS 먼저, 일반 입력은 Playwright 키보드 이벤트다. 오류·미정산·배경 표본 0, 재열기 current 일치. 한 번의 순회라 꼬리 지연과 기기 차이를 대표하지 않는다.

| 보관 판 | 핸들러 p95 LS / IDB (ms) | IDB 단일 / 배치 종료 후 / 동시 쌍 p95 (ms) | 입력당 논리 B p50 LS / IDB |
|---:|---:|---:|---:|
| 2 | 3.8 / 3.8 | 24.9 / 27.6 / 82.5 | 1,307 / 5,681 |
| 60 | 3.4 / 4.3 | 31.4 / 24.4 / 108.9 | 1,307 / 111,766 |
| 400 | 7.4 / 4.0 | 35.4 / 25.1 / 112.6 | 1,307 / 732,081 |

[독립 원자료 확인] [D2 기존 결과](SAVE_01D2_RESULT.md)의 400개 p95는 45.9 / 39.7 / 142.6ms였다. 세 크기 모두 이번 관측은 +16.7 / 250 / 750 / 750ms 잠정 문턱 이내이고 논리량 중앙값은 기존과 동일하다. 400개 IDB는 계획 1, head 731,672 B + prepare 166 B + 확정 243 B, readwrite 3회·삭제 1회 중앙값이다. 1,000회 단순 환산 732,081,000 B는 API 인수 합이며 물리 쓰기나 점유량이 아니다. 긴 이력·v3 혼합 1,578,937 B와 CPU 4배 감속 결과는 **기존** 표본이다. 절대 비용·실제 퇴거율·증거 포화 주기 수용은 미결이다.

## E에서 별도로 결정할 사항

1. **지원 환경**. 우선 재검토 범위는 일반 데스크톱 Chromium 탭이다. 실제 관측은 Linux loopback에 한정한다. [미검증] 별도 hostname HTTPS, 설치 PWA·실제 오프라인 재기동, Safari·실기기, 사생활 보호 모드, 실제 IDB 디스크 quota, beforeunload 대화상자, 비 Chromium D′. 시스템 Firefox/ESR·WebKitGTK MiniBrowser 및 Playwright Firefox 1543·WebKit 2359 실행 파일이 없었다. 관리자 정책 변경이나 설치는 하지 않았다. [과거 기록](evidence/save-01d4/d4-4b-engines.txt)의 Firefox E9 미복귀 새 문서와 WebKitGTK 왕복은 이번 후보의 합격 근거가 아니다. 같은 origin의 경로·scope 분리는 저장소 격리가 아니다. 다른 hostname은 기존 LS 자체를 공유하지 않으므로 백업 이동 정책도 별도 승인한다.
2. **전환과 보관**. 신규·기존 모두 LS 기본, 확인된 지원 범위에서만 온라인으로 원본 파일 보관과 다른 창 종료를 확인한 뒤 사용자가 명시적으로 전환한다. IDB와 기존 원문·G·marker를 유지한다. 취소 시 임의 삭제·역전환을 하지 않는다. 미확정·충돌·한도에서는 모든 창의 입력을 멈추고 창별로 복구 파일을 받는다. 파일 재선택은 이후의 보관이나 다른 창의 미저장 입력을 보증하지 않는다.
3. **개별 위험**. 승인한 한 건의 revoke와 종료 증거 삭제는 각각 재대조·별도 확정한다. 삭제 뒤 결과 증명 불가, 사후 LS 변경, 파일 밖 진행, R10 동반 소실·고립 G의 장기 보류, 비협력 앱, D′의 직전 입력만 남을 수 있는 이력 분기 및 절대 기록량을 각각 결정한다. 허용하지 않는 경계는 닫고 별도 수정 PR에서 검토한다.
4. **노출·철회**. 별도 승인 후에만 격리 HTTPS에서 권위 인식 OFF를 검증하고, 모든 진입·캐시·controller·온라인/오프라인 재열기와 이미 열려 있던 옛 탭의 종료를 확인한다. 공개 선배포와 소수 프로필 ON을 각각 승인한 뒤 제한적으로 확대한다. 권위 오판·진행 누락·지원 회귀·비용 초과 시 즉시 확대 중단, 새 빌드 ID의 호환 OFF로 신규 전환을 닫는다. 기존 IDB 판독과 불일치 보류·복구를 유지한다. 옛 LS 전용판으로 돌리거나 캐시·증거를 일괄 삭제하지 않는다.
5. **출시 게이트**. 조율자 독립 재현, 실제 대상별 미해결 안전 결함 0 확인, 사용자 위험 수용과 최종 SHA의 명시적 활성화 승인이 모두 필요하다. [Pages 워크플로](../.github/workflows/pages.yml)는 main CI에 연결된다. 이 Draft는 시험·문서에 한정하며 Ready 전환·병합·공개 배포를 하지 않는다.
