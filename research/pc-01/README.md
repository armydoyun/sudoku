# Sudoku PC-01 — Proof Composition & Evidence Navigation

연구 전용 패키지. 기준 제품/연구 소스 `22829d4155aa595cd0ad5973e0917c403a3d2288`, PDA-01 보존 커밋 `1c8e1d905892df816755e777ea7052286fb43534`, 압축 원시 데이터 보완 커밋 `06da4f7680e048a846d992a9fba31a9f2bddc8f7`. 제품 코드, main, PR, 베타 및 기존 출시 기준을 수정하지 않았다. PC-01 결과는 이 독립 패키지에 있으며, PDA-01 커밋과 혼동하지 않는다.

## 사용
`Preview.html`은 네 실제 보존 사례를 내장한 독립형 HTML이다. A(기존 상세), B(Pruning), C(Composition), D(근거 참조), E(Composition+근거 참조)와 세 구성 정책을 선택한다. 구성된 설명에서 개별 원래 장면을 열고, 가상 배치의 근거 출처로 이동한 뒤 돌아올 수 있다. 판을 수정하지 않는다. 제품 UI가 아니며 모든 165개 사례를 내장하지 않는다. 이 연구 환경의 file:// 정책이 차단되어 동일 HTML을 Chromium의 set_content로 로딩하여 오프라인 동작을 검증했다. 실제 사용자 PC의 파일 열기는 새로 확인하지 않았다.

## 재현
Node 22+, Python 3 표준 라이브러리. 기존 연구 소스와 PDA-01 `cases.jsonl`을 지정한다. 연구 브랜치에서 가져온 경우 `gzip -dc research/proof-dependency-audit/output/cases.jsonl.gz > research/proof-dependency-audit/output/cases.jsonl`로 복원할 수 있다. 제품 코드를 건드리지 않고 다음 명령을 실행한다. 아래 `<repo>`는 Phase B 연구 소스 루트, `<pda-cases>`는 PDA-01의 압축 해제 원시 데이터 파일이다.

```sh
node build.mjs <repo> <pda-cases>
python3 verify.py <repo> <pda-cases>
python3 summarize.py <repo> <pda-cases>
python3 browser_check.py /path/to/chromium
sha256sum -c MANIFEST.sha256
```

마지막 브라우저 검사는 연구 전용 Python Playwright와 Chromium이 필요하다. 버전·환경에 따라 browser-smoke.json의 바이트는 달라질 수 있다. PDA-01 원시 데이터는 동일 SHA-256이어야 하며, PDA-01의 독립 재생 검사를 별도로 먼저 실행하는 것을 권장한다.

## 자료
- PROTOCOL.md: 사전에 기록한 탐색적 실험 방법.
- REPORT.md: 실제 결과, 제약 및 후속 연구 방향.
- build.mjs: 해시로 보존된 상세 장면을 참조하여 설명 계획을 생성.
- verify.py: 별도 Python 구현으로 근거·구성·범위·원자 장면 해시·선택 최적성·반례 검증.
- summarize.py: 원본 상세 장면과 계획에서 집계를 다시 계산하고 JS 계측값 대조.
- preview-template.html / Preview.html: 연구용 HTML 템플릿 및 내장 데이터가 있는 생성 결과.
- browser_check.py: 네 사례, 두 화면 폭, 124개 동작 검사.
- output/plans.jsonl: 165개 사례별 원본/간소화 frame hash, 3개 구성 정책의 groups, 선택 가능 windows, refs, 9가지 mode metrics. A/B/D는 각각 단일 원자 장면 배열, C/E는 동일 policy groups를 사용. 원본 frame object는 기존 Phase B 데이터에서 해시로 참조.
- output/summary.json: 코호트·유형·설명 방식별 집계. p50/p90/p95는 nearest-rank.
- output/negative-controls.json / browser-smoke.json: 표적 오류 주입 및 브라우저 동작 검사.

`groups` 내부의 정수는 각 proof의 0 기반 원자 장면 ID다. `refs`의 값은 해당 원자 장면에서 참조하는 이전 가상 배치 ID. `windows[].visual`의 `members`는 두 구성원 중 A(0), B(1)에 해당하는 표시의 출처. `facts[].requirements`는 제거 대상 후보와 선택한 blocker의 1:1 설명 근거. 공통 premise는 shared에 기록한다. 장면·후보 표시 개수는 인지 부하의 대리 지표이며, 장면 수 감소는 논리 개수 감소나 실제 사용자 클릭 감소와 다르다.
