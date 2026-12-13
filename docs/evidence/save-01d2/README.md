# SAVE-01D2 재실행과 원자료

기준 제품은 원격 main `8d5bd8ca0e0ba183439bdc6371ae2f5b199dc7d2`다. 동일 localhost UI와 합성 원문을 격리 Chromium 컨텍스트에 넣는다. IDB 쪽은 기존 시험 전용 제품 시작과 명시적인 migration을 거친다. 포트와 프로필을 공유하는 두 탭은 경합 표본에서만 연다.

```sh
node tools/save-d2-bench.mjs --profiles 0,2,60,400 --trials 1 > core-first.ndjson
node tools/save-d2-bench.mjs --profiles 0,2,60,400 --trials 4 --start-trial 1 --force-peer-click > core-repeat.ndjson
node tools/save-d2-bench.mjs --profiles 2,400 --trials 1 --actions > actions.ndjson
node tools/save-d2-bench.mjs --profiles 2 --trials 1 --boundaries > boundaries.ndjson
node tools/save-d2-bench.mjs --profiles 400 --trials 5 --light > light.ndjson
node tools/save-d2-bench.mjs --profiles 400 --trials 2 --quick --throttle 4 --force-peer-click > throttle.ndjson
node tools/save-d2-summary.mjs --pool core-first.ndjson core-repeat.ndjson > core-summary.ndjson
node tools/save-d2-summary.mjs actions.ndjson boundaries.ndjson light.ndjson throttle.ndjson > supplemental-summary.ndjson
```

- 첫 실제 실행은 동일 명령에서 `--trials 5`로 시작해 첫 전체 순회 뒤 중지했다. 기본 탭 클릭에서 자동화 도구의 actionability 대기가 길어, 남은 회차의 설정 클릭에는 `force`를 사용했다. 실제 키보드 입력과 나머지 조작의 방식은 같다. 원자료를 합칠 때 재시작한 같은 회차의 프로필·권위는 새 행을 우선한다.
- `--quick`은 경로 표본을 줄인다. `--light`는 쓰기·계획 값의 바이트 계산을 끄고 제품 요청·API 계측은 유지한다. CDP `--throttle 4`는 Chromium 렌더러의 CPU 대체 부하에 사용한다. Playwright Firefox가 설치되어 있으면 `--engine firefox`를 사용할 수 있다.
- NDJSON의 초기 행은 환경·seed·부하를 포함한다. 중간 행은 서로 다른 컨텍스트의 결과와 실패·가시성·미정산을 포함한다. 정상 종료 시 마지막 행에 실패 수와 실행기 CPU 통계가 남는다. 중단 시에는 직전까지 완료한 행이 남는다. 요약기는 gzip을 직접 읽는다.
- 최근접 순위 백분위수를 사용한다. 소표본 p99는 관측치다. 기록량의 분모는 저장 인수의 JSON UTF-8이다. `head`, `intent`의 상태별 put, delete 및 readwrite를 분리한다. 롤백이나 실패에서 실제 값이 영속화되었는지는 API 호출량에서 추론하지 않는다.
- 비행 중 요청 수는 Promise가 반환되기 전의 겹침이다. `register`, `replace-active`, `replace-waiting`, `cancel-before-run`, `cancel-before-plan` 태그는 store 내부 경계를 별도로 센다. readwrite 트랜잭션 분류는 내용으로 확인한다.
- `pagehide` 표본의 `leaving`은 네이티브 이벤트의 저장 시작까지만 관측할 수 있다. 이전 문서의 console 이벤트에서 관측 스냅숏을 회수한다. 초기 계측의 `window.name` 인계가 비어 있는 표본은 종료 전 상세 관측을 생략하고 탐색 시간은 보존했다. pending 트랜잭션이 종료 시 어떻게 커밋됐는지까지 알 수는 없다.

## 배포 및 회귀 재실행

```sh
base_dir=$(mktemp -d /tmp/sudoku-d2-base.XXXXXX)
git archive 8d5bd8ca0e0ba183439bdc6371ae2f5b199dc7d2 index.html js css assets tools package.json | tar -x -C "$base_dir"
ln -s "$PWD/node_modules" "$base_dir/node_modules"
npm --prefix "$base_dir" run build
npm --prefix "$base_dir" run build:pages
npm run build
npm run build:pages
node tools/save-d2-public.mjs "$base_dir"
node tools/save-native-restore-race.mjs
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run test:browser
```

## 보존한 파일

| 파일 | 범위 |
| --- | --- |
| `core-first.ndjson.gz`, `core-repeat.ndjson.gz` | Chromium 코어, 0·2·60·400개, 서로 다른 권위 순서의 5회 |
| `actions.ndjson.gz`, `boundaries.ndjson.gz` | 혼합 자료의 실제 조작 및 검증한 실패·pagehide 핸들러·전환 함수 |
| `light.ndjson.gz`, `throttle.ndjson.gz` | JSON/UTF-8 계측 제거 및 CDP CPU 감속 |
| `public.json`, `native-c1.json`, `local-checks.txt` | 배포 해시·공개 저장, 네이티브 BFCache, 프로젝트 검사 |
