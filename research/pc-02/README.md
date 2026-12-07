# Sudoku PC-02 — composition suitability research

연구 전용. 기준 Phase B `22829d4`, PDA-01 및 PC-01 원본 패키지가 필요하다. 제품 파일·GitHub·출시 기준 변경 없음. 연구용 Preview.html은 4개 실제 사례에서 PC-01/02 정책을 선택한다. 브라우저 검증은 Chromium offline set_content에서 수행했다. 인간 실험용 UI가 아니다.

재현 (Node 22+, Python 3 표준 라이브러리; 브라우저 검사만 Playwright/Chromium):

```sh
node build.mjs <repo> <PC01-plans.jsonl>
python3 verify.py <repo> <PDA01-cases.jsonl> <PC01-plans.jsonl>
python3 coverage.py <repo> <PC01-plans.jsonl>
python3 preview.py <repo> <PDA01-cases.jsonl> <PC01-plans.jsonl>
python3 browser_check.py /usr/bin/chromium
sha256sum -c MANIFEST.sha256
```

브라우저 환경이 다르면 smoke 결과 해시가 다를 수 있다. PDA-01과 PC-01의 독립 검증을 먼저 별도 디렉터리에서 실행하는 것을 권장한다. PROTOCOL.md는 탐색적 정책 동결, REPORT.md는 실험 결과, HUMAN_STUDY_PROPOSAL.md는 승인 전 후속 계획이다. output/cases.jsonl은 정책별 선택 시작 원자 ID(0 기반)와 계측값, summary.json은 집계(분위수 nearest-rank), coverage-*는 추가 기술 통계, negative-controls.json 및 browser-smoke.json은 검사 기록이다. 실제 원자 프레임은 기존 자료의 해시를 이용한다. 두 추론을 묶어도 기존 논리를 하나도 삭제하지 않는다.
