# SAVE-01D2 재실행 계약

- 기준은 원격 main `8d5bd8ca0e0ba183439bdc6371ae2f5b199dc7d2`다. 동일한 localhost 소스 UI, 합성 퍼즐·보관함·설정, 격리 브라우저 컨텍스트를 사용한다. IDB 쪽은 기존 시험 전용 시작과 명시적 migration을 사용한다.
- 제품 입력은 신뢰된 Chromium 키와 제품 UI로 검증한다. 같은 문서 태스크의 12키 재현이 별도로 있으면 합성 부하로 표시한다. 동작 수, 권위 순서, 워밍업, CPU 부하, 가시성과 실패를 원자료에 남긴다.
- 제품 저장 요청, 실제 계획, 트랜잭션, 논리 기록량, 네이티브 완료, 제품 정산, 프레임 콜백을 따로 측정한다. API에 넘긴 JSON UTF-8 값은 논리적 기록량이다. 요청 시점 상태와 실제 계획 결과를 함께 확인한다. 바이트 계측을 끈 대조와 계측 비용도 기록한다.
- 최근접 순위 p50/p95, 필요 시 관측 p99, 최댓값과 수를 제시한다. 미정산·가시성 제한 표본은 보존한다. 공유 Chromium의 전경·경합 결과를 비교하고, 별도로 실행하지 못한 환경과 조합을 명시한다.
- K5/K8, C1의 네이티브 BFCache, D1 복구 및 공개 번들의 LS 권위/IDB open 0을 기존 시험과 배포 대조로 확인한다. 제품 파일 및 CI 조건을 변경하지 않는다.

## 명령

```sh
node tools/save-d2-bench.mjs --profiles 0,2,60,400 --trials 5 > baseline.ndjson
node tools/save-d2-bench.mjs --profiles 400 --trials 5 --light > light.ndjson
```

`--quick`은 소량의 경로 확인, `--light`는 계획 및 쓰기 인수의 JSON/UTF-8 계측을 끈 대조다. Chromium의 CDP `--throttle 4`는 렌더러 CPU 대체 실험에만 사용한다. 각 행은 별도 컨텍스트의 실행 결과이며, 중단 직전까지 완료된 행은 NDJSON에 남는다.
