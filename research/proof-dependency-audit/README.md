# Sudoku PDA-01 — Proof Dependency Audit

기준: `22829d4155aa595cd0ad5973e0917c403a3d2288` 보존 ZIP. 제품 파일, GitHub, main, 베타 및 출시 계약 변경 없음. 이 ZIP은 연구 코드와 결과만 포함하며 기준 저장소 ZIP은 별도 필요하다.

## 재현
Node 22+, Python 3 (표준 라이브러리만 필요). 별도 폴더에 원 연구 ZIP을 풀고 그 루트를 `<repo>`로 지정한다. 이 패키지는 어느 위치에서 실행해도 된다.

```sh
node analyze.mjs <repo>
python verify.py <repo>
python counterexamples.py <repo>
python summarize.py
```

`analyze.mjs`는 제품 모듈을 읽기 전용으로 import하고 원본/간소화/최소 부분수열의 기존 상세 설명을 재생한다. `verify.py`는 독립 집합 기반 재생과 조합 전수 탐색을 사용한다. `counterexamples.py`는 실제 행 및 증명 복사본을 변형하거나 합성 후보 상태를 사용한다. `summarize.py`는 코호트·버전·해법 유형별 집계한다. 기본 출력은 `output/`이며 앞 세 스크립트에서 두 번째 경로 인수로 별도 출력 폴더를 지정할 수 있다. 요약기는 첫 경로 인수로 출력 폴더를 받는다.

## 자료
- PROTOCOL.md: 사전 실험 규칙 및 지표 정의
- REPORT.md: 연구 결과, 반례, 다음 연구 제안
- output/cases.jsonl: 495개 증명 버전별 원시 결과(각 행에 scenes, windows, rejected, traces, stats)
- output/summary.json: 코호트 × 증명 버전 × 유형의 집계
- output/counterexamples.jsonl: 11개 대조 실험 결과
- MANIFEST.sha256: 본 연구 패키지 파일 무결성

## 스키마 요약
`scenes[].id`는 기존 상세 장면의 0 기반 인덱스, `scope` 0은 공통/단일, 1·2는 분기. `placement`는 [0 기반 칸, 1~9 숫자], `unit`은 원래 증명 단위(행 0~8, 열 9~17, 상자 18~26, null은 칸). `requirements`는 AND, `blockers`는 OR이며 각 blocker는 장면 ID다. `first`와 `minimum`은 해당 장면에서 선택된 서로 다른 근거 ID 집합이다. `removed`, `extraRemoved`는 cell*10+digit 코드. `extraRemoved`는 필수 소거 후보 외에 실제 표시된 소거 후보이며 집계 시 가정 장면 제외. 결론·최종 효과 장면은 분석 그래프에서 제외하되 전체 frames에 포함한다. `windows`는 모든 순열 검증을 통과한 연속 싱글 묶음 후보, `rejected`는 실패 이유, `traces`는 범위별 비가정 싱글 ID 목록. `pairSavings`/`tripleSavings`는 각각 최대 묶음 크기 2/3의 비중첩 구간 최적화에서 얻은 이론상 절감량(서로 더하지 않음). 기존 홀드아웃은 이미 공개된 분석 자료이며 신규 독립 표본이 아니다.
