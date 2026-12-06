# Sudoku Phase B 연구 보존 패키지

처음 읽을 문서는 [후속 연구 인수인계](PHASE_B_RESEARCH_HANDOVER.md), [실제 구현](PHASE_B_IMPLEMENTATION.md), [연구 결과](PHASE_B_RESEARCH_RESULTS.md), [데이터 스키마](DATA_SCHEMA.md)다.

| 위치 | 자료 |
|---|---|
| 저장소 루트의 소스·테스트·도구 | 통합 커밋 `589898b6d926fbb5987b51831fe4b2b3ac1e725a`의 제품 트리. |
| `research/phase-b/data/` | 165개 정규화 증명, 제품 장면 사전, 개발 퍼즐 및 당시 수집 기록. |
| `tests/fixtures/forcing-holdout.json` | 이미 평가한 고정 200개 분석 코퍼스. |
| `research/phase-b/legacy/docs/` | 지정 연구 커밋 `965ab942a764bec1b4c139cdc0e63448c16eaade`의 최종 계약, 감사, 연구 보고. |
| `research/phase-b/legacy/tools/experiments/` | 위 커밋의 연구 소스·테스트·fixture 원문. |
| `research/phase-b/legacy/sources/` | Tdoku 고정 커밋의 코퍼스 선택용 원본 텍스트 3개와 라이선스. |
| `research/phase-b/measurements/` | 현재 연구 원시 시간값, 대조, 순서/최소 결과 및 이전에 남은 요약·종료 기록. |
| `research/phase-b/verification/` | 통합 커밋의 설치, 정적 검사, 단위/브라우저 테스트와 2종 배포 빌드 로그. |
| `research/phase-b/scripts/` | 재현용 Node/Python 도구. 어디에도 제품 앱의 진입점으로 연결하지 않았다. |

## 기존 자료를 먼저 검증

전송 자료의 파일 체크섬은 저장소 루트에서 `sha256sum -c research/phase-b/MANIFEST.sha256`로 확인한다.

명령은 압축을 푼 저장소 루트에서 실행한다. Node 22 이상과 Python 3를 사용한다. GitHub와 npm이 연결되지 않은 환경에서도 다음 데이터·논리 검증을 실행할 수 있다.

```sh
node research/phase-b/scripts/verify-archive.mjs --hydrate
node research/phase-b/scripts/prepare-lab.mjs
node research/phase-b/scripts/alternatives.mjs
cmp research/phase-b/measurements/alternatives.json research/phase-b/work/alternatives.json
node research/phase-b/scripts/affected-units.mjs
```

`verify-archive`는 저장한 원본·간소화·최소 proof를 엄격히 재생하고, 설명 JSON의 해시·근거·효과와 코퍼스 해시를 대조한다. `--hydrate`는 실험용 `work/samples.json`을 만들며, 여기서 필요한 정답은 원 퍼즐에서 다시 계산한다. `prepare-lab`이 제품 소스를 scratch로 복제하고 그곳에만 계측과 두 성능 변형을 적용한다. 제품 소스에 대한 patch 명령은 없다. `alternatives`는 삭제 순서 4가지와 최소 탐색 및 잔류 배치별 단독 삭제 진단을 scratch에 다시 기록한다. `archive-samples.mjs`는 그 결과를 공유용 JSONL로 만드는 작성 도구다. 평상시에는 저장된 데이터 검증만 실행한다.

코퍼스 선택 자체를 검증하려면 아래 명령을 사용한다. 전체 수집 스크립트는 별도 실행이며 원 데이터 비교에는 생략해도 된다.

```sh
node research/phase-b/scripts/select-corpus.mjs
cmp tests/fixtures/forcing-holdout.json research/phase-b/work/forcing-holdout.json
node tools/verify-forcing-holdout.mjs research/phase-b/work/holdout-regenerated.json
node research/phase-b/scripts/snapshot.mjs
```

`verify-forcing-holdout`은 고정 200개를 다시 수집하는 고비용 단계다. 현재 데이터에서는 보고를 쓴 뒤 20% 게이트 미충족으로 의도적으로 종료 코드 **1**을 반환한다. 실제 재생 오류 목록은 보고의 `failures`를 확인한다. `snapshot.mjs`는 그 신규 수집 결과가 있을 때만 G를 다시 실행하여 실험 입력을 재작성한다.

## 타이밍 재실행

저장된 원시 기록에서 통계를 다시 만들려면 `node research/phase-b/scripts/summarize-raw.mjs`를 실행한다. 재측정은 테스트 부하가 없을 때 한다.

```sh
node research/phase-b/scripts/microbench.mjs
node research/phase-b/scripts/speed-probes.mjs
npm ci
npx playwright install chromium
node research/phase-b/scripts/browser-profile.mjs
```

Chromium이 이미 설치된 환경에서는 `CHROMIUM_PATH`로 바이너리를 지정할 수 있다. 의존성 설치는 환경 준비 단계이며 사전 캐시가 없으면 npm과 브라우저 다운로드에 연결이 필요할 수 있다. 저장 데이터 검증, 코퍼스 선택, Node 코어 실험은 네트워크 없이 실행된다. Chromium 측정 중 연결은 loopback HTTP 서버에만 사용한다. 측정 출력은 모두 `research/phase-b/work/`로 간다. Chromium 계측의 인수 `1 1 browser-smoke.json`은 재현 설치 확인용으로 각 조건 한 쌍을 찍으며 원 연구의 72쌍과 합치지 않는다.

원 연구 테스트는 `prepare-lab`이 만든 복제본에서 `node --test research/phase-b/work/app/tools/experiments/proof-optimizer*.test.mjs`로 실행할 수 있다. 보존된 legacy 보고의 당시 별도 런타임·태그를 이 명령으로 복원하는 것은 아니다. 원래 전체 경로의 초기 비계측 벤치마크는 제품 루트의 `tools/benchmark-forcing-hints.mjs`, `tools/benchmark-forcing-browser.mjs`에 있고 오래 걸릴 수 있다.

제품의 일반 lint/CI를 별도로 재현할 때는 보존 디렉터리를 제외한 제품 트리의 복제본에서 실행한다. 이 브랜치의 광범위한 `eslint .`에는 역사 스크립트나 생성한 연구 scratch도 들어올 수 있다. 기존 lint 설정·테스트와 제품 빌드 설정은 보존 브랜치에서 수정하지 않았다.

## 보존 한계

실제 사용자 반응과 메모 조작 이력, 고정 표본 전체의 브라우저 지연, 실물 저사양 기기 측정, 초기 전체 벤치마크 및 병행 Node 실행의 원시 시간 배열, 당시 5,611건 감사의 임시 스크립트·원시 로그는 확보하지 못했다. 획득한 합계와 원시 개별 기록의 관계는 [연구 결과](PHASE_B_RESEARCH_RESULTS.md)에 구분했다. 성능 스크립트의 경로는 패키지에서 실행할 수 있게 이식했고 결과 계산 방식은 유지했다. `.git`, 도구 바이너리, 런타임 의존성, 등록 정보, 빌드 산출물과 임시 파일은 ZIP에서 빠진다.
